// Runs the demo page public/uvs-debug.html in headless Chromium, with each variant (#interleaved, #no-worker).
// Needs playwright (not a dependency) and a build (npm run build).
// The CDN urls of xatlasjs and three in the page are served from node_modules, to test the local versions.
// Pass --cdn to load them from the CDN instead.
// Usage: npm run test:browser [-- --cdn] [-- --variants=,interleaved]
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {serve} from './static-server.mjs';

const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const useCdn = process.argv.includes('--cdn');
const variantsArg = process.argv.find(a => a.startsWith('--variants='));
const variants = variantsArg ? variantsArg.slice(11).split(',') : ['', 'interleaved', 'no-worker', 'interleaved,no-worker'];
const geometryCount = 9; // test() calls in uvs-debug.html

// CDN url -> local file
const local = [
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/xatlasjs@[^/]+\/(.*)$/, path.join(root, 'node_modules/xatlasjs')],
    [/^https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, path.join(root, 'node_modules/three')],
];
const types = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm'};

const server = await serve(root);
const browser = await chromium.launch();
let failed = false;
try {
    for (const variant of variants) {
        const page = await browser.newPage();
        const errors = [];
        page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`console.${m.type()}: ${m.text()}`); });
        page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
        page.on('requestfailed', r => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
        page.on('response', r => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
        if (!useCdn) await page.context().route(/^https:\/\/cdn\.jsdelivr\.net\//, async route => {
            const url = route.request().url();
            for (const [re, dir] of local) {
                const m = url.match(re);
                if (!m) continue;
                const file = path.join(dir, m[1]);
                if (fs.existsSync(file)) return route.fulfill({body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream'});
                return route.fulfill({status: 404, body: 'not in node_modules: ' + file});
            }
            return route.continue();
        });
        const name = 'uvs-debug.html' + (variant ? '#' + variant : '');
        let result = null;
        try {
            const pageError = new Promise(resolve => page.once('pageerror', () => resolve(null))); // stop waiting
            await page.goto(`${server.url}/public/${name}`);
            result = await Promise.race([
                page.waitForFunction(() => window.uvsDebugResult, null, {timeout: 60000}).then(h => h.jsonValue()),
                pageError,
            ]);
        } catch (e) {
            errors.push('timeout or navigation error: ' + e.message.split('\n')[0]);
        }
        const unwrapped = result ? result.geometries.filter(g => g.uvsInRange && g.vertexCount > 0).length : 0;
        const ok = !errors.length && result && !result.error && unwrapped === geometryCount && result.worker === !variant.includes('no-worker');
        if (!ok) failed = true;
        console.log(`${ok ? 'ok' : 'not ok'} - ${name}: ${result ? `${unwrapped}/${geometryCount} geometries unwrapped, worker: ${result.worker}${result.error ? ', error: ' + result.error : ''}` : 'no result'}`);
        for (const e of errors) console.log('    ' + e);
        await page.close();
    }

    // pack-atlas.html: a glTF model (fetched from github) packed into one atlas, rendered with WebGL.
    {
        const page = await browser.newPage();
        const errors = [];
        page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });
        page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
        if (!useCdn) await page.context().route(/^https:\/\/cdn\.jsdelivr\.net\//, async route => {
            const url = route.request().url();
            for (const [re, dir] of local) {
                const m = url.match(re);
                if (!m) continue;
                const file = path.join(dir, m[1]);
                if (fs.existsSync(file)) return route.fulfill({body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream'});
                return route.fulfill({status: 404, body: 'not in node_modules: ' + file});
            }
            return route.continue();
        });
        await page.goto(`${server.url}/public/pack-atlas.html`);
        const r = await page.waitForFunction(() => window.packAtlasResult, null, {timeout: 120000}).then(h => h.jsonValue()).catch(e => ({error: e.message.split('\n')[0]}));
        const ok = !errors.length && r.geometries > 0 && r.uvsInRange && r.width > 0;
        if (!ok) failed = true;
        console.log(`${ok ? 'ok' : 'not ok'} - pack-atlas.html: ${JSON.stringify(r)}`);
        for (const e of errors) console.log('    ' + e);
        await page.close();
    }

    // loadLibrary of the web worker variant: relative wasm path, no wasm path, wrong wasm path.
    const loadCases = [
        ['relative wasm path', `'../node_modules/xatlasjs/dist/xatlas.wasm'`, true],
        ['no wasm path (next to the worker)', 'undefined', true],
        ['wrong wasm path rejects', `'../does/not/exist/xatlas.wasm'`, false],
    ];
    for (const [name, wasm, shouldLoad] of loadCases) {
        const page = await browser.newPage();
        const html = `<!DOCTYPE html><script type="importmap">{"imports": {"three": "../node_modules/three/build/three.module.js", "xatlas-three": "./build/index.js"}}</script>
<script type="module">
import * as THREE from 'three';
import {UVUnwrapper} from 'xatlas-three';
const u = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute});
const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('loadLibrary did not settle in 15s')), 15000));
try {
    await Promise.race([u.loadLibrary(undefined, ${wasm}, '../node_modules/xatlasjs/dist/xatlas.js'), timeout]);
    const atlas = await u.unwrapGeometry(new THREE.SphereGeometry(1, 16, 8));
    window.loadResult = {loaded: true, width: atlas.width};
} catch (e) { window.loadResult = {loaded: false, error: String(e)}; }
</script>`;
        await page.route(`${server.url}/public/load-test.html`, route => route.fulfill({body: html, contentType: 'text/html'}));
        await page.goto(`${server.url}/public/load-test.html`);
        const r = await page.waitForFunction(() => window.loadResult, null, {timeout: 30000}).then(h => h.jsonValue()).catch(e => ({error: e.message}));
        const ok = shouldLoad ? r.loaded === true && r.width > 0 : r.loaded === false && /xatlas/.test(r.error);
        if (!ok) failed = true;
        console.log(`${ok ? 'ok' : 'not ok'} - loadLibrary, ${name}: ${JSON.stringify(r)}`);
        await page.close();
    }
} finally {
    await browser.close();
    await server.close();
}
console.log(failed ? 'FAILED' : 'PASSED');
process.exit(failed ? 1 : 0);
