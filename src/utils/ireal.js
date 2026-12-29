// Reads iReal Pro charts: "irealb://" links (what the app and its forum export, scrambled),
// "irealbook://" links (the documented plain format) and the HTML files that contain them.
// Format: https://www.irealpro.com/ireal-pro-custom-chord-chart-protocol
// The scrambling was worked out by Stephen Irons (accompaniser).
//
// A chart is written on cells, usually four to a bar: where a chord sits tells the beat it
// falls on. Repeats, endings, D.C./D.S., coda and fine are written out, so the result is the
// tune as it is played, bar after bar, in the text format of utils/standards.js.
import { formToText, splitBeats } from './standards.js'

const MUSIC_PREFIX = '1r34LbKcu7'
const MAX_BARS = 400

// ── Links ─────────────────────────────────────────────────────────────────────
function decode(s) {
  try { return decodeURIComponent(s) } catch { return s.replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) }
}

export function findLinks(text) {
  const inHtml = [...text.matchAll(/href\s*=\s*"(irealb(?:ook)?:\/\/[^"]*)"/gi)].map(m => m[1].replace(/&amp;/g, '&'))
  if (inHtml.length) return inHtml
  return text.split(/(?=irealb(?:ook)?:\/\/)/i).filter(s => /^irealb/i.test(s)).map(s => s.split(/[\r\n"]/)[0].trim())
}

export function unscramble(s) {
  let out = ''
  while (s.length > 50) {
    const block = s.slice(0, 50)
    s = s.slice(50)
    if (s.length < 2) { out += block; continue }
    const c = [...block]
    const swap = i => { [c[i], c[49 - i]] = [c[49 - i], c[i]] }
    for (let i = 0; i < 5; i++) swap(i)
    for (let i = 10; i < 24; i++) swap(i)
    out += c.join('')
  }
  return (out + s).replace(/Kcl/g, '| x').replace(/LZ/g, ' |').replace(/XyQ/g, '   ')
}

// One link -> { name, songs: [{ title, composer, style, key, bpm, chart }] }
function readLink(link) {
  const [, scheme, body] = link.match(/^(irealb(?:ook)?):\/\/([\s\S]*)$/i) || []
  if (!scheme) return { name: '', songs: [] }
  const text = decode(body)
  if (scheme.toLowerCase() === 'irealbook') {
    const f = text.split('=')
    const songs = []
    for (let i = 0; i + 5 < f.length; i += 6) {
      songs.push({ title: f[i], composer: f[i + 1], style: f[i + 2], key: f[i + 3], bpm: 0, chart: f[i + 5] })
    }
    return { name: f.length % 6 === 1 ? f[f.length - 1] : '', songs }
  }
  // title=composer==style=key=transpose=music=comp style=bpm=repeats, songs separated by ===
  const songs = []
  let name = '', rest = ''
  for (const part of text.split('===')) {
    // no prefix yet: a missing composer also writes "===", so the song goes on in the next part
    const f = (rest + part).split('=')
    const m = f.findIndex(x => x.startsWith(MUSIC_PREFIX))
    if (m < 0) { rest += part + '=='; name = part.trim(); continue }
    rest = ''; name = ''
    const head = f.slice(0, m)
    while (head.length && !head[0]) head.shift()
    const known = head.slice(1).filter(Boolean)          // composer, style, key, [transpose]
    if (/^-?\d+$/.test(known[known.length - 1])) known.pop()
    const key = known.pop() || 'C', style = known.pop() || ''
    const bpm = f.slice(m + 1).map(Number).find(n => n >= 20) || 0
    songs.push({ title: head[0], composer: known.join(' '), style, key, bpm, chart: unscramble(f[m].slice(MUSIC_PREFIX.length)) })
  }
  return { name, songs }
}

// ── Chord symbols ─────────────────────────────────────────────────────────────
// iReal quality -> the way the app writes it
const QUALITIES = {
  '^': 'maj7', '^7': 'maj7', '^9': 'maj9', '^13': 'maj13', '^7#11': 'maj7#11', '^9#11': 'maj9#11', '^7#5': 'maj7#5',
  '-': 'm', '-7': 'm7', '-6': 'm6', '-69': 'm69', '-^': 'mMaj7', '-^7': 'mMaj7', '-^9': 'mMaj9', '-9': 'm9', '-11': 'm11', '-7b5': 'm7b5',
  '-b6': 'mb6', '-#5': 'm#5', 'h': 'm7b5', 'h7': 'm7b5', 'h9': 'm9b5', 'o': 'dim', 'o7': 'dim7', '+': 'aug', '2': 'sus2', 'sus': 'sus4',
  'min13': 'm13', 'min^11': 'mMaj11', 'min^13': 'mMaj13', 'min7b6': 'm7b6', 'min9b6': 'm9b6', 'maj(add4)': 'add4', 'min(add4)': 'madd4', '7(add13)': '13',
}
const PLAIN = ['5', 'add9', '7', '7sus', '6', '69', '9', '11', '13', '7b9', '7#9', '7#11', '7b5', '7#5', '9#11', '9b5', '9#5', '7b13', '7#9#5', '7#9b5',
  '7#9#11', '7b9#11', '7b9b5', '7b9#5', '7b9#9', '7b9b13', '7alt', '13#11', '13b9', '13#9', '7b9sus', '7susadd3', '9sus', '13sus', '7b13sus',
  'maj13#11', 'maj7b5', 'maj7#9']
// the longest first, so that "7sus" is not read as "7" followed by the "s" (small) mark
const ALL_QUALITIES = [...Object.keys(QUALITIES), ...PLAIN].sort((a, b) => b.length - a.length)
const BASS = /^\/([A-G][#b]?)/

// A quality typed by hand. It can be any text ("x4", " - Vamp"): only what reads as a quality is kept.
function customQuality(text) {
  const t = text.trim()
  if (QUALITIES[t] !== undefined || PLAIN.includes(t)) return QUALITIES[t] ?? t
  const q = t.replace(/^-/, 'm').replace('^', 'maj')
  if (!/^(m|M|maj|min|dim|aug|sus|add|alt|\+|[#b]?\d)[\w#+()]*$/.test(q)) return ''
  return /^[#b]/.test(q) ? (q === '#5' ? 'aug' : 'maj' + q) : q       // "D" + "b5" must not become Db5
}

// The chord at the start of `s`: { root, quality, bass, length } or null
function readChord(s) {
  const root = s.match(/^(?:[A-G][#b]?|W)/)?.[0]
  if (!root) return null
  let length = root.length, quality = ''
  const custom = s.slice(length).match(/^\*([^*[\]{}|<>]{1,16})\*/)     // a quality typed by hand: C*sus2*
  if (custom) { quality = customQuality(custom[1]); length += custom[0].length }
  else {
    const q = ALL_QUALITIES.find(x => s.startsWith(x, length))
    if (q) { quality = QUALITIES[q] ?? q; length += q.length }
  }
  const bass = s.slice(length).match(BASS)
  if (bass) length += bass[0].length
  return { root, quality, bass: bass ? bass[1] : '', length }
}

// ── Written bars ──────────────────────────────────────────────────────────────
const METERS = { 12: '12/8' }
const meterOf = digits => METERS[digits] || `${digits[0]}/${digits[1]}`

function readBars(chart) {
  const bars = []
  let meter = '4/4', section = '', chord = '', bar = null, fresh = {}, ended = false
  const open = () => (bar ||= { cells: [], meter, section: '', times: 0, ...fresh })
  const put = cell => { open(); fresh = {}; bar.cells.push(cell) }
  // A mark before the first cell belongs to the bar about to start
  const mark = (name, value = true) => { if (bar) bar[name] = value; else fresh[name] = value }
  const close = end => {
    if (bar) {
      if (section) { bar.section = section; section = '' }
      bars.push(bar)
    } else if (Object.keys(fresh).length && end && bars.length) {
      // marks written after the last bar line: "|G7 |Q]"
      const { coda, ...marks } = fresh
      Object.assign(bars[bars.length - 1], marks, coda && { codaAfter: true })
      fresh = {}
    }
    ended = !!end
    bar = null
    if (end && bars.length) Object.assign(bars[bars.length - 1], end)
  }

  let s = chart
  while (s) {
    let m, n = 1
    const c = s[0]
    if ((m = s.match(/^\*([A-Za-z])/))) { close(); section = m[1] === 'i' ? 'Intro' : m[1] === 'V' || m[1] === 'v' ? 'Verse' : m[1]; n = 2 }
    else if ((m = s.match(/^<([^>]*)>/))) { text(m[1].replace(/^\*\d\d/, '').trim()); n = m[0].length }
    else if ((m = s.match(/^T(\d\d)/))) { meter = meterOf(m[1]); if (bar && !bar.cells.some(Boolean)) bar.meter = meter; n = 3 }
    else if ((m = s.match(/^N(\d)/))) { mark('ending', +m[1]); n = 2 }
    else if ((m = s.match(/^\([^)]*\)/))) n = m[0].length              // alternate chords
    else if (c === '|') {
      close()
      const blank = s.match(/^\|( {3,})(?=[|\]}Z])/)            // an empty bar: the chord goes on
      if (blank) { [...blank[1]].forEach(() => put('')); n = blank[0].length }
    }
    else if (c === '[') close()
    else if (c === '{') { close(); fresh.open = true }
    else if (c === ']') close({ last: true })
    else if (c === '}') close({ close: true, last: true })
    else if (c === 'Z') close({ last: true })
    else if (c === 'S') mark('segno')
    else if (c === 'Q') { if (bar?.cells.some(Boolean)) bar.codaAfter = true; else mark('coda') }
    else if (c === 'x') { open(); fresh = {}; bar.same = 1 }
    else if (c === 'r') { open(); fresh = {}; bar.same = 2 }
    else if (c === 'n') { chord = 'N.C.'; put(chord) }
    else if (c === 'p' || c === ' ') { if (c === 'p' || bar || !/^ *(?:[[\]{}|ZY*<TNSQ]|$)/.test(s)) put('') }
    else {
      const ch = readChord(s)
      if (ch) {
        n = ch.length
        // W: only the bass changes under the chord already sounding
        const base = ch.root === 'W' ? chord.replace(/\/[A-G][#b]?$/, '') : ch.root + ch.quality
        if (base) { chord = base + (ch.bass && base !== 'N.C.' ? '/' + ch.bass : ''); put(chord) }
      }
      // the rest (s, l, f, U, Y, commas) changes nothing in the music
    }
    s = s.slice(n)
  }
  close()

  function text(t) {
    const jump = t.match(/^d\.?\s*([cs])\.?\s*al\s+(coda|fine|(\d)(?:st|nd|rd|th)?\s*end)/i)
    const times = t.match(/^(\d+)\s*x$/i)
    // written after the final bar line of a section, it is about that section
    if (jump || /^fine$/i.test(t)) { if (!bar && ended) bar = bars.pop() }
    if (jump) mark('jump', { from: jump[1].toLowerCase() === 'c' ? 'start' : 'segno', to: jump[3] ? +jump[3] : jump[2].toLowerCase() })
    else if (/^fine$/i.test(t)) mark('fine')
    else if (times) mark('times', +times[1])
    if (bar && ended) { bars.push(bar); bar = null }
  }
  return bars
}

// Cells -> [{ symbol, beats }] adding up to the meter. `before` is the chord already sounding.
export function chordsOf(cells, meter, before = '') {
  const n = +meter.split('/')[0]
  const compound = meter.endsWith('/8') && n % 3 === 0
  const at = cells.map((symbol, cell) => ({ symbol, cell })).filter(x => x.symbol)
  if (!at.length) return before ? [{ symbol: before, beats: n }] : []
  if (at[0].cell > 0 && before) at.unshift({ symbol: before, cell: 0 })
  at[0].cell = 0
  const k = at.length
  const packed = at.every((x, i) => x.cell === i) && cells.length === k     // no blank cell: evenly spaced
  if (k === 1 || k > n || (packed && k < n)) return splitBeats(k, meter).map((beats, i) => ({ symbol: at[i].symbol, beats }))
  const width = cells.length === n ? n : Math.max(4, cells.length)
  // chords of a compound bar fall on its dotted beats, when there are enough of them
  const grid = compound && k <= n / 3 && width !== n ? 3 : 1
  const slots = n / grid
  const pos = at.map(x => Math.ceil((x.cell * slots) / width - 1e-9))
  for (let i = k - 1, max = slots - 1; i >= 0; i--, max--) pos[i] = Math.min(pos[i], max)
  for (let i = 1; i < k; i++) pos[i] = Math.max(pos[i], pos[i - 1] + 1)
  return at.map((x, i) => ({ symbol: x.symbol, beats: ((pos[i + 1] ?? slots) - pos[i]) * grid }))
}

function fillBars(bars) {
  const out = []
  let sounding = ''
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]
    const back = b.same && out[out.length - b.same]
    if (back) {
      out.push({ ...b, meter: back.meter, chords: back.chords })
      if (b.same === 2) {
        // written across two bars: the second one is empty, or not written at all
        const second = out[out.length - 2]
        const next = bars[i + 1]
        const { last, close, jump, codaAfter, fine } = b
        if (next && !next.same && !next.cells.some(Boolean) && !next.open && !b.last) { out.push({ ...next, meter: second.meter, chords: second.chords }); i++ }
        else {
          Object.assign(out[out.length - 1], { last: false, close: false, jump: null, codaAfter: false, fine: false })
          out.push({ times: b.times, meter: second.meter, chords: second.chords, section: '', last, close, jump, codaAfter, fine })
        }
      }
    } else {
      const chords = chordsOf(b.cells, b.meter, sounding)
      if (chords.length) out.push({ ...b, chords })
    }
    const lastBar = out[out.length - 1]
    if (lastBar) sounding = lastBar.chords[lastBar.chords.length - 1].symbol
  }
  return out
}

// ── The road map: repeats, endings, D.C., D.S., coda, fine ─────────────────────
export function writeOut(bars) {
  const n = bars.length
  // how many times the repeat opened at `start` is played: its endings, or the "3x" text, or twice
  const passesFrom = start => {
    let most = 0, times = 0, closed = false
    for (let j = start; j < n && !(j > start && bars[j].open); j++) {
      if (bars[j].ending && (closed || most || bars[j].ending === 1)) most = Math.max(most, bars[j].ending)
      if (!closed) times = Math.max(times, bars[j].times || 0)
      if (bars[j].close) closed = true
    }
    return closed ? Math.max(most, times, 2) : 1
  }
  const codaStart = (() => { const all = bars.flatMap((b, i) => (b.coda || b.codaAfter ? [i] : [])); return all.length > 1 ? all[all.length - 1] : -1 })()

  // the jump happens at the end of its section, even if the text is written a bar or two earlier
  const jumps = new Map()
  bars.forEach((b, i) => {
    if (!b.jump) return
    let j = i
    while (j < n - 1 && !bars[j].last && j + 1 !== codaStart) j++
    jumps.set(j, b.jump)
  })

  const out = []
  let i = 0, start = 0, pass = 1, passes = passesFrom(0), jumped = null
  while (i < n && out.length < MAX_BARS) {
    const b = bars[i]
    const direct = jumped && jumped.to !== ''          // on the way of a D.C. or D.S.
    if (b.open && start !== i) { start = i; passes = passesFrom(i); pass = direct ? passes : 1 }
    if (jumped && typeof jumped.to === 'number') pass = jumped.to
    if (jumped?.to === 'coda' && b.coda && i !== codaStart) { i = toCoda(); jumped = { to: '' }; continue }
    if (b.ending > 0 && b.ending !== pass) {
      let j = i + 1
      while (j < n && !bars[j].open && bars[j].ending !== pass) j++
      if (j < n && bars[j].ending === pass) { i = j; continue }
      // no ending with this number: go on after the repeat
      j = i
      while (j < n && !bars[j].close) j++
      if (pass > 1 && j < n - 1) { i = j + 1; continue }
    }
    out.push({ meter: b.meter, section: b.section || '', chords: b.chords })
    if (jumped?.to === 'coda' && b.codaAfter && i !== codaStart) { i = toCoda(); jumped = { to: '' }; continue }
    if (jumped?.to === 'fine' && b.fine) break
    if (jumped && typeof jumped.to === 'number' && endingAt(i) === jumped.to && (b.last || endingAt(i + 1) !== jumped.to)) break
    if (b.close && pass < passes && !direct) { pass++; i = start; continue }
    if (!jumped && jumps.has(i)) {
      jumped = jumps.get(i)
      i = jumped.from === 'segno' ? Math.max(0, bars.findIndex(x => x.segno)) : 0
      // after D.C. or D.S. the repeats are not taken again: straight to the last ending
      start = 0
      for (let j = i; j >= 0; j--) if (bars[j].open) { start = j; break }
      passes = passesFrom(start)
      pass = passes
      continue
    }
    i++
  }
  return out

  function toCoda() {
    if (codaStart >= 0) return codaStart
    const at = [...jumps.keys()][0]
    return at === undefined ? n : at + 1
  }
  function endingAt(k) {
    for (let j = k; j >= 0 && j < n; j--) { if (bars[j].ending) return bars[j].ending; if (bars[j].open || (j < k && bars[j].last)) return 0 }
    return 0
  }
}

// ── Songs ─────────────────────────────────────────────────────────────────────
// Style names are free text ("Medium Up Swing", "Bossa Nova", "Even 8ths"): the feel the band
// plays, the category of the Real Book page, and a usual tempo when the chart gives none.
const STYLES = [
  [/bossa/i, 'bossa', 'Latin', 140], [/samba/i, 'latin', 'Latin', 200],
  [/latin|afro|cuban|salsa|mambo|cha|bolero|calypso|reggae|tango|baiao|songo/i, 'latin', 'Latin', 160],
  [/ballad/i, 'ballad', 'Ballad', 65], [/funk|r ?& ?b|soul|\bhip/i, 'funk', 'Standard', 100], [/shuffle/i, 'shuffle', 'Blues', 120],
  [/16ths/i, 'funk', 'Standard', 90], [/even|straight|ecm/i, 'bossa', 'Standard', 130],      // jazz with even eighths: no backbeat
  [/rock|pop|fusion|country|folk/i, 'rock', 'Standard', 120],
  [/medium up/i, 'swing', 'Standard', 170], [/up/i, 'swing', 'Bebop', 230], [/slow/i, 'swing', 'Standard', 80], [/waltz/i, 'swing', 'Standard', 150],
]
export function styleInfo(style) {
  const [, feel, category, bpm] = STYLES.find(([re]) => re.test(style)) || [0, 'swing', 'Standard', 120]
  return { feel, category: /blues/i.test(style) ? 'Blues' : category, bpm }
}

const theFirst = s => s.replace(/^(.*), (The|A|An)$/i, '$2 $1')
const firstLast = s => s.trim().replace(/^(\S+) (\S+)$/, '$2 $1')      // the format wants "LastName FirstName"

export function toSong({ title, composer, style, key, bpm, chart }) {
  const form = writeOut(fillBars(readBars(chart)))
  if (!title || !form.some(b => b.chords.some(c => c.symbol !== 'N.C.'))) return null
  const info = styleInfo(style)
  const name = theFirst(title.trim()), by = firstLast(composer || '')
  return {
    id: `ireal:${name}|${by}`.toLowerCase(), source: 'ireal', title: name, composer: by, key: key.replace('-', 'm'),
    // in 2/2 the beat is the half note
    style: info.category, styleName: style, bpm: bpm || (form[0].meter === '2/2' ? Math.round(info.bpm / 2) : info.bpm), feel: info.feel, chords: formToText(form),
  }
}

// Any text (pasted link, exported HTML) -> { name, songs, failed: [titles that could not be read] }
export function readIreal(text) {
  const songs = new Map(), failed = []
  let name = ''
  for (const link of findLinks(text)) {
    const list = readLink(link)
    name ||= list.name
    for (const raw of list.songs) {
      const song = toSong(raw)
      if (song) songs.set(song.id, song)
      else failed.push(raw.title || '?')
    }
  }
  return { name, songs: [...songs.values()], failed }
}
