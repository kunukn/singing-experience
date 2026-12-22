import { expect, test } from 'vitest'

import { VOZ_MELODIES } from '@/components/grace-kelly/graceKellyMelodies'

import { MAX_LAYERS } from './layers'

test('should have a track for every Grace Kelly part', () => {
  expect(MAX_LAYERS).toBeGreaterThanOrEqual(VOZ_MELODIES.length)
})
