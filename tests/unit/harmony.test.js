import { describe, it, expect } from 'vitest'
import { SCALES } from '../../src/utils/theory.js'
import { chordScaleInfo, chordShape, getChordScale } from '../../src/utils/chordParser.js'
import { STANDARDS, chordInfo, parseForm } from '../../src/utils/standards.js'
import { analyseChords, chordScales, compVoicing, detectKey, guideMove } from '../../src/utils/harmony.js'

const list = text => parseForm(text).flatMap(b => b.chords)
const tune = title => list(STANDARDS.find(s => s.title === title).chords)
const C = { root: 'C', mode: 'major' }, CM = { root: 'C', mode: 'minor' }
const scales = (text, options) => chordScales(list(text), options)
const mod12 = n => ((n % 12) + 12) % 12

const ION = 'Ionio (Maj7)', DOR = 'Dorico (m7)', PHR = 'Frigio', LYD = 'Lidio (Maj7#11)', MIX = 'Misolidio (7)', AEO = 'Minore Naturale (Aeolian)'
const LOC = 'Locrio', MEL = 'Minore Melodica', ALT = 'Altered (7alt)', LYD_DOM = 'Lidio Dominante', PHR_DOM = 'Frigio Dominante (7b9b13)'
const HALF_WHOLE = 'Diminuita (S/T)', WHOLE_HALF = 'Diminuita (T/S)'

// every kind of chord found in 2800 real charts
const QUALITIES = ['', 'm', '5', '6', 'm6', '69', 'm69', 'mb6', 'm#5', 'add9', 'sus2', 'sus4', 'dim', 'dim7', 'aug', '+7', 'maj7', 'maj9', 'maj13', 'maj7#11',
  'maj9#11', 'maj7#5', 'mMaj7', 'mMaj9', 'm7', 'm9', 'm11', 'm7b5', 'ø', 'm9b5', '7', '9', '11', '13', '7sus', '9sus', '13sus', '7b9sus', '7b13sus', '7susadd3',
  '7b5', '9b5', '7#5', '9#5', '7#11', '9#11', '13#11', '7b9', '7#9', '7b9#9', '7b13', '7b9b13', '7b9#5', '7#9#5', '7b9b5', '7#9b5', '7b9#11', '7#9#11', '13b9', '13#9', '7alt']

describe('key of a tune', () => {
  it('finds the key of the standards', () => {
    const key = title => { const k = detectKey(tune(title)); return k.root + (k.mode === 'minor' ? 'm' : '') }
    for (const title of ['Autumn Leaves', 'All The Things You Are', 'Stella By Starlight', 'Blue Bossa', 'So What', 'Wave', 'Take The A Train', 'Giant Steps', 'Summertime',
      'Minor ii-V-i', 'Jazz Blues in F', 'Minor Blues in C', 'Rhythm Changes (Bb)']) {
      expect(key(title), title).toBe(STANDARDS.find(s => s.title === title).key)
    }
  })
  it('tells a major key from its ii and from its relative minor', () => {
    expect(detectKey(['Dm7', 'G7', 'Cmaj7', 'Cmaj7'])).toMatchObject({ root: 'C', mode: 'major', label: 'C maggiore' })
    expect(detectKey(['Bm7b5', 'E7', 'Am7', 'Am7'])).toMatchObject({ root: 'A', mode: 'minor', label: 'A minore' })
    expect(detectKey(['C#m7b5', 'F#7', 'Bm7'])).toMatchObject({ root: 'B', mode: 'minor' })
  })
  it('finds minor keys that lean on their relative major', () => {
    const key = text => { const k = detectKey(list(text)); return k.root + (k.mode === 'minor' ? 'm' : '') }
    expect(key('| Am7 | D7 | Am7 | D7 | Am7 | D7 | Am7 | D7 |')).toBe('Am')                                       // a vamp on i-IV7
    expect(key('| Fm | Db/F | Gb/F | Fm | Eb/F | Fm |')).toBe('Fm')                                               // a pedal
    expect(key('| Am7 | Dm7 G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7b9 | Am7 | E7b9 |')).toBe('Am')
    expect(key('| Cmaj7 | Am7 | Dm7 | G7 | Em7 | A7 | Dm7 G7 | Cmaj7 |')).toBe('C')
  })
  it('takes names or chords with their beats, and skips N.C.', () => {
    expect(detectKey(list('| N.C. | Gm7 C7 | Fmaj7 | N.C. |')).root).toBe('F')
    const score = detectKey(['Dm7', 'G7', 'Cmaj7']).score
    expect(score).toBeGreaterThan(50)
    expect(score).toBeLessThanOrEqual(100)
    expect(detectKey([])).toBe(null)
    expect(detectKey(null)).toBe(null)
    expect(detectKey(['N.C.'])).toBe(null)
  })
})

describe('scale of every chord', () => {
  it('the diatonic chords of a major key', () => {
    expect(scales('| Cmaj7 | Em7 | Am7 | Dm7 G7 | Cmaj7 | Fmaj7 | Bm7b5 | Cmaj7 |', { key: C })).toEqual([ION, PHR, AEO, DOR, MIX, ION, LYD, LOC, ION])
  })
  it('a minor key: dorian or melodic minor on the tonic by what is written, b9 b13 on the V', () => {
    expect(scales('| Cm7 | Dm7b5 G7 | Cm6 | Fm7 | Abmaj7 | Dm7b5 G7alt | CmMaj7 |', { key: CM })).toEqual([DOR, LOC, PHR_DOM, MEL, DOR, LYD, LOC, ALT, MEL])
  })
  it('follows the modulations of All The Things You Are', () => {
    const s = analyseChords(tune('All The Things You Are'), { key: { root: 'Ab', mode: 'major' } })
    expect(s.slice(0, 8).map(x => x.scale)).toEqual([AEO, DOR, MIX, ION, LYD, MIX, ION, ION])
    expect(s[6].key).toEqual(C)
    expect(s[20]).toMatchObject({ reason: 'ii', scale: DOR, key: { root: 'E', mode: 'major' } })
  })
  it('dominants: by where they go', () => {
    expect(scales('| Cmaj7 | A7 | Dm7 | Db7 | Cmaj7 |', { key: C })).toEqual([ION, PHR_DOM, DOR, LYD_DOM, ION])   // to a minor chord, tritone substitute
    expect(scales('| Cmaj7 | Fm7 Bb7 | Cmaj7 |', { key: C })).toEqual([ION, DOR, LYD_DOM, ION])                 // backdoor
    expect(scales('| Cmaj7 | D7 | D7 | Dm7 G7 | Cmaj7 |', { key: C }).slice(1, 3)).toEqual([LYD_DOM, LYD_DOM])   // the II7 that stays
    expect(scales('| Cmaj7 | D7 | G7 | Cmaj7 |', { key: C })).toEqual([ION, MIX, MIX, ION])
    expect(scales('| G7sus | G7 | Cm7 | Cm7 |', { key: CM })).toEqual([PHR, PHR_DOM, DOR, DOR])                 // looks past the sus of the same root
  })
  it('modal tunes and blues', () => {
    expect(new Set(chordScales(tune('So What')))).toEqual(new Set([DOR]))
    const blues = analyseChords(tune('Jazz Blues in F'))
    expect(blues.slice(0, 3).map(x => [x.scale, x.reason])).toEqual([[MIX, 'blues'], [MIX, 'blues'], [MIX, 'blues']])
    expect(chordScales(tune('Jazz Blues in F'), { genre: 'blues' })[0]).toBe('Blues')
  })
  it('gives one answer per chord, null for N.C.', () => {
    expect(scales('| C6 | N.C. | G7 |')).toEqual([ION, null, MIX])
    expect(chordScales([])).toEqual([])
    expect(chordScales(['N.C.'])).toEqual([null])
  })
  it('the scale has every note of the chord, whatever comes before and after', () => {
    for (const q of QUALITIES) for (const next of [null, 'Fmaj7', 'Fm7', 'F7', 'Bmaj7', 'Dbmaj7', 'Dm7']) for (const prev of [null, 'Gm7', 'Gm7b5']) {
      for (const key of [null, ...['C', 'F', 'Bb', 'Ab', 'D', 'G', 'Eb'].flatMap(root => [{ root, mode: 'major' }, { root, mode: 'minor' }])]) for (const triadic of [false, true]) {
        const { scale } = chordScaleInfo('C' + q, { next, prev, key, triadic })
        const lack = chordShape('C' + q).ivs.filter(i => !SCALES[scale].includes(i))
        // the altered scale has no natural 5: it is used only where the symbol alters the chord
        if (scale === ALT) expect(lack.filter(i => i !== 7), `C${q}`).toEqual([])
        else expect(lack, `C${q} ${scale} ${next} ${JSON.stringify(key)}`).toEqual([])
        if (scale === ALT) expect(/alt|[b#]9|[b#]5|\+/.test(q), `C${q}`).toBe(true)
      }
    }
  })
  it('a chord on its own', () => {
    const want = { 'C7b5': LYD_DOM, 'Cmb6': AEO, 'C7b9sus': PHR, 'C7b9#5': ALT, 'Cmaj7#5': 'Lidio Aumentato (Maj7#5)', 'C9b5': LYD_DOM, 'Cm#5': AEO, 'C7b13sus': 'Misolidio b13',
      'Cm9b5': 'Locrio #2', 'CmMaj9': MEL, 'CM7': ION, 'Cø7': LOC, 'C7b9': HALF_WHOLE, 'Cdim7': WHOLE_HALF, 'C7(b9)': HALF_WHOLE }
    for (const [chord, scale] of Object.entries(want)) expect(getChordScale(chord), chord).toBe(scale)
    expect(getChordScale('C7', 'Fm7')).toBe(PHR_DOM)
    expect(getChordScale('C13', 'Fm7')).toBe(MIX)
    expect(getChordScale('C7#9', 'Fm7')).toBe(ALT)
    expect(getChordScale('C7', 'Fmaj7')).toBe(MIX)
    expect(getChordScale('C7', null, 'blues')).toBe('Blues')
    expect(getChordScale('Em7', null, 'jazz', C)).toBe(PHR)
    expect(getChordScale('N.C.')).toBe(ION)
  })
})

describe('voicings of the accompaniment', () => {
  const play = (symbol, prev, options) => compVoicing(chordInfo(symbol), symbol, prev, options)
  const ivs = (symbol, notes) => notes.map(n => mod12(n - chordInfo(symbol).rootPc))

  it('every chord in every key: in register, 3rd and 7th there, no clash', () => {
    for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const q of QUALITIES) {
      const v = play(root + q), is = ivs(root + q, v), name = `${root}${q} ${v}`
      expect(v[0], name).toBeGreaterThanOrEqual(49)
      expect(v[v.length - 1], name).toBeLessThanOrEqual(74)
      v.forEach((n, i) => { if (i) expect(n, name).toBeGreaterThan(v[i - 1]) })
      for (const a of v) for (const b of v) expect(b - a, name).not.toBe(13)
      // an 11 with a major 3rd is played as a sus chord; an added b6 replaces the 5th
      if (!['11', '7susadd3', 'mb6'].includes(q)) for (const g of chordInfo(root + q).guide) expect(is, name).toContain(g.iv)
      expect(is.includes(4) && is.includes(5), name).toBe(false)
      const scale = SCALES[getChordScale(root + q)], own = chordShape(root + q).ivs
      is.forEach(i => expect(own.includes(i) || scale.includes(i), name).toBe(true))
    }
  })
  it('plays the alterations written, and only tensions of the scale', () => {
    expect(ivs('C7b9', play('C7b9'))).toContain(1)
    expect(ivs('C7#9', play('C7#9'))).toContain(3)
    expect(ivs('C7#11', play('C7#11'))).toContain(6)
    expect(ivs('Cmaj7#5', play('Cmaj7#5'))).toContain(8)
    expect(ivs('C7b9sus', play('C7b9sus'))).toEqual(expect.arrayContaining([5, 10, 1]))
    expect(ivs('Cm7b5', play('Cm7b5'))).not.toContain(2)
    expect(ivs('Em7', play('Em7', null, { scale: PHR }))).not.toContain(2)
    expect(ivs('G7', play('G7', null, { scale: PHR_DOM }))).toContain(1)
    expect(ivs('Dm7/G', play('Dm7/G'))).toEqual(expect.arrayContaining([3, 10, 7]))
  })
  it('moves by step through the changes, and stays when the chord stays', () => {
    let sum = 0, n = 0
    for (const title of ['Autumn Leaves', 'All The Things You Are', 'Stella By Starlight', 'Giant Steps', 'Jazz Blues in F']) {
      const chords = tune(title), all = chordScales(chords)
      let prev = null
      chords.forEach((c, i) => {
        const v = play(c.symbol, prev, { scale: all[i] })
        if (prev && c.symbol === chords[i - 1].symbol && all[i] === all[i - 1]) expect(v).toEqual(prev)
        else if (prev) { sum += (Math.abs(v[0] - prev[0]) + Math.abs(v[1] - prev[1])) / 2; n++ }
        prev = v
      })
    }
    expect(sum / n).toBeLessThan(2)
  })
  it('adds the root, or the bass of a slash chord, when no bass plays', () => {
    const v = play('Dm7', null, { withRoot: true })
    expect(mod12(v[0])).toBe(2)
    expect(v[0]).toBeLessThan(52)
    expect(v[1]).toBeGreaterThan(v[0])
    expect(mod12(play('C7/E', null, { withRoot: true })[0])).toBe(4)
    const next = play('G7', v, { withRoot: true })
    expect(Math.abs(next[1] - v[1])).toBeLessThanOrEqual(2)
  })
  it('does without a chord, or with a scale only', () => {
    expect(compVoicing(null, 'N.C.', null)).toEqual([])
    const info = { rootPc: 0, bassPc: 0, group: 'min', tones: [0, 3, 7, 10].map(iv => ({ iv })) }
    expect(compVoicing(info, '', null).map(mod12)).toEqual(expect.arrayContaining([3, 10]))
  })
})

describe('guide tone movement', () => {
  it('measures from the nearest guide tone of the chord before', () => {
    const Dm7 = [5, 0], G7 = [11, 5]
    expect(guideMove(11, Dm7)).toBe(-1)     // C -> B
    expect(guideMove(5, Dm7)).toBe(0)       // F stays
    expect(guideMove(4, G7)).toBe(-1)       // F -> E
    expect(guideMove(11, G7)).toBe(0)       // B stays
    expect(guideMove(0, [11, null])).toBe(1)
  })
  it('has nothing to say without a note or a chord before', () => {
    expect(guideMove(null, [5, 0])).toBe(null)
    expect(guideMove(5)).toBe(null)
    expect(guideMove(5, [null, null])).toBe(null)
  })
})
