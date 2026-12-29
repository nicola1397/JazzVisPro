import { describe, it, expect } from 'vitest'
import { parseKey, keyText, chordMover, cycleKey, usesFlats } from '../../src/utils/transpose.js'
import { SCALES, chordOfScale, getNoteIdx, ROOT_NAMES } from '../../src/utils/theory.js'

const move = (from, to, chords) => chords.split(' ').map(chordMover(parseKey(from), parseKey(to))).join(' ')

describe('moving to another key', () => {
  it('reads keys', () => {
    expect(['Em', 'E-', 'Bb', 'F#m', 'Cmaj7'].map(k => keyText(parseKey(k)))).toEqual(['Em', 'Em', 'Bb', 'F#m', 'C'])
    expect(parseKey('')).toBe(null)
  })
  it('names the notes as the new key does', () => {
    expect(move('C', 'Eb', 'Dm7 G7 Cmaj7')).toBe('Fm7 Bb7 Ebmaj7')
    expect(move('C', 'A', 'Dm7 G7 Cmaj7')).toBe('Bm7 E7 Amaj7')
    expect(move('C', 'E', 'Bm7b5 E7alt Am7')).toBe('D#m7b5 G#7alt C#m7')
    expect(move('Bb', 'B', 'Bbmaj7 Ebmaj7')).toBe('Bmaj7 Emaj7')
    expect(move('C', 'Ab', 'Dbmaj7 C7/E')).toBe('Amaj7 Ab7/C')          // not Bbbmaj7
  })
  it('keeps the distances whatever the names', () => {
    for (const from of ROOT_NAMES) for (const to of ROOT_NAMES) for (const c of ROOT_NAMES) {
      const semis = (getNoteIdx(to) - getNoteIdx(from) + 12) % 12
      const out = chordMover(parseKey(from), parseKey(to))(c + '7')
      expect(getNoteIdx(out.slice(0, -1))).toBe((getNoteIdx(c) + semis) % 12)
    }
  })
  it('leaves what is not a chord alone', () => {
    expect(move('C', 'D', 'N.C. %')).toBe('N.C. %')
  })
  it('goes through the twelve keys and back home', () => {
    for (const cycle of ['fourths', 'up', 'down']) {
      const keys = Array.from({ length: 12 }, (_, i) => keyText(cycleKey(parseKey('Cm'), cycle, i)))
      expect(new Set(keys).size).toBe(12)
      expect(keyText(cycleKey(parseKey('Cm'), cycle, 12))).toBe('Cm')
    }
    expect([0, 1, 2, 3].map(i => cycleKey(parseKey('C'), 'fourths', i).root)).toEqual(['C', 'F', 'Bb', 'Eb'])
  })
  it('knows which keys have flats', () => {
    expect(['F', 'Dm', 'Gm', 'Cm'].every(k => usesFlats(parseKey(k)))).toBe(true)
    expect(['G', 'Em', 'E', 'F#m'].some(k => usesFlats(parseKey(k)))).toBe(false)
  })
})

describe('the chord of a scale', () => {
  it('keeps the third, fifth and seventh that define it', () => {
    const of = name => chordOfScale(SCALES[name]).join(' ')
    expect(of('Ionio (Maj7)')).toBe('0 4 7 11')
    expect(of('Locrio')).toBe('0 3 6 10')
    expect(of('Altered (7alt)')).toBe('0 4 8 10')
    expect(of('Diminuita (T/S)')).toBe('0 3 6 9')
    expect(of('Diminuita (S/T)')).toBe('0 4 7 10')
    expect(of('Bebop Dorica')).toBe('0 3 7 10')
    expect(of('Bebop Dominante')).toBe('0 4 7 10')
    expect(of('Lidio Aumentato (Maj7#5)')).toBe('0 4 8 11')
    expect(of('Blues')).toBe('0 3 7 10')
    expect(of('Maggiore Pentatonica')).toBe('0 4 7')
  })
})
