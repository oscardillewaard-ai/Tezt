# Strava-koppeling: wat Oscar nog moet doen

Vijf stappen, ±15 minuten. Doe stap 1 t/m 3 pas als de bouw-PR klaarstaat (zie `docs/strava-prompt.md`).

1. **Strava-app aanmaken** (in de browser, ingelogd op Strava): <https://www.strava.com/settings/api>.
   - Application Name: `Tarapp`. Category: `Training`. Website: `https://oscardillewaard-ai.github.io/Tezt/sportagenda/`.
   - **Authorization Callback Domain:** `tarapp-voeding.oscar-dillewaard.workers.dev` (zonder `https://`).
   - Upload een icoon (bijvoorbeeld `public/sportagenda/icons/` 512 px) en sla op.
   - Noteer de **Client ID** en de **Client Secret** (klik "show"). Nergens anders plakken dan in stap 2.
2. **Capaciteit ophogen:** op dezelfde pagina, in het API Settings Dashboard, de knop om de toegang uit te breiden
   (self service, naar 10 sporters). Anders kan Tara niet koppelen.
3. **Secrets zetten:** repo **Tezt** → **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret**, drie keer:
   - `STRAVA_CLIENT_ID`: de Client ID uit stap 1.
   - `STRAVA_CLIENT_SECRET`: de Client Secret uit stap 1.
   - `STRAVA_VERIFY_TOKEN`: een zelfverzonnen willekeurige tekst van ±20 tekens (alleen voor de webhook).
4. **PR samenvoegen.** De workflow `voeding-worker` test, zet de Worker neer en meldt de webhook aan bij Strava.
   - Controle: <https://tarapp-voeding.oscar-dillewaard.workers.dev/> toont "✅ Strava staat aan".
5. **In Tarapp:** **Meer → Strava → Koppelen**, inloggen bij Strava en "Upload your activities" aangevinkt laten.
   - Eerste test: zet in de **Strava-app** de standaard-zichtbaarheid van activiteiten op **Alleen jij**
     (Instellingen → Privacy). Strava's upload-API kent geen eigen zichtbaarheid; de keuze onder Meer → Strava
     geldt alleen voor trainingen zonder gekoppelde oefeningen. Rond dan een gymtraining af en tik **Zet op
     Strava**. Kijk of de sets en de spiergroepenkaart verschijnen. Zet de zichtbaarheid daarna terug.
   - Tara doet stap 5 op haar eigen telefoon.

Ontkoppelen kan in Tarapp (**Meer → Strava**) of op Strava: Settings → My Apps → Tarapp → Revoke Access.
