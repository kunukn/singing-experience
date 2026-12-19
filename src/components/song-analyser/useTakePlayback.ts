import { useRafFn } from '@vueuse/core'

import { preferPlaybackAudioSession } from '@/utils/microphoneStream'

/* What most mics record at, so a recorded take decodes as it is */
const PLAYBACK_SAMPLE_RATE = 48000
/* Too short to hear as a fade, long enough that a stop or a jump doesn't
 * click: docs/research/audio-stop-clicks-2026-12-09.md */
const FADE_SECONDS = 0.015
/* Closing the context cuts what still sounds, so it waits for the fade */
const CLOSE_DELAY_MS = 40

type PlaybackSource = {
  blob: Blob
  /* A newer version of the sound is being made */
  isPending: boolean
  /* Where the file starts in the whole take, for a trimmed version */
  startMs: number
  /* Seconds of the take one second of the file plays, 0.5 for a version at
   * half speed; 1 when left out */
  speed?: number
}

type LoadedSound = {
  blob: Blob
  buffer: AudioBuffer
  startSeconds: number
  speed: number
}

type Voice = {
  node: AudioBufferSourceNode
  fade: GainNode
  /* Context time at which the sound's first sample would have played */
  zeroTime: number
}

/* Offline, so it needs no tap first. Keeps stereo, unlike decodeTake. */
async function decodeSound(blob: Blob): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(1, 1, PLAYBACK_SAMPLE_RATE)

  return context.decodeAudioData(await blob.arrayBuffer())
}

/*
 * Plays a take from memory, not through an <audio> element. The Sound volume
 * setting only reaches a take through Web Audio (iOS ignores an element's own
 * volume), and an element routed there plays out of order in Safari: after a
 * replay or a jump, the end of the take comes first, then its start
 * (docs/research/ios-audio-element-order-2026-12-16.md). A buffer source
 * starts at the exact sample asked for.
 *
 * A new version of the take carries on where the old one was. Play pressed
 * while a version is on its way waits for it, so the singer never starts on a
 * sound they have already changed.
 *
 * Every Play gets a new AudioContext. After a switch to another app that uses
 * sound, iOS can leave the old one dead for good: resume() never settles, or
 * the state says 'running' while the clock stands still
 * (https://bugs.webkit.org/show_bug.cgi?id=281566 and 276016).
 */
export function useTakePlayback(source: () => PlaybackSource) {
  /* What the singer asked for; the sound may still be on its way */
  const isPlaying = ref(false)
  const isSounding = ref(false)
  const positionSeconds = ref(0)
  const sound = shallowRef<LoadedSound | null>(null)
  const failedBlob = shallowRef<Blob | null>(null)

  const isReady = computed(() => {
    const { blob, isPending } = source()

    return !isPending && sound.value?.blob === blob
  })
  const hasFailed = computed(() => failedBlob.value === source().blob)
  const isWaiting = computed(
    () => isPlaying.value && !isSounding.value && !isReady.value,
  )
  /* Kept from the version before until the new one is read */
  const durationSeconds = computed(() => sound.value?.buffer.duration ?? null)

  let context: AudioContext | null = null
  let volume: ReturnType<typeof createPlaybackVolumeNode> | null = null
  let voice: Voice | null = null

  function readPosition() {
    if (!voice || !context || !sound.value) return positionSeconds.value

    return Math.min(
      sound.value.buffer.duration,
      Math.max(0, context.currentTime - voice.zeroTime),
    )
  }

  const positionLoop = useRafFn(
    () => {
      positionSeconds.value = readPosition()
    },
    { immediate: false },
  )

  function silence() {
    if (!voice || !context) return

    const { node, fade } = voice
    const now = context.currentTime
    voice = null
    isSounding.value = false
    positionLoop.pause()
    fade.gain.cancelScheduledValues(now)
    fade.gain.setValueAtTime(fade.gain.value, now)
    fade.gain.linearRampToValueAtTime(0, now + FADE_SECONDS)
    node.stop(now + FADE_SECONDS)
  }

  /* Also fires for a sound stopped or replaced, once it has faded out */
  function handleEnded(node: AudioBufferSourceNode, fade: GainNode) {
    fade.disconnect()
    if (voice?.node !== node) return

    voice = null
    isSounding.value = false
    isPlaying.value = false
    positionLoop.pause()
    positionSeconds.value = 0
  }

  function soundFrom(startSeconds: number) {
    if (!context || !volume || !sound.value) return

    silence()
    const now = context.currentTime
    const node = context.createBufferSource()
    const fade = context.createGain()
    node.buffer = sound.value.buffer
    fade.gain.setValueAtTime(0, now)
    fade.gain.linearRampToValueAtTime(1, now + FADE_SECONDS)
    node.connect(fade).connect(volume.input)
    node.addEventListener('ended', () => handleEnded(node, fade))
    node.start(0, startSeconds)
    voice = { node, fade, zeroTime: now - startSeconds }
    positionSeconds.value = startSeconds
    isSounding.value = true
    positionLoop.resume()
  }

  function startWhenReady() {
    if (!isPlaying.value || isSounding.value || !isReady.value) return
    if (context?.state !== 'running') return

    soundFrom(positionSeconds.value)
  }

  function closeContext() {
    silence()
    volume?.stop()
    volume = null
    const closing = context
    context = null
    if (closing) {
      setTimeout(() => void closing.close().catch(() => {}), CLOSE_DELAY_MS)
    }
  }

  /* Call from a tap or key press: a context only starts in one */
  function play() {
    if (hasFailed.value) return

    positionSeconds.value = readPosition()
    closeContext()
    isPlaying.value = true
    preferPlaybackAudioSession()
    const newContext = new AudioContext()
    context = newContext
    volume = createPlaybackVolumeNode(newContext)
    /* A call or a locked phone stops the context: show it as paused. One
     * already replaced reports its closing here too, which changes nothing. */
    newContext.addEventListener('statechange', () => {
      if (context !== newContext) return
      if (newContext.state !== 'running' && voice) pause()
    })
    newContext.resume().then(startWhenReady, () => {
      if (context === newContext) isPlaying.value = false
    })
  }

  function pause() {
    positionSeconds.value = readPosition()
    isPlaying.value = false
    silence()
  }

  function seekTo(seconds: number) {
    const end = durationSeconds.value ?? Infinity
    const target = Math.min(end, Math.max(0, seconds))
    positionSeconds.value = target
    if (voice) soundFrom(target)
  }

  /* The same moment of the take in the new version, at its own speed; its
   * start, if that moment has been trimmed away */
  function carryOver(next: LoadedSound) {
    const previous = sound.value
    const takeSeconds =
      (previous?.startSeconds ?? 0) + readPosition() * (previous?.speed ?? 1)
    const position = (takeSeconds - next.startSeconds) / next.speed
    const isInside = position >= 0 && position < next.buffer.duration
    const target = isInside ? position : 0
    sound.value = next
    if (voice) soundFrom(target)
    else positionSeconds.value = target
  }

  async function load(blob: Blob, startMs: number, speed: number) {
    if (sound.value?.blob === blob) return

    try {
      const buffer = await decodeSound(blob)
      /* A newer version arrived while this one was read */
      if (source().blob !== blob) return

      carryOver({ blob, buffer, startSeconds: startMs / 1000, speed })
    } catch {
      if (source().blob !== blob) return

      failedBlob.value = blob
      pause()
    }
  }

  watch(
    () => source().blob,
    (blob) => {
      const { startMs, speed = 1 } = source()
      void load(blob, startMs, speed)
    },
    { immediate: true },
  )
  watch(isReady, startWhenReady)

  onScopeDispose(closeContext)

  return {
    isPlaying: readonly(isPlaying),
    isWaiting,
    hasFailed,
    positionSeconds: readonly(positionSeconds),
    durationSeconds,
    play,
    pause,
    seekTo,
  }
}
