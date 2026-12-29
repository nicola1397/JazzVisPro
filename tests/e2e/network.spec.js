// What happens when the network loses a file: the app gets going again by itself, or says so.
import { test, expect } from '@playwright/test'

test.use({ serviceWorkers: 'block' })          // otherwise its copies would hide the faults

const lose = (page, file, times = Infinity) => {
  let lost = 0
  return page.route(file, r => (lost++ < times ? r.abort() : r.continue()))
}

test('the app does not wait for the web fonts', async ({ page }) => {
  await page.route(/fonts\.googleapis/, () => {})          // never answered
  await page.goto('/#/quiz', { waitUntil: 'commit' })
  await expect(page.locator('#view-quiz')).toBeVisible({ timeout: 15000 })
})

test('a main file lost once: the app loads again by itself', async ({ page }) => {
  await lose(page, /assets\/useI18n.*js/, 1)
  await page.goto('/#/quiz', { waitUntil: 'commit' })
  await expect(page.locator('#view-quiz')).toBeVisible({ timeout: 15000 })
})

test('a main file that never arrives: a message with a button, not a blank page', async ({ page }) => {
  await lose(page, /assets\/useI18n.*js/)
  await page.goto('/#/quiz', { waitUntil: 'commit' })
  await expect(page.getByRole('button', { name: 'Riprova' })).toBeVisible({ timeout: 15000 })
})

test('the file of a page lost once: the page opens all the same', async ({ page }) => {
  await lose(page, /assets\/QuizView.*js/, 1)
  await page.goto('/#/')
  await expect(page.locator('.main-content')).toBeVisible()
  await page.evaluate(() => { location.hash = '#/quiz' })
  await expect(page.locator('#view-quiz')).toBeVisible({ timeout: 15000 })
})

test('the file of a page that never arrives: a notice', async ({ page }) => {
  await lose(page, /assets\/QuizView.*js/)
  await page.goto('/#/')
  await expect(page.locator('.main-content')).toBeVisible()
  await page.evaluate(() => { location.hash = '#/quiz' })
  await expect(page.getByText('La pagina non si è caricata')).toBeVisible({ timeout: 15000 })
})
