# Demo-Modus

Spezifikation, Stand 07.12.2026; gebaut wird ab KW 51 (14.12.2026). Begriffe: `GLOSSARY.md`,
„Demo-Modus“, „Demo-Person“, „Demo-Pille“, „Postausgang (Demo)“.

## Zweck

Eine eigene Demo-Instanz zeigt Besucher:innen, was sie mit Konto in Gut gesagt machen können:
Einwerfen, Destillieren, Ausformulieren, Bewerten, Meine Beiträge, Teams. In der Rolle
„Moderation“ sehen sie außerdem, wie Meldungen, Sperren und die Vormoderation bearbeitet
werden. Später kann die Demo weitere Rollen zeigen (Redaktion, sobald es sie gibt).

Entscheidungen des Maintainers vom 07.12.2026:

- **Eigene Demo-Instanz** nach dem Muster anderer Anwendungen im selben Umfeld: eigene URL,
  Schalter `DEMO_MODUS`, Rollenwahl mit erfundenen Personen statt Keycloak, fester
  Datensatz, Demo-Pille in der Kopfleiste, Mails nur im Postausgang (Demo), nächtlicher Reset,
  Startsperre gegen echten Login.
- **Rollen in Stufe 1:** „Mitglied“ und „Moderation“. Admin und Redaktion nicht; Redaktion
  gibt es als Rolle heute nicht, und Moderation ist heute keine eigene Rolle, sondern Teil
  der Admin-Rechte (`GLOSSARY.md`, „Admin“).

## Abgrenzung

| | Vorschau mit Konto, Rundgang | Demo-Modus |
|---|---|---|
| Wo | Produktion, `/mit-konto` und Rundgang „Selbst beitragen (3 Bilder)“ | eigene Instanz unter eigener URL |
| Was | drei feste Bilder mit je einem Satz | die echte Oberfläche zum Klicken |
| Daten | keine | erfundener Demo-Datensatz, nachts zurückgesetzt |
| Anmeldung | echte Anmeldung über Keycloak | Rollenwahl ohne Passwort, nur Demo-Personen |

Die Demo ersetzt die Vorschau nicht: Wer in Produktion ohne Konto auf Beitragen tippt,
landet weiter auf `/mit-konto`. Ob dort ein Link in die Demo steht, ist offen (E7).

## Rollenwahl

- Die Startseite der Demo zeigt statt „Anmelden“ die Rollenwahl „Demo ausprobieren“ mit
  zwei Karten: **Mitglied** (Demo-Person „Kim Beispiel“, angezeigt „Kim B.“) und
  **Moderation** („Robin Probe“, „Robin P.“). Beide Namen sind erfunden; im Datensatz stehen
  nur weitere erfundene Namen nach demselben Muster, nie echte.
- Direktlink `/demo?rolle=mitglied` bzw. `/demo?rolle=moderation` auf der Adresse der Demo
  (Ziel eines QR-Codes): eine Route der Oberfläche, die gleich die Demo-Anmeldung am BFF
  auslöst (Frontend und BFF liegen auf verschiedenen Hosts); meldet ohne Zwischenschritt an und
  führt zur Startseite; ohne `rolle` als Mitglied, eine
  unbekannte Rolle führt zur Rollenwahl. Rollenwechsel über die Demo-Pille.
- **Mitglied** hat die Rechte jeder angemeldeten Person, mit Art.-9-Einwilligung und
  Zustimmung zu den Nutzungsbedingungen schon im Datensatz, damit es sofort losgeht.
  Aktionen, mit denen eine einzelne Besucherin die geteilte Person für alle unbrauchbar machen
  würde, lehnt das BFF im Demo-Modus mit 409 und einem Satz ab: Art.-9-Einwilligung
  widerrufen, Team verlassen, Beiträge des Datensatzes löschen.
- **Moderation** ist eine Demo-Person mit Admin-Recht **nur** auf den Moderationspfaden
  (siehe „Auth-Ersatz“). In der Admin-Navigation sieht sie nur „Moderation“ (Meldungen,
  Sperren, Widersprüche, Suchanfragen der Vormoderation), nicht Dashboard, Schalter,
  Einladungen, Links, Themen, Kennzahlen und Löschaufträge.
- Alle, die dieselbe Rolle wählen, teilen sich dieselbe Demo-Person (E1). Die Demo-Pille sagt
  das. Grenzen je Kennung gelten damit für alle zusammen (Tagesdeckel, Anlege-Rate-Limit,
  Meldungen je Person, Team beitreten); die Demo setzt sie höher (siehe „Kontingent“).
- „Mitglied“ und „Moderation“ sind Demo-Rollen (`GLOSSARY.md`, „Demo-Rolle“): Bezeichnungen
  der Rollenwahl, keine Rollen von Gut gesagt. „Mitglied“ meint hier nicht die Mitgliedschaft
  in der Netzbegrünung.

## Demo-Datensatz

- **Inhalt:** nur Erfundenes, kein Inhalt aus Produktion, auch nicht der Startbestand (der
  stammt von echten Konten). Grundlage sind die Aussagen und Beiträge aus
  `mvp/data/seed/v1.0/`, die schon erfunden sind und den Regeln in `mvp/data/seed/README.md`
  folgen. Dazu kommt, was die Oberfläche mit Konto erst lebendig macht:
  - Einwürfe im Fangkorb in allen Stufen (offen, destilliert, ausformuliert), mit Sätzen
    mehrerer Demo-Personen;
  - für das Demo-Mitglied: eigene Beiträge mit Nutzung und Stimmen, eine Sperre mit
    Sperrnachricht, ein Team („Team Demo“, Teamart Anlass) mit Mitgliedschaft;
  - für die Moderation: zwei bis drei offene Meldungen (eine mit erfundenem Namen und einer
    Adresse unter `demo.invalid`, eine ohne), ein Widerspruch zu einer Sperre, zwei
    Suchanfragen in der Vormoderation;
  - Admin-Werte der Schalter (E5) und Einwilligungen der Demo-Personen.
- **Wo:** ein eigenes Verzeichnis `mvp/data/demo/` (JSON), getrennt von den Testdaten des
  Dev-Stacks. Gepflegt nur per PR; Kennungen aller Demo-Personen beginnen mit `demo-`, ihre
  Adressen enden auf `@demo.invalid` (RFC 2606, nie zustellbar).
- **Laden:** über die Service-Schicht des Suchdienstes wie beim Anlegen durch Menschen, damit
  Einbettungen, Aussagen und NLI-Stufe so entstehen wie im Betrieb; Zeitstempel relativ zum
  Ladezeitpunkt („vor 3 Tagen“), damit die Demo nie veraltet aussieht.
- **Prüfung:** ein Integrationstest lädt den Datensatz gegen den Dev-Stack; er schlägt fehl,
  wenn eine Kennung nicht mit `demo-` beginnt oder eine Adresse nicht auf `@demo.invalid`
  endet.

## Startsperre

Schalter `DEMO_MODUS` (BFF) bzw. `SEMANTIC_SEARCH_DEMO_MODUS` (Suchdienst, wegen des Präfixes
in `core/config.py`): `1` an, leer oder nicht gesetzt aus, jeder andere Wert bricht den Start
ab. Mit `DEMO_MODUS=1` brechen BFF, Suchdienst und Reset-Befehl den Start ab, sobald etwas
vom echten Betrieb gesetzt ist. Auch ein Wert aus Leerzeichen sperrt (fail closed). Die
Meldung nennt die Namen, nie die Werte.

| Dienst | Gesperrt mit `DEMO_MODUS=1` | Warum |
|---|---|---|
| BFF | `USE_KEYCLOAK` mit einem wirksamen Wert außer `false` (der Code nimmt ohne Wert `true` an, `Program.cs`) | echter Login |
| BFF | Abschnitt `Keycloak` (`Authority`, `ClientId`, `ClientSecret`) aus **jeder** Quelle | Test und Produktion setzen ihn in der gemounteten `appsettings.json`, nicht in der Umgebung: Die Sperre prüft die Konfiguration, nicht nur Umgebungsvariablen |
| BFF | `ENABLE_MANAGED_AUTH` nicht ausdrücklich `false` (Standard ist `true`; die Benutzerdatei sucht der BFF an mehreren Pfaden) | Direktanmeldung, zweiter Anmeldeweg mit Passwort |
| BFF | `ADMIN_USER_IDS`, `STARTKONTEN` | echte Kennungen mit Sonderrechten |
| Suchdienst | `SEMANTIC_SEARCH_KEYCLOAK_URL`, `…_KEYCLOAK_ADMIN_CLIENT_ID`, `…_KEYCLOAK_ADMIN_CLIENT_SECRET`, `…_KEYCLOAK_APP_CLIENT_ID` | Konten im Realm anlegen (Einladungen) und löschen (Löschfrist nie benutzter Konten) |
| Suchdienst | `SEMANTIC_SEARCH_SMTP_HOST`, `…_SMTP_BENUTZER`, `…_SMTP_PASSWORT`, `…_MAIL_ABSENDER`, `…_MAIL_ANTWORT_AN` | Mailversand an meldende Personen |
| Suchdienst | `SEMANTIC_SEARCH_ADMIN_USERS`, `SEMANTIC_SEARCH_STARTKONTEN` | echte Kennungen mit Sonderrechten |

Dazu:

- Der BFF braucht `FRONTEND_URL`, der Suchdienst `SEMANTIC_SEARCH_APP_URL`; jeder Dienst sieht
  nur seine eigene Umgebung. Beide brechen ab, wenn der Host der Adresse nicht mit `demo`
  beginnt oder einer der bekannten Hosts von Test oder Produktion ist.
- **Datenbank:** Der Suchdienst startet im Demo-Modus nur auf einer leeren Datenbank oder einer
  mit dem Kommentar `gutgesagt-demo` (dieselbe Prüfung wie beim Reset). Eine Demo, die
  versehentlich an Daten von Test oder Produktion hängt, gäbe sonst jeder Person
  Moderationsrechte auf echten Daten.
- Der Reset-Befehl hat dieselbe Sicherung an der Datenbank (siehe „Nächtlicher Reset“).

## Auth-Ersatz im BFF

Nur mit `DEMO_MODUS=1`, ohne Keycloak und ohne Direktanmeldung:

- **Anmelden:** `POST /api/auth/login/demo` mit `{"rolle": "mitglied" | "moderation"}` von der
  Rollenwahl, dazu `GET /demo?rolle=…` für den Direktlink. Ein GET, der eine Sitzung anlegt, ist
  sonst nicht erlaubt; hier gewollt, weil ein QR-Code einen Link öffnet (die Route `/demo` der
  Oberfläche löst den POST gleich aus). Eine fremde Seite kann damit nur eine Demo-Sitzung mit
  erfundenen Daten unterschieben. Die Route ist immer gemappt und antwortet ohne `DEMO_MODUS`
  mit 409; ungemappt fiele sie in das Gate vor dem Proxy und bekäme 401 (fail2ban). Ohne
  Schalter leitet `/demo` der Oberfläche zur Startseite.
- **Sitzung:** dasselbe Cookie-Verfahren wie die Direktanmeldung, aber `Secure` immer
  (`CookieSecurePolicy.Always`, nicht `SameAsRequest` wie im Zweig ohne Keycloak),
  HttpOnly, `SameSite=Lax`, ohne `Domain`-Attribut, also nur für den Host. Claims: Kennung
  `demo-mitglied` bzw. `demo-moderation`, Name, Adresse unter `@demo.invalid` mit
  `email_verified=true` (sonst gibt das BFF die Adresse nicht an den Meldeweg weiter,
  `IdentityHeaderTransform.BestaetigteAdresse`), `auth_method=demo`, `demo_rolle`. Kein
  `isAdmin`-Claim.
- **Admin-Recht der Moderation als Positivliste:** `IdentityHeaderTransform` setzt
  `X-Is-Admin: true` für `demo_rolle=moderation` nur auf einer festen Liste von Pfaden, sonst
  `false`. Neue Admin-Pfade sind damit in der Demo von selbst gesperrt. Verglichen werden
  Methode und Routenmuster genau, nicht ein Präfix wie in `EndpointPolicy.Matches`: Ein Präfix
  `/api/v1/moderation/content/` ließe auch `DELETE /api/v1/moderation/content/statement/{id}`
  (Aussage endgültig entfernen) durch. Vorschlag für die Liste:
  - `GET /api/v1/moderation/reports`, `/stats`, `/gesperrt`;
  - `PUT /api/v1/moderation/reports/{id}/dismiss`, `/reports/{id}/schliessen`;
  - `PUT /api/v1/moderation/content/{id}/sperren`, `/entsperren`, `/sperren/{id}/bestaetigen`;
  - `GET /api/v1/moderation/suchanfragen`, `/suchanfragen/anzahl` und die beiden `PUT` der
    Vormoderation.

  Nicht auf der Liste (Beispiele, nicht abschließend): `/api/v1/moderation/schalter`,
  `/saisons`, `/saal-sprueche`, `/loeschauftraege`, `/melder/*`, endgültiges Entfernen
  (`DELETE` unter `/api/v1/moderation`), `/api/v1/einladungen` (Liste, Anlegen, Ändern),
  `/api/v1/metrics/*` außer `getMetrics`, `/api/v1/ankuenfte`, `/api/v1/aufrufe`, die Listen
  unter `/api/v1/feedback` und `/api/v1/suchrueckmeldung`, `/api/v1/herkunft-pruefen`,
  `/api/v1/usage/cleanup/*`.
- **`GET /api/user-info`** liefert zusätzlich `demoRolle`; `isAdmin` bleibt für die
  Demo-Moderation `false`, der `AdminGuard` der Oberfläche lässt sie über `demoRolle` auf die
  Moderationsseite; `GET /api/auth/modes` liefert
  `demoModus: true` und meldet Keycloak und Direktanmeldung als aus. Die Oberfläche zeigt
  danach Rollenwahl, Demo-Pille und die verkleinerte Admin-Navigation.
- **Was nie erreichbar sein darf:**
  - eine Demo-Anmeldung auf einer Instanz ohne `DEMO_MODUS=1`;
  - ein Demo-Cookie auf Test oder Produktion: eigener Schlüsselring (`DATAPROTECTION_KEYS_PATH`
    auf einem eigenen Volume der Demo, nie geteilt; die VM nicht aus Test klonen, sonst kommt
    das Volume mit) und ein eigener Anwendungsname (`SetApplicationName`, heute für alle
    `gutgesagt-bff`); jedes BFF ohne `DEMO_MODUS` weist ein Cookie mit `auth_method=demo` ab;
  - Rechte aus `demo_rolle` ohne `DEMO_MODUS`: Keycloak-Claims werden unverändert übernommen,
    ein Mapper im Realm könnte den Claim setzen; ein BFF ohne Schalter liest ihn nie;
  - Admin-Recht außerhalb der Positivliste, auch nicht über eine Liste von Kennungen;
  - der Suchdienst direkt: wie heute nur im internen Netz, weil er `X-User` und `X-Is-Admin`
    vertraut; Seeding und Linkvorschau bleiben im BFF gesperrt (`EndpointPolicy.Blocked`).
- **Fail2ban:** Die Demo antwortet wie Test und Produktion nie mit 401 oder 404 auf
  automatische Abfragen (`docs/ARCHITECTURE.md`); Bremsen antworten mit 429 oder einer
  Meldung.

## Postausgang (Demo)

- Der Mailversand des Suchdienstes (`infrastructure/mail/versand.py`) schreibt im Demo-Modus
  statt an einen SMTP-Server in eine Tabelle `demo_postausgang` (Empfänger, Betreff, Text,
  Zeitpunkt). Heute betrifft das die Eingangsbestätigung und die Entscheidung zu einer Meldung
  (`services/meldung_mitteilen.py`).
- Die Seite „Postausgang (Demo)“, erreichbar über die Demo-Pille, zeigt die Mails an die
  Adressen der Demo-Personen, neueste oben.
- **Freie Eingaben aus:** Name und Mail-Adresse von Meldenden nimmt der Suchdienst im
  Demo-Modus nicht an: `POST /api/v1/moderation/report` ist ohne Anmeldung erlaubt, und
  `melder_name` und `melder_email` aus dem Body verwirft er (das Formular blendet die Felder nur
  zusätzlich aus). Angemeldet nimmt die Meldung die Adresse der Demo-Person; ohne Anmeldung gibt
  es das Häkchen für Mails nicht. So landen keine echten Namen und Adressen in einer Datenbank,
  die andere Besucher:innen in der Rolle „Moderation“ lesen.
- Mails von Keycloak (Passwort festlegen) gibt es in der Demo nicht.

## Nächtlicher Reset

- Der Reset leert PostgreSQL und die Qdrant-Collection, legt das Schema an wie beim Start und
  lädt den Demo-Datensatz. Er läuft nur mit `DEMO_MODUS=1` und nach der Startsperre.
- **Im laufenden Dienst, danach Neustart:** Ein eigener Prozess per `docker compose exec`
  lüde E5 und NLI ein zweites Mal (bis zu 2 bis 3 GB mehr um 4 Uhr). Darum stößt der Timer den
  Reset im laufenden Suchdienst an (interner Pfad, im BFF gesperrt wie das Seeding) und startet
  den Suchdienst danach neu, damit keine Zwischenspeicher (Schalter, Rate-Limiter,
  Pseudonyme) alte Stände halten.
- **Zweite Sicherung an der Datenbank:** gelöscht wird nur eine Datenbank mit dem Kommentar
  `gutgesagt-demo` (setzt der erste Reset auf einer leeren Datenbank), in der jede Kennung mit
  `demo-` beginnt oder ein Tagespseudonym ist. Alles andere bricht ab, bevor etwas gelöscht
  ist. Die Meldung nennt nur Anzahlen.
- **Zeitplan:** systemd-Timer auf dem Host, täglich 04:00. Bei einem Fehler noch zweimal nach je 10 Sekunden; jeder Lauf endet
  im selben Stand.
- Sitzungen überleben den Reset: Die Kennungen der Demo-Personen bleiben gleich.

## Demo-Pille

Die ausklappbare Marke „● Demo ▾“ in der Kopfleiste, nur im Demo-Modus, im Farbton der
Marke. Aufgeklappt:

- „Alles hier ist erfunden. Es gehen keine Mails raus.“
- „Alle, die diese Rolle wählen, teilen sich die Person. Was du schreibst, sehen andere in der
  Demo bis zum nächsten Zurücksetzen um 4 Uhr.“
- Link „Postausgang (Demo)“, Rollenwechsel (Mitglied, Moderation), Link „Zu Gut gesagt“ (die
  echte Instanz).

Damit Demo-Inhalte nicht als echte Beiträge in Suchmaschinen landen, setzt der nginx des
Frontends im Demo-Modus `X-Robots-Tag: noindex` auf jede Antwort (ein Meta-Tag, das erst nach
`/api/auth/modes` per JavaScript kommt, sehen Crawler nicht). Die Linkvorschau per SSI zeigt im
Demo-Modus nur die allgemeinen Angaben, keine Demo-Beiträge in Messengern.

## Was im Demo-Modus aus ist

| Funktion | Im Demo-Modus | Wie |
|---|---|---|
| Anmeldung über Keycloak, Direktanmeldung | aus, Rollenwahl statt dessen | Startsperre |
| Einladung einlösen, Konto anlegen | aus; die Einladungsseite sagt „In der Demo nicht möglich“ | ohne `SEMANTIC_SEARCH_KEYCLOAK_*` kann der Suchdienst nicht einlösen; Seite im Frontend |
| Teamlink „Leute einladen“ | zeigt einen Demo-Link, der auf dieselbe Seite führt | Datensatz enthält eine Einladung des Demo-Teams |
| Löschfrist nie benutzter Konten im Realm | entfällt | ohne Keycloak-Zugang von selbst (`services/loeschfristen_service.py`) |
| Konto verwalten, Passwort, Konto löschen (Keycloak) | ausgeblendet | Frontend nach `demoModus` |
| Mails an meldende Personen | nur Postausgang (Demo) | siehe dort |
| Admin-Dashboard, Kennzahlen, Bilanz, Muster-Hinweise, Aufrufe, Ankünfte, Schalter, Einladungen verwalten, Löschaufträge, Auskunft zu meldenden Personen, Aussage endgültig entfernen | für die Moderation nicht erreichbar | Positivliste im BFF; Oberfläche blendet Reiter „Löschaufträge“ und „Meldungen einer Person“ und den Knopf „Aussage entfernen“ aus, die Zu-tun-Abfrage fragt `/moderation/loeschauftraege` nicht |
| Art.-9-Einwilligung widerrufen, Team verlassen, Beiträge des Datensatzes löschen | abgelehnt mit 409 und Hinweis | BFF im Demo-Modus (E1) |
| Herkunft prüfen (ruft nachts fremde Server ab) | aus | Not-Aus `SEMANTIC_SEARCH_HERKUNFT_PRUEFEN_AKTIV=false` |
| Rückmeldung zur Suche, „Was hat dich gestört?“ | aus (niemand liest sie, der Reset löscht sie) | Not-Aus `SEMANTIC_SEARCH_SUCHE_RUECKMELDUNG_AKTIV=false`, `…_FEEDBACK_GESTOERT_AKTIV=false` |
| Feedback an das Team | ausgeblendet; die Demo-Pille nennt die echte Instanz | Frontend; BFF lehnt `/api/v1/feedback/senden` im Demo-Modus mit 409 ab |
| „Ja, gepostet“ ohne Konto, Ankünfte je Kampagnenwort, Seitenaufrufe | aus (echte Zählungen gehören nicht in die Demo) | Not-Aus `SEMANTIC_SEARCH_GEPOSTET_OHNE_KONTO_AKTIV=false`; `k_ankuenfte` und `aufrufe_zaehlen` ohne Obergrenze |
| Kampagnenwort-Begrüßung `?k=` | aus | Paket `k_begruessung` ohne Obergrenze |
| Sicherung (Backup) | aus | Salt-Pillar `enable_backup: False` |
| Startkonten, Admin-Kennungen | gibt es nicht | Startsperre |

Zählungen, die die Oberfläche zeigt (Bestandszahl, Nutzung, Stimmen, Team-Fortschritt), kommen
aus dem Datensatz und dem, was Besucher:innen bis zum Reset tun; sie stehen nie neben Zahlen
aus Produktion.

**Kontingent:** Der Tagesdeckel (`SEMANTIC_SEARCH_TAGESDECKEL_BEITRAEGE`) gilt je Kennung; weil
sich alle das Demo-Mitglied teilen, wirkt er als Kontingent der ganzen Demo. Vorschlag 200 je
Tag, das Anlege-Rate-Limit (`SEMANTIC_SEARCH_ANLEGE_RATE_LIMIT_JE_MINUTE` / `_JE_STUNDE`)
entsprechend höher (Vorschlag 30 / 300), ebenso die Grenzen je Kennung für Meldungen und Team
beitreten. Ist der Deckel erreicht, sagt die Demo „Die Demo ist
für heute voll. Um 4 Uhr geht es weiter.“

## Betrieb

- **Stack:** eigene Compose-Datei `docker-compose-demo.yml` im Salt-State `gutgesagt` (neben
  `docker-compose-test.yml`), ausgewählt über das Pillar `compose_file`; dieselben fünf Dienste
  wie Test (Qdrant, PostgreSQL, Suchdienst, BFF, Frontend), mit `DEMO_MODUS=1` bzw.
  `SEMANTIC_SEARCH_DEMO_MODUS=1`, `USE_KEYCLOAK=false`, `ENABLE_MANAGED_AUTH=false` und einem
  eigenen `SEMANTIC_SEARCH_ACTOR_HASH_SECRET`. Gegenüber Test fehlen: Keycloak- und Mail-Werte,
  `ADMIN_USERS`, `STARTKONTEN`, `K_BEGRUESSUNG_AKTIV`, der `/config`-Mount und die
  `appsettings.json`.
- **State anpassen:** Der State legt die `appsettings.json` heute immer an und braucht dafür
  Keycloak-Werte im Pillar; für die Demo eine Bedingung, damit kein Keycloak-Secret auf den
  Demo-Host kommt. Der Reset-Timer ist ein neuer Block hinter einem Pillar-Schalter.
- **Zwei Adressen:** wie Test eine für die Oberfläche und eine für den BFF (`API_BASE_URL`),
  also zwei DNS-Namen und Zertifikate.
- **Host (E3):** eine eigene VM auf Proxmox. Der Test-Host kommt nicht in Frage, ohne den State
  umzubauen: Er legt genau einen Stack unter `/opt/gutgesagt` an, mit festen Container-Namen
  und festen Ports, und die NLI-Modelle von Test und Demo zusammen brauchen mehr Speicher, als
  ein Host für Test haben sollte.
- **URL:** Vorschlag `demo.gutgesagt.netzbegruenung.de` für die Oberfläche und
  `bff.demo.gutgesagt.netzbegruenung.de` für den BFF (E3), TLS und Reverse-Proxy wie bei Test,
  hinter demselben IPv4-Gateway.
- **Ressourcen** (Schätzung aus `docs/DEPLOYMENT.md`, vor dem Bestellen mit `docker stats` auf
  Test nachmessen): Suchdienst mit E5-Modell, spaCy und CharSplit (+0,5 GB) und NLI-Stufe
  (+1,2 GB, bis 2 GB beim Laden) rund 3 bis 4 GB, mit Bestätiger 2,2 GB mehr (E6); Qdrant,
  PostgreSQL, BFF und Frontend zusammen unter 1 GB bei der Größe des Datensatzes. Vorschlag:
  4 vCPU, 8 GB RAM, 40 GB Platte (Images mit Modellen sind mehrere GB groß).
- **Image-Stand (E4):** ein fester Release-Tag wie Produktion, nachgezogen wie dort.
- **Überwachung:** Erreichbarkeit wie bei Test, dazu der Exit-Code des Reset-Timers.

## Rechtliches: offene Fragen für Jura

1. **Impressum und Datenschutzerklärung der Demo:** reicht die Erklärung von Gut gesagt mit
   einem Abschnitt „Demo“, oder braucht die Demo eine eigene? Was die Demo verarbeitet:
   Zugriffsprotokolle und Tagespseudonym wie in Produktion, Texte, die Besucher:innen
   eingeben, bis zum nächsten Reset; keine Konten, keine Mails.
2. **Beiträge von Besucher:innen bis zum Reset:** Sie sind für alle Besucher:innen der Demo
   sichtbar, höchstens rund 24 Stunden. Wer ist verantwortlich, wenn dort etwas Rechtswidriges
   steht? Reicht eine Kontaktadresse im Impressum als Meldeweg, wenn die Rolle „Moderation“
   der Demo von jeder Person gespielt werden kann? Gelten die Nutzungsbedingungen, und muss die
   Rollenwahl auf sie verweisen?
3. **Einwilligungs-Dialoge in der Demo:** Die Demo-Personen haben Art.-9-Einwilligung und
   Zustimmung zu den Nutzungsbedingungen schon im Datensatz. Sollen die Dialoge (Art. 9,
   Nutzungsbedingungen, Team `team-2026-11-28`, Punkte) in der Demo trotzdem gezeigt werden,
   etwa mit dem Zusatz „In der Demo wird nichts über dich gespeichert“, oder verwirrt das, weil
   ein Klick dort keine echte Einwilligung ist?
4. **Freie Eingaben mit Personenbezug:** Reicht es, Name und Mail-Adresse im Meldeformular
   abzuschalten, oder braucht die Demo einen Hinweis an jedem Textfeld, keine echten Namen
   einzugeben?

## Bauplan

Reihenfolge: 1, dann 2, dann 3 bis 5 parallel, dann 6; 7 vor jedem öffentlichen Link.

| Nr. | Ticket | Abnahme |
|---|---|---|
| 1 | Schalter `DEMO_MODUS` und Startsperre in BFF und Suchdienst, Prüfung der Datenbank beim Start | Tests: jede Zeile der Tabelle „Startsperre“ bricht den Start ab und nennt den Namen, nie den Wert; `USE_KEYCLOAK` und `ENABLE_MANAGED_AUTH` ohne Wert sperren; Datenbank ohne Kommentar mit Daten sperrt; ohne Schalter startet alles wie bisher |
| 2 | Demo-Anmeldung im BFF: Anmelde-Route, Claims, Positivliste für `X-Is-Admin` nach Methode und Routenmuster, `demoModus` und `demoRolle` in `modes` und `user-info`, 409 für zerstörende Selbstaktionen, Abweisen von `auth_method=demo` und `demo_rolle` ohne Schalter | BFF-Tests: Moderation bekommt `X-Is-Admin: true` nur auf den Einträgen der Liste, auf `/api/v1/moderation/schalter`, `/api/v1/einladungen` und `DELETE /api/v1/moderation/content/statement/{id}` `false`; Mitglied nie; Demo-Cookie und Keycloak-Claim `demo_rolle` auf einem BFF ohne Schalter ohne Wirkung; Anmelde-Route ohne Schalter 409, nie 401 |
| 3 | Frontend: Rollenwahl und Route `/demo`, Demo-Pille, `AdminGuard` über `demoRolle`, Admin-Navigation nur „Moderation“ ohne Löschaufträge, Meldungen einer Person und „Aussage entfernen“, keine Zu-tun-Abfrage der Löschaufträge, ausgeblendete Funktionen, `X-Robots-Tag` und Linkvorschau im nginx | Komponententests; Screenshots beider Rollen hell und dunkel im PR |
| 4 | Postausgang (Demo): Tabelle, Versand umleiten, Seite; Suchdienst verwirft Name und Adresse von Meldenden | Tests: Meldung des Demo-Mitglieds mit Entscheidung erzeugt zwei Einträge im Postausgang und keine SMTP-Verbindung; ein POST ohne Anmeldung mit `melder_name` und `melder_email` speichert beides nicht |
| 5 | Demo-Datensatz und Reset-Befehl mit Datenbank-Sicherung | Integrationstest: Reset auf leerer Datenbank lädt den Datensatz, zweiter Reset ergibt denselben Stand, Reset auf einer Datenbank ohne Kommentar oder mit fremder Kennung bricht ab, ohne zu löschen |
| 6 | Salt: `docker-compose-demo.yml`, Bedingung für die `appsettings.json`, Reset-Timer als neuer Block, Pillar der Demo-VM; VM, zwei DNS-Namen, TLS | PR in Salt; nach dem Highstate zeigt die URL die Rollenwahl, auf dem Host liegt kein Keycloak-Secret, der Timer läuft einmal von Hand fehlerfrei |
| 7 | Rechtstexte der Demo nach den Antworten auf die Jura-Fragen | Antworten liegen vor; Impressum und Datenschutz der Demo verlinkt in der Rollenwahl |

## Offene Entscheidungen für den Maintainer

| Nr. | Frage | ⭐ Empfehlung | Alternativen |
|---|---|---|---|
| E1 | Wer ist man in der Demo? | ⭐ Feste Demo-Personen, geteilt von allen mit derselben Rolle; Meine Beiträge, Team und Sperrnachricht sind sofort gefüllt. Preis: zerstörende Selbstaktionen müssen gesperrt, Grenzen je Kennung angehoben werden; was die Moderation sperrt, ist bis 4 Uhr für alle gesperrt | (a) je Sitzung eine neue Demo-Person: eigener Tagesdeckel und eigene Einwilligungs-Dialoge, aber ohne Vorgeschichte und mehr Code; (b) Speichern nur vorgetäuscht: nichts von Besucher:innen sichtbar, aber die Demo zeigt nicht, was danach passiert |
| E2 | Wie wird „Moderation“ technisch? | ⭐ Nur in der Demo: Admin-Recht als Positivliste der Moderationspfade im BFF | (a) eine echte Rolle „Moderation“ für alle Instanzen, später mit Redaktion: größerer Umbau, eigene Entscheidung; (b) Demo-Moderation als voller Admin: zeigt Schalter und Einladungen, die in der Demo ins Leere laufen |
| E3 | Host und URL | ⭐ Eigene Proxmox-VM, `demo.gutgesagt.netzbegruenung.de` | (a) zweiter Stack auf dem Test-Host: State-Umbau, Speicher knapp; (b) `gutgesagt-demo.netzbegruenung.de`, im Muster von Test |
| E4 | Welcher Stand läuft? | ⭐ Release-Tag wie Produktion | `main` wie Test: neueste Funktionen, aber auch Unfertiges vor Publikum |
| E5 | Welche Schalter sind an? | ⭐ Wie in Produktion zum Stand des Datensatzes, im Datensatz festgehalten | (a) alle Pakete an: zeigt mehr, auch rechtlich nicht freigegebene Teile (`teams_oeffentlich`, `merkliste`); (b) alle aus: Demo zeigt weniger als Produktion |
| E6 | Modelle | ⭐ NLI-Stufe `an`, Bestätiger aus (spart 2,2 GB) | (a) wie Produktion mit Bestätiger; (b) NLI-Stufe `aus`: weniger Speicher, aber anderes Verhalten bei gleichen Aussagen als in Produktion |
| E7 | Weg in die Demo | ⭐ QR-Code und Links in Terminen; Link von `/mit-konto` erst nach den Jura-Antworten | (a) gleich von `/mit-konto` verlinken; (b) nie aus Produktion verlinken |
