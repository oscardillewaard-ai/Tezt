# Coachkoppeling: wat Oscar nog moet doen

Vier stappen, ±10 minuten. Daarna gaat alles vanzelf.

1. **Token maken** (op github.com): je foto rechtsboven → **Settings** → helemaal onderaan **Developer settings** →
   **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
   - Token name: `tarapp-coach`
   - Resource owner: `oscardillewaard-ai`
   - Expiration: 1 jaar (zet meteen een herinnering in je agenda, een week ervoor)
   - Repository access: **Only select repositories** → `healthbridge-data`
   - Permissions → Repository permissions → **Contents: Read and write** (de rest laten staan)
   - **Generate token** en kopieer het (begint met `github_pat_`). Nergens anders plakken dan in stap 2.
2. **Secrets zetten** (repo **Tezt** → **Settings** → **Secrets and variables** → **Actions** → **New repository
   secret**), twee keer:
   - Name `HEALTHBRIDGE_TOKEN`, Secret: het token uit stap 1.
   - Name `TARAPP_COACH_PROFIELEN`, Secret: `oscar=<jouw gmail>,tara=<gmail van Tara>`
     (precies de adressen waarmee jullie in Tarapp inloggen; Tara mag je ook weglaten).
3. **Pull request samenvoegen**: repo **Tezt** → **Pull requests** → de PR "Profielen en coachkoppeling" →
   **Merge pull request**. De workflow `voeding-worker` test alles en zet de Worker neer, met de secrets.
   - Waren de secrets er nog niet toen je samenvoegde? Dan: **Actions** → **voeding-worker** → **Run workflow**.
   - Controle: https://tarapp-voeding.oscar-dillewaard.workers.dev/ toont "✅ De coachkoppeling staat aan."
   - De PR in **healthbridge-data** (schema's en uitleg voor de coach) mag je ook samenvoegen; die is los hiervan.
4. **In Tarapp** (na een minuut, of via Meer → App bijwerken):
   - Kies eenmalig je profiel als Tarapp dat vraagt (heb je Voeding als Oscar gebruikt, dan staat het al goed).
   - **Meer → Coach**: Coachkoppeling staat voor jouw profiel al aan. Tik **Nu ophalen** om te zien of het werkt:
     "Laatst opgehaald" krijgt een tijd en er staat geen rode melding.

Klaar. Vanaf nu zet de coach je schema in `healthbridge-data` en verschijnt het binnen een kwartier in Tarapp.

**Werkt iets niet?** Meer → Coach laat een melding in gewone taal zien:
- "De coachkoppeling staat nog niet aan op de server" → stap 2 of 3 nog niet (helemaal) gedaan.
- "Bij dit account hoort (nog) geen coachprofiel" → je gmail in `TARAPP_COACH_PROFIELEN` klopt niet; pas het secret
  aan en draai de workflow opnieuw (stap 3).
- Uitzetten kan altijd met dezelfde schakelaar; er gaat dan niets meer weg en je gegevens blijven staan.
