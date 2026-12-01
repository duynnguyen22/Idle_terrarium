import { expect, test } from '@playwright/test'
import fixture from './fixtures/falls-lake-v5.json' with { type: 'json' }

// Pins the rendered pixels of a saved, paused, day-lit Falls Lake garden so render-pipeline changes can prove they moved nothing.
test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })

test('a saved Falls Lake garden renders the same pixels', async ({ page }) => {
  test.skip(
    process.platform !== 'darwin',
    'golden is chromium-darwin only; add a linux golden to run on CI',
  )
  await page.addInitScript((save) => {
    localStorage.setItem('botanica_studio_v1', save)
  }, JSON.stringify(fixture))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Botanica' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Pause' })).toBeChecked()

  // Overlay chrome (lighting, view, save, relax docks, cards) is not render output: hide every sibling of the canvas.
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    for (const sib of Array.from(canvas?.parentElement?.children ?? []))
      if (sib !== canvas) (sib as HTMLElement).style.visibility = 'hidden'
  })
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  await expect(page.locator('canvas').first()).toHaveScreenshot('falls-lake-day.png', {
    maxDiffPixelRatio: 0.002,
  })
})
