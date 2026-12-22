// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { DARK_MODE_STORAGE_KEY } from '@/composables/useDarkMode'

/*
 * Registry of every localStorage key the app writes. Keys are not migrated:
 * renaming one resets that setting, and "Reset to defaults" in the settings
 * panel (resetStoredSettings) clears anything stale. That reset finds settings
 * by the `syng.` prefix, so a key outside it would survive a reset — the
 * prefix test below guards that. Renaming or adding a key fails this test;
 * update the list below to match.
 */
const STORAGE_KEYS = [
  'syng.celebrationsEnabled',
  'syng.choirMakerBeatSound',
  'syng.choirMakerBpm',
  'syng.choirMakerChart',
  'syng.choirMakerHearTracks',
  'syng.choirMakerRoom',
  'syng.choirMakerRoomAmount',
  'syng.choirMakerSpeed',
  'syng.circleOfFifthsDifficulty',
  'syng.circleOfFifthsDirection',
  'syng.circleOfFifthsHoldDurationSec',
  'syng.circleOfFifthsMode',
  'syng.circleOfFifthsOctaveShift',
  'syng.circleOfFifthsView',
  'syng.clarityThreshold',
  'syng.darkMode',
  'syng.doReMiDifficulty',
  'syng.duetEnabled',
  'syng.durationSec',
  'syng.focusLevelGuideSeen',
  'syng.gameCentsEnabled',
  'syng.graceKellyBarHighlight',
  'syng.graceKellyBpm',
  'syng.graceKellyHarmonyVoices',
  'syng.graceKellyMelodyGuide',
  'syng.graceKellyMetronome',
  'syng.graceKellyShowAllParts',
  'syng.graceKellyStartToneMidi',
  'syng.graceKellyToneLabels',
  'syng.graceKellyVozIndex',
  'syng.guitarAccidentals',
  'syng.guitarSameTones',
  'syng.guitarScaleMode',
  'syng.guitarScaleRoot',
  'syng.guitarToneLabelMode',
  'syng.guitarTuning',
  'syng.highScores',
  'syng.keyboardHints',
  'syng.myVoiceRange',
  'syng.noiseGate',
  'syng.notesBpm',
  'syng.notesClefIndex',
  'syng.notesIncludeAccidentals',
  'syng.notesToneLabelMode',
  'syng.pianoAccidentals',
  'syng.pianoNoteLog',
  'syng.pianoScaleMode',
  'syng.pianoScaleRoot',
  'syng.pianoToneLabelMode',
  'syng.noteRushDifficulty',
  'syng.noteRushDurationSec',
  'syng.noteRushHoldDurationSec',
  'syng.pitchSnap',
  'syng.playbackVolume',
  'syng.previewEnabled',
  'syng.rangeIndex',
  'syng.saveRecordings',
  'syng.scaleDetectorInputMode',
  'syng.scaleMode',
  'syng.sensitivity',
  'syng.showDoReMiTarget',
  'syng.showSingToneTarget',
  'syng.singFlyDifficulty',
  'syng.singFlyGameDurationSec',
  'syng.singTheKeysBeatLines',
  'syng.singTheKeysHitEffects',
  'syng.singTheKeysMetronome',
  'syng.singTheKeysSongId',
  'syng.singTheKeysSpeed',
  'syng.singTheKeysStartOffset',
  'syng.singToneDurationSec',
  'syng.singToneRounds',
  'syng.melodyWriterAbcExpanded',
  'syng.melodyWriterBpm',
  'syng.melodyWriterClef',
  'syng.melodyWriterClick',
  'syng.melodyWriterGrid',
  'syng.melodyWriterInput',
  'syng.melodyWriterPianoExpanded',
  'syng.melodyWriterToneLabelMode',
  'syng.songAnalyserSpot',
  'syng.startOffset',
  'syng.toneMode',
  'syng.tunerReferencePitch',
  'syng.voiceEffectsAmount',
  'syng.voiceEffectsAutotune',
  'syng.voiceEffectsBass',
  'syng.voiceEffectsCartoon',
  'syng.voiceEffectsEffect',
  'syng.voiceEffectsFineTune',
  'syng.voiceEffectsNotesMap',
  'syng.voiceEffectsRoom',
  'syng.voiceEffectsRoomAmount',
  'syng.voiceEffectsSpeed',
  'syng.voiceEffectsSpot',
  'syng.voiceEffectsTranspose',
  'syng.voiceEffectsTreble',
  'syng.voiceEffectsVoiceColour',
  'syng.voiceRangeFamousSingers',
  'syng.voiceRangeSlots',
  'syng.voiceRangeSlotsExpanded',
  'syng.voiceRecorderBitDepth',
  'syng.voiceRecorderLiveNotes',
  'syng.voiceTypeRibbon',
  'syng.warmup.durationSec',
  'syng.warmup.patternId',
  'syng.warmup.semitoneStep',
  'syng.warmup.sequenceCount',
  'syng.warmup.startOffset',
]

/* Composables that persist under a key their caller supplies. The key itself
 * is a literal at each call site, so scanning these names finds it. */
const KEY_TAKING_CALLS = [
  'useLocalStorage',
  'useVoiceRangeIndex',
  'useToneLabelMode',
  'useAccidentalStyle',
  'useVoiceRangeSlots',
]

/* The only places useLocalStorage may be called with a non-literal key: the
 * wrappers above (scanned via their call sites) and useDarkMode, which
 * holds its key in a module constant. A new entry here would be a key the
 * scan cannot see — add the file only alongside a way to resolve its key. */
const DYNAMIC_KEY_CALLERS = [
  '/src/components/voice-range-finder/useVoiceRangeSlots.ts',
  '/src/composables/accidentalStyle.ts',
  '/src/composables/toneLabelMode.ts',
  '/src/composables/useDarkMode.ts',
  '/src/composables/useVoiceRangeIndex.ts',
]

/* Keys the scan cannot reach because they are never written as a literal at a
 * call site. Imported from the module that writes them, so a rename there
 * shows up here instead of passing against a copy. */
const DYNAMIC_ONLY_KEYS = [DARK_MODE_STORAGE_KEY]

const sourceFiles = import.meta.glob('/src/**/*.{ts,vue}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const productionFiles = Object.entries(sourceFiles).filter(
  ([path]) => !path.includes('.test.') && !path.endsWith('.d.ts'),
)

describe('localStorage keys', () => {
  test('every key used in src is registered', () => {
    const pattern = new RegExp(
      `(?:${KEY_TAKING_CALLS.join('|')})(?:<[^>]*>)?\\(\\s*'([^']+)'`,
      'g',
    )

    const foundKeys = new Set(DYNAMIC_ONLY_KEYS)
    for (const [, source] of productionFiles) {
      for (const match of source.matchAll(pattern)) foundKeys.add(match[1])
    }

    expect([...foundKeys].sort()).toEqual([...STORAGE_KEYS].sort())
  })

  test('only known wrappers call useLocalStorage with a non-literal key', () => {
    /* A first argument that is not a quote means the key comes from a variable,
     * so the scan above cannot resolve it. No `g` flag — `test()` on a global
     * regex carries `lastIndex` between calls and would skip files. */
    const dynamicCall = /useLocalStorage(?:<[^>]*>)?\(\s*[^'\s]/

    const callers = productionFiles
      .filter(([, source]) => dynamicCall.test(source))
      .map(([path]) => path)
      .sort()

    expect(callers).toEqual(DYNAMIC_KEY_CALLERS)
  })

  test('every key is prefixed with syng.', () => {
    expect(STORAGE_KEYS.filter((key) => !key.startsWith('syng.'))).toEqual([])
  })
})
