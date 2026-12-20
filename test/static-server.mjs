// Minimal static file server for the browser tests (no dependencies).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const types = {
    '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm',
    '.css': 'text/css', '.png': 'image/png', '.map': 'application/json', '.json': 'application/json',
};

/** Serves root on a free port of 127.0.0.1. Resolves with {url, close}. */
export function serve(root) {
    const server = http.createServer((req, res) => {
        const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
        if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; } // not a sibling folder like <root>-other
        fs.readFile(file, (err, data) => {
            if (err) { res.writeHead(404); res.end(); return; }
            res.writeHead(200, {'content-type': types[path.extname(file)] || 'application/octet-stream'});
            res.end(data);
        });
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise(r => server.close(r)),
    })));
}
