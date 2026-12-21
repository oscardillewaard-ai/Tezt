// Begeleide workout in Tarapp zelf: knop in het detailvenster, timer met stappen, afvinken aan het eind.
import test from 'node:test'
import assert from 'node:assert/strict'
import { laadTarapp } from '../coach/tarapp-dom.mjs'

const fiets = {
  id: 'f1', typeId: 'fietsen', title: "S21 fiets 6 × 4' oplopend Z3 → Z4", date: '2026-12-21', time: '', duration: 65, templateId: '', done: false,
  note: 'Z3 150–165 → Z4 166–180 · HR 150–180 · RPE 8',
  coachInfo: { rpe: 8, details: "15' inrijden Z2 6 × 4': eerste blokken Z3 (150–165), laatste blokken Z4 (166–180) · 1' rustig ertussen rest uitrijden Z2" },
}
const rustig = { id: 'r1', typeId: 'hardlopen', title: 'Rustig lopen', date: '2026-12-21', time: '', duration: 30, templateId: '', note: '', done: false }
const staat = () =>
  JSON.stringify({
    version: 1,
    types: [{ id: 'fietsen', name: 'Fietsen', emoji: '🚴' }, { id: 'hardlopen', name: 'Hardlopen', emoji: '🏃' }],
    templates: [], sessions: [fiets, rustig], series: [], plans: [], blocks: [], body: { weights: {}, period: [] },
    settings: { welcomed: true, seenVersion: 999, profiel: 'oscar' },
  })

test('fietstraining starten, stap voor stap, en afgevinkt aan het eind', () => {
  const t = laadTarapp({ nu: '2026-12-21T07:00:00', ls: { 'sportagenda.v1': staat() } })
  try {
    t.run(`openSessionDetail(state.sessions.find((s) => s.id === 'f1'))`)
    const tekst = t.sheet().textContent
    assert.match(tekst, /Inrijden 15 min/)
    assert.match(tekst, /6 × 4 min · Z3 · 150–165 → Z4 · 166–180 · RPE 8 · 1 min rust ertussen/)
    assert.match(tekst, /Uitrijden 21 min/)
    t.sheet().querySelector('#gids-start').click()
    assert.match(t.view(), /Inrijden/)
    assert.match(t.view(), /15:00/)
    // 16 minuten verder: blok 1
    t.run(`state.sessions.find((s) => s.id === 'f1').runLog.startedAt -= 16 * 60e3; tickRun(); render()`)
    assert.match(t.view(), /Blok 1 van 6/)
    assert.match(t.view(), /Z3 · 150–165/)
    t.run(`state.sessions.find((s) => s.id === 'f1').runLog.startedAt -= 27 * 60e3; tickRun(); render()`)
    assert.match(t.view(), /Blok 6 van 6/)
    assert.match(t.view(), /Z4 · 166–180/)
    t.run(`state.sessions.find((s) => s.id === 'f1').runLog.startedAt -= 30 * 60e3; tickRun()`)
    assert.equal(t.run(`state.sessions.find((s) => s.id === 'f1').done`), true)
    assert.equal(t.fouten.length, 0, t.fouten.join('\n'))
  } finally {
    t.sluit()
  }
})

test('gewone training zonder blokken krijgt geen startknop', () => {
  const t = laadTarapp({ nu: '2026-12-21T07:00:00', ls: { 'sportagenda.v1': staat() } })
  try {
    t.run(`openSessionDetail(state.sessions.find((s) => s.id === 'r1'))`)
    assert.equal(t.sheet().querySelector('#gids-start'), null)
    assert.ok(t.sheet().querySelector('#tick.primary'))
  } finally {
    t.sluit()
  }
})
