import { ref, onUnmounted } from 'vue'
import { useAudioStore } from '../stores/audio.js'
import { splitBeats, chordInfo } from '../utils/standards.js'
import { chordScales, compVoicing, detectKey } from '../utils/harmony.js'
import { FEELS, countIn as countInBar, held, meterInfo, phrasesOf, planBar, restingChord, sequencer, unitSeconds, velGain } from '../utils/groove.js'

// A small backing band for the exercises over the changes: what it plays is written by
// utils/groove.js, here it is scheduled on the audio clock. Every chord of
// the form becomes an event with the time window (performance.now() clock, as
// heard through the speakers) during which it sounds, so played notes can be
// matched to the chord they were played over.

const LOOKAHEAD_S = 0.15
const TICK_MS = 25

// Audio clock -> performance clock, as the sound leaves the speakers.
export function audioTimeToPerf(audioTime) {
  const raw = Tone.context.rawContext
  const ts = raw.getOutputTimestamp?.()
  if (ts && ts.performanceTime) return ts.performanceTime + (audioTime - ts.contextTime) * 1000
  return performance.now() + (audioTime - raw.currentTime) * 1000 + (raw.outputLatency || raw.baseLatency || 0) * 1000
}

export function useBackingTrack() {
  const audio = useAudioStore()
  const playing = ref(false)
  const countIn = ref(0)          // the number being counted off, 0 when the band plays
  const current = ref(null)       // event sounding now (info: null on a N.C.)
  const events  = ref([])         // events scheduled so far, in order

  let opts = null
  let form = []                   // [{ meter, chords: [{ symbol, beats, info, bar, index, same }] }]
  let timer = null
  let timeouts = []
  let seq = null, feel = FEELS.swing, rest = null, phrases = []
  let source = null, coming = null  // the bars of each time round: (loop) => bars, and the next time round
  let b = -1, n = 0, loop = 0, eventId = 0, phase = 'end', filled = false, bassNote = null
  let voiced = null, struck = null    // the voicing in the air and the chord it belongs to

  const perfAt = audioTimeToPerf

  function at(ms, fn) {
    timeouts.push(setTimeout(fn, Math.max(0, ms - performance.now())))
  }

  async function start(options) {
    stop()
    await audio.init()
    if (typeof Tone === 'undefined') return
    opts = { bpm: 100, loops: 1, bass: true, drums: true, comp: true, countIn: true, feel: 'swing', ...options }
    source = typeof opts.bars === 'function' ? opts.bars : null
    form = prepare(source ? source(0) : opts.bars)
    if (!form.some(x => x.chords.some(c => c.info))) return
    feel = FEELS[opts.feel] || FEELS.swing
    phrases = phrasesOf(form)
    events.value = []
    current.value = null
    b = -1; n = 0; loop = 0; eventId = 0; filled = false; bassNote = null; voiced = null; struck = null
    lookAhead()
    phase = opts.countIn ? 'count' : 'play'
    playing.value = true
    seq = sequencer({ start: Tone.now() + 0.1, bpm: () => opts.bpm, nextBar, fire })
    timer = setInterval(tick, TICK_MS)
    tick()
  }

  function prepare(bars) {
    const out = bars.map(x => (Array.isArray(x) ? { meter: '4/4', chords: x.map((symbol, i) => ({ symbol, beats: splitBeats(x.length)[i] })) } : x))
    const all = out.flatMap(x => x.chords), scales = chordScales(all, { key: detectKey(all) })
    let at = 0
    return out.map((x, k) => {
      const before = out[k - 1]?.chords.at(-1).symbol
      return { ...x, chords: x.chords.map((c, i) => ({ ...c, bar: k, index: i, info: chordInfo(c.symbol), scale: scales[at++], same: i === 0 && before === c.symbol })) }
    })
  }

  // What comes after this time round: the same bars, or the next key
  function lookAhead() {
    coming = source ? prepare(source(loop + 1)) : form
    rest = restingChord(form)
  }

  function stop() {
    clearInterval(timer)
    timer = null
    timeouts.forEach(clearTimeout)
    timeouts = []
    if (playing.value) audio.stopAll()
    playing.value = false
    countIn.value = 0
    current.value = null
  }

  function tick() {
    if (playing.value && !seq.run(Tone.now(), LOOKAHEAD_S)) clearInterval(timer)
  }

  function nextBar(time) {
    if (phase === 'count') { phase = 'play'; return countInBar(form[0].meter, opts.bpm) }
    if (phase === 'play' && b + 1 >= form.length) {
      loop++
      b = -1
      if (opts.loops && loop >= opts.loops) phase = rest ? 'rest' : 'end'
      else if (source) { form = coming; phrases = phrasesOf(form); lookAhead() }
    }
    if (phase === 'rest') {           // the last bar led back to the top: one chord to rest on, held 3 s at most
      phase = 'end'
      const info = meterInfo(form[0].meter), units = Math.min(info.units, 3 / unitSeconds(info, opts.bpm))
      return { info, units, events: held(rest, feel.drums, units) }
    }
    if (phase === 'end') {
      at(perfAt(time), () => { stop(); opts.onEnd?.() })
      return null
    }
    b++
    const lastBar = !!opts.loops && loop === opts.loops - 1 && b === form.length - 1
    const final = lastBar && !rest
    const fill = b === form.length - 1 && !final
    const plan = planBar({
      bar: form[b], next: lastBar && rest ? rest : (form[b + 1] || coming[0]).chords[0], n: n++, bpm: opts.bpm,
      style: feel.drums, bass: feel.bass, phrase: phrases[b], fill, arrive: filled, final, plain: true, vary: 0.15, prevBass: bassNote,
    })
    filled = fill
    bassNote = plan.bass
    return { ...plan, playing: true }
  }

  function fire(e, time, bar) {
    const unit = unitSeconds(bar.info, opts.bpm)
    if (e.part === 'click') {
      if (bar.playing) return
      audio.playClick(time, e.level === 3, 0.6, 'Click', [0.4, 0.8, 1, 1][e.level])
      if (e.label) at(perfAt(time), () => { countIn.value = e.label })
    } else if (e.part === 'chord') {
      startChord(e.chord, perfAt(time), unit * 1000)
    } else if (e.part === 'drums') {
      if (opts.drums) audio.playDrum(e.voice, time, 0.9 * velGain(e.v))
    } else if (e.part === 'bass') {
      if (opts.bass) audio.playBass(e.midi, time, e.len * unit, (0.5 * velGain(e.v)) / velGain(0.7))
    } else if (opts.comp) {
      audio.playNotesAt(voicing(e.chord), time, e.len * unit, (0.32 * velGain(e.v)) / velGain(0.58))
    }
  }

  function startChord(chord, start, beatMs) {
    const { bar, index, symbol, info, beats } = chord
    const ev = { bar, index, symbol, info, beats, start, end: start + beats * beatMs, beatMs, loop }
    if (info) {                       // on a N.C. there is nothing to play over, nor to judge
      ev.id = eventId++
      events.value.push(ev)
    }
    at(start, () => {
      countIn.value = 0
      current.value = ev
      if (info) opts.onChord?.(ev)
    })
  }

  // 3rd, 7th and the tensions of the scale, moving as little as possible from the chord before
  function voicing({ info, symbol, scale }) {
    if (struck !== symbol) { voiced = compVoicing(info, symbol, voiced, { scale }); struck = symbol }
    return voiced
  }

  // The event whose window contains `time`; a note slightly early counts for the next chord.
  function eventAt(time, early = 120) {
    const list = events.value
    for (let i = list.length - 1; i >= 0; i--) {
      if (time >= list[i].start - early && time < list[i].end - early) return list[i]
    }
    return null
  }

  onUnmounted(stop)

  return { playing, countIn, current, events, start, stop, eventAt, perfAt }
}
