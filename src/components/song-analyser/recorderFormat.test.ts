import { describe, expect, test } from 'vitest'

import {
  fileExtensionFor,
  formatFileSize,
  takeFileName,
} from './recorderFormat'

describe('recorderFormat', () => {
  test.each([
    { mimeType: 'audio/mp4;codecs=mp4a.40.2', expected: 'm4a' },
    { mimeType: 'audio/webm;codecs=opus', expected: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', expected: 'ogg' },
    { mimeType: 'audio/wav', expected: 'wav' },
    { mimeType: 'audio/x-wav', expected: 'wav' },
    { mimeType: 'audio/x-m4a', expected: 'm4a' },
    { mimeType: 'audio/mpeg', expected: 'mp3' },
    { mimeType: 'audio/flac', expected: 'flac' },
    { mimeType: 'audio/x-flac', expected: 'flac' },
    { mimeType: 'audio/aac', expected: 'aac' },
  ])('maps $mimeType to .$expected', ({ mimeType, expected }) => {
    expect(fileExtensionFor(mimeType)).toBe(expected)
  })

  test('names the file from local date and time', () => {
    const recordedAt = new Date(2026, 10, 4, 15, 30)

    expect(takeFileName('audio/wav', recordedAt)).toBe(
      'voice-recording-2026-11-04-1530.wav',
    )
  })

  test('adds a suffix before the extension', () => {
    const recordedAt = new Date(2026, 10, 4, 15, 30)

    expect(takeFileName('audio/mp4', recordedAt, 'echo')).toBe(
      'voice-recording-2026-11-04-1530-echo.m4a',
    )
  })
})

describe('formatFileSize', () => {
  /* The value and unit are joined by a no-break space. */
  test.each([
    { bytes: 300, locale: 'en', expected: '1 kB' },
    { bytes: 576_000, locale: 'en', expected: '576 kB' },
    { bytes: 999_600, locale: 'en', expected: '1 MB' },
    { bytes: 5_760_000, locale: 'en', expected: '5.8 MB' },
    { bytes: 5_760_000, locale: 'de', expected: '5,8 MB' },
  ])('formats $bytes bytes in $locale', ({ bytes, locale, expected }) => {
    expect(formatFileSize(bytes, locale)).toBe(expected)
  })

  test('never leaves a breakable space', () => {
    expect(formatFileSize(348_000, 'en')).not.toContain(' ')
  })
})
