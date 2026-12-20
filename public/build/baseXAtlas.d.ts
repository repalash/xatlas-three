export type ProgressCallback = (mode: any, progress: any) => void;
export declare abstract class BaseXAtlas {
    api: any;
    /**
     * Starts loading xatlas. onLoad is called when it is ready; the returned promise rejects if it cannot start.
     */
    abstract init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, workerFilePath?: string): void | Promise<void>;
    /**
     * Frees the worker (if any). The instance cannot be used after this.
     */
    dispose(): Promise<void>;
}
export declare function locateFile(wasmFilePath?: string): (path: string, dir: string) => string | undefined;
//# sourceMappingURL=baseXAtlas.d.ts.map