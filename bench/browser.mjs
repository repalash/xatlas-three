// Browser benchmark: the web build (public/build/index.js, web worker) with the xatlasjs web dist
// (dist/xatlas.js + dist/xatlas.wasm) in headless Chrome. Needs playwright (local or global npm install)
// and Chrome at --chrome (default /usr/bin/google-chrome).
// npm run bench:browser -- [--root .] [--xatlasjs <dir with xatlas.js and xatlas.wasm>] [--runs 5] [--out f.json] [--compare f.json]
// Prints load time (fetch + worker + wasm), packAtlas medians and output hashes. The hashes are computed
// like bench/bench.mjs, so they can be compared with the node bench.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {execSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const args = process.argv.slice(2);
const arg = (name, def) => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? args[i + 1] : def;
};
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(arg('root', path.join(here, '..')));
const xatlasDist = path.resolve(arg('xatlasjs', path.join(root, 'node_modules', 'xatlasjs', 'dist')));
const runs = +arg('runs', 5);
const threeBuild = path.join(here, '..', 'node_modules', 'three', 'build');

let playwright;
try { playwright = createRequire(import.meta.url)('playwright'); } catch {
    playwright = createRequire(path.join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');
}

const files = {
    '/index.js': path.join(root, 'public', 'build', 'index.js'),
    '/xatlas.js': path.join(xatlasDist, 'xatlas.js'),
    '/xatlas.wasm': path.join(xatlasDist, 'xatlas.wasm'),
    '/three.module.js': path.join(threeBuild, 'three.module.js'),
    '/three.core.js': path.join(threeBuild, 'three.core.js'),
};
const types = {'.js': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html'};
const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    if (url === '/') { res.writeHead(200, {'content-type': 'text/html'}); res.end('<!doctype html><body>bench</body>'); return; }
    const f = files[url];
    if (!f || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'content-type': types[path.extname(f)]});
    res.end(fs.readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await playwright.chromium.launch({executablePath: arg('chrome', '/usr/bin/google-chrome')});
const page = await browser.newPage();
page.on('console', m => { if (m.type() === 'error') console.error('page:', m.text()); });
page.on('pageerror', e => console.error('page error:', e));
await page.goto(base + '/');

const result = await page.evaluate(async ({base, runs}) => {
    const THREE = await import(base + '/three.module.js');
    const {UVUnwrapper} = await import(base + '/index.js');
    const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
    const now = () => performance.now();

    function attributeHeavy(g) {
        g.computeTangents();
        const n = g.attributes.position.count;
        const color = new Uint8Array(n * 3), skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4), n16 = new Int16Array(n * 3);
        for (let i = 0; i < n; i++) {
            for (let c = 0; c < 3; c++) {
                color[i * 3 + c] = (i * 7 + c * 31) & 255;
                n16[i * 3 + c] = Math.round(g.attributes.normal.array[i * 3 + c] * 32767);
            }
            for (let c = 0; c < 4; c++) { skinIndex[i * 4 + c] = (i + c) % 64; skinWeight[i * 4 + c] = 0.25; }
        }
        g.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
        g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
        g.setAttribute('normal16', new THREE.BufferAttribute(n16, 3, true));
        const morph = g.attributes.position.clone();
        for (let i = 0; i < morph.array.length; i++) morph.array[i] *= 1.1;
        g.morphAttributes.position = [morph];
        return g;
    }
    const pack = {resolution: 1024, padding: 2};
    const cases = {
        'box': {geometries: () => [new THREE.BoxGeometry(1, 1, 1)], pack},
        'torusknot-8.5kv': {geometries: () => [new THREE.TorusKnotGeometry(1, 0.3, 256, 32)], pack},
        'sphere-101kv': {geometries: () => [new THREE.SphereGeometry(1, 400, 250)], pack: {resolution: 2048, padding: 2}},
        'plane-90kv-attrs': {geometries: () => [attributeHeavy(new THREE.PlaneGeometry(1, 1, 300, 300))], pack: {resolution: 2048, padding: 2}},
        'boxes-20': {geometries: () => Array.from({length: 20}, (_, i) => new THREE.BoxGeometry(1 + i * 0.1, 1, 1, 4, 4, 4)), pack},
    };

    // Same bytes as the node bench's sha256 updates.
    async function hashGeometries(atlas, geometries) {
        const parts = [], enc = new TextEncoder();
        const str = (s) => parts.push(enc.encode(s));
        str(JSON.stringify([atlas.width, atlas.height, atlas.atlasCount, atlas.meshCount, atlas.texelsPerUnit]));
        const attr = (name, a) => {
            const arr = a.isInterleavedBufferAttribute ? a.data.array : a.array;
            str(`${name}:${a.constructor.name}:${arr.constructor.name}:${a.itemSize}:${a.normalized}:${a.count}:`);
            if (a.isInterleavedBufferAttribute) {
                for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) str(String(a.getComponent(i, c)));
            } else parts.push(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
        };
        for (const g of geometries) {
            for (const k of Object.keys(g.attributes).sort()) attr(k, g.attributes[k]);
            for (const k of Object.keys(g.morphAttributes).sort()) g.morphAttributes[k].forEach((a, i) => attr(`morph.${k}.${i}`, a));
            if (g.index) attr('index', g.index);
            str(JSON.stringify([g.groups, g.userData.xAtlasSubMeshes]));
        }
        const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
        let o = 0;
        for (const p of parts) { all.set(p, o); o += p.length; }
        return [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].map(b => b.toString(16).padStart(2, '0')).join('');
    }

    const make = () => new UVUnwrapper({BufferAttribute: THREE.BufferAttribute}, pack);
    const loadTimes = [];
    for (let i = 0; i <= runs; i++) {
        const u = make();
        const t0 = now();
        await u.loadLibrary(undefined, base + '/xatlas.wasm', base + '/xatlas.js');
        if (i > 0) loadTimes.push(now() - t0);
        await u.dispose();
    }
    const unwrapper = make();
    await unwrapper.loadLibrary(undefined, base + '/xatlas.wasm', base + '/xatlas.js');
    const out = {load: median(loadTimes), cases: {}};
    for (const [name, c] of Object.entries(cases)) {
        const times = [];
        let hash = null, verts = 0;
        for (let i = 0; i <= runs; i++) {
            const geometries = c.geometries();
            verts = geometries.reduce((s, g) => s + g.attributes.position.count, 0);
            unwrapper.packOptions = c.pack;
            const t0 = now();
            const atlas = await unwrapper.packAtlas(geometries);
            const t = now() - t0;
            const h = await hashGeometries(atlas, geometries);
            if (hash && h !== hash) throw new Error(`${name}: output differs between runs`);
            hash = h;
            if (i > 0) times.push(t);
        }
        out.cases[name] = {verts, packAtlas: median(times), hash};
    }
    await unwrapper.dispose();
    return out;
}, {base, runs});

await browser.close();
server.close();

const sizes = {};
for (const f of ['xatlas.js', 'xatlas.wasm']) sizes[f] = fs.statSync(path.join(xatlasDist, f)).size;
sizes['index.js'] = fs.statSync(files['/index.js']).size;
result.sizes = sizes;
console.log(`root: ${root}, xatlasjs: ${xatlasDist}, runs: ${runs} (+1 warm-up), medians in ms, Chrome headless`);
console.log('sizes:', JSON.stringify(sizes));
console.log(`load (fetch + worker + wasm): ${result.load.toFixed(1)}`);
for (const [name, r] of Object.entries(result.cases)) console.log([name, r.verts, r.packAtlas.toFixed(1), r.hash.slice(0, 16)].join('\t'));
if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(result, null, 2));
if (arg('compare')) {
    const ref = JSON.parse(fs.readFileSync(arg('compare'), 'utf8'));
    let bad = 0;
    for (const [name, r] of Object.entries(result.cases)) {
        const o = ref.cases[name];
        if (!o) continue;
        if (o.hash !== r.hash) bad++;
        console.log(`${o.hash === r.hash ? 'same output' : 'OUTPUT DIFFERS'}  ${name}: packAtlas ${o.packAtlas.toFixed(1)} -> ${r.packAtlas.toFixed(1)} (${((r.packAtlas / o.packAtlas - 1) * 100).toFixed(0)}%)`);
    }
    console.log(`load ${ref.load.toFixed(1)} -> ${result.load.toFixed(1)}`);
    if (bad) { console.log(`${bad} case(s) with different output`); process.exitCode = 1; }
}
