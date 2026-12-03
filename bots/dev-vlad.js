/**
 * ══════════════════════════════════════════════════════════════
 *  DEV-ЛОАДЕР (не публиковать): vlad-nyx v3 на локальном dev-server.
 *
 *  В карточку (TavernHelper → Скрипты персонажа) — одна строка:
 *    import 'http://127.0.0.1:8123/bots/dev-vlad.js'
 * ══════════════════════════════════════════════════════════════
 */

const AHCORE_DEV_BASE = 'http://127.0.0.1:8123';

const AHCORE_CONFIG = {
    bot_id: 'vlad-nyx',
    lang: 'auto',
    skip: 'chooser',
    restartButton: false,
    showProgress: false,
    theme: { accent: '#c41e2e', accent2: '#b8965a' },
    greetings: [
        { emoji: '🪶', title: { ru: 'Интервью с хищником', en: 'The Interview' } },
        { emoji: '🧪', title: { ru: 'Лаборатория Drakon', en: 'The Laboratory' } },
        { emoji: '🩸', title: { ru: 'Кровная линия', en: 'The Bloodline' } },
        { emoji: '🌙', title: { ru: 'Вечная ночь', en: 'The Eternal Night' } },
        { emoji: '📖', title: { ru: 'Книга начал', en: 'The Book of Beginnings' } },
    ],
    template: {
        url: `${AHCORE_DEV_BASE}/templates/vlad/`,
        layout: 'single',
    },
};

(async () => {
    try {
        let v = '';
        try {
            const res = await fetch(`${AHCORE_DEV_BASE}/engine/version.json`, { cache: 'no-store' });
            if (res.ok) v = (await res.json()).version ?? '';
        } catch { /* ignore */ }
        const res = await fetch(`${AHCORE_DEV_BASE}/engine/engine.js`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const code = await res.text();
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        const engine = await import(url);
        URL.revokeObjectURL(url);
        await engine.boot(AHCORE_CONFIG, { engineVersion: v || 'dev' });
        console.info('[AlhenaCore DEV] engine loaded from dev-server, version', v);
    } catch (e) {
        console.warn('[AlhenaCore DEV] engine unavailable — запусти node tools/dev-server.mjs', e);
    }
})();
