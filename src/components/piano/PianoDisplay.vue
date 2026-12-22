<script setup lang="ts">
import type { AccidentalStyle } from '@/composables/accidentalStyle'
import type { ToneLabelMode } from '@/composables/toneLabelMode'
import { midiToNoteLabel } from '@/utils/noteUtils'
import {
  DEFAULT_SCALE_HIGHLIGHT_MODE,
  buildScalePitchClasses,
  pitchClassOf,
  scaleRoleForMidi,
  type ScaleHighlightMode,
  type ScaleRole,
} from '@/utils/scaleHighlight'
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import PianoOctaveShift from './PianoOctaveShift.vue'
import PianoVoiceRangeRibbon from './PianoVoiceRangeRibbon.vue'
import { pianoKeyAltLabel, pianoKeyLabel } from './pianoLabels'
import {
  BLACK_KEY_HEIGHT_RATIO,
  MAX_SEMITONE_UNIT,
  MIN_SEMITONE_UNIT_POINTER,
  MIN_SEMITONE_UNIT_TOUCH,
  PIANO_DRAG_GUTTER_HEIGHT,
  PIANO_LABEL_BAND_HEIGHT,
  WHITE_KEY_HEIGHT,
  buildPianoLayout,
  pianoEdgeHints,
  pianoNoteBlockSpan,
  pianoSpanUnits,
  type PianoKey,
  type PianoLayout,
} from './pianoLayout'
import {
  PREVIEW_EDGE_GUTTER_PX,
  buildPianoPreviewLines,
  type PianoPreviewLaneId,
  type PianoPreviewLineView,
} from './pianoPreview'
import type { DuetLane } from '@/composables/useDuetPitchDetection'
import { usePianoKeyPlayback } from './usePianoKeyPlayback'
import { usePianoKeyboardInput } from './usePianoKeyboardInput'

type Props = {
  midiMin: number
  midiMax: number
  /* Live mic preview lanes (from PianoPage). One entry in single-voice mode,
   * two in duet mode. A lane with a null previewMidi draws nothing, so the
   * array length is stable while a singer is silent. */
  previewLanes?: Array<DuetLane & { laneId: PianoPreviewLaneId }>
  /* When true, draws the grey dead-center hint line on every key. */
  isPreviewEnabled?: boolean
  /* Cents-colour the low/only lane's line and chip, like every program's idle
   * preview. The parent owns when: idle, and Snap off (a snapped pitch is
   * always 0¢). The duet high lane stays violet, and a line pinned at the edge
   * stays orange so it never reads as in tune. */
  shouldColorByCents?: boolean
  /* Write the cents in the preview chip ("G3 +48¢"); defaults to shown. A game
   * hides them unless the singer turned cents on in Settings. */
  isPreviewCentsShown?: boolean
  /* Note-name labels on the key face: 'off' (C-key octave markers only), 'simple'
   * (bare names, e.g. C♯), or 'advanced' (names with octave, e.g. C♯2). */
  toneLabelMode?: ToneLabelMode
  /* Which of the two spellings leads on a black key. Both stay on the key —
   * unlike the guitar, where a fret row only has height for one — so this picks
   * which one goes on top and carries the octave digit. */
  accidentalStyle?: AccidentalStyle
  /* Draws the computer-key chip on each key; defaults to shown. Display only —
   * the bindings in usePianoKeyboardInput are unaffected either way. */
  areKeyboardHintsVisible?: boolean
  /* Root pitch class (0–11) of the scale to tint, or null for no highlighting. */
  scaleRoot?: number | null
  scaleMode?: ScaleHighlightMode
  /* Tints these pitch classes instead of scaleMode's — e.g. a chord's notes.
   * scaleRoot still marks the root. */
  highlightPitchClasses?: ReadonlySet<number>
  /* Pitch classes (0–11) to mark with a dot on the scale strip — the Scale
   * Detector's sung notes, so an unmarked tinted key reads as "not sung yet". */
  markedPitchClasses?: ReadonlySet<number>
  /* Index into VOICE_RANGES — picks which voices the ribbon above the keys
   * draws, and marks the chosen one. midiMin/midiMax come from the same range,
   * but the index is what names it. */
  rangeIndex?: number
  /* The note a game is asking for right now (Sing the Keys). That key gets a
   * wash so the singer sees where the falling block is about to land; null or
   * undefined marks nothing. */
  targetMidi?: number | null
  /* Turns the target wash green once the singer has hit the note. */
  isTargetCorrect?: boolean
  /* Draw a white key's press glow in the falling block's shape (like the target
   * wash) instead of across the whole key. Sing the Keys turns this on so a
   * played key and a landing block share one shape. */
  isPressGlowBlockShaped?: boolean
  /* In 'simple' mode, keep the octave on the C keys (C3, D, E… C4) so the
   * other bare names can be placed by counting from the nearest C. */
  isOctaveShownOnC?: boolean
  /* px per semitone the keys may shrink to, replacing the pointer-type floor
   * (see semitoneUnit). For a board that is looked at more than played — Sing
   * the Keys, where fitting the screen matters more than a full tap target. */
  minSemitoneUnit?: number
  /* Keep the octave-shift row's space while there is no shift to offer, the
   * control invisible in it, so the keys don't jump as the range changes.
   * For a page whose range changes often — Sing the Keys, with every song.
   * Only where the control can show at all: touch never gets the row. */
  isOctaveShiftSpaceReserved?: boolean
}
/* areKeyboardHintsVisible defaults true ("defaults to shown" above). Without an
 * explicit default, Vue's Boolean-prop casting resolves an absent prop to
 * `false`, which would silently hide the chips whenever a parent omits it. */
const props = withDefaults(defineProps<Props>(), {
  areKeyboardHintsVisible: true,
  isPreviewCentsShown: true,
})

/* Slot for a game to draw in the space above the keys — inside the scroll box
 * and the same width as the key track, so whatever it draws stays on its keys
 * however the board is sized or panned (the same reason the voice-range ribbon
 * lives here). It gets the layout so it can place things by pitchX, and
 * playKey so something drawn over a key can sound it exactly as the key does,
 * press glow included. */
defineSlots<{
  lane?: (props: {
    layout: PianoLayout
    playKey: (midi: number) => void
  }) => unknown
}>()

/* 'active' while the note is due, 'correct' once it has been sung; undefined
 * (no attribute) on every other key. */
function targetState(key: PianoKey): 'active' | 'correct' | undefined {
  if (props.targetMidi !== key.midi) return undefined

  return props.isTargetCorrect ? 'correct' : 'active'
}

/* Blue while due, green once hit — the lane's block colours, so the key and
 * the block landing on it agree. Not the primary colour: it is green in this
 * app, which made "due" and "hit" indistinguishable. */
const TARGET_WASH_CLASS: Record<'active' | 'correct', string> = {
  active: 'bg-(--p-blue-400)/40',
  correct: 'bg-(--pitch-clean)/60',
}

/* The same hues, stronger: at the white keys' opacity the wash only tinted a
 * near-black key a dark navy, hard to tell from its neighbours. */
const BLACK_TARGET_WASH_CLASS: Record<'active' | 'correct', string> = {
  active: 'bg-(--p-blue-400)/75',
  correct: 'bg-(--pitch-clean)/85',
}

/* The same switch the pitch detector's chart ribbon reads, so one toggle drives
 * the bars on every board. */
const { isVoiceTypeRibbonVisible } = useVoiceTypeRibbon()

const accidentalStyle = computed<AccidentalStyle>(
  () => props.accidentalStyle ?? 'sharp',
)

function keyLabel(key: PianoKey): string | null {
  return pianoKeyLabel(
    key,
    props.toneLabelMode ?? 'off',
    { midiMin: props.midiMin, midiMax: props.midiMax },
    accidentalStyle.value,
    props.isOctaveShownOnC,
  )
}

/* Null on every white key, so only the black keys get the second row. */
function keyAltLabel(key: PianoKey): string | null {
  return pianoKeyAltLabel(
    key,
    props.toneLabelMode ?? 'off',
    accidentalStyle.value,
  )
}

/* The screen-reader name has to match the label drawn on the key, or the two
 * disagree about what the note is called. White keys are naturals, so only the
 * black ones actually move. */
function keyAriaLabel(key: PianoKey): string {
  return midiToNoteLabel(key.midi, {
    showOctave: true,
    preferFlats: accidentalStyle.value === 'flat',
  }).label
}

/* Built once per scale change, not once per key — the keyboard can be 40+ keys. */
const scalePitchClasses = computed(() =>
  props.scaleRoot != null && props.highlightPitchClasses
    ? props.highlightPitchClasses
    : buildScalePitchClasses(
        props.scaleRoot ?? null,
        props.scaleMode ?? DEFAULT_SCALE_HIGHLIGHT_MODE,
      ),
)

function scaleRole(key: PianoKey): ScaleRole {
  return scaleRoleForMidi(
    key.midi,
    props.scaleRoot ?? null,
    scalePitchClasses.value,
  )
}

/*
 * Scale highlight, drawn as a coloured pill along the bottom of the key — the
 * felt strip on a real keyboard — rather than a wash over the whole key face.
 * A wash made runs of in-scale keys merge into one block: the key border is a
 * hairline in --p-content-border-color, which cannot survive between two flat
 * colour fields. The pill is inset from the key edges, so neighbouring pills
 * never touch and each one reads as belonging to its own key, and it leaves
 * the face free for the press glow.
 */
const SCALE_BAR_HEIGHT = 8 // px
const SCALE_BAR_INSET = 3 // px — gap to the key edges, keeping the pills apart
/* px — the strip is reserved on every key, highlighted or not, so the note
 * labels stay put when the scale selection changes. */
const KEY_LABEL_BOTTOM = SCALE_BAR_INSET * 2 + SCALE_BAR_HEIGHT
/* px — the computer-key chip sits one row above the note label. */
const KEY_CHAR_BOTTOM = KEY_LABEL_BOTTOM + 20

/* One blue family across white and black keys: the pill is opaque, so unlike
 * the old translucent wash it needs no separate hue to stay visible on the
 * near-black keys. The root takes the deeper shade so the scale's anchor reads
 * at a glance. Both shades are legible on --p-surface-0 and --p-surface-900,
 * and neither palette entry changes between light and dark mode. */
const SCALE_BAR_CLASS: Record<'root' | 'scale', string> = {
  root: 'bg-(--p-blue-500)',
  scale: 'bg-(--p-blue-300)',
}

function scaleBarClass(key: PianoKey): string | null {
  const role = scaleRole(key)
  if (!role) return null

  return SCALE_BAR_CLASS[role]
}

const scaleBarStyle = {
  insetInlineStart: `${SCALE_BAR_INSET}px`,
  insetInlineEnd: `${SCALE_BAR_INSET}px`,
  bottom: `${SCALE_BAR_INSET}px`,
  height: `${SCALE_BAR_HEIGHT}px`,
}

function isMarked(key: PianoKey): boolean {
  return props.markedPitchClasses?.has(pitchClassOf(key.midi)) ?? false
}

/* A dot the scale strip's height, centred on it (auto inline margins). */
const markerStyle = {
  insetInline: '0',
  bottom: `${SCALE_BAR_INSET}px`,
  width: `${SCALE_BAR_HEIGHT}px`,
  height: `${SCALE_BAR_HEIGHT}px`,
}

/*
 * Note names read as the key's own content once the user asks for them, so they
 * carry weight. Deliberately uniform across the keyboard: which keys belong to a
 * scale is the felt strip's job, and ranking the names by it as well left the
 * board looking like two different keyboards spliced together.
 *
 * Off mode is the exception — it leaves only the sparse C-octave markers, which
 * are orientation rather than content and stay as light as the rest of the board.
 */
const isToneLabelEnabled = computed(
  () => (props.toneLabelMode ?? 'off') !== 'off',
)

const whiteLabelClass = computed(() =>
  isToneLabelEnabled.value ? 'font-semibold text-(--p-text-color)' : null,
)

/* Colour is already at full contrast against the near-black key face in both
 * states, so only the weight moves here. */
const blackLabelClass = computed(() =>
  isToneLabelEnabled.value ? 'font-semibold' : null,
)

/* Emitted whenever a key plays, so the parent can arm the preview deaf period
 * (stops the piano's own tone registering as sung pitch) and log the note. */
const emit = defineEmits<{
  tonePlayed: [midi: number]
  /* Key down / up with the event's timeStamp, for recording note lengths. */
  notePressed: [midi: number, timeStamp: number]
  noteReleased: [midi: number, timeStamp: number]
}>()

const {
  pressCountFor,
  playKey,
  handlePointerDown,
  handleKeyDown,
  handleKeyUp,
} = usePianoKeyPlayback({
  onTonePlayed: (midi) => emit('tonePlayed', midi),
  onNotePressed: (midi, timeStamp) => emit('notePressed', midi, timeStamp),
  onNoteReleased: (midi, timeStamp) => emit('noteReleased', midi, timeStamp),
})

function playLaneKey(midi: number) {
  void playKey(midi)
}

/* Plays keys from outside (a tapped chord) with the same sound, glow and
 * tonePlayed as a press — but no notePressed, so nothing records them. */
defineExpose({ playKey })

/* A pressed key washes green, then fades back out. Slower than the flash used
 * elsewhere (TONE_CLICK_HIGHLIGHT_DURATION_MS) so the tail reads as a fade
 * rather than a flicker. */
const KEY_GLOW_DURATION_MS = 1200
const keyGlowDuration = `${KEY_GLOW_DURATION_MS}ms`

/* Fade curve, written out rather than as `ease-in` so it can be tweaked by
 * number: x1 is how long the green holds before opacity starts moving (0.42 =
 * plain ease-in, 0.7 holds most of the duration then drops hard), y1 pulls the
 * early fade down if 0 holds too flat. The end pair stays (1, 1) so the drop
 * runs out at full speed instead of easing to a stop. */
const keyGlowEasing = 'cubic-bezier(0.42, 0, 1, 1)'

/* Computer-keyboard playing: Z…M is the C3 octave, Q…U the C4 one, regardless
 * of the selected range (see pianoKeyboardMap). */
const {
  keyboardCharForMidi,
  octaveShiftOptions,
  stepOctaveShift,
  canShiftDown,
  canShiftUp,
  anchor,
} = usePianoKeyboardInput({
  midiMin: () => props.midiMin,
  midiMax: () => props.midiMax,
  onPlay: (midi, timeStamp) => {
    emit('notePressed', midi, timeStamp)
    void playKey(midi)
  },
  onRelease: (midi, timeStamp) => emit('noteReleased', midi, timeStamp),
})

/*
 * Fit-to-container key sizing. The scroll box is w-full, so its width comes
 * from the parent and can't feed back from its own content — safe to observe
 * directly (unlike the w-fit abcjs sheets, which observe their parent).
 */
const scrollBox = useTemplateRef<HTMLElement>('scrollBox')
const containerWidth = ref(0)
useResizeObserver(scrollBox, ([entry]) => {
  containerWidth.value = entry.contentRect.width
})

const isCoarsePointer = useMediaQuery('(pointer: coarse)')

/* Grow the keys to fill the container, bounded by a tap-target floor (larger on
 * touch, unless the parent sets its own) and a life-size ceiling. Wide ranges
 * hit the floor and scroll. */
const semitoneUnit = computed(() => {
  const pointerMinUnit = isCoarsePointer.value
    ? MIN_SEMITONE_UNIT_TOUCH
    : MIN_SEMITONE_UNIT_POINTER
  const minUnit = props.minSemitoneUnit ?? pointerMinUnit
  /* Before the first ResizeObserver callback there is nothing to fit to. */
  if (!containerWidth.value) return minUnit

  const fitted =
    containerWidth.value / pianoSpanUnits(props.midiMin, props.midiMax)

  /* Floor to whole px so a fractional remainder can't overflow by a hair and
   * trigger a scrollbar on a keyboard that was meant to fit. */
  return Math.floor(Math.min(Math.max(fitted, minUnit), MAX_SEMITONE_UNIT))
})

/* Printed only where a physical keyboard exists — on touch the chars are noise —
 * and only while the hint toggle is on. Hiding them is purely cosmetic: the
 * keys still play, and aria-keyshortcuts still announces the shortcut. */
function keyChar(key: PianoKey): string | null {
  if (isCoarsePointer.value) return null
  if (!props.areKeyboardHintsVisible) return null

  return keyboardCharForMidi(key.midi)
}

/* Only worth showing where shifting can reach notes the printed layout cannot,
 * and only where there is a keyboard to shift. */
const isOctaveShiftVisible = computed(
  () => !isCoarsePointer.value && octaveShiftOptions.value.length > 1,
)
/* Hidden with visibility rather than removed, when its space is reserved: an
 * invisible control keeps its exact height, and can't be focused or read. */
const isOctaveShiftRendered = computed(
  () =>
    isOctaveShiftVisible.value ||
    (!isCoarsePointer.value && !!props.isOctaveShiftSpaceReserved),
)

const layout = computed(() =>
  buildPianoLayout(props.midiMin, props.midiMax, semitoneUnit.value),
)

/* A white target's wash is drawn in the falling block's shape, not the key's:
 * centred on the pitch and the block's width, full key height, under the black
 * keys so they cover its top corners. A black key already is the block's shape,
 * so its wash stays on the key itself. */
const whiteTargetWash = computed(() => {
  const key = layout.value.whites.find(
    (white) => white.midi === props.targetMidi,
  )
  if (!key) return null

  return {
    ...pianoNoteBlockSpan(layout.value, key.midi),
    state: targetState(key)!,
  }
})

/* White keys' press glows in the block shape, drawn as one layer over all the
 * white keys like the target wash. Inside each key button the block's overhang
 * past the key edge (E/F, B/C) was clipped unevenly: the later key's face
 * painted over E's overhang while F's spilled over E. */
const whitePressGlows = computed(() => {
  if (!props.isPressGlowBlockShaped) return []

  return layout.value.whites
    .filter((key) => pressCountFor(key.midi))
    .map((key) => ({
      midi: key.midi,
      pressCount: pressCountFor(key.midi),
      ...pianoNoteBlockSpan(layout.value, key.midi),
    }))
})

/* The missing black note just outside either end of the range, where it lands
 * on the keyboard edge — gives the end key a neighbouring hint line to read
 * its ±50¢ boundary against (see pianoEdgeHints). */
const edgeHints = computed(() => pianoEdgeHints(layout.value))

const blackKeyHeight = WHITE_KEY_HEIGHT * BLACK_KEY_HEIGHT_RATIO
const trackHeight = WHITE_KEY_HEIGHT + PIANO_LABEL_BAND_HEIGHT

/* Pitch hint lines poke this far above the key tops into the label band, so
 * their top ends form one row — the equal semitone spacing reads at a glance. */
const PITCH_HINT_TICK_HEIGHT = 8 // px

/* The fitted unit is floored to whole px, so a keyboard that was meant to fit
 * never exceeds the container — a positive difference means it really scrolls. */
const isScrollable = computed(
  () =>
    containerWidth.value > 0 && layout.value.totalWidth > containerWidth.value,
)

/* Somewhere to start a pan that is not a key: @pointerdown sounds a note on the
 * first touch of a drag, so panning by the keys plays them by accident. Pointless
 * without a touch gesture (mouse users get the scrollbar) or where the whole
 * keyboard already fits. */
const isDragGutterVisible = computed(
  () => isCoarsePointer.value && isScrollable.value,
)

/* Vertical line + note/cents chip per lane, mapped from the live pitch. Lanes
 * with no clean pitch drop out, so this is empty while nobody is singing. */
const previewLines = computed(() =>
  buildPianoPreviewLines(
    (props.previewLanes ?? []).map((lane) => ({
      ...lane,
      layout: layout.value,
      accidentalStyle: accidentalStyle.value,
      isCentsShown: props.isPreviewCentsShown,
    })),
  ),
)

/* Two lines in the same colour are impossible to tell apart, so the high band
 * gets its own hue. Orange stays with the low/only lane, matching the
 * single-voice preview this grew out of. */
const LANE_COLOUR_CLASS: Record<
  PianoPreviewLaneId,
  { line: string; chip: string }
> = {
  low: { line: 'border-(--p-orange-400)/50', chip: 'text-(--voice-low-text)' },
  high: {
    line: 'border-(--p-violet-400)/50',
    chip: 'text-(--voice-high-text)',
  },
}

const { colorForCents, textColorForCents } = usePitchPreviewColor()

/* Inline colours that override LANE_COLOUR_CLASS when the line is
 * cents-coloured; null keeps the class colours. Line alpha matches the /50. */
function previewCentsStyle(
  line: PianoPreviewLineView,
): { line: { borderColor: string }; chip: { color: string } } | null {
  if (!props.shouldColorByCents) return null
  if (line.laneId !== 'low' || line.isOutOfRange || line.cents === null)
    return null

  return {
    line: { borderColor: colorForCents(line.cents, 0.5) },
    chip: { color: textColorForCents(line.cents) },
  }
}

/* px — vertical step between the two chip rows. The label band is 28px and a
 * chip is ~12px tall, so row 1 sits just clear of the key tops. */
const PREVIEW_LABEL_ROW_HEIGHT = 12
</script>

<template>
  <div class="flex w-full flex-col gap-1">
    <!-- Outside the scroll box on purpose: inside it, the control would scroll
         away from the keys it moves on a wide range. -->
    <PianoOctaveShift
      v-if="isOctaveShiftRendered"
      :class="{ invisible: !isOctaveShiftVisible }"
      :data-hidden="!isOctaveShiftVisible"
      :char="anchor.char"
      :noteLabel="anchor.noteLabel"
      :canShiftDown="canShiftDown"
      :canShiftUp="canShiftUp"
      @shift="stepOctaveShift"
    />

    <div class="relative w-full">
      <!-- A piano is a fixed physical instrument (low pitch always on the left), so
         force LTR even in RTL locales; inline-start then coincides with left.
         Both gutters are padding on the scroll box rather than strips inside it:
         padding belongs to the container, not the scrolled content, so it stays
         put however far the keys are scrolled.
         The block gutter is the drag handle's; the inline one is the sliver the
         live-pitch line needs where it pins to an end (see
         PREVIEW_EDGE_GUTTER_PX). contentRect.width excludes padding, so the
         inline gutter comes off containerWidth on its own and the fitted key
         size already accounts for it. -->
      <div
        ref="scrollBox"
        class="w-full overflow-x-auto"
        :style="{
          paddingInline: `${PREVIEW_EDGE_GUTTER_PX}px`,
          paddingBlockEnd: isDragGutterVisible
            ? `${PIANO_DRAG_GUTTER_HEIGHT}px`
            : undefined,
        }"
        dir="ltr"
        data-testid="piano-display"
      >
        <!-- Inside the scroll box, above the key track and the same width, so
             the bars stay on their keys however the board is sized: a narrow
             range centres both with the shared mx-auto, and a wide one pans
             both together. Outside the box they would drift apart the moment
             the keys scrolled. -->
        <PianoVoiceRangeRibbon
          v-if="isVoiceTypeRibbonVisible && rangeIndex !== undefined"
          :layout="layout"
          :rangeIndex="rangeIndex"
        />

        <slot name="lane" :layout="layout" :playKey="playLaneKey" />

        <div
          class="relative mx-auto"
          :style="{
            width: `${layout.totalWidth}px`,
            height: `${trackHeight}px`,
          }"
        >
          <button
            v-for="key in layout.whites"
            :key="key.midi"
            type="button"
            class="absolute bottom-0 touch-manipulation rounded-b-md border border-(--p-content-border-color) bg-(--p-surface-0) text-xs text-(--p-text-muted-color) transition-colors select-none hover:bg-(--p-surface-100)"
            :style="{
              insetInlineStart: `${key.leftPx}px`,
              width: `${key.widthPx}px`,
              height: `${WHITE_KEY_HEIGHT}px`,
            }"
            :data-testid="`piano-key-${key.midi}`"
            :data-scale-role="scaleRole(key) ?? undefined"
            :data-marked="isMarked(key) || undefined"
            :data-target="targetState(key)"
            :aria-label="keyAriaLabel(key)"
            :aria-keyshortcuts="keyboardCharForMidi(key.midi) ?? undefined"
            @pointerdown="handlePointerDown($event, key.midi)"
            @keydown="handleKeyDown($event, key.midi)"
            @keyup="handleKeyUp($event, key.midi)"
          >
            <!-- Scale highlight. Decorative reinforcement of a filter the user
             set themselves, so it stays out of the key's aria-label — narrating
             it on all 40-odd keys would drown out the note names. Painted
             before the press glow so a press still washes over it. -->
            <span
              v-if="scaleBarClass(key)"
              class="pointer-events-none absolute rounded-full"
              :class="scaleBarClass(key)"
              :style="scaleBarStyle"
              aria-hidden="true"
            />

            <span
              v-if="isMarked(key)"
              class="pointer-events-none absolute mx-auto rounded-full bg-(--p-green-500) ring-2 ring-(--p-surface-0)"
              :style="markerStyle"
              aria-hidden="true"
              data-testid="piano-key-marker"
            />

            <!-- Press highlight. Keyed on the press count so a fresh press
             remounts the element and replays the fade from full colour; an
             opacity transition would instead be a no-op while already lit.
             The block-shaped variant lives outside the key (whitePressGlows). -->
            <span
              v-if="pressCountFor(key.midi) && !isPressGlowBlockShaped"
              :key="`glow-${pressCountFor(key.midi)}`"
              class="piano-key-glow pointer-events-none absolute inset-0 rounded-b-md bg-(--p-primary-color)"
              aria-hidden="true"
              data-testid="piano-key-glow"
              data-glow-shape="key"
              :data-midi="key.midi"
            />

            <!-- Sits on the key's pitch position, not its rectangle center, so the
             label lines up with the hint line (they differ on C/E/F/B). z-[2]
             keeps it above the target wash, a sibling of the keys. -->
            <span
              v-if="keyLabel(key)"
              class="absolute z-[2] -translate-x-1/2"
              :class="whiteLabelClass"
              :style="{
                insetInlineStart: `${key.pitchX - key.leftPx}px`,
                bottom: `${KEY_LABEL_BOTTOM}px`,
              }"
            >
              {{ keyLabel(key) }}
            </span>

            <!-- The computer key that plays this note. Fixed height above the note
             label so the chars read as one row across the keyboard whether or
             not a given key carries a label. aria-keyshortcuts on the button
             already announces it, hence aria-hidden here. -->
            <span
              v-if="keyChar(key)"
              data-testid="piano-key-hint"
              class="absolute z-[2] -translate-x-1/2 rounded border border-(--p-content-border-color) px-1 text-[10px] leading-4 text-(--p-text-muted-color)"
              :style="{
                insetInlineStart: `${key.pitchX - key.leftPx}px`,
                bottom: `${KEY_CHAR_BOTTOM}px`,
              }"
              aria-hidden="true"
            >
              {{ keyChar(key) }}
            </span>
          </button>

          <!-- Block-shaped press glows (see whitePressGlows). pointer-events-none
               so presses reach the keys underneath; z-[1] ahead of the target
               wash in DOM order keeps the wash, labels (z-[2]) and black keys
               (z-10) above it, as when the glow lived inside the key. -->
          <span
            v-for="glow in whitePressGlows"
            :key="`glow-${glow.midi}-${glow.pressCount}`"
            class="piano-key-glow pointer-events-none absolute bottom-0 z-[1] rounded-b-md bg-(--p-primary-color)"
            :style="{
              insetInlineStart: `${glow.leftPx}px`,
              width: `${glow.widthPx}px`,
              height: `${WHITE_KEY_HEIGHT}px`,
            }"
            aria-hidden="true"
            data-testid="piano-key-glow"
            data-glow-shape="block"
            :data-midi="glow.midi"
          />

          <!-- Game target wash on a white key: where the next falling block
               lands, in the block's own shape (see whiteTargetWash). -->
          <div
            v-if="whiteTargetWash"
            class="pointer-events-none absolute bottom-0 z-[1] rounded-b-md"
            :class="TARGET_WASH_CLASS[whiteTargetWash.state]"
            :style="{
              insetInlineStart: `${whiteTargetWash.leftPx}px`,
              width: `${whiteTargetWash.widthPx}px`,
              height: `${WHITE_KEY_HEIGHT}px`,
            }"
            aria-hidden="true"
            data-testid="piano-target-wash"
          />

          <button
            v-for="key in layout.blacks"
            :key="key.midi"
            type="button"
            class="absolute z-10 flex touch-manipulation flex-col items-center justify-end gap-1 rounded-b-md border border-(--p-surface-950) bg-(--p-surface-900) transition-colors select-none hover:bg-(--p-surface-700)"
            :style="{
              insetInlineStart: `${key.leftPx}px`,
              top: `${PIANO_LABEL_BAND_HEIGHT}px`,
              width: `${key.widthPx}px`,
              height: `${blackKeyHeight}px`,
              /* Clears the reserved scale strip, landing the black-key note
                 label on the same baseline as the white-key one. */
              paddingBlockEnd: `${KEY_LABEL_BOTTOM}px`,
            }"
            :data-testid="`piano-key-${key.midi}`"
            :data-scale-role="scaleRole(key) ?? undefined"
            :data-marked="isMarked(key) || undefined"
            :data-target="targetState(key)"
            :aria-label="keyAriaLabel(key)"
            :aria-keyshortcuts="keyboardCharForMidi(key.midi) ?? undefined"
            @pointerdown="handlePointerDown($event, key.midi)"
            @keydown="handleKeyDown($event, key.midi)"
            @keyup="handleKeyUp($event, key.midi)"
          >
            <span
              v-if="scaleBarClass(key)"
              class="pointer-events-none absolute rounded-full"
              :class="scaleBarClass(key)"
              :style="scaleBarStyle"
              aria-hidden="true"
            />

            <span
              v-if="isMarked(key)"
              class="pointer-events-none absolute mx-auto rounded-full bg-(--p-green-500) ring-2 ring-(--p-surface-0)"
              :style="markerStyle"
              aria-hidden="true"
              data-testid="piano-key-marker"
            />

            <span
              v-if="pressCountFor(key.midi)"
              :key="`glow-${pressCountFor(key.midi)}`"
              class="piano-key-glow pointer-events-none absolute inset-0 rounded-b-md bg-(--p-primary-color)"
              aria-hidden="true"
            />

            <span
              v-if="targetState(key)"
              class="pointer-events-none absolute inset-0 rounded-b-md"
              :class="BLACK_TARGET_WASH_CLASS[targetState(key)!]"
              aria-hidden="true"
            />

            <!-- Stacked bottom-up: the computer key sits above the note label.
             relative keeps both labels painted above the glow overlay. -->
            <span
              v-if="keyChar(key)"
              data-testid="piano-key-hint"
              class="relative rounded border border-(--p-surface-600) px-1 text-[10px] leading-4 text-(--p-surface-300)"
              aria-hidden="true"
            >
              {{ keyChar(key) }}
            </span>

            <!-- Both spellings of the note, the singer's own convention on top
             (F♯ over G♭, or G♭ over F♯ — see the accidentals toggle). Unlike
             the guitar, where a fret row only has height for one name, a key
             keeps both: the second row is what a singer reading the other
             convention looks for. Which one leads is decided in pianoLabels;
             the styling here belongs to the position, not to sharp or flat.
             (The note sheets stack the pair by a different rule: there the
             labels climb away from the notehead, so the sharp has to stay the
             one nearest the note. A key has no note to sit beside.)
             Wrapped so the parent's gap-1 falls between the computer-key chip
             and the pair rather than between the two spellings, which belong
             together as one label. The lower row is the secondary reading:
             smaller, and --p-surface-400 rather than the muted text colour,
             which is near-black in light mode and would vanish into the key
             face. -->
            <span
              v-if="keyLabel(key)"
              class="relative flex flex-col items-center leading-none"
            >
              <span
                class="text-[10px] text-(--p-surface-0)"
                :class="blackLabelClass"
              >
                {{ keyLabel(key) }}
              </span>

              <span
                v-if="keyAltLabel(key)"
                class="text-[10px] text-(--p-surface-300)"
              >
                {{ keyAltLabel(key) }}
              </span>
            </span>
          </button>

          <!-- Pitch hint lines: a thin green line down each key's pitch position,
           shown only while "See your voice" is on. Green is the app's on-pitch
           colour (NotesSheet, DoReMiScaleItem), so landing the orange live-pitch
           line on a green one reads as in-tune. The shade differs per key so the
           line stays legible on both backgrounds: 500 on the white keys, 400 on
           the dark black keys.
           Consecutive lines are exactly one semitone unit apart, so the
           live-pitch line travels at a constant px-per-cent. On C/E/F/B the line
           sits a quarter unit off the rectangle center — those keys are
           asymmetric around their pitch (see pianoLayout).
           Every line also gets a short solid tick above the keys: white and
           black key tops share one y, so the ticks land on a single row against
           the flat label band, where the even semitone spacing is obvious.
           An end key whose outer neighbour is a black note (E2 next to D♯2)
           gets that note's line too, on the keyboard's outer edge where the
           note would sit: without it the end key has no second line to read
           its ±50¢ boundary against. Black-key height like the other black
           notes, but green-500 — there is no key under it, only the white
           face. Nothing is drawn for a C/F start or an E/B end, where the key
           edge already is the boundary (see pianoEdgeHints). -->
          <template v-if="isPreviewEnabled">
            <div
              v-for="key in layout.whites"
              :key="`hint-${key.midi}`"
              class="pointer-events-none absolute bottom-0 z-[5] w-0 -translate-x-[0.5px] border-l border-dotted border-(--p-green-500)"
              :style="{
                insetInlineStart: `${key.pitchX}px`,
                height: `${WHITE_KEY_HEIGHT}px`,
              }"
            />
            <div
              v-for="key in layout.blacks"
              :key="`hint-${key.midi}`"
              class="pointer-events-none absolute z-[15] w-0 -translate-x-[0.5px] border-l border-dotted border-(--p-green-400)"
              :style="{
                insetInlineStart: `${key.pitchX}px`,
                top: `${PIANO_LABEL_BAND_HEIGHT}px`,
                height: `${blackKeyHeight}px`,
              }"
            />
            <div
              v-for="hint in edgeHints"
              :key="`hint-${hint.midi}`"
              class="pointer-events-none absolute z-[5] w-0 -translate-x-[0.5px] border-l border-dotted border-(--p-green-500)"
              :style="{
                insetInlineStart: `${hint.pitchX}px`,
                top: `${PIANO_LABEL_BAND_HEIGHT}px`,
                height: `${blackKeyHeight}px`,
              }"
              data-testid="piano-edge-hint"
              :data-midi="hint.midi"
            />
            <div
              v-for="key in [...layout.whites, ...layout.blacks, ...edgeHints]"
              :key="`tick-${key.midi}`"
              class="pointer-events-none absolute z-[15] w-0 -translate-x-[0.5px] border-l border-solid border-(--p-green-500)"
              :style="{
                insetInlineStart: `${key.pitchX}px`,
                top: `${PIANO_LABEL_BAND_HEIGHT - PITCH_HINT_TICK_HEIGHT}px`,
                height: `${PITCH_HINT_TICK_HEIGHT}px`,
              }"
            />
          </template>

          <!-- Live-pitch overlay: a vertical dashed line spanning the track per
           singing voice, with a note/cents chip in the top band. Orange is the
           low/only voice, blue the high one in duet mode. Chips that would
           collide stack onto a second row (see buildPianoPreviewLines).
           pointer-events-none keeps the keys underneath clickable. -->
          <template v-for="line in previewLines" :key="line.laneId">
            <div
              class="pointer-events-none absolute inset-y-0 z-20 w-0 -translate-x-[1.5px] border-l-3 border-dashed"
              :class="LANE_COLOUR_CLASS[line.laneId].line"
              :style="{
                insetInlineStart: `${line.x}px`,
                ...previewCentsStyle(line)?.line,
              }"
              data-testid="piano-preview-line"
              :data-lane="line.laneId"
            />
            <!-- labelX, not x: near the ends of the keyboard the chip slides in
             off its line so it stays over the keys (see clampLabelX).
             whitespace-nowrap because the chip is absolutely positioned: at the
             right-hand edge of the track its available width is zero, so a
             "C♯4 −47¢" chip would otherwise break at the space and stack the
             cents under the note name. -->
            <span
              class="pointer-events-none absolute z-30 -translate-x-1/2 rounded bg-(--p-content-background) px-0.5 text-xs leading-none font-semibold whitespace-nowrap tabular-nums"
              :class="LANE_COLOUR_CLASS[line.laneId].chip"
              :style="{
                insetInlineStart: `${line.labelX}px`,
                top: `${4 + line.labelRow * PREVIEW_LABEL_ROW_HEIGHT}px`,
                ...previewCentsStyle(line)?.chip,
              }"
              data-testid="piano-preview-label"
              :data-lane="line.laneId"
            >
              {{ line.text }}
            </span>
          </template>
        </div>
      </div>

      <!-- The gutter, painted so the safe area is visible: a grey strip with a
           drag handle. pointer-events-none so the touch lands on the scroll box
           underneath and the browser pans it natively. -->
      <div
        v-if="isDragGutterVisible"
        class="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center rounded-b-md bg-(--p-surface-100) dark:bg-(--p-surface-800)"
        :style="{ height: `${PIANO_DRAG_GUTTER_HEIGHT}px` }"
        aria-hidden="true"
        data-testid="piano-drag-gutter"
      >
        <span
          class="h-1.5 w-16 rounded-full bg-(--p-surface-400) dark:bg-(--p-surface-600)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Solid for the first beat (so the press reads as a hit), then out. */
@keyframes piano-key-glow {
  0%,
  15% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

.piano-key-glow {
  /* The curve is ease-in shaped: opacity barely moves early on, so the green
   * holds, then drops away quickly. See keyGlowEasing for the control points. */
  animation: piano-key-glow v-bind(keyGlowDuration) v-bind(keyGlowEasing)
    forwards;
}
</style>
