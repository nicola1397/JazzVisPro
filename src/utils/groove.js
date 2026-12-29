// The time of the app: meters, count-ins, dynamics, swing and what a rhythm section plays in
// each style. Pure functions (no Tone, no Vue; `rnd` can be injected), used by the Player and
// by the backing track of Over the Changes.
//
// Units: `at` and `beats` count the lower number of the meter (4/4: quarters, 6/8: eighths).
// Patterns are written in felt beats: 0 is the first beat, 1.5 the "and" of the second.

// ── Meters ────────────────────────────────────────────────────────────────────
// groups: felt beats in each group; sub: units in a felt beat; pulse: units in one BPM beat.
const METERS = {
  '4/4': { groups: [2, 2] }, '3/4': { groups: [3] }, '2/4': { groups: [2] },
  '5/4': { groups: [3, 2] }, '6/4': { groups: [3, 3] }, '7/4': { groups: [2, 2, 3] },
  '2/2': { groups: [2, 2], sub: 0.5 }, '3/2': { groups: [2, 2, 2], sub: 0.5 },
  '6/8': { groups: [2], sub: 3, pulse: 3 }, '9/8': { groups: [3], sub: 3, pulse: 3 }, '12/8': { groups: [2, 2], sub: 3, pulse: 3 },
  '3/8': { groups: [3], pulse: 2 }, '5/8': { groups: [3, 2], pulse: 2 }, '7/8': { groups: [2, 2, 3], pulse: 2 },
}
const sum = list => list.reduce((a, b) => a + b, 0)
const twosAndThree = n => (n < 4 ? [n] : [2, ...twosAndThree(n - 2)])

// groups: another way of counting it, e.g. meterInfo('5/4', [2, 3])
export function meterInfo(meter = '4/4', groups = null) {
  const [top, den] = meter.split('/').map(Number)
  const m = METERS[meter] || { groups: twosAndThree(top), pulse: den / 4 }
  const sub = m.sub || 1, g = groups || m.groups, beats = sum(g)
  const starts = g.map((_, i) => sum(g.slice(0, i)))                      // felt beats where a group starts
  const additive = den >= 8 && sub === 1
  return {
    meter, units: top, sub, pulse: m.pulse || 1, groups: g, starts, beats, ternary: sub === 3, additive,
    strength: Array.from({ length: beats }, (_, i) => (i === 0 ? 3 : starts.includes(i) ? 2 : 1)),   // strong, medium, weak
    walk: (additive ? starts : Array.from({ length: beats }, (_, i) => i)).map(b => b * sub),        // where a walking bass steps, in units
  }
}
export const unitSeconds = (info, bpm) => 60 / bpm / info.pulse
export const beatSeconds = (info, bpm) => unitSeconds(info, bpm) * info.sub

// ── Clicks and count-in ───────────────────────────────────────────────────────
// level: 3 the one, 2 a group, 1 a beat, 0 a soft subdivision (no number)
export function barClicks(info, unitSec) {
  const click = (at, level, label = 0) => ({ part: 'click', at, level, label })
  if (info.additive && unitSec < 0.2) return info.starts.map((b, i) => click(b, i ? 2 : 3, i + 1))   // too fast to count them all
  if (!info.ternary || unitSec < 0.25) return info.strength.map((s, i) => click(i * info.sub, s, i + 1))
  return Array.from({ length: info.units }, (_, i) => (i % 3 === 0
    ? click(i, info.strength[i / 3], info.beats === 4 ? i / 3 + 1 : i + 1)
    : click(i, 0, info.beats === 4 ? 0 : i + 1)))
}

// Counting off: one bar when it is slow enough (2.4 s), else "one . two . one two three four".
// Uneven meters are counted in full, so that the grouping is heard. Labels count up.
export function countIn(meter, bpm, groups = null) {
  const info = meterInfo(meter, groups), unit = unitSeconds(info, bpm)
  const barSec = info.units * unit
  const bars = barSec > 2.39 ? 1 : barSec > 0.74 ? 2 : 4
  const full = barClicks(info, unit), uneven = new Set(info.groups).size > 1
  const events = []
  for (let b = 0; b < bars; b++) {
    const half = b < bars / 2, first = b % (bars / 2 || 1) === 0
    const sparse = bars > 1 && half && !uneven
    const list = sparse ? info.starts.map((s, i) => ({ part: 'click', at: s * info.sub, level: i ? 2 : 3, label: i + 1 })) : full
    const before = first ? 0 : Math.max(...events.slice(-list.length).map(e => e.label))
    for (const c of list) events.push({ ...c, at: c.at + b * info.units, label: c.label && c.label + before })
  }
  return { info, bars, units: bars * info.units, events }
}

// ── Dynamics ──────────────────────────────────────────────────────────────────
// v is a loudness from 0 to 1 over 30 dB: equal steps of v are equal steps for the ear (0.1 = 3 dB).
export const velGain = v => (v <= 0 ? 0 : 10 ** ((Math.min(1, v) - 1) * 1.5))
export const ramp = (from, to, n) => Array.from({ length: n }, (_, i) => (n < 2 ? to : from + ((to - from) * i) / (n - 1)))

// Where each bar sits in its phrase: { k, len, top }; top: the phrase that leads back to the top.
// Sections come from the chart; without them, phrases of 8 bars (4 in a 12-bar blues).
export function phrasesOf(form) {
  const n = form.length
  const marked = form.map((b, i) => (b.section || i === 0 ? i : -1)).filter(i => i >= 0)
  const size = n % 8 && n % 4 === 0 ? 4 : 8
  const starts = marked.length > 1 ? marked : form.map((_, i) => i).filter(i => i % size === 0)
  return form.map((_, i) => {
    const p = starts.filter(s => s <= i).length - 1
    const end = starts[p + 1] ?? n
    return { k: i - starts[p], len: end - starts[p], top: end === n }
  })
}
// A small crescendo over the last two bars of a phrase: 2 dB, 3 dB into the top of the form.
export function phraseLift({ k, len, top }, inBar = 0) {
  if (len < 4) return 0
  return Math.max(0, (k + inBar - (len - 2)) / 2) * (top ? 0.1 : 0.065)
}

// ── Swing ─────────────────────────────────────────────────────────────────────
// Where the "and" falls in the beat. The short note never gets shorter than about 0.1 s, so the
// swing flattens as the tempo rises: 2:1 up to 200, 1.5:1 at 240, even eighths at 300.
export const SWING = { jazz: 2 / 3, brushes: 2 / 3, shuffle: 0.72, funk: 0.55, bossa: 0.5, rock: 0.5, latin: 0.5 }
export const swingAt = (style, beatSec) => Math.max(0.5, Math.min(SWING[style] ?? 0.5, 1 - 0.1 / beatSec))

// Felt beats -> units, with the swing in it (funk swings its sixteenths)
function place(pos, info, swing, sixteenths) {
  const i = Math.floor(pos + 1e-6), f = pos - i
  const near = x => Math.abs(f - x) < 1e-6
  let g = f
  if (info.ternary) g = near(0.25) ? 1 / 3 : near(0.5) || near(0.75) ? 2 / 3 : f
  else if (sixteenths) g = near(0.25) ? swing / 2 : near(0.75) ? 0.5 + swing / 2 : f
  else g = near(0.25) ? swing / 2 : near(0.5) ? swing : near(0.75) ? (1 + swing) / 2 : f
  return (i + g) * info.sub
}

// ── Drums ─────────────────────────────────────────────────────────────────────
// [voice, felt beat, v]. A bar is put together from groups of 2 and 3 beats; `bar`: whole bars
// of four beats, played in turn (bossa and son clave take two).
const on = (voice, v, ...at) => at.map(p => [voice, p, v])
const DRUMS = {
  jazz: {
    2: [...on('ride', 0.62, 0), ...on('ride', 0.7, 1), ...on('ride', 0.56, 1.5), ...on('pedal', 0.6, 1), ...on('kick', 0.25, 0, 1)],
    3: [...on('ride', 0.68, 0), ...on('ride', 0.62, 1, 2), ...on('ride', 0.52, 1.5), ...on('pedal', 0.58, 1), ...on('kick', 0.35, 0)],
  },
  brushes: {
    2: [...on('brush', 0.45, 0), ...on('brush', 0.56, 1), ...on('brush', 0.38, 1.5), ...on('pedal', 0.45, 1), ...on('kick', 0.2, 0)],
    3: [...on('brush', 0.5, 0), ...on('brush', 0.45, 1, 2), ...on('brush', 0.36, 2.5), ...on('pedal', 0.42, 1), ...on('kick', 0.25, 0)],
  },
  bossa: {
    2: [...on('hat', 0.45, 0, 1), ...on('hat', 0.36, 0.5, 1.5), ...on('kick', 0.55, 0), ...on('kick', 0.45, 1.5), ...on('stick', 0.6, 1)],
    3: [...on('hat', 0.45, 0, 1, 2), ...on('hat', 0.36, 0.5, 1.5, 2.5), ...on('kick', 0.55, 0), ...on('kick', 0.42, 2.5), ...on('stick', 0.6, 1, 2.5)],
  },
  rock: {
    2: [...on('hat', 0.58, 0, 1), ...on('hat', 0.48, 0.5, 1.5), ...on('kick', 0.82, 0), ...on('snare', 0.85, 1)],
    3: [...on('hat', 0.58, 0, 1, 2), ...on('hat', 0.48, 0.5, 1.5, 2.5), ...on('kick', 0.82, 0), ...on('snare', 0.8, 2)],
  },
  shuffle: {
    2: [...on('ride', 0.64, 0, 1), ...on('ride', 0.54, 0.5, 1.5), ...on('kick', 0.72, 0), ...on('snare', 0.8, 1), ...on('pedal', 0.5, 1)],
    3: [...on('ride', 0.64, 0, 1, 2), ...on('ride', 0.54, 0.5, 1.5, 2.5), ...on('kick', 0.72, 0), ...on('snare', 0.7, 2), ...on('pedal', 0.5, 1)],
  },
}
const SURDO = [...on('kick', 0.6, 0, 2), ...on('kick', 0.48, 1.5, 3.5)]
const EIGHTHS = [...on('hat', 0.45, 0, 1, 2, 3), ...on('hat', 0.36, 0.5, 1.5, 2.5, 3.5), ...on('pedal', 0.45, 1, 3)]
DRUMS.bossa.bar = [
  [...EIGHTHS, ...SURDO, ...on('stick', 0.62, 0, 1.5, 3)],
  [...EIGHTHS, ...SURDO, ...on('stick', 0.62, 1, 2.5)],
]
// Cascara on the shell with the 3-2 son clave on the rim; kick on the "and" of 2 and on 4 (tumbao)
DRUMS.latin = {
  ...DRUMS.bossa,
  bar: [
    [...on('hat', 0.58, 0, 1, 2), ...on('hat', 0.48, 2.5, 3.5), ...on('stick', 0.66, 0, 1.5, 3), ...on('kick', 0.6, 1.5), ...on('kick', 0.68, 3)],
    [...on('hat', 0.58, 0, 1), ...on('hat', 0.48, 1.5, 2.5, 3.5), ...on('stick', 0.66, 1, 2), ...on('kick', 0.6, 1.5), ...on('kick', 0.68, 3)],
  ],
}
DRUMS.funk = {
  ...DRUMS.rock,
  bar: [[...on('hat', 0.58, 0, 1, 2, 3), ...on('hat', 0.48, 0.5, 1.5, 2.5, 3.5), ...on('hat', 0.36, 0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75),
    ...on('kick', 0.85, 0), ...on('kick', 0.7, 1.5, 2.5), ...on('snare', 0.85, 1, 3), ...on('snare', 0.32, 1.75, 2.25)]],
}
const SWUNG = ['jazz', 'brushes', 'shuffle']
const FILL_PEAK = { jazz: 0.76, brushes: 0.55, bossa: 0.64, latin: 0.8, rock: 0.86, funk: 0.84, shuffle: 0.82 }

// n: bars played since the start (the clave never turns round, even when the form has an odd number of bars)
function drumHits(style, info, n, beatSec) {
  const swung = SWUNG.includes(style)
  if (info.additive || (info.ternary && !swung)) {          // every unit, the groups brought out
    const cym = swung ? 'ride' : 'hat', back = swung ? 'pedal' : 'snare'
    const hits = Array.from({ length: info.units }, (_, i) => [cym, i / info.sub, 0.45])
    info.strength.forEach((s, i) => {
      if (info.additive ? s > 1 : true) hits.push([cym, i, 0.6])
      if (s === 3) hits.push(['kick', i, 0.75])
      else if (info.additive) { if (i === info.starts[info.starts.length - 1]) hits.push([back, i, 0.75]) }
      else hits.push(s === 2 ? ['kick', i, 0.65] : [back, i, 0.75])
    })
    return hits.filter((h, i) => !hits.some((o, j) => j > i && o[0] === h[0] && Math.abs(o[1] - h[1]) < 1e-6))
  }
  const table = DRUMS[style] || DRUMS.jazz
  const hits = table.bar && info.beats === 4 ? table.bar[n % table.bar.length]
    : info.groups.flatMap((g, i) => table[g].map(([voice, p, v]) => [voice, p + info.starts[i], v]))
  return beatSec < 0.4 ? hits.filter(([, p]) => Math.abs((p % 0.5) - 0.25) > 1e-6) : hits     // no sixteenths when it is fast
}

// The last two beats of the bar (one in a short bar): a crescendo of 9 dB that ends on the next one.
export function fillHits(style, info, beatSec) {
  const peak = FILL_PEAK[style] ?? 0.76
  let at
  if (info.additive) {
    const from = info.starts[info.starts.length - 1]
    at = Array.from({ length: info.beats - from }, (_, i) => from + i)
  } else {
    const len = info.beats >= 3 ? 2 : 1, from = info.beats - len
    const swung = info.ternary || SWUNG.includes(style)
    const grid = swung ? (beatSec >= 0.26 ? [0, 1 / 3, 2 / 3] : [0, 0.5]) : (beatSec >= 0.4 ? [0, 0.25, 0.5, 0.75] : [0, 0.5])
    at = Array.from({ length: len }, (_, b) => grid.map(g => from + b + g)).flat()
  }
  const v = ramp(peak - 0.3, peak, at.length)
  return at.map((p, i) => [style === 'brushes' || i < at.length / 2 ? 'snare' : i < at.length * 0.75 ? 'tom' : 'floor', p, v[i]])
}

// ── Bass ──────────────────────────────────────────────────────────────────────
// C2 to G3: the walking register, kept above the lowest string because small speakers lose it.
export const BASS_LO = 36, BASS_HI = 55
const PASSING = {
  maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 9, 10], dom: [0, 2, 4, 5, 7, 9, 10], alt: [0, 1, 3, 4, 6, 8, 10],
  sus: [0, 2, 5, 7, 9, 10], half: [0, 1, 3, 5, 6, 8, 10], dim: [0, 2, 3, 5, 6, 8, 9, 11], aug: [0, 2, 4, 6, 8, 10],
}
const mod12 = x => ((x % 12) + 12) % 12
const inRange = m => m >= BASS_LO && m <= BASS_HI
const RANGE = Array.from({ length: BASS_HI - BASS_LO + 1 }, (_, i) => BASS_LO + i)
const nearest = (pcs, ref) => RANGE.filter(m => pcs.includes(m % 12)).reduce((a, b) => (Math.abs(b - ref) < Math.abs(a - ref) ? b : a))
const bassPcOf = info => info.bassPc ?? info.rootPc

// n notes that leave from the bass note of the chord and lead to the bass note of the next one:
// chord tones on the strong places, passing notes between, an approach note at the end.
// same: the chord goes on from the bar before, so the line need not start again from the root.
export function walkLine({ info, next = null, n, prev = null, same = false, rnd = Math.random }) {
  const ref = prev ?? 43
  const tones = info.tones.map(t => mod12(info.rootPc + t.iv))
  const scale = [...new Set([...tones, ...PASSING[info.group].map(iv => mod12(info.rootPc + iv))])]
  const others = same ? tones.filter(pc => pc !== mod12(ref)) : []
  const line = [nearest(others.length ? others : [bassPcOf(info)], ref)]
  if (n < 2) return line
  const target = nearest([bassPcOf(next || info)], line[0])
  const ways = [[target - 1, 0.35], [target + 1, 0.3], [target + 7, 0.1], [target - 5, 0.1], [target + 2, 0.15]]   // semitone, dominant, step
    .filter(([m]) => inRange(m) && m !== line[0] && Math.abs(m - line[0]) <= 3 * n + 1)      // no big leap in a short line
  let pick = rnd() * sum(ways.map(w => w[1]))
  const approach = (ways.find(w => (pick -= w[1]) <= 0) || ways[0])[0]
  const arc = Math.abs(approach - line[0]) < 4 ? (line[0] < 45 ? 5 : -5) : 0     // near target: go out and come back
  for (let i = 1; i < n - 1; i++) {
    const before = line[i - 1], x = i / (n - 1)
    const ideal = line[0] + (approach - line[0]) * x + arc * Math.sin(Math.PI * x)
    const pcs = i % 2 ? scale : tones
    const cost = m => Math.abs(m - ideal) + Math.max(0, Math.abs(m - before) - 5) + rnd() * 1.5
    line.push(RANGE.filter(m => pcs.includes(m % 12) && m !== before && m !== approach)
      .map(m => [cost(m), m]).reduce((a, b) => (b[0] < a[0] ? b : a))[1])
  }
  return [...line, approach]
}

// chords: [{ info, at, beats, same }]; returns [{ part, at, midi, len, v }] in units
function bassNotes(style, latin, info, chords, next, prev, rnd, swing) {
  const out = []
  const grid = info.beats === 4 && !info.ternary && latin && style === 'root_5'
    ? (latin === 'latin' ? [0, 1.5, 3] : [0, 1.5, 2, 3.5]).map(p => place(p, info, swing))
    : style === 'two_feel' ? info.starts.map(b => b * info.sub) : info.walk
  chords.forEach((c, i) => {
    if (!c.info) { prev = null; return }
    const at = [c.at, ...grid.filter(u => u > c.at + 1e-6 && u < c.at + c.beats - 1e-6)]
    const after = chords[i + 1] || next
    const root = nearest([bassPcOf(c.info)], prev ?? 43)
    const fifthPc = mod12(c.info.rootPc + (c.info.tones.find(t => [6, 7, 8].includes(t.iv))?.iv ?? 7))
    const fifth = nearest([fifthPc], root > 46 ? root - 6 : root + 6)
    let line
    if (style === 'walking') line = walkLine({ info: c.info, next: after?.info, n: at.length, prev, same: c.same, rnd })
    else if (style === 'pedal') line = at.map(() => root)
    else if (style === 'arpeggio') {
      const low = nearest([mod12(c.info.rootPc)], 40), up = c.info.tones.map(t => low + t.iv)
      const wave = [...up, ...up.slice(1, -1).reverse()]
      line = at.map((_, k) => (k ? wave[k % wave.length] : nearest([bassPcOf(c.info)], low)))
    } else if (style === 'root_5' && latin === 'bossa' && info.beats === 4) line = at.map((_, k) => (k % 4 === 1 || k % 4 === 2 ? fifth : root))
    else line = at.map((_, k) => (k % 2 ? fifth : root))
    at.forEach((u, k) => {
      const end = at[k + 1] ?? c.at + c.beats
      const weak = info.beats === 4 && (u / info.sub) % 2 === 1        // 2 and 4 a little more
      out.push({ part: 'bass', at: u, midi: line[k], len: (end - u) * 0.92, v: style === 'walking' && weak ? 0.74 : 0.7 })
    })
    prev = line[line.length - 1]
  })
  return out
}

// ── Comping ───────────────────────────────────────────────────────────────────
// Rhythms in felt beats, for bars of 4 and 3 beats; the first ones start on the beat.
const COMP = {
  swing: { 4: [[0, 1.5], [0, 2.5], [1.5, 3.5], [0.5, 2]], 3: [[0, 1.5], [0, 2], [1.5]] },   // Charleston first; "and" of 2 and 4: Red Garland
  bossa: { 4: [[0, 1.5, 3], [1, 2.5]], 3: [[0, 1.5]] },                                      // two bars, with the stick
}
const LONG = ['brushes', 'rock', 'funk']                                                     // these let the chord ring
const COMP_OF = { jazz: 'swing', shuffle: 'swing', bossa: 'bossa', latin: 'bossa' }

// Every chord is struck at least once. A hit just before a change plays the new chord, unless
// plain (exercises): there each chord starts on its beat and is never anticipated.
function compHits(style, info, n, chords, next, plain, rnd, swing) {
  const kind = LONG.includes(style) ? '' : COMP_OF[style]
  const list = !info.ternary && COMP[kind]?.[info.beats]
  const sets = list && (plain ? list.filter(r => r[0] === 0) : list)
  const pick = !sets ? [] : kind === 'bossa' ? sets[n % sets.length] : sets[Math.floor(rnd() * sets.length)]
  const out = []
  for (const p of pick) {
    const at = place(p, info, swing), beat = Math.ceil(p) * info.sub
    let chord = chords.find(c => at >= c.at - 1e-6 && at < c.at + c.beats - 1e-6)
    if (!plain && p % 1) chord = chords.find(c => Math.abs(c.at - beat) < 1e-6) || (beat >= info.units ? next : null) || chord
    if (chord?.info) out.push({ part: 'comp', at, chord, len: (kind === 'bossa' ? 0.9 : 0.6) * info.sub, v: p % 1 ? 0.62 : 0.58 })
  }
  for (const c of chords) if (c.info && !out.some(h => h.chord === c && (!plain || h.at === c.at))) out.push({ part: 'comp', at: c.at, chord: c, len: c.beats * 0.92, v: 0.56 })
  return out
}

// ── A bar of the band ─────────────────────────────────────────────────────────
export const FEELS = {      // the feel of a tune -> what each one plays
  swing: { drums: 'jazz', bass: 'walking' }, ballad: { drums: 'brushes', bass: 'two_feel' }, bossa: { drums: 'bossa', bass: 'root_5' },
  latin: { drums: 'latin', bass: 'root_5' }, shuffle: { drums: 'shuffle', bass: 'walking' }, rock: { drums: 'rock', bass: 'pedal' }, funk: { drums: 'funk', bass: 'pedal' },
}

// bar: { meter, chords: [{ beats, info (null = N.C.), same? }] }, next: the first chord of the next bar.
// n: bars since the start. phrase: from phrasesOf. fill: this bar ends with a fill; arrive: the bar
// before did. final: the last bar, its last chord is held. vary: 0 = no variation at all.
// Returns { info, units, events sorted by time, bass: the last bass note }.
export function planBar({ bar, next = null, n = 0, bpm, style = 'jazz', bass = 'walking', swing = null, vary = 0.25,
  phrase = { k: 0, len: 0, top: false }, fill = false, arrive = false, final = false, plain = false, prevBass = null, rnd = Math.random }) {
  const info = meterInfo(bar.meter), beatSec = beatSeconds(info, bpm)
  const sw = swing ?? swingAt(style, beatSec)
  let at = 0
  const chords = bar.chords.filter(c => c.beats > 0).map(c => { const x = { ...c, at }; at += c.beats; return x })
  const units = at
  const peak = FILL_PEAK[style] ?? 0.76

  let hits = drumHits(style, info, n, beatSec)
  if (fill) {
    const f = fillHits(style, info, beatSec)
    hits = [...hits.filter(([voice, p]) => p < f[0][1] - 1e-6 || voice === 'pedal'), ...f]
  } else if (vary > 0 && ['jazz', 'shuffle', 'funk', 'rock'].includes(style)) {
    for (let b = 0; b < info.beats; b++) if (rnd() < vary * 0.3) hits.push(['snare', b + 0.5, 0.34])     // a light answer of the left hand
  }
  if (arrive) hits = [...hits.filter(([voice, p]) => p > 0 || !['kick', 'ride', 'hat', 'brush'].includes(voice)), [style === 'brushes' ? 'ride' : 'crash', 0, peak], ['kick', 0, peak - 0.06]]
  const drums = hits.map(([voice, p, v]) => ({ part: 'drums', at: place(p, info, sw, style === 'funk'), voice, v }))
  const latin = style === 'bossa' || style === 'latin' ? style : ''
  const line = bassNotes(bass, latin, info, chords, next, prevBass, rnd, sw)
  let events = [...barClicks(info, unitSeconds(info, bpm)), ...drums, ...line, ...compHits(style, info, n, chords, next, plain, rnd, sw)]

  const last = chords[chords.length - 1]
  if (final && last) events = [...events.filter(e => e.at < last.at - 1e-6 || e.part === 'click'), ...held(last, style, units - last.at, last.at)]
  for (const e of events) {
    if (e.v === undefined || vary <= 0) continue
    e.v = Math.min(1, e.v + phraseLift(phrase, e.at / info.units) + (rnd() - 0.5) * vary * 0.15)
  }
  events = events.filter(e => e.at < units - 1e-6).sort((a, b) => a.at - b.at)
  events = [...chords.map(c => ({ part: 'chord', at: c.at, chord: c })), ...events].sort((a, b) => a.at - b.at)
  return { info, units, events, bass: line.length ? line[line.length - 1].midi : null }
}

// ── Endings ───────────────────────────────────────────────────────────────────
// A last chord, together, left to ring.
export function held(chord, style, units, at = 0) {
  if (!chord.info) return []
  return [
    { part: 'drums', at, voice: style === 'brushes' ? 'ride' : 'crash', v: 0.62 }, { part: 'drums', at, voice: 'kick', v: 0.62 },
    { part: 'bass', at, midi: nearest([bassPcOf(chord.info)], 40), len: units, v: 0.72 },
    { part: 'comp', at, chord, len: units, v: 0.62 },
  ]
}
// The chord a tune comes to rest on when its last bar is a turnaround (C7 at the end of a blues
// in F -> F7). null when the last chord is already the place to stop.
export function restingChord(form) {
  const all = form.flatMap(b => b.chords).filter(c => c.info)
  const last = all[all.length - 1]
  if (!last || !['dom', 'alt', 'sus'].includes(last.info.group) || last.info.rootPc === all[0].info.rootPc) return null
  return all.find(c => c.info.rootPc === (last.info.rootPc + 5) % 12) || null
}

// ── The clock ─────────────────────────────────────────────────────────────────
// Plays bars one after the other on the audio clock. nextBar(time) -> { info, units, events } or
// null to stop; fire(event, time, bar). Tempo changes are followed from one event to the next.
export function sequencer({ start, bpm, nextBar, fire }) {
  let t = start, at = 0, i = 0, bar = null
  return {
    skip() { bar = null },                        // drop the rest of the bar
    run(now, ahead) {
      for (;;) {
        if (!bar) { bar = nextBar(t); at = 0; i = 0; if (!bar) return false }
        const ev = bar.events[i], to = ev ? ev.at : bar.units
        let time = t + (to - at) * unitSeconds(bar.info, bpm())
        if (time < now - 0.25) time = now         // the page was asleep: go on from here
        if (time >= now + ahead) return true
        t = time; at = to
        if (ev) { i++; fire(ev, time, bar) } else bar = null
      }
    },
  }
}

// ── The steps of the Player as bars ───────────────────────────────────────────
// steps: [{ bars, beats, denominator, section? }] -> [{ meter, section, chords: [{ index, beats, same }] }]
// A bar starts where the beats before it add up, or where the meter changes. same: the step goes on
// from the bar before. Old saved thirds of a bar (1.33 beats) are shared again with `split`.
export function barsOfSteps(steps, split) {
  const out = []
  let bar = null, room = 0
  steps.forEach((s, index) => {
    const top = Math.max(1, Math.round(s.beats || 4)), meter = `${top}/${s.denominator || 4}`
    let left = Math.max(0.01, (s.bars || 1) * top), same = false
    while (left > 0.01) {
      if (room < 0.01 || bar.meter !== meter) { bar = { meter, section: same ? '' : s.section || '', chords: [] }; out.push(bar); room = top }
      const beats = Math.min(left, room)
      bar.chords.push({ index, beats, same })
      room -= beats; left -= beats; same = true
    }
  })
  for (const b of out) {
    const q = b.meter.endsWith('/2') ? 2 : 1                                     // in 2/2 a chord may last a quarter
    if (b.chords.every(c => Math.abs(c.beats * q - Math.round(c.beats * q)) < 0.01)) b.chords.forEach(c => { c.beats = Math.round(c.beats * q) / q })
    else {
      const top = +b.meter.split('/')[0], full = Math.abs(sum(b.chords.map(c => c.beats)) - top) < 0.05
      const shared = full ? split(b.chords.length, b.meter) : b.chords.map(c => Math.max(1, Math.round(c.beats)))
      b.chords.forEach((c, i) => { c.beats = shared[i] })
    }
  }
  return out
}
