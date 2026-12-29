import { computed, shallowRef } from 'vue'
import { STANDARDS } from './standards.js'
import { readStorage } from '../composables/useLocalStorage.js'

// The tunes of the Real Book page: the ones of the app plus those the user imported from
// iReal Pro, kept in this browser (and in the backup). A tune of the app is known by its
// title, as the study paths already saved do; an imported one has its own id.
const STORAGE_KEY = 'jazzVizSongbook'
const imported = shallowRef(readStorage(STORAGE_KEY, []) || [])

export const songId = song => song.id || song.title
export const importedSongs = computed(() => imported.value)
export const allSongs = computed(() => [...STANDARDS, ...imported.value])
export const findSong = id => allSongs.value.find(s => songId(s) === id)

// false when the browser has no room left: nothing changes then
function save(list) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)) } catch { return false }
  imported.value = list
  return true
}

// A tune imported again replaces the one before. { ok, added, updated }
export function addSongs(songs) {
  const byId = new Map(imported.value.map(s => [s.id, s]))
  let added = 0
  for (const s of songs) { if (!byId.has(s.id)) added++; byId.set(s.id, s) }
  const list = [...byId.values()].sort((a, b) => a.title.localeCompare(b.title))
  return { ok: save(list), added, updated: songs.length - added }
}

export const removeSong = id => save(imported.value.filter(s => s.id !== id))
export const clearSongs = () => save([])
