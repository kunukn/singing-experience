import { expect, test } from '@playwright/test'

test('an exact tempo can be picked, heard and kept', async ({ page }) => {
  await page.goto('/grace-kelly-challenge')
  const tempo = page.getByTestId('tempo-picker').filter({ visible: true })
  const panel = page.getByTestId('tempo-panel')
  const listen = page.getByTestId('tempo-listen')

  await tempo.click()
  await panel.getByRole('button', { name: '100', exact: true }).click()
  await panel.getByRole('button', { name: 'Slower' }).click()
  await expect(tempo).toHaveAccessibleName('Tempo: 99 BPM')
  /* The song can't run without a tempo */
  await expect(page.getByRole('button', { name: 'No beat' })).toHaveCount(0)

  await listen.click()
  /* The ticks really run: the dots move on with them */
  await expect(panel.getByTestId('beat-dots')).toHaveAttribute('data-beat', '2')

  /* The song takes over from the beat, and locks the tempo it runs at */
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(panel).toHaveCount(0)
  await expect(tempo).toBeDisabled()

  await page.reload()
  await expect(tempo).toHaveAccessibleName('Tempo: 99 BPM')
})
