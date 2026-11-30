# Voeding: beslissingen

Keuzes die niet (helemaal) in `docs/voeding-prompt.md` stonden, met de reden. Steeds de simpelste redelijke optie.

## Navigatie en opbouw

1. **Voeding is een tab onderin, op de plek van Overzicht; Overzicht staat nu onder Meer.** Dit wijkt af van de
   opdracht ("tabs blijven hetzelfde"): Oscar vroeg er tijdens de bouw zelf om. Staat "Voeding tonen" (Meer) uit, dan
   is de tabbalk precies als vroeger (Agenda, Overzicht, Schema's, Meer) en wordt er niets van Voeding geladen.
2. **"Voeding tonen" staat standaard aan.** De schakelaar staat in `localStorage` onder `voeding.tonen`, zodat
   `app.js` hem kan lezen zonder de module te laden. Gegevens blijven bewaard als hij uit staat.
3. **Wie gebruikt deze telefoon?** wordt gevraagd bij de eerste keer openen (Oscar of Tara). "Doorsturen naar
   Healthbridge" volgt die keuze (Oscar aan, Tara uit) totdat je hem zelf omzet.
4. **"Alles wissen" in Tarapp (Meer, Je gegevens) wist Voeding niet.** Die bestaande functie is ongewijzigd gebleven
   (de tekst noemt alleen trainingen, schema's en activiteiten). Voeding heeft een eigen knop "Voedingsgegevens wissen".
   Die wist alleen deze telefoon, niet de kopie in de Worker.
5. **De service worker bewaart Voeding pas als je Voeding opent** (bericht `voeding-precache`), niet bij elke
   installatie. Zo laadt Tarapp niet ~1 MB scanner-wasm voor wie Voeding nooit gebruikt. `CACHE` is opgehoogd naar v37.

## Worker en sync

6. **Een nieuwe Worker (`tarapp-voeding`) naast de Parkenjacht-Worker, niet een uitbreiding ervan.** De
   Parkenjacht-Worker wordt met de hand via het Cloudflare-dashboard neergezet; uitbreiden zou betekenen dat Oscar
   code moet plakken en dat een fout Parkenjacht kan raken. De nieuwe Worker wordt automatisch neergezet door
   `.github/workflows/voeding-worker.yml` (wrangler), die ook zelf de KV-opslag aanmaakt. Oscar zet alleen één keer een
   Cloudflare-token als repo-secret.
7. **Adres `https://tarapp-voeding.oscar-dillewaard.workers.dev`** (aanname): de workers.dev-subdomein
   `oscar-dillewaard` komt uit het adres van de Parkenjacht-Worker. Het adres staat op twee plekken:
   `WORKER_URL` in `public/sportagenda/voeding/sync.js` en `Tarapp.HOST` in Healthbridge (`core/.../Tarapp.kt`).
   Geeft de deploy een ander adres, pas dan die twee aan (de workflow waarschuwt).
8. **Opslag per maand** (`days:<dagboek>:<YYYY-MM>`), zodat één KV-waarde niet eindeloos groeit. De app haalt bij elke
   sync deze en vorige maand op; oudere maanden gaan alleen mee als er iets in verandert.
9. **Tokens:** Tarapp maakt met `crypto.getRandomValues` een dagboek-id en schrijf-token (bewaard onder `voeding.sync`,
   buiten de back-up, net als `parken.sync`). Het lees-token voor Healthbridge wordt bij "Koppel met Healthbridge"
   gemaakt en **niet** in Tarapp bewaard; opnieuw koppelen maakt het vorige lees-token ongeldig. De Worker bewaart
   alleen SHA-256-hashes.
10. **Export alleen als "Doorsturen" aan staat.** Tara's dagboek wordt wel gesynchroniseerd, maar de Worker weigert de
    export (403) zolang doorsturen uit staat. Dubbele borging naast de instelling in de app.
11. **Een tweede apparaat van dezelfde persoon** koppel je met "Nog een apparaat" (link met `#voeding=…`), zoals de
    koppel-link van Parkenjacht. Daar is de merge-test voor (twee apparaten tegelijk, verwijderen na bewerken).
12. **Alleen het dagboek wordt gesynchroniseerd.** Eigen producten, recepten, doelen, favorieten en vaste items staan
    alleen op de telefoon en in de back-up. Een dagboekregel bevat zelf naam en waarden per 100 g, dus hij blijft
    kloppen op een ander apparaat.
13. **Bij gelijke `updatedAt` wint verwijderen**, en anders een vaste volgorde, zodat elk apparaat hetzelfde kiest.
14. **Export: elke dag van de periode staat erin, ook als hij leeg is** (lege lijst), zodat Healthbridge "leeg" van
    "onbekend" kan onderscheiden. Maximaal 31 dagen per verzoek; Healthbridge vraagt een backfill in stukken op.

## Productdata

15. **Basisproducten: USDA FoodData Central, dataset SR Legacy (2018), 221 producten** met Nederlandse naam, FDC-id en
    de exacte USDA-omschrijving. Gegenereerd door `scripts/gen-voeding-basis.mjs` uit de officiële CSV-download
    (reproduceerbaar). SR Legacy omdat die veel meer gewone producten dekt dan "Foundation Foods". Dranken staan per
    100 ml ≈ 100 g.
16. **`source: "usda"` voor USDA-basisproducten, `"nevo"` voor NEVO.** Het exportformaat noemde `off|nevo|eigen|recept`;
    `usda` is erbij gekomen zodat een USDA-product niet als NEVO wordt aangemerkt. Healthbridge neemt de Tarapp-bron
    niet over in de dagbestanden (daar is `source` altijd `"tarapp"`), dus de coach merkt hier niets van.
17. **Vijf bewuste uitzonderingen op de 4/4/9-test**: bier en wijn (alcohol, 7 kcal/g), cacaopoeder en citroen (veel
    vezels/zuren). Ze staan met reden in `tests/voeding/basis.test.mjs`.
18. **Open Food Facts via de Worker, alleen voor geregistreerde dagboeken** (schrijf-token), zodat niet iedereen de
    proxy kan gebruiken. User-Agent `Tarapp/<versie> (https://github.com/oscardillewaard-ai/Tezt)`: de publieke
    repo-pagina als contact, bewust geen persoonlijk e-mailadres. Cache: gevonden 7 dagen, niet gevonden 1 dag. Limiet
    90 product- en 8 zoekverzoeken per minuut (OFF vraagt max. 100 en 10).
19. **Zoeken in Open Food Facts op naam is een extraatje** (knop onder de zoekresultaten). Tijdens de bouw gaf de
    zoek-API van OFF "temporarily unavailable"; zoeken werkt dus vooral lokaal (basisproducten, eigen producten,
    recepten en eerder gescande producten), en een mislukte OFF-zoekopdracht geeft een nette melding.
20. **Gescande OFF-producten worden lokaal bewaard**, zodat dezelfde barcode daarna offline en zonder verzoek werkt.
    Een eigen product met dezelfde barcode gaat voor.
21. **Testvoorbeelden van OFF** zijn echte antwoorden (Nutella, Coca-Cola, Heinz, onbekend). Het voorbeeld "zonder kcal
    en vet" is afgeleid van het echte Heinz-antwoord (velden weggehaald, staat erin vermeld), omdat er bij het ophalen
    geen echt product zonder die velden te vinden was (zoek-API onbereikbaar).
22. **UPC-E** wordt uitgeklapt naar UPC-A als de scanner dat formaat meldt.
23. **Tijdstip:** een regel voor vandaag krijgt de huidige tijd (Europe/Amsterdam); een regel voor een andere dag een
    vaste tijd per maaltijd (08:00, 12:30, 18:30, snack 15:30).

## NEVO (RIVM)

31. **NEVO komt erin, op verzoek van Oscar** (de opdracht sloot het eerst uit). De voorwaarden zijn gelezen
    (pdf "Voorwaarden voor gebruik NEVO-online versie 2025/9.0" en de pagina Copyright en disclaimer):
    - gratis; er mogen geen kosten voor worden gerekend (de app is gratis);
    - "alleen toegestaan in ongewijzigde vorm en met vermelding van bron en versienummer", referentie
      **"NEVO-online versie 2025/9.0, RIVM, Bilthoven"**;
    - aanvullen mag als het direct duidelijk is dat het geen NEVO is; wijzigen niet;
    - bij een nieuwe versie de oude vervangen;
    - publiceren of herverspreiden (publieke repo, publieke app) wordt niet genoemd: niet verboden en niet expliciet
      toegestaan. Oscar heeft gekozen het te doen zonder RIVM eerst te mailen.
32. **Zo houden we ons eraan:** `scripts/gen-voeding-nevo.mjs` neemt naam en waarden ongewijzigd over (geen afronding;
    alleen een komma wordt een punt) en selecteert alleen de kolommen kcal, eiwit, koolhydraten en vet. De bron en de
    versie staan in `nevo.js`, onder elk NEVO-product in de app en onderaan Voeding ("Gebaseerd op gegevens van
    NEVO-online versie …, RIVM, Bilthoven en andere gegevens"). De USDA-producten blijven als aanvulling en heten in de app
    "Basisproduct (USDA, aanvulling op NEVO)". In zoekresultaten komt NEVO vóór USDA.
33. **Het akkoord op de voorwaarden is niet automatisch gegeven.** Het downloadformulier namens Oscar versturen werd
    door de beveiliging van de sessie geweigerd (een juridisch akkoord). Oscar downloadt het bestand dus zelf, één
    keer (zie de stappen). Dat heeft hij gedaan: `nevo.js` bevat alle 2328 producten van NEVO-online 2025/9.0. Een
    aparte controle (Python-csv tegen `nevo.js`) gaf 0 verschillen in naam, kcal, eiwit, koolhydraten en vet, ook spaties
    in namen gaan letterlijk mee. Het ruwe NEVO-bestand zelf staat niet in de repo, alleen deze vier kolommen.

## Healthbridge

24. **Naam met merk:** bij Tarapp-items wordt het merk tussen haakjes achter de naam gezet (`"Nutella (Ferrero)"`),
    zodat de coach het product herkent zonder een nieuw veld.
25. **Bron "Tarapp" negeert voeding uit Health Connect volledig**; "beide" telt ze op (met waarschuwing).
26. **Tarapp niet bereikbaar:** de voeding van die dagen wordt uit het bestaande dagbestand in de repo overgenomen
    (ook `sources.nutrition`), net als `daily.csv` en `nutrients.csv`. Bestaat het bestand nog niet, dan blijft de
    nieuw berekende voeding (bij alleen Tarapp: `null`).
27. **Handmatig invullen** bij Healthbridge, Instellingen accepteert alleen precies de Worker-host (https, geen pad).

## Tijdens de bouw

28. **Netwerk:** voor het maken van de basislijst en de OFF-testvoorbeelden zijn `fdc.nal.usda.gov` en
    `world.openfoodfacts.org` toegevoegd aan de cloud-omgeving "Tezt" (met akkoord). De app zelf heeft dat niet nodig.
29. **De Android-laag van Healthbridge is hier niet gecompileerd** (Google Maven is in deze omgeving geblokkeerd).
    De core-tests draaiden lokaal; compileren, Lint en de app-tests doet de CI van `healthbridge-data` bij de push.
30. **Tests in Tarapp** draaien met `node --test` (`npm run test:voeding`), zonder nieuwe dependencies, en in de nieuwe
    workflow `voeding-worker.yml`. De bestaande Pages-workflow is niet aangepast.

## Etiket scannen en FatSecret

34. **Etiket scannen gebeurt op de telefoon zelf** met Tesseract.js (OCR in WebAssembly, Nederlandse taaldata),
    zelf gehost in `voeding/vendor/tesseract/` en pas geladen bij de eerste scan (±6 MB). Geen externe dienst,
    geen API-sleutel, geen kosten, en de foto verlaat de telefoon niet. Een AI-dienst (bijv. via de Worker) zou
    slimmer zijn bij rare etiketten, maar kost een sleutel en geld en stuurt de foto weg; dat kan later nog.
35. **De parser (`parseEtiket` in `kern.js`) vangt bekende OCR-fouten op**: "g" gelezen als "9" ("13 g" → "139"),
    weggevallen komma's ("7,0 g" → "709"), "O" voor "0" en "m!" voor "ml". Bij twijfel kiest hij de lezing die het
    best past bij de kcal op het etiket (4/4/9) en bij de afrondregels op etiketten. Getest met echte
    OCR-uitvoer van drie testetiketten (scherp, wazige foto, drank). Wat niet gevonden wordt blijft leeg; de
    gebruiker kijkt de groen omrande waarden na voor het opslaan.
36. **FatSecret niet ingebouwd.** De voorwaarden en prijzen op platform.fatsecret.com (gelezen op 27-11-2026):
    de gratis versies (Basic, en Premier Free voor start-ups, non-profits en studenten) hebben **alleen de
    Amerikaanse dataset**; Nederland (regio NL, taal nl) zit alleen in **Premier**, met een prijs op aanvraag per
    land. Verder moet gegevens zonder het label "storable indefinitely" **binnen 24 uur** worden verwijderd of
    opnieuw opgehaald (Terms of Use 1.5); langer bewaren is een Premier-functie ("Custom Caching and Data
    Storage Permissions"). Een dagboek en Healthbridge bewaren producten juist voor altijd. Bronvermelding is
    verplicht overal waar de gegevens te zien zijn.

## Open Food Facts in de app (route B)

37. **De Nederlandse producten uit Open Food Facts zitten als lijst in de app** (`voeding/off-nl.json`):
    62.245 producten (export van 23-11-2026) met naam en kcal, eiwit, koolhydraten en vet, 4,8 MB en 1,7 MB
    gecomprimeerd over het netwerk. Pas geladen bij de eerste zoekopdracht of scan; daarna zoeken (±70 ms) en
    barcodes opzoeken zonder internet. Gemeten: 116.660 producten met Nederland als land, waarvan 63.031 met de
    vier waarden; weggelaten zijn ook foute barcodes en onmogelijke waarden.
38. **Licentie:** afgeleide database onder de ODbL (`voeding/OFF-NL-LICENTIE.md`), met bronvermelding in de app.
39. **Live meezoeken blijft** (route A), maar alleen als de lijst minder dan 5 treffers geeft, en via de Worker
    (gecachet, alleen Nederland). Barcodes: eigen product → lijst → Worker.
40. **Verversen: elke maand een pull request** (`.github/workflows/voeding-off-nl.yml`, de 2e van de maand, of met
    de hand via Actions → voeding-off-nl → Run workflow). De Action haalt de export, draait de tests en opent of
    werkt bij de PR `voeding-off-nl-update` bij; mergen zet de lijst online. Eerder geprobeerd en tegengehouden:
    rechtstreeks naar de live branch pushen.
    Oorspronkelijke notitie: **Verversen gaat (nog) niet automatisch.** Een maandelijkse GitHub Action die de lijst rechtstreeks op de
    hoofdbranch zet en de site opnieuw neerzet, werd in deze sessie tegengehouden (automatisch pushen naar de
    live branch zonder controle). Verversen kan met de hand:
    `curl -sL https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz | node scripts/gen-voeding-off-nl.mjs -`
    (of in GitHub Actions zonder `-`, daar werkt de download direct). Alternatief voor later: een maandelijkse
    Action die een pull request opent, die Oscar met één tik merget.

## Account (inloggen met Google)

41. **Inloggen met Google via Google Identity Services**, gecontroleerd in de Worker
    (`proxy/voeding/account.js`): handtekening (RS256, openbare sleutels van Google), `aud`, `iss`, `exp`
    en een bevestigd e-mailadres. Geen wachtwoorden; daarna een eigen sessiecode van 256 bit, in KV alleen
    als SHA-256-hash, 180 dagen geldig.
42. **Privé: alleen na goedkeuring.** De beheerder (`ADMIN_EMAILS`, een Worker-secret) mag altijd in.
    Iedereen anders wordt bij de eerste poging een aanvraag die de beheerder in de app goed- of afkeurt.
    Intrekken stopt ook lopende sessies (bij elk verzoek wordt de toegang opnieuw gecontroleerd).
    Maximaal 25 openstaande aanvragen, zodat niemand de lijst kan volspammen. De site zelf (GitHub
    Pages) blijft openbaar; zonder goedkeuring zie je alleen een lege app zonder gegevens van anderen.
43. **Versleuteld op de server** (keuze A): per account AES-256-GCM met de Worker-secret `DATA_KEY`,
    nieuwe IV per opslag, account-id als extra controle. De workflow maakt `DATA_KEY` één keer aan en
    raakt hem daarna nooit meer aan (ook niet als het opvragen mislukt).
44. **Synchroniseren per record, nieuwste wint** (`public/sportagenda/account/kern.js`): trainingen,
    schema's, activiteiten, series, plannen, blokken, gewicht per dag, instellingen, eigen producten en
    recepten, Voeding-instellingen en de dagboek-koppeling. Het Voeding-dagboek zelf liep al via de
    Worker; een nieuw apparaat neemt de dagboek-koppeling over en stuurt zijn eigen regels erheen. Niet
    mee: de Zepp-sleutel en per-apparaat-dingen (laatst geziene versie, herinneringen).
45. **Overzetten bij de eerste keer inloggen**: altijd eerst een back-up van het apparaat (te downloaden
    bij Meer → Account). Account leeg → alles erin. Apparaat leeg → alles eruit. Allebei gevuld → kiezen:
    **Samenvoegen** (bij hetzelfde item wint het account) of **Account gebruiken**. Pas ingelogd na die
    keuze: sluit je het venster, dan verandert er niets.
46. **Bekende beperkingen**: "nieuwste wint" kijkt naar de klok van het apparaat; staat die flink
    verkeerd, dan kan een oudere wijziging winnen. Twee apparaten die tegelijk hetzelfde item aanpassen:
    de laatste wint (geen samenvoegen binnen één training). Het Voeding-dagboek haalt op een nieuw
    apparaat deze en vorige maand op, oudere maanden niet.
47. **Inlogscherm vóór de app** (versie 44): zonder geldige sessie toont Tarapp alleen het inlogscherm,
    ook niet het welkomstscherm. De controle gebeurt op het apparaat, dus na één keer inloggen opent
    Tarapp ook offline. De sessie schuift op zolang je Tarapp gebruikt (hooguit eens per week een
    KV-schrijfactie), dus actief gebruik = ingelogd blijven. Bij uitloggen kun je alles van het apparaat
    wissen (alleen Tarapp-sleutels; andere apps op hetzelfde github.io-adres blijven staan); dat kan alleen
    als de laatste sync gelukt is. Eerlijk: de app-code zelf blijft openbaar op GitHub Pages; je gegevens
    niet. Ook de code afschermen kan later met Cloudflare Pages + Access.
48. **Zelf waarden aanpassen** (versie 46): bij elk product uit Open Food Facts, NEVO of USDA staat
    "Waarden kloppen niet? Zelf aanpassen". Dat maakt een eigen product met dezelfde naam en barcode
    (`vervangt: <oud id>`). Die eigen versie vervangt het origineel in zoeken, recent, favorieten en bij
    het scannen, en alle regels in het dagboek met het oude product krijgen de nieuwe waarden (grammen
    blijven). Ook een eigen product aanpassen werkt de regels nu bij. Open Food Facts zelf passen we niet
    aan (daarvoor is een OFF-account nodig); aanleiding: Lidl Luxe volkoren bollen stond er ×1,67 te hoog in.
    Daarbij een oude fout opgelost: klikhandlers van eerdere vensters bleven op het gedeelde venster
    hangen en reageerden mee; ze zitten nu op het formulier van het venster zelf.
49. **Barcodescanner** (versie 46): Full HD-camerabeeld met doorlopend scherpstellen; om de beurt het
    hele beeld en drie uitsneden van het midden (vergroot); na ±1 s ook ZXing als reserve naast de
    ingebouwde scanner van Android. Gemeten met een echte foto van een gebogen Lidl-deksel: het hele beeld
    gaf niets, de uitsnede zonder de rand wel. In een test met nepcamera: oud niets na 12 s, nieuw 1,9 s.
50. **Barcodescanner gemeten op 186 echte foto's** (versie 47): de testset van ZXing
    (`core/src/test/resources/blackbox`, EAN-13/EAN-8/UPC-A, telkens met de juiste code; niet in deze repo).
    Oud (alleen het hele beeld): 142/186 (76%). Nieuw (hele beeld + 3 uitsneden + verscherpt, sterk en licht):
    153/186 (82%), meestal al bij de eerste stap. Geprobeerd en niet gebruikt: verkleinen, vergroten,
    zwart-wit (Otsu), contrast oprekken; die voegden niets toe of maakten het slechter. Wat blijft mislukken
    zijn vooral wazige foto's (camera te dichtbij). Eén echte misser (andere, wel geldige code) als eerste
    lezing; daarom telt een code pas na twee gelijke lezingen.
51. **Etiket scannen meertalig** (versie 47): ook Scandinavische en Tsjechische woorden (fedt, kolhydrat,
    kostfiber, …) en kcal als getallenpaar "1957/466" (alleen als kcal ≈ kJ ÷ 4,184). De terugval op de vaste
    EU-volgorde probeert eerst streng en daarna ook regels met alleen een getal. Eerlijk: een etiket met
    lichte letters op gekleurde, gekreukte folie (een Engelse haverreep) leest Tesseract ook dan maar half; de tip
    in de app is daarom: alleen de tabel in beeld.
52. **Eetmoment als recept opslaan** (versie 48): onder elk eetmoment met items staat "🍲 Als recept opslaan".
    Het opent het gewone receptformulier vooringevuld (naam "<Eetmoment> van <dag>", 1 portie, elk item als
    ingrediënt met de gegeten gram); hetzelfde product twee keer wordt één ingrediënt met de grammen opgeteld
    (`ingredientenUitRegels` in kern.js). Je past het aan en bewaart het zelf; het recept is dan te zoeken en
    toe te voegen als elk ander product (en gaat mee met je account). Een ingrediënt bewaart zijn eigen
    waarden per 100 g, zodat een later gecorrigeerd product het oude recept niet stilletjes verandert.
    Ook opgelost: een zoekopdracht die nog liep terwijl je al een product koos gaf een JS-fout.
