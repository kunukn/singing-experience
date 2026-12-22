/* Every setting the app stores starts with this — storageKeys.test.ts
 * enforces it, so clearing by prefix reaches all of them and nothing else. */
const SETTINGS_PREFIX = 'syng.'

/* Survive a reset. The language: dropping back to English could leave someone
 * unable to read the app to set it again. Best scores: they are progress, not
 * a setting, and have their own Clear button on the records page. Save
 * recordings: a privacy choice, so a reset must not quietly start saving
 * someone's voice again. Voice Layers' tempo: the saved tracks were recorded to
 * it, and it can't be picked again while there are any. */
const KEPT_KEYS = new Set([
  'syng.locale',
  'syng.highScores',
  'syng.saveRecordings',
  'syng.voiceLayersBpm',
])

/*
 * Removes every stored setting, including keys left behind by renames, so the
 * app starts from its defaults on the next load. Callers reload afterwards:
 * settings already read into memory would otherwise write their old values
 * straight back.
 */
export function resetStoredSettings(
  storage: Pick<Storage, 'length' | 'key' | 'removeItem'> = localStorage,
) {
  /* Collect first — removing while iterating shifts the indices. */
  const keys: string[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key?.startsWith(SETTINGS_PREFIX) && !KEPT_KEYS.has(key)) keys.push(key)
  }

  for (const key of keys) storage.removeItem(key)
}
