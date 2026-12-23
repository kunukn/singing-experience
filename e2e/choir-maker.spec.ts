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

async function pickInMenu(page: Page, slot: number, item: string) {
  await row(page, slot).getByTestId('track-menu-button').click()
  await page.getByRole('menuitem', { name: item }).click()
  await expect(page.getByRole('menuitem')).toHaveCount(0)
}

/* Moves the playhead to a share of the timeline */
async function seekTo(page: Page, share: number) {
  const slider = page.getByTestId('choir-maker-position')
  const { width, height } = (await slider.boundingBox())!
  await slider.click({ position: { x: width * share, y: height / 2 } })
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

test('a part after a split moves by itself', async ({ page }) => {
  await openTracks(page)
  const blocks = row(page, 0).getByTestId('track-block')
  const offset = row(page, 0).getByTestId('track-offset')
  const whole = (await blocks.first().boundingBox())!
  await seekTo(page, 0.3)

  await pickInMenu(page, 0, 'Split here')

  await expect(blocks).toHaveCount(2)
  await expect(blocks.nth(1)).toHaveAttribute('aria-current', 'true')
  const first = (await blocks.nth(0).boundingBox())!
  const second = (await blocks.nth(1).boundingBox())!
  expect(second.x).toBeCloseTo(first.x + first.width, 0)
  expect(first.width + second.width).toBeCloseTo(whole.width, 0)

  /* Later leaves the first part as it was */
  await drag(page, blocks.nth(1), 60)
  expect((await blocks.nth(1).boundingBox())!.x).toBeGreaterThan(second.x + 40)
  expect(await blocks.nth(0).boundingBox()).toEqual(first)
  await expect(offset).toHaveText(/^\+/)

  /* Earlier than it was covers the end of the first part */
  await drag(page, blocks.nth(1), -120)
  const cut = (await blocks.nth(0).boundingBox())!
  expect(cut.x).toBe(first.x)
  expect(cut.width).toBeLessThan(first.width - 40)

  await pickInMenu(page, 0, 'Join with the part before')

  await expect(blocks).toHaveCount(1)
  expect(await blocks.first().boundingBox()).toEqual(whole)
})

test('the buttons move the part that was tapped', async ({ page }) => {
  await openTracks(page)
  const blocks = row(page, 0).getByTestId('track-block')
  const later = row(page, 0).getByTestId('track-later')
  await seekTo(page, 0.3)
  await pickInMenu(page, 0, 'Split here')

  await later.click()
  expect(await valueOf(blocks.nth(1))).toBe(10)
  expect(await valueOf(blocks.nth(0))).toBe(0)

  await blocks.nth(0).click()
  await expect(blocks.nth(0)).toHaveAttribute('aria-current', 'true')
  await later.click()
  await later.click()
  expect(await valueOf(blocks.nth(0))).toBe(20)
  expect(await valueOf(blocks.nth(1))).toBe(10)
})

test('a track can only be split where it sounds', async ({ page }) => {
  await openTracks(page)
  const openMenu = () => row(page, 0).getByTestId('track-menu-button').click()

  /* The playhead is at the very start: the menu says to move it */
  await openMenu()
  await expect(
    page.getByRole('menuitem', { name: 'slide the play position' }),
  ).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem')).toHaveCount(0)

  await seekTo(page, 0.3)
  await openMenu()
  await expect(
    page.getByRole('menuitem', { name: 'Split here' }),
  ).not.toHaveAttribute('aria-disabled', 'true')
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

  await pickInMenu(page, 0, 'remove')
  await expect(row(page, 0).getByTestId('track-record')).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(row(page, 0).getByRole('switch')).toBeFocused()
})

test('focus moves to the empty track when a removed one goes', async ({
  page,
}) => {
  await openTracks(page)

  await pickInMenu(page, 0, 'remove')
  await pickInMenu(page, 1, 'remove')

  await expect(row(page, 1)).toHaveCount(0)
  await expect(row(page, 0).getByTestId('track-record')).toBeFocused()
})

test('the tempo is locked while there are tracks', async ({ page }) => {
  await openTracks(page)
  const tempo = page.getByTestId('tempo-picker')
  const faster = page.getByRole('button', { name: 'Faster' })
  await tempo.click()
  await expect(faster).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Listen' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(faster).toHaveCount(0)

  await pickInMenu(page, 0, 'remove')
  await pickInMenu(page, 1, 'remove')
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
  await pickInMenu(page, 0, 'remove')
  await pickInMenu(page, 1, 'remove')
  const tempo = page.getByTestId('tempo-picker')
  const listen = page.getByTestId('tempo-listen')
  const dots = page.getByTestId('tempo-panel').getByTestId('beat-dots')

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

test('a room rings on after the last note', async ({ page }) => {
  await openTracks(page)
  const picker = page.getByTestId('room-picker')
  const play = page.getByTestId('choir-maker-play')
  const time = page.getByTestId('choir-maker-time')
  const { width } = (await picker.boundingBox())!

  await picker.click()
  await page.getByRole('button', { name: 'Big hall' }).click()
  await expect(picker).toHaveAccessibleName('Room: Big hall')
  await page.keyboard.press('Escape')
  /* A pick moves nothing in the row */
  expect((await picker.boundingBox())!.width).toBe(width)

  await seekTo(page, 0.5)
  await play.click()
  /* 0:06 / 0:06: at the end, and still sounding */
  await expect(time).toHaveText(/(\d+:\d+)\D+\1/, { timeout: 10_000 })
  await expect(play).toHaveAttribute('data-playing', 'true')
  await expect(play).toHaveAttribute('data-playing', 'false')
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

  /* 0.6 from the left is 0.4 into the timeline */
  await seekTo(page, 0.6)
  await row(page, 0).getByTestId('track-menu-button').click()
  await page.getByRole('menuitem', { name: 'قسّم هنا' }).click()
  const blocks = row(page, 0).getByTestId('track-block')
  await expect(blocks).toHaveCount(2)
  const first = (await blocks.nth(0).boundingBox())!
  const second = (await blocks.nth(1).boundingBox())!
  expect(second.x).toBeLessThan(first.x)
  await drag(page, blocks.nth(1), -40)
  expect((await blocks.nth(1).boundingBox())!.x).toBeLessThan(second.x - 30)
  expect(await blocks.nth(0).boundingBox()).toEqual(first)
})

test('the harmony chart follows the tracks it is drawn from', async ({
  page,
}) => {
  await openTracks(page)
  await page.getByRole('button', { name: 'Harmony chart' }).click()
  const now = page.getByTestId('choir-chart-now')
  const firstNote = page.getByTestId('choir-chart-note').first()
  /* Both made-up takes start on the same note */
  await expect(now).toContainText('Same note')

  await page.getByRole('button', { name: 'What the lines mean' }).click()
  await expect(page.getByTestId('choir-chart-legend')).toContainText(
    'Wavy line',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('choir-chart-legend')).toBeHidden()

  await row(page, 1).getByRole('switch').click()
  await expect(now).not.toContainText('Same note')
  await expect(now).toContainText('C4')
  await row(page, 1).getByRole('switch').click()

  /* Both tracks at the pointer, with how far off the note each is. Forced, as
   * the other track's note lies right on top: the chart itself listens. */
  await firstNote.hover({ force: true })
  const hoverRows = page.getByTestId('choir-chart-hover').getByRole('listitem')
  await expect(hoverRows).toHaveText([/C4 .*¢/, /C4 .*¢/])

  const before = (await firstNote.boundingBox())!
  await firstNote.click({ force: true })
  await expect
    .poll(() =>
      valueOf(page.getByTestId('choir-maker-position').getByRole('slider')),
    )
    .toBeGreaterThan(0)

  /* Tapping the chart scrolled the lanes away. Hovering brings each back out
   * from under the pinned player too, which scrolling into view doesn't. */
  for (const slot of [0, 1]) {
    const block = row(page, slot).getByTestId('track-block')
    await block.hover()
    await drag(page, block, 120)
  }
  await expect
    .poll(async () => (await firstNote.boundingBox())!.x)
    .toBeGreaterThan(before.x)
})

test('Play stays in reach below the tracks on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 })
  await openTracks(page)
  const play = page.getByTestId('choir-maker-play')
  const chartToggle = page.getByRole('button', { name: 'Harmony chart' })
  await chartToggle.click()
  await expect(page.getByTestId('choir-chart-note').first()).toBeVisible()

  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  )

  await expect(page.getByTestId('tempo-picker')).not.toBeInViewport()
  /* Checked before the click, which would scroll to it */
  await expect(play).toBeInViewport({ ratio: 1 })
  await play.click()
  await expect(play).toHaveAttribute('data-playing', 'true')
})

test('a copy of a track can be moved by itself', async ({ page }) => {
  await openTracks(page)
  const original = row(page, 0).getByTestId('track-block')
  const copy = row(page, 2).getByTestId('track-block')
  await row(page, 0).getByRole('button', { name: 'a bit later' }).click()

  await pickInMenu(page, 0, 'Copy to track 3')

  await expect(copy).toHaveCount(1)
  expect(await valueOf(copy)).toBe(10)
  const before = (await original.boundingBox())!
  expect((await copy.boundingBox())!.width).toBeCloseTo(before.width, 0)

  await drag(page, copy, 60)
  expect(await valueOf(copy)).toBeGreaterThan(100)
  expect(await valueOf(original)).toBe(10)
})

test('a track can only be copied while one is empty', async ({ page }) => {
  await openTracks(page)
  const record = page.getByTestId('track-record')
  while ((await record.count()) > 0) {
    const filled = await page.getByTestId('track-block').count()
    await pickInMenu(page, 0, 'Copy to track')
    await expect(page.getByTestId('track-block')).toHaveCount(filled + 1)
  }

  await row(page, 0).getByTestId('track-menu-button').click()

  await expect(
    page.getByRole('menuitem', { name: 'To copy, remove a track first' }),
  ).toHaveAttribute('aria-disabled', 'true')
})

test('a copy in another key sings harmony', async ({ page }) => {
  await openTracks(page)
  await pickInMenu(page, 1, 'remove')
  await pickInMenu(page, 0, 'Copy to track 2')
  await page.getByRole('button', { name: 'Harmony chart' }).click()
  const now = page.getByTestId('choir-chart-now')
  await expect(now).toContainText('Same note')
  const waveOf = (slot: number) =>
    row(page, slot).getByTestId('track-sound').locator('path').first()
  const sung = await waveOf(0).getAttribute('d')
  await expect(waveOf(1)).toHaveAttribute('d', sung!)

  await pickInMenu(page, 1, 'Change key')
  const higher = page.getByTestId('track-key-up')
  while (await higher.isEnabled()) await higher.click()

  await expect(page.getByTestId('track-key-value')).toContainText('Fifth')
  await expect(now).toContainText('Fifth')
  const label = row(page, 1).getByTestId('track-key')
  await expect(label).toHaveText('+7')
  /* The sound itself is new, not only its label, and only the copy's */
  await expect(label).toHaveAttribute('data-changing', 'false')
  await expect(waveOf(1)).not.toHaveAttribute('d', sung!)
  await expect(waveOf(0)).toHaveAttribute('d', sung!)
  await expect(row(page, 0).getByTestId('track-key')).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(page.getByTestId('track-key-panel')).toHaveCount(0)
  await expect(row(page, 1).getByTestId('track-menu-button')).toBeFocused()
})

test('a track can go an octave down, past the slider', async ({ page }) => {
  await openTracks(page)
  await pickInMenu(page, 0, 'Change key')
  const octave = page.getByRole('button', { name: 'Octave down' })
  const lower = page.getByTestId('track-key-down')
  const label = row(page, 0).getByTestId('track-key')

  await octave.click()
  await expect(octave).toHaveAttribute('aria-pressed', 'true')
  await expect(label).toHaveText('-12')
  await expect(label).toHaveAttribute('data-changing', 'false')
  await expect(lower).toBeDisabled()

  /* Back to where the slider ends */
  await page.getByTestId('track-key-up').click()
  await expect(label).toHaveText('-7')
  await expect(octave).toHaveAttribute('aria-pressed', 'false')

  await octave.click()
  await octave.click()
  await expect(page.getByTestId('track-key-value')).toContainText('Same key')
  await expect(label).toHaveCount(0)
})

test('a track is autotuned by itself, and its badge says so', async ({
  page,
}) => {
  await openTracks(page)
  const badge = row(page, 0).getByTestId('track-key')

  await pickInMenu(page, 0, 'Turn on Autotune')
  await expect(badge).toHaveAccessibleName('Autotune')
  await expect(badge).toHaveAttribute('data-changing', 'false')
  await expect(row(page, 1).getByTestId('track-key')).toHaveCount(0)

  await pickInMenu(page, 0, 'Turn off Autotune')
  await expect(badge).toHaveCount(0)
})

test('a slower song is longer, and its tracks stay where they are', async ({
  page,
}) => {
  await openTracks(page)
  const picker = page.getByTestId('speed-picker')
  const block = row(page, 0).getByTestId('track-block')
  const before = await block.boundingBox()
  /* The size in the Download menu follows the length of the file */
  async function readSize() {
    await page.getByTestId('choir-maker-download').click()
    const size = await page.getByRole('menuitem').first().innerText()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menuitem')).toHaveCount(0)

    return Number.parseFloat(size.replace(/^\D+/, ''))
  }
  const normalSize = await readSize()

  await picker.click()
  await page.getByRole('button', { name: 'Slower' }).click()
  await expect(picker).toHaveAccessibleName('Speed: 0.75×')
  await expect(picker).toHaveAttribute('data-speed', '75')
  await page.keyboard.press('Escape')

  await expect(picker).toHaveAttribute('aria-busy', 'false')
  expect(await readSize()).toBeGreaterThan(normalSize * 1.3)
  expect(await block.boundingBox()).toEqual(before)
})
