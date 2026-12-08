// Strava fase 3: training → upload (public/sportagenda/strava/kern.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { maakUpload, volumeVan, logHash } from '../../public/sportagenda/strava/kern.js'
import { controleerUpload } from '../../proxy/voeding/strava.js'

const set = (kg, reps, done = true) => ({ kg, reps, note: '', done })
const ex = (name, sets, extra = {}) => ({ id: name, name, unit: 'reps', superset: false, sets, ...extra })
const CODES = { Bankdrukken: 'BARBELL_BENCH_PRESS', Plank: 'PLANK_GENERIC', 'Pull-ups': 'PULL_UP_GENERIC', Squat: 'SQUAT_GENERIC' }
const codeVoor = (n) => CODES[n] || null
const START = Date.parse('2026-12-08T17:00:00Z')

const sessie = (exercises, id = 'nu') => ({ id, typeId: 'gym', log: { startedAt: START, endedAt: START + 3600e3, exercises } })

test('bestand volgens Strava\'s schema: verplichte velden, Z, getallen, alleen gedane sets', () => {
  const u = maakUpload(
    sessie([
      ex('Bankdrukken', [set('60', '8'), set('62,5', '8'), set('70', '5', false)]),
      ex('Plank', [set('', '45'), set('', '60')], { unit: 'sec' }),
      ex('Pull-ups', [set('', '10')], { superset: true }),
    ]),
    { codeVoor, sjabloonNaam: 'Push' },
  )
  const f = u.bestand
  assert.equal(f.version, '1.0')
  assert.ok(f.start_time.endsWith('Z'))
  assert.equal(f.elapsed_time, 3600)
  assert.equal(typeof f.utc_offset, 'number')
  assert.deepEqual(f.sets, [
    { exercise_type: 'BARBELL_BENCH_PRESS', repetitions: 8, weight: 60 },
    { exercise_type: 'BARBELL_BENCH_PRESS', repetitions: 8, weight: 62.5 },
    { exercise_type: 'PLANK_GENERIC', duration: 45 },
    { exercise_type: 'PLANK_GENERIC', duration: 60 },
    { exercise_type: 'PULL_UP_GENERIC', repetitions: 10 },
  ])
  assert.equal(u.naam, 'Push')
  assert.equal(u.sportType, 'WeightTraining')
  assert.equal(u.aantalSets, 5)
  assert.equal(u.volume, 60 * 8 + 62.5 * 8)
  assert.match(u.beschrijving, /^Bankdrukken 2×8 @ 60–62,5 kg\nPlank 45, 60 s\n\+ Pull-ups 1×10\n\nGelogd met Tarapp$/)
  // De Worker accepteert het.
  assert.equal(controleerUpload({ sessieId: 'nu', ...u }), null)
})

test('zonder code: in zonderCode en de beschrijving, niet in de sets; niets met code = lege sets', () => {
  const u = maakUpload(sessie([ex('Heupblok', [set('', '10')]), ex('Bankdrukken', [set('60', '8')])]), { codeVoor })
  assert.deepEqual(u.zonderCode, ['Heupblok'])
  assert.equal(u.bestand.sets.length, 1)
  assert.match(u.beschrijving, /Heupblok 1×10/)
  const leeg = maakUpload(sessie([ex('Heupblok', [set('', '10')])]), { codeVoor, gym: false, typeNaam: 'Thuis' })
  assert.deepEqual(leeg.bestand.sets, [])
  assert.equal(leeg.sportType, 'Workout')
  assert.equal(leeg.naam, 'Thuis')
})

test('herhalingen als tekst: geen repetitions, wel in de beschrijving; minstens 60 s', () => {
  const s = sessie([ex('Squat', [set('80', 'max')])])
  s.log.endedAt = START + 10e3
  const u = maakUpload(s, { codeVoor })
  assert.deepEqual(u.bestand.sets, [{ exercise_type: 'SQUAT_GENERIC', weight: 80 }])
  assert.match(u.beschrijving, /Squat: max/)
  assert.equal(u.bestand.elapsed_time, 60)
})

test('PR: zwaarder dan in eerdere afgeronde trainingen, en alleen als er een eerdere keer is', () => {
  const oud = { id: 'oud', log: { startedAt: START - 7 * 86400e3, endedAt: START - 7 * 86400e3 + 3600e3, exercises: [ex('Squat', [set('80', '5'), set('82,5', '3')])] } }
  const u = maakUpload(sessie([ex('Squat', [set('85', '3')]), ex('Bankdrukken', [set('60', '8')])]), { codeVoor, eerdere: [oud] })
  assert.deepEqual(u.prs, [{ naam: 'Squat', kg: 85 }])
  assert.match(u.beschrijving, /🏆 PR: Squat 85 kg/)
  const geen = maakUpload(sessie([ex('Squat', [set('82,5', '3')])]), { codeVoor, eerdere: [oud] })
  assert.deepEqual(geen.prs, [])
})

test('volume en vingerafdruk', () => {
  const log = { startedAt: 1, endedAt: 2, exercises: [ex('A', [set('10', '10'), set('10', '10', false)]), ex('B', [set('5', '30')], { unit: 'sec' })] }
  assert.equal(volumeVan(log), 100)
  const h = logHash(log)
  assert.equal(logHash(structuredClone(log)), h)
  log.exercises[0].sets[0].kg = '12'
  assert.notEqual(logHash(log), h)
})
