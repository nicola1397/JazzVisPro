<template>
  <div id="view-real-book" class="view-panel active jd-view">
    <header class="jd-titlebar">
      <div class="jd-titlemark">
        <span class="jd-titlemark-eyebrow">JAZZ · DECK</span>
        <h1 class="jd-titlemark-name">{{ t('rb.title') }}</h1>
      </div>
    </header>

    <div class="importer-area jd-container" style="padding-top: 20px;">
      <p
        style="color:var(--jd-text-soft); font-size:0.85em; margin-bottom:20px; font-family:var(--jd-mono); letter-spacing:0.5px;">
        {{ t('rb.subtitle') }}</p>

      <!-- Search + Category filters -->
      <section class="jd-console" style="margin-bottom:25px; padding: 25px;">
        <div class="jd-grain" aria-hidden="true"></div>
        <div class="jd-section-label">
          <span>{{ t('rb.search') }}</span>
          <span class="jd-section-rule"></span>
        </div>

        <div style="display:flex; flex-direction:column; gap:15px; padding: 10px 0;">
          <input v-model="searchQuery" type="text" :placeholder="t('rb.search')" class="jd-bpm-input"
            style="width:100%; text-align: left; padding: 0 15px; font-size: 1em;">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button v-for="cat in CATEGORIES" :key="cat" class="rb-cat-btn" :class="{ active: activeCategory === cat }"
              @click="activeCategory = cat">{{ cat === IMPORTED ? t('rb.cat-imported') : cat }}</button>
          </div>
        </div>
      </section>

      <!-- Import from iReal Pro -->
      <section class="jd-console rb-import">
        <div class="jd-grain" aria-hidden="true"></div>
        <button class="rb-import-head" :aria-expanded="importOpen" @click="importOpen = !importOpen">
          <span>{{ t('rb.import') }}</span>
          <span aria-hidden="true">{{ importOpen ? '−' : '+' }}</span>
        </button>
        <div v-if="importOpen" class="rb-import-body">
          <p>{{ t('rb.import-help') }}</p>
          <textarea v-model="importText" rows="3" spellcheck="false" placeholder="irealb://…" :aria-label="t('rb.import-link')"></textarea>
          <div class="rb-actions">
            <button class="btn-add-step" :disabled="!importText.trim()" @click="importLink">{{ t('rb.import-btn') }}</button>
            <label class="jd-toolbtn rb-file">
              {{ t('rb.import-file') }}
              <input type="file" accept=".html,.htm,.txt,text/html,text/plain" @change="importFile">
            </label>
            <button v-if="importedSongs.length" class="jd-toolbtn" @click="removeAll">{{ fmt('rb.import-clear', importedSongs.length) }}</button>
          </div>
        </div>
      </section>

      <!-- Results list -->
      <div class="rb-list jd-steps">
        <div class="jd-section-label" style="margin-bottom: 15px;">
          <span>{{ t('rb.standards') }}</span>
          <span class="jd-section-rule"></span>
        </div>

        <div v-if="!filtered.length"
          style="color:var(--jd-muted); padding:40px; text-align:center; font-family: var(--jd-mono);">
          {{ t('rb.no-results') }}
        </div>
        <div v-for="s in shown" :key="songId(s)" class="rb-standard-card">
          <div class="rb-standard-info">
            <div class="rb-standard-title">{{ s.title }}</div>
            <div class="rb-standard-meta">
              {{ s.composer }} · {{ t('rb.key') }}: {{ s.key }} ·
              <span class="rb-style-tag">{{ s.styleName || s.style }}</span>
              <span v-if="s.source === 'ireal'" class="rb-style-tag">iReal</span>
            </div>
            <div class="rb-standard-chords">{{ s.chords }}</div>
          </div>
          <div class="rb-actions">
            <button class="jd-toolbtn rb-study-btn" :aria-expanded="openStudy === songId(s)" @click="openStudy = openStudy === songId(s) ? '' : songId(s)">
              {{ t('rb.study') }} · {{ doneCount(songId(s)) }}/{{ STUDY_STEPS.length }}
            </button>
            <button class="btn-add-step rb-load-btn" @click="loadStandard(s)">
              {{ t('rb.load-btn') }}
            </button>
            <button v-if="s.source === 'ireal'" class="jd-toolbtn" :aria-label="fmt('rb.remove', s.title)" :title="fmt('rb.remove', s.title)" @click="remove(s)">×</button>
          </div>
          <ol v-if="openStudy === songId(s)" class="rb-study">
            <li v-for="(step, i) in STUDY_STEPS" :key="step" class="rb-step" :class="{ done: stepsDone(songId(s))[step] }">
              <label class="rb-step-check">
                <input type="checkbox" :checked="!!stepsDone(songId(s))[step]" @change="setStepDone(songId(s), step, $event.target.checked)">
                <span class="rb-step-n">{{ i + 1 }}</span>
              </label>
              <div class="rb-step-text">
                <strong>{{ t(`rb.step-${step}`) }}</strong>
                <span>{{ t(`rb.step-${step}-desc`) }}</span>
              </div>
              <button class="jd-toolbtn" @click="goStep(s, step)">{{ t('rb.step-go') }}</button>
            </li>
          </ol>
        </div>
        <button v-if="shown.length < filtered.length" class="jd-toolbtn rb-more" @click="limit += PAGE">
          {{ fmt('rb.more', filtered.length - shown.length) }}
        </button>
      </div>

    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePlaybackStore } from '../stores/playback.js'
import { useI18n } from '../composables/useI18n.js'
import { toast, confirmDialog } from '../composables/useToast.js'
import { allSongs, importedSongs, songId, addSongs, removeSong, clearSongs } from '../utils/songbook.js'
import { FEELS } from '../utils/groove.js'
import { readIreal } from '../utils/ireal.js'
import { STUDY_STEPS, stepsDone, setStepDone } from '../utils/studyPath.js'

const router = useRouter()
const pb = usePlaybackStore()
const { t } = useI18n()

const fmt = (key, ...args) => args.reduce((s, v, i) => s.replace(`{${i}}`, v), t(key))
const IMPORTED = 'iReal'
const CATEGORIES = computed(() => ['All', 'Standard', 'Bebop', 'Blues', 'Latin', 'Modal', 'Ballad', ...(importedSongs.value.length ? [IMPORTED] : [])])

const openStudy = ref('')

function doneCount(id) {
  return STUDY_STEPS.filter(step => stepsDone(id)[step]).length
}

// Step 1 opens the Player; the others open Over the Changes on this tune.
function goStep(s, step) {
  if (step === 'listen') {
    setStepDone(songId(s), 'listen')
    return loadStandard(s)
  }
  router.push({ path: '/changes-trainer', query: { song: songId(s), mode: step } })
}

const searchQuery = ref('')
const activeCategory = ref('All')

const filtered = computed(() => {
  const q = searchQuery.value.toLowerCase()
  return allSongs.value.filter(s => {
    const cat = activeCategory.value
    const catOk = cat === 'All' || (cat === IMPORTED ? s.source === 'ireal' : s.style === cat)
    const searchOk = !q || s.title.toLowerCase().includes(q) || s.composer.toLowerCase().includes(q) || s.key.toLowerCase().includes(q)
    return catOk && searchOk
  })
})

// A playlist can hold more than a thousand tunes: the list grows on request
const PAGE = 50
const limit = ref(PAGE)
const shown = computed(() => filtered.value.slice(0, limit.value))
watch([searchQuery, activeCategory], () => { limit.value = PAGE })
watch(CATEGORIES, list => { if (!list.includes(activeCategory.value)) activeCategory.value = 'All' })

// ── iReal Pro ─────────────────────────────────────────────────────────────────
const importOpen = ref(false)
const importText = ref('')

function importSongs(text) {
  const { songs, failed } = readIreal(text)
  if (!songs.length) { toast(t('rb.import-none'), { type: 'error' }); return false }
  const { ok, added, updated } = addSongs(songs)
  if (!ok) { toast(t('rb.import-full'), { type: 'error', timeout: 8000 }); return false }
  toast(fmt('rb.import-done', added, updated) + (failed.length ? ' ' + fmt('rb.import-skipped', failed.length) : ''), { type: 'success', timeout: 7000 })
  searchQuery.value = ''
  activeCategory.value = IMPORTED
  return true
}
function importLink() {
  if (importSongs(importText.value)) importText.value = ''
}
async function importFile(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (file) importSongs(await file.text())
}
function remove(s) {
  removeSong(s.id)
  toast(fmt('rb.removed', s.title), { action: { label: t('cst.undo'), run: () => addSongs([s]) } })
}
async function removeAll() {
  if (await confirmDialog({ message: fmt('rb.import-clear-ask', importedSongs.value.length), confirmLabel: t('btn.delete-all'), cancelLabel: t('btn.cancel'), danger: true })) clearSongs()
}

function loadStandard(s) {
  pb.importFromText(s.chords, 'jazz', s.key)
  pb.bpm = s.bpm || 120
  // The band of this feel; a tune without one is left to the metronome
  const feel = s.feel || { Swing: 'swing', Bossa: 'bossa' }[s.playback]
  pb.bassOn = pb.drumsOn = !!feel
  pb.accompanimentStyle = feel === 'bossa' ? 'Bossa' : ['swing', 'ballad', 'shuffle'].includes(feel) ? 'Swing' : 'Standard'
  pb.metroOn = !feel
  if (feel) {
    pb.setDrumStyle(FEELS[feel].drums)
    pb.bassStyle = FEELS[feel].bass
  }

  router.push('/player')
}
</script>

<style scoped>
.rb-import { margin-bottom: 25px; padding: 0; }
.rb-import-head { position: relative; z-index: 1; width: 100%; display: flex; justify-content: space-between; padding: 14px 25px; background: none; border: 0; color: var(--jd-text); font-family: var(--jd-mono); font-size: 12px; letter-spacing: 1px; cursor: pointer; }
.rb-import-body { position: relative; z-index: 1; padding: 8px 25px 20px; display: flex; flex-direction: column; gap: 12px; }
.rb-import-body p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--jd-text-soft); }
.rb-import-body textarea { width: 100%; padding: 10px 12px; background: rgba(0, 0, 0, 0.35); border: 1px solid var(--jd-line-strong); border-radius: 8px; color: var(--jd-text); font-family: var(--jd-mono); font-size: 12px; resize: vertical; }
.rb-file { position: relative; overflow: hidden; cursor: pointer; }
.rb-file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.rb-file:focus-within { outline: 2px solid var(--jd-amber); outline-offset: 2px; }
.rb-more { align-self: center; margin-top: 10px; }
.rb-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.rb-study-btn { white-space: nowrap; }
.rb-study { flex-basis: 100%; list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.rb-step { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border: 1px solid #2a2620; border-radius: 10px; background: rgba(0, 0, 0, 0.2); }
.rb-step.done { border-color: rgba(46, 204, 113, 0.4); }
.rb-step-check { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.rb-step-check input { width: 16px; height: 16px; accent-color: var(--jd-green); }
.rb-step-n { font-family: var(--jd-mono); font-size: 11px; color: var(--jd-muted); }
.rb-step-text { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.rb-step-text strong { font-size: 13px; color: var(--jd-text); }
.rb-step-text span { font-size: 12px; color: var(--jd-text-soft); }
.rb-step.done .rb-step-text strong { color: var(--jd-green); }
</style>
