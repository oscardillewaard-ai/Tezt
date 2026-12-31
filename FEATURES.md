# FEATURES.md: wat kan Tarapp?

Overzicht van alles wat **Tarapp** (`public/sportagenda/`) kan, met de bestanden waar het zit. Lees dit vóór je een
nieuwe feature bouwt, zodat je hergebruikt wat er al is. **Werk dit bestand bij in elke PR die functionaliteit
toevoegt, wijzigt of verwijdert.** Onderaan staan kort de andere apps in deze repo.

Stand: Tarapp v62 (`APP_VERSION` in `app.js`). Tenzij anders vermeld staat alles in `public/sportagenda/app.js`;
de kopjes tussen haakjes zijn de `// ---------- … ----------`-secties daarin, zodat je ze snel vindt.

## Basis

- **PWA zonder build-stap** (plain HTML/CSS/JS), te installeren op het beginscherm. `index.html`, `manifest.webmanifest`,
  `sw.js` (network-first service worker, precache).
- **Opslag**: `localStorage` sleutel `sportagenda.v1` (Opslag). Blijvende opslag aanvragen (`requestPersistence`).
- **Updates**: komen vanzelf binnen als de app stil is, met eenmalig "Wat is er nieuw?" (Wat is er nieuw: `CHANGELOG`,
  Updates). Bij een release `APP_VERSION`, `CACHE` in `sw.js` en een `CHANGELOG`-regel ophogen.
- **Profielen Oscar / Tara**: één bron in `profielen.js` (welkomsttekst, complimentjes, pijnplekken, hartslagzones).
  Tara-gedrag is het ingebouwde standaardgedrag (Profiel). Profielkaart onder Meer → Profiel.
- **Complimentjes en feestje bij afvinken** (Complimentjes voor Tara, Afvinken: een klein feestje): dagcompliment,
  confetti, leuke feitjes over km/hoogtemeters/kilo's.
- **Thema's**: Klassiek, Bergen, Bos, Trail, Zonnebloem (Thema's, `themes.css`). Optie emoji i.p.v. eigen icoontjes
  (`icons.js`).

## Schermen (tabbar)

| Tab | Wat | Waar |
|---|---|---|
| **Agenda** | Week- en maandweergave; weergaven Klein, Compact, Schermvullend, Doorlopend; swipen tussen weken; dagvenster met gewicht/cyclus | Week, Doorlopende agenda, Weergaven van de agenda, Swipen tussen weken, `renderMonth`, `openDaySheet` |
| **Overzicht** | Gepland vs. gedaan per week (8 weken), minuten per activiteit, totalen, scheenpijntrend | Overzicht, Totalen, `renderShinTrend` |
| **Voeding** (optioneel) | Voedingsdagboek; als hij aanstaat schuift Overzicht naar Meer | `voeding/` (zie onder) |
| **Coach** (alleen met coachkoppeling) | In deze volgorde: Wacht op jou, Vandaag, Briefing, Terugkijken | `coach/` (zie onder) |
| **Schema's** | Eigen gymschema's (templates) maken/bewerken, 📅 plannen in de agenda, lopende blokken | Schema's, `openTemplateSheet` |
| **Meer** | Instellingen en alle subpagina's (`MORE_PAGES`) | Meer, `renderMore` |

Meer-pagina's: Thema, Weergave, Activiteiten (eigen activiteitstypes), Horloge, Je gegevens (back-up), Op je
beginscherm, Herinneringen, Overzicht, Account, Strava, Trainingsplannen, Profiel, Coach, Meldingen, plus de schakelaars
"Gesproken aanwijzingen" en "Voeding tonen".

## Trainingen plannen

- **Activiteitstypes**: Gym, Klimmen, Boulderen, Wandelen, Hardlopen, Fietsen, Zwemmen, Yoga/mobiliteit, Mediteren
  (+ Wedstrijd/Kracht waar nodig) en eigen types (`defaultState`, `renderTypesCard`).
- **Training toevoegen/bewerken** via de + knop: type, titel, datum, tijd, duur, gymschema, notitie, looptraining met
  intervallen (Sheets, `openSessionSheet`). Afvinken, verplaatsen door slepen (Slepen), verwijderen met ongedaan maken
  (`showToast`).
- **Elke week herhalen**, ook voor een vast aantal weken; wijziging toepassen op alleen deze of ook volgende
  (Elke week herhalen, `askSeriesScope`).
- **Trainingsplan "Terug naar 5 km"** (Tara's herstelplan, versie A/B, brugfase) als data in `plan5k.js`; inplannen vanaf
  een gekozen week met ritme, week herhalen of week terug (Terug naar 5 km).
- **Trainingsblok laden (JSON)**: een weekschema met krachtschema's, wedstrijd en looptrainingen in één keer in de agenda;
  vervangen of verwijderen (Trainingsblok laden).
- **Herinneringen** als `.ics` voor de Agenda-app van de iPhone (Herinneringen via de Agenda-app).
- **Pushmeldingen** voor check-in, gewicht en werkdag; de Worker stuurt ze (`meldingen.js`, `proxy/voeding/push.js`).

## Begeleide modi (tijdens het trainen)

Er zijn vier begeleide modi. Een nieuwe modus kan deze bouwstenen hergebruiken: `beep()`,
`speak()` (Web Speech, uit te zetten via `state.settings.voice`), `unlockAudio()`, `keepScreenOn()` (Wake Lock) en
klokken op tijdstempels zodat de stand klopt na schermvergrendeling.

1. **Hardlopen: intervaltimer** (Hardlopen: intervallen). Een looptraining heeft `run: { label, steps: [{ t: 'run'|'walk',
   min }], warmup, cooldown }`; `makeRun()` maakt "n × (lopen / wandelen)". De speler (`startRun`, `renderRunPlayer`,
   `tickRun`, `finishRun`) toont fase (warming-up, lopen, wandelen, cooling-down), voortgangsbalk en resterende tijd,
   piept bij elke wissel en aftellen, spreekt aanwijzingen uit, kan pauzeren en doorgaan, en vraagt daarna de pijnscore.
   Alleen tijd/minuten, geen afstand of tempo (geen GPS).
2. **Gym: actieve training** (Actieve training). Set voor set afvinken met gewicht/herhalingen, "vorige keer",
   supersets, oefeningen verplaatsen, rusttimer na elke set (`renderRestBar`), aftelklok voor oefeningen op tijd met 3 s
   aanloop (`renderHoldBar`, `tickHold`), totale tijd en volume, oefening-detail met spierenkaart en foto's.
3. **Mediteren**: timer met ring, keuze 3–30 min, pauze, gong aan begin en eind (`openMeditation`, `gong`).
4. **Begeleide workout** (v59, `begeleid.js`). Elke training met blokken (fietsen, lopen, Skiberg …): `maakGids()` leest
   de notitie en coach-`details` ("15' inrijden Z2 · 6 × 4' Z3 → Z4 · 1' rustig ertussen · rest uitrijden") en maakt
   stappen warm/work/rest/cool met zone, hartslag (tekst → zones van coachplan/zelf/profiel) en RPE. Het detailvenster
   toont het schema en "Workout starten"; de training krijgt `gids` en loopt in de intervaltimer hierboven
   (`renderGidsPlayer`), met gesproken aanwijzing per stap. Zonder blokken alleen voor coachtrainingen (één blok).

Daarnaast: looptrainingen met intervallen gaan als geplande workout naar het **horloge** (Zepp via Intervals.icu, zie onder).

## Lichaam en pijn

- **Gewicht** per dag met grafiek en historie; **cyclus** (ongesteld) bijhouden met cyclusinfo
  (Lichaam: gewicht en cyclus).
- **Scheenpijnscore** na hardlopen voor Tara (`openShinSheet`) en trend in Overzicht.
- **Pijnvraag met meerdere plekken** (Oscar: knie, hiel links/rechts) plus RPE en mank lopen: `coach/pijn.js`.

## Oefeningen

- **Bibliotheek** van Strava's ~600 oefeningen met Nederlandse zoekwoorden, suggesties tijdens typen, bladeren per
  spiergroep, eigen namen koppelen aan een Strava-oefening (`state.settings.stravaMap`): `oefeningen/bibliotheek.js`,
  `oefeningen/strava-codes.js`.
- **Spierenkaart en voorbeeldfoto's** per oefening: `oefeningen/spieren.js`, `oefeningen/lichaam.js`,
  `oefeningen/fotos.js`, `oefeningen/fotos/`.

## Coachkoppeling (`coach/`, alleen geladen als hij aanstaat)

- Plan van de coach ophalen uit `healthbridge-data`, samenvoegen met de agenda; **nieuw schema wacht op akkoord**, met
  overzicht van wijzigingen en Toepassen (`coach/kern.js`, `coach/ui.js`).
- **Indeling van de tab Coach** (v61, `mountVandaag` en `mountMeer` in `coach/ui.js`):
  1. *Wacht op jou*: check-in of werkdag om meteen in te vullen, daaronder regels voor nieuw schema, open vragen en nieuwe
     berichten. Leeg = het blok is weg. Een bericht openen telt als gelezen.
  2. *Vandaag*: het advies (verkeerslicht) en de trainingen van vandaag, af te vinken zoals in de agenda (`sessionRow` met
     `vast`, dus niet te verslepen); zonder training de eerstvolgende.
  3. *Briefing*: kop, kerngetallen en mini-grafiek; tik voor de hele briefing.
  4. *Terugkijken*: eerdere berichten, eerdere briefings, verbinding; daaronder knoppen naar de instellingen.
- **Emoji van de coach worden iconen** (`coach/iconen.js`): bekende emoji in berichten, briefing en schemanamen worden een
  icoon uit `icons.js`, onbekende vallen weg. Met de optie "emoji i.p.v. icoontjes" blijft alles emoji.
- **Ochtend-check-in** (pijn, stijfheid, rusthartslag, notitie, 48-uurscheck), apart **werkdag**-kaartje na werk,
  **verkeerslicht**, **berichten** met rood stipje, **status na training** en wissel naar fietsen bij pijn (`coach/ui.js`).
- **Dagelijkse briefing** met vragen die je met één tik beantwoordt, in de briefing of los
  via de regel bij Wacht op jou (`coach/briefing.js`, `openVragen`).
- Local-first met verzendwachtrij (`coach/opslag.js`, `coach/sync.js`); server: `proxy/voeding/coach.js`.
  Achtergrond: `docs/coach-*.md`. Tests: `tests/coach/`.

## Koppelingen en gegevens

- **Account**: inloggen met Google, alle gegevens per record synchroniseren tussen apparaten (`account/`,
  `proxy/voeding/account.js`).
- **Strava**: afgeronde gymtraining met sets op Strava zetten, nooit automatisch (`strava/`, `proxy/voeding/strava.js`,
  `docs/strava-*.md`).
- **Horloge (Zepp/Amazfit) via Intervals.icu**: looptrainingen 3 weken vooruit erheen, gelopen trainingen van 2 weken terug
  komen terug en worden afgevinkt; optionele CORS-proxy `proxy/intervals-cors-worker.js` (Horloge: Zepp via Intervals.icu).
- **Back-up**: JSON exporteren/importeren, inclusief Voeding (`exportData`, `renderDataCard`).

## Voeding (`voeding/`, pas geladen als je hem opent)

Dagboek per maaltijd met kcal, eiwit, koolhydraten, vet (en vezel); zoeken, barcode scannen (`voeding/scanner.js`),
etiket scannen met OCR op de telefoon (`voeding/ocr.js`), recent, favorieten, eigen producten, recepten, vaste items, dag
kopiëren, dagdoelen. Productdata: Open Food Facts (online en offline `off-nl.json`), USDA-basis (`basis.js`), NEVO
(`nevo.js`). Sync en Healthbridge via `voeding/sync.js` en `proxy/voeding/worker.js`. Details: README en
`docs/voeding-*.md`. Tests: `tests/voeding/`.

## Andere apps in deze repo

- **Bergtrainer** (`src/`, React + Vite): ultrarace-GPX vs. trainingsheuvel, herhalingen per flank, opbouwschema,
  `.ics`/printexport. Zie README.
- **Parkenjacht** (`public/parken/`): kaart van Nederlandse nationale parken afvinken, met groepssync
  (`proxy/parken-sync-worker.js`).
- **Onverhard / Nopav.es**: verhuisd naar `https://oscardillewaard-ai.github.io/nopaves/`. In `public/onverhard/`
  staat alleen nog een doorverwijzing die de oude service worker en caches opruimt. Zie README.
