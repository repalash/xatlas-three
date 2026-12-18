// The unwrapper tests, shared by the node worker entry (node.test.mjs) and the no-worker entry (no-worker.test.mjs).
import {describe, test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {mergeVertices, interleaveAttributes} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Every attribute has the same count, indices are in range, output uvs are in [0, 1]. */
function checkGeometry(g, uvName) {
    const count = g.attributes.position.count;
    for (const [k, a] of Object.entries(g.attributes)) assert.equal(a.count, count, `attribute ${k} count`);
    for (const [k, list] of Object.entries(g.morphAttributes)) for (const a of list) assert.equal(a.count, count, `morph ${k} count`);
    const index = g.index.array;
    for (let i = 0; i < index.length; i++) assert.ok(index[i] < count, 'index in range');
    const uv = g.attributes[uvName];
    assert.ok(uv, `${uvName} written`);
    for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i), v = uv.getY(i);
        assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1, `uv ${i} = ${u},${v}`);
    }
}

/** Positions after unwrapping, per triangle corner, must be the same as before (same triangles, same order). */
function cornerPositions(g) {
    const p = g.attributes.position, idx = g.index ? g.index.array : null, out = [];
    const n = idx ? idx.length : p.count;
    for (let i = 0; i < n; i++) { const v = idx ? idx[i] : i; out.push([p.getX(v), p.getY(v), p.getZ(v)].map(x => +x.toFixed(5)).join()); }
    return out;
}
function sameTriangles(a, b) {
    const key = (c, t) => c.slice(t, t + 3).sort().join('|');
    const ka = [], kb = [];
    for (let t = 0; t < a.length; t += 3) ka.push(key(a, t));
    for (let t = 0; t < b.length; t += 3) kb.push(key(b, t));
    assert.deepEqual(kb.sort(), ka.sort());
}

/**
 * Adds the tests in a describe block.
 * @param name - name of the block
 * @param create - (packOptions) => Promise of a loaded unwrapper
 * @param dispose - (unwrapper) => Promise, frees it
 */
export function unwrapperTests(name, {create, dispose}) {
    describe(name, () => {
        let unwrapper;
        before(async () => { unwrapper = await create({resolution: 512}); });
        after(() => dispose(unwrapper));

        test('unwrapGeometry writes uv', async () => {
            const g = new THREE.SphereGeometry(1, 32, 16);
            const before = cornerPositions(g);
            const atlas = await unwrapper.unwrapGeometry(g);
            assert.equal(atlas.geometries[0], g);
            checkGeometry(g, 'uv');
            sameTriangles(before, cornerPositions(g));
        });

        test('packAtlas writes uv2 by default and keeps uv', async () => {
            const g = new THREE.TorusKnotGeometry(1, 0.3, 64, 8);
            await unwrapper.packAtlas([g]);
            checkGeometry(g, 'uv2');
            assert.ok(g.attributes.uv);
        });

        test('packAtlas can write uv1 (three r151+ name of the second uv set)', async () => {
            const g = new THREE.BoxGeometry(1, 1, 1);
            await unwrapper.packAtlas([g], 'uv1');
            checkGeometry(g, 'uv1');
        });

        test('several geometries share one atlas', async () => {
            const a = new THREE.BoxGeometry(1, 1, 1), b = new THREE.SphereGeometry(0.5, 16, 8);
            const atlas = await unwrapper.packAtlas([a, b]);
            assert.equal(atlas.meshCount, 2);
            assert.equal(atlas.geometries.length, 2);
            checkGeometry(a, 'uv2'); checkGeometry(b, 'uv2');
        });

        test('interleaved attributes (#10)', async () => {
            const g = new THREE.SphereGeometry(1, 16, 8);
            const before = cornerPositions(g);
            const keys = Object.keys(g.attributes);
            interleaveAttributes(keys.map(k => g.attributes[k])).forEach((a, i) => g.setAttribute(keys[i], a));
            await unwrapper.unwrapGeometry(g);
            checkGeometry(g, 'uv');
            sameTriangles(before, cornerPositions(g));
        });

        test('normalized Int16 normals and tangents are remapped (#4)', async () => {
            const g = new THREE.SphereGeometry(1, 16, 8);
            g.computeTangents();
            const n = g.attributes.normal;
            const n16 = new THREE.BufferAttribute(new Int16Array(n.count * 3), 3, true);
            for (let i = 0; i < n.count; i++) n16.setXYZ(i, n.getX(i), n.getY(i), n.getZ(i));
            g.setAttribute('normal', n16);
            await unwrapper.unwrapGeometry(g);
            checkGeometry(g, 'uv');
            assert.equal(g.attributes.tangent.count, g.attributes.position.count);
        });

        test('more than 65535 vertices (#1)', async () => {
            const g = mergeVertices(new THREE.SphereGeometry(1, 300, 300)); // ~90k vertices, Uint32 index
            assert.ok(g.attributes.position.count > 65535);
            const before = cornerPositions(g);
            await unwrapper.unwrapGeometry(g);
            checkGeometry(g, 'uv');
            sameTriangles(before, cornerPositions(g));
        });

        test('non-indexed geometry', async () => {
            const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
            const before = cornerPositions(g);
            await unwrapper.unwrapGeometry(g);
            checkGeometry(g, 'uv');
            sameTriangles(before, cornerPositions(g));
        });

        test('morph attributes are remapped', async () => {
            const g = new THREE.SphereGeometry(1, 16, 8);
            g.morphAttributes.position = [g.attributes.position.clone()];
            await unwrapper.unwrapGeometry(g);
            checkGeometry(g, 'uv');
        });

        test('groups still cover the index after unwrapping into several atlases', async () => {
            const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4); // 6 groups, one per side
            const u = await create({resolution: 16, texelsPerUnit: 64, padding: 1});
            try {
                const before = g.groups.map(gr => cornerPositions(g).slice(gr.start, gr.start + gr.count));
                const atlas = await u.unwrapGeometry(g);
                assert.ok(atlas.atlasCount > 1, 'test needs more than one atlas');
                checkGeometry(g, 'uv');
                const after = cornerPositions(g);
                g.groups.forEach((gr, i) => sameTriangles(before[i], after.slice(gr.start, gr.start + gr.count)));
                const subs = g.userData.xAtlasSubMeshes;
                assert.ok(subs && subs.length > 1);
                assert.equal(subs.reduce((s, x) => s + x.count, 0), g.index.count);
            } finally { await dispose(u); }
        });

        test('a failed unwrap does not block the next one', async () => {
            const bad = new THREE.BufferGeometry(); // no position
            await assert.rejects(unwrapper.unwrapGeometry(bad));
            const g = new THREE.BoxGeometry(1, 1, 1);
            await unwrapper.unwrapGeometry(g);
            checkGeometry(g, 'uv');
        });

        test('concurrent calls are serialized', async () => {
            const gs = [0, 1, 2].map(() => new THREE.SphereGeometry(1, 12, 6));
            await Promise.all(gs.map(g => unwrapper.unwrapGeometry(g)));
            gs.forEach(g => checkGeometry(g, 'uv'));
        });
    });
}
