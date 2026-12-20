import {BaseXAtlas, locateFile, ProgressCallback} from "./baseXAtlas.js";
import {proxy, wrap} from "comlink";

export class XAtlasWebWorker extends BaseXAtlas {
    worker?: Worker

    async init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, workerFilePath?: string): Promise<void> {
        if (this.api) return
        if (!workerFilePath) throw new Error("xatlas-three: workerFilePath is required");
        // The worker runs from a blob url: a relative wasm path is resolved against the page here (in the worker it
        // is an invalid url), and without one xatlasjs cannot find the wasm, so take the one next to the worker script.
        wasmFilePath = wasmFilePath ? new URL(wasmFilePath, location.href).href : new URL('xatlas.wasm', new URL(workerFilePath, location.href)).href;
        // Load through a blob url so the worker script can come from another origin (e.g. a CDN).
        const res = await fetch(workerFilePath);
        if (!res.ok) throw new Error(`xatlas-three: could not fetch ${workerFilePath}: ${res.status}`);
        const workerUrl = URL.createObjectURL(await res.blob());
        const worker = new Worker(workerUrl, {type: 'module'});
        this.worker = worker;
        // Errors in the worker (bad script, wasm that fails to load) reject instead of hanging.
        const failed = new Promise<never>((_, reject) => worker.addEventListener('error', e => reject(e.error || new Error(e.message)), {once: true}));
        failed.catch(() => undefined);
        // Resolves on load, rejects when the wasm cannot be loaded (that is no worker error, it would wait forever).
        let loaded!: () => void, loadFailed!: (e: unknown) => void;
        const load = new Promise<void>((resolve, reject) => { loaded = resolve; loadFailed = reject; });
        load.catch(() => undefined);
        try {
            // @ts-ignore
            this.api = await Promise.race([failed, new (wrap(worker))(
                proxy(() => { onLoad(); loaded(); }),
                proxy(locateFile(wasmFilePath)),
                // No progress proxy unless asked for: every call is a message the worker cannot answer while xatlas runs.
                onProgress ? proxy(onProgress) : undefined,
                // onError: xatlasjs calls it when the wasm cannot be loaded (older xatlasjs versions ignore it)
                proxy((e: unknown) => loadFailed(new Error('xatlas-three: could not load xatlas.wasm: ' + ((e as Error)?.message ?? e)))),
            )]);
            await Promise.race([failed, load]);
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
