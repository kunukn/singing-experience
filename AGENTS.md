# App - Coding Guidelines

This document provides coding standards and architectural principles for AI coding agents (Claude Code, GitHub Copilot, Codex, Cursor, …) working in this Vue project.

## Core Technologies

- **Frontend Framework**: Vue with TypeScript
- **UI Libraries**: PrimeVue (components), Tailwind CSS + Vue Single File Components (SFC) for styling.
- **State Management**: Pinia (global state)
- **Linting**: oxlint
- **Formatting**: oxfmt (not Prettier)
- **Testing**: vitest (unit and component), Playwright (end-to-end)
- **Package Manager**: npm

## Dependency Updates

**Free open-source licenses only.** Every dependency, dev tools included, must use a free open-source license such as MIT. The allowed list is `ALLOWED_LICENSES` in [third-party-licenses.js](scripts/third-party-licenses.js). Never update to a version under a commercial, custom or `SEE LICENSE IN …` license, even if it is the latest.

- **PrimeVue stays on its last MIT major.** `primevue` 5+, `@primeuix/themes` 3+ and `primeicons` 8+ use PrimeTek's own license. Keep `primevue` 4.x, `@primeuix/themes` 2.x and `primeicons` 7.x, and take only patch and minor updates within those majors.
- **Check the license before any major bump:** `npm view <package>@<version> license`. A major version is where a license change usually happens.
- After updating, run `npm run licenses`. It fails on a bundled library whose license is not allowed, but it does not see dev dependencies.

## Directory Structure

```
/src
  /components
    /generic          # Reusable UI components (buttons, inputs, cards)
    /[Feature]        # Feature-specific components, co-located composables, types, and tests
  /pages             # File-based routes (vue-router/vite); /pages/_debug are debug pages
  /composables       # Shared/cross-cutting composables (used by multiple features)
  /utils             # Utility functions
  /assets            # Static assets
  /stores            # Pinia stores
  /constants         # Application constants
```

Feature folders contain everything the feature needs — components, composables, types, and tests — co-located together. Only composables shared across multiple features live in `/src/composables/`.

## Key Coding Rules

### Response Style

Be succinct: lead with the answer, state each point once, say it plainly when you're confident, and prefer a code snippet to a paragraph describing code. Write complete, grammatical sentences — concise, not telegraphic.

### Component Guidelines

Use **PrimeVue** components (prefixed with `Prime`) for UI elements instead of raw HTML elements:

- Use `<PrimeButton />` instead of `<button />`
- Use `<PrimeSelect />` instead of `<select />`
- Use `<PrimeInputText />` instead of `<input type="text" />`
- Use `<PrimeDialog />` for modals and overlays
- Use `<SteppedSlider />` for a slider with one value: a click takes the nearest step and the track is easier to hit. Use `<PrimeSlider range />` only for two handles, which it doesn't cover

**Exception: a bare button where PrimeVue fights the design.** When the design wants a control with little or no button chrome — a tappable note name in a list, a chart axis label, the top bar's arrow-and-text Back — use a plain `<button type="button">`. Tailwind's reset already makes it bare, while a `PrimeButton` would need its height, padding, border, font and colour all overridden back. Keep the PrimeVue rule for every control that looks like a button. A bare button is often smaller than a tap: grow the target with padding cancelled by an equal negative margin, which moves nothing on screen. Examples: [NotesUsedChart.vue](src/components/song-analyser/NotesUsedChart.vue), [PitchHistoryChart.vue](src/components/pitch-detector/PitchHistoryChart.vue), [TopBar.vue](src/components/generic/TopBar.vue).

PrimeVue components are **auto-imported** via `PrimeVueResolver({ prefix: 'Prime' })` in `vite.config.ts` — no manual imports needed, just use them in templates.

**Control height is global.** Buttons, selects, select buttons and text inputs share a 35px minimum height (`--app-control-height` in [style.css](src/style.css)), so controls in one row line up on their own. Don't add `min-h-*` to individual controls to align them; if one control is deliberately smaller, opt out with `min-h-0`.

**Control size is `small`.** Action buttons, toggles, selects and select buttons use `size="small"`, main CTAs included. Their text size comes from `formField.sm.fontSize` in [theme.ts](src/theme.ts) — change it there, never per control.

**Phone layout uses `xs`, not `sm`.** For phone-only styling use `max-xs:` (30rem / 480px, `--breakpoint-xs` in [style.css](src/style.css)) — `sm` (640px) also catches small tablets. In script, use `useMediaQuery(PHONE_MEDIA_QUERY)` from [breakpoints.ts](src/constants/breakpoints.ts); change both together.

**Setting labels follow the layout, not the control.**

- **Settings grid (`.settings-row`), `md` and up:** every select and select button gets a visible label, even when its value explains itself (Tone sound, Voice range), so the label column stays aligned across rows. Toggles print their own text and keep an empty `<div />` placeholder.
- **Below `md` (the snap-scroller):** hide labels with `hidden md:block`. Each control must still name itself: a select gets a `#header` with the setting name and an `ariaLabel`, and a select button gets an `aria-label`.
- **Inline toolbars** (flex rows mixing actions and toggles, e.g. the pitch detector's): no labels. Use only controls that explain themselves (icon plus value). A control that can't belongs in the settings grid.

**When to add to `/src/components/generic/`**:

- The element needs app-specific logic or styling PrimeVue doesn't cover
- You're wrapping a PrimeVue component with project-specific defaults
- No PrimeVue equivalent exists for the needed element

**Organization**:

- One component per file (PascalCase naming)
- Keep components close to where they're used
- Feature-specific components grouped by feature
- Generic components in the generic directory

### Native First

Before building custom interaction or UI behaviour, check whether the browser already does it. Native behaviour comes with the platform's own physics, accessibility, and support for touch, pen, mouse, keyboard and screen readers. A JS re-implementation has to earn each of those back, and it rarely matches on every device.

This is about behaviour, not which element to render: for controls, the PrimeVue rule in Component Guidelines wins.

**Order of preference:**

1. Native HTML / CSS / browser API
2. PrimeVue or VueUse (thin wrappers over native)
3. A small library
4. Custom code — and then comment _why_ native wasn't enough

**Examples:**

- **Scrolling, momentum, overscroll** — use a real `overflow: auto` scroller, not wheel or pointer maths. It can be invisible and drive state from `scrollTop`: see the scroller in [SingTheKeysLane.vue](src/components/sing-the-keys/SingTheKeysLane.vue), which replaced a custom drag handler that felt laggy on iPad.
- **Touch gestures** — let the browser decide who owns a gesture (nested scrollers, `touch-action`). A custom pointer handler loses to iOS's gesture arbitration: the browser fires `pointercancel` and the drag dies. A drag that scrolls nothing ends, on iOS, in a synthetic click where it began: cancel its `touchend` or capture the pointer, see [ios-drag-ends-in-tap](docs/research/ios-drag-ends-in-tap-2026-12-16.md).
- **CSS before JS** — `position: sticky`, `scroll-snap`, transitions and animations, `:focus-visible`, `prefers-reduced-motion`.
- **Formatting** — `Intl.*` for numbers, dates and lists before hand-rolled formatting.

**Changing touch or scroll behaviour?** Verify on a real touch device. Desktop emulation doesn't reproduce iOS momentum or gesture arbitration.

### Test Pages

Debug pages live in `src/pages/_debug/`, so their routes are `/_debug/<page>` (e.g. `/_debug/warm-up`), and each renders a `*TestPage` component. They exist for developer debugging — they let a developer drive a feature with synthetic inputs. `/_debug` lists every one: it reads them from the router, so a new page shows up there by itself. Give a new page a one-line `debugDescription` in its `<route lang="json">` meta block. Old `/<page>-test` URLs redirect to `/_debug/<page>` (see `src/main.ts`).

**Test pages must never use the microphone.** All voice input must be simulated via [useSimulatedPitchDetection](src/composables/useSimulatedPitchDetection.ts) (or an equivalent simulation composable). This means:

- Do not call `usePitchDetection()` in a test page.
- Do not call `useIdlePreview()` in a test page with `isEnabled` that can become `true`.
- Do not call `useMicrophonePermission().requestPermission()` in a test page.
- If a Display component used by a test page invokes any of these internally, give the Display a prop (e.g. `simulateIdlePreview`) that disables the real-mic path and routes preview through the simulated detection passed in via the existing `detection` prop.

Rationale: debug pages must be runnable without a microphone (CI, headless validation, no-permission environments) and must not trigger permission prompts during development.

### TypeScript Rules

- **Always use `type` instead of `interface`** for all type definitions
- Prefer type composition over inheritance
- Use type utilities: `Pick`, `Omit`, `Partial`, etc.
- Keep types close to where they're used

Example:

```typescript
type UserProfile = {
  id: string
  name: string
  email: string
}

type UserPreferences = Pick<UserProfile, 'id' | 'name'>
```

### Naming Conventions

- **Functions**: verbs in camelCase - `fetchUserData`, `handleSubmit`
- **Variables**: nouns in camelCase - `userProfile`, `isLoading`
- **Booleans**: prefix with `is`/`has`/`should` - `isVisible`, `hasPermission`
- **Components**: PascalCase
- **Prefer full names over abbreviations** — write `index` not `idx`, `event` not `e` or `evt`, `error` not `err`, `button` not `btn`, `previous` not `prev`. Code is compiled and minified, so the runtime cost of longer names is zero; the readability gain is permanent. Only abbreviate when the short form is universally understood in the surrounding domain (e.g. `id`, `url`, `db`, `ms`, `dpr`, `ctx` for canvas context, `i`/`j` as loop counters in a tight numeric loop).
- No redundant words (use `user` not `userObject`)
- Group related variables with consistent prefixes (`userFirstName`, `userLastName`)

### Vue Template Prop Casing

Use **camelCase** for component props in Vue templates, matching the JavaScript variable name. Do **not** use kebab-case for prop bindings. Also, do **not** add HTML comments before component usage.

```vue
<!-- ❌ Wrong - kebab-case props and unnecessary comment -->
<!-- Todo list -->
<TodoList :current-item-index="currentItemIndex" :is-loading="isLoading" />

<!-- ✅ Correct - camelCase props, no redundant comment -->
<TodoList :currentItemIndex="currentItemIndex" :isLoading="isLoading" />
```

### Auto Imports

This project uses `unplugin-auto-import` to auto-import common APIs from `vue`, `vue-router`, and shared composables. **Do not manually import** these — they are globally available:

- **Vue**: `ref`, `computed`, `reactive`, `readonly`, `watch`, `watchEffect`, `onMounted`, `onUnmounted`, `nextTick`, `toRef`, `toRefs`, `toValue`, `provide`, `inject`, `shallowRef`, `defineComponent`, etc.
- **Vue Router**: `useRoute`, `useRouter`, `onBeforeRouteLeave`, `onBeforeRouteUpdate`, `useLink`
- **Shared composables** from `src/composables/`: all named exports are auto-imported

Co-located composables (inside feature folders like `src/components/do-re-mi/`) are **not** auto-imported — use explicit relative imports for those.

```typescript
// ❌ Wrong - unnecessary manual imports for auto-imported APIs
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'

const count = ref(0)

// ✅ Correct - use auto-imported APIs directly
const count = ref(0)

// ✅ Correct - explicit relative import for co-located composable
import { useDoReMiGame } from './useDoReMiGame'
```

See `src/auto-imports.d.ts` for the full list of available auto-imports.

### Code Organization

- **Co-locate domain-specific files with their feature** — composables, types, and tests that serve a single feature belong in that feature's component directory (e.g., `src/components/do-re-mi/useDoReMiGame.ts`). Only composables used by multiple features stay in `src/composables/`.
- Flat is better than nested
- No generic 'helpers' folders
- Keep business logic in composables or utils
- Prefer absolute import paths when not in the same folder. E.g. `import { Gallery } from '@/Gallery'` instead of `import { Gallery } from '../../Gallery'`
- Use relative imports for co-located files within the same feature folder. E.g. `import { useDoReMiGame } from './useDoReMiGame'`

### Agent tooling in this repo

- `.temp/` is gitignored scratch space. Read and write freely — use it for notes, intermediate output, or throwaway experiments. Don't put anything there that needs to survive a clean checkout.

### RTL & Logical Properties

The app supports RTL languages (Arabic). All spacing, alignment, and positioning must use **CSS logical properties** so layouts mirror correctly in RTL mode.

**Tailwind CSS** — use logical utilities instead of physical ones:

| ❌ Physical (avoid)           | ✅ Logical (use)              |
| ----------------------------- | ----------------------------- |
| `ml-*` / `mr-*`               | `ms-*` / `me-*`               |
| `pl-*` / `pr-*`               | `ps-*` / `pe-*`               |
| `left-*` / `right-*`          | `start-*` / `end-*`           |
| `text-left` / `text-right`    | `text-start` / `text-end`     |
| `rounded-l-*` / `rounded-r-*` | `rounded-s-*` / `rounded-e-*` |
| `border-l-*` / `border-r-*`   | `border-s-*` / `border-e-*`   |

**Plain CSS** — use logical equivalents:

| ❌ Physical (avoid)              | ✅ Logical (use)                              |
| -------------------------------- | --------------------------------------------- |
| `margin-left` / `margin-right`   | `margin-inline-start` / `margin-inline-end`   |
| `padding-left` / `padding-right` | `padding-inline-start` / `padding-inline-end` |
| `text-align: left` / `right`     | `text-align: start` / `end`                   |
| `left` / `right` (positioning)   | `inset-inline-start` / `inset-inline-end`     |
| `border-left` / `border-right`   | `border-inline-start` / `border-inline-end`   |

Physical `top`/`bottom` and `mt-*`/`mb-*` are fine — they don't flip in RTL.

### Product Design Rules

Product and design rules that hold across every program live in [docs/product/design-rules.md](docs/product/design-rules.md), with the reasoning, including rejected options, in [docs/product/decisions/](docs/product/decisions/). Read the matching section before touching its area:

- **Vertical Ordering** (any dropdown or list with a magnitude): anything with a magnitude reads high at the top, low at the bottom. Pitch, seconds, BPM, counts. Guarded by `voiceRanges.test.ts`.
- **Pitch Accuracy Thresholds** (anything judging "how in tune"): import `CLEAN_CENTS` / `CLOSE_CENTS` / `OFF_CENTS` from `pitchColors.ts`; never hardcode 10/20/50¢. Scoring tolerance is a separate concept.
- **Pitch Colours** (any cents colour): green when clean, yellow → red when sharp, blue when flat, through the `pitchColors.ts` helpers only, or the `--pitch-clean` / `--pitch-low` / `--pitch-high` variables for a readout with no ramp. Text has its own, darker shades: `directionalTextColor`, or the same variables ending in `-text`. Guarded by the "pitch colour rule" tests.
- **App Green** (any control or accent colour): the primary colour is `green`, set in `theme.ts`, the same as `success`. Never `emerald` beside it, and never primary to mean "in tune". Primary is for fills and borders, not text.
- **Coloured Text** (any green, red, orange or violet text or icon): `--app-green-text`, `--app-red-text`, `--app-orange-text` or `--app-violet-text`, and `--voice-low-text` / `--voice-high-text` for the singer's live voice, never a bare 300–500 shade. Guarded by `colouredTextContrast.test.ts`.
- **Copy Tone** (any user-facing text): friendly, plain, child-friendly. Per-language rules in `translation.instructions.md`.
- **Button Conventions** (any `PrimeButton`): main actions are `rounded` with no icon, Start green and Stop red. Record is the exception: red with `pi pi-circle-fill`. Clear always has `pi pi-trash`. Buttons in a row share a shape.
- **Program Header** (any program page): open with `ProgramHeader`: the card name as the title, an optional one-line subtitle, hidden in place on end screens. Never a hand-rolled `<h1>`.
- **Toggle Icons** (any `ToggleIconButton`): every toggle is an entry in `programControls.ts`, used as `control="<key>"`. One icon per meaning, the same icon on and off, and a help description for each. Listen (play it) is always the ♪ `NoteIcon`. Guarded by `programControls.test.ts`.
- **Stored Scores** (any change to the settings a game saves with a best score): a stored score that no longer fits the game's settings is deleted, never migrated. Update the game's list in `HIGH_SCORE_CONFIG_FIELDS` in `useHighScoreStore.ts`; the store drops the rest on load.
- **Layout Stability** (anything that changes with a toggle, pick or setting): what the singer didn't move stays put. Size a changing label by its widest option (a hidden sizer), keep a control that comes and goes in place with `invisible` instead of `v-if`, and never copy a width from content.

Changing one of these rules? Update its section in `design-rules.md` and add a decision record.

### Color Variables

Use **PrimeVue CSS custom properties** (`--p-*`) for all colors — text, backgrounds, borders, and shadows. Do **not** use Tailwind's built-in color palette classes (`text-red-400`, `bg-green-500`, etc.). PrimeVue's semantic variables (`--p-text-color`, `--p-content-background`) adapt to light/dark mode. Numbered shades (`--p-green-400`) are the same in both, so check them on white and on dark.

Use the **Tailwind v4 shorthand** syntax `(--p-*)` instead of the verbose `[var(--p-*)]`:

```vue
<!-- ❌ Wrong - Tailwind color classes -->
<p class="text-gray-500">Muted text</p>
<p class="text-red-400">Error message</p>

<!-- ❌ Avoid - verbose var() syntax -->
<p class="text-[var(--p-text-muted-color)]">Muted text</p>

<!-- ✅ Correct - PrimeVue variables with Tailwind v4 shorthand -->
<p class="text-(--p-text-muted-color)">Muted text</p>
<p class="text-(--app-red-text)">Error message</p>
<h2 class="text-(--app-green-text)">Success</h2>
<div class="bg-(--p-content-background)">Card</div>
<div class="border-(--p-content-border-color)">Bordered</div>
```

Common PrimeVue color variables:

| Variable                   | Purpose                     |
| -------------------------- | --------------------------- |
| `--p-text-color`           | Default text                |
| `--p-text-muted-color`     | Secondary/muted text        |
| `--p-primary-color`        | Accent fills and borders    |
| `--p-content-background`   | Card/panel backgrounds      |
| `--p-content-border-color` | Content borders             |
| `--p-surface-{100-900}`    | Surface shades (light/dark) |
| `--app-red-text`           | Error text                  |
| `--p-red-{400-700}`        | Error/danger fills, borders |
| `--app-green-text`         | Success and accent text     |
| `--p-green-{400-900}`      | Success fills and borders   |
| `--app-orange-text`        | Warning text                |
| `--voice-low-text`         | The singer's live note text |
| `--p-orange-{400}`         | The singer's live line, dot |
| `--p-blue-{400-500}`       | Info colors                 |
| `--p-yellow-{400-500}`     | Highlight colors            |

For dark mode overrides, use Tailwind's `dark:` prefix with a different PrimeVue shade:

```vue
<p class="text-(--p-surface-400) dark:text-(--p-surface-300)">Adaptive text</p>
```

### Early Return Spacing

Always add a blank line after a single-line `return` (including early/guard returns) before the next statement. This improves readability by visually separating the guard clause from the rest of the logic.

```typescript
// ❌ Bad - no blank line after single-line return
if (!songId) return
const song = await songLibrary.fetchSong(songId)

// ✅ Good - blank line after single-line return
if (!songId) return

const song = await songLibrary.fetchSong(songId)
```

### State Management

- Use Pinia for global state
- Keep component state local when possible
- **Stores are created on first use.** A store's `watch` runs only once something has used that store, so it stays silent while that feature's page has never been opened. Behaviour that must hold app-wide, such as a privacy setting or a cleanup, runs from `App.vue` or a composable started there, never inside a feature's store. Example: [useSavedRecordingsCleanup.ts](src/composables/useSavedRecordingsCleanup.ts).

### Testing

- Write tests for critical business logic
- Keep test files close to the code they test
- Use Vitest for unit and integration tests (`*.test.ts`, `npm test`)
- Use Playwright for flows that need a real browser: several pages, lazy loading, storage across a reload (`e2e/*.spec.ts`, `npm run e2e`, or `npm run e2e:ui` for UI mode)

`npm run e2e` starts Vite on port 5555 or reuses a running `npm run dev`. It is not part of `npm run check`, the pre-push hook or CI, which only typecheck and lint the specs. Run it when you change a flow a spec covers. The exception is `e2e/pages/` (`npm run e2e:pages`): CI runs it on the GitHub Pages build before deploying. Specs never use the microphone: sung flows run on the `/_debug/` routes (see "Test Pages").

A test earns its place when a real bug turns it red and a harmless refactor doesn't. The rules for both kinds are in the path-scoped instructions below.

Prefer testing business logic outcomes (submitted values, rendered output) over intermediate DOM state.

### Code Documentation

- Write self-documenting code through clear naming and structure
- Only add comments for complex business logic or non-obvious decisions
- Document public APIs and interfaces with JSDoc
- Avoid obvious comments that just repeat what the code does
- **Use `/* */` block comments for multiline comments**, not multiple `//` lines
- **Always comment magic numbers** — numeric literals whose meaning isn't obvious from context (e.g., audio dB levels, timing thresholds, algorithm constants, pixel offsets). Extract to a named constant when reuse is likely; otherwise add an inline comment.
- **Always comment complex patterns** — non-trivial code that requires domain knowledge to understand (e.g., audio synthesis configs, bitwise operations, regex patterns, mathematical formulas). A brief comment explaining _why_ the values or pattern exist prevents future readers from guessing.

Examples:

```typescript
// ✅ Correct - block comment for multiline
/*
 * Lorem ipsum dolor sit amet, consectetur adipiscing elit.
 * Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua,
 * ut enim ad minim veniam.
 */

// ❌ Wrong - multiple single-line comments
// Lorem ipsum dolor sit amet, consectetur adipiscing elit.
// Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua,
// ut enim ad minim veniam.

// ✅ OK - single-line comment stays as //
// This is a brief note about the next line
```

```typescript
// ❌ Bad - magic number with no explanation
const volume = -12

// ✅ Good - magic number explained
const volume = -12 // dB — extra quiet; square waves are perceptually louder

// ❌ Bad - complex pattern with no context
const filter = { Q: 2, type: 'lowpass', rolloff: -12 }

// ✅ Good - complex pattern explained
// Q 2 = mild resonance peak; -12 dB/oct rolloff for a warm low-end
const filter = { Q: 2, type: 'lowpass', rolloff: -12 }
```

### Bug Discovery Logging

Don't silently fix out-of-scope bugs, and don't log every oddity either. If you notice a bug that is **out of scope** for the current task and it clears the bar below, append an entry to [BUGS.md](BUGS.md) at the repo root instead of expanding the diff.

In-scope bugs (the thing you were asked to fix or are clearly inside the change you're making) are still fixed normally.

**The bar: an entry names a concrete cost.** Log it when one sentence can say what goes wrong and for whom:

- **A user sees, hears or loses something wrong** — a silent string, a button showing when it shouldn't, a setting that resets, a layout that overflows.
- **A latent hazard with a named trigger** — code that works today and breaks on a specific, plausible change, such as sorting a shared constant in place.
- **Dead code** — unused translation keys, props passed but never declared, unreachable branches.
- **Tooling friction every developer pays** — `check:fix` rewriting untouched files, a flaky test.

**Below the bar — one line in the end-of-turn summary, no entry:**

- **Accessibility polish** — a missing `aria-*` attribute, a small tap target. If it stops someone using the feature, it is a user-facing bug and gets an entry.
- **Known tradeoffs** — behaviour that exists because the alternative costs more, especially when a comment or workaround already says so.
- **Cosmetics and style** — differences you have to measure to see, naming, "could be cleaner".
- **Speculation** — "might", "could", "in theory", with no repro and no named trigger.
- **Harmless warnings** — install, build and lint still pass.

**When unsure, don't log.** `BUGS.md` is a to-do list: every entry asks someone to spend time on it. A summary line costs nothing, and the user can promote it to an entry.

**Rule of thumb**: if fixing it would touch a file outside what the user asked for, do not fix it — log it if it clears the bar.

**Entry format** (append to the bottom of `BUGS.md`, newest at the bottom):

```text
<YYYY-MM-DD>
Component: <file path or component name>
Expected: <what should happen>
Actual: <what currently happens>
Repro: <one-line steps to reproduce>
Workaround: <none, or a short note>
```

After logging, mention the entry in your end-of-turn summary so the user knows it was captured. Do not apply the fix unless the user explicitly asks for it.

### Work Log

[docs/log.md](docs/log.md) is for what the commit message, the [decision records](docs/product/decisions/) and [docs/research/](docs/research/) don't say: a lesson, a failed attempt, a measurement. Add it under today's date at the top, in a line or two; most sessions need no entry. An investigation that needs more than that gets its own dated file in `docs/research/`, and a bug goes in `BUGS.md`. Read the log only when you need the history.

### i18n Copy & Translations

Translation/i18n copy rules live in [.github/instructions/translation.instructions.md](.github/instructions/translation.instructions.md) (applies to `src/locales/*.json`).

### Path-scoped instructions

Files in [.github/instructions/](.github/instructions/) carry an `applyTo` glob in their frontmatter. Read the file when touching matching paths:

| File                          | Applies to                            |
| ----------------------------- | ------------------------------------- |
| `translation.instructions.md` | `src/locales/*.json`                  |
| `test.instructions.md`        | `**/*.test.ts`                        |
| `e2e.instructions.md`         | `e2e/**/*.ts`, `playwright.config.ts` |

### Formatting

[oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats the whole repo — `.ts`, `.vue`, `.css`, `.json`, `.md` — with config in [.oxfmtrc.json](.oxfmtrc.json): single quotes, no semicolons, 80 columns, Tailwind classes sorted against [style.css](src/style.css). Prettier is not installed; don't add it, a `.prettierrc` or `prettier-ignore` comments. The `/* prettier-ignore */` headers in generated `.d.ts` files come from unplugin and are harmless.

- `npm run format` — write the whole repo (also the first step of `npm run check:fix`)
- The pre-commit hook runs oxfmt on staged files via lint-staged
- VS Code formats on save with the `oxc.oxc-vscode` extension

Keep formatting-only commits separate from behaviour changes (`style:`).

### Code Verification

Finish every code change by running `npm run check:fix` and fixing what it reports; the task isn't done until it passes.

```bash
npm run check:fix
```

Two checks it can't do for you:

- **Changed what a feature does?** Search `src/locales/en.json` and the README for text that describes the old behaviour, and update it in every locale.
- **Renamed something?** Search for every spelling of the old name, ignoring case: kebab, camel, Pascal and plain words, e.g. `git grep -niE "voice[ -]?recorder"`.

### Commit Message Format

Follow [Conventional Commits](https://www.conventionalcommits.org/) (`<type>[optional scope]: <description>`). The `commit-msg` hook enforces it with `@commitlint/config-conventional`.

## Saving Screenshots

When a screenshot is saved to a file, always place it under `.temp/` (gitignored scratch space) — never in the repo root.

- Correct: `.temp/browse-app-home.png`
- Incorrect: `/browse-app-home.png` or `browse-app-home.png` at the repo root

If `.temp/` does not exist, create it first.

## Quick Reference Checklist

- ✅ Use PrimeVue components (`<PrimeButton>`, `<PrimeSelect>`, etc.) — prefer them over raw HTML elements
- ✅ Check PrimeVue docs before adding a new component to `/src/components/generic/`
- ✅ Native first — reach for browser behaviour (scrolling, focus, CSS) before custom JS; comment why when custom wins (see "Native First")
- ✅ Use `type` not `interface`
- ✅ Use Pinia for global state
- ✅ Use Tailwind CSS for styling as the default choice
- ✅ Follow Conventional Commits for commit messages
- ✅ Run `npm run check:fix` as the final step to verify no errors (it formats with oxfmt first)
- ✅ Format with oxfmt (`npm run format`) — never add Prettier
- ✅ Keep lint at zero warnings — fix a new warning, or turn its rule off in `.oxlintrc.json` with a comment saying why. Never bypass the hooks with `--no-verify` or add a warning limit
- ✅ Add a blank line after single-line `return` statements
- ✅ Use `/* */` for multiline comments, `//` for single-line only
- ✅ Comment magic numbers and complex patterns that are hard to reason about without context
- ✅ Use camelCase for Vue template prop bindings (`:currentStepIndex`, not `:current-step-index`)
- ✅ Prefer full variable names — `index` over `idx`, `event` over `e`, `error` over `err`. Only abbreviate when the short form is universally understood (`id`, `url`, `ctx`, etc.)
- ✅ Do not manually import `ref`, `computed`, `watch`, etc. from `vue` — they are auto-imported
- ✅ Co-locate domain-specific composables, types, and tests with their feature folder — only shared composables stay in `src/composables/`
- ✅ Use CSS logical properties (`ms-*`, `me-*`, `start`, `end`) — never physical `ml-*`/`mr-*`/`left`/`right` for horizontal spacing or alignment
- ✅ Order dropdowns by magnitude, largest at the top — pitch, seconds, BPM, counts — see "Vertical Ordering" in [design-rules.md](docs/product/design-rules.md)
- ✅ Pitch thresholds come from `CLEAN_CENTS` / `CLOSE_CENTS` / `OFF_CENTS` — never hardcoded cents; pitch colours come from the `pitchColors.ts` helpers (see [design-rules.md](docs/product/design-rules.md))
- ✅ Use PrimeVue CSS variables (`--p-*`) for all colors with Tailwind v4 shorthand `text-(--p-*)` — never Tailwind color palette classes (`text-red-400`, `bg-green-500`)
- ✅ Wrap user-facing strings with `$t()` / `t()` for i18n — never hardcode display text
- ✅ Keep translated copy informal and child-friendly — see "i18n Copy & Translations"
- ✅ Save screenshot files to `.temp/` (see "Saving Screenshots" above)
- ✅ E2E specs (`e2e/*.spec.ts`) drive sung flows through the `/_debug/` routes — run `npm run e2e` when you change a flow they cover
- ✅ Test pages (`*TestPage` / `/_debug/` routes) must simulate all voice input — never the real microphone (see "Test Pages")
- ✅ Open a detector's mic through [micOpener.ts](src/utils/micOpener.ts), and begin a round only after `if (!(await start())) return`: a refused mic doesn't throw. List a new program in [programs.mic.test.ts](src/constants/programs.mic.test.ts)
- ✅ Never open or close an echo-cancelled mic (`softRawAudio`, the idle preview's) while sound plays or another mic is scored: it stalls the audio output and the mic input with it. Keep it open and ignore it instead — see [echo-cancelled-mic-stalls-audio](docs/research/echo-cancelled-mic-stalls-audio-2026-12-08.md)
- ✅ A custom touch drag (a slider handle, a draggable bar) must stop the click iOS sends where the drag began, or the dragged thing jumps back on release: cancel the drag's `touchend`, or `setPointerCapture` as `SteppedSlider` does — see [ios-drag-ends-in-tap](docs/research/ios-drag-ends-in-tap-2026-12-16.md)
- ✅ Never cut a sounding voice to silence in one step (dispose, `oscillator.stop()`, `volume.value = -Infinity`): it clicks. Fade it over a few ms on `Tone.immediate()` — not `now()`, which is 100 ms ahead — and stop it after the fade — see [audio-stop-clicks](docs/research/audio-stop-clicks-2026-12-09.md)
