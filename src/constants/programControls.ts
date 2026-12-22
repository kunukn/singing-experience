import type { ToggleLabelFrom } from '@/components/generic/toggleIconButton'

/*
 * Every toggle in the app. ToggleIconButton takes one of these keys and reads
 * its icon and label here, and a program's help reads the same entry, so the
 * help always shows the button as it looks on screen. What each one does is
 * `controls.<key>.description`.
 *
 * The icon names the toggle and stays the same when it's off: the button's
 * border shows the state. One icon, one meaning (see "Toggle Icons" in
 * docs/product/design-rules.md, guarded by programControls.test.ts).
 */
export type ProgramControlKey =
  | 'seeMyVoice'
  | 'duet'
  | 'keyHints'
  | 'voiceTypes'
  | 'noteLog'
  | 'sameTones'
  | 'accidentals'
  | 'showNoteTarget'
  | 'snap'
  | 'lines'
  | 'beat'
  | 'sparkles'
  | 'melodyGuide'
  | 'barHighlight'
  | 'liveNotes'
  | 'focusLock'
  | 'autotune'
  | 'cartoon'
  | 'hearTracks'

export type ProgramControl = {
  icon: string
  labelKey: string
  /* Where the toggle shows its text, if the same everywhere it appears */
  labelFrom?: ToggleLabelFrom
}

export const programControls = {
  seeMyVoice: {
    icon: 'pi pi-microphone',
    labelKey: 'generic.previewSoundLabel',
  },
  duet: { icon: 'pi pi-users', labelKey: 'generic.duetPreviewLabel' },
  keyHints: { icon: 'pi pi-eye', labelKey: 'generic.keyboardHintsLabel' },
  /*
   * Icon-only everywhere: both rows that carry it have already spent their
   * width. The pitch detector's is 736px at max-w-3xl with two labelled
   * toggles and a Start button, and the piano's wraps to three rows below
   * 2xl, so a third label pushes something onto its own line. The label
   * reuses the voice-range select's group heading: the same concept, already
   * translated.
   */
  voiceTypes: {
    icon: 'pi pi-tags',
    labelKey: 'voiceRanges.groups.voiceTypes',
    labelFrom: 'never',
  },
  noteLog: {
    icon: 'pi pi-list',
    labelKey: 'generic.noteLogLabel',
    labelFrom: 'never',
  },
  sameTones: { icon: 'pi pi-clone', labelKey: 'generic.sameTonesLabel' },
  accidentals: { icon: 'pi pi-hashtag', labelKey: 'notes.accidentals' },
  showNoteTarget: { icon: 'pi pi-flag', labelKey: 'generic.showNoteTarget' },
  snap: { icon: 'pi pi-bullseye', labelKey: 'generic.pitchSnap' },
  lines: { icon: 'pi pi-bars', labelKey: 'generic.lines' },
  beat: { icon: 'pi pi-stopwatch', labelKey: 'generic.beat' },
  sparkles: { icon: 'pi pi-sparkles', labelKey: 'generic.sparkles' },
  melodyGuide: { icon: 'pi pi-volume-up', labelKey: 'generic.melodyGuide' },
  barHighlight: { icon: 'pi pi-table', labelKey: 'graceKelly.barHighlight' },
  liveNotes: { icon: 'pi pi-wave-pulse', labelKey: 'songAnalyser.liveNotes' },
  focusLock: { icon: 'pi pi-lock', labelKey: 'pitchDetector.focus.lock' },
  autotune: { icon: 'pi pi-sliders-v', labelKey: 'voiceEffects.autotune' },
  cartoon: { icon: 'pi pi-face-smile', labelKey: 'voiceEffects.cartoon' },
  hearTracks: { icon: 'pi pi-headphones', labelKey: 'voiceLayers.hearTracks' },
} as const satisfies Record<ProgramControlKey, ProgramControl>
