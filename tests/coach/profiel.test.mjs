// Profielen (Oscar/Tara): de migratie uit Voeding en wat er per profiel verandert.
import test from 'node:test'
import assert from 'node:assert/strict'
import '../../public/sportagenda/profielen.js'
import { laadTarapp } from './tarapp-dom.mjs'

const P = globalThis.TarappProfielen

test('migratie: bestaand profiel blijft, voeding.persoon wordt het startprofiel', () => {
  assert.deepEqual(P.migreerProfiel({ profiel: 'oscar' }, JSON.stringify({ persoon: 'tara' })), { profiel: 'oscar', nieuw: false })
  assert.deepEqual(P.migreerProfiel({}, JSON.stringify({ persoon: 'oscar' })), { profiel: 'oscar', nieuw: true })
  assert.deepEqual(P.migreerProfiel(undefined, JSON.stringify({ persoon: 'tara' })), { profiel: 'tara', nieuw: true })
})

test('migratie: geen of rare voedingsinstellingen = niets overnemen (dan vraagt Tarapp het)', () => {
  assert.deepEqual(P.migreerProfiel({}, null), { profiel: null, nieuw: false })
  assert.deepEqual(P.migreerProfiel({}, '{kapot'), { profiel: null, nieuw: false })
  assert.deepEqual(P.migreerProfiel({}, JSON.stringify({ persoon: 'iemand' })), { profiel: null, nieuw: false })
  assert.deepEqual(P.migreerProfiel({ profiel: 'nep' }, JSON.stringify({ persoon: null })), { profiel: null, nieuw: false })
})

test('profielconfiguratie: lijsten en standaarden uit de opdracht', () => {
  assert.deepEqual(P.LIJST, ['tara', 'oscar'])
  assert.deepEqual(P.PROFIELEN.tara.pijnplekken, ['scheen'])
  assert.deepEqual(P.PROFIELEN.oscar.pijnplekken, ['knie', 'hiel links', 'hiel rechts'])
  assert.equal(P.PROFIELEN.tara.coach, false)
  assert.equal(P.PROFIELEN.oscar.coach, true)
  assert.equal(P.zonesTekst(P.PROFIELEN.oscar.zones), 'Z1 ≤125 · Z2 126–156 · Z3 157–172 · Z4 173–187 · Z5 ≥188')
  assert.equal(P.zonesTekst(null), '')
  for (const c of [...P.PROFIELEN.oscar.complimenten, ...P.PROFIELEN.oscar.cheers]) assert.doesNotMatch(c, /liefste|💖|💛|schat/)
})

test('in de app: voeding.persoon wordt profiel, met back-up, en de oude sleutel blijft staan', () => {
  const voeding = JSON.stringify({ schema: 1, persoon: 'oscar', doorsturen: null })
  const t = laadTarapp({ ls: { 'voeding.instellingen': voeding } })
  const ls = t.ls()
  assert.equal(JSON.parse(ls['sportagenda.v1']).settings.profiel, 'oscar')
  assert.equal(ls['voeding.instellingen'], voeding, 'oude sleutel ongewijzigd')
  const backup = JSON.parse(ls['coach.backup.profiel'])
  assert.equal(backup.voedingInstellingen, voeding)
  assert.ok(backup.gemaakt)
  assert.match(t.view(), /Hoi Oscar! 👋/)
  assert.doesNotMatch(t.view(), /\bTara\b/)
  t.sluit()
})

test('in de app: zonder profiel en zonder Voeding wordt eerst gevraagd wie Tarapp gebruikt', () => {
  const t = laadTarapp()
  assert.match(t.view(), /Wie gebruikt Tarapp op dit apparaat\?/)
  t.w.document.querySelector('[data-profiel="oscar"]').click()
  assert.equal(JSON.parse(t.ls()['sportagenda.v1']).settings.profiel, 'oscar')
  assert.match(t.view(), /Hoi Oscar! 👋/)
  assert.equal(t.ls()['coach.backup.profiel'], undefined, 'geen migratie, dus ook geen back-up')
  t.sluit()
})

test('in de app: Oscar krijgt eigen complimentjes, cheers en drie pijnplekken', () => {
  const state = { version: 1, types: [{ id: 'hardlopen', name: 'Hardlopen', emoji: '🏃' }], templates: [], sessions: [], settings: { welcomed: true, seenVersion: 999, profiel: 'oscar' } }
  const t = laadTarapp({ ls: { 'sportagenda.v1': JSON.stringify(state) } })
  assert.ok(P.PROFIELEN.oscar.complimenten.includes(t.run('dailyCompliment()')))
  assert.match(t.view(), /Oscar, /)
  assert.deepEqual(JSON.parse(t.run('JSON.stringify(painSpots({ typeId: "hardlopen" }))')), ['knie', 'hiel links', 'hiel rechts'])
  assert.equal(t.run('painLabel({ typeId: "hardlopen" })'), 'Pijn')
  // Een oud blok met één plek blijft één plek.
  t.run(`state.blocks.push({ id: 'b1', naam: 'Oud', painSpot: 'knie', weeks: [], regels: [] })`)
  assert.equal(t.run('painLabel({ typeId: "hardlopen", blockId: "b1" })'), 'Kniepijn')
  t.sluit()
})

test('Meer → Profiel: wisselen en zelf zones instellen', () => {
  const state = { version: 1, types: [], templates: [], sessions: [], settings: { welcomed: true, seenVersion: 999, profiel: 'tara' } }
  const t = laadTarapp({ ls: { 'sportagenda.v1': JSON.stringify(state) } })
  t.run(`ui.tab = 'meer'; ui.morePage = 'profiel'; render()`)
  assert.match(t.view(), /Nog geen zones ingesteld/)
  const form = t.w.document.getElementById('zones-form')
  for (const [k, v] of Object.entries({ Z1: '120', Z2: '150', Z3: '165', Z4: '180' })) form.elements[k].value = v
  form.requestSubmit()
  assert.deepEqual(JSON.parse(t.ls()['sportagenda.v1']).settings.zones.Z5, [181, 220])
  t.w.document.querySelector('[data-profiel="oscar"]').click()
  assert.equal(JSON.parse(t.ls()['sportagenda.v1']).settings.profiel, 'oscar')
  t.sluit()
})

test('Oscar met de coachkoppeling uit: coach/ui.js wordt niet geladen; de pijnvraag met drie plekken wel (zonder netwerk)', () => {
  const st = JSON.stringify({
    version: 1,
    types: [{ id: 'hardlopen', name: 'Hardlopen', emoji: '🏃' }],
    templates: [],
    sessions: [{ id: 'r1', typeId: 'hardlopen', title: '', date: '2026-12-03', time: '', duration: 30, templateId: '', note: '', done: false }],
    series: [],
    plans: [],
    blocks: [],
    body: { weights: {}, period: [] },
    settings: { welcomed: true, seenVersion: 999, medAdded: true, profiel: 'oscar' },
  })
  const t = laadTarapp({ ls: { 'sportagenda.v1': st, 'coach.aan': '0' } })
  assert.equal(t.run('coachAan()'), false)
  assert.ok(!t.imports().some((p) => p.includes('coach/')), 'niets van de coach geladen')
  assert.ok(!t.view().includes('coach-vandaag'))
  t.run(`openShinSheet(state.sessions[0])`)
  assert.deepEqual(
    t.imports().filter((p) => p.includes('coach/')),
    ['./coach/pijn.js'],
  )
  t.sluit()
})

test('Oscar met de koppeling aan (standaard voor zijn profiel): coach/ui.js laadt en de tab Coach is er', () => {
  const st = JSON.stringify({ version: 1, types: [], templates: [], sessions: [], series: [], plans: [], blocks: [], body: { weights: {}, period: [] }, settings: { welcomed: true, seenVersion: 999, medAdded: true, profiel: 'oscar' } })
  const t = laadTarapp({ ls: { 'sportagenda.v1': st } })
  assert.ok(t.imports().includes('./coach/ui.js'))
  assert.ok(!t.view().includes('id="coach-vandaag"'), 'niet meer in de agenda')
  assert.equal(t.w.document.querySelector('.tabbar [data-tab="coach"]').hidden, false)
  t.run(`ui.tab = 'coach'; render()`)
  assert.ok(t.view().includes('id="coach-vandaag"'))
  t.sluit()
})

test('meldingen: rij onder Meer, pagina zonder push-ondersteuning legt het uit, tik op een melding opent de juiste plek', () => {
  const st = JSON.stringify({ version: 1, types: [], templates: [], sessions: [], series: [], plans: [], blocks: [], body: { weights: {}, period: [] }, settings: { welcomed: true, seenVersion: 999, medAdded: true, profiel: 'oscar' } })
  const t = laadTarapp({ ls: { 'sportagenda.v1': st } })
  t.run(`ui.tab = 'meer'; render()`)
  assert.match(t.view(), /data-page="meldingen"/)
  t.run(`ui.morePage = 'meldingen'; render()`)
  assert.match(t.view(), /kan geen meldingen ontvangen/, 'jsdom heeft geen PushManager')
  t.run(`openDoel('coach')`)
  assert.equal(t.run('ui.tab'), 'coach')
  // Oscar: gewicht komt via HealthBridge, dus geen knop en geen gewicht-doel. Een oude melding opent gewoon de app.
  assert.equal(t.run('gewichtMeldingAan()'), false)
  assert.doesNotMatch(t.view(), /Gewicht van vandaag invullen/)
  assert.ok(!t.view().includes('coach-gewicht'))
  t.run(`openDoel('gewicht')`)
  assert.ok(!t.sheet().open, 'oude gewicht-melding: geen dagvenster')
  assert.equal(t.run('ui.tab'), 'coach')
  assert.deepEqual(t.fouten, [])
  t.sluit()
})

test('gewicht-herinnering per profiel: Tara wel, Oscar niet', () => {
  const P = globalThis.TarappProfielen
  assert.equal(P.PROFIELEN.tara.gewichtMelding, true)
  assert.equal(P.PROFIELEN.oscar.gewichtMelding, false)
  const tara = JSON.stringify({ version: 1, types: [], templates: [], sessions: [], series: [], plans: [], blocks: [], body: { weights: {}, period: [] }, settings: { welcomed: true, seenVersion: 999, medAdded: true, profiel: 'tara' } })
  const t = laadTarapp({ ls: { 'sportagenda.v1': tara } })
  assert.equal(t.run('gewichtMeldingAan()'), true)
  // Tik op een gewicht-melding: het dagvenster van vandaag gaat open (zoals altijd).
  t.run(`openDoel('gewicht')`)
  assert.ok(t.sheet().open, 'Tara: het dagvenster staat open')
  assert.match(t.sheet().innerHTML, /Gewicht/)
  // De v54-regel over het gewicht is alleen voor Oscar.
  assert.ok(!t.run('JSON.stringify(changelogVoorMij(53))').includes('Gewicht van vandaag'))
  assert.deepEqual(t.fouten, [])
  t.sluit()
  const oscar = tara.replace('"profiel":"tara"', '"profiel":"oscar"')
  const o = laadTarapp({ ls: { 'sportagenda.v1': oscar } })
  assert.ok(o.run('JSON.stringify(changelogVoorMij(53))').includes('Gewicht van vandaag'))
  o.sluit()
})
