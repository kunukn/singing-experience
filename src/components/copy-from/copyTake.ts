import { decodeTake } from '@/components/song-analyser/decodeTake'
import {
  MAX_RECORDING_MS,
  type Take,
} from '@/components/song-analyser/useVoiceRecorder'
import { encodeWav, readBitDepth } from '@/components/song-analyser/wavEncoder'
import { trimSamples } from '@/components/voice-effects/trim'
import type { TrimWindow } from '@/components/voice-effects/voiceEffects'

/* The programs that keep recordings as sound */
export type CopyProgram = 'voiceEffects' | 'choirMaker' | 'songAnalyser'

export type CopiedTake = {
  take: Take
  /* null keeps the whole take */
  trim: TrimWindow | null
}

export type CopyErrorKey = 'copyFrom.tooLong' | 'copyFrom.failed'

/* What a program can hold */
type CopyTarget = {
  /* The longest sound. Infinity where every other program's takes fit. */
  maxMs: number
  /* Plays the first channel only, so a stereo file would lose a side */
  needsMono: boolean
  /* Has trim handles, so a trimmed take can come whole and open back out */
  keepsTrim: boolean
}

export const COPY_TARGETS: Readonly<Record<CopyProgram, CopyTarget>> = {
  voiceEffects: { maxMs: Infinity, needsMono: false, keepsTrim: true },
  choirMaker: { maxMs: MAX_RECORDING_MS, needsMono: true, keepsTrim: true },
  songAnalyser: { maxMs: Infinity, needsMono: false, keepsTrim: false },
}

/* What most mics record at */
const COPY_SAMPLE_RATE = 48000
/* A recording stopped by the limit can come out a few samples over it once
 * decoded at another rate */
const LENGTH_TOLERANCE_MS = 20

export function isLongerThan(lengthMs: number, maxMs: number) {
  return lengthMs > maxMs + LENGTH_TOLERANCE_MS
}

/* The recorder only makes mono WAV within the limit, so nothing has to be
 * checked. Takes from before it did are WebM or MP4. */
function isOwnRecording({ source, mimeType }: Take) {
  return source === 'recorded' && mimeType.startsWith('audio/wav')
}

/*
 * A take from one program, made to fit another: the voice as recorded, without
 * the effects, key or speed it was given there. The file itself is reused
 * where the program can hold it as it is.
 */
export async function copyTake(
  { take, trim }: CopiedTake,
  { maxMs, needsMono, keepsTrim }: CopyTarget,
): Promise<CopiedTake | { errorKey: CopyErrorKey }> {
  const copy: Take = {
    ...take,
    /* Players and saved trims tell takes apart by this, so a copy needs its
     * own */
    recordedAt: new Date(),
    /* How the first one ended says nothing about the copy */
    stopReason: 'user',
  }
  const canHoldTrim = trim === null || keepsTrim
  if (canHoldTrim && (!needsMono || isOwnRecording(take))) {
    return { take: copy, trim }
  }

  try {
    const whole = await decodeTake(take.blob, COPY_SAMPLE_RATE)
    const lengthMs = ({ samples, sampleRate }: typeof whole) =>
      (samples.length / sampleRate) * 1000
    const isCut =
      trim !== null && (!keepsTrim || isLongerThan(lengthMs(whole), maxMs))
    const kept = isCut ? trimSamples(whole, trim) : whole
    if (isLongerThan(lengthMs(kept), maxMs)) {
      return { errorKey: 'copyFrom.tooLong' }
    }

    const blob = encodeWav(
      kept.samples,
      kept.sampleRate,
      await readBitDepth(take.blob, take.mimeType),
    )

    return {
      take: { ...copy, blob, mimeType: blob.type },
      trim: isCut ? null : trim,
    }
  } catch {
    return { errorKey: 'copyFrom.failed' }
  }
}
