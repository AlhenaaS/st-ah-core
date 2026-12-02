/**
 * Dev-сервер для локального тестирования AlhenaCore без GitHub.
 * Раздаёт папку проекта с CORS-заголовками (движок импортируется в iframe таверны).
 *
 * Запуск:  node tools/dev-server.mjs [порт]
 * По умолчанию порт 8123. Остановка: Ctrl+C.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.argv[2] ?? 8123);

const MIME = {
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
};

createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
        let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
        if (!path || path === '.') path = 'engine/version.json';
        const file = join(ROOT, path);
        if (!file.startsWith(ROOT)) {
            res.writeHead(403).end('Forbidden');
            return;
        }
        const body = await readFile(file);
        res.writeHead(200, {
            'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-store',
        });
        res.end(body);
    } catch (e) {
        res.writeHead(404, { 'Access-Control-Allow-Origin': '*' }).end('Not found');
    }
}).listen(PORT, '127.0.0.1', () => {
    console.log(`[AlhenaCore dev-server] http://127.0.0.1:${PORT}/ (root: ${ROOT})`);
});
