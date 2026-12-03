# AlhenaCore

An intro-wizard engine for published SillyTavern character cards. In cards wired to
AlhenaCore, the first message becomes a nicely styled system screen (no character
avatar/name, no swipe arrows or counter) where the player walks through a configurable
sequence of screens — lore, map, "who are you", anything — with the option to **peek**
at every intro before choosing. The chosen greeting is then added **as the next
character message**, and the intro stays in the chat as a compact **story header**.

**Key principles:**

- **Link-based distribution.** The card carries a single one-line import; the engine
  and the bot config live on GitHub and update themselves (push a new version — every
  user picks it up, no card re-upload). An offline build (`dist/`) is also available.
- **"Who are you" is just one step.** The engine is not tied to persona selection:
  the user's persona changes **only** if the author explicitly sets `persona` on an
  option. By default a choice is just a seed that routes to the right intro.
- **Skip is mandatory.** Every step can be skipped: the user either picks an intro
  from a list or keeps the original first message.
- **Conditional steps.** Steps and options accept `when: (answers, vars) => boolean`
  — hidden steps are skipped by routing, hidden options are not shown.
- **The intro never loads the context.** The first message is marked `is_hidden` —
  excluded from the LLM prompt, but kept in the chat as the story header.
- **Design is not one-size.** The default render is minimal and inherits SmartTheme;
  every bot can bring its own HTML/CSS (`template`).
- **Nothing breaks without the engine.** No TavernHelper / no internet — the card
  works as a regular character.

> Requirements: SillyTavern 1.12+ and the **[JS-Slash-Runner (TavernHelper)](https://github.com/N0VI028/JS-Slash-Runner)** 4.x extension.
> Group chats are not supported (v1).

**v3 (0.5.0+): template apps.** The whole wizard UI (steps, peek, chooser) can live
in a single HTML file from a templates repo (`st-ah-templates/<bot>/index.html`) —
the engine fetches it at start, inlines it into the intro iframe and hands over a
bridge (`AHCORE_BRIDGE`). The bot config shrinks to `bot_id` + `template.url` +
greeting metadata. Legacy step configs (`steps` + `template.render`) keep working
as before. See the "v3: template apps" section below.

---

## How it works

```
Character card                GitHub (this repo)              User
┌──────────────────────┐        ┌────────────────────┐
│ 1 line: import       │  CDN   │ engine/engine.js   │  import → intro wizard
│ bots/<bot>.js        │ ─────► │ bots/<bot>.js      │ ─────► in the first message
└──────────────────────┘        └────────────────────┘    (message iframe)
```

1. On opening a **new chat**, the first message becomes the intro screen: the
   message's swipes are replaced with a single fragment (swipe UI and attribution
   disappear) and it is marked `is_hidden` — the HTML never reaches the LLM prompt.
2. The player walks the steps; each choice has a **👁 Peek** button showing the full
   intro text before committing. Answers are written to chat variables
   `ahcore.answers` / `ahcore.vars`.
3. **Finale:** the chosen greeting (from the card's alternate greetings) is added as
   the **next character message** — a regular message with avatar and macros. The
   intro stays as message 0 forever and turns into a compact **story header**
   (`── 🌿 Intro title ──`).
4. Page reloads and re-entering the chat never restart the wizard; it resumes on the
   saved step. The **"↺ Restart intro"** button in the TavernHelper panel deletes the
   added greeting, resets answers and rebuilds the wizard.

Greetings come straight from the card: `first_mes` is `greeting: 0`, alternate
greetings are `greeting: 1..N`. No text duplication in the config.

---

## Card setup (for the bot author)

### Option 1 — link (default)

1. Prepare the card: `first_mes` + the **Alternate Greetings** (one per intro option).
2. Create `bots/<your-bot>.js` in this repo — copy `bots/seraphina.js` and replace
   `AHCORE_CONFIG` with your own (reference below). Push.
3. In the card's TavernHelper "Character scripts" add one line:

```js
import 'https://cdn.jsdelivr.net/gh/AlhenaaS/st-ah-core@main/bots/<your-bot>.js'
```

4. Save the card, export the PNG, test on a new chat.

> 💡 jsDelivr caches the bot config file in the user's browser for up to 7 days (it
> does not cache the engine or templates). If you edit `bots/<your-bot>.js` and want
> the change to land immediately — update the line in the card, appending `?v=2` to
> the URL (any new number busts the cache).

**The engine** is fetched by the loader from `raw.githubusercontent.com` with
`cache: 'no-store'` — a repo push lands on the user's next tavern visit, no purge
needed (jsDelivr is not used for the engine: its @main cache holds stale versions
for up to 12 h, and gcore ignores purges). **Templates** (v3) are fetched with
`no-store` too — same mechanics.

Config fixes are **pushes to the repo** — the published card never changes: users
pick updates up on their next tavern visit.

### Option 2 — autonomous (offline / privacy-minded users)

Put **two** scripts into the card:

1. `dist/engine-inline.mjs` — the whole engine (exposes `window.AHCORE_BOOT`);
2. `bots/<your-bot>.autonomous.js` — the config + the `window.AHCORE_BOOT(config)`
   call (copy `bots/seraphina.autonomous.js` and replace the config).

Order doesn't matter (the config waits up to 10 s for the engine). Nothing is fetched
from the network. If both options are enabled at once, each engine is a separate
module instance in its own script-iframe — there are no shared `BOOTED`/mutexes
between them; only the chat state (`pending` + intro marker) narrows the race.
In practice, enable one or the other.

After engine changes regenerate the bundle: `node tools/build-dist.mjs`.

## Publishing

Repository layout:

```
st-ah-core/
├── engine/
│   ├── engine.js        ← the engine (edit here)
│   └── version.json     ← {"version": "x.y.z"} — bump when the engine changes
├── bots/
│   ├── seraphina.js            ← bot config (link scheme)
│   ├── seraphina.autonomous.js ← bot config (autonomous scheme)
│   └── example/config.js       ← extended sample
├── dist/
│   └── engine-inline.mjs       ← built by tools/build-dist.mjs
├── tools/
│   ├── build-dist.mjs          ← dist rebuild
│   └── dev-server.mjs          ← local testing without GitHub (port 8123)
├── CHANGELOG.md
├── README.md
└── README_EN.md
```

A push to `main` ships to users on their next tavern visit: the engine and templates
are fetched from raw.githubusercontent with `no-store` (no cache delays), while the
bot file `bots/<bot>.js` goes through jsDelivr (~12 h cache) — if you changed it,
purge `curl https://purge.jsdelivr.net/gh/AlhenaaS/st-ah-core@main/bots/<bot>.js`
or bump `?v=N` in the card.

**Important:** when changing the engine, update both `ENGINE_VERSION` inside
`engine.js` and `engine/version.json` — they must match.

**v3 templates** live in a separate repo (`st-ah-templates`): see its README and the
section below. The template URL supports tag pinning (`@v1`) — a breaking template
change = a new tag.

## Config reference (`AHCORE_CONFIG`)

| Field | Values | Default | Description |
|---|---|---|---|
| `bot_id` | string | `'alhena-bot'` | Bot identifier (logs, future use). |
| `lang` | `'auto'` \| `'ru'` \| `'en'` | `'auto'` | UI language (step texts are multilingual independently). |
| `skip` | `'chooser'` \| `'default'` \| `false` | `'chooser'` | What "Skip" does: intro picker / keep first_mes / hide the button. |
| `restartButton` | boolean | `true` | "↺ Restart intro" QR button in the TavernHelper panel. For v3 templates set `false` if the template has its own restart button (otherwise it duplicates); after the finale the in-chat restart lives in the header's hover-↺. |
| `showProgress` | boolean | `true` | Step progress dots. |
| `hideAttribution` | boolean | `true` | Hide avatar/name and swipe UI on the intro message. |
| `theme.accent`, `theme.accent2` | CSS color | SmartTheme | UI accents; empty — inherit the tavern theme. |
| `template` | URL string / `{url, layout}` / `{css, render}` | — | **v3:** template folder URL (`{url: '…/seraphina/'`, `layout: 'single' \| 'split'}`) — the whole UI lives in the template, see section below. **Legacy:** `{css, render}` — custom step-machine design: `css` string, `render: (ctx) => html`. |
| `i18n` | `{ ru: {...}, en: {...} }` | — | UI string overrides. |
| `steps` | array | — | Wizard steps (see below). |
| `greetings` | array | — | `{ emoji, title }` per alternate_greetings index. |
| `lorebook`, `stats` | — | — | **Reserved** for future layers, ignored in v1. |

### Steps (`steps`)

**`type: 'info'`** — showcase screen (lore, map, images):

| Field | Description |
|---|---|
| `id` | Unique id (written into answers). |
| `title`, `subtitle` | String or `{ru, en}`. |
| `html` | Arbitrary HTML content (string or `{ru, en}`). |
| `goto` | Next step id (empty — next in order). |
| `skippable` | `false` — hide "Skip" on this step. |
| `when` | **Visibility condition:** `when: (answers, vars) => boolean`. `false` — the step is skipped by routing. |

**`type: 'choice'`** — choice screen (per option):

| Field | Description |
|---|---|
| `id`, `emoji`, `name`, `tags`, `description` | Option card; texts — string or `{ru, en}`. |
| `greeting` | **Index** of alternate_greetings — its text is added as the next message (0 = first_mes). |
| `goto` | Next step id (if the option continues the wizard instead of finalizing). |
| `vars` | `{key: value}` — merged into `ahcore.vars`. |
| `when` | Option visibility condition. Hidden options are not shown/chooseable. |
| `persona` | **Explicit only:** `{name, description}` — replaces the current user persona. Without this field the persona is never touched. |

Routing: if an option has `greeting` — the wizard finishes; otherwise `goto`,
otherwise the next **visible** step in order. The last step without `greeting`
finishes the wizard on `greeting: 0`.

### Conditional steps (`when`)

`when` receives `answers` (`answers[stepId] = optionId`) and `vars` (merged option
vars). A step with `when → false` is skipped by "Next"/`goto`; an option with
`when → false` is not rendered. If no visible steps remain, the wizard finishes on
`greeting: 0`.

```js
steps: [
    {
        id: 'begin', type: 'choice',
        options: [
            { id: 'walk', greeting: 1, vars: { path: 'walk' } /* ... */ },
            { id: 'rest', greeting: 0, vars: { path: 'hearth' } /* ... */ },
        ],
    },
    {
        id: 'trail', type: 'info',
        // Shown only to those who chose the walk:
        when: (answers, vars) => answers.begin === 'walk' || vars.path === 'walk',
        title: 'The trail beneath the canopy',
        html: '<p>...</p>',
    },
    {
        id: 'final_choice', type: 'choice',
        options: [
            { id: 'secret', when: (a) => a.begin === 'walk', greeting: 2 },
            { id: 'plain', greeting: 0 },
        ],
    },
],
```

`when` functions are serialized into the intro message automatically (same as
`template.render`) — just write them as plain functions in the config.

### Peek

Every option with a `greeting` gets a **👁 Peek** button: a panel with the full intro
text (mini-markdown: `**bold**`, `*italic*`, line breaks) right on the choice screen.
The "Skip → intro picker" screen has it per item too.

### Custom template (`template`)

```js
template: {
    css: '.ah-card{border-radius:20px;}',
    render: (ctx) => {
        // ctx: { step, stepIndex, steps, greetings, answers, vars, lang, strings }
        // Actions bind by data attributes:
        //   data-action="next" | "choose" (+data-option) | "skip" |
        //   "peek" (+data-greeting) | "choose-greeting" (+data-index) | "chooser-back"
        return `<h2>${ctx.step.title}</h2>
                <button data-action="next">Next</button>`;
    },
},
```

`render` is called per step; the engine wires clicks (delegated, by `data-action`)
and persists state. Just return HTML.

### Who writes what into the `ahcore` state

A single chat-variable key `ahcore` (`/getvar` sees it too). As a card/template
author remember: **the template writes only `screen`/`step`/`answers`/`vars`
(via `bridge.patch`/wizard clicks), everything else — the engine.**

```
ahcore.started             — wizard started
ahcore.completed           — wizard finished
ahcore.greeting            — chosen greeting index
ahcore.greeting_message_id — id of the added greeting message
ahcore.step                — current step (for resume after reload)
ahcore.screen              — 'chooser' | null (resume on the picker screen)
ahcore.answers[stepId]     — chosen option id
ahcore.vars                — vars merged from choices
ahcore.original_swipes     — original card greetings (for peek and restart)
ahcore.original_greeting   — the first greeting (peek/finale fallback)
ahcore.original_saved      — greetings saved (restart reuses them)
ahcore.version / bot_id    — engine version and bot id tags
ahcore.pending / pending_at — start flag (TTL guard against the double CHAT_CHANGED race)
```

---

## v3: template apps (`template.url`)

The engine is a thin host: intro start (`is_hidden`/marker), state in chat
variables, the finale (greeting insertion), restart and a built-in fallback.
The whole UI lives in the template.

### Fullscreen mode (0.6.0)

The intro message expands to the **full viewport**: the engine pulls it out of
the chat column (`position:fixed; inset:0`) and stretches the iframe to 100%.
The engine provides only this surface — **the background, layout, modals and
everything else are drawn by the template** across the whole canvas:

- scenes use `min-height: 100vh` (content centers vertically);
- the page background lives in the `body` of your `index.html` (the engine
  paints nothing);
- modals/overlays are yours: they render inside the iframe, no escaping needed;
- after the finale the engine returns the message to the chat flow (header mode).

Reference: `vlad/` in [st-ah-templates](https://github.com/AlhenaaS/st-ah-templates) —
a gothic wizard with a blood moon, canvas pen signature and WebAudio ambient.

### Format

One file `<bot>/index.html`: `<style>` + markup + `<script>` defining
`window.AHCORE_TEMPLATE = { mount(bridge, host) }`. The script **does not run on
its own** — the engine calls `mount` once the DOM and bridge are ready.
`layout: 'split'` additionally fetches `app.css`/`app.js` from the same folder.

### Bridge (`bridge`)

| Field | Meaning |
|---|---|
| `lang` / `greetings` / `swipes` / `strings` / `theme` / `state` / `skip` / `showProgress` | Data: language, greeting metadata, full texts (peek), i18n strings, accents, `ahcore` state snapshot, skip mode, progress. |
| `patch(partial)` | Merge into the `ahcore` state. |
| `finalize(index)` | Finale: insert the greeting, mark `completed`, the engine renders the header. Do not render afterwards. |
| `restart()` | "Restart intro": signals the engine via a TH event (`ahcore:restart`); execution happens in the script-iframe. |

### Fallback

If the template failed to download or `mount` threw, the engine renders a built-in
lite chooser: the greeting list with peek, restart and finale. The post-finale header is
engine-rendered too — the template is never invoked for a completed chat.

> 💡 Restart button: the template has its own (in the footer), and the fallback has
> its own too — so set `restartButton: false` for v3 configs to keep the TH panel QR
> button from duplicating. After the finale, the in-chat restart lives in the header's
> hover-↺ (built-in or template one) — the QR button is optional.

### Completed-chat header

The built-in header (`── 🌿 Title ──`) carries a **hover-↺ restart**: the button
fades in on hover (on touch devices it stays faintly visible), clicking it restarts
the intro. A template can take the header over — the optional
`header(bridge, host)` hook on `window.AHCORE_TEMPLATE` (see the templates README);
if the hook is missing or throws, the engine renders the built-in one.

### Local development

```bash
cd AlhenaCore && node tools/dev-server.mjs        # serves ../st-ah-templates too
# in the bot config: template: { url: 'http://127.0.0.1:8123/templates/seraphina/' }
```

Full authoring guide — `st-ah-templates/README.md`; live example —
`st-ah-templates/seraphina/index.html`.

---

## Known limitations (v1)

- Group chats are not supported (the wizard simply does not engage there).
- While the wizard is active the intro is hidden from context (`is_hidden`) — the
  model sees the chat only after the finale.
- With message rendering disabled in TavernHelper the user sees a code block instead
  of the screen; "↺ Restart intro" after re-enabling render rebuilds it.
- v3 templates are fetched over the network: if the engine itself is reachable but
  the templates repo is not, the engine shows the built-in lite chooser; with no
  network at all the engine never loads and the card works as a regular one.
- The link engine and the autonomous variant are separate module instances: enable
  one or the other (see "Installing into a card") — there is no shared mutex.

## Roadmap (layers above the core)

- `lorebook` — toggling lorebook entries by choice.
- `stats` — starting stats and HUD.

---

## Instructions for users (paste into the card description)

> This card uses an intro wizard. You need:
> 1. The [JS-Slash-Runner (TavernHelper)](https://github.com/N0VI028/JS-Slash-Runner) extension.
> 2. Accept the embedded scripts prompt on first open (TavernHelper asks once).
> 3. Message rendering enabled in TavernHelper settings (on by default).
> Without the extension the card works as a regular character, just without the intro screen.
