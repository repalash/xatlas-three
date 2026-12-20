import { BaseXAtlas, ProgressCallback } from "./baseXAtlas.js";
/**
 * xatlas in this thread (no worker), from the xatlasjs main thread module:
 * dist/xatlas.mjs in browsers and bundlers, dist/node/index.mjs in node.
 */
export declare class XAtlasJS extends BaseXAtlas {
    /**
     * @param wasmFilePath - url or path of xatlas.wasm. Default: next to the xatlasjs module.
     */
    init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, _workerFilePath?: string): Promise<void>;
}
//# sourceMappingURL=XAtlasJS.d.ts.map