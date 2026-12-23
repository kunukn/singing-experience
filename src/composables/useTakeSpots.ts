import { MAX_TAKES } from '@/components/song-analyser/takeStorage'
import type { Take } from '@/components/song-analyser/useVoiceRecorder'

/* A take with what the program keeps beside it, such as a trim or an analysis */
type SpotContent = { take: Take }

type TakeSpotsOptions<Content extends SpotContent> = {
  /* Stored by the program with `listenToStorageChanges: false`: a pick in one
   * tab would send a recording running in another to the wrong spot. */
  selectedSpot: Ref<number>
  /* What goes in a spot with a take just recorded or opened */
  fromNewTake: (take: Take) => Content
  save: (spot: number, content: Content) => void
  load: (spot: number) => Promise<Content | null>
  remove: (spot: number) => void
}

function isSpot(value: number) {
  return Number.isInteger(value) && value >= 0 && value < MAX_TAKES
}

/*
 * A program's takes, for its store. There is a spot for each of MAX_TAKES takes
 * and one rule: a new take goes into the picked spot, over what was there. The
 * first spot is picked until the singer picks another, so only one take is kept
 * unless they ask for more.
 *
 * The takes live in memory, so they survive moving around the app, and a copy is
 * saved in the background to survive reloads where the browser allows it and the
 * singer's Save recordings setting is on. Saving is never awaited: memory stays
 * the source of truth, so a storage failure can't reach the singer.
 *
 * Shallow because a Blob and typed arrays have nothing to gain from deep
 * proxies.
 */
export function useTakeSpots<Content extends SpotContent>({
  selectedSpot,
  fromNewTake,
  save,
  load,
  remove,
}: TakeSpotsOptions<Content>) {
  const { isSaveRecordingsEnabled } = useSettings()

  /* Replaced whole on every change, never written into */
  const spots = shallowRef<readonly (Content | null)[]>(
    Array.from({ length: MAX_TAKES }, () => null),
  )
  /* What the newest take was recorded over, for Keep both. In memory only. */
  const replaced = shallowRef<{ spot: number; content: Content } | null>(null)

  /* Heal a value persisted by an older or hand-edited build. */
  if (!isSpot(selectedSpot.value)) selectedSpot.value = 0

  /* Spots given a new take or cleared since the page loaded, so a slow
   * restore can't overwrite a newer decision. */
  const changedSpots = new Set<number>()
  let restoring: Promise<void> | null = null

  const selected = computed(() => spots.value[selectedSpot.value])
  const take = computed(() => selected.value?.take ?? null)
  const filledSpots = computed(() =>
    spots.value.map((content) => content !== null),
  )
  /* Offered where it happened, while there is a spot to move the new take to */
  const canKeepBoth = computed(
    () =>
      replaced.value?.spot === selectedSpot.value &&
      filledSpots.value.includes(false),
  )

  /* Where a copy goes, so it never replaces a take: the picked spot when it is
   * empty, or else the first empty one. null: all are taken. */
  const freeSpot = computed(() => {
    if (!filledSpots.value[selectedSpot.value]) return selectedSpot.value

    const spot = filledSpots.value.indexOf(false)

    return spot === -1 ? null : spot
  })

  function writeSpot(spot: number, content: Content | null) {
    spots.value = spots.value.with(spot, content)
  }

  function fillSpot(spot: number, content: Content) {
    changedSpots.add(spot)
    writeSpot(spot, content)
    if (isSaveRecordingsEnabled.value) save(spot, content)
  }

  /* Changes what is kept beside the picked take. Saving it is up to the
   * program: saving the whole spot would rewrite the audio. */
  function updateSelected(changes: Partial<Omit<Content, 'take'>>) {
    if (!selected.value) return

    writeSpot(selectedSpot.value, { ...selected.value, ...changes })
  }

  function setTake(newTake: Take, spot = selectedSpot.value) {
    const previous = spots.value[spot]
    replaced.value = previous ? { spot, content: previous } : null
    fillSpot(spot, fromNewTake(newTake))
  }

  /* Picks the spot it went to. false: there was none. */
  function addToFreeSpot(content: Content): boolean {
    const spot = freeSpot.value
    if (spot === null) return false

    replaced.value = null
    fillSpot(spot, content)
    selectedSpot.value = spot

    return true
  }

  /* As if the singer had picked an empty spot before recording: the old take
   * is back where it was, and the new one, still picked, is in a spot of its
   * own. */
  function keepBoth() {
    if (!canKeepBoth.value || !replaced.value) return

    const { spot, content: oldContent } = replaced.value
    const newContent = spots.value[spot]
    if (!newContent) return

    const newSpot = filledSpots.value.indexOf(false)
    replaced.value = null
    fillSpot(newSpot, newContent)
    selectedSpot.value = newSpot
    fillSpot(spot, oldContent)
  }

  /* The cleared spot stays picked, so the next take goes there. With nothing
   * left, it starts over from the first. */
  function clear() {
    const spot = selectedSpot.value
    changedSpots.add(spot)
    writeSpot(spot, null)
    if (replaced.value?.spot === spot) replaced.value = null
    if (!filledSpots.value.includes(true)) selectedSpot.value = 0
    remove(spot)
  }

  async function restoreSpot(spot: number) {
    const content = await load(spot)
    if (content && !changedSpots.has(spot)) writeSpot(spot, content)
  }

  /* Once per page load: later visits already have the takes in memory. Another
   * program may have asked first, to copy from here, so every caller waits for
   * the same restore. */
  function restore(): Promise<void> {
    restoring ??= restoreAll()

    return restoring
  }

  async function restoreAll() {
    /* Off: any saved copy is deleted by useSavedRecordingsCleanup */
    if (!isSaveRecordingsEnabled.value) return

    /* The picked take first: it is the one on screen */
    const pickedSpot = selectedSpot.value
    await restoreSpot(pickedSpot)
    for (const spot of spots.value.keys()) {
      if (spot !== pickedSpot) await restoreSpot(spot)
    }

    /* Nothing in the picked spot: show a take that is there, unless the
     * singer has done something in the meantime */
    const firstFilled = filledSpots.value.indexOf(true)
    if (
      firstFilled !== -1 &&
      take.value === null &&
      changedSpots.size === 0 &&
      selectedSpot.value === pickedSpot
    ) {
      selectedSpot.value = firstFilled
    }
  }

  /* Switching on saves the takes already in memory. Switching off leaves them
   * there; useSavedRecordingsCleanup deletes the saved copies for every
   * program, opened or not. */
  watch(isSaveRecordingsEnabled, (isEnabled) => {
    if (!isEnabled) return

    for (const [spot, content] of spots.value.entries()) {
      if (content) save(spot, content)
    }
  })

  return {
    spots,
    selected,
    take,
    filledSpots,
    canKeepBoth,
    freeSpot,
    updateSelected,
    setTake,
    addToFreeSpot,
    keepBoth,
    clear,
    restore,
  }
}
