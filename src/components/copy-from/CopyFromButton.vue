<script setup lang="ts">
import type { MenuItem } from 'primevue/menuitem'

import { formatClock } from '@/components/song-analyser/recorderFormat'
import { MAX_RECORDING_MS } from '@/components/song-analyser/useVoiceRecorder'

import type { CopySource } from './useCopyFrom'

/*
 * Lists the recordings in the other programs, to copy one here. Only shown
 * where there are any.
 */
type Props = {
  sources: readonly CopySource[]
  /* There is no empty place to copy to */
  isFull?: boolean
  isCopying?: boolean
  disabled?: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  copyFrom: [source: CopySource]
}>()

const { t, locale } = useI18n()

const menu = useTemplateRef('menu')
const button = useTemplateRef<{ $el: HTMLElement }>('button')

const numberFormat = computed(() => new Intl.NumberFormat(locale.value))

function labelOf({ program, index, lengthMs, isTooLong }: CopySource) {
  const number = numberFormat.value.format(index + 1)
  const name = t(
    program === 'choirMaker'
      ? 'choirMaker.track'
      : 'songAnalyser.spots.recording',
    { number },
  )
  if (isTooLong) {
    return t('copyFrom.tooLongItem', {
      recording: name,
      seconds: numberFormat.value.format(MAX_RECORDING_MS / 1000),
    })
  }

  return lengthMs === null ? name : `${name} · ${formatClock(lengthMs)}`
}

/* The menu doesn't always hand the focus back, and the button may go once the
 * copy is in, so focus is on it before that */
function pick(source: CopySource) {
  button.value?.$el.focus({ preventScroll: true })
  emit('copyFrom', source)
}

const items = computed<MenuItem[]>(() => {
  if (props.isFull) return [{ label: t('copyFrom.full'), disabled: true }]

  const programs = [...new Set(props.sources.map(({ program }) => program))]

  return programs.map((program) => ({
    label: t(`home.programs.${program}.name`),
    items: props.sources
      .filter((source) => source.program === program)
      .map((source) => ({
        label: labelOf(source),
        disabled: source.isTooLong,
        command: () => pick(source),
      })),
  }))
})

/* Not PrimeVue's loading while copying: that disables it, which drops focus */
function toggleMenu(event: Event) {
  if (!props.isCopying) menu.value?.toggle(event)
}
</script>

<template>
  <PrimeButton
    ref="button"
    :label="t('copyFrom.label')"
    :icon="isCopying ? 'pi pi-spinner pi-spin' : 'pi pi-copy'"
    size="small"
    severity="secondary"
    rounded
    :disabled="disabled"
    :aria-busy="isCopying"
    aria-haspopup="menu"
    data-testid="copy-from"
    @click="toggleMenu"
  />
  <PrimeMenu ref="menu" :model="items" popup data-testid="copy-from-menu" />
</template>
