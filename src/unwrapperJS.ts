import {BaseUVUnwrapper} from "./UVUnwrapper.js";
import {XAtlasJS} from "./XAtlasJS.js";

export class UVUnwrapper extends BaseUVUnwrapper{
    protected _createXAtlas() {
        return new XAtlasJS()
    }

}
