// Type check only (npm run test:types): every entry resolves to its .d.ts through the exports map.
import {BufferAttribute, BufferGeometry} from 'three';
import {UVUnwrapper, type PackOptions, type Atlas as WebAtlas, type SubMesh} from 'xatlas-three';
import {UVUnwrapper as NodeUVUnwrapper, type Atlas as NodeAtlas} from 'xatlas-three/node';
import {UVUnwrapper as JSUVUnwrapper, XAtlasJS, type Atlas} from 'xatlas-three/no-worker';

const packOptions: PackOptions = {resolution: 1024};
const web = new UVUnwrapper({BufferAttribute}, packOptions);
const node = new NodeUVUnwrapper({BufferAttribute});
const js = new JSUVUnwrapper({BufferAttribute});

export async function run(g: BufferGeometry) {
    await web.loadLibrary(undefined, 'xatlas.wasm', 'xatlas.js');
    await js.loadLibrary(undefined);
    const atlas: Atlas = await js.packAtlas([g], 'uv1');
    atlas.geometries[0].userData.xAtlasSubMeshes?.map(s => s.atlasIndex);
    const a: WebAtlas = await web.packAtlas([g]), b: NodeAtlas = await node.packAtlas([g]);
    const subs: SubMesh[] | undefined = a.geometries[0].userData.xAtlasSubMeshes ?? b.geometries[0].userData.xAtlasSubMeshes;
    await node.exit();
    return [new XAtlasJS(), subs];
}
