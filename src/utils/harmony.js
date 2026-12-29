// The harmony of a tune: its key, the scale of every chord in its context, and the voicings
// of the accompaniment. Pure functions, no audio and no Vue.
import { ROOT_NAMES, SCALES, getNoteIdx } from './theory.js'
import { chordScaleInfo, chordShape, getChordScale, keyTonic } from './chordParser.js'
import { chordInfo } from './standards.js'

const mod12 = n => ((n % 12) + 12) % 12

// Minor keys are usually written with sharps for C#, F#, G# (fewer accidentals than Db, Gb, Ab minor)
const MINOR_KEY_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B']
const keyOf = (tonic, minor) => ({ root: (minor ? MINOR_KEY_NAMES : ROOT_NAMES)[tonic], mode: minor ? 'minor' : 'major' })

// 'Dm7' or { symbol: 'Dm7', beats: 2 } -> { root, ivs, family, seventh, symbol, beats, at }, null for N.C.
function readChords(chords) {
  return (chords || []).map((c, at) => {
    const symbol = typeof c === 'string' ? c : c?.symbol, shape = chordShape(symbol)
    return shape && { ...shape, symbol, beats: (typeof c === 'string' ? 0 : c.beats) || 4, at }
  })
}
const isFifth = (a, b) => mod12(b.root - a.root) === 5
const isV = c => c.family === 'dom' || (c.family === 'sus' && c.seventh)
const isRest = (c, minor) => c.family === (minor ? 'min' : 'maj')      // can be the tonic of that mode

// ── Key of a tune ──────────────────────────────────────────────────────────────

// What speaks for a key, each between 0 and 1 (darkV between -1 and 1), and how much it weighs for a
// major and for a minor key. Weights fitted on half of a book of 1460 charts whose key is known,
// checked on the other half and on four more books.
const FEATURES = [
  //              major minor
  ['mode',        -1.2, -1.2],   // counts for the minor keys only: they are fewer
  ['last',         0.7,  1.7],   // the tune ends on the tonic
  ['lastV',        0.4, -0.2],   // the tune ends on the V7 that leads back to the top
  ['lastRest',     1.1,  1],     // the last chord that can be a tonic is this one (a turnaround may follow)
  ['first',        1.6,  2.4],   // the tune starts on the tonic
  ['time',         2.6,  4.2],   // share of the time spent on the tonic
  ['dominant1',    2.6,  2.6],   // share of the time spent on a dominant tonic (blues)
  ['cadence',      2.2,  0.6],   // share of the V7-I cadences that land here
  ['lastCadence',  0.6, -0.2],   // the last V7-I cadence lands here
  ['twoFive',      2,    2.2],   // share of the ii-V pairs (iiø-V in minor) that point here
  ['notes',        2.9,  2.6],   // share of the notes that belong to the key (in minor with both 7ths)
  ['firstRest',    0.6,  0.2],   // the first chord that can be a tonic is this one
  ['firstV',      -1.2, -0.5],   // the tune starts on the V7
  ['pedal',        4,    3.2],   // share of the time the bass is on the tonic, slash chords included
  ['darkV',       -0.6,  0.7],   // share of its V7 with b9, #9 or b13: plus in minor, minus in major
  ['timeV',        1,    1.1],   // share of the time spent on its V7
  ['natural',      2.7,  2.3],   // share of the notes that belong to its key signature
  ['four',         0.5,  0.3],   // share of the time spent on the IV (iv in minor)
]
const MAJOR_NOTES = [0, 2, 4, 5, 7, 9, 11], MINOR_NOTES = [0, 2, 3, 5, 7, 8, 10, 11], NATURAL_MINOR = [0, 2, 3, 5, 7, 8, 10]

const bassOf = c => {
  const pc = getNoteIdx((/\/([A-G][b#]?)$/.exec(c.symbol) || [])[1])
  return pc >= 0 ? pc : c.root
}

function keyFeatures(list, tonic, minor) {
  const last = list[list.length - 1], first = list[0]
  const home = c => c.root === tonic && isRest(c, minor), dom = c => c.root === tonic && c.family === 'dom' && !minor
  const total = list.reduce((a, c) => a + c.beats, 0)
  const time = f => list.reduce((a, c) => a + (f(c) ? c.beats : 0), 0) / total
  const ring = i => list[(i + 1) % list.length]
  const cad = list.flatMap((c, i) => (isV(c) && isFifth(c, ring(i)) && ['maj', 'min'].includes(ring(i).family) ? [ring(i)] : []))
  const pairs = list.flatMap((c, i) => {
    const v = list[i + 1]
    return v && isV(v) && isFifth(c, v) && ['min', 'half'].includes(c.family) ? [{ tonic: mod12(v.root + 5), minor: c.family === 'half' }] : []
  })
  const share = (all, f) => (all.length ? all.filter(f).length / all.length : 0)
  const inside = scale => list.reduce((a, c) => a + c.beats * share(c.ivs, i => scale.includes(mod12(c.root + i - tonic))), 0) / total
  const rests = list.filter(c => ['maj', 'min'].includes(c.family))
  const ownV = c => isV(c) && mod12(c.root + 5) === tonic
  const dark = c => [1, 3, 8].some(i => c.ivs.includes(i))
  return [
    +minor, +home(last), +ownV(last), +(!!rests.length && home(rests[rests.length - 1])), +home(first),
    time(home), time(dom), share(cad, home), +(!!cad.length && home(cad[cad.length - 1])),
    share(pairs, x => x.tonic === tonic && x.minor === minor), inside(minor ? MINOR_NOTES : MAJOR_NOTES),
    +(!!rests.length && home(rests[0])), +ownV(first), time(c => bassOf(c) === tonic), (minor ? 1 : -1) * share(list.filter(ownV), dark),
    time(ownV), inside(minor ? NATURAL_MINOR : MAJOR_NOTES), time(c => c.root === mod12(tonic + 5) && isRest(c, minor)),
  ]
}

// { root, mode, score, label }; the score is how sure it is, from 0 to 100. Null without chords.
// chords: symbols, or { symbol, beats } so that long chords count more.
export function detectKey(chords) {
  const list = readChords(chords).filter(Boolean)
  if (!list.length) return null
  const all = []
  for (const minor of [false, true]) {
    for (let tonic = 0; tonic < 12; tonic++) {
      all.push({ tonic, minor, sum: keyFeatures(list, tonic, minor).reduce((a, x, i) => a + x * FEATURES[i][minor ? 2 : 1], 0) })
    }
  }
  const best = all.reduce((a, x) => (x.sum > a.sum ? x : a))
  const key = keyOf(best.tonic, best.minor)
  const score = 100 / all.reduce((a, x) => a + Math.exp(x.sum - best.sum), 0)
  return { ...key, score, label: `${key.root} ${best.minor ? 'minore' : 'maggiore'}` }
}

// ── The key of the moment ──────────────────────────────────────────────────────
// Standards change key for a few bars at a time. Each chord costs little in a key where it is
// usual and more where it is not; the cheapest way through the tune, with a price for every change
// of key, gives the key each chord is heard in.
const ODD = 1.4
const COST = {
  major: {
    maj: { 0: 0, 5: 0, 7: 0.3, 10: 0.7, 8: 0.7, 3: 0.8, 1: 0.7, 2: 1 },
    dom: { 7: 0, 2: 0.4, 9: 0.4, 4: 0.6, 11: 0.7, 0: 0.6, 10: 0.5, 5: 0.6, 1: 0.5, 8: 0.6, 3: 0.7, 6: 0.9 },
    min: { 2: 0, 9: 0, 4: 0, 5: 0.5, 7: 0.7, 11: 0.8, 0: 1.1, 6: 0.9 },
    half: { 11: 0.2, 6: 0.4, 2: 0.7, 4: 0.5, 9: 0.8 },
  },
  minor: {
    maj: { 3: 0.3, 8: 0.1, 10: 0.4, 1: 0.5, 5: 0.9, 7: 0.3, 0: 1.2 },
    dom: { 7: 0, 0: 0.6, 5: 0.4, 8: 0.2, 10: 0.5, 2: 0.4, 3: 0.6, 1: 0.5 },
    min: { 0: 0, 5: 0, 7: 0.4, 2: 0.7 },
    half: { 2: 0, 9: 0.4 },
  },
}
const CHANGE = { same: 0, relative: 1, parallel: 1.2, other: 1.4 }

function changeCost(a, b) {
  if (a.tonic === b.tonic) return a.minor === b.minor ? CHANGE.same : CHANGE.parallel
  const relative = a.minor !== b.minor && mod12((a.minor ? b : a).tonic - (a.minor ? a : b).tonic) === 9
  return relative ? CHANGE.relative : CHANGE.other
}

function localKeys(list, home, blues) {
  const keys = [false, true].flatMap(minor => Array.from({ length: 12 }, (_, tonic) => ({ tonic, minor })))
  const cost = (i, k) => {
    const c = list[i], next = list[i + 1], after = list[i + 2]
    const d = mod12(c.root - k.tonic), family = c.family === 'sus' && c.seventh ? 'dom' : c.family
    const table = COST[k.minor ? 'minor' : 'major'][family]
    const atHome = k.tonic === home.tonic && k.minor === home.minor
    const usual = blues && atHome && family === 'dom' && (d === 0 || d === 5)              // I7 and IV7 of a blues
    let x = (usual ? 0 : table ? table[d] ?? ODD : 0.3) * Math.min(1.5, Math.max(0.6, c.beats / 4))
    if (c.family === 'maj' && c.ivs.includes(11) && d === 7) x += 0.6                     // a maj7 on the V is another tonic
    if (family === 'dom' && d === 7 && next && isFifth(c, next) && isRest(next, k.minor)) x -= 0.4        // V7-I
    if (next && after && isV(next) && isFifth(c, next) && isFifth(next, after) && isRest(after, k.minor)  // ii-V-I
      && c.family === (k.minor ? 'half' : 'min') && mod12(after.root - k.tonic) === 0) x -= 0.4
    return x + (atHome ? 0 : 0.12)
  }
  const back = []
  let sums = keys.map(k => cost(0, k) + 0.5 * changeCost(home, k))
  for (let i = 1; i < list.length; i++) {
    const from = []
    const now = keys.map((k, b) => {
      let best = 0, low = Infinity
      keys.forEach((j, a) => { const x = sums[a] + changeCost(j, k); if (x < low - 1e-9) { low = x; best = a } })
      from[b] = best
      return low + cost(i, k)
    })
    back.push(from)
    sums = now
  }
  let at = sums.indexOf(Math.min(...sums))
  const out = [keys[at]]
  for (let i = back.length - 1; i >= 0; i--) { at = back[i][at]; out.unshift(keys[at]) }
  return out
}

// ── Scale of every chord ───────────────────────────────────────────────────────

// One entry per chord of the form: { scale, reason, key: { root, mode } }, null for N.C.
//   scale   a name of SCALES
//   reason  what the chord does: 'I' 'ii' 'iii' 'IV' 'V' 'vi' 'i' 'iv' 'v' 'III' 'VI' 'VII' 'V-to-minor' 'V-of-V' 'subV'
//           'backdoor' 'nonresolving' 'I7' 'blues' 'borrowed' 'modal' 'sus' 'dim' 'half'...; 'symbol': its own alterations decide
//   key     the key of the moment, not always that of the tune
export function analyseChords(chords, { key = null, genre = 'jazz' } = {}) {
  const all = readChords(chords), list = all.filter(Boolean), out = all.map(() => null)
  if (!list.length) return out
  const home = keyTonic(key) || keyTonic(detectKey(chords))
  const total = f => list.reduce((a, c) => a + (f(c) ? c.beats : 0), 0)
  const onTonic = c => c.root === home.tonic
  // a blues: the tonic is a dominant chord, or the IV7 has its long place in the form
  const blues = total(c => onTonic(c) && c.family === 'dom') > total(c => onTonic(c) && c.family !== 'dom')
    || (!home.minor && total(c => c.family === 'dom' && mod12(c.root - home.tonic) === 5) > 0.15 * total(() => true))
  const keys = localKeys(list, home, blues)
  const triadic = total(c => !c.seventh && !c.ivs.includes(9)) > 0.6 * total(() => true)
  // the same chord over and over is one long chord
  const long = []
  for (let i = 0; i < list.length;) {
    let j = i, beats = 0
    while (j < list.length && list[j].root === list[i].root && list[j].family === list[i].family) beats += list[j++].beats
    while (i < j) long[i++] = beats
  }
  list.forEach((c, i) => {
    // where it goes: G7sus-G7-Cm goes to Cm, and the last chord goes back to the top
    const last = list.length - 1
    let j = i === last ? 0 : i + 1
    const stays = x => x.root === c.root && (x.family === c.family || (isV(x) && (isV(c) || c.family === 'sus')))
    for (let steps = 0; steps < last && stays(list[j]); steps++) j = j === last ? 0 : j + 1
    let h = i - 1
    while (h >= 0 && stays(list[h])) h--
    // the minor tonic of the tune stays home, unless it moves on as the ii of another key
    const stay = home.minor && onTonic(c) && c.family === 'min' && !(isV(list[j]) && isFifth(c, list[j]))
    const now = stay ? home : keys[i], local = keyOf(now.tonic, now.minor)
    const info = chordScaleInfo(c.symbol, {
      next: list[j].symbol, prev: h >= 0 ? list[h].symbol : null, key: local, genre, beats: long[i], triadic,
      blues: blues && now.tonic === home.tonic,
    })
    out[c.at] = { ...info, key: local }
  })
  return out
}

// The scale names alone: one per chord, null for N.C.
export function chordScales(chords, options) {
  return analyseChords(chords, options).map(x => x && x.scale)
}

// ── Voicings of the accompaniment ──────────────────────────────────────────────
const LOW = 49, HIGH = 74          // Db3 - D5: above the bass, under a melody
const CENTRE = 62

// Notes that may be added to a chord, the most usual first. They are played only if they are in the
// scale of the chord, so a natural 9 never lands on a m7b5 in locrian or on the iii of a key.
const COLOURS = {
  maj: [2, 7, 9], min: [2, 7, 5], dom: [2, 9, 1, 8, 3, 7], sus: [2, 9, 7], half: [5, 0, 2], dim: [], aug: [], five: [],
}

// The notes to play, as semitones above the root: { must, extra: [[notes to add], ...] }
function chordVoices(info, symbol, scaleName) {
  const shape = chordShape(symbol)
  const ivs = shape ? shape.ivs : info.tones.map(t => mod12(t.iv))
  const family = shape?.family || 'maj'
  const has = n => ivs.includes(n)
  const seventh = has(11) ? 11 : has(10) ? 10 : has(9) ? 9 : null             // in a 6th chord the 6th takes its place
  if (seventh === null || family === 'dim') {
    // triads as written; an added b6 takes the place of the 5th
    const must = has(8) && has(7) ? ivs.filter(i => i !== 7) : ivs
    return { must: [...new Set(must)], extra: [[]], triad: true }
  }
  // the root and the 5th belong to the bass; the 3rd, the 7th and what the symbol adds are here.
  // An 11 with a major 3rd is a sus chord: the 4th is played, not the 3rd.
  const sus = family === 'sus' || (has(4) && has(5))
  const third = sus ? (has(5) ? 5 : 2) : has(4) ? 4 : 3
  const must = [third, seventh, ...ivs.filter(i => ![0, 7, third, seventh].includes(i) && !(sus && i === 4))]
  const ninth = has(1) || has(2) || (has(3) && has(4))
  const scale = SCALES[scaleName] || SCALES[getChordScale(symbol)]
  const bass = info.bassPc ?? info.rootPc
  const outside = !ivs.includes(mod12(bass - info.rootPc))                    // Dm7/G: only the notes of the chord above it
  const colours = COLOURS[sus ? 'sus' : family].filter(i => !must.includes(i)
    && (i === 0 || i === 7 ? has(i) : !outside && scale.includes(i))
    && !(ninth && [1, 2, 3].includes(i))                                       // one kind of 9
    && !(i === 9 && has(8)) && !(i === 8 && (has(9) || scale.includes(9)))      // one kind of 13
    && !(i === 7 && (has(6) || has(8)))
    && !(i === 3 && scale.includes(2))
    && (bass === info.rootPc || mod12(info.rootPc + i - bass) !== 1))          // not a b9 over the bass of a slash chord
  const room = Math.max(0, 4 - must.length)
  const extra = room === 0 ? [[]] : room === 1 ? colours.map(i => [i]) : colours.flatMap((i, a) => colours.slice(a + 1).map(j => [i, j]))
  const clean = extra.filter(x => x.filter(i => [1, 2, 3].includes(i)).length < 2 && !(x.includes(7) && x.includes(8)))
  return { must, extra: clean.length ? clean : colours.length ? colours.map(i => [i]) : [[]] }
}

// How harsh the notes are together, Infinity if they do not work: nothing muddy in the low register,
// no minor 9th between two voices, no hole wider than an octave, the #9 above the major 3rd.
function roughness(notes, thirdSharp9) {
  let cost = 0
  for (let i = 1; i < notes.length; i++) {
    const gap = notes[i] - notes[i - 1], low = notes[i - 1]
    if (gap === 0) return Infinity
    if (gap === 1) { if (low < 55) return Infinity; cost += i === notes.length - 1 ? 3 : 0.8 }
    if (gap === 2 && low < 52) return Infinity
    if (gap > 12) return Infinity
    if (gap > 9) cost += 0.7
    for (let j = 0; j < i; j++) if (notes[i] - notes[j] === 13) return Infinity
  }
  if (thirdSharp9 && thirdSharp9[1] < thirdSharp9[0]) return Infinity
  return cost
}

// Chord for the accompaniment -> MIDI notes, low to high, that move as little as possible from `prev`.
//   info      chordInfo(symbol)            prev   the voicing before, or null
//   scale     name of the chord's scale (chordScales): decides which tensions fit; without it the symbol does
//   withRoot  no bass is playing: the root (or the bass of a slash chord) is added below
export function compVoicing(info, symbol, prev = null, { scale = null, withRoot = false } = {}) {
  if (!info) return []
  const { must, extra, triad = false } = chordVoices(info, symbol, scale)
  const floor = withRoot ? 52 : LOW
  const before = withRoot ? (prev || []).slice(1) : prev || []
  const at = iv => { const out = []; for (let n = floor + mod12(info.rootPc + iv - floor); n <= HIGH; n += 12) out.push(n); return out }
  const near = n => Math.min(...before.map(x => Math.abs(x - n)))
  const pair = (a, b) => Math.min(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), Math.abs(a[0] - b[1]) + Math.abs(a[1] - b[0]))
  let best = null, low = Infinity
  for (const add of extra) {
    const ivs = [...must, ...add], colour = 0.5 * extra.indexOf(add)
    const place = (k, notes) => {
      if (k < ivs.length) { for (const n of at(ivs[k])) place(k + 1, [...notes, n]); return }
      const sorted = [...notes].sort((a, b) => a - b), top = sorted[sorted.length - 1]
      const sharp9 = ivs.includes(4) && ivs.includes(3) ? [notes[ivs.indexOf(4)], notes[ivs.indexOf(3)]] : null
      let cost = roughness(sorted, sharp9)
      if (cost === Infinity) return
      const mean = sorted.reduce((a, n) => a + n, 0) / sorted.length
      // the 3rd and the 7th are the two lowest voices, the tensions sit on top: then the line they draw is clear
      if (!triad && Math.max(notes[0], notes[1]) !== sorted[1]) cost += 12
      cost += colour + 0.06 * (mean - CENTRE) ** 2 + 0.3 * Math.max(0, top - 72) ** 2
      if (before.length) {
        if (triad || before.length < 4) sorted.forEach(n => { cost += near(n) })
        else {
          cost += 1.2 * pair(sorted, before)
          sorted.slice(2).forEach(n => { cost += 0.5 * near(n) })
        }
        cost += 0.25 * Math.abs(top - before[before.length - 1])
      }
      if (cost < low - 1e-9) { low = cost; best = sorted }
    }
    place(0, [])
  }
  best = best || [...new Set(must.map(i => at(i)[0]))].sort((a, b) => a - b)
  return withRoot ? [40 + mod12((info.bassPc ?? info.rootPc) - 40), ...best] : best
}

// How far a guide tone moves, in semitones: from the nearest guide tone (3rd or 7th) of the chord before,
// since the 7th of a chord falls on the 3rd of the next one (C of Dm7 -> B of G7). Null when there is none.
export function guideMove(pc, before = []) {
  if (pc == null) return null
  const moves = before.filter(p => p != null).map(p => { const up = mod12(pc - p); return up > 6 ? up - 12 : up })
  return moves.length ? moves.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)) : null
}
