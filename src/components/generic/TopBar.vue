<script setup lang="ts">
import { programByRoute, programStageByRoute } from '@/constants/programs'
import { isHighScoreGame } from '@/stores/useHighScoreStore'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { hue: brandMarkHue, refreshHue } = useBrandMarkHue()
const isHome = computed(() => route.path === '/')
const stage = computed(() => programStageByRoute.get(route.path))
const program = computed(() => programByRoute.get(route.path))
const isLandingPage = computed(() => route.meta.isLandingPage === true)
const isRecordsPage = computed(() => route.path === '/records')
/* Also on the games that keep a best score, so the board is one tap from an end screen. */
const shouldShowRecords = computed(
  () =>
    isLandingPage.value ||
    route.path === '/games' ||
    (program.value !== undefined && isHighScoreGame(program.value.key)),
)

/*
 * iOS doesn't always announce a mic grant, and this bar outlives the page that
 * asked for it, so check again on every page change.
 */
watch(() => route.path, refreshHue)

function goBack() {
  /* Follow real browser history when we have a previous in-app entry; otherwise fall back to home (covers deep links). */
  if (window.history.state?.back) router.back()
  else router.push('/')
}
</script>

<template>
  <header class="flex items-center justify-between px-4 py-1.5 md:py-3 lg:py-4">
    <div v-if="isHome" />
    <!-- Padding cancelled by negative margins: 40px tap targets that take the
         layout space, and look, like their content. The gap keeps the two
         targets from overlapping. -->
    <div v-else class="flex items-center gap-4">
      <button
        type="button"
        class="-mx-2 -my-2.5 flex items-center gap-1 px-2 py-2.5 text-(--p-text-muted-color) transition-colors hover:text-(--p-text-color)"
        @click="goBack"
      >
        <BackIcon class="h-4 w-auto rtl:-scale-x-100" />
        <span class="text-sm">{{ t('generic.back') }}</span>
      </button>
      <!-- Back follows history, which can be many steps from the landing page.
           Icon only at every width: a label here wraps the other labels, as
           the bar never grows past the page column. -->
      <RouterLink
        to="/"
        :aria-label="t('generic.home')"
        :title="t('generic.home')"
        class="-m-2 p-2 transition-opacity hover:opacity-75"
      >
        <BrandMarkIcon :hue="brandMarkHue" class="size-6" />
      </RouterLink>
    </div>
    <div v-if="program || stage" class="ms-3 me-auto flex items-center gap-2">
      <!-- Decorative, so it makes room for the controls below 360px -->
      <component
        :is="program.icon"
        v-if="program"
        class="size-6 shrink-0 max-[22.5rem]:hidden"
      />
      <ProgramStageTag v-if="stage" :stage />
    </div>
    <!-- No gap on phones: three icon buttons plus a long Back label and a
         stage tag overflow 320px otherwise. The 40px buttons still keep the
         icons apart. -->
    <div class="flex items-center gap-2 max-xs:gap-0">
      <LanguageSwitcher v-if="isLandingPage" class="me-2" />
      <RecordsButton v-if="shouldShowRecords" />
      <ProgramHelpButton v-if="program" :programKey="program.key" />
      <ProgramHelpButton v-else-if="isLandingPage" programKey="home" />
      <ProgramHelpButton v-else-if="isRecordsPage" programKey="records" />
      <SettingsPanel />
    </div>
  </header>
</template>
