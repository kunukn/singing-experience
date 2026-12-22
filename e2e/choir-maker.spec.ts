import { expect, type Locator, type Page, test } from '@playwright/test'

/*
 * Placing tracks by hand, which needs a real layout: how far a drag moves a
 * track depends on how wide its lane is. On the debug page, whose first two
 * tracks are made-up takes, so no microphone is needed.
 */

const row = (page: Page, slot: number) => page.getByTestId(`track-${slot}`)

async function openTracks(page: Page) {
  await page.goto('/_debug/choir-maker')
  await expect(page.getByTestId('track-block')).toHaveCount(2)
  /* This message grows in above the tracks and pushes them down, so a place
   * measured before it is done is soon wrong */
  await page
    .getByTestId('choir-maker-headphones')
    .evaluate((message) =>
      Promise.all(message.getAnimations().map(({ finished }) => finished)),
    )
}

/* Drags sideways from the middle of an element, in pixels */
async function drag(page: Page, target: Locator, distance: number) {
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + distance, y, { steps: 8 })
  await page.mouse.up()
}

const valueOf = async (slider: Locator) =>
  Number(await slider.getAttribute('aria-valuenow'))

test('dragging a track moves it and leaves the other alone', async ({
  page,
}) => {
  await openTracks(page)
  const block = row(page, 0).getByTestId('track-block')
  const other = row(page, 1).getByTestId('track-block')
  const before = (await block.boundingBox())!
  const otherBefore = (await other.boundingBox())!

  await drag(page, block, 120)

  const after = (await block.boundingBox())!
  /* The first few pixels only tell a drag from a tap */
  expect(after.x - before.x).toBeGreaterThan(100)
  expect(after.x - before.x).toBeLessThanOrEqual(121)
  expect(after.width).toBeCloseTo(before.width, 0)
  expect(await other.boundingBox()).toEqual(otherBefore)
  expect(await valueOf(block)).toBeGreaterThan(1000)
  await expect(row(page, 0).getByTestId('track-offset')).toHaveText(/^\+/)
})

test('a tap does not move a track', async ({ page }) => {
  await openTracks(page)
  const block = row(page, 0).getByTestId('track-block')

  await drag(page, block, 2)

  expect(await valueOf(block)).toBe(0)
})

test('dragging an end trims it and leaves the sound in place', async ({
  page,
}) => {
  await openTracks(page)
  const block = row(page, 0).getByTestId('track-block')
  const before = (await block.boundingBox())!

  await drag(page, row(page, 0).getByTestId('track-trim-start'), 80)
  await drag(page, row(page, 0).getByTestId('track-trim-end'), -60)

  const after = (await block.boundingBox())!
  expect(after.x).toBeGreaterThan(before.x + 60)
  expect(after.x + after.width).toBeLessThan(before.x + before.width - 40)
  expect(await valueOf(block)).toBe(0)
})

test('a track can be placed without dragging', async ({ page }) => {
  await openTracks(page)
  const block = row(page, 0).getByTestId('track-block')

  await row(page, 0).getByRole('button', { name: 'a bit later' }).click()
  expect(await valueOf(block)).toBe(10)

  await block.press('Shift+ArrowRight')
  expect(await valueOf(block)).toBe(110)

  await block.press('ArrowLeft')
  expect(await valueOf(block)).toBe(100)

  const start = row(page, 0).getByTestId('track-trim-start')
  await start.press('Shift+ArrowRight')
  expect(await valueOf(start)).toBe(100)
})

test('playing one track alone leaves the switches as they are', async ({
  page,
}) => {
  await openTracks(page)
  const play = (slot: number) => row(page, slot).getByTestId('track-play')
  const sound = (slot: number) => row(page, slot).getByTestId('track-sound')
  const playAll = page.getByTestId('choir-maker-play')

  await play(1).click()
  await expect(play(1)).toHaveAttribute('data-playing', 'true')
  await expect(playAll).toHaveAttribute('data-playing', 'false')
  await expect(sound(0)).toHaveAttribute('data-on', 'false')
  await expect(sound(1)).toHaveAttribute('data-on', 'true')
  for (const slot of [0, 1]) {
    await expect(row(page, slot).getByRole('switch')).toBeChecked()
  }

  await playAll.click()
  await expect(playAll).toHaveAttribute('data-playing', 'true')
  await expect(play(1)).toHaveAttribute('data-playing', 'false')
  await expect(sound(0)).toHaveAttribute('data-on', 'true')
})

test('focus stays in the row as a track comes and goes', async ({ page }) => {
  await openTracks(page)

  await row(page, 0).getByTestId('track-remove').click()
  await expect(row(page, 0).getByTestId('track-record')).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(row(page, 0).getByRole('switch')).toBeFocused()
})

test('focus moves to the empty track when a removed one goes', async ({
  page,
}) => {
  await openTracks(page)

  await row(page, 0).getByTestId('track-remove').click()
  await row(page, 1).getByTestId('track-remove').click()

  await expect(row(page, 1)).toHaveCount(0)
  await expect(row(page, 0).getByTestId('track-record')).toBeFocused()
})

test('the tempo is locked while there are tracks', async ({ page }) => {
  await openTracks(page)
  const tempo = page.getByTestId('choir-maker-tempo')
  const faster = page.getByRole('button', { name: 'Faster' })
  await tempo.click()
  await expect(faster).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Listen' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(faster).toHaveCount(0)

  await row(page, 0).getByTestId('track-remove').click()
  await row(page, 1).getByTestId('track-remove').click()
  await expect(page.getByTestId('track-beat-grid')).toHaveCount(1)
  await tempo.click()
  await expect(faster).toBeEnabled()
  await page.getByRole('button', { name: 'No beat' }).click()

  await expect(page.getByTestId('track-beat-grid')).toHaveCount(0)
  await expect(page.getByTestId('choir-maker-hear-beat')).toBeDisabled()
})

test('an exact tempo can be picked and heard before recording', async ({
  page,
}) => {
  await openTracks(page)
  await row(page, 0).getByTestId('track-remove').click()
  await row(page, 1).getByTestId('track-remove').click()
  const tempo = page.getByTestId('choir-maker-tempo')
  const listen = page.getByTestId('tempo-listen')
  const dots = page.getByTestId('tempo-panel').getByTestId('track-beat')

  await tempo.click()
  await page.getByRole('button', { name: '100', exact: true }).click()
  for (let step = 0; step < 5; step++) {
    await page.getByRole('button', { name: 'Slower' }).click()
  }
  await expect(tempo).toHaveAccessibleName('Tempo: 95 BPM')

  await listen.click()
  await expect(listen).toHaveAttribute('data-playing', 'true')
  /* The ticks really run: the dots move on with them */
  await expect(dots).toHaveAttribute('data-beat', '2')

  await page.keyboard.press('Escape')
  await expect(listen).toHaveCount(0)
  await tempo.click()
  await expect(listen).toHaveAttribute('data-playing', 'false')
})

test('everything fits a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await openTracks(page)

  const { content, visible } = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    visible: document.documentElement.clientWidth,
  }))
  expect(content).toBeLessThanOrEqual(visible)
})

test('the timeline runs from right to left in Arabic', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('syng.locale', 'ar'))
  await openTracks(page)
  const block = row(page, 0).getByTestId('track-block')
  const before = (await block.boundingBox())!
  const lane = (await row(page, 0).getByTestId('track-lane').boundingBox())!
  /* 0:00 is on the right, a handle's width in */
  expect(lane.x + lane.width - (before.x + before.width)).toBeLessThan(15)

  await drag(page, block, -80)

  expect((await block.boundingBox())!.x).toBeLessThan(before.x - 60)
  const moved = await valueOf(block)
  expect(moved).toBeGreaterThan(0)

  /* Left is later here, for the keyboard too */
  await block.press('ArrowLeft')
  expect(await valueOf(block)).toBe(moved + 10)
})
