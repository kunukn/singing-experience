import { expect, type Page, test } from '@playwright/test'

import { createToneWav } from './toneWav'

/*
 * A singer brings a recording from one program into another. Opening a file
 * stands in for recording, so no microphone is needed.
 */

async function openTone(page: Page, seconds: number) {
  const fileChooser = page.waitForEvent('filechooser')
  await page.getByTestId('effects-upload').click()
  await (
    await fileChooser
  ).setFiles({
    name: 'tone.wav',
    mimeType: 'audio/wav',
    buffer: createToneWav(seconds),
  })
  await expect(page.getByTestId('effect-trim-time')).toBeVisible()
}

/* What a program saved under a key, straight from IndexedDB. Read before each
 * move to another page, which is a new page load. */
function readSaved(page: Page, database: string, key: string) {
  return page.evaluate(
    ([databaseName, savedKey]) =>
      new Promise<{ startMs?: number } | undefined>((resolve) => {
        const request = indexedDB.open(databaseName)
        request.onsuccess = () => {
          const read = request.result
            .transaction('takes')
            .objectStore('takes')
            .get(savedKey)
          read.onsuccess = () => {
            request.result.close()
            resolve(read.result)
          }
        }
      }),
    [database, key],
  )
}

async function expectTrimSaved(page: Page, startMs: number) {
  await expect
    .poll(
      async () =>
        (await readSaved(page, 'syng-voice-effects', 'trim'))?.startMs,
    )
    .toBe(startMs)
}

async function copyFrom(page: Page, recording: string | RegExp) {
  await page.getByTestId('copy-from').click()
  await page.getByRole('menuitem', { name: recording }).click()
}

test('a trimmed recording becomes a track, then a take to analyse', async ({
  page,
}) => {
  await page.goto('/choir-maker')
  await expect(page.getByTestId('track-record')).toBeEnabled()
  await expect(page.getByTestId('copy-from')).toHaveCount(0)

  await page.goto('/voice-effects')
  await openTone(page, 5)
  await page.getByRole('slider', { name: 'Start of the part to keep' }).focus()
  for (let step = 0; step < 10; step++) await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('effect-trim-time')).toContainText('0:01.0')
  await expectTrimSaved(page, 1000)

  await page.goto('/choir-maker')
  await copyFrom(page, 'Recording 1 · 0:04')

  const block = page.getByTestId('track-0').getByTestId('track-block')
  await expect(block).toBeVisible()
  await expect(page.getByTestId('track-1')).toHaveAttribute(
    'data-filled',
    'false',
  )
  /* What was kept starts at 0:00, and can open back out */
  const lane = (await page
    .getByTestId('track-1')
    .getByTestId('track-lane')
    .boundingBox())!
  const placed = (await block.boundingBox())!
  expect(placed.x - lane.x).toBeLessThan(20)
  await expect(
    page.getByTestId('track-0').getByTestId('track-trim-start'),
  ).toHaveAttribute('aria-valuenow', '1000')

  await expect
    .poll(() => readSaved(page, 'syng-choir-maker', 'settings'))
    .toBeDefined()
  await page.reload()
  await expect(block).toBeVisible()
  expect((await block.boundingBox())!.width).toBeCloseTo(placed.width, 0)

  await page.goto('/song-analyser')
  await copyFrom(page, 'Track 1 · 0:04')
  await expect(page.getByTestId('take-time')).toContainText('0:04')

  /* A second one goes beside the first, not over it */
  await copyFrom(page, 'Recording 1 · 0:04')
  await expect(
    page.getByRole('button', { name: 'Recording 2' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Recording 1' })).toBeVisible()
})

test('a recording too long for a track fits once it is trimmed', async ({
  page,
}) => {
  await page.goto('/voice-effects')
  await openTone(page, 70)
  await expect
    .poll(() => readSaved(page, 'syng-voice-effects', 'current'))
    .toBeDefined()

  await page.goto('/choir-maker')
  await page.getByTestId('copy-from').click()
  await expect(
    page.getByRole('menuitem', { name: /longer than 60 seconds/ }),
  ).toHaveAttribute('aria-disabled', 'true')

  await page.goto('/voice-effects')
  const start = page.getByRole('slider', { name: 'Start of the part to keep' })
  await start.focus()
  for (let step = 0; step < 150; step++) await page.keyboard.press('ArrowRight')
  await expectTrimSaved(page, 15_000)

  await page.goto('/choir-maker')
  await copyFrom(page, 'Recording 1 · 0:55')
  await expect(
    page.getByTestId('track-0').getByTestId('track-block'),
  ).toBeVisible()
})
