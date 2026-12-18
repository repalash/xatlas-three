// Benchmark of the built node entry (public/build/node.js): packAtlas through the node worker, end to end.
// npm run bench -- [--root .] [--runs 5] [--out file.json] [--compare file.json] [--only name,name]
// --root is a folder with public/build/node.js and node_modules/xatlasjs (to run another build).
// Times are medians of --runs runs after one warm-up run. The hash covers every attribute, the index,
// groups and xAtlasSubMeshes of every geometry after packAtlas, and the atlas size.
import * as THREE from 'three';
import {mergeVertices, interleaveAttributes} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const arg = (name, def) => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? args[i + 1] : def;
};
const root = path.resolve(arg('root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
const runs = +arg('runs', 5);
const only = arg('only', '') ? arg('only').split(',') : null;
const {UVUnwrapper} = await import(path.join(root, 'public', 'build', 'node.js'));

const median = (a) => {
    const s = [...a].sort((x, y) => x - y);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const now = () => performance.now();

// A geometry with many attribute types: tangents (Float32 x4), colors (normalized Uint8), skin indices
// (Uint16), skin weights, a normalized Int16 copy of the normals, and a morph target.
function attributeHeavy(g = new THREE.TorusKnotGeometry(1, 0.3, 256, 64)) {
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

function interleaved() {
    const g = new THREE.TorusKnotGeometry(1, 0.3, 256, 32);
    const [p, n, u] = interleaveAttributes([g.attributes.position, g.attributes.normal, g.attributes.uv]);
    g.setAttribute('position', p); g.setAttribute('normal', n); g.setAttribute('uv', u);
    return g;
}

const pack = {resolution: 1024, padding: 2};
// name -> {geometries: () => BufferGeometry[], pack}
const cases = {
    'box': {geometries: () => [new THREE.BoxGeometry(1, 1, 1)], pack},
    'torusknot-8.5kv': {geometries: () => [new THREE.TorusKnotGeometry(1, 0.3, 256, 32)], pack},
    'torusknot-interleaved': {geometries: () => [interleaved()], pack},
    'torusknot-16kv-attrs': {geometries: () => [attributeHeavy()], pack},
    'sphere-101kv': {geometries: () => [new THREE.SphereGeometry(1, 400, 250)], pack: {resolution: 2048, padding: 2}},
    'plane-90kv': {geometries: () => [new THREE.PlaneGeometry(1, 1, 300, 300)], pack: {resolution: 2048, padding: 2}},
    'plane-90kv-attrs': {geometries: () => [attributeHeavy(new THREE.PlaneGeometry(1, 1, 300, 300))], pack: {resolution: 2048, padding: 2}},
    'merged-sphere-12kv': {geometries: () => [mergeVertices(new THREE.SphereGeometry(1, 128, 96).deleteAttribute('uv').deleteAttribute('normal'))], pack},
    'boxes-20': {geometries: () => Array.from({length: 20}, (_, i) => new THREE.BoxGeometry(1 + i * 0.1, 1, 1, 4, 4, 4)), pack},
};

function hashGeometries(atlas, geometries) {
    const h = createHash('sha256');
    h.update(JSON.stringify([atlas.width, atlas.height, atlas.atlasCount, atlas.meshCount, atlas.texelsPerUnit]));
    const attr = (name, a) => {
        const arr = a.isInterleavedBufferAttribute ? a.data.array : a.array;
        h.update(`${name}:${a.constructor.name}:${arr.constructor.name}:${a.itemSize}:${a.normalized}:${a.count}:`);
        if (a.isInterleavedBufferAttribute) {
            for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) h.update(String(a.getComponent(i, c)));
        } else h.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
    };
    for (const g of geometries) {
        for (const k of Object.keys(g.attributes).sort()) attr(k, g.attributes[k]);
        for (const k of Object.keys(g.morphAttributes).sort()) g.morphAttributes[k].forEach((a, i) => attr(`morph.${k}.${i}`, a));
        if (g.index) attr('index', g.index);
        h.update(JSON.stringify([g.groups, g.userData.xAtlasSubMeshes]));
    }
    return h.digest('hex');
}

const result = {root, runs, load: null, cases: {}};

// Load: a new unwrapper (worker thread + wasm) each time, until loadLibrary resolves.
const loadTimes = [];
for (let i = 0; i <= runs; i++) {
    const t0 = now();
    const u = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute}, pack);
    await u.loadLibrary();
    if (i > 0) loadTimes.push(now() - t0);
    await u.exit();
}
result.load = median(loadTimes);

const unwrapper = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute}, pack);
await unwrapper.loadLibrary();

// Breakdown: time spent awaiting the worker's addMesh and generateAtlas (call + message transfer both ways),
// and in _applyMesh (writing the result to the geometry). The rest of packAtlas is attribute conversion and setup.
const spent = {};
const add = (k, t) => { spent[k] = (spent[k] || 0) + t; };
const workerApi = unwrapper.xAtlas.api;
unwrapper.xAtlas.api = new Proxy(workerApi, {
    get(target, prop) {
        const v = target[prop];
        if (prop !== 'addMesh' && prop !== 'generateAtlas') return v;
        return async (...a) => { const t0 = now(); const r = await target[prop](...a); add(prop, now() - t0); return r; };
    },
});
const applyMesh = unwrapper._applyMesh;
unwrapper._applyMesh = function (...a) { const t0 = now(); const r = applyMesh.apply(this, a); add('applyMesh', now() - t0); return r; };
console.log(`root: ${root}, runs: ${runs} (+1 warm-up), medians in ms`);
console.log(`load (worker + wasm): ${result.load.toFixed(1)}`);
console.log(['case', 'verts', 'packAtlas', 'addMesh', 'generateAtlas', 'applyMesh', 'hash'].join('\t'));
for (const [name, c] of Object.entries(cases)) {
    if (only && !only.includes(name)) continue;
    const times = [], parts = [];
    let hash = null, verts = 0;
    for (let i = 0; i <= runs; i++) {
        const geometries = c.geometries();
        verts = geometries.reduce((s, g) => s + g.attributes.position.count, 0);
        unwrapper.packOptions = c.pack;
        for (const k of Object.keys(spent)) delete spent[k];
        const t0 = now();
        const atlas = await unwrapper.packAtlas(geometries);
        const t = now() - t0;
        parts.push({...spent});
        const h = hashGeometries(atlas, geometries);
        if (hash && h !== hash) throw new Error(`${name}: output differs between runs`);
        hash = h;
        if (i > 0) times.push(t);
    }
    parts.shift();
    const part = (k) => median(parts.map(p => p[k] || 0));
    result.cases[name] = {verts, packAtlas: median(times), addMesh: part('addMesh'), generateAtlas: part('generateAtlas'), applyMesh: part('applyMesh'), hash};
    console.log([name, verts, median(times).toFixed(1), part('addMesh').toFixed(2), part('generateAtlas').toFixed(1), part('applyMesh').toFixed(2), hash.slice(0, 16)].join('\t'));
}
await unwrapper.exit();

if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(result, null, 2));
if (arg('compare')) {
    const ref = JSON.parse(fs.readFileSync(arg('compare'), 'utf8'));
    let bad = 0;
    for (const [name, r] of Object.entries(result.cases)) {
        const o = ref.cases[name];
        if (!o) continue;
        const same = o.hash === r.hash;
        if (!same) bad++;
        const pct = (k) => o[k] === undefined ? '' : `${k} ${o[k].toFixed(1)} -> ${r[k].toFixed(1)} (${((r[k] / o[k] - 1) * 100).toFixed(0)}%)`;
        console.log(`${same ? 'same output' : 'OUTPUT DIFFERS'}  ${name}: ${['packAtlas', 'addMesh', 'generateAtlas', 'applyMesh'].map(pct).join(', ')}`);
    }
    console.log(`load ${ref.load.toFixed(1)} -> ${result.load.toFixed(1)}`);
    if (bad) { console.log(`${bad} case(s) with different output`); process.exitCode = 1; }
}
