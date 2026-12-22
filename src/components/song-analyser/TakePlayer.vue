<script setup lang="ts">
import { useMediaQuery, useObjectUrl } from '@vueuse/core'
import type { MenuItem } from 'primevue/menuitem'

import { PHONE_MEDIA_QUERY } from '@/constants/breakpoints'
import {
  compressTake,
  estimateSmallFileBytes,
  SMALL_FILE_MIME_TYPE,
} from './compressTake'
import { formatClock, formatFileSize, takeFileName } from './recorderFormat'
import { useTakePlayback } from './useTakePlayback'

/* The finest the slider moves, for a short take */
const MIN_SEEK_STEP_SECONDS = 0.1

type Props = {
  blob: Blob
  mimeType: string
  recordedAt: Date
  /* Added to the download names, for a version of the take. */
  fileNameSuffix?: string
  /* A new version of the take is being made: Play waits for it. */
  isPending?: boolean
  /* Where the file starts in the whole take, for a trimmed version. */
  startMs?: number
  /* Seconds of the take one second of the file plays, for a version at
   * another speed: 0.5 is half speed. */
  speed?: number
  /*
   * Where the downloads go instead of beside the player, so a page can pin
   * the player alone. A Teleport, not a second component: the downloads
   * need the player's state, its duration for the small-file estimate.
   */
  downloadsTarget?: HTMLElement | null
}

const props = withDefaults(defineProps<Props>(), { startMs: 0, speed: 1 })

const emit = defineEmits<{
  playheadChange: [playheadMs: number]
}>()

const { t, locale } = useI18n()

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

/* On a phone the two downloads wrap to a row of their own, for something
 * rarely used: one Download that asks which file instead. */
const isPhone = useMediaQuery(PHONE_MEDIA_QUERY)
const downloadMenu = useTemplateRef('downloadMenu')

const {
  isPlaying,
  isWaiting,
  hasFailed,
  positionSeconds,
  durationSeconds,
  play,
  pause,
  seekTo: seekToSeconds,
} = useTakePlayback(() => ({
  blob: props.blob,
  isPending: props.isPending,
  startMs: props.startMs,
  speed: props.speed,
}))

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

const downloadMenuItems = computed<MenuItem[]>(() => [
  {
    label: downloadLabel.value,
    command: () => {
      if (audioUrl.value) saveFile(audioUrl.value, fileName.value)
    },
  },
  {
    label: smallFileLabel.value,
    visible: canMakeSmallFile.value,
    command: downloadSmallFile,
  },
])

watch(
  () => props.blob,
  () => {
    smallFile.value = null
    hasSmallFileFailed.value = false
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

watch(positionSeconds, (seconds) => emit('playheadChange', seconds * 1000))

/* Where the slider's handle is held, null when nothing drags it: the sound
 * jumps once, on release, not at every step along the way. */
const heldSeconds = ref<number | null>(null)
let isHoldingSlider = false

const shownSeconds = computed(() => heldSeconds.value ?? positionSeconds.value)
/* A hundredth of the take, in tenths of a second */
const seekStep = computed(() =>
  Math.max(
    MIN_SEEK_STEP_SECONDS,
    Math.round((durationSeconds.value ?? 0) / 10) / 10,
  ),
)
const timeLabel = computed(() =>
  t('songAnalyser.recordingTime', {
    elapsed: formatClock(shownSeconds.value * 1000),
    max: formatClock((durationSeconds.value ?? 0) * 1000),
  }),
)
const seekSliderPt = computed(() => ({
  handle: { 'aria-valuetext': timeLabel.value },
}))
const playIcon = computed(() => {
  if (isWaiting.value) return 'pi pi-spinner pi-spin'

  return isPlaying.value ? 'pi pi-pause' : 'pi pi-play'
})
/* The triangle's weight sits left of its box: 1px right looks centred.
 * Physical, not logical: the icon points right in RTL too. */
const playIconClass = computed(() =>
  playIcon.value === 'pi pi-play' ? 'translate-x-px' : undefined,
)

/* A drag holds the place until release; a click or a key jumps at once */
function handleSlide(seconds: number) {
  if (isHoldingSlider) heldSeconds.value = seconds
  else seekToSeconds(seconds)
}

function holdSlider() {
  isHoldingSlider = true
}

function releaseSlider() {
  isHoldingSlider = false
  if (heldSeconds.value === null) return

  seekToSeconds(heldSeconds.value)
  heldSeconds.value = null
}

/* At the start and still, it would only do what Play does */
const canPlayFromStart = computed(
  () => isPlaying.value || positionSeconds.value > 0,
)

/* One tap, not a jump then Play: play() must run inside the tap */
function playFromStart() {
  seekToSeconds(0)
  play()
}

function seekTo(playheadMs: number) {
  seekToSeconds(playheadMs / 1000)
}

defineExpose({ seekTo, pause })
</script>

<template>
  <div class="flex flex-wrap items-center gap-3" data-testid="take-player">
    <div
      class="flex min-w-0 flex-1 basis-64 items-center gap-4 rounded-full border border-(--p-content-border-color) py-1 ps-1 pe-4"
    >
      <!-- Not PrimeVue's loading: that disables the button, and a tap while
           the sound is on its way should still take the first one back -->
      <PrimeButton
        :icon="playIcon"
        :iconClass="playIconClass"
        :aria-label="t(isPlaying ? 'generic.pause' : 'generic.play')"
        :aria-busy="isWaiting"
        :disabled="hasFailed"
        size="small"
        severity="success"
        rounded
        data-testid="take-play"
        :data-playing="isPlaying"
        :data-waiting="isWaiting"
        @click="isPlaying ? pause() : play()"
      />
      <PrimeButton
        icon="pi pi-replay"
        :aria-label="t('songAnalyser.playFromStart')"
        :disabled="hasFailed || !canPlayFromStart"
        size="small"
        severity="secondary"
        text
        rounded
        class="-ms-2"
        data-testid="take-play-from-start"
        @click="playFromStart"
      />
      <div
        class="min-w-0 flex-1"
        @pointerdown="holdSlider"
        @pointerup="releaseSlider"
        @pointercancel="releaseSlider"
        @lostpointercapture="releaseSlider"
      >
        <SteppedSlider
          :modelValue="shownSeconds"
          :min="0"
          :max="durationSeconds ?? 1"
          :step="seekStep"
          :disabled="durationSeconds === null"
          :ariaLabel="t('songAnalyser.playbackPosition')"
          :pt="seekSliderPt"
          data-testid="take-position"
          @update:modelValue="handleSlide"
        />
      </div>
      <span
        class="text-sm whitespace-nowrap text-(--p-text-muted-color) tabular-nums"
        data-testid="take-time"
      >
        {{ timeLabel }}
      </span>
    </div>
    <p
      v-if="hasFailed"
      role="alert"
      class="basis-full text-sm text-(--app-red-text)"
      data-testid="take-play-error"
    >
      {{ t('songAnalyser.analysis.failed') }}
    </p>
    <Teleport :to="downloadsTarget" :disabled="!downloadsTarget">
      <!-- One wrap unit: the two downloads move to the next line together,
        and on a narrow screen the second drops below whole instead of its
        label breaking over two lines -->
      <div
        class="flex flex-wrap items-center gap-3 whitespace-nowrap"
        data-testid="take-downloads"
      >
        <template v-if="isPhone">
          <!-- The menu closes on a pick, so the small file's wait shows here -->
          <PrimeButton
            :label="t('songAnalyser.download')"
            icon="pi pi-download"
            size="small"
            severity="secondary"
            rounded
            :loading="isMakingSmallFile"
            aria-haspopup="menu"
            data-testid="take-download-menu-button"
            @click="downloadMenu?.toggle($event)"
          />
          <PrimeMenu
            ref="downloadMenu"
            :model="downloadMenuItems"
            popup
            data-testid="take-download-menu"
          />
        </template>
        <template v-else>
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
        </template>
      </div>
      <p
        v-if="hasSmallFileFailed"
        role="alert"
        class="basis-full text-sm text-(--app-red-text)"
        data-testid="take-download-small-error"
      >
        {{ t('songAnalyser.smallFileFailed') }}
      </p>
    </Teleport>
  </div>
</template>
