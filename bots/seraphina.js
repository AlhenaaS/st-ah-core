/**
 * ══════════════════════════════════════════════════════════════
 *  AlhenaCore v3 bot config: seraphina-forest (шаблон-приложение)
 *
 *  Карточка такого бота содержит ровно одну строку-скрипт:
 *    import 'https://cdn.jsdelivr.net/gh/AlhenaaS/st-ah-core@main/bots/seraphina.js'
 *
 *  v3: весь UI (шаги, подсмотр, chooser) живёт в шаблоне из репы st-ah-templates
 *  (st-ah-templates/seraphina/index.html); здесь только метаданные бота и
 *  приветствий (emoji/заголовки — нужны движку для хэдера после финала и
 *  встроенного lite-fallback, если шаблон не скачался).
 *
 *  Пин версии шаблона: @main на время разработки; перед публикацией — тег
 *  (@v1), чтобы ломающее изменение шаблона не ударило по выпущенным карточкам.
 * ══════════════════════════════════════════════════════════════
 */

const AHCORE_REPO = { user: 'AlhenaaS', name: 'st-ah-core', branch: 'main' };
const AHCORE_TEMPLATES = { user: 'AlhenaaS', name: 'st-ah-templates', ref: 'main' };

const AHCORE_CONFIG = {
    bot_id: 'seraphina-forest',
    lang: 'auto',
    skip: 'chooser',
    restartButton: false, // рестарт — кнопка в шаблоне; QR-кнопка панели задвоала бы её
    showProgress: true,
    theme: {},
    greetings: [
        { emoji: '🍵', title: { ru: 'Пробуждение у очага', en: 'Waking by the hearth' } },
        { emoji: '🌿', title: { ru: 'Прогулка по лесу', en: 'A walk in the forest' } },
        { emoji: '✨', title: { ru: 'Первый урок магии', en: 'The first magic lesson' } },
    ],
    template: {
        url: `https://raw.githubusercontent.com/${AHCORE_TEMPLATES.user}/${AHCORE_TEMPLATES.name}@${AHCORE_TEMPLATES.ref}/seraphina/`,
        layout: 'single', // 'single' — один index.html со всем внутри; 'split' — + app.css/app.js
    },
};

// ── Мини-загрузчик движка: raw.githubusercontent + blob ──
// Почему не jsDelivr/gcore: их кэш @main может держать старые версии до 12 ч,
// при этом purge.jsdelivr.net gcore не чистит, а query-параметры gcore включает
// в cache key (отдельный stale-кэш на каждый ?v=). version.json читаем тоже с
// raw — он нужен только как метка версии в логах.
(async () => {
    const { user, name, branch } = AHCORE_REPO;
    const base = `https://raw.githubusercontent.com/${user}/${name}/${branch}`;
    try {
        let v = '';
        try {
            const res = await fetch(`${base}/engine/version.json`, { cache: 'no-store' });
            if (res.ok) v = (await res.json()).version ?? '';
        } catch { /* оффлайн — метка не критична */ }
        // raw отдаёт text/plain — для import() нужен blob. fetch с no-store:
        // браузерный кэш не должен удерживать старый engine.js после пуша.
        const res = await fetch(`${base}/engine/engine.js`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const code = await res.text();
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        const engine = await import(url);
        URL.revokeObjectURL(url);
        await engine.boot(AHCORE_CONFIG, { engineVersion: v || 'raw' });
        console.info('[AlhenaCore] engine loaded from raw.githubusercontent, version', v);
    } catch (e) {
        console.warn('[AlhenaCore] engine unavailable — карточка работает как обычный бот', e);
    }
})();
