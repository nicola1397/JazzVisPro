import { test, expect } from '@playwright/test'
import { collectErrors, open } from './helpers.js'

const LINK = 'irealbook://My Waltz=Evans Bill=Waltz=F=n=T34*A{F^7   |G-7 C7 |A-7   |D7   }Z'
  + '=Stops=Doe Jane=Up Tempo Swing=C=n=T44[C6   |n   |D-7 G7 |C6   Z'

async function importTunes(page) {
  await open(page, '/real-book')
  await page.click('.rb-import-head')
  await page.fill('.rb-import-body textarea', LINK)
  await page.click('.rb-import-body .btn-add-step')
  await expect(page.locator('.rb-standard-card')).toHaveCount(2)
}
// Every number shown by `selector`, in order
const watchNumbers = (page, selector) => page.evaluate(sel => {
  window.__seen = []
  let last = ''
  const look = () => { const x = document.querySelector(sel)?.textContent.trim() || ''; if (x !== last) { last = x; if (x) window.__seen.push(x) } window.__raf = requestAnimationFrame(look) }
  look()
}, selector)

test('iReal Pro tunes are imported, kept and removed', async ({ page }) => {
  const errors = collectErrors(page)
  await importTunes(page)
  await expect(page.locator('.rb-standard-chords').first()).toContainText('[3/4]')
  await page.reload({ waitUntil: 'networkidle' })
  await page.fill('.jd-bpm-input', 'my waltz')
  await expect(page.locator('.rb-standard-title')).toHaveText('My Waltz')
  await page.locator('.rb-actions button', { hasText: '×' }).click()
  await expect(page.locator('.rb-standard-card')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the Player counts a waltz in three and plays its form', async ({ page }) => {
  const errors = collectErrors(page)
  await importTunes(page)
  await page.locator('.rb-standard-card', { hasText: 'My Waltz' }).locator('.rb-load-btn').click()
  await expect(page.locator('.progression-step')).toHaveCount(10)
  await watchNumbers(page, '.countdown-overlay')
  await page.click('.jd-tbtn--play')
  await expect(page.locator('.progression-step').nth(1)).toHaveClass(/active-step/, { timeout: 8000 })
  expect(await page.evaluate(() => window.__seen)).toEqual(['1', '2', '3'])      // "1 . . 1 2 3": the two 1s show as one
  await page.click('.jd-tbtn[aria-label="Stop"]')
  expect(errors).toEqual([])
})

test('Over the Changes plays a tune with a no-chord bar to the end', async ({ page }) => {
  const errors = collectErrors(page)
  await importTunes(page)
  await page.evaluate(() => { const k = 'jazzVizChangesTrainer'; localStorage.setItem(k, JSON.stringify({ bpm: 240, loops: 1 })) })
  await page.goto('/#/changes-trainer?song=' + encodeURIComponent('ireal:stops|jane doe') + '&mode=guide', { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('.ch-bar')).toHaveCount(4)
  await watchNumbers(page, '.ch-count, .ch-chord')
  await page.click('.stage-hud .jd-tbtn--play')
  await expect(page.locator('.jd-playing')).toHaveCount(1)
  await expect(page.locator('.jd-playing')).toHaveCount(0, { timeout: 15000 })
  expect(await page.evaluate(() => window.__seen)).toEqual(['1', '2', '1', '2', '3', '4', 'C6', 'N.C.', 'Dm7', 'G7', 'C6'])
  await expect(page.locator('.jd-score-val')).toHaveText('0 / 4')                // the N.C. bar is not judged
  expect(errors).toEqual([])
})
