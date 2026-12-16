import { expect, type Page, test } from '@playwright/test'

/*
 * A singer who reloads Voice Effects finds their take where they left it: the
 * sound, the part they chose to keep, and the effect they picked. Opening a
 * file stands in for recording, so no microphone is needed.
 */

/* A plain tone, as a 16-bit mono WAV, long enough to trim */
function createToneWav(seconds: number): Buffer {
  const sampleRate = 8000
  const sampleCount = seconds * sampleRate
  const dataBytes = sampleCount * 2
  const wav = Buffer.alloc(44 + dataBytes)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + dataBytes, 4)
  wav.write('WAVE', 8)
  wav.write('fmt ', 12)
  wav.writeUInt32LE(16, 16) // fmt chunk size
  wav.writeUInt16LE(1, 20) // PCM
  wav.writeUInt16LE(1, 22) // mono
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * 2, 28) // bytes per second
  wav.writeUInt16LE(2, 32) // bytes per frame
  wav.writeUInt16LE(16, 34) // bits per sample
  wav.write('data', 36)
  wav.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < sampleCount; i++) {
    // 440 Hz at half scale
    const sample = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5
    wav.writeInt16LE(Math.round(sample * 32767), 44 + i * 2)
  }

  return wav
}

/* What the app saved for the take, straight from IndexedDB */
function readSaved(page: Page, key: string) {
  return page.evaluate(
    (savedKey) =>
      new Promise<unknown>((resolve) => {
        const request = indexedDB.open('syng-voice-effects')
        request.onsuccess = () => {
          const database = request.result
          if (!database.objectStoreNames.contains('takes')) {
            database.close()
            resolve(undefined)

            return
          }

          const read = database
            .transaction('takes')
            .objectStore('takes')
            .get(savedKey)
          read.onsuccess = () => {
            database.close()
            resolve(read.result === undefined ? undefined : true)
          }
        }
      }),
    key,
  )
}

/* Opening a file puts it in the picked spot, as recording does */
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
}

test('the take, its trim and the effect survive a reload', async ({ page }) => {
  await page.goto('/voice-effects')

  await openTone(page, 3)

  const trimStart = page.getByRole('slider', {
    name: 'Start of the part to keep',
  })
  const trimEnd = page.getByRole('slider', { name: 'End of the part to keep' })
  const trimTime = page.getByTestId('effect-trim-time')
  await expect(trimStart).toBeVisible()
  const wholeTake = await trimTime.textContent()

  await page.getByLabel('Robot').check()
  await trimStart.focus()
  for (let step = 0; step < 4; step++) await page.keyboard.press('ArrowRight')
  await trimEnd.focus()
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowLeft')
  await expect(trimTime).not.toHaveText(wholeTake!)
  const keptPart = await trimTime.textContent()

  /* Saving happens in the background once the handles rest */
  await expect.poll(() => readSaved(page, 'trim')).toBe(true)

  await page.reload()

  await expect(trimStart).toBeVisible()
  await expect(trimTime).toHaveText(keptPart!)
  await expect(page.getByLabel('Robot')).toBeChecked()

  await page.getByTestId('effects-clear').click()

  await expect.poll(() => readSaved(page, 'current')).toBeUndefined()
  expect(await readSaved(page, 'trim')).toBeUndefined()
})

test('three takes are kept side by side, each with its own trim', async ({
  page,
}) => {
  await page.goto('/voice-effects')

  const spot = (number: number) =>
    page.getByRole('button', { name: `Recording ${number}` })
  const emptySpot = (number: number) =>
    page.getByRole('button', { name: `Empty spot ${number}` })
  const trimTime = page.getByTestId('effect-trim-time')
  const recordButton = page.getByTestId('effects-record')

  /* Each take has its own length, so the trim's time tells them apart */
  await expect(recordButton).toBeVisible()
  const recordBox = await recordButton.boundingBox()
  await openTone(page, 2)
  await expect(spot(1)).toHaveAttribute('aria-pressed', 'true')
  expect(await recordButton.boundingBox()).toMatchObject({
    x: recordBox!.x,
    y: recordBox!.y,
  })
  await expect(trimTime).toContainText('0:02.0')

  /* Opened over the first take, then both kept */
  await openTone(page, 3)
  await expect(trimTime).toContainText('0:03.0')
  await expect(emptySpot(2)).toBeVisible()
  await page.getByRole('button', { name: 'Keep both' }).click()
  await expect(spot(2)).toHaveAttribute('aria-pressed', 'true')
  await expect(trimTime).toContainText('0:03.0')

  await emptySpot(3).click()
  await expect(page.getByTestId('take-player')).toHaveCount(0)
  await openTone(page, 4)
  await expect(trimTime).toContainText('0:04.0')

  await spot(2).click()
  await expect(trimTime).toContainText('0:03.0')
  await page.getByRole('slider', { name: 'End of the part to keep' }).focus()
  for (let step = 0; step < 5; step++) await page.keyboard.press('ArrowLeft')
  await expect.poll(() => readSaved(page, 'trim-2')).toBe(true)
  await expect.poll(() => readSaved(page, 'current-3')).toBe(true)

  await page.reload()

  await expect(spot(2)).toHaveAttribute('aria-pressed', 'true')
  await expect(trimTime).toContainText('0:02.5')
  await spot(1).click()
  await expect(trimTime).toContainText('0:02.0')
  await spot(3).click()
  await expect(trimTime).toContainText('0:04.0')

  await page.getByTestId('effects-clear').click()
  await expect(emptySpot(3)).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => readSaved(page, 'current-3')).toBeUndefined()
  expect(await readSaved(page, 'current')).toBe(true)
  expect(await readSaved(page, 'current-2')).toBe(true)
})
