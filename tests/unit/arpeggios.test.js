import { describe, it, expect } from 'vitest'
import { CAGED_ORDER, KEY_NAMES, cagedArpeggio, keyPc, midiAt } from '../../src/course/theory.js'

const CHORDS = { major: [0, 4, 7], minor: [0, 3, 7], maj7: [0, 4, 7, 11], dom7: [0, 4, 7, 10], m7: [0, 3, 7, 10] }

describe('arpeggios of the CAGED shapes', () => {
  it('skip no chord tone between their lowest and highest note', () => {
    const skipped = []
    for (const [name, ints] of Object.entries(CHORDS)) for (const key of KEY_NAMES) for (const shape of CAGED_ORDER) {
      const midis = cagedArpeggio(key, shape, ints, 1).dots.map(d => midiAt(d.s, d.f))
      for (let m = Math.min(...midis); m <= Math.max(...midis); m++) {
        if (ints.includes((m - keyPc(key) + 120) % 12) && !midis.includes(m)) skipped.push(`${key} ${name} ${shape}: ${m}`)
      }
      expect([...midis].sort((a, b) => a - b)).toEqual(midis)
    }
    expect(skipped).toEqual([])
  })
  it('know the roots that F# major and Gb major need', () => {
    expect(['E#', 'B#', 'Cb', 'Fb'].map(keyPc)).toEqual([5, 0, 11, 4])
  })
})
