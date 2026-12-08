// Oefeningenbibliotheek (fase 1 van docs/strava-prompt.md): codes, herkenning en het gebruik in Tarapp.
import test from 'node:test'
import assert from 'node:assert/strict'
import '../../public/sportagenda/oefeningen/strava-codes.js'
import '../../public/sportagenda/oefeningen/bibliotheek.js'
import { laadTarapp } from '../coach/tarapp-dom.mjs'

const O = globalThis.TarappOefeningen
const C = globalThis.TarappStravaCodes

test('strava-codes: gegenereerd uit de docs, met genoeg codes en een leesbaar label', () => {
  assert.match(C.gelezen, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(Object.values(C.groepen).flat().length > 600)
  assert.ok(C.bestaat('BARBELL_BENCH_PRESS'))
  assert.ok(!C.bestaat('BANKDRUKKEN'))
  assert.equal(C.label('SEATED_CABLE_ROW'), 'Seated cable row')
})

test('bibliotheek: elke Strava-code bestaat, ids uniek, eenheden en groepen geldig', () => {
  const ids = new Set()
  for (const o of O.LIJST) {
    assert.ok(C.bestaat(o.strava), `${o.id}: ${o.strava} staat niet in strava-codes.js`)
    assert.ok(!ids.has(o.id), `dubbele id ${o.id}`)
    ids.add(o.id)
    assert.match(o.id, /^[a-z0-9-]+$/)
    assert.ok(['reps', 'sec'].includes(o.eenheid), o.id)
    assert.ok(['borst', 'rug', 'schouders', 'armen', 'benen', 'billen', 'kuiten', 'core', 'conditie'].includes(o.groep), o.id)
  }
  assert.ok(O.LIJST.length >= 50)
})

test('bibliotheek: geen naam of alias wijst naar twee oefeningen', () => {
  const van = new Map()
  for (const o of O.LIJST)
    for (const n of [o.naam, ...o.alias]) {
      const k = O.normaliseer(n)
      assert.ok(k, `lege sleutel voor "${n}"`)
      assert.ok(!van.has(k) || van.get(k) === o.id, `"${n}" (${o.id}) botst met ${van.get(k)}`)
      van.set(k, o.id)
    }
})

test('normaliseer: hoofdletters, leestekens, accenten, spaties en meervoud-s tellen niet', () => {
  for (const [a, b] of [
    ['Push-ups', 'push up'],
    ['Pushups', 'Push ups'],
    ['Squats', ' squat '],
    ['Lat pull-down', 'Lat pulldown'],
    ["Farmer's walk", 'Farmers walk'],
    ['Crème', 'creme'],
  ])
    assert.equal(O.normaliseer(a), O.normaliseer(b), `${a} ≠ ${b}`)
  // "press" eindigt op ss: geen meervoud.
  assert.equal(O.normaliseer('Bench press'), 'benchpress')
  assert.notEqual(O.normaliseer('Squat'), O.normaliseer('Goblet squat'))
})

test('zoek: de standaardschema’s van Tarapp worden herkend, "Optrekken / lat pulldown" bewust niet', () => {
  const verwacht = {
    Bankdrukken: 'BARBELL_BENCH_PRESS',
    'Schouderdrukken dumbbells': 'SEATED_DUMBBELL_SHOULDER_PRESS',
    'Schuin bankdrukken dumbbells': 'INCLINE_DUMBBELL_BENCH_PRESS',
    'Lateral raises': 'LATERAL_RAISE_GENERIC',
    'Triceps pushdown': 'CABLE_TRICEPS_PUSHDOWN',
    Kabelroeien: 'SEATED_CABLE_ROW',
    'Face pulls': 'FACE_PULL',
    'Biceps curls': 'CURL_GENERIC',
    'Hangen aan stang': 'DEAD_HANG',
    Squat: 'BARBELL_BACK_SQUAT',
    'Roemeense deadlift': 'ROMANIAN_DEADLIFTS',
    Lunges: 'LUNGE_GENERIC',
    Kuitheffen: 'CALF_RAISE_GENERIC',
    Plank: 'PLANK_GENERIC',
  }
  for (const [naam, code] of Object.entries(verwacht)) assert.equal(O.zoek(naam)?.strava, code, naam)
  // Twee verschillende oefeningen voor Strava: de gebruiker kiest later zelf.
  assert.equal(O.zoek('Optrekken / lat pulldown'), null)
  assert.equal(O.zoek('Optrekken').strava, 'PULL_UP_GENERIC')
  assert.equal(O.zoek('Lat pulldown').strava, 'LAT_PULLDOWN')
  // Aliassen en eenheden.
  assert.equal(O.zoek('Romanian deadlift').id, 'roemeense-deadlift')
  assert.equal(O.zoek('plank').eenheid, 'sec')
  assert.equal(O.zoek('Heupblok'), null)
})

test('sleutel: bibliotheekoefening of genormaliseerde naam', () => {
  assert.equal(O.sleutel('Back squat'), O.sleutel('Squats'))
  assert.equal(O.sleutel('Back squat'), 'lib:squat')
  assert.equal(O.sleutel('Heupblok  '), O.sleutel('heupblok'))
  assert.equal(O.sleutel('Heupblok'), 'naam:heupblok')
})

// ---------- In Tarapp ----------

const NU = '2026-12-08T18:00:00'
const set = (kg, reps, done = true) => ({ kg, reps, note: '', done })
const ex = (name, sets, unit = 'reps') => ({ id: name, name, unit, superset: false, info: '', section: '', note: '', target: null, sets })

function metTrainingen(t) {
  t.run(`
    Object.assign(state.settings, { welcomed: true, seenVersion: 999, profiel: 'oscar' })
    state.sessions.push(
      { id: 'oud', date: '2026-12-01', typeId: 'gym', done: true, duration: 60,
        log: { startedAt: ${new Date('2026-12-01T18:00:00').getTime()}, endedAt: ${new Date('2026-12-01T19:00:00').getTime()},
               exercises: ${JSON.stringify([ex('Squats', [set('80', '8'), set('85', '6')]), ex('Heupblok', [set('', '10')])])} } },
      { id: 'nu', date: '2026-12-08', typeId: 'gym', done: false,
        log: { startedAt: ${new Date(NU).getTime()}, endedAt: null, exercises: ${JSON.stringify([ex('Back squat', [set('', '')])])} } },
    )
    save()
  `)
}

test('Tarapp: "vorige keer" herkent dezelfde oefening onder een andere naam', () => {
  const t = laadTarapp({ nu: NU })
  try {
    metTrainingen(t)
    // JSON: arrays uit de pagina zijn van een ander "realm" dan die in de test.
    const vorige = JSON.parse(t.run(`JSON.stringify(previousExercise('Back squat', 'nu'))`))
    assert.deepEqual(
      vorige.sets.map((s) => s.kg),
      ['80', '85'],
    )
    assert.equal(t.run(`previousExercise('heupblok ', 'nu')`)?.name, 'Heupblok')
    assert.equal(t.run(`previousExercise('Goblet squat', 'nu')`), null)
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})

test('Tarapp: oefening toevoegen tijdens een training, met suggesties en de eenheid uit de bibliotheek', () => {
  const t = laadTarapp({ nu: NU })
  try {
    metTrainingen(t)
    t.run(`ui.active = 'nu'; render()`)
    const doc = t.w.document
    doc.querySelector('[data-action="wo-add-ex"]').click()
    const sheet = t.sheet()
    assert.ok(sheet.open)
    const input = sheet.querySelector('[name="exName"]')
    assert.equal(input.getAttribute('list'), 'ex-names')
    const opties = [...sheet.querySelectorAll('#ex-names option')].map((o) => o.value)
    // Eigen oefeningen eerst (ook die niet in de bibliotheek staan), dan de bibliotheek, elk één keer.
    assert.ok(opties.includes('Heupblok'))
    assert.ok(opties.includes('Bankdrukken'))
    assert.equal(opties.filter((n) => O.sleutel(n) === 'lib:squat').length, 1)
    input.value = 'wall sit'
    sheet.querySelector('form').requestSubmit()
    const laatste = t.run(`state.sessions.find((s) => s.id === 'nu').log.exercises.at(-1)`)
    assert.equal(laatste.name, 'wall sit')
    assert.equal(laatste.unit, 'sec')
    // Vrije tekst blijft kunnen.
    doc.querySelector('[data-action="wo-add-ex"]').click()
    t.sheet().querySelector('[name="exName"]').value = 'Enkelrondjes op de balansplank'
    t.sheet().querySelector('form').requestSubmit()
    const eigen = t.run(`state.sessions.find((s) => s.id === 'nu').log.exercises.at(-1)`)
    assert.equal(eigen.name, 'Enkelrondjes op de balansplank')
    assert.equal(eigen.unit, 'reps')
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})

test('Tarapp: schema bewerken heeft suggesties en neemt de eenheid over', () => {
  const t = laadTarapp({ nu: NU })
  try {
    t.run(`openTemplateSheet()`)
    const sheet = t.sheet()
    const naam = sheet.querySelector('.ex-edit [name="name"]')
    assert.equal(naam.getAttribute('list'), 'ex-names')
    assert.ok(sheet.querySelectorAll('#ex-names option').length >= 50)
    naam.value = 'Plank'
    naam.dispatchEvent(new t.w.Event('change', { bubbles: true }))
    assert.equal(sheet.querySelector('.ex-edit [name="unit"]').value, 'sec')
    naam.value = 'Bankdrukken'
    naam.dispatchEvent(new t.w.Event('change', { bubbles: true }))
    assert.equal(sheet.querySelector('.ex-edit [name="unit"]').value, 'reps')
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})
