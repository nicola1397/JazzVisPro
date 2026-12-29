// Moving chords and whole charts to another key, with the names that key uses
// (Dm7 G7 C up a minor third is Fm7 Bb7 Eb, never Fm7 A#7 D#).
import { NOTES, NOTES_FLAT, ROOT_NAMES, getNoteIdx, spellAbove } from './theory.js'
import { parseChord } from './chordParser.js'

// Minor keys are written with sharps for C#, F# and G#: fewer accidentals than Db, Gb and Ab minor.
export const MINOR_KEY_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']
const LETTERS = 'CDEFGAB'
const AWKWARD = /^(Cb|Fb|E#|B#)$|##|bb/          // right, but nobody writes them on a chart

// 'Em', 'E-', 'Bb' -> { root, mode }, or null
export function parseKey(text) {
  const m = String(text || '').trim().match(/^([A-G][#b]?)\s*(m(?!aj)|-)?/)
  return m && getNoteIdx(m[1]) !== -1 ? { root: m[1], mode: m[2] ? 'minor' : 'major' } : null
}

export function keyAt(pc, mode) {
  const i = ((pc % 12) + 12) % 12
  return { root: (mode === 'minor' ? MINOR_KEY_NAMES : ROOT_NAMES)[i], mode }
}

export const keyText = key => (key ? key.root + (key.mode === 'minor' ? 'm' : '') : '')

// Does the signature of this key have flats? (C and Am count as flat: jazz writes Bb and Eb there)
export function usesFlats(key) {
  const major = (getNoteIdx(key.root) + (key.mode === 'minor' ? 3 : 0)) % 12
  return key.root.includes('b') || (!key.root.includes('#') && [0, 5, 10, 3, 8, 1].includes(major))
}

// A function that renames a note from one key to the other
export function noteMover(from, to) {
  const semis = (getNoteIdx(to.root) - getNoteIdx(from.root) + 12) % 12
  const steps = (LETTERS.indexOf(to.root[0]) - LETTERS.indexOf(from.root[0]) + 7) % 7
  return name => {
    const pc = getNoteIdx(name)
    if (pc === -1 || (!semis && !steps)) return name
    const spelled = spellAbove(name, semis, steps)
    return spelled && !AWKWARD.test(spelled) ? spelled : (usesFlats(to) ? NOTES_FLAT : NOTES)[(pc + semis) % 12]
  }
}

// ... and one that renames a chord, its bass included: C7/E -> Eb7/G
export function chordMover(from, to) {
  const move = noteMover(from, to)
  return symbol => {
    const p = parseChord(symbol)
    if (!p || getNoteIdx(p.root) === -1) return symbol
    const rest = p.bass ? p.rest.trim().slice(0, -p.bass.length) + move(p.bass) : p.rest
    return move(p.root) + rest
  }
}

// The usual name instead of Cb, E# or a double accidental
export const plainName = name => (AWKWARD.test(name) ? NOTES_FLAT[getNoteIdx(name)] : name)

// ── The twelve keys, one after the other ──────────────────────────────────────
// Semitones from one key to the next. Fourths is the usual order (C F Bb Eb...): each key is the
// V of the next one.
export const KEY_CYCLES = { fourths: 5, up: 1, down: 11 }

export function cycleKey(key, cycle, turns) {
  return KEY_CYCLES[cycle] ? keyAt(getNoteIdx(key.root) + KEY_CYCLES[cycle] * turns, key.mode) : key
}
