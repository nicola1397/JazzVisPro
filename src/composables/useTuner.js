import { ref } from 'vue'
import { NOTES } from '../utils/theory.js'
import PitchWorker from '../workers/pitch.worker.js?worker'

const RANGE = { minFreq: 50, maxFreq: 1600 }

export function useTuner() {
  const isActive    = ref(false)
  const error       = ref('')      // as in useGuitarInput: '', 'unsupported', 'denied', 'no-device', 'generic'
  const detectedNote = ref('')
  const detectedFreq = ref(0)
  const detectedCents = ref(0)
  const tuneColor   = ref('#555')

  let tunerStream   = null
  let tunerCtx      = null
  let analyser      = null
  let animFrame     = null
  let worker        = null
  let freqBuf       = []
  let lastDisplay   = 0
  let busy          = false        // one analysis at a time
  let session       = 0            // a start left behind by a stop gives the microphone back

  async function start() {
    const mine = ++session
    error.value = ''
    if (!navigator.mediaDevices?.getUserMedia) { error.value = 'unsupported'; return }
    try {
      // The raw signal: the browser's voice processing fades a held note and shifts its level
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      if (mine !== session) { stream.getTracks().forEach(t => t.stop()); return }
      tunerStream = stream
      tunerCtx  = new (window.AudioContext || window.webkitAudioContext)()
      analyser  = tunerCtx.createAnalyser()
      analyser.fftSize = tunerCtx.sampleRate > 96000 ? 16384 : tunerCtx.sampleRate > 48000 ? 8192 : 4096
      tunerCtx.createMediaStreamSource(tunerStream).connect(analyser)
      worker = new PitchWorker()
      worker.onmessage = ({ data: { freq } }) => { busy = false; _onFreq(freq > 0 ? freq : null) }
      busy = false
      isActive.value = true
      _detect()
    } catch (e) {
      if (mine !== session) return
      stop()
      error.value = ['NotAllowedError', 'SecurityError'].includes(e?.name) ? 'denied' : e?.name === 'NotFoundError' ? 'no-device' : 'generic'
    }
  }

  function stop() {
    session++
    isActive.value = false
    if (animFrame) cancelAnimationFrame(animFrame)
    if (tunerStream) tunerStream.getTracks().forEach(t => t.stop())
    if (tunerCtx) tunerCtx.close()
    if (worker) worker.terminate()
    worker = null; tunerStream = null; tunerCtx = null; analyser = null
    freqBuf = []
    detectedNote.value = '–'
    detectedFreq.value = 0
    detectedCents.value = 0
    tuneColor.value = '#555'
  }

  function _detect() {
    if (!isActive.value) return
    animFrame = requestAnimationFrame(_detect)
    if (busy) return
    const buf = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(buf)
    busy = true
    worker.postMessage({ buffer: buf, sampleRate: tunerCtx.sampleRate, ...RANGE }, [buf.buffer])
  }

  function _onFreq(freq) {
    if (freq) {
      freqBuf.push(freq)
      if (freqBuf.length > 6) freqBuf.shift()
    } else if (freqBuf.length > 0) {
      freqBuf.shift()
    }
    const now = performance.now()
    if (now - lastDisplay >= 80) {
      lastDisplay = now
      _updateDisplay(freqBuf.length >= 2 ? _median(freqBuf) : null)
    }
  }

  function _median(arr) {
    const s = [...arr].sort((a, b) => a - b)
    const m = Math.floor(s.length / 2)
    return s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2
  }

  function _freqToNote(freq) {
    const semitones = Math.round(12 * Math.log2(freq / 440))
    const noteIdx = ((semitones + 9) % 12 + 12) % 12
    const octave  = 4 + Math.floor((semitones + 9) / 12)
    const exactFreq = 440 * Math.pow(2, semitones / 12)
    const cents = 1200 * Math.log2(freq / exactFreq)
    return { noteName: NOTES[noteIdx], octave, cents: parseFloat(cents.toFixed(2)) }
  }

  function _updateDisplay(freq) {
    if (!freq) {
      detectedNote.value  = '–'
      detectedFreq.value  = 0
      detectedCents.value = 0
      tuneColor.value = '#555'
      return
    }
    const { noteName, octave, cents } = _freqToNote(freq)
    const inTune = Math.abs(cents) < 8
    const close  = Math.abs(cents) < 20
    tuneColor.value    = inTune ? '#2ecc71' : close ? '#f39c12' : '#e74c3c'
    detectedNote.value  = noteName + octave
    detectedFreq.value  = parseFloat(freq.toFixed(1))
    detectedCents.value = cents
  }

  return {
    isActive, error, detectedNote, detectedFreq, detectedCents, tuneColor, start, stop,
  }
}
