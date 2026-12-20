import {BaseUVUnwrapper} from "./UVUnwrapper.js";
import {XAtlasWebWorker} from "./XAtlasWebWorker.js";

export class UVUnwrapper extends BaseUVUnwrapper{
    protected _createXAtlas(): any {
        return new XAtlasWebWorker()
    }
}
