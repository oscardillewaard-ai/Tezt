// Barcodescanner: welke beelden om de beurt geprobeerd worden.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stapVan, UITSNEDEN } from '../../public/sportagenda/voeding/scanner.js'

test('stappen: eerst hele beeld en uitsneden, dan verscherpt (sterk, later licht)', () => {
  const per = UITSNEDEN.length + 1
  const reeks = Array.from({ length: 4 * per }, (_, i) => stapVan(i))
  assert.deepEqual(reeks.slice(0, per).map((s) => [s.uitsnede, s.kracht]), [[-1, 0], [0, 0], [1, 0], [2, 0]])
  assert.ok(reeks.slice(per, 2 * per).every((s) => s.kracht === 3))
  assert.ok(reeks.slice(3 * per, 4 * per).every((s) => s.kracht === 1))
  // Elke uitsnede komt in elke ronde langs.
  assert.deepEqual([...new Set(reeks.map((s) => s.uitsnede))].sort(), [-1, 0, 1, 2])
})
