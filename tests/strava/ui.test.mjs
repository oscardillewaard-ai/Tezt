// "Zet op Strava" in Tarapp, van begin tot eind (jsdom, echte strava-modules, nep-Worker).
import test from 'node:test'
import assert from 'node:assert/strict'
import { laadTarapp, wacht } from '../coach/tarapp-dom.mjs'

const NU = '2026-12-08T19:30:00'
const set = (kg, reps, done = true) => ({ kg, reps, note: '', done })
const ex = (name, sets, unit = 'reps') => ({ id: name, name, unit, superset: false, info: '', section: '', note: '', target: null, sets })

function nepWorker(antwoorden = {}) {
  const calls = []
  const f = async (url, init = {}) => {
    const u = new URL(url)
    const body = init.body ? JSON.parse(init.body) : null
    calls.push({ method: init.method || 'GET', pad: u.pathname, body, auth: init.headers?.Authorization })
    if (u.pathname === '/strava/config') return Response.json(antwoorden.config || { actief: true, gekoppeld: true, naam: 'Oscar D' })
    if (u.pathname === '/strava/upload') return Response.json(antwoorden.upload || { status: 'klaar', activityId: 999 })
    if (u.pathname === '/strava/ontkoppel') return Response.json({ ok: true })
    return new Response('{}', { status: 404 })
  }
  f.calls = calls
  return f
}

const staat = () =>
  JSON.stringify({
    version: 1,
    types: [{ id: 'gym', name: 'Gym', emoji: '🏋️' }],
    templates: [{ id: 'tp', name: 'Gym B', note: '', exercises: [] }],
    sessions: [
      {
        id: 'g1', date: '2026-12-08', typeId: 'gym', templateId: 'tp', done: true, duration: 60,
        log: { startedAt: new Date('2026-12-08T18:00:00').getTime(), endedAt: new Date('2026-12-08T19:00:00').getTime(),
          exercises: [ex('Bankdrukken', [set('60', '8'), set('60', '8')]), ex('Optrekken / lat pulldown', [set('', '10')]), ex('Plank', [set('', '45')], 'sec')] },
      },
    ],
    series: [], plans: [], blocks: [], body: { weights: {}, period: [] },
    settings: { welcomed: true, seenVersion: 999, profiel: 'oscar' },
  })

test('Zet op Strava: voorbeeld, oefening koppelen, versturen en daarna "Staat op Strava"', async () => {
  const worker = nepWorker()
  const t = laadTarapp({ nu: NU, echteModules: worker, ls: { 'sportagenda.v1': staat(), 'tarapp.strava': JSON.stringify({ actief: true, gekoppeld: true, naam: 'Oscar D', at: Date.now() }) } })
  try {
    t.run(`openWorkoutSheet(state.sessions[0])`)
    await wacht(100)
    let sheet = t.sheet()
    sheet.querySelector('#strava-zet').click()
    await wacht(50)
    sheet = t.sheet()
    assert.match(sheet.querySelector('h2').textContent, /Zet op Strava/)
    assert.equal(sheet.querySelector('[name="naam"]').value, 'Gym B')
    assert.match(sheet.querySelector('.strava-stats').textContent, /60 min.*960 kg.*4/s)
    // "Optrekken / lat pulldown" is niet gekoppeld: Koppel → Lat pulldown.
    const li = [...sheet.querySelectorAll('.strava-ex')].find((x) => x.dataset.naam === 'Optrekken / lat pulldown')
    assert.match(li.textContent, /Niet gekoppeld/)
    li.querySelector('.strava-koppel').click()
    ;[...li.querySelectorAll('.ex-pick')].find((b) => b.dataset.code === 'LAT_PULLDOWN').click()
    await wacht(20)
    sheet = t.sheet()
    assert.doesNotMatch(sheet.textContent, /Niet gekoppeld/)
    assert.equal(t.run(`state.settings.stravaMap[TarappOefeningen.normaliseer('Optrekken / lat pulldown')]`), 'LAT_PULLDOWN')
    sheet.querySelector('[name="naam"]').value = 'Gym B 💪'
    sheet.querySelector('form').requestSubmit()
    await wacht(100)
    const up = worker.calls.find((c) => c.pad === '/strava/upload')
    assert.equal(up.auth, `Bearer ${'x'.repeat(43)}`)
    assert.equal(up.body.naam, 'Gym B 💪')
    assert.equal(up.body.sessieId, 'g1')
    assert.equal(up.body.sportType, 'WeightTraining')
    assert.deepEqual(up.body.bestand.sets.map((s) => s.exercise_type), ['BARBELL_BENCH_PRESS', 'BARBELL_BENCH_PRESS', 'LAT_PULLDOWN', 'PLANK_GENERIC'])
    assert.match(up.body.beschrijving, /Gelogd met Tarapp/)
    const s = JSON.parse(t.run(`JSON.stringify(state.sessions[0].strava)`))
    assert.equal(s.activityId, 999)
    assert.equal(s.status, 'klaar')
    assert.equal(t.sheet().open, false)
    // Daarna in het overzicht: staat erop, met link.
    t.run(`openWorkoutSheet(state.sessions[0])`)
    await wacht(50)
    assert.match(t.sheet().querySelector('#strava-stand').textContent, /Staat op Strava/)
    assert.equal(t.sheet().querySelector('#strava-stand a').href, 'https://www.strava.com/activities/999')
    // Aangepast na het versturen: waarschuwing.
    t.run(`state.sessions[0].log.exercises[0].sets[0].kg = '65'; closeSheet(); openWorkoutSheet(state.sessions[0])`)
    await wacht(50)
    assert.match(t.sheet().querySelector('#strava-stand').textContent, /Aangepast/)
    assert.deepEqual(t.fouten, [])
  } finally {
    t.sluit()
  }
})

test('Zet op Strava: fout in gewone taal, de knop werkt weer', async () => {
  const worker = nepWorker({ upload: { fout: 'daglimiet' } })
  const t = laadTarapp({ nu: NU, echteModules: worker, ls: { 'sportagenda.v1': staat(), 'tarapp.strava': JSON.stringify({ actief: true, gekoppeld: true, at: Date.now() }) } })
  try {
    t.run(`openStrava(state.sessions[0])`)
    await wacht(80)
    t.sheet().querySelector('form').requestSubmit()
    await wacht(80)
    assert.match(t.w.document.body.textContent, /al veel naar Strava gestuurd/)
    assert.equal(t.sheet().querySelector('#strava-stuur').disabled, false)
    assert.equal(t.run(`state.sessions[0].strava`), undefined)
  } finally {
    t.sluit()
  }
})

test('Meer → Strava: stand van de koppeling, instellingen, en terugkomen van Strava', async () => {
  const worker = nepWorker({ config: { actief: true, gekoppeld: false, naam: '' } })
  const t = laadTarapp({ nu: NU, echteModules: worker, ls: { 'sportagenda.v1': staat() } })
  try {
    t.run(`ui.tab = 'meer'; render()`)
    await wacht(100) // bij het openen vraagt Tarapp na of Strava aanstaat
    assert.ok(t.w.document.querySelector('[data-page="strava"]'), 'rij onder Meer als Strava aanstaat')
    t.run(`ui.morePage = 'strava'; render()`)
    await wacht(100)
    const root = t.w.document.getElementById('strava-root')
    assert.ok(root.querySelector('#strava-aan'), 'knop Koppelen met Strava')
    root.querySelector('#strava-zicht').value = 'only_me'
    root.querySelector('#strava-zicht').dispatchEvent(new t.w.Event('change'))
    root.querySelector('#strava-vragen').checked = false
    root.querySelector('#strava-vragen').dispatchEvent(new t.w.Event('change'))
    assert.deepEqual(JSON.parse(t.run(`JSON.stringify(state.settings.strava)`)), { zichtbaarheid: 'only_me', vragen: false })
    assert.equal(JSON.parse(t.ls()['tarapp.strava']).gekoppeld, false)
  } finally {
    t.sluit()
  }
  const terug = laadTarapp({ nu: NU, echteModules: nepWorker(), ls: { 'sportagenda.v1': staat() } })
  try {
    terug.run(`history.replaceState(null, '', '#strava=ok')`)
    terug.run(`laadStrava().then((m) => m.verwerkTerugkeer('strava=ok', stravaCtx()))`)
    await wacht(100)
    assert.match(terug.w.document.body.textContent, /Gekoppeld met Strava/)
    assert.equal(JSON.parse(terug.ls()['tarapp.strava']).gekoppeld, true)
  } finally {
    terug.sluit()
  }
})

test('Meer → Strava: geen rij zolang Strava op de server uit staat', async () => {
  const worker = nepWorker({ config: { actief: false, gekoppeld: false } })
  const t = laadTarapp({ nu: NU, echteModules: worker, ls: { 'sportagenda.v1': staat() } })
  try {
    t.run(`ui.tab = 'meer'; render()`)
    await wacht(100)
    assert.ok(worker.calls.some((c) => c.pad === '/strava/config'), 'Tarapp vraagt het na')
    assert.equal(t.w.document.querySelector('[data-page="strava"]'), null)
    assert.doesNotMatch(t.run(`JSON.stringify(CHANGELOG[0])`), /Strava op Strava|Zet je gymtraining op Strava/)
  } finally {
    t.sluit()
  }
})
