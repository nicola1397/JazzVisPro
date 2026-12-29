import { SCALES, getNoteIdx } from './theory.js'

export const CHORD_INTERVALS = {
  'maj7':    [0,4,7,11],
  'maj9':    [0,4,7,11,2],
  'maj7#11': [0,4,7,11,6],
  'maj':     [0,4,7],
  'M':       [0,4,7],
  'm7b5':    [0,3,6,10],
  'ø':       [0,3,6,10],
  'mMaj7':   [0,3,7,11],
  'm9':      [0,3,7,10,2],
  'm7':      [0,3,7,10],
  'm6':      [0,3,7,9],
  'm':       [0,3,7],
  'min':     [0,3,7],
  'dim7':    [0,3,6,9],
  'dim':     [0,3,6],
  'aug':     [0,4,8],
  'sus2':    [0,2,7],
  'sus4':    [0,5,7],
  '7sus4':   [0,5,7,10],
  '7sus':    [0,5,7,10],
  '9sus4':   [0,5,7,10,14],
  '7alt':    [0,4,6,10],
  '13':      [0,4,9,10],
  '9':       [0,4,7,10,2],
  '7':       [0,4,7,10],
  '6':       [0,4,7,9],
  'add9':    [0,4,7,2],
}

const BASS = /\/([A-G][#b]?)$/

// 'C7/E' -> { root: 'C', rest: '7/E', quality: '7', bass: 'E' }
export function parseChord(chordStr) {
  const match = chordStr.trim().match(/^([A-G][#b]?)(.*)/)
  if (!match) return null
  const rest = match[2]
  return { root: match[1], rest, quality: rest.replace(BASS, '').trim(), bass: rest.trim().match(BASS)?.[1] || '' }
}

// Intervals read from the symbol itself, for the qualities not in the table (13b9, m69, 7#5#9...)
function readIntervals(q) {
  const s = q.replace(/[()\s]/g, '').replace('6/9', '69')
  const minor = /^(m(?!aj)|min|-)/.test(s)
  const has = re => re.test(s)
  const add = has(/add/)
  const dim = has(/^(dim|°|o)/), half = has(/ø/)
  const maj = has(/maj|M|\^|Δ/)
  const alt = has(/alt/)
  const sus2 = has(/sus2/), sus = has(/sus/) && !sus2
  const body = s.replace(/[#b]\d+|add\d+|sus\d?/g, '')      // the number of the chord, without alterations
  const top = +(body.match(/\d+/)?.[0] || 0)
  const b5 = has(/b5/) || dim || half, s5 = has(/#5|aug|\+/)
  if (s === '5') return [0, 7]

  const out = [0]
  if (sus2) out.push(2)
  else if (sus) { out.push(5); if (has(/add3/)) out.push(4) }
  else out.push(minor || dim || half ? 3 : 4)
  if (alt) out.push(6)
  else if (b5 || s5) { if (b5) out.push(6); if (s5) out.push(8) }
  else if (top !== 13) out.push(7)
  if (top === 6 || top === 69) out.push(9)
  else if (dim && top === 7) out.push(9)
  else if (top >= 7 || half || (alt && !top)) out.push(maj ? 11 : 10)
  else if (maj && s.includes('^')) out.push(11)

  if (has(/b9/)) out.push(1)
  if (has(/#9/)) out.push(3)
  if (!has(/[b#]9/) && ([9, 11, 69].includes(top) || (add && has(/add9/)))) out.push(2)
  if (has(/#11/)) out.push(6)
  else if (top === 11 || has(/add4|add11/)) out.push(5)
  if (has(/b13|b6/)) out.push(8)
  else if (top === 13 || has(/add13/)) out.push(9)
  return [...new Set(out)]
}

export function getChordIntervals(chordStr) {
  const p = parseChord(chordStr)
  if (!p) return []
  const rest = p.quality.replace(/M(?!aj)(?=\d|$)/, 'maj')     // CM7 is Cmaj7, not Cm7
  // Exact match first: "m" (minor) must not be taken for "M" (major).
  if (CHORD_INTERVALS[rest]) return CHORD_INTERVALS[rest]
  for (const [suffix, intervals] of Object.entries(CHORD_INTERVALS)) {
    if (suffix.length > 1 && rest.toLowerCase() === suffix.toLowerCase()) return intervals
  }
  return rest ? readIntervals(rest) : CHORD_INTERVALS['maj']
}

// ── The scale of a chord ───────────────────────────────────────────────────────
const mod12 = n => ((n % 12) + 12) % 12

// What the harmonic rules look at: root, notes (semitones above the root) and family. Null for N.C.
// maj, min, dom (major 3rd and b7), sus, half (m7b5), dim, aug (no 7th), five (power chord)
export function chordShape(symbol) {
  const clean = String(symbol ?? '').replace(/[()]/g, '')
  const p = parseChord(clean)
  const root = p ? getNoteIdx(p.root) : -1
  if (root < 0) return null
  const ivs = getChordIntervals(clean).map(mod12)
  const has = n => ivs.includes(n)
  const family = has(5) && /sus/.test(p.quality) ? 'sus'
    : has(4) ? (has(10) ? 'dom' : has(8) && !has(7) && !has(11) ? 'aug' : 'maj')
    : has(3) ? (has(6) && !has(7) ? (has(10) ? 'half' : 'dim') : 'min')
    : has(2) || has(5) ? 'sus' : 'five'
  return { root, ivs, family, seventh: has(10) || has(11), quality: p.quality }
}

// { root: 'Bb', mode: 'minor' } or 'Bbm' -> { tonic: 10, minor: true }
export function keyTonic(key) {
  if (!key) return null
  const [, name, m] = typeof key === 'string' ? key.match(/^([A-G][#b]?)\s*(m(?!aj)|-)?/) || [] : [0, key.root, key.mode === 'minor']
  const tonic = name ? getNoteIdx(name) : -1
  return tonic < 0 ? null : { tonic, minor: !!m }
}

const ION = 'Ionio (Maj7)', DOR = 'Dorico (m7)', PHR = 'Frigio', LYD = 'Lidio (Maj7#11)', MIX = 'Misolidio (7)', AEO = 'Minore Naturale (Aeolian)'
const LOC = 'Locrio', MEL = 'Minore Melodica', ALT = 'Altered (7alt)', LYD_DOM = 'Lidio Dominante', MIX_B13 = 'Misolidio b13'
const PHR_DOM = 'Frigio Dominante (7b9b13)', LYD_AUG = 'Lidio Aumentato (Maj7#5)', HALF_WHOLE = 'Diminuita (S/T)', WHOLE_HALF = 'Diminuita (T/S)', WHOLE = 'Esatonale'

// If the usual scale lacks a note written in the symbol, the first of these that has them all
const OTHERS = {
  maj: [ION, LYD, MIX, LYD_AUG], min: [DOR, AEO, PHR, MEL, 'Minore Armonica', LOC, 'Locrio #2'], half: [LOC, 'Locrio #2'], dim: [WHOLE_HALF],
  dom: [MIX, LYD_DOM, MIX_B13, PHR_DOM, HALF_WHOLE, WHOLE, ALT], sus: [MIX, MIX_B13, PHR, ION], aug: [WHOLE], five: [ION],
}
const holds = (scale, ivs) => ivs.every(i => SCALES[scale].includes(i) || (scale === ALT && i === 7))

// Scale and function of one chord -> { scale, reason }, null for N.C. All the context is optional:
//   next      the chord it moves to            prev   the chord before
//   key       the key of the moment            genre  'blues' keeps the blues scale on the plain dominants
//   beats     how long the chord lasts         blues  the tonic of the tune is a dominant chord (I7)
//   triadic   folk or pop harmony, mostly plain triads: minor keys are natural minor
export function chordScaleInfo(symbol, { next = null, prev = null, key = null, genre = 'jazz', beats = 0, blues = false, triadic = false } = {}) {
  const c = chordShape(symbol)
  if (!c) return null
  const { ivs, family } = c
  const has = n => ivs.includes(n)
  const n = chordShape(next), p = chordShape(prev), k = keyTonic(key)
  const d = k ? mod12(c.root - k.tonic) : -1
  const major = !!k && !k.minor, minor = !!k && k.minor
  const by = n ? mod12(n.root - c.root) : -1           // how far the next root is: 5 = down a fifth
  const nextMinor = !!n && ['min', 'half', 'dim'].includes(n.family)
  const [scale, reason] = pick()
  return { scale: holds(scale, ivs) || scale === 'Blues' ? scale : OTHERS[family].find(s => holds(s, ivs)) || scale, reason }

  function pick() {
    switch (family) {
      case 'half': return [LOC, d === 2 || by === 5 ? 'ii' : 'half']
      case 'dim':  return major && d === 11 && !has(9) ? [LOC, 'vii'] : [WHOLE_HALF, 'dim']
      case 'aug':  return [WHOLE, 'symbol']
      case 'min':  return minorChord()
      case 'sus':  return sus()
      case 'dom':  return dominant()
      case 'five': return (major && [2, 4, 9].includes(d)) || (minor && [0, 5, 7].includes(d)) ? minorChord() : majorChord()
      default:     return majorChord()
    }
  }

  function minorChord() {
    if (has(11)) return [MEL, d === 0 ? 'i' : 'symbol']
    if (has(9) && !has(10)) {
      if ((major && [2, 4, 9].includes(d)) || (by === 5 && n.family === 'dom')) return [DOR, 'ii']
      return minor && d === 5 ? [DOR, 'iv'] : [MEL, d === 0 ? 'i' : d === 5 ? 'iv' : 'symbol']     // in a major key the iv m6 has the key's natural 7th
    }
    if (beats >= 32 || (beats >= 16 && !(major && [4, 9].includes(d)))) {
      if (!triadic) return [DOR, 'modal']
    }
    if (major && d === 4) return [has(2) ? AEO : PHR, 'iii']
    if (major && d === 9) return [AEO, 'vi']
    if (minor && d === 0) return triadic ? [AEO, 'i'] : [c.seventh || family === 'five' ? DOR : MEL, 'i']
    if (minor && d === 7 && !(n?.family === 'dom' && by === 5)) return [triadic ? PHR : AEO, 'v']
    if (major && d === 2) return [DOR, 'ii']
    if (d === 5) return [DOR, 'iv']
    return [DOR, by === 5 && (n.family === 'dom' || n.family === 'sus') ? 'ii' : 'minor']
  }

  function majorChord() {
    if (has(8) && has(11)) return [LYD_AUG, 'symbol']
    if (has(6)) return [LYD, 'symbol']
    if (!k) return [ION, 'I']
    if (d === 0) return [ION, 'I']
    if (minor && d === 3) return [ION, 'III']
    // reached from its own V7 it is a new tonic, except on the degrees that are home to the lydian
    if (c.seventh && p?.family === 'dom' && mod12(c.root - p.root) === 5 && d !== (minor ? 8 : 5)) return [ION, 'I']
    if (minor && d === 8) return [LYD, 'VI']
    if (major && d === 5) return [LYD, 'IV']
    if (has(11)) return d === 7 ? [ION, 'I'] : [LYD, 'borrowed']
    if (minor && d === 10) return [MIX, 'VII']
    if ([1, 3, 8, 10].includes(d)) return [LYD, 'borrowed']
    if (has(9)) return d === 7 ? [MIX, 'V'] : [ION, 'I']                          // a 6th chord is a point of rest
    // plain triads on the other degrees work as dominants
    if (d === 7) return minor ? [PHR_DOM, 'V-to-minor'] : [MIX, 'V']
    return (by === 5 && nextMinor) || (by === 1 && n.family === 'maj') ? [PHR_DOM, 'V-to-minor'] : [MIX, by === 5 ? 'V' : 'major']
  }

  function sus() {
    if (has(10)) {
      if (has(1) || (by === 5 && nextMinor && !has(2) && !has(9) && !has(8))) return [PHR, 'sus']
      return [has(8) ? MIX_B13 : MIX, 'sus']
    }
    if (d === 0) return [minor ? (triadic ? AEO : DOR) : ION, minor ? 'i' : 'I']
    if (major && [2, 4, 9].includes(d)) return [d === 2 ? DOR : d === 4 && !has(2) ? PHR : AEO, d === 2 ? 'ii' : d === 4 ? 'iii' : 'vi']
    return major && d === 5 && !has(5) ? [LYD, 'IV'] : [MIX, 'sus']
  }

  function dominant() {
    const plain = !ivs.some(i => [1, 3, 6, 8].includes(i))
    if (plain && genre === 'blues') return ['Blues', 'blues']
    // does it belong to a minor chord? It resolves there, or its ii was a m7b5, or it is the V of a minor key
    const down = by === 5
    const afterTwo = !!p && mod12(c.root - p.root) === 5 && ['min', 'half'].includes(p.family)
    const deceptive = by === 1 && n.family === 'maj'                            // V7 to bVI, as in a minor key
    const fifth = d === 7 || (d < 0 && afterTwo)
    const toMinor = down ? nextMinor : deceptive || (by !== 11 && ((afterTwo && p.family === 'half') || (minor && d === 7)))

    // 1. alterations written in the symbol
    if (/alt/.test(c.quality)) return [ALT, 'symbol']
    if (!plain) {
      const nine = has(1) || has(3), aug5 = has(8) && !has(7)
      if (nine && aug5) return [ALT, 'symbol']
      if (has(9)) return [nine ? HALF_WHOLE : LYD_DOM, 'symbol']                // 13b9, 13#9, 13#11
      if (has(8) && !aug5) return [has(3) ? ALT : has(1) || (toMinor && !has(2)) ? PHR_DOM : MIX_B13, toMinor ? 'V-to-minor' : 'symbol']
      if (aug5) return [toMinor && !has(2) ? ALT : WHOLE, toMinor ? 'V-to-minor' : 'symbol']
      if (has(6) && !has(7)) return [toMinor && !has(2) ? ALT : nine ? HALF_WHOLE : LYD_DOM, toMinor ? 'V-to-minor' : 'symbol']
      if (has(6)) return [nine ? HALF_WHOLE : LYD_DOM, 'symbol']
      if (has(3)) return [toMinor ? ALT : HALF_WHOLE, toMinor ? 'V-to-minor' : 'symbol']
      return [toMinor ? PHR_DOM : HALF_WHOLE, toMinor ? 'V-to-minor' : 'symbol']
    }
    // 2. plain dominants: by where they go
    if (has(5)) return [MIX, 'sus']                                             // C11, played as C9sus
    if (blues && (d === 0 || d === 5)) return [MIX, 'blues']
    if (toMinor || (down && afterTwo && p.family === 'half' && n.family === 'dom')) return [has(9) ? MIX : has(2) ? MIX_B13 : PHR_DOM, 'V-to-minor']
    if (down) return [MIX, d !== 7 && (n.family === 'dom' || n.family === 'sus') ? 'V-of-V' : 'V']
    if (by === 11) return [LYD_DOM, 'subV']
    if ((major && d === 10) || (d >= 0 && d !== 7 && by === 2 && n.family === 'maj')) return [LYD_DOM, 'backdoor']
    if (fifth || d === 0) return [MIX, fifth ? 'V' : 'I7']
    if (minor && d === 10) return [MIX, 'VII']                                  // its #11 would be the major 3rd of the key
    if (major && d === 4) return [PHR_DOM, 'V-to-minor']                        // V of the vi, even if the vi does not come
    if (afterTwo) return [MIX, 'V']                                             // ii-V left open
    return k ? [LYD_DOM, 'nonresolving'] : [MIX, 'dom']
  }
}

// The scale of a chord on its own: the next chord and the key, when known, make the choice better.
// utils/harmony.js reads a whole tune.
export function getChordScale(chordStr, nextChord = null, genre = 'jazz', key = null) {
  return chordScaleInfo(chordStr, { next: nextChord, genre, key })?.scale || ION
}

export const PRESET_PROGRESSIONS = {
  'ii-V-I (C)': '| Dm7 | G7 | Cmaj7 | Cmaj7 |',
  'ii-V-i (Am)': '| Bm7b5 | E7alt | Am7 | Am7 |',
  '12-Bar Blues (Bb)': '| Bb7 | Eb7 | Bb7 | Bb7 | Eb7 | Eb7 | Bb7 | G7 | Cm7 | F7 | Bb7 | F7 |',
  'Turnaround (C)': '| Cmaj7 | Am7 | Dm7 | G7 |',
  'Rhythm Changes (Bb)': '| Bbmaj7 G7 | Cm7 F7 | Bbmaj7 G7 | Cm7 F7 | Fm7 Bb7 | Ebmaj7 Ab7 | Dm7 G7 | Cm7 F7 |',
  "Autumn Leaves (style)": '| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |',
}
