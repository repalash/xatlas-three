import {BaseXAtlas, locateFile, ProgressCallback} from "./baseXAtlas.js";
import {proxy, wrap} from "comlink";

export class XAtlasWebWorker extends BaseXAtlas {
    worker?: Worker

    async init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, workerFilePath?: string): Promise<void> {
        if (this.api) return
        if (!workerFilePath) throw new Error("xatlas-three: workerFilePath is required");
        // The worker runs from a blob url, so xatlasjs cannot find the wasm by itself: default to the one next to the worker script.
        if (!wasmFilePath) wasmFilePath = new URL('xatlas.wasm', new URL(workerFilePath, location.href)).href;
        // Load through a blob url so the worker script can come from another origin (e.g. a CDN).
        const res = await fetch(workerFilePath);
        if (!res.ok) throw new Error(`xatlas-three: could not fetch ${workerFilePath}: ${res.status}`);
        const workerUrl = URL.createObjectURL(await res.blob());
        const worker = new Worker(workerUrl, {type: 'module'});
        this.worker = worker;
        // Errors in the worker (bad script, wasm that fails to load) reject instead of hanging.
        const failed = new Promise<never>((_, reject) => worker.addEventListener('error', e => reject(e.error || new Error(e.message)), {once: true}));
        failed.catch(() => undefined);
        try {
            // @ts-ignore
            this.api = await Promise.race([failed, new (wrap(worker))(
                proxy(onLoad),
                proxy(locateFile(wasmFilePath)),
                // No progress proxy unless asked for: every call is a message the worker cannot answer while xatlas runs.
                onProgress ? proxy(onProgress) : undefined,
            )]);
        } finally {
            URL.revokeObjectURL(workerUrl);
        }
    }

    async dispose(): Promise<void> {
        await super.dispose()
        this.worker?.terminate()
        this.worker = undefined
    }
}
