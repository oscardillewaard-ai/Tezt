// "Elke week herhalen" voor een vast aantal weken (vraag van Tara).
import test from 'node:test'
import assert from 'node:assert/strict'
import { laadTarapp } from './tarapp-dom.mjs'

const staat = () =>
  JSON.stringify({
    version: 1,
    types: [{ id: 'gym', name: 'Gym', emoji: '🏋️' }],
    templates: [], sessions: [], series: [], plans: [], blocks: [], body: { weights: {}, period: [] },
    settings: { welcomed: true, seenVersion: 999 },
  })

const reeks = (t) => JSON.parse(t.run(`JSON.stringify(state.sessions.filter((s) => s.seriesId).map((s) => s.date).sort())`))

function vulIn(t, { weekly, weeks }) {
  const f = t.sheet().querySelector('form')
  const box = f.querySelector('[name="weekly"]')
  if (weekly !== undefined && box.checked !== weekly) {
    box.checked = weekly
    box.dispatchEvent(new t.w.Event('change', { bubbles: true }))
  }
  if (weeks !== undefined) f.querySelector('[name="weeks"]').value = String(weeks)
  return f
}

test('Herhalen voor 4 weken, daarna korter en weer doorlopend', () => {
  const t = laadTarapp({ nu: '2026-12-17T10:00:00', ls: { 'sportagenda.v1': staat() } })
  try {
    t.run(`openSessionSheet(null, '2027-01-06', { typeId: 'gym' })`)
    const veld = t.sheet().querySelector('#weeks-field')
    assert.equal(veld.hidden, true, 'aantal weken pas zichtbaar met het vinkje')
    const f = vulIn(t, { weekly: true, weeks: 4 })
    assert.equal(veld.hidden, false)
    f.requestSubmit()
    assert.deepEqual(reeks(t), ['2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27'])
    t.run(`openSessionDetail(state.sessions.find((s) => s.date === '2027-01-13'))`)
    assert.match(t.sheet().textContent, /elke week t\/m 27 jan/)

    // Later in het jaar kijken: er komt niets bij.
    t.run(`ensureRecurring('2027-06-01')`)
    assert.equal(reeks(t).length, 4)

    // De eerste openen: het veld toont 4. Korter maken naar 2.
    t.run(`openSessionSheet(state.sessions.find((s) => s.date === '2027-01-06'))`)
    assert.equal(t.sheet().querySelector('[name="weeks"]').value, '4')
    vulIn(t, { weeks: 2 }).requestSubmit()
    assert.deepEqual(reeks(t), ['2027-01-06', '2027-01-13'])

    // Leeg = tot je stopt: weer aanvullen tot ver vooruit.
    t.run(`openSessionSheet(state.sessions.find((s) => s.date === '2027-01-06'))`)
    vulIn(t, { weeks: '' }).requestSubmit()
    assert.ok(reeks(t).length > 4, 'doorlopend vult weer aan')
    assert.equal(t.run(`state.series[0].until`), undefined)
  } finally {
    t.sluit()
  }
})

test('Zonder aantal weken blijft het zoals het was: tot je stopt', () => {
  const t = laadTarapp({ nu: '2026-12-17T10:00:00', ls: { 'sportagenda.v1': staat() } })
  try {
    t.run(`openSessionSheet(null, '2026-12-18', { typeId: 'gym' })`)
    vulIn(t, { weekly: true }).requestSubmit()
    assert.ok(reeks(t).length >= 12)
    assert.equal(t.run(`state.series[0].until`), undefined)
  } finally {
    t.sluit()
  }
})
