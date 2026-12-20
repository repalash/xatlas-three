import { BaseXAtlas, ProgressCallback } from "./baseXAtlas.js";
import { Worker } from "node:worker_threads";
export declare class XAtlasNodeWorker extends BaseXAtlas {
    worker?: Worker;
    init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, workerFilePath?: string): Promise<void>;
    dispose(): Promise<void>;
}
//# sourceMappingURL=XAtlasNodeWorker.d.ts.map