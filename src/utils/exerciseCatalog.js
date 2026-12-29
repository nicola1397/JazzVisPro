// Every exercise that records answers in the practice history: its id in the history,
// its menu label and its page. Used by the Progress and Today pages.
export const EXERCISES = [
  { id: 'lessons',            nav: 'nav.lessons',               route: '/lessons' },
  { id: 'note-finder',        nav: 'nav.note-finder',           route: '/note-finder' },
  { id: 'interval-learner',   nav: 'nav.interval-learner',      route: '/interval-learner' },
  { id: 'grade-learner',      nav: 'nav.grade-learner',         route: '/grade-learner' },
  { id: 'triads',             nav: 'nav.triad-trainer',         route: '/triad-trainer' },
  { id: 'sevenths',           nav: 'nav.seventh-trainer',       route: '/seventh-trainer' },
  { id: 'ear-chords',         nav: 'nav.ear-training',          route: '/ear-training' },
  { id: 'ear-intervals',      nav: 'nav.interval-ear-training', route: '/interval-ear-training' },
  { id: 'ear-progressions',   nav: 'nav.ear-progressions',      route: '/ear-progressions' },
  { id: 'ear-playback',       nav: 'nav.ear-playback',          route: '/ear-playback' },
  { id: 'changes',            nav: 'nav.changes-trainer',       route: '/changes-trainer' },
  { id: 'scale-tempo',        nav: 'nav.scale-tempo',           route: '/scale-tempo' },
  { id: 'functional-harmony', nav: 'nav.functional-harmony',    route: '/functional-harmony' },
  { id: 'quiz',               nav: 'nav.quiz',                  route: '/quiz' },
  { id: 'course',             nav: 'cr.title',                  route: '/percorso' },
]
