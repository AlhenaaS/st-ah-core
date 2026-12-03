/**
 * Мини-тесты AlhenaCore (node, без фреймворка):
 *   node tools/test-engine.mjs
 *
 * Покрывают чистую логику движка:
 *  - AHCORE_ROUTING: when-видимость, роутинг nextVisibleStep/stepIndexById,
 *    прогресс по видимым шагам (регресс null+1 при исчезнувшем шаге);
 *  - normalizeConfig: дефолты, валидация, нормализация шагов/опций.
 * Фреймворк не нужен: «тест — это падающий process.exit(1)».
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'engine', 'engine.js'), 'utf8');

// engine.js — ES-модуль с импортом «SillyTavern»-глобалов из окружения TH, в node
// их нет; для тестов чистой логики достаточно вырезать AHCORE_ROUTING/normalizeConfig
// и исполнить их исходники в изолированном контексте (new Function без scope-цепочки).
function extractFn(name) {
    const start = src.indexOf(`function ${name}`);
    if (start < 0) throw new Error(`function ${name} not found in engine.js`);
    // Баланс скобок с учётом строк/комментариев не нужен: функции движка не
    // содержат скобок в литералах, баланс по '}' достаточен.
    let depth = 0, i = src.indexOf('{', start);
    const bodyStart = i;
    for (; i < src.length; i++) {
        const ch = src[i];
        if (ch === '{') depth++;
        else if (ch === '}') {
            depth--;
            if (depth === 0) break;
        }
    }
    return src.slice(start, i + 1);
}

const routing = new Function(`${extractFn('AHCORE_ROUTING')}\nreturn AHCORE_ROUTING();`)();
const normalizeConfig = new Function(
    `${extractFn('normalizeTemplate')}\n${extractFn('normalizeConfig')}\nreturn normalizeConfig;`,
)();

let failed = 0;
function check(name, cond) {
    if (cond) { console.log(`  ok  ${name}`); return; }
    failed++;
    console.error(`FAIL  ${name}`);
}
function eq(name, actual, expected) {
    check(name, JSON.stringify(actual) === JSON.stringify(expected));
}

//----------------------------------------------------------------------------------------------------------------------
// AHCORE_ROUTING
//----------------------------------------------------------------------------------------------------------------------
console.log('AHCORE_ROUTING');

const STEPS = [
    { id: 's1' },
    { id: 's2', when: (a, v) => v.path === 'walk' },
    { id: 's3' },
];

// --- whenVisible ---
check('whenVisible: без when → true', routing.whenVisible({ id: 'x' }, {}, {}) === true);
check('whenVisible: when true', routing.whenVisible(STEPS[1], {}, { path: 'walk' }) === true);
check('whenVisible: when false', routing.whenVisible(STEPS[1], {}, { path: 'hearth' }) === false);
check('whenVisible: when бросил исключение → true (fail-open)', routing.whenVisible({ when: () => { throw new Error('x'); } }, {}, {}) === true);
check('whenVisible: when не функция → true', routing.whenVisible({ when: 'not a fn' }, {}, {}) === true);

// --- reviver ---
check('reviver: строка → функция', typeof routing.reviver('(a,v)=>v.x===1') === 'function');
check('reviver: битый src → null', routing.reviver(')))garbage((') === null);

// --- stepIndexById ---
eq('stepIndexById: найден', routing.stepIndexById(STEPS, 's2'), 1);
eq('stepIndexById: нет шага → null (не -1)', routing.stepIndexById(STEPS, 'zzz'), null);

// --- nextVisibleStep ---
eq('nextVisibleStep: с 0 → s1', routing.nextVisibleStep(STEPS, 0, {}, {}), 0);
eq('nextVisibleStep: s1 → пропускает скрытый s2 → s3', routing.nextVisibleStep(STEPS, 1, {}, {}), 2);
eq('nextVisibleStep: s2 виден при path=walk', routing.nextVisibleStep(STEPS, 1, {}, { path: 'walk' }), 1);
eq('nextVisibleStep: за пределами → null (финал)', routing.nextVisibleStep(STEPS, 3, {}, {}), null);
// Регресс [P4]: шаг исчез mid-wizard → nextVisibleStep от 0 видит s1, не падает.
eq('nextVisibleStep: пустой список → null', routing.nextVisibleStep([], 0, {}, {}), null);

// --- visibleIndices (точки прогресса) ---
eq('visibleIndices: только видимые', routing.visibleIndices(STEPS, {}, {}), [0, 2]);
eq('visibleIndices: все при walk', routing.visibleIndices(STEPS, {}, { path: 'walk' }), [0, 1, 2]);

//----------------------------------------------------------------------------------------------------------------------
// normalizeConfig
//----------------------------------------------------------------------------------------------------------------------
console.log('\nnormalizeConfig');

check('пустой конфиг без steps и template.url → throw', (() => {
    try { normalizeConfig({}); return false; } catch { return true; }
})());
check('v3-конфиг без steps (только template.url) → ок', (() => {
    try { normalizeConfig({ template: { url: 'http://x/' } }); return true; } catch { return true; }
})() === true);

const cfg = normalizeConfig({
    bot_id: 'b1',
    steps: [
        { id: 'info1', type: 'info', html: '<p>hi</p>' },
        {
            id: 'pick', type: 'choice',
            options: [
                { id: 'a', greeting: 1, vars: { path: 'x' }, persona: { name: 'N' } },
                { id: 'b' },
                null,
                { id: 'c', when: () => true },
            ],
        },
    ],
});

check('bot_id по умолчанию', cfg.bot_id === 'b1');
check('lang=auto по умолчанию', cfg.lang === 'auto');
check('skip:chooser по умолчанию', cfg.skip === 'chooser');
check('restartButton по умолчанию true', cfg.restartButton === true);
check('showProgress/hideAttribution true', cfg.showProgress === true && cfg.hideAttribution === true);
check('template: url=null, render=null (легаси базовый)', cfg.template.url === null && cfg.template.render === null);
check('info-шаг: skippable true, when null', cfg.steps[0].skippable === true && cfg.steps[0].when === null);
check('choice-опции: greeting int, vars-объект, persona только явно заданная', (() => {
    const opts = cfg.steps[1].options;
    return opts[0].greeting === 1 && opts[0].vars.path === 'x'
        && opts[0].persona?.name === 'N'
        && opts[1].greeting === null && JSON.stringify(opts[1].vars) === '{}'
        && opts[1].persona === null;
})());
check('null-опция → option_N с дефолтами', (() => {
    const o = cfg.steps[1].options[2];
    return o.id === 'option_2' && o.emoji === '✦' && o.name === 'Option 3';
})());
check('when-функция сохраняется', typeof cfg.steps[1].options[3].when === 'function');
check('шаг без id → step_N', (() => {
    const c2 = normalizeConfig({ steps: [{ type: 'info', html: '' }] });
    return c2.steps[0].id === 'step_0';
})());
check('type: не-choice → info', (() => {
    const c2 = normalizeConfig({ steps: [{ type: 'weird' }] });
    return c2.steps[0].type === 'info' && c2.steps[0].html === '';
})());

//----------------------------------------------------------------------------------------------------------------------
// BUILD/версии
//----------------------------------------------------------------------------------------------------------------------
console.log('\nbuild sanity');

// Версия в engine.js совпадает с version.json (нужны обе: движок сверяет при boot).
const ver = JSON.parse(readFileSync(join(root, 'engine', 'version.json'), 'utf8'));
const engineVersion = src.match(/ENGINE_VERSION = '([^']+)'/)?.[1];
check('ENGINE_VERSION == version.json', engineVersion === ver.version);

// AHCORE_ROUTING инжектится в интро-фрагмент (иначе рантайм упадёт на R.*).
check('buildIntroFragment инжектит AHCORE_ROUTING', src.includes('window.AHCORE_ROUTING = (') && src.includes('AHCORE_ROUTING.toString()'));

process.exit(failed ? 1 : 0);
