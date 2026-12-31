// De coachkoppeling in de app, van begin tot eind (jsdom, echte coachmodules, nep-Worker):
// plan binnenhalen, briefing lezen en een vraag met één tik beantwoorden, bericht gelezen, ochtend-check-in,
// rood → wissel naar fietsen, pijnvraag met drie plekken, status naar de coach, Meer → Coach, koppeling uit.
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { laadTarapp, wacht } from './tarapp-dom.mjs'

process.env.TZ = 'Europe/Amsterdam'
const NU = '2026-12-03T08:30:00Z' // donderdag 09:30 in Amsterdam
mock.timers.enable({ apis: ['Date'], now: Date.parse(NU) })

const PLAN = {
  schema: 'tarapp-coach-plan/1',
  profiel: 'oscar',
  versie: '2026-12-02T20:00:00+01:00',
  naam: 'Opbouw naar de trail',
  pijnplekken: ['knie', 'hiel links', 'hiel rechts'],
  weken: [
    {
      code: 'W1',
      dagen: [
        { id: 'p-di', datum: '2026-12-01', sessie: 'gym A', type: 'gym', omvang: '45 min' },
        { id: 'p-do', datum: '2026-12-03', sessie: 'rustig', type: 'run', omvang: '6 km', doel_hr: { max: 145 } },
        { id: 'p-za', datum: '2026-12-05', sessie: 'lange duur', type: 'long', omvang: '10 km', check48: true },
      ],
    },
  ],
}
const BRIEFING = {
  schema: 'tarapp-briefing/1',
  profiel: 'oscar',
  datum: '2026-12-03',
  modus: 'dag',
  gemaakt: '2026-12-03T05:47:00+01:00',
  kop: 'Knie/hiel: 🟡 — vandaag 6 km vlak rustig',
  secties: [{ titel: 'Vandaag', type: 'lijst', items: ['6 km rustig'] }],
  vragen: [{ id: 'sessie-gisteren', tekst: 'Hoe voelde de run van gisteren?', opties: ['Makkelijk', 'Goed', 'Zwaar'], vrij: true }],
}

let huidigPlan = { plan: PLAN, etag: '"p1"' }
const calls = []
async function nepWorker(url, init = {}) {
  const u = new URL(url)
  const method = init.method || 'GET'
  calls.push({ method, pad: u.pathname, body: init.body ? JSON.parse(init.body) : null, auth: init.headers?.Authorization })
  if (method === 'POST') return Response.json({ ok: true })
  if (u.pathname === '/coach/plan') return Response.json({ profiel: 'oscar', plan: huidigPlan.plan }, { headers: { ETag: huidigPlan.etag } })
  if (u.pathname === '/coach/berichten') return Response.json({ profiel: 'oscar', berichten: { berichten: [{ id: 'b1', datum: '2026-12-02', titel: 'Welkom bij het plan', tekst: 'Rustig beginnen.' }] } }, { headers: { ETag: '"b1"' } })
  if (u.pathname === '/coach/briefing') return Response.json({ profiel: 'oscar', datum: '2026-12-03', briefing: BRIEFING }, { headers: { ETag: '"f1"' } })
  return new Response('{}', { status: 404 })
}
const posts = (pad) => calls.filter((c) => c.method === 'POST' && c.pad === pad).map((c) => c.body)

const oscarState = JSON.stringify({
  version: 1,
  types: [
    { id: 'hardlopen', name: 'Hardlopen', emoji: '🏃' },
    { id: 'mediteren', name: 'Mediteren', emoji: '🪷' },
  ],
  templates: [],
  sessions: [{ id: 'run1', typeId: 'hardlopen', title: 'Eigen rondje', date: '2026-12-03', time: '', duration: 30, templateId: '', note: '', done: false }],
  series: [],
  plans: [],
  blocks: [],
  body: { weights: {}, period: [] },
  settings: { welcomed: true, seenVersion: 999, medAdded: true, profiel: 'oscar' },
})
// Gisteren tijdens de training knie 5: vandaag rood.
const gisteren = JSON.stringify({ '2026-12-02': { datum: '2026-12-02', na_training: [{ sessie_id: 'x1', pijn_tijdens: { knie: 5 }, rpe: 6, mank: false, notitie: null }] } })

const t = laadTarapp({ nu: NU, echteModules: nepWorker, ls: { 'sportagenda.v1': oscarState, 'coach.checkins': gisteren } })
const doc = t.w.document
const $ = (sel) => doc.querySelector(sel)
const state = () => t.run('state')
const klik = (el) => {
  assert.ok(el, 'knop niet gevonden')
  el.click()
}

test('opstarten: plan komt in de agenda als blok, met melding; vaste ids; eigen training onaangeroerd', async () => {
  await wacht(400)
  assert.deepEqual(t.fouten, [])
  const coach = state().sessions.filter((s) => s.bron === 'coach')
  assert.deepEqual(coach.map((s) => s.id).sort(), ['c_p-di', 'c_p-do', 'c_p-za'])
  assert.ok(state().sessions.some((s) => s.id === 'run1' && s.typeId === 'hardlopen'), 'eigen training blijft')
  const blok = state().blocks.find((b) => b.bron === 'coach')
  assert.equal(blok.id, 'coachplan_oscar')
  assert.ok(state().types.some((x) => x.id === 'gym'), 'ontbrekende activiteit toegevoegd')
  assert.match($('.coach-toast').textContent, /Coach heeft je schema bijgewerkt: 3 nieuw/)
  klik($('.coach-toast button'))
  assert.match($('#sheet').textContent, /Wat de coach veranderde/)
  t.run('closeSheet()')
  assert.ok(calls.every((c) => c.auth === `Bearer ${'x'.repeat(43)}`), 'alleen de account-sessie, geen GitHub-token')
})

test('tab Coach staat tussen Voeding en Schema\'s, met een stip zolang er iets open staat', async () => {
  const tabs = [...doc.querySelectorAll('.tabbar button')].filter((b) => !b.hidden).map((b) => b.dataset.tab)
  assert.deepEqual(tabs, ['week', 'voeding', 'coach', 'schemas', 'meer'])
  assert.ok(doc.querySelector('.tabbar [data-tab="coach"]').classList.contains('stip'), 'check-in open en nieuwe briefing: stip')
  assert.equal($('#coach-vandaag'), null, 'niet meer in de agenda')
  klik(doc.querySelector('.tabbar [data-tab="coach"]'))
  await wacht(50)
  assert.ok($('#coach-vandaag'), 'coachblok in de tab Coach')
  assert.ok($('#coach-root'), 'verbinding en archief in de tab Coach')
})

test('briefing lezen en een vraag met één tik beantwoorden', async () => {
  const kaart = $('#coach-vandaag .coach-briefing-kaart')
  assert.ok(kaart, 'briefingkaart bovenaan vandaag')
  assert.match(kaart.textContent, /vandaag 6 km vlak rustig/)
  assert.ok(kaart.querySelector('.coach-badge'), 'nieuw: badge')
  klik(kaart)
  assert.match($('#sheet .bf-kop').textContent, /6 km vlak/)
  klik([...doc.querySelectorAll('#sheet [data-optie]')].find((b) => b.textContent === 'Goed'))
  await wacht(50)
  assert.deepEqual(
    posts('/coach/antwoord').map(({ id, ...b }) => (assert.match(id, /^[A-Za-z0-9_-]{8,64}$/), b)),
    [{ datum: '2026-12-03', vraag_id: 'sessie-gisteren', antwoord: 'Goed', tekst: null }],
  )
  klik($('#sheet #cancel'))
  assert.equal($('#coach-vandaag .coach-briefing-kaart .coach-badge'), null, 'gelezen: badge weg')
})

test('vragen: eigen regel zolang er iets open staat, met alleen de vragen in het venster', async () => {
  assert.equal($('#coach-vandaag .coach-vragen'), null, 'net beantwoord: geen regel')
  t.w.localStorage.removeItem('coach.antwoorden')
  t.run('render()')
  klik($('#coach-vandaag .coach-vragen'))
  assert.equal($('#sheet .bf-kop'), null, 'niet de hele briefing')
  klik([...doc.querySelectorAll('#sheet [data-optie]')].find((b) => b.textContent === 'Zwaar'))
  assert.ok($('#sheet .bf-klaar'))
  assert.equal($('#sheet [data-optie="Zwaar"]').getAttribute('aria-pressed'), 'true')
  await wacht(50)
  assert.equal(posts('/coach/antwoord').at(-1).antwoord, 'Zwaar')
  klik($('#sheet #cancel'))
  assert.equal($('#coach-vandaag .coach-vragen'), null, 'beantwoord: regel weg na sluiten')
})

test('tab Coach: wat op je wacht staat boven vandaag en de briefing; training van vandaag is af te vinken; geen emoji', () => {
  const koppen = [...doc.querySelectorAll('#view .pref-head')].map((x) => x.textContent)
  assert.deepEqual(koppen, ['Wacht op jou', 'Vandaag', 'Briefing', 'Terugkijken'])
  assert.ok($('.coach-doen .coach-checkin'), 'check-in eerst')
  assert.ok($('.coach-dag .check[data-id="run1"]'))
  assert.ok($('.coach-dag .s-body.vast'), 'niet te verslepen buiten de agenda')
  assert.doesNotMatch($('#view').textContent, /\p{Emoji_Presentation}|\uFE0F/u)
})

test('getypte notitie blijft staan als er intussen iets binnenkomt', () => {
  const typ = (tekst) => {
    const veld = $('#coach-vandaag [name=notitie]')
    veld.value = tekst
    veld.dispatchEvent(new t.w.Event('input', { bubbles: true }))
  }
  typ('slecht geslapen')
  t.run('render()')
  assert.equal($('#coach-vandaag [name=notitie]').value, 'slecht geslapen')
  typ('')
})

test('bericht: openen toont de tekst en telt als gelezen, daarna staat het bij Eerdere berichten', async () => {
  const b = $('#coach-vandaag .coach-bericht')
  assert.match(b.textContent, /Welkom bij het plan/)
  klik(b)
  assert.match($('#sheet').textContent, /Rustig beginnen/)
  klik($('#sheet #cancel'))
  await wacht(50)
  assert.equal($('#coach-vandaag .coach-bericht'), null)
  assert.deepEqual(posts('/coach/status').at(-1).berichten_gelezen, ['b1'])
  assert.match($('#coach-root [data-vouw="berichten"]').textContent, /Welkom bij het plan/)
})

test('ochtend-check-in: één tik per vraag, lokaal bewaard en verstuurd, met verkeerslicht rood', async () => {
  const kaart = $('#coach-vandaag .coach-checkin')
  assert.ok(kaart, 'check-in kaart (na 04:00, nog niet ingevuld)')
  const kies = (veld, w) => klik(kaart.querySelector(`[data-c="${veld}"][data-w="${w}"]`))
  kies('pijn:knie', 2)
  kies('pijn:hiel links', 1)
  kies('pijn:hiel rechts', 1)
  kies('stijfheid', '<5')
  assert.equal(kaart.querySelector('[data-c="werkdag"]'), null, 'werkdag zit niet meer in de ochtend-check-in')
  klik(kaart.querySelector('[data-c="opslaan"]'))
  await wacht(50)
  const lokaal = JSON.parse(t.w.localStorage.getItem('coach.checkins'))['2026-12-03']
  assert.deepEqual(lokaal.ochtend.pijn, { knie: 2, 'hiel links': 1, 'hiel rechts': 1 })
  const p = posts('/coach/checkin').at(-1)
  assert.equal(p.ochtend.stijfheid_hiel, '<5')
  assert.ok(!('werkdag' in p.ochtend), 'ochtend stuurt geen werkdag mee (anders wist hij die van na werk)')
  assert.equal(p.ochtend.rusthartslag, null, 'niet ingevuld = null, nooit 0')
  assert.equal(p.verkeerslicht.kleur, 'rood')
  assert.equal($('#coach-vandaag .coach-checkin'), null, 'ingevuld: kaart weg')
  assert.ok(!doc.querySelector('.tabbar [data-tab="coach"]').classList.contains('stip'), 'alles gedaan en gelezen: geen stip')
  assert.match($('#coach-vandaag .coach-licht.rood').textContent, /Vandaag niet hardlopen/)
})

test('rood: "Wissel vandaag naar fietsen" (met Ongedaan maken), en de status gaat naar de coach', async () => {
  klik($('#coach-vandaag [data-c="wissel"]'))
  const vandaag = () => state().sessions.filter((s) => s.date === '2026-12-03')
  assert.deepEqual(vandaag().map((s) => s.typeId), ['fietsen', 'fietsen'])
  assert.ok(vandaag().every((s) => s.coachStatus?.status === 'aangepast' && s.coachStatus.reden === 'pijn'))
  klik([...doc.querySelectorAll('.toast button')].find((b) => /Ongedaan/.test(b.textContent)))
  assert.deepEqual(vandaag().map((s) => s.typeId), ['hardlopen', 'hardlopen'])
  klik($('#coach-vandaag [data-c="wissel"]'))
  await wacht(1800) // status gaat even na het opslaan
  const st = posts('/coach/status').flatMap((b) => b.sessies || [])
  const doe = st.filter((s) => s.sessie_id === 'p-do').at(-1)
  assert.equal(doe.status, 'aangepast')
  assert.equal(doe.aangepast_naar.type, 'fietsen')
  assert.ok(!st.some((s) => s.sessie_id === 'run1'), 'eigen trainingen gaan niet naar de coach')
})

test('pijnvraag na een training: drie plekken, RPE en mank; null waar niets is ingevuld', async () => {
  t.run(`openShinSheet(state.sessions.find((s) => s.id === 'run1'))`)
  await wacht(100)
  const sh = $('#sheet')
  assert.equal(sh.querySelectorAll('fieldset[data-plek]').length, 3)
  klik(sh.querySelector('[data-veld="pijn:knie"][data-waarde="2"]'))
  klik(sh.querySelector('[data-veld="pijn:hiel links"][data-waarde="4"]'))
  klik(sh.querySelector('[data-veld="rpe"][data-waarde="6"]'))
  klik(sh.querySelector('[data-veld="mank"][data-waarde="nee"]'))
  klik(sh.querySelector('#opslaan'))
  await wacht(100)
  const run = state().sessions.find((s) => s.id === 'run1')
  assert.deepEqual(run.pijn, { knie: 2, 'hiel links': 4, 'hiel rechts': null })
  assert.equal(run.shin, 4, 'hoogste score voor het bestaande overzicht')
  assert.equal(run.rpe, 6)
  assert.equal(run.mank, false)
  const na = posts('/coach/checkin').at(-1).na_training[0]
  assert.equal(na.sessie_id, 'run1')
  assert.deepEqual(na.pijn_tijdens, { knie: 2, 'hiel links': 4, 'hiel rechts': null })
})

test('"Niet gedaan of anders?" werkt in het gymvenster én in het venster voor runs', async () => {
  for (const [id, open] of [
    ['p-di', 'openWorkoutSheet'],
    ['p-za', 'openSessionDetail'],
  ]) {
    t.run(`${open}(state.sessions.find((s) => s.coachId === '${id}'))`)
    const knop = $('#sheet #coach-status')
    assert.ok(knop, `${id}: knop zichtbaar`)
    klik(knop)
    await wacht(100)
    assert.ok($('#sheet form.coach-status'), `${id}: statusvenster opent`)
    klik($('#sheet #cancel'))
    await wacht(20)
  }
})

test('status van een coachtraining is zichtbaar in de agenda, en wissen haalt hem weg', async () => {
  t.run(`ui.tab = 'week'; render()`)
  t.run(`openWorkoutSheet(state.sessions.find((s) => s.coachId === 'p-di'))`)
  klik($('#sheet #coach-status'))
  await wacht(100)
  klik($('#sheet [data-s="overgeslagen"]'))
  klik($('#sheet [data-r="ziek"]'))
  klik($('#sheet #opslaan'))
  await wacht(50)
  const rij = doc.querySelector('[data-id="c_p-di"]').closest('.session')
  assert.ok(rij.classList.contains('coach-overgeslagen'))
  assert.match(rij.textContent, /Niet gedaan · ziek/)
  t.run(`openWorkoutSheet(state.sessions.find((s) => s.coachId === 'p-di'))`)
  klik($('#sheet #coach-status'))
  await wacht(100)
  klik($('#sheet #wis'))
  await wacht(50)
  const na = doc.querySelector('[data-id="c_p-di"]').closest('.session')
  assert.ok(!na.classList.contains('coach-overgeslagen'))
  assert.doesNotMatch(na.textContent, /Niet gedaan/)
})

test('werkdag: vanaf 15:00 een kaartje in de tab Coach, één tik, gaat als ochtend.werkdag naar de coach', async () => {
  t.run(`ui.tab = 'coach'; render()`)
  await wacht(50)
  assert.equal($('#coach-vandaag .coach-werkdag'), null, 'om 09:30 nog niet')
  mock.timers.setTime(Date.parse('2026-12-03T15:30:00Z')) // 16:30 in Amsterdam
  t.run('render()')
  await wacht(50)
  const kaart = $('#coach-vandaag .coach-werkdag')
  assert.ok(kaart, 'na werk: werkdagkaart')
  assert.ok(doc.querySelector('.tabbar [data-tab="coach"]').classList.contains('stip'), 'werkdag open: stip')
  klik(kaart.querySelector('[data-c="werkdag"][data-w="zwaar"]'))
  await wacht(50)
  assert.deepEqual(posts('/coach/checkin').at(-1).ochtend, { werkdag: 'zwaar' })
  const lokaal = JSON.parse(t.w.localStorage.getItem('coach.checkins'))['2026-12-03'].ochtend
  assert.equal(lokaal.werkdag, 'zwaar')
  assert.deepEqual(lokaal.pijn, { knie: 2, 'hiel links': 1, 'hiel rechts': 1 }, 'de ochtend-check-in blijft staan')
  assert.equal($('#coach-vandaag .coach-werkdag'), null, 'doorgegeven: kaartje weg')
  assert.equal($('#coach-vandaag .coach-checkin'), null, 'ochtend-check-in komt niet terug')
  mock.timers.setTime(Date.parse(NU))
})

test('Meer → Coach: schakelaars; tab Coach: verbinding, berichten en het briefing-archief', async () => {
  t.run(`ui.tab = 'coach'; render()`)
  await wacht(50)
  assert.match($('#coach-root').textContent, /Nu ophalen/)
  assert.match($('#coach-root').textContent, /Opbouw naar de trail/)
  assert.ok($('#coach-root .coach-archief [data-briefing="2026-12-03"]'))
  assert.equal($('#coach-root').textContent.includes('Nog te versturen: 0'), true)
  t.run(`ui.tab = 'meer'; ui.morePage = 'coach'; render()`)
  await wacht(50)
  assert.ok($('[data-coach-vlag="coach.aan"]').checked)
  assert.equal($('#coach-root'), null, 'Meer → Coach heeft alleen de schakelaars')
})

test('nieuw plan wacht op akkoord; na Toepassen wint de coach ook bij een zelf verschoven training', async () => {
  t.run(`ui.tab = 'coach'; render()`)
  await wacht(50)
  state().sessions.find((s) => s.id === 'c_p-za').date = '2026-12-06' // zelf verschoven
  t.run('save()')
  const dagen = PLAN.weken[0].dagen.map((d) => (d.id === 'p-za' ? { ...d, omvang: '12 km' } : d))
  dagen.push({ id: 'p-zo', datum: '2026-12-06', sessie: 'wandeling 10 km', type: 'wandel', omvang: '10 km' })
  huidigPlan = { plan: { ...PLAN, versie: '2026-12-03T09:00:00+01:00', naam: 'Nieuwe opbouw', weken: [{ code: 'W1', dagen }] }, etag: '"p2"' }
  klik($('#coach-root [data-c="nu"]'))
  await wacht(200)
  assert.equal(state().sessions.find((s) => s.id === 'c_p-za').date, '2026-12-06', 'nog niets veranderd zonder akkoord')
  assert.ok(!state().sessions.some((s) => s.id === 'c_p-zo'))
  assert.match($('.coach-toast').textContent, /Nieuw schema van je coach/)
  assert.ok($('#coach-vandaag .coach-voorstel'), 'kaart bovenaan Coach')
  assert.ok(doc.querySelector('.tabbar [data-tab="coach"]').classList.contains('stip'))
  klik($('#coach-vandaag .coach-voorstel'))
  assert.match($('#sheet').textContent, /Jouw versie wordt vervangen/)
  assert.match($('#sheet').textContent, /Wandeling 10 km/)
  klik($('#sheet #later'))
  assert.ok($('#coach-vandaag .coach-voorstel'), 'Later: kaart blijft')
  klik($('#coach-vandaag .coach-voorstel'))
  klik($('#sheet #toepassen'))
  await wacht(50)
  const za = state().sessions.find((s) => s.id === 'c_p-za')
  assert.equal(za.date, '2026-12-05')
  assert.match(za.note, /12 km/)
  assert.ok(state().sessions.some((s) => s.id === 'c_p-zo'))
  assert.equal(state().blocks.find((b) => b.bron === 'coach').versie, '2026-12-03T09:00:00+01:00')
  assert.equal($('#coach-vandaag .coach-voorstel'), null, 'kaart weg na Toepassen')
  assert.equal(JSON.parse(t.w.localStorage.getItem('coach.wacht') ?? 'null'), null)
  assert.deepEqual(t.fouten, [])
  t.run(`ui.tab = 'meer'; ui.morePage = 'coach'; render()`) // terug waar de volgende test begint
  await wacht(50)
})

test('koppeling uit: niets meer ophalen of versturen, coachblok weg, gegevens blijven', async () => {
  const el = $('[data-coach-vlag="coach.aan"]')
  el.checked = false
  el.dispatchEvent(new t.w.Event('change', { bubbles: true }))
  assert.equal(t.w.localStorage.getItem('coach.aan'), '0')
  assert.ok(doc.querySelector('.tabbar [data-tab="coach"]').hidden, 'koppeling uit: geen Coach-tab')
  const voor = calls.length
  doc.dispatchEvent(new t.w.Event('visibilitychange'))
  t.run(`ui.tab = 'week'; render()`)
  state().sessions.find((s) => s.id === 'c_p-za').done = true
  t.run('save()')
  await wacht(1800)
  assert.equal(calls.length, voor, 'niets over het netwerk')
  assert.equal($('#coach-vandaag'), null)
  assert.ok(t.w.localStorage.getItem('coach.checkins'), 'lokale gegevens blijven staan')
  assert.ok(state().sessions.some((s) => s.bron === 'coach'), 'het plan blijft in de agenda')
  assert.deepEqual(t.fouten, [])
})
