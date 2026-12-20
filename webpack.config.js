import path from 'path';
import url from 'url';

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default (env)=>({
    mode: 'development',
    devtool: 'source-map',
    // build-no-worker (--env no_worker) only adds index-no-worker.js, same as no-worker.js.
    entry: env.no_worker ? {
        'index-no-worker': './src/noWorker.ts',
    } : {
        index: './src/unwrapperWorker.ts',
        node: './src/node.ts',
        'no-worker': './src/noWorker.ts',
    },
    experiments: {
        outputModule: true
    },
    // xatlasjs is imported by the no-worker entry only, and stays an import: the app (or its import map) resolves
    // it to dist/xatlas.mjs in browsers and dist/node/index.mjs in node.
    externals: [/^node:.+/, 'xatlasjs'],
    devServer: {
        hot: false,
        port: 6237,
        static: {
            serveIndex: true,
            directory: __dirname
        },
        devMiddleware: {
            writeToDisk: true,
        },
        open: ['http://localhost:6237/public/uvs-debug.html'],
        client: false,
    },
    output: {
        filename: '[name].js',
        module: true,
        path: path.resolve(__dirname, 'public/build'),
        publicPath: '/public/build/',
        library: {
            type: "module"
        },
        clean: !env.no_worker,
    },
    resolve: {
        extensions: ['.ts', '.js'],
        // src imports use .js extensions (needed in the .d.ts files for node16/nodenext), the files are .ts
        extensionAlias: {'.js': ['.ts', '.js']},
    },
    module: {
        // Keep import.meta.url as it is: node.ts resolves xatlasjs from the installed bundle's location.
        // Evaluated at build time it became the source path on the build machine.
        parser: {
            javascript: {importMeta: false},
        },
        rules: [
            {
                test: /\.ts$/,
                use: 'ts-loader',
                exclude: /node_modules/
            },
            {
                test: /\.js$/,
                enforce: "pre",
                use: ["source-map-loader"],
            },
        ]
    },
    watchOptions: {
        ignored: /node_modules/
    }
})
