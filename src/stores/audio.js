import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { pitchToFrequency } from '../utils/theory.js' // UPDATED IMPORT
import { loadTone } from '../audio/tone.js'

export const useAudioStore = defineStore('audio', () => {
  // Use plain variables for Tone objects to avoid Proxy issues
  let _chordSynth = null
  let _pianoSampler = null
  let _bassSynth = null
  let _drumBus = null, _clickBus = null, _noise = null
  const _live = new Set()          // drum and click hits scheduled or sounding
  let _isInitialized = false
  let _currentPreset = null

  const METRONOME_SAMPLES = {
    Beep:  { type:'osc', freqDown:1000, freqUp:800,  shape:'sine'     },
    Click: { type:'osc', freqDown:1500, freqUp:1200, shape:'square'   },
    Log:   { type:'osc', freqDown:600,  freqUp:450,  shape:'triangle' },
  }
  const CHORD_SOUNDS = {
    'Electric Piano':'epiano','Warm Pad':'pad','Bright Synth':'bright',
    'Strings':'strings','Jazz Organ':'organ','Brass Section':'brass','Grand Piano':'piano',
  }

  const isInitialized = ref(false)

  // Set once Tone.js has arrived (it loads in the background, see audio/tone.js)
  const toneReady = ref(typeof Tone !== 'undefined')

  async function init() {
    if (typeof Tone === 'undefined') {
      try { await loadTone() } catch { return }
    }
    // also when Tone.js arrived through the background preload, after this store was created
    toneReady.value = true
    if (_isInitialized) {
      if (Tone.context.state !== 'running') await Tone.context.resume()
      return
    }

    try {
      await Tone.start()
      
      const limiter    = new Tone.Limiter(-3).toDestination()
      const compressor = new Tone.Compressor({ threshold:-20, ratio:4, attack:0.003, release:0.25 }).connect(limiter)
      const reverb     = new Tone.Reverb({ decay:2.5, preDelay:0.1, wet:0.3 }).connect(compressor)
      const filter     = new Tone.Filter({ frequency:2000, type:'lowpass', rolloff:-12 }).connect(reverb)
      
      _chordSynth = new Tone.PolySynth(Tone.Synth, {
        maxPolyphony: 24,
        oscillator: { type:'triangle' },
        envelope: { attack:0.05, decay:0.3, sustain:0.6, release:1.0 },
        volume: -12,
      }).connect(filter)
      _chordSynth.filterNode = filter

      _bassSynth = new Tone.MonoSynth({
        oscillator: { type:'sine' },
        envelope: { attack:0.01, decay:0.3, sustain:0.4, release:0.2 },
        volume: -8
      }).connect(compressor)

      _drumBus = new Tone.Gain(1).connect(compressor)
      _clickBus = new Tone.Gain(1).toDestination()

      _pianoSampler = new Tone.Sampler({
        urls: { A1:'A1.mp3', A2:'A2.mp3', A3:'A3.mp3', C4:'C4.mp3', 'F#4':'Fs4.mp3', C5:'C5.mp3', A5:'A5.mp3' },
        baseUrl: `${import.meta.env.BASE_URL}audio/piano/`,       // Salamander Grand Piano, see LICENSE.txt there
      }).connect(compressor)

      _isInitialized = true
      isInitialized.value = true
    } catch (e) {
      console.warn('Audio setup failed:', e)
    }
  }

  function _setPreset(name) {
    if (!_chordSynth || _currentPreset === name) return
    const s = _chordSynth
    const f = s.filterNode
    try {
      if (name === 'Electric Piano') {
        s.set({ oscillator:{ type:'sine' }, envelope:{ attack:0.005, decay:0.3, sustain:0.4, release:1.2 } })
        if (f) f.frequency.rampTo(3000, 0.1)
      } else if (name === 'Strings') {
        s.set({ oscillator:{ type:'fatsawtooth', count:3, spread:20 }, envelope:{ attack:0.4, decay:0.5, sustain:0.8, release:2.0 } })
        if (f) f.frequency.rampTo(2500, 0.1)
      } else {
        s.set({ oscillator:{ type:'triangle' }, envelope:{ attack:0.05, decay:0.3, sustain:0.6, release:1.5 } })
        if (f) f.frequency.rampTo(2000, 0.1)
      }
      _currentPreset = name
    } catch(e) {}
  }

  function stopAll() {
    try { if (_chordSynth) _chordSynth.releaseAll() } catch {}
    try { if (_pianoSampler) _pianoSampler.releaseAll() } catch {}
    try { if (_bassSynth) _bassSynth.triggerRelease() } catch {}
    _live.forEach(s => { try { s.stop() } catch {} })
    _live.clear()
  }

  // `octave` places a bare pitch class (0-11), as playChord does; absolute MIDI notes are played as they are.
  async function playNoteImmediate(midiNote, duration, vol, soundName, octave = 4) {
    await init()
    if (midiNote < 12) midiNote += octave * 12
    if (!_isInitialized || !_chordSynth) return
    try {
      _setPreset(soundName)
      const db = vol <= 0 ? -100 : Math.min(0, 20 * Math.log10(vol * 2))
      if (isFinite(db)) {
        _chordSynth.volume.cancelScheduledValues(Tone.now())
        _chordSynth.volume.rampTo(db, 0.01)
      }
      const freq = pitchToFrequency(midiNote) // UPDATED
      if (isFinite(freq)) {
        const note = Tone.Frequency(freq).toNote()
        _chordSynth.triggerAttackRelease(note, duration, Tone.now() + 0.01)
      }
    } catch (e) { console.warn('playNoteImmediate error:', e) }
  }

  async function playChord(tones, rootMidiNote, time, duration, vol, soundName, octave = 4, velocity = 1) {
    await init()
    if (!_isInitialized) return
    // a chord scheduled ahead by the band must not cut what is still sounding
    if (!(time > Tone.now())) stopAll()
    if (!tones.length) return
    
    const startTime = (time && time > Tone.now()) ? time : Tone.now() + 0.01

    try {
      let synth = _chordSynth
      if (soundName === 'Grand Piano' && _pianoSampler?.loaded) synth = _pianoSampler
      else _setPreset(soundName)
      
      const db = vol <= 0 ? -100 : Math.min(0, 20 * Math.log10(vol * 2))
      if (isFinite(db)) {
        synth.volume.cancelScheduledValues(Tone.now())
        synth.volume.rampTo(db, 0.1)
      }
      
      const baseMidi = (rootMidiNote < 12) ? rootMidiNote + (octave * 12) : rootMidiNote
      const notes = tones.map(interval => {
        const absoluteNote = baseMidi + interval
        return Tone.Frequency(pitchToFrequency(absoluteNote)).toNote()
      })
      synth.triggerAttackRelease(notes, duration, startTime, velocity)
    } catch (e) { console.warn('playChord error:', e) }
  }

  // Notes scheduled at an exact audio time, without stopping what is already
  // sounding (playChord stops everything): used by the backing tracks.
  function playNotesAt(midis, time, duration, velocity = 0.5, soundName = 'Electric Piano') {
    if (!_isInitialized || !_chordSynth || !midis.length) return
    try {
      _setPreset(soundName)
      _chordSynth.volume.value = -12          // whatever level the last page left
      const startTime = (time && time > Tone.now()) ? time : Tone.now() + 0.01
      const notes = midis.map(m => Tone.Frequency(pitchToFrequency(m)).toNote())
      _chordSynth.triggerAttackRelease(notes, duration, startTime, velocity)
    } catch (e) { console.warn('playNotesAt error:', e) }
  }

  // ── Drums and clicks ────────────────────────────────────────────────────────
  // tone: [shape, from Hz, to Hz, decay s, level]; noise: [filter, Hz, decay s, level, attack s]
  const VOICES = {
    kick:  { tone: ['sine', 130, 48, 0.4, 0.95], noise: ['lowpass', 1200, 0.03, 0.3] },
    snare: { tone: ['triangle', 215, 175, 0.16, 0.4], noise: ['highpass', 1500, 0.24, 0.5] },
    stick: { tone: ['triangle', 1750, 1650, 0.06, 0.35], noise: ['bandpass', 2600, 0.04, 0.35] },
    hat:   { noise: ['highpass', 7500, 0.09, 0.6] },
    pedal: { noise: ['highpass', 5500, 0.13, 0.45] },
    ride:  { tone: ['sine', 3400, 3390, 0.3, 0.1], noise: ['highpass', 6000, 0.8, 0.35] },
    crash: { noise: ['highpass', 3000, 2.2, 0.45] },
    tom:   { tone: ['sine', 190, 125, 0.45, 0.8] },
    floor: { tone: ['sine', 125, 82, 0.55, 0.9] },
    brush: { noise: ['bandpass', 2800, 0.35, 1.4, 0.05] },
  }
  function noiseBuffer(ctx) {
    if (_noise && _noise.sampleRate === ctx.sampleRate) return _noise
    _noise = ctx.createBuffer(1, ctx.sampleRate * 2.5, ctx.sampleRate)
    const d = _noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return _noise
  }
  // One hit: its own nodes, so hits can overlap, be scheduled in any order and keep their own loudness.
  function shot(source, tail, t, attack, decay, level, bus = _drumBus) {
    const ctx = Tone.getContext().rawContext, g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(level, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
    tail.connect(g)
    Tone.connect(g, bus)
    source.start(t)
    source.stop(t + attack + decay + 0.02)
    _live.add(source)
    source.onended = () => { _live.delete(source); g.disconnect() }
  }
  function playDrum(voice, time, gain = 0.3) {
    const spec = VOICES[voice]
    if (!_drumBus || !spec || !(gain > 0)) return
    const ctx = Tone.getContext().rawContext, t = Math.max(time || 0, ctx.currentTime + 0.005)
    if (spec.tone) {
      const [shape, from, to, decay, level] = spec.tone
      const osc = ctx.createOscillator()
      osc.type = shape
      osc.frequency.setValueAtTime(from, t)
      osc.frequency.exponentialRampToValueAtTime(to, t + Math.min(0.08, decay))
      shot(osc, osc, t, 0.002, decay, level * gain)
    }
    if (spec.noise) {
      const [type, freq, decay, level, attack = 0.002] = spec.noise
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
      src.buffer = noiseBuffer(ctx); src.loop = true
      filter.type = type; filter.frequency.value = freq
      src.connect(filter)
      shot(src, filter, t, attack, decay, level * gain)
    }
  }

  function playClick(time, isDownbeat, vol, soundName, multiplier = 1.0) {
    const level = vol * multiplier * 0.3
    if (!_clickBus || !(level > 0)) return
    const sound = METRONOME_SAMPLES[soundName] || METRONOME_SAMPLES.Beep
    const ctx = Tone.getContext().rawContext, t = Math.max(time || 0, ctx.currentTime + 0.005)
    const osc = ctx.createOscillator()
    osc.type = sound.shape || 'sine'
    osc.frequency.setValueAtTime(isDownbeat ? sound.freqDown : sound.freqUp, t)
    shot(osc, osc, t, 0.001, 0.06, level, _clickBus)
  }

  function playBass(midiNote, time, dur, vol = 0.5) { // UPDATED PARAMS
    if (!_bassSynth) return
    const now = Tone.now()
    const startTime = (time && time > now) ? time : now + 0.01
    try {
      // If midiNote is just a pitch class (0-11), shift it to an audible bass octave
      const absoluteNote = midiNote < 12 ? midiNote + 36 : midiNote
      const freq = pitchToFrequency(absoluteNote)
      _bassSynth.triggerAttackRelease(freq, dur, startTime, vol)
    } catch(e) {}
  }

  async function playRef(freq) {
    await init()
    try {
      const osc = new Tone.Oscillator(freq, "sine").toDestination()
      osc.volume.value = -12
      osc.start().stop("+2.5")
    } catch {}
  }

  // Depends on toneReady, so it updates once Tone.js is there (a plain check would stay null)
  const context = computed(() => toneReady.value && typeof Tone !== 'undefined' ? Tone.context : null)

  return {
    isInitialized, METRONOME_SAMPLES, CHORD_SOUNDS, context,
    init, stopAll, playNoteImmediate, playChord, playNotesAt, playClick, playRef,
    playBass, playDrum
  }
})
