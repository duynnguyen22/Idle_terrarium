import { expect, test } from '@playwright/test'
import fixture from './fixtures/falls-lake-v5.json' with { type: 'json' }

// Pins the rendered pixels of a saved, paused, day-lit Falls Lake garden so render-pipeline changes can prove they moved nothing.
test('a saved Falls Lake garden renders the same pixels', async ({ page }) => {
  await page.addInitScript((save) => {
    localStorage.setItem('botanica_studio_v1', save)
  }, JSON.stringify(fixture))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Botanica' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Pause' })).toBeChecked()

  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  await expect(page.locator('canvas').first()).toHaveScreenshot('falls-lake-day.png', {
    maxDiffPixelRatio: 0.002,
  })
})
