import type { ProgramControlKey } from './programControls'

/* Words a program shows on screen, explained once in `glossary.<term>` */
export type GlossaryTerm =
  | 'note'
  | 'octave'
  | 'sharpFlat'
  | 'cents'
  | 'semitone'
  | 'hz'
  | 'clarity'
  | 'voiceParts'
  | 'voiceRange'
  | 'myRange'
  | 'songRange'
  | 'yourMelody'
  | 'notesUsed'
  | 'likelyKey'
  | 'soundProfile'
  | 'rangeUsed'
  | 'howSteady'
  | 'solfege'
  | 'scale'
  | 'key'
  | 'chord'
  | 'harmony'
  | 'staff'
  | 'bpm'
  | 'recordingQuality'
  | 'smallFile'

export type ProgramHelp = {
  /* How many `programHelp.<key>.stepN` strings exist, starting at step1 */
  stepCount: number
  terms: GlossaryTerm[]
  /* Toggles explained under "What the buttons do", in toolbar order */
  controls?: ProgramControlKey[]
  /* Listed controls that work differently here, so this program explains
   * them in its own words at `programHelp.<key>.controls.<control>` */
  ownControlText?: ProgramControlKey[]
  /* Popover heading; defaults to `home.programs.<key>.name` / `.description` */
  nameKey?: string
  descriptionKey?: string
}

/* Keyed by `Program.key` in programs.ts, plus `home` and `records` for the pages that aren't programs — the help button reads it by route */
export const programHelpByKey: Record<string, ProgramHelp> = {
  pitchDetector: {
    /* Steps 4 and 5 are its limits: Two singers splits the selected voice
     * range at its middle note (restCrossoverMidi) and then moves the split
     * between the two voices (stepCrossover), so each voice keeps to one side
     * and a shared note can't be told apart; and it hears one note
     * per voice, so chords go to the Tone Detector */
    stepCount: 5,
    terms: [
      'note',
      'octave',
      'sharpFlat',
      'cents',
      'hz',
      'clarity',
      'voiceParts',
    ],
    controls: ['seeMyVoice', 'duet', 'voiceTypes', 'focusLock'],
  },
  warmUp: {
    stepCount: 3,
    terms: ['note', 'semitone', 'voiceRange'],
    controls: ['seeMyVoice'],
  },
  voiceRangeFinder: {
    stepCount: 3,
    terms: ['note', 'octave', 'myRange', 'voiceParts'],
    controls: ['seeMyVoice'],
  },
  notes: {
    stepCount: 3,
    terms: ['note', 'octave', 'sharpFlat', 'staff'],
    controls: ['accidentals', 'seeMyVoice'],
  },
  piano: {
    stepCount: 3,
    terms: ['note', 'octave', 'scale', 'key'],
    controls: ['seeMyVoice', 'duet', 'keyHints', 'voiceTypes', 'noteLog'],
  },
  guitar: {
    stepCount: 3,
    terms: ['note', 'octave', 'scale', 'key'],
    controls: ['seeMyVoice', 'duet', 'sameTones'],
  },
  scaleDetector: {
    stepCount: 3,
    terms: ['note', 'scale', 'key', 'chord'],
    controls: ['seeMyVoice', 'keyHints'],
  },
  melodyWriter: {
    stepCount: 3,
    terms: ['note', 'staff', 'bpm'],
    controls: ['seeMyVoice', 'beat', 'keyHints'],
  },
  songAnalyser: {
    /* Step 4 names how many recordings fit: MAX_TAKES */
    stepCount: 4,
    terms: [
      'yourMelody',
      'note',
      'sharpFlat',
      'notesUsed',
      'likelyKey',
      'soundProfile',
      'rangeUsed',
      'howSteady',
      'recordingQuality',
      'smallFile',
    ],
    controls: ['seeMyVoice', 'liveNotes'],
  },
  voiceEffects: {
    /* Step 5 names how many recordings fit: MAX_TAKES */
    stepCount: 5,
    terms: ['recordingQuality', 'smallFile'],
    controls: ['seeMyVoice', 'liveNotes', 'autotune', 'cartoon'],
  },
  choirMaker: {
    /* Step 2 names how many tracks fit: MAX_TRACKS */
    stepCount: 7,
    terms: ['bpm', 'cents', 'semitone', 'harmony', 'smallFile'],
    controls: ['beat', 'hearTracks', 'liveNotes', 'seeMyVoice'],
  },
  toneDetector: { stepCount: 3, terms: ['note', 'octave', 'chord', 'harmony'] },
  voiceTuner: {
    /* Steps 4 and 5 are its limits: Two singers needs one voice either side
     * of C4 within C3–C5 (the crossover and range VoiceTunerPage uses), and it
     * hears one note per voice, so chords go to the Tone Detector */
    stepCount: 5,
    terms: ['note', 'octave', 'sharpFlat', 'cents', 'hz', 'clarity'],
    controls: ['seeMyVoice', 'duet'],
  },
  tuner: {
    stepCount: 3,
    terms: [
      'note',
      'octave',
      'sharpFlat',
      'cents',
      'semitone',
      'hz',
      'clarity',
    ],
  },
  singTone: {
    stepCount: 3,
    terms: ['note', 'cents', 'voiceRange'],
    controls: ['seeMyVoice', 'showNoteTarget', 'snap'],
  },
  doReMi: {
    stepCount: 3,
    terms: ['solfege', 'note', 'cents'],
    controls: ['seeMyVoice', 'showNoteTarget', 'snap'],
  },
  singTheKeys: {
    stepCount: 3,
    terms: ['note', 'songRange'],
    controls: ['seeMyVoice', 'lines', 'beat', 'snap', 'sparkles', 'keyHints'],
  },
  graceKelly: {
    stepCount: 3,
    terms: ['harmony', 'note', 'bpm'],
    controls: ['seeMyVoice', 'beat', 'barHighlight', 'melodyGuide'],
  },
  singFly: {
    stepCount: 3,
    terms: ['note', 'voiceRange'],
    controls: ['snap', 'seeMyVoice'],
    /* Snap moves the flyer too, so collisions and the score use it */
    ownControlText: ['snap'],
  },
  noteRush: {
    stepCount: 3,
    terms: ['note', 'voiceRange'],
    controls: ['seeMyVoice'],
  },
  circleOfFifths: {
    stepCount: 3,
    terms: ['solfege', 'key'],
    controls: ['seeMyVoice'],
  },
  singingTools: { stepCount: 3, terms: [] },
  singingGames: { stepCount: 3, terms: [] },
  home: {
    stepCount: 3,
    terms: [],
    nameKey: 'home.title',
    descriptionKey: 'home.subtitle',
  },
  records: {
    stepCount: 4,
    terms: [],
    nameKey: 'records.title',
    descriptionKey: 'programHelp.records.description',
  },
}
