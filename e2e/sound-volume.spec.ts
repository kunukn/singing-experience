import { expect, test } from '@playwright/test'

/*
 * A singer who turned the sound down and forgot should see why the app is
 * quiet: below full volume the settings button shows the level, on every
 * page and after a reload. At full volume it shows nothing.
 */
test('a lowered sound volume shows on the settings button on every page', async ({
  page,
}) => {
  await page.goto('/piano')
  const settingsButton = page.getByRole('button', { name: /^App settings/ })
  const volumeTag = page.getByTestId('settings-volume-tag')
  await expect(settingsButton).toHaveAccessibleName('App settings')
  await expect(volumeTag).toHaveCount(0)

  await settingsButton.click()
  const slider = page.getByRole('slider', { name: 'Sound volume' })
  await slider.focus()
  await page.keyboard.press('Home')
  const lowest = await slider.getAttribute('aria-valuetext')
  expect(lowest).toMatch(/^\d+%$/)
  await page.keyboard.press('Escape')

  await expect(settingsButton).toHaveAccessibleName(
    `App settings, sound volume ${lowest}`,
  )
  await expect(volumeTag).toHaveText(lowest!)

  await page.goto('/sing-the-keys')

  await expect(volumeTag).toHaveText(lowest!)

  await settingsButton.click()
  await slider.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Escape')

  await expect(settingsButton).toHaveAccessibleName('App settings')
  await expect(volumeTag).toHaveCount(0)
})
