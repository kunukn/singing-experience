<script setup lang="ts">
/*
 * Which of the singer's recordings is on screen, and where the next one goes:
 * a filled spot shows its number, an empty one a plus.
 */
type Props = {
  /* One per spot: whether a recording is in it */
  filledSpots: readonly boolean[]
  disabled?: boolean
}

const props = defineProps<Props>()

const selectedSpot = defineModel<number>({ required: true })

const { t, locale } = useI18n()

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))
const options = computed(() =>
  props.filledSpots.map((isFilled, spot) => {
    const number = numberFormat.value.format(spot + 1)

    return {
      value: spot,
      isFilled,
      number,
      label: t(
        isFilled ? 'voiceEffects.spots.recording' : 'voiceEffects.spots.empty',
        { number },
      ),
    }
  }),
)

const picker = useTemplateRef<{ $el: HTMLElement }>('picker')

function focusSelected() {
  picker.value?.$el.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
}

defineExpose({ focusSelected })
</script>

<template>
  <PrimeSelectButton
    ref="picker"
    v-model="selectedSpot"
    :options="options"
    optionLabel="label"
    optionValue="value"
    dataKey="value"
    :allowEmpty="false"
    :disabled="disabled"
    size="small"
    :aria-label="t('voiceEffects.spots.label')"
    data-testid="effects-spots"
  >
    <template #option="{ option }">
      <!-- Number and plus share one cell, so a spot keeps its width as it
           fills up -->
      <span
        class="grid min-w-6 place-items-center tabular-nums"
        aria-hidden="true"
      >
        <span
          class="col-start-1 row-start-1"
          :class="{ invisible: !option.isFilled }"
        >
          {{ option.number }}
        </span>
        <i
          class="pi pi-plus col-start-1 row-start-1 text-xs"
          :class="{ invisible: option.isFilled }"
        />
      </span>
      <span
        class="sr-only"
        :data-testid="`effects-spot-${option.value + 1}`"
        :data-filled="option.isFilled"
      >
        {{ option.label }}
      </span>
    </template>
  </PrimeSelectButton>
</template>
