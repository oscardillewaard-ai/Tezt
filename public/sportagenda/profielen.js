'use strict'

// ---------- Profielen (Oscar / Tara): één bron van waarheid ----------
// Een gewoon script (zoals icons.js), zodat app.js het meteen bij het tekenen kan gebruiken;
// coach/*.js en de tests lezen het via globalThis.TarappProfielen.
// Waarde null betekent: de ingebouwde versie van Tarapp, precies zoals die altijd al was.
// Zo verandert er voor Tara niets (zie tests/coach/tara-regressie.test.mjs).
;(() => {
  const PROFIELEN = {
    tara: {
      id: 'tara',
      naam: 'Tara',
      welkom: null, // "Hoi Tara! 💛" (app.js)
      complimenten: null, // COMPLIMENTS in app.js
      cheers: null, // CHEERS in app.js
      nieuwIntro: null, // intro van "Wat is er nieuw" (app.js)
      pijnplekken: ['scheen'],
      checkin: false, // ochtend-check-in: zelf aan te zetten (Meer → Coach)
      coach: false, // coachkoppeling: opt-in, eigen map coach/tara/
      doorsturen: false, // Voeding naar Healthbridge (de voedingsmodule regelt dit zelf, zoals altijd)
      gewichtMelding: true, // herinnering om je gewicht in te vullen (Meer → Meldingen)
      zones: null, // hartslagzones: leeg, zelf in te stellen
    },
    oscar: {
      id: 'oscar',
      naam: 'Oscar',
      welkom: 'Hoi Oscar! 👋',
      complimenten: [
        'Oscar, elke rustige kilometer is een bouwsteen. 🧱',
        'Oscar, geduld is ook training.',
        'Oscar, zone 2 is je geheime wapen. 💚',
        'Oscar, luisteren naar je knie is ook winnen.',
        'Oscar, consistent is het nieuwe snel.',
        'Oscar, de DMT komt dichterbij, stap voor stap. ⛰️',
        'Oscar, modder is gewoon extra grip. 🥾',
        'Oscar, elke herhaling op de Skiberg telt.',
        'Oscar, rust hoort bij het plan, niet ernaast.',
        'Oscar, sterke kuiten, rustig hoofd.',
        'Oscar, vandaag een prima dag om vriendelijk te zijn voor je hielen.',
        'Oscar, het pad loopt niet weg. Jij wel, straks. 🌲',
        'Oscar, de coach ziet je groeien.',
        'Oscar, slim opbouwen is de snelste route naar boven.',
      ],
      cheers: [
        'Afgevinkt! Weer een steen in het fundament, Oscar. 🧱',
        'Netjes, Oscar! Rustig opbouwen werkt. 🏔️',
        'Yes! Weer een stap richting de DMT. ⛰️',
        'Klaar! Nu goed eten en slapen, Oscar. 😴',
        'Mooi werk, trailrunner! 🌲',
        'Gelogd en gedaan. De coach knikt goedkeurend. 👍',
        'Hup Oscar, die hoogtemeters komen vanzelf. 🥾',
      ],
      nieuwIntro: ['Tarapp is bijgewerkt naar versie {v}. Veel plezier ermee! 🏔️', 'Alles wat er in Tarapp gebouwd is 🛠️'],
      pijnplekken: ['knie', 'hiel links', 'hiel rechts'],
      checkin: true,
      coach: true,
      doorsturen: true,
      gewichtMelding: false, // gewicht komt via HealthBridge (Zepp → daily.csv, weight_morning)
      zones: { Z1: [0, 125], Z2: [126, 156], Z3: [157, 172], Z4: [173, 187], Z5: [188, 220] },
    },
  }
  const LIJST = Object.keys(PROFIELEN)

  const geldig = (p) => LIJST.includes(p)

  /**
   * Profiel bepalen bij het opstarten. [settings] = state.settings van Tarapp, [voedingRaw] = de tekst
   * in localStorage "voeding.instellingen" (of null). Staat er nog geen profiel, dan wordt de persoon
   * uit Voeding het startprofiel (en hoeft niemand het opnieuw te kiezen).
   * Geeft { profiel, nieuw } waarbij nieuw = true als het net uit Voeding is overgenomen.
   */
  function migreerProfiel(settings, voedingRaw) {
    if (geldig(settings?.profiel)) return { profiel: settings.profiel, nieuw: false }
    let persoon = null
    try {
      persoon = JSON.parse(voedingRaw || 'null')?.persoon ?? null
    } catch {
      persoon = null
    }
    return geldig(persoon) ? { profiel: persoon, nieuw: true } : { profiel: null, nieuw: false }
  }

  /** Hartslagzones als tekst ("Z1 ≤125 · Z2 126–156 · …"), of '' als er geen zijn. */
  function zonesTekst(z) {
    if (!z || typeof z !== 'object') return ''
    return ['Z1', 'Z2', 'Z3', 'Z4', 'Z5']
      .filter((k) => Array.isArray(z[k]))
      .map((k, i, a) => (i === 0 ? `${k} ≤${z[k][1]}` : i === a.length - 1 ? `${k} ≥${z[k][0]}` : `${k} ${z[k][0]}–${z[k][1]}`))
      .join(' · ')
  }

  globalThis.TarappProfielen = Object.freeze({ PROFIELEN, LIJST, geldig, migreerProfiel, zonesTekst })
})()
