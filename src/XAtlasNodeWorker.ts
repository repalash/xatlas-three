import {BaseXAtlas, locateFile, ProgressCallback} from "./baseXAtlas.js";
import {proxy, wrap} from "comlink";
import nodeEndpoint from "comlink/dist/umd/node-adapter";
import {Worker} from "node:worker_threads";

// https://gist.github.com/CatsMiaow/cc07796aee448b391970798d972302e0
export class XAtlasNodeWorker extends BaseXAtlas {
    worker?: Worker

    // Without wasmFilePath the node build of xatlasjs loads the xatlas.wasm next to it.
    async init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, workerFilePath?: string): Promise<void> {
        if (this.api) return
        if (!workerFilePath) throw new Error("xatlas-three: workerFilePath is required");
        const worker = new Worker(workerFilePath);
        this.worker = worker;
        // Errors in the worker (bad path, wasm that fails to load) reject instead of hanging.
        const failed = new Promise<never>((_, reject) => worker.once('error', reject));
        failed.catch(() => undefined);
        // Resolves on load, rejects when the wasm cannot be loaded (that is no worker error, it would wait forever).
        let loaded!: () => void, loadFailed!: (e: unknown) => void;
        const load = new Promise<void>((resolve, reject) => { loaded = resolve; loadFailed = reject; });
        load.catch(() => undefined);
        // @ts-ignore
        this.api = await Promise.race([failed, new (wrap(nodeEndpoint(worker)))(
            proxy(() => { onLoad(); loaded(); }),
            proxy(locateFile(wasmFilePath)),
            // No progress proxy unless asked for: every call is a message the worker cannot answer while xatlas runs.
            onProgress ? proxy(onProgress) : undefined,
            // onError: xatlasjs calls it when the wasm cannot be loaded (older xatlasjs versions ignore it)
            proxy((e: unknown) => loadFailed(new Error('xatlas-three: could not load xatlas.wasm: ' + ((e as Error)?.message ?? e)))),
        )]);
        await Promise.race([failed, load]);
    }

    async dispose(): Promise<void> {
        await super.dispose()
        const worker = this.worker
        this.worker = undefined
        if (worker) await worker.terminate()
    }
}
