import { BaseUVUnwrapper } from "./UVUnwrapper.js";
export { BaseUVUnwrapper } from "./UVUnwrapper.js";
export type { Class, PackOptions, ChartOptions, Atlas, SubMesh, UvAttributeName } from "./UVUnwrapper.js";
export { XAtlasNodeWorker } from "./XAtlasNodeWorker.js";
export { BaseXAtlas } from "./baseXAtlas.js";
export declare class UVUnwrapper extends BaseUVUnwrapper {
    protected _createXAtlas(): any;
    constructor(...args: ConstructorParameters<typeof BaseUVUnwrapper>);
    /**
     * Stops the worker thread, so node can exit. Same as dispose().
     */
    exit(): Promise<void>;
}
//# sourceMappingURL=node.d.ts.map