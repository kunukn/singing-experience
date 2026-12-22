import { expect, test } from 'vitest'

import { VOZ_MELODIES } from '@/components/grace-kelly/graceKellyMelodies'

import { MAX_TRACKS } from './tracks'

test('should have a track for every Grace Kelly part', () => {
  expect(MAX_TRACKS).toBeGreaterThanOrEqual(VOZ_MELODIES.length)
})
