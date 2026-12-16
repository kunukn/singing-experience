<script setup lang="ts">
import { useObjectUrl, useRafFn } from '@vueuse/core'
import { preferPlaybackAudioSession } from '@/utils/microphoneStream'

import {
  compressTake,
  estimateSmallFileBytes,
  SMALL_FILE_MIME_TYPE,
} from './compressTake'
import { formatFileSize, takeFileName } from './recorderFormat'

/* Past any real recording, so the browser has to work out where the end is. */
const SEEK_PAST_END_SECONDS = 1e101

type Props = {
  blob: Blob
  mimeType: string
  recordedAt: Date
  /* Added to the download names, for a version of the take. */
  fileNameSuffix?: string
  /*
   * Where the downloads go instead of beside the player, so a page can pin
   * the player alone. A Teleport, not a second component: the downloads
   * need the player's state, its duration for the small-file estimate.
   */
  downloadsTarget?: HTMLElement | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  playheadChange: [playheadMs: number]
}>()

const { t, locale } = useI18n()

const audioElement = useTemplateRef<HTMLAudioElement>('audioElement')
const audioUrl = useObjectUrl(() => props.blob)
const fileName = computed(() =>
  takeFileName(props.mimeType, props.recordedAt, props.fileNameSuffix),
)

/* Takes from the older MediaRecorder version are already compressed. */
const canMakeSmallFile = computed(() => props.mimeType.startsWith('audio/wav'))
const smallFile = shallowRef<Blob | null>(null)
const smallFileUrl = useObjectUrl(smallFile)
const isMakingSmallFile = ref(false)
const hasSmallFileFailed = ref(false)
/* Known once the browser has read the file, for the small-file estimate. */
const durationSeconds = ref<number | null>(null)

const downloadLabel = computed(() =>
  t('songAnalyser.downloadWithSize', {
    size: formatFileSize(props.blob.size, locale.value),
  }),
)

/* An estimate until the file is made, then its real size. */
const smallFileLabel = computed(() => {
  if (smallFile.value) {
    return t('songAnalyser.smallFileWithSize', {
      size: formatFileSize(smallFile.value.size, locale.value),
    })
  }
  if (durationSeconds.value !== null) {
    return t('songAnalyser.smallFileEstimate', {
      size: formatFileSize(
        estimateSmallFileBytes(durationSeconds.value),
        locale.value,
      ),
    })
  }

  return t('songAnalyser.smallFile')
})

watch(
  () => props.blob,
  () => {
    smallFile.value = null
    hasSmallFileFailed.value = false
    durationSeconds.value = null
  },
)

function saveFile(url: string, name: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
}

/* Encoded on first tap, then reused for this take. */
async function downloadSmallFile() {
  if (isMakingSmallFile.value) return

  hasSmallFileFailed.value = false
  if (!smallFile.value) {
    const sourceBlob = props.blob
    isMakingSmallFile.value = true
    try {
      const compressed = await compressTake(sourceBlob)
      /* A new take arrived while this one was encoding. */
      if (sourceBlob !== props.blob) return

      smallFile.value = compressed
    } catch {
      hasSmallFileFailed.value = true

      return
    } finally {
      isMakingSmallFile.value = false
    }

    await nextTick()
  }

  if (smallFileUrl.value) {
    saveFile(
      smallFileUrl.value,
      takeFileName(
        SMALL_FILE_MIME_TYPE,
        props.recordedAt,
        props.fileNameSuffix,
      ),
    )
  }
}

let isFindingDuration = false

/*
 * MediaRecorder WebM files carry no duration header, so Chromium reports
 * Infinity and the native scrubber can't seek. Seeking past the end makes the
 * browser scan the file and report the real length, then we rewind.
 */
function handleLoadedMetadata() {
  const audio = audioElement.value
  if (!audio || Number.isFinite(audio.duration)) return

  isFindingDuration = true
  audio.currentTime = SEEK_PAST_END_SECONDS
}

function handleDurationChange() {
  const audio = audioElement.value
  if (!audio || !Number.isFinite(audio.duration)) return

  durationSeconds.value = audio.duration
  if (!isFindingDuration) return

  isFindingDuration = false
  audio.currentTime = 0
}

function emitPlayhead() {
  const audio = audioElement.value
  if (audio && !isFindingDuration) {
    emit('playheadChange', audio.currentTime * 1000)
  }
}

/* timeupdate only fires about 4 times a second: too coarse for a playhead. */
const playheadLoop = useRafFn(emitPlayhead, { immediate: false })

/*
 * The take plays through Web Audio so the Sound volume setting reaches it: iOS
 * ignores an <audio> element's own volume. The element joins the graph only
 * once its context runs. Joined to a suspended one it would play silently, and
 * a context only starts in a tap or key press, so the player's own events wake
 * it (pointerdown counts for a mouse, pointerup for touch). Until then, or
 * where Web Audio is missing, the element plays at full volume as before.
 */
let takeContext: AudioContext | null = null
let stopFollowingVolume: (() => void) | null = null

function routeThroughPlaybackVolume() {
  const audio = audioElement.value
  if (stopFollowingVolume || !audio || takeContext?.state !== 'running') return

  const volume = createPlaybackVolumeNode(takeContext)
  takeContext.createMediaElementSource(audio).connect(volume.input)
  stopFollowingVolume = volume.stop
}

function wakeTakeAudio() {
  if (typeof AudioContext === 'undefined') return

  takeContext ??= new AudioContext()
  if (takeContext.state === 'running') {
    routeThroughPlaybackVolume()

    return
  }
  /* Also after the route exists: iOS suspends the context after a call, and
   * a routed take would then play silently. */
  takeContext.resume().then(routeThroughPlaybackVolume, () => {})
}

function handlePlay() {
  preferPlaybackAudioSession()
  wakeTakeAudio()
  playheadLoop.resume()
}

onBeforeUnmount(() => {
  stopFollowingVolume?.()
  void takeContext?.close()
})

function seekTo(playheadMs: number) {
  const audio = audioElement.value
  if (!audio) return

  audio.currentTime = playheadMs / 1000
  emitPlayhead()
}

function pause() {
  audioElement.value?.pause()
}

defineExpose({ seekTo, pause })
</script>

<template>
  <div class="flex flex-wrap items-center gap-3" data-testid="take-player">
    <audio
      ref="audioElement"
      :src="audioUrl"
      controls
      preload="metadata"
      class="min-w-0 flex-1 basis-64"
      @loadedmetadata="handleLoadedMetadata"
      @durationchange="handleDurationChange"
      @pointerdown="wakeTakeAudio"
      @pointerup="wakeTakeAudio"
      @keydown="wakeTakeAudio"
      @play="handlePlay"
      @pause="playheadLoop.pause()"
      @ended="playheadLoop.pause()"
      @seeked="emitPlayhead"
    />
    <Teleport :to="downloadsTarget" :disabled="!downloadsTarget">
      <!-- One wrap unit: the two downloads move to the next line together,
        and on a narrow screen the second drops below whole instead of its
        label breaking over two lines -->
      <div
        class="flex flex-wrap items-center gap-3 whitespace-nowrap"
        data-testid="take-downloads"
      >
        <PrimeButton
          as="a"
          :href="audioUrl"
          :download="fileName"
          :label="downloadLabel"
          icon="pi pi-download"
          size="small"
          severity="secondary"
          rounded
          data-testid="take-download"
        />
        <PrimeButton
          v-if="canMakeSmallFile"
          :label="smallFileLabel"
          icon="pi pi-download"
          size="small"
          severity="secondary"
          rounded
          :loading="isMakingSmallFile"
          data-testid="take-download-small"
          @click="downloadSmallFile"
        />
      </div>
      <p
        v-if="hasSmallFileFailed"
        role="alert"
        class="basis-full text-sm text-(--p-red-400)"
        data-testid="take-download-small-error"
      >
        {{ t('songAnalyser.smallFileFailed') }}
      </p>
    </Teleport>
  </div>
</template>
