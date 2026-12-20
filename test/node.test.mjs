// Runs the built node entry (public/build/node.js, xatlas in a worker thread) against real three.js geometries.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import * as THREE from 'three';
import {UVUnwrapper, XAtlasNodeWorker} from '../public/build/node.js';
import {unwrapperTests} from './suite.mjs';

unwrapperTests('node worker', {
    create: async (packOptions) => new UVUnwrapper({BufferAttribute: THREE.BufferAttribute}, packOptions), // loads by itself
    dispose: (u) => u.exit(),
});

test('node worker: a wrong wasm path rejects init instead of waiting forever', async () => {
    const dir = path.dirname(createRequire(import.meta.url).resolve('xatlasjs/package.json'));
    const x = new XAtlasNodeWorker();
    try {
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('init did not settle in 10s')), 10000).unref());
        await assert.rejects(Promise.race([x.init(() => {}, undefined, '/does/not/exist/xatlas.wasm', path.join(dir, 'dist/node/worker.mjs')), timeout]), /xatlas/);
    } finally { await x.dispose(); }
});
