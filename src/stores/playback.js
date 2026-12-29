import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { useAudioStore } from './audio.js'
import { useAppStore } from './app.js'
import { NOTES, NOTES_FLAT, SCALES, chordOfScale, getNoteIdx, namesInScale, spellAbove, chordToneSteps } from '../utils/theory.js'
import { NO_CHORD, chordInfo, parseForm, splitBeats } from '../utils/standards.js'
import { barsOfSteps, countIn, meterInfo, phrasesOf, planBar, sequencer, swingAt, unitSeconds, beatSeconds, velGain } from '../utils/groove.js'
import { audioTimeToPerf } from '../composables/useBackingTrack.js'
import { parseChord, getChordIntervals, PRESET_PROGRESSIONS } from '../utils/chordParser.js'
import { chordScales, compVoicing, detectKey, guideMove } from '../utils/harmony.js'
import { KEY_CYCLES, chordMover, cycleKey, keyAt, keyText, noteMover, parseKey } from '../utils/transpose.js'
import { readStorage, writeStorage } from '../composables/useLocalStorage.js'

const SEVENTH_CHORDS = { '4,7,11': 'maj7', '4,7,10': '7', '3,7,10': 'm7', '3,6,10': 'm7b5', '3,6,9': 'dim7', '3,7,11': 'mMaj7', '4,8,11': 'maj7#5', '4,8,10': '7#5', '4,6,10': '7b5', '4,7,9': '6', '3,7,9': 'm6' }

// The seventh chord a scale builds on its degree k: in thirds when it has seven notes, otherwise
// with the third, fifth and seventh found among its notes.
function chordOnDegree(scale, k) {
  const above = scale.map(x => (x - scale[k] + 12) % 12)
  const first = (...list) => list.find(x => above.includes(x))
  const stack = scale.length === 7 ? [2, 4, 6].map(n => above[(k + n) % 7]) : [first(4, 3), first(7, 6, 8), first(10, 11, 9)]
  return SEVENTH_CHORDS[stack.join(',')] || (above.includes(4) ? '' : above.includes(3) ? 'm' : '5')
}

function emptyStep(index) {
  return {
    id: Date.now() + index,
    root: 'C',
    scale: 'Ionio (Maj7)',
    bars: 1,
    beats: 4,
    denominator: 4,
    chordName: '',
    chordIntervals: '',
    chordOctave: 4,
    section: '',          // section mark of the chart (A, B...), on its first step
    selected: false,
  }
}

export const usePlaybackStore = defineStore('playback', () => {
  const audio = useAudioStore()
  const appStore = useAppStore()

  // ── Progression state ─────────────────────────────────────────────
  const steps         = ref([])
  const tuneKey       = ref(null)              // { root, mode } written on the chart; null: worked out from the chords
  const activeIndex   = ref(-1)
  const lastSelectedIndex = ref(-1)

  // ── Playback state ────────────────────────────────────────────────
  const isPlaying       = ref(false)
  const isCountingDown  = ref(false)
  const countdownValue  = ref(0)
  const bpm             = ref(120)
  const metroOn         = ref(true)
  const metroVol        = ref(0.5)
  const metroSound      = ref('Beep')
  const chordSound      = ref('Electric Piano')
  const chordVol        = ref(0.25)
  const playChords      = ref(true)
  const loopSelection   = ref(false)
  const swingEnabled    = ref(false)
  const accompanimentStyle = ref('Standard') // 'Standard', 'Swing', 'Bossa' (legacy combined preset)
  const improvOn        = ref(false) // when true, override scale & highlights with suggested chord-scale + guide tones

  // Separate bass / drum controls (independent of accompanimentStyle)
  const bassOn          = ref(false)
  const drumsOn         = ref(false)
  const bassStyle       = ref('walking')      // 'walking' | 'two_feel' | 'root_5' | 'pedal' | 'arpeggio'
  const drumStyle       = ref('jazz')          // 'jazz' | 'bossa' | 'rock' | 'brushes' | 'latin' | 'funk' | 'shuffle'
  const bassVol         = ref(0.45)
  const drumVol         = ref(0.60)
  const swingSet        = ref(null)            // null: the swing follows style and tempo
  const drumSwing       = computed({           // 0.50 = straight 8ths, 0.667 = triplet, 0.75 = hard shuffle
    get: () => swingSet.value ?? swingAt(drumStyle.value, 60 / bpm.value),
    set: v => { swingSet.value = v },
  })
  const drumVar         = ref(0.25)             // 0..1 humanize amount + ghost-note probability
  const fillEvery       = ref(0)                // 0 = never, otherwise fill every N bars

  // ── The key, and the twelve keys one after the other ──────────────
  const symbolOf = s => s.chordName || s.root
  const symbols  = computed(() => steps.value.map(s => ({ symbol: symbolOf(s), beats: (s.bars || 1) * (s.beats || 4) })))
  const homeKey  = computed(() => tuneKey.value || detectKey(symbols.value) || parseKey('C'))
  const contextScales = computed(() => chordScales(symbols.value, { key: homeKey.value }))   // what each chord calls for in this tune
  const keyCycle  = ref('off')                 // 'off' or one of KEY_CYCLES: every chorus in the next key
  const turnShown = ref(0)                     // choruses played: the steps are shown in that key while it sounds
  const keyShown  = computed(() => cycleKey(homeKey.value, keyCycle.value, turnShown.value))
  const nextKey   = computed(() => (KEY_CYCLES[keyCycle.value] ? cycleKey(homeKey.value, keyCycle.value, turnShown.value + 1) : null))

  // A step in another key. The steps themselves stay as written, so nothing has to be put back.
  function _moved(step, to) {
    const from = homeKey.value
    if (from.root === to.root) return step
    return { ...step, root: noteMover(from, to)(step.root), chordName: step.chordName ? chordMover(from, to)(step.chordName) : '' }
  }
  const shownSteps = computed(() => steps.value.map(s => _moved(s, keyShown.value)))

  function _setDrumStyle(name) {
    drumStyle.value = name
    swingSet.value = null
  }

  // Apply improv guide: change scale to suggested + highlight guide tones (3rd & 7th)
  function _applyImprovGuide(step, scale) {
    const chordStr = symbolOf(step)
    appStore.setScaleName(scale || step.scale)
    const ints = getChordIntervals(chordStr) || []
    const third = ints.find(i => i === 3 || i === 4)
    const seventh = ints.find(i => i === 9 || i === 10 || i === 11)
    const guides = new Set()
    if (third != null) guides.add(third)
    if (seventh != null) guides.add(seventh)
    appStore.highlightedIntervals = guides
  }

  let timerId         = null
  let tapTimes        = []

  // ── Save/Load ─────────────────────────────────────────────────────
  let saveTimer = null
  function scheduleSave() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(_persist, 300)
  }

  function _persist() {
    const data = readStorage('jazzVizData', {})
    data.bpm = bpm.value
    data.key = keyText(tuneKey.value)
    data.progression = steps.value.map(s => ({
      root: s.root, scale: s.scale, bars: s.bars, beats: s.beats,
      denominator: s.denominator, chordName: s.chordName,
      chordOctave: s.chordOctave, chordIntervals: s.chordIntervals, section: s.section,
    }))
    writeStorage('jazzVizData', data)
  }

  function loadFromData(data) {
    if (data.bpm) bpm.value = parseInt(data.bpm)
    if (data.progression?.length) {
      tuneKey.value = parseKey(data.key)
      steps.value = data.progression.map((s, i) => ({ ...emptyStep(i), ...s }))
    }
  }

  // ── Progression management ────────────────────────────────────────
  function addStep(data = null) {
    const idx = steps.value.length
    const step = data ? { ...emptyStep(idx), ...data } : emptyStep(idx)
    step.id = Date.now() + idx
    steps.value.push(step)
    scheduleSave()
  }

  function removeStep(idx) {
    steps.value.splice(idx, 1)
    scheduleSave()
  }

  function updateStep(idx, field, value) {
    const step = steps.value[idx]
    if (!step || (typeof value === 'number' && !(value > 0))) return
    // typed over the steps of another key: written back in the key of the chart
    const home = noteMover(keyShown.value, homeKey.value), homeChord = chordMover(keyShown.value, homeKey.value)
    if (field === 'root') {
      const root = home(value)
      if (step.chordName) step.chordName = chordMover({ root: step.root }, { root, mode: homeKey.value.mode })(step.chordName)
      step.root = root
    } else if (field === 'chordName') {
      step.chordName = homeChord(value.trim())
      const chord = parseChord(step.chordName)
      if (chord && getNoteIdx(chord.root) !== -1) {      // the root, the notes and the scale follow the chord
        step.root = _plainRoot(chord.root)
        step.chordIntervals = getChordIntervals(step.chordName).join(',')
        step.scale = contextScales.value[idx] || step.scale
      } else step.chordIntervals = ''
    } else step[field] = value
    scheduleSave()
  }
  const _plainRoot = name => (NOTES.includes(name) || NOTES_FLAT.includes(name) ? name : NOTES_FLAT[getNoteIdx(name)])

  function clearProgression() {
    steps.value = []
    tuneKey.value = null
    activeIndex.value = -1
    scheduleSave()
  }

  function selectStep(idx, shiftKey, ctrlKey) {
    if (shiftKey && lastSelectedIndex.value !== -1) {
      const start = Math.min(lastSelectedIndex.value, idx)
      const end   = Math.max(lastSelectedIndex.value, idx)
      if (!ctrlKey) steps.value.forEach(s => s.selected = false)
      for (let i = start; i <= end; i++) steps.value[i].selected = true
    } else if (ctrlKey) {
      steps.value[idx].selected = !steps.value[idx].selected
      lastSelectedIndex.value = idx
    } else {
      steps.value.forEach(s => s.selected = false)
      steps.value[idx].selected = true
      lastSelectedIndex.value = idx
    }
  }

  function reorderStep(fromIdx, toIdx) {
    const item = steps.value.splice(fromIdx, 1)[0]
    steps.value.splice(toIdx, 0, item)
    scheduleSave()
  }

  function transposeProgression(semitones) {
    const chosen = steps.value.some(s => s.selected)
    const from = homeKey.value, to = keyAt(getNoteIdx(from.root) + semitones, from.mode)
    const note = noteMover(from, to), chord = chordMover(from, to)
    steps.value.filter(s => !chosen || s.selected).forEach(step => {
      step.root = note(step.root)
      if (step.chordName) step.chordName = chord(step.chordName)
    })
    if (!chosen && steps.value.length) tuneKey.value = to
    scheduleSave()
  }

  function transposeOctave(delta) {
    const targets = steps.value.some(s => s.selected)
      ? steps.value.filter(s => s.selected)
      : steps.value
    targets.forEach(step => {
      step.chordOctave = Math.max(1, Math.min(7, (step.chordOctave || 4) + delta))
    })
    scheduleSave()
  }

  function autoAssignChords() {
    const { root, scaleName } = appStore
    const scale = SCALES[scaleName]
    if (!scale || scale.length < 4) return
    const rootIdx = getNoteIdx(root)
    const names = namesInScale(root, scaleName)
    steps.value.forEach((step, i) => {
      const degIdx = i % scale.length
      const chordRootName = names[(rootIdx + scale[degIdx]) % 12]
      const chordName = chordRootName + chordOnDegree(scale, degIdx)
      step.root = chordRootName
      step.chordName = chordName
      step.chordIntervals = getChordIntervals(chordName).join(',')
    })
    tuneKey.value = scale.includes(4) || scale.includes(3) ? { root, mode: scale.includes(4) ? 'major' : 'minor' } : null
    steps.value.forEach((step, i) => { step.scale = contextScales.value[i] || step.scale })
    scheduleSave()
  }

  // ── Playback engine ───────────────────────────────────────────────
  function toggle() { isPlaying.value ? stop() : play() }

  // The band is written bar by bar by utils/groove.js and scheduled a little ahead.
  let seq = null, form = [], b = -1, played = 0, jump = -1, phase = 'count', filled = false, bassNote = null
  let turn = 0, voiced = null, struck = ''       // chorus being written, last voicing and the chord it belongs to
  watch(keyCycle, () => { turn = 0; turnShown.value = 0 })
  const timers = new Set()
  function _at(time, fn) {
    const id = setTimeout(() => { timers.delete(id); fn() }, Math.max(0, audioTimeToPerf(time) - performance.now()))
    timers.add(id)
  }
  function _clearTimers() { timers.forEach(clearTimeout); timers.clear() }

  async function play() {
    await audio.init()
    if (typeof Tone === 'undefined') return
    cancelAnimationFrame(timerId)
    _clearTimers()
    isPlaying.value     = true
    activeIndex.value   = -1
    b = -1; played = 0; jump = -1; phase = 'count'; filled = false; bassNote = null
    turn = 0; turnShown.value = 0; voiced = null; struck = ''
    isCountingDown.value = true
    countdownValue.value = 0
    seq = sequencer({ start: Tone.now() + 0.1, bpm: () => bpm.value, nextBar: _nextBar, fire: _fire })
    _scheduler()
  }

  function stop() {
    isPlaying.value = false
    audio.stopAll()
    cancelAnimationFrame(timerId)
    _clearTimers()
    countdownValue.value  = 0
    isCountingDown.value  = false
    steps.value.forEach(s => s.active = false)
    turnShown.value = 0
  }

  // The step on screen: highlighted, with its root and scale on the neck
  function _showStep(idx) {
    if (!steps.value[idx]) return
    steps.value.forEach((s, i) => { s.active = i === idx })
    activeIndex.value = idx
    const step = shownSteps.value[idx]
    if (step.chordName === NO_CHORD) return
    appStore.setRoot(step.root)
    if (improvOn.value) {
      _applyImprovGuide(step, step.chordName ? contextScales.value[idx] : null)
    } else {
      appStore.setScaleName(step.scale)
    }
  }

  function navigate(dir) {
    if (!steps.value.length) return
    let idx = activeIndex.value + dir
    if (idx >= steps.value.length) idx = 0
    if (idx < 0) idx = steps.value.length - 1
    _showStep(idx)
    if (isPlaying.value && phase === 'play') {
      jump = idx
      audio.stopAll()
      _clearTimers()
      seq.skip()
    }
  }

  function tapTempo() {
    const now = Date.now()
    if (now - tapTimes[tapTimes.length - 1] > 2500) tapTimes = []      // a new tempo, not a very slow beat
    tapTimes.push(now)
    if (tapTimes.length > 4) tapTimes.shift()
    if (tapTimes.length > 1) {
      const avg = (tapTimes[tapTimes.length-1] - tapTimes[0]) / (tapTimes.length - 1)
      bpm.value = Math.max(30, Math.min(300, Math.round(60000 / avg)))
    }
  }

  function _scheduler() {
    if (!isPlaying.value) return
    if (!seq.run(Tone.now(), 0.15)) return stop()
    timerId = requestAnimationFrame(_scheduler)
  }

  // What the bass plays on: the chord of the step, or its scale when it has none
  function _stepInfo(s) {
    if (s.chordName === NO_CHORD) return null
    const info = s.chordName && chordInfo(s.chordName)
    if (info) return info
    const rootPc = Math.max(0, getNoteIdx(s.root))
    const ivs = chordOfScale(SCALES[s.scale] || SCALES['Ionio (Maj7)'])
    return { rootPc, bassPc: rootPc, group: ivs.includes(3) ? 'min' : ivs.includes(10) ? 'dom' : 'maj', tones: ivs.map(iv => ({ iv })) }
  }

  // The steps as bars, in the key of a chorus. Read again at every bar, so edits and the loop are followed.
  function _layout(chorus) {
    const key = cycleKey(homeKey.value, keyCycle.value, chorus)
    const sel = steps.value.flatMap((s, i) => (loopSelection.value && s.selected ? [i] : []))
    const from = sel.length ? sel[0] : 0, to = sel.length ? sel[sel.length - 1] : steps.value.length - 1
    return barsOfSteps(steps.value.slice(from, to + 1), splitBeats).map(x => ({
      ...x, chords: x.chords.map(c => {
        const index = c.index + from, step = _moved(steps.value[index], key)
        return { ...c, index, chorus, step, info: _stepInfo(step), scale: step.chordName ? contextScales.value[index] : step.scale }
      }),
    }))
  }

  function _nextBar() {
    form = _layout(turn)
    if (!form.length) return null
    if (phase === 'count') { phase = 'counting'; return countIn(form[0].meter, bpm.value) }
    phase = 'play'
    let cut = 0
    if (jump >= 0) {                  // previous / next step: it keeps its place in the bar
      b = Math.max(0, form.findIndex(x => x.chords.some(c => c.index === jump && !c.same)))
      for (const c of form[b].chords) { if (c.index === jump) break; cut += c.beats }
      jump = -1
      filled = false
    } else if (b + 1 < form.length) b++
    else {
      b = 0
      if (played) form = _layout(++turn)
    }
    const after = form[b + 1] || _layout(turn + 1)[0]
    const bossa = accompanimentStyle.value === 'Bossa', every = fillEvery.value
    const fill = every > 0 && ((b + 1) % every === 0 || b === form.length - 1)
    const plan = planBar({
      bar: form[b], next: after.chords[0], n: played++, bpm: bpm.value, swing: swingSet.value, vary: drumVar.value,
      // one band: a channel that is on decides, the feel fills in the ones that are off
      style: drumsOn.value ? drumStyle.value : bossa ? 'bossa' : 'jazz',
      bass: bassOn.value ? bassStyle.value : bossa ? 'root_5' : 'walking',
      phrase: phrasesOf(form)[b], fill, arrive: filled, prevBass: bassNote,
    })
    filled = fill
    bassNote = plan.bass
    const bar = { ...plan, playing: true }
    if (cut) {
      bar.units -= cut
      bar.events = plan.events.filter(e => e.at >= cut - 1e-6).map(e => ({ ...e, at: e.at - cut }))
    }
    return bar
  }

  function _fire(e, time, bar) {
    const preset = accompanimentStyle.value !== 'Standard'
    const unit = unitSeconds(bar.info, bpm.value)
    if (e.part === 'click') {
      if (!bar.playing && e.label) _at(time, () => { countdownValue.value = e.label })
      if (bar.playing && (preset || !metroOn.value)) return
      audio.playClick(time, e.level === 3, metroVol.value, metroSound.value, [0.4, 0.8, 1, 1][e.level])
      if (bar.playing && swingEnabled.value && e.level && !bar.info.ternary && !bar.info.additive) {
        const beat = beatSeconds(bar.info, bpm.value)
        audio.playClick(time + beat * swingAt('jazz', beat), false, metroVol.value, metroSound.value, 0.45)
      }
    } else if (e.part === 'chord') {
      _at(time, () => { isCountingDown.value = false; countdownValue.value = 0; turnShown.value = e.chord.chorus; _showStep(e.chord.index) })
      // without a rhythm section the chord is held; with drums or a feel it is comped (below)
      const { step } = e.chord, info = meterInfo(`${step.beats || 4}/${step.denominator || 4}`)
      if (!_comping() && !e.chord.same) _playVoicing(e.chord, time, (step.bars || 1) * info.units * unitSeconds(info, bpm.value) * 0.95)
    } else if (e.part === 'comp') {
      if (_comping()) _playVoicing(e.chord, time, e.len * unit, Math.min(1, velGain(e.v) / velGain(0.7)))
    } else if (e.part === 'drums') {
      if (drumsOn.value || preset) audio.playDrum(e.voice, time, drumVol.value * 1.6 * velGain(e.v))
    } else if (e.part === 'bass') {
      if (bassOn.value || preset) audio.playBass(e.midi, time, e.len * unit, (bassVol.value * velGain(e.v)) / velGain(0.7))
    }
  }

  const _comping = () => drumsOn.value || accompanimentStyle.value !== 'Standard'

  // The chord moves as little as possible from the one before; with no bass it carries its own root.
  function _playVoicing(chord, time, seconds, velocity = 1) {
    if (!playChords.value || !chord.info) return
    const withRoot = !bassOn.value && accompanimentStyle.value === 'Standard'
    const id = `${chord.chorus}|${chord.index}|${withRoot}|${chord.step.chordName}`
    if (id !== struck) {
      voiced = compVoicing(chord.info, chord.step.chordName, struck.includes(`|${withRoot}|`) ? voiced : null, { scale: chord.scale, withRoot })
      struck = id
    }
    const up = 12 * ((chord.step.chordOctave || 4) - 4)
    audio.playChord(voiced.map(n => n + up - 60), 60, time, seconds, chordVol.value, chordSound.value, 4, velocity)
  }

  // ── Import/Export ─────────────────────────────────────────────────
  // key: the one written on the chart, when there is one ('Em')
  function importFromText(text, genre = 'jazz', key = null) {
    if (!text) return null
    stop()
    clearProgression()
    const chords = parseForm(text).flatMap(bar => bar.chords.map((c, i) => ({ ...c, meter: bar.meter, section: i === 0 ? bar.section : '' })))
    const found = detectKey(chords)
    tuneKey.value = parseKey(key) || (found && { root: found.root, mode: found.mode })
    const scales = chordScales(chords, { key: tuneKey.value, genre })
    let root = 'C', scale = 'Ionio (Maj7)'
    chords.forEach((c, i) => {
      const [beats, denominator] = c.meter.split('/').map(Number)
      const step = { bars: c.beats / beats, beats, denominator, section: c.section, chordName: c.symbol }
      if (c.symbol !== NO_CHORD) {
        root = _plainRoot(parseChord(c.symbol).root)
        scale = scales[i] || scale
        step.chordIntervals = getChordIntervals(c.symbol).join(',')
      }
      addStep({ ...step, root, scale })
    })
    scheduleSave()
    return found
  }

  // ── Voice leading ─────────────────────────────────────────────────
  const voiceLeadingData = computed(() => {
    if (steps.value.length < 2) return []
    const rows = shownSteps.value.filter(s => s.chordName !== NO_CHORD).map(step => {
      const ri = getNoteIdx(step.root)
      const ints = getChordIntervals(step.chordName || step.root)
      const steps   = chordToneSteps(ints)
      const third   = ints.find((i, k) => steps[k] === 2)
      const sevIdx  = steps.indexOf(6) >= 0 ? steps.indexOf(6) : ints.indexOf(9)   // 6th chords: the 6 acts as 7th
      const seventh = sevIdx >= 0 ? ints[sevIdx] : undefined
      const absNote = semi => ri !== -1 && semi != null ? (ri + semi) % 12 : null
      const root = parseChord(step.chordName || step.root)?.root || step.root
      const noteName = (semi, st) => semi != null && ri !== -1 ? (spellAbove(root, semi, st) ?? NOTES_FLAT[(ri + semi) % 12]) : '–'
      return {
        chord: step.chordName || step.root,
        thirdAbs: absNote(third), seventhAbs: absNote(seventh),
        thirdNote: noteName(third, 2), seventhNote: noteName(seventh, sevIdx >= 0 ? steps[sevIdx] : 6),
      }
    })
    return rows.map((row, i) => {
      const before = i ? [rows[i - 1].thirdAbs, rows[i - 1].seventhAbs] : []
      return { ...row, thirdMove: guideMove(row.thirdAbs, before), seventhMove: guideMove(row.seventhAbs, before) }
    })
  })

  return {
    steps, shownSteps, homeKey, keyCycle, keyShown, nextKey, activeIndex, isPlaying, isCountingDown, countdownValue,
    bpm, metroOn, metroVol, metroSound, chordSound, chordVol,
    playChords, loopSelection, swingEnabled, accompanimentStyle, improvOn,
    bassOn, drumsOn, bassStyle, drumStyle, bassVol, drumVol, drumSwing, drumVar, fillEvery,
    setDrumStyle: _setDrumStyle,
    voiceLeadingData,
    scheduleSave, loadFromData,
    addStep, removeStep, updateStep, clearProgression,
    selectStep, reorderStep,
    transposeProgression, transposeOctave, autoAssignChords,
    toggle, play, stop, navigate, tapTempo,
    importFromText,
    PRESET_PROGRESSIONS,
  }
})
