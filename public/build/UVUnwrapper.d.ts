import type { BufferGeometry, BufferAttribute } from "three";
import type { BaseXAtlas } from "./baseXAtlas.js";
export type Class<T> = new (...args: any[]) => T;
/**
 * Name of a uv attribute. three.js r151+ reads the second uv set from `uv1` (it was `uv2` before).
 */
export type UvAttributeName = 'uv' | 'uv1' | 'uv2' | 'uv3' | (string & {});
export interface ChartOptions {
    maxIterations?: number;
    straightnessWeight?: number;
    textureSeamWeight?: number;
    useInputMeshUvs?: boolean;
    maxChartArea?: number;
    normalDeviationWeight?: number;
    maxCost?: number;
    roundnessWeight?: number;
    maxBoundaryLength?: number;
    normalSeamWeight?: number;
    fixWinding?: boolean;
}
export interface PackOptions {
    maxChartSize?: number;
    padding?: number;
    bilinear?: boolean;
    createImage?: boolean;
    rotateCharts?: boolean;
    rotateChartsToAxis?: boolean;
    blockAlign?: boolean;
    resolution?: number;
    bruteForce?: boolean;
    texelsPerUnit?: number;
}
/**
 * A range of the index buffer that is in one atlas (and, for geometries with groups, one group).
 * start and count are in indices, like three.js groups.
 */
export interface SubMesh {
    start: number;
    count: number;
    /** -1 for faces xatlas ignored */
    atlasIndex: number;
    /** materialIndex of the group the range is in, when the geometry has groups */
    materialIndex?: number;
}
type IndexArray = Uint16Array | Uint32Array;
export interface Atlas {
    width: number;
    height: number;
    atlasCount: number;
    meshCount: number;
    texelsPerUnit: number;
    geometries: (BufferGeometry & {
        userData: BufferGeometry['userData'] & {
            xAtlasSubMeshes?: SubMesh[];
        };
    })[];
    meshes: {
        mesh: string;
        vertex: {
            vertices: Float32Array;
            normals?: Float32Array;
            coords?: Float32Array;
            coords1?: Float32Array;
        };
        index?: IndexArray;
        oldIndexes: IndexArray;
        /** input face (triangle) of each output triangle */
        faceIndexes?: IndexArray;
        subMeshes?: SubMesh[];
    }[];
}
/**
 * Base class for unwrapping three.js geometries using xatlas. Check the usage guide at https://github.com/repalash/xatlas-three
 * @license
 * Copyright 2022 repalash
 * SPDX-License-Identifier: MIT
 */
export declare abstract class BaseUVUnwrapper {
    THREE: {
        BufferAttribute: Class<BufferAttribute>;
    };
    packOptions: PackOptions;
    chartOptions: ChartOptions;
    useNormals: boolean;
    timeUnwrap: boolean;
    logProgress: boolean;
    protected xAtlas: BaseXAtlas;
    /**
     *
     * @param THREE - for reference to BufferAttribute
     * @param packOptions - options for packing
     * @param chartOptions - options for unwrapping
     * @param useNormals - If true, will use the normals to calculate the uv
     * @param timeUnwrap - Logs the time taken to unwrap geometries
     * @param logProgress - Logs the unwrapping progress
     */
    constructor(THREE: {
        BufferAttribute: Class<BufferAttribute>;
    }, packOptions?: PackOptions, chartOptions?: ChartOptions, useNormals?: boolean, timeUnwrap?: boolean, logProgress?: boolean);
    private _libraryPromise;
    /**
     * Loads xatlas (the worker and the wasm). Call once before packAtlas; later calls wait for the same load.
     * @param onProgress - called with (mode, progress) while xatlas runs. Leave it out if not needed: progress calls from a worker are messages.
     * @param wasmFilePath - url or path of xatlas.wasm. Default: next to the worker script (web worker), next to the xatlasjs module (no worker), found by itself (node).
     * @param workerFilePath - url or path of the xatlasjs worker script (not used without a worker)
     */
    loadLibrary(onProgress?: (mode: any, progress: any) => void, wasmFilePath?: string, workerFilePath?: string): Promise<void>;
    private _queue;
    /**
     * Pack multiple geometry into a single atlas
     * Writes to the uv1 attribute of the geometry by default (the second uv set in three.js, used by lightMap/aoMap with texture.channel = 1). Use outputUv to specify the attribute to write to
     * Note that the node/meshes are three.js Geometries, not three.js Meshes/Object3D
     * The geometries are changed in place: vertices on chart seams are split, so every attribute, morph attribute and the index are rewritten.
     * @param nodeList - list of geometries to unwrap
     * @param outputUv - Attribute to write the output uv to
     * @param inputUv - Attribute to write the input uv (the geometry's `uv`, remapped) to (without a `uv`, the new uvs)
     */
    packAtlas(nodeList: BufferGeometry[], outputUv?: UvAttributeName, inputUv?: UvAttributeName): Promise<Atlas>;
    private _packAtlas;
    private _applyMesh;
    private _regroup;
    /**
     * Unwraps a geometry to generate uv
     * Writes to the uv attribute of the geometry by default. Use outputUv to specify the attribute to write to
     * @param geometry
     * @param outputUv
     * @param inputUv
     */
    unwrapGeometry(geometry: BufferGeometry, outputUv?: UvAttributeName, inputUv?: UvAttributeName): Promise<Atlas>;
    /**
     * Stops the worker and frees xatlas. Waits for running unwraps. Call loadLibrary again to use the unwrapper after this.
     */
    dispose(): Promise<void>;
    protected abstract _createXAtlas(): any;
}
export {};
//# sourceMappingURL=UVUnwrapper.d.ts.map