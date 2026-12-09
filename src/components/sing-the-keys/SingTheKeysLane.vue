<script setup lang="ts">
import type { AccidentalStyle } from '@/composables/accidentalStyle'
import {
  PIANO_LABEL_BAND_HEIGHT,
  pianoNoteBlockSpan,
  type PianoLayout,
} from '@/components/piano/pianoLayout'
import { buildPianoPreviewLine } from '@/components/piano/pianoPreview'
import { midiToNoteLabel } from '@/utils/noteUtils'
import {
  type BeatFlash,
  type BeatLine,
  type TimelineNote,
} from './singTheKeysTimeline'
import SingTheKeysHitBeam from './SingTheKeysHitBeam.vue'
import SingTheKeysHitGlow from './SingTheKeysHitGlow.vue'
import { useLaneScroll } from './useLaneScroll'

/*
 * The falling-note lane above the keyboard. Every block is laid out once, in
 * the coordinates of a strip that is lookaheadMs tall per lane height, and
 * the whole strip translates down as time passes — one transform per frame,
 * no per-note re-render. A block's bottom edge crosses the hit line (the lane
 * bottom, the top of the keys) exactly when its note starts.
 */
type Props = {
  notes: TimelineNote[]
  layout: PianoLayout
  laneHeight: number
  /* Ms a block takes to fall the lane's height. */
  lookaheadMs: number
  /* Ms since the first note started; negative during the lead-in. */
  elapsedMs: number
  activeNoteIndex: number | null
  correctNoteIndices: number[]
  /* Blocks the singer is on the pitch of right now, collected or not: the due
   * one and the next one coming. They show a lighter blue, so being on pitch
   * is confirmed before the point is. Defaults to none. */
  aimedNoteIndices?: number[]
  accidentalStyle: AccidentalStyle
  /* The singer's live pitch, drawn as a line up through the lane so they can
   * aim at the incoming block. Null while nothing clean is detected. */
  sungMidi: number | null
  sungFrequency: number | null
  /* Cents-colour the sung line, matching the key track's line below it —
   * idle only. During a run green must keep meaning "hit". */
  shouldColorByCents?: boolean
  /* False in a ♪ preview (the melody plays): passed blocks go neutral rather
   * than red, since nothing was being judged, and a block pops as its tone
   * starts rather than when collected. */
  isScored: boolean
  /* Ms a note can still be hit after it has passed the hit line — the scorer
   * runs this far behind the lane. A passed block waits it out before turning
   * red, so one hit in that tail never flashes red first. Defaults to 0. */
  scoreLagMs?: number
  /* The lane is parked on the song's ending after a natural finish: every note
   * has been sung, so an unhit one is missed even though it still sits above
   * the hit line. */
  isShowingEnding: boolean
  /* The ending glide has landed and the lane is at rest. */
  isEndingSettled: boolean
  /* Blocks sound their note when pressed. Off during a run: a moving block is
   * hard to hit, and its tone would reach the mic mid-song. */
  areBlocksPressable: boolean
  /* Pulse lines falling with the blocks; empty when beat lines are off. */
  beatLines: BeatLine[]
  /* Glow on the hit line as a beat line crosses it; null between beats and
   * while idle. */
  beatFlash: BeatFlash | null
  /* A run is under way: a block the lane has moved past was due and is judged.
   * Outside a run the lane is only being browsed, so nothing is. */
  isPlaying: boolean
  /* The singer is within scoring tolerance of the due note. Keeps the light of
   * a collected note on for as long as they hold it. */
  isOnPitch: boolean
  /* Light and sparks where a collected note meets the keys. Off, the lane
   * renders none of it: a hit only turns its block green. */
  isHitEffectsEnabled: boolean
  /* The singer can scroll through the song natively (touch, wheel, keys, plus
   * mouse drag) — while not playing, once any ending glide has landed. */
  isScrollable: boolean
  /* The furthest the lane scrolls: the view with the song's last note ending
   * at the lane's top. 0 when the whole song already fits. */
  scrollMaxMs: number
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /* A block was tapped: sound its note as if its key had been. */
  blockPress: [midi: number]
  /* Scroll the lane to this ms position, already clamped to the song. */
  scrollTo: [ms: number]
}>()

const { t } = useI18n()

type NoteStatus =
  | 'upcoming'
  | 'active'
  | 'aimed'
  | 'correct'
  | 'missed'
  | 'passed'

const pxPerMs = computed(() => props.laneHeight / props.lookaheadMs)

/* px — gap between consecutive blocks of the same pitch so repeated notes read
 * as separate hits rather than one long bar. */
const BLOCK_GAP_PX = 2

/* px — the shortest block that can stack a ✓ over its note name: a 12px mark
 * on a 14px label, plus the bottom padding. A shorter block shows its
 * collection by colour and pop alone, rather than a mark spilling out of it. */
const CHECK_MIN_BLOCK_HEIGHT_PX = 30

const correctSet = computed(() => new Set(props.correctNoteIndices))

function statusOf(note: TimelineNote): NoteStatus {
  if (correctSet.value.has(note.index)) return 'correct'
  if (props.aimedNoteIndices?.includes(note.index)) return 'aimed'
  if (note.index === props.activeNoteIndex) return 'active'
  /* The scoring tail only matters to a scorer: a ♪ preview's block greys out
   * as its tone stops, rather than flicking back to blue for the tail. */
  const tailMs = props.isScored ? (props.scoreLagMs ?? 0) : 0
  if (
    props.isShowingEnding ||
    (props.isPlaying &&
      note.startMs + note.durationMs + tailMs <= props.elapsedMs)
  )
    return props.isScored ? 'missed' : 'passed'

  return 'upcoming'
}

/* The due note while a run plays: its tone sounds in a ♪ preview, and it is
 * the one to sing in a scored run. A flag on top of the status rather than a
 * status of its own, so it stays on while the block turns light blue (aimed)
 * or green (collected). */
function isSounding(note: TimelineNote) {
  return props.isPlaying && note.index === props.activeNoteIndex
}

/* A collected block pops once, when the point is banked. In a ♪ preview
 * nothing is collected, so the pop marks each tone starting instead, and
 * repeated notes on one key read as separate. Never both in one mode: the
 * class stays on through sounding → collected, so a shared pop would not
 * restart and the collection pop would be lost. */
function isPopping(note: TimelineNote) {
  if (!props.isPlaying) return false

  return props.isScored ? statusOf(note) === 'correct' : isSounding(note)
}

/* Hues that stay apart whatever the theme's primary colour is (green in this
 * app, which made "upcoming" and "hit" look alike): blue until the note is
 * decided, then green (hit) or red (passed unsung). A due block keeps the blue
 * on purpose — a third colour there read as "wrong, then right" on every note,
 * when the singer has simply not locked on yet. The key wash and hit line show
 * what is due. Passed blocks in a ♪ preview go neutral: nothing was judged.
 *
 * The one colour before the verdict is a lighter blue, on a block the singer
 * is on the pitch of: lit up, never "wrong". It stays in the blue family on
 * purpose. A paler green there left collection as a mere change of shade;
 * with green held back for the point, collecting is a change of hue.
 *
 * The due block is marked by light rather than colour (see isSounding): an
 * inset white rim and a glow in the block's own colour, so "now" never reads
 * as a verdict. */
const STATUS_CLASS: Record<NoteStatus, string> = {
  upcoming: 'bg-(--p-blue-400) text-(--p-surface-0)',
  active: 'bg-(--p-blue-400) text-(--p-surface-0)',
  aimed: 'bg-(--p-blue-200) text-(--p-surface-900)',
  correct: 'bg-(--p-green-400) text-(--p-surface-900)',
  missed: 'bg-(--p-red-400) text-(--p-surface-0)',
  passed: 'bg-(--p-surface-400)/60 text-(--p-surface-0)',
}

const SOUNDING_RIM_CLASS = 'ring-2 ring-(--p-surface-0)/80 ring-inset'

/* Only the statuses a due block can have: it is never upcoming, and it is
 * judged missed or passed only once it is no longer due. */
const SOUNDING_GLOW_CLASS: Partial<Record<NoteStatus, string>> = {
  active: 'shadow-[0_0_16px_4px_var(--p-blue-400)]',
  aimed: 'shadow-[0_0_16px_4px_var(--p-blue-400)]',
  correct: 'shadow-[0_0_16px_4px_var(--p-green-400)]',
}

/* px — how far a block keeps falling past the hit line before it is clipped:
 * through the key track's label band, stopping where the keys begin so no
 * block ever covers a key. This is where a miss becomes visible: a note can be
 * hit right up to its end, so it only turns red once its whole block is
 * already below the line. */
const HIT_LINE_TAIL_PX = PIANO_LABEL_BAND_HEIGHT

/* Once the lane comes to rest on the ending, a block caught mid-tail would sit
 * in the label band for good; clip at the hit line instead. Not before: while
 * the lane still falls and glides back, the tail stays so no block is cut off
 * mid-move. */
const tailPx = computed(() => (props.isEndingSettled ? 0 : HIT_LINE_TAIL_PX))

const blocks = computed(() =>
  props.notes.map((note) => {
    /* Shared with the keyboard's target wash so block and key match. */
    const span = pianoNoteBlockSpan(props.layout, note.midi)
    const height = Math.max(
      BLOCK_GAP_PX,
      note.durationMs * pxPerMs.value - BLOCK_GAP_PX,
    )

    return {
      note,
      hasRoomForCheck: height >= CHECK_MIN_BLOCK_HEIGHT_PX,
      /* A block too short for the mark is barely taller than its label, so the
       * label sits in the middle rather than on the bottom edge. */
      isLabelCentered: height < CHECK_MIN_BLOCK_HEIGHT_PX,
      label: midiToNoteLabel(note.midi, {
        showOctave: false,
        preferFlats: props.accidentalStyle === 'flat',
      }).label,
      style: {
        insetInlineStart: `${span.leftPx}px`,
        /* Strip coordinates: y = 0 is the hit line at elapsedMs 0, so a note
         * that starts later sits higher up (negative top), and the strip is
         * translated down by elapsedMs × pxPerMs. */
        top: `${props.laneHeight - (note.startMs + note.durationMs) * pxPerMs.value}px`,
        width: `${span.widthPx}px`,
        height: `${height}px`,
      },
    }
  }),
)

/* The keyboard continued up into the lane, like a piano roll: a darker column
 * over every black key, at exactly its width, so a block reads straight down
 * to the key it lands on. Brightness only — every hue here already means
 * something about pitch. Static: outside the moving strip, never repainted. */
const blackKeyColumns = computed(() =>
  props.layout.blacks.map((key) => ({
    midi: key.midi,
    style: { insetInlineStart: `${key.leftPx}px`, width: `${key.widthPx}px` },
  })),
)

/* Share of the lane at the top where blocks fade in from the surface rather
 * than appearing at a hard edge — reads as looking ahead, into the distance.
 * The fade starts part-way (the /70 on its colour), so a block at the very top
 * is dimmed, never hidden. */
const TOP_FADE_FRACTION = 0.12

/* px — the lit band just above the hit line where a block is due: where the
 * singer's eye should rest. Lighter than the lane in both themes, like a
 * spotlight on the stage edge, and no hue, so it never reads as a verdict. */
const NOW_ZONE_HEIGHT_PX = 24

/* A pulse flashes softer than a bar start, so "1" still stands out. */
const PULSE_FLASH_OPACITY = 0.6

/* px — how far the beat glow rises above the hit line. */
const BEAT_FLASH_HEIGHT_PX = 12

const beatLineRows = computed(() =>
  props.beatLines.map((line) => ({
    line,
    top: `${props.laneHeight - line.ms * pxPerMs.value}px`,
  })),
)

const beatFlashOpacity = computed(() => {
  if (!props.beatFlash) return 0

  return props.beatFlash.isBarStart
    ? props.beatFlash.intensity
    : props.beatFlash.intensity * PULSE_FLASH_OPACITY
})

const stripStyle = computed(() => ({
  transform: `translateY(${props.elapsedMs * pxPerMs.value}px)`,
}))

/* The block that is lit from the hit line: the due note, once collected. Its
 * offset is what is left of the note above the line, since a block's top edge
 * reaches the hit line exactly when its note ends. */
const hitBeam = computed(() => {
  const noteIndex = props.activeNoteIndex
  if (!props.isHitEffectsEnabled || !props.isPlaying || noteIndex === null)
    return null

  if (!correctSet.value.has(noteIndex)) return null

  const note = props.notes.find((candidate) => candidate.index === noteIndex)
  if (!note) return null

  return {
    noteIndex,
    hitLineOffsetPx:
      (note.startMs + note.durationMs - props.elapsedMs) * pxPerMs.value,
  }
})

const laneRef = ref<HTMLElement | null>(null)
const scrollerRef = ref<HTMLElement | null>(null)

function clampScrollMs(ms: number) {
  return Math.min(props.scrollMaxMs, Math.max(0, ms))
}

/*
 * Native scrolling: while browsable, an invisible scroller covers the lane
 * and its scrollTop drives elapsedMs; the blocks still move by the strip
 * transform. The spacer puts the song's start at the bottom (scrollTop at its
 * max) and its end at the top, the way the song is laid out in the lane, so
 * scrolling up or dragging down moves ahead.
 */
const scrollSpacerHeightPx = computed(
  () => props.laneHeight + props.scrollMaxMs * pxPerMs.value,
)

function scrollTopFor(ms: number) {
  return (props.scrollMaxMs - ms) * pxPerMs.value
}

/* The position this lane last reported from its own scroll. An elapsedMs
 * matching it is our own echo and must not be written back: mid-fling that
 * write would land a frame late and stop the momentum. */
let lastScrolledMs: number | null = null

function handleScroll() {
  const element = scrollerRef.value
  if (!element) return

  /* Clamped: iOS's rubber band takes scrollTop past either end. */
  const ms = clampScrollMs(
    props.scrollMaxMs - element.scrollTop / pxPerMs.value,
  )
  lastScrolledMs = ms
  emit('scrollTo', ms)
}

/* Moves the scroller to match an elapsedMs set from outside — a settings
 * change, Stop, the ending settling — or a new song length or lane height,
 * and places it when it first appears. */
watch(
  [() => props.elapsedMs, () => props.scrollMaxMs, pxPerMs, scrollerRef],
  ([elapsedMs], [previousElapsedMs]) => {
    const element = scrollerRef.value
    if (!element) {
      lastScrolledMs = null

      return
    }

    const isOwnEcho =
      elapsedMs === lastScrolledMs && elapsedMs !== previousElapsedMs
    if (isOwnEcho) return

    element.scrollTop = scrollTopFor(elapsedMs)
  },
  { flush: 'post' },
)

/* A tap (no drag) on a block sounds it. On release rather than press, so a
 * drag that happens to start on a block scrolls without playing a note. While
 * browsable the scroller sits over the blocks, so the block is found under the
 * tap point rather than from the event target. */
function pressTappedBlock(event: PointerEvent) {
  if (!props.areBlocksPressable) return

  const block =
    (event.target as Element | null)?.closest('[data-midi]') ??
    document
      .elementsFromPoint(event.clientX, event.clientY)
      .find(
        (element) =>
          element.matches('[data-midi]') && laneRef.value?.contains(element),
      )
  if (!block) return

  emit('blockPress', Number(block.getAttribute('data-midi')))
}

useLaneScroll({
  target: laneRef,
  scroller: scrollerRef,
  onTap: pressTappedBlock,
})

/* Position bar on the lane's end edge. The song runs bottom to top in the
 * lane (later notes higher up), so the thumb starts at the bottom and climbs
 * to the top at the song's end. Its height is the share of the song on
 * screen. */
const scrollThumb = computed(() => {
  if (!props.isScrollable || props.scrollMaxMs <= 0) return null

  const heightPx =
    (props.laneHeight * props.lookaheadMs) /
    (props.scrollMaxMs + props.lookaheadMs)
  const progress = clampScrollMs(props.elapsedMs) / props.scrollMaxMs
  const topPx = (props.laneHeight - heightPx) * (1 - progress)

  return { heightPx, topPx, progress }
})

/* Reuses the keyboard's own line mapping so the lane's line and the key
 * track's line meet at the same x, edge pinning included. */
const sungLine = computed(() => {
  if (props.sungMidi === null) return null

  return buildPianoPreviewLine({
    previewMidi: Math.round(props.sungMidi),
    previewFrequency: props.sungFrequency,
    previewNoteLabel: '',
    layout: props.layout,
  })
})

const { colorForCents } = usePitchPreviewColor()

/* Same rule as PianoDisplay's line: an edge-pinned line stays orange. Alpha
 * matches the /50 class it overrides. */
const sungLineColorStyle = computed(() => {
  const line = sungLine.value
  if (!props.shouldColorByCents || !line) return null
  if (line.isOutOfRange || line.cents === null) return null

  return { borderColor: colorForCents(line.cents, 0.5) }
})
</script>

<template>
  <!-- Clipping box, TAIL px taller than the lane and pulled over the key track
       by the same amount with a negative margin. overflow-hidden keeps the
       blocks parked above and below from adding scrollable overflow to the
       piano's scroll box (a clip-path would clip the paint but the scroll box
       would still grow a scrollbar as the strip travels). The key track
       makes no stacking context, so its layers compete with this box
       directly: z-[11] sits above the keys (black keys are z-10) and below
       the pitch ticks (z-15), live-pitch line (z-20) and chip (z-30).
       pointer-events-none keeps anything under it clickable; the blocks and
       the scroller opt back in, and their events bubble here for
       useLaneScroll.
       LTR like the keyboard under it: pitch runs low→high left→right on a
       piano whatever the page direction. -->
  <div
    ref="laneRef"
    class="pointer-events-none relative z-[11] mx-auto overflow-hidden select-none"
    :style="{
      width: `${layout.totalWidth}px`,
      height: `${laneHeight + tailPx}px`,
      marginBottom: `-${tailPx}px`,
    }"
    dir="ltr"
    data-testid="sing-the-keys-lane"
    :data-scrollable="isScrollable"
  >
    <!-- The lane surface: only the part above the hit line is painted, so the
         tail stays see-through over the label band and keys. The key columns
         are drawn on it, so they stop at the hit line too. -->
    <div
      class="absolute inset-x-0 top-0 overflow-hidden rounded-t-md bg-(--p-surface-100) dark:bg-(--p-surface-900)"
      :style="{ height: `${laneHeight}px` }"
      aria-hidden="true"
    >
      <div
        v-for="column in blackKeyColumns"
        :key="column.midi"
        class="absolute inset-y-0 bg-(--p-surface-200)/70 dark:bg-(--p-surface-950)/60"
        :style="column.style"
        data-testid="sing-the-keys-key-column"
      />
    </div>

    <!-- Now zone (see NOW_ZONE_HEIGHT_PX): over the key columns, under the
         beat flash so each beat still glows through it. -->
    <div
      class="absolute inset-x-0 bg-linear-to-t from-(--p-surface-0)/60 to-transparent dark:from-(--p-surface-800)/60"
      :style="{
        top: `${laneHeight - NOW_ZONE_HEIGHT_PX}px`,
        height: `${NOW_ZONE_HEIGHT_PX}px`,
      }"
      aria-hidden="true"
      data-testid="sing-the-keys-now-zone"
    />

    <!-- Beat flash, rising off the hit line behind the blocks so the label of
         the note being sung stays readable, as each beat line crosses. -->
    <div
      class="absolute inset-x-0 bg-linear-to-t from-(--p-orange-400) to-transparent"
      :style="{
        top: `${laneHeight - BEAT_FLASH_HEIGHT_PX}px`,
        height: `${BEAT_FLASH_HEIGHT_PX}px`,
        opacity: beatFlashOpacity,
      }"
      data-testid="sing-the-keys-beat-flash"
      aria-hidden="true"
    />

    <!-- Beat lines, behind the blocks and clipped at the hit line: unlike the
         blocks they stop there rather than running on over the keys. -->
    <div
      v-if="beatLineRows.length > 0"
      class="absolute inset-x-0 top-0 overflow-hidden"
      :style="{ height: `${laneHeight}px` }"
      aria-hidden="true"
    >
      <div
        class="absolute inset-x-0 top-0 will-change-transform"
        :style="stripStyle"
      >
        <div
          v-for="row in beatLineRows"
          :key="row.line.ms"
          class="absolute inset-x-0"
          :class="
            row.line.isBarStart
              ? 'h-0.5 bg-(--p-surface-400) dark:bg-(--p-surface-600)'
              : 'h-px bg-(--p-surface-300) dark:bg-(--p-surface-700)'
          "
          :style="{ top: row.top }"
          data-testid="sing-the-keys-beat-line"
          :data-bar="row.line.isBarStart"
        />
      </div>
    </div>

    <div
      class="absolute inset-x-0 top-0 will-change-transform"
      :style="stripStyle"
    >
      <div
        v-for="block in blocks"
        :key="block.note.index"
        class="absolute flex flex-col items-center rounded-md text-sm leading-none font-semibold select-none"
        :class="[
          block.isLabelCentered ? 'justify-center' : 'justify-end pb-0.5',
          STATUS_CLASS[statusOf(block.note)],
          isSounding(block.note) && [
            SOUNDING_RIM_CLASS,
            SOUNDING_GLOW_CLASS[statusOf(block.note)],
          ],
          isPopping(block.note) && 'lane-block-pop',
          areBlocksPressable &&
            'pointer-events-auto cursor-pointer touch-manipulation hover:brightness-110',
        ]"
        :style="block.style"
        :data-testid="`lane-note-${block.note.index}`"
        :data-status="statusOf(block.note)"
        :data-sounding="isSounding(block.note)"
        :data-midi="block.note.midi"
      >
        <span
          v-if="block.hasRoomForCheck && statusOf(block.note) === 'correct'"
          class="text-xs leading-none"
          aria-hidden="true"
          data-testid="lane-note-check"
        >
          ✓
        </span>
        <!-- Trimmed to the capitals when centred: leading-none still keeps
             the descender space below them, which sets the name visibly high
             in a short block. Browsers without text-box centre the box. -->
        <span
          :class="
            block.isLabelCentered && '[text-box:trim-both_cap_alphabetic]'
          "
          >{{ block.label }}</span
        >
        <SingTheKeysHitBeam
          v-if="hitBeam?.noteIndex === block.note.index"
          :hitLineOffsetPx="hitBeam.hitLineOffsetPx"
          :isHeld="isOnPitch"
        />
      </div>
    </div>

    <!-- Top fade: the surface colour over the blocks, columns and beat lines,
         clear by TOP_FADE_FRACTION down. A static overlay rather than a mask
         on the strip, so nothing moving needs re-masking each frame. Under the
         position bar, sung line and hit line, which stay crisp. Rounded like
         the surface, so its corners don't paint past the lane's. -->
    <div
      class="absolute inset-x-0 top-0 rounded-t-md bg-linear-to-b from-(--p-surface-100)/70 to-transparent dark:from-(--p-surface-900)/70"
      :style="{ height: `${laneHeight * TOP_FADE_FRACTION}px` }"
      aria-hidden="true"
      data-testid="sing-the-keys-top-fade"
    />

    <!-- Native scroller while browsing (see scrollSpacerHeightPx): invisible,
         over the blocks so it takes the touches, under the position bar, sung
         line and hit line. overscroll-contain keeps a fling that hits either
         end of the song from carrying on into the page. The scrollbar is
         hidden: a classic one would narrow the lane off its keys, and the
         position bar stands in for it. -->
    <div
      v-if="isScrollable"
      ref="scrollerRef"
      class="pointer-events-auto absolute inset-x-0 top-0 cursor-grab touch-manipulation [scrollbar-width:none] overflow-y-auto overscroll-y-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--p-primary-color) active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
      :style="{ height: `${laneHeight}px` }"
      role="region"
      tabindex="0"
      :aria-label="t('singTheKeys.scrollSong')"
      data-testid="sing-the-keys-scroller"
      @scroll="handleScroll"
    >
      <div :style="{ height: `${scrollSpacerHeightPx}px` }" />
    </div>

    <!-- Song position while browsing (see scrollThumb). Above the blocks so an
         edge key's block can't hide it. -->
    <div
      v-if="scrollThumb"
      class="absolute end-1 z-10 w-1 rounded-full bg-(--p-surface-400)/70 dark:bg-(--p-surface-500)/70"
      :style="{
        top: `${scrollThumb.topPx}px`,
        height: `${scrollThumb.heightPx}px`,
      }"
      aria-hidden="true"
      data-testid="sing-the-keys-scroll-thumb"
      :data-progress="scrollThumb.progress.toFixed(2)"
    />

    <!-- The singer's pitch, continued up from the key track's dashed line. -->
    <div
      v-if="sungLine"
      class="absolute top-0 z-10 w-0 -translate-x-[1.5px] border-l-3 border-dashed border-(--p-orange-400)/50"
      :style="{
        insetInlineStart: `${sungLine.x}px`,
        height: `${laneHeight}px`,
        ...sungLineColorStyle,
      }"
      data-testid="sing-the-keys-sung-line"
    />

    <!-- Hit line: the top of the keys. A block lands here when its note is due. -->
    <div
      class="absolute inset-x-0 z-20 h-0.5 bg-(--p-orange-400)"
      :style="{ top: `${laneHeight - 2}px` }"
      aria-hidden="true"
    />

    <SingTheKeysHitGlow
      v-if="isHitEffectsEnabled"
      :notes="notes"
      :layout="layout"
      :laneHeight="laneHeight"
      :activeNoteIndex="activeNoteIndex"
      :correctNoteIndices="correctNoteIndices"
      :isPlaying="isPlaying"
      :isOnPitch="isOnPitch"
    />
  </div>
</template>

<style scoped>
/* A collected block swells a little and settles, so the moment a point is
 * banked shows on the block itself, Sparkles on or off. In a ♪ preview the
 * same swell marks a tone starting (see isPopping). Scale only: a flash
 * here would strobe on a fast passage, where several notes land a second.
 * 12% is enough to catch the eye without the block bumping its neighbours,
 * and 220 ms is about the shortest note, so one pop settles as the next
 * begins. */
@keyframes lane-block-pop {
  0% {
    transform: scale(1);
  }
  40% {
    transform: scale(1.12);
  }
  100% {
    transform: scale(1);
  }
}

.lane-block-pop {
  animation: lane-block-pop 220ms ease-out;
}

@media (prefers-reduced-motion: reduce) {
  .lane-block-pop {
    animation: none;
  }
}
</style>
