// Emoji in teksten van de coach worden iconen (coach/iconen.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { coachTekst, metIconen } from '../../public/sportagenda/coach/iconen.js'

const i = (naam) => `<${naam}>`
const kaal = (s) => metIconen(s, i).replace(/<\/?span[^>]*>/g, '')

test('bekende emoji worden een icoon, onbekende vallen weg', () => {
  assert.equal(kaal('Testrun 2 wordt fietsen 🚴'), 'Testrun 2 wordt fietsen <fietsen>')
  assert.equal(kaal('tik op 📋 Nieuw schema'), 'tik op <schemas> Nieuw schema')
  assert.equal(kaal('Top 🦄').trim(), 'Top')
})

test('samengestelde emoji (huidskleur, geslacht, vlag, cijfer) laten niets achter', () => {
  assert.equal(kaal('🏃🏽‍♂️ rustig'), '<hardlopen> rustig')
  assert.equal(kaal('🏋️‍♀️ gym'), '<gym> gym')
  assert.equal(kaal('🇳🇱 1️⃣ eerst').trim(), '1 eerst')
  assert.equal(kaal('⚠️ knie'), '<letop> knie')
})

test('gewone tekens blijven staan', () => {
  const s = '6 × 4′ Z3 → Z4 · ≥ 3 km ✓ © 2026 ™ ↔ #1 * 50%'
  assert.equal(metIconen(s, i), s)
})

test('een kleur of vinkje met betekenis krijgt een naam voor schermlezers', () => {
  assert.match(metIconen('Knie: 🟡', i), /role="img" aria-label="geel"/)
})

test('alleen een onbekende emoji (antwoordknop) blijft staan; emoji-instelling aan laat alles staan; tekst blijft veilig', () => {
  assert.equal(metIconen('🦄', i), '🦄')
  const esc = (s) => String(s).replace(/</g, '&lt;')
  assert.equal(coachTekst({ esc, icoon: i, emoji: true })('🚴 <b>'), '🚴 &lt;b>')
  assert.match(coachTekst({ esc, icoon: i })('🚴 <b>'), /&lt;b>/)
})
