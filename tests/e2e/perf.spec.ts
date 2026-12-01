import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const HUD_PATTERN = /(\d+) fps · slowest (\d+) ms/

test('records the Falls Lake frame-time baseline', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Botanica' })).toBeVisible()

  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: /Rebuild the Falls Lake/ }).click()
  await expect(page.getByRole('menu')).toBeHidden()

  await page.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByRole('menu')).toBeVisible()
  await page.getByRole('menuitemcheckbox', { name: 'Show frame rate' }).click()
  await page.keyboard.press('Escape')

  // Let the scene run for five seconds so the HUD averages real frames.
  await page.waitForTimeout(5000)

  const text = (await page.locator('#perf-hud').textContent()) ?? ''
  const match = HUD_PATTERN.exec(text)
  expect(match, `HUD text was "${text}"`).not.toBeNull()
  const fps = Number(match?.[1])
  const slowestMs = Number(match?.[2])
  expect(fps).toBeGreaterThan(0)

  mkdirSync('test-results', { recursive: true })
  writeFileSync('test-results/perf-baseline.json', JSON.stringify({ fps, slowestMs }, null, 2))
})
