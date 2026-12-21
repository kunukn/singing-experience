import type { NoteInfo } from '@/utils/noteUtils'

/* What every detector shares, whether it hears the mic or a simulated voice */
export type DetectionControls = {
  isListening: Readonly<Ref<boolean>>
  error: Readonly<Ref<string | null>>
  /*
   * Whether it is listening now. A refused mic doesn't throw: `error` is set
   * and this is false, as it is when stop() or a newer start() came while the
   * mic was opening: the newer one goes ahead. So a round only begins after
   * `if (!(await start())) return`.
   */
  start: () => boolean | Promise<boolean>
  stop: () => void
}

/* A detector that hears one voice: usePitchDetection, or a stand-in for it on
 * the test pages and in tests */
export type PitchDetection = DetectionControls & {
  frequency: Readonly<Ref<number | null>>
  noteInfo: Readonly<Ref<NoteInfo | null>>
  clarity: Readonly<Ref<number>>
  isClean: Readonly<Ref<boolean>>
  /* How loud the voice is, RMS 0–1. Optional: a stand-in can leave it out. */
  level?: Readonly<Ref<number>>
}
