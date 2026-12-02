/**
 * Пример CONFIG для лоадера AlhenaCore.
 * Сюжет-образец: «Академия драконьих всадников» —
 * экран лора → экран карты → выбор крыла → своё приветствие на каждое крыло.
 *
 * Скопируй объект целиком в свой bots/<твой-бот>.js (ссылка-схема) или в
 * <твой-бот>.autonomous.js (автономная схема) и замени тексты/варианты на свои.
 *
 * Памятка по alternate_greetings:
 *   greeting: 0 → first_mes (основное приветствие карточки)
 *   greeting: 1..N → альтернативные приветствия в порядке добавления
 */
const AHCORE_CONFIG = {
    bot_id: 'dragon-rider-academy',
    lang: 'auto',             // 'auto' — по локали таверны
    skip: 'chooser',          // «Пропустить» → экран самостоятельного выбора вступления
    restartButton: true,      // кнопка «↺ Интро заново» в панели TavernHelper
    showProgress: true,

    theme: {
        accent: '#8f7bff',    // переливчато-фиолетовый — цвет драконьей чешуи (пусто → SmartTheme)
        accent2: '#e8b56b',   // золото всаднических нашивок
    },

    // ── Шаги визарда ──────────────────────────────────────────────
    steps: [
        {
            id: 'lore',
            type: 'info',
            skippable: true,
            title: {
                ru: 'Академия Высокого Полёта',
                en: 'Highflight Academy',
            },
            subtitle: {
                ru: 'Три века драконов и людей под одним небом',
                en: 'Three centuries of dragons and humans under one sky',
            },
            html: {
                ru: `
<p>Двести лет назад последний <b>Драконий Разлом</b> едва не поглотил континент.
Его закрыли ценой мира: люди и драконы заключили <em>Соглашение о Крыльях</em> —
и с тех пор каждая пара «всадник и дракон» держит границу разлома.</p>
<p>Академия Высокого Полёта готовит таких всадников. Здесь каждый находит своё
призвание, своего дракона — и иногда свою судьбу.</p>
<p><i>Учебный год начинается завтра.</i></p>`,
                en: `
<p>Two hundred years ago the last <b>Dragon Rift</b> nearly swallowed the continent.
It was sealed at a price: humans and dragons signed the <em>Wings Accord</em> —
and ever since, every rider-dragon pair holds the rift border.</p>
<p>Highflight Academy trains such riders. Here you find your calling,
your dragon — and sometimes your fate.</p>
<p><i>The school year begins tomorrow.</i></p>`,
            },
        },
        {
            id: 'map',
            type: 'info',
            skippable: true,
            title: {
                ru: 'Карта академии',
                en: 'Academy map',
            },
            subtitle: {
                ru: 'Ориентируйся — пригодится уже в первую неделю',
                en: 'Get your bearings — you will need them in week one',
            },
            html: {
                // Свою картинку можно положить в карточку (assets) или на любой хостинг:
                ru: `
<img src="https://placehold.co/900x380/1a1626/8f7bff?text=%F0%9F%97%BA%EF%B8%8F+Academy+Map" alt="Карта академии">
<p>Три крыла академии: <b>Небесные конюшни</b> на востоке, <b>Башня Свитков</b> в центре
и <b>Арена Бурь</b> на западе. Разлом виден с любой башни — и напоминает о себе каждую ночь.</p>`,
                en: `
<img src="https://placehold.co/900x380/1a1626/8f7bff?text=%F0%9F%97%BA%EF%B8%8F+Academy+Map" alt="Academy map">
<p>Three wings: the <b>Sky Stables</b> to the east, the <b>Scroll Tower</b> at the center,
and the <b>Storm Arena</b> to the west. The Rift is visible from every tower — and it reminds
of itself every night.</p>`,
            },
        },
        {
            id: 'wing',
            type: 'choice',
            title: {
                ru: 'Куда направишься в первый день?',
                en: 'Where do you head on your first day?',
            },
            subtitle: {
                ru: 'От выбора зависит, с чего начнётся твоя история',
                en: 'Your choice defines how your story begins',
            },
            options: [
                {
                    id: 'stables',
                    emoji: '🐉',
                    name: { ru: 'Небесные конюшни', en: 'Sky Stables' },
                    tags: { ru: 'драконы • смелость', en: 'dragons • courage' },
                    description: {
                        ru: 'Молодой дракон Бриз сам выбрал тебя — странно и пугающе.',
                        en: 'A young dragon named Breeze chose you herself — strange and terrifying.',
                    },
                    greeting: 1,
                    vars: { wing: 'stables' },
                },
                {
                    id: 'tower',
                    emoji: '📖',
                    name: { ru: 'Башня Свитков', en: 'Scroll Tower' },
                    tags: { ru: 'знания • тайны', en: 'lore • secrets' },
                    description: {
                        ru: 'Архивариус нашла твоё имя в документе двухсотлетней давности.',
                        en: 'The archivist found your name in a two-hundred-year-old document.',
                    },
                    greeting: 2,
                    vars: { wing: 'tower' },
                },
                {
                    id: 'arena',
                    emoji: '⚔️',
                    name: { ru: 'Арена Бурь', en: 'Storm Arena' },
                    tags: { ru: 'поединки • слава', en: 'duels • glory' },
                    description: {
                        ru: 'Тебя вызвали на бой в первый же день. Хороший знак... наверное.',
                        en: 'You were challenged to a duel on day one. Good sign... probably.',
                    },
                    greeting: 0,
                    vars: { wing: 'arena' },
                    // ⚠️ Персона меняется ТОЛЬКО если явно указать persona — по умолчанию
                    //    движок никогда не трогает персону юзера:
                    // persona: { name: 'Кайра', description: 'Курсантка Академии Высокого Полёта' },
                },
            ],
        },
    ],

    // ── Заголовки приветствий (индексы = alternate_greetings) ─────
    greetings: [
        { emoji: '⚔️', title: { ru: 'Начало: вызов на Арене', en: 'Start: challenged at the Arena' } },
        { emoji: '🐉', title: { ru: 'Начало: дракон выбрал тебя', en: 'Start: the dragon chose you' } },
        { emoji: '📖', title: { ru: 'Начало: имя в древнем свитке', en: 'Start: your name in an old scroll' } },
    ],

    // ── Зарезервировано для будущих слоёв (сейчас игнорируется) ──
    lorebook: null,
    stats: null,
};
