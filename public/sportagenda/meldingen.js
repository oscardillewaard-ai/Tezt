// Pushmeldingen in Tarapp (Meer → Meldingen): aanmelden bij de pushdienst en de tijden doorgeven aan de
// Worker (proxy/voeding/push.js). De Worker stuurt de herinneringen; dit bestand wordt pas geladen als je
// iets met meldingen doet. Uit = afmelden; er blijft niets achter bij de Worker.

export const WORKER_URL = 'https://tarapp-voeding.oscar-dillewaard.workers.dev'
const LS_KEY = 'meldingen.v1'

export const STANDAARD = {
  aan: false,
  checkin: { aan: true, tijd: '06:00' },
  gewicht: { aan: true, tijd: '06:00' },
  werkdag: { aan: true, tijd: '16:15', dagen: 'werkdagen' },
}

/** Wat er op dit apparaat is ingesteld (ook leesbaar zonder deze module te laden: localStorage 'meldingen.v1'). */
export function instellingen() {
  try {
    const x = JSON.parse(localStorage.getItem(LS_KEY) || 'null')
    if (!x) return structuredClone(STANDAARD)
    return { ...structuredClone(STANDAARD), ...x, checkin: { ...STANDAARD.checkin, ...x.checkin }, gewicht: { ...STANDAARD.gewicht, ...x.gewicht }, werkdag: { ...STANDAARD.werkdag, ...x.werkdag } }
  } catch {
    return structuredClone(STANDAARD)
  }
}
export function bewaar(x) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(x))
  } catch {
    // opslag vol of geblokkeerd
  }
}

export const kan = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window

function sessie() {
  try {
    const s = JSON.parse(localStorage.getItem('tarapp.account'))
    return s?.sessie && s.exp > Date.now() ? s.sessie : null
  } catch {
    return null
  }
}

async function vraag(pad, body) {
  const token = sessie()
  if (!token) throw new Error('Log eerst in (Meer → Account).')
  const res = await fetch(WORKER_URL + pad, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Fout ${res.status}`)
  return data
}

const naarBytes = (b64) => {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0))
}

/** Wat naar de Worker gaat: check-in en werkdag alleen met de coachkoppeling aan, gewicht alleen als het profiel dat heeft. */
function voorWorker(x, coachAan, gewichtAan = true) {
  return {
    checkin: { ...x.checkin, aan: coachAan && x.checkin.aan },
    gewicht: { ...x.gewicht, aan: gewichtAan && x.gewicht.aan },
    werkdag: { ...x.werkdag, aan: coachAan && x.werkdag.aan },
  }
}

async function abonnement(publicKey) {
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  // Andere sleutel (bijv. nieuwe Worker): eerst afmelden, anders weigert de pushdienst.
  if (sub && publicKey) {
    const huidig = sub.options?.applicationServerKey
    const zelfde = huidig && btoa(String.fromCharCode(...new Uint8Array(huidig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === publicKey
    if (huidig && !zelfde) {
      await sub.unsubscribe().catch(() => {})
      sub = null
    }
  }
  if (!sub && publicKey) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: naarBytes(publicKey) })
  return sub
}

/** Meldingen aanzetten: toestemming vragen (moet na een tik), aanmelden en de tijden doorgeven. */
export async function zetAan({ coachAan, gewichtAan }) {
  if (!kan()) throw new Error('Deze browser kan geen meldingen ontvangen.')
  const toestemming = await Notification.requestPermission()
  if (toestemming !== 'granted') throw new Error(toestemming === 'denied' ? 'Meldingen zijn geblokkeerd. Zet ze aan bij de instellingen van de app (lang op het icoon drukken → App-info → Meldingen).' : 'Geen toestemming gekregen.')
  const { publicKey } = await vraag('/push/sleutel')
  const sub = await abonnement(publicKey)
  const x = { ...instellingen(), aan: true }
  await vraag('/push/abonneer', { subscription: sub.toJSON(), meldingen: voorWorker(x, coachAan, gewichtAan) })
  bewaar(x)
  return x
}

/** Tijden of schakelaars veranderd: opnieuw doorgeven (als meldingen aanstaan). Geeft true als de Worker het heeft. */
export async function werkBij(x, { coachAan, gewichtAan }) {
  bewaar(x)
  if (!x.aan || !kan() || Notification.permission !== 'granted') return false
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
  if (!sub) {
    await zetAan({ coachAan, gewichtAan })
    return true
  }
  await vraag('/push/abonneer', { subscription: sub.toJSON(), meldingen: voorWorker(x, coachAan, gewichtAan) })
  return true
}

export async function zetUit() {
  const x = { ...instellingen(), aan: false }
  bewaar(x)
  if (!kan()) return x
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
  if (sub) {
    await vraag('/push/opzeggen', { endpoint: sub.endpoint }).catch(() => {})
    await sub.unsubscribe().catch(() => {})
  }
  return x
}

export async function test() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
  if (!sub) throw new Error('Zet meldingen eerst aan.')
  await vraag('/push/test', { endpoint: sub.endpoint })
}

/** Iets is gedaan (bijv. gewicht ingevuld): vandaag geen herinnering meer, op al je apparaten. */
export function klaar(soort, datum) {
  if (!sessie()) return Promise.resolve()
  return vraag('/push/klaar', { soort, datum }).catch(() => {})
}
