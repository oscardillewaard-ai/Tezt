// Begeleide training: tekst van een training -> stappen voor de intervaltimer (public/sportagenda/begeleid.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import '../../public/sportagenda/begeleid.js'

const { maakGids, uitspraak } = globalThis.TarappBegeleid
const soorten = (g) => g.steps.map((x) => x.t).join(',')

const fiets = {
  typeId: 'fietsen',
  title: "S21 fiets 6 × 4' oplopend Z3 → Z4",
  duration: 65,
  note: 'Z3 150–165 → Z4 166–180 · HR 150–180 · RPE 8 · Roche-drempel op de fiets.',
  coachInfo: { rpe: 8, details: "15' inrijden Z2 6 × 4': eerste blokken Z3 (150–165), laatste blokken Z4 (166–180) · 1' rustig ertussen rest uitrijden Z2" },
}

test('fietsblok uit het coachplan: inrijden, 6 blokken oplopend met rust, rest uitrijden', () => {
  const g = maakGids(fiets, { zones: { Z2: [120, 148] } })
  assert.equal(soorten(g), 'warm,work,rest,work,rest,work,rest,work,rest,work,rest,work,cool')
  assert.equal(g.steps[0].min, 15)
  assert.equal(g.steps[0].naam, 'Inrijden')
  assert.equal(g.steps[0].doel, 'Z2 · 120–148')
  const werk = g.steps.filter((x) => x.t === 'work')
  assert.deepEqual(werk.map((x) => x.zone), ['Z3', 'Z3', 'Z3', 'Z4', 'Z4', 'Z4'])
  assert.equal(werk[0].doel, 'Z3 · 150–165 · RPE 8')
  assert.equal(werk[5].doel, 'Z4 · 166–180 · RPE 8')
  assert.equal(werk[2].naam, 'Blok 3 van 6')
  assert.equal(g.steps.at(-1).naam, 'Uitrijden')
  assert.equal(g.steps.at(-1).min, 65 - 15 - 6 * 4 - 5)
  assert.equal(g.totaal, 65)
})

test('zelfde training met de stappen op losse regels', () => {
  const g = maakGids({ ...fiets, coachInfo: { ...fiets.coachInfo, details: fiets.coachInfo.details.replace(' 6 ×', '\n6 ×').replace(' rest', '\nrest') } })
  assert.equal(g.steps.length, 13)
})

test('looptraining met seconden en vaste uitloop', () => {
  const g = maakGids({ typeId: 'hardlopen', title: 'Heuvelsprints', duration: 40, note: '', coachInfo: { details: "inlopen 10 min · 8 x 30\" Z5, 90 s wandelen · 10' uitlopen" } })
  assert.equal(soorten(g).split(',').filter((t) => t === 'work').length, 8)
  assert.equal(g.steps[0].naam, 'Inlopen')
  assert.equal(g.steps[1].min, 0.5)
  assert.equal(g.steps[2].min, 1.5)
  assert.equal(g.steps.at(-1).min, 10)
  assert.equal(g.steps.at(-1).naam, 'Uitlopen')
})

test('zonder blokken: één doorlopend blok met de zone uit de notitie', () => {
  const g = maakGids({ typeId: 'fietsen', title: 'Rustig fietsen', duration: 50, note: 'Z2 120–148 · rustig' })
  assert.equal(soorten(g), 'steady')
  assert.equal(g.steps[0].min, 50)
  assert.equal(g.steps[0].doel, 'Z2 · 120–148')
  assert.equal(g.simpel, true)
})

test('zonder blokken en zonder duur: geen begeleiding', () => {
  assert.equal(maakGids({ typeId: 'fietsen', title: 'Fietsen', note: '' }), null)
  assert.equal(maakGids(null), null)
})

test('wat de stem zegt', () => {
  const g = maakGids(fiets)
  assert.equal(uitspraak(g.steps[1]), 'Blok 1 van 6. Aan de bak in zone 3, hartslag 150 tot 165!')
  assert.equal(uitspraak(g.steps[2]), 'Rust. Rustig door.')
})
