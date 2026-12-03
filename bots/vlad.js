/**
 * ══════════════════════════════════════════════════════════════
 *  AlhenaCore v3 bot config: vlad-nyx (Vlad III Dracula Țepeș)
 *
 *  Карточка такого бота содержит ровно одну строку-скрипт:
 *    import 'https://raw.githubusercontent.com/AlhenaaS/st-ah-core@main/bots/vlad.js'
 *  (или через blob-лоадер ниже — движок и шаблон тянутся с raw no-store).
 *
 *  Шаблон: https://github.com/AlhenaaS/st-ah-templates (vlad/index.html)
 *  Готический визард «Кровавый контракт»: пролог → подпись пером →
 *  4 пути (интервью/лаборатория/кровная линия/вечная ночь) →
 *  выбор подхода → финал с дверью. Плюс «Книга начал» (все 5 свайпов).
 *
 *  greeting-индексы соответствуют свайпам карточки:
 *    0 = first_mes  (Интро 1 — интервью)
 *    1 = alt 0      (Интро 2 — лаборатория)
 *    2 = alt 1      (Интро 3 — кровная линия / сын)
 *    3 = alt 2      (Интро 4 — вечная ночь)
 *    4 = alt 3      (Интро 5 — свободное)
 * ══════════════════════════════════════════════════════════════
 */

const AHCORE_REPO = { user: 'AlhenaaS', name: 'st-ah-core', branch: 'main' };
const AHCORE_TEMPLATES = { user: 'AlhenaaS', name: 'st-ah-templates', ref: 'main' };

const AHCORE_CONFIG = {
    bot_id: 'vlad-nyx',
    lang: 'auto',
    skip: 'chooser',
    restartButton: false, // рестарт — ↺ в шаблонном хэдере и в «Книге начал»
    showProgress: false,  // свой прогресс «Глава N» внутри шаблона
    theme: {},            // шаблон самодостаточен: своя палитра внутри
    greetings: [
        { emoji: '🪶', title: { ru: 'Интервью с хищником', en: 'The Interview' } },
        { emoji: '🧪', title: { ru: 'Лаборатория Drakon', en: 'The Laboratory' } },
        { emoji: '🩸', title: { ru: 'Кровная линия', en: 'The Bloodline' } },
        { emoji: '🌙', title: { ru: 'Вечная ночь', en: 'The Eternal Night' } },
        { emoji: '📖', title: { ru: 'Книга начал', en: 'The Book of Beginnings' } },
    ],
    template: {
        url: `https://raw.githubusercontent.com/${AHCORE_TEMPLATES.user}/${AHCORE_TEMPLATES.name}/${AHCORE_TEMPLATES.ref}/vlad/`,
        layout: 'single',
    },
};

// ── Мини-загрузчик движка: raw.githubusercontent + blob ──
// (тот же паттерн, что seraphina.js: raw no-store, blob-import, fallback на обычную карточку)
(async () => {
    const { user, name, branch } = AHCORE_REPO;
    const base = `https://raw.githubusercontent.com/${user}/${name}/${branch}`;
    try {
        let v = '';
        try {
            const res = await fetch(`${base}/engine/version.json`, { cache: 'no-store' });
            if (res.ok) v = (await res.json()).version ?? '';
        } catch { /* оффлайн — метка не критична */ }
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
