/**
 * Сборка автономных бандлов для карточек:
 *   dist/engine-inline.mjs      — движок + экспорт boot в window (для варианта «движок в карточке»)
 *   dist/bots/<bot_id>.autonomous.mjs — конфиг бота + вызов window.AHCORE_BOOT
 *
 * Использование: node tools/build-dist.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const engineSrc = readFileSync(join(root, 'engine', 'engine.js'), 'utf8');

// Движок для инлайна: тот же ES-модуль, но boot экспортируется в window.AHCORE_BOOT
// (из карточного скрипта второй скрипт достанет его через window).
const inline = `${engineSrc}
// ── inline-адаптер: экспорт boot в window для автономных карточек ──
if (typeof window !== 'undefined') {
    window.AHCORE_BOOT = boot;
    window.AHCORE_ENGINE_VERSION = ENGINE_VERSION;
}
`;

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'engine-inline.mjs'), inline);
console.log(`dist/engine-inline.mjs: ${inline.length} bytes`);
