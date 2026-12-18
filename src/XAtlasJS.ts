// @ts-ignore
import {XAtlasAPI} from "xatlasjs";
import {BaseXAtlas, locateFile} from "./baseXAtlas";

export class XAtlasJS extends BaseXAtlas {

    init(onLoad: () => void, onProgress: ((mode: any, progress: any) => void) | undefined, wasmFilePath: string, _workerFilePath?: string): void {
        if (this.api) return
        this.api = new XAtlasAPI()(
            onLoad,
            locateFile(wasmFilePath),
            onProgress,
        )
    }
}
