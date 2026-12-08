// Oefeningenbibliotheek (fase 1 van docs/strava-prompt.md): codes, herkenning en het gebruik in Tarapp.
import test from 'node:test'
import assert from 'node:assert/strict'
import '../../public/sportagenda/oefeningen/strava-codes.js'
import '../../public/sportagenda/oefeningen/bibliotheek.js'
import '../../public/sportagenda/oefeningen/spieren.js'
import '../../public/sportagenda/oefeningen/lichaam.js'
import '../../public/sportagenda/oefeningen/fotos.js'
import { existsSync } from 'node:fs'
import { laadTarapp } from '../coach/tarapp-dom.mjs'

const O = globalThis.TarappOefeningen
const C = globalThis.TarappStravaCodes
const S = globalThis.TarappSpieren

test('strava-codes: gegenereerd uit de docs, met genoeg codes en een leesbaar label', () => {
  assert.match(C.gelezen, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(Object.values(C.groepen).flat().length > 600)
  assert.ok(C.bestaat('BARBELL_BENCH_PRESS'))
  assert.ok(!C.bestaat('BANKDRUKKEN'))
  assert.equal(C.label('SEATED_CABLE_ROW'), 'Seated cable row')
})

test('bibliotheek: alleen Strava-oefeningen; id = Strava-code, uniek, eenheden en groepen geldig', () => {
  const ids = new Set()
  for (const o of O.LIJST) {
    assert.ok(C.bestaat(o.strava), `${o.id}: ${o.strava} staat niet in strava-codes.js`)
    assert.ok(!ids.has(o.id), `dubbele id ${o.id}`)
    ids.add(o.id)
    assert.equal(o.id, o.strava)
    assert.equal(o.naam, C.label(o.strava), "Strava is leidend: Strava's naam")
    assert.ok(['reps', 'sec'].includes(o.eenheid), o.id)
    assert.ok(O.GROEPEN.some((g) => g.id === o.groep), `${o.id}: onbekende groep ${o.groep}`)
  }
  // Veelgebruikt = met Nederlandse zoekwoorden (de oefeningen uit Tarapp's oude eigen lijst en de standaardschema's).
  assert.ok(O.LIJST.filter((o) => o.vaak).length >= 80)
  for (const o of O.LIJST) if (o.ook) assert.equal(O.zoek(o.ook), o, `ook "${o.ook}" hoort niet bij ${o.id}`)
})

test('bibliotheek: alle Strava-oefeningen zitten erin (op synoniemen na), per spiergroep', () => {
  const inLijst = new Set(O.LIJST.map((o) => o.strava))
  const alle = [...new Set(Object.values(C.groepen).flat())]
  const weg = alle.filter((c) => !inLijst.has(c))
  // Weggelaten codes zijn synoniemen: hun naam hoort al bij een andere oefening.
  for (const c of weg) assert.ok(O.zoek(C.label(c)), `${c} ontbreekt zonder synoniem`)
  assert.ok(weg.length <= 25, `${weg.length} codes weggelaten`)
  assert.ok(O.LIJST.length > 600)
  const groepen = O.perGroep()
  assert.deepEqual(
    groepen.map((g) => g.id),
    O.GROEPEN.map((g) => g.id),
  )
  assert.equal(
    groepen.reduce((n, g) => n + g.oefeningen.length, 0),
    O.LIJST.length,
  )
  // Per groep eerst de veelgebruikte oefeningen.
  const borst = groepen.find((g) => g.id === 'borst').oefeningen
  assert.equal(borst[0].naam, 'Barbell bench press')
  assert.equal(borst[0].ook, 'Bankdrukken')
  assert.ok(borst.findIndex((o) => !o.vaak) > borst.findLastIndex((o) => o.vaak))
  // Steekproef: groep, naam en eenheid van Strava-oefeningen.
  assert.equal(O.zoek('Kabelroeien').id, 'SEATED_CABLE_ROW')
  assert.equal(O.zoek('T-bar row').groep, 'rug')
  assert.equal(O.zoek('Single leg RDL knee drive').strava, 'SL_RDL_KNEE_DRIVE')
  assert.equal(O.zoek('Chest dip')?.groep ?? O.zoek('Weighted chest dip').groep, 'borst')
  assert.equal(O.zoek('Pigeon pose').groep, 'mobiliteit')
  assert.equal(O.zoek('Pigeon pose').eenheid, 'sec')
  assert.equal(O.zoek('Plank shoulder tap').eenheid, 'reps')
  assert.equal(O.zoek('Barbell power clean').groep, 'heel-lichaam')
})

test('bibliotheek: elke Strava-naam is uniek; zoekwoorden vinden altijd een oefening', () => {
  const van = new Map()
  for (const o of O.LIJST) {
    const k = O.normaliseer(o.naam)
    assert.ok(k, `lege sleutel voor "${o.naam}"`)
    assert.ok(!van.has(k), `"${o.naam}" (${o.id}) botst met ${van.get(k)}`)
    van.set(k, o.id)
  }
  // Een zoekwoord dat al Strava's naam van een andere oefening is, wijst naar die (Strava wint).
  for (const o of O.LIJST) for (const w of o.alias) assert.ok(O.zoek(w), `"${w}" vindt niets`)
  assert.equal(O.zoek('Bench press').id, 'BENCH_PRESS_GENERIC')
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
    Squat: 'SQUAT_GENERIC',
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
  assert.equal(O.zoek('Romanian deadlift').id, 'ROMANIAN_DEADLIFTS')
  assert.equal(O.zoek('Back squat').id, 'BARBELL_BACK_SQUAT')
  assert.equal(O.zoek('Step-ups').id, 'STEP_UP')
  assert.equal(O.zoek('plank').eenheid, 'sec')
  assert.equal(O.zoek('Heupblok'), null)
  // Met toevoeging erachter, zoals in blokschema's.
  assert.equal(O.zoek('Pull-ups · trekken 1').id, 'PULL_UP_GENERIC')
  assert.equal(O.zoek('Squat (zwaar)').id, 'SQUAT_GENERIC')
  // Synoniemen uit Strava's lijst wijzen naar dezelfde oefening.
  assert.equal(O.zoek('Thrusters').strava, 'THRUSTER')
  assert.equal(O.opCode('THRUSTERS').id, 'THRUSTER')
  assert.equal(O.opCode('STEP_UPS').id, 'STEP_UP')
})

test('sleutel: bibliotheekoefening of genormaliseerde naam', () => {
  assert.equal(O.sleutel('Squat'), O.sleutel('Squats'))
  assert.equal(O.sleutel('Squat'), 'lib:SQUAT_GENERIC')
  assert.notEqual(O.sleutel('Squat'), O.sleutel('Back squat'))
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
    const vorige = JSON.parse(t.run(`JSON.stringify(previousExercise('Squat', 'nu'))`))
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
    assert.ok(opties.includes('Barbell bench press'))
    assert.equal(opties.filter((n) => O.sleutel(n) === 'lib:SQUAT_GENERIC').length, 1)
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
    assert.ok(sheet.querySelectorAll('#ex-names option').length > 600)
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

test('Tarapp: bladeren per spiergroep tijdens een training, met zoeken', () => {
  const t = laadTarapp({ nu: NU })
  try {
    metTrainingen(t)
    t.run(`ui.active = 'nu'; render()`)
    const doc = t.w.document
    doc.querySelector('[data-action="wo-add-ex"]').click()
    const sheet = t.sheet()
    assert.equal(sheet.querySelector('.ex-picker'), null, 'pas tekenen na een tik')
    sheet.querySelector('#browse-ex').click()
    const groepen = [...sheet.querySelectorAll('.ex-group summary')].map((s) => s.textContent.replace(/\s+\d+$/, '').trim())
    // Eerst je eigen oefeningen die niet in de bibliotheek staan, dan de spiergroepen.
    assert.deepEqual(groepen, ['Jouw oefeningen', ...O.GROEPEN.map((g) => g.naam)])
    const zoek = sheet.querySelector('.ex-picker-search')
    zoek.value = 'spanish'
    zoek.dispatchEvent(new t.w.Event('input'))
    const zichtbaar = [...sheet.querySelectorAll('.ex-pick')].filter((b) => !b.hidden)
    assert.deepEqual(zichtbaar.map((b) => b.dataset.name), ['Spanish squat'])
    assert.ok(zichtbaar[0].closest('details').open)
    // Zoeken kijkt ook naar de Nederlandse zoekwoorden: "kabelroeien" vindt Seated cable row.
    zoek.value = 'kabelroeien'
    zoek.dispatchEvent(new t.w.Event('input'))
    const rug = sheet.querySelector('.ex-group[data-group="rug"]')
    const rugHits = [...rug.querySelectorAll('.ex-pick')].filter((b) => !b.hidden)
    assert.deepEqual(rugHits.map((b) => b.dataset.name), ['Seated cable row'])
    assert.match(rugHits[0].textContent, /Kabelroeien/)
    zoek.value = 'row'
    zoek.dispatchEvent(new t.w.Event('input'))
    assert.match(rug.querySelector('summary .muted').textContent, /^\d+ van \d+$/)
    zoek.value = 'qqqq'
    zoek.dispatchEvent(new t.w.Event('input'))
    assert.equal(sheet.querySelector('.ex-picker-empty').hidden, false)
    zoek.value = 'pigeon'
    zoek.dispatchEvent(new t.w.Event('input'))
    ;[...sheet.querySelectorAll('.ex-pick')].find((b) => b.dataset.name === 'Pigeon pose').click()
    assert.equal(sheet.open, false)
    const laatste = t.run(`state.sessions.find((s) => s.id === 'nu').log.exercises.at(-1)`)
    assert.equal(laatste.name, 'Pigeon pose')
    assert.equal(laatste.unit, 'sec')
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})

test('Tarapp: schema vullen vanuit de bibliotheek, de lege rij verdwijnt', () => {
  const t = laadTarapp({ nu: NU })
  try {
    t.run(`openTemplateSheet()`)
    const sheet = t.sheet()
    sheet.querySelector('#browse-ex').click()
    const kies = (naam) => [...sheet.querySelectorAll('.ex-pick')].find((b) => b.dataset.name === naam).click()
    kies('Squat')
    kies('Copenhagen plank (short lever)')
    const rijen = [...sheet.querySelectorAll('.ex-edit')].map((r) => [r.querySelector('[name="name"]').value, r.querySelector('[name="unit"]').value, r.querySelector('[name="reps"]').value])
    assert.deepEqual(JSON.parse(JSON.stringify(rijen)), [
      ['Squat', 'reps', '10'],
      ['Copenhagen plank (short lever)', 'sec', '30'],
    ])
    sheet.querySelector('#browse-ex').click()
    assert.equal(sheet.querySelector('.ex-picker'), null, 'tweede tik klapt de lijst dicht')
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})

test('spieren: elke oefening heeft geldige spieren, en de bekende kloppen', () => {
  const ids = new Set(S.SPIEREN.map((m) => m.id))
  assert.equal(ids.size, 21)
  for (const o of O.LIJST) {
    const sp = S.per[o.id]
    assert.ok(sp, `${o.id} heeft geen spieren`)
    const [prim, sec] = sp
    assert.ok(prim.length >= 1, `${o.id}: geen primaire spier`)
    for (const m of [...prim, ...sec]) assert.ok(ids.has(m), `${o.id}: onbekende spier ${m}`)
    assert.ok(!prim.some((m) => sec.includes(m)), `${o.id}: spier zowel primair als secundair`)
  }
  assert.deepEqual(JSON.parse(JSON.stringify(S.per.BARBELL_BENCH_PRESS[0])), ['borst'])
  assert.ok(S.per.ROMANIAN_DEADLIFTS[0].includes('hamstrings'))
  assert.ok(S.per.CALF_RAISE_GENERIC[0].includes('kuiten'))
  assert.ok(S.per.PLANK_GENERIC[0].includes('buik'))
  for (const id of Object.values(S.bron)) assert.match(id, /^[A-Za-z0-9_-]+$/)
})

test('Tarapp: een eigen oefening koppelen aan een Strava-oefening, zonder de naam te veranderen', () => {
  const t = laadTarapp({ nu: NU })
  try {
    t.run(`
      Object.assign(state.settings, { welcomed: true, seenVersion: 999, profiel: 'oscar' })
      state.templates.push({ id: 'tp', name: 'Blok', note: '', exercises: [
        { id: 'a', name: 'Optrekken / lat pulldown', sets: 3, reps: '8', weight: '', unit: 'reps', superset: false, info: '', section: '' },
        { id: 'b', name: 'Bankdrukken', sets: 3, reps: '8', weight: '', unit: 'reps', superset: false, info: '', section: '' },
      ] })
      save()
      openTemplateSheet(state.templates.find((x) => x.id === 'tp'))
    `)
    const sheet = t.sheet()
    const [rijA, rijB] = sheet.querySelectorAll('.ex-edit')
    assert.match(rijB.querySelector('.ex-strava').textContent, /Strava: Barbell bench press/)
    assert.match(rijA.querySelector('.ex-strava').textContent, /Kies de Strava-oefening/)
    rijA.querySelector('.ex-link').click()
    const zoek = rijA.querySelector('.ex-picker-search')
    assert.equal(zoek.value, 'Optrekken')
    assert.equal(rijA.querySelector('.ex-group[data-group="eigen"]'), null, 'alleen Strava-oefeningen')
    ;[...rijA.querySelectorAll('.ex-pick')].find((b) => b.dataset.code === 'LAT_PULLDOWN').click()
    assert.match(rijA.querySelector('.ex-strava').textContent, /Strava: Lat pulldown/)
    assert.equal(t.run(`state.settings.stravaMap[TarappOefeningen.normaliseer('Optrekken / lat pulldown')]`), 'LAT_PULLDOWN')
    assert.equal(t.run(`libExercise('Optrekken / lat pulldown')?.id`), 'LAT_PULLDOWN')
    assert.equal(t.run(`exerciseKey('optrekken / Lat pulldown')`), 'lib:LAT_PULLDOWN')
    sheet.querySelector('form').requestSubmit()
    assert.equal(t.run(`state.templates.find((x) => x.id === 'tp').exercises[0].name`), 'Optrekken / lat pulldown')
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})

test("Tarapp: Schema's-tab plant een schema in, plannen staan onder Meer", () => {
  const t = laadTarapp({ nu: NU })
  try {
    t.run(`
      Object.assign(state.settings, { welcomed: true, seenVersion: 999, profiel: 'oscar' })
      state.templates.push({ id: 'tp', name: 'Gym A', note: '', exercises: [] })
      ui.tab = 'schemas'; render()
    `)
    const doc = t.w.document
    assert.equal(doc.querySelector('[data-action="plan-new"]'), null, 'Terug naar 5 km staat niet meer op de Schema\'s-tab')
    assert.equal(doc.querySelector('[data-action="block-load"]'), null)
    doc.querySelector('[data-action="template-plan"][data-id="tp"]').click()
    assert.equal(t.sheet().querySelector('[name="templateId"]').value, 'tp')
    assert.equal(t.sheet().querySelector('[name="typeId"]:checked').value, 'gym')
    t.run(`closeSheet()`)
    doc.querySelector('[data-action="goto-plannen"]').click()
    assert.ok(doc.querySelector('[data-action="plan-new"]'))
    assert.ok(doc.querySelector('[data-action="block-load"]'))
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})

test('spierenkaart: elke spier heeft een vorm; primair en secundair krijgen hun klasse', () => {
  const L = globalThis.TarappLichaam
  assert.deepEqual([...L.SPIER_IDS].sort(), S.SPIEREN.map((m) => m.id).sort())
  const svg = L.spierenkaart(O.opCode('BARBELL_BENCH_PRESS'))
  for (const id of L.SPIER_IDS) assert.match(svg, new RegExp(`data-spier="([^"]* )?${id}( [^"]*)?"`), id)
  assert.match(svg, /data-spier="borst" class="p"/)
  assert.match(svg, /data-spier="triceps" class="s"/)
  assert.match(svg, /data-spier="quadriceps" class=""/)
  assert.match(svg, /data-spier="biceps" class=""/)
  assert.match(svg, /aria-label="Spierenkaart: vooral borst"/)
})

test("foto's: elke code in fotos.js heeft twee webp's en hoort bij een oefening", () => {
  const F = globalThis.TarappFotos
  assert.ok(F.aantal > 100)
  for (const code of Object.keys(S.bron).filter((c) => F.has(c))) {
    assert.ok(O.opCode(code), code)
    for (const k of [0, 1]) assert.ok(existsSync(new URL(`../../public/sportagenda/oefeningen/fotos/${code}-${k}.webp`, import.meta.url)), `${code}-${k}.webp`)
  }
})

test('Tarapp: detailscherm met spieren vanuit de training, de bladerlijst en de schema-editor', () => {
  const t = laadTarapp({ nu: NU })
  try {
    metTrainingen(t)
    t.run(`ui.active = 'nu'; render()`)
    const doc = t.w.document
    doc.querySelector('[data-action="wo-info"][data-ex="0"]').click()
    let sheet = t.sheet()
    assert.ok(sheet.open)
    assert.match(sheet.textContent, /Barbell back squat/)
    assert.match(sheet.textContent, /Vooral: .*voorkant dij/)
    assert.ok(sheet.querySelector('.spierenkaart [data-spier="quadriceps"].p'))
    // Back squat is een andere Strava-oefening dan de Squats van vorige week: geen "vorige keer".
    assert.doesNotMatch(sheet.textContent, /Vorige keer/)
    sheet.querySelector('form').requestSubmit()
    assert.equal(sheet.open, false)
    // Bladerlijst: lang indrukken toont de details met "Kies deze oefening".
    doc.querySelector('[data-action="wo-add-ex"]').click()
    sheet = t.sheet()
    sheet.querySelector('#browse-ex').click()
    const knop = [...sheet.querySelectorAll('.ex-pick')].find((b) => b.dataset.code === 'PLANK_GENERIC')
    knop.dispatchEvent(new t.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    assert.ok(sheet.querySelector('.ex-pick-detail .spierenkaart'))
    assert.ok(sheet.open, 'lang indrukken kiest nog niet')
    sheet.querySelector('.ex-pick-kies').click()
    assert.equal(t.run(`state.sessions.find((s) => s.id === 'nu').log.exercises.at(-1).name`), 'Plank')
    // Schema-editor: in het formulier, zonder nieuw venster.
    t.run(`openTemplateSheet({ id: 'x', name: 'X', exercises: [{ id: 'e', name: 'Bankdrukken', sets: 3, reps: '8', weight: '', unit: 'reps' }] })`)
    sheet = t.sheet()
    sheet.querySelector('.ex-detail').click()
    assert.match(sheet.querySelector('.ex-link-slot').textContent, /Vooral: borst/)
    assert.ok(sheet.querySelector('[name="tplName"]'), 'formulier blijft staan')
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})
