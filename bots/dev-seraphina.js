/**
 * ══════════════════════════════════════════════════════════════
 *  DEV-ЛОАДЕР (не публиковать): seraphina-forest v3 на локальном dev-server.
 *
 *  В карточку (TavernHelper → Скрипты персонажа) — одна строка:
 *    import 'http://127.0.0.1:8123/bots/dev-seraphina.js'
 *
 *  Движок и шаблон тянутся с локального dev-server (node tools/dev-server.mjs):
 *  движок 0.5.0 ещё не запушен в GitHub. Прод-лоадер — bots/seraphina.js.
 * ══════════════════════════════════════════════════════════════
 */

const AHCORE_DEV_BASE = 'http://127.0.0.1:8123';

const AHCORE_CONFIG = {
    bot_id: 'seraphina-forest',
    lang: 'auto',
    skip: 'chooser',
    restartButton: false, // рестарт — кнопка в шаблоне и в fallback-chooser'е
    showProgress: true,
    theme: {},
    greetings: [
        { emoji: '🍵', title: { ru: 'Пробуждение у очага', en: 'Waking by the hearth' } },
        { emoji: '🌿', title: { ru: 'Прогулка по лесу', en: 'A walk in the forest' } },
        { emoji: '✨', title: { ru: 'Первый урок магии', en: 'The first magic lesson' } },
    ],
    template: {
        url: `${AHCORE_DEV_BASE}/templates/seraphina/`,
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
