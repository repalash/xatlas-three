export type ProgressCallback = (mode: any, progress: any) => void

export abstract class BaseXAtlas {
    api: any

    /**
     * Starts loading xatlas. onLoad is called when it is ready; the returned promise rejects if it cannot start.
     */
    abstract init(onLoad: () => void, onProgress: ProgressCallback | undefined, wasmFilePath?: string, workerFilePath?: string): void | Promise<void>

    /**
     * Frees the worker (if any). The instance cannot be used after this.
     */
    async dispose(): Promise<void> {
        this.api = undefined
    }
}

// locateFile for emscripten: our wasm path for xatlas.wasm, the default (dir + path) for anything else.
// Without a wasm path xatlasjs uses its default for xatlas.wasm too.
export function locateFile(wasmFilePath?: string) {
    return (path: string, dir: string) => (path === "xatlas.wasm" ? wasmFilePath : dir + path)
}
