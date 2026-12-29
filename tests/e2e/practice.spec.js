// The twelve keys in Over the Changes, progressions by ear, and the settings of the ear and scale exercises.
import { test, expect } from '@playwright/test'
import { collectErrors, open } from './helpers.js'

test('Over the Changes goes on in the next key at every chorus', async ({ page }) => {
  const errors = collectErrors(page)
  await page.addInitScript(() => localStorage.setItem('jazzVizChangesTrainer', JSON.stringify({ song: 'ii-V-I in C', mode: 'guide', bpm: 260, keys: 'fourths', loops: 1 })))
  await open(page, '/changes-trainer')
  await expect(page.locator('.ch-key')).toContainText('C · ')
  await page.locator('.stage-hud .jd-tbtn--play').click()
  await expect(page.locator('.ch-cell-chord').first()).toHaveText('Gm7', { timeout: 15000 })
  await expect(page.locator('.ch-cell-chord').nth(2)).toHaveText('Fmaj7')
  await expect(page.locator('.ch-cell-chord').first()).toHaveText('Cm7', { timeout: 15000 })
  await expect(page.locator('.ch-target')).toContainText(/Eb|Bb|D|A|F|Ab/)
  await expect(page.locator('.ch-target')).not.toContainText('#')
  await page.locator('.stage-hud .jd-tbtn--play').click()
  expect(errors).toEqual([])
})

test('a progression is played, named and explained', async ({ page }) => {
  const errors = collectErrors(page)
  await open(page, '/ear-progressions')
  for (const level of [0, 1, 2]) {
    await page.locator('.ep-levels label').nth(level).click()
    await page.locator('.jd-tbtn--play').click()
    await expect(page.locator('.jd-choice-btn').first()).toBeEnabled()
    await page.locator('.jd-choice-btn').first().click()
    await expect(page.locator('.jd-choice-btn.correct')).toHaveCount(1)
    expect(await page.locator('.ep-bar').count()).toBeGreaterThanOrEqual(4)
    await expect(page.locator('.ep-listen')).not.toBeEmpty()
    await page.locator('.jd-tbtn--replay').click()
    await expect(page.locator('.ep-bar.now')).toHaveCount(1, { timeout: 12000 })
  }
  expect(errors).toEqual([])
})

test('interval directions, inversions and scale patterns', async ({ page }) => {
  const errors = collectErrors(page)
  await open(page, '/interval-ear-training')
  for (const d of ['down', 'both', 'chord', 'up']) {
    await page.locator(`input[value="${d}"]`).locator('..').click()
    await page.locator('.jd-tbtn--play').click()
    await page.locator('.jd-choice-btn').first().click()
    await expect(page.locator('.jd-choice-btn.correct')).toHaveCount(1)
  }
  await open(page, '/ear-training')
  await page.locator('label', { has: page.locator('input[type=checkbox]') }).click()
  await page.locator('.jd-tbtn--play').click()
  await page.locator('.jd-choice-btn').first().click()
  await expect(page.locator('.jd-choice-btn.correct')).toHaveCount(1)
  await open(page, '/scale-tempo')
  const notes = () => page.locator('.sc-slot-note').allTextContents()
  const steps = await notes()
  await page.locator('select', { has: page.locator('option[value="thirds"]') }).selectOption('thirds')
  const thirds = await notes()
  expect(thirds.slice(0, 4)).toEqual([steps[0], steps[2], steps[1], steps[3]])
  expect(thirds[thirds.length - 1]).toBe(steps[0])
  for (let i = 1; i < thirds.length; i++) expect(thirds[i]).not.toBe(thirds[i - 1])
  expect(errors).toEqual([])
})

test('the Player goes through the keys and leaves the chart as it was written', async ({ page }) => {
  const errors = collectErrors(page)
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem('jazzVizData', JSON.stringify({ bpm: 280, key: 'C', progression: [['D', 'Dm7'], ['G', 'G7'], ['C', 'Cmaj7']].map(([root, chordName]) => ({ root, chordName, scale: 'Dorico (m7)', bars: 1, beats: 4, denominator: 4 })) }))
  })
  await open(page, '/player')
  const chord = i => page.locator('.progression-step').nth(i).locator('input[type=text]').last()
  const root = i => page.locator('.progression-step').nth(i).locator('select').first()
  const cycle = page.locator('.jd-pitch-group select')
  await cycle.selectOption('fourths')
  await expect(page.locator('.jd-pitch-group').last()).toContainText('C · ')
  await page.locator('.jd-tbtn--play').first().click()
  await expect(chord(0)).toHaveValue('Gm7', { timeout: 20000 })
  await expect(chord(2)).toHaveValue('Fmaj7')
  await expect(chord(2)).toHaveValue('Bbmaj7', { timeout: 20000 })
  await expect(root(2)).toHaveValue('Bb')
  await page.locator('.jd-tbtn').nth(2).click()
  await expect(chord(0)).toHaveValue('Dm7')

  // the root and the scale follow the chord, and the chord follows the root
  await chord(1).fill('Bb7')
  await chord(1).blur()
  await expect(root(1)).toHaveValue('Bb')
  await root(1).selectOption('Eb')
  await expect(chord(1)).toHaveValue('Eb7')
  await page.waitForTimeout(500)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jazzVizData')))
  expect(saved.progression.map(s => s.chordName)).toEqual(['Dm7', 'Eb7', 'Cmaj7'])
  expect(saved.key).toBe('C')
  expect(errors).toEqual([])
})

test('the metronome counts bars of any length', async ({ page }) => {
  const errors = collectErrors(page)
  await open(page, '/groove-trainer')
  const cells = page.locator('.gt-pattern-grid').first().locator('.gt-cell')
  await expect(cells).toHaveCount(8)
  await cells.nth(2).click()
  await page.locator('.jd-tbtn--play').click()
  await page.getByLabel(/Tempi per battuta|Beats per bar/).selectOption('3')
  await expect(cells).toHaveCount(6)
  await expect(cells.nth(2)).toHaveClass(/gt-cell-on/)          // the accents stay
  await expect(page.locator('.gt-cell-active')).toHaveCount(1)
  await page.locator('.world-preset').first().click()
  await expect(cells).toHaveCount(16)
  await page.locator('.jd-tbtn--play').click()
  expect(errors).toEqual([])
})

test('after one visit every page and the piano are kept for offline use', async ({ page, request }) => {
  await open(page, '/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  const built = JSON.parse((await (await request.get('/sw.js')).text()).match(/const BUILT = (\[.*?\])/)[1])
  expect(built.length).toBeGreaterThan(50)
  const wanted = [...built, ...['A1', 'A2', 'A3', 'C4', 'Fs4', 'C5', 'A5'].map(n => `./audio/piano/${n}.mp3`)]
  await expect.poll(() => page.evaluate(async list => {
    const found = await Promise.all(list.map(f => caches.match(f)))
    return list.filter((_, i) => !found[i])
  }, wanted), { timeout: 20000 }).toEqual([])
})

test('the scales have English names in the English version', async ({ page }) => {
  await open(page, '/scale-navigator')
  await expect(page.locator('.sn-scale-name').first()).toHaveText('Ionio (Maj7)')
  await page.click('#lang-btn')
  await expect(page.locator('.sn-scale-name').first()).toHaveText('Ionian (Maj7)')
  await expect(page.locator('body')).not.toContainText(/Ionio|Dorico|Misolidio|Minore Melodica/)
})
