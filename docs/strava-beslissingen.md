# Strava-koppeling: gemaakte keuzes

Bij `docs/strava-prompt.md`. Nieuwste fase onderaan.

## Fase 1: oefeningenbibliotheek (v55)

- **Twee gewone scripts, zoals `profielen.js`.**
  - `oefeningen/bibliotheek.js` laadt direct (in `index.html` en de service worker), want "vorige keer" en de
    suggesties hebben het meteen nodig. Het is ±10 KB.
  - `oefeningen/strava-codes.js` (±20 KB) wordt nog nergens geladen. Fase 3 laadt het pas in de koppelkiezer.
- **Geen `lib`-veld opgeslagen (afwijking van het plan).** Tarapp leidt de bibliotheekoefening steeds af uit de
  naam (`TarappOefeningen.zoek`). Voordelen:
  - geen nieuw veld in opslag, back-up en sync;
  - een naam die je achteraf aanpast, klopt meteen weer;
  - een eigen oefening wordt vanzelf herkend zodra hij als naam of alias in de bibliotheek komt.

  Nadeel: een alias weghalen uit de bibliotheek ontkoppelt oude logs. Daarom: aliassen alleen toevoegen, niet
  weghalen of verplaatsen.
- **Normaliseren:** kleine letters, geen accenten, apostroffen, leestekens of spaties, en per woord een
  meervoud-s eraf (niet bij -ss, zoals "press"). "Push-ups" = "pushups" = "Push up". De test bewaakt dat geen naam
  of alias bij twee oefeningen hoort.
- **"Vorige keer"** vergelijkt nu `sleutel(naam)`: dezelfde bibliotheekoefening, of anders dezelfde genormaliseerde
  naam. Gevolg: "Squats" en "Back squat" delen hun geschiedenis. Eerder telde alleen precies dezelfde naam
  (behalve hoofdletters).
- **Suggesties via `<datalist>`:** bij "Oefening toevoegen" tijdens een training (was `prompt()`, nu een
  invoerscherm) en in de schema-editor.
  - Eerst je eigen namen uit schema's en logs (ook die niet in de bibliotheek staan), daarna de bibliotheek, elke
    oefening één keer.
  - Vrije tekst blijft kunnen.
  - Kies je een bibliotheekoefening, dan wordt de eenheid overgenomen (Plank, Wall sit, Hangen = seconden). De
    naam blijft zoals je hem typte.
- **De standaardschema's zijn niet aangepast.** Zo verandert er niets voor bestaande installaties (Tara-regressie).
  "Optrekken / lat pulldown" wordt bewust niet herkend. In fase 3 kiest de gebruiker eenmalig welke Strava-oefening
  het is.
- **De inhoud (80 oefeningen)** komt uit de standaardschema's, gangbare gym-oefeningen en knie-, hiel- en
  heupoefeningen die in Strava's lijst staan. healthbridge-data bevatte geen namen van losse oefeningen (alleen
  sessietitels).
- **`strava-codes.js` is gegenereerd** met `node scripts/gen-strava-oefeningen.mjs` (op 8 december 2026: 656 codes,
  34 groepen). Opnieuw draaien als Strava de lijst uitbreidt. De test controleert dat elke code in de bibliotheek
  bestaat.
