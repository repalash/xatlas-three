# Changelog

## 0.3.0
- Requires three.js r168+. `packAtlas` writes to `uv1` by default (was `uv2`, which three.js r151+ does not read); `unwrapGeometry` moves the old uvs to `uv1` (was `uv2`). Pass `'uv2'` for the old behaviour.
- Fixes: meshes with more than 65,535 vertices (#1); a failed unwrap no longer blocks every later call; groups stay correct with several atlases; morph attributes, non-indexed geometry, interleaved and non-float attributes (#10, #11), Float16 attributes, tangents (#4).
- Node.js entry `xatlas-three/node` (#9, #12), a working `xatlas-three/no-worker` entry, `dispose()`; `exit()` now returns.
- A worker or wasm that fails to load rejects `loadLibrary` instead of hanging.
- Faster: 7% end to end in Chromium (geometric mean, 17 models), 11-22% in Node.js (xatlasjs 0.3.0, attribute remap without getComponent, results transferred from the worker).
- Types work with `moduleResolution: nodenext`; the npm package no longer ships `.idea/` and tests.

## 0.2.1
- Update xatlasjs to 0.2.0
- `packAtlas` and `unwrapGeometry` return the `Atlas` object instead of the list of geometries. Use `atlas.geometries` to get the list of geometries.
- Any subMesh data (in case of multiple sub-atlas), is saved to `userData.xAtlasSubMeshes` of the geometry.
- Throws error in-case of invalid inputs.

## 0.1.0
- Initial release
