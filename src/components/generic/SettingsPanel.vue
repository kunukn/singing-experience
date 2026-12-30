<script setup lang="ts">
import {
  CLARITY_STEP,
  MAX_CLARITY_THRESHOLD,
  MAX_PLAYBACK_VOLUME,
  MIN_CLARITY_THRESHOLD,
  MIN_PLAYBACK_VOLUME,
  PLAYBACK_VOLUME_STEP,
} from '@/composables/useSettings'
import { isGameRoute } from '@/constants/programs'
import { isLocalhost } from '@/utils/isLocalhost'
import { resetStoredSettings } from '@/utils/resetStoredSettings'
/* Explicit import: the bundled PrimeVueResolver only knows the deprecated
 * `Sidebar`, not v4's `Drawer`, so `<PrimeDrawer>` won't auto-resolve. */
import Drawer from 'primevue/drawer'

const { t } = useI18n()
const {
  clarityThreshold,
  isPreviewEnabled,
  isCelebrationsEnabled,
  isSaveRecordingsEnabled,
  isGameCentsEnabled,
  playbackVolume,
} = useSettings()
const { state: micPermission } = useMicrophonePermission()
const { isDark, toggleDark } = useDarkMode()
const isRtl = useIsRtl()
const route = useRoute()

/* Only the games read it, so a singer in a tool never meets a switch that
 * seems to do nothing there. */
const isOnGamePage = computed(() => isGameRoute(route.path))

const showSettings = ref(false)

/* Reset wipes every program's settings, so it asks once before doing it. */
const isConfirmingReset = ref(false)

watch(showSettings, (isOpen) => {
  if (!isOpen) isConfirmingReset.value = false
})

/* Drawer position is physical; open from the inline-end side so it
 * mirrors correctly in RTL (Arabic). */
const drawerPosition = computed(() => (isRtl.value ? 'left' : 'right'))

const clarityPercent = computed(() => Math.round(clarityThreshold.value * 100))
const playbackVolumePercent = computed(() =>
  Math.round(playbackVolume.value * 100),
)

/* Below full volume the settings button shows the level, on every page, so a
 * singer who turned it down and forgot knows why the app sounds quiet. */
const isVolumeLowered = computed(
  () => playbackVolume.value < MAX_PLAYBACK_VOLUME,
)
/* Two waves in the top half of the slider, one in the bottom half, and the
 * silent cross at 0% */
const volumeWaves = computed(() => {
  if (playbackVolume.value === 0) return 0

  return playbackVolume.value > 0.5 ? 2 : 1
})
const settingsButtonLabel = computed(() =>
  isVolumeLowered.value
    ? t('settings.titleWithVolume', { percent: playbackVolumePercent.value })
    : t('settings.title'),
)

function reloadPage() {
  window.location.reload()
}

/* Clears every stored setting (the language and Save recordings stay), then
 * reloads so nothing still held in memory writes an old value back. Dark mode
 * falls back to the OS preference on the fresh load. */
function onReset() {
  resetStoredSettings()
  reloadPage()
}

const appVersion = import.meta.env.VITE_APP_VERSION

const REPO_URL = 'https://github.com/kunukn/singing-experience'
</script>

<template>
  <PrimeButton
    :aria-label="settingsButtonLabel"
    :title="settingsButtonLabel"
    text
    rounded
    severity="secondary"
    size="default"
    class="max-h-10 md:aspect-auto"
    :class="{ 'aspect-square': !isVolumeLowered }"
    @click="showSettings = true"
  >
    <span class="inline-flex items-center gap-2">
      <!-- PrimeVue's unlayered `.pi { font-size: var(--p-icon-size) }` beats
        Tailwind's text-* utilities, so resize via the token. 20px at every
        width, matching the toggle icons beside their labels. -->
      <i class="pi pi-cog [--p-icon-size:1.25rem]" />
      <span class="hidden text-sm md:inline">{{ t('settings.title') }}</span>
      <!-- The icon keeps its 24-unit grid, so its waves end short of its edge:
           ~5px of air with one wave at size-4, ~2px with two or with the
           silent cross. The gap tops those up so the number sits the same
           distance from all three. -->
      <span
        v-if="isVolumeLowered"
        class="inline-flex items-center text-xs font-medium tabular-nums"
        :class="volumeWaves === 1 ? 'gap-0' : 'gap-0.75'"
        data-testid="settings-volume-tag"
      >
        <VolumeIcon :waves="volumeWaves" class="size-4" />
        <span>{{ playbackVolumePercent }}%</span>
      </span>
    </span>
  </PrimeButton>

  <Drawer
    v-model:visible="showSettings"
    :position="drawerPosition"
    :header="t('settings.title')"
    blockScroll
    :pt="{ content: { class: 'pb-2!' } }"
  >
    <!-- The drawer's own content box is the scroller, so the version and
         source link at the end scroll with the settings rather than staying
         pinned. mt-auto on the buttons keeps them at the bottom when short. -->
    <div class="flex min-h-full flex-col gap-6">
      <div class="flex flex-col gap-2">
        <label class="font-medium">{{ t('settings.language') }}</label>
        <LanguageSwitcher />
      </div>

      <div class="flex items-center justify-between">
        <label
          for="preview-sound-toggle"
          class="font-medium"
          :class="{ 'opacity-50': micPermission === 'denied' }"
        >
          {{ t('generic.previewSoundLabel') }}
        </label>
        <div class="flex items-center gap-2">
          <PrimeToggleSwitch
            v-model="isPreviewEnabled"
            inputId="preview-sound-toggle"
            :disabled="micPermission === 'denied'"
            :aria-label="t('generic.previewSoundLabel')"
          />
          <i
            class="pi pi-microphone transition-opacity"
            :class="isPreviewEnabled ? 'opacity-100' : 'opacity-50'"
            aria-hidden="true"
          />
        </div>
      </div>

      <div class="flex items-center justify-between">
        <label for="celebrations-toggle" class="font-medium">
          {{ t('settings.celebrations') }}
        </label>
        <div class="flex items-center gap-2">
          <PrimeToggleSwitch
            v-model="isCelebrationsEnabled"
            inputId="celebrations-toggle"
            :aria-label="t('settings.celebrations')"
            data-testid="settings-celebrations"
          />
          <i
            class="pi pi-sparkles transition-opacity"
            :class="isCelebrationsEnabled ? 'opacity-100' : 'opacity-50'"
            aria-hidden="true"
          />
        </div>
      </div>

      <div v-if="isOnGamePage" class="flex flex-col gap-1">
        <div class="flex items-center justify-between">
          <label for="game-cents-toggle" class="font-medium">
            {{ t('settings.gameCents.label') }}
          </label>
          <div class="flex items-center gap-2">
            <PrimeToggleSwitch
              v-model="isGameCentsEnabled"
              inputId="game-cents-toggle"
              :aria-label="t('settings.gameCents.label')"
              :pt="{
                input: { 'aria-describedby': 'game-cents-description' },
              }"
              data-testid="settings-game-cents"
            />
            <!-- No PrimeIcon for cents, so the sign itself, sized and
                 centred in the 1em box the icons beside it use -->
            <span
              class="w-[1em] text-center leading-none font-semibold transition-opacity"
              :class="isGameCentsEnabled ? 'opacity-100' : 'opacity-50'"
              aria-hidden="true"
              >¢</span
            >
          </div>
        </div>
        <p
          id="game-cents-description"
          class="text-sm text-(--p-text-muted-color)"
        >
          {{ t('settings.gameCents.description') }}
        </p>
      </div>

      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between">
          <label for="save-recordings-toggle" class="font-medium">
            {{ t('settings.saveRecordings.label') }}
          </label>
          <div class="flex items-center gap-2">
            <PrimeToggleSwitch
              v-model="isSaveRecordingsEnabled"
              inputId="save-recordings-toggle"
              :aria-label="t('settings.saveRecordings.label')"
              :pt="{
                input: {
                  'aria-describedby': 'save-recordings-description',
                },
              }"
              data-testid="settings-save-recordings"
            />
            <i
              class="pi pi-save transition-opacity"
              :class="isSaveRecordingsEnabled ? 'opacity-100' : 'opacity-50'"
              aria-hidden="true"
            />
          </div>
        </div>
        <p
          id="save-recordings-description"
          class="text-sm text-(--p-text-muted-color)"
        >
          {{ t('settings.saveRecordings.description') }}
        </p>
      </div>

      <div class="flex items-center justify-between">
        <label for="dark-mode-toggle" class="font-medium">
          {{ t('generic.toggleDarkMode') }}
        </label>
        <div class="flex items-center gap-2">
          <PrimeToggleSwitch
            :modelValue="isDark"
            inputId="dark-mode-toggle"
            :aria-label="t('generic.toggleDarkMode')"
            @update:modelValue="toggleDark"
          />
          <i :class="isDark ? 'pi pi-moon' : 'pi pi-sun'" aria-hidden="true" />
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <label class="font-medium">
          {{ t('settings.playbackVolume.label') }}
        </label>
        <p class="text-sm text-(--p-text-muted-color)">
          {{ t('settings.playbackVolume.description') }}
        </p>
        <SteppedSlider
          v-model="playbackVolume"
          :min="MIN_PLAYBACK_VOLUME"
          :max="MAX_PLAYBACK_VOLUME"
          :step="PLAYBACK_VOLUME_STEP"
          :aria-label="t('settings.playbackVolume.label')"
          :pt="{
            handle: { 'aria-valuetext': `${playbackVolumePercent}%` },
          }"
          class="mt-2"
          data-testid="settings-playback-volume"
        />
        <!-- Grid, not justify-between: the value sits in the exact centre
             whatever the end labels' widths, and a long label wraps in its
             own column instead of running under the value. -->
        <div
          class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 text-(--p-text-muted-color)"
        >
          <VolumeIcon :waves="0" class="size-5 justify-self-start" />
          <span class="text-xs font-medium text-(--p-text-color)"
            >{{ playbackVolumePercent }}%</span
          >
          <VolumeIcon class="size-5 justify-self-end" />
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <label class="font-medium">
          {{ t('settings.micSensitivity.label') }}
        </label>
        <p class="text-sm text-(--p-text-muted-color)">
          {{ t('settings.micSensitivity.description') }}
        </p>
        <SteppedSlider
          v-model="clarityThreshold"
          :min="MIN_CLARITY_THRESHOLD"
          :max="MAX_CLARITY_THRESHOLD"
          :step="CLARITY_STEP"
          :aria-label="t('settings.micSensitivity.label')"
          class="mt-2"
        />
        <div
          class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 text-xs text-(--p-text-muted-color)"
        >
          <span class="text-start">{{
            t('settings.micSensitivity.forgiving')
          }}</span>
          <span class="font-medium text-(--p-text-color)"
            >{{ clarityPercent }}%</span
          >
          <span class="text-end">{{
            t('settings.micSensitivity.strict')
          }}</span>
        </div>
      </div>

      <FullscreenToggle />

      <div class="mt-auto flex flex-col gap-2">
        <template v-if="isConfirmingReset">
          <p class="text-sm text-(--p-text-muted-color)">
            {{ t('settings.resetConfirm') }}
          </p>
          <div class="flex gap-2">
            <PrimeButton
              severity="secondary"
              text
              size="small"
              class="flex-1"
              :label="t('settings.resetCancel')"
              @click="isConfirmingReset = false"
            />
            <PrimeButton
              severity="danger"
              size="small"
              class="flex-1"
              :label="t('settings.resetToDefaults')"
              data-testid="settings-reset-confirm"
              @click="onReset"
            />
          </div>
        </template>

        <PrimeButton
          v-else
          severity="secondary"
          outlined
          size="small"
          data-testid="settings-reset"
          @click="isConfirmingReset = true"
        >
          {{ t('settings.resetToDefaults') }}
        </PrimeButton>

        <PrimeButton
          severity="secondary"
          outlined
          size="small"
          icon="pi pi-refresh"
          :label="t('settings.reload')"
          :aria-label="t('settings.reload')"
          @click="reloadPage"
        />
      </div>

      <div
        class="flex flex-col items-end justify-center gap-3 text-xs leading-none text-(--p-text-muted-color)"
      >
        <!-- The drawer outlives the page, so the link closes it -->
        <RouterLink
          v-if="isLocalhost"
          to="/_debug"
          class="-my-2 -ms-2 py-2 ps-2 hover:text-(--p-text-color)"
          data-testid="settings-debug-pages"
          @click="showSettings = false"
        >
          Debug pages
        </RouterLink>
        <p>{{ t('settings.version') }}: {{ appVersion }}</p>
        <!-- Padding cancelled by a negative margin: a 32px tap target with no
             layout change. Only 8px of drawer padding below, so no taller. -->
        <a
          :href="REPO_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="-my-2 -ms-2 flex items-center gap-2 py-2 ps-2 hover:text-(--p-text-color)"
        >
          <GitHubIcon :size="16" />
          {{ t('settings.sourceCode') }}
          <span class="sr-only">{{ t('settings.opensInNewTab') }}</span>
        </a>
      </div>
    </div>
  </Drawer>
</template>
