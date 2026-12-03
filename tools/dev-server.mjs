/**
 * Dev-сервер для локального тестирования AlhenaCore без GitHub.
 * Раздаёт папку проекта с CORS-заголовками (движок импортируется в iframe таверны)
 * и соседнюю репу шаблонов:  /templates/<bot>/<file>  →  ../AlhenaTemplates/<bot>/<file>
 *
 * Запуск:  node tools/dev-server.mjs [порт]
 * По умолчанию порт 8123. Остановка: Ctrl+C.
 *
 * Локальная отладка v3-шаблона: в конфиге бота укажи
 *   template: { url: 'http://127.0.0.1:8123/templates/seraphina/' }
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)); // AlhenaCore/ (с завершающим сепаратором)
// AlhenaTemplates — соседняя папка; URL со слэшем сохраняет завершающий сепаратор,
// чтобы startsWith-проверка ниже не пробилась через sibling с похожим именем.
const TPL_ROOT = fileURLToPath(new URL('../../AlhenaTemplates/', import.meta.url));
const PORT = Number(process.argv[2] ?? 8123);
const TPL_PREFIX = 'templates/';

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
        let path = normalize(decodeURIComponent(url.pathname))
            .replace(/^([/\\])+/, '')
            .replace(/\\/g, '/'); // normalize на win32 отдаёт бэкслеши — префиксы ниже в форвард-слешах
        if (!path || path === '.') path = 'engine/version.json';
        const isTpl = path.startsWith(TPL_PREFIX);
        const root = isTpl ? TPL_ROOT : ROOT;
        const rel = isTpl ? path.slice(TPL_PREFIX.length) : path;
        const file = join(root, rel);
        if (!file.startsWith(root)) {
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
    } catch {
        res.writeHead(404, { 'Access-Control-Allow-Origin': '*' }).end('Not found');
    }
}).listen(PORT, '127.0.0.1', () => {
    console.log(`[AlhenaCore dev-server] http://127.0.0.1:${PORT}/`);
    console.log(`  core:     ${ROOT}`);
    console.log(`  templates:${TPL_ROOT} (/templates/<bot>/…)`);
});
