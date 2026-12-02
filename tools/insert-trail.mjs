/**
 * Одноразовый скрипт: вставляет условный шаг 'trail' в bots/seraphina.js
 * (после шага 'begin', перед закрывающей скобкой steps).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'bots', 'seraphina.js');
let src = readFileSync(file, 'utf8');

const trailStep = `,
        {
            // when-условие: шаг виден только если answers.begin === 'walk' (vars.path тоже можно).
            id: 'trail',
            type: 'info',
            skippable: true,
            when: (answers, vars) => answers.begin === 'walk' || vars.path === 'walk',
            title: { ru: 'Тропа под кронами', en: 'The trail beneath the canopy' },
            subtitle: { ru: 'Ты выбрала прогулку — вот что ты видишь', en: 'You chose to walk — here is what you see' },
            html: {
                ru: \`<p>Мшистая тропа ведёт между дубами-великанами. Воздух пахнет дождём и озоном,
а где-то впереди слышится плеск — так звучит <b>Серебряный ручей</b>, граница владений Серафины.</p>
<p><i>Пойдёшь ли ты к воде — решится уже в игре.</i></p>\`,
                en: \`<p>The mossy path winds between giant oaks. The air smells of rain and ozone,
and somewhere ahead water splashes — the <b>Silver Stream</b>, the border of Seraphina's domain.</p>
<p><i>Whether you approach the water — that is decided in the game.</i></p>\`,
            },
        },`;

const anchor = `
                },
            ],
        },
    ],`;

if (!src.includes(anchor)) {
    console.error('ANCHOR NOT FOUND');
    process.exit(1);
}
if (src.includes("id: 'trail'")) {
    console.log('trail already present, skip');
    process.exit(0);
}
src = src.replace(anchor, `
                },
            ],
        },${trailStep}
    ],`);
writeFileSync(file, src);
console.log('trail step inserted');
