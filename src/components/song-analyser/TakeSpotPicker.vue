<script setup lang="ts">
import type { FocusLevel } from '@/components/pitch-detector/focusLevel'
import FocusLevelIcon from '@/components/pitch-detector/FocusLevelIcon.vue'

/*
 * Which of the singer's recordings is on screen, and where the next one goes:
 * a filled spot shows its number, an empty one a plus. Nothing shows until
 * there is a recording to pick.
 */
type Props = {
  /* One per spot: whether a recording is in it */
  filledSpots: readonly boolean[]
  /* How the take in each spot was rated, null for not rated. Left out where
   * takes aren't rated. */
  levels?: readonly (FocusLevel | null)[]
  /* The last take was recorded over another, and there is room for both */
  canKeepBoth?: boolean
  /* A take on its way goes to the picked spot, so the pick stays put till
   * then */
  isLocked?: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  keepBoth: []
}>()

const selectedSpot = defineModel<number>('selectedSpot', { required: true })

const { t, locale } = useI18n()

const hasAnyTake = computed(() => props.filledSpots.includes(true))
const hasFreeSpot = computed(() => props.filledSpots.includes(false))
const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const options = computed(() =>
  props.filledSpots.map((isFilled, spot) => {
    const number = numberFormat.value.format(spot + 1)
    const level = props.levels?.[spot] ?? null

    return {
      value: spot,
      isFilled,
      number,
      level,
      levelName: level && t(`pitchDetector.focus.levels.${level}`),
      label: t(
        isFilled ? 'songAnalyser.spots.recording' : 'songAnalyser.spots.empty',
        { number },
      ),
    }
  }),
)

const picker = useTemplateRef<{ $el: HTMLElement }>('picker')

/* The button goes once pressed: focus moves to where the take went */
async function handleKeepBoth() {
  emit('keepBoth')
  await nextTick()
  picker.value?.$el.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
}
</script>

<template>
  <div v-if="hasAnyTake" class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-3">
      <PrimeSelectButton
        ref="picker"
        v-model="selectedSpot"
        :options="options"
        optionLabel="label"
        optionValue="value"
        dataKey="value"
        :allowEmpty="false"
        :disabled="isLocked"
        size="small"
        :aria-label="t('songAnalyser.spots.label')"
        data-testid="take-spots"
      >
        <template #option="{ option }">
          <!-- Number and plus share one cell, so a spot keeps its width as it
               fills up. Where takes are rated, the cell has room for the level
               from the start, so it keeps its width then too -->
          <span
            class="grid place-items-center tabular-nums"
            :class="levels ? 'min-w-9' : 'min-w-6'"
            aria-hidden="true"
          >
            <span
              class="col-start-1 row-start-1 flex items-center gap-1"
              :class="{ invisible: !option.isFilled }"
            >
              {{ option.number }}
              <FocusLevelIcon
                v-if="option.level"
                :level="option.level"
                class="size-[1.15em]"
                data-testid="take-spot-level"
              />
            </span>
            <i
              class="pi pi-plus col-start-1 row-start-1 text-xs"
              :class="{ invisible: option.isFilled }"
            />
          </span>
          <span class="sr-only">
            {{ option.label
            }}<template v-if="option.levelName"
              >, {{ option.levelName }}</template
            >
          </span>
        </template>
      </PrimeSelectButton>
      <PrimeButton
        v-if="canKeepBoth && !isLocked"
        :label="t('songAnalyser.spots.keepBoth')"
        icon="pi pi-clone"
        size="small"
        severity="secondary"
        rounded
        data-testid="take-keep-both"
        @click="handleKeepBoth"
      />
    </div>
    <!-- Kept in place while recording, when there is nothing to pick -->
    <p
      class="text-xs text-(--p-text-muted-color)"
      :class="{ invisible: isLocked }"
      data-testid="take-spots-hint"
    >
      {{
        t(
          hasFreeSpot
            ? 'songAnalyser.spots.hint'
            : 'songAnalyser.spots.hintFull',
        )
      }}
    </p>
  </div>
</template>
