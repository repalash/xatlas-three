import { BaseXAtlas, ProgressCallback } from "./baseXAtlas.js";
export declare class XAtlasWebWorker extends BaseXAtlas {
    worker?: Worker;
    init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, workerFilePath?: string): Promise<void>;
    dispose(): Promise<void>;
}
//# sourceMappingURL=XAtlasWebWorker.d.ts.map