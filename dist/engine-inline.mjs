/**
 * AlhenaCore — движок интро-визардов для публикуемых SillyTavern-карточек.
 *
 * Требует TavernHelper (JS-Slash-Runner) 4.x. Загружается скриптом-ссылкой из
 * карточки (см. bots/seraphina.js) или инлайн-бандлом dist/engine-inline.mjs;
 * живёт в этом репо и обновляется автоматически.
 *
 * Архитектура v3: помимо легаси step-конфигов ({template: {css, render}}) движок
 * умеет шаблоны-приложения — config.template = URL папки с index.html; движок
 * fetch'ит его (no-store), инлайнит в интро-iframe и вызывает
 * window.AHCORE_TEMPLATE.mount(bridge, host). Весь UI (шаги/peek/chooser) живёт
 * в шаблоне; движок хостит: старт/is_hidden/state/финал/рестарт + встроенный
 * lite-chooser, если шаблон не загрузился.
 *
 * Публичный API:
 *   boot(config, meta) — запустить движок с конфигом бота (см. README.md).
 *
 * Версия должна совпадать с engine/version.json.
 */

const ENGINE_VERSION = '0.5.1';

/** Маркер, по которому движок узнаёт своё интро-сообщение в чате. */
const MARKER = 'data-ahcore="1"';

/** Ключ chat-переменных движка. */
const STATE_KEY = 'ahcore';

/** Ограничение движка v1: групповые чаты не поддерживаются. */

//----------------------------------------------------------------------------------------------------------------------
// i18n: встроенные строки интерфейса (переопределяются config.i18n)
//----------------------------------------------------------------------------------------------------------------------

const UI_STRINGS = {
    ru: {
        next: 'Далее →',
        skip: 'Пропустить',
        pick: 'Выбрать',
        peek: 'Подсмотреть',
        peekHide: 'Скрыть',
        chooserTitle: 'Выбери вступление',
        chooserHint: 'Все варианты начала истории этой карточки — выбери любой:',
        chooserBack: '← Вернуться к настройке',
        restart: '↺ Интро заново',
        greetingFallback: 'Вступление',
        startFallback: 'Начало истории',
        noEngine: 'AlhenaCore: интерфейс интро недоступен. Установи расширение TavernHelper (JS-Slash-Runner).',
        renderError: 'AlhenaCore: не удалось отрисовать интро — ошибка в шаблоне бота (подробности в консоли, F12).',
        // Превью-строка перед код-блоком интро: в чате гасится chromeless-CSS,
        // в списке «Последние чаты» это единственный читаемый текст.
        previewOf: '*{emoji} {title}*',
        progressOf: '{a} / {b}',
    },
    en: {
        next: 'Next →',
        skip: 'Skip',
        pick: 'Choose',
        peek: 'Peek',
        peekHide: 'Hide',
        chooserTitle: 'Choose your intro',
        chooserHint: 'Every opening variant of this card — pick any:',
        chooserBack: '← Back to setup',
        restart: '↺ Restart intro',
        greetingFallback: 'Greeting',
        startFallback: 'Story start',
        noEngine: 'AlhenaCore: intro UI is unavailable. Install the TavernHelper (JS-Slash-Runner) extension.',
        renderError: 'AlhenaCore: failed to render the intro — bot template error (details in console, F12).',
        previewOf: '*{emoji} {title}*',
        progressOf: '{a} / {b}',
    },
};

//----------------------------------------------------------------------------------------------------------------------
// Конфиг: нормализация и утилиты
//----------------------------------------------------------------------------------------------------------------------

/**
 * Нормализация template из конфига.
 *  - строка '…/' или {url, layout: 'single'|'split'} → v3-режим (шаблон-приложение);
 *  - {css, render} → легаси v2 (кастомный рендер step-машины);
 *  - null → базовый рендер v2.
 */
function normalizeTemplate(raw) {
    if (typeof raw === 'string' && raw) return { url: raw, layout: 'single', css: null, render: null };
    if (raw && typeof raw === 'object') {
        if (typeof raw.url === 'string' && raw.url) {
            return { url: raw.url, layout: raw.layout === 'split' ? 'split' : 'single', css: null, render: null };
        }
        return { url: null, layout: 'single', css: raw.css ?? null, render: raw.render ?? null };
    }
    return { url: null, layout: 'single', css: null, render: null };
}

/**
 * Приводит конфиг бота к каноническому виду и валидирует.
 * Бросает ошибку, если конфиг непригоден (лоадер тогда просто молчит).
 * v3-конфиг (template.url) может быть без steps — весь UI в шаблоне.
 */
function normalizeConfig(raw) {
    const c = raw ?? {};
    const template = normalizeTemplate(c.template);
    const hasSteps = Array.isArray(c.steps) && c.steps.length > 0;
    if (!hasSteps && !template.url) {
        throw new Error('AlhenaCore: config.steps is empty or missing');
    }

    const steps = hasSteps ? c.steps.map((step, i) => {
        const s = step ?? {};
        const normalized = {
            id: String(s.id ?? `step_${i}`),
            type: s.type === 'choice' ? 'choice' : 'info',
            skippable: s.skippable !== false,
            title: s.title ?? '',
            subtitle: s.subtitle ?? '',
            // when — условие видимости (функция); сериализуется в интро-сообщение
            // в buildIntroFragment (JSON функции не переживают).
            when: s.when ?? null,
        };
        if (normalized.type === 'info') {
            normalized.html = s.html ?? '';
            normalized.goto = s.goto ?? null;
        } else {
            normalized.options = (Array.isArray(s.options) ? s.options : []).map((o, j) => ({
                id: String(o?.id ?? `option_${j}`),
                emoji: o?.emoji ?? '✦',
                name: o?.name ?? o?.id ?? `Option ${j + 1}`,
                tags: o?.tags ?? '',
                description: o?.description ?? '',
                greeting: Number.isInteger(o?.greeting) ? o.greeting : null,
                goto: o?.goto ?? null,
                vars: (o?.vars && typeof o.vars === 'object') ? o.vars : {},
                when: o?.when ?? null,
                // Персона применяется ТОЛЬКО если автор бота явно задал её у варианта.
                persona: (o?.persona && typeof o.persona === 'object') ? o.persona : null,
            }));
        }
        return normalized;
    }) : [];

    return {
        bot_id: String(c.bot_id ?? 'alhena-bot'),
        lang: c.lang === 'ru' || c.lang === 'en' ? c.lang : 'auto',
        skip: c.skip === false ? false : (c.skip === 'default' ? 'default' : 'chooser'),
        restartButton: c.restartButton !== false,
        showProgress: c.showProgress !== false,
        hideAttribution: c.hideAttribution !== false,
        theme: (c.theme && typeof c.theme === 'object') ? c.theme : {},
        i18n: (c.i18n && typeof c.i18n === 'object') ? c.i18n : {},
        greetings: Array.isArray(c.greetings) ? c.greetings : [],
        steps,
        template,
        // Зарезервировано для будущих слоёв (v1 не используется):
        lorebook: c.lorebook ?? null,
        stats: c.stats ?? null,
    };
}

/** Текст может быть строкой или {ru, en} — выбираем по языку с фолбэком. */
function resolveText(value, lang) {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'object') {
        if (value[lang] != null) return String(value[lang]);
        if (value.en != null) return String(value.en);
        const first = Object.values(value).find(v => v != null);
        return first != null ? String(first) : '';
    }
    return String(value);
}

/** Определяем язык интерфейса: конфиг → локаль ST → локаль браузера. */
function detectLang(config) {
    if (config.lang === 'ru' || config.lang === 'en') return config.lang;
    let loc = '';
    try {
        const ctx = SillyTavern.getContext();
        loc = String(ctx?.locale || ctx?.language || localStorage.getItem('language') || '');
    } catch { /* ignore */ }
    if (!loc) {
        try { loc = String(navigator.language || ''); } catch { /* ignore */ }
    }
    return /^ru/i.test(loc) ? 'ru' : 'en';
}

/** Словарь строк: встроенные + переопределения из config.i18n[lang]. */
function makeT(config, lang) {
    const base = UI_STRINGS[lang] ?? UI_STRINGS.en;
    const extra = (config.i18n?.[lang] && typeof config.i18n[lang] === 'object') ? config.i18n[lang] : {};
    return (key, ...args) => {
        const v = extra[key] ?? base[key];
        return typeof v === 'function' ? v(...args) : (v ?? key);
    };
}

//----------------------------------------------------------------------------------------------------------------------
// Состояние визарда: chat-переменные (переживают перезагрузку страницы)
//----------------------------------------------------------------------------------------------------------------------

function readState() {
    try {
        const vars = getVariables({ type: 'chat' });
        return (vars && vars[STATE_KEY]) ?? null;
    } catch {
        return null;
    }
}

/** Глубоко вливает patch в ahcore-переменную чата. */
function patchState(patch) {
    try {
        insertOrAssignVariables({ [STATE_KEY]: patch }, { type: 'chat' });
    } catch (e) {
        console.error('[AlhenaCore] failed to patch state', e);
    }
}

/** Полностью заменяет ahcore-переменную (null — удалить). Атомарно, без шаринга ссылок. */
function replaceState(state) {
    try {
        updateVariablesWith((vars) => {
            const next = { ...vars };
            if (state === null) delete next[STATE_KEY];
            else next[STATE_KEY] = state;
            return next;
        }, { type: 'chat' });
    } catch (e) {
        console.error('[AlhenaCore] failed to replace state', e);
    }
}

//----------------------------------------------------------------------------------------------------------------------
// Приветствия карточки: список для экрана самостоятельного выбора и подсмотра
//----------------------------------------------------------------------------------------------------------------------

/** Убирает разметку, оставляя читаемый кусок текста. */
function plainExcerpt(text, limit = 140) {
    const plain = String(text ?? '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[*_~#>|]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return plain.length > limit ? plain.slice(0, limit).trimEnd() + '…' : plain;
}

/**
 * Строит список приветствий по исходным свайпам первого сообщения.
 * В SillyTavern alternate greetings — это свайпы сообщения 0:
 * index 0 = first_mes, 1..n — альтернативные приветствия.
 */
function buildGreetingList(config, swipes, lang) {
    const t = makeT(config, lang);
    return swipes.map((text, i) => {
        const cfg = config.greetings[i];
        const title = resolveText(cfg?.title, lang);
        return {
            index: i,
            emoji: cfg?.emoji ?? '📜',
            title: title || (i === 0 ? t('startFallback') : `${t('greetingFallback')} ${i}`),
            excerpt: plainExcerpt(text),
        };
    });
}

//----------------------------------------------------------------------------------------------------------------------
// Роутинг/when: чистые хелперы (инжект в рантайм сообщения + node-тесты)
//----------------------------------------------------------------------------------------------------------------------

/**
 * ЕДИНСТВЕННЫЙ источник правды логики when/роутинга. buildIntroFragment
 * инжектит её ИСХОДНИК в интро-iframe (window.AHCORE_ROUTING), поэтому функция
 * не должна ссылаться на внешние переменные движка. Экспорт — для мини-тестов
 * (tools/test-engine.mjs, node без фреймворка).
 */
export function AHCORE_ROUTING() {
    /** when сериализуется в строку (функция не переживает JSON) — восстанавливаем. */
    const reviver = (src) => {
        try { return new Function(`return (${src})`)(); } catch { return null; }
    };
    /** Виден ли шаг/опция при текущих answers/vars: when() === false → скрыть. */
    const whenVisible = (item, answers, vars) => {
        if (typeof item.when !== 'function') return true;
        try { return Boolean(item.when(answers ?? {}, vars ?? {})); } catch { return true; }
    };
    /** Индекс шага по id или null (шаг исчез из конфига mid-wizard). */
    const stepIndexById = (steps, id) => {
        const i = steps.findIndex((s) => s.id === id);
        return i >= 0 ? i : null;
    };
    /** Первый ВИДИМЫЙ шаг от index (вперёд): when === false проскакивается. null → финал. */
    const nextVisibleStep = (steps, index, answers, vars) => {
        for (let i = index; i < steps.length; i++) {
            if (whenVisible(steps[i], answers, vars)) return i;
        }
        return null;
    };
    /** Индексы всех видимых шагов — для точек прогресса («3 / 3» по видимым). */
    const visibleIndices = (steps, answers, vars) => {
        const out = [];
        for (let i = 0; i < steps.length; i++) {
            if (whenVisible(steps[i], answers, vars)) out.push(i);
        }
        return out;
    };
    return { reviver, whenVisible, stepIndexById, nextVisibleStep, visibleIndices };
}

//----------------------------------------------------------------------------------------------------------------------
// Рантайм визарда внутри iframe-сообщения (самодостаточный, внедряется как исходник)
//----------------------------------------------------------------------------------------------------------------------

/**
 * ВАЖНО: эта функция НЕ должна ссылаться на внешние переменные движка —
 * её исходник целиком внедряется в интро-сообщение. Доступные глобалы:
 * getVariables, insertOrAssignVariables, createChatMessages, getLastMessageId
 * (их инжектирует TavernHelper в каждый message-iframe).
 */
function AHCORE_MESSAGE_RUNTIME() {
    const D = window.AHCORE;
    const app = document.getElementById('ahcore-app');
    if (!D || !app) return;

    // Индекс открытой панели подсмотра (кнопка «Подсмотреть» на карточках выбора).
    let peekIndex = null;

    // Busy-флаг финала: finalize() асинхронен (createChatMessages), повторный клик
    // до записи completed дублировал бы приветствие. Гасится при ошибке (retry).
    let finalizing = false;

    // Компиляция template.render кэшируется: без кэша new Function дёргается
    // на каждый рендер (каждый шаг, каждый тоггл подсмотра).
    let customRenderFn;
    const getCustomRender = () => {
        if (customRenderFn !== undefined) return customRenderFn;
        try {
            customRenderFn = new Function(`return (${D.template.render})`)();
        } catch (e) {
            console.error('[AlhenaCore] template.render compile failed', e);
            customRenderFn = null;
        }
        return customRenderFn;
    };

    //----------------------------------------------------------------- when-условия / роутинг
    // when сериализуется движком в строку (функция не переживает JSON) — восстанавливаем.
    // Сигнатура: when(answers, vars) → boolean. answers/vars — из ahcore-состояния.
    // Чистые хелперы when/роутинга инжектятся тем же скриптом (см. buildIntroFragment)
    // — тот же исходник тестируется в node (tools/test-engine.mjs).
    const R = window.AHCORE_ROUTING;
    for (const step of D.steps) {
        if (typeof step.when === 'string') step.when = R.reviver(step.when);
        for (const option of step.options ?? []) {
            if (typeof option.when === 'string') option.when = R.reviver(option.when);
        }
    }

    //----------------------------------------------------------------- утилиты
    // Сущности собираются конкатенацией: пайплайн рендера сообщения декодирует
    // HTML-entities в код-блоке, и литеральные entity-строки в исходнике ломались.
    const E_AMP = '&' + 'amp;', E_LT = '&' + 'lt;', E_GT = '&' + 'gt;', E_QUOT = '&' + 'quot;', E_APOS = '&' + '#39;';
    const esc = (s) => String(s ?? '')
        .replaceAll('&', E_AMP).replaceAll('<', E_LT).replaceAll('>', E_GT)
        .replaceAll('"', E_QUOT).replaceAll("'", E_APOS);

    /** Резолвер текстов {ru, en} → строка (копия движкового resolveText, рантайм самодостаточен). */
    const rt = (value) => {
        if (value == null) return '';
        if (typeof value === 'string') return value;
        if (typeof value === 'object') {
            if (value[D.lang] != null) return String(value[D.lang]);
            if (value.en != null) return String(value.en);
            const first = Object.values(value).find((v) => v != null);
            return first != null ? String(first) : '';
        }
        return String(value);
    };

    /** Мини-разметка для панели подсмотра: **bold**, *italic*, переносы строк. */
    const mdLite = (s) => esc(s)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');

    const progressLabel = (a, b) => String(D.strings.progressOf ?? '{a} / {b}')
        .replaceAll('{a}', String(a)).replaceAll('{b}', String(b));

    const readState = () => {
        try { return getVariables({ type: 'chat' })?.ahcore ?? {}; } catch { return {}; }
    };
    const writeState = (patch) => {
        try {
            insertOrAssignVariables({ ahcore: patch }, { type: 'chat' });
            // Немедленный сейв метаданных: дебаунс ~1с терял последний шаг,
            // если перезагрузка/закрытие страницы случались сразу после клика.
            window.SillyTavern.getContext().saveMetadata?.();
        } catch (e) { console.error(e); }
    };

    /** Тема родителя → CSS-переменные рантайма. */
    function applyTheme() {
        let cs = null;
        try { cs = getComputedStyle(window.parent.document.documentElement); } catch { /* ignore */ }
        const get = (name, fallback) => {
            try { return (cs?.getPropertyValue(name) ?? '').trim() || fallback; } catch { return fallback; }
        };
        const theme = D.theme ?? {};
        const set = (name, value) => app.style.setProperty(name, value);
        set('--ah-text', get('--SmartThemeBodyColor', '#dddddd'));
        set('--ah-quote', get('--SmartThemeQuoteColor', '#8b6fc9'));
        set('--ah-em', get('--SmartThemeEmColor', '#c9a86f'));
        set('--ah-border', get('--SmartThemeBorderColor', 'rgba(128,128,128,.35)'));
        set('--ah-tint', get('--SmartThemeBlurTintColor', '#1a1a22'));
        set('--ah-font', get('--SmartThemeFontName', 'system-ui, sans-serif'));
        // Акцент бота перекрывает тему, если задан.
        if (theme.accent) set('--ah-accent', theme.accent); else set('--ah-accent', 'var(--ah-quote)');
        if (theme.accent2) set('--ah-accent2', theme.accent2); else set('--ah-accent2', 'var(--ah-em)');
    }

    /** Прячет аватар/имя персонажа и свайп-UI у своего сообщения (same-origin доступ к родителю). */
    function hideMessageChrome() {
        try {
            const mes = window.frameElement?.closest('.mes');
            if (!mes) return;
            mes.classList.add('ahcore-chromeless');
            const parentDoc = window.parent.document;
            // Перезаписываем стиль при каждом рантайме: при reload страницы старый
            // iframe чата вставляет свой стиль раньше нового, а «вставь, если нет»
            // оставил бы устаревшее правило (селекторы движка меняются между версиями).
            parentDoc.getElementById('ahcore-chromeless-style')?.remove();
            const style = parentDoc.createElement('style');
            style.id = 'ahcore-chromeless-style';
            style.textContent = [
                '.mes.ahcore-chromeless .mesAvatarWrapper',
                '.mes.ahcore-chromeless .ch_name',
                '.mes.ahcore-chromeless .swipe_left',
                '.mes.ahcore-chromeless .swipe_right',
                '.mes.ahcore-chromeless .swipes-counter',
                '.mes.ahcore-chromeless .swipe_counter',
                '.mes.ahcore-chromeless .mes_swipes',
            ].join(',') + '{display:none !important;}'
                // Строка-превью перед код-блоком (см. startIntro) нужна только
                // списку «Последние чаты»; в чате её место занимает iframe.
                // TH оборачивает рендер в .TH-render — превью-<p> стоит ПЕРЕД ним.
                + '.mes.ahcore-chromeless .mes_text > p:has(+ .TH-render){display:none !important;}'
                // Полноэкранный режим интро: сообщение выходит из колонки чата
                // (sheld зажата max-width и паддингами) и занимает весь вьюпорт
                // между топ-баром и формой ввода. Хэдер-режим (ah-mode-header)
                // остаётся в потоке — там полноэкранность не нужна.
                // width не задаём: left/right+margin растягивают без переполнения.
                + '.mes.ahcore-chromeless:not(.ah-mode-header){'
                + 'position:fixed;left:0;right:0;top:var(--ahTopBarH,35px);bottom:0;'
                + 'max-width:100vw !important;margin:0 !important;'
                + 'padding:0 !important;z-index:50;background:var(--SmartThemeBlurTintColor,#111);'
                + '}'
                + '.mes.ahcore-chromeless:not(.ah-mode-header) .mes_text{'
                + 'padding:0 !important;width:100%;height:100%;max-width:none !important;'
                + '}'
                + '.mes.ahcore-chromeless:not(.ah-mode-header) .TH-render iframe{'
                + 'width:100% !important;height:calc(100vh - var(--ahTopBarH,35px) - 2px) !important;'
                + 'border:none !important;'
                + '}'
                + '.mes.ahcore-chromeless:not(.ah-mode-header) .mes_text{overflow:hidden;}';
            // TH сам подстроит высоту iframe под контент: контент = 100vh-сцена,
            // поэтому вычисленная высота совпадёт с фиксированной — без цикла роста.
            parentDoc.head.appendChild(style);
        } catch { /* нет доступа — остаётся обычная атрибуция */ }
    }

    //----------------------------------------------------------------- шаблоны
    function progressHtml(stepIndex) {
        if (!D.showProgress || D.steps.length < 2) return '';
        // readState один раз на весь расчёт (было — дважды на каждый шаг в цикле).
        const st = readState();
        const visibleIdx = R.visibleIndices(D.steps, st.answers ?? {}, st.vars ?? {});
        // Нет видимых шагов — прогресс не рисуем (рендер уйдёт в хэдер/финал).
        if (visibleIdx.length === 0) return '';
        // «3 / 3» считаем по видимым шагам: скрытые when-условием не показываются
        // и не должны завышать счётчик.
        const pos = visibleIdx.indexOf(stepIndex);
        const cur = pos >= 0 ? pos + 1 : visibleIdx.length;
        const dots = visibleIdx.map((i) =>
            `<span class="ah-dot${i === stepIndex ? ' ah-dot--cur' : (visibleIdx.indexOf(i) < visibleIdx.indexOf(stepIndex) ? ' ah-dot--done' : '')}"></span>`).join('');
        return `<div class="ah-progress"><span class="ah-progress__label">${esc(progressLabel(cur, visibleIdx.length))}</span>${dots}</div>`;
    }

    /** Кнопка «Пропустить» (если шаг помечен skippable: false — не показываем). */
    function skipBtnHtml(step) {
        if (D.skip === false) return '';
        if (step && step.skippable === false) return '';
        return `<button class="ah-btn ah-btn--ghost" data-action="skip">${esc(D.strings.skip)}</button>`;
    }

    /** Кнопка подсмотра (только у вариантов с конкретным приветствием). */
    function peekBtnHtml(greetingIndex) {
        if (!Number.isInteger(greetingIndex)) return '';
        const label = peekIndex === greetingIndex ? D.strings.peekHide : D.strings.peek;
        return `<button class="ah-peek-btn" data-action="peek" data-greeting="${greetingIndex}">👁 ${esc(label)}</button>`;
    }

    /** Панель подсмотра: полный текст выбранного приветствия. */
    function peekPanelHtml() {
        if (peekIndex == null) return '';
        const g = D.greetings[peekIndex] ?? {};
        const text = D.original_swipes[peekIndex] ?? '';
        return `
<div class="ah-peek">
  <div class="ah-peek__title">${esc(g.emoji ?? '👁')} ${esc(g.title ?? '')}</div>
  <div class="ah-peek__text">${mdLite(text)}</div>
</div>`;
    }

    function renderInfo(step, stepIndex) {
        const bodyHtml = typeof step.html === 'string' ? step.html : rt(step.html);
        return `
${progressHtml(stepIndex)}
<header class="ah-head">
  <h2 class="ah-title">${esc(rt(step.title))}</h2>
  ${step.subtitle ? `<p class="ah-subtitle">${esc(rt(step.subtitle))}</p>` : ''}
</header>
<div class="ah-body">${bodyHtml ?? ''}</div>
<footer class="ah-footer">
  ${skipBtnHtml(step)}
  <button class="ah-btn ah-btn--primary" data-action="next">${esc(D.strings.next)}</button>
</footer>`;
    }

    function renderChoice(step, stepIndex, st) {
        // Опции с when === false не показываются.
        const visibleOptions = step.options.filter((o) => R.whenVisible(o, st.answers, st.vars));
        const cards = visibleOptions.map((o) => `
  <div class="ah-card" data-action="choose" data-option="${esc(o.id)}" role="button" tabindex="0">
    <div class="ah-card__top">
      <span class="ah-card__emoji">${esc(o.emoji)}</span>
      ${peekBtnHtml(o.greeting)}
    </div>
    <span class="ah-card__name">${esc(rt(o.name))}</span>
    ${o.tags ? `<span class="ah-card__tags">${esc(rt(o.tags))}</span>` : ''}
    ${o.description ? `<span class="ah-card__desc">${esc(rt(o.description))}</span>` : ''}
  </div>`).join('');
        return `
${progressHtml(stepIndex)}
<header class="ah-head">
  <h2 class="ah-title">${esc(rt(step.title))}</h2>
  ${step.subtitle ? `<p class="ah-subtitle">${esc(rt(step.subtitle))}</p>` : ''}
</header>
<div class="ah-grid">${cards}</div>
${peekPanelHtml()}
<footer class="ah-footer">${skipBtnHtml(step)}</footer>`;
    }

    function renderChooser() {
        const items = D.greetings.map((g) => `
  <div class="ah-greet" data-action="choose-greeting" data-index="${g.index}" role="button" tabindex="0">
    <span class="ah-greet__emoji">${esc(g.emoji)}</span>
    <span class="ah-greet__text">
      <span class="ah-greet__title">${esc(g.title)}</span>
      ${g.excerpt ? `<span class="ah-greet__excerpt">${esc(g.excerpt)}</span>` : ''}
    </span>
    ${peekBtnHtml(g.index)}
    <span class="ah-greet__pick">${esc(D.strings.pick)}</span>
  </div>`).join('');
        return `
<header class="ah-head">
  <h2 class="ah-title">${esc(D.strings.chooserTitle)}</h2>
  <p class="ah-subtitle">${esc(D.strings.chooserHint)}</p>
</header>
<div class="ah-list">${items}</div>
${peekPanelHtml()}
<footer class="ah-footer">
  <button class="ah-btn ah-btn--ghost" data-action="chooser-back">${esc(D.strings.chooserBack)}</button>
</footer>`;
    }

    /** Сигнал рестарта в script-iframe движка: setChatMessages на само сообщение
     *  из iframe нельзя (iframe пересоздаётся mid-flight) — исполнение в движке. */
    function restartSignal() {
        try { eventEmit('ahcore:restart', { bot_id: D.bot_id }); }
        catch (e) { console.error('[AlhenaCore] restart signal failed', e); }
    }

    /** Хэдер истории: компактный след интро, остающийся в чате после выбора. */
    function renderHeader(st) {
        app.classList.add('ah-mode-header');
        // Синхронно на .mes: fullscreen-режим (fixed-позицирование chromeless-сообщения)
        // селектится через :not(.ah-mode-header) — без этого хэдер остался бы на весь экран.
        try { window.frameElement?.closest('.mes')?.classList.add('ah-mode-header'); } catch { /* ignore */ }
        const g = D.greetings[st.greeting] ?? {};
        const title = g.title || D.strings.startFallback;
        app.innerHTML = `
<div class="ah-header">
  <span class="ah-header__emoji">${esc(g.emoji ?? '📖')}</span>
  <span class="ah-header__title">${esc(title)}</span>
  <button class="ah-header__restart" data-action="restart" title="${esc(D.strings.restart)}">↺</button>
</div>`;
        // Ховер-рестарт из чата (паритет с v3-рантаймом; QR-кнопка при
        // restartButton:false недоступна). Рантайм может исполниться повторно
        // без пересоздания iframe — вешаем один раз.
        if (!app.dataset.ahRestartBound) {
            app.dataset.ahRestartBound = '1';
            app.addEventListener('click', (e) => {
                const el = e.target.closest('[data-action="restart"]');
                if (el && app.contains(el)) restartSignal();
            });
        }
    }

    /** Кастомный шаблон бота: render(ctx) → html. Экшены биндятся по data-атрибутам. */
    function renderCustom(step, stepIndex, st) {
        const render = getCustomRender();
        if (typeof render !== 'function') {
            // render задан, но не скомпилировался — это ошибка шаблона, а не
            // отсутствие TH; noEngine здесь вводил бы в заблуждение.
            return `<div class="ah-error">${esc(D.strings.renderError)}</div>`;
        }
        const ctx = {
            step, stepIndex, steps: D.steps, greetings: D.greetings, answers: st.answers ?? {},
            vars: st.vars ?? {},
            lang: D.lang, strings: D.strings,
        };
        return String(render(ctx));
    }

    //----------------------------------------------------------------- роутинг
    // Хелперы stepIndexById/nextVisibleStep/whenVisible — из AHCORE_ROUTING (R).

    async function showStep(index) {
        writeState({ step: index, screen: null });
        render();
    }

    /** Прыжок на следующий видимый шаг (или финал), с учётом явного goto. */
    async function advance(fromIndex, gotoId, st) {
        const answers = st?.answers ?? {};
        const vars = st?.vars ?? {};
        if (gotoId) {
            const target = R.stepIndexById(D.steps, gotoId);
            if (target != null && R.whenVisible(D.steps[target], answers, vars)) {
                return showStep(target);
            }
        }
        const next = R.nextVisibleStep(D.steps, fromIndex, answers, vars);
        if (next == null) return finalize(0);
        return showStep(next);
    }

    async function chooseOption(step, optionId) {
        const option = step.options.find((o) => o.id === optionId);
        if (!option) return render();
        const st = readState();
        const answers = { ...(st.answers ?? {}) };
        answers[step.id] = option.id;
        const vars = { ...(st.vars ?? {}), ...(option.vars ?? {}) };
        writeState({ answers, vars });
        if (option.persona && typeof option.persona === 'object') {
            // Явно заданная автором persona: меняет имя/описание текущей персоны юзера.
            try {
                await replacePersona('current', {
                    name: String(option.persona.name ?? ''),
                    description: String(option.persona.description ?? ''),
                });
            } catch (e) { console.error('[AlhenaCore] persona apply failed', e); }
        }
        if (Number.isInteger(option.greeting)) return finalize(option.greeting);
        // goto и следующие шаги фильтруются по when с УЖЕ обновлёнными answers.
        const updated = { ...st, answers, vars };
        if (option.goto) {
            const target = R.stepIndexById(D.steps, option.goto);
            if (target != null && R.whenVisible(D.steps[target], answers, vars)) {
                return showStep(target);
            }
        }
        // Шаг мог исчезнуть из конфига mid-wizard (обновление карточки): clamp —
        // иначе stepIndexById → null, null + 1 = 1 и шаг 0 молча пропускается.
        const idx = R.stepIndexById(D.steps, step.id);
        return advance(idx == null ? 0 : idx + 1, null, updated);
    }

    async function doSkip() {
        if (D.skip === 'chooser') {
            writeState({ screen: 'chooser' });
            return render();
        }
        return finalize(0);
    }

    /**
     * Финал (v2): выбранное приветствие добавляется СЛЕДУЮЩИМ сообщением персонажа,
     * интро-сообщение остаётся первым — скрытым из контекста — и превращается в хэдер.
     */
    async function finalize(greetingIndex) {
        // Финал асинхронен (createChatMessages): повторный клик до записи completed
        // вставлял бы приветствие второй раз. finalizing гасит дубли; при ошибке
        // флаг сбрасывается — юзер может нажать снова.
        if (finalizing) return;
        finalizing = true;
        try {
            const st = readState();
            const swipes = Array.isArray(st.original_swipes) && st.original_swipes.length
                ? st.original_swipes
                : [D.original_greeting];
            const idx = Math.max(0, Math.min(greetingIndex, swipes.length - 1));
            const text = swipes[idx] ?? '';
            await createChatMessages([{ role: 'assistant', message: text }], { insert_at: 'end' });
            const gid = getLastMessageId();
            writeState({ completed: true, greeting: idx, greeting_message_id: gid, screen: null });
            render();
            // Немедленный сейв чата: дебаунс ST терял greeting+state при быстром уходе из чата.
            try { await window.SillyTavern.getContext().saveChat?.(); } catch { /* ignore */ }
        } finally {
            finalizing = false;
        }
    }

    //----------------------------------------------------------------- события
    async function onAction(el) {
        const action = el.dataset.action;
        const st = readState();
        if (st.completed) return;
        if (action === 'next') {
            const i = st.step ?? 0;
            const step = D.steps[i];
            return advance(i + 1, step?.goto, st);
        }
        if (action === 'choose') {
            // Клампим индекс как в render(): конфиг мог сжаться mid-wizard.
            const i = Math.max(0, Math.min(st.step ?? 0, D.steps.length - 1));
            const step = D.steps[i];
            if (!step) return render();
            return chooseOption(step, el.dataset.option);
        }
        if (action === 'skip') return doSkip();
        if (action === 'choose-greeting') return finalize(Number(el.dataset.index));
        if (action === 'peek') {
            const idx = Number(el.dataset.greeting);
            peekIndex = peekIndex === idx ? null : idx;
            render();
            // Подтягиваем панель подсмотра в зону видимости
            app.querySelector('.ah-peek')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            return;
        }
        if (action === 'chooser-back') {
            writeState({ screen: null });
            return render();
        }
    }

    function render() {
        const st = readState();
        // Тема и скрытие атрибуции — для ОБЕИХ веток: iframe при перезаходе в чат
        // создаётся заново прямо в режиме хэдера, и без этого у хэдера вылезают
        // аватар/имя персонажа и пропадают акцентные линии.
        applyTheme();
        if (D.hideAttribution) hideMessageChrome();
        if (st.completed) {
            renderHeader(st);
            return;
        }
        app.classList.remove('ah-mode-header');
        let html = '';
        try {
            if (st.screen === 'chooser') {
                html = renderChooser();
            } else {
                let i = Math.max(0, Math.min(st.step ?? 0, D.steps.length - 1));
                // Резюм на шаге, скрытом when-условием (answers могли измениться
                // или конфиг обновился), — переезжаем на первый видимый дальше.
                if (!R.whenVisible(D.steps[i], st.answers ?? {}, st.vars ?? {})) {
                    const next = R.nextVisibleStep(D.steps, i, st.answers ?? {}, st.vars ?? {});
                    if (next == null) {
                        // Видимых шагов не осталось — финализируем state (не только рендер
                        // хэдера: future-слои читают completed, а не рисуют его).
                        const gid = Number.isInteger(st.greeting) ? st.greeting : 0;
                        writeState({ completed: true, greeting: gid, screen: null });
                        renderHeader({ ...st, greeting: gid, completed: true });
                        return;
                    }
                    i = next;
                    writeState({ step: i });
                }
                const step = D.steps[i];
                if (D.template?.render) html = renderCustom(step, i, st);
                else if (step.type === 'choice') html = renderChoice(step, i, st);
                else html = renderInfo(step, i);
            }
        } catch (e) {
            console.error('[AlhenaCore] render failed', e);
            // Это ошибка рендера (битый template.render автора), а не отсутствие
            // TH — noEngine отправил бы юзера ставить стоящее расширение.
            html = `<div class="ah-error">${esc(D.strings.renderError)}</div>`;
        }
        app.innerHTML = html;
    }

    // Делегированный клик: closest('[data-action]') находит самого вложенного
    // (кнопка «Подсмотреть» внутри карточки не триггерит выбор карточки).
    app.addEventListener('click', (e) => {
        const el = e.target.closest('[data-action]');
        if (!el || !app.contains(el)) return;
        onAction(el).catch((err) => console.error('[AlhenaCore]', err));
    });

    // Клавиатура: карточки имеют role="button" tabindex="0" — Enter/Space жмут их.
    app.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const el = e.target.closest('[data-action]');
        if (!el || !app.contains(el)) return;
        e.preventDefault();
        onAction(el).catch((err) => console.error('[AlhenaCore]', err));
    });

    render();
}

//----------------------------------------------------------------------------------------------------------------------
// Сборка интро-фрагмента для message-iframe
//----------------------------------------------------------------------------------------------------------------------

/** Базовый CSS рантайма: наследует SmartTheme, расцветка — через --ah-* переменные. */
const BASE_CSS = `
#ahcore-app{--ah-accent:var(--ah-quote);color:var(--ah-text);font-family:var(--ah-font);
  display:flex;flex-direction:column;gap:14px;min-height:60vh;padding:6px 2px;}
#ahcore-app.ah-mode-header{min-height:0;padding:2px 0;gap:0;}
/* Шаблонные контейнеры любят тянуть высоту под визард (min-height:*vh) —
   в header-режиме гасим, иначе iframe растягивается пустотой. */
#ahcore-app.ah-mode-header [data-ahcore-template-host],
#ahcore-app.ah-mode-header [data-ahcore-template-host] *{min-height:0 !important;}
.ah-head{display:flex;flex-direction:column;gap:4px;}
.ah-title{margin:0;font-size:1.35em;font-weight:700;letter-spacing:.02em;}
.ah-subtitle{margin:0;opacity:.75;font-size:.95em;}
.ah-body{line-height:1.55;font-size:1em;opacity:.95;}
.ah-body img{max-width:100%;border-radius:10px;border:1px solid var(--ah-border);}
.ah-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;}
.ah-card{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:left;cursor:pointer;
  padding:14px;border-radius:12px;border:1px solid var(--ah-border);background:color-mix(in srgb,var(--ah-tint) 60%,transparent);
  color:inherit;font:inherit;transition:border-color .15s,transform .15s;}
.ah-card:hover{border-color:var(--ah-accent);transform:translateY(-2px);}
/* Emoji + peek-кнопка в одной строке: кнопка не наезжает на длинные имена
   (было — padding-right:70px у __name под абсолютно позиционированную кнопку). */
.ah-card__top{display:flex;align-items:center;justify-content:space-between;width:100%;gap:8px;}
.ah-card__emoji{font-size:1.5em;}
.ah-card__name{font-weight:700;}
.ah-card__tags{font-size:.8em;color:var(--ah-accent2);letter-spacing:.04em;text-transform:uppercase;}
.ah-card__desc{font-size:.88em;opacity:.8;line-height:1.4;}
.ah-list{display:flex;flex-direction:column;gap:8px;}
.ah-greet{position:relative;display:flex;align-items:center;gap:12px;text-align:left;cursor:pointer;padding:12px 14px;
  border-radius:10px;border:1px solid var(--ah-border);background:color-mix(in srgb,var(--ah-tint) 60%,transparent);
  color:inherit;font:inherit;transition:border-color .15s;}
.ah-greet:hover{border-color:var(--ah-accent);}
.ah-greet__emoji{font-size:1.3em;}
.ah-greet__text{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;}
.ah-greet__title{font-weight:700;}
.ah-greet__excerpt{font-size:.85em;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.ah-greet__pick{font-size:.8em;color:var(--ah-accent);white-space:nowrap;}
.ah-peek-btn{position:absolute;top:8px;right:8px;background:transparent;border:none;color:var(--ah-accent);cursor:pointer;
  font:inherit;font-size:.72em;opacity:.65;padding:2px 8px;border-radius:6px;transition:opacity .15s,background .15s;}
.ah-peek-btn:hover{opacity:1;background:color-mix(in srgb,var(--ah-accent) 15%,transparent);}
/* Внутри __top кнопка живёт в потоке flex-строки (абсолют — только в .ah-greet). */
.ah-card__top .ah-peek-btn{position:static;}
.ah-peek{border:1px solid var(--ah-border);border-left:3px solid var(--ah-accent);border-radius:10px;
  padding:12px 14px;background:color-mix(in srgb,var(--ah-tint) 40%,transparent);}
.ah-peek__title{font-weight:700;margin-bottom:6px;}
.ah-peek__text{font-size:.92em;line-height:1.5;opacity:.9;max-height:240px;overflow-y:auto;}
.ah-header{display:flex;align-items:center;gap:10px;opacity:.8;min-width:0;}
.ah-header::before,.ah-header::after{content:'';flex:1;height:1px;background:var(--ah-border);}
.ah-header__emoji{font-size:1.05em;}
.ah-header__title{font-size:.82em;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.ah-header__restart{background:transparent;border:none;color:var(--ah-accent);cursor:pointer;font:inherit;font-size:.85em;
  opacity:0;padding:2px 8px;border-radius:6px;transition:opacity .15s,background .15s;}
.ah-header:hover .ah-header__restart,.ah-header__restart:focus-visible{opacity:.55;}
.ah-header__restart:hover{opacity:1;background:color-mix(in srgb,var(--ah-accent) 15%,transparent);}
@media (hover: none){.ah-header__restart{opacity:.4;}}
.ah-footer{display:flex;justify-content:flex-end;gap:10px;margin-top:auto;}
.ah-btn{cursor:pointer;padding:9px 18px;border-radius:10px;font:inherit;font-weight:600;
  border:1px solid var(--ah-border);transition:filter .15s,border-color .15s;}
.ah-btn--primary{background:var(--ah-accent);border-color:var(--ah-accent);color:var(--ah-tint);}
.ah-btn--primary:hover{filter:brightness(1.15);}
.ah-btn--ghost{background:transparent;color:inherit;opacity:.8;}
.ah-btn--ghost:hover{border-color:var(--ah-accent);opacity:1;}
.ah-progress{display:flex;align-items:center;gap:10px;}
.ah-progress__label{font-size:.78em;opacity:.6;letter-spacing:.08em;}
.ah-dot{width:7px;height:7px;border-radius:50%;background:var(--ah-border);display:inline-block;margin-right:4px;}
.ah-dot--done{background:var(--ah-accent2);}
.ah-dot--cur{background:var(--ah-accent);transform:scale(1.25);}
.ah-error{color:#ff9c9c;padding:16px;border:1px solid var(--ah-border);border-radius:10px;}
@media (max-width:520px){.ah-grid{grid-template-columns:1fr;}}
`;

/**
 * Короткая строка-превью перед код-блоком: единственный читаемый текст интро
 * в списке «Последние чаты» (ST показывает первые символы сырца). В чате
 * гасится chromeless-CSS (см. hideMessageChrome), в промпт не попадает —
 * сообщение целиком is_hidden.
 */
function buildPreviewLine(ctx, greetings) {
    const { lang, t } = ctx;
    const g = greetings?.[0] ?? {};
    const title = resolveText(g.title, lang) || t('startFallback');
    const line = t('previewOf').replaceAll('{emoji}', g.emoji ?? '📖').replaceAll('{title}', title);
    // Хвост из неразрывных пробелов: ST показывает в списке «Последние чаты» весь
    // сырец сообщения, обрезая его CSS-клампом до 2 строк. Без паддинга на видимые
    // строки лезет хвост код-блока («<!-- AlhenaCore v3…»). Хвост пробелов
    // выталкивает код-блок за пределы клампа (переносы по nbsp занимают строки
    // 1..N, остаток клипуется по правому краю). 600 хватает на 3-4 строки
    // мобильной ширины с запасом. В чате весь <p> гасится chromeless-CSS,
    // в промпт не попадает (is_hidden).
    return line + '\u00A0'.repeat(600);
}

/**
 * Собирает самодостаточный фрагмент (див + стили + скрипт) для message-iframe.
 * TavernHelper рендерит код-блок как iframe, если в тексте есть `<body` —
 * триггер спрятан в комментарии.
 */
function buildIntroFragment(config, ctx) {
    const { lang, greetings, originalGreeting, originalSwipes } = ctx;

    const data = {
        lang,
        bot_id: config.bot_id, // нужен restartSignal: фильтр ahcore:restart по боту
        skip: config.skip,
        showProgress: config.showProgress,
        hideAttribution: config.hideAttribution,
        theme: config.theme,
        steps: config.steps,
        greetings,
        original_greeting: originalGreeting,
        original_swipes: originalSwipes,
        template: null,
        strings: {
            next: ctx.t('next'),
            skip: ctx.t('skip'),
            pick: ctx.t('pick'),
            peek: ctx.t('peek'),
            peekHide: ctx.t('peekHide'),
            chooserTitle: ctx.t('chooserTitle'),
            chooserHint: ctx.t('chooserHint'),
            chooserBack: ctx.t('chooserBack'),
            noEngine: ctx.t('noEngine'),
            renderError: ctx.t('renderError'),
            restart: ctx.t('restart'),
            startFallback: ctx.t('startFallback'),
            progressOf: ctx.t('progressOf'),
        },
    };

    // `<` экранируем, чтобы пользовательские тексты не сломали `<script>`-тег.
    // when-функции и template.render JSON не переживают — сериализуем их в строки:
    // в рантайме они восстанавливаются через new Function (см. AHCORE_MESSAGE_RUNTIME).
    // ВАЖНО: JSON.stringify молча выкидывает функции, поэтому когда берём из ИСХОДНОГО
    // config и конвертируем .toString() в сериализуемую копию.
    const serializable = JSON.parse(JSON.stringify(data));
    if (config.template?.render) {
        serializable.template = {
            css: typeof config.template.css === 'string' ? config.template.css : '',
            render: typeof config.template.render === 'function' ? config.template.render.toString() : null,
        };
    }
    (config.steps ?? []).forEach((step, i) => {
        const dst = serializable.steps?.[i];
        if (!dst) return;
        if (typeof step.when === 'function') dst.when = step.when.toString();
        (step.options ?? []).forEach((opt, j) => {
            if (typeof opt?.when === 'function' && dst.options?.[j]) {
                dst.options[j].when = opt.when.toString();
            }
        });
    });
    const payload = JSON.stringify(serializable).replace(/</g, '\\u003c');
    const css = BASE_CSS + (config.template?.css ?? '');

    return [
        `<!-- AlhenaCore intro v${ENGINE_VERSION} (рендерится TavernHelper'ом как iframe, маркер: <body>) -->`,
        `<div id="ahcore-app" ${MARKER}></div>`,
        `<style>${css}</style>`,
        '<script type="module">',
        `window.AHCORE = ${payload};`,
        // Чистые хелперы when/роутинга: тот же исходник исполняется в node-тестах.
        `window.AHCORE_ROUTING = (${AHCORE_ROUTING.toString()})();`,
        `(${AHCORE_MESSAGE_RUNTIME.toString()})();`,
        '<' + '/script>',
    ].join('\n');
}

/**
 * Оборачивает фрагмент в код-блок. Фенс из 4 бэктиков терпит ``` внутри, но
 * строка из 4+ бэктиков в тексте приветствия его бы сломала — режем такие серии
 * до трёх ( markdown-рендер всё равно схлопнет их в текст).
 */
function wrapCodeBlock(fragment) {
    const safe = fragment.replace(/`{4,}/g, '```');
    return '````\n' + safe + '\n' + '````';
}

//----------------------------------------------------------------------------------------------------------------------
// v3: шаблоны-приложения (fetch → inline → bridge → mount)
//----------------------------------------------------------------------------------------------------------------------

/** fetch текста с no-store: браузерный кэш не должен удерживать старый файл после пуша. */
async function fetchText(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return res.text();
}

/**
 * Экранирует литералы, ломающие HTML-парсер iframe (класс бага 0.4.2).
 * В JS-строках `<\/script` семантически идентичен закрывающему тегу скрипта;
 * в CSS `\/` = '/'.
 */
function guardScriptLiteral(js) {
    return js.replace(/<\/script/gi, '<\\/script');
}

function guardStyleLiteral(css) {
    return css.replace(/<\/style/gi, '<\\/style');
}

/**
 * Скачивает шаблон бота и разбирает его на слои {markup, css, js}.
 * index.html — одиночный файл (дефолт): DOMParser'ом вытаскиваются все <style>,
 * все <script> и разметка body (без script/style). layout:'split' дополнительно
 * подтягивает app.css/app.js из той же папки. Любая ошибка — throw, вызывающий
 * код откатывается на встроенный lite-chooser.
 */
async function fetchTemplate(t) {
    const base = t.url.endsWith('/') ? t.url : t.url + '/';
    const doc = new DOMParser().parseFromString(await fetchText(base + 'index.html'), 'text/html');

    const cssParts = [...doc.querySelectorAll('style')].map((n) => n.textContent);
    const jsParts = [...doc.querySelectorAll('script')].map((n) => n.textContent);
    const body = doc.body.cloneNode(true);
    body.querySelectorAll('script, style').forEach((n) => n.remove());
    const markup = body.innerHTML;

    if (t.layout === 'split') {
        try { cssParts.push(await fetchText(base + 'app.css')); }
        catch (e) { console.warn('[AlhenaCore] split template: app.css недоступен', e); }
        try { jsParts.push(await fetchText(base + 'app.js')); }
        catch (e) { console.warn('[AlhenaCore] split template: app.js недоступен', e); }
    }

    const js = jsParts.join('\n;\n').trim();
    if (!js || !/AHCORE_TEMPLATE/.test(js)) {
        throw new Error('template script does not define AHCORE_TEMPLATE');
    }
    return { markup, css: cssParts.join('\n'), js };
}

/**
 * Собирает самодостаточный v3-фрагмент для message-iframe:
 * контейнер → стили (движок + шаблон) → разметка шаблона → скрипт шаблона
 * (определяет AHCORE_TEMPLATE) → bootstrap-модуль движка (мост/мount/хэдер/fallback).
 * tpl === null — шаблон не скачался: рантайм покажет встроенный lite-chooser.
 */
function buildTemplateFragment(config, ctx, tpl) {
    const { lang, t, greetings, originalGreeting, originalSwipes } = ctx;
    const data = {
        lang,
        bot_id: config.bot_id,
        skip: config.skip,
        showProgress: config.showProgress,
        hideAttribution: config.hideAttribution,
        theme: config.theme,
        greetings,
        original_greeting: originalGreeting,
        original_swipes: originalSwipes,
        strings: {
            next: t('next'),
            skip: t('skip'),
            pick: t('pick'),
            peek: t('peek'),
            peekHide: t('peekHide'),
            chooserTitle: t('chooserTitle'),
            chooserHint: t('chooserHint'),
            chooserBack: t('chooserBack'),
            noEngine: t('noEngine'),
            startFallback: t('startFallback'),
            progressOf: t('progressOf'),
            restart: t('restart'),
        },
    };
    const payload = JSON.stringify(data).replace(/</g, '\\u003c');
    const css = BASE_CSS + guardStyleLiteral(tpl?.css ?? '');

    const parts = [
        `<!-- AlhenaCore v3 template intro v${ENGINE_VERSION} (рендерится TavernHelper'ом как iframe, маркер: <body>) -->`,
        `<div id="ahcore-app" ${MARKER}></div>`,
        `<style>${css}</style>`,
    ];
    if (tpl) {
        // Разметка шаблона — в маркер-обёртке: рантайм перед mount переносит её
        // внутрь host-контейнера (шаблон рендерит в свои узлы через host.querySelector).
        parts.push('<div data-ahcore-template>' + tpl.markup + '</div>');
        //Concat-форма: литерал закрывающего тега скрипта в исходнике движка
        // обрывал бы srcdoc-парсер TavernHelper'а (класс бага 0.4.2).
        parts.push('<' + 'script>' + guardScriptLiteral(tpl.js) + '<' + '/script>');
    }    parts.push(
        '<script type="module">',
        `window.AHCORE = ${payload};`,
        `(${AHCORE_TEMPLATE_RUNTIME.toString()})();`,
        '<' + '/script>',
    );
    return parts.join('\n');
}

/**
 * Скачивает шаблон, при ошибке возвращает null (fallback-режим). Диагностика в лог.
 */
async function loadTemplateSafe(templateConfig) {
    try {
        return await fetchTemplate(templateConfig);
    } catch (e) {
        console.warn('[AlhenaCore] template fetch failed — используется встроенный lite-chooser', e);
        return null;
    }
}

//----------------------------------------------------------------------------------------------------------------------
// Рантайм v3 внутри iframe: мост для шаблона, хэдер, lite-chooser (самодостаточный)
//----------------------------------------------------------------------------------------------------------------------

/**
 * ВАЖНО: функция НЕ должна ссылаться на внешние переменные движка — исходник
 * целиком внедряется в интро-сообщение. Глобалы от TavernHelper (predefine.js):
 * getVariables, insertOrAssignVariables, createChatMessages, getLastMessageId,
 * eventEmit, window.SillyTavern.
 * Скрипт шаблона определяется ДО этого модуля (classic, только объявляет
 * window.AHCORE_TEMPLATE) — mount вызывается здесь, после готовности DOM.
 */
function AHCORE_TEMPLATE_RUNTIME() {
    const D = window.AHCORE;
    const app = document.getElementById('ahcore-app');
    if (!D || !app) return;

    // Сущности собираются конкатенацией: пайплайн рендера сообщения декодирует
    // HTML-entities в код-блоке, литеральные entity-строки в исходнике ломались.
    const E_AMP = '&' + 'amp;', E_LT = '&' + 'lt;', E_GT = '&' + 'gt;', E_QUOT = '&' + 'quot;', E_APOS = '&' + '#39;';
    const esc = (s) => String(s ?? '')
        .replaceAll('&', E_AMP).replaceAll('<', E_LT).replaceAll('>', E_GT)
        .replaceAll('"', E_QUOT).replaceAll("'", E_APOS);
    /** Мини-разметка для fallback-подсмотра: **bold**, *italic*, переносы строк. */
    const mdLite = (s) => esc(s)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');

    const readState = () => {
        try { return getVariables({ type: 'chat' })?.ahcore ?? {}; } catch { return {}; }
    };
    const writeState = (patch) => {
        try {
            insertOrAssignVariables({ ahcore: patch }, { type: 'chat' });
            // Немедленный сейв метаданных: дебаунс ~1с терял последний шаг.
            window.SillyTavern.getContext().saveMetadata?.();
        } catch (e) { console.error(e); }
    };

    /** Тема родителя → CSS-переменные рантайма (наследуются шаблоном). */
    function applyTheme() {
        let cs = null;
        try { cs = getComputedStyle(window.parent.document.documentElement); } catch { /* ignore */ }
        const get = (name, fallback) => {
            try { return (cs?.getPropertyValue(name) ?? '').trim() || fallback; } catch { return fallback; }
        };
        const theme = D.theme ?? {};
        const set = (name, value) => app.style.setProperty(name, value);
        set('--ah-text', get('--SmartThemeBodyColor', '#dddddd'));
        set('--ah-quote', get('--SmartThemeQuoteColor', '#8b6fc9'));
        set('--ah-em', get('--SmartThemeEmColor', '#c9a86f'));
        set('--ah-border', get('--SmartThemeBorderColor', 'rgba(128,128,128,.35)'));
        set('--ah-tint', get('--SmartThemeBlurTintColor', '#1a1a22'));
        set('--ah-font', get('--SmartThemeFontName', 'system-ui, sans-serif'));
        if (theme.accent) set('--ah-accent', theme.accent); else set('--ah-accent', 'var(--ah-quote)');
        if (theme.accent2) set('--ah-accent2', theme.accent2); else set('--ah-accent2', 'var(--ah-em)');
    }

    /** Прячет аватар/имя персонажа и свайп-UI у своего сообщения (same-origin родитель). */
    function hideMessageChrome() {
        try {
            const mes = window.frameElement?.closest('.mes');
            if (!mes) return;
            mes.classList.add('ahcore-chromeless');
            const parentDoc = window.parent.document;
            // Перезаписываем стиль при каждом рантайме: при reload страницы старый
            // iframe чата вставляет свой стиль раньше нового, а «вставь, если нет»
            // оставил бы устаревшее правило (селекторы движка меняются между версиями).
            parentDoc.getElementById('ahcore-chromeless-style')?.remove();
            const style = parentDoc.createElement('style');
            style.id = 'ahcore-chromeless-style';
                style.textContent = [
                    '.mes.ahcore-chromeless .mesAvatarWrapper',
                    '.mes.ahcore-chromeless .ch_name',
                    '.mes.ahcore-chromeless .swipe_left',
                    '.mes.ahcore-chromeless .swipe_right',
                    '.mes.ahcore-chromeless .swipes-counter',
                    '.mes.ahcore-chromeless .swipe_counter',
                    '.mes.ahcore-chromeless .mes_swipes',
                ].join(',') + '{display:none !important;}'
                    // Строка-превью перед код-блоком (см. startIntro) нужна только
                    // списку «Последние чаты»; в чате её место занимает iframe.
                    // TH оборачивает рендер в .TH-render — превью-<p> стоит ПЕРЕД ним.
                    + '.mes.ahcore-chromeless .mes_text > p:has(+ .TH-render){display:none !important;}';
            parentDoc.head.appendChild(style);
        } catch { /* нет доступа — остаётся обычная атрибуция */ }
    }

    /** Хэдер истории после финала. Приоритет: шаблонный header(bridge, host) →
     *  встроенный (emoji + заголовок + ненавязчивый hover-↺ рестарт). */
    function renderHeader(st) {
        app.classList.add('ah-mode-header');
        // Синхронно на .mes: снимает fullscreen-режим chromeless-сообщения (см. hideMessageChrome).
        try { window.frameElement?.closest('.mes')?.classList.add('ah-mode-header'); } catch { /* ignore */ }
        bridge.state = st; // шаблон читает актуальный greeting из B.state
        let tplHost = null;
        try {
            if (typeof window.AHCORE_TEMPLATE?.header === 'function') {
                tplHost = createTemplateHost();
                window.AHCORE_TEMPLATE.header(bridge, tplHost);
                return;
            }
        } catch (e) {
            console.error('[AlhenaCore] template header failed — встроенный хэдер', e);
            if (tplHost) tplHost.remove();
        }
        const g = D.greetings[st.greeting] ?? {};
        const title = g.title || D.strings.startFallback;
        app.innerHTML = `
<div class="ah-header">
  <span class="ah-header__emoji">${esc(g.emoji ?? '📖')}</span>
  <span class="ah-header__title">${esc(title)}</span>
  <button class="ah-header__restart" data-action="restart" title="${esc(D.strings.restart)}">↺</button>
</div>`;
        // Рантайм может исполниться повторно без пересоздания iframe — вешаем один раз.
        if (!app.dataset.ahRestartBound) {
            app.dataset.ahRestartBound = '1';
            app.addEventListener('click', (e) => {
                const el = e.target.closest('[data-action="restart"]');
                if (el && app.contains(el)) bridge.restart();
            });
        }
    }

    let finalizing = false;

    /**
     * Мост шаблона (см. README шаблонов). state — снапшот на момент mount;
     * свежее состояние шаблон получает через собственную логику + patch.
     */
    const bridge = {
        lang: D.lang,
        greetings: D.greetings ?? [],
        swipes: Array.isArray(D.original_swipes) ? D.original_swipes : [D.original_greeting ?? ''],
        strings: D.strings,
        theme: D.theme ?? {},
        skip: D.skip,
        showProgress: D.showProgress !== false,
        state: readState(),
        patch(partial) {
            if (partial && typeof partial === 'object') writeState(partial);
        },
        async finalize(greetingIndex) {
            if (finalizing) return;
            finalizing = true;
            try {
                const st = readState();
                const swipes = Array.isArray(st.original_swipes) && st.original_swipes.length
                    ? st.original_swipes
                    : bridge.swipes;
                let idx = Math.trunc(Number(greetingIndex));
                if (!Number.isFinite(idx) || idx < 0) idx = 0;
                idx = Math.min(idx, swipes.length - 1);
                const text = swipes[idx] ?? '';
                await createChatMessages([{ role: 'assistant', message: text }], { insert_at: 'end' });
                const gid = getLastMessageId();
                writeState({ completed: true, greeting: idx, greeting_message_id: gid, screen: null });
                renderHeader({ ...st, greeting: idx });
                // Немедленный сейв чата: дебаунс ST терял greeting+state, если юзер
                // быстро уходил из чата после финала (проверено живьём).
                try { await window.SillyTavern.getContext().saveChat?.(); } catch { /* ignore */ }
            } finally {
                finalizing = false;
            }
        },
        restart() {
            // Исполнение — в движке (script-iframe): deleteChatMessages + setChatMessages
            // на само сообщение нельзя изнутри (iframe пересоздаётся mid-flight).
            try { eventEmit('ahcore:restart', { bot_id: D.bot_id }); }
            catch (e) { console.error('[AlhenaCore] restart signal failed', e); }
        },
    };

    /** Fallback: шаблон не смонтировался — lite-chooser на движковых стилях. */
    let fbPeekIndex = null;

    function renderFallback() {
        const t = D.strings;
        const items = (D.greetings ?? []).map((g) => `
  <div class="ah-greet" data-action="choose-greeting" data-index="${g.index}" role="button" tabindex="0">
    <span class="ah-greet__emoji">${esc(g.emoji)}</span>
    <span class="ah-greet__text">
      <span class="ah-greet__title">${esc(g.title)}</span>
      ${g.excerpt ? `<span class="ah-greet__excerpt">${esc(g.excerpt)}</span>` : ''}
    </span>
    <button class="ah-peek-btn" data-action="peek" data-greeting="${g.index}">👁 ${esc(fbPeekIndex === g.index ? t.peekHide : t.peek)}</button>
    <span class="ah-greet__pick">${esc(t.pick)}</span>
  </div>`).join('');
        const peek = fbPeekIndex != null ? (() => {
            const g = D.greetings[fbPeekIndex] ?? {};
            const text = bridge.swipes[fbPeekIndex] ?? '';
            return `
<div class="ah-peek">
  <div class="ah-peek__title">${esc(g.emoji ?? '👁')} ${esc(g.title ?? '')}</div>
  <div class="ah-peek__text">${mdLite(text)}</div>
</div>`;
        })() : '';
        app.innerHTML = `
<header class="ah-head">
  <h2 class="ah-title">${esc(t.chooserTitle)}</h2>
  <p class="ah-subtitle">${esc(t.chooserHint)}</p>
</header>
<div class="ah-list">${items}</div>
${peek}
<footer class="ah-footer"><button class="ah-btn ah-btn--ghost" data-action="restart">${esc(t.restart)}</button></footer>`;
    }

    /** Контейнер шаблона: разметка из [data-ahcore-template] переносится внутрь,
     *  чтобы шаблон находил свои узлы через host.querySelector. При повторном
     *  исполнении рантайма (TH может перерендерить сообщение без пересоздания
     *  iframe) старый хост заменяется свежим — вместе с его слушателями. */
    function createTemplateHost() {
        const wrapper = document.querySelector('[data-ahcore-template]');
        app.querySelectorAll(':scope > [data-ahcore-template-host]').forEach((n) => n.remove());
        const tplHost = document.createElement('div');
        tplHost.setAttribute('data-ahcore-template-host', '');
        if (wrapper) tplHost.appendChild(wrapper);
        app.appendChild(tplHost);
        return tplHost;
    }

    /** Мount шаблона: createTemplateHost + вызов mount(bridge, host). */
    function mountTemplate() {
        const tplHost = createTemplateHost();
        try {
            if (typeof window.AHCORE_TEMPLATE?.mount !== 'function') {
                throw new Error('AHCORE_TEMPLATE.mount не определён');
            }
            window.AHCORE_TEMPLATE.mount(bridge, tplHost);
            return true;
        } catch (e) {
            console.error('[AlhenaCore] template mount failed — встроенный lite-chooser', e);
            tplHost.remove();
            return false;
        }
    }

    applyTheme();
    if (D.hideAttribution !== false) hideMessageChrome();

    const st = readState();
    if (st.completed) {
        renderHeader(st);
        return;
    }

    if (!mountTemplate()) {
        renderFallback();
        // Fallback-события (после mountTemplate: слушатели шаблона уже удалены вместе
        // с его контейнером либо не создавались).
        app.addEventListener('click', (e) => {
            const el = e.target.closest('[data-action]');
            if (!el || !app.contains(el)) return;
            if (el.dataset.action === 'peek') {
                const idx = Number(el.dataset.greeting);
                fbPeekIndex = fbPeekIndex === idx ? null : idx;
                renderFallback();
                app.querySelector('.ah-peek')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } else if (el.dataset.action === 'choose-greeting') {
                bridge.finalize(Number(el.dataset.index)).catch((err) => console.error('[AlhenaCore]', err));
            } else if (el.dataset.action === 'restart') {
                bridge.restart();
            }
        });
        app.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const el = e.target.closest('[data-action]');
            if (!el || !app.contains(el)) return;
            e.preventDefault();
            if (el.dataset.action === 'choose-greeting') {
                bridge.finalize(Number(el.dataset.index)).catch((err) => console.error('[AlhenaCore]', err));
            } else if (el.dataset.action === 'restart') {
                bridge.restart();
            }
        });
    }
}

//----------------------------------------------------------------------------------------------------------------------
// Основной флоу: старт, резюм, финал
//----------------------------------------------------------------------------------------------------------------------

/**
 * Сырой текст сообщения 0 (поле `mes` объекта чата ST).
 * TavernHelper'овский getChatMessages() для скрытых (is_hidden: true) сообщений
 * возвращает message: '' — сырое поле всегда полное, поэтому маркер интро и
 * тексты приветствий читаем отсюда.
 */
function getRawMessage0Text() {
    try {
        const raw0 = SillyTavern.getContext().chat?.[0];
        return String(raw0?.mes ?? '');
    } catch {
        return '';
    }
}

/** Текст интро-сообщения: TH-нормализованное поле + fallback на сырой mes. */
async function getIntroMessageText(m0) {
    const th = String(m0?.message ?? '');
    return th || getRawMessage0Text();
}

async function getFirstMessage() {
    try {
        const msgs = await getChatMessages(0, { include_swipes: true });
        return msgs?.[0] ?? null;
    } catch {
        return null;
    }
}

async function getChatLength() {
    try {
        return SillyTavern.getContext().chat.length;
    } catch {
        return 0;
    }
}

function isGroupChat() {
    try {
        return Boolean(SillyTavern.getContext().group_id);
    } catch {
        return false;
    }
}

/**
 * Проверка при загрузке/смене чата:
 *  - интро уже показано (маркер в сообщении) → рантайм сам продолжит/покажет хэдер;
 *  - визард завершён → ничего;
 *  - старт ещё идёт (гонка двойного CHAT_CHANGED) → не вмешиваемся;
 *  - свежий чат (единственное сообщение — приветствие) → запустить визард.
 */

// Мьютекс против параллельных check'ов: два подписчика CHAT_CHANGED (например,
// движок запущен и ссылкой, и встроенным скриптом) прочитали бы state.pending
// ДО его установки (pending пишется после await getChatMessages) и оба бы
// запустили startIntro. Модуль-глобал блокирует вход до первого await.
// Второй check не выбрасывается, а ставится в очередь: CHAT_CHANGED другого
// чата, пришедший посреди текущего check, иначе остался бы без проверки до
// следующего события.
let CHECK_IN_FLIGHT = false;
let CHECK_QUEUED = false;

async function checkAndStart(ctx) {
    if (CHECK_IN_FLIGHT) {
        CHECK_QUEUED = true; // выполняем сразу после текущего
        return;
    }
    CHECK_IN_FLIGHT = true;
    try {
        await checkAndStartInner(ctx);
    } finally {
        CHECK_IN_FLIGHT = false;
        if (CHECK_QUEUED) {
            CHECK_QUEUED = false;
            setTimeout(() => checkAndStart(ctx).catch((e) => console.error('[AlhenaCore] check failed', e)), 0);
        }
    }
}

/** TTL флага pending: если setChatMessages упал или вкладка умерла между двумя
 * записями состояния, pending остаётся навсегда и визард никогда не стартует.
 * Через 30 с pending считаем протухшим и пересобираем интро заново. */
const PENDING_TTL_MS = 30_000;

async function checkAndStartInner(ctx) {
    if (isGroupChat()) return;

    const chatLen = await getChatLength();
    if (chatLen === 0) return;

    const m0 = await getFirstMessage();
    if (!m0 || m0.role === 'user') return; // TH отдаёт role; поля is_user у message нет
    // Маркер ищем с fallback на сырой mes: TH выдаёт message:'' у скрытых сообщений.
    const m0Text = await getIntroMessageText(m0);
    const marker = m0Text.includes(MARKER);

    const state = readState();
    if (marker) return; // iframe визарда уже отрисован
    if (state?.completed) return;
    if (state?.pending && !pendingIsStale(state)) return; // старт ещё идёт — не вмешиваемся
    // state.started без маркера: юзер удалил/отредактировал интро — пересобираем ниже.

    if (chatLen > 1) return; // не свежий чат — не вмешиваемся

    await startIntro(ctx, m0);
}

function pendingIsStale(state) {
    if (!state?.pending) return false;
    const ts = Number(state.pending_at ?? 0);
    // Без pending_at (старое состояние) считаем протухшим сразу — маркера нет,
    // значит прошлый старт не завершился.
    return !ts || (Date.now() - ts) > PENDING_TTL_MS;
}

/**
 * Сохраняет оригинальные приветствия и включает интро-режим первого сообщения:
 * свайпы сообщения 0 заменяются единственным интро-фрагментом (стрелки/счётчик
 * свайпов исчезают), сообщение помечается is_hidden — HTML не попадает в контекст.
 * Повторный вызов (кнопка «Интро заново») переиспользует уже сохранённые приветствия.
 */
async function startIntro(ctx, m0) {
    const { config, lang, t } = ctx;
    const state = readState();
    const saved = Boolean(state?.original_saved)
        && Array.isArray(state?.original_swipes)
        && state.original_swipes.length > 0;

    // TH выдаёт message:'' у скрытых сообщений — для единственного свайпа берём сырой mes.
    const thSwipes = Array.isArray(m0.swipes) && m0.swipes.length
        ? m0.swipes
        : [await getIntroMessageText(m0)];
    const swipes = saved
        ? state.original_swipes
        : thSwipes;

    const greetings = buildGreetingList(config, swipes, lang);

    replaceState({
        version: ENGINE_VERSION,
        bot_id: config.bot_id,
        started: true,
        completed: false,
        pending: true, // защита от гонки двойного CHAT_CHANGED (снимается после включения интро)
        pending_at: Date.now(), // TTL для recovery: pending без маркера через TTL — протухший
        step: 0,
        screen: null,
        answers: {},
        vars: {},
        original_saved: true,
        original_greeting: swipes[0],
        original_swipes: swipes,
        greeting: null,
        greeting_message_id: null,
    });

    // v3: шаблон-приложение (fetch может упасть — тогда фрагмент соберётся
    // с tpl=null и рантайм покажет встроенный lite-chooser).
    let fragment;
    if (config.template?.url) {
        const tpl = await loadTemplateSafe(config.template);
        fragment = buildTemplateFragment(config, {
            lang,
            t,
            greetings,
            originalGreeting: swipes[0],
            originalSwipes: swipes,
        }, tpl);
    } else {
        fragment = buildIntroFragment(config, {
            lang,
            t,
            greetings,
            originalGreeting: swipes[0],
            originalSwipes: swipes,
        });
    }
    // Превью-строка — СНАРУЖИ код-блока: в списке «Последние чаты» ST показывает
    // первые символы сырца, и там должен быть читаемый текст, а не HTML. В чате
    // строку гасит chromeless-CSS (см. hideMessageChrome), в промпт она не
    // попадает — сообщение целиком is_hidden.
    const html = buildPreviewLine(ctx, greetings) + '\n' + wrapCodeBlock(fragment);
    try {
        await setChatMessages([{
            message_id: 0,
            swipes: [html],
            swipe_id: 0,
            is_hidden: true, // исключаем HTML из контекста
            // swipeable:false — нативное скрытие свайпов у интро (как у welcome-экрана ST)
            swipes_info: [{ swipeable: false }],
        }]);
    } catch (e) {
        // Сброс pending: иначе визард в этом чате навсегда заблокирован
        // (checkAndStartInner молча выходит по state.pending).
        patchState({ pending: false, error: `startIntro failed: ${e?.message ?? e}` });
        throw e;
    }
    patchState({ pending: false });
}
//----------------------------------------------------------------------------------------------------------------------
// Кнопка «Интро заново» (script button лоадера)
//----------------------------------------------------------------------------------------------------------------------

function registerRestartButton(ctx) {
    try {
        const name = ctx.t('restart');
        appendInexistentScriptButtons([{ name, visible: true }]);
        // eventOnButton deprecated в TH: рекомендуется eventOn(getButtonEvent(name), cb).
        eventOn(getButtonEvent(name), () => {
            restartIntro(ctx).catch((e) => console.error('[AlhenaCore] restart failed', e));
        });
    } catch (e) {
        console.warn('[AlhenaCore] restart button unavailable', e);
    }
}

/**
 * Перезапуск (v2): удаляет добавленное приветствие (если визард был завершён),
 * сбрасывает ответы и заново включает визард в первом сообщении.
 */
async function restartIntro(ctx) {
    const state = readState();

    // Удаляем добавленное приветствие, только если это действительно оно.
    if (state?.completed && Number.isInteger(state.greeting_message_id)) {
        try {
            // getChatMessages возвращает нормализованные объекты (поле `message`, не `mes`).
            const msgs = await getChatMessages(state.greeting_message_id);
            const gm = msgs?.[0];
            const expected = Array.isArray(state.original_swipes)
                ? state.original_swipes[state.greeting]
                : null;
            if (gm && gm.role !== 'user' && expected != null && String(gm.message) === String(expected)) {
                await deleteChatMessages([state.greeting_message_id]);
            } else {
                console.warn('[AlhenaCore] added greeting mismatch, skipping cleanup', {
                    gid: state.greeting_message_id,
                    gmExists: Boolean(gm),
                    textEqual: gm ? String(gm.message) === String(expected) : false,
                });
            }
        } catch (e) {
            console.warn('[AlhenaCore] cleanup of added greeting failed', e);
        }
    }

    const m0 = await getFirstMessage();
    if (!m0 || m0.role === 'user') return;
    // startIntro переиспользует сохранённые приветствия (original_saved) и
    // пересобирает фрагмент свежим кодом движка — iframe перезапускается.
    await startIntro(ctx, m0);
}

//----------------------------------------------------------------------------------------------------------------------
// Точка входа
//----------------------------------------------------------------------------------------------------------------------

/**
 * Запускает движок. Вызывается лоадером: `engine.boot(AHCORE_CONFIG)`.
 * Повторный вызов (два скрипта ссылаются/встраивают один движок) защищён:
 * подписка CHAT_CHANGED и кнопка рестарта вешаются однократно, параллельные
 * check'и разруливает CHECK_IN_FLIGHT.
 */
let BOOTED = false;

export async function boot(rawConfig, meta = {}) {
    if (BOOTED) {
        console.info('[AlhenaCore] boot() повторный — пропущен');
        return;
    }
    BOOTED = true;

    const config = normalizeConfig(rawConfig);
    const lang = detectLang(config);
    const t = makeT(config, lang);
    const ctx = { config, lang, t, meta };

    console.info(`[AlhenaCore ${ENGINE_VERSION}] boot "${config.bot_id}" (lang=${lang})`);

    if (config.restartButton) registerRestartButton(ctx);

    // v3: шаблон дёргает рестарт из message-iframe через событие TH (исполнение
    // здесь, в script-iframe: setChatMessages на своё сообщение из iframe нельзя).
    // Фильтр по bot_id: чужие боты на том же движке не должны рестартить друг друга.
    try {
        eventOn('ahcore:restart', (payload) => {
            if (payload && payload.bot_id !== config.bot_id) return;
            restartIntro(ctx).catch((e) => console.error('[AlhenaCore] restart (template) failed', e));
        });
    } catch (e) {
        console.warn('[AlhenaCore] restart event subscription failed', e);
    }

    const check = () => checkAndStart(ctx).catch((e) => console.error('[AlhenaCore] check failed', e));

    try {
        eventOn(tavern_events.CHAT_CHANGED, check);
    } catch (e) {
        console.warn('[AlhenaCore] CHAT_CHANGED subscription failed', e);
    }

    // Полноэкранный режим: движок сам держит fullscreen-стиль в родителе и следит
    // за режимом интро-сообщения. Рантайм фрагмента вешает ah-mode-header на
    // #ahcore-app ВНУТРИ iframe при финале/резюме — класс недоступен снаружи,
    // поэтому режиме синхронизируем по факту: observer смотрит классы app'а всех
    // ahcore-iframe и зеркалит ah-mode-header на их .mes. Стиль перезаписывается
    // при каждом boot (правила движка меняются между версиями).
    try {
        const pdoc = window.parent.document;
        // Нижняя граница fullscreen: панель ввода ST (#form_sheld / .send_form) живёт
        // поверх #chat — 100vh её накрывал, кнопки футера оказывались под ней.
        // Меряем фактическую высоту панели + топ-бара и кладём в CSS-переменные.
        const measureBars = () => {
            try {
                const topBar = pdoc.getElementById('top-bar');
                const form = pdoc.getElementById('form_sheld')
                    ?? pdoc.querySelector('.send_form')
                    ?? pdoc.querySelector('#send_but')?.closest('form');
                const topH = topBar ? topBar.getBoundingClientRect().height : 35;
                const formH = form ? form.getBoundingClientRect().height : 60;
                const rootEl = pdoc.documentElement;
                rootEl.style.setProperty('--ahTopBarH', `${Math.round(topH)}px`);
                rootEl.style.setProperty('--ahInputH', `${Math.round(formH)}px`);
            } catch { /* ignore */ }
        };
        measureBars();
        // Панель меняет высоту (фокус на инпуте на мобиле поднимает клавиатуру и т.п.).
        window.setInterval(measureBars, 2000);
        const FULLSCREEN_CSS = [
            '.mes.ahcore-chromeless:not(.ah-mode-header){'
            + 'position:fixed;left:0;right:0;top:var(--ahTopBarH,35px);bottom:var(--ahInputH,60px);'
            + 'max-width:100vw !important;margin:0 !important;'
            + 'padding:0 !important;z-index:50;background:var(--SmartThemeBlurTintColor,#111);'
            + 'align-items:stretch !important;' /* .mes — flex row c align-start: 100%-высоты детей не работают без stretch */
            + '}',
            '.mes.ahcore-chromeless:not(.ah-mode-header) .mes_text{'
            + 'padding:0 !important;width:100%;height:100%;max-width:none !important;overflow:hidden;}',
            '.mes.ahcore-chromeless:not(.ah-mode-header) .TH-render{width:100%;height:100%;}',
            '.mes.ahcore-chromeless:not(.ah-mode-header) .TH-render iframe{'
            + 'width:100% !important;height:100% !important;'
            + 'border:none !important;display:block !important;}',
            // Мобильные: тач-скролл должен работать ВНУТРИ fullscreen-сообщения —
            // запрещаем перехват жестов чатом и оставляем прокрутку самому iframe.
            '.mes.ahcore-chromeless:not(.ah-mode-header){overscroll-behavior:contain;touch-action:pan-y;}',
            // Превью-строка гасится и здесь (рантайм старого фрагмента мог не вставить).
            '.mes.ahcore-chromeless .mes_text > p:has(+ .TH-render){display:none !important;}',
        ].join('');
        const fsStyleId = 'ahcore-fullscreen-style';
        pdoc.getElementById(fsStyleId)?.remove();
        const fsStyle = pdoc.createElement('style');
        fsStyle.id = fsStyleId;
        fsStyle.textContent = FULLSCREEN_CSS;
        pdoc.head.appendChild(fsStyle);

        // Синхронизация ah-mode-header: iframe → .mes (both directions не нужны,
        // источником правды является рантайм фрагмента).
        const syncHeaderMode = () => {
            for (const frame of pdoc.querySelectorAll('iframe')) {
                const mes = frame.closest('.mes');
                if (!mes || !mes.classList.contains('ahcore-chromeless')) continue;
                let appInFrame = null;
                try { appInFrame = frame.contentDocument?.getElementById('ahcore-app'); } catch { continue; }
                if (!appInFrame) continue;
                const headerMode = appInFrame.classList.contains('ah-mode-header');
                mes.classList.toggle('ah-mode-header', headerMode);
            }
        };
        syncHeaderMode();
        const fsObserver = new MutationObserver(syncHeaderMode);
        const chatEl = pdoc.getElementById('chat');
        if (chatEl) {
            fsObserver.observe(chatEl, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
        }
        // Чистка при выгрузке script-iframe.
        window.addEventListener('pagehide', () => {
            fsObserver.disconnect();
            pdoc.getElementById(fsStyleId)?.remove();
        }, { once: true });
    } catch (e) {
        console.warn('[AlhenaCore] fullscreen watcher unavailable', e);
    }

    // Чат мог уже быть загружен к моменту старта скрипта — проверяем сразу,
    // но метаданным даём догрузиться: при CHAT_CHANGED в момент открытия чата
    // chat-переменные могут быть ещё пусты (гонка метаданных).
    const initialCheck = async () => {
        const stateNow = readState();
        if (stateNow?.started || stateNow?.completed) {
            return check();
        }
        setTimeout(check, 600);
    };
    initialCheck();
}

// ── inline-адаптер: экспорт boot в window для автономных карточек ──
if (typeof window !== 'undefined') {
    window.AHCORE_BOOT = boot;
    window.AHCORE_ENGINE_VERSION = ENGINE_VERSION;
}
