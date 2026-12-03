// Nep-localStorage voor de coachmodules (die gebruiken de globale localStorage, zoals in de browser).
export function nepLocalStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
    _map: m,
  }
}
globalThis.localStorage = nepLocalStorage()
