import type {BufferGeometry, BufferAttribute, InterleavedBufferAttribute, TypedArray} from "three";
import type {BaseXAtlas} from "./baseXAtlas.js";

export type Class<T> = new (...args: any[]) => T

/**
 * Name of a uv attribute. three.js r151+ reads the second uv set from `uv1` (it was `uv2` before).
 */
export type UvAttributeName = 'uv' | 'uv1' | 'uv2' | 'uv3' | (string & {})

export interface ChartOptions {
    maxIterations?: number,
    straightnessWeight?: number,
    textureSeamWeight?: number,
    useInputMeshUvs?: boolean,
    maxChartArea?: number,
    normalDeviationWeight?: number,
    maxCost?: number,
    roundnessWeight?: number,
    maxBoundaryLength?: number,
    normalSeamWeight?: number,
    fixWinding?: boolean
}

export interface PackOptions {
    maxChartSize?: number,
    padding?: number,
    bilinear?: boolean,
    createImage?: boolean,
    rotateCharts?: boolean,
    rotateChartsToAxis?: boolean,
    blockAlign?: boolean,
    resolution?: number,
    bruteForce?: boolean,
    texelsPerUnit?: number
}

/**
 * A range of the index buffer that is in one atlas (and, for geometries with groups, one group).
 * start and count are in indices, like three.js groups.
 */
export interface SubMesh {
    start: number,
    count: number,
    /** -1 for faces xatlas ignored */
    atlasIndex: number,
    /** materialIndex of the group the range is in, when the geometry has groups */
    materialIndex?: number,
}

type IndexArray = Uint16Array | Uint32Array

// Index as Uint16Array or Uint32Array (other arrays are copied to Uint32Array). A non-indexed geometry gets 0..n-1.
function getIndexArray(index: BufferAttribute | null, vertexCount: number): IndexArray {
    if (!index) {
        const array = new Uint32Array(vertexCount);
        for (let i = 0; i < vertexCount; i++) array[i] = i;
        return array;
    }
    if (index.array instanceof Uint16Array || index.array instanceof Uint32Array) return index.array;
    const array = new Uint32Array(index.count);
    for (let i = 0, l = array.length; i < l; i++) array[i] = index.getX(i);
    return array;
}

// out item i = src item indexes[i]. Items are itemSize values, item k starts at src[k * stride + offset].
function gatherItems(out: TypedArray, src: ArrayLike<number>, indexes: ArrayLike<number>, itemSize: number, stride: number, offset: number) {
    const n = indexes.length;
    if (itemSize === 3 && stride === 3) {
        for (let i = 0, j = 0; i < n; i++, j += 3) {
            const k = indexes[i] * 3;
            out[j] = src[k]; out[j + 1] = src[k + 1]; out[j + 2] = src[k + 2];
        }
    } else if (itemSize === 2 && stride === 2) {
        for (let i = 0, j = 0; i < n; i++, j += 2) {
            const k = indexes[i] * 2;
            out[j] = src[k]; out[j + 1] = src[k + 1];
        }
    } else if (itemSize === 4 && stride === 4) {
        for (let i = 0, j = 0; i < n; i++, j += 4) {
            const k = indexes[i] * 4;
            out[j] = src[k]; out[j + 1] = src[k + 1]; out[j + 2] = src[k + 2]; out[j + 3] = src[k + 3];
        }
    } else {
        for (let i = 0, j = 0; i < n; i++) {
            const k = indexes[i] * stride + offset;
            for (let c = 0; c < itemSize; c++, j++) out[j] = src[k + c];
        }
    }
}

// Returns a Float32 version of the given attribute array. Creates a new array if the attribute
// is non-float32, normalized or interleaved.
function getAttributeArray(attr: BufferAttribute | InterleavedBufferAttribute): Float32Array {
    const isInterleaved = (attr as InterleavedBufferAttribute).isInterleavedBufferAttribute;
    if (attr.array instanceof Float32Array && !isInterleaved) {
        return attr.array;
    }
    if ((attr as any).isFloat16BufferAttribute) {
        // Half floats are stored as Uint16 bits; only getX/Y/Z/W decode them (getComponent does not).
        const getters = [attr.getX, attr.getY, attr.getZ, attr.getW];
        const itemSize = attr.itemSize, result = new Float32Array(attr.count * itemSize);
        for (let i = 0, l = attr.count; i < l; i++) {
            for (let c = 0; c < itemSize; c++) result[itemSize * i + c] = getters[c].call(attr, i);
        }
        return result;
    }
    if (!attr.normalized) {
        // Plain values: copy them as they are (what getComponent returns), without a call per component.
        const ia = attr as InterleavedBufferAttribute;
        const src = isInterleaved ? ia.data.array : attr.array;
        const result = new Float32Array(attr.count * attr.itemSize);
        if (isInterleaved) {
            const itemSize = attr.itemSize, stride = ia.data.stride, offset = ia.offset;
            for (let i = 0, j = 0, l = attr.count; i < l; i++) {
                const k = i * stride + offset;
                for (let c = 0; c < itemSize; c++, j++) result[j] = src[k + c];
            }
        } else result.set(src);
        return result;
    }
    const itemSize = attr.itemSize;
    const result = new Float32Array(attr.count * itemSize);
    for (let i = 0, l = attr.count; i < l; i++) {
        for (let c = 0; c < itemSize; c++) {
            result[itemSize * i + c] = attr.getComponent(i, c);
        }
    }
    return result;
}

export interface Atlas {
    width: number,
    height: number,
    atlasCount: number,
    meshCount: number,
    texelsPerUnit: number,
    geometries: (BufferGeometry & {
        userData: BufferGeometry['userData'] & {
            xAtlasSubMeshes?: SubMesh[]
        }
    })[],
    meshes: {
        mesh: string, // uuid
        vertex: {
            vertices: Float32Array,
            normals?: Float32Array,
            coords?: Float32Array,
            coords1?: Float32Array,
        },
        index?: IndexArray,
        oldIndexes: IndexArray,
        /** input face (triangle) of each output triangle */
        faceIndexes?: IndexArray,
        subMeshes?: SubMesh[]
    }[]
}

/**
 * Base class for unwrapping three.js geometries using xatlas. Check the usage guide at https://github.com/repalash/xatlas-three
 * @license
 * Copyright 2022 repalash
 * SPDX-License-Identifier: MIT
 */
export abstract class BaseUVUnwrapper {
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
    constructor(
        public THREE: { BufferAttribute: Class<BufferAttribute> },
        public packOptions: PackOptions = {
            resolution: 2048,
        },
        public chartOptions: ChartOptions = {},
        public useNormals: boolean = false,
        public timeUnwrap: boolean = false,
        public logProgress: boolean = false,
    ) {
        this.xAtlas = this._createXAtlas()
    }

    private _libraryPromise: Promise<void> | null = null;

    /**
     * Loads xatlas (the worker and the wasm). Call once before packAtlas; later calls wait for the same load.
     * @param onProgress - called with (mode, progress) while xatlas runs. Leave it out if not needed: progress calls from a worker are messages.
     * @param wasmFilePath - url or path of xatlas.wasm. Default: next to the worker script (web worker), next to the xatlasjs module (no worker), found by itself (node).
     * @param workerFilePath - url or path of the xatlasjs worker script (not used without a worker)
     */
    async loadLibrary(onProgress?: (mode: any, progress: any) => void, wasmFilePath?: string, workerFilePath?: string): Promise<void> {
        // A second call waits for the same load instead of returning before it is done.
        if (this._libraryPromise !== null) return this._libraryPromise
        this._libraryPromise = new Promise<void>((resolve, reject) => {
            try {
                Promise.resolve(this.xAtlas.init(resolve, onProgress, wasmFilePath, workerFilePath)).catch(reject)
            } catch (e) {
                reject(e)
            }
        }).then(async () => {
            while (!(this.xAtlas.api ? await this.xAtlas.api.loaded : false)) {
                await new Promise(r => setTimeout(r, 100)); // wait for load just in case
            }
        });

        await this._libraryPromise
    }

    // Calls run one after another: the wasm module holds one atlas at a time.
    private _queue: Promise<unknown> = Promise.resolve();

    /**
     * Pack multiple geometry into a single atlas
     * Writes to the uv1 attribute of the geometry by default (the second uv set in three.js, used by lightMap/aoMap with texture.channel = 1). Use outputUv to specify the attribute to write to
     * Note that the node/meshes are three.js Geometries, not three.js Meshes/Object3D
     * The geometries are changed in place: vertices on chart seams are split, so every attribute, morph attribute and the index are rewritten.
     * @param nodeList - list of geometries to unwrap
     * @param outputUv - Attribute to write the output uv to
     * @param inputUv - Attribute to write the input uv (the geometry's `uv`, remapped) to (without a `uv`, the new uvs)
     */
    public packAtlas(nodeList: BufferGeometry[], outputUv: UvAttributeName = 'uv1', inputUv: UvAttributeName = 'uv'): Promise<Atlas> {
        const run = this._queue.then(() => this._packAtlas(nodeList, outputUv, inputUv));
        this._queue = run.catch(() => undefined);
        return run;
    }

    private async _packAtlas(nodeList: BufferGeometry[], outputUv: UvAttributeName, inputUv: UvAttributeName): Promise<Atlas> {
        if (this._libraryPromise === null) {
            throw new Error('xatlas-three: library not loaded');
        }
        // wait for the library to finish loading
        await this._libraryPromise

        if (!nodeList) throw new Error('xatlas-three: nodeList argument not provided');
        if (nodeList.length < 1) throw new Error('xatlas-three: nodeList must have non-zero length');
        const useUvs = this.chartOptions.useInputMeshUvs;

        const api = this.xAtlas.api;
        await api.setProgressLogging(this.logProgress);
        await api.createAtlas();
        try {
            const added = new Map<string, BufferGeometry>();
            let tag = ""; // for time logging
            for (const mesh of nodeList) {
                const {uuid, index, attributes} = mesh;
                const scaled = mesh.userData.worldScale || 1; // can be [number, number, number] or number

                if (added.has(uuid)) {
                    console.warn("xatlas-three: Geometry is in the list twice, unwrapping it once: ", mesh)
                    continue;
                }
                if (!attributes.position || attributes.position.itemSize !== 3) {
                    console.warn("xatlas-three: Geometry not supported: ", mesh)
                    continue;
                }
                tag = "Mesh" + (added.size + 1) + " added to atlas: " + uuid;
                if (this.timeUnwrap) console.time(tag);
                const res = await api.addMesh(
                    getIndexArray(index, attributes.position.count),
                    getAttributeArray(attributes.position),
                    attributes.normal ? getAttributeArray(attributes.normal) : undefined,
                    attributes.uv ? getAttributeArray(attributes.uv) : undefined,
                    uuid, this.useNormals, useUvs, scaled);
                if (this.timeUnwrap) console.timeEnd(tag);
                if (!res) throw new Error('xatlas-three: xatlas could not add geometry ' + uuid);
                added.set(uuid, mesh);
            }
            if (added.size < 1) throw new Error('xatlas-three: no supported geometry to unwrap');

            tag = "Generated atlas with " + added.size + " meshes";
            if (this.timeUnwrap) console.time(tag);
            const atlas = await api.generateAtlas(this.chartOptions, this.packOptions, true);
            if (this.timeUnwrap) console.timeEnd(tag);

            const geometries: Atlas['geometries'] = [];
            for (const m of atlas.meshes as Atlas['meshes']) {
                const mesh = added.get(m.mesh)
                if (!mesh) {
                    console.error("xatlas-three: Geometry not found: ", m.mesh)
                    continue;
                }
                this._applyMesh(mesh, m, atlas.atlasCount, outputUv, inputUv);
                geometries.push(mesh);
            }

            return {
                width: atlas.width,
                height: atlas.height,
                atlasCount: atlas.atlasCount,
                meshCount: atlas.meshCount,
                texelsPerUnit: atlas.texelsPerUnit,
                geometries,
                meshes: atlas.meshes,
            };
        } finally {
            await api.destroyAtlas();
        }
    }

    // Writes the unwrapped vertices, uvs and index to the geometry and remaps everything else.
    private _applyMesh(mesh: BufferGeometry, m: Atlas['meshes'][number], atlasCount: number, outputUv: UvAttributeName, inputUv: UvAttributeName) {
        const BufferAttr = this.THREE.BufferAttribute;
        const oldIndexes = m.oldIndexes;

        // Remap all attributes (and morph attributes) to the new vertices, keeping their array type.
        // The stored values are copied as they are (no normalize/denormalize round trip).
        const remap = (attr: BufferAttribute | InterleavedBufferAttribute) => {
            const itemSize = attr.itemSize;
            const isInterleaved = (attr as InterleavedBufferAttribute).isInterleavedBufferAttribute;
            const src = isInterleaved ? (attr as InterleavedBufferAttribute).data.array : attr.array;
            const newArray = new (src.constructor as Class<TypedArray>)(oldIndexes.length * itemSize);
            if (isInterleaved) {
                const ia = attr as InterleavedBufferAttribute;
                gatherItems(newArray, src, oldIndexes, itemSize, ia.data.stride, ia.offset);
            } else gatherItems(newArray, src, oldIndexes, itemSize, itemSize, 0);
            // A Float16BufferAttribute stays one (same bits): as a plain BufferAttribute its Uint16 array would be read as integers.
            const newAttribute: BufferAttribute = (attr as any).isFloat16BufferAttribute ?
                new (attr.constructor as Class<BufferAttribute>)(newArray, itemSize, attr.normalized) :
                new BufferAttr(newArray, itemSize, attr.normalized);
            if (!isInterleaved) newAttribute.gpuType = (attr as BufferAttribute).gpuType;
            newAttribute.name = attr.name;
            return newAttribute;
        };

        const attributes = mesh.attributes;
        for (const key of Object.keys(attributes)) {
            if (key === 'position' || key === outputUv || key === inputUv) continue; // written below
            if (key === 'normal' && m.vertex.normals) continue;
            mesh.setAttribute(key, remap(attributes[key]));
        }
        const morphAttributes = mesh.morphAttributes as Record<string, (BufferAttribute | InterleavedBufferAttribute)[]>;
        for (const key of Object.keys(morphAttributes)) {
            morphAttributes[key] = morphAttributes[key].map(remap);
        }

        mesh.setAttribute('position', new BufferAttr(m.vertex.vertices, 3, false));
        if (m.vertex.normals) mesh.setAttribute('normal', new BufferAttr(m.vertex.normals, 3, false));
        if (m.vertex.coords1) mesh.setAttribute(outputUv, new BufferAttr(m.vertex.coords1, 2, false));
        if (m.vertex.coords && outputUv !== inputUv) mesh.setAttribute(inputUv, new BufferAttr(m.vertex.coords, 2, false));

        let index = m.index!;
        let subMeshes: SubMesh[] = m.subMeshes ? m.subMeshes.map(s => ({...s})) : [];

        // Groups are in input face order. With one atlas xatlas keeps that order; with more, the
        // faces come sorted by atlas, so sort them by (group, atlas) and rebuild groups and sub meshes.
        if (mesh.groups.length && atlasCount > 1 && m.faceIndexes) {
            const r = this._regroup(mesh, index, m.faceIndexes, subMeshes);
            index = r.index;
            subMeshes = r.subMeshes;
        }

        mesh.setIndex(new BufferAttr(index, 1, false));
        if (m.subMeshes) mesh.userData.xAtlasSubMeshes = subMeshes;
    }

    private _regroup(mesh: BufferGeometry, index: IndexArray, faceIndexes: IndexArray, subMeshes: SubMesh[]) {
        const triCount = index.length / 3;
        // group of each input face (-1 when no group covers it)
        let inputFaces = 0;
        for (const g of mesh.groups) inputFaces = Math.max(inputFaces, (g.start + g.count) / 3);
        const faceGroup = new Int32Array(Math.max(inputFaces, triCount)).fill(-1);
        mesh.groups.forEach((g, gi) => faceGroup.fill(gi, g.start / 3, (g.start + g.count) / 3));
        // atlas of each output triangle, from the sub mesh ranges
        const triAtlas = new Int32Array(triCount);
        for (const s of subMeshes) triAtlas.fill(s.atlasIndex, s.start / 3, (s.start + s.count) / 3);

        const groupOf = (t: number) => faceGroup[faceIndexes[t]];
        const order = Array.from({length: triCount}, (_, t) => t);
        order.sort((a, b) => (groupOf(a) - groupOf(b)) || (triAtlas[a] - triAtlas[b]) || (a - b));

        const newIndex = new (index.constructor as Class<IndexArray>)(index.length);
        order.forEach((t, i) => newIndex.set(index.subarray(t * 3, t * 3 + 3), i * 3));

        // One group per run of the same input group, one sub mesh per run of the same (group, atlas).
        const groups: { start: number, count: number, materialIndex?: number }[] = [];
        const newSubMeshes: SubMesh[] = [];
        let lastGroup = -2, lastAtlas = -2;
        order.forEach((t, i) => {
            const gi = groupOf(t), a = triAtlas[t];
            const materialIndex = gi >= 0 ? mesh.groups[gi].materialIndex : undefined;
            if (gi !== lastGroup) {
                if (gi >= 0) groups.push({start: i * 3, count: 0, materialIndex});
            }
            if (gi >= 0) groups[groups.length - 1].count += 3;
            if (gi !== lastGroup || a !== lastAtlas) {
                const sub: SubMesh = {start: i * 3, count: 0, atlasIndex: a};
                if (materialIndex !== undefined) sub.materialIndex = materialIndex;
                newSubMeshes.push(sub);
            }
            newSubMeshes[newSubMeshes.length - 1].count += 3;
            lastGroup = gi;
            lastAtlas = a;
        });

        mesh.clearGroups();
        for (const g of groups) mesh.addGroup(g.start, g.count, g.materialIndex);
        return {index: newIndex, subMeshes: newSubMeshes};
    }

    /**
     * Unwraps a geometry to generate uv
     * Writes to the uv attribute of the geometry by default. Use outputUv to specify the attribute to write to
     * @param geometry
     * @param outputUv
     * @param inputUv
     */
    public async unwrapGeometry(geometry: BufferGeometry, outputUv: UvAttributeName = 'uv', inputUv: UvAttributeName = 'uv1') {
        return this.packAtlas([geometry], outputUv, inputUv);
    }

    /**
     * Stops the worker and frees xatlas. Waits for running unwraps. Call loadLibrary again to use the unwrapper after this.
     */
    public async dispose(): Promise<void> {
        await this._queue
        await this.xAtlas.dispose()
        this.xAtlas = this._createXAtlas()
        this._libraryPromise = null
    }

    protected abstract _createXAtlas(): any;

}
