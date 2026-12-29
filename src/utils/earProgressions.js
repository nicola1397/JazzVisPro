// Progressions to recognise by ear, written in C (major or minor) and played in any key.
//   degrees  the answer, by degrees     listen  what gives it away
// Within a level no two progressions sound the same: each has one right answer.
import { parseForm } from './standards.js'
import { chordMover, keyAt } from './transpose.js'

export const EAR_PROGRESSIONS = {
  'two-five-one': {
    key: 'major', bpm: 120, chart: '| Dm7 | G7 | Cmaj7 | % |', degrees: 'ii – V – I',
    name: { it: 'II-V-I maggiore', en: 'Major ii-V-I' },
    listen: { it: 'Il basso sale di quarta a ogni accordo e l\'arrivo è chiaro e riposato.', en: 'The bass climbs a fourth at every chord and the arrival is bright and at rest.' },
  },
  'minor-two-five-one': {
    key: 'minor', bpm: 120, chart: '| Dm7b5 | G7b9 | Cm6 | % |', degrees: 'iiø – V7b9 – i',
    name: { it: 'II-V-I minore', en: 'Minor ii-V-i' },
    listen: { it: 'Lo stesso basso del II-V-I, ma il primo accordo è scuro e l\'arrivo è minore.', en: 'The same bass as a ii-V-I, but the first chord is dark and the arrival is minor.' },
  },
  'plagal': {
    key: 'major', bpm: 120, chart: '| Cmaj7 | Fmaj7 | Cmaj7 | % |', degrees: 'I – IV – I',
    name: { it: 'I-IV-I (plagale)', en: 'I-IV-I (plagal)' },
    listen: { it: 'Parte da casa, si apre e torna: nessun accordo teso nel mezzo.', en: 'It leaves home, opens up and comes back: no tense chord in between.' },
  },
  'turnaround': {
    key: 'major', bpm: 130, chart: '| Cmaj7 | Am7 | Dm7 | G7 |', degrees: 'I – vi – ii – V',
    name: { it: 'Turnaround I-vi-ii-V', en: 'Turnaround I-vi-ii-V' },
    listen: { it: 'Parte dal riposo, scende subito su un minore e gira fino a voler ricominciare.', en: 'It starts at rest, drops to a minor chord at once and turns until it wants to start again.' },
  },
  'secondary-dominant': {
    key: 'major', bpm: 130, chart: '| Cmaj7 | A7 | Dm7 | G7 |', degrees: 'I – V7/ii – ii – V',
    name: { it: 'I-VI7-ii-V', en: 'I-VI7-ii-V' },
    listen: { it: 'Come il turnaround, ma il secondo accordo è teso: contiene una nota fuori dalla tonalità che spinge sul terzo.', en: 'Like the turnaround, but the second chord is tense: it holds a note from outside the key that pushes into the third chord.' },
  },
  'backdoor': {
    key: 'major', bpm: 110, chart: '| Fm7 | Bb7 | Cmaj7 | % |', degrees: 'iv – bVII7 – I',
    name: { it: 'Backdoor iv-bVII7-I', en: 'Backdoor iv-bVII7-I' },
    listen: { it: 'Sembra un II-V, ma il basso arriva a casa salendo di un tono: morbido e malinconico.', en: 'It sounds like a ii-V, but the bass comes home a whole step up: soft and wistful.' },
  },
  'tritone-sub': {
    key: 'major', bpm: 110, chart: '| Dm7 | Db7 | Cmaj7 | % |', degrees: 'ii – bII7 – I',
    name: { it: 'Sostituzione di tritono', en: 'Tritone substitution' },
    listen: { it: 'Il basso scende di semitono in semitono fino alla tonica.', en: 'The bass slides down by semitones to the tonic.' },
  },
  'dominant-chain': {
    key: 'major', bpm: 130, chart: '| E7 | A7 | D7 | G7 | Cmaj7 | % |', degrees: 'III7 – VI7 – II7 – V7 – I',
    name: { it: 'Catena di dominanti', en: 'Dominant chain' },
    listen: { it: 'Quattro accordi tesi di fila, ognuno cade sul successivo; il riposo arriva solo alla fine.', en: 'Four tense chords in a row, each falling onto the next; rest comes only at the end.' },
  },
  'andalusian': {
    key: 'minor', bpm: 120, chart: '| Cm7 | Bb7 | Abmaj7 | G7 |', degrees: 'i – bVII7 – bVI – V7',
    name: { it: 'Discesa minore i-bVII-bVI-V', en: 'Minor descent i-bVII-bVI-V' },
    listen: { it: 'Parte minore e il basso scende la scala, un gradino per accordo.', en: 'It starts minor and the bass walks down the scale, one step per chord.' },
  },
  'passing-dim': {
    key: 'major', bpm: 120, chart: '| Cmaj7 | C#dim7 | Dm7 | G7 |', degrees: 'I – #i°7 – ii – V',
    name: { it: 'Diminuito di passaggio', en: 'Passing diminished' },
    listen: { it: 'I primi tre accordi hanno il basso che sale di semitono; quello in mezzo è il più instabile.', en: 'Over the first three chords the bass rises by semitones; the middle one is the most unstable.' },
  },
  'jazz-blues': {
    key: 'major', bpm: 170, chart: '| C7 | F7 | C7 | Gm7 C7 | F7 | F#dim7 | C7 | Em7b5 A7 | Dm7 | G7 | C7 A7 | Dm7 G7 |', degrees: 'I7 – IV7 – I7 … ii – V – I7',
    name: { it: 'Blues jazz (12 battute)', en: 'Jazz blues (12 bars)' },
    listen: { it: 'Anche l\'accordo di casa è una settima. Alla quinta battuta si va sul IV; il II-V arriva alla nona.', en: 'Even the home chord is a dominant. Bar five goes to the IV; the ii-V comes at bar nine.' },
  },
  'minor-blues': {
    key: 'minor', bpm: 150, chart: '| Cm7 | Fm7 | Cm7 | % | Fm7 | % | Cm7 | % | Ab7 | G7alt | Cm7 | G7alt |', degrees: 'i – iv – i … bVI7 – V7 – i',
    name: { it: 'Blues minore (12 battute)', en: 'Minor blues (12 bars)' },
    listen: { it: 'Tutto minore. Alla nona battuta due accordi tesi scendono di semitono verso casa.', en: 'All minor. At bar nine two tense chords a semitone apart lead home.' },
  },
  'rhythm-changes': {
    key: 'major', bpm: 180, chart: '| Cmaj7 Am7 | Dm7 G7 | Em7 A7 | Dm7 G7 | Gm7 C7 | Fmaj7 Bb7 | Em7 A7 | Dm7 G7 |', degrees: 'I – vi – ii – V …',
    name: { it: 'Rhythm changes (sezione A)', en: 'Rhythm changes (A section)' },
    listen: { it: 'Due accordi per battuta, veloci: turnaround su turnaround, con una visita al IV alla sesta battuta.', en: 'Two chords per bar, fast: turnaround after turnaround, with a visit to the IV in bar six.' },
  },
  'modal': {
    key: 'minor', bpm: 140, chart: '| Cm7 | % | % | % | Dbm7 | % | % | % |', degrees: 'i (dorico) – un semitono sopra',
    name: { it: 'Modale (come "So What")', en: 'Modal (like "So What")' },
    listen: { it: 'Un solo accordo fermo per quattro battute, poi lo stesso accordo mezzo tono sopra.', en: 'One chord held for four bars, then the same chord a semitone higher.' },
    degreesEn: 'i (dorian) – up a semitone',
  },
  'coltrane': {
    key: 'major', bpm: 130, chart: '| Cmaj7 Eb7 | Abmaj7 B7 | Emaj7 G7 | Cmaj7 |', degrees: 'I – bVI – III – I',
    name: { it: 'Ciclo di Coltrane', en: 'Coltrane changes' },
    listen: { it: 'Tre tonalità lontane una terza maggiore: a ogni battuta sembra di arrivare in una casa nuova.', en: 'Three keys a major third apart: every bar seems to arrive at a new home.' },
  },
}

export const EAR_LEVELS = {
  easy:   ['two-five-one', 'minor-two-five-one', 'plagal', 'turnaround'],
  medium: ['two-five-one', 'minor-two-five-one', 'turnaround', 'secondary-dominant', 'backdoor', 'tritone-sub', 'dominant-chain', 'andalusian'],
  hard:   ['jazz-blues', 'minor-blues', 'rhythm-changes', 'modal', 'coltrane', 'passing-dim', 'backdoor', 'tritone-sub'],
}

// The progression in the key on `pc`: { key, bars } with bars as utils/standards.js reads them
export function progressionIn(id, pc) {
  const p = EAR_PROGRESSIONS[id]
  const key = keyAt(pc, p.key)
  const move = chordMover(keyAt(0, p.key), key)
  return { key, bars: parseForm(p.chart).map(b => ({ ...b, chords: b.chords.map(c => ({ ...c, symbol: move(c.symbol) })) })) }
}
