import { describe, it, expect, beforeEach } from 'vitest'
import { readIreal, unscramble, chordsOf } from '../../src/utils/ireal.js'
import { parseForm, formToText, splitBeats, chordInfo } from '../../src/utils/standards.js'
import { getChordIntervals } from '../../src/utils/chordParser.js'
import { getNoteIdx } from '../../src/utils/theory.js'
import { addSongs, allSongs, findSong, removeSong, songId } from '../../src/utils/songbook.js'

// A chart in the plain, documented format
const chart = c => readIreal(`irealbook://Test=Parker Charlie=Medium Swing=C=n=${c}`).songs[0].chords

describe('iReal Pro charts', () => {
  it('reads title, composer, key and style', () => {
    const [s] = readIreal('irealbook://Song, The=Parker Charlie=Bossa Nova=A-=n=T44[C^7 |A-7 |D-9 |G7#5 Z').songs
    expect(s).toMatchObject({ title: 'The Song', composer: 'Charlie Parker', key: 'Am', style: 'Latin', bpm: 140 })
    expect(s.chords).toBe('| Cmaj7 | Am7 | Dm9 | G7#5 |')
  })
  it('puts chords on the beat of their cell', () => {
    expect(chart('T44[C F |C  F|CppF|CFGC Z')).toBe('| C F | C / / F | % | C F G C |')
    expect(chart('T34[C F |C  F Z')).toBe('| [3/4] C F | % |')
  })
  it('fits four cells to other meters', () => {
    const beats = (cells, meter) => chordsOf(cells, meter).map(c => c.beats)
    expect(beats(['C', '', 'F', ''], '5/4')).toEqual([3, 2])
    expect(beats(['C', '', 'F', ''], '6/8')).toEqual([3, 3])
    expect(beats(['C', '', 'F', ''], '2/2')).toEqual([1, 1])
    expect(beats(['C', 'F', 'G', ''], '3/4')).toEqual([1, 1, 1])
  })
  it('writes out repeats and endings', () => {
    expect(chart('{C   |N1D-   }|N2G7   ]')).toBe('| C | Dm | C | G7 |')
    expect(chart('{<3x>C   |F   }[G   Z')).toBe('| C | F | C | F | C | F | G |')
    expect(chart('{C   |N1D-   }|N0G7   ]')).toBe('| C | Dm | C | G7 |')
  })
  it('follows D.C., D.S., fine and coda', () => {
    expect(chart('*A[C   |F <Fine>  ]*B[D-   |G7 <D.C. al Fine>  Z')).toBe('| [A] C | F | [B] Dm | G7 | [A] C | F |')
    expect(chart('[C   |SF   |G7   Q|A-   |D- <D.S. al Coda>  ][QE-   Z')).toBe('| C | F | G7 | Am | Dm | F | G7 | Em |')
    expect(chart('{C   |N1D-   }|N2G7   ][F  <D.C. al 2nd End.> Z')).toBe('| C | Dm | C | G7 | F | C | G7 |')
  })
  it('repeats bars, holds chords, reads bass notes and N.C.', () => {
    expect(chart('[C   | x  |D-7   |G7   | r|    |n   Z')).toBe('| C | % | Dm7 | G7 | Dm7 | G7 | N.C. |')
    expect(chart('[C7   |W/Bb   |A7(Ebo7)   Z')).toBe('| C7 | C7/Bb | A7 |')
    expect(chart('[Cb7   |sEh,A7,lD-   Z')).toBe('| Cb7 | Em7b5 A7 Dm / |')
  })
  it('keeps free text out of the chord symbols', () => {
    expect(chart('[C* x4*   |D*b5*   |G*  *   |C*maj9#11*   |n   |W/B   Z')).toBe('| C | Dmajb5 | G | Cmaj9#11 | N.C. | % |')
  })
  it('unscrambles the exported format', () => {
    const plain = 'T44[C^7   |A-7   |D-9   |G7#5   |C^7   |A-7   |D-9   |G7   |F^7   |E-7   Z'
    // scrambling is its own inverse
    const coded = '1r34LbKcu7' + unscramble(plain)
    const link = 'irealb://' + encodeURIComponent(`One=Davis Miles==Ballad=C==${coded}==72=3===Two==Waltz=F==${coded}==0=0===My list`)
    const r = readIreal(`<a href="${link}">x</a>`)
    expect(r.name).toBe('My list')
    expect(r.songs.map(s => [s.title, s.composer, s.key, s.bpm])).toEqual([['One', 'Miles Davis', 'C', 72], ['Two', '', 'F', 150]])
    expect(r.songs[0].chords).toBe('| Cmaj7 | Am7 | Dm9 | G7#5 | Cmaj7 | Am7 | Dm9 | G7 | Fmaj7 | Em7 |')
  })
  it('ignores text that is not a chart', () => {
    expect(readIreal('hello').songs).toEqual([])
    expect(readIreal('irealbook://A=B=C=D=n=<Drum notes>Z')).toMatchObject({ songs: [], failed: ['A'] })
  })
})

describe('chart text', () => {
  it('shares a bar the usual way in every meter', () => {
    expect(splitBeats(2, '4/4')).toEqual([2, 2])
    expect(splitBeats(3, '4/4')).toEqual([2, 1, 1])
    expect(splitBeats(2, '3/4')).toEqual([2, 1])
    expect(splitBeats(2, '5/4')).toEqual([3, 2])
    expect(splitBeats(2, '6/8')).toEqual([3, 3])
    expect(splitBeats(4, '12/8')).toEqual([3, 3, 3, 3])
  })
  it('reads and writes sections, meters and slashes', () => {
    const text = '| [A] [3/4] Dm7 / G7 | [B] [4/4] Cmaj7 / / G7 | % | N.C. |'
    const form = parseForm(text)
    expect(form.map(b => b.chords.map(c => c.beats))).toEqual([[2, 1], [3, 1], [3, 1], [4]])
    expect(form.map(b => b.section)).toEqual(['A', 'B', '', ''])
    expect(formToText(form)).toBe('| [A] [3/4] Dm7 G7 | [B] [4/4] Cmaj7 / / G7 | % | N.C. |')
    expect(parseForm('[A] [3/4] | Dm7 | G7 |')[0]).toMatchObject({ meter: '3/4', section: 'A' })
  })
})

describe('chord symbols of real charts', () => {
  it('gives each quality its notes', () => {
    const iv = s => [...getChordIntervals(s)].sort((a, b) => a - b)
    expect(iv('C7#5')).toEqual([0, 4, 8, 10])
    expect(iv('C13b9')).toEqual([0, 1, 4, 9, 10])
    expect(iv('Cm69')).toEqual([0, 2, 3, 7, 9])
    expect(iv('CmMaj9')).toEqual([0, 2, 3, 7, 11])
    expect(iv('CM7')).toEqual([0, 4, 7, 11])
    expect(iv('C7/Bb')).toEqual([0, 4, 7, 10])
    expect(chordInfo('N.C.')).toBe(null)
  })
  it('knows every spelling of a root', () => {
    expect(['Cb', 'Fb', 'E#', 'B#'].map(getNoteIdx)).toEqual([11, 4, 5, 0])
  })
})

describe('songbook', () => {
  beforeEach(() => localStorage.clear())
  it('adds, replaces and removes imported tunes', () => {
    const { songs } = readIreal('irealbook://Mine=Me Just=Ballad=C=n=[C   Z')
    expect(addSongs(songs)).toEqual({ ok: true, added: 1, updated: 0 })
    expect(addSongs(songs)).toEqual({ ok: true, added: 0, updated: 1 })
    expect(findSong(songs[0].id).title).toBe('Mine')
    expect(new Set(allSongs.value.map(songId)).size).toBe(allSongs.value.length)
    removeSong(songs[0].id)
    expect(findSong(songs[0].id)).toBe(undefined)
  })
})
