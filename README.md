# xatlas-three

UV unwrapping and atlas packing for [three.js](https://threejs.org) geometries, with [xatlas](https://github.com/jpcy/xatlas) compiled to WebAssembly ([xatlasjs](https://github.com/repalash/xatlas.js)).

`xatlas-three` cuts each `BufferGeometry` into charts, flattens them and packs them into one atlas, then writes the new UVs back to the geometry. Use it to make a second UV set for lightmaps and AO baking, or to give UVs to a model that has none. It runs xatlas in a web worker (browser), a worker thread (Node.js) or the main thread.

- Packs many geometries into one shared atlas, or several atlases when they do not fit (`userData.xAtlasSubMeshes`).
- Keeps every attribute, morph target and group: vertices on chart seams are split and all data is remapped.
- Indexed and non-indexed geometry, Uint16/Uint32 indices (more than 65,535 vertices), interleaved, normalized and Float16 attributes.
- Needs three.js r168 or newer.

## Install

```sh
npm install xatlas-three three
```

`xatlasjs` (the wasm build) comes with it.

## Example

Browser, xatlas in a web worker. The worker script and the wasm load from a URL: here from jsdelivr, or copy `node_modules/xatlasjs/dist/xatlas.js` and `xatlas.wasm` to your public folder.

```js
import * as THREE from 'three';
import {UVUnwrapper} from 'xatlas-three';

const unwrapper = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute}, {resolution: 2048, padding: 4});
await unwrapper.loadLibrary(
    undefined, // or (mode, progress) => {...}
    'https://cdn.jsdelivr.net/npm/xatlasjs@0.3.0/dist/xatlas.wasm',
    'https://cdn.jsdelivr.net/npm/xatlasjs@0.3.0/dist/xatlas.js',
);

// One atlas for all the meshes, written to the uv1 attribute.
const meshes = [];
scene.traverse(o => o.isMesh && meshes.push(o));
const atlas = await unwrapper.packAtlas(meshes.map(m => m.geometry));
console.log(atlas.width, atlas.height, atlas.atlasCount);

// three.js reads uv1 for a texture with channel = 1.
lightMap.channel = 1;
for (const m of meshes) m.material.lightMap = lightMap;
```

To give UVs to one geometry instead (the old `uv` is moved to `uv1`):

```js
await unwrapper.unwrapGeometry(geometry);
```

Node.js, xatlas in a worker thread. It finds xatlasjs by itself, no `loadLibrary` needed:

```js
import {UVUnwrapper} from 'xatlas-three/node';

const unwrapper = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute});
const atlas = await unwrapper.packAtlas(geometries);
await unwrapper.exit(); // stops the worker thread
```

Without a worker (browser, bundler or Node.js; blocks the thread while it runs):

```js
import {UVUnwrapper} from 'xatlas-three/no-worker';

const unwrapper = new UVUnwrapper({BufferAttribute: THREE.BufferAttribute});
await unwrapper.loadLibrary(undefined); // the wasm is next to the xatlasjs module
```

Demos: [uvs-debug.html](./public/uvs-debug.html) (unwrap and show UVs; `#interleaved`, `#no-worker`), [pack-atlas.html](./public/pack-atlas.html) (a glTF model packed into one atlas).

## API

`new UVUnwrapper({BufferAttribute}, packOptions?, chartOptions?, useNormals = false, timeUnwrap = false, logProgress = false)`

| Method | Does |
|---|---|
| `loadLibrary(onProgress?, wasmUrl?, workerUrl?)` | Loads xatlas. Later calls wait for the same load. |
| `packAtlas(geometries, outputUv = 'uv1', inputUv = 'uv')` | Packs the geometries into one atlas. New UVs go to `outputUv`; the old `uv`, remapped, to `inputUv`. |
| `unwrapGeometry(geometry, outputUv = 'uv', inputUv = 'uv1')` | `packAtlas([geometry])` with the new UVs in `uv`. |
| `dispose()`, `exit()` (node) | Stops the worker. |

Both return an `Atlas`: `width`, `height`, `atlasCount`, `texelsPerUnit`, `geometries` (the same objects, changed in place) and `meshes` (raw xatlas output, with `oldIndexes`: the input vertex of each output vertex). Calls run one at a time; a failed call rejects and the next one still runs.

Options (xatlas defaults unless set):

- `packOptions.resolution`: atlas size in pixels. Without `texelsPerUnit`, xatlas picks a density to get close to it, so the atlas can come out a bit larger or smaller. With both set, the size is exact and charts that do not fit go to more atlases.
- `packOptions.texelsPerUnit`: texels per world unit. Put `geometry.userData.worldScale` (a number or `[x, y, z]`) on geometries whose mesh is scaled, so every mesh gets the same density in world space.
- `packOptions.padding`: pixels between charts. Use 2 to 4 for lightmaps, so bilinear filtering does not bleed.
- `chartOptions.useInputMeshUvs`: reuse the charts of the existing `uv`.
- `useNormals`: use the normals when cutting charts.

With more than one atlas, the index is sorted by (group, atlas), `geometry.groups` are rebuilt to match, and `geometry.userData.xAtlasSubMeshes` lists `{start, count, atlasIndex, materialIndex}` ranges.

## xatlas-three or three.js unwrapUVs

three.js now has its own unwrapper, `unwrapUVs` from `three/addons/utils/unwrapUVs.js` ([three.js#34944](https://github.com/mrdoob/three.js/pull/34944), three 0.187); in [threepipe](https://github.com/repalash/threepipe) it comes with the three.js r187 lane. Both make lightmap UVs; they trade speed for packing:

| | three.js `unwrapUVs` | xatlas-three |
|---|---|---|
| Runs | synchronously, main thread | async; web worker, worker thread or main thread |
| Size | about 5 KB gzip minified, pure JS | about 69 KB gzip wasm + 12 KB JS |
| Speed (17 models) | faster: 13x in lightmap mode, 4.4x in normal mode (geometric mean) | slower, but can run off the main thread |
| Atlas use (17 models) | 37% (lightmap) to 40% (normal) of the atlas covered | 53% covered, fewer charts; 1.17x the texel density in the same 2048² atlas |
| Atlas | one square atlas, fixed size | one or more atlases, size from `resolution` / `texelsPerUnit` |
| Input | an `Object3D` hierarchy, in world space | a list of `BufferGeometry` (scale with `userData.worldScale`) |

Use `unwrapUVs` for quick UVs at load time; use xatlas-three when texel use matters (baking at a fixed resolution) or when the work must not block the page. Numbers for 17 models: [benchmark report](https://files.threepipe.org/s/report/xatlas-housekeeping/report.md).

## Development

```sh
npm install
npm run build            # public/build: index.js (worker), node.js, no-worker.js
npm test                 # node tests, worker and no-worker
npm run test:browser     # the demo pages in headless Chromium (needs playwright)
npm run test:types
npm run bench            # packAtlas timings through the node worker
npm start                # dev server with the demo pages
```

`xatlasjs` is built in [xatlas.js](https://github.com/repalash/xatlas.js).

## Changelog

### 0.3.0
- Requires three.js r168+. `packAtlas` writes to `uv1` by default (was `uv2`, which three.js r151+ does not read); `unwrapGeometry` moves the old uvs to `uv1` (was `uv2`). Pass `'uv2'` for the old behaviour.
- Fixes: meshes with more than 65,535 vertices (#1); a failed unwrap no longer blocks every later call; groups stay correct with several atlases; morph attributes, non-indexed geometry, interleaved and non-float attributes (#10, #11), Float16 attributes, tangents (#4).
- Node.js entry `xatlas-three/node` (#9, #12), a working `xatlas-three/no-worker` entry, `dispose()`; `exit()` now returns.
- A worker or wasm that fails to load rejects `loadLibrary` instead of hanging.
- Faster: 7% end to end in Chromium (geometric mean, 17 models), 11-22% in Node.js (xatlasjs 0.3.0, attribute remap without getComponent, results transferred from the worker).
- Types work with `moduleResolution: nodenext`; the npm package no longer ships `.idea/` and tests.

### 0.2.1
- Update xatlasjs to 0.2.0
- `packAtlas` and `unwrapGeometry` return the `Atlas` object instead of the list of geometries. Use `atlas.geometries` to get the list of geometries.
- Any subMesh data (in case of multiple sub-atlas), is saved to `userData.xAtlasSubMeshes` of the geometry.
- Throws error in-case of invalid inputs.

### 0.1.0
- Initial release
