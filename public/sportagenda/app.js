'use strict'

// ---------- Opslag ----------

const KEY = 'sportagenda.v1' // oude naam bewust behouden: hier staan de gegevens
const APP_VERSION = '62' // ophogen bij elke release, samen met CACHE in sw.js

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)

function defaultState() {
  const ex = (name, sets, reps, weight = '', unit = 'reps') => ({ id: uid(), name, sets, reps, weight, unit })
  return {
    version: 1,
    types: [
      { id: 'gym', name: 'Gym', emoji: '🏋️' },
      { id: 'klimmen', name: 'Klimmen', emoji: '🧗' },
      { id: 'boulderen', name: 'Boulderen', emoji: '🪨' },
      { id: 'wandelen', name: 'Wandelen', emoji: '🥾' },
      { id: 'hardlopen', name: 'Hardlopen', emoji: '🏃' },
      { id: 'fietsen', name: 'Fietsen', emoji: '🚴' },
      { id: 'zwemmen', name: 'Zwemmen', emoji: '🏊' },
      { id: 'yoga', name: 'Yoga / mobiliteit', emoji: '🧘' },
      { id: 'mediteren', name: 'Mediteren', emoji: '🪷' },
    ],
    templates: [
      {
        id: uid(),
        name: 'Push (borst, schouders, triceps)',
        exercises: [
          ex('Bankdrukken', 3, '8'),
          ex('Schouderdrukken dumbbells', 3, '10'),
          ex('Schuin bankdrukken dumbbells', 3, '10'),
          ex('Lateral raises', 3, '12'),
          ex('Triceps pushdown', 3, '12'),
        ],
      },
      {
        id: uid(),
        name: 'Pull (rug, biceps, grip)',
        exercises: [
          ex('Optrekken / lat pulldown', 3, '8'),
          ex('Kabelroeien', 3, '10'),
          ex('Face pulls', 3, '15'),
          ex('Biceps curls', 3, '12'),
          ex('Hangen aan stang', 3, '30', '', 'sec'),
        ],
      },
      {
        id: uid(),
        name: 'Benen & core',
        exercises: [
          ex('Squat', 3, '8'),
          ex('Roemeense deadlift', 3, '10'),
          ex('Lunges', 3, '10 p/been'),
          ex('Kuitheffen', 3, '15'),
          ex('Plank', 3, '45', '', 'sec'),
        ],
      },
    ],
    sessions: [],
    series: [],
    plans: [],
    blocks: [],
    body: { weights: {}, period: [] },
  }
}

function isValidState(s) {
  return (
    s &&
    typeof s === 'object' &&
    Array.isArray(s.types) &&
    Array.isArray(s.templates) &&
    Array.isArray(s.sessions)
  )
}

// Oudere gegevens: "30 s" als herhalingen -> eenheid seconden.
function normalize(s) {
  s.series ||= []
  s.plans ||= []
  s.blocks ||= []
  // Mediteren is later bijgekomen: één keer toevoegen, ook bij bestaande gegevens.
  s.settings ||= {}
  if (!s.settings.medAdded) {
    if (!s.types.some((t) => t.id === 'mediteren')) s.types.push({ id: 'mediteren', name: 'Mediteren', emoji: '🪷' })
    s.settings.medAdded = true
  }
  s.body ||= {}
  s.body.weights ||= {}
  s.body.period ||= []
  const secMatch = (v) => /^\s*(\d+)\s*s(ec)?\s*$/i.exec(v ?? '')
  for (const t of s.templates) {
    for (const e of t.exercises) {
      if (e.unit) continue
      const m = secMatch(e.reps)
      e.unit = m ? 'sec' : 'reps'
      if (m) e.reps = m[1]
    }
  }
  for (const x of s.sessions) {
    for (const e of x.log?.exercises || []) {
      if (e.unit) continue
      const m = secMatch(e.target?.reps)
      e.unit = m ? 'sec' : 'reps'
      if (m) e.target.reps = m[1]
    }
  }
  return s
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (isValidState(parsed)) return normalize(parsed)
    }
  } catch {
    // Corrupte of ontoegankelijke opslag: begin met de standaardgegevens.
  }
  return defaultState()
}

let state = load()

function save({ stil = false } = {}) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    // Ingelogd: het account-onderdeel synchroniseert even later (account/account.js).
    if (!stil) dispatchEvent(new Event('tarapp:opgeslagen'))
  } catch {
    alert('Opslaan is mislukt (opslag vol of geblokkeerd). Maak een back-up via "Meer".')
  }
}

// ---------- Datums ----------

const DAYS = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag']
const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

const pad = (n) => String(n).padStart(2, '0')
// Lokale datum als YYYY-MM-DD (niet toISOString: dat is UTC en verschuift rond middernacht).
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromKey = (k) => {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (d, n) => {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}
const startOfWeek = (d) => {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7))
  return r
}
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return Math.ceil(((t - yearStart) / 86400000 + 1) / 7)
}
const shortDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`
const todayKey = () => toKey(new Date())

// ---------- Hulpjes ----------

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

const typeById = (id) => state.types.find((t) => t.id === id) || { id, name: 'Onbekend', emoji: '❔' }
// Eigen icoon van de activiteit (icons.js), in de kleur van die activiteit.
// Zelf toegevoegde activiteiten houden hun emoji.
// Onder Meer kun je in plaats daarvan emoji kiezen (settings.emoji).
const emojiGekozen = () => !!state.settings?.emoji
const typeIcon = (t, cls = '') =>
  TYPE_ICONS.includes(t.id) && !emojiGekozen()
    ? `<span class="tico t-${t.id} ${cls}">${svgIcon(t.id)}</span>`
    : `<span class="tico emo ${cls}">${esc(t.emoji || '⭐')}</span>`
// Overige plaatjes met een emoji als tegenhanger (tabbalk, totalen, welkomstscherm).
const ICON_EMOJI = {
  agenda: '📅', overzicht: '📊', schemas: '🏋️', meer: '⚙️', gym: '🏋️', slot: '🔒',
  hardlopen: '🏃', klimmen: '⛰️', vink: '✅', herhaal: '🔁', horloge: '⌚',
  druppel: '🩸', weegschaal: '⚖️', voeding: '🍎', coach: '📋',
}
// Kleine gekleurde icoontjes in kopjes, knoppen en labels (eerst emoji). Met "Emoji in plaats van icoontjes" weer emoji.
const UI_EMOJI = {
  schemas: '📋', hardlopen: '🏃', doos: '📥', link: '🔗', bubbel: '💬', wedstrijd: '🏁', timer: '⏱️', boek: '📚', agenda: '📅',
  herhaal: '🔁', horloge: '⌚', kracht: '💪', prullenbak: '🗑️', letop: '⚠️', been: '🦵', 'stip-geel': '🟡', 'stip-rood': '🔴', 'stip-groen': '🟢',
  krant: '📰', zon: '☀️', maan: '💤', vraag: '❓', werk: '🚛', plus: '➕', min: '➖', kruis: '❌', potlood: '✏️', pin: '📌', overslaan: '⏭️', vink: '✅', fietsen: '🚴', voeding: '🍽️',
}
const uico = (name) =>
  emojiGekozen() && UI_EMOJI[name] ? `${UI_EMOJI[name]} ` : `<span class="ui-ico ui-${name}">${svgIcon(name.startsWith('stip') ? 'stip' : name)}</span>`
const iconOrEmoji = (name, cls = '') =>
  emojiGekozen() && ICON_EMOJI[name] ? `<span class="emo-ico ${cls}">${ICON_EMOJI[name]}</span>` : svgIcon(name, cls)
function renderTabIcons() {
  document.querySelectorAll('[data-icon]').forEach((el) => (el.innerHTML = iconOrEmoji(el.dataset.icon)))
}
const CHECK_ICON = svgIcon('vink')
const templateById = (id) => state.templates.find((t) => t.id === id)
// Bij hardlopen houden we scheenpijn bij (0 = geen, 10 = ergst denkbaar).
const tracksShin = (typeId) => typeId === 'hardlopen'
const isRunType = tracksShin
// Plek van de pijnscore: standaard de scheen; een geladen trainingsblok kan een
// andere plek noemen ("Kniepijn ≤2/10" -> knie).
const painSpot = (s) => (s?.blockId && state.blocks.find((b) => b.id === s.blockId)?.painSpot) || 'scheen'
// Pijnplekken als lijst: het blok (of coachplan) van de training, anders die van het profiel.
// Oude blokken met één plek (painSpot) blijven werken; voor Tara is dit altijd ['scheen'] of die ene plek.
const painSpots = (s) => {
  const b = s?.blockId && state.blocks.find((x) => x.id === s.blockId)
  if (Array.isArray(b?.pijnplekken) && b.pijnplekken.length) return b.pijnplekken
  if (b?.painSpot) return [b.painSpot]
  const plan = coachAan() && state.blocks.find((x) => x.bron === 'coach' && Array.isArray(x.pijnplekken) && x.pijnplekken.length)
  return plan ? plan.pijnplekken : profielCfg().pijnplekken || ['scheen']
}
const painLabel = (s) => {
  const spots = painSpots(s)
  if (spots.length > 1) return 'Pijn'
  const p = spots[0] || painSpot(s)
  return `${p.charAt(0).toUpperCase()}${p.slice(1)}pijn`
}
const shinClass = (v) => (v <= 2 ? 'low' : v <= 5 ? 'mid' : 'high')

function fmtMinutes(min) {
  if (!min) return '0 min'
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h}u${m ? ' ' + pad(m) : ''}` : `${m} min`
}

function sessionsBetween(fromK, toK) {
  return state.sessions.filter((s) => s.date >= fromK && s.date <= toK)
}

function sortSessions(list) {
  return list.slice().sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
}

// ---------- Profiel (Oscar / Tara) ----------
// De lijst en wat er per profiel anders is, staan in profielen.js. Zonder profiel (of als dat script
// ontbreekt) is alles zoals Tarapp altijd was: dat is Tara.
const PROF = globalThis.TarappProfielen
const appProfiel = () => (PROF?.geldig(state.settings?.profiel) ? state.settings.profiel : null)
const profielCfg = () => PROF?.PROFIELEN[appProfiel() || 'tara'] || {}
const profielNaam = () => profielCfg().naam || 'Tara'

// Eenmalig: de persoon uit Voeding ("voeding.instellingen") wordt het startprofiel, zodat niemand het
// opnieuw hoeft te kiezen. Eerst een back-up (coach.backup.profiel); de oude sleutel blijft gewoon staan.
function migreerProfiel() {
  if (!PROF || appProfiel()) return
  let raw = null
  try {
    raw = localStorage.getItem('voeding.instellingen')
    const { profiel, nieuw } = PROF.migreerProfiel(state.settings, raw)
    if (!nieuw) return
    if (!localStorage.getItem('coach.backup.profiel')) {
      localStorage.setItem('coach.backup.profiel', JSON.stringify({ gemaakt: new Date().toISOString(), settings: state.settings || null, voedingInstellingen: raw }))
    }
    state.settings ||= {}
    state.settings.profiel = profiel
    save()
  } catch {
    // Geen opslag (of geen back-up mogelijk): dan niet migreren; Tarapp vraagt het profiel gewoon.
  }
}

function zetProfiel(p) {
  if (!PROF?.geldig(p)) return
  state.settings ||= {}
  state.settings.profiel = p
  save()
  meldingenOpnieuw()
}

// Coachkoppeling en ochtend-check-in: per apparaat aan of uit (coach.aan / coach.checkin),
// zolang je niets kiest volgen ze het profiel (Oscar aan, Tara uit).
const coachVlag = (k, standaard) => {
  try {
    const v = localStorage.getItem(k)
    return v === null ? standaard : v === '1'
  } catch {
    return standaard
  }
}
const coachAan = () => coachVlag('coach.aan', !!profielCfg().coach)
const checkinAan = () => coachVlag('coach.checkin', !!profielCfg().checkin)
// Gewicht-herinnering: per profiel (Tara wel; Oscar niet, zijn gewicht komt via HealthBridge).
const gewichtMeldingAan = () => profielCfg().gewichtMelding !== false

function renderProfielKeuze() {
  return `
    <div class="welcome-screen profiel-keuze">
      <img class="welcome-logo" src="icons/icon-192.png" alt="" />
      <h1>Hoi! 👋</h1>
      <p class="tagline">Wie gebruikt Tarapp op dit apparaat?</p>
      <div class="profiel-knoppen">
        ${(PROF?.LIJST || []).map((p) => `<button type="button" class="btn primary block" data-action="kies-profiel" data-profiel="${p}">${esc(PROF.PROFIELEN[p].naam)}</button>`).join('')}
      </div>
      <p class="muted">Tarapp past zich daarop aan. Wijzigen kan later onder Meer → Profiel.</p>
    </div>`
}

// Hartslagzones: uit het coachplan, zelf ingesteld, of de standaard van het profiel.
function profielZones() {
  const plan = coachAan() && state.blocks.find((b) => b.bron === 'coach' && b.zones)
  if (plan) return { zones: plan.zones, bron: 'uit het coachplan' }
  if (state.settings?.zones) return { zones: state.settings.zones, bron: 'zelf ingesteld' }
  if (profielCfg().zones) return { zones: profielCfg().zones, bron: `standaard voor ${profielNaam()}` }
  return { zones: null, bron: '' }
}

function renderProfielCard() {
  const cur = appProfiel()
  const { zones, bron } = profielZones()
  const max = (k) => (zones?.[k] ? zones[k][1] : '')
  return `
    <section class="card">
      <h2>Wie gebruikt Tarapp?</h2>
      <div class="segmented" role="radiogroup" aria-label="Profiel">
        ${(PROF?.LIJST || []).map((p) => `<button type="button" class="${cur === p ? 'on' : ''}" role="radio" aria-checked="${cur === p}" data-action="kies-profiel" data-profiel="${p}">${esc(PROF.PROFIELEN[p].naam)}</button>`).join('')}
      </div>
      <p class="muted">Tarapp past zich aan: je welkom en complimentjes, de pijnvraag na een training (${esc(painSpots(null).join(', '))}), de ochtend-check-in en de coachkoppeling. Ben je ingelogd, dan gaat je profiel mee naar je andere apparaten.</p>
    </section>
    <section class="card">
      <h2>Hartslagzones</h2>
      <p>${zones ? esc(PROF.zonesTekst(zones)) : 'Nog geen zones ingesteld.'}</p>
      ${bron ? `<p class="muted">${esc(bron)}</p>` : ''}
      <form id="zones-form" class="zones-form">
        ${['Z1', 'Z2', 'Z3', 'Z4'].map((k) => `<label class="field">${k} tot en met<input name="${k}" inputmode="numeric" pattern="[0-9]*" value="${max(k)}" placeholder="slagen" /></label>`).join('')}
        <div class="actions">
          ${state.settings?.zones ? '<button type="button" class="btn" data-action="zones-wis">Standaard</button>' : ''}
          <button type="submit" class="btn primary">Zones bewaren</button>
        </div>
      </form>
      <p class="muted">Z5 begint vanzelf boven Z4. Zet de coach zones in je plan, dan gaan die voor.</p>
    </section>`
}

function bewaarZones(form) {
  const fd = new FormData(form)
  const b = ['Z1', 'Z2', 'Z3', 'Z4'].map((k) => Number(String(fd.get(k) || '').trim()))
  if (b.some((x) => !Number.isInteger(x) || x < 60 || x > 230) || b.some((x, i) => i && x <= b[i - 1])) {
    alert('Vul vier oplopende hartslagen in (tussen 60 en 230), bijvoorbeeld 125, 156, 172 en 187.')
    return
  }
  state.settings ||= {}
  state.settings.zones = { Z1: [0, b[0]], Z2: [b[0] + 1, b[1]], Z3: [b[1] + 1, b[2]], Z4: [b[2] + 1, b[3]], Z5: [b[3] + 1, 220] }
  save()
  render()
  showToast('Hartslagzones bewaard 💓')
}

// ---------- UI-state ----------

const ui = {
  tab: 'week',
  weekStart: startOfWeek(new Date()),
  persisted: null, // null = onbekend / niet ondersteund
  active: null, // id van de training die nu open staat in de workout-weergave
  restEnd: null, // tijdstip (ms) waarop de lopende rusttimer afloopt
  hold: null, // lopende aftelklok voor een set op tijd: { ex, set, target, startAt, name }
  calMode: 'week', // 'week' | 'maand'
  run: null, // id van de looptraining die nu in de intervaltimer staat
  scrollFrom: -2, // doorlopende agenda: weken t.o.v. deze week
  scrollTo: 10,
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  morePage: null, // open pagina onder Meer ('thema', 'horloge', ...) of null voor het overzicht
}

const view = document.getElementById('view')
const title = document.getElementById('title')
const fab = document.getElementById('fab')
const sheet = document.getElementById('sheet')
const topActions = document.getElementById('top-actions')

// Topbalk-knoppen (Week/Maand) vallen buiten #view en hebben een eigen klik-afhandeling.
topActions.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]')
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el)
})

const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches

function renderWelcome() {
  const install = isStandalone()
    ? ''
    : `<div class="welcome-install">📲 Tip: tik in Safari op het deel-icoon en kies <strong>Zet op beginscherm</strong>. Dan werkt Tarapp als echte app, ook offline.</div>`
  return `
    <div class="welcome-screen">
      <img class="welcome-logo" src="icons/icon-192.png" alt="" />
      <h1>${esc(profielCfg().welkom || 'Hoi Tara! 💛')}</h1>
      <p class="tagline">Welkom in Tarapp, jouw eigen sportagenda.<br />${esc(dailyCompliment())}</p>
      <ul class="welcome-list">
        <li><span>${iconOrEmoji('agenda')}</span><div><strong>Agenda</strong>Plan gym, klimmen, wandelen en meer, per week of per maand.</div></li>
        <li><span>${iconOrEmoji('gym')}</span><div><strong>Gymtraining</strong>Log kg en herhalingen per set, met supersets, rusttimer en aftelklok.</div></li>
        <li><span>${iconOrEmoji('overzicht')}</span><div><strong>Overzicht</strong>Je weken op rij, minuten per activiteit en scheenpijn na het hardlopen.</div></li>
        <li><span>${iconOrEmoji('slot')}</span><div><strong>Alleen op jouw telefoon</strong>Geen account nodig. Alles blijft op je telefoon, tenzij je zelf je horloge koppelt. Maak af en toe een back-up via Meer.</div></li>
      </ul>
      ${install}
      <button class="btn primary block" data-action="welcome-done">Aan de slag</button>
    </div>`
}

function render() {
  if (state.series.length) {
    const horizon = [
      toKey(addDays(new Date(), 84)),
      toKey(addDays(ui.weekStart, 6)),
      toKey(addDays(ui.month, 41)),
      toKey(addDays(startOfWeek(new Date()), 7 * ui.scrollTo + 6)),
    ]
      .sort()
      .pop()
    ensureRecurring(horizon)
  }
  // Helemaal privé: eerst inloggen. De controle gebeurt op het apparaat (geldige sessie),
  // dus na één keer inloggen opent Tarapp ook zonder internet.
  if (!accountIngelogd()) {
    document.body.classList.add('welcome', 'gate')
    if (!document.getElementById('account-gate')) {
      view.innerHTML = '<div id="account-gate" class="welcome-screen login-screen"></div>'
      mountGate()
    }
    return
  }
  document.body.classList.remove('gate')
  migreerProfiel()
  if (PROF && !appProfiel()) {
    document.body.classList.add('welcome')
    view.innerHTML = renderProfielKeuze()
    return
  }
  const welcome = !state.settings?.welcomed
  document.body.classList.toggle('welcome', welcome)
  if (welcome) {
    view.innerHTML = renderWelcome()
    return
  }
  const running = runSession()
  if (ui.run && !running) ui.run = null
  const active = !running && ui.active && state.sessions.find((s) => s.id === ui.active)
  document.body.classList.toggle('in-workout', !!(active || running))
  document.body.classList.toggle('in-run', !!running)
  if (running) {
    topActions.innerHTML = ''
    view.innerHTML = renderRunPlayer(running)
    // De timer vult de hele hoogte onder de bovenbalk.
    view.style.setProperty('--rp-height', `${window.innerHeight - topbarBottom()}px`)
    return
  }
  if (active) {
    topActions.innerHTML = ''
    view.innerHTML = renderWorkout(active)
    renderHoldBar()
    return
  }
  ui.active = null
  document.querySelectorAll('.tabbar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === ui.tab)
  })
  // De agenda heeft per dag een +; de zwevende knop alleen bij schema's.
  fab.hidden = ui.tab !== 'schemas'
  topActions.innerHTML = ui.tab === 'week' ? calToggle() : ''
  if (ui.tab === 'voeding' && !voedingTonen()) ui.tab = 'overzicht'
  if (ui.tab === 'overzicht' && voedingTonen()) ui.tab = 'meer'
  if (ui.tab === 'coach' && !coachAan()) ui.tab = 'week'
  renderTabbar()
  const renderers = { week: renderWeek, overzicht: renderOverview, schemas: renderSchemas, meer: renderMore, voeding: renderVoedingTab, coach: renderCoachTab }
  const scrolling = ui.tab === 'week' && ui.calMode === 'week' && agendaScrolls()
  const anchor = scrolling ? scrollAnchor() : null
  view.innerHTML = renderers[ui.tab]()
  if (ui.tab === 'voeding') mountVoeding()
  if (ui.tab === 'meer' && ui.morePage === 'account') mountAccount()
  if (ui.tab === 'meer' && ui.morePage === 'strava') mountStrava()
  if (ui.tab === 'coach') {
    mountCoach('mountVandaag', 'coach-vandaag')
    mountCoach('mountMeer', 'coach-root')
  }
  if (anchor) restoreScrollAnchor(anchor)
  watchMoreWeeks(scrolling)
  fitAgenda()
  wireWeightChart()
}

// ---------- Complimentjes voor Tara ----------

const COMPLIMENTS = [
  'Tara, jij bent de beste.',
  'Tara, jij bent de liefste.',
  'Tara, jij bent de leukste.',
  'Tara, jij bent de meest inspirerende persoon die er is.',
  'Tara, jij maakt iedereen om je heen blijer.',
  'Tara, jouw doorzettingsvermogen is ongelooflijk.',
  'Tara, jij bent sterker dan je denkt.',
  'Tara, jij straalt gewoon.',
  'Tara, jij bent een topper.',
  'Tara, de wereld is mooier met jou erin.',
  'Tara, jij bent grappig, slim én sterk.',
  'Tara, jij laat zien hoe het moet.',
  'Tara, jij bent een voorbeeld voor iedereen.',
  'Tara, jouw lach is de beste.',
  'Tara, jij kunt alles aan.',
  'Tara, jij bent goud waard.',
  'Tara, niemand doet het zoals jij.',
  'Tara, jij bent zo lief voor iedereen.',
  'Tara, jij bent de allerleukste.',
  'Tara, met jou is alles leuker.',
  'Tara, jij bent gewoon geweldig.',
  'Tara, jij inspireert iedereen om je heen.',
  'Tara, jij bent een kanjer.',
  'Tara, jij bent uniek en dat is prachtig.',
]

const CHEERS = [
  'Goed bezig, Tara! Jij bent echt de beste. 💛',
  'Weer een gedaan! Tara, je bent een topper. 💪',
  'Yes Tara! Zo inspirerend. ✨',
  'Kijk jou eens gaan, Tara! De leukste én de sterkste. 🔥',
  'Tara, wat ben je goed bezig. Echt de liefste. 💛',
  'Afgevinkt! Niemand doet het zoals jij, Tara. 🌟',
  'Tara, jij bent onstopbaar. 💪',
  'Trots op je, Tara! 💛',
]

// Elke dag hetzelfde complimentje, de volgende dag een ander.
function dailyCompliment() {
  const d = new Date()
  const dayNr = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000)
  const lijst = profielCfg().complimenten || COMPLIMENTS
  return lijst[dayNr % lijst.length]
}

// Aanmoediging, met op een tweede regel eventueel een leuk getal (km, kg ...).
function cheer(extra = '') {
  const lijst = profielCfg().cheers || CHEERS
  const text = lijst[Math.floor(Math.random() * lijst.length)]
  showToast(extra ? `${text}\n${extra}` : text)
}

// ---------- Afvinken: een klein feestje ----------

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const SPARK_COLORS = ['var(--accent)', 'var(--done)', '#f472b6', '#fb923c', '#60a5fa', '#a78bfa']

// Confetti en hartjes vanuit het vinkje.
function burst(el, { count = 14, spread = 54 } = {}) {
  if (!el?.animate || reduceMotion()) return
  const r = el.getBoundingClientRect()
  if (!r.width) return
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span')
    const heart = i % 3 === 0
    p.className = heart ? 'spark heart' : 'spark'
    if (heart) p.innerHTML = svgIcon('hartje')
    p.style.left = `${cx}px`
    p.style.top = `${cy}px`
    p.style.color = SPARK_COLORS[i % SPARK_COLORS.length]
    document.body.append(p)
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.6
    const d = spread * (0.55 + Math.random() * 0.6)
    const dx = Math.cos(a) * d
    const dy = Math.sin(a) * d - spread * 0.2
    const turn = Math.round(Math.random() * 90 - 45)
    p.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.3)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy * 0.75}px)) scale(1.1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 16}px)) scale(0.6) rotate(${turn}deg)`, opacity: 0 },
      ],
      { duration: 650 + Math.random() * 300, easing: 'cubic-bezier(.15,.7,.35,1)' },
    ).onfinish = () => p.remove()
  }
}

// Vinkje laten ploppen, de regel laten oplichten, confetti, en op Android een tikje.
function celebrate(check, big = false) {
  if (!check) return
  const row = check.closest('.session, .set-row')
  row?.classList.add('just-done')
  try {
    navigator.vibrate?.(big ? [14, 60, 22] : 14)
  } catch {
    // Niet ondersteund (zoals op de iPhone): dan alleen het plaatje.
  }
  const small = row?.classList.contains('set-row')
  burst(check, big ? { count: 26, spread: 96 } : small ? { count: 9, spread: 34 } : {})
}

const checkOf = (id) => view.querySelector(`.check[data-id="${id}"]`)

// Na het afvinken van een training: feestje, bij een run de pijnvraag, en een
// aanmoediging met een leuk getal. Het venster pas na het feestje, anders zie je het niet.
function afterTick(s, big = false) {
  celebrate(checkOf(s.id), big)
  const next = () => {
    if (!s.done) return
    if (tracksShin(s.typeId) && !sheet.open) openShinSheet(s)
    cheer(tickFact(s))
  }
  if (tracksShin(s.typeId) && !reduceMotion()) setTimeout(next, 700)
  else next()
}

// ---------- Wat is er nieuw ----------

// Nieuwste bovenaan. Bij een release: APP_VERSION ophogen en hier een regel toevoegen.
// Optioneel profielen: ['oscar'] = alleen voor die profielen (zonder profiel telt als Tara).
const CHANGELOG = [
  {
    v: 62,
    profielen: ['oscar'],
    items: ['🐛 Tab Coach en de briefing passen weer op je scherm, ook als de coach een lange notitie bij een training zet'],
  },
  {
    v: 61,
    profielen: ['oscar'],
    items: ['📋 De tab Coach is opnieuw ingedeeld: bovenaan wat op je wacht (check-in, nieuw schema, vragen en berichten), daarna je training van vandaag en de briefing. Emoji zijn daar nu icoontjes, en je beantwoordt vragen zonder de hele briefing door te scrollen'],
  },
  {
    v: 60,
    profielen: ['oscar'],
    items: ['🧗 Je coach stuurt nu complete schema\'s mee. Open een klim- of krachttraining uit je coachplan en vink per oefening af, met sets, herhalingen, spieren en foto\'s'],
  },
  {
    v: 59,
    items: ['⏱️ Begeleide workout: open een training met blokken (zoals 6 × 4\' op de fiets) en tik op Workout starten. Tarapp zegt per stap wat je moet doen, in welke zone en met welke hartslag, met piepjes en een stem'],
  },
  {
    v: 58,
    items: ['🔁 Elke week herhalen kan nu ook voor een paar weken: vul in hoeveel weken, bijvoorbeeld 6. Leeg laten = tot je stopt. Later aanpassen kan ook, gewoon in de training'],
  },
  {
    v: 57,
    profielen: ['oscar'],
    items: ['📋 Een nieuw schema van je coach wacht nu op jouw akkoord: bovenaan Coach zie je wat er verandert, en met Toepassen komt het echt in je agenda, ook waar je zelf iets had aangepast of verschoven. Afgevinkte trainingen en een wissel naar fietsen wegens pijn blijven staan'],
  },
  {
    v: 56,
    items: [
      '🏅 De oefeningenlijst is nu precies die van Strava, met Strava\'s namen. Zoeken op de Nederlandse naam werkt nog steeds: "Bankdrukken" vindt Barbell bench press',
      '🔗 In je schema\'s zie je per oefening bij welke Strava-oefening hij hoort. Herkent Tarapp hem niet, tik dan op "Kies de Strava-oefening". Je eigen naam blijft gewoon staan',
      '🗂️ Schema\'s is opgeruimd: je schema\'s bovenaan, met 📅 Plannen om er een in je agenda te zetten. Lopende blokken zijn ingeklapt. Terug naar 5 km en Trainingsblok laden staan nu onder Meer › Trainingsplannen',
      '💪 Tik op een oefening in je training (of op ⓘ spieren in je schema) en zie welke spieren hij traint, met voorbeeldfoto\'s. In de lijst met alle oefeningen: lang indrukken',
      '🏋️ Je training ziet er rustiger uit: bovenin tijd, volume en sets, en de knoppen om te verplaatsen of te verwijderen zitten achter ⋯',
      '🎨 Eigen gekleurde icoontjes in plaats van emoji, en de activiteiten hebben duidelijker verschillende kleuren',
    ],
  },
  {
    v: 55,
    items: [
      '📚 Oefeningen kiezen gaat sneller: begin te typen en Tarapp stelt oefeningen voor, ook je eigen. Zelf iets intypen kan gewoon',
      '🗂️ Of blader door ruim 600 oefeningen per spiergroep, met zoeken. Werkt ook in je schema\'s',
      '🔁 "Vorige keer" herkent je oefening nu ook als je hem net anders schrijft, zoals Squats of Back squat',
    ],
  },
  {
    v: 54,
    profielen: ['oscar'], // alleen voor wie geen gewicht-herinnering meer krijgt
    items: ['⚖️ Je gewicht komt nu vanzelf binnen via je horloge (Zepp). Daarom geen knop "Gewicht van vandaag invullen" en geen gewicht-herinnering meer. Zelf invullen kan nog steeds: tik in de agenda op een datum'],
  },
  {
    v: 53,
    items: [
      '🎨 Tab Coach opgeknapt: de briefing staat bovenaan in een donkere kaart met je verkeerslicht, kerngetallen en een mini-grafiek',
      '📊 In de briefing: grafieken (bijv. km per week) en duidelijkere tabellen',
      '🗂️ Eerdere berichten, eerdere briefings en de verbinding klappen nu in onderaan',
    ],
  },
  {
    v: 52,
    items: ['📋 Coachtraining op "niet gedaan" of "anders gedaan" gezet? Dat zie je nu ook in de agenda, met de reden'],
  },
  {
    v: 51,
    items: ['🐛 "Niet gedaan of anders? Laat het de coach weten" werkt nu bij elke coachtraining, ook bij gym'],
  },
  {
    v: 50,
    items: [
      '📋 Coach heeft nu een eigen tab onderin, tussen Voeding en Schema\'s: je ochtend-check-in, het verkeerslicht, de briefing en berichten staan daar bij elkaar. Een rood stipje betekent: check-in nog open, of iets nieuws van de coach',
      '🔔 Meldingen (Meer → Meldingen): een herinnering voor je ochtend-check-in, je gewicht en je werkdag, alleen als je het nog niet hebt ingevuld',
      '🚛 Hoe zwaar je werkdag was vraagt Tarapp nu na werk (vanaf 15:00), niet meer in de ochtend',
    ],
  },
  {
    v: 49,
    items: [
      '🙋 Profielen: kies of Tarapp van Tara of van Oscar is (Meer → Profiel). Welkom, complimentjes, pijnplekken en hartslagzones volgen het profiel; voor Tara blijft alles zoals het was',
      '📋 Coachkoppeling (Meer → Coach): het schema van je coach komt vanzelf in je agenda, met een ochtend-check-in, een verkeerslicht voor knie en hiel, berichten en de dagelijkse briefing. Je antwoorden gaan met één tik terug. Uit = er gaat niets weg',
    ],
  },
  { v: 48, items: ['🍲 Voeding: sla een eetmoment op als recept (knop onder elk eetmoment), en voeg het later met één tik weer toe'] },
  { v: 47, items: ['📷 Barcodescanner getest op 186 echte foto\'s en verbeterd: leest nu ook iets wazige barcodes, en een code telt pas als hij twee keer gelezen is (geen verkeerde producten meer)', '🏷️ Etiket scannen kent nu ook Engelse en Scandinavische etiketten en kcal als "1957/466"'] },
  { v: 46, items: ['✏️ Voeding: kloppen de waarden van een product niet? Tik erop en kies "Zelf aanpassen". Jouw versie vervangt de foute overal, ook in wat je al had ingevuld', '📷 Barcodes scannen veel beter: ook gebogen barcodes op deksels en kleine streepjes, met scherper camerabeeld'] },
  { v: 45, items: ['🔄 Voeding: wissel bovenaan tussen Gegeten en Nog te gaan, voor je kcal en al je macro\'s'] },
  { v: 44, items: ['🔒 Helemaal privé: Tarapp opent pas na inloggen met Google. Daarna werkt hij ook zonder internet, en je blijft ingelogd zolang je hem gebruikt', '🧹 Bij uitloggen kun je alles van het apparaat wissen (handig op een gedeelde computer)'] },
  { v: 43, items: ['🔐 Inloggen met Google (Meer → Account): je trainingen, gewicht en voeding op je telefoon én laptop, versleuteld bewaard. Je huidige gegevens zet je meteen over 💛', '🛡️ Tarapp blijft privé: een nieuw account kan pas in na goedkeuring van Oscar'] },
  { v: 42, items: ['🍽️ Voeding overzichtelijker: hele getallen in je dagboek, eetmomenten inklappen en met E·K·V de macro\'s per eetmoment zien 💛'] },
  { v: 41, items: ['🏷️ Etiket scannen leest nu ook meertalige etiketten goed, en etiketten waarop de getallen niet netjes naast de woorden staan 💛'] },
  { v: 40, items: ['🏷️ Etiket scannen werkt nu veel beter met echte foto\'s, ook van glimmende verpakkingen 💛'] },
  {
    v: 39,
    items: [
      '🎯 Dagdoelen in procenten: kies je kcal en de verdeling eiwit, koolhydraten en vet (samen 100%), Tarapp rekent de grammen uit',
      '↺ Bij elke maaltijd: "Zoals gisteren" zet dezelfde maaltijd van de vorige dag er met één tik in 💛',
      '🏷️ Etiket scannen: maak een foto van het voedingsetiket en Tarapp vult kcal, eiwit, koolhydraten en vet zelf in (alles op je telefoon)',
      '🍽️ Eetmomenten zelf kiezen: hernoemen, toevoegen (bijv. "Na de training") en de volgorde aanpassen',
      '🌾 Vezels: zie per product en per dag hoeveel vezels je binnenkrijgt',
      'De terugknop van je telefoon sluit nu eerst het venster, en het toetsenbord springt niet meer vanzelf open',
      '🔎 Ruim 62.000 Nederlandse merkproducten uit Open Food Facts (Jumbo, AH, Lidl, Plus…) zitten nu in Tarapp: zoeken en scannen werkt ook zonder internet',
    ],
  },
  {
    v: 38,
    items: [
      '⚖️ Je ziet nu meteen of je je gewicht hebt ingevuld: in de agenda staat het onder de datum (en een blauw stipje in de maand)',
      'Je gewicht en het verloop staan nu bij Voeding; bij Overzicht staat je cyclus 💛',
    ],
  },
  {
    v: 37,
    items: [
      '🍎 Nieuw: Voeding, onderin naast de Agenda. Houd bij wat je eet, met kcal, eiwit, koolhydraten en vet: zoeken, barcode scannen, favorieten, eigen producten, recepten en dagdoelen 💛',
      '📊 Overzicht staat nu onder Meer',
      'Liever niet? Zet Voeding uit onder Meer; dan staat Overzicht weer onderin en blijven je voedingsgegevens bewaard',
    ],
  },
  { v: 36, items: ['De prullenbak verschijnt bij het slepen nu bovenin, dus je kunt een training ook gewoon naar zondag slepen 💛'] },
  {
    v: 35,
    items: ['⏰ Herinneringen: zet je trainingen met één tik in de Agenda-app van je iPhone, met een melding op het moment dat jij kiest (Meer → Herinneringen) 💛'],
  },
  {
    v: 34,
    items: ['🪷 Mediteren is erbij: plan het in je agenda en start de meditatietimer, met een zachte gong aan het begin en het eind 💛'],
  },
  {
    v: 33,
    items: [
      '⌚ Je horloge krijgt nu door welke stap opwarmen, wandelen en afkoelen is, in plaats van overal "Training" 💛',
      'Trainingen die al op je horloge stonden, worden vanzelf bijgewerkt zodra je Tarapp opent',
    ],
  },
  {
    v: 32,
    items: [
      '⚖️ Houd je gewicht bij: tik in de agenda op een datum en vul het in. In Overzicht zie je het verloop 💛',
      '🩸 Ongesteld? Tik op de datum en zet het aan. In de agenda staat dan een druppeltje, en in Overzicht zie je op welke dag van je cyclus je bent',
    ],
  },
  { v: 31, items: ['Liever emoji? Onder Meer → Uiterlijk zet je "Emoji in plaats van icoontjes" aan 😊🏃🧗'] },
  { v: 30, items: ['Schermvullend past nu altijd precies op je scherm: niets meer om te scrollen 💛'] },
  {
    v: 29,
    items: [
      'Meer is opgeruimd: alles in overzichtelijke groepjes, en je ziet meteen wat je gekozen hebt 💛',
      'Tik op een rij voor de details, met ‹ Meer ga je terug',
    ],
  },
  {
    v: 28,
    items: [
      'Kies hoe je agenda eruitziet: tik op het knopje naast Week en Maand 💛',
      'Klein: twee weken onder elkaar. Compact: je week op één scherm. Schermvullend: de week vult je hele scherm, met tijd, afstand en notities',
      'Doorlopend scrollen staat er nu ook tussen',
    ],
  },
  {
    v: 27,
    items: [
      '🎨 Kies je eigen thema onder Meer, met landschappen die speciaal voor jou getekend zijn 💛',
      'Bergen: de zon tussen besneeuwde toppen. Bos: een dennenbos bij zonsondergang. Trail: een stafkaart met een gele route door je week',
      'Zonnebloem: een zonnebloemveld onder een zomerlucht, en vandaag staat in een zonnebloem 🌻',
      'Klassiek blijft er gewoon bij, voor het vertrouwde zwart en geel',
    ],
  },
  {
    v: 26,
    items: [
      'Eigen icoontjes voor al je sporten, elk in een eigen kleurtje, en ze zien er op elke telefoon hetzelfde uit 🎨',
      'De dagen in je week zijn nu om en om getint, en vandaag staat in een geel rondje 💛',
      'Afvinken is nu een klein feestje: confetti en hartjes voor de allerleukste 🎉💖',
      'Nieuw in Overzicht: jouw totalen. Hoeveel km je gelopen hebt, hoeveel hoogtemeters en hoeveel kilo je hebt verplaatst (in piano\'s en olifanten 🐘)',
    ],
  },
  { v: 25, items: ['"Wandelen + klimmen" uit je trainingsblok staan nu als twee losse trainingen: 🥾 wandelen en 🧗 klimmen 💛'] },
  {
    v: 24,
    items: [
      'Heupblok, enkelbalans en enkelroutine uit je trainingsblok staan nu als eigen training in je agenda, en je vinkt ze net als gym per oefening af 🤸',
      'Bloktrainingen hebben hun eigen naam, zoals "Thuis heupsessie" en "Easy vlak" 💛',
      'Laad je een blok opnieuw, dan blijft wat je al gedaan hebt staan',
    ],
  },
  {
    v: 23,
    items: ['Tik op een run, wandeling of klimtraining en je ziet eerst een rustig overzicht met ✓ Afvinken, net als bij gym 💛'],
  },
  {
    v: 22,
    items: [
      '📥 Laad een trainingsblok als JSON: weekschema en krachtschema\'s in één keer in je agenda 💛',
      'Schema\'s hebben nu kopjes, toelichting (zoals RIR) en een notitie',
      'Bloktrainingen herken je aan het blauwgroene weeklabel, en ze kunnen in één keer weer weg',
    ],
  },
  {
    v: 21,
    items: ['Het weekritme bij het 5 km-plan laat nu precies zien wat je kiest, met een voorbeeldweek: bij 2× per week staan er ook echt 2 loopdagen 💛'],
  },
  {
    v: 20,
    items: [
      '⌚ Koppel je Amazfit-horloge (Zepp) via Intervals.icu: je looptrainingen staan dan op je pols 💛',
      'Gelopen trainingen van je horloge vinken zichzelf af, met tijd en afstand',
      'Daarna vraagt Tarapp meteen naar je scheenpijn 🦵',
    ],
  },
  { v: 19, items: ['🏃 Bij het 5 km-plan kun je nu kiezen voor 2× per week lopen in plaats van 3× 💛'] },
  {
    v: 18,
    items: [
      '🏃 Terug naar 5 km: je herstelplan in je agenda, beginnend in de week die bij jou past 💛',
      'Intervaltraining met timer: lopen en wandelen, met piepjes en een stem die je erdoorheen helpt 🎧',
      'De pijn bepaalt het tempo: met één tik een week herhalen 🟡 of een stap terug 🔴',
      'Swipe links en rechts door je weken 👆',
      'Of zet onder Meer "doorlopend scrollen" aan 📜💖',
    ],
  },
  {
    v: 17,
    items: [
      'Na elke update krijg je nu een liefdevol overzicht van wat er nieuw is 💌',
      'Onder Meer kun je alle versies teruglezen 📖💛',
    ],
  },
  { v: 16, items: ['Pas je een herhalende training aan? Dan kies je zelf: alleen deze of alle volgende weken 💛'] },
  {
    v: 15,
    items: ['Elke week herhalen met één vinkje 🔁, want jij houdt het vol 💪💖', 'Ook achteraf aan te zetten bij een training die al in je agenda staat'],
  },
  { v: 13, items: ['Elke dag een complimentje, want jij bent de beste 💖', 'Een aanmoediging bij elke training die je afvinkt 🎉💛'] },
  { v: 12, items: ['Geen per ongeluk verversen meer als je naar beneden scrolt 🙌'] },
  { v: 11, items: ['De prullenbak staat nu netjes boven de tabbalk ✨'] },
  { v: 10, items: ['Sleep wat weg mag naar de prullenbak 🗑️', 'Met "Ongedaan maken" voor als je je bedenkt 💛'] },
  { v: 9, items: ['Houd een training vast en sleep hem naar een andere dag 🤏', 'Oefeningen in je schema verslepen met ⠿'] },
  { v: 8, items: ['De app heet nu Tarapp, naar de allerleukste 💛', 'Zonnig geel, een nieuw icoon en een welkomstscherm speciaal voor jou ☀️'] },
  { v: 7, items: ['Aftelklok voor plank en dead hang ⏱️, jij houdt het langer vol dan wie ook 💪💖'] },
  { v: 6, items: ['Supersets 🔗', 'Oefeningen in seconden in plaats van herhalingen ⏱️', 'Oefeningen herschikken met ▲▼'] },
  { v: 5, items: ['Scheenpijn bijhouden bij het hardlopen, want we zorgen goed voor jou 🦵💛'] },
  {
    v: 4,
    items: [
      'Updates komen vanzelf binnen, zonder opnieuw installeren ✨',
      'Je hele week in één scherm 📅',
      'Gymtraining met kg en herhalingen per set, rusttimer en opmerkingen 🏋️💛',
      'Maandoverzicht 🗓️',
    ],
  },
]

const changelogVoorMij = (sinceVersion = 0) => CHANGELOG.filter((e) => e.v > sinceVersion && (!e.profielen || e.profielen.includes(appProfiel() || 'tara')))

function openChangelog(sinceVersion = 0) {
  const entries = changelogVoorMij(sinceVersion)
  const updated = sinceVersion > 0
  openSheet(
    `
    <form method="dialog">
      <div class="cl-hearts" aria-hidden="true"><span>💛</span><span>💖</span><span>💛</span><span>💗</span><span>💛</span></div>
      <h2 class="cl-title">${updated ? `Nieuw voor jou, ${esc(profielNaam())}! 💛` : `Alles wat er nieuw is, ${esc(profielNaam())} 💛`}</h2>
      <p class="muted cl-intro">${profielCfg().nieuwIntro ? esc(profielCfg().nieuwIntro[updated ? 0 : 1].replace('{v}', APP_VERSION)) : updated ? `Tarapp is bijgewerkt naar versie ${APP_VERSION}, speciaal voor de liefste 💖` : 'Alles wat er voor jou gemaakt is, met liefde 💖'}</p>
      <div class="changelog">
        ${entries
          .map(
            (e) => `
          <section>
            <h3>💛 Versie ${e.v}</h3>
            <ul>${e.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
          </section>`,
          )
          .join('')}
      </div>
      ${entries.some((e) => e.v === 27) ? '<button type="button" class="btn block cl-theme" id="cl-theme">🎨 Kies je thema</button>' : ''}
      <button type="submit" class="btn primary block">Dankjewel! 💛</button>
    </form>`,
    () => {},
  )
  sheet.querySelector('#cl-theme')?.addEventListener('click', () => {
    closeSheet()
    ui.tab = 'meer'
    ui.morePage = 'thema'
    render()
    window.scrollTo(0, 0)
  })
}

// ---------- Thema's ----------
// Klassiek is styles.css zelf; de andere thema's staan in themes.css onder
// html[data-thema="..."]. index.html zet het thema al vóór het tekenen.

const THEMES = [
  { id: 'klassiek', name: 'Klassiek', about: 'Zwart en geel, licht of donker zoals je telefoon', color: '#1c1917' },
  { id: 'bergen', name: 'Bergen', about: 'De zon tussen besneeuwde toppen', color: '#a9c9e6' },
  { id: 'bos', name: 'Bos', about: 'Een dennenbos bij zonsondergang', color: '#173226' },
  { id: 'trail', name: 'Trail', about: 'Een stafkaart met een gele route', color: '#1f3328' },
  { id: 'zonnebloem', name: 'Zonnebloem', about: 'Een zonnebloemveld onder een zomerlucht', color: '#7fc0ec' },
]
const themeId = () => (THEMES.some((t) => t.id === state.settings?.theme) ? state.settings.theme : 'klassiek')

function applyTheme() {
  const t = THEMES.find((x) => x.id === themeId())
  if (t.id === 'klassiek') delete document.documentElement.dataset.thema
  else document.documentElement.dataset.thema = t.id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.color)
}

function renderThemeCard() {
  const cur = themeId()
  return `
    <section class="card" id="theme-card">
      <div class="theme-list" role="radiogroup" aria-label="Thema">
        ${THEMES.map(
          (t) => `
          <button type="button" class="theme-opt ${t.id === cur ? 'on' : ''}" role="radio" aria-checked="${t.id === cur}" data-action="set-theme" data-theme="${t.id}">
            <span class="theme-swatch sw-${t.id}"><b>Tarapp</b></span>
            <span class="theme-text"><strong>${esc(t.name)}</strong><span class="muted">${esc(t.about)}</span></span>
            <span class="theme-check" aria-hidden="true">${CHECK_ICON}</span>
          </button>`,
        ).join('')}
      </div>
    </section>`
}

// Eenmalig na een update laten zien wat er nieuw is.
function showChangesSinceLastVisit() {
  state.settings ||= {}
  const current = Number(APP_VERSION)
  // Bestaande gebruikers van vóór deze functie: laat de laatste paar versies zien.
  const seen = Number(state.settings.seenVersion || (state.settings.welcomed ? 15 : current))
  state.settings.seenVersion = current
  save()
  if (seen < current && state.settings.welcomed && changelogVoorMij(seen).length) openChangelog(seen)
}

// ---------- Week ----------

function calToggle() {
  const viewBtn =
    ui.calMode === 'week'
      ? `<div class="segmented view-switch"><button type="button" data-action="view-menu" aria-label="Weergave van de agenda kiezen" title="Weergave">${svgIcon('weergave')}</button></div>`
      : ''
  return `${viewBtn}
    <div class="segmented">
      <button class="${ui.calMode === 'week' ? 'on' : ''}" data-action="cal-mode" data-mode="week">Week</button>
      <button class="${ui.calMode === 'maand' ? 'on' : ''}" data-action="cal-mode" data-mode="maand">Maand</button>
    </div>`
}

const DAYS_SHORT = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']

// De zeven dagregels van één week.
function weekDaysHtml(ws, list) {
  const tKey = todayKey()
  let days = ''
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i)
    const k = toKey(d)
    const daySessions = sortSessions(list.filter((s) => s.date === k))
    const kg = bodyData().weights[k]
    days += `
      <div class="wday ${k === tKey ? 'today' : ''}" data-drop-date="${k}">
        <button type="button" class="wday-label" data-action="day-sheet" data-date="${k}" aria-label="${DAYS[i]} ${d.getDate()} ${MONTHS[d.getMonth()]}: ${kg != null ? `gewicht ${fmtKg(kg)} kg ingevuld` : 'gewicht of ongesteld invullen'}${isPeriod(k) ? ' (ongesteld)' : ''}"><span>${DAYS_SHORT[i]}</span><strong>${d.getDate()}${isPeriod(k) ? `<i class="period-dot" aria-hidden="true">${iconOrEmoji('druppel')}</i>` : ''}</strong>${kg != null ? `<em class="wt-badge" aria-hidden="true">${fmtKg(kg)}</em>` : ''}</button>
        <div class="wday-items">
          ${daySessions.length ? daySessions.map(sessionRow).join('') : '<span class="rest">rust</span>'}
        </div>
        <button class="day-add" data-action="add" data-date="${k}" aria-label="Training toevoegen op ${DAYS[i]}">+</button>
      </div>`
  }
  return days
}

function renderWeek() {
  if (ui.calMode === 'maand') return renderMonth()
  if (agendaScrolls()) return renderWeekScroll()
  const ws = ui.weekStart
  const we = addDays(ws, 6)
  const list = sessionsBetween(toKey(ws), toKey(we))
  const done = list.filter((s) => s.done)
  const doneMin = done.reduce((sum, s) => sum + (Number(s.duration) || 0), 0)
  const pct = list.length ? Math.round((done.length / list.length) * 100) : 0
  const isCurrent = toKey(ws) === toKey(startOfWeek(new Date()))
  title.textContent = 'Tarapp'

  const days = weekDaysHtml(ws, list)
  const mode = agendaView()
  let next = ''
  if (mode === 'klein') {
    const ns = addDays(ws, 7)
    const ne = addDays(ns, 6)
    const nl = sessionsBetween(toKey(ns), toKey(ne))
    next = `
    <div class="wk-head">
      <strong>Week ${isoWeek(ns)}</strong>
      <span class="muted">${shortDate(ns)} – ${shortDate(ne)}</span>
      <span class="wk-count">${nl.length ? `${nl.filter((s) => s.done).length}/${nl.length}` : ''}</span>
    </div>
    <div class="wdays">${weekDaysHtml(ns, nl)}</div>`
  }

  return `<div class="agenda v-${mode}">
    <div class="weeknav compact">
      <button class="iconbtn" data-action="prev-week" aria-label="Vorige week">‹</button>
      <div class="label">
        <strong>Week ${isoWeek(ws)}</strong>
        <span class="muted">${shortDate(ws)} – ${shortDate(we)}</span>
        ${isCurrent ? '' : '<button class="linkbtn" data-action="this-week">Vandaag</button>'}
      </div>
      <button class="iconbtn" data-action="next-week" aria-label="Volgende week">›</button>
    </div>
    <div class="compliment">💛 ${esc(dailyCompliment())}</div>
    ${(() => {
      const bw = blockWeekAt(ws)
      return bw ? `<div class="block-week">${uico('schemas')}${esc(blockWeekText(bw.week))}</div>` : ''
    })()}
    <div class="wsummary">
      <span><strong>${done.length}/${list.length}</strong> gedaan · ${fmtMinutes(doneMin)}</span>
      <div class="progress"><div style="width:${pct}%"></div></div>
    </div>
    <div class="wdays">${days}</div>${next}
  </div>`
}

// ---------- Doorlopende agenda ----------
// Weergave Doorlopend (knopje naast Week/Maand of Meer → Weergave): alle weken onder elkaar, verder laden bij het scrollen.

// ---------- Weergaven van de agenda ----------
// Klein: twee weken, één regel per dag. Compact: de week op één scherm.
// Schermvullend: de week rekt uit tot de tabbalk, met meer per training.
// Doorlopend: alle weken onder elkaar (vroeger de instelling agendaScroll).

const AGENDA_VIEWS = [
  { id: 'klein', name: 'Klein', about: 'Twee weken onder elkaar, alleen de namen', bars: 14 },
  { id: 'compact', name: 'Compact', about: 'Je hele week op één scherm', bars: 7 },
  { id: 'vullend', name: 'Schermvullend', about: 'De week vult je scherm, met tijd, afstand en notities', bars: 7 },
  { id: 'doorlopend', name: 'Doorlopend', about: 'Alle weken onder elkaar: scrollen in plaats van swipen', bars: 11 },
]

function agendaView() {
  const v = state.settings?.agendaView
  if (AGENDA_VIEWS.some((x) => x.id === v)) return v
  return state.settings?.agendaScroll ? 'doorlopend' : 'compact'
}
const agendaScrolls = () => agendaView() === 'doorlopend'

function viewOptions() {
  const cur = agendaView()
  return `
    <div class="theme-list" role="radiogroup" aria-label="Weergave van de agenda">
      ${AGENDA_VIEWS.map(
        (v) => `
        <button type="button" class="theme-opt view-opt ${v.id === cur ? 'on' : ''}" role="radio" aria-checked="${v.id === cur}" data-action="set-view" data-view="${v.id}">
          <span class="view-pic pic-${v.id}" aria-hidden="true">${'<i></i>'.repeat(v.bars)}</span>
          <span class="theme-text"><strong>${esc(v.name)}</strong><span class="muted">${esc(v.about)}</span></span>
          <span class="theme-check" aria-hidden="true">${CHECK_ICON}</span>
        </button>`,
      ).join('')}
    </div>`
}

function setView(id) {
  state.settings ||= {}
  state.settings.agendaView = id
  delete state.settings.agendaScroll
  save()
  render()
  if (ui.tab === 'week') {
    if (id === 'doorlopend') scrollToWeek(ui.weekStart)
    else window.scrollTo(0, 0)
  }
  showToast(`Weergave: ${AGENDA_VIEWS.find((v) => v.id === id).name}`)
}

function openViewSheet() {
  openSheet(
    `
    <form method="dialog">
      <h2>Weergave van je agenda</h2>
      ${viewOptions()}
      <div class="actions">
        <button type="button" class="btn" id="cancel">Sluiten</button>
      </div>
    </form>`,
    () => {},
  )
  sheet.querySelector('#cancel').onclick = closeSheet
  sheet.querySelectorAll('[data-view]').forEach((b) => {
    b.onclick = () => {
      closeSheet()
      setView(b.dataset.view)
    }
  })
}

// Schermvullend: de week vult precies de ruimte tot net boven de tabbalk, zonder
// scrollen. Eerst met twee regels per training (fit-2), dan één regel met grote
// vinkjes (fit-1), dan zo compact als de gewone week (fit-0) en als laatste
// redmiddel smal zoals Klein (fit-s). Wat overblijft, verdelen de dagen.
const FIT_LEVELS = ['fit-2', 'fit-1', 'fit-0', 'fit-s']
function fitAgenda() {
  view.style.paddingBottom = ''
  const box = view.querySelector('.v-vullend')
  const wd = box?.querySelector(':scope > .wdays')
  if (!wd) return
  const tab = document.querySelector('.tabbar').getBoundingClientRect().height
  // Geen extra ruimte onder de week: dan is de pagina nooit hoger dan het scherm.
  view.style.paddingBottom = `${Math.ceil(tab + 2)}px`
  wd.style.minHeight = ''
  const room = Math.floor(window.innerHeight - tab - 8 - (wd.getBoundingClientRect().top + window.scrollY))
  for (const level of FIT_LEVELS) {
    box.classList.remove(...FIT_LEVELS)
    box.classList.add(level)
    // Past de gewone compacte week net, dan mag die tot vlak boven de tabbalk lopen.
    if (wd.offsetHeight <= room + (level === 'fit-0' ? 6 : 0) || level === 'fit-s') break
  }
  if (room > wd.offsetHeight) wd.style.minHeight = `${room}px`
}
window.addEventListener('resize', fitAgenda)
// Letters van een thema komen soms pas na het tekenen binnen; dan opnieuw passen.
document.fonts?.ready.then(fitAgenda)
document.fonts?.addEventListener?.('loadingdone', fitAgenda)

function renderWeekScroll() {
  title.textContent = 'Tarapp'
  const base = startOfWeek(new Date())
  let html = `
    <div class="compliment">💛 ${esc(dailyCompliment())}</div>
    <button class="btn block load-earlier" data-action="weeks-earlier">↑ Eerdere weken</button>`
  for (let w = ui.scrollFrom; w <= ui.scrollTo; w++) {
    const ws = addDays(base, 7 * w)
    const we = addDays(ws, 6)
    const list = sessionsBetween(toKey(ws), toKey(we))
    const done = list.filter((s) => s.done).length
    html += `
      <div class="wk-head ${w === 0 ? 'current' : ''}" id="wk-${toKey(ws)}">
        <strong>Week ${isoWeek(ws)}</strong>
        <span class="muted">${shortDate(ws)} – ${shortDate(we)}</span>
        <span class="wk-count">${list.length ? `${done}/${list.length}` : ''}</span>
      </div>
      <div class="wdays">${weekDaysHtml(ws, list)}</div>`
  }
  return html + '<div id="weeks-more" class="muted load-more">Meer weken…</div>'
}

const topbarBottom = () => document.querySelector('.topbar').getBoundingClientRect().bottom

// Bij opnieuw opbouwen dezelfde week op dezelfde hoogte houden.
function scrollAnchor() {
  const head = [...view.querySelectorAll('.wk-head')].find((h) => h.getBoundingClientRect().bottom > topbarBottom())
  return head && { id: head.id, top: head.getBoundingClientRect().top }
}
function restoreScrollAnchor({ id, top }) {
  const el = document.getElementById(id)
  if (el) window.scrollBy(0, el.getBoundingClientRect().top - top)
}

function scrollToWeek(d) {
  const off = Math.round(daysBetween(toKey(startOfWeek(new Date())), toKey(startOfWeek(d))) / 7)
  if (off - 1 < ui.scrollFrom || off + 4 > ui.scrollTo) {
    ui.scrollFrom = Math.min(ui.scrollFrom, off - 1)
    ui.scrollTo = Math.max(ui.scrollTo, off + 4)
    render()
  }
  const el = document.getElementById(`wk-${toKey(startOfWeek(d))}`)
  if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - topbarBottom() - 8)
}

let moreObserver
function watchMoreWeeks(on) {
  moreObserver?.disconnect()
  const el = on && document.getElementById('weeks-more')
  if (!el || !('IntersectionObserver' in window)) return
  moreObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting) || ui.scrollTo > 156) return
      ui.scrollTo += 8
      render()
    },
    { rootMargin: '400px' },
  )
  moreObserver.observe(el)
}

// ---------- Swipen tussen weken ----------
// Snel horizontaal vegen = vorige/volgende week (of maand). Niet vanaf de
// schermrand (systeemgebaren) en niet tijdens slepen of in de doorlopende agenda.

let swipe = null
view.addEventListener(
  'touchstart',
  (e) => {
    swipe = null
    if (ui.tab !== 'week' || ui.active || ui.run || e.touches.length !== 1) return
    if (ui.calMode === 'week' && agendaScrolls()) return
    const t = e.touches[0]
    if (t.clientX < 24 || t.clientX > window.innerWidth - 24) return
    swipe = { x: t.clientX, y: t.clientY, t: Date.now() }
  },
  { passive: true },
)
view.addEventListener(
  'touchend',
  (e) => {
    const sw = swipe
    swipe = null
    if (!sw || document.body.classList.contains('is-dragging') || sheet.open) return
    const t = e.changedTouches[0]
    const dx = t.clientX - sw.x
    const dy = t.clientY - sw.y
    if (Date.now() - sw.t > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    const dir = dx < 0 ? 1 : -1
    if (ui.calMode === 'maand') ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() + dir, 1)
    else ui.weekStart = addDays(ui.weekStart, 7 * dir)
    render()
    view.classList.remove('swipe-next', 'swipe-prev')
    void view.offsetWidth
    view.classList.add(dir > 0 ? 'swipe-next' : 'swipe-prev')
  },
  { passive: true },
)
view.addEventListener('animationend', () => view.classList.remove('swipe-next', 'swipe-prev'))

const MONTHS_FULL = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']

function renderMonth() {
  title.textContent = 'Tarapp'
  const m = ui.month
  const first = toKey(m)
  const last = toKey(new Date(m.getFullYear(), m.getMonth() + 1, 0))
  const list = sessionsBetween(first, last)
  const done = list.filter((s) => s.done)
  const doneMin = done.reduce((sum, s) => sum + (Number(s.duration) || 0), 0)
  const now = new Date()
  const isCurrent = m.getFullYear() === now.getFullYear() && m.getMonth() === now.getMonth()
  const tKey = todayKey()

  let cells = DAYS.map((d) => `<div class="cal-dow">${d.slice(0, 2)}</div>`).join('')
  // Altijd vanaf de maandag van de week waarin de 1e valt, tot en met de zondag van de laatste week.
  const start = startOfWeek(m)
  const end = addDays(startOfWeek(fromKey(last)), 6)
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const k = toKey(d)
    const inMonth = d.getMonth() === m.getMonth()
    const day = sortSessions(state.sessions.filter((s) => s.date === k))
    const marks = day
      .map((s) => `<span class="cal-mark ${s.done ? 'done' : ''} ${s.planId ? 'plan' : ''}">${typeIcon(typeById(s.typeId))}</span>`)
      .join('')
    cells += `
      <button class="cal-day ${inMonth ? '' : 'out'} ${k === tKey ? 'today' : ''}" data-action="cal-day" data-date="${k}">
        <span class="cal-num">${d.getDate()}${isPeriod(k) ? '<i class="cal-period" aria-label="ongesteld"></i>' : ''}${bodyData().weights[k] != null ? '<i class="cal-wt" aria-label="gewicht ingevuld"></i>' : ''}</span>
        <span class="cal-marks">${marks}</span>
      </button>`
  }

  return `
    <div class="weeknav compact">
      <button class="iconbtn" data-action="prev-month" aria-label="Vorige maand">‹</button>
      <div class="label">
        <strong>${MONTHS_FULL[m.getMonth()]} ${m.getFullYear()}</strong>
        ${isCurrent ? '' : '<button class="linkbtn" data-action="this-month">Naar deze maand</button>'}
      </div>
      <button class="iconbtn" data-action="next-month" aria-label="Volgende maand">›</button>
    </div>
    <section class="card">
      <div><strong>${done.length}</strong> van <strong>${list.length}</strong> trainingen gedaan · ${fmtMinutes(doneMin)}</div>
      <div class="progress"><div style="width:${list.length ? Math.round((done.length / list.length) * 100) : 0}%"></div></div>
    </section>
    <div class="cal">${cells}</div>
    <p class="muted">Groen omrand = gedaan. Tik op een dag om die week te openen.</p>`
}

const COACH_REDENEN = { pijn: 'pijn', moe: 'moe', ziek: 'ziek', werk: 'werk', tijd: 'geen tijd', weer: 'weer', anders: 'anders' }
// [vast]: buiten de agenda (tab Coach), dus niet te verslepen.
function sessionRow(s, { vast = false } = {}) {
  const t = typeById(s.typeId)
  const tpl = s.templateId && templateById(s.templateId)
  const busy = (s.log && !s.log.endedAt) || (s.runLog && !s.runLog.endedAt)
  // Herhalen en horloge als klein icoon vooraan de regel.
  const flags = (seriesOf(s) ? iconOrEmoji('herhaal', 'mini') : '') + (s.icuId ? iconOrEmoji('horloge', 'mini') : '')
  const shin = Number.isInteger(s.shin)
    ? ` <span class="shin-badge ${shinClass(s.shin)}" title="${painLabel(s)} ${s.shin}/10">${uico('been')}${s.shin}</span>`
    : ''
  // Bij plan- en bloktrainingen zegt de notitie meer dan de schemanaam.
  const meta = [
    busy ? '▶ bezig' : '',
    s.time,
    s.run?.label,
    // Geen "45 min" als de naam of de notitie dat al zegt ("Wandelen 45 min", "40 min · Z2 120–148").
    s.duration && !`${s.title || ''} ${s.note || ''}`.includes(`${s.duration} min`) ? fmtMinutes(Number(s.duration)) : '',
    s.distance ? `${fmtNum(Math.round(s.distance / 100) / 10)} km` : '',
    tpl && !s.planId && !(s.blockId && `${s.title || ''} ${s.note || ''}`.toLowerCase().includes(tplPrefix(tpl))) ? tpl.name : '',
    s.note,
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ')
  // Coachtraining met een status ("Niet gedaan of anders?"): zichtbaar in de agenda.
  const cs = s.bron === 'coach' && !s.done ? s.coachStatus : null
  const csLabel = cs ? `${cs.status === 'overgeslagen' ? 'Niet gedaan' : 'Anders gedaan'}${COACH_REDENEN[cs.reden] ? ` · ${COACH_REDENEN[cs.reden]}` : ''}` : ''
  const csBadge = cs ? ` <span class="coach-status-badge ${cs.status}" title="${esc(cs.reden_tekst || csLabel)}">${esc(csLabel)}</span>` : ''
  return `
    <div class="session ${s.done ? 'done' : ''}${cs ? ` coach-${cs.status}` : ''} ${s.planId ? 'plan' : ''} ${s.blockId ? 'block' : ''}">
      <button class="check" data-action="toggle" data-id="${s.id}" aria-label="${s.done ? 'Markeer als niet gedaan' : 'Afvinken'}">${s.done ? CHECK_ICON : ''}</button>
      <button class="s-body${vast ? ' vast' : ''}" data-action="edit" data-id="${s.id}">
        <span class="s-title">${cs ? `<span class="coach-status-ico ${cs.status}" aria-label="${esc(csLabel)}">${uico(cs.status === 'overgeslagen' ? 'overslaan' : 'potlood')}</span>` : ''}${typeIcon(t)}${esc(s.title || t.name)}${s.planId ? ' <span class="plan-badge">5K</span>' : ''}${s.blockWeek ? ` <span class="block-badge">${esc(s.blockWeek)}</span>` : ''}${shin}</span>
        ${meta || flags || csBadge ? `<span class="s-meta">${csBadge ? `${csBadge} ` : ''}${flags}${meta}</span>` : ''}
      </button>
    </div>`
}

// ---------- Lichaam: gewicht en cyclus ----------
// Tik in de agenda op een datum: dan vul je je gewicht in of zet je "ongesteld" aan.
// Staat in state.body (alleen op deze telefoon, gaat mee in de back-up).

const bodyData = () => (state.body ||= { weights: {}, period: [] })
const weightEntries = () =>
  Object.entries(bodyData().weights)
    .filter(([, v]) => Number.isFinite(v))
    .sort((a, b) => a[0].localeCompare(b[0]))
const isPeriod = (k) => bodyData().period.includes(k)
const fmtKg = (v) => v.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

function setPeriod(k, on) {
  const days = new Set(bodyData().period)
  if (on) days.add(k)
  else days.delete(k)
  bodyData().period = [...days].sort()
}

function setWeight(k, kg) {
  if (kg == null) delete bodyData().weights[k]
  else bodyData().weights[k] = Math.round(kg * 10) / 10
  // Gewicht van vandaag ingevuld: vandaag geen herinnering meer (op al je apparaten).
  if (kg != null && k === todayKey() && accountIngelogd() && gewichtMeldingAan())
    import('./meldingen.js')
      .then((m) => m.klaar('gewicht', k))
      .catch(() => {})
}

// Een cyclus begint op een ongesteld-dag waarvan de dag ervoor dat niet was.
function cycleInfo(today = todayKey()) {
  const days = bodyData().period.filter((k) => k <= today)
  if (!days.length) return null
  const set = new Set(days)
  const starts = days.filter((k) => !set.has(toKey(addDays(fromKey(k), -1))))
  const last = starts[starts.length - 1]
  const gaps = starts.slice(1).map((k, i) => daysBetween(starts[i], k)).slice(-6)
  return {
    last,
    day: daysBetween(last, today) + 1,
    avg: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
  }
}

function openDaySheet(k) {
  const d = fromKey(k)
  const prev = weightEntries().filter(([x]) => x < k).pop()
  const w = bodyData().weights[k]
  openSheet(
    `
    <form method="dialog" class="day-sheet">
      <h2>${DAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}</h2>
      <button type="button" class="period-toggle" id="period"></button>
      <div class="field">Gewicht
        <div class="weight-row">
          <button type="button" class="iconbtn" data-step="-0.1" aria-label="0,1 kg minder">−</button>
          <input id="weight" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${w != null ? fmtKg(w) : ''}" placeholder="${prev ? fmtKg(prev[1]) : 'bijv. 62,5'}" aria-label="Gewicht in kg" />
          <span class="muted">kg</span>
          <button type="button" class="iconbtn" data-step="0.1" aria-label="0,1 kg meer">+</button>
        </div>
      </div>
      <p class="muted" id="weight-hint">${prev ? `Vorige meting: ${fmtKg(prev[1])} kg op ${shortDate(fromKey(prev[0]))}` : 'Je eerste meting 💛'}</p>
      <div class="actions">
        <button type="button" class="btn" id="day-add">+ Training</button>
        <button type="submit" class="btn primary">Klaar</button>
      </div>
    </form>`,
    () => {
      if (saveWeight() === false) return false
    },
  )
  const toggle = sheet.querySelector('#period')
  const input = sheet.querySelector('#weight')
  const hint = sheet.querySelector('#weight-hint')
  const paint = () => {
    const on = isPeriod(k)
    toggle.classList.toggle('on', on)
    toggle.setAttribute('aria-pressed', String(on))
    toggle.innerHTML = `<span class="pt-ico">${iconOrEmoji('druppel')}</span><span class="pt-text"><strong>Ongesteld</strong><small>${on ? 'Staat aan voor deze dag' : 'Tik om aan te zetten'}</small></span><span class="theme-check" aria-hidden="true">${CHECK_ICON}</span>`
  }
  paint()
  toggle.onclick = () => {
    setPeriod(k, !isPeriod(k))
    save()
    render()
    paint()
  }
  const saved = w
  const prevText = hint.textContent
  // Leeg = geen meting voor deze dag. Ongeldig: melden en niet bewaren.
  function saveWeight() {
    const raw = input.value.trim()
    const v = raw ? parseNum(raw) : null
    if (raw && !(v >= 20 && v <= 300)) {
      hint.textContent = 'Vul je gewicht in kilo in, bijvoorbeeld 62,5.'
      return false
    }
    setWeight(k, v)
    hint.textContent = prevText
    save()
    render()
    return true
  }
  input.addEventListener('change', saveWeight)
  input.addEventListener('input', () => {
    const v = parseNum(input.value)
    if (!input.value.trim() || (v >= 20 && v <= 300)) hint.textContent = prevText
  })
  sheet.querySelectorAll('[data-step]').forEach((b) => {
    b.onclick = () => {
      const base = parseNum(input.value || input.placeholder)
      const v = Math.round(((Number.isFinite(base) ? base : 60) + Number(b.dataset.step)) * 10) / 10
      input.value = fmtKg(v)
      saveWeight()
    }
  })
  sheet.querySelector('form').addEventListener('submit', () => {
    const now = bodyData().weights[k]
    if (now != null && now !== saved) setTimeout(() => showToast(`${fmtKg(now)} kg bewaard 💛`), 0)
  })
  sheet.querySelector('#day-add').onclick = () => {
    if (saveWeight() === false) return
    closeSheet()
    openSessionSheet(null, k)
  }
}

// Gewicht van de laatste 90 dagen: één lijn, het laatste punt met waarde, tik voor een dag.
function weightChart(entries) {
  const lastKey = entries[entries.length - 1][0]
  const from = toKey(addDays(fromKey(lastKey), -89))
  const pts = entries.filter(([k]) => k >= from)
  if (pts.length < 2) return ''
  const W = 320
  const H = 128
  const L = 34
  const R = 50
  const T = 10
  const B = 22
  const vals = pts.map(([, v]) => v)
  let lo = Math.floor(Math.min(...vals))
  let hi = Math.ceil(Math.max(...vals))
  if (hi - lo < 2) {
    lo = Math.floor((lo + hi) / 2 - 1)
    hi = lo + 2
  }
  const t0 = fromKey(pts[0][0]).getTime()
  const span = Math.max(1, fromKey(lastKey).getTime() - t0)
  const x = (k) => L + ((fromKey(k).getTime() - t0) / span) * (W - L - R)
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const f1 = (n) => n.toFixed(1)
  const line = pts.map(([k, v], i) => `${i ? 'L' : 'M'}${f1(x(k))},${f1(y(v))}`).join(' ')
  const area = `${line} L${f1(x(lastKey))},${H - B} L${f1(x(pts[0][0]))},${H - B} Z`
  const mid = (lo + hi) / 2
  const ticks = Number.isInteger(mid) || hi - lo > 4 ? [lo, Math.round(mid), hi] : [lo, hi]
  const end = pts[pts.length - 1]
  const data = pts.map(([k, v]) => [k, v, f1(x(k)), f1(y(v))])
  return `
    <div class="wt-chart" data-pts='${JSON.stringify(data)}'>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewicht van ${shortDate(fromKey(pts[0][0]))} tot ${shortDate(fromKey(lastKey))}: van ${fmtKg(vals[0])} naar ${fmtKg(end[1])} kilo">
        ${ticks.map((v) => `<line class="wt-grid" x1="${L}" x2="${W - R + 8}" y1="${f1(y(v))}" y2="${f1(y(v))}"/><text class="wt-tick" x="${L - 6}" y="${f1(y(v) + 3.5)}" text-anchor="end">${v}</text>`).join('')}
        <path class="wt-area" d="${area}"/>
        <path class="wt-line" d="${line}"/>
        <circle class="wt-end" cx="${f1(x(lastKey))}" cy="${f1(y(end[1]))}" r="4.5"/>
        <text class="wt-label" x="${f1(x(lastKey) + 9)}" y="${f1(y(end[1]) + 4)}">${fmtKg(end[1])}</text>
        <text class="wt-tick" x="${L}" y="${H - 5}">${shortDate(fromKey(pts[0][0]))}</text>
        <text class="wt-tick" x="${W - R}" y="${H - 5}" text-anchor="end">${shortDate(fromKey(lastKey))}</text>
        <line class="wt-cross" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/>
        <circle class="wt-hover" r="4.5" cx="0" cy="0" visibility="hidden"/>
      </svg>
      <div class="wt-tip" hidden><strong></strong><span></span></div>
    </div>`
}

// Tik of veeg over de grafiek: de lijn springt naar de dichtstbijzijnde meting.
function wireWeightChart() {
  const box = view.querySelector('.wt-chart')
  if (!box) return
  const svg = box.querySelector('svg')
  const pts = JSON.parse(box.dataset.pts)
  const cross = svg.querySelector('.wt-cross')
  const dot = svg.querySelector('.wt-hover')
  const tip = box.querySelector('.wt-tip')
  const show = (e) => {
    const r = svg.getBoundingClientRect()
    const vx = ((e.clientX - r.left) / r.width) * 320
    let best = pts[0]
    for (const p of pts) if (Math.abs(p[2] - vx) < Math.abs(best[2] - vx)) best = p
    cross.setAttribute('x1', best[2])
    cross.setAttribute('x2', best[2])
    dot.setAttribute('cx', best[2])
    dot.setAttribute('cy', best[3])
    cross.setAttribute('visibility', 'visible')
    dot.setAttribute('visibility', 'visible')
    tip.querySelector('strong').textContent = `${fmtKg(best[1])} kg`
    tip.querySelector('span').textContent = shortDate(fromKey(best[0]))
    tip.hidden = false
    const left = (best[2] / 320) * r.width
    tip.style.left = `${Math.min(Math.max(left, 40), r.width - 40)}px`
  }
  const hide = () => {
    cross.setAttribute('visibility', 'hidden')
    dot.setAttribute('visibility', 'hidden')
    tip.hidden = true
  }
  svg.addEventListener('pointerdown', show)
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons) show(e)
  })
  svg.addEventListener('pointerleave', hide)
  svg.addEventListener('pointercancel', hide)
}

// Gewicht als eigen kaart: bij Voeding (als die aan staat), anders in de Lichaam-kaart van Overzicht.
function weightTile(k = todayKey()) {
  const ws = weightEntries()
  const last = ws[ws.length - 1]
  let delta = ''
  if (last) {
    const ref = ws.filter(([x]) => daysBetween(x, last[0]) >= 25).pop()
    if (ref) {
      const dv = Math.round((last[1] - ref[1]) * 10) / 10
      delta = `${dv > 0 ? '+' : dv < 0 ? '−' : '±'}${fmtKg(Math.abs(dv))} kg sinds ${shortDate(fromKey(ref[0]))}`
    }
  }
  const that = bodyData().weights[k]
  const label = k === todayKey() ? 'vandaag' : shortDate(fromKey(k))
  return `
        <button type="button" class="body-tile" data-action="day-sheet" data-date="${k}">
          <span class="body-label">${iconOrEmoji('weegschaal')} Gewicht</span>
          <strong>${last ? `${fmtKg(last[1])} kg` : '–'}</strong>
          <span class="muted">${last ? delta || `gemeten op ${shortDate(fromKey(last[0]))}` : 'Tik om in te vullen'}</span>
          <span class="wt-status ${that != null ? 'on' : ''}">${that != null ? `✓ ${label} ingevuld: ${fmtKg(that)} kg` : `${label} nog niet ingevuld · tik hier`}</span>
        </button>`
}

function weightHistory() {
  const ws = weightEntries()
  const list = ws
    .slice()
    .reverse()
    .map(([k, v], i, arr) => {
      const before = arr[i + 1]
      const dv = before ? Math.round((v - before[1]) * 10) / 10 : null
      return `<button type="button" class="wt-row" data-action="day-sheet" data-date="${k}"><span>${shortDate(fromKey(k))}</span><strong>${fmtKg(v)} kg</strong><span class="muted">${dv == null ? '' : `${dv > 0 ? '+' : dv < 0 ? '−' : '±'}${fmtKg(Math.abs(dv))}`}</span></button>`
    })
    .join('')
  return `
      ${ws.length >= 2 ? weightChart(ws) : ''}
      ${ws.length ? `<details class="wt-list"><summary>Alle metingen (${ws.length})</summary>${list}</details>` : ''}`
}

function renderWeightCard(k = todayKey()) {
  return `
    <section class="card body-card">
      <h2>Gewicht</h2>
      ${weightTile(k)}
      ${weightHistory()}
      <p class="muted body-note">Ook in de agenda: tik op een datum. Een ingevuld gewicht zie je daar onder de datum. Dit staat alleen op je telefoon.</p>
    </section>`
}

function renderBodyCard({ gewicht = true } = {}) {
  const today = todayKey()
  const cyc = cycleInfo(today)
  const onToday = isPeriod(today)
  return `
    <section class="card body-card">
      <h2>Lichaam</h2>
      <div class="body-grid ${gewicht ? '' : 'single'}">
        ${gewicht ? weightTile(today) : ''}
        <div class="body-tile cycle">
          <span class="body-label">${iconOrEmoji('druppel')} Cyclus</span>
          <strong>${cyc && cyc.day <= 60 ? `Dag ${cyc.day}` : '–'}</strong>
          <span class="muted">${cyc ? `begonnen op ${shortDate(fromKey(cyc.last))}${cyc.avg ? ` · meestal ${cyc.avg} dagen` : ''}` : 'Nog niets ingevuld'}</span>
        </div>
      </div>
      <label class="body-row">
        <span class="body-label">${iconOrEmoji('druppel')} Vandaag ongesteld</span>
        <input type="checkbox" class="switch period-switch" data-action="period-today" ${onToday ? 'checked' : ''} aria-label="Vandaag ongesteld" />
      </label>
      ${gewicht ? weightHistory() : ''}
      <p class="muted body-note">${gewicht ? 'Tik in de agenda op een datum om je gewicht in te vullen of aan te geven dat je ongesteld bent.' : 'Tik in de agenda op een datum om aan te geven dat je ongesteld bent. Je gewicht staat bij Voeding.'} Dit staat alleen op je telefoon.</p>
    </section>`
}

// ---------- Totalen ----------
// Alles wat Tara bij elkaar gedaan heeft: km, hoogtemeters en opgetilde kilo's.
// Afstand en hoogtemeters komen van het horloge of uit de agenda ("13 km · 60 hm");
// het zijn dus de geplande getallen als het horloge niet gekoppeld is.

const RUN_TYPES = ['hardlopen', 'wedstrijd']
const numberBefore = (s, unit) => {
  const m = `${s.note || ''} ${s.title || ''}`.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${unit}\\b`, 'i'))
  return m ? parseNum(m[1]) : 0
}
const sessionKm = (s) => (s.distance ? s.distance / 1000 : numberBefore(s, 'km'))
const sessionHm = (s) => numberBefore(s, 'hm')

// kg × herhalingen van elke afgevinkte set (sets op tijd tellen niet mee).
function sessionKg(s) {
  let kg = 0
  for (const e of s.log?.exercises || []) {
    if (e.unit === 'sec') continue
    for (const x of e.sets) if (x.done) kg += (parseNum(x.kg) || 0) * (parseInt(x.reps) || 0)
  }
  return kg
}

function totals() {
  const t = { n: 0, min: 0, runs: 0, runKm: 0, walkKm: 0, hm: 0, kg: 0, since: '' }
  for (const s of state.sessions) {
    if (!s.done) continue
    t.n++
    t.min += Number(s.duration) || 0
    if (!t.since || s.date < t.since) t.since = s.date
    if (RUN_TYPES.includes(s.typeId)) {
      t.runs++
      t.runKm += sessionKm(s)
    } else if (s.typeId === 'wandelen') t.walkKm += sessionKm(s)
    t.hm += sessionHm(s)
    t.kg += sessionKg(s)
  }
  return t
}

const nl = (n, dec = 0) => n.toLocaleString('nl-NL', { maximumFractionDigits: dec })
const fmtKm = (km) => nl(km, km < 100 ? 1 : 0)
const times = (x) => nl(x, x < 10 ? 1 : 0)
const many = (x, one, more) => (times(x) === '1' ? `1 ${one}` : `${times(x)} ${more}`)

// Leuke vergelijkingen. Marathon 42,195 km, atletiekbaan 400 m, Domtoren 112 m,
// Eiffeltoren 330 m, Mount Everest 8849 m; gewichten zijn ronde schattingen.
const KG_FUN = [
  { kg: 150000, one: 'blauwe vinvis', more: 'blauwe vinvissen' },
  { kg: 5000, one: 'olifant', more: 'olifanten' },
  { kg: 900, one: 'Fiat 500', more: "Fiat 500's" },
  { kg: 300, one: 'piano', more: "piano's" },
]
function kmFun(km) {
  if (km >= 42.195) return times(km / 42.195) === '1' ? 'een hele marathon' : `${times(km / 42.195)}× een marathon`
  return `${nl(km / 0.4)} rondjes atletiekbaan`
}
function hmFun(hm) {
  if (hm >= 8849) return `${times(hm / 8849)}× de Mount Everest op`
  if (hm >= 330) return `${times(hm / 330)}× de Eiffeltoren op`
  if (hm >= 112) return `${times(hm / 112)}× de Domtoren op`
  return `${nl((hm / 112) * 100)}% van de Domtoren`
}
function kgFun(kg) {
  const f = KG_FUN.find((x) => kg >= x.kg)
  return f ? many(kg / f.kg, f.one, f.more) : `${nl((kg / 300) * 100)}% van een piano`
}

// Eén leuk getal voor in de aanmoediging na het afvinken.
function tickFact(s) {
  const t = totals()
  if (RUN_TYPES.includes(s.typeId)) {
    const km = sessionKm(s)
    const hm = sessionHm(s)
    return km
      ? `+${fmtKm(km)} km${hm ? ` en ${nl(hm)} hm` : ''} · al ${fmtKm(t.runKm)} km gelopen: ${kmFun(t.runKm)} 🏃‍♀️`
      : `Je ${t.runs}e run in Tarapp 🏃‍♀️`
  }
  const kg = sessionKg(s)
  if (kg) return `${nl(kg)} kg verplaatst · samen al ${nl(t.kg)} kg: ${kgFun(t.kg)} 💪`
  const hm = sessionHm(s)
  if (hm) return `+${nl(hm)} hm · al ${nl(t.hm)} hm: ${hmFun(t.hm)} ⛰️`
  return `Training nummer ${t.n} ✓`
}

function renderTotals() {
  const t = totals()
  if (!t.n) {
    return `
    <section class="card totals">
      <h2>Jouw totalen 💛</h2>
      <p class="muted">Vink je eerste training af, dan tellen we hier je kilometers, hoogtemeters en kilo's bij elkaar.</p>
    </section>`
  }
  const tile = (icon, cls, value, dec, label, fun) => `
    <div class="tot">
      <span class="tot-ico ${cls}">${iconOrEmoji(icon)}</span>
      <strong data-count="${Math.round(value * 10 ** dec) / 10 ** dec}" data-dec="${dec}">${nl(value, dec)}</strong>
      <span class="tot-label">${label}</span>
      <em>${fun}</em>
    </div>`
  const hours = fmtMinutes(t.min)
  return `
    <section class="card totals">
      <h2>Jouw totalen 💛</h2>
      <div class="tot-grid">
        ${tile('hardlopen', 't-hardlopen', t.runKm, t.runKm < 100 ? 1 : 0, 'km gelopen', t.runKm ? kmFun(t.runKm) : `${t.runs} ${t.runs === 1 ? 'run' : 'runs'}`)}
        ${tile('klimmen', 't-klimmen', t.hm, 0, 'hoogtemeters', t.hm ? hmFun(t.hm) : 'nog vlak 🙂')}
        ${tile('gym', 't-gym', t.kg, 0, 'kg verplaatst', t.kg ? kgFun(t.kg) : 'vink je sets af bij gym')}
        ${tile('vink', 't-done', t.n, 0, t.n === 1 ? 'training' : 'trainingen', t.min ? `${hours} sporten` : 'goed bezig!')}
      </div>
      <p class="muted tot-note">Sinds ${shortDate(fromKey(t.since))}${t.walkKm ? ` · en ${fmtKm(t.walkKm)} km gewandeld` : ''} · km en hm van je horloge of uit je agenda · piano ≈ 300 kg, Fiat 500 ≈ 900 kg, olifant ≈ 5 ton</p>
    </section>`
}

// Getallen even laten optellen als je het overzicht opent.
function countUp(root) {
  if (reduceMotion()) return
  root.querySelectorAll('[data-count]').forEach((el) => {
    const end = Number(el.dataset.count)
    const dec = Number(el.dataset.dec || 0)
    if (!end) return
    const t0 = performance.now()
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 900)
      el.textContent = nl(end * (1 - (1 - k) ** 3), dec)
      if (k < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  })
}

// ---------- Overzicht ----------

function renderOverview() {
  title.textContent = 'Overzicht'
  const thisWeek = startOfWeek(new Date())
  const weeks = []
  for (let i = 7; i >= 0; i--) {
    const ws = addDays(thisWeek, -7 * i)
    const list = sessionsBetween(toKey(ws), toKey(addDays(ws, 6)))
    weeks.push({ ws, planned: list.length, done: list.filter((s) => s.done).length, current: i === 0 })
  }
  const max = Math.max(1, ...weeks.map((w) => w.planned))
  const bars = weeks
    .map(
      (w) => `
      <div class="bar ${w.current ? 'current' : ''}">
        <span>${w.done}</span>
        <div class="col" style="height:${(w.planned / max) * 100}%">
          <div style="height:${w.planned ? (w.done / w.planned) * 100 : 0}%"></div>
        </div>
        <span>wk ${isoWeek(w.ws)}</span>
      </div>`,
    )
    .join('')

  // Reeks: aaneengesloten weken met minstens één afgevinkte training.
  // De lopende week telt mee als er al iets gedaan is, maar breekt de reeks niet.
  let streak = 0
  for (let i = 0; ; i++) {
    const ws = addDays(thisWeek, -7 * i)
    const any = sessionsBetween(toKey(ws), toKey(addDays(ws, 6))).some((s) => s.done)
    if (any) streak++
    else if (i > 0) break
    if (i > 520) break
  }

  const now = new Date()
  const monthStart = toKey(new Date(now.getFullYear(), now.getMonth(), 1))
  const monthEnd = toKey(new Date(now.getFullYear(), now.getMonth() + 1, 0))
  const monthDone = sessionsBetween(monthStart, monthEnd).filter((s) => s.done)
  const monthMin = monthDone.reduce((sum, s) => sum + (Number(s.duration) || 0), 0)

  const perType = {}
  for (const s of monthDone) {
    const p = (perType[s.typeId] ||= { n: 0, min: 0 })
    p.n++
    p.min += Number(s.duration) || 0
  }
  const rows = Object.entries(perType)
    .sort((a, b) => b[1].n - a[1].n)
    .map(([id, p]) => {
      const t = typeById(id)
      return `<tr><td>${typeIcon(t)}${esc(t.name)}</td><td>${p.n}×</td><td>${fmtMinutes(p.min)}</td></tr>`
    })
    .join('')

  return `
    ${renderTotals()}
    ${renderBodyCard({ gewicht: !voedingTonen() })}
    <section class="card">
      <div class="stat-grid">
        <div><strong>${streak}</strong><span class="muted">weken op rij</span></div>
        <div><strong>${monthDone.length}</strong><span class="muted">gedaan in ${MONTHS[now.getMonth()]}</span></div>
        <div><strong>${fmtMinutes(monthMin)}</strong><span class="muted">deze maand</span></div>
      </div>
    </section>
    <section class="card">
      <h2>Laatste 8 weken</h2>
      <div class="muted">Grijs = gepland, groen = gedaan</div>
      <div class="bars">${bars}</div>
    </section>
    ${renderShinTrend()}
    <section class="card">
      <h2>Per activiteit (${MONTHS[now.getMonth()]})</h2>
      ${rows ? `<table class="types">${rows}</table>` : '<div class="muted">Deze maand nog niets afgevinkt.</div>'}
    </section>`
}

function renderShinTrend() {
  const runs = state.sessions
    .filter((s) => tracksShin(s.typeId) && Number.isInteger(s.shin))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''))
    .slice(-10)
  if (!runs.length) return ''
  const bars = runs
    .map((s) => {
      const d = fromKey(s.date)
      return `
      <div class="bar">
        <span>${s.shin}</span>
        <div class="col shin ${shinClass(s.shin)}" style="height:${Math.max(4, s.shin * 10)}%"></div>
        <span>${d.getDate()}/${d.getMonth() + 1}</span>
      </div>`
    })
    .join('')
  const avg = runs.reduce((n, s) => n + s.shin, 0) / runs.length
  const labels = [...new Set(runs.map(painLabel))]
  return `
    <section class="card">
      <h2>${labels.length === 1 ? labels[0] : 'Pijn'} bij hardlopen</h2>
      <div class="muted">Laatste ${runs.length} run${runs.length === 1 ? '' : 's'} · gemiddeld ${avg.toFixed(1).replace('.', ',')}/10</div>
      <div class="bars" style="grid-template-columns: repeat(${runs.length}, 1fr)">${bars}</div>
    </section>`
}

// ---------- Schema's ----------

function renderSchemas() {
  title.textContent = "Trainingsschema's"
  const items = state.templates
    .map(
      (t) => `
      <div class="list-item tpl-item">
        <button class="grow" data-action="edit-template" data-id="${t.id}">
          <div class="s-title">${esc(t.name)}</div>
          <div class="s-meta">${t.exercises.length} oefeningen · ${esc(t.exercises.map((e) => (e.superset ? '+ ' : '') + e.name).join(', ').replaceAll(', + ', ' + '))}</div>
        </button>
        <button type="button" class="btn tpl-plan" data-action="template-plan" data-id="${t.id}" aria-label="${esc(t.name)} in je agenda zetten">${uico('agenda')}Plannen</button>
      </div>`,
    )
    .join('')
  const lopend = renderBlockCards() + (activePlan() ? renderPlanCard({ ingeklapt: true }) : '')
  return `
    <p class="muted schemas-intro">Maak hier je schema's en zet ze in je agenda. In een training vink je dan per oefening af wat je gedaan hebt.</p>
    <section class="card">
      ${items || '<div class="muted">Nog geen schema\'s. Tik op + om er een te maken.</div>'}
    </section>
    <button type="button" class="btn block" data-action="template-new">+ Nieuw schema</button>
    ${lopend ? `<h3 class="pref-head">In je agenda</h3>${lopend}` : ''}
    <button type="button" class="linkbtn schemas-more" data-action="goto-plannen">Trainingsblok laden of Terug naar 5 km? Dat staat onder Meer ›</button>`
}

// ---------- Meer ----------

// Meer is een overzicht in groepjes, zoals de instellingen op je telefoon. Een rij
// opent een eigen pagina (ui.morePage) met een terugknop, of doet meteen iets.
const MORE_PAGES = {
  thema: { title: 'Thema', render: () => renderThemeCard() },
  weergave: {
    title: 'Weergave',
    render: () => `
      <section class="card">
        ${viewOptions()}
        <p class="muted">Bij Klein, Compact en Schermvullend swipe je naar links of rechts voor de volgende of vorige week. Je kiest dit ook met het knopje naast Week en Maand.</p>
      </section>`,
  },
  activiteiten: { title: 'Activiteiten', render: () => renderTypesCard() },
  horloge: { title: 'Horloge', render: () => renderIcuCard() },
  gegevens: { title: 'Je gegevens', render: () => renderDataCard() },
  installeren: { title: 'Op je beginscherm', render: () => renderInstallCard() },
  herinneringen: { title: 'Herinneringen', render: () => renderRemindersCard() },
  overzicht: { title: 'Overzicht', render: () => renderOverview() },
  account: { title: 'Account', render: () => '<div id="account-root"><p class="muted">Laden…</p></div>' },
  strava: { title: 'Strava', render: () => '<div id="strava-root"><p class="muted">Laden…</p></div>' },
  plannen: {
    title: 'Trainingsplannen',
    render: () => `
      ${renderPlanCard()}
      <section class="card">
        <h2>${uico('doos')}Trainingsblok laden</h2>
        <p class="muted">Heb je een weekschema met krachtschema's als JSON-bestand? Laad het in, dan zet Tarapp alles in je agenda.</p>
        <button class="btn block" data-action="block-load">Trainingsblok laden</button>
      </section>`,
  },
  profiel: { title: 'Profiel', render: () => renderProfielCard() },
  coach: { title: 'Coach', render: () => renderCoachPagina() },
  meldingen: { title: 'Meldingen', render: () => renderMeldingenPagina() },
}

// ---------- Voeding (eigen module in voeding/, pas geladen als je hem opent) ----------
// Hier alleen de ingang, de aan/uit-schakelaar en de back-up. Uit = geen ingang en
// niets geladen; de gegevens (IndexedDB "tarapp-voeding") blijven gewoon staan.
// Met Voeding aan staat Voeding als tweede tab onderin en verhuist Overzicht naar Meer;
// met Voeding uit is alles zoals vroeger.
function renderTabbar() {
  const btn = document.querySelector('.tabbar button:nth-child(2)')
  if (!btn) return
  const id = voedingTonen() ? 'voeding' : 'overzicht'
  if (btn.dataset.tab !== id) {
    btn.dataset.tab = id
    btn.innerHTML = `<span data-icon="${id}">${iconOrEmoji(id)}</span>${id === 'voeding' ? 'Voeding' : 'Overzicht'}`
  }
  // Coach als eigen tab tussen Voeding (of Overzicht) en Schema's, alleen met de koppeling aan.
  const cb = document.querySelector('.tabbar [data-tab="coach"]')
  if (cb) {
    cb.hidden = !coachAan()
    cb.classList.toggle('stip', !cb.hidden && !!coachMod?.stip?.())
  }
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab))
}

// Tab Coach: wat op je wacht, vandaag en de briefing (mountVandaag); daaronder terugkijken en verbinding (mountMeer).
const renderCoachTab = () => {
  title.textContent = 'Coach'
  // Gewicht komt via HealthBridge (Zepp → daily.csv), dus hier geen knop om het in te vullen.
  return `<div id="coach-vandaag"></div><div id="coach-root"><p class="muted">Laden…</p></div>
    <div class="coach-instellingen">
      <button type="button" class="linkbtn" data-action="goto-meer" data-page="coach">Coach instellen</button>
      <button type="button" class="linkbtn" data-action="goto-meer" data-page="meldingen">Herinneringen</button>
    </div>`
}

const renderVoedingTab = () => {
  title.textContent = 'Voeding'
  return '<div id="voeding-root"><p class="muted">Voeding laden…</p></div>'
}

const voedingTonen = () => {
  try {
    return localStorage.getItem('voeding.tonen') !== '0'
  } catch {
    return true
  }
}

function mountVoeding() {
  const el = document.getElementById('voeding-root')
  if (!el) return
  import('./voeding/ui.js')
    .then((m) =>
      m.mount(el, {
        esc,
        sheet,
        openSheet,
        closeSheet,
        showToast,
        setTitle: (t) => (title.textContent = t),
        // Gewicht staat in de gegevens van Tarapp zelf; Voeding toont de kaart en de grafiek.
        gewichtKaart: (k) => renderWeightCard(k),
        naTekenen: () => wireWeightChart(),
        // Het profiel van Tarapp is leidend; Voeding bewaart "persoon" alleen nog als terugval.
        profiel: () => appProfiel(),
        zetProfiel: (p) => zetProfiel(p),
      }),
    )
    .catch(() => {
      el.innerHTML = '<section class="card"><h2>Voeding kan nu niet laden</h2><p class="muted">Controleer je internet en probeer het opnieuw. De rest van Tarapp werkt gewoon.</p></section>'
    })
}

// ---------- Account (eigen module in account/, alleen geladen als je ingelogd bent of de pagina opent) ----------
const accountIngelogd = () => {
  try {
    const s = JSON.parse(localStorage.getItem('tarapp.account'))
    return !!(s?.sessie && s.exp > Date.now())
  } catch {
    return false
  }
}

const accountWachtend = () => {
  try {
    return accountIngelogd() ? Number(JSON.parse(localStorage.getItem('tarapp.account')).wachtend) || 0 : 0
  } catch {
    return 0
  }
}
const accountWaarde = () => {
  const n = accountWachtend()
  return n ? `${n} ${n === 1 ? 'aanvraag' : 'aanvragen'}` : accountIngelogd() ? 'Ingelogd' : ''
}

const accountCtx = () => ({
  esc,
  sheet,
  openSheet,
  closeSheet,
  showToast,
  getState: () => state,
  zetState: (s) => {
    state = normalize({ ...defaultState(), ...s })
    save({ stil: true })
  },
  // Er kwam iets binnen van een ander apparaat: opnieuw tekenen (niet midden in een venster of training).
  naExtern: () => {
    if (!accountIngelogd() || (!sheet.open && !runSession() && !ui.active)) render()
  },
  // Net in- of uitgelogd: inlogscherm weg of terug.
  naInloggen: () => render(),
})

function mountGate() {
  const el = document.getElementById('account-gate')
  import('./account/account.js')
    .then((m) => m.mountGate(el, accountCtx()))
    .catch(() => {
      el.innerHTML = `
        <img class="welcome-logo" src="icons/icon-192.png" alt="" />
        <h1>Tarapp</h1>
        <p class="tagline">Inloggen kan nu niet laden. Controleer je internet en probeer het opnieuw.</p>
        <button class="btn primary block" onclick="location.reload()">Opnieuw proberen</button>`
    })
}

function mountAccount() {
  const el = document.getElementById('account-root')
  if (!el) return
  import('./account/account.js')
    .then((m) => {
      m.mount(el, accountCtx())
      m.start(accountCtx())
    })
    .catch(() => {
      el.innerHTML = '<section class="card"><h2>Account kan nu niet laden</h2><p class="muted">Controleer je internet en probeer het opnieuw.</p></section>'
    })
}

if (accountIngelogd()) import('./account/account.js').then((m) => m.start(accountCtx())).catch(() => {})

// ---------- Strava (eigen module in strava/, pas geladen als het nodig is) ----------
// Een gymtraining met sets op Strava zetten via de Worker. De laatst bekende stand (gekoppeld of niet) staat in
// localStorage 'tarapp.strava', zodat Tarapp zonder netwerk weet of het de knop moet tonen.
const stravaCache = () => {
  try {
    return JSON.parse(localStorage.getItem('tarapp.strava')) || null
  } catch {
    return null
  }
}
const stravaKan = () => accountIngelogd() && !!stravaCache()?.gekoppeld
const laadStrava = () => import('./strava/ui.js')
const stravaCtx = () => ({
  esc,
  sheet,
  openSheet,
  closeSheet,
  showToast,
  save,
  render,
  uico,
  getState: () => state,
  libExercise,
  exerciseKey,
  typeById,
  templateById,
  pickerHtml: exercisePickerHtml,
  wirePicker: wireExercisePicker,
  linkStrava: linkStravaExercise,
})
function openStrava(s) {
  laadStrava()
    .then((m) => m.openZetOpStrava(s, stravaCtx()))
    .catch(() => showToast('Strava kan nu niet laden. Probeer het zo nog eens.'))
}
function mountStrava() {
  const el = document.getElementById('strava-root')
  if (!el) return
  laadStrava()
    .then((m) => m.mountMeer(el, stravaCtx()))
    .catch(() => (el.innerHTML = '<section class="card"><p class="muted">Strava kan nu niet laden. Controleer je internet.</p></section>'))
}

// ---------- Coachkoppeling (eigen module in coach/, alleen geladen als hij aanstaat) ----------
// Uit = coach/ wordt niet geladen en er gaat niets weg; wat lokaal staat (coach.*) blijft bewaard.
// Uitzondering: de pijnvraag met meer plekken (coach/pijn.js, geen netwerk) voor een profiel met meer pijnplekken.
let coachMod = null
const laadCoach = () => import('./coach/ui.js').then((m) => (coachMod = m))
function coachCtx() {
  return {
    esc,
    sheet,
    openSheet,
    closeSheet,
    showToast,
    save,
    render,
    getState: () => state,
    appProfiel,
    painSpots,
    coachAan,
    checkinAan,
    icoon: uico,
    emoji: emojiGekozen(),
    pijl: svgIcon('pijl'),
    sessieRijen: (lijst) => sortSessions(lijst).map((s) => sessionRow(s, { vast: true })).join(''),
    naTekenen: () => fitAgenda(),
    tabStip: () => renderTabbar(),
    // Activiteit uit het plan zorgen dat hij bestaat (standaardlijst eerst, anders die van de coach).
    zorgVoorType: (t) => {
      const x = state.types.find((y) => y.id === t.id)
      if (x) delete x.hidden
      else state.types.push([...defaultState().types, ...PLAN_TYPES].find((y) => y.id === t.id) || { id: t.id, name: t.name, emoji: t.emoji })
    },
  }
}
function startCoach() {
  if (!coachAan() || !accountIngelogd()) return
  laadCoach()
    .then((m) => m.start(coachCtx()))
    .catch(() => {})
}
// Coachblok in de agenda of op Meer → Coach. Is de module er al, dan meteen (geen flits).
function mountCoach(fn, id) {
  const el = document.getElementById(id)
  if (!el) return
  const doe = (m) => el.isConnected && m[fn](el, coachCtx())
  if (coachMod) return doe(coachMod)
  laadCoach()
    .then(doe)
    .catch(() => {
      if (id === 'coach-root') el.innerHTML = '<p class="muted">De coachkoppeling kan nu niet laden. De rest van Tarapp werkt gewoon.</p>'
    })
}
function openCoachPijn(s) {
  import('./coach/pijn.js')
    .then((m) =>
      m.openNaTraining(s, {
        ...coachCtx(),
        naTraining: (sessie, deel) => laadCoach().then((c) => c.naTraining(sessie, deel)),
      }),
    )
    .catch(() => showToast('Dit kan nu niet laden. Probeer het zo nog eens.'))
}
function renderCoachPagina() {
  const aan = coachAan()
  return `
    <section class="card">
      <label class="pref-row">
        <span class="pref-label">Coachkoppeling<small>Het schema van je coach in je agenda; check-ins en status gaan terug</small></span>
        <input type="checkbox" class="switch" data-coach-vlag="coach.aan" ${aan ? 'checked' : ''} aria-label="Coachkoppeling" />
      </label>
      ${
        aan
          ? `<label class="pref-row">
        <span class="pref-label">Ochtend-check-in<small>Kaart bovenaan de tab Coach, vanaf 04:00</small></span>
        <input type="checkbox" class="switch" data-coach-vlag="coach.checkin" ${checkinAan() ? 'checked' : ''} aria-label="Ochtend-check-in" />
      </label>`
          : '<p class="muted">Uit: Tarapp haalt niets op en stuurt niets. Wat al op dit apparaat staat, blijft bewaard.</p>'
      }
    </section>
    ${aan ? '<p class="muted">Je check-in, briefing, berichten en de verbinding staan in de tab Coach onderin.</p>' : ''}`
}
if (accountIngelogd()) startCoach()

// ---------- Meldingen (eigen module meldingen.js; de Worker stuurt ze) ----------
// Stand lezen kan zonder de module te laden (zelfde sleutel als meldingen.js).
function meldingenStand() {
  const std = { aan: false, checkin: { aan: true, tijd: '06:00' }, gewicht: { aan: true, tijd: '06:00' }, werkdag: { aan: true, tijd: '16:15', dagen: 'werkdagen' } }
  try {
    const x = JSON.parse(localStorage.getItem('meldingen.v1') || 'null')
    return x ? { ...std, ...x, checkin: { ...std.checkin, ...x.checkin }, gewicht: { ...std.gewicht, ...x.gewicht }, werkdag: { ...std.werkdag, ...x.werkdag } } : std
  } catch {
    return std
  }
}
const kanMelden = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const TIJDEN = Array.from({ length: 80 }, (_, i) => {
  const m = 4 * 60 + i * 15
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
})
function renderMeldingenPagina() {
  if (!kanMelden()) return '<section class="card"><p>Deze browser kan geen meldingen ontvangen. Zet Tarapp op je beginscherm en open hem vanaf daar.</p></section>'
  if (!accountIngelogd()) return '<section class="card"><p>Meldingen lopen via je account. Log eerst in bij Meer → Account.</p></section>'
  const x = meldingenStand()
  const geblokkeerd = Notification.permission === 'denied'
  const regel = (soort, label, sub) => `
    <div class="melding-rij">
      <label class="pref-row">
        <span class="pref-label">${label}<small>${sub}</small></span>
        <input type="checkbox" class="switch" data-melding="${soort}" ${x[soort].aan ? 'checked' : ''} aria-label="${label}" />
      </label>
      ${x[soort].aan ? `<label class="melding-tijd">Om <select data-melding-tijd="${soort}">${TIJDEN.map((t) => `<option ${t === x[soort].tijd ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
    </div>`
  return `
    <section class="card">
      <label class="pref-row">
        <span class="pref-label">Meldingen op deze telefoon<small>Een herinnering als iets nog niet gedaan is. Al gedaan, ook op je andere telefoon? Dan komt er niets</small></span>
        <input type="checkbox" class="switch" data-melding="aan" ${x.aan ? 'checked' : ''} aria-label="Meldingen" />
      </label>
      ${geblokkeerd ? '<p class="coach-fout">Meldingen zijn geblokkeerd voor Tarapp. Druk lang op het Tarapp-icoon → App-info → Meldingen → aan, en zet ze hier daarna aan.</p>' : ''}
    </section>
    ${
      x.aan
        ? `<section class="card">
      ${coachAan() ? regel('checkin', 'Ochtend-check-in', 'Knie en hielen, als je hem nog niet hebt ingevuld') : ''}
      ${gewichtMeldingAan() ? regel('gewicht', 'Gewicht', 'Even op de weegschaal, als je vandaag nog niets hebt ingevuld') : ''}
      ${coachAan() ? regel('werkdag', 'Werkdag', 'Hoe zwaar was je werkdag? Alleen ma–vr') : ''}
      ${coachAan() && gewichtMeldingAan() ? '<p class="muted">Staan check-in en gewicht op dezelfde tijd, dan krijg je één melding.</p>' : ''}
      ${
        coachAan() || gewichtMeldingAan()
          ? '<button type="button" class="btn block" data-action="melding-test">🔔 Stuur een testmelding</button>'
          : '<p class="muted">Herinneringen zijn er voor de ochtend-check-in en je werkdag. Die horen bij de coachkoppeling (Meer → Coach).</p>'
      }
    </section>`
        : ''
    }`
}
function meldingFout(err, terug) {
  showToast(err?.message || 'Dat lukte niet. Probeer het zo nog eens.')
  if (terug) terug()
  render()
}
view.addEventListener('change', (e) => {
  const soort = e.target.dataset.melding
  const tijdVan = e.target.dataset.meldingTijd
  if (!soort && !tijdVan) return
  import('./meldingen.js')
    .then(async (m) => {
      if (soort === 'aan') {
        if (e.target.checked) {
          await m.zetAan({ coachAan: coachAan(), gewichtAan: gewichtMeldingAan() })
          showToast('Meldingen staan aan 🔔')
        } else {
          await m.zetUit()
          showToast('Meldingen staan uit')
        }
        return render()
      }
      const x = m.instellingen()
      if (soort) x[soort].aan = e.target.checked
      if (tijdVan) x[tijdVan].tijd = e.target.value
      await m.werkBij(x, { coachAan: coachAan(), gewichtAan: gewichtMeldingAan() })
      render()
    })
    .catch((err) => meldingFout(err, () => soort === 'aan' && (e.target.checked = !e.target.checked)))
})
// Coachkoppeling of profiel gewisseld: check-in, werkdag en gewicht gaan mee aan of uit bij de Worker.
function meldingenOpnieuw() {
  if (!meldingenStand().aan || !accountIngelogd()) return Promise.resolve(false)
  return import('./meldingen.js')
    .then((m) => m.werkBij(m.instellingen(), { coachAan: coachAan(), gewichtAan: gewichtMeldingAan() }))
    .then((ok) => ok === true)
    .catch(() => false)
}
// Eenmalig (v54): een profiel zonder gewicht-herinnering stond bij de Worker nog met gewicht aan.
// Opnieuw doorgeven; pas als de Worker het echt heeft (true) niet meer proberen.
if (!gewichtMeldingAan() && meldingenStand().aan) {
  let gedaan = false
  try {
    gedaan = localStorage.getItem('meldingen.gewichtUit') === '1'
  } catch {
    gedaan = true
  }
  if (!gedaan)
    meldingenOpnieuw().then((ok) => {
      if (ok)
        try {
          localStorage.setItem('meldingen.gewichtUit', '1')
        } catch {
          // opslag geblokkeerd: volgende keer opnieuw, kan geen kwaad
        }
    })
}

// Getikt op een melding: naar de juiste plek (coach = tab Coach, gewicht = gewicht van vandaag).
function openDoel(doel) {
  if (doel === 'coach' && coachAan()) {
    ui.tab = 'coach'
    ui.morePage = null
    render()
  } else if (doel === 'gewicht' && gewichtMeldingAan()) {
    if (coachAan()) ui.tab = 'coach'
    render()
    openDaySheet(todayKey())
  }
}
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'tarapp-doel') openDoel(e.data.doel)
})

function renderMore() {
  if (ui.morePage === 'overzicht' && !voedingTonen()) ui.morePage = null
  const page = MORE_PAGES[ui.morePage]
  if (page) {
    title.textContent = page.title
    return `
      <button type="button" class="linkbtn more-back" data-action="more-back">‹ Meer</button>
      ${page.render()}`
  }
  ui.morePage = null
  title.textContent = 'Meer'
  const row = ({ page, action = 'more-page', icon, color, label, sub = '', value = '', warn = false }) => `
    <button type="button" class="pref-row" data-action="${action}" ${page ? `data-page="${page}"` : ''}>
      <span class="pref-ico" style="background:${color}">${svgIcon(icon)}</span>
      <span class="pref-label">${label}${sub ? `<small>${sub}</small>` : ''}</span>
      <span class="pref-value ${warn ? 'warn' : ''}">${esc(value)}</span>
      <span class="pref-chev" aria-hidden="true">›</span>
    </button>`
  const nTypes = state.types.filter((t) => !t.hidden).length
  return `
    <h3 class="pref-head">Uiterlijk</h3>
    <div class="pref-list card">
      ${row({ page: 'thema', icon: 'palet', color: '#f59e0b', label: 'Thema', value: THEMES.find((t) => t.id === themeId()).name })}
      ${row({ page: 'weergave', icon: 'weergave', color: '#0ea5e9', label: 'Weergave van de agenda', value: AGENDA_VIEWS.find((v) => v.id === agendaView()).name })}
      <label class="pref-row">
        <span class="pref-ico" style="background:#f97316">${svgIcon('smiley')}</span>
        <span class="pref-label">Emoji in plaats van icoontjes<small>Zoals 🏃 🧗 🥾 bij je trainingen</small></span>
        <input type="checkbox" class="switch" data-setting="emoji" ${emojiGekozen() ? 'checked' : ''} aria-label="Emoji in plaats van icoontjes" />
      </label>
    </div>
    <h3 class="pref-head">Trainen</h3>
    <div class="pref-list card">
      ${PROF ? row({ page: 'profiel', icon: 'smiley', color: '#db2777', label: 'Profiel', sub: 'Wie gebruikt Tarapp · hartslagzones', value: appProfiel() ? profielNaam() : '' }) : ''}
      ${PROF ? row({ page: 'coach', icon: 'ster', color: '#0d9488', label: 'Coach', sub: 'Coachkoppeling en ochtend-check-in aan of uit', value: coachAan() ? 'Aan' : 'Uit' }) : ''}
      ${voedingTonen() ? row({ page: 'overzicht', icon: 'overzicht', color: '#7c3aed', label: 'Overzicht', sub: 'Je weken, minuten per activiteit, scheenpijn' }) : ''}
      ${accountIngelogd() && stravaCache()?.actief ? row({ page: 'strava', icon: 'strava', color: '#fc4c02', label: 'Strava', sub: 'Gymtrainingen met al je sets op Strava zetten', value: stravaCache()?.gekoppeld ? 'Gekoppeld' : '' }) : ''}
      ${row({ page: 'plannen', icon: 'doos', color: '#0891b2', label: 'Trainingsplannen', sub: 'Terug naar 5 km · trainingsblok laden', value: activePlan() || state.blocks.length ? 'Actief' : '' })}
      ${row({ page: 'activiteiten', icon: 'hardlopen', color: '#ea580c', label: 'Activiteiten', value: String(nTypes) })}
      ${row({ page: 'horloge', icon: 'horloge', color: '#10b981', label: 'Horloge (Zepp)', value: icu ? 'Gekoppeld' : 'Niet gekoppeld' })}
      ${row({ page: 'meldingen', icon: 'bel', color: '#dc2626', label: 'Meldingen', sub: [coachAan() && 'check-in', gewichtMeldingAan() && 'gewicht', coachAan() && 'werkdag'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()).replace(/, ([^,]+)$/, ' en $1') || 'Voor check-in en werkdag (coachkoppeling)', value: meldingenStand().aan ? 'Aan' : '' })}
      ${row({ page: 'herinneringen', icon: 'bel', color: '#ef4444', label: 'Herinneringen', sub: 'Via de Agenda-app van je iPhone', value: state.settings?.reminderLast ? 'Aan' : '' })}
      <label class="pref-row">
        <span class="pref-ico" style="background:#8b5cf6">${svgIcon('stem')}</span>
        <span class="pref-label">Gesproken aanwijzingen<small>Bij intervaltraining</small></span>
        <input type="checkbox" class="switch" data-setting="voice" ${state.settings?.voice === false ? '' : 'checked'} aria-label="Gesproken aanwijzingen bij intervaltraining" />
      </label>
    </div>
    <h3 class="pref-head">Voeding</h3>
    <div class="pref-list card">
      <label class="pref-row">
        <span class="pref-ico" style="background:#16a34a">${svgIcon('voeding')}</span>
        <span class="pref-label">Voeding tonen<small>Als tab onderin; Overzicht staat dan hier onder Meer</small></span>
        <input type="checkbox" class="switch" data-voeding-tonen ${voedingTonen() ? 'checked' : ''} aria-label="Voeding tonen" />
      </label>
    </div>
    <h3 class="pref-head">Je gegevens</h3>
    <div class="pref-list card">
      ${row({ page: 'account', icon: 'telefoon', color: '#4285f4', label: 'Account', sub: 'Inloggen met Google · op al je apparaten', value: accountWaarde(), warn: accountWachtend() > 0 })}
      ${row({ page: 'gegevens', icon: 'doos', color: '#3b82f6', label: 'Back-up en herstellen', sub: accountIngelogd() ? 'Een extra kopie als bestand' : 'Alles staat alleen op deze telefoon', value: ui.persisted === false ? 'Maak er een' : '', warn: ui.persisted === false })}
    </div>
    <h3 class="pref-head">App</h3>
    <div class="pref-list card">
      ${row({ action: 'show-changelog', icon: 'ster', color: '#eab308', label: 'Wat is er nieuw', value: `Versie ${APP_VERSION}` })}
      ${row({ page: 'installeren', icon: 'telefoon', color: '#0f766e', label: 'Op je beginscherm zetten', value: isStandalone() ? 'Gedaan' : '' })}
      ${row({ action: 'force-update', icon: 'herhaal', color: '#64748b', label: 'App bijwerken' })}
      ${row({ action: 'show-welcome', icon: 'hartje', color: '#ec4899', label: 'Welkomstscherm tonen' })}
    </div>
    <p class="muted pref-foot">Tarapp ${APP_VERSION} · met liefde gemaakt voor Tara 💛</p>`
}

function renderTypesCard() {
  const types = state.types
    .filter((t) => !t.hidden)
    .map(
      (t) => `
      <div class="list-item">
        ${typeIcon(t, 'big')}
        <span class="grow">${esc(t.name)}</span>
        <button class="btn danger" data-action="delete-type" data-id="${t.id}" aria-label="${esc(t.name)} verwijderen">✕</button>
      </div>`,
    )
    .join('')
  return `
    <section class="card">
      ${types}
      <form class="inline-form" id="type-form">
        <input name="emoji" placeholder="🤸" maxlength="4" aria-label="Emoji" />
        <input name="name" placeholder="Bijv. Kajakken" required aria-label="Naam" />
        <button class="btn primary" type="submit">Toevoegen</button>
      </form>
    </section>
    <p class="muted">Verwijder je een activiteit die al in je agenda staat, dan houden die trainingen gewoon hun naam.</p>`
}

function renderDataCard() {
  const storage =
    ui.persisted === true
      ? '<p class="muted">✅ Je telefoon ruimt deze gegevens niet zomaar op.</p>'
      : ui.persisted === false
        ? '<p class="muted">' + uico('letop') + 'Je telefoon kan deze gegevens opruimen als hij vol raakt. Zet Tarapp op je beginscherm en maak af en toe een back-up.</p>'
        : ''
  return `
    <section class="card">
      <h2>Back-up</h2>
      <p class="muted">Je trainingen staan alleen op deze telefoon. Met een back-up zet je ze veilig, of over naar een andere telefoon.</p>
      ${storage}
      <div class="actions">
        <button class="btn" data-action="export">Back-up maken</button>
        <button class="btn" data-action="import">Terugzetten</button>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" hidden />
    </section>
    <section class="card">
      <h2>Alles wissen</h2>
      <p class="muted">Haalt alle trainingen, schema's en activiteiten van deze telefoon. Maak eerst een back-up als je twijfelt.</p>
      <button class="btn danger block" data-action="reset">Alles wissen</button>
    </section>`
}

function renderInstallCard() {
  return `
    <section class="card">
      ${isStandalone() ? '<p>✅ Tarapp staat al op je beginscherm.</p>' : ''}
      <ol class="steps">
        <li>Open Tarapp in <strong>Safari</strong>.</li>
        <li>Tik op het deel-icoon (vierkant met pijl omhoog).</li>
        <li>Kies <strong>Zet op beginscherm</strong> en tik op <strong>Voeg toe</strong>.</li>
      </ol>
      <p class="muted">Daarna start Tarapp vanaf je beginscherm, zonder browserbalk, en werkt het ook offline.</p>
    </section>`
}

// ---------- Sheets ----------

// Een open venster is een stap in de geschiedenis: de terugknop van de telefoon sluit het venster
// in plaats van de app.
let sheetInHistory = false

function openSheet(html, onSubmit) {
  sheet.innerHTML = html
  const form = sheet.querySelector('form')
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (onSubmit(new FormData(form), form) !== false) closeSheet()
  })
  // Een vervolgvraag kan in het al geopende venster verschijnen.
  if (!sheet.open) sheet.showModal()
  if (!sheetInHistory) {
    history.pushState({ tarappSheet: true }, '')
    sheetInHistory = true
  }
}

sheet.addEventListener('close', () => {
  // Even wachten: opent er meteen een volgend venster, dan houdt dat dezelfde stap.
  setTimeout(() => {
    if (!sheetInHistory || sheet.open) return
    sheetInHistory = false
    if (history.state?.tarappSheet) history.back()
  }, 0)
})

addEventListener('popstate', () => {
  if (!sheetInHistory) return
  sheetInHistory = false
  if (sheet.open) closeSheet()
})

function closeSheet() {
  sheet.querySelectorAll('.toast').forEach((t) => t.remove())
  sheet.close()
  sheet.innerHTML = ''
}

// Tik op de achtergrond sluit de sheet.
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) closeSheet()
})

function openSessionSheet(session, date, preset = {}) {
  const isNew = !session
  const s = session || {
    typeId: state.types.find((t) => !t.hidden)?.id,
    date: date || todayKey(),
    time: '',
    duration: '',
    templateId: '',
    note: '',
    ...preset,
  }
  const typeOptions = state.types
    .filter((t) => !t.hidden || t.id === s.typeId)
    .map(
      (t) => `
      <label>
        <input type="radio" name="typeId" value="${t.id}" ${t.id === s.typeId ? 'checked' : ''} required />
        <span>${typeIcon(t, 'big')}${esc(t.name)}</span>
      </label>`,
    )
    .join('')
  const tplOptions = state.templates
    .map((t) => `<option value="${t.id}" ${t.id === s.templateId ? 'selected' : ''}>${esc(t.name)}</option>`)
    .join('')
  const sr = simpleRun(s.run)
  openSheet(
    `
    <form method="dialog">
      <h2>${isNew ? 'Training plannen' : 'Training bewerken'}</h2>
      <div class="type-grid">${typeOptions}</div>
      <label class="field">Naam (optioneel)<input name="title" value="${esc(s.title || '')}" placeholder="Bijv. Easy vlak, Heupsessie" autocomplete="off" /></label>
      <div class="row">
        <label class="field">Datum<input type="date" name="date" value="${s.date}" required /></label>
        <label class="field">Tijd<input type="time" name="time" value="${esc(s.time)}" /></label>
      </div>
      <div class="row">
        <label class="field">Duur (min)<input type="number" name="duration" min="0" step="5" inputmode="numeric" value="${esc(s.duration)}" /></label>
        <label class="field">Schema
          <select name="templateId"><option value="">Geen</option>${tplOptions}</select>
        </label>
      </div>
      <div id="run-field" ${isRunType(s.typeId) ? '' : 'hidden'}>
        <div class="field">${uico('hardlopen')}Intervallen <span class="muted">(leeg laten = geen)</span></div>
        ${s.run && !sr ? `<p class="muted">Uit je plan: <strong>${esc(s.run.label)}</strong>. Vul hieronder iets in om dit te vervangen.</p>` : ''}
        <div class="run-grid">
          <label>Herhalingen<input name="runReps" inputmode="numeric" value="${sr ? sr.reps : ''}" placeholder="5" /></label>
          <label>Lopen (min)<input name="runRun" inputmode="decimal" value="${sr ? fmtNum(sr.run) : ''}" placeholder="2" /></label>
          <label>Wandelen (min)<input name="runWalk" inputmode="decimal" value="${sr ? fmtNum(sr.walk) : ''}" placeholder="2" /></label>
        </div>
        <label class="ss-toggle"><input type="checkbox" name="runWarm" ${!s.run || s.run.warmup ? 'checked' : ''} /> 5 min wandelen vooraf en achteraf</label>
      </div>
      <label class="ss-toggle repeat-toggle">
        <input type="checkbox" name="weekly" ${!isNew && seriesOf(session) ? 'checked' : ''} /> ${uico('herhaal')}Elke week herhalen
      </label>
      <label class="field repeat-weeks" id="weeks-field" ${!isNew && seriesOf(session) ? '' : 'hidden'}>Hoeveel weken? <span class="muted">(leeg = tot je stopt)</span>
        <input name="weeks" type="number" inputmode="numeric" min="1" max="104" step="1" placeholder="Tot je stopt" value="${!isNew ? weeksLeft(session) || '' : ''}" />
      </label>
      <label class="field" id="shin-field" ${tracksShin(s.typeId) ? '' : 'hidden'}>${painLabel(s)} (0–10)
        <select name="shin">
          <option value="">Niet ingevuld</option>
          ${Array.from({ length: 11 }, (_, i) => `<option value="${i}" ${s.shin === i ? 'selected' : ''}>${i}${i === 0 ? ' – geen pijn' : i === 10 ? ' – ergst denkbaar' : ''}</option>`).join('')}
        </select>
      </label>
      <label class="field">Notitie<textarea name="note" rows="2" placeholder="Bijv. route, hal, met wie">${esc(s.note)}</textarea></label>
      ${isNew ? '' : planRemoveButton(s)}
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="btn danger" id="del-session">Verwijderen</button>'}
        <button type="button" class="btn" id="cancel">Annuleren</button>
        <button type="submit" class="btn primary">Opslaan</button>
      </div>
    </form>`,
    (fd) => {
      const data = {
        typeId: fd.get('typeId'),
        title: String(fd.get('title') || '').trim() || undefined,
        date: fd.get('date'),
        time: fd.get('time') || '',
        duration: fd.get('duration') ? Number(fd.get('duration')) : '',
        templateId: fd.get('templateId') || '',
        note: (fd.get('note') || '').trim(),
        shin: tracksShin(fd.get('typeId')) && fd.get('shin') !== '' && fd.get('shin') !== null ? Number(fd.get('shin')) : undefined,
      }
      if (isRunType(data.typeId)) {
        const reps = parseInt(fd.get('runReps'))
        const runMin = parseNum(fd.get('runRun'))
        const warm = fd.get('runWarm') === 'on'
        if (reps > 0 && runMin > 0) data.run = makeRun(reps, runMin, parseNum(fd.get('runWalk')) || 0, warm)
        // Een reeks uit het plan die niet in het formulier past: bewaren.
        else if (s.run && !sr) data.run = { ...s.run, warmup: warm ? RUN_WARMUP : 0, cooldown: warm ? RUN_WARMUP : 0 }
        if (data.run && !data.duration) data.duration = Math.round(runTotal(data.run))
      }
      if (!data.run) data.run = undefined
      let target
      if (isNew) {
        target = { id: uid(), ...data, done: false }
        state.sessions.push(target)
        ui.weekStart = startOfWeek(fromKey(data.date))
      } else {
        // Wijziging aan een herhalende training: vragen of de volgende weken meegaan.
        const changes = Object.fromEntries(
          SERIES_FIELDS.filter((k) => JSON.stringify(data[k] ?? '') !== JSON.stringify(session[k] ?? '')).map((k) => [k, data[k]]),
        )
        const dayDelta = daysBetween(session.date, data.date)
        if (seriesOf(session) && fd.get('weekly') === 'on' && (Object.keys(changes).length || dayDelta)) {
          const origDate = session.date
          const weeks = parseInt(fd.get('weeks')) || 0
          askSeriesScope((all) => {
            Object.assign(session, data)
            if (all) applyToFollowing(session, origDate, changes, dayDelta)
            if (weeks !== (weeksLeft(session) || 0)) setWeeks(session, weeks)
            save()
            render()
            if (all) showToast('🔁 Aangepast voor alle volgende weken')
          })
          return false
        }
        target = Object.assign(session, data)
      }
      const wasWeekly = !!seriesOf(target)
      const weekly = fd.get('weekly') === 'on'
      const weeks = parseInt(fd.get('weeks')) || 0
      let message = ''
      if (weekly && !wasWeekly) {
        startWeekly(target, weeks)
        message = weeks > 0 ? `🔁 Herhaalt ${weeks} weken, t/m ${shortDate(fromKey(seriesOf(target).until))}` : '🔁 Komt nu elke week terug'
      } else if (!weekly && wasWeekly) {
        message = stopWeekly(target)
      } else if (weekly && weeks !== (weeksLeft(target) || 0)) {
        message = setWeeks(target, weeks)
      }
      save()
      render()
      if (message && !isNew) {
        // Eerst het venster dicht, anders belandt (en verdwijnt) de melding daarin.
        closeSheet()
        showToast(message)
      }
    },
  )

  sheet.querySelector('#cancel').onclick = closeSheet
  sheet.querySelector('[name="weekly"]').addEventListener('change', (e) => {
    sheet.querySelector('#weeks-field').hidden = !e.target.checked
  })
  sheet.querySelector('.type-grid').addEventListener('change', (e) => {
    sheet.querySelector('#shin-field').hidden = !tracksShin(e.target.value)
    sheet.querySelector('#run-field').hidden = !isRunType(e.target.value)
  })
  const del = sheet.querySelector('#del-session')
  if (del) del.onclick = () => deleteSession(session)
}

// ---------- Actieve training ----------

const isWorkoutSession = (s) => !!(s.templateId || s.typeId === 'gym' || s.log)
const parseNum = (v) => parseFloat(String(v).replace(',', '.'))

// ---------- Oefeningenbibliotheek (oefeningen/bibliotheek.js) ----------

const OEF = globalThis.TarappOefeningen || null
// De Strava-oefening bij een naam: eerst wat je zelf gekoppeld hebt (state.settings.stravaMap, op de
// genormaliseerde naam; de naam in je schema blijft zoals hij is), anders wat de bibliotheek herkent.
function libExercise(name) {
  const n = String(name ?? '').trim()
  if (!OEF || !n) return null
  const code = state.settings?.stravaMap?.[OEF.normaliseer(n)]
  return (code && OEF.opCode(code)) || OEF.zoek(n)
}
// Wat telt als dezelfde oefening: dezelfde Strava-oefening ("Squats" = "Squat"), anders dezelfde naam
// (zonder hoofdletters, leestekens en meervoud-s).
function exerciseKey(name) {
  if (!OEF) return String(name).trim().toLowerCase()
  const o = libExercise(name)
  return o ? `lib:${o.id}` : OEF.sleutel(name)
}
function linkStravaExercise(name, code) {
  if (!OEF || !String(name ?? '').trim()) return
  state.settings.stravaMap = { ...(state.settings.stravaMap || {}), [OEF.normaliseer(name)]: code }
  save()
}
// Onder een oefening in de schema-editor: bij welke Strava-oefening hij hoort, of een knop om die te kiezen.
function stravaLinkHtml(name) {
  if (!OEF || !String(name ?? '').trim()) return ''
  const o = libExercise(name)
  return o
    ? `<span class="muted">Strava: ${esc(o.naam)}</span> <button type="button" class="linkbtn ex-link">wijzig</button> · <button type="button" class="linkbtn ex-detail">ⓘ spieren</button>`
    : '<button type="button" class="linkbtn ex-link">' + uico('link') + 'Kies de Strava-oefening</button>'
}

// ---------- Oefening-detail: spierenkaart en voorbeeldfoto's (oefeningen/lichaam.js, spieren.js) ----------

const SPIER_NAAM = Object.fromEntries((globalThis.TarappSpieren?.SPIEREN || []).map((m) => [m.id, m.naam]))
const spierLijst = (ids) => ids.map((id) => SPIER_NAAM[id] || id).join(', ')

/** Naam, spiergroep, spierenkaart, legenda, foto's en "vorige keer" van een oefening. `naam` mag ook je eigen naam zijn. */
function oefeningDetailHtml(naam, { sessionId = null } = {}) {
  const o = libExercise(naam) || (OEF && OEF.LIJST.find((x) => x.naam === naam)) || null
  if (!o) return `<div class="oef-detail"><p class="muted">"${esc(naam)}" is nog niet gekoppeld aan een Strava-oefening, dus Tarapp weet niet welke spieren hij traint. Koppel hem in je schema met "Kies de Strava-oefening".</p></div>`
  const [prim = [], sec = []] = globalThis.TarappSpieren?.per?.[o.id] || []
  const groep = OEF.GROEPEN.find((g) => g.id === o.groep)?.naam || ''
  const prev = previousExercise(naam, sessionId)
  const fotos = globalThis.TarappFotos?.has(o.id)
    ? `<div class="oef-fotos">${[0, 1].map((k) => `<img src="oefeningen/fotos/${o.id}-${k}.webp" alt="${esc(o.naam)}, ${k ? 'eindpositie' : 'beginpositie'}" loading="lazy" width="480" height="320" onerror="this.remove()" />`).join('')}</div>`
    : ''
  return `
    <div class="oef-detail">
      <div class="oef-detail-kop">
        <strong>${esc(o.naam)}</strong>
        <span class="muted">${[o.ook, groep, o.eenheid === 'sec' ? 'op tijd' : 'herhalingen'].filter(Boolean).map(esc).join(' · ')}</span>
      </div>
      ${fotos}
      ${globalThis.TarappLichaam ? globalThis.TarappLichaam.spierenkaart(o) : ''}
      <p class="oef-legenda">${prim.length ? `<span class="dot p"></span>Vooral: ${esc(spierLijst(prim))}` : ''}${sec.length ? `<br><span class="dot s"></span>Ook: ${esc(spierLijst(sec))}` : ''}</p>
      ${prev ? `<p class="muted">Vorige keer: ${prev.sets.map((x) => esc(fmtSet(x, prev.unit))).join(' · ')}</p>` : ''}
    </div>`
}

function openOefeningDetail(naam, sessionId = null) {
  openSheet(
    `<form method="dialog" class="oef-sheet">
      ${oefeningDetailHtml(naam, { sessionId })}
      <div class="actions"><button type="submit" class="btn primary">Sluiten</button></div>
    </form>`,
    () => {},
  )
}

// Namen voor de suggestielijst: eerst je eigen oefeningen (schema's en logs, ook die niet in de
// bibliotheek staan), dan de bibliotheek. Elke oefening één keer.
function exerciseNameOptions() {
  const seen = new Set()
  const names = []
  const add = (n) => {
    const name = String(n || '').trim()
    const k = name && exerciseKey(name)
    if (!k || seen.has(k)) return
    seen.add(k)
    names.push(libExercise(name)?.naam || name)
  }
  for (const t of state.templates || []) for (const e of t.exercises || []) add(e.name)
  for (const s of state.sessions || []) for (const e of s.log?.exercises || []) add(e.name)
  for (const o of OEF?.LIJST || []) add(o.naam)
  return names
}

const exerciseDatalist = () =>
  `<datalist id="ex-names">${exerciseNameOptions()
    .map((n) => `<option value="${esc(n)}"></option>`)
    .join('')}</datalist>`

// Bladeren per spiergroep: je eigen oefeningen die niet in de bibliotheek staan, dan alle
// bibliotheekoefeningen per groep (eerst de Nederlandse, dan de rest van Strava's lijst), met een zoekveld.
// Pas getekend als iemand op Bladeren tikt (het zijn er ruim 600).
function exercisePickerHtml({ eigen = true } = {}) {
  const own = eigen ? exerciseNameOptions().filter((n) => !libExercise(n)) : []
  const groups = [...(own.length ? [{ id: 'eigen', naam: 'Jouw oefeningen', oefeningen: own.map((n) => ({ naam: n, eenheid: '' })) }] : []), ...(OEF?.perGroep() || [])]
  return `
    <div class="ex-picker">
      <input type="search" class="ex-picker-search" placeholder="Zoek, bijv. row of kuit" aria-label="Zoek een oefening" autocomplete="off" />
      ${groups
        .map(
          (g) => `
        <details class="ex-group" data-group="${esc(g.id)}">
          <summary>${esc(g.naam)} <span class="muted" data-total="${g.oefeningen.length}">${g.oefeningen.length}</span></summary>
          <div class="ex-group-list">${g.oefeningen
            .map((o) => `<button type="button" class="ex-pick${o.vaak ? ' nl' : ''}" data-name="${esc(o.naam)}" data-code="${esc(o.id || '')}" data-zoek="${esc([o.naam, ...(o.alias || [])].join('|'))}">${esc(o.naam)}${o.ook ? ` <span class="muted">· ${esc(o.ook)}</span>` : ''}${o.eenheid === 'sec' ? ' <span class="muted">⏱</span>' : ''}</button>`)
            .join('')}</div>
        </details>`,
        )
        .join('')}
      <p class="muted ex-picker-empty" hidden>Niets gevonden. Typ de naam dan gewoon zelf in.</p>
    </div>`
}

function wireExercisePicker(root, onPick) {
  const norm = (s) => (OEF ? OEF.normaliseer(s) : String(s).toLowerCase())
  const search = root.querySelector('.ex-picker-search')
  search.addEventListener('input', () => {
    const q = norm(search.value)
    let any = false
    for (const g of root.querySelectorAll('.ex-group')) {
      let hits = 0
      for (const b of g.querySelectorAll('.ex-pick')) {
        const show = !q || b.dataset.zoek.split('|').some((n) => norm(n).includes(q))
        b.hidden = !show
        if (show) hits++
      }
      g.hidden = !hits
      const count = g.querySelector('summary .muted')
      count.textContent = q ? `${hits} van ${count.dataset.total}` : count.dataset.total
      g.open = !!q && hits > 0 && hits <= 40
      any ||= hits > 0
    }
    root.querySelector('.ex-picker-empty').hidden = any
  })
  // Lang indrukken (of rechts klikken): de details onder de oefening, met "Kies deze oefening".
  let timer = null
  let lang = false
  const toonDetail = (b) => {
    root.querySelector('.ex-pick-detail')?.remove()
    b.insertAdjacentHTML('afterend', `<div class="ex-pick-detail">${oefeningDetailHtml(b.dataset.name)}<button type="button" class="btn primary block ex-pick-kies">Kies deze oefening</button></div>`)
    root.querySelector('.ex-pick-kies').onclick = () => onPick(b.dataset.name, b.dataset.code || null)
  }
  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.ex-pick')
    lang = false
    clearTimeout(timer)
    if (b) timer = setTimeout(() => ((lang = true), toonDetail(b)), 500)
  })
  for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'scroll']) root.addEventListener(t, () => clearTimeout(timer), true)
  root.addEventListener('contextmenu', (e) => {
    const b = e.target.closest('.ex-pick')
    if (!b) return
    e.preventDefault()
    lang = true
    toonDetail(b)
  })
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.ex-pick')
    if (!b) return
    if (lang) return void (lang = false)
    onPick(b.dataset.name, b.dataset.code || null)
  })
}

// De oefening met dezelfde naam (of dezelfde bibliotheekoefening) uit de meest recente afgeronde training.
function previousExercise(name, sessionId) {
  const n = exerciseKey(name)
  const past = state.sessions
    .filter((s) => s.id !== sessionId && s.log?.endedAt)
    .sort((a, b) => b.log.endedAt - a.log.endedAt)
  for (const s of past) {
    const ex = s.log.exercises.find((e) => exerciseKey(e.name) === n)
    if (ex && ex.sets.some((x) => x.done)) return { ...ex, sets: ex.sets.filter((x) => x.done) }
  }
  return null
}

const restSeconds = () => state.settings?.rest ?? 90

// iOS staat geluid pas toe na een tik; maak de AudioContext aan bij het afvinken.
let audio
function unlockAudio() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume()
  } catch {
    // Geen geluid beschikbaar; de timer werkt ook zonder.
  }
}
function beep(freqs = [880, 880, 1320]) {
  navigator.vibrate?.(freqs.length > 1 ? [200, 100, 200] : 100)
  if (!audio) return
  for (const [i, freq] of freqs.entries()) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const t0 = audio.currentTime + i * 0.25
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.3, t0)
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2)
    osc.connect(gain).connect(audio.destination)
    osc.start(t0)
    osc.stop(t0 + 0.2)
  }
}

// Aftelklok voor een set op tijd: eerst 3 s om in positie te komen.
const HOLD_LEAD_IN = 3
let wakeLock = null
async function keepScreenOn(on) {
  try {
    if (on && !wakeLock) wakeLock = await navigator.wakeLock?.request('screen')
    if (!on && wakeLock) {
      await wakeLock.release()
      wakeLock = null
    }
  } catch {
    // Niet ondersteund: scherm kan op slot gaan, de klok loopt op tijdstempels door.
  }
}

function holdState() {
  const h = ui.hold
  const sinceStart = (Date.now() - h.startAt) / 1000
  if (sinceStart < 0) return { phase: 'lead', left: Math.ceil(-sinceStart) }
  return { phase: 'hold', elapsed: Math.floor(sinceStart), left: Math.max(0, Math.ceil(h.target - sinceStart)) }
}

function renderHoldBar() {
  const bar = document.getElementById('hold-bar')
  if (!bar) return
  bar.hidden = !ui.hold
  if (!ui.hold) return
  const st = holdState()
  bar.classList.toggle('lead', st.phase === 'lead')
  bar.querySelector('span').textContent = st.phase === 'lead' ? `${ui.hold.name} · klaar maken` : ui.hold.name
  bar.querySelector('strong').textContent = st.phase === 'lead' ? String(st.left) : fmtClock(st.left * 1000)
}

// Lopende aftelklok bijhouden (aangeroepen vanuit de klok-interval).
let lastLeadBeep = null
function tickHold() {
  if (!ui.hold) return
  const st = holdState()
  if (st.phase === 'lead' && st.left !== lastLeadBeep) {
    lastLeadBeep = st.left
    beep([660])
  }
  if (st.phase === 'hold' && lastLeadBeep !== 0) {
    lastLeadBeep = 0
    beep([1320])
  }
  if (st.phase === 'hold' && st.left <= 0) finishHold(ui.hold.target)
  renderHoldBar()
}

function finishHold(seconds) {
  const { ex, set } = ui.hold
  ui.hold = null
  lastLeadBeep = null
  keepScreenOn(false)
  const s = activeLog().exercises[ex].sets[set]
  s.reps = String(seconds)
  beep()
  completeSet(ex, set)
}

function renderRestBar() {
  const bar = document.getElementById('rest-bar')
  if (!bar) return
  const left = ui.restEnd ? Math.ceil((ui.restEnd - Date.now()) / 1000) : 0
  bar.hidden = left <= 0
  if (left > 0) bar.querySelector('strong').textContent = fmtClock(left * 1000)
}

const unitLabel = (unit) => (unit === 'sec' ? 'Sec' : 'Herh.')

// Tijd van een oefening: "720" seconden -> "12 min", anders "30 s".
function secText(v) {
  const n = parseInt(v)
  return n >= 60 && n % 60 === 0 && String(n) === String(v).trim() ? `${n / 60} min` : `${v} s`
}

// Eerste getal van een doel als voorstel ("12–15" -> "12", "8 p.z." -> "8").
const firstNumber = (v) => String(v ?? '').trim().match(/^\d+/)?.[0] || ''

// "40×10", of bij seconden "30 s" (met gewicht: "10 kg · 30 s").
function fmtSet(x, unit) {
  if (unit === 'sec') return `${x.kg ? x.kg + ' kg · ' : ''}${x.reps || '–'} s`
  return `${x.kg || '–'} × ${x.reps || '–'}`
}

// Een superset is een rij oefeningen waarvan elke volgende `superset: true` heeft.
function supersetBounds(exs, i) {
  let start = i
  while (start > 0 && exs[start].superset) start--
  let end = i
  while (exs[end + 1]?.superset) end++
  return { start, end }
}

// Oefening i een plek omhoog (dir -1) of omlaag (dir 1) zetten zonder
// supersets uit elkaar te trekken. Binnen een superset wisselt de oefening
// met de buur (de koppelingen blijven op hun plek); aan de rand van een
// superset, of bij een losse oefening, schuift het hele blok langs het
// volgende blok. Geeft de nieuwe index van oefening i terug.
function moveExercise(exs, i, dir) {
  const b = supersetBounds(exs, i)
  const j = i + dir
  if (b.end > b.start && j >= b.start && j <= b.end) {
    ;[exs[i], exs[j]] = [exs[j], exs[i]]
    ;[exs[i].superset, exs[j].superset] = [exs[j].superset, exs[i].superset]
    return j
  }
  const size = b.end - b.start + 1
  if (dir < 0) {
    if (b.start === 0) return i
    const nb = supersetBounds(exs, b.start - 1)
    exs.splice(nb.start, 0, ...exs.splice(b.start, size))
    return i - (nb.end - nb.start + 1)
  }
  if (b.end === exs.length - 1) return i
  const nb = supersetBounds(exs, b.end + 1)
  const shift = nb.end - nb.start + 1
  exs.splice(b.start + shift, 0, ...exs.splice(b.start, size))
  return i + shift
}

function newLogExercise(name, target, opts = {}) {
  const count = Math.max(1, Math.min(20, parseInt(target?.sets) || 3))
  return {
    id: uid(),
    name,
    unit: opts.unit || 'reps',
    superset: !!opts.superset,
    info: opts.info || '',
    section: opts.section || '',
    note: '',
    target: target || null,
    sets: Array.from({ length: count }, () => ({ kg: '', reps: '', note: '', done: false })),
  }
}

function startWorkout(session) {
  if (!session.log) {
    const tpl = session.templateId && templateById(session.templateId)
    session.log = {
      startedAt: Date.now(),
      endedAt: null,
      exercises: tpl
        ? tpl.exercises.map((e, i) =>
            newLogExercise(
              e.name,
              { sets: e.sets, reps: e.reps, weight: e.weight },
              { unit: e.unit, superset: i > 0 && e.superset, info: e.info, section: e.section },
            ),
          )
        : [],
    }
  } else if (session.log.endedAt) {
    // Afgeronde training bekijken/aanpassen: de klok blijft staan.
  }
  save()
  closeSheet()
  ui.active = session.id
  render()
  window.scrollTo(0, 0)
}

function fmtClock(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(sec % 60)}` : `${m}:${pad(sec % 60)}`
}

function workoutElapsed(log) {
  return (log.endedAt || Date.now()) - log.startedAt
}

function renderWorkout(s) {
  const log = s.log
  const tpl = s.templateId && templateById(s.templateId)
  const t = typeById(s.typeId)
  title.textContent = tpl ? tpl.name : t.name
  const doneSets = log.exercises.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0)
  const allSets = log.exercises.reduce((n, e) => n + e.sets.length, 0)
  // Volume zoals Hevy en Strava: kg × herhalingen van de afgevinkte sets.
  const volume = log.exercises.reduce((n, e) => (e.unit === 'sec' ? n : n + e.sets.filter((x) => x.done).reduce((m, x) => m + (parseNum(x.kg) || 0) * (parseInt(x.reps) || 0), 0)), 0)

  // Letters voor supersets (A, B, ...) in volgorde van voorkomen.
  const ssLetter = {}
  let letters = 0
  log.exercises.forEach((ex, i) => {
    const b = supersetBounds(log.exercises, i)
    if (b.end > b.start && i === b.start) ssLetter[i] = String.fromCharCode(65 + letters++)
  })

  const exercises = log.exercises
    .map((ex, i) => {
      const b = supersetBounds(log.exercises, i)
      const inSS = b.end > b.start
      const ssLabel = inSS
        ? `<div class="ss-label">${uico('link')}Superset ${ssLetter[b.start]} · ${i - b.start + 1}/${b.end - b.start + 1}</div>`
        : ''
      const isSec = ex.unit === 'sec'
      const prevEx = previousExercise(ex.name, s.id)
      const prev = prevEx ? prevEx.sets : []
      const tg = ex.target
      const targetReps = tg ? firstNumber(tg.reps) : ''
      const target = tg
        ? String(tg.reps ?? '').trim()
          ? `Doel: ${esc(tg.sets)} × ${isSec ? esc(secText(tg.reps)) : esc(tg.reps)}${tg.weight ? ' · ' + esc(tg.weight) + ' kg' : ''}`
          : `Doel: ${esc(tg.sets)} ${Number(tg.sets) === 1 ? 'set' : 'sets'}`
        : ''
      const rows = ex.sets
        .map((st, j) => {
          const p = prev[j] || prev[prev.length - 1]
          const phKg = p?.kg || tg?.weight || ''
          const phReps = p?.reps || targetReps
          return `
          <div class="set-row ${st.done ? 'done' : ''}" data-ex="${i}" data-set="${j}">
            <button type="button" class="set-no" data-action="wo-set-note" aria-label="Opmerking bij set ${j + 1}">${j + 1}</button>
            <span class="muted prev-cell">${isSec && !st.done ? `<button type="button" class="mini play" data-action="wo-hold" aria-label="Aftellen voor set ${j + 1}">▶</button>` : ''}${prev[j] ? esc(fmtSet(prev[j], ex.unit)) : isSec && !st.done ? '' : '–'}</span>
            <input data-field="kg" inputmode="decimal" enterkeyhint="next" value="${esc(st.kg)}" placeholder="${esc(phKg)}" aria-label="Set ${j + 1} gewicht in kg" />
            <input data-field="reps" inputmode="numeric" enterkeyhint="done" value="${esc(st.reps)}" placeholder="${esc(phReps)}" aria-label="Set ${j + 1} ${isSec ? 'seconden' : 'herhalingen'}" />
            <button type="button" class="check" data-action="wo-set" aria-label="Set ${j + 1} afvinken">${st.done ? CHECK_ICON : ''}</button>
          </div>
          ${st.note ? `<div class="set-note">${uico('bubbel')}${esc(st.note)}</div>` : ''}
          ${prev[j]?.note ? `<div class="set-note prev">Vorige keer: ${esc(prev[j].note)}</div>` : ''}`
        })
        .join('')
      return `
        ${ex.section ? `<h3 class="ex-section">${esc(ex.section)}</h3>` : ''}
        <section class="card wo-ex ${inSS ? 'ss' : ''} ${inSS && i > b.start ? 'ss-cont' : ''} ${inSS && i < b.end ? 'ss-mid' : ''}" data-wo-ex="${i}">
          ${ssLabel}
          <div class="wo-ex-head">
            <h3><button type="button" class="wo-ex-name" data-action="wo-info" data-ex="${i}" aria-label="${esc(ex.name)}: spieren en uitleg">${esc(ex.name)} <span class="info-i" aria-hidden="true">i</span></button></h3>
            <details class="wo-menu">
              <summary aria-label="Meer opties voor ${esc(ex.name)}">⋯</summary>
              <div class="wo-menu-pop" role="menu">
                ${i > 0 ? `<button type="button" role="menuitem" data-action="wo-move" data-ex="${i}" data-dir="-1">▲ Omhoog</button>` : ''}
                ${i < log.exercises.length - 1 ? `<button type="button" role="menuitem" data-action="wo-move" data-ex="${i}" data-dir="1">▼ Omlaag</button>` : ''}
                ${i > 0 ? `<button type="button" role="menuitem" data-action="wo-ss" data-ex="${i}">${uico('link')}${ex.superset ? 'Superset loskoppelen' : 'Superset met vorige'}</button>` : ''}
                <button type="button" role="menuitem" data-action="wo-unit" data-ex="${i}">⇄ ${isSec ? 'Herhalingen' : 'Seconden'} in plaats van ${isSec ? 'seconden' : 'herhalingen'}</button>
                <button type="button" role="menuitem" class="danger-text" data-action="wo-del-ex" data-ex="${i}">✕ Oefening verwijderen</button>
              </div>
            </details>
          </div>
          ${target || ex.info ? `<div class="wo-meta">${[target, ex.info && esc(ex.info)].filter(Boolean).join(' · ')}</div>` : ''}
          ${prevEx?.note ? `<div class="wo-meta">Vorige keer: ${esc(prevEx.note)}</div>` : ''}
          <details class="wo-note" ${ex.note ? 'open' : ''}>
            <summary>${uico('bubbel')}${ex.note ? 'Opmerking' : 'Opmerking toevoegen'}</summary>
            <input class="ex-note" data-field="note" data-ex="${i}" value="${esc(ex.note)}" placeholder="Bijv. rode band, smalle grip" aria-label="Opmerking bij ${esc(ex.name)}" />
          </details>
          <div class="set-row set-head"><span>Set</span><span>Vorige</span><span>kg</span><button type="button" class="unit-btn" data-action="wo-unit" data-ex="${i}" aria-label="Wissel tussen herhalingen en seconden">${unitLabel(ex.unit)} ⇄</button><span></span></div>
          ${rows}
          <div class="wo-set-actions">
            <button type="button" class="linkbtn" data-action="wo-add-set" data-ex="${i}">+ Set</button>
            ${ex.sets.length > 1 ? `<button type="button" class="linkbtn muted-link" data-action="wo-del-set" data-ex="${i}">− Set</button>` : ''}
          </div>
        </section>`
    })
    .join('')

  return `
    <div class="wo-head">
      <button class="iconbtn" data-action="wo-back" aria-label="Terug naar agenda">‹</button>
      <div class="wo-stats">
        <div><small>Tijd</small><strong id="wo-timer">${fmtClock(workoutElapsed(log))}</strong></div>
        <div><small>Volume</small><strong>${fmtNum(Math.round(volume))} kg</strong></div>
        <div><small>Sets</small><strong>${doneSets}/${allSets}</strong></div>
      </div>
      <button class="btn primary" data-action="wo-finish">${log.endedAt ? 'Opslaan' : 'Afronden'}</button>
    </div>
    <div class="progress wo-progress" aria-hidden="true"><div style="width:${allSets ? Math.round((doneSets / allSets) * 100) : 0}%"></div></div>
    ${
      restsAfterSets(s)
        ? `<div class="rest-setting">
      <span>${uico('timer')}Rust na elke set</span>
      <button type="button" class="iconbtn" data-action="wo-rest" data-delta="-15" aria-label="15 seconden korter">−</button>
      <strong>${fmtClock(restSeconds() * 1000)}</strong>
      <button type="button" class="iconbtn" data-action="wo-rest" data-delta="15" aria-label="15 seconden langer">+</button>
    </div>`
        : '<p class="muted hint">Doorlopend, zonder rusttimer tussen de onderdelen.</p>'
    }
    ${exercises || '<p class="muted">Nog geen oefeningen. Voeg er hieronder een toe.</p>'}
    <button class="btn block" data-action="wo-add-ex">+ Oefening toevoegen</button>
    <button class="linkbtn wo-discard" data-action="wo-discard">${log.endedAt ? 'Log wissen' : 'Training annuleren'}</button>
    <div class="rest-bar hold-bar" id="hold-bar" hidden>
      <span></span>
      <strong></strong>
      <button type="button" class="btn" data-action="wo-hold-cancel" aria-label="Aftellen annuleren">✕</button>
      <button type="button" class="btn primary" data-action="wo-hold-stop">Stop</button>
    </div>
    <div class="rest-bar" id="rest-bar" hidden>
      <span>Rust</span>
      <strong></strong>
      <button type="button" class="btn" data-action="wo-rest-adjust" data-delta="-15">−15</button>
      <button type="button" class="btn" data-action="wo-rest-adjust" data-delta="15">+15</button>
      <button type="button" class="btn primary" data-action="wo-rest-skip">Klaar</button>
    </div>`
}

// Lopende klok in de workout-weergave.
setInterval(() => {
  const el = document.getElementById('wo-timer')
  const s = ui.active && state.sessions.find((x) => x.id === ui.active)
  if (el && s?.log && !s.log.endedAt) el.textContent = fmtClock(workoutElapsed(s.log))
  if (ui.restEnd && Date.now() >= ui.restEnd) {
    ui.restEnd = null
    beep()
  }
  renderRestBar()
  tickHold()
  tickRun()
}, 250)

// Set afvinken en daarna rust starten, of in een superset doorgaan naar de
// volgende oefening (rust pas na de laatste oefening van de ronde).
// Routines en warming-ups zijn één doorlopend geheel: daar geen rust tussen de onderdelen.
const NO_REST_TYPES = ['routine', 'warming']
const restsAfterSets = (s) => !NO_REST_TYPES.includes(s?.typeId)

function completeSet(i, j) {
  const exs = activeLog().exercises
  exs[i].sets[j].done = true
  const { end } = supersetBounds(exs, i)
  const nextInSuperset = i < end ? i + 1 : null
  const session = state.sessions.find((x) => x.id === ui.active)
  if (nextInSuperset === null && restSeconds() > 0 && restsAfterSets(session)) {
    unlockAudio()
    ui.restEnd = Date.now() + restSeconds() * 1000
  }
  save()
  render()
  renderRestBar()
  celebrate(view.querySelector(`.set-row[data-ex="${i}"][data-set="${j}"] .check`))
  if (nextInSuperset !== null) {
    const k = Math.min(j, exs[nextInSuperset].sets.length - 1)
    view
      .querySelector(`.set-row[data-ex="${nextInSuperset}"][data-set="${k}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
}

function activeLog() {
  return state.sessions.find((s) => s.id === ui.active)?.log
}

const workoutActions = {
  'wo-back': () => {
    ui.restEnd = null
    if (ui.hold) workoutActions['wo-hold-cancel']()
    ui.active = null
    render()
  },
  'wo-set': (el) => {
    const row = el.closest('.set-row')
    const set = activeLog().exercises[row.dataset.ex].sets[row.dataset.set]
    if (!set.done) {
      // Leeg veld = de voorgestelde waarde (vorige keer / doel) overnemen.
      for (const input of row.querySelectorAll('input')) {
        if (!input.value && input.placeholder) set[input.dataset.field] = input.placeholder
      }
    }
    if (set.done) {
      set.done = false
      save()
      render()
      return
    }
    completeSet(Number(row.dataset.ex), Number(row.dataset.set))
  },
  'wo-hold': (el) => {
    const row = el.closest('.set-row')
    const i = Number(row.dataset.ex)
    const ex = activeLog().exercises[i]
    const input = row.querySelector('[data-field="reps"]')
    const target = parseInt(input.value || input.placeholder) || 30
    const kg = row.querySelector('[data-field="kg"]')
    if (!kg.value && kg.placeholder) ex.sets[row.dataset.set].kg = kg.placeholder
    unlockAudio()
    keepScreenOn(true)
    ui.restEnd = null
    lastLeadBeep = null
    ui.hold = { ex: i, set: Number(row.dataset.set), target, startAt: Date.now() + HOLD_LEAD_IN * 1000, name: ex.name }
    renderRestBar()
    renderHoldBar()
  },
  'wo-hold-stop': () => {
    if (!ui.hold) return
    const st = holdState()
    // Tijdens het klaarmaken stoppen = annuleren; anders de volgehouden tijd bewaren.
    if (st.phase === 'lead') return workoutActions['wo-hold-cancel']()
    finishHold(st.elapsed)
  },
  'wo-hold-cancel': () => {
    ui.hold = null
    lastLeadBeep = null
    keepScreenOn(false)
    renderHoldBar()
  },
  'wo-move': (el) => {
    const exs = activeLog().exercises
    const j = moveExercise(exs, Number(el.dataset.ex), Number(el.dataset.dir))
    save()
    render()
    view.querySelector(`[data-wo-ex="${j}"]`)?.scrollIntoView({ block: 'nearest' })
  },
  'wo-info': (el) => openOefeningDetail(activeLog().exercises[el.dataset.ex].name, ui.active),
  'wo-ss': (el) => {
    const ex = activeLog().exercises[el.dataset.ex]
    ex.superset = !ex.superset
    save()
    render()
  },
  'wo-unit': (el) => {
    const ex = activeLog().exercises[el.dataset.ex]
    ex.unit = ex.unit === 'sec' ? 'reps' : 'sec'
    save()
    render()
  },
  'wo-set-note': (el) => {
    const row = el.closest('.set-row')
    const set = activeLog().exercises[row.dataset.ex].sets[row.dataset.set]
    const note = prompt(`Opmerking bij set ${Number(row.dataset.set) + 1}`, set.note || '')
    if (note === null) return
    set.note = note.trim()
    save()
    render()
    renderRestBar()
  },
  'wo-rest': (el) => {
    state.settings ||= {}
    state.settings.rest = Math.max(0, Math.min(600, restSeconds() + Number(el.dataset.delta)))
    save()
    render()
    renderRestBar()
  },
  'wo-rest-adjust': (el) => {
    if (!ui.restEnd) return
    ui.restEnd += Number(el.dataset.delta) * 1000
    if (ui.restEnd <= Date.now()) ui.restEnd = null
    renderRestBar()
  },
  'wo-rest-skip': () => {
    ui.restEnd = null
    renderRestBar()
  },
  'wo-add-set': (el) => {
    const ex = activeLog().exercises[el.dataset.ex]
    const last = ex.sets[ex.sets.length - 1]
    ex.sets.push({ kg: last?.kg || '', reps: last?.reps || '', note: '', done: false })
    save()
    render()
  },
  'wo-del-set': (el) => {
    activeLog().exercises[el.dataset.ex].sets.pop()
    save()
    render()
  },
  'wo-add-ex': () => {
    openSheet(
      `
      <form method="dialog">
        <h2>Oefening toevoegen</h2>
        <label class="field">Naam<input name="exName" list="ex-names" required autocomplete="off" placeholder="Begin te typen, bijv. Squat" /></label>
        ${exerciseDatalist()}
        <button type="button" class="linkbtn" id="browse-ex">${uico('boek')}Bladeren per spiergroep</button>
        <div id="ex-picker-slot"></div>
        <div class="actions">
          <button type="button" class="btn" id="cancel">Annuleren</button>
          <button type="submit" class="btn primary">Toevoegen</button>
        </div>
      </form>`,
      (fd) => {
        const name = String(fd.get('exName') || '').trim()
        if (!name) return false
        addExercise(name)
      },
    )
    const addExercise = (name) => {
      const lib = libExercise(name)
      activeLog().exercises.push(newLogExercise(name, null, { unit: lib?.eenheid }))
      save()
      render()
      window.scrollTo(0, document.body.scrollHeight)
    }
    sheet.querySelector('#cancel').onclick = closeSheet
    sheet.querySelector('#browse-ex').onclick = (e) => {
      e.target.hidden = true
      const slot = sheet.querySelector('#ex-picker-slot')
      slot.innerHTML = exercisePickerHtml()
      wireExercisePicker(slot, (name) => {
        closeSheet()
        addExercise(name)
      })
      slot.querySelector('.ex-picker-search').focus()
    }
    sheet.querySelector('[name="exName"]').focus()
  },
  'wo-del-ex': (el) => {
    const log = activeLog()
    if (!confirm(`"${log.exercises[el.dataset.ex].name}" uit deze training halen?`)) return
    log.exercises.splice(el.dataset.ex, 1)
    if (log.exercises[0]) log.exercises[0].superset = false
    save()
    render()
  },
  'wo-finish': () => {
    const s = state.sessions.find((x) => x.id === ui.active)
    const justFinished = !s.log.endedAt
    if (!s.log.endedAt) {
      const anyDone = s.log.exercises.some((e) => e.sets.some((x) => x.done))
      if (!anyDone && !confirm('Je hebt nog geen sets afgevinkt. Toch afronden?')) return
      s.log.endedAt = Date.now()
      s.duration = Math.max(1, Math.round(workoutElapsed(s.log) / 60000))
      s.done = true
    }
    save()
    ui.restEnd = null
    ui.active = null
    render()
    if (justFinished) afterTick(s, true)
    // "Zet op Strava?": alleen als Strava gekoppeld is en er iets is afgevinkt. Nooit vanzelf versturen.
    if (justFinished && stravaKan() && state.settings?.strava?.vragen !== false && s.log.exercises.some((e) => e.sets.some((x) => x.done)))
      setTimeout(() => !sheet.open && openStrava(s), reduceMotion() ? 0 : 1200)
  },
  'wo-discard': () => {
    const s = state.sessions.find((x) => x.id === ui.active)
    const msg = s.log.endedAt
      ? 'Alle gelogde sets van deze training wissen?'
      : 'Training annuleren? Ingevulde sets gaan verloren.'
    if (!confirm(msg)) return
    delete s.log
    if (s.done) s.done = false
    save()
    ui.active = null
    render()
  },
}

function openWorkoutSheet(s) {
  const t = typeById(s.typeId)
  const tpl = s.templateId && templateById(s.templateId)
  const d = fromKey(s.date)
  const when = [`${DAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}`, s.time, s.duration ? fmtMinutes(Number(s.duration)) : '']
    .filter(Boolean)
    .join(' · ')
  let summary = ''
  if (s.log) {
    let volume = 0
    summary = s.log.exercises
      .map((e) => {
        const done = e.sets.filter((x) => x.done)
        if (e.unit !== 'sec') for (const x of done) volume += (parseNum(x.kg) || 0) * (parseInt(x.reps) || 0)
        const sets = done.map((x) => esc(fmtSet(x, e.unit))).join(', ')
        const notes = [e.note, ...done.map((x, i) => (x.note ? `set ${i + 1}: ${x.note}` : ''))].filter(Boolean)
        return `<div class="ex"><span class="grow">${esc(e.name)}<br><span class="muted">${sets || 'geen sets afgevinkt'}</span>${notes.length ? `<br><span class="muted">💬 ${esc(notes.join(' · '))}</span>` : ''}</span></div>`
      })
      .join('')
    if (volume) summary += `<p class="muted">Totaal volume: ${Math.round(volume).toLocaleString('nl-NL')} kg</p>`
  } else if (tpl) {
    summary =
      (tpl.note ? `<p class="tpl-note">${uico('bubbel')}${esc(tpl.note)}</p>` : '') +
      tpl.exercises
        .map(
          (e) =>
            `${e.section ? `<div class="ex-section small">${esc(e.section)}</div>` : ''}<div class="ex"><span class="grow">${e.superset ? uico('link') : ''}${esc(e.name)}<br><span class="muted">${String(e.reps ?? '').trim() ? `${esc(e.sets)} × ${e.unit === 'sec' ? esc(secText(e.reps)) : esc(e.reps)}` : `${esc(e.sets)} ${Number(e.sets) === 1 ? 'set' : 'sets'}`}${e.weight ? ' · ' + esc(e.weight) + ' kg' : ''}${e.info ? ' · ' + esc(e.info) : ''}</span></span></div>`,
        )
        .join('')
  }
  const startLabel = !s.log ? '▶ Training starten' : s.log.endedAt ? 'Log bekijken / aanpassen' : '▶ Doorgaan met training'
  openSheet(
    `
    <form method="dialog">
      <h2 class="with-ico">${typeIcon(t)}${s.title ? esc(s.title) : `${esc(t.name)}${tpl ? ' · ' + esc(tpl.name) : ''}`}</h2>
      <p class="muted">${s.title && tpl ? `${esc(tpl.name)} · ` : ''}${esc(when)}${s.note ? '<br>' + esc(s.note) : ''}</p>
      ${summary}
      ${s.log?.endedAt && (s.strava || stravaKan()) ? '<div id="strava-stand"></div>' : ''}
      <p></p>
      <button type="button" class="btn primary block" id="start">${startLabel}</button>
      ${planRemoveButton(s)}
      ${coachStatusKnop(s)}
      <div class="actions">
        <button type="button" class="btn" id="edit">Bewerken</button>
        <button type="button" class="btn" id="cancel">Sluiten</button>
      </div>
    </form>`,
    () => {},
  )
  sheet.querySelector('#start').onclick = () => startWorkout(s)
  const stravaEl = sheet.querySelector('#strava-stand')
  if (stravaEl)
    laadStrava()
      .then((m) => {
        if (!stravaEl.isConnected) return
        stravaEl.innerHTML = m.standHtml(s, esc)
        stravaEl.querySelector('#strava-zet')?.addEventListener('click', () => m.openZetOpStrava(s, stravaCtx()))
      })
      .catch(() => {})
  koppelCoachStatus(s)
  sheet.querySelector('#edit').onclick = () => {
    closeSheet()
    openSessionSheet(s)
  }
  sheet.querySelector('#cancel').onclick = closeSheet
}

// "easy vlak · enkelbalans · 5 km" -> tekst "easy vlak · enkelbalans" en het getal 5 km.
function splitNote(note) {
  const text = []
  const stats = []
  for (const part of String(note || '').split(/\s+·\s+/).map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+(?:[.,]\d+)?)\s*(km|hm|m|min)$/i)
    if (m) stats.push({ value: m[1], unit: m[2].toLowerCase() })
    else text.push(part)
  }
  return { text: text.join(' · '), stats }
}

// Overzicht van een training zonder schema of intervallen (een run, wandeling,
// klimtraining, wedstrijd ...): net als bij gym eerst rustig zien wat het is,
// met één grote knop om af te vinken. Het formulier zit onder "Bewerken".
// "Niet gedaan of anders?" bij een training uit het coachplan: knop (in elk detailvenster) en wat hij doet.
function coachStatusKnop(s) {
  if (s.bron !== 'coach' || !coachAan()) return ''
  const details = s.coachInfo?.details ? `<p class="detail-what coach-details">${esc(s.coachInfo.details)}</p>` : ''
  return `${details}<button type="button" class="btn block" id="coach-status">${uico('schemas')}${s.coachStatus ? 'Status voor de coach aanpassen' : 'Niet gedaan of anders? Laat het de coach weten'}</button>`
}
function koppelCoachStatus(s) {
  sheet.querySelector('#coach-status')?.addEventListener('click', () =>
    laadCoach()
      .then((m) => m.openStatus(s, coachCtx()))
      .catch(() => showToast('De coachmodule laadt niet. Heb je verbinding?')),
  )
}

function openSessionDetail(s) {
  const t = typeById(s.typeId)
  const d = fromKey(s.date)
  const when = [`${DAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}`, s.time].filter(Boolean).join(' · ')
  const { text, stats } = splitNote(s.note)
  if (s.duration && !s.done && !stats.some((x) => x.unit === 'min')) stats.push({ value: String(s.duration), unit: 'min' })
  const block = s.blockId && blockById(s.blockId)
  const bw = block && blockWeekAt(startOfWeek(d))
  const race = block?.race?.datum === s.date ? block.race : null
  const badges =
    (s.planId ? ' <span class="plan-badge">5K</span>' : '') + (s.blockWeek ? ` <span class="block-badge">${esc(s.blockWeek)}</span>` : '')
  const doneLine = [
    '✓ Gedaan',
    s.duration ? fmtMinutes(Number(s.duration)) : '',
    s.distance ? `${fmtNum(Math.round(s.distance / 100) / 10)} km` : '',
    s.icuId ? '⌚ van je horloge' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const gids = !s.done && gidsVoor(s)
  const gidsBusy = s.gids && s.runLog && !s.runLog.endedAt
  const pain = tracksShin(s.typeId)
    ? Number.isInteger(s.shin)
      ? `<button type="button" class="btn block" id="pain">${uico('been')}${painLabel(s)} <span class="shin-badge ${shinClass(s.shin)}">${s.shin}/10</span> · aanpassen</button>`
      : `<button type="button" class="btn block" id="pain">${uico('been')}${painLabel(s)} invullen</button>`
    : ''
  openSheet(
    `
    <form method="dialog">
      <h2 class="with-ico">${typeIcon(t)}${esc(s.title || t.name)}${badges}</h2>
      <p class="muted">${s.title ? `${esc(t.name)} · ` : ''}${esc(when)}${seriesOf(s) ? ' · ' + uico('herhaal') + 'elke week' + (seriesOf(s).until ? ` t/m ${shortDate(fromKey(seriesOf(s).until))}` : '') : ''}</p>
      ${
        race
          ? `<div class="race-box">${uico('wedstrijd')}<strong>${esc(raceText(race).line)}</strong><br>${esc(raceText(race).when)}${race.voorspeld ? ` · voorspeld ${esc(race.voorspeld)}` : ''}${race.doel ? `<br><span class="muted">${esc(race.doel)}</span>` : ''}</div>`
          : ''
      }
      ${text ? `<p class="detail-what">${esc(text)}</p>` : ''}
      ${stats.length ? `<div class="detail-stats">${stats.map((x) => `<div><strong>${esc(x.value)}</strong><span>${esc(x.unit)}</span></div>`).join('')}</div>` : ''}
      ${bw && bw.block === block ? `<p class="block-week">${uico('schemas')}Deze week: ${esc(blockWeekText(bw.week))}</p>` : ''}
      ${
        s.done
          ? `<p class="detail-done">${esc(doneLine)}</p>${pain}<button type="button" class="linkbtn" id="untick">↩︎ Toch niet gedaan</button>`
          : `${s.typeId === 'mediteren' ? '<button type="button" class="btn primary block" id="meditate">🪷 Meditatie starten</button><p></p>' : ''}${gids ? gidsBlok(gids, gidsBusy) : ''}<button type="button" class="btn ${s.typeId === 'mediteren' || gids ? '' : 'primary'} block" id="tick">✓ Afvinken</button>`
      }
      ${planRemoveButton(s)}
      ${coachStatusKnop(s)}
      <div class="actions">
        <button type="button" class="btn" id="edit">Bewerken</button>
        <button type="button" class="btn" id="cancel">Sluiten</button>
      </div>
    </form>`,
    () => {},
  )
  sheet.querySelector('#meditate')?.addEventListener('click', () => openMeditation(s))
  sheet.querySelector('#gids-start')?.addEventListener('click', () => {
    if (!gidsBusy) s.gids = gids
    startRun(s)
  })
  sheet.querySelector('#tick')?.addEventListener('click', () => {
    s.done = true
    save()
    closeSheet()
    render()
    afterTick(s)
  })
  sheet.querySelector('#untick')?.addEventListener('click', () => {
    s.done = false
    save()
    render()
    openSessionDetail(s)
  })
  sheet.querySelector('#pain')?.addEventListener('click', () => openShinSheet(s))
  koppelCoachStatus(s)
  sheet.querySelector('#edit').onclick = () => {
    closeSheet()
    openSessionSheet(s)
  }
  sheet.querySelector('#cancel').onclick = closeSheet
}

// ---------- Mediteren ----------
// Rustige timer: kies de minuten, een zachte gong bij begin en eind, daarna afgevinkt.
// Loopt op tijdstempels, dus klopt ook als de telefoon even op slot gaat.

function gong(times = 1) {
  navigator.vibrate?.(times > 1 ? [300, 200, 300] : 300)
  if (!audio) return
  for (let i = 0; i < times; i++) {
    const t0 = audio.currentTime + i * 1.6
    for (const [freq, vol] of [[396, 0.22], [792, 0.06], [1188, 0.03]]) {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.5)
      osc.connect(gain).connect(audio.destination)
      osc.start(t0)
      osc.stop(t0 + 3.6)
    }
  }
}

function openMeditation(s) {
  let minutes = Number(s.duration) || 10
  let endAt = null // tijdstip waarop de meditatie klaar is
  let left = null // ms over tijdens een pauze
  let timer = null
  const R = 88
  const C = 2 * Math.PI * R
  openSheet(
    `
    <form method="dialog" class="med">
      <h2>🪷 Mediteren</h2>
      <div class="med-chips" id="med-chips">
        ${[3, 5, 10, 15, 20, 30].map((m) => `<button type="button" class="chip ${m === minutes ? 'on' : ''}" data-min="${m}">${m} min</button>`).join('')}
      </div>
      <div class="med-ring">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="${R}" class="med-track"/>
          <circle cx="100" cy="100" r="${R}" class="med-fill" id="med-fill" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="0"/>
        </svg>
        <div class="med-time"><strong id="med-time"></strong><span id="med-sub">Adem rustig in en uit</span></div>
      </div>
      <div class="actions">
        <button type="button" class="btn" id="med-stop">Stoppen</button>
        <button type="button" class="btn primary" id="med-go">▶ Start</button>
      </div>
    </form>`,
    () => false,
  )
  const timeEl = sheet.querySelector('#med-time')
  const subEl = sheet.querySelector('#med-sub')
  const fill = sheet.querySelector('#med-fill')
  const go = sheet.querySelector('#med-go')
  const chips = sheet.querySelector('#med-chips')
  const total = () => minutes * 60000
  const paint = () => {
    const rest = endAt ? Math.max(0, endAt - Date.now()) : left ?? total()
    timeEl.textContent = fmtClock(rest + 999)
    fill.setAttribute('stroke-dashoffset', ((1 - rest / total()) * C).toFixed(1))
    if (endAt && rest <= 0) finish()
  }
  const stopTimer = () => {
    clearInterval(timer)
    timer = null
    keepScreenOn(false)
  }
  const finish = () => {
    stopTimer()
    endAt = null
    gong(2)
    s.done = true
    s.duration = minutes
    save()
    closeSheet()
    render()
    afterTick(s)
  }
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('[data-min]')
    if (!b || endAt || left != null) return
    minutes = Number(b.dataset.min)
    chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === b))
    paint()
  })
  go.onclick = () => {
    unlockAudio()
    if (endAt) {
      // Pauze
      left = endAt - Date.now()
      endAt = null
      stopTimer()
      go.textContent = '▶ Verder'
      subEl.textContent = 'Gepauzeerd'
      return
    }
    if (left == null) gong(1)
    endAt = Date.now() + (left ?? total())
    left = null
    chips.hidden = true
    go.textContent = '❚❚ Pauze'
    subEl.textContent = 'Adem rustig in en uit'
    keepScreenOn(true)
    timer = setInterval(paint, 250)
  }
  sheet.querySelector('#med-stop').onclick = () => {
    stopTimer()
    closeSheet()
  }
  // Venster dicht (tik ernaast): timer stoppen.
  sheet.addEventListener('close', stopTimer, { once: true })
  paint()
}

function openShinSheet(s) {
  // Meer plekken (Oscar) of de coachkoppeling aan: de uitgebreide vraag uit coach/pijn.js. Tara: precies zoals altijd.
  if (painSpots(s).length > 1 || coachAan()) return openCoachPijn(s)
  const buttons = Array.from(
    { length: 11 },
    (_, i) => `<button type="button" class="shin-btn ${shinClass(i)} ${s.shin === i ? 'on' : ''}" data-shin="${i}">${i}</button>`,
  ).join('')
  openSheet(
    `
    <form method="dialog">
      <h2>${uico('hardlopen')}${painLabel(s)} na deze run?</h2>
      <p class="muted">0 = geen pijn · 10 = ergst denkbare pijn</p>
      <div class="shin-grid">${buttons}</div>
      <div class="actions">
        <button type="button" class="btn" id="cancel">Overslaan</button>
      </div>
    </form>`,
    () => {},
  )
  sheet.querySelector('#cancel').onclick = closeSheet
  sheet.querySelectorAll('[data-shin]').forEach((btn) => {
    btn.onclick = () => {
      s.shin = Number(btn.dataset.shin)
      save()
      closeSheet()
      render()
    }
  })
}

// ---------- Hardlopen: intervallen ----------
// Een looptraining kan `run` hebben: { label, steps: [{ t: 'run'|'walk', min }],
// warmup, cooldown } (minuten). Tijdens het lopen houdt `runLog` de klok bij:
// { startedAt, paused (ms), pausedAt, endedAt }, op tijdstempels, zodat de stand
// klopt als de telefoon even op slot is geweest.

const RUN_WARMUP = 5
const fmtNum = (n) => String(Math.round(n * 100) / 100).replace('.', ',')
const PHASE_NAMES = { warm: 'Warming-up', run: 'Lopen', walk: 'Wandelen', cool: 'Cooling-down' }
const PHASE_SPOKEN = {
  warm: 'Warming-up. Rustig wandelen.',
  run: 'Lopen!',
  walk: 'Wandelen.',
  cool: 'Cooling-down. Rustig uitwandelen.',
}

// n × (lopen / wandelen), met na elk loopblok een wandelblok (zoals het 5 km-plan).
function makeRun(reps, run, walk, warm = true) {
  const steps = []
  for (let i = 0; i < reps; i++) {
    steps.push({ t: 'run', min: run })
    if (walk) steps.push({ t: 'walk', min: walk })
  }
  const label = walk
    ? `${reps} × (${fmtNum(run)} L / ${fmtNum(walk)} W)`
    : reps > 1
      ? `${reps} × ${fmtNum(run)} min lopen`
      : `${fmtNum(run)} min aan één stuk`
  return { label, steps, warmup: warm ? RUN_WARMUP : 0, cooldown: warm ? RUN_WARMUP : 0 }
}

// De simpele vorm (herhalingen, lopen, wandelen) voor het formulier, of null
// als het een losse reeks is (zoals "15 L + 2 W + 10 L" uit het plan).
function simpleRun(run) {
  const st = run?.steps || []
  const runs = st.filter((x) => x.t === 'run')
  const walks = st.filter((x) => x.t === 'walk')
  if (!runs.length || runs.some((x) => x.min !== runs[0].min)) return null
  const alternates = walks.length === runs.length && walks.every((x) => x.min === walks[0].min) && st.every((x, i) => x.t === (i % 2 ? 'walk' : 'run'))
  if (walks.length && !alternates) return null
  return { reps: runs.length, run: runs[0].min, walk: walks[0]?.min || 0 }
}

// ---------- Begeleide training (elke training met blokken, via begeleid.js) ----------
// De training krijgt bij het starten `gids` (zelfde vorm als `run`, met stappen warm/work/rest/cool/steady
// en per stap naam en doel) en gebruikt dan dezelfde timer, met `runLog` als klok.
const BEGELEID = globalThis.TarappBegeleid
const prog = (s) => s.gids || s.run
function gidsVoor(s) {
  if (!BEGELEID || s.run || isWorkoutSession(s) || s.typeId === 'mediteren') return null
  if (s.gids && s.runLog && !s.runLog.endedAt) return s.gids
  const g = BEGELEID.maakGids(s, { zones: profielZones().zones })
  // Zonder blokken alleen voor trainingen van de coach (die hebben altijd een doel).
  return g && (!g.simpel || s.bron === 'coach') ? g : null
}
// Overzicht in het detailvenster: blokken met hun rust samengevat op één regel.
function gidsRegels(g) {
  const regels = []
  const st = g.steps
  for (let i = 0; i < st.length; i++) {
    const p = st[i]
    if (p.t !== 'work') {
      if (p.t !== 'rest') regels.push(`${p.naam} ${BEGELEID.fmtDuur(p.min)}${p.doel ? ' · ' + p.doel : ''}`)
      continue
    }
    let j = i
    while (st[j + 1] && (st[j + 1].t === 'rest' || (st[j + 1].t === 'work' && st[j + 1].min === p.min && st[j + 1].van === p.van))) j++
    const blok = st.slice(i, j + 1)
    const werk = blok.filter((x) => x.t === 'work')
    const rust = blok.find((x) => x.t === 'rest')
    const rpe = (/ · (RPE [\d,.]+)$/.exec(p.doel || '') || [])[1]
    const doelen = [...new Set(werk.map((x) => (x.doel || '').replace(/ · RPE [\d,.]+$/, '')).filter(Boolean))]
    regels.push(`${werk.length} × ${BEGELEID.fmtDuur(p.min)}${doelen.length ? ' · ' + doelen.join(' → ') : ''}${rpe ? ' · ' + rpe : ''}${rust ? ` · ${BEGELEID.fmtDuur(rust.min)} rust ertussen` : ''}`)
    i = j
  }
  return regels
}
function gidsBlok(g, busy) {
  return `<div class="gids-box">
      ${runBar(g)}
      <ol class="gids-stappen">${gidsRegels(g).map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
    </div>
    <button type="button" class="btn primary block" id="gids-start">${busy ? '▶ Doorgaan' : '▶ Workout starten'}</button>`
}
const phaseName = (p) => p.naam || PHASE_NAMES[p.t]
const phaseSpoken = (s, p) => (s.gids ? BEGELEID.uitspraak(p) : PHASE_SPOKEN[p.t])
const phaseHard = (p) => p.t === 'run' || p.t === 'work' || p.t === 'steady'

function runPhases(run) {
  const ph = []
  if (run.warmup) ph.push({ t: 'warm', min: run.warmup })
  for (const x of run.steps) ph.push({ ...x })
  if (run.cooldown) ph.push({ t: 'cool', min: run.cooldown })
  return ph
}
const runTotal = (run) => runPhases(run).reduce((n, p) => n + p.min, 0)
const runMinutes = (run) => run.steps.filter((x) => x.t === 'run').reduce((n, x) => n + x.min, 0)

// Balk zoals in het plan: lopen donker, wandelen licht, breedte naar duur.
function runBar(run, big = false) {
  const total = runTotal(run)
  return `<div class="run-bar ${big ? 'big' : ''}">${runPhases(run)
    .map((p, i) => `<span class="seg seg-${p.t}" data-seg="${i}" style="flex-grow:${((p.min / total) * 100).toFixed(2)}"></span>`)
    .join('')}</div>`
}

function runElapsed(lg) {
  const now = lg.endedAt || lg.pausedAt || Date.now()
  return Math.max(0, (now - lg.startedAt - lg.paused) / 1000)
}

// Waar zit je na `sec` seconden? Index van de fase, en hoeveel er nog over is.
function runPosition(run, sec) {
  const ph = runPhases(run)
  let acc = 0
  for (let i = 0; i < ph.length; i++) {
    const len = ph[i].min * 60
    if (sec < acc + len) return { i, ph, left: acc + len - sec }
    acc += len
  }
  return { i: ph.length - 1, ph, left: 0, done: true }
}

function speak(text) {
  if (state.settings?.voice === false) return
  try {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'nl-NL'
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  } catch {
    // Geen spraak beschikbaar; de piepjes werken ook zonder.
  }
}

function openRunSheet(s) {
  const run = s.run
  const d = fromKey(s.date)
  const when = [`${DAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}`, s.time].filter(Boolean).join(' · ')
  const busy = s.runLog && !s.runLog.endedAt
  const parts = [
    run.warmup ? `${fmtNum(run.warmup)} min wandelen (warming-up)` : '',
    run.label,
    run.cooldown ? `${fmtNum(run.cooldown)} min wandelen (cooling-down)` : '',
  ].filter(Boolean)
  const planTools = planOf(s)
    ? `
      <div class="plan-tools">
        <p class="muted">Hoe ging het? De pijn bepaalt het tempo, niet de kalender.</p>
        <div class="actions">
          <button type="button" class="btn" id="plan-repeat">${uico('stip-geel')}Week herhalen</button>
          <button type="button" class="btn" id="plan-back">${uico('stip-rood')}Week terug</button>
        </div>
      </div>`
    : ''
  openSheet(
    `
    <form method="dialog">
      <h2>${uico('hardlopen')}${esc(run.label)}</h2>
      <p class="muted">${esc(when)} · ${fmtNum(runMinutes(run))} min lopen · ${fmtNum(runTotal(run))} min totaal${s.note ? '<br>' + esc(s.note) : ''}</p>
      ${runBar(run)}
      ${icu?.sent?.[s.id] ? '<p class="muted">' + uico('horloge') + 'Staat op je horloge (via Intervals.icu)</p>' : ''}
      <p class="run-parts">${parts.map(esc).join(' → ')}</p>
      <button type="button" class="btn primary block" id="start">${busy ? '▶ Doorgaan' : s.done ? '▶ Nog een keer lopen' : '▶ Intervaltraining starten'}</button>
      ${planTools}
      ${planRemoveButton(s)}
      <div class="actions">
        <button type="button" class="btn" id="edit">Bewerken</button>
        <button type="button" class="btn" id="cancel">Sluiten</button>
      </div>
    </form>`,
    () => {},
  )
  sheet.querySelector('#start').onclick = () => {
    if (!busy) delete s.gids // een oude begeleide training gaat niet voor de intervallen
    startRun(s)
  }
  sheet.querySelector('#edit').onclick = () => {
    closeSheet()
    openSessionSheet(s)
  }
  sheet.querySelector('#cancel').onclick = closeSheet
  sheet.querySelector('#plan-repeat')?.addEventListener('click', () => askRepeatPlanWeek(s, false))
  sheet.querySelector('#plan-back')?.addEventListener('click', () => askRepeatPlanWeek(s, true))
}

let lastRunPhase = null
let lastCountBeep = null

function startRun(s) {
  if (!s.runLog || s.runLog.endedAt) s.runLog = { startedAt: Date.now(), paused: 0, pausedAt: null, endedAt: null }
  unlockAudio()
  keepScreenOn(true)
  closeSheet()
  ui.run = s.id
  lastRunPhase = null
  lastCountBeep = null
  save()
  render()
  window.scrollTo(0, 0)
  const pos = runPosition(prog(s), runElapsed(s.runLog))
  speak(phaseSpoken(s, pos.ph[pos.i]))
}

const runSession = () => ui.run && state.sessions.find((x) => x.id === ui.run)

function renderRunPlayer(s) {
  if (s.gids) return renderGidsPlayer(s)
  const run = s.run
  const lg = s.runLog
  const sec = runElapsed(lg)
  const pos = runPosition(run, sec)
  const p = pos.ph[pos.i]
  const next = pos.ph[pos.i + 1]
  const runBlocks = pos.ph.filter((x) => x.t === 'run').length
  const runNo = pos.ph.slice(0, pos.i + 1).filter((x) => x.t === 'run').length
  const total = runTotal(run) * 60
  title.textContent = '🏃 Intervaltraining'
  return `
    <div class="run-player ph-${p.t} ${lg.pausedAt ? 'paused' : ''}">
      <div class="rp-top">
        <button class="iconbtn" data-action="run-back" aria-label="Terug naar agenda">‹</button>
        <div class="rp-title">${esc(run.label)}</div>
      </div>
      <div class="rp-phase">${lg.pausedAt ? '⏸ Pauze' : PHASE_NAMES[p.t]}</div>
      <div class="rp-clock" id="rp-clock">${fmtClock(pos.left * 1000)}</div>
      <div class="rp-sub">${p.t === 'run' ? `Loopblok ${runNo} van ${runBlocks}` : p.t === 'walk' ? 'Lekker op adem komen' : ''}</div>
      <div class="rp-next">${next ? `Straks: ${PHASE_NAMES[next.t].toLowerCase()} ${fmtNum(next.min)} min` : 'Laatste stuk, Tara! 💛'}</div>
      ${runBar(run, true)}
      <div class="rp-times"><span id="rp-elapsed">${fmtClock(sec * 1000)}</span><span>${fmtClock(total * 1000)}</span></div>
      <div class="rp-btns">
        <button class="btn" data-action="run-pause">${lg.pausedAt ? '▶ Verder' : '⏸ Pauze'}</button>
        <button class="btn" data-action="run-skip">⏭ Volgende</button>
        <button class="btn" data-action="run-stop">■ Stoppen</button>
      </div>
    </div>`
}

// Zelfde scherm als de intervaltimer, met per stap wat je moet doen (zone, hartslag).
function renderGidsPlayer(s) {
  const g = s.gids
  const lg = s.runLog
  const sec = runElapsed(lg)
  const pos = runPosition(g, sec)
  const p = pos.ph[pos.i]
  const next = pos.ph[pos.i + 1]
  const total = runTotal(g) * 60
  title.textContent = `${typeById(s.typeId)?.emoji || '⏱️'} Begeleide training`
  return `
    <div class="run-player gids-player ph-${p.t} ${lg.pausedAt ? 'paused' : ''}">
      <div class="rp-top">
        <button class="iconbtn" data-action="run-back" aria-label="Terug naar agenda">‹</button>
        <div class="rp-title">${esc(g.label)}</div>
      </div>
      <div class="rp-phase">${lg.pausedAt ? '⏸ Pauze' : esc(phaseName(p))}</div>
      <div class="rp-clock" id="rp-clock">${fmtClock(pos.left * 1000)}</div>
      <div class="rp-doel">${esc(p.doel || '')}</div>
      <div class="rp-next">${next ? `Straks: ${esc(phaseName(next))} · ${esc(BEGELEID.fmtDuur(next.min))}${next.zone ? ' · ' + esc(next.zone) : ''}` : `Laatste stuk, ${esc(profielNaam())}! 💪`}</div>
      ${runBar(g, true)}
      <div class="rp-times"><span id="rp-elapsed">${fmtClock(sec * 1000)}</span><span>${fmtClock(total * 1000)}</span></div>
      <div class="rp-btns">
        <button class="btn" data-action="run-pause">${lg.pausedAt ? '▶ Verder' : '⏸ Pauze'}</button>
        <button class="btn" data-action="run-skip">⏭ Volgende</button>
        <button class="btn" data-action="run-stop">■ Stoppen</button>
      </div>
    </div>`
}

// Elke 250 ms: klok bijwerken, 3-2-1 piepjes voor een wissel, en bij een nieuwe
// fase piepen, de fase uitspreken en het scherm opnieuw opbouwen.
function tickRun() {
  const s = runSession()
  if (!s?.runLog) return
  const lg = s.runLog
  const sec = runElapsed(lg)
  const pos = runPosition(prog(s), sec)
  if (pos.done) return finishRun(s)
  if (lastRunPhase !== null && pos.i !== lastRunPhase) {
    lastRunPhase = pos.i
    lastCountBeep = null
    beep(phaseHard(pos.ph[pos.i]) ? [880, 1320] : [1320, 880])
    speak(phaseSpoken(s, pos.ph[pos.i]))
    render()
    return
  }
  lastRunPhase = pos.i
  const left = Math.ceil(pos.left)
  if (!lg.pausedAt && left <= 3 && left >= 1 && left !== lastCountBeep) {
    lastCountBeep = left
    beep([660])
  }
  const clock = document.getElementById('rp-clock')
  if (clock) clock.textContent = fmtClock(pos.left * 1000)
  const el = document.getElementById('rp-elapsed')
  if (el) el.textContent = fmtClock(sec * 1000)
  view.querySelectorAll('.run-bar.big .seg').forEach((seg, i) => {
    seg.classList.toggle('past', i < pos.i)
    seg.classList.toggle('now', i === pos.i)
  })
}

function finishRun(s) {
  const lg = s.runLog
  if (lg.pausedAt) {
    lg.paused += Date.now() - lg.pausedAt
    lg.pausedAt = null
  }
  lg.endedAt = Date.now()
  s.done = true
  s.duration = Math.max(1, Math.round(runElapsed(lg) / 60))
  ui.run = null
  keepScreenOn(false)
  beep()
  speak(`Klaar! Goed gedaan, ${profielNaam()}.`)
  save()
  render()
  afterTick(s, true)
}

const runActions = {
  'run-back': () => {
    ui.run = null
    keepScreenOn(false)
    render()
  },
  'run-pause': () => {
    const lg = runSession().runLog
    if (lg.pausedAt) {
      lg.paused += Date.now() - lg.pausedAt
      lg.pausedAt = null
    } else lg.pausedAt = Date.now()
    save()
    render()
  },
  'run-skip': () => {
    const s = runSession()
    const pos = runPosition(prog(s), runElapsed(s.runLog))
    s.runLog.paused -= pos.left * 1000 + 1
    save()
    tickRun()
  },
  'run-stop': () => {
    if (!confirm(`Training stoppen? Wat je ${runSession()?.gids ? 'gedaan' : 'gelopen'} hebt wordt bewaard en de training afgevinkt.`)) return
    finishRun(runSession())
  },
}

// ---------- Terug naar 5 km ----------
// Het plan staat als data in plan5k.js. Een plan in de agenda is
// { id, version, rhythm, strength, cross, extra, startDate, startWeek };
// de trainingen dragen `planId` en `planWeek` (bijv. 'B2' of '7').

const planWeeks = (plan) => PLAN_5K.versions[plan.version].weeks.filter((w) => plan.extra || !w.extra)
const weekName = (id) => (id.startsWith('B') ? `brugweek ${id}` : `week ${id}`)
const activePlan = () => state.plans[state.plans.length - 1]

// Maandag van deze week als het vandaag maandag is, anders volgende maandag.
function nextMonday() {
  const today = new Date()
  const m = startOfWeek(today)
  return toKey(toKey(m) === toKey(today) ? m : addDays(m, 7))
}

// Activiteit (uit de standaardlijst of het plan) terugzetten of toevoegen.
const PLAN_TYPES = [{ id: 'kracht', name: 'Kracht & springen', emoji: '💪' }]
function ensureType(id) {
  const t = state.types.find((x) => x.id === id)
  if (t) delete t.hidden
  else state.types.push([...defaultState().types, ...PLAN_TYPES].find((x) => x.id === id))
}

function strengthTemplateId() {
  const def = PLAN_5K.strength
  let tpl = state.templates.find((t) => t.name === def.name)
  if (!tpl) {
    tpl = { id: uid(), name: def.name, exercises: def.exercises.map((e) => ({ id: uid(), ...e })) }
    state.templates.push(tpl)
  }
  return tpl.id
}

// Eén planweek in de agenda zetten, in de kalenderweek die op `monday` begint.
function addPlanWeek(plan, week, monday) {
  const r = PLAN_5K.rhythms.find((x) => x.id === plan.rhythm)
  const tag = `5 km-plan · ${weekName(week.id)}`
  const at = (day) => toKey(addDays(monday, day))
  const add = (s) => state.sessions.push({ id: uid(), time: '', templateId: '', done: false, planId: plan.id, planWeek: week.id, ...s })
  const strength = (date, extra = '') =>
    add({ typeId: 'kracht', templateId: strengthTemplateId(), date, duration: 30, note: `${tag}${extra}` })
  let n = 0
  if (week.kind === 'run') {
    // 2× per week: training 1 en de langste van de andere twee, op de eerste
    // en laatste loopdag van het ritme (zo blijft er ruim rust tussen).
    const picks = plan.twice ? [0, runMinutes(week.runs[2]) > runMinutes(week.runs[1]) ? 2 : 1] : [0, 1, 2]
    const days = plan.twice ? [r.run[0], r.run[2]] : r.run
    picks.forEach((i, k) => {
      const spec = week.runs[i]
      const run = { label: spec.label, steps: spec.steps.map((x) => ({ ...x })), warmup: RUN_WARMUP, cooldown: RUN_WARMUP }
      add({ typeId: 'hardlopen', date: at(days[k]), run, duration: Math.round(runTotal(run)), note: `${tag} · training ${i + 1}` })
      n++
    })
    if (plan.strength) r.strength.forEach((d) => (strength(at(d)), n++))
  } else {
    // Brugweek: nog niet hardlopen. Kracht (en springen) op de loopdagen, wandelen op de krachtdagen.
    r.run.forEach((d, i) => (strength(at(d), week.jumps[i] ? ` · springen: ${week.jumps[i]}` : ' · zonder springen'), n++))
    r.strength.forEach((d, i) => (add({ typeId: 'wandelen', date: at(d), duration: week.walkMin[i], note: `${tag} · ${week.walk}` }), n++))
  }
  if (plan.cross) {
    add({ typeId: 'fietsen', date: at(r.cross), duration: 40, note: `${tag} · fietsen of zwemmen, 30–45 min${week.kind === 'bridge' ? ' (2–3× per week)' : ''}` })
    n++
  }
  return n
}

function schedulePlan(opts) {
  for (const id of ['hardlopen', 'kracht', 'wandelen', 'fietsen']) ensureType(id)
  const plan = { id: uid(), ...opts }
  state.plans.push(plan)
  const weeks = planWeeks(plan)
  const start = weeks.findIndex((w) => w.id === plan.startWeek)
  let monday = fromKey(plan.startDate)
  let n = 0
  for (const week of weeks.slice(start)) {
    n += addPlanWeek(plan, week, monday)
    monday = addDays(monday, 7)
  }
  return n
}

// Alle nog niet gedane trainingen van het plan weghalen; wat al gedaan is blijft
// als geschiedenis staan. Geeft de weggehaalde trainingen terug (voor ongedaan maken).
const openPlanSession = (s, plan) => s.planId === plan.id && !s.done && !s.log && !s.runLog
function removePlan(plan) {
  const removed = state.sessions.filter((s) => openPlanSession(s, plan))
  state.sessions = state.sessions.filter((s) => !openPlanSession(s, plan))
  state.plans = state.plans.filter((p) => p.id !== plan.id)
  return removed
}

const planOf = (s) => s?.planId && state.plans.find((p) => p.id === s.planId)

function askRemovePlan(planId) {
  const plan = state.plans.find((p) => p.id === planId)
  if (!plan) return
  const count = state.sessions.filter((s) => openPlanSession(s, plan)).length
  if (!confirm(`Het hele 5 km-plan uit je agenda halen? Dat zijn ${count} trainingen. Wat je al gedaan hebt, blijft staan.`)) return
  const removed = removePlan(plan)
  save()
  closeSheet()
  render()
  showToast(`🗑️ ${removed.length} trainingen van het plan weggehaald`, () => {
    state.plans.push(plan)
    state.sessions.push(...removed)
    save()
    render()
  })
}

// Knop "hele plan weghalen" in de vensters van plantrainingen.
const planRemoveButton = (s) =>
  planOf(s)
    ? `<button type="button" class="btn danger block plan-remove-all" data-plan="${s.planId}">${uico('prullenbak')}Hele 5 km-plan uit agenda halen</button>`
    : ''
sheet.addEventListener('click', (e) => {
  const btn = e.target.closest('.plan-remove-all')
  if (btn) askRemovePlan(btn.dataset.plan)
})

// 🟡 week herhalen / 🔴 week terug: alles van het plan vanaf volgende week schuift
// een week op, en volgende week komt deze (of de vorige) planweek nog een keer.
function repeatPlanWeek(s, back) {
  const plan = state.plans.find((p) => p.id === s.planId)
  const weeks = planWeeks(plan)
  const idx = Math.max(0, weeks.findIndex((w) => w.id === s.planWeek))
  const nextMon = addDays(startOfWeek(fromKey(s.date)), 7)
  for (const x of state.sessions) {
    if (x.planId === plan.id && x.date >= toKey(nextMon)) x.date = toKey(addDays(fromKey(x.date), 7))
  }
  const src = weeks[back ? Math.max(0, idx - 1) : idx]
  addPlanWeek(plan, src, nextMon)
  return src
}

function askRepeatPlanWeek(s, back) {
  const plan = state.plans.find((p) => p.id === s.planId)
  if (!plan) return
  const weeks = planWeeks(plan)
  const idx = Math.max(0, weeks.findIndex((w) => w.id === s.planWeek))
  const src = weeks[back ? Math.max(0, idx - 1) : idx]
  const msg = back
    ? `🔴 Een week terug: volgende week doe je ${weekName(src.id)}. De rest van het plan schuift een week op.\n\nStop met lopen en neem eerst 2 rustdagen. Twee keer rood achter elkaar: bel je fysio.`
    : `🟡 Week herhalen: volgende week doe je ${weekName(src.id)} nog een keer. De rest van het plan schuift een week op.\n\nHerhalen is geen falen 💛`
  if (!confirm(msg)) return
  repeatPlanWeek(s, back)
  save()
  closeSheet()
  ui.tab = 'week'
  ui.calMode = 'week'
  ui.weekStart = addDays(startOfWeek(fromKey(s.date)), 7)
  render()
  showToast(back ? '🔴 Een stapje terug. Rustig aan, Tara 💛' : '🟡 Week herhaald. Goed dat je naar je been luistert 💛')
}

const DAY_ABBR = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo']

// Welke dagen in een loopweek wat zijn, met de gekozen opties (zelfde keuzes als addPlanWeek).
function rhythmDays(r, { twice, strength, cross }) {
  return {
    run: twice ? [r.run[0], r.run[2]] : r.run,
    strength: strength ? r.strength : [],
    cross: cross ? [r.cross] : [],
  }
}

function rhythmLabel(r, opts) {
  const d = rhythmDays(r, opts)
  const list = (days) => days.map((i) => DAY_ABBR[i]).join(' · ')
  return [`${list(d.run)} lopen`, d.strength.length && `kracht ${list(d.strength)}`, d.cross.length && `fietsen ${list(d.cross)}`]
    .filter(Boolean)
    .join(' — ')
}

function weekPreview(r, opts) {
  const d = rhythmDays(r, opts)
  return DAY_ABBR.map((name, i) => {
    const [kind, icon] = d.run.includes(i)
      ? ['run', typeIcon({ id: 'hardlopen' })]
      : d.strength.includes(i)
        ? ['strength', typeIcon({ id: 'kracht' })]
        : d.cross.includes(i)
          ? ['cross', typeIcon({ id: 'fietsen' })]
          : ['rest', '·']
    return `<span class="wp-day wp-${kind}"><b>${name}</b>${icon}</span>`
  }).join('')
}

function planWeekOptions(version, extra) {
  return PLAN_5K.versions[version].weeks
    .filter((w) => extra || !w.extra)
    .map((w) => {
      const what = w.kind === 'bridge' ? 'wandelen, kracht, springen' : w.runs[0].label
      return `<option value="${w.id}">${w.id.startsWith('B') ? 'Brug ' + w.id : 'Week ' + w.id} · ${esc(what)}${w.extra ? ' (extra)' : ''}</option>`
    })
    .join('')
}

function openPlanSheet() {
  const v = PLAN_5K.versions
  const versionOpt = (id, checked) => `
    <label class="plan-opt">
      <input type="radio" name="version" value="${id}" ${checked ? 'checked' : ''} />
      <span><strong>${esc(v[id].name)}</strong><small>${esc(v[id].info)}</small></span>
    </label>`
  openSheet(
    `
    <form method="dialog">
      <h2>${uico('hardlopen')}Terug naar 5 km</h2>
      <p class="muted">Het herstelplan van Tara, stap voor stap in je agenda 💛</p>
      <div class="plan-versions">${versionOpt('B', true)}${versionOpt('A', false)}</div>
      <label class="field">Beginnen in
        <select name="startWeek">${planWeekOptions('B', false)}</select>
      </label>
      <label class="field">Vanaf de week van
        <input type="date" name="startDate" value="${nextMonday()}" required />
      </label>
      <label class="ss-toggle"><input type="checkbox" name="twice" /> ${uico('hardlopen')}2× per week lopen in plaats van 3×</label>
      <p class="muted">Je houdt dan per week training 1 en de langste training, op de eerste en laatste loopdag.</p>
      <label class="ss-toggle"><input type="checkbox" name="strength" checked /> ${uico('kracht')}Kracht + springen, 2× per week op dagen zonder lopen</label>
      <label class="ss-toggle"><input type="checkbox" name="cross" checked /> 🚴 Fietsen of zwemmen, 1× per week</label>
      <label class="ss-toggle"><input type="checkbox" name="extra" /> Extra weken meenemen</label>
      <p class="muted" id="extra-note">${esc(v.B.fiveKmNote)}</p>
      <label class="field">Weekritme
        <select name="rhythm"></select>
      </label>
      <div class="week-preview" id="week-preview" aria-label="Voorbeeld van een loopweek"></div>
      <p class="muted" id="bridge-note">In de brugweken loop je nog niet: dan kracht en springen op de loopdagen, en wandelen op de krachtdagen.</p>
      <details class="plan-rules">
        <summary>De spelregels</summary>
        <ul>${PLAN_5K.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      </details>
      <div class="actions">
        <button type="button" class="btn" id="cancel">Annuleren</button>
        <button type="submit" class="btn primary">In agenda zetten</button>
      </div>
    </form>`,
    (fd) => {
      const old = activePlan()
      if (old && !confirm('Er staat al een 5 km-plan in je agenda. Vervangen? De nog niet gedane trainingen van het oude plan worden weggehaald.')) return false
      if (old) removePlan(old)
      const startDate = toKey(startOfWeek(fromKey(fd.get('startDate'))))
      const n = schedulePlan({
        version: fd.get('version'),
        startWeek: fd.get('startWeek'),
        startDate,
        rhythm: fd.get('rhythm'),
        twice: fd.get('twice') === 'on',
        strength: fd.get('strength') === 'on',
        cross: fd.get('cross') === 'on',
        extra: fd.get('extra') === 'on',
      })
      save()
      closeSheet()
      ui.tab = 'week'
      ui.calMode = 'week'
      ui.weekStart = fromKey(startDate)
      render()
      if (agendaScrolls()) scrollToWeek(fromKey(startDate))
      showToast(`📅 ${n} trainingen ingepland. Succes, Tara! 💛`)
    },
  )
  const form = sheet.querySelector('form')
  const refresh = () => {
    const version = form.version.value
    const keep = form.startWeek.value
    form.startWeek.innerHTML = planWeekOptions(version, form.extra.checked)
    if ([...form.startWeek.options].some((o) => o.value === keep)) form.startWeek.value = keep
    sheet.querySelector('#extra-note').textContent = PLAN_5K.versions[version].fiveKmNote
    // Weekritme en voorbeeldweek volgen de vinkjes (2×, kracht, fietsen).
    const opts = { twice: form.twice.checked, strength: form.strength.checked, cross: form.cross.checked }
    const rhythm = form.rhythm.value || PLAN_5K.rhythms[0].id
    form.rhythm.innerHTML = PLAN_5K.rhythms.map((r) => `<option value="${r.id}">${esc(rhythmLabel(r, opts))}</option>`).join('')
    form.rhythm.value = rhythm
    sheet.querySelector('#week-preview').innerHTML = weekPreview(PLAN_5K.rhythms.find((r) => r.id === rhythm), opts)
    sheet.querySelector('#bridge-note').hidden = !form.startWeek.value.startsWith('B')
  }
  refresh()
  form.addEventListener('change', refresh)
  sheet.querySelector('#cancel').onclick = closeSheet
}

function renderPlanCard({ ingeklapt = false } = {}) {
  const plan = activePlan()
  if (!plan) {
    return `
      <section class="card plan-card">
        <h2>${uico('hardlopen')}Terug naar 5 km</h2>
        <p class="muted">Het herstelplan van Tara: stap voor stap weer naar 5 km. Kies je versie en de week waarin je begint, en Tarapp zet alles in je agenda 💛</p>
        <button class="btn primary block" data-action="plan-new">In agenda zetten</button>
      </section>`
  }
  const v = PLAN_5K.versions[plan.version]
  const sessions = state.sessions.filter((s) => s.planId === plan.id)
  const runs = sessions.filter((s) => s.typeId === 'hardlopen')
  const doneRuns = runs.filter((s) => s.done).length
  const ws = toKey(startOfWeek(new Date()))
  const we = toKey(addDays(startOfWeek(new Date()), 6))
  const now = sessions.find((s) => s.date >= ws && s.date <= we)
  const next = sessions.filter((s) => s.date >= todayKey() && !s.done).sort((a, b) => a.date.localeCompare(b.date))[0]
  const status = now
    ? `Deze week: <strong>${weekName(now.planWeek)}</strong>`
    : next
      ? `Begint ${shortDate(fromKey(next.date))} met ${weekName(next.planWeek)}`
      : 'Alles gedaan! 🎉'
  const tag = ingeklapt ? 'details' : 'section'
  return `
    <${tag} class="card plan-card ${ingeklapt ? 'fold-card' : ''}">
      ${
        ingeklapt
          ? `<summary><span class="fold-title">${uico('hardlopen')}Terug naar 5 km</span><span class="fold-sub">${status}</span>${miniProgress(doneRuns, runs.length)}</summary>`
          : '<h2>' + uico('hardlopen') + 'Terug naar 5 km</h2>'
      }
      <p>${esc(v.short)}${plan.twice ? ' · 2× per week lopen' : ''} · ${status}</p>
      <p class="muted"><span class="plan-badge">5K</span> Trainingen uit het plan herken je aan de paarse streep.</p>
      <div class="progress"><div style="width:${runs.length ? Math.round((doneRuns / runs.length) * 100) : 0}%"></div></div>
      <p class="muted">${doneRuns} van ${runs.length} looptrainingen gedaan 💛</p>
      ${
        now
          ? `<div class="actions">
              <button class="btn" data-action="plan-repeat" data-id="${now.id}">${uico('stip-geel')}Week herhalen</button>
              <button class="btn" data-action="plan-back" data-id="${now.id}">${uico('stip-rood')}Week terug</button>
            </div>`
          : ''
      }
      <details class="plan-rules">
        <summary>De spelregels</summary>
        <ul>${PLAN_5K.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      </details>
      ${
        icu
          ? '<button class="btn block" data-action="icu-sync">' + uico('horloge') + 'Naar mijn horloge sturen</button>'
          : '<button class="btn block" data-action="icu-setup">' + uico('horloge') + 'Horloge koppelen (Zepp)</button>'
      }
      <div class="actions">
        <button class="btn" data-action="plan-new">Opnieuw plannen</button>
        <button class="btn danger" data-action="plan-remove">Uit agenda halen</button>
      </div>
    </${tag}>`
}

// Smal voortgangsbalkje met "3/20" voor een ingeklapte kaart.
const miniProgress = (done, total) =>
  `<span class="fold-progress" aria-label="${done} van ${total} gedaan"><span class="progress"><span style="width:${total ? Math.round((done / total) * 100) : 0}%"></span></span>${done}/${total}</span>`

// ---------- Horloge: Zepp via Intervals.icu ----------
// Zepp (Amazfit) heeft geen open API, maar koppelt sinds Zepp OS 5 met
// Intervals.icu: geplande trainingen gaan daar naar het horloge, gelopen
// trainingen komen er terug. Tarapp praat met de API van Intervals.icu met de
// persoonlijke API-sleutel (Basic auth "API_KEY:<sleutel>", athlete-ID 0 = de
// eigenaar van de sleutel).
//
// De sleutel staat in een eigen localStorage-item, niet in `state`, zodat hij
// niet in back-ups terechtkomt. `sent` onthoudt welke training als welk
// Intervals.icu-event is verstuurd; bij een wijziging wordt het oude event
// verwijderd en een nieuw aangemaakt (alleen aanmaken en verwijderen, zodat we
// niet afhangen van upsert, dat volgens het forum niet met API-sleutels werkt).

const ICU_STORE = 'tarapp.icu'
const ICU_DAYS_AHEAD = 21
const ICU_DAYS_BACK = 14

function icuLoad() {
  try {
    return JSON.parse(localStorage.getItem(ICU_STORE)) || null
  } catch {
    return null
  }
}
function icuSave() {
  try {
    if (icu) localStorage.setItem(ICU_STORE, JSON.stringify(icu))
    else localStorage.removeItem(ICU_STORE)
  } catch {
    // Opslag geblokkeerd: de koppeling geldt dan alleen voor deze sessie.
  }
}
let icu = icuLoad() // { key, athlete, base, name, sent: { [sessionId]: { id, hash } }, lastSync, lastError, auto }
let icuBusy = false

async function icuFetch(path, opts = {}, conf = icu) {
  const base = (conf.base || 'https://intervals.icu').replace(/\/+$/, '')
  let res
  try {
    res = await fetch(`${base}/api/v1/athlete/${encodeURIComponent(conf.athlete || '0')}${path}`, {
      ...opts,
      headers: {
        Authorization: `Basic ${btoa(`API_KEY:${conf.key}`)}`,
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new Error('netwerk')
  }
  if (res.status === 401 || res.status === 403) throw new Error('sleutel')
  if (!res.ok) throw new Error(`http ${res.status}`)
  return res.json().catch(() => null)
}

function icuErrorText(err) {
  if (err.message === 'netwerk')
    return 'Intervals.icu is niet bereikbaar vanuit de app. Controleer je internet. Blijft dit zo, dan laat intervals.icu de app er waarschijnlijk niet rechtstreeks bij (CORS) en is een tussenstation nodig (zie Geavanceerd).'
  if (err.message === 'sleutel')
    return 'De API-sleutel wordt niet geaccepteerd. Kopieer hem opnieuw uit intervals.icu → Settings → Developer Settings.'
  return `Intervals.icu gaf een fout (${err.message}). Probeer het later nog eens.`
}

// "1m", "30s", "1m30s"
function icuDuration(min) {
  const m = Math.floor(min)
  const s = Math.round((min - m) * 60)
  return s ? (m ? `${m}m${s}s` : `${s}s`) : `${m}m`
}

// Training in het tekstformaat van de Intervals.icu workout builder. De tekst
// vóór de duur is de aanwijzing; intensity= zegt welk soort stap het is. Zonder
// die toevoeging toont Zepp elke stap als "Training": opwarmen, wandelen tussen
// het lopen (herstel) en afkoelen krijgen daarom hun eigen soort.
function icuWorkoutText(run) {
  const step = (t, min, kind = '') => `- ${t === 'run' ? 'Lopen' : 'Wandelen'} ${icuDuration(min)}${kind ? ` intensity=${kind}` : ''}`
  const between = (t) => (t === 'walk' ? 'recovery' : '')
  const lines = []
  if (run.warmup) lines.push('Warmup', step('walk', run.warmup, 'warmup'), '')
  const sr = simpleRun(run)
  if (sr && sr.reps > 1) {
    lines.push(`${sr.reps}x`, step('run', sr.run))
    if (sr.walk) lines.push(step('walk', sr.walk, 'recovery'))
  } else {
    for (const x of run.steps) lines.push(step(x.t, x.min, between(x.t)))
  }
  lines.push('')
  if (run.cooldown) lines.push('Cooldown', step('walk', run.cooldown, 'cooldown'))
  return lines.join('\n').trim()
}

// Verandert de tekst die we sturen, verhoog dan ICU_FORMAT: dan gaan alle al
// verstuurde trainingen bij de volgende synchronisatie één keer opnieuw.
const ICU_FORMAT = 2
const icuHash = (s) => JSON.stringify([ICU_FORMAT, s.date, s.run.label, s.run.steps, s.run.warmup, s.run.cooldown])

function icuEvent(s) {
  const label = s.run.label.replaceAll('×', 'x')
  return {
    category: 'WORKOUT',
    type: 'Run',
    start_date_local: `${s.date}T00:00:00`,
    name: s.planId ? `5K ${weekName(s.planWeek)}: ${label}` : `Tarapp: ${label}`,
    description: icuWorkoutText(s.run),
    external_id: `tarapp-${s.id}`,
  }
}

// Looptrainingen met intervallen die de komende weken op het horloge horen.
const icuWanted = (s) =>
  isRunType(s.typeId) && s.run && !s.done && !s.runLog && s.date >= todayKey() && s.date <= toKey(addDays(new Date(), ICU_DAYS_AHEAD))

async function icuPushRuns(result) {
  icu.sent ||= {}
  const want = new Map(state.sessions.filter(icuWanted).map((s) => [s.id, s]))
  for (const [sid, ev] of Object.entries(icu.sent)) {
    const s = state.sessions.find((x) => x.id === sid)
    // Gelopen: het event mag blijven staan (Intervals.icu koppelt het aan de run).
    if (s && (s.done || s.runLog)) {
      delete icu.sent[sid]
      continue
    }
    const w = want.get(sid)
    if (w && ev.hash === icuHash(w)) continue
    // Verwijderd, verplaatst, aangepast of voorbij: oude event weghalen.
    if (ev.id != null) {
      await icuFetch(`/events/${encodeURIComponent(ev.id)}`, { method: 'DELETE' }).catch((err) => {
        if (err.message !== 'http 404') throw err
      })
    }
    delete icu.sent[sid]
    icuSave()
    result.removed++
  }
  for (const s of want.values()) {
    if (icu.sent[s.id]) continue
    const ev = await icuFetch('/events', { method: 'POST', body: JSON.stringify(icuEvent(s)) })
    icu.sent[s.id] = { id: ev?.id ?? null, hash: icuHash(s) }
    icuSave()
    result.sent++
  }
}

// Soort activiteit in Intervals.icu -> activiteit(en) in Tarapp.
const ICU_TYPES = {
  Run: ['hardlopen'],
  TrailRun: ['hardlopen'],
  VirtualRun: ['hardlopen'],
  Walk: ['wandelen'],
  Hike: ['wandelen'],
  Ride: ['fietsen'],
  VirtualRide: ['fietsen'],
  GravelRide: ['fietsen'],
  MountainBikeRide: ['fietsen'],
  EBikeRide: ['fietsen'],
  Swim: ['zwemmen'],
  OpenWaterSwim: ['zwemmen'],
  WeightTraining: ['kracht', 'gym'],
  RockClimbing: ['klimmen', 'boulderen'],
  Yoga: ['yoga'],
  Meditation: ['mediteren'],
}

// Gelopen trainingen van de afgelopen twee weken ophalen: een geplande training
// van dezelfde soort op dezelfde dag wordt afgevinkt; een run zonder planning
// komt er als nieuwe (gedane) training bij.
async function icuImportActivities(result) {
  const oldest = toKey(addDays(new Date(), -ICU_DAYS_BACK))
  const acts = await icuFetch(`/activities?oldest=${oldest}&newest=${todayKey()}`)
  for (const act of Array.isArray(acts) ? acts : []) {
    const id = String(act.id)
    if (state.sessions.some((s) => s.icuId === id)) continue
    const types = ICU_TYPES[act.type] || []
    const when = String(act.start_date_local || act.start_date || '')
    const date = when.slice(0, 10)
    if (!types.length || !/^\d{4}-\d\d-\d\d$/.test(date)) continue
    const minutes = Math.max(1, Math.round((act.moving_time || act.elapsed_time || 0) / 60))
    const info = { icuId: id, distance: act.distance > 0 ? act.distance : undefined, duration: minutes }
    const match = state.sessions
      .filter((s) => s.date === date && types.includes(s.typeId) && !s.icuId)
      .sort((x, y) => Number(x.done) - Number(y.done))[0]
    if (match) {
      const wasDone = match.done
      Object.assign(match, info, { done: true })
      if (!wasDone) result.done.push(match)
    } else if (types[0] === 'hardlopen') {
      const s = {
        id: uid(),
        typeId: 'hardlopen',
        date,
        time: when.slice(11, 16),
        templateId: '',
        note: act.name ? `⌚ ${act.name}` : '⌚ Van je horloge',
        done: true,
        ...info,
      }
      state.sessions.push(s)
      result.done.push(s)
    }
  }
}

async function icuSync({ quiet = false } = {}) {
  if (!icu || icuBusy) return
  icuBusy = true
  const result = { sent: 0, removed: 0, done: [] }
  try {
    await icuPushRuns(result)
    await icuImportActivities(result)
    icu.lastSync = Date.now()
    icu.lastError = null
    icuSave()
    save()
    render()
    const parts = []
    if (result.sent) parts.push(`${result.sent} op je horloge gezet`)
    if (result.done.length) parts.push(`${result.done.length} van je horloge afgevinkt`)
    if (parts.length || !quiet) showToast(`⌚ ${parts.join(', ') || 'Alles is bijgewerkt'} 💛`)
    // Scheenpijn invullen voor de laatste run die net binnenkwam.
    const run = result.done.filter((s) => isRunType(s.typeId) && !Number.isInteger(s.shin)).pop()
    if (run && !sheet.open && !ui.active && !ui.run) setTimeout(() => !sheet.open && openShinSheet(run), 600)
  } catch (err) {
    icu.lastError = icuErrorText(err)
    icuSave()
    if (ui.tab === 'meer') render()
    if (!quiet) alert(icu.lastError)
  } finally {
    icuBusy = false
  }
}

// Bij openen (en terugkomen in) de app, hooguit eens per 10 minuten.
function icuAutoSync() {
  if (icu && icu.auto !== false && Date.now() - (icu.lastSync || 0) > 10 * 60e3) icuSync({ quiet: true })
}

async function icuConnect(form) {
  const fd = new FormData(form)
  const conf = {
    key: String(fd.get('key') || '').trim(),
    athlete: String(fd.get('athlete') || '').trim() || '0',
    base: String(fd.get('base') || '').trim() || 'https://intervals.icu',
  }
  if (!conf.key) return
  const btn = form.querySelector('button[type=submit]')
  btn.disabled = true
  btn.textContent = 'Bezig met koppelen…'
  try {
    const me = await icuFetch('', {}, conf)
    icu = { ...conf, athlete: me?.id || conf.athlete, name: me?.name || '', sent: {}, auto: true }
    icuSave()
    render()
    await icuSync()
  } catch (err) {
    alert(icuErrorText(err))
    btn.disabled = false
    btn.textContent = 'Koppelen'
  }
}

async function icuDisconnect() {
  if (!confirm('Horloge ontkoppelen? De trainingen die Tarapp naar Intervals.icu heeft gestuurd, worden daar weggehaald. Je trainingen in Tarapp blijven staan.')) return
  for (const ev of Object.values(icu.sent || {})) {
    if (ev.id != null) await icuFetch(`/events/${encodeURIComponent(ev.id)}`, { method: 'DELETE' }).catch(() => {})
  }
  icu = null
  icuSave()
  render()
  showToast('⌚ Horloge ontkoppeld')
}

function renderIcuCard() {
  if (!icu) {
    return `
      <section class="card">
        <h2>${uico('horloge')}Horloge (Zepp)</h2>
        <p class="muted">Stuur je looptrainingen met intervallen naar je Amazfit-horloge, en laat gelopen trainingen vanzelf afvinken. Dat gaat via Intervals.icu (gratis), want Zepp koppelt alleen met dat soort diensten.</p>
        <details class="plan-rules">
          <summary>Zo koppel je het (eenmalig)</summary>
          <ol>
            <li>Maak een gratis account op <strong>intervals.icu</strong>.</li>
            <li>Zepp-app → Profiel → accounts van derden koppelen → <strong>Intervals.icu</strong> (Zepp OS 5).</li>
            <li>Op intervals.icu: Settings → <strong>Developer Settings</strong> → API key. Kopieer de sleutel.</li>
            <li>Plak hem hieronder en tik op Koppelen.</li>
          </ol>
          <p class="muted">Let op: daarna staan je looptrainingen en gelopen trainingen ook bij Intervals.icu. Scheenpijn en notities blijven alleen in Tarapp.</p>
        </details>
        <form id="icu-form" class="icu-form">
          <input name="key" placeholder="API-sleutel van intervals.icu" autocomplete="off" autocapitalize="off" spellcheck="false" required />
          <details class="plan-rules">
            <summary>Geavanceerd</summary>
            <input name="athlete" placeholder="Athlete-ID (leeg = automatisch)" autocomplete="off" autocapitalize="off" />
            <input name="base" placeholder="Tussenstation (leeg = https://intervals.icu)" autocomplete="off" autocapitalize="off" inputmode="url" />
          </details>
          <button type="submit" class="btn primary block">Koppelen</button>
        </form>
      </section>`
  }
  const sentCount = Object.keys(icu.sent || {}).length
  const last = icu.lastSync ? new Date(icu.lastSync) : null
  const lastText = last ? `${shortDate(last)} ${pad(last.getHours())}:${pad(last.getMinutes())}` : 'nog niet'
  return `
    <section class="card">
      <h2>${uico('horloge')}Horloge (Zepp)</h2>
      <p>✅ Gekoppeld met Intervals.icu${icu.name ? ` als <strong>${esc(icu.name)}</strong>` : ''}</p>
      <p class="muted">Laatst bijgewerkt: ${lastText} · ${sentCount} looptraining${sentCount === 1 ? '' : 'en'} op je horloge gezet (de komende ${ICU_DAYS_AHEAD / 7} weken)</p>
      ${icu.lastError ? `<p class="icu-error">${uico('letop')}${esc(icu.lastError)}</p>` : ''}
      <button class="btn primary block" data-action="icu-sync">${uico('horloge')}Nu bijwerken</button>
      <label class="ss-toggle"><input type="checkbox" data-icu="auto" ${icu.auto === false ? '' : 'checked'} /> Automatisch bijwerken als je de app opent</label>
      <button class="btn danger block" data-action="icu-disconnect">Ontkoppelen</button>
    </section>`
}

// ---------- Trainingsblok laden (JSON) ----------
// Een trainingsblok is een JSON-bestand met weken (elke dag: datum, sessie,
// omvang, type) en krachtschema's ("kracht": { A: { naam, dag, oefeningen } }).
// Tarapp maakt er schema's en trainingen van; de trainingen dragen `blockId`
// en `blockWeek` (bijv. 'W3') en kunnen in één keer weer weg.

const DAY_INDEX = { maandag: 0, dinsdag: 1, woensdag: 2, donderdag: 3, vrijdag: 4, zaterdag: 5, zondag: 6 }
// "Gym B — bovenlichaam" -> "gym b": het deel waarmee de weekschema's een schema noemen.
const tplPrefix = (tpl) => tpl.name.split(/\s+[—–-]\s+/)[0].trim().toLowerCase()
const isBlockJson = (o) => !!o && typeof o === 'object' && Array.isArray(o.weken) && o.weken.some((w) => Array.isArray(w?.dagen))
const blockById = (id) => state.blocks.find((b) => b.id === id)
const isDateKey = (v) => /^\d{4}-\d\d-\d\d$/.test(String(v || ''))

// Soort in het blok -> activiteit in Tarapp.
const BLOCK_TYPES = {
  gym: 'gym',
  kracht: 'kracht',
  thuis: 'thuis',
  run: 'hardlopen',
  hardlopen: 'hardlopen',
  long: 'hardlopen',
  afdaal: 'hardlopen',
  luhrs: 'hardlopen',
  heuvel: 'hardlopen',
  woonwerk: 'hardlopen',
  interval: 'hardlopen',
  tempo: 'hardlopen',
  trail: 'hardlopen',
  race: 'wedstrijd',
  wedstrijd: 'wedstrijd',
  klim: 'klimmen',
  klimmen: 'klimmen',
  boulder: 'boulderen',
  boulderen: 'boulderen',
  wandel: 'wandelen',
  wandelen: 'wandelen',
  fiets: 'fietsen',
  fietsen: 'fietsen',
  zwem: 'zwemmen',
  zwemmen: 'zwemmen',
  yoga: 'yoga',
  mobiliteit: 'yoga',
  mediteren: 'mediteren',
  meditatie: 'mediteren',
}

// "2 × 12–15" -> 2 sets van "12–15"; "12 min" / "5 + 3 min" -> 1 × seconden.
function parseSets(str) {
  const s = String(str || '').trim()
  const m = s.match(/^(\d+)\s*[×x]\s*(.+)$/i)
  if (m) {
    const t = m[2].trim().match(/^(\d+(?:[.,]\d+)?)\s*(s|sec|min)\b/i)
    if (t) return { sets: Number(m[1]), reps: String(Math.round(parseNum(t[1]) * (/min/i.test(t[2]) ? 60 : 1))), unit: 'sec' }
    return { sets: Number(m[1]), reps: m[2].trim(), unit: 'reps' }
  }
  const mins = s.match(/^([\d\s+.,]+)\s*min$/i)
  if (mins) {
    const total = mins[1].split('+').reduce((n, x) => n + (parseNum(x) || 0), 0)
    return { sets: 1, reps: String(Math.round(total * 60)), unit: 'sec' }
  }
  const secs = s.match(/^(\d+)\s*(s|sec)$/i)
  if (secs) return { sets: 1, reps: secs[1], unit: 'sec' }
  return { sets: 1, reps: s, unit: 'reps' }
}

// De krachtschema's van het blok als Tarapp-schema's (nog niet opgeslagen).
function blockSchemas(o) {
  return Object.entries(o.kracht || o.schemas || {})
    .filter(([, k]) => k && Array.isArray(k.oefeningen))
    .map(([key, k]) => {
      let section = ''
      const exercises = []
      for (const x of k.oefeningen) {
        const name = String(x?.oefening || '').trim()
        if (!name) continue
        // Kopregel zonder sets ("— bovenlichaam —") wordt een kopje boven de volgende oefening.
        if (!String(x.sets || '').trim() && /^[—–-]/.test(name)) {
          section = name.replace(/^[—–-]+\s*|\s*[—–-]+$/g, '')
          continue
        }
        const p = parseSets(x.sets)
        const info = [x.toelichting, x.intensiteit]
          .map((v) => String(v || '').trim())
          .filter((v) => v && !/^[—–-]$/.test(v))
          .join(' · ')
        exercises.push({
          id: uid(),
          name,
          sets: p.sets,
          reps: p.reps,
          weight: '',
          unit: p.unit,
          superset: exercises.length > 0 && /superset/i.test(x.toelichting || ''),
          info,
          section,
        })
        section = ''
      }
      const name = String(k.naam || key)
      return {
        key,
        name,
        prefix: name.split(/\s+[—–-]\s+/)[0].trim().toLowerCase(),
        day: String(k.dag || '').toLowerCase(),
        duration: Number(k.duur_min) || '',
        note: [k.noot, k.werksets ? `${k.werksets} werksets` : ''].filter(Boolean).join(' · '),
        exercises,
      }
    })
}

const capFirst = (v) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : v)

// Activiteit bij een los woord uit de tekst ("wandelen", "klimmen 2 uur" ...).
const ACTIVITY_WORDS = [
  [/^wandel/, 'wandelen'],
  [/^klim/, 'klimmen'],
  [/^boulder/, 'boulderen'],
  [/^fiets/, 'fietsen'],
  [/^zwem/, 'zwemmen'],
  [/^(hardlopen|lopen|run)\b/, 'hardlopen'],
  [/^yoga/, 'yoga'],
  [/^medit/, 'mediteren'],
]
const activityOf = (part) => ACTIVITY_WORDS.find(([re]) => re.test(String(part).trim().toLowerCase()))?.[1]

// Losse routine in de tekst van een dag, zoals "heupblok", "enkelbalans" of
// "enkelroutine": die wordt een eigen training.
const isRoutineSeg = (seg) => /^(heup|enkel|balans|knie|kuit|core|mobiliteit)[\p{L}-]*$/iu.test(seg)

// Naam voor een training die alleen uit een schema komt:
// "Vrijdag — warming-up vóór het afdalen" -> "Warming-up vóór het afdalen",
// "Thuis — heupsessie" -> "Heupsessie (thuis)", "Gym A — benen" blijft zo.
function schemaTitle(sc) {
  const [head, ...rest] = sc.name.split(/\s+[—–-]\s+/)
  if (!rest.length) return sc.name
  const tail = capFirst(rest.join(' — '))
  if (/^thuis$/i.test(head)) return `${tail} (thuis)`
  if (DAY_INDEX[head.toLowerCase()] !== undefined) return tail
  return sc.name
}

// Inhoud van een routine uit de oefeningen van het blok, bijv. de oefening
// "Enkelroutine, zonder plyo" in Gym B bij de routine "enkelroutine".
function routineInfo(schemas, word) {
  for (const sc of schemas) {
    const ex = sc.exercises.find((e) => e.name.toLowerCase().startsWith(word.toLowerCase()))
    if (ex) return { info: ex.info, minutes: ex.unit === 'sec' ? Math.round(Number(ex.reps) / 60) || '' : '' }
  }
  return { info: '', minutes: '' }
}

// Schema voor een losse routine ("enkelroutine", "heupblok") uit wat het blok
// zelf over die routine zegt, zodat je hem net als gym per oefening afvinkt.
// Staat de routine nergens beschreven, dan komt er geen schema.
function routineSchema(o, schemas, word) {
  const w = word.toLowerCase()
  const raw = Object.values(o.kracht || o.schemas || {}).flatMap((k) =>
    (Array.isArray(k?.oefeningen) ? k.oefeningen : []).map((x) => ({ ...x, schemaName: String(k.naam || '') })),
  )
  const parts = (t) => String(t || '').split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean)
  const intensity = (x) => (/^[—–-]?$/.test(String(x.intensiteit || '').trim()) ? '' : String(x.intensiteit).trim())
  const make = (exercises, note) => ({ key: `routine:${w}`, name: capFirst(word), prefix: '', day: '', duration: '', note, exercises })
  const simple = (names, info) =>
    names.map((name) => ({ id: uid(), name: capFirst(name), sets: 1, reps: '', weight: '', unit: 'reps', superset: false, info, section: '' }))
  // 1. Een oefening met die naam, met de onderdelen in de toelichting (bijv. Gym B: "Enkelroutine, zonder plyo").
  const own = raw.find((x) => String(x.oefening || '').toLowerCase().startsWith(w) && parts(x.toelichting).length > 1)
  if (own) {
    const p = parseSets(own.sets)
    const min = p.unit === 'sec' ? Math.round(Number(p.reps) / 60) : 0
    return make(simple(parts(own.toelichting), intensity(own)), [`Uit ${own.schemaName}: ${own.oefening}`, min ? `${min} min in totaal` : ''].filter(Boolean).join(' · '))
  }
  // 2. Enkel of balans: het balansblok uit de schema's (bijv. runner's touch, BOSU).
  if (/^(enkel|balans)/.test(w)) {
    const bal = raw.find((x) => /balans/i.test(x.oefening || '') && parts(x.toelichting).length)
    if (bal) return make(simple(parts(bal.toelichting), intensity(bal)), `Overgenomen van "${bal.oefening}" uit ${bal.schemaName}. Doe je het anders? Pas dit schema aan.`)
  }
  // 3. Heup: de oefeningen van het heupschema, zonder de zwaarte daarvan (RIR).
  if (/^heup/.test(w)) {
    const hip = schemas.find((sc) => /heup/i.test(sc.name))
    if (hip) {
      const exercises = hip.exercises.map((e) => ({ ...e, id: uid(), info: e.info.split(' · ').filter((x) => !/\bRIR\b/i.test(x)).join(' · ') }))
      return make(exercises, `Dezelfde oefeningen als "${hip.name}". Hoe zwaar staat niet in je blok: pas het schema aan als het lichter moet.`)
    }
  }
  return null
}

// Activiteit voor een schema dat een eigen training wordt.
const schemaType = (sc) => (/gym/.test(sc.prefix) ? 'gym' : /thuis/.test(sc.prefix) ? 'thuis' : /warm/.test(sc.name.toLowerCase()) ? 'warming' : 'kracht')

function blockDayType(day) {
  const t = String(day.type || '').toLowerCase().trim()
  const text = String(day.sessie || '').toLowerCase().trim()
  if (t === 'rust') {
    if (!text || text === 'rust') return null
    const first = text.split(/\s+·\s+/)[0]
    if (/^wandel/.test(first)) return 'wandelen'
    return isRoutineSeg(first) ? 'routine' : 'yoga'
  }
  if (BLOCK_TYPES[t]) return BLOCK_TYPES[t]
  if (t) return `blok-${t}`
  return /km/.test(day.omvang || '') ? 'hardlopen' : null
}

// Alles wat het blok in de agenda zou zetten, zonder iets op te slaan.
// opts.from: 'week' (vanaf deze week), 'today' of 'all'; opts.start: maandag
// van week 1 voor blokken zonder datums.
function blockPlan(o, opts) {
  const schemas = blockSchemas(o)
  const allText = o.weken.flatMap((w) => (w.dagen || []).map((d) => String(d?.sessie || '').toLowerCase())).join(' | ')
  const fromKeyDate = opts.from === 'all' ? '' : opts.from === 'today' ? todayKey() : toKey(startOfWeek(new Date()))
  const race = o.race && isDateKey(o.race.datum) ? o.race : null
  const sessions = []
  const weeks = []
  let skipped = 0
  // Schema's voor losse routines (heupblok, enkelbalans ...), één per routine.
  const routineSchemas = new Map()
  const routineKey = (word) => {
    const w = word.toLowerCase()
    if (!routineSchemas.has(w)) routineSchemas.set(w, routineSchema(o, schemas, w))
    return routineSchemas.get(w)?.key
  }
  o.weken.forEach((w, wi) => {
    const code = String(w.code || `W${wi + 1}`)
    const dates = []
    for (const day of w.dagen || []) {
      const date = isDateKey(day?.datum)
        ? day.datum
        : opts.start && DAY_INDEX[String(day?.dag || '').toLowerCase()] !== undefined
          ? toKey(addDays(fromKey(opts.start), wi * 7 + DAY_INDEX[String(day.dag).toLowerCase()]))
          : null
      if (!date) continue
      dates.push(date)
      const typeId = blockDayType(day)
      if (!typeId) continue
      const text = String(day.sessie || '').trim()
      const lower = text.toLowerCase()
      const segs = text.split(/\s+·\s+/).map((x) => x.trim()).filter(Boolean)
      // "wandelen + klimmen": twee activiteiten op één dag worden twee trainingen.
      const comboSeg = ['gym', 'kracht', 'thuis', 'routine'].includes(typeId)
        ? undefined
        : segs.find((seg) => {
            const parts = seg.split(/\s*\+\s*/)
            return parts.length > 1 && parts.every((x) => activityOf(x))
          })
      const comboParts = comboSeg ? comboSeg.split(/\s*\+\s*/).map((x) => x.trim()) : []
      const named = schemas.filter((sc) => sc.prefix && lower.includes(sc.prefix))
      const dayBound = schemas.filter((sc) => sc.day === String(day.dag || '').toLowerCase() && !allText.includes(sc.prefix))
      const strengthDay = ['gym', 'kracht', 'thuis'].includes(typeId)
      const mainSchema = strengthDay ? named[0] : undefined
      const extraSchemas = named.filter((sc) => sc !== mainSchema)
      const names = (seg, sc) => sc && seg.toLowerCase().includes(sc.prefix)
      // Het deel van de tekst dat het schema van de hoofdtraining noemt ("Gym A — licht") is de naam.
      const titleSeg = (mainSchema && segs.find((seg) => names(seg, mainSchema))) || ''
      // Wat een eigen training wordt, hoort niet meer in de tekst van de hoofdtraining.
      const own = (seg) => seg === titleSeg || seg === comboSeg || extraSchemas.some((sc) => names(seg, sc)) || isRoutineSeg(seg)
      const rest = segs.filter((seg) => !own(seg))
      const routines = segs.filter(isRoutineSeg)
      const mainIsRoutine = typeId === 'routine'
      const title = mainIsRoutine
        ? capFirst(routines[0])
        : titleSeg
          ? capFirst(titleSeg)
          : rest.length
            ? capFirst(rest[0])
            : mainSchema
              ? schemaTitle(mainSchema)
              : ''
      const mainRoutine = mainIsRoutine ? routineInfo(schemas, routines[0]) : null
      const mainRoutineKey = mainIsRoutine ? routineKey(routines[0]) : undefined
      const main = {
        typeId,
        title,
        date,
        time: race && date === race.datum && race.start ? race.start : '',
        note: [mainRoutineKey ? '' : mainRoutine?.info, ...(titleSeg || mainIsRoutine ? rest : rest.slice(1)), day.omvang]
          .filter(Boolean)
          .join(' · '),
        blockWeek: code,
        schemaKey: mainSchema?.key || mainRoutineKey,
        duration: strengthDay
          ? mainSchema?.duration || ''
          : typeId === 'wandelen'
            ? Number(lower.match(/(\d+)\s*min/)?.[1]) || ''
            : mainRoutine?.minutes || '',
      }
      const fromSchema = (sc, seg) => ({
        typeId: schemaType(sc),
        title: seg ? capFirst(seg) : schemaTitle(sc),
        date,
        time: '',
        note: '',
        blockWeek: code,
        schemaKey: sc.key,
        duration: sc.duration,
      })
      const fromRoutine = (seg) => {
        const r = routineInfo(schemas, seg)
        const schemaKey = routineKey(seg)
        return { typeId: 'routine', title: capFirst(seg), date, time: '', note: schemaKey ? '' : r.info, blockWeek: code, schemaKey, duration: r.minutes }
      }
      // Bij "wandelen + klimmen" is de hoofdtraining het deel dat bij de soort hoort (klim -> klimmen).
      const mainPart = comboParts.find((x) => activityOf(x) === typeId) || comboParts[0]
      if (comboSeg) {
        main.typeId = activityOf(mainPart)
        main.title = capFirst(mainPart)
        main.note = [...rest, day.omvang].filter(Boolean).join(' · ')
      }
      const fromPart = (part) => ({
        typeId: activityOf(part),
        title: capFirst(part),
        date,
        time: '',
        note: '',
        blockWeek: code,
        duration: Number(part.match(/(\d+)\s*min/)?.[1]) || '',
      })
      const mainAt = comboParts.indexOf(mainPart)
      const group = [
        ...(strengthDay ? [] : dayBound.map((sc) => fromSchema(sc))), // warming-up vóór de training
        ...comboParts.slice(0, Math.max(0, mainAt)).map(fromPart), // bijv. wandelen vóór het klimmen
        main,
        ...comboParts.slice(mainAt + 1).map(fromPart),
        ...extraSchemas.map((sc) => fromSchema(sc, segs.find((seg) => names(seg, sc)))), // bijv. thuis heupsessie na de run
        ...(mainIsRoutine ? routines.slice(1) : routines).map(fromRoutine), // heupblok, enkelbalans ...
      ]
      for (const s of group) {
        if (fromKeyDate && s.date < fromKeyDate) skipped++
        else sessions.push(s)
      }
    }
    weeks.push({
      code,
      periode: w.periode || '',
      km: Number(w.km) || 0,
      hm: Number(w.hm) || 0,
      descent: Number(w.rennende_afdaling) || 0,
      start: dates.length ? toKey(startOfWeek(fromKey(dates.sort()[0]))) : '',
    })
  })
  const pain = (o.regels || []).join(' ').match(/(\p{L}+)pijn/iu)?.[1]?.toLowerCase()
  // Alleen routineschema's die ook echt in de agenda komen.
  const usedKeys = new Set(sessions.map((s) => s.schemaKey))
  const extraSchemas = [...routineSchemas.values()].filter((sc) => sc && usedKeys.has(sc.key))
  return { schemas: [...schemas, ...extraSchemas], sessions, weeks, skipped, race, painSpot: pain || 'scheen' }
}

const BLOCK_EXTRA_TYPES = [
  { id: 'thuis', name: 'Thuistraining', emoji: '🏠' },
  { id: 'routine', name: 'Routine', emoji: '🤸' },
  { id: 'warming', name: 'Warming-up', emoji: '🔥' },
  { id: 'wedstrijd', name: 'Wedstrijd', emoji: '🏁' },
]

function importBlock(o, opts) {
  const plan = blockPlan(o, opts)
  const block = {
    id: uid(),
    naam: String(o.naam || 'Trainingsblok'),
    periode: String(o.periode || ''),
    race: plan.race,
    regels: (o.regels || []).map(String),
    weeks: plan.weeks,
    painSpot: plan.painSpot,
    templateIds: [],
    source: o, // het oorspronkelijke bestand, om later opnieuw te kunnen verwerken
  }
  const tplId = {}
  for (const sc of plan.schemas) {
    const tpl = { id: uid(), name: sc.name, note: sc.note, exercises: sc.exercises, blockId: block.id }
    state.templates.push(tpl)
    block.templateIds.push(tpl.id)
    tplId[sc.key] = tpl.id
  }
  let count = 0
  const usedKeep = new Set()
  for (const s of plan.sessions) {
    // Al gedaan uit een eerdere versie van dit blok: niet nog een keer inplannen.
    const dup = opts.keep?.find(
      (k) =>
        !usedKeep.has(k) &&
        k.date === s.date &&
        k.typeId === s.typeId &&
        (!k.title || !s.title || k.title.toLowerCase().includes(s.title.toLowerCase())),
    )
    if (dup) {
      usedKeep.add(dup)
      dup.title ||= s.title
      continue
    }
    count++
    if (!state.types.some((t) => t.id === s.typeId)) {
      const extra = BLOCK_EXTRA_TYPES.find((t) => t.id === s.typeId)
      const custom = s.typeId.replace(/^blok-/, '')
      state.types.push(extra || { id: s.typeId, name: custom.charAt(0).toUpperCase() + custom.slice(1), emoji: '⭐' })
    } else ensureType(s.typeId)
    state.sessions.push({
      id: uid(),
      typeId: s.typeId,
      title: s.title,
      date: s.date,
      time: s.time,
      duration: s.duration,
      templateId: s.schemaKey ? tplId[s.schemaKey] : '',
      note: s.note,
      done: false,
      blockId: block.id,
      blockWeek: s.blockWeek,
    })
  }
  state.blocks.push(block)
  return { block, count }
}

// Een blok opnieuw inladen: open trainingen worden vervangen, wat al gedaan is
// blijft staan (gekoppeld aan het nieuwe blok en zijn schema's) en wordt niet
// dubbel ingepland.
function replaceBlock(old, o, opts) {
  const kept = state.sessions.filter((s) => s.blockId === old.id && (s.done || s.log || s.runLog))
  removeBlock(old)
  const result = importBlock(o, { ...opts, keep: kept })
  const newTpl = new Map(state.templates.filter((t) => t.blockId === result.block.id).map((t) => [t.name, t.id]))
  for (const s of kept) {
    s.blockId = result.block.id
    const tpl = templateById(s.templateId)
    if (tpl?.blockId === old.id && newTpl.has(tpl.name)) s.templateId = newTpl.get(tpl.name)
  }
  const inUse = new Set(state.sessions.map((s) => s.templateId))
  state.templates = state.templates.filter((t) => t.blockId !== old.id || inUse.has(t.id))
  return result
}

// Week van een geladen blok die op maandag `ws` begint.
function blockWeekAt(ws) {
  const key = toKey(ws)
  for (const b of state.blocks) {
    const w = b.weeks.find((x) => x.start === key)
    if (w) return { block: b, week: w }
  }
  return null
}

function blockWeekText(w) {
  return [
    w.code,
    w.km ? `${fmtNum(w.km)} km` : '',
    w.hm ? `${w.hm} hm` : '',
    w.descent ? `${w.descent} m rennend afdalen` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function raceText(race) {
  const d = fromKey(race.datum)
  const days = daysBetween(todayKey(), race.datum)
  const when = days > 1 ? `nog ${days} dagen` : days === 1 ? 'morgen!' : days === 0 ? 'vandaag! 💛' : 'geweest'
  return { line: `${race.naam}${race.plaats ? ` · ${race.plaats}` : ''} · ${DAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}${race.start ? ` ${race.start}` : ''}`, when }
}

function openBlockLoadSheet() {
  openSheet(
    `
    <form method="dialog">
      <h2>${uico('doos')}Trainingsblok laden</h2>
      <p class="muted">Kies het JSON-bestand, of plak de tekst hieronder (handig als je het bestand in een chat of mail hebt).</p>
      <button type="button" class="btn primary block" id="block-pick">JSON-bestand kiezen</button>
      <input type="file" id="block-file" accept="application/json,.json,text/plain" hidden />
      <label class="field">Of plak de tekst
        <textarea name="json" rows="6" placeholder='{ "naam": "Blok 1", "weken": [ … ] }' spellcheck="false" autocapitalize="off"></textarea>
      </label>
      <div class="actions">
        <button type="button" class="btn" id="cancel">Annuleren</button>
        <button type="submit" class="btn primary">Verder</button>
      </div>
    </form>`,
    (fd) => {
      readBlockText(String(fd.get('json') || ''))
      return false
    },
  )
  sheet.querySelector('#cancel').onclick = closeSheet
  sheet.querySelector('#block-pick').onclick = () => sheet.querySelector('#block-file').click()
  sheet.querySelector('#block-file').addEventListener('change', async (e) => {
    const file = e.target.files[0]
    if (file) readBlockText(await file.text())
  })
}

function readBlockText(text) {
  let o
  try {
    o = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    alert('Dit is geen geldige JSON. Controleer of je de hele tekst hebt gekopieerd, van { tot en met }.')
    return
  }
  if (!isBlockJson(o)) {
    alert('Dit bestand is geen trainingsblok. Tarapp verwacht "weken" met per week "dagen" (datum of dag, sessie, type) en eventueel "kracht" met schema\'s.')
    return
  }
  openBlockImportSheet(o)
}

function openBlockImportSheet(o) {
  const needsStart = o.weken.some((w) => (w.dagen || []).some((d) => !isDateKey(d?.datum)))
  const firstDate = o.weken.flatMap((w) => (w.dagen || []).map((d) => d?.datum)).filter(isDateKey).sort()[0]
  const optsFrom = (form) => ({ from: form.from.value, start: form.start?.value ? toKey(startOfWeek(fromKey(form.start.value))) : '' })
  openSheet(
    `
    <form method="dialog">
      <h2>${uico('doos')}${esc(o.naam || 'Trainingsblok')}</h2>
      ${o.periode ? `<p class="muted">${esc(o.periode)}</p>` : ''}
      ${
        o.race && isDateKey(o.race.datum)
          ? `<div class="race-box">${uico('wedstrijd')}<strong>${esc(raceText(o.race).line)}</strong><br>${[o.race.km ? `${fmtNum(o.race.km)} km` : '', o.race.hm ? `${o.race.hm} hm` : '', o.race.voorspeld ? `voorspeld ${o.race.voorspeld}` : ''].filter(Boolean).map(esc).join(' · ')}</div>`
          : ''
      }
      <p id="block-summary"></p>
      <div class="chips" id="block-types"></div>
      ${needsStart ? `<label class="field">Week 1 begint op<input type="date" name="start" value="${nextMonday()}" required /></label>` : ''}
      <label class="field">In de agenda zetten
        <select name="from">
          <option value="week" selected>Vanaf deze week</option>
          <option value="today">Vanaf vandaag</option>
          <option value="all">Alles${firstDate ? `, vanaf ${shortDate(fromKey(firstDate))}` : ''}</option>
        </select>
      </label>
      <div class="field">Eerste week in je agenda</div>
      <div class="block-preview" id="block-preview"></div>
      <details class="plan-rules"><summary>Krachtschema's</summary><ul id="block-schemas"></ul></details>
      ${o.regels?.length ? `<details class="plan-rules"><summary>Regels</summary><ul>${o.regels.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>` : ''}
      <div class="actions">
        <button type="button" class="btn" id="cancel">Annuleren</button>
        <button type="submit" class="btn primary">In agenda zetten</button>
      </div>
    </form>`,
    (fd, form) => {
      const old = state.blocks.find((b) => b.naam === String(o.naam || 'Trainingsblok'))
      if (old && !confirm(`"${old.naam}" staat al in je agenda. Vervangen? Wat je al gedaan hebt, blijft staan; de rest wordt opnieuw ingepland.`)) return false
      const { block, count } = old ? replaceBlock(old, o, optsFrom(form)) : importBlock(o, optsFrom(form))
      save()
      closeSheet()
      const first = state.sessions.filter((s) => s.blockId === block.id).map((s) => s.date).sort()[0]
      ui.tab = 'week'
      ui.calMode = 'week'
      if (first) ui.weekStart = startOfWeek(fromKey(first))
      render()
      if (first && agendaScrolls()) scrollToWeek(fromKey(first))
      showToast(`📥 ${count} trainingen en ${block.templateIds.length} schema's geladen 💛`)
    },
  )
  const form = sheet.querySelector('form')
  const refresh = () => {
    const plan = blockPlan(o, optsFrom(form))
    const byType = {}
    for (const s of plan.sessions) byType[s.typeId] = (byType[s.typeId] || 0) + 1
    const typeOf = (id) =>
      state.types.find((x) => x.id === id) || BLOCK_EXTRA_TYPES.find((x) => x.id === id) || { id, name: capFirst(id.replace(/^blok-/, '')), emoji: '⭐' }
    sheet.querySelector('#block-summary').innerHTML =
      `<strong>${plan.sessions.length} trainingen</strong> in ${new Set(plan.sessions.map((s) => s.blockWeek)).size} weken · ${plan.schemas.length} schema's` +
      (plan.skipped ? `<br><span class="muted">${plan.skipped} trainingen van vóór die datum worden overgeslagen</span>` : '')
    sheet.querySelector('#block-types').innerHTML = Object.entries(byType)
      .sort((x, y) => y[1] - x[1])
      .map(([id, n]) => `<span class="chip">${typeIcon(typeOf(id))}${esc(typeOf(id).name)} × ${n}</span>`)
      .join('')
    const firstWeek = plan.sessions[0]?.blockWeek
    const rows = plan.sessions.filter((s) => s.blockWeek === firstWeek)
    sheet.querySelector('#block-preview').innerHTML = rows.length
      ? rows
          .map((s) => {
            const d = fromKey(s.date)
            const sc = plan.schemas.find((x) => x.key === s.schemaKey)
            const t = typeOf(s.typeId)
            return `<div class="bp-row"><span class="bp-day">${DAYS_SHORT[(d.getDay() + 6) % 7]} ${d.getDate()}</span><span>${typeIcon(t)}${esc(s.title || t.name)}</span><span class="muted">${esc([s.note, sc && sc.name !== s.title ? sc.name : ''].filter(Boolean).join(' · '))}</span></div>`
          })
          .join('')
      : '<p class="muted">Niets meer om in te plannen vanaf die datum.</p>'
    sheet.querySelector('#block-schemas').innerHTML = plan.schemas
      .map((sc) => `<li><strong>${esc(sc.name)}</strong> · ${sc.exercises.length} oefeningen${sc.duration ? ` · ${sc.duration} min` : ''}</li>`)
      .join('')
  }
  refresh()
  form.addEventListener('change', refresh)
  sheet.querySelector('#cancel').onclick = closeSheet
}

// Nog niet gedane trainingen van het blok weghalen (gedane blijven als
// geschiedenis), en de schema's van het blok als niets ze meer gebruikt.
function removeBlock(block) {
  const open = (s) => s.blockId === block.id && !s.done && !s.log && !s.runLog
  const removed = state.sessions.filter(open)
  state.sessions = state.sessions.filter((s) => !open(s))
  const inUse = new Set(state.sessions.map((s) => s.templateId))
  const removedTpls = state.templates.filter((t) => t.blockId === block.id && !inUse.has(t.id))
  state.templates = state.templates.filter((t) => !removedTpls.includes(t))
  state.blocks = state.blocks.filter((b) => b.id !== block.id)
  return { removed, removedTpls }
}

function askRemoveBlock(id) {
  const block = blockById(id)
  if (!block) return
  const count = state.sessions.filter((s) => s.blockId === block.id && !s.done && !s.log && !s.runLog).length
  if (!confirm(`"${block.naam}" uit je agenda halen? Dat zijn ${count} trainingen. Wat je al gedaan hebt, blijft staan.`)) return
  const { removed, removedTpls } = removeBlock(block)
  save()
  closeSheet()
  render()
  showToast(`🗑️ ${removed.length} trainingen van het blok weggehaald`, () => {
    state.blocks.push(block)
    state.sessions.push(...removed)
    state.templates.push(...removedTpls)
    save()
    render()
  })
}

function renderBlockCards() {
  const cards = state.blocks.map((b) => {
    const sessions = state.sessions.filter((s) => s.blockId === b.id)
    const done = sessions.filter((s) => s.done).length
    const now = blockWeekAt(startOfWeek(new Date()))
    const race = b.race && raceText(b.race)
    const deze = now?.block === b ? `Deze week: <strong>${esc(blockWeekText(now.week))}</strong>` : ''
    return `
      <details class="card block-card fold-card">
        <summary><span class="fold-title">${uico('schemas')}${esc(b.naam)}</span>${deze ? `<span class="fold-sub">${deze}</span>` : ''}${miniProgress(done, sessions.length)}</summary>
        ${b.periode ? `<p class="muted">${esc(b.periode)}</p>` : ''}
        ${race ? `<div class="race-box">${uico('wedstrijd')}<strong>${esc(race.line)}</strong><br>${esc(race.when)}${b.race.voorspeld ? ` · voorspeld ${esc(b.race.voorspeld)}` : ''}${b.race.doel ? `<br><span class="muted">${esc(b.race.doel)}</span>` : ''}</div>` : ''}
        <div class="progress"><div style="width:${sessions.length ? Math.round((done / sessions.length) * 100) : 0}%"></div></div>
        <p class="muted">${done} van ${sessions.length} trainingen gedaan 💛</p>
        <p class="muted">Trainingen uit dit blok herken je aan de blauwgroene streep en het weeklabel, zoals <span class="block-badge">${esc(now?.block === b ? now.week.code : b.weeks[0]?.code || 'W1')}</span>.</p>
        ${b.regels.length ? `<details class="plan-rules"><summary>Regels</summary><ul>${b.regels.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>` : ''}
        <details class="plan-rules"><summary>Weken</summary>
          <table class="types">${b.weeks.map((w) => `<tr><td><strong>${esc(w.code)}</strong> ${esc(w.periode)}</td><td>${w.km ? `${fmtNum(w.km)} km` : ''}</td><td>${w.hm ? `${w.hm} hm` : ''}</td></tr>`).join('')}</table>
        </details>
        ${b.source ? `<button class="btn block" data-action="block-refresh" data-id="${b.id}">${uico('herhaal')}Opnieuw inladen</button>` : ''}
        <button class="btn danger block" data-action="block-remove" data-id="${b.id}">Uit agenda halen</button>
      </details>`
  })
  return cards.join('')
}

// ---------- Elke week herhalen ----------
// Een herhaling is een regel { id, every, last, tpl, until? }: vanaf de laatst
// ingeplande datum (`last`) vult de app steeds nieuwe trainingen aan tot een
// stuk vooruit. Wat vóór `last` is verwijderd of versleept komt dus niet terug.
// Met `until` (datum, inclusief) stopt de reeks daar: "4 weken" = deze en 3 erna.

const seriesOf = (s) => s?.seriesId && state.series.find((r) => r.id === s.seriesId)
const untilFor = (date, weeks) => (weeks > 0 ? toKey(addDays(fromKey(date), 7 * (weeks - 1))) : undefined)

// Hoeveel weken de reeks vanaf deze training nog loopt (deze meegeteld); 0 = tot je stopt.
function weeksLeft(s) {
  const r = seriesOf(s)
  if (!r?.until) return 0
  return Math.max(1, Math.floor(daysBetween(s.date, r.until) / 7) + 1)
}

function startWeekly(s, weeks = 0) {
  s.seriesId ||= uid()
  state.series.push({
    id: s.seriesId,
    every: 7,
    last: s.date,
    until: untilFor(s.date, weeks),
    tpl: { typeId: s.typeId, title: s.title, time: s.time, duration: s.duration, templateId: s.templateId, note: s.note, run: s.run },
  })
  ensureRecurring()
}

// Aantal weken aanpassen vanaf deze training. Korter: de niet-gedane trainingen
// na de nieuwe einddatum gaan weg. Langer of "tot je stopt": ensureRecurring vult aan.
function setWeeks(s, weeks) {
  const r = seriesOf(s)
  r.until = untilFor(s.date, weeks)
  if (r.until) {
    const weg = new Set(state.sessions.filter((x) => x.seriesId === r.id && x.date > r.until && !x.done && !x.log).map((x) => x.id))
    state.sessions = state.sessions.filter((x) => !weg.has(x.id))
    if (r.last > r.until) r.last = r.until
  }
  ensureRecurring()
  return r.until ? `🔁 Herhaalt t/m ${shortDate(fromKey(r.until))}` : '🔁 Herhaalt nu tot je stopt'
}

// Herhaling stoppen; de nog niet gedane trainingen ná deze mogen weg.
function stopWeekly(s) {
  state.series = state.series.filter((r) => r.id !== s.seriesId)
  const later = state.sessions.filter((x) => x.seriesId === s.seriesId && x.date > s.date && !x.done && !x.log)
  if (later.length && confirm(`Herhaling stopt. Ook de ${later.length} al ingeplande training(en) hierna verwijderen?`)) {
    const ids = new Set(later.map((x) => x.id))
    state.sessions = state.sessions.filter((x) => !ids.has(x.id))
  }
  return 'Herhaling gestopt'
}

const SERIES_FIELDS = ['typeId', 'title', 'time', 'duration', 'templateId', 'note', 'run']
const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 86400000)

// Wijziging ook doorvoeren in de nog niet gedane trainingen van deze reeks ná
// `fromDate`, en in de regel zelf zodat nieuwe weken het ook krijgen. Een
// andere dag schuift alle volgende weken evenveel dagen op.
function applyToFollowing(s, fromDate, changes, dayDelta) {
  const r = seriesOf(s)
  for (const x of state.sessions) {
    if (x.seriesId !== s.seriesId || x.id === s.id || x.date <= fromDate || x.done || x.log) continue
    Object.assign(x, changes)
    if (dayDelta) x.date = toKey(addDays(fromKey(x.date), dayDelta))
  }
  Object.assign(r.tpl, changes)
  if (dayDelta) r.last = toKey(addDays(fromKey(r.last), dayDelta))
  if (dayDelta && r.until) r.until = toKey(addDays(fromKey(r.until), dayDelta))
}

// Vraag: alleen deze training, of ook alle volgende weken? `apply(all)` wordt
// alleen aangeroepen bij een keuze; Annuleren laat alles zoals het was.
function askSeriesScope(apply) {
  openSheet(
    `
    <form method="dialog">
      <h2>${uico('herhaal')}Herhalende training</h2>
      <p class="muted">Geldt deze wijziging alleen voor deze training, of ook voor alle volgende weken?</p>
      <div class="scope-btns">
        <button type="button" class="btn block" id="scope-one">Alleen deze</button>
        <button type="button" class="btn primary block" id="scope-all">Deze en alle volgende</button>
        <button type="button" class="btn block" id="cancel">Annuleren</button>
      </div>
    </form>`,
    () => {},
  )
  const choose = (all) => () => {
    closeSheet()
    apply(all)
  }
  sheet.querySelector('#scope-one').onclick = choose(false)
  sheet.querySelector('#scope-all').onclick = choose(true)
  sheet.querySelector('#cancel').onclick = closeSheet
}

// Herhalingen aanvullen tot `until` (standaard 12 weken vanaf vandaag).
function ensureRecurring(until = toKey(addDays(new Date(), 84))) {
  let changed = false
  for (const r of state.series) {
    let next = addDays(fromKey(r.last), r.every)
    const tot = r.until && r.until < until ? r.until : until
    while (toKey(next) <= tot) {
      state.sessions.push({ id: uid(), ...JSON.parse(JSON.stringify(r.tpl)), date: toKey(next), done: false, seriesId: r.id })
      r.last = toKey(next)
      next = addDays(next, r.every)
      changed = true
    }
  }
  if (changed) save()
}

function deleteSession(session) {
  let ids = [session.id]
  if (session.seriesId) {
    const later = state.sessions.filter((s) => s.seriesId === session.seriesId && s.date > session.date)
    if (later.length && confirm(`Ook de ${later.length} volgende training(en) uit deze herhaling verwijderen? De herhaling stopt dan.`)) {
      ids = ids.concat(later.map((s) => s.id))
      state.series = state.series.filter((r) => r.id !== session.seriesId)
    } else if (!confirm('Alleen deze training verwijderen?')) return
  } else if (!confirm('Deze training verwijderen?')) return
  state.sessions = state.sessions.filter((s) => !ids.includes(s.id))
  save()
  closeSheet()
  render()
}

function exerciseRow(e = { id: uid(), name: '', sets: 3, reps: '10', weight: '', unit: 'reps', superset: false }) {
  return `
    <div class="ex-edit ${e.superset ? 'ss' : ''}" data-id="${e.id}" data-section="${esc(e.section || '')}">
      <div class="ex-edit-top">
        <span class="drag-handle" aria-label="Slepen om te verplaatsen">⠿</span>
        <input name="name" value="${esc(e.name)}" placeholder="Oefening" aria-label="Oefening" list="ex-names" autocomplete="off" />
        <button type="button" class="mini" data-move="-1" aria-label="Omhoog">▲</button>
        <button type="button" class="mini" data-move="1" aria-label="Omlaag">▼</button>
        <button type="button" class="mini del" aria-label="Oefening verwijderen">✕</button>
      </div>
      <div class="ex-edit-grid">
        <label>Sets<input name="sets" value="${esc(e.sets)}" inputmode="numeric" /></label>
        <label>
          <select name="unit" aria-label="Eenheid">
            <option value="reps" ${e.unit !== 'sec' ? 'selected' : ''}>Herhalingen</option>
            <option value="sec" ${e.unit === 'sec' ? 'selected' : ''}>Seconden</option>
          </select>
          <input name="reps" value="${esc(e.reps)}" inputmode="numeric" aria-label="Aantal" />
        </label>
        <label>Kg<input name="weight" value="${esc(e.weight)}" inputmode="decimal" placeholder="–" /></label>
      </div>
      <div class="ex-strava">${stravaLinkHtml(e.name)}</div>
      <div class="ex-link-slot"></div>
      <input class="ex-info" name="info" value="${esc(e.info || '')}" placeholder="Toelichting (optioneel), bijv. RIR 2" aria-label="Toelichting" />
      <label class="ss-toggle"><input type="checkbox" name="superset" ${e.superset ? 'checked' : ''} /> ${uico('link')}Superset met vorige oefening</label>
    </div>`
}

function readExerciseRows(root) {
  const rows = [...root.querySelectorAll('.ex-edit')].map((row) => {
    const v = (n) => row.querySelector(`[name="${n}"]`).value.trim()
    return {
      id: row.dataset.id,
      name: v('name'),
      sets: v('sets'),
      reps: v('reps'),
      weight: v('weight'),
      unit: v('unit'),
      superset: row.querySelector('[name="superset"]').checked,
      info: v('info'),
      section: row.dataset.section || '',
    }
  })
  if (rows[0]) rows[0].superset = false
  return rows
}

function openTemplateSheet(tpl) {
  const isNew = !tpl
  const t = tpl || { name: '', exercises: [] }
  const rows = (t.exercises.length ? t.exercises : [undefined]).map((e) => exerciseRow(e)).join('')
  openSheet(
    `
    <form method="dialog">
      <h2>${isNew ? 'Nieuw schema' : 'Schema bewerken'}</h2>
      <label class="field">Naam<input name="tplName" value="${esc(t.name)}" placeholder="Bijv. Full body A" required /></label>
      <label class="field">Notitie<textarea name="tplNote" rows="2" placeholder="Bijv. max 2 sets per oefening">${esc(t.note || '')}</textarea></label>
      <div id="ex-rows">${rows}</div>
      ${exerciseDatalist()}
      <div class="ex-add-row">
        <button type="button" class="linkbtn" id="add-ex">+ Oefening toevoegen</button>
        <button type="button" class="linkbtn" id="browse-ex">${uico('boek')}Uit de bibliotheek</button>
      </div>
      <div id="ex-picker-slot"></div>
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="btn danger" id="del-tpl">Verwijderen</button>'}
        <button type="button" class="btn" id="cancel">Annuleren</button>
        <button type="submit" class="btn primary">Opslaan</button>
      </div>
    </form>`,
    (fd, form) => {
      const exercises = readExerciseRows(form).filter((e) => e.name)
      if (exercises[0]) exercises[0].superset = false
      const name = fd.get('tplName').trim()
      const note = String(fd.get('tplNote') || '').trim()
      if (isNew) state.templates.push({ id: uid(), name, note, exercises })
      else Object.assign(tpl, { name, note, exercises })
      save()
      render()
    },
  )
  const rowsEl = sheet.querySelector('#ex-rows')
  sheet.querySelector('#cancel').onclick = closeSheet
  sheet.querySelector('#add-ex').onclick = () => {
    rowsEl.insertAdjacentHTML('beforeend', exerciseRow())
    rowsEl.lastElementChild.querySelector('input').focus()
  }
  // Bladeren: elke tik voegt een rij toe (met de eenheid uit de bibliotheek); de lijst blijft open.
  sheet.querySelector('#browse-ex').onclick = (e) => {
    const slot = sheet.querySelector('#ex-picker-slot')
    if (slot.innerHTML) {
      slot.innerHTML = ''
      return
    }
    slot.innerHTML = exercisePickerHtml()
    wireExercisePicker(slot, (name) => {
      const lib = libExercise(name)
      const empty = [...rowsEl.querySelectorAll('.ex-edit')].find((r) => !r.querySelector('[name="name"]').value.trim())
      if (empty) empty.remove()
      rowsEl.insertAdjacentHTML('beforeend', exerciseRow({ id: uid(), name, sets: 3, reps: lib?.eenheid === 'sec' ? '30' : '10', weight: '', unit: lib?.eenheid || 'reps', superset: false }))
      showToast(`${name} toegevoegd`)
    })
    e.target.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }
  rowsEl.addEventListener('click', (e) => {
    const row = e.target.closest('.ex-edit')
    if (e.target.classList.contains('del')) row.remove()
    // Spieren en foto's binnen het formulier (een nieuw venster zou het formulier sluiten).
    if (e.target.classList.contains('ex-detail')) {
      const slot = row.querySelector('.ex-link-slot')
      const open = slot.querySelector('.oef-detail') && !slot.querySelector('.ex-picker')
      slot.innerHTML = open ? '' : oefeningDetailHtml(row.querySelector('[name="name"]').value.trim())
      return
    }
    // Koppelen aan een Strava-oefening: de naam blijft, Tarapp onthoudt welke Strava-oefening erbij hoort.
    if (e.target.classList.contains('ex-link')) {
      const slot = row.querySelector('.ex-link-slot')
      if (slot.querySelector('.ex-picker')) {
        slot.innerHTML = ''
        return
      }
      const name = row.querySelector('[name="name"]').value.trim()
      slot.innerHTML = exercisePickerHtml({ eigen: false })
      wireExercisePicker(slot, (picked, code) => {
        linkStravaExercise(name, code)
        slot.innerHTML = ''
        row.querySelector('.ex-strava').innerHTML = stravaLinkHtml(name)
        showToast(`${name} → ${picked}`)
      })
      const search = slot.querySelector('.ex-picker-search')
      search.value = name.split(/\s[·•—–-]\s|\s\(|:|\//)[0].trim()
      search.dispatchEvent(new Event('input'))
      search.focus()
      return
    }
    if (e.target.dataset.move) {
      const exs = readExerciseRows(rowsEl)
      const i = [...rowsEl.children].indexOf(row)
      const j = moveExercise(exs, i, Number(e.target.dataset.move))
      rowsEl.innerHTML = exs.map((x) => exerciseRow(x)).join('')
      rowsEl.children[j]?.scrollIntoView({ block: 'nearest' })
    }
  })
  rowsEl.addEventListener('change', (e) => {
    if (e.target.name === 'superset') e.target.closest('.ex-edit').classList.toggle('ss', e.target.checked)
    // Oefening uit de bibliotheek gekozen: neem de eenheid over (Plank = seconden).
    if (e.target.name === 'name') {
      const lib = libExercise(e.target.value)
      const row = e.target.closest('.ex-edit')
      if (lib) row.querySelector('[name="unit"]').value = lib.eenheid
      row.querySelector('.ex-strava').innerHTML = stravaLinkHtml(e.target.value)
      row.querySelector('.ex-link-slot').innerHTML = ''
    }
  })
  // Invoegpositie = vóór de eerste rij waarvan het midden onder de vinger ligt.
  const dropIndex = (y) => {
    const rows = [...rowsEl.children]
    const k = rows.findIndex((r) => {
      const b = r.getBoundingClientRect()
      return y < b.top + b.height / 2
    })
    return k === -1 ? rows.length : k
  }
  const clearMarks = () => rowsEl.querySelectorAll('.drop-before, .drop-after').forEach((r) => r.classList.remove('drop-before', 'drop-after'))
  makeDraggable(rowsEl, {
    item: '.ex-edit',
    handle: '.drag-handle',
    scroller: sheet,
    onMove: (x, y) => {
      clearMarks()
      if (!Number.isFinite(y)) return
      const rows = rowsEl.children
      const k = dropIndex(y)
      if (k < rows.length) rows[k].classList.add('drop-before')
      else rows[rows.length - 1]?.classList.add('drop-after')
    },
    onDrop: (x, y, el) => {
      clearMarks()
      if (!Number.isFinite(y)) return
      const exs = readExerciseRows(rowsEl)
      const k = dragExercise(exs, [...rowsEl.children].indexOf(el), dropIndex(y))
      rowsEl.innerHTML = exs.map((x) => exerciseRow(x)).join('')
      rowsEl.children[k]?.classList.add('just-dropped')
    },
    onTrash: (el) => {
      const exs = readExerciseRows(rowsEl)
      const backup = exs.map((x) => ({ ...x }))
      const i = [...rowsEl.children].indexOf(el)
      const [removed] = exs.splice(i, 1)
      // Was dit het begin van een superset, dan begint die nu bij de volgende.
      if (!removed.superset && exs[i]?.superset) exs[i].superset = false
      if (exs[0]) exs[0].superset = false
      rowsEl.innerHTML = exs.map((x) => exerciseRow(x)).join('')
      showToast(`${removed.name || 'Oefening'} verwijderd`, () => {
        rowsEl.innerHTML = backup.map((x) => exerciseRow(x)).join('')
      })
    },
  })
  const del = sheet.querySelector('#del-tpl')
  if (del)
    del.onclick = () => {
      const used = state.sessions.filter((s) => s.templateId === tpl.id).length
      const msg = used
        ? `Dit schema is gekoppeld aan ${used} training(en). Die blijven bestaan, maar zonder schema. Verwijderen?`
        : 'Dit schema verwijderen?'
      if (!confirm(msg)) return
      state.templates = state.templates.filter((x) => x.id !== tpl.id)
      for (const s of state.sessions) if (s.templateId === tpl.id) s.templateId = ''
      save()
      closeSheet()
      render()
    }
}

// ---------- Slepen ----------

// Slepen met de vinger (pointer events; HTML5 drag-and-drop werkt niet op de
// iPhone). Met `delay` moet je eerst even vasthouden, zodat gewoon scrollen en
// tikken blijven werken; met delay 0 sleept een aparte greep direct.
// Met `onTrash` verschijnt tijdens het slepen onderin een prullenbak.
function makeDraggable(root, { item, handle, delay = 0, scroller, onStart, onMove, onDrop, onTrash }) {
  let st = null

  const overTrash = () => {
    if (!st?.trash) return false
    const r = st.trash.getBoundingClientRect()
    return st.y >= r.top && st.y <= r.bottom && st.x >= r.left && st.x <= r.right
  }

  // Bij de rand van een scrollend venster blijven = meescrollen. Op de pagina zelf
  // is de onderrand de tabbalk; in een venster ligt de prullenbak onderaan.
  const autoScroll = () => {
    if (!st?.active) return
    const win = scroller === window
    const tabTop = document.querySelector('.tabbar')?.getBoundingClientRect().top || window.innerHeight
    const r = win ? { top: topbarBottom(), bottom: Math.min(window.innerHeight, tabTop) } : scroller.getBoundingClientRect()
    const bottom = st.trash && !st.trash.classList.contains('at-top') ? Math.min(r.bottom, st.trash.getBoundingClientRect().top) : r.bottom
    const edge = 64
    const speed = overTrash() ? 0 : st.y < r.top + edge ? -12 : st.y > bottom - edge ? 12 : 0
    if (speed) {
      if (win) window.scrollBy(0, speed)
      else scroller.scrollTop += speed
      onMove?.(st.x, st.y, st.el)
    }
    st.raf = requestAnimationFrame(autoScroll)
  }

  const cleanup = () => {
    clearTimeout(st?.timer)
    cancelAnimationFrame(st?.raf)
    st?.ghost?.remove()
    st?.trash?.remove()
    st?.el.classList.remove('dragging')
    document.body.classList.remove('is-dragging')
    st = null
  }

  const activate = () => {
    st.active = true
    const r = st.el.getBoundingClientRect()
    st.dx = st.x - r.left
    st.dy = st.y - r.top
    st.ghost = st.el.cloneNode(true)
    st.ghost.classList.add('drag-ghost')
    st.ghost.style.width = `${r.width}px`
    // In een modaal venster (top layer) moet het spook ín dat venster staan om zichtbaar te zijn.
    const layer = root.closest('dialog') || document.body
    if (onTrash) {
      st.trash = document.createElement('div')
      st.trash.className = 'trash-zone'
      st.trash.innerHTML = '<span>' + uico('prullenbak') + '</span> Sleep hierheen om te verwijderen'
      // Op de pagina over de bovenbalk: daar ligt nooit een dag, dus alle dagen
      // (ook zondag onderaan) blijven bereikbaar. In een venster blijft hij onderaan.
      const topbar = document.querySelector('.topbar')
      const tb = topbar?.getBoundingClientRect()
      if (layer === document.body && tb?.height > 0) {
        const safeTop = Math.max(0, parseFloat(getComputedStyle(topbar).paddingTop) - 10)
        st.trash.classList.add('at-top')
        st.trash.style.top = `${Math.max(0, tb.top) + safeTop + 4}px`
        st.trash.style.bottom = 'auto'
        st.trash.style.height = `${Math.max(44, tb.bottom - Math.max(0, tb.top) - safeTop - 8)}px`
      }
      layer.append(st.trash)
    }
    layer.append(st.ghost)
    st.el.classList.add('dragging')
    document.body.classList.add('is-dragging')
    navigator.vibrate?.(20)
    onStart?.(st.el)
    position()
    if (scroller) autoScroll()
  }

  const position = () => {
    st.ghost.style.transform = `translate(${st.x - st.dx}px, ${st.y - st.dy}px)`
    const hot = overTrash()
    st.trash?.classList.toggle('hot', hot)
    st.ghost.classList.toggle('to-trash', hot)
    // Boven de prullenbak geen dag/plek markeren.
    onMove?.(hot ? NaN : st.x, hot ? NaN : st.y, st.el)
  }

  root.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return
    const h = e.target.closest(handle)
    const el = h?.closest(item)
    if (!el || !root.contains(el)) return
    st = { el, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, active: false }
    if (delay) st.timer = setTimeout(activate, delay)
    else {
      e.preventDefault()
      activate()
    }
  })

  window.addEventListener('pointermove', (e) => {
    if (!st) return
    st.x = e.clientX
    st.y = e.clientY
    // Bewegen vóór het vasthouden voorbij is = scrollen, geen slepen.
    if (!st.active) {
      if (Math.hypot(st.x - st.x0, st.y - st.y0) > 8) cleanup()
      return
    }
    position()
  })

  window.addEventListener('pointerup', () => {
    if (!st) return
    if (st.active) {
      if (overTrash()) {
        onMove?.(NaN, NaN, st.el)
        onTrash(st.el)
      } else onDrop?.(st.x, st.y, st.el)
      // De klik die na het loslaten volgt mag geen venster openen.
      const swallow = (ev) => {
        ev.stopPropagation()
        ev.preventDefault()
      }
      const release = () => {
        window.removeEventListener('click', swallow, { capture: true })
        window.removeEventListener('pointerdown', release, { capture: true })
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      // Alleen de klik van dít loslaten; een volgende aanraking telt gewoon.
      window.addEventListener('pointerdown', release, { capture: true, once: true })
      setTimeout(release, 100)
    }
    cleanup()
  })

  window.addEventListener('pointercancel', () => {
    if (st?.active) onDrop?.(NaN, NaN, st.el)
    cleanup()
  })

  // Tijdens slepen niet laten scrollen (iOS negeert touch-action halverwege een gebaar).
  document.addEventListener(
    'touchmove',
    (e) => {
      if (st?.active) e.preventDefault()
    },
    { passive: false },
  )
  // Lang indrukken opent op iOS/desktop anders een contextmenu.
  root.addEventListener('contextmenu', (e) => {
    if (st) e.preventDefault()
  })
}

// Melding onderin met een knop "Ongedaan maken" (verdwijnt na 5 s).
let toastTimer
function showToast(text, undo) {
  document.querySelectorAll('.toast').forEach((t) => t.remove())
  const t = document.createElement('div')
  t.className = 'toast'
  const [main, ...more] = String(text).split('\n')
  t.innerHTML = `<span>${esc(main)}${more.length ? `<small>${more.map(esc).join('<br>')}</small>` : ''}</span>${undo ? '<button type="button">Ongedaan maken</button>' : ''}`
  if (undo)
    t.querySelector('button').onclick = () => {
      t.remove()
      undo()
    }
  // In een open venster moet de melding in dat venster staan om zichtbaar te zijn.
  ;(sheet.open ? sheet : document.body).append(t)
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.remove(), more.length ? 6500 : 5000)
}

// Element onder de vinger, met het sleep-spook zelf genegeerd (pointer-events: none).
const elementAt = (x, y) => (Number.isFinite(x) ? document.elementFromPoint(x, y) : null)

// Agenda: training naar een andere dag slepen.
makeDraggable(view, {
  item: '.session',
  handle: '.s-body:not(.vast)',
  delay: 350,
  scroller: window,
  onStart: () => {
    swipe = null
  },
  onMove: (x, y) => {
    const target = elementAt(x, y)?.closest('[data-drop-date]')
    view.querySelectorAll('.drop-target').forEach((d) => d !== target && d.classList.remove('drop-target'))
    target?.classList.add('drop-target')
  },
  onDrop: (x, y, el) => {
    view.querySelectorAll('.drop-target').forEach((d) => d.classList.remove('drop-target'))
    const date = elementAt(x, y)?.closest('[data-drop-date]')?.dataset.dropDate
    const id = el.querySelector('[data-id]')?.dataset.id
    const s = state.sessions.find((x) => x.id === id)
    if (!s || !date || date === s.date) return
    const move = (all) => {
      const origDate = s.date
      s.date = date
      if (all) applyToFollowing(s, origDate, {}, daysBetween(origDate, date))
      save()
      render()
      if (all) showToast('🔁 Alle volgende weken ook verplaatst')
    }
    if (seriesOf(s)) askSeriesScope(move)
    else move(false)
  },
  onTrash: (el) => {
    const id = el.querySelector('[data-id]')?.dataset.id
    const i = state.sessions.findIndex((x) => x.id === id)
    if (i === -1) return
    const [removed] = state.sessions.splice(i, 1)
    save()
    render()
    const t = typeById(removed.typeId)
    showToast(`${removed.title || t.name} verwijderd`, () => {
      state.sessions.splice(i, 0, removed)
      save()
      render()
    })
  },
})

// Oefening in een lijst van i naar positie `to` (index vóór het verwijderen)
// verplaatsen. Supersets blijven kloppen: wie uit het begin van een superset
// wordt gehaald draagt die rol over, en wie midden in een superset landt doet mee.
function dragExercise(exs, i, to) {
  if (to === i || to === i + 1) return i
  const [moved] = exs.splice(i, 1)
  if (!moved.superset && exs[i]?.superset) exs[i].superset = false
  const k = to > i ? to - 1 : to
  moved.superset = k > 0 && !!exs[k]?.superset
  exs.splice(k, 0, moved)
  if (exs[0]) exs[0].superset = false
  return k
}

// ---------- Acties ----------

const actions = {
  'melding-test': (el) => {
    el.disabled = true
    import('./meldingen.js')
      .then((m) => m.test())
      .then(() => showToast('Testmelding verstuurd. Hij kan een paar seconden onderweg zijn.'))
      .catch((err) => showToast(err?.message || 'Dat lukte niet.'))
      .finally(() => (el.disabled = false))
  },
  'prev-week': () => {
    ui.weekStart = addDays(ui.weekStart, -7)
    render()
  },
  'next-week': () => {
    ui.weekStart = addDays(ui.weekStart, 7)
    render()
  },
  'cal-mode': (el) => {
    ui.calMode = el.dataset.mode
    if (ui.calMode === 'maand') ui.month = new Date(ui.weekStart.getFullYear(), addDays(ui.weekStart, 3).getMonth(), 1)
    render()
    if (ui.calMode === 'week' && agendaScrolls()) scrollToWeek(ui.weekStart)
    else window.scrollTo(0, 0)
  },
  'prev-month': () => {
    ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() - 1, 1)
    render()
  },
  'next-month': () => {
    ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() + 1, 1)
    render()
  },
  'this-month': () => {
    ui.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    render()
  },
  'cal-day': (el) => {
    ui.weekStart = startOfWeek(fromKey(el.dataset.date))
    ui.calMode = 'week'
    render()
    if (agendaScrolls()) scrollToWeek(ui.weekStart)
    document.querySelector(`[data-date="${el.dataset.date}"]`)?.closest('.day')?.scrollIntoView({ block: 'center' })
  },
  'this-week': () => {
    ui.weekStart = startOfWeek(new Date())
    render()
  },
  'weeks-earlier': () => {
    ui.scrollFrom -= 8
    render()
  },
  'plan-new': () => openPlanSheet(),
  'block-load': () => openBlockLoadSheet(),
  'block-remove': (el) => askRemoveBlock(el.dataset.id),
  'block-refresh': (el) => {
    const b = blockById(el.dataset.id)
    if (b?.source) openBlockImportSheet(b.source)
  },
  'icu-sync': () => icuSync(),
  'icu-disconnect': () => icuDisconnect(),
  'icu-setup': () => {
    ui.tab = 'meer'
    ui.morePage = 'horloge'
    render()
    window.scrollTo(0, 0)
  },
  'plan-repeat': (el) => askRepeatPlanWeek(state.sessions.find((s) => s.id === el.dataset.id), false),
  'plan-back': (el) => askRepeatPlanWeek(state.sessions.find((s) => s.id === el.dataset.id), true),
  'plan-remove': () => askRemovePlan(activePlan()?.id),
  add: (el) => openSessionSheet(null, el.dataset.date),
  edit: (el) => {
    const s = state.sessions.find((x) => x.id === el.dataset.id)
    if (s.run && isRunType(s.typeId)) openRunSheet(s)
    else if (isWorkoutSession(s)) openWorkoutSheet(s)
    else openSessionDetail(s)
  },
  ...workoutActions,
  ...runActions,
  toggle: (el) => {
    const s = state.sessions.find((x) => x.id === el.dataset.id)
    s.done = !s.done
    save()
    render()
    if (s.done) afterTick(s)
  },
  'edit-template': (el) => openTemplateSheet(templateById(el.dataset.id)),
  'template-new': () => openTemplateSheet(null),
  // Schema in je agenda zetten: het gewone planscherm, met dit schema en Gym al gekozen.
  'template-plan': (el) => {
    const gym = state.types.find((t) => t.id === 'gym' && !t.hidden)
    openSessionSheet(null, todayKey(), { templateId: el.dataset.id, ...(gym ? { typeId: gym.id } : {}) })
  },
  'goto-plannen': () => {
    ui.tab = 'meer'
    ui.morePage = 'plannen'
    render()
    window.scrollTo(0, 0)
  },
  'goto-meer': (el) => {
    ui.tab = 'meer'
    ui.morePage = el.dataset.page
    render()
    window.scrollTo(0, 0)
  },
  'view-menu': () => openViewSheet(),
  'set-reminder': (el) => {
    state.settings ||= {}
    state.settings.reminder = el.dataset.when
    save()
    render()
  },
  'set-reminder-weeks': (el) => {
    state.settings ||= {}
    state.settings.reminderWeeks = Number(el.dataset.weeks)
    save()
    render()
  },
  'export-reminders': () => exportReminders(),
  'day-sheet': (el) => openDaySheet(el.dataset.date),
  'period-today': () => {
    const k = todayKey()
    setPeriod(k, !isPeriod(k))
    save()
    render()
    showToast(isPeriod(k) ? 'Vandaag staat op ongesteld 🩸' : 'Ongesteld voor vandaag weggehaald')
  },
  'more-page': (el) => {
    ui.morePage = el.dataset.page
    render()
    window.scrollTo(0, 0)
    if (ui.morePage === 'overzicht') countUp(view)
  },
  'more-back': () => {
    ui.morePage = null
    render()
    window.scrollTo(0, 0)
  },
  'set-view': (el) => setView(el.dataset.view),
  'set-theme': (el) => {
    state.settings ||= {}
    state.settings.theme = el.dataset.theme
    save()
    applyTheme()
    render()
    showToast(`Thema ${THEMES.find((t) => t.id === themeId()).name} 💛`)
  },
  'delete-type': (el) => {
    const t = typeById(el.dataset.id)
    if (state.types.filter((x) => !x.hidden).length <= 1) return alert('Je hebt minstens één activiteit nodig.')
    if (!confirm(`"${t.name}" verwijderen?`)) return
    // Gebruikte types alleen verbergen, zodat oude trainingen hun naam houden.
    if (state.sessions.some((s) => s.typeId === t.id)) t.hidden = true
    else state.types = state.types.filter((x) => x.id !== t.id)
    save()
    render()
  },
  export: exportData,
  'welcome-done': () => {
    state.settings ||= {}
    state.settings.welcomed = true
    state.settings.seenVersion = Number(APP_VERSION)
    save()
    render()
    window.scrollTo(0, 0)
  },
  'show-changelog': () => openChangelog(0),
  'kies-profiel': (el) => {
    const eerste = !appProfiel()
    if (el.dataset.profiel === appProfiel()) return
    zetProfiel(el.dataset.profiel)
    render()
    if (coachAan()) startCoach()
    window.scrollTo(0, 0)
    showToast(eerste ? profielCfg().welkom || 'Hoi Tara! 💛' : `Profiel: ${profielNaam()}`)
  },
  'zones-wis': () => {
    if (state.settings) delete state.settings.zones
    save()
    render()
  },
  'show-welcome': () => {
    state.settings ||= {}
    state.settings.welcomed = false
    save()
    render()
    window.scrollTo(0, 0)
  },
  'force-update': async () => {
    // Alleen de app-cache wissen (niet localStorage) en vers ophalen.
    try {
      const reg = await navigator.serviceWorker?.getRegistration()
      await reg?.update()
      for (const k of await caches.keys()) await caches.delete(k)
    } catch {
      // Geen cache-API: gewoon herladen.
    }
    location.reload()
  },
  import: () => document.getElementById('import-file').click(),
  reset: () => {
    if (!confirm('Alle trainingen, schema\'s en activiteiten wissen? Dit kan niet ongedaan worden gemaakt.')) return
    state = defaultState()
    ui.morePage = null
    save()
    render()
  },
}

view.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]')
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el)
})

view.addEventListener('submit', (e) => {
  if (e.target.id !== 'zones-form') return
  e.preventDefault()
  bewaarZones(e.target)
})

view.addEventListener('input', (e) => {
  const field = e.target.dataset.field
  if (!field || !ui.active) return
  const row = e.target.closest('.set-row')
  const ex = activeLog().exercises[row ? row.dataset.ex : e.target.dataset.ex]
  const target = row ? ex.sets[row.dataset.set] : ex
  target[field] = field === 'note' ? e.target.value : e.target.value.trim()
  save()
})

view.addEventListener('submit', (e) => {
  if (e.target.id === 'icu-form') {
    e.preventDefault()
    icuConnect(e.target)
    return
  }
  if (e.target.id !== 'type-form') return
  e.preventDefault()
  const fd = new FormData(e.target)
  const name = fd.get('name').trim()
  if (!name) return
  state.types.push({ id: uid(), name, emoji: fd.get('emoji').trim() || '⭐' })
  save()
  render()
})

view.addEventListener('change', (e) => {
  const k = e.target.dataset.coachVlag
  if (k !== 'coach.aan' && k !== 'coach.checkin') return
  try {
    localStorage.setItem(k, e.target.checked ? '1' : '0')
  } catch {
    // Opslag geblokkeerd: dan blijft het zoals het was.
  }
  if (k === 'coach.aan') {
    meldingenOpnieuw()
    if (e.target.checked) startCoach()
    else coachMod?.stop()
    showToast(e.target.checked ? 'Coachkoppeling staat aan' : 'Coachkoppeling staat uit. Je gegevens blijven bewaard.')
  }
  render()
})

view.addEventListener('change', (e) => {
  if (!('voedingTonen' in e.target.dataset)) return
  try {
    localStorage.setItem('voeding.tonen', e.target.checked ? '1' : '0')
  } catch {
    // Opslag geblokkeerd: dan blijft het zoals het was.
  }
  render()
})

view.addEventListener('change', (e) => {
  if (e.target.dataset.icu === 'auto' && icu) {
    icu.auto = e.target.checked
    icuSave()
  }
  const key = e.target.dataset.setting
  if (!key) return
  state.settings ||= {}
  state.settings[key] = e.target.checked
  save()
  if (key === 'emoji') {
    renderTabIcons()
    render()
    showToast(e.target.checked ? 'Emoji staan aan 😊' : 'Eigen icoontjes staan aan 🎨')
  }
})

view.addEventListener('change', async (e) => {
  if (e.target.id !== 'import-file' || !e.target.files[0]) return
  try {
    const parsed = JSON.parse(await e.target.files[0].text())
    e.target.value = ''
    if (isBlockJson(parsed)) return openBlockImportSheet(parsed)
    if (!isValidState(parsed)) throw new Error('ongeldig')
    if (!confirm('Huidige gegevens vervangen door deze back-up?')) return
    const voeding = parsed.voeding
    delete parsed.voeding
    state = normalize(parsed)
    save()
    let voedingFout = false
    if (voeding) {
      try {
        await (await import('./voeding/backup.js')).importeer(voeding)
      } catch {
        voedingFout = true
      }
    }
    render()
    alert(voedingFout ? 'Back-up teruggezet, maar Voeding kon niet worden teruggezet.' : 'Back-up teruggezet.')
  } catch {
    alert('Dit bestand is geen geldige Tarapp-back-up.')
  }
})

// ---------- Herinneringen via de Agenda-app ----------
// Een webapp kan op de iPhone niet zelf op een vast moment een melding sturen
// (daar is een server voor nodig). Daarom zetten we de komende trainingen als
// .ics-bestand in de Agenda-app, met een herinnering erbij: die meldt de iPhone zelf.

const REMINDER_OPTIONS = [
  { id: 'ochtend', name: 'Om 8:00 op de dag zelf' },
  { id: 'avond', name: 'De avond ervoor om 20:00' },
  { id: 'uur', name: 'Een uur van tevoren', note: 'zonder tijd: om 8:00' },
]
const reminderWhen = () => (REMINDER_OPTIONS.some((o) => o.id === state.settings?.reminder) ? state.settings.reminder : 'ochtend')
const reminderWeeks = () => Number(state.settings?.reminderWeeks) || 4

const icsEsc = (t) => String(t).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
const icsDate = (k) => k.replaceAll('-', '')
// Regels van meer dan 75 tekens vouwen, zoals het formaat voorschrijft.
const icsFold = (line) => line.match(/.{1,73}/gu)?.join('\r\n ') ?? line

function icsText() {
  const today = todayKey()
  const until = toKey(addDays(new Date(), reminderWeeks() * 7))
  const when = reminderWhen()
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tarapp//NL', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Tarapp']
  const list = sortSessions(state.sessions.filter((s) => !s.done && s.date >= today && s.date <= until))
  for (const s of list) {
    const t = typeById(s.typeId)
    const timed = /^\d{1,2}:\d{2}/.test(s.time || '')
    const [hh, mm] = timed ? s.time.split(':').map(Number) : [0, 0]
    // Minuten na middernacht van de dag zelf; de herinnering rekent vanaf het begin.
    const start = timed ? hh * 60 + (mm || 0) : 0
    const remindAt = when === 'avond' ? -240 : when === 'uur' && timed ? start - 60 : 8 * 60
    const offset = remindAt - start
    const trig = `${offset < 0 ? '-' : ''}PT${Math.abs(offset)}M`
    const what = [s.run?.label, s.note].filter(Boolean).join(' · ')
    lines.push(
      'BEGIN:VEVENT',
      `UID:tarapp-${s.id}@tarapp`,
      `DTSTAMP:${stamp}`,
      timed
        ? `DTSTART:${icsDate(s.date)}T${pad(hh)}${pad(mm || 0)}00`
        : `DTSTART;VALUE=DATE:${icsDate(s.date)}`,
      timed ? `DURATION:PT${Number(s.duration) || 60}M` : `DTEND;VALUE=DATE:${icsDate(toKey(addDays(fromKey(s.date), 1)))}`,
      icsFold(`SUMMARY:${icsEsc(`${t.emoji || ''} ${s.title || t.name}`.trim())}`),
      ...(what ? [icsFold(`DESCRIPTION:${icsEsc(what)}`)] : []),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      icsFold(`DESCRIPTION:${icsEsc(`Tarapp: ${s.title || t.name} 💛`)}`),
      `TRIGGER:${trig}`,
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return { text: lines.join('\r\n') + '\r\n', count: list.length }
}

function exportReminders() {
  const { text, count } = icsText()
  if (!count) return showToast('Er staan de komende weken geen trainingen in je agenda')
  const file = new File([text], `tarapp-${todayKey()}.ics`, { type: 'text/calendar' })
  // Openen laat iPhone vragen om alles aan de Agenda-app toe te voegen.
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  state.settings ||= {}
  state.settings.reminderLast = todayKey()
  save()
  render()
  showToast(`${count} trainingen klaargezet voor je agenda 💛`)
}

function renderRemindersCard() {
  const when = reminderWhen()
  const weeks = reminderWeeks()
  const last = state.settings?.reminderLast
  return `
    <section class="card">
      <p class="muted">Zet je komende trainingen in de Agenda-app van je iPhone, met een herinnering erbij. Die herinnering komt van je iPhone zelf, ook als Tarapp dicht is.</p>
      <h2>Wanneer wil je een herinnering?</h2>
      <div class="theme-list" role="radiogroup" aria-label="Moment van de herinnering">
        ${REMINDER_OPTIONS.map(
          (o) => `
          <button type="button" class="theme-opt view-opt ${o.id === when ? 'on' : ''}" role="radio" aria-checked="${o.id === when}" data-action="set-reminder" data-when="${o.id}">
            <span class="view-pic pic-${o.id}" aria-hidden="true">⏰</span>
            <span class="theme-text"><strong>${esc(o.name)}</strong>${o.note ? `<span class="muted">${esc(o.note)}</span>` : ''}</span>
            <span class="theme-check" aria-hidden="true">${CHECK_ICON}</span>
          </button>`,
        ).join('')}
      </div>
      <div class="segmented rem-weeks" role="radiogroup" aria-label="Hoe ver vooruit">
        ${[2, 4, 8].map((w) => `<button type="button" class="${w === weeks ? 'on' : ''}" data-action="set-reminder-weeks" data-weeks="${w}">${w} weken</button>`).join('')}
      </div>
      <button type="button" class="btn primary block" data-action="export-reminders">${uico('agenda')}Zet in mijn agenda</button>
      ${last ? `<p class="muted">Laatst gedaan op ${shortDate(fromKey(last))}.</p>` : ''}
    </section>
    <p class="muted">Pas je later iets aan in Tarapp, doe dit dan opnieuw. Je iPhone kan dan dubbele afspraken laten zien; die verwijder je in de Agenda-app.</p>`
}

async function exportData() {
  // Voeding staat in een eigen opslag (IndexedDB); die gaat er als los blok bij.
  let voeding = null
  try {
    voeding = await (await import('./voeding/backup.js')).exporteer()
  } catch {
    // Geen IndexedDB of module niet te laden: de back-up van de rest gaat gewoon door.
  }
  const json = JSON.stringify(voeding ? { ...state, voeding } : state, null, 2)
  const name = `tarapp-backup-${todayKey()}.json`
  const file = new File([json], name, { type: 'application/json' })
  // Op iPhone werkt het deelmenu beter dan een download ("Bewaar in Bestanden").
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Tarapp back-up' })
      return
    } catch (err) {
      if (err.name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tab]')
  if (!btn) return
  ui.tab = btn.dataset.tab
  ui.morePage = null
  render()
  if (ui.tab === 'week' && ui.calMode === 'week' && agendaScrolls()) scrollToWeek(new Date())
  else window.scrollTo(0, 0)
  if (ui.tab === 'overzicht') countUp(view)
})

fab.addEventListener('click', () => {
  if (ui.tab === 'schemas') return openTemplateSheet(null)
  // In de huidige week: vandaag; anders de maandag van de getoonde week.
  const isCurrent = toKey(ui.weekStart) === toKey(startOfWeek(new Date()))
  openSessionSheet(null, isCurrent ? todayKey() : toKey(ui.weekStart))
})

// Bij terugkeren naar de app op een nieuwe dag: "vandaag" bijwerken.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return
  render()
  icuAutoSync()
})

// Een niet-afgeronde training van de afgelopen 12 uur meteen weer openen,
// bijv. als iOS de app halverwege de training heeft afgesloten.
const unfinished = state.sessions.find((s) => s.log && !s.log.endedAt && Date.now() - s.log.startedAt < 12 * 3600e3)
if (unfinished) ui.active = unfinished.id
const unfinishedRun = state.sessions.find((s) => s.runLog && !s.runLog.endedAt && Date.now() - s.runLog.startedAt < 3 * 3600e3)
if (unfinishedRun) ui.run = unfinishedRun.id

// Terug van Strava na het koppelen (#strava=ok of #strava=fout-…): naar Meer → Strava, met een melding.
const stravaTerug = (location.hash.match(/[#&](strava=[a-z-]+)/) || [])[1]
if (stravaTerug) {
  history.replaceState(history.state, '', location.pathname + location.search)
  ui.tab = 'meer'
  ui.morePage = 'strava'
  laadStrava()
    .then((m) => m.verwerkTerugkeer(stravaTerug, stravaCtx()))
    .then(() => ui.morePage === 'strava' && render())
    .catch(() => {})
} else if (accountIngelogd() && Date.now() - (stravaCache()?.at || 0) > 86400e3) {
  // Eens per dag nagaan of Strava aanstaat en de koppeling er nog is. De rij onder Meer verschijnt pas als
  // Strava aanstaat, dus daarna één keer opnieuw tekenen als dat veranderde.
  const wasActief = !!stravaCache()?.actief
  laadStrava()
    .then((m) => m.ververs())
    .then((c) => { if (!!c?.actief !== wasActief) render() })
    .catch(() => {})
}

// Koppel-link voor een tweede apparaat van Voeding: meteen naar Voeding.
if (/[#&]voeding=/.test(location.hash) && voedingTonen()) ui.tab = 'voeding'

// Icoontjes in de vaste HTML (tabbalk), en Voeding of Overzicht als tweede tab.
renderTabbar()
renderTabIcons()
applyTheme()

render()

// Geopend vanuit een melding (?doel=coach of ?doel=gewicht): daarheen, en de URL weer schoon.
{
  const doel = new URLSearchParams(location.search).get('doel')
  if (doel) {
    history.replaceState(history.state, '', location.pathname + location.hash)
    openDoel(doel)
  }
}
showChangesSinceLastVisit()
icuAutoSync()

// Vraag de browser de opslag niet op te ruimen bij ruimtegebrek.
async function requestPersistence() {
  if (!navigator.storage?.persist) return
  try {
    ui.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist())
    if (ui.tab === 'meer') render()
  } catch {
    // Niet ondersteund of geweigerd: status blijft onbekend.
  }
}
requestPersistence()

// ---------- Updates ----------

// Een nieuwe service worker neemt het over -> pagina herladen zodat de nieuwe
// versie meteen zichtbaar is. Niet tijdens een lopende rusttimer of open sheet;
// dan wachten tot die klaar is. Gegevens staan in localStorage en blijven staan.
let reloadPending = false
function reloadWhenIdle() {
  if (ui.restEnd || ui.hold || ui.run || sheet.open) {
    reloadPending = true
    return
  }
  location.reload()
}
setInterval(() => {
  if (reloadPending && !ui.restEnd && !ui.hold && !ui.run && !sheet.open) location.reload()
}, 1000)

async function checkForUpdate() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    await reg?.update()
  } catch {
    // Offline: gewoon de huidige versie blijven gebruiken.
  }
}

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Bij de allereerste installatie is er niets te verversen.
    if (hadController) reloadWhenIdle()
  })
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {})
  // iOS houdt de app vaak "open" op de achtergrond; check bij terugkomen.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
  })
}
