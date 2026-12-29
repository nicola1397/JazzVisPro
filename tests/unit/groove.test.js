import { describe, it, expect } from 'vitest'
import { STANDARDS, chordInfo, parseForm, splitBeats } from '../../src/utils/standards.js'
import {
  BASS_HI, BASS_LO, barsOfSteps, countIn, fillHits, meterInfo, phraseLift, phrasesOf, planBar, ramp, restingChord,
  sequencer, swingAt, unitSeconds, velGain, walkLine,
} from '../../src/utils/groove.js'

const near = (list, want) => { expect(list.length).toBe(want.length); list.forEach((x, i) => expect(x).toBeCloseTo(want[i], 2)) }
const withInfo = text => parseForm(text).map(b => ({ ...b, chords: b.chords.map(c => ({ ...c, info: chordInfo(c.symbol) })) }))
const hits = (plan, voice) => plan.events.filter(e => e.voice === voice).map(e => e.at)
const bar = (text, more) => { const [b, next] = withInfo(text); return planBar({ bar: b, next: next?.chords[0] ?? null, bpm: 120, vary: 0, ...more }) }
function seeded(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 } }

describe('count-in', () => {
  const said = (...a) => { const c = countIn(...a); return { bars: c.bars, at: c.events.map(e => e.at), labels: c.events.map(e => e.label) } }
  it('is one bar when slow, "one . two . one two three four" when faster', () => {
    expect(said('4/4', 100)).toEqual({ bars: 1, at: [0, 1, 2, 3], labels: [1, 2, 3, 4] })
    expect(said('4/4', 120)).toEqual({ bars: 2, at: [0, 2, 4, 5, 6, 7], labels: [1, 2, 1, 2, 3, 4] })
    expect(said('4/4', 300)).toEqual(said('4/4', 120))
  })
  it('follows the meter', () => {
    expect(said('3/4', 72)).toEqual({ bars: 1, at: [0, 1, 2], labels: [1, 2, 3] })
    expect(said('3/4', 150)).toEqual({ bars: 2, at: [0, 3, 4, 5], labels: [1, 1, 2, 3] })
    expect(said('5/4', 170).labels).toEqual([1, 2, 3, 4, 5, 1, 2, 3, 4, 5])
    expect(countIn('5/4', 170).events.filter(e => e.level === 2).map(e => e.at)).toEqual([3, 8])
    expect(said('6/8', 60).labels).toEqual([1, 1, 2, 3, 4, 5, 6])
    expect(said('2/2', 100).at).toEqual([0, 1, 2, 2.5, 3, 3.5])
  })
})

describe('meter and tempo', () => {
  it('counts the felt pulse', () => {
    near(['4/4', '2/2', '6/8', '7/8'].map(m => unitSeconds(meterInfo(m), 120)), [0.5, 0.5, 1 / 6, 0.25])
  })
  it('flattens the swing as the tempo rises', () => {
    near([60, 120, 200, 240, 300, 340].map(b => swingAt('jazz', 60 / b)), [0.667, 0.667, 0.667, 0.6, 0.5, 0.5])
    expect(swingAt('bossa', 0.5)).toBe(0.5)
  })
})

describe('dynamics', () => {
  it('has equal steps for the ear', () => {
    near([1, 0.9, 0.5, 0].map(velGain), [1, 0.708, 0.178, 0])
    const g = ramp(0.46, 0.76, 6).map(velGain)
    const ratios = g.slice(1).map((x, i) => x / g[i])
    ratios.forEach(r => expect(r).toBeCloseTo(ratios[0], 6))
    expect(ratios[0]).toBeGreaterThan(1)
  })
  it('grows only towards the end of a phrase', () => {
    const p = phrasesOf(Array(12).fill({}))
    expect(p.map(x => x.k)).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3])
    expect(p.filter(x => x.top).length).toBe(4)
    near([[0, 0], [6, 0], [6, 0.5], [7, 0], [7, 0.5]].map(([k, x]) => phraseLift({ k, len: 8, top: true }, x)), [0, 0, 0.025, 0.05, 0.075])
  })
  it('fills with a crescendo, in triplets when it swings, and lands on the next beat one', () => {
    const f = fillHits('jazz', meterInfo('4/4'), 0.5)
    near(f.map(h => h[1]), [2, 2.33, 2.67, 3, 3.33, 3.67])
    expect(f.every((h, i) => !i || h[2] > f[i - 1][2])).toBe(true)
    expect(fillHits('rock', meterInfo('4/4'), 0.5).length).toBe(8)
    const after = bar('| Dm7 |', { arrive: true })
    expect([hits(after, 'crash'), hits(after, 'kick')[0]]).toEqual([[0], 0])
  })
})

describe('drum patterns', () => {
  it('plays the swing ride with the hi-hat on 2 and 4', () => {
    const p = bar('| Dm7 |')
    near(hits(p, 'ride'), [0, 1, 1.667, 2, 3, 3.667])
    expect(hits(p, 'pedal')).toEqual([1, 3])
  })
  it('plays a waltz and a 5/4 in their own meter', () => {
    const w = bar('| [3/4] Dm7 |')
    near(hits(w, 'ride'), [0, 1, 1.667, 2])
    expect(hits(w, 'pedal')).toEqual([1])
    expect(hits(bar('| [5/4] Dm7 |'), 'pedal')).toEqual([1, 4])
  })
  it('keeps the two bars of the bossa stick', () => {
    const stick = n => hits(bar('| Dm7 |', { style: 'bossa', n }), 'stick')
    expect([stick(0), stick(1), stick(2)]).toEqual([[0, 1.5, 3], [1, 2.5], [0, 1.5, 3]])
  })
  it('keeps time alone on a N.C.', () => {
    const p = bar('| N.C. |')
    expect(new Set(p.events.map(e => e.part))).toEqual(new Set(['chord', 'click', 'drums']))
    expect(p.bass).toBe(null)
  })
})

describe('walking bass', () => {
  it('leads to the next root and starts from the bass of a slash chord', () => {
    const line = (a, b, n, prev) => walkLine({ info: chordInfo(a), next: chordInfo(b), n, prev, rnd: () => 0.5 })
    const l = line('Dm7', 'G7', 4, null)
    expect(l[0] % 12).toBe(2)
    expect(Math.abs(l[3] - 43)).toBeLessThanOrEqual(2)
    expect(line('C7/E', 'F7', 4, null)[0] % 12).toBe(4)
  })
  it('stays in its register without repeated notes or big leaps, on every tune', () => {
    const rnd = seeded(7)
    for (const s of STANDARDS) {
      const form = withInfo(s.chords)
      let prev = null
      for (let n = 0; n < form.length * 6; n++) {
        const b = form[n % form.length]
        const p = planBar({ bar: b, next: form[(n + 1) % form.length].chords[0], n, bpm: 140, prevBass: prev, rnd })
        for (const e of p.events.filter(x => x.part === 'bass')) {
          expect(e.midi).toBeGreaterThanOrEqual(BASS_LO)
          expect(e.midi).toBeLessThanOrEqual(BASS_HI)
          if (prev !== null) expect(Math.abs(e.midi - prev), s.title).toBeLessThanOrEqual(9)
          const chord = b.chords.length === 1 && e.at === 0 ? b.chords[0] : null
          if (chord) expect(e.midi % 12, s.title).toBe(chord.info.bassPc)
          prev = e.midi
        }
      }
    }
  })
})

describe('form', () => {
  it('ends on the last chord, or on the tonic after a turnaround', () => {
    const p = bar('| Dm7 Cmaj7 |', { final: true })
    const late = p.events.filter(e => e.at >= 2 && !['click', 'chord'].includes(e.part))
    expect(late.map(e => e.voice || e.part).sort()).toEqual(['bass', 'comp', 'crash', 'kick'])
    const rest = title => { const r = restingChord(withInfo(STANDARDS.find(s => s.title === title).chords)); return r && r.symbol }
    expect([rest('Jazz Blues in F'), rest('Blue Bossa'), rest('Autumn Leaves')]).toEqual(['F7', 'Cm7', null])
  })
  it('finds the bar lines in the steps of the Player', () => {
    const s = (bars, beats = 4) => ({ bars, beats, denominator: 4 })
    const out = barsOfSteps([s(1 / 3), s(1 / 3), s(1 / 3), s(0.5), s(0.5), s(2), s(1, 3)], splitBeats)
    expect(out.map(b => [b.meter, b.chords.map(c => c.beats)])).toEqual([['4/4', [2, 1, 1]], ['4/4', [2, 2]], ['4/4', [4]], ['4/4', [4]], ['3/4', [3]]])
    expect(out[3].chords[0].same).toBe(true)
  })
  it('strikes each chord of an exercise on its beat', () => {
    const p = bar('| F7 Gm7 C7 |', { plain: true })
    for (const c of p.events.filter(e => e.part === 'chord')) expect(p.events.some(e => e.part === 'comp' && e.at === c.at && e.chord.symbol === c.chord.symbol)).toBe(true)
  })
  it('splits three chords on the groups of the bar', () => {
    expect([splitBeats(3, '5/4'), splitBeats(3, '7/4'), splitBeats(3, '2/2')]).toEqual([[2, 1, 2], [2, 2, 3], [1, 0.5, 0.5]])
  })
  it('fires events on the clock', () => {
    const fired = []
    let left = 2
    const seq = sequencer({
      start: 0, bpm: () => 120, fire: (e, t) => fired.push(t),
      nextBar: () => (left-- > 0 ? { info: meterInfo('4/4'), units: 4, events: [{ at: 0 }, { at: 2.5 }] } : null),
    })
    let alive = true
    for (let now = 0; alive && now < 10; now += 0.025) alive = seq.run(now, 0.15)
    near(fired, [0, 1.25, 2, 3.25])
    expect(alive).toBe(false)
  })
})
