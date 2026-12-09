# 0010 — One icon per toggle

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The help popover gained a "What the buttons do" section that lists each toggle by its icon. Listing them side by side showed that icons had been picked one program at a time:

- **One icon, several meanings.** The eye stood for Key hints, Show note target, Voice types and Bar highlight, and the piano showed two eyes next to each other. The hashtag meant both sharps and flats and Song Analyser's live notes.
- **One meaning, several icons.** The button that plays a note or tune was a ♪ in six programs and a loudspeaker in Tuner, Ukulele and Circle of Fifths, where the loudspeaker also meant the Melody guide toggle.
- **Two ways to show "off".** Most toggles kept their icon and showed their state with the green border; five swapped to a second icon (eye-slash, volume-off, lock-open) as well. The help can show only one icon, so those toggles looked different there whenever they were off.
- Icons were written into about 20 call sites and 8 thin wrapper components, so nothing stopped the next one from drifting.

## Decision

Every toggle is an entry in `programControls.ts`, and `ToggleIconButton` takes only its key. The icon names the toggle and stays the same when it is off; the border shows the state. No two toggles share an icon. The button that plays something to listen to is always the ♪ (`NoteIcon`), labelled `generic.listen` for screen readers.

## Alternatives considered

- **Keep the off-state icons** (eye-slash and the rest). They are a familiar pattern, but they mean the help shows a different icon from the button half the time, and the border already shows the state for every other toggle.
- **Allow shared icons for related ideas**, such as the eye for anything that shows something. It saves inventing icons, but "shows something" describes nearly every toggle, so the icon stops telling them apart.
- **A separate `ProgramControlToggle` next to `ToggleIconButton`.** It would leave a way to build a toggle outside the list, which the unique-icon test couldn't see.
- **Loudspeaker for "play".** It's the more common web icon, but the ♪ was already in most programs and frees the loudspeaker for the Melody guide.

## Consequences

Adding a toggle means adding an entry to the list, a `controls.<key>.description` in every locale and the key in the program's help, and picking an icon nothing else uses. Returning users see new icons for Show note target, Voice types, Bar highlight and Live notes, and no slashed icons. PrimeIcons has no magnet or keyboard icon, so Snap stays the bullseye and Key hints keeps the eye. Guarded by `programControls.test.ts` (unique icons), `ToggleIconButton.vue.test.ts` (same icon on and off) and `programHelp.test.ts` (every toggle explained, in every locale).
