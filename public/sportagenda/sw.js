// Network-first: haal altijd de nieuwste versie op als er internet is, val
// terug op de cache als je offline bent (bijv. in de gym zonder bereik).
const CACHE = 'sportagenda-v62'
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'themes.css',
  'app.js',
  'plan5k.js',
  'profielen.js',
  'begeleid.js',
  'oefeningen/strava-codes.js',
  'oefeningen/bibliotheek.js',
  'oefeningen/spieren.js',
  'oefeningen/lichaam.js',
  'oefeningen/fotos.js',
  'icons.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/badge-96.png',
  'meldingen.js',
  'strava/ui.js',
  'strava/kern.js',
]

// Voeding (en de scanner met zijn .wasm) wordt pas opgehaald als iemand Voeding
// opent; dan vraagt de pagina om deze bestanden ook voor offline te bewaren.
const VOEDING = [
  'account/account.js',
  'account/kern.js',
  'voeding/ui.js',
  'voeding/kern.js',
  'voeding/opslag.js',
  'voeding/sync.js',
  'voeding/basis.js',
  'voeding/nevo.js',
  'voeding/backup.js',
  'voeding/scanner.js',
  'voeding/ocr.js',
  'voeding/voeding.css',
  'voeding/vendor/barcode-detector.js',
  'voeding/vendor/zxing_reader.wasm',
]

// De coachkoppeling (coach/) idem: pas als hij aanstaat, dan ook voor offline.
const COACH = ['coach/ui.js', 'coach/kern.js', 'coach/opslag.js', 'coach/sync.js', 'coach/briefing.js', 'coach/iconen.js', 'coach/pijn.js', 'coach/coach.css']

self.addEventListener('message', (event) => {
  const lijst = { 'voeding-precache': VOEDING, 'coach-precache': COACH }[event.data?.type]
  if (!lijst) return
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(lijst.map((u) => c.match(u).then((hit) => hit || c.add(new Request(u, { cache: 'reload' }))))))
      .catch(() => {}),
  )
})

// Pushmelding van de Worker (proxy/voeding/push.js): { titel, tekst, doel, tag }.
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch {
    d = { tekst: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(d.titel || 'Tarapp', {
      body: d.tekst || '',
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      tag: d.tag || 'tarapp',
      renotify: true,
      data: { doel: d.doel || '' },
    }),
  )
})

// Tik op een melding: Tarapp openen (of naar voren halen) op de juiste plek.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const doel = event.notification.data?.doel || ''
  event.waitUntil(
    (async () => {
      const ramen = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const raam = ramen.find((c) => new URL(c.url).pathname.startsWith(new URL(self.registration.scope).pathname))
      if (raam) {
        raam.postMessage({ type: 'tarapp-doel', doel })
        return raam.focus()
      }
      return self.clients.openWindow(new URL(doel ? `./?doel=${encodeURIComponent(doel)}` : './', self.registration.scope).href)
    })(),
  )
})

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  // Alleen de app zelf; verzoeken naar andere sites (zoals de Intervals.icu-API,
  // met persoonlijke gegevens) niet onderscheppen en zeker niet opslaan.
  if (new URL(event.request.url).origin !== self.location.origin) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      try {
        // no-cache: altijd bij de server navragen of er iets nieuws is (GitHub
        // Pages laat de browser anders tot 10 minuten een oude kopie gebruiken).
        const res = await fetch(event.request, { cache: 'no-cache' })
        if (res.ok) cache.put(event.request, res.clone())
        return res
      } catch {
        const cached = await cache.match(event.request, { ignoreSearch: true })
        return cached || Response.error()
      }
    })(),
  )
})
