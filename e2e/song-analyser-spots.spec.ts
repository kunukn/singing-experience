import { expect, type Page, test } from '@playwright/test'

import { createToneWav } from './toneWav'

/*
 * A singer compares takes in the Song Analyser: each keeps its own results
 * while they switch, and the takes are still there after a reload. Opening a
 * file stands in for recording, so no microphone is needed.
 */

async function openTone(page: Page, seconds: number, notesHz?: number[]) {
  const fileChooser = page.waitForEvent('filechooser')
  await page.getByTestId('recorder-upload').click()
  await (
    await fileChooser
  ).setFiles({
    name: 'tone.wav',
    mimeType: 'audio/wav',
    buffer: createToneWav(seconds, notesHz),
  })
}

test('takes are kept side by side, each with its own analysis', async ({
  page,
}) => {
  await page.goto('/song-analyser')

  const spot = (number: number) =>
    page.getByRole('button', { name: `Recording ${number}` })
  const emptySpot = (number: number) =>
    page.getByRole('button', { name: `Empty spot ${number}` })
  const time = page.getByTestId('take-time')
  const analysis = page.getByTestId('take-analysis')

  /* Long enough, and with enough notes (C4, E4, G4), to be rated. Each take's
   * length tells them apart */
  await openTone(page, 20, [261.63, 329.63, 392])
  await expect(time).toContainText('0:20')
  await page.getByTestId('take-analyse').click()
  await expect(analysis).toHaveAttribute('data-status', 'ready')
  const level = await page.getByTestId('take-rating-level').textContent()
  await expect(spot(1)).toHaveAccessibleName(`Recording 1, ${level!.trim()}`)

  await emptySpot(2).click()
  await openTone(page, 3)
  await expect(time).toContainText('0:03')
  await expect(analysis).toHaveAttribute('data-status', 'idle')

  await spot(1).click()
  await expect(time).toContainText('0:20')
  await expect(analysis).toHaveAttribute('data-status', 'ready')

  await page.reload()

  await expect(spot(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(time).toContainText('0:20')
  await spot(2).click()
  await expect(time).toContainText('0:03')

  await page.getByTestId('recorder-clear').click()
  await expect(emptySpot(2)).toHaveAttribute('aria-pressed', 'true')
  await expect(spot(1)).toBeVisible()
})
