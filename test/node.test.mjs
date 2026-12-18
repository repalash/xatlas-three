// Runs the built node entry (public/build/node.js, xatlas in a worker thread) against real three.js geometries.
import * as THREE from 'three';
import {UVUnwrapper} from '../public/build/node.js';
import {unwrapperTests} from './suite.mjs';

unwrapperTests('node worker', {
    create: async (packOptions) => new UVUnwrapper({BufferAttribute: THREE.BufferAttribute}, packOptions), // loads by itself
    dispose: (u) => u.exit(),
});
