import { expect, test } from '@playwright/test'

/*
 * GitHub Pages serves the site from a subfolder and answers only addresses
 * that have a file, so a program must open and reload on a hash address, and
 * nothing may load from outside the subfolder.
 */
test('the tuner opens from the landing page and survives a reload', async ({
  page,
  baseURL,
}) => {
  const outsideRequests: string[] = []
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL!)) {
      outsideRequests.push(request.url())
    }
  })
  const pageErrors: Error[] = []
  page.on('pageerror', (error) => pageErrors.push(error))

  await page.goto('./')
  await page.getByRole('link', { name: /^Music Tools/ }).click()

  // The preview server answers a missing file with index.html, so check the type.
  const sound = page.waitForResponse(/\/sounds\/.+\.mp3$/)
  await page.getByRole('link', { name: /^Instrument Tuner/ }).click()
  const heading = page.getByRole('heading', {
    level: 1,
    name: 'Instrument Tuner',
  })
  await expect(page).toHaveURL(`${baseURL}#/tuner`)
  await expect(heading).toBeVisible()
  expect((await sound).headers()['content-type']).toContain('audio/')

  await page.reload()
  await expect(heading).toBeVisible()

  expect(outsideRequests).toEqual([])
  expect(pageErrors).toEqual([])
})

/* The mirror must not compete with syng.fun in search results. */
test('search engines are told not to index the mirror', async ({ request }) => {
  const html = await (await request.get('./')).text()

  expect(html).toMatch(/<meta name="robots" content="noindex"\s*\/?>/)
})
