<template>
  <div id="view-ear-progressions" class="view-panel active jd-view">
    <header class="jd-titlebar">
      <div class="jd-titlemark">
        <span class="jd-titlemark-eyebrow">{{ t('label.eyebrow') }}</span>
        <h1 class="jd-titlemark-name">{{ t('epr.title') }}</h1>
      </div>
    </header>

    <section class="jd-console" :class="{ 'jd-playing': band.playing.value }">
      <div class="jd-grain" aria-hidden="true"></div>
      <div class="jd-master">
        <div class="ep-badge"><span class="ep-badge-val">{{ score }} / {{ total }}</span><span class="ep-badge-label">{{ t('label.score') }}</span></div>
        <div class="jd-transport">
          <button class="jd-tbtn jd-tbtn--play" :disabled="open" @click="ask" :aria-label="t('aria.play')">
            <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          </button>
          <button class="jd-tbtn jd-tbtn--replay" :disabled="!question" @click="listen" :aria-label="t('aria.replay')">
            <svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>
          </button>
          <button class="jd-tbtn" :disabled="!band.playing.value" @click="band.stop()" aria-label="Stop">
            <svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>
          </button>
        </div>
      </div>

      <div class="jd-rule" aria-hidden="true"></div>

      <div class="jd-question-box" aria-live="polite">
        <div class="ep-title">{{ question ? (answer ? L(right.name) : '?') : t('epr.ready') }}</div>
        <div class="ep-hint">{{ statusText }}</div>
        <template v-if="answer">
          <div class="ep-degrees">{{ degrees }} · {{ keyText(question.key) }}</div>
          <div class="ep-chart">
            <span v-for="(bar, b) in question.bars" :key="b" class="ep-bar" :class="{ now: playingBar === b }">
              <i v-for="(c, i) in bar.chords" :key="i">{{ c.symbol }}</i>
            </span>
          </div>
          <p class="ep-listen">{{ L(right.listen) }}</p>
        </template>
      </div>
    </section>

    <div class="jd-section-label"><span>{{ t('label.choices') }}</span><span class="jd-section-rule"></span></div>
    <div class="jd-choices-grid">
      <button v-for="id in EAR_LEVELS[level]" :key="id" class="jd-choice-btn"
        :class="{ correct: answer && id === question.id, wrong: answer === id && id !== question.id }"
        :disabled="!open" @click="choose(id)">{{ L(EAR_PROGRESSIONS[id].name) }}</button>
    </div>

    <div class="jd-section-label"><span>{{ t('et.difficulty') }}</span><span class="jd-section-rule"></span></div>
    <div class="jd-modes ep-levels">
      <label v-for="d in Object.keys(EAR_LEVELS)" :key="d" class="jd-mode" :class="{ on: level === d }">
        <input type="radio" :value="d" v-model="level" class="hidden-radio">
        <span class="jd-mode-dot" aria-hidden="true"></span>
        <span class="jd-mode-text">{{ t('et.' + d) }}</span>
      </label>
    </div>

    <div class="teoria-tip"><strong>{{ t('label.pro-tip') }}:</strong> {{ t('epr.tip') }}</div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useAppStore } from '../stores/app.js'
import { usePracticeStore } from '../stores/practice.js'
import { useBackingTrack } from '../composables/useBackingTrack.js'
import { useI18n } from '../composables/useI18n.js'
import { useWakeLock } from '../composables/useWakeLock.js'
import { readStorage, writeStorage } from '../composables/useLocalStorage.js'
import { EAR_LEVELS, EAR_PROGRESSIONS, progressionIn } from '../utils/earProgressions.js'
import { keyText } from '../utils/transpose.js'

const appStore = useAppStore()
const practice = usePracticeStore()
const band = useBackingTrack()
const { t } = useI18n()
useWakeLock(() => band.playing.value)
const L = x => x[appStore.lang] ?? x.it

const STORAGE_KEY = 'jazzVizEarProgressions'
const level = ref(readStorage(STORAGE_KEY, 'easy'))
if (!EAR_LEVELS[level.value]) level.value = 'easy'

const question = ref(null)       // { id, key, bars }
const answer = ref('')           // the choice made, '' while listening
const score = ref(0), total = ref(0)
const open = computed(() => !!question.value && !answer.value)
const right = computed(() => question.value && EAR_PROGRESSIONS[question.value.id])
const degrees = computed(() => (appStore.lang === 'en' && right.value.degreesEn) || right.value.degrees)
const playingBar = computed(() => (band.playing.value ? band.current.value?.bar : undefined))
const statusText = computed(() => {
  if (!question.value) return t('epr.how')
  if (!answer.value) return band.countIn.value ? String(band.countIn.value) : t('epr.listening')
  return t(answer.value === question.value.id ? 'et.correct' : 'epr.wrong')
})

function ask() {
  const id = practice.pickWeighted('ear-progressions', EAR_LEVELS[level.value])
  question.value = { id, ...progressionIn(id, Math.floor(Math.random() * 12)) }
  answer.value = ''
  listen()
}
function listen() {
  band.start({ bars: question.value.bars, bpm: right.value.bpm, loops: 1, feel: 'swing' })
}
function choose(id) {
  answer.value = id
  const ok = id === question.value.id
  total.value++
  if (ok) score.value++
  practice.record('ear-progressions', question.value.id, ok)
}

watch(level, v => {
  writeStorage(STORAGE_KEY, v)
  band.stop()
  question.value = null
  answer.value = ''
})
</script>

<style scoped>
.ep-badge { display: flex; flex-direction: column; align-items: center; background: rgba(255, 255, 255, 0.03); padding: 5px 15px; border-radius: 10px; border: 1px solid var(--jd-line); }
.ep-badge-val { font-weight: 800; font-size: 16px; }
.ep-badge-label { font-size: 9px; color: var(--jd-muted); text-transform: uppercase; letter-spacing: 1px; }
.jd-question-box { position: relative; z-index: 1; background: rgba(255, 214, 10, 0.05); border: 1px solid rgba(255, 214, 10, 0.15); border-radius: 16px; padding: 22px 16px; text-align: center; margin: 10px 0; }
.ep-title { font-size: clamp(20px, 5vw, 30px); font-weight: 900; color: var(--jd-amber); }
.ep-hint { font-size: 14px; color: var(--jd-text-soft); margin-top: 8px; min-height: 20px; }
.ep-degrees { font-family: var(--jd-mono); font-size: 13px; color: var(--jd-text); margin-top: 12px; }
.ep-chart { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 12px auto 0; max-width: 560px; }
.ep-bar { display: flex; justify-content: space-around; gap: 4px; padding: 8px 4px; border: 1px solid var(--jd-line); border-radius: 8px; font-size: 13px; font-weight: 700; }
.ep-bar.now { border-color: var(--jd-amber); }
.ep-bar i { font-style: normal; }
.ep-listen { margin: 14px auto 0; max-width: 560px; font-size: 14px; line-height: 1.5; color: var(--jd-text-soft); }
.jd-choices-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; padding: 0 20px 20px; }
.jd-choice-btn { height: auto; min-height: 48px; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1); color: var(--jd-text); padding: 10px; border-radius: 12px; font-weight: 700; cursor: pointer; white-space: normal; }
.jd-choice-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); }
.jd-choice-btn.correct { background: #1f8a4c; border-color: #2ecc71; color: #fff; opacity: 1; }
.jd-choice-btn.wrong { background: #b2352d; border-color: #e74c3c; color: #fff; opacity: 1; }
.ep-levels { padding: 0 20px 20px; }
@media (max-width: 480px) { .jd-choices-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 0 12px 16px; } .ep-bar { font-size: 11px; flex-direction: column; align-items: center; } }
</style>
