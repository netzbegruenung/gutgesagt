# E2E-Tests (Playwright)

Prüfen die wichtigsten Szenarien am Handy gegen den laufenden Dev-Stack: Verfassen eines Kommentars,
einer Hintergrundinfo und eines Posts (samt Post-Karte in der Suche), „Antwort auf“ mit neuer Aussage, aus der Suche ergänzen (mit der erkannten Aussage vorgewählt), aus „Antwort fehlt“ antworten (danach verschwindet die Aussage von der Liste; braucht zwei Suchen ohne Treffer, Testkonto und Besucher), die Kette im
Fangkorb (Einwerfen, Destillieren, Ausformulieren, Nächster Einwurf), Speichern ohne Netz,
den Weg ohne Art.-9-Einwilligung (`12-ohne-einwilligung`: widerruft für das Testkonto und willigt danach wieder ein)
sowie die Suche als Besucher (mit Umleitung zur Anmeldung auf geschützten Seiten und ohne
Umleitung bei einem 401 der Suche), den Aufruf eines Beitrags per Direktlink und die Darstellung bei
360 px hell und dunkel (Überläufe im Kommentarformular, Kontrast; liest nur) sowie Kanten und
Fluchten bei 360, 390, 1280 und 1440 px (Seitenrahmen, Fund-Seite, Zweck-Umschalter,
Startkacheln, Version im Profilmenü) samt Umschalter hell/dunkel (liest nur). `ablegen-tastatur-besucher` (ohne Stack, `/api` gemockt): „Fundstück ablegen“ bei offener Bildschirmtastatur (nachgebauter `visualViewport`, 415 px sichtbar): Feld sichtbar mit drei Zeilen, flache Kacheln, Antippen von „Ablegen“ schickt ab. Ohne Stack, alle Antworten gemockt (`einladung-besucher`, auch gegen `ng serve` ohne Backend): Einladung von der Login-Seite einlösen und Rückkehr nach dem Anmelden aus der Daumen-Snackbar; `datenschutz-sprung-besucher`: Sprung vom Hinweis am Suchfeld zum Abschnitt „Deine Suchanfragen“, mobil und am Desktop; `neue-version-besucher`: fehlt nach einem Deploy ein Chunk (404), lädt die App das Ziel selbst hart neu; fehlt er auch danach, bleibt es bei einem Neuladen und dem Hinweis „Neu laden“ (wartet 15 s); beide prüfen den Merker im sessionStorage. `suchfeld-beschriftung-besucher`: Beschriftung des Suchfelds bei 360 px nicht abgeschnitten, Startseite und Trefferseite (kompakt, mit Text und leer). `netz-wechsel-besucher` (1280 px): Wechsel im Netz Aussage → Aussage → Beitrag, Zurück und Vor; Bild für Bild bleibt das Netz dasselbe Element an seiner Stelle, ohne Ladekreis, Zurück stellt Rollposition und Fokus wieder her, die Sitzung wird nur beim Einstieg geprüft; läuft auch gegen einen statisch ausgelieferten Build. Teilen (`13-teilen`, Projekt `teilen`: Karte, Beitragsseite,
mobil mit nachgebautem `navigator.share`, am Desktop Zwischenablage) mockt jede Anfrage an `/api`
(`route.fulfill`) und braucht nur ein `ng serve` über `E2E_BASE_URL`. Teams über Einladungslinks (`15-teams`, Projekt `teams`, 360 px) baut den Server mit Mitgliedschaften je Konto im Test nach, ebenfalls nur gegen `ng serve`: neu einlösen ohne Frage, nach Mail und Anmeldung zurück mit „Ja“ (Nummer, „Meine Teams“) oder „Nein“ (keine Mitgliedschaft), angemeldet beitreten, zweimal „schon dabei“, „Team verlassen“, Schalter teams aus (Seite und Anfrage wie vorher, vorhandene Mitgliedschaften weiter unter „Meine Teams“ mit Verlassen) und ohne Schalter teams_oeffentlich keine zweite Frage, Team nach Gruppe mit dem Satz zur Zustimmung der Gruppe über der Frage (erst angemeldet). Die Reiter im Beitragsformular (`17-formular-reiter`, Projekt `formular-reiter`, 360 und 1280 px) laufen genauso: Wechsel mit Tastatur und Tipp behält Geschriebenes, Zurück führt zum Satz, alte Links auf die Typwahl, Schalter `formular_reiter` aus. Eigene Texte beim Löschen
(`18-eigene-texte`, Projekt `eigene-texte`, 360 und 1280 px, hell und dunkel): Liste, Auswahl mit
Tastatur, Zusammenfassung mit Pflichthäkchen, leerer Fall, Löschauftrag mit und ohne Bestätigung;
ebenfalls nur gegen `ng serve`. Nicht in CI: Die Tests brauchen den vollen Stack.

Ob Klassen, ids, `data-`Attribute und Routen der Specs im Frontend noch vorkommen, prüft in der CI
`scripts/tests/test_e2e_selektoren.py` (statisch, ohne Browser). Texte und Verhalten prüft nur ein Lauf hier.

## Starten

```bash
mvp/run-local.sh up          # Dev-Stack, Frontend auf http://127.0.0.1:8080
mvp/run-local.sh seed        # nur bei leerer content_collection (Suche braucht Daten)

cd mvp/frontend/gutgesagt-frontend/e2e
npm ci
npx playwright install chromium   # einmalig; entfällt, wenn der Browser schon im Cache liegt
npx playwright test
npx playwright show-report        # HTML-Report mit Screenshots und Traces der Fehlschläge
```

Einzelne Specs: `npx playwright test tests/04-fangkorb.spec.ts`, ein Projekt:
`--project=besucher`. Typprüfung: `../node_modules/.bin/tsc --noEmit -p .`
(nutzt das TypeScript des Frontends).

| Variable | Standard | Zweck |
|---|---|---|
| `E2E_BASE_URL` | `http://127.0.0.1:8080` | Gegen einen anderen Stand, z. B. `ng serve` mit Proxy |
| `E2E_EMAIL`, `E2E_PASSWORT` | Testkonto aus `mvp/config/managed-users.example.json` (`tests/konto.ts`) | Anmeldung über `/api/auth/login/managed` |
| `E2E_SCREENSHOTS` | `e2e/screenshots/` | Ablage der benannten Screenshots |
| `E2E_DIST` | – | Pfad zu `dist/.../browser` nach `ng build --configuration production`: `13-dunkel-ohne-aufblitzen` prüft dann den Dunkelmodus vor dem Laden des Stylesheets, ohne Stack (alles gemockt); sonst übersprungen |
| `E2E_TEAMS_STACK` | – | `1` schaltet `16-teams-stack` ein, nur zusammen mit `E2E_BASE_URL` (Teams-Stack, siehe unten; nie gegen den Dev-Stack, die Spec schaltet teams um) |
| `E2E_SCHALTER_UMSCHALTEN` | – | `1`: `saal-ohne-404` schaltet als Admin alle Schalter aus, dann an, am Ende aus; nur gegen den Saal-Stack (siehe unten) |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORT` | `admin@example.com`, Passwort des Testkontos | Admin für `E2E_SCHALTER_UMSCHALTEN` |
| `E2E_PG_CONTAINER` | `gutgesagt-app-postgres-teams` | PostgreSQL-Container, in dem `16-teams-stack` per `docker exec` nachsieht |

### Saal: null 401/404 bei Seitenaufrufen (`saal-ohne-404`)

Ruft als Besucher und angemeldet die Seiten auf, die im Saal-WLAN der BDK alle zugleich öffnen
(Startseite, Ergebnisse, Gartenansicht, Konter-Probe, Meine Antworten, Einwilligungen), und
verlangt, dass keine Antwort an `/api` 401 oder 404 ist: Am Gateway sperrt fail2ban eine IP nach
20 × 401 oder 50 × 404 in 5 Minuten (`docs/ARCHITECTURE.md`, „Automatically requested
endpoints“). Je einmal mit allen Schaltern aus und allen an; welche Abrufe es gab, hängt als
Anhang `api-abrufe` am Report. Gegen den Dev-Stack läuft nur der Fall, der zu dessen Stand passt
(von Haus aus alle aus); beide Fälle schaltet die Spec selbst um, mit `E2E_SCHALTER_UMSCHALTEN=1`
gegen den Saal-Stack (alle Obergrenzen an, eigene Ports, Admin `admin@example.com` mit dem
Passwort des Testkontos; nie gegen den geteilten Dev-Stack, die Spec schaltet als Admin um):

```bash
cd mvp
docker compose -p gg-saal -f docker-compose.dev.yml -f docker-compose.saal-stack.yml up -d --build
cd frontend/gutgesagt-frontend/e2e
E2E_SCHALTER_UMSCHALTEN=1 E2E_BASE_URL=http://127.0.0.1:48080 npx playwright test --project=saal
cd ../../..
docker compose -p gg-saal -f docker-compose.dev.yml -f docker-compose.saal-stack.yml down -v
```

### Teams gegen den echten Stack (`16-teams-stack`)

Spielt Teams über Einladungslinks mit Frontend, BFF, Suchdienst und PostgreSQL durch: Teamlink im
Admin-Formular anlegen, neues Konto mit „Ja“ erst nach der Anmeldung (offene Team-Einladung, Nummer,
„Meine Teams“, Zeile in `team_mitgliedschaften` ohne Bezug zur Einladung), zweites Konto ohne
Anmeldung (keine Zeile, gezählt), angemeldet
beitreten und „schon dabei“ ohne zweite Zählung, „Team verlassen“, Kontolöschung über
`mvp/scripts/manual/person_loeschen.sql` und Schalter teams aus. Keycloak ersetzt ein kleiner
Nachbau der Admin-Schnittstelle (`mvp/scripts/dev/teams-stack/keycloak-ersatz.py`): Er vergibt die
Kennungen der Konten aus `mvp/scripts/dev/teams-stack/managed-users.json` und schickt keine Mail.
Läuft als eigener Stack neben dem Dev-Stack (Ports 38080, 35054, 38000, 35533, 36433, 38181) und
braucht eine frische Datenbank, weil die Nummern ab 1 geprüft werden (sonst bricht der erste Test mit „Stack nicht frisch“ ab). Die Anfragen an den Ersatz zeigt `http://127.0.0.1:38181/_log`.

```bash
cd mvp
docker compose -p gg-teams -f docker-compose.dev.yml -f docker-compose.teams-stack.yml up -d --build
cd frontend/gutgesagt-frontend/e2e
E2E_TEAMS_STACK=1 E2E_BASE_URL=http://127.0.0.1:38080 npx playwright test --project=teams-stack
cd ../../..
docker compose -p gg-teams -f docker-compose.dev.yml -f docker-compose.teams-stack.yml down -v
```

## Was man wissen muss

- **Daten:** Die Tests legen echte Einwürfe, Aussagen und Beiträge an, alle mit dem Präfix
  `[e2e-test]`; nur die Suchen ohne Treffer in `14-antwort-verknuepfen` nicht, weil schon das
  Präfix jede frühere Testaussage zum Treffer machte. Sie bleiben im Dev-Stack liegen; `mvp/run-local.sh wipe` räumt auf.
- **Reihenfolge:** Ein Worker, nacheinander. Jede Spec legt ihre Daten selbst an, die
  Anmeldung (`anmelden.setup.ts`) läuft vorher einmal. Nacheinander, weil alle Specs mit
  demselben Testkonto am Rate-Limit hängen und `04-fangkorb` andere offene Einwürfe
  zurückstellt, auch solche, die eine parallele Spec gerade anlegt.
- **Rate-Limit:** Der Suchdienst erlaubt 10 Anlege-Anfragen pro Minute und 100 pro Stunde je
  Person; ein voller Lauf braucht 20 bis 30. Scheitert Speichern oder Einwerfen mit 429,
  warten die Helfer in `tests/fixtures.ts` eine Minute und versuchen es erneut (im Report als
  „Rate-Limit“ vermerkt). Nach drei, vier Läufen in einer Stunde hilft das nicht mehr;
  `mvp/run-local.sh reset` setzt den Zähler zurück (er liegt nur im Speicher). Die Grenzen
  stehen in `SEMANTIC_SEARCH_ANLEGE_RATE_LIMIT_JE_MINUTE`/`_JE_STUNDE`.
  Den Tagesdeckel (20 Anlagen je Person und Tag) hebt `docker-compose.dev.yml` für den
  Dev-Stack auf 1000 an.
- **Dubletten:** Ab dem zweiten Lauf gleicht ein neuer Kommentar dem aus dem Vorlauf. Die
  Specs wählen dann „Trotzdem speichern“ (`aufErgebnisWarten`) und vermerken das im Report.
- **Nächster Einwurf:** Die Reihenfolge kommt vom Server (eigene zuerst, dann die neuesten).
  Liegen im Fangkorb andere offene Einwürfe, stellt `04-fangkorb` sie mit „Nächster Einwurf“ (ohne Satz,
  also ohne sie zu ändern) für die Runde zurück, bis die Runde im Fangkorb endet.
- **Browser:** Playwright sucht Chromium unter `~/.cache/ms-playwright`; die Version in
  `package.json` muss zum installierten Browser passen.
