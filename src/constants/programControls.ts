/*
 * Toggles a program's help explains. The toggle and its help entry both read
 * their icon and label here, so the help always shows the button as it looks
 * on screen. What each one does is `controls.<key>.description`.
 */
export type ProgramControlKey =
  | 'seeMyVoice'
  | 'lines'
  | 'beat'
  | 'snap'
  | 'sparkles'
  | 'keyHints'

export type ProgramControl = {
  icon: string
  /* Only for a toggle whose off state draws a different icon */
  iconOff?: string
  labelKey: string
}

export const programControls = {
  seeMyVoice: {
    icon: 'pi pi-microphone',
    labelKey: 'generic.previewSoundLabel',
  },
  lines: { icon: 'pi pi-bars', labelKey: 'generic.lines' },
  beat: { icon: 'pi pi-stopwatch', labelKey: 'generic.beat' },
  snap: { icon: 'pi pi-bullseye', labelKey: 'generic.pitchSnap' },
  sparkles: { icon: 'pi pi-sparkles', labelKey: 'generic.sparkles' },
  keyHints: {
    icon: 'pi pi-eye',
    iconOff: 'pi pi-eye-slash',
    labelKey: 'generic.keyboardHintsLabel',
  },
} as const satisfies Record<ProgramControlKey, ProgramControl>
