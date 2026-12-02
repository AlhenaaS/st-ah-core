/**
 * ════════════════════════════════════════════════════════════════
 *  Автономный вариант: конфиг + вызов движка, встроенного в карточку.
 *  Для мнительных юзеров: ничего не качается из сети.
 *
 *  В карточку кладутся ДВА скрипта (оба из этого репо, папка dist/):
 *    1) dist/engine-inline.mjs        — движок (без сети)
 *    2) <bot>.autonomous.js (этот)    — конфиг + boot
 *  Порядок включения не важен: конфиг дождётся движка.
 * ════════════════════════════════════════════════════════════════
 */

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
                { id: 'rest', emoji: '🍵', name: { ru: 'Остаться у очага', en: 'Stay by the hearth' }, tags: { ru: 'покой • доверие', en: 'rest • trust' }, description: { ru: 'Чай ещё горячий, а Серафина рядом.', en: 'The tea is still warm, and Seraphina is near.' }, greeting: 0, vars: { path: 'hearth' } },
                { id: 'walk', emoji: '🌿', name: { ru: 'Прогулка по лесу', en: 'Walk in the forest' }, tags: { ru: 'тропы • лес', en: 'paths • woods' }, description: { ru: 'Мшистая тропа и разговоры под кронами.', en: 'A mossy path and talk beneath the canopy.' }, goto: 'trail', vars: { path: 'walk' } },
                { id: 'magic', emoji: '✨', name: { ru: 'Спросить о магии', en: 'Ask about magic' }, tags: { ru: 'чары • урок', en: 'charms • lesson' }, description: { ru: 'Зелёное свечение зовёт к знанию.', en: 'The green glow beckons toward knowledge.' }, greeting: 2, vars: { path: 'magic' } },
            ],
        },
        {
            // when-условие: шаг виден только если юзер выбрал прогулку (демо when).
            id: 'trail',
            type: 'choice',
            skippable: true,
            when: (answers, vars) => answers.begin === 'walk' || vars.path === 'walk',
            title: { ru: 'Тропа под кронами', en: 'The trail beneath the canopy' },
            subtitle: { ru: 'Ты выбрала прогулку — вот что ты видишь', en: 'You chose to walk — here is what you see' },
            options: [
                { id: 'to_the_stream', emoji: '💧', name: { ru: 'Пойти к Серебряному ручью', en: 'Approach the Silver Stream' }, tags: { ru: 'вода • граница', en: 'water • border' }, description: { ru: 'Начало истории у воды.', en: 'The story begins by the water.' }, greeting: 1 },
                { id: 'stay_path', emoji: '🌲', name: { ru: 'Остаться на тропе', en: 'Stay on the path' }, tags: { ru: 'осторожность', en: 'caution' }, description: { ru: 'Начало истории в тени крон.', en: 'The story begins in the shade.' }, greeting: 0 },
            ],
        },
    ],
    greetings: [
        { emoji: '🍵', title: { ru: 'Пробуждение у очага', en: 'Waking by the hearth' } },
        { emoji: '🌿', title: { ru: 'Прогулка по лесу', en: 'A walk in the forest' } },
        { emoji: '✨', title: { ru: 'Первый урок магии', en: 'The first magic lesson' } },
    ],
};

// Движок кладёт boot в window.AHCORE_BOOT (см. dist/engine-inline.mjs).
(async () => {
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
        if (typeof window.AHCORE_BOOT === 'function') break;
        await new Promise((r) => setTimeout(r, 100));
    }
    if (typeof window.AHCORE_BOOT !== 'function') {
        console.warn('[AlhenaCore] движок (скрипт 1) не найден — карточка работает как обычный бот');
        return;
    }
    try {
        await window.AHCORE_BOOT(AHCORE_CONFIG, { engineVersion: 'inline' });
    } catch (e) {
        // Без catch ошибка конфига стала бы unhandled rejection: визард молча не стартует.
        console.error('[AlhenaCore] boot failed:', e);
    }
})();
