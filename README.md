# Bergtrainer

Upload de GPX van een ultrarace en de GPX van je lokale trainingsberg (bijv. je
skiberg), en Bergtrainer rekent uit hoeveel keer je die berg op moet om
dezelfde hoeveelheid hoogtemeters te trainen. Daarnaast genereert het een
wekelijks opbouwschema (met piek en taper) richting je wedstrijddatum.

Er zijn twee manieren om de wedstrijd te kiezen:

- **Eigen GPX**: upload de GPX-track van de wedstrijd waar je je op
  voorbereidt.
- **Voorbeeldwedstrijd**: drie **generieke** profielen (indicatief, geen
  echte race-GPX) voor als je nog geen GPX hebt: **Ardennen/Voerstreek**
  (het Belgische heuvelterrein waar veel trailraces op draaien),
  **Middelgebergte** en **Alpien** — elk met een realistische spreiding van
  zachte tot steile klimmen passend bij dat type terrein.

Er zijn ook twee manieren om de trainingsberg te kiezen:

- **Vaste heuvel (met flanken)**: een heuvel met meerdere flanken die alleen
  op de top samenkomen (een "pendelheuvel" — top → voet → top, geen ronde).
  Ingebouwd staat de **Lührs Heuvel** (Hoge Bergse Bos, GPS-gemeten) met de
  vier flanken uit het heuvelschema: de lange flank (NW, 7,7%), de
  middelsteile flank (ZO, 16%), de steile flank (O, 21%) en de in/uit-flank
  (ZZW, ~10%).
- **Eigen GPX**: upload de GPX van één beklimming/ronde van een andere berg.

## Hoe het werkt

1. **Ultrarace**: kies een voorbeeldwedstrijd of upload een GPX-track. De app
   berekent afstand, totale hoogtewinst (D+) en splitst het profiel op in
   losse klimmen én afdalingen (elk met hun eigen lengte en helling).
2. **Trainingsberg**: kies de vaste heuvel of upload je eigen GPX.
3. Bij een vaste heuvel matcht de app elke klim én afdaling uit de wedstrijd
   op de flank met de dichtstbijzijnde helling — een pendel ga je op én af
   over dezelfde flank, dus een steile wedstrijdafdaling stuurt evenveel
   herhalingen naar de steile flank als een steile wedstrijdklim. Bij een
   eigen GPX (één beklimming) wordt simpelweg uitgerekend hoeveel
   herhalingen nodig zijn.
4. De app rekent uit hoeveel herhalingen nodig zijn om een gekozen percentage
   van de hoogtemeters van de wedstrijd te evenaren, inclusief tijdsduur en
   (bij een vaste heuvel) de verdeling rennende versus stijl lopende afdaling.
5. Vul optioneel een wedstrijddatum in voor een wekelijks schema dat opbouwt
   naar een piek (~110% van de wedstrijd-D+) en afbouwt in de laatste
   week(en) voor de wedstrijd, met dezelfde flankverdeling per week.
6. Exporteer het schema als agenda-bestand (.ics, één sessie per geplande
   trainingsdag) of print het als afvinkbare A4-checklist.

Rechtsboven kun je schakelen tussen **Eenvoudig** (standaard) en
**Uitgebreid** — uitgebreid toont extra knoppen zoals startpercentage en
trainingen per week — en tussen **licht en donker thema**.

Alles draait client-side; er wordt niets naar een server verstuurd. Opgeslagen
routes staan lokaal in de browser (`localStorage`).

## Installeren als app (Android/iOS/desktop)

Bergtrainer is een PWA (progressive web app): open de gehoste site in Chrome
op Android en kies "App installeren" / "Toevoegen aan startscherm" (Safari op
iOS: deel-icoon → "Zet op beginscherm"). De app werkt dan met een eigen icoon
vanaf het startscherm, in een eigen venster zonder browserbalk, en blijft de
laatst geladen versie tonen als je offline bent.

## Ontwikkelen

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

De PWA-service-worker wordt alleen in de productiebuild gegenereerd; test hem
lokaal met `npm run build && npx vite preview`.

## Tarapp (losse app)

In `public/sportagenda/` staat Tarapp, een tweede, losstaande PWA zonder
build-stap (plain HTML/CSS/JS): een sportagenda om trainingen te plannen
(gym, klimmen, boulderen, wandelen, … en eigen activiteiten), af te vinken,
week- en maandoverzichten te bekijken en gymtrainingen per set te loggen
(supersets, rusttimer, aftelklok voor oefeningen op tijd). Bij hardlopen
houdt hij een scheenpijnscore bij, en looptrainingen kunnen intervallen hebben
met een intervaltimer (piepjes en gesproken aanwijzingen). Het herstelplan
"Terug naar 5 km" staat als data in `public/sportagenda/plan5k.js` en kan vanaf
een gekozen planweek in de agenda worden gezet. Gegevens staan in `localStorage` (sleutel
`sportagenda.v1`); via "Meer" kun je een JSON-back-up exporteren/importeren.

Na deploy staat hij op `https://<user>.github.io/Tezt/sportagenda/`. Open dat
in Safari op de iPhone → deel-icoon → "Zet op beginscherm". De map en de
opslagsleutel heten nog `sportagenda`, zodat bestaande installaties en
gegevens blijven werken. Bij een release `APP_VERSION` in `app.js` en `CACHE`
in `sw.js` ophogen en bovenaan `CHANGELOG` in `app.js` een regel toevoegen;
geïnstalleerde apps halen de update dan zelf op en tonen eenmalig wat er nieuw is.

Horloge (Zepp/Amazfit): Tarapp koppelt via de API van Intervals.icu (Zepp OS 5
koppelt zelf met Intervals.icu). De gebruiker plakt een persoonlijke API-sleutel
onder Meer; die blijft alleen in de browser (`localStorage`, buiten de back-up).
Looptrainingen met intervallen voor de komende 3 weken gaan als geplande
trainingen naar Intervals.icu, gelopen trainingen van de afgelopen 2 weken
komen terug en worden afgevinkt. Staat intervals.icu geen browserverbindingen
toe (CORS), dan kan `proxy/intervals-cors-worker.js` als Cloudflare Worker
worden neergezet en als tussenstation worden ingevuld.

Begeleide workout: `public/sportagenda/begeleid.js` leest de tekst van een training (notitie en coach-details, bijv.
"15' inrijden Z2 · 6 × 4' Z3 → Z4 · 1' rustig ertussen · rest uitrijden") en maakt er stappen van met zone en hartslag.
Het detailvenster toont dan "Workout starten"; de training loopt in dezelfde timer als de intervaltraining (piepjes,
stem, pauze, volgende), met `gids` op de training en `runLog` als klok. Zonder blokken alleen voor coachtrainingen
(één doorlopend blok). Tests: `npm run test:begeleid`.

Oefeningenbibliotheek: `public/sportagenda/oefeningen/bibliotheek.js` bevat alleen Strava's oefeningen (id =
Strava-code, Strava's naam, met Nederlandse zoekwoorden). Het geeft suggesties bij het toevoegen van oefeningen en laat
"vorige keer" dezelfde oefening onder een andere naam herkennen. Eigen namen koppel je in de schema-editor
(`state.settings.stravaMap`). De Strava-codes in `oefeningen/strava-codes.js` maak je opnieuw met
`node scripts/gen-strava-oefeningen.mjs`. Plan voor de Strava-koppeling: `docs/strava-prompt.md`.

Strava: een afgeronde gymtraining met sets op Strava zetten. De Worker (`proxy/voeding/strava.js`) doet OAuth,
tokens (versleuteld in KV), de upload en de webhook; de app (`public/sportagenda/strava/`) maakt het bestand
(`kern.js`) en toont Meer → Strava en "Zet op Strava" (`ui.js`). Tarapp post nooit vanzelf. Wat Oscar moet doen:
`docs/strava-stappen-voor-oscar.md`; keuzes: `docs/strava-beslissingen.md`.

Spieren en plaatjes: `oefeningen/spieren.js` (spieren per oefening, `node scripts/gen-oefening-spieren.mjs`),
`oefeningen/lichaam.js` (eigen SVG-spierenkaart) en voorbeeldfoto's in `oefeningen/fotos/`
(`node scripts/gen-oefening-fotos.mjs`, bron in `fotos/BRON.md`; niet in de precache). Keuzes:
`docs/oefening-plaatjes-beslissingen.md`.

Iconen opnieuw genereren: `node scripts/gen-sportagenda-icons.mjs`.

### Voeding (in Tarapp)

Een voedingsdagboek in MyFitnessPal-stijl met alleen kcal, eiwit, koolhydraten en vet: per maaltijd, met zoeken,
barcode scannen, recent, favorieten, eigen producten, recepten, vaste items, dag kopiëren en dagdoelen. Het staat als
tab **Voeding** onderin (Overzicht staat dan onder Meer); met **Meer → Voeding tonen** uit is alles zoals vroeger.

- Code in `public/sportagenda/voeding/`, pas geladen als je Voeding opent (dynamic `import()`); de scanner en zijn
  `.wasm` pas bij scannen. In `app.js` staat alleen de ingang, de schakelaar, de back-up en de changelog.
- Opslag: IndexedDB `tarapp-voeding` (schemaversie met migratiecode in `opslag.js`) en `localStorage` alleen onder
  `voeding.*`. Voeding gaat als blok `voeding` mee in de gewone back-up.
- Productdata: merkproducten en barcodes via Open Food Facts (ODbL), altijd via de Worker; ~220 basisproducten uit
  USDA FoodData Central (publiek domein, met FDC-id) in `voeding/basis.js`, gemaakt met `scripts/gen-voeding-basis.mjs`.
  Plus ruim 62.000 Nederlandse merkproducten uit Open Food Facts in `voeding/off-nl.json` (ODbL, zie
  `voeding/OFF-NL-LICENTIE.md`), gemaakt met `scripts/gen-voeding-off-nl.mjs`; zoeken en scannen werkt daardoor
  ook offline. Optioneel de Nederlandse NEVO-tabel (RIVM) in `voeding/nevo.js`, ongewijzigd en met bron en versie, gemaakt met
  `scripts/gen-voeding-nevo.mjs` uit het NEVO-databestand (zie de voorwaarden in `docs/voeding-beslissingen.md`).
- Scannen: de Barcode Detection API van de browser, op iOS de meegeleverde polyfill (`voeding/vendor/`, zelf gehost).
- Sync en Healthbridge: via de Cloudflare Worker `proxy/voeding/worker.js` (automatisch neergezet door
  `.github/workflows/voeding-worker.yml`). Oscars dagboek gaat met een apart lees-token naar de HealthBridge-app, die het
  in de privé-repo `healthbridge-data` zet voor de coach. "Koppel met Healthbridge" doet dat met één tik.
- Tests: `npm run test:voeding`. Keuzes: `docs/voeding-beslissingen.md`; eenmalige stappen:
  `docs/voeding-stappen-voor-oscar.md`.

## Parkenjacht (losse app)

In `public/parken/` staat Parkenjacht, een derde losstaande PWA zonder
build-stap: een interactieve kaart van de Nederlandse nationale parken om af
te vinken welke je al bezocht hebt, met datum en notitie per bezoek. De
parkenlijst staat in `public/parken/parks.js` (21 parken per januari 2026
plus Rijker de Hollandse Duinen, aangewezen in april 2026). Een nieuw park
krijgt een nieuwe `id`; bestaande id's nooit hergebruiken, want die zitten in
opgeslagen voortgang en deellinks.

Na deploy staat hij op `https://<user>.github.io/Tezt/parken/`. Dezelfde
afspraken als bij Tarapp: geen trek-omlaag-om-te-verversen, blijvende opslag
aanvragen (`navigator.storage.persist`), network-first service worker, updates
komen vanzelf binnen (niet terwijl er een venster openstaat) en tonen eenmalig
"Wat is er nieuw?". Gegevens staan in `localStorage` (sleutel `parken.v1`);
onder ⚙️ staan back-up exporteren/importeren en "Nu bijwerken".

Samen synchroniseren: via een eigen Cloudflare Worker
(`proxy/parken-sync-worker.js`, gratis, met een KV-opslag; stappen staan
bovenin dat bestand). Onder ⚙️ start je een groep; de app maakt een lange,
willekeurige groepscode en een koppel-link voor de andere telefoon(s).
Gekoppelde telefoons sturen elke wijziging direct en halen elke 10 seconden
(zolang de app open is, en bij terugkomen of weer online) de stand op. Per park
wint de jongste wijziging, ook bij uitvinken (`tomb` in de opslag). Het adres
van de worker kan vast in `DEFAULT_SYNC_URL` in `app.js`; de koppeling zelf
staat onder sleutel `parken.sync`, buiten de back-up.

Zonder sync kan het ook eenmalig: "Deel voortgang" maakt een link met de
voortgang in het `#`-deel (gaat niet naar een server); wie hem opent, voegt hem
samen met de eigen voortgang.

De kaart gebruikt Leaflet (meegeleverd in `public/parken/vendor/`, BSD-2) met
tegels van OpenStreetMap; die laadt de browser zelf en worden niet in de
service worker opgeslagen. Bij een release `APP_VERSION` in `app.js` en
`CACHE` in `sw.js` ophogen en bovenaan `CHANGELOG` een regel toevoegen.
Iconen: `node scripts/gen-parken-icons.mjs`.

## Onverhard (losse app)

In `public/onverhard/` staat Onverhard, een vierde losstaande PWA zonder
build-stap: plan trailrunroutes over zo veel mogelijk onverharde, smalle
paadjes en laat de ondergrond controleren met de officiële kaart (BGT) en de
luchtfoto van PDOK. Zoek of tik punten (start, tussenpunten, eind), of kies
"Rondje" met een lengte of via een keerpunt (heen en terug via verschillende
paden). Je krijgt routes A, B, … om te vergelijken en naast elkaar op de kaart
te zetten, met per route km en % per ondergrond, de langste onverharde
stukken, twijfelstukken met luchtfoto en een GPX-download. Het strand wordt
standaard overgeslagen; er is een licht en een donker thema.

Het is de browserversie van de Python-tool in `tools/onverhard/`; daar staat
de uitleg van de methode, de keuzes en de beperkingen (README, sectie
Webversie). Alles draait in de browser: routes van de publieke BRouter-server,
de officiële kaart als vectortegels, zoeken en luchtfoto's van PDOK. Er is
geen eigen server en er zijn geen sleutels nodig.

- `kern.js`: rekenkern zonder netwerk (vertaling van `onverhard.py`, plus de
  tegellezer, strandherkenning, doodlopende stukken en het trailprofiel);
  getest met `node --test tools/onverhard/test_web_kern.mjs`.
- `bronnen.js`: BRouter, PDOK en de planner (route, rondje, lus via keerpunt).
- `app.js`: de interface.

Na deploy staat hij op `https://<user>.github.io/Tezt/onverhard/`. Afspraken
zoals bij de andere losse apps: geen trek-omlaag-om-te-verversen en een
network-first service worker (`CACHE` in `sw.js` ophogen bij een release).
Een "Wat is er nieuw?"-melding en blijvende opslag zijn er nog niet; er valt
weinig te verliezen, want alleen de laatste punten en instellingen staan in
`localStorage` (sleutels `onverhard.v1` en `onverhard.thema`). Een route delen
gaat met "Kopieer link" (punten en instellingen in het `#`-deel van de link).

De kaart gebruikt Leaflet (meegeleverd in `public/onverhard/vendor/`, BSD-2)
met tegels van OpenStreetMap (in het donkere thema omgekeerd) en de
PDOK-luchtfoto. Iconen: `node scripts/gen-onverhard-icons.mjs`.
