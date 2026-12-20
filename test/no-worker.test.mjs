// Runs the built no-worker entry (public/build/no-worker.js, xatlas in this thread) against real three.js geometries.
// In node, its xatlasjs import resolves to xatlasjs/dist/node/index.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {UVUnwrapper, XAtlasJS} from '../public/build/no-worker.js';
import {unwrapperTests} from './suite.mjs';

unwrapperTests('no worker', {
    create: async (packOptions) => {
        const u = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute}, packOptions);
        await u.loadLibrary(undefined); // xatlasjs finds its wasm
        return u;
    },
    dispose: (u) => u.dispose(),
});

test('no-worker: xatlas runs in this thread', async () => {
    const u = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute});
    try {
        await u.loadLibrary(undefined);
        assert.ok(u['xAtlas'] instanceof XAtlasJS);
        assert.equal(u['xAtlas'].api.loaded, true);
    } finally { await u.dispose(); }
});

test('no-worker: a wrong wasm path rejects loadLibrary', async () => {
    const u = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute});
    await assert.rejects(u.loadLibrary(undefined, '/does/not/exist/xatlas.wasm'));
});
