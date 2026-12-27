<script setup lang="ts">
import { dailyWarmUpPrograms, startHerePrograms } from '@/constants/programs'
import { midiToNoteLabel } from '@/utils/noteUtils'

const { t } = useI18n()
const { myVoiceRange, hasFoundVoiceRange } = useMyVoiceRange()

const myRangeLabel = computed(() => {
  if (!hasFoundVoiceRange.value) return null

  const { midiMin, midiMax } = myVoiceRange.value

  return `${midiToNoteLabel(midiMin).label}–${midiToNoteLabel(midiMax).label}`
})

const shownPrograms = computed(() =>
  hasFoundVoiceRange.value ? dailyWarmUpPrograms : startHerePrograms,
)
</script>

<template>
  <section
    class="w-full"
    aria-labelledby="start-here-title"
    :data-returning="hasFoundVoiceRange"
  >
    <h2
      id="start-here-title"
      class="mb-3 text-lg font-semibold text-(--p-text-muted-color)"
    >
      {{
        t(
          hasFoundVoiceRange
            ? 'home.startHere.returningTitle'
            : 'home.startHere.title',
        )
      }}
    </h2>
    <ol class="grid gap-3 md:grid-cols-3">
      <li v-for="program in shownPrograms" :key="program.route">
        <CardLink :to="program.route" class="h-full">
          <PrimeCard class="start-here-card h-full">
            <template #content>
              <div class="flex items-start gap-3">
                <component :is="program.icon" class="size-12 shrink-0" />
                <div class="min-w-0">
                  <div class="text-base font-semibold">
                    {{ t(`home.programs.${program.key}.name`) }}
                  </div>
                  <div
                    v-if="program.key === 'voiceRangeFinder' && myRangeLabel"
                    class="text-sm text-(--p-text-muted-color)"
                    data-testid="my-range"
                  >
                    {{ myRangeLabel }}
                  </div>
                </div>
              </div>
            </template>
          </PrimeCard>
        </CardLink>
      </li>
    </ol>
  </section>
</template>

<style scoped lang="css">
/* Tighter than a full program card: three of these share one row from md up.
   The start side keeps the full card padding, so the icons line up with the hero cards below */
.start-here-card :deep(.p-card-body) {
  padding: 0.75rem;
  padding-inline-start: 1.25rem;
}
</style>
