// Regressie: voor Tara verandert er niets zolang zij de coachkoppeling niet aanzet.
// De momentopname in __snapshots__/tara.json is gemaakt met Tarapp v48, vóór profielen en de
// coachkoppeling erin kwamen (MAAK_SNAPSHOT=1 node --test tests/coach/tara-regressie.test.mjs).
// Welkom, complimentjes, aanmoedigingen, de weekweergave en de scheenpijnvraag moeten precies
// zo blijven, en er mag niets van de coach geladen of bewaard worden.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { laadTarapp, wacht } from './tarapp-dom.mjs'

const SNAP = new URL('./__snapshots__/tara.json', import.meta.url).pathname
const maak = process.env.MAAK_SNAPSHOT === '1'
const snap = maak ? {} : JSON.parse(fs.readFileSync(SNAP, 'utf8'))

const TARA_VOEDING = JSON.stringify({ schema: 1, persoon: 'tara', doorsturen: null })
const run = { id: 'run1', typeId: 'hardlopen', title: 'Rustig lopen', date: '2026-12-03', time: '', duration: 30, templateId: '', note: '', done: false }
const taraState = (extra = {}) =>
  JSON.stringify({
    version: 1,
    types: [
      { id: 'gym', name: 'Gym', emoji: '🏋️' },
      { id: 'hardlopen', name: 'Hardlopen', emoji: '🏃' },
      { id: 'mediteren', name: 'Mediteren', emoji: '🪷' },
    ],
    templates: [],
    sessions: [run],
    series: [],
    plans: [],
    blocks: [],
    body: { weights: {}, period: [] },
    settings: { welcomed: true, seenVersion: 999, medAdded: true },
    ...extra,
  })

function vergelijk(naam, waarde) {
  if (maak) snap[naam] = waarde
  else assert.deepEqual(waarde, snap[naam], `${naam} is veranderd voor Tara`)
}

test('Tara: welkomstscherm is ongewijzigd', () => {
  const t = laadTarapp({ ls: { 'voeding.instellingen': TARA_VOEDING } })
  vergelijk('welkom', t.view())
  assert.match(t.view(), /Hoi Tara! 💛/)
  t.sluit()
})

test('Tara: complimentjes en aanmoedigingen zijn ongewijzigd', () => {
  const t = laadTarapp({ ls: { 'voeding.instellingen': TARA_VOEDING, 'sportagenda.v1': taraState() } })
  vergelijk('complimenten', t.run('JSON.stringify(COMPLIMENTS)'))
  vergelijk('cheers', t.run('JSON.stringify(CHEERS)'))
  vergelijk('complimentVanDeDag', t.run('dailyCompliment()'))
  t.sluit()
})

test('Tara: weekweergave, scheenpijnvraag na een run en de badge daarna zijn ongewijzigd', async () => {
  const t = laadTarapp({ ls: { 'voeding.instellingen': TARA_VOEDING, 'sportagenda.v1': taraState() } })
  vergelijk('week', t.view())
  assert.equal(t.run('painLabel(state.sessions[0])'), 'Scheenpijn')
  t.run(`actions.toggle({ dataset: { id: 'run1' } })`)
  await wacht(800)
  const form = t.sheet().querySelector('form')
  assert.ok(form, 'de pijnvraag staat open')
  vergelijk('scheenpijnvraag', form.outerHTML)
  t.sheet().querySelector('[data-shin="3"]').click()
  const opgeslagen = JSON.parse(t.ls()['sportagenda.v1'])
  assert.equal(opgeslagen.sessions[0].shin, 3)
  assert.equal(opgeslagen.sessions[0].done, true)
  vergelijk('weekNaPijn', t.view())
  t.sluit()
})

test('Tara: niets van de coach geladen of bewaard', async () => {
  const t = laadTarapp({ ls: { 'voeding.instellingen': TARA_VOEDING, 'sportagenda.v1': taraState() } })
  t.run(`actions.toggle({ dataset: { id: 'run1' } })`)
  await wacht(800)
  t.sheet().querySelector('[data-shin="2"]')?.click()
  assert.deepEqual(
    t.imports().filter((p) => /coach/.test(p)),
    [],
    'er wordt niets uit coach/ geladen',
  )
  // Alleen de bestaande sleutels (en eventueel de back-up van de profielmigratie); geen coachgegevens.
  const coachSleutels = Object.keys(t.ls()).filter((k) => k.startsWith('coach.') && k !== 'coach.backup.profiel')
  assert.deepEqual(coachSleutels, [])
  assert.deepEqual(t.fouten, [])
  t.sluit()
})

test.after(() => {
  if (maak) {
    fs.mkdirSync(new URL('./__snapshots__/', import.meta.url), { recursive: true })
    fs.writeFileSync(SNAP, JSON.stringify(snap, null, 2) + '\n')
  }
})
