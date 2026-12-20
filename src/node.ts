import {BaseUVUnwrapper} from "./UVUnwrapper.js";
export {BaseUVUnwrapper} from "./UVUnwrapper.js";
export type {Class, PackOptions, ChartOptions, Atlas, SubMesh, UvAttributeName} from "./UVUnwrapper.js";
import {XAtlasNodeWorker} from "./XAtlasNodeWorker.js";
export {XAtlasNodeWorker} from "./XAtlasNodeWorker.js";
export {BaseXAtlas} from "./baseXAtlas.js";
import {createRequire} from "node:module";
import path from "node:path";

export class UVUnwrapper extends BaseUVUnwrapper{
    protected _createXAtlas(): any {
        return new XAtlasNodeWorker()
    }

    constructor(...args: ConstructorParameters<typeof BaseUVUnwrapper>) {
        super(...args);

        // https://stackoverflow.com/questions/54977743/do-require-resolve-for-es-modules
        const require = createRequire(import.meta.url);
        const pathName = path.dirname(require.resolve('xatlasjs/package.json'));

        // Make sure to wait for the library to load before unwrapping.
        this.loadLibrary(
            undefined,
            `${pathName}/dist/node/xatlas.wasm`,
            `${pathName}/dist/node/worker.mjs`,
        ).catch(e => console.error('xatlas-three: failed to load xatlasjs', e)); // packAtlas awaits it again and throws

    }

    /**
     * Stops the worker thread, so node can exit. Same as dispose().
     */
    exit(): Promise<void> {
        return this.dispose();
    }
}
