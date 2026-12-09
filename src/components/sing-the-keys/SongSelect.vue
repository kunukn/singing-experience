<script setup lang="ts">
import {
  DEFAULT_SONG_ID,
  groupSongIdsByDifficulty,
  SONG_IDS,
  SONG_KINDS,
  songKindOf,
  TRAINING_IDS,
  type SongId,
  type SongKind,
} from './singTheKeysSongs'

/* Picks the song. A Songs | Training switch says up front that there are
 * training drills too, and the select lists only the chosen side, grouped by
 * difficulty (easy first). Songs run A to Z by translated title inside a
 * group, so the order follows the active language; drills keep their practice
 * order, as each builds on the one before. */
type Props = {
  disabled?: boolean
}

const props = defineProps<Props>()

const songId = defineModel<SongId>('songId', { required: true })

const { t, locale } = useI18n()

/* The last pick on each side, so switching back returns to it. Kept for the
 * visit only: the side itself follows the stored song, and a test page must
 * not write to storage. */
const lastPick = reactive<Record<SongKind, SongId>>({
  songs: DEFAULT_SONG_ID,
  training: TRAINING_IDS[0],
})
watch(
  songId,
  (id) => {
    lastPick[songKindOf(id)] = id
  },
  { immediate: true },
)

/* Follows the song instead of being stored, so it can never disagree with it */
const kind = computed<SongKind>({
  get: () => songKindOf(songId.value),
  set: (next) => {
    songId.value = lastPick[next]
  },
})

const kindOptions = computed(() =>
  SONG_KINDS.map((value) => ({
    label: t(
      value === 'songs' ? 'singTheKeys.songsMode' : 'singTheKeys.training',
    ),
    value,
  })),
)

const songTitle = (id: SongId) => t(`singTheKeys.songs.${id}`)

const songGroups = computed(() =>
  groupSongIdsByDifficulty(kind.value).map(({ difficulty, songIds }) => {
    const items = songIds.map((id) => ({ label: songTitle(id), value: id }))

    return {
      label: t(`generic.difficulty_${difficulty}`),
      items:
        kind.value === 'songs'
          ? items.toSorted((a, b) =>
              a.label.localeCompare(b.label, locale.value),
            )
          : items,
    }
  }),
)
</script>

<template>
  <div class="flex items-center gap-2">
    <PrimeSelectButton
      v-model="kind"
      :options="kindOptions"
      optionLabel="label"
      optionValue="value"
      :allowEmpty="false"
      size="small"
      :disabled="props.disabled"
      :aria-label="t('singTheKeys.songKind')"
      data-testid="sing-the-keys-song-kind"
    />
    <!-- As wide as the longest title, whichever is picked: sized to the
         shown title, the select grew and shrank with every pick, and the
         centred settings row shifted with it. The #value slot below stacks
         every title (both sides) in one grid cell; the hidden ones still take
         up room. Phones cap the width and end a long title in "…". -->
    <PrimeSelect
      v-model="songId"
      class="max-w-[55vw] md:max-w-none"
      :options="songGroups"
      optionLabel="label"
      optionValue="value"
      optionGroupLabel="label"
      optionGroupChildren="items"
      size="small"
      scrollHeight="370px"
      :disabled="props.disabled"
      :ariaLabel="t('singTheKeys.song')"
    >
      <template #value="{ value }">
        <span class="grid grid-cols-[minmax(0,1fr)]">
          <span class="truncate [grid-area:1/1]">{{ songTitle(value) }}</span>
          <span
            v-for="id in SONG_IDS"
            :key="id"
            class="invisible [grid-area:1/1]"
            aria-hidden="true"
            >{{ songTitle(id) }}</span
          >
        </span>
      </template>
      <template #optiongroup="{ index, option }">
        <div
          class="song-option-group flex items-center"
          :class="{ 'mt-4': index !== 0 }"
        >
          {{ option.label }}
        </div>
      </template>
    </PrimeSelect>
  </div>
</template>

<style scoped>
.song-option-group {
  color: var(--p-primary-color);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
</style>
