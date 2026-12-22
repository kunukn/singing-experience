# Product Design Rules

The current product and design rules that hold across every program. Each rule says what to do; the linked decision record says why, including what was tried and rejected. When a rule changes, update its section here **and** add or supersede a record in [decisions/](decisions/).

[AGENTS.md](../../AGENTS.md) carries a one-line summary of each rule and points here.

## Vertical Ordering

_More at the top._ **Anything with a magnitude reads high at the top and low at the bottom.** It starts with pitch, because this is a singing app and every chart draws high notes up top — [midiToChartY](../../src/utils/chartGrid.ts) inverts the ratio for exactly that reason — but the same mindset carries to every measurable quantity in a vertical list, so a dropdown reads the way the charts do.

**Pitch**

- **Order pitch options high to low.** Soprano before Bass, C5 before C3. [NOTE_NAMES_HIGH_TO_LOW and NOTE_OPTIONS_HIGH_TO_LOW](../../src/utils/noteUtils.ts) already encode this for single notes — reach for them instead of re-sorting by hand.
- **A range sorts on its midpoint**, `(midiMin + midiMax) / 2` descending, because a span has no single pitch. Sorting a span by its top or bottom note gives a list that reads wrong.
- **Catch-all options go last**, below the pitch-ordered ones — `choir` and `full` in [VOICE_RANGES](../../src/constants/voiceRanges.ts).

**Every other quantity — same direction**

Seconds, BPM, counts, semitone steps: the **largest value sits at the top**, the smallest at the bottom. Hold duration runs `1s` down to `0.05s`; Step runs `5` down to `1`. Build the list in whatever order reads best in source, then reverse it at the point of use:

```typescript
/* ✅ Largest first, matching every other dropdown in the app */
const durationOptions = [...HOLD_DURATION_OPTIONS].toReversed()
const roundsOptions = [1, 2, 3, 4, 5].toReversed()

/* ❌ Ascending — reads upside down next to its siblings */
const durationOptions = [0.05, 0.1, 0.2, 0.5, 1]
```

Always copy before sorting: `.sort()` mutates, and these option arrays are usually shared module constants.

**What this rule does not cover**

- **Named ordinal scales** keep their conventional order — difficulty stays Easy, Normal, Hard. The rule is about measurable quantities, not every list that happens to have an order.
- **Pitch _classes_ are not pitches.** [SCALE_ROOT_OPTIONS](../../src/utils/scaleHighlight.ts) lists keys C → B ascending and stays that way. A key has no octave — picking D highlights every D on the instrument — so the chromatic circle has no top or bottom to sort by, and listing keys from C is the universal convention. Pinned by `scaleHighlight.test.ts`.
- **Lists with no magnitude at all** — timbres, scale modes, tunings, languages — are ordered however suits them.
- **A horizontal control flips**: left to right runs low to high, the way a keyboard does. See the comment in [GraceKellyPartLadder.vue](../../src/components/grace-kelly/GraceKellyPartLadder.vue), which stacks vertically high-first and lays out horizontally low-first.

The pitch half is guarded by [voiceRanges.test.ts](../../src/constants/voiceRanges.test.ts), which asserts the rule rather than snapshotting today's order. Adding another ordered list? Add a case there too.

Why: [0002 — Vertical ordering](decisions/0002-vertical-ordering.md)

## Pitch Accuracy Thresholds

Three shared tiers in [pitchColors.ts](../../src/utils/pitchColors.ts) define "how in tune" across every program:

| Constant      | Value | Meaning                                                |
| ------------- | ----- | ------------------------------------------------------ |
| `CLEAN_CENTS` | 10¢   | Spot on — studio-tight (green)                         |
| `CLOSE_CENTS` | 20¢   | Clean / on pitch — a trained singer's typical accuracy |
| `OFF_CENTS`   | 50¢   | Half a semitone — clearly off; colour saturates to red |

- **Import these; never hardcode 10/20/50 or add a feature-local copy.** Colours, the Do-Re-Mi difficulty rules, `isOnPitch()` and the Focus tab bands all read them, so a change moves every program together.
- **Comments name the constant, not the number** — write "within `CLOSE_CENTS`", not "within ±20¢", so a retune can't leave stale text behind.
- **Scoring tolerance is a separate concept.** `SCORE_TOLERANCE_CENTS` (±50¢, [useDwellSingScore.ts](../../src/composables/useDwellSingScore.ts)) decides right note vs wrong note for points and stays forgiving for children. Don't reuse `CLOSE_CENTS` for it, or vice versa.

The tier order is guarded by `pitchColors.test.ts`.

Why: [0001 — Pitch accuracy tiers](decisions/0001-pitch-accuracy-tiers.md)

## Pitch Colours

Every cents colour in every program speaks one language, built on the tiers above:

| Pitch                        | Colour                    |
| ---------------------------- | ------------------------- |
| Clean (within `CLEAN_CENTS`) | **Green**                 |
| Sharp (positive cents)       | **Yellow → orange → red** |
| Flat (negative cents)        | **Blue → deep blue**      |

- **Use the helpers in [pitchColors.ts](../../src/utils/pitchColors.ts); never hardcode a pitch colour.** `directionalTextColor` for text, `directionalCleanColor` / `directionalCleanColorRgb` for lines, trails and bars, `cleanPitchColor` / `cleanPitchTextColor` for a canvas mark or label that means on pitch, `usePitchPreviewColor()` for idle "See my voice" previews (`colorForCents` for the line, `textColorForCents` for the note name).
- **One shade per theme for marks, one for text.** Every helper takes the theme. On light surfaces lines, trails and bars are the 600s, and text is one step darker so it stays readable at any size (see Coloured Text). On dark surfaces both are the 400s. A readout with no cents ramp (too low / on pitch / too high) uses the CSS variables `--pitch-low`, `--pitch-clean` and `--pitch-high` from [style.css](../../src/style.css) for marks, and `--pitch-low-text`, `--pitch-clean-text` and `--pitch-high-text` for text and small icons; never `--p-green-400` and friends.
- **Brightness separates thin lines, not hue.** On a 1–2 px line or a small dot the eye barely tells blue from green, so the clean green stays clearly brighter than every flat blue, and flat never uses sky or cyan (as bright as the green). This is for marks; text is told apart by hue. The 10–20¢ fade is eased, so it is past the teal mix of green and blue within a few cents.
- **Green also means success.** A game target hit, the Tuner's in-tune ring, a "correct note" line. During a game the singer's preview line stays the neutral orange, so green there only ever means "you hit it" or "you are about to": Singfly turns the bird's note label green while the bird is inside the next gap.
- **A game cue points at the target, not at the nearest note.** When a game shows the singer how to adjust mid-round, it judges the pitch against what the game is asking for, with the three-state variables: `--pitch-low` sing higher, `--pitch-clean` on course, `--pitch-high` sing lower. Pair the colour with a shape (Singfly's up and down arrows), since colour alone is hard to read on small text. Cents to the nearest note stay on the idle "See my voice" preview.
- **Other colours keep off the pitch hues.** A colour that says _who_ or _what_ rather than _how in tune_ must avoid green, blue and the yellow → red ramp. The duet high-lane is violet for this reason.

The rule is guarded by the "pitch colour rule" tests in `pitchColors.test.ts`. They assert the hues and the brightness gap, not exact shades, so a retune passes as long as it keeps the rule. `colouredTextContrast.test.ts` checks that cents text is readable at every cent.

Why: [0003 — Pitch colours](decisions/0003-pitch-colours.md), [0016 — Pitch text darker than its line](decisions/0016-pitch-text-darker-than-its-line.md), [0009 — Game cues point at the target](decisions/0009-game-cues-point-at-the-target.md)

## App Green

**The app has one green for its controls.** The primary colour is PrimeVue's `green`, set in [theme.ts](../../src/theme.ts), so switches, sliders, default buttons and `success` buttons all match.

- **Use `--p-primary-color` for anything that follows the controls**: a selected item, a focus ring, a playhead. Never `emerald`, which looks like a mistake beside it. The program icons are the exception: their tile colours tell programs apart.
- **Primary doesn't mean in tune.** For that, use the pitch colours above. In dark mode the two are the same green, so where both can show at once, tell them apart by something other than colour.
- **Primary is for fills and borders, not text.** On light surfaces it is too faint to read; see Coloured Text below.

Why: [0012 — One app green](decisions/0012-one-app-green.md)

## Coloured Text

Coloured text and icons use a variable from [style.css](../../src/style.css) that is readable at any size (WCAG AA, 4.5:1) in both themes: the 700s on light surfaces (purple is dark enough at 600), the 400s on dark.

| Variable            | Use for                                                 |
| ------------------- | ------------------------------------------------------- |
| `--app-green-text`  | Success, links, group labels, the current or picked one |
| `--app-red-text`    | Errors, misses                                          |
| `--app-orange-text` | Warnings, notices, a near miss                          |
| `--app-violet-text` | Streaks and stars in Note Rush                          |
| `--app-purple-text` | LA and the minor keys in Circle of Fifths               |
| `--voice-low-text`  | The singer's live voice: the low, or only, one          |
| `--voice-high-text` | The duet high voice                                     |

- **Never a bare 300, 400 or 500 shade, or `--p-primary-color`, as text.** Numbered shades don't change with the theme, and these are too faint on white.
- **Text that says how in tune a note is** uses `directionalTextColor` or the `--pitch-*-text` variables; see Pitch Colours above.
- **Lines and dots keep the lighter shades.** The live voice's line is `orange-400` (violet for the high voice) in both themes; only the text beside it is darker on light surfaces. Text is never faded: opacity lowers its contrast.
- **PrimeVue's own coloured text follows them too**, set in [theme.ts](../../src/theme.ts): tabs, and outlined, text and link buttons. The active tab's underline is the one line that takes the text colour: the label is about as dark as its grey neighbours, so the line has to stand out.
- **Canvas labels follow the same variables**, through `pitchLineRenderer.ts` or `resolveCssColor`.

The rule is guarded by `colouredTextContrast.test.ts`.

Why: [0013 — Readable green text](decisions/0013-readable-green-text.md), [0014 — Readable coloured text](decisions/0014-readable-coloured-text.md), [0015 — Readable live-voice text](decisions/0015-readable-live-voice-text.md)

## Copy Tone

The app is used by children as well as adults. Every user-facing string reads as friendly, plain, everyday language: the casual "you" form where a language has one, no polite filler ("please"), no parenthetical plurals, and established music words kept (soprano, cents, octave).

- The detailed rules, per language, are in [translation.instructions.md](../../.github/instructions/translation.instructions.md), which applies to `src/locales/*.json`.
- Wrap every user-facing string with `$t()` / `t()`; never hardcode display text.

Why: [0004 — Child-friendly copy](decisions/0004-copy-tone.md)

## Button Conventions

Buttons that do the same job look the same in every program, so nobody has to relearn them. All use `size="small"` (see [AGENTS.md](../../AGENTS.md)).

| Button                        | Severity                 | Shape              | Icon                |
| ----------------------------- | ------------------------ | ------------------ | ------------------- |
| Start, or another main action | `success` or the default | `rounded`          | None                |
| Stop                          | `danger`                 | `rounded`          | None                |
| Record, Record again          | `danger`                 | `rounded`          | `pi pi-circle-fill` |
| Clear                         | Suits its setting        | Matches neighbours | `pi pi-trash`       |
| Download, Copy and similar    | `secondary`              | Matches neighbours | Names the action    |
| Listen (play it to me)        | `secondary`              | `rounded`          | ♪ (`NoteIcon`)      |

- **Labels are readable on their fill in every state** (4.5:1). On light surfaces green buttons have a white label on `green-700`, red and purple ones a white label on the 600s, and orange ones a dark label. Set in [theme.ts](../../src/theme.ts); don't recolour a single button.
- **Main actions have no icon.** The label is enough. Record is the one exception, because the red dot is the universal sign for recording.
- **Clear always has the bin**, with the `generic.clear` label. Its colour can suit where it sits: `secondary` beside other actions, or `text` in a toolbar or dialog footer.
- **Listen is always the ♪**, never a loudspeaker, with `generic.listen` as its `aria-label` when it shows no text. The loudspeaker belongs to the Melody guide toggle.
- **Buttons in a row share a shape.** A secondary button matches the buttons or controls beside it, so it's `rounded` next to a rounded main action or a pill-shaped audio player.

`colouredTextContrast.test.ts` guards the label contrast. The rest has no automated guard, so check a similar button in another program before adding one.

Why: [0005 — Button conventions](decisions/0005-button-conventions.md), [0018 — White label on green buttons](decisions/0018-white-label-on-green-buttons.md)

## Program Header

Every program page opens the same way, so a player always knows where they are and the pages feel like one app. Use [ProgramHeader.vue](../../src/components/generic/ProgramHeader.vue); don't hand-roll an `<h1>`.

- **Title: always.** It is the name on the program's card (`home.programs.<key>.name`), so a page can't call itself something else.
- **Subtitle: one short line saying what to do**, when the program has one. A program whose tabs each carry their own instruction line (Grace Kelly Challenge) shows the title alone.
- **Size and spacing are fixed by the component**: title `text-2xl font-semibold`, subtitle `text-sm` muted, 4px between them, both centred.
- **On an end screen the subtitle is hidden, not removed** (`isSubtitleHidden`). It keeps its space, so nothing below moves.

- **Where it goes:** a game puts it at the top of its Display, where it knows the game state. A tool has no end screen, so its route page in `src/pages/` renders it above the tool, title only.

Guarded by `ProgramHeader.vue.test.ts`.

Why: [0007 — One program header](decisions/0007-program-header.md)

## Stored Scores

A best score counts only for the exact settings it was sung with. **When a game's settings change and a stored score no longer fits, delete it.** Never migrate it, convert it or fill in a value the player didn't choose: a score sung without a difficulty level was not an "easy" score.

- **Each game lists the settings it saves** in `HIGH_SCORE_CONFIG_FIELDS` in [useHighScoreStore.ts](../../src/stores/useHighScoreStore.ts). On load, the store deletes every stored score whose settings are not exactly that list.
- **Adding, removing or renaming a saved setting?** Change the game's list in the same commit as its `recordScore` call. The old scores then go on the next load, with no clean-up code to write.
- **Removing an option value** (a game length, a song) leaves scores no one can beat any more. They follow the same rule: delete them, or don't show them.
- **A renamed game is the one exception.** Its scores still fit, so `LEGACY_GAME_KEYS` carries them over to the new key.

Guarded by `useHighScoreStore.test.ts`.

Why: [0008 — Drop stored scores that no longer fit](decisions/0008-drop-stored-scores-that-no-longer-fit.md)

## Toggle Icons

A toggle's icon says what it is, so a player who has learnt it in one program knows it in every other, and the help can list toggles by the icon on screen.

- **Every toggle is an entry in [programControls.ts](../../src/constants/programControls.ts).** `ToggleIconButton` takes its key (`control="beat"`) and reads the icon and label from there; there's no other way to build one.
- **One icon, one meaning.** No two toggles share an icon. A new toggle gets an icon nothing else uses.
- **The icon stays the same when the toggle is off.** The green border shows the state, so there are no slashed or "off" icons.
- **Every toggle is explained in its program's help**: list its key in that program's `controls` in [programHelp.ts](../../src/constants/programHelp.ts), and write `controls.<key>.description` in every locale.
- **A toggle that works differently in one program gets its own words there.** Add its key to that program's `ownControlText` and write `programHelp.<program>.controls.<key>` in every locale. SingFly's Snap does this: there the snapped pitch also drives collisions and the score.

Guarded by `programControls.test.ts`, `ToggleIconButton.vue.test.ts` and `programHelp.test.ts`.

Why: [0010 — One icon per toggle](decisions/0010-one-icon-per-toggle.md)

## Layout Stability

_What the singer didn't move stays put._ A toggle, a pick or a changed setting doesn't move the other controls or the lane. A singer finds a control by where it was; when the row shifts under the pointer, the next click lands on the wrong thing.

- **Size by the widest content possible, not the current content.** A label that changes with a pick reserves room for its widest option. Stack every option in one grid cell and hide the extras with `invisible` and `aria-hidden`, so the box is as wide as the longest one in the active language. [SongSelect.vue](../../src/components/sing-the-keys/SongSelect.vue) (titles) and [SongRangeSelect.vue](../../src/components/sing-the-keys/SongRangeSelect.vue) (note names) do this in their `#value` slots.
- **Something that comes and goes with a setting keeps its space.** Hide it with `visibility: hidden` (`invisible`) rather than `v-if` or `v-show`: it keeps its exact height, and it can't be focused or read out. Sing the Keys keeps the octave-shift row this way (`isOctaveShiftSpaceReserved` on [PianoDisplay.vue](../../src/components/piano/PianoDisplay.vue)).
- **One spot per control across states.** When a button changes role, it changes in place. Sing the Keys' ♪ spot holds the hit tally during a scored run, so the row keeps its width.
- **No widths copied from content.** A width measured from today's longest title breaks when a song or translation is added. A number may come from the layout (the screen, a container), never from the content.

**What this rule does not cover**

- **Things the singer opens on purpose** may push content down: the result panel, the tuning card, an open dropdown. The singer asked for them.
- **Phones**, where height matters more: a control that never shows on touch reserves nothing there.
- **A setting whose whole point is the size**, like a lane height that follows the window.

Not guarded by a test yet: happy-dom doesn't lay pages out, so a check needs the browser (measure a control's position before and after the toggle).

Why: [0011 — Layout stability](decisions/0011-layout-stability.md)
