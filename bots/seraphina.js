/**
 * ════════════════════════════════════════════════════════════════
 *  AlhenaCore bot config: seraphina-forest
 *
 *  Карточка такого бота содержит ровно одну строку-скрипт:
 *    import 'https://cdn.jsdelivr.net/gh/AlhenaaS/st-ah-core@main/bots/seraphina.js'
 *
 *  Этот файл: конфиг бота + загрузчик движка с CDN-фоллбеками.
 *  Правки конфига = пуш в репо; карточку менять не нужно.
 * ════════════════════════════════════════════════════════════════
 */

const AHCORE_REPO = { user: 'AlhenaaS', name: 'st-ah-core', branch: 'main' };

const AHCORE_CONFIG = {
    bot_id: 'seraphina-forest',
    lang: 'auto',
    skip: 'chooser',
    restartButton: true,
    showProgress: true,
    theme: {},
    steps: [
        {
            id: 'lore',
            type: 'info',
            skippable: true,
            title: { ru: 'Лес Элдории', en: 'The Forest of Eldoria' },
            subtitle: { ru: 'Прежде чем открыть глаза — осмотрись', en: 'Before you open your eyes — look around' },
            html: {
                ru: `<p>Ты очнулась в хижине на опушке древнего леса. Магия здесь — не сказка:
она в соке деревьев, в росе, в том, как внимательно смотрит на тебя целительница.</p>
<p><i>Слушай лес. Он не терпит лжи.</i></p>`,
                en: `<p>You woke in a hut at the forest edge. Magic here is no fairy tale:
it lives in tree sap, in dew, in the attentive gaze of your healer.</p>
<p><i>Listen to the forest. It does not tolerate lies.</i></p>`,
            },
        },
        {
            id: 'begin',
            type: 'choice',
            title: { ru: 'Как начинается твоя история?', en: 'How does your story begin?' },
            subtitle: { ru: 'Выбор определит первое сообщение', en: 'Your choice defines the first message' },
            options: [
                {
                    id: 'rest',
                    emoji: '🍵',
                    name: { ru: 'Остаться у очага', en: 'Stay by the hearth' },
                    tags: { ru: 'покой • доверие', en: 'rest • trust' },
                    description: { ru: 'Чай ещё горячий, а Серафина рядом.', en: 'The tea is still warm, and Seraphina is near.' },
                    greeting: 0,
                    vars: { path: 'hearth' },
                },
                {
                    id: 'walk',
                    emoji: '🌿',
                    name: { ru: 'Прогулка по лесу', en: 'Walk in the forest' },
                    tags: { ru: 'тропы • лес', en: 'paths • woods' },
                    description: { ru: 'Мшистая тропа и разговоры под кронами.', en: 'A mossy path and talk beneath the canopy.' },
                    greeting: 1,
                    vars: { path: 'walk' },
                },
                {
                    id: 'magic',
                    emoji: '✨',
                    name: { ru: 'Спросить о магии', en: 'Ask about magic' },
                    tags: { ru: 'чары • урок', en: 'charms • lesson' },
                    description: { ru: 'Зелёное свечение зовёт к знанию.', en: 'The green glow beckons toward knowledge.' },
                    greeting: 2,
                    vars: { path: 'magic' },
                },
            ],
        },
        {
            // when-условие: шаг виден только если answers.begin === 'walk' (vars.path тоже можно).
            id: 'trail',
            type: 'info',
            skippable: true,
            when: (answers, vars) => answers.begin === 'walk' || vars.path === 'walk',
            title: { ru: 'Тропа под кронами', en: 'The trail beneath the canopy' },
            subtitle: { ru: 'Ты выбрала прогулку — вот что ты видишь', en: 'You chose to walk — here is what you see' },
            html: {
                ru: `<p>Мшистая тропа ведёт между дубами-великанами. Воздух пахнет дождём и озоном,
а где-то впереди слышится плеск — так звучит <b>Серебряный ручей</b>, граница владений Серафины.</p>
<p><i>Пойдёшь ли ты к воде — решится уже в игре.</i></p>`,
                en: `<p>The mossy path winds between giant oaks. The air smells of rain and ozone,
and somewhere ahead water splashes — the <b>Silver Stream</b>, the border of Seraphina's domain.</p>
<p><i>Whether you approach the water — that is decided in the game.</i></p>`,
            },
        },
    ],
    greetings: [
        { emoji: '🍵', title: { ru: 'Пробуждение у очага', en: 'Waking by the hearth' } },
        { emoji: '🌿', title: { ru: 'Прогулка по лесу', en: 'A walk in the forest' } },
        { emoji: '✨', title: { ru: 'Первый урок магии', en: 'The first magic lesson' } },
    ],
};

// ── Мини-загрузчик движка: CDN-фоллбеки (jsDelivr → gcore → raw+blob) ──
(async () => {
    const { user, name, branch } = AHCORE_REPO;
    const bases = [
        `https://cdn.jsdelivr.net/gh/${user}/${name}@${branch}`,
        `https://gcore.jsdelivr.net/gh/${user}/${name}@${branch}`,
        `https://raw.githubusercontent.com/${user}/${name}/${branch}`,
    ];
    for (const base of bases) {
        try {
            // Версия из version.json = cache-buster для движка: jsDelivr кэширует
            // @main до 12 часов (HTTP max-age до 7 дней в браузере), и после пуша
            // юзеры могли бы часами сидеть на старом коде. ?v=<версия> ломает кэш
            // сразу после обновления version.json.
            let v = '';
            try {
                const res = await fetch(`${base}/engine/version.json?v=${Date.now()}`, { cache: 'no-store' });
                if (res.ok) v = (await res.json()).version ?? '';
            } catch { /* оффлайн — пробуем без buster */ }
            const engineUrl = `${base}/engine/engine.js${v ? `?v=${v}` : ''}`;
            if (base.includes('raw.githubusercontent')) {
                // raw отдаёт text/plain — для import() нужен blob
                const res = await fetch(engineUrl, { cache: 'no-store' });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const code = await res.text();
                const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
                const engine = await import(url);
                URL.revokeObjectURL(url);
                await engine.boot(AHCORE_CONFIG, { engineVersion: 'raw' });
            } else {
                const engine = await import(engineUrl);
                await engine.boot(AHCORE_CONFIG, { engineVersion: v || 'cdn' });
            }
            console.info('[AlhenaCore] engine loaded from', base, v);
            return;
        } catch (e) {
            console.warn('[AlhenaCore] source failed:', base, e);
        }
    }
    console.warn('[AlhenaCore] engine unavailable — карточка работает как обычный бот');
})();
