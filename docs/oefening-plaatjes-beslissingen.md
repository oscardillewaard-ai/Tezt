# Plaatjes bij oefeningen: gemaakte keuzes

Bij `docs/oefening-plaatjes-prompt.md`.

- **Foto's free-exercise-db: akkoord Oscar (8 december 2026), optie A.** Tarapp is privé (Oscar en Tara, achter de
  Google-login). De dataset noemt zichzelf publiek domein (Unlicense), maar zegt niet waar de foto's oorspronkelijk
  vandaan komen.

## Fase 1: spieren per oefening
- **21 eigen spier-ids** met een Nederlandse naam en zijde (voor, achter of beide), in `oefeningen/spieren.js`.
- **Dekking: 100%** (652 oefeningen). Herkomst: 80 met de hand (de veelgebruikte), 45 per code, 69 via
  free-exercise-db op naam, 139 op trefwoord en 319 op spiergroep. Verantwoording per oefening:
  `docs/oefening-spieren-rapport.md`.
- De "op spiergroep"-oefeningen zijn het grofst (bijv. alle mobiliteit → heup/onderrug). Verbeteren kan door de
  oefening in `EIGEN` of `CODE` van `scripts/gen-oefening-spieren.mjs` te zetten en het script opnieuw te draaien.

## Fase 2: spierenkaart en detailscherm
- **Tekening uit Rekapp** (op verzoek van Oscar: "die spierplaatjes kunnen mooier, misschien die van Rekapp"). De
  eerste versie was een eigen tekening van ellipsen; nu komt de figuur uit `img/body.svg` van Rekapp (Oscars eigen
  stretch-app, commit 850a8aa; kopie in `scripts/bron/rekapp-body.svg`).
  - `node scripts/gen-lichaam.mjs` maakt er `oefeningen/lichaam.js` van. `REGIO` in het script koppelt Rekapp's 25
    regio's aan Tarapp's 21 spieren.
  - Rekapp heeft geen aparte biceps, zijkant schouder of trapezius. De biceps zijn de bovenarmvormen uit
    `schouder_voor`; zijkant schouder licht op met beide schouderkoppen; trapezius met nek en borstwervels.
    Enkel, voetzool en heupbuigers horen bij geen Tarapp-spier en blijven grijs.
  - Kleuren uit Tarapp's CSS (Rekapp's donkere vulling valt weg): primair `--accent`, secundair een mengsel van accent
    en kaartkleur, de rest grijs. Werkt in het donkere thema.
- **Detailscherm** met naam, "ook bekend als", spiergroep, eenheid, foto's, spierenkaart, legenda ("Vooral: … ·
  Ook: …") en "vorige keer".
  - In de training: tik op de naam van de oefening (met een ⓘ ernaast).
  - In de schema-editor: "ⓘ spieren" onder de oefening. Dit opent binnen het formulier, want een nieuw venster zou
    het formulier sluiten.
  - In de bladerlijst: lang indrukken (of rechts klikken), met "Kies deze oefening". Gewoon tikken kiest meteen,
    zoals eerst.
- **Geen klein kaartje in de bladerlijst:** 652 SVG's tekenen bij het openen maakt de lijst trager, en de chips
  zijn te klein voor een leesbare kaart. Niet gemeten; bewust overgeslagen.

## Fase 3: voorbeeldfoto's (optie A)
- `scripts/gen-oefening-fotos.mjs` haalt per gekoppelde oefening de begin- en eindfoto op, 480 px breed, webp
  kwaliteit 70. `oefeningen/fotos.js` zegt welke codes een foto hebben.
- **Dekking: 142 van de 652 oefeningen** (284 foto's, ±4,4 MB in de repo). Bij Burpee, Jumping jacks en Kettlebell
  halo heeft free-exercise-db geen foto (404).
- **Niet in de precache.** De service worker bewaart een foto pas als je hem een keer hebt geopend. Zonder foto
  toont het detailscherm alleen de spierenkaart, zonder lege plek.
