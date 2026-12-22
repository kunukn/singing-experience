import { expect, test } from '@playwright/test'

/* Choir Maker's tempo has rules of its own: see choir-maker.spec.ts */
const programs = [
  { route: '/grace-kelly-challenge', canStart: true },
  { route: '/notes', canStart: true },
  /* Its Record needs the microphone */
  { route: '/melody-writer', canStart: false },
]

for (const { route, canStart } of programs) {
  test(`an exact tempo can be picked, heard and kept on ${route}`, async ({
    page,
  }) => {
    await page.goto(route)
    const tempo = page.getByTestId('tempo-picker').filter({ visible: true })
    const panel = page.getByTestId('tempo-panel')
    const listen = page.getByTestId('tempo-listen')

    await tempo.click()
    await panel.getByRole('button', { name: '120', exact: true }).click()
    await panel.getByRole('button', { name: 'Slower' }).click()
    await expect(tempo).toHaveAccessibleName('Tempo: 119 BPM')
    /* The notes can't run without a tempo */
    await expect(page.getByRole('button', { name: 'No beat' })).toHaveCount(0)

    await listen.click()
    /* The ticks really run: the dots move on with them */
    await expect(panel.getByTestId('beat-dots')).toHaveAttribute(
      'data-beat',
      '2',
    )

    if (canStart) {
      /* The notes take over from the beat, and lock the tempo they run at */
      await page.getByRole('button', { name: 'Start', exact: true }).click()
      await expect(panel).toHaveCount(0)
      await expect(tempo).toBeDisabled()
    }

    await page.reload()
    await expect(tempo).toHaveAccessibleName('Tempo: 119 BPM')
  })
}
