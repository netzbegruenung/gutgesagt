# Verzeichnis der Verarbeitungstätigkeiten (Art. 30 DSGVO)

> **Entwurf, nicht juristisch geprüft, nicht beschlossen.** Keine Rechtsberatung. Führen muss das
> Verzeichnis der Verantwortliche (Art. 30 Abs. 1); dieser Entwurf leitet es aus Code und Doku
> ab, damit der Vorstand es übernehmen kann. Aussagen ohne Beleg im Repo stehen als **offen** da.

Stand 27.11.2026, Code `main` @ `bdc2093d` (letzter Tag `v0.9.14`). Grundlage sind die
Datenschutz-Folgenabschätzung ([`docs/DSFA.md`](./DSFA.md), Verarbeitungen V1 bis V22 in
Abschnitt 8.2) mit dem Nachtrag Spielgefühl
([`docs/DSFA_NACHTRAG_SPIELGEFUEHL.md`](./DSFA_NACHTRAG_SPIELGEFUEHL.md), V28 bis V31), das
Löschkonzept ([`docs/LOESCHKONZEPT.md`](./LOESCHKONZEPT.md), `LK`), die
Art.-9-Einwilligung ([`docs/ART9_EINWILLIGUNG.md`](./ART9_EINWILLIGUNG.md)) und die
Datenschutzerklärung (`mvp/frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.html`, `DSE`).
Die Datenschutzerklärung zitieren wir mit dem Titel ihres Abschnitts, das Löschkonzept ebenso.
Begriffe wie in [`GLOSSARY.md`](../GLOSSARY.md).

**Nachgezogen 16.12.2026 (#1048, Entwurf, nicht juristisch geprüft):** Seit der Schalter-Diät
(14.12.2026) haben viele Funktionen keinen Schalter mehr. Sie heißen hier **Basisfunktion** und
sind in jeder Fassung ab dieser Änderung in Betrieb; welche Fassung wo läuft, steht hier nicht.
Was Jura an ihre früheren Schalter geknüpft hat, gilt weiter: Die Bedingungen stehen in DSFA 8.7
und, wo hier eine Tätigkeit dazu steht, kurz unter „TOM“. Restrisiken, deren Einstufung am
ausgeschalteten Schalter hing, sind neu zu bewerten (DSFA 8.7). Zwölf Schalter gibt es, sechs Release-Schalter und sechs Instanz-Optionen (zweite Schalter-Diät 19.12.2026, dazu `uebung_wunsch`, `uebung_einreichen`, `fortschritt_zeile`, `formular_reiter`, der nichts Neues speichert, `themen_gemeinsam`, `mehr_auswertung` und `nach_und_nach`, der nichts Neues speichert; `ss/services/schalter_service.py`, `SCHALTER`); „gebaut,
ausgeschaltet“ heißt bei ihnen: von Haus aus aus, wirksam erst mit Obergrenze und Admin-Wert.
`ss/` = `mvp/backend/semantic-search-service/app/`.

**Warum ein Verzeichnis:** Die Ausnahme für Stellen unter 250 Beschäftigten (Art. 30 Abs. 5)
greift nicht: Gut gesagt verarbeitet Daten nach Art. 9 Abs. 1 (politische Meinung) und das nicht
nur gelegentlich.

**Pflege:** Wer eine Verarbeitung neu baut oder ändert, zieht im selben PR die DSFA (Abschnitt
8.2) und dieses Verzeichnis mit; Fristen stehen nur im Löschkonzept, hier steht der Verweis.

## Allgemeine Angaben (Art. 30 Abs. 1 lit. a, d, e, g)

- **Verantwortlicher:** NETZBEGRÜNUNG — Verein für grüne Netzkultur e. V., vertreten durch den
  Vorstand nach § 26 BGB. Anschrift, Registereintrag und Kontakt wie im Impressum und in der
  Datenschutzerklärung, Abschnitt „Verantwortlicher“ (Angaben aus
  `mvp/frontend/gutgesagt-frontend/src/app/shared/legal-entity.ts`).
  **Bewusste Lücke:** Dieses Verzeichnis liegt in einem öffentlichen Repository und nennt deshalb
  weder Namen noch Kontaktdaten. In der Fassung, die der Verein führt und der Aufsicht auf
  Anfrage vorlegt (Art. 30 Abs. 4), trägt er Name und Kontakt des Verantwortlichen und des
  Datenschutzbeauftragten selbst ein.
- **Gemeinsam Verantwortliche, Vertreter (Art. 27):** keine.
- **Datenschutzbeauftragter:** benannt; Kontakt wie in der Datenschutzerklärung, Abschnitt
  „Datenschutzbeauftragter“ (Angabe `DSB_KONTAKT` in
  `mvp/frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.ts`).
- **Empfänger, für alle Tätigkeiten gleich:**
  - verdigado eG als Auftragsverarbeiterin für Server, Anmeldedienst und Mailversand des
    Anmeldedienstes; laut Datenschutzerklärung mit der Hetzner Online GmbH als
    Unterauftragsverarbeiterin, Rechenzentrum in Deutschland (DSE „Wo deine Daten liegen“).
    **Offen:** ob ein AV-Vertrag nach Art. 28 Abs. 3 Gut gesagt mit Zweck, Datenarten (auch
    Art. 9) und Betroffenen erfasst, und welche Rolle Hetzner hat (DSFA 8.6, F1; #506).
  - SMTP-Server für Mails zu Meldungen und Entscheidungen, aus der Konfiguration
    (`smtp_host` in `mvp/backend/semantic-search-service/app/core/config.py`). In Produktion
    `mail.verdigado.net`; den Mailserver betreibt verdigado für Netzbegrünung (Maintainer
    19.12.2026, DSFA 8.6, F2). **Offen:** der AVV-Nachtrag für den Mailversand; bis dahin bleibt
    `update_mail` aus.
  - Intern: Admins der Plattform (Rolle aus dem Anmeldedienst oder der Liste `admin_users`,
    `docs/ARCHITECTURE.md`). **Offen:** wer Admin ist und wer Zugang zu Host, Datenbank und
    Konfiguration hat (DSFA 8.6, F4).
  - Keine Weitergabe an Dritte, keine Analysedienste, kein KI-Anbieter (DSE „Wo deine Daten
    liegen“, `CLAUDE.md` „Datenschutz — keine KI-Anbieter“).
- **Übermittlung in Drittländer (lit. e):** keine (DSE „Keine Übermittlung außerhalb der EU“).
  Bilder von fremden Servern lädt der Browser der Person erst nach Klick (DSE „Bilder von fremden
  Servern“, T11).
- **Technische und organisatorische Maßnahmen (lit. g, Art. 32 Abs. 1):** je Tätigkeit unter
  „TOM“ mit Verweis auf die Maßnahmen der DSFA. Für alle gelten:
  - Pseudonymisierung: In der Datenbank steht die Kennung des Kontos, kein Name und keine
    E-Mail-Adresse; Prüfwerte und Tagespseudonyme als HMAC, die Schlüssel der Prüfwerte und der
    Besucher nur im Arbeitsspeicher (DSFA V7, V9, V11).
  - Datenminimierung: Zähler statt Einzelzeilen, wo möglich (DSFA 8.5).
  - Automatische Löschung nach Fristen durch einen täglichen Task (LK „Fristen“), Löschen einer
    Person von Hand nach dem Löschkonzept (LK „Ablauf“).
  - Zugriffsschutz: Kennungen, Meldungen und Muster-Hinweise nur für Admins; Mitwirkung nur mit
    Art.-9-Einwilligung, durch einen Test abgesichert (`docs/ART9_EINWILLIGUNG.md` „Sperren“).
  - Protokolle der Anwendung ohne Suchtexte und mit gekürzter Kennung (LK „Was nicht gelöscht
    wird“).
  - Sicherungen täglich, 7 Tages- und 4 Wochenstände (`mvp/scripts/backup/backup.sh`).
  - **Offen:** Verschlüsselung der Sicherungen (das Skript verschlüsselt nicht; DSFA 8.6, F3),
    Rollen- und Zugriffskonzept (F4), Frist der Protokolle am Host (F6).

## Verarbeitungstätigkeiten (Art. 30 Abs. 1 lit. b, c, d, f)

Rechtsgrundlagen wie in der Datenschutzerklärung; juristisch geprüft hat sie niemand (#296).
„Art.-9-Einwilligung“ heißt Art. 9 Abs. 2 lit. a DSGVO, eingeholt nach dem ersten Anmelden
(`docs/ART9_EINWILLIGUNG.md`).

### T1 Konten, Anmeldung und Anzeigename

- **Zweck:** Anmelden, Mitwirkung einem Konto zuordnen, Anzeigename an Beiträgen; Konten auf
  Einladung einrichten; Bedienung im Browser.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b (Konto, Einladung, Beta-Zugang), lit. f
  (Anzeigename, Missbrauchsabwehr bei Einladungen); § 25 Abs. 2 TDDDG für
  Einträge im Browser.
- **Betroffene:** Mitglieder der Netzbegrünung mit Netzbegrünung-Login, Personen mit Konto aus
  einer Einladung, Personen mit Beta-Zugang.
- **Daten:** Kennung, Anzeigename (Vorname und Initial); Kennung, E-Mail-Adresse und Name im
  verschlüsselten Anmelde-Cookie; bei Konten aus Einladungen im Anmeldedienst E-Mail-Adresse,
  Vor- und Nachname und Passwort-Hash (DSE „Konto aus einer Einladung“); in der Plattform die
  Zustimmung zu den Nutzungsbedingungen (Kennung, Zeitpunkt, Stand) und das Archiv der bis zur
  Umstellung im Anmeldedienst gespeicherten Zustimmungszeitpunkte; beim Beta-Zugang E-Mail-Adresse, Anzeigename und Prüfsumme des
  Passworts in einer Konfigurationsdatei; Anmelde-Cookie; an Einladungen nur Zähler und Notiz, bei
  einem Teamlink dazu Teamname, Motiv, Saison und Teamart, bei einem Team nach Gruppe der Tag
  der schriftlichen Zustimmung der Gruppenleitung ohne Namen (Mitgliedschaften unter T13).
  Wird beim Einlösen eines Teamlinks ein Konto neu angelegt, an diesem Konto eine offene
  Team-Einladung (Kennung, Code der Einladung, Ablauftag; bis zur Antwort, höchstens 14 Tage, spätestens am 15. Tag gelöscht,
  LK „Fristen“; lit. b; ADR 0008); im Browser der Code, drei Tage gültig, abgelaufen beim
  nächsten Aufruf der Einladung gelöscht.
  Im Browser bis zum Tabschluss, höchstens eine Stunde, ein angefangener Kommentar mit Prüfwert
  des Kontos (DSE „Weitere Einträge“, E1). Nach „Konto löschen“ in der App der Löschantrag
  (Kennung, beantragt am, Frist; LK „Konto löschen in der App“) bis zur Kontolöschung, danach
  ohne Kennung als Nachweis (beantragt, Frist, erledigt) 365 Tage; zurückgezogen nur der Tag
  des Rückzugs ohne Kennung, 365 Tage.
  Schon das Konto kann eine politische Nähe erkennen lassen (Art. 9).
- **Konten zusammenführen (Jura 16.12.2026):** Zusammenführen zweier Konten derselben Person
  auf ihren Wunsch (Admin); Art. 6 Abs. 1 lit. b, Art. 9 Abs. 2 lit. a; die Quelle wird
  deaktiviert und nach 14 Tagen gelöscht.
- **Empfänger:** wie oben; der Anzeigename ist für andere Angemeldete sichtbar, nicht für
  Besucher.
- **Fristen:** LK „Fristen“ (nie benutzte Konten aus Einladungen) und „Ablauf“
  (Kontolöschung); LK „Fristen außerhalb des täglichen Tasks“: Anmelde-Cookie 14 Tage nach
  letzter Nutzung, Beta-Zugänge bis von Hand entfernt.
- **TOM:** DSFA V1, V15, V19, V21. **Offen:** Anzeigename entsteht vor der
  Art.-9-Einwilligung (DSFA V1, Abschnitt 4).
- **Blockieren** (gebaut, ausgeschaltet; Jura-Kurzprüfung 10.12.2026, DSFA V36): Daten
  Kennung, blockierte Kennung, Zeitpunkt (Tabelle `blockierungen`); Zweck nur das Ausblenden
  für die blockierende Person, auch in den nur ihr gezeigten Zahlen und Hinweisen; keine
  Moderation, keine Rangliste, nichts für andere, keine Liste für Admins (Jura 23.12.2026);
  Rechtsgrundlage Art. 6 Abs. 1 lit. b (blockierende Person), lit. f (blockierte Person);
  Empfänger nur die blockierende Person, die blockierte erfährt nichts; Fristen wie LK
  „Fristen“ (Aufheben, Konto einer der beiden Seiten, Schalter länger als drei Monate aus);
  TOM hinter dem Schalter `blockieren` (Standard aus), nur über die eigene Kennung erreichbar.

### T2 Einwilligungen

- **Zweck:** Rechtsgrundlage der Mitwirkung einholen und nachweisen; gesonderte Zustimmung zur
  Sichtbarkeit der Meilenstein-Abzeichen; Zustimmung zu den Nutzungsbedingungen (auf derselben
  Seite, eigenes Häkchen) nachweisen.
- **Rechtsgrundlage:** Art. 9 Abs. 2 lit. a, Nachweis nach Art. 7 Abs. 1; für die
  Abzeichen Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a; für die Zustimmung zu den
  Nutzungsbedingungen Art. 6 Abs. 1 lit. b.
- **Betroffene:** angemeldete Personen.
- **Daten:** Kennung, Zeitpunkt, Kennung des Wortlauts, Zeitpunkt des Widerrufs; je Antwort zur
  Sichtbarkeit Kennung, Ja/Nein, Wortlaut, Zeitpunkt; je Widerruf ein Löschauftrag mit Kennung,
  Zeitpunkt, Frist und Zeitpunkt der Ausführung; je Zustimmung zu den Nutzungsbedingungen
  Kennung, Zeitpunkt und Stand (`nutzungsbedingungen_zustimmungen`). Beim Löschablauf mit
  Selbstbedienung je Anlass (Widerruf, Konto) Kennung, Fassung der Zustimmung, Zeitpunkt, Zahl
  ganz gelöschter und behaltener Texte und bis zum Ausführen je behaltenem Text ein Prüfwert
  (`loesch_bestaetigungen`), die Zahl der von Admins gelöschten Texte je Auftrag
  (`loesch_admin_zaehler`) und ein Vermerk ohne Kennung (`loesch_vermerke`, 365 Tage).
  Über den Löschauftrag desselben Tages kann er zuordenbar sein; beide werden nach 365 Tagen gelöscht.
  Rechtsgrundlage für erkennbare Texte, die stehen bleiben sollen: Art. 6 Abs. 1 lit. a und Art. 9
  Abs. 2 lit. a (LK „Selbstbedienung“).
- **Empfänger:** wie oben, nur Admins in der Datenbank; beim Durchsehen ohne Bestätigung lesen
  Admins die Texte der Person in der App.
- **Fristen:** solange das Konto besteht, auch widerrufene (LK „Ablauf“, Schritt 2; für die
  Abzeichen auch LK „Fristen“); Löschaufträge offen bis zur Ausführung, erledigte nach LK
  „Fristen“, alle mit dem Konto.
- **TOM:** DSFA V2, V22. Mit #658 löscht ein Widerruf die Stimmen der Person (T4). Für Beiträge,
  Einwürfe und Sätze legt er einen Löschauftrag an, den ein Admin binnen sieben Tagen ausführt
  (DSFA V2, R9, Maßnahme R9b); bis dahin behalten sie ihren Personenbezug.

### T3 Beiträge, Einwürfe und Gegenlesen

- **Zweck:** durchsuchbarer Bestand an Argumenten, Rohmaterial im Fangkorb, Herkunft und
  Änderungsverlauf nachvollziehen; beim Schreiben Anmerkungen, Sprachhinweis und
  Kürzungsvorschlag zeigen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, lit. f für Herkunft und Änderungsverlauf;
  zusätzlich Art.-9-Einwilligung. Gegenlesen, Sprachhinweis und Kürzungsvorschlag:
  lit. b, ohne Speicherung, nur mit Art.-9-Einwilligung.
- **Betroffene:** Mitwirkende; Dritte, die in Beiträgen, Links oder „Gepostet von“ genannt
  sind.
- **Daten:** Text, Kennung von Autor und letzter Änderung, Zeitpunkte, Änderungsverlauf ohne
  alten Wortlaut, Kennung des CC0-Hinweises; Einwürfe mit Hinweis, Link, Weg, bis zu zwei Themen und Kennungen der
  einwerfenden Person und der Personen mit Sätzen; Kontoname des ursprünglichen Posters. Daten
  Dritter, auch deren politische Zuordnung.
- **Empfänger:** Beiträge für alle, auch Besucher; der Anzeigename daran nur für Angemeldete;
  Einwürfe nur für Angemeldete; Beitragsseite für Angemeldete; wegen CC0 darf jede Person
  Beiträge weiterverwenden. Satz-Feed (Basisfunktion ohne Schalter):
  Besucher:innen (nur Satz), wenn die Autorin ihn freigegeben hat, ohne Namen, Link oder
  Einwurf (DSFA V33).
- **Fristen:** LK „Fristen“ (gelöschte Beiträge, Einwürfe) und LK „Zwei Wege, einen Beitrag zu
  löschen“; Beiträge ohne Frist. Bei Kontolöschung werden Beiträge anonymisiert (LK „Ablauf“,
  Schritt 3), Sätze an fremden Einwürfen bekommen einen Platzhalter, eigene Einwürfe werden
  gelöscht (Schritt 2); dasselbe mit dem Löschauftrag nach einem Widerruf der Art.-9-Einwilligung
  (T2), dann bleibt das Konto.
- **Fundstück-Feature (Jura-Akte 17.12.2026):** Art am Einwurf (Goldnugget oder Braunbrocken).
  Braunbrocken enthalten Text und Link Dritter: nur für Angemeldete, nie öffentlich, nicht in der
  Suche und nicht in einer Teilen-Vorschau; „verdeckt bis Zeigen“ gilt nur in der Oberfläche.
  Grundlage für die Dritten: Art. 6 Abs. 1 lit. f, bei politischen Aussagen Art. 9 Abs. 2 lit. e;
  Information nach Art. 14 Abs. 5 lit. b über die DSE, Widerspruch nach Art. 21 an die
  Kontaktadresse (Abwägung DSFA V3/R3). **Wege:** Welchen Weg eine Person wählt, wird nicht
  gespeichert, Ausnahme Antworten (ein normaler Beitrag mit der Person als Autorin, T2);
  „Ignoriert“ ist ein Zustand des Braunbrockens ohne Person, die Einwurf-ID des Wegs steht nicht
  in der Adresse. Wir zählen ignorierte Braunbrocken je Monat, ohne Namen und ohne Bezug zur
  Person; Zahlen unter zehn zeigen wir in keiner Ansicht, nur abgeschlossene Monate. Diese
  Zahlen bleiben nach der Löschfrist des Einwurfs bestehen (`braunbrocken_wege_summen`: Monat,
  Weg, Anzahl, für alle fünf Wege). Es zählt nur der erste Tipp je Ansicht. Drossel je
  Person: Ignorieren 20, Wege laden 60 in 10 Minuten, nur Arbeitsspeicher (#1148). Damit niemand allein die Schwelle von zehn erreicht, hält der Arbeitsspeicher je Kennung bis zum Monatsende, wie oft sie
  mitgezählt wurde, ohne Weg und Einwurf (#1148). **Antworten** (Sebastian 18.12.2026): führt ins
  normale Beitragsformular, die Themen des Braunbrockens vorausgewählt, das Aussagefeld leer mit
  dem Hinweis „in deinen Worten“; das Zitat kommt weder ins Formular noch in die Adresse. Aussage
  und Antwort entstehen in einem Schritt als Beitrag (T2: Gegenlesen, Sichtbarkeit, Fristen,
  Löschkommando wie bei jedem Beitrag), ohne Wartezeit; gibt es eine ähnliche Aussage, hängt die
  Antwort dort. Keine Verknüpfung mit dem Braunbrocken, keine eigene Tabelle. Die Aussage enthält
  keine Angabe zu einer bestimmten Person und bleibt nach einem Widerspruch gegen den Einwurf. Der Vorschlag
  eines Wegs kommt aus einer festen Regel auf eigenem Server und wird nicht gespeichert; die Suche
  nach Antworten zum Übertönen läuft ohne Suchprotokoll. Melden und Anzeigen verlinken nur nach
  außen, es werden keine Daten übermittelt. „Dazu passt ein Fundstück“ nur mit Schalter
  `fund_als_herkunft` (aus): Verknüpfung, Kennung, Zeitpunkt, lösbar. Rechtsgrundlage für die
  Mitwirkenden wie oben: lit. b plus Art.-9-Einwilligung; Punkte nur fürs Ablegen und die
  angelegte Aussage, mit der Punkte-Einwilligung (T16, Fassungen spielgefuehl-2026-12-18 und -12-23). Fristen
  LK „Fristen“.
- **TOM:** DSFA V3, V4, V20. Satz-Feed (Jura 09.12.2026, gilt weiter): Die Wartezeit vor dem
  Erscheinen bleibt; „Melden“ ist bedient, auf Meldungen reagiert jemand binnen weniger Tage; eine
  tägliche Durchsicht der Warteschlange ist empfohlen, keine Pflicht. Restrisiko neu zu bewerten
  (DSFA R11). **Offen:** Information der Dritten nach Art. 14 (DSFA V3, R3).

### T4 Bewertungen und Güte

- **Zweck:** Beiträge nach Brauchbarkeit sortieren, Güte im Siegel zeigen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, zusätzlich Art.-9-Einwilligung.
- **Betroffene:** angemeldete Personen, die bewerten.
- **Daten:** Kennung, Beitrag, Richtung, Zeitpunkt; Güte und Summen nicht gespeichert.
- **Empfänger:** Summen und Güte für alle ab drei Stimmenden; Einzelstimmen nur Admins in der
  Datenbank.
- **Fristen:** LK „Fristen“ (Stimmen); mit #658 zusätzlich sofort beim Widerruf der
  Art.-9-Einwilligung.
- **TOM:** DSFA V5 (M5), R8.

### T5 Suche und Messung der Suche

- **Zweck:** Bestand aufbauen aus dem, was gesucht wird; Personen pro Tag zählen, die suchen;
  erkennen, wo Antworten fehlen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f. Für das Tagespseudonym der Besucher **offen**
  mit § 25 TDDDG (DSFA V7, Abschnitt 6, Frage 3).
- **Betroffene:** alle, die suchen, angemeldet oder nicht; Dritte, die in Suchtexten genannt
  sind.
- **Daten:** Suchtext als Aussage ohne Autor; Suchereignisse mit Tag, Trefferzahl und
  Tagespseudonym (Besucher: aus Anschluss und Tag, ohne User-Agent; Angemeldete: aus Kennung und
  Tag); je Aussage und Woche Zahl der Suchen und Personen ohne Treffer.
- **Empfänger:** unbeantwortete Suchanfragen für alle, sobald jemand antwortet oder, wenn zwei
  Personen ohne Treffer danach suchten, nach Freigabe durch Admins (Vormoderation seit
  13.11.2026); Zähler für Angemeldete und Admins.
- **Fristen:** LK „Fristen“ (Suchereignisse bis zum Ende ihres Tages, dann zu Tageszählern
  verdichtet) und „Was nicht gelöscht wird“ (Suchanfragen als Aussage, Suchen ohne Treffer).
- **TOM:** DSFA V6, V7, V8. **Offen:** Schlüssel des Pseudonyms der Angemeldeten in Produktion
  gesetzt (DSFA 8.6, F5).

### T6 Messung der Nutzung und Rückmeldungen

- **Zweck:** erkennen, welche Beiträge gebraucht werden; Mitwirkenden zeigen, dass ihre Beiträge
  helfen; Zahl der Menschen je Woche, die nach dem Kopieren „Ja, gepostet“ melden.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f; für „Ja, gepostet“ zusätzlich
  Art.-9-Einwilligung.
- **Betroffene:** alle, die kopieren oder teilen; Mitwirkende, deren Beiträge genutzt werden.
- **Daten:** Nutzungsereignisse ohne Kennung (Beitrag, Art, Zeitpunkt, Geräteklasse, Fassung);
  Prüfwert der entdoppelten Nutzung; je Kennung zwei Zählerstände für die Rückmeldung (Nutzung für „Neu:“, was bei Eigenem neu ist; Einwürfe anderer; kein Zeitpunkt, aus dem Einwurf-Stand und `raw_inputs.created_at` nur grob ableitbar, für Admins mit DB-Zugriff; zwei weitere Zahlen über 7 Tage nur beim Besuch berechnet, nicht gespeichert, #741; dazu eine dritte: neue Antworten anderer auf eigene Aussagen, ebenso nur berechnet, und die Liste „Meine Aussagen“ nur für die Person selbst, #760); je Person und
  Woche ein Prüfwert „Ja, gepostet“, danach nur die Zahl der Woche.
- **Empfänger:** Zähler an der Karte für alle; die Rückmeldung nur für die Person; Zahlen je
  Woche für Admins.
- **Fristen:** LK „Fristen“ (Prüfwerte, „Ja, gepostet“); Nutzungsereignisse 90 Tage als
  Einzelzeilen, danach nur Zähler je Beitrag (LK „Fristen außerhalb des täglichen Tasks“;
  `usage_retention_days` in `mvp/backend/semantic-search-service/app/core/config.py`, wirkt
  über den abschaltbaren Bereinigungsjob, Standard an; DSE „Verwendung von Beiträgen“); Zahl
  Zählerstände für die Rückmeldung bis zur Kontolöschung (LK „Ablauf“, Schritt 2).
- **TOM:** DSFA V9, V9a, V10. „Ja, gepostet“ ist Basisfunktion ohne Schalter; ohne Konto mit Not-Aus
  `SEMANTIC_SEARCH_GEPOSTET_OHNE_KONTO_AKTIV`.

### T7 Punkte, Meilensteine, Abzeichen und Muster-Hinweise (Altmodell, abgelöst durch T16 und T18)

Seit dem 14.12.2026 gilt immer das Spielgefühl (T16, T18). Die Einwilligung „Punkte und
Meilensteine“ und die Frage nach der Sichtbarkeit der Abzeichen stellt die App nicht mehr, ein
Abzeichen am Namen gibt es nicht. Verarbeitet werden hier nur noch die gespeicherten Antworten
als Nachweis (LK „Fristen“). Die Punkte unten beschreiben das Altmodell.

- **Zweck:** Wirkung der Mitwirkung zeigen, Anerkennung sichtbar machen, Punkte gegen Absprachen
  schützen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a über die eigene, freiwillige
  Einwilligung „Punkte und Meilensteine“ (`punkte_einwilligung`, #351), getrennt von der
  Art.-9-Einwilligung zum Beitragen (seit deren Wortlaut `2026-11-13`, Entscheidung Maintainer
  13.11.2026; Kopplungsverbot, Art. 7 Abs. 4); Sichtbarkeit der Abzeichen mit gesonderter
  Zustimmung (T2).
- **Betroffene:** angemeldete Personen mit Einwilligung „Punkte und Meilensteine“, ohne
  Startkonten; Muster-Hinweise nur, wenn beide Konten eingewilligt haben.
- **Daten:** Punkte und Meilensteine nicht gespeichert, bei jedem Abruf berechnet, seit
  20.11.2026 auch aus den eigenen Bewertungen (T4) je Tag; Paar-Prüfwerte; Muster-Hinweise mit zwei Kennungen; je Antwort auf die Einwilligung eine
  Zeile mit Kennung, ja/nein, Wortlaut und Zeitpunkt.
- **Empfänger:** Punkte nur für die Person; Abzeichen für andere Angemeldete mit Zustimmung;
  Muster-Hinweise nur für Admins.
- **Fristen:** LK „Fristen“ (Paar-Prüfwerte, Muster-Hinweise, Abzeichen).
- **TOM:** DSFA Abschnitt 3, V11, V22. Eigene Einwilligung „Punkte und Meilensteine“ gebaut (#668,
  `PUNKTE_EINWILLIGUNG_GEBAUT`). Die früheren Schalter
  `punkte_aktiv` und `abzeichen_sichtbar_aktiv` gibt es nicht mehr; es gelten T16 (Punkte,
  Rangliste) und T18 (Muster-Hinweise).

### T8 Meldungen, Sperren und Widerspruch

- **Zweck:** gemeldete Inhalte prüfen, Entscheidungen mitteilen, Widerspruch prüfen (DSA).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. c mit Art. 16, 17 und 20 DSA; lit. f für
  Rate-Limit und Tagespseudonym.
- **Betroffene:** meldende Personen, angemeldet oder nicht; Autorinnen und Autoren gemeldeter
  oder gesperrter Beiträge; Admins.
- **Daten:** Beitrag, Grund, Freitext, Erklärung guten Glaubens, freiwillig Name und
  E-Mail-Adresse, Kennung oder Tagespseudonym, Bearbeitungsvermerk, Nachricht an die meldende
  Person (16.12.2026); Sperrgrund, Begründung, Kennungen, Widerspruch, Prüfergebnis.
- **Empfänger:** Admins; Mails an die meldende Person über den SMTP-Server (siehe oben); die
  Entscheidung an die betroffene Person.
- **Fristen:** LK „Fristen“ (Meldungen, Sperren, Tagespseudonym an Meldungen).
- **TOM:** DSFA V12, V13; Auskunft und Löschung für Personen ohne Konto über „Nach Person“
  (LK „Fristen“, Meldungen).

### T9 Feedback

- **Zweck:** Plattform verbessern, auf Feedback antworten; beim Einladungswunsch freiwillig: woher die Person Gut gesagt kennt
  (Frage „Woher kennst du uns?“, Jura 23.12.2026).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f; zeigt die freiwillige Antwort beim Einladungswunsch die
  politische Meinung oder Nähe, ausdrückliche Einwilligung (Art. 9 Abs. 2 lit. a).
- **Betroffene:** Personen, die Feedback geben.
- **Daten:** Text, freiwillige Kontaktangabe, Tag, bei ‚Melden‘ an einer Karte (‚Fehler oder Idee‘) Kennung und Art des
  Beitrags oder der Aussage; keine Kennung der Person.
- **Empfänger:** Admins.
- **Fristen:** LK „Feedback“.
- **TOM:** DSFA V14.
- **Einladung zur Nutzerumfrage (Entwurf; nur mit hinterlegtem Link):** Link zu einer Umfrage
  außerhalb der App, ohne Angaben zur Person und ohne Referrer; beim Öffnen gehen IP-Adresse und
  Browserangaben an den Umfrageanbieter. Die Umfrage selbst gehört nicht zu dieser Tätigkeit. Im
  Browser nach „✕“ oder Klick auf den Link nur der erste Tag der Umfragerunde, und nur, solange
  das Zeitfenster der Zeile läuft (LK „Fristen“, § 25 Abs. 2 Nr. 2 TDDDG, Prüfung offen); nichts
  geht an den Server.

### T9a Suchrückmeldung (Entwurf 30.11.2026)

- **Zweck:** die Suche verbessern: Fehltreffer erkennen, Gewichtung und Schwellen prüfen,
  fehlende Antworten finden („Passt nicht zu meiner Suche“, „Nichts Passendes dabei?“).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f.
- **Betroffene:** alle, die suchen und eine Rückmeldung schicken, angemeldet oder nicht; Dritte,
  die in Such- oder Freitext genannt sind.
- **Daten:** Suchtext, erkannte Aussage (ID und Wortlaut), Themenfilter, gezeigte Treffer
  (Beitrags-IDs mit Reihenfolge, Gruppe und Ähnlichkeitswert), markierter Treffer oder „nichts
  passend“, optionaler Freitext (höchstens 300 Zeichen), Tag; keine Kennung, kein Pseudonym,
  keine IP-Adresse.
- **Empfänger:** Admins.
- **Fristen:** 90 Tage, LK „Suchrückmeldung“.
- **TOM:** DSFA V32; Rate-Limit je Adresse nur im Arbeitsspeicher; Not-Aus
  `SEMANTIC_SEARCH_SUCHE_RUECKMELDUNG_AKTIV`.

### T10 Betrieb: Protokolle, Sicherungen, Schutz vor Missbrauch

- **Zweck:** Betrieb, Fehlersuche, Abwehr von Angriffen und Überlastung, Wiederherstellung.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (DSE „Protokolldateien“); Sicherungen teilen die
  Rechtsgrundlage der gesicherten Daten und dienen Art. 32 Abs. 1 lit. c.
- **Betroffene:** alle, die die Plattform aufrufen.
- **Daten:** im vorgelagerten Webserver volle IP-Adresse, Zeitpunkt, aufgerufene Adresse,
  verweisende Seite, Angaben zu Browser und Betriebssystem (User-Agent); im Webserver der
  Anwendung Zeitpunkt, aufgerufene Seite ohne Suchtext, Ergebnis und User-Agent, ohne die
  IP-Adresse der Person und ohne verweisende Seite, für Suchen keine Zeile (DSE „Zugriffe
  innerhalb der Anwendung“); in den Protokollen der Anwendung gekürzte Kennung ohne Suchtext; für Rate-Limits gekürzte Adresse oder Kennung nur im
  Arbeitsspeicher; in Sicherungen alle Datenbanken.
- **Empfänger:** wie oben (Betrieb bei der Auftragsverarbeiterin).
- **Fristen:** LK „Fristen außerhalb des täglichen Tasks“: vorgelagerter Webserver 14 Tage,
  Rate-Limits höchstens etwa 16 Minuten, Sicherungen bis zu 28 Tage. **Offen:** Protokolle der Anwendung und des Frontend-nginx haben in Produktion keine
  Frist (DSFA V16, 8.6, F6; #485, #336).
- **TOM:** DSFA V16, V17, V18. **Offen:** Verschlüsselung der Sicherungen (DSFA 8.6, F3).

### T11 Bilder von fremden Servern

- **Zweck:** ein Bild zeigen, das in einem Beitrag über eine Adresse eingebunden ist.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (DSE „Bilder von fremden Servern“).
- **Betroffene:** alle, die ein solches Bild laden, angemeldet oder nicht.
- **Daten:** IP-Adresse und Angaben zum Browser, die der Browser beim Laden an den fremden
  Server schickt; bei Gut gesagt wird der Klick nicht gespeichert.
- **Empfänger:** der Betreiber des fremden Servers, den die einstellende Person eingetragen hat;
  welcher, steht vorher nicht fest. Der Browser der Person spricht ihn direkt an; dass er außerhalb
  der EU sitzt, ist nicht ausgeschlossen (lit. e oben).
- **Fristen:** bei Gut gesagt keine Speicherung; beim fremden Server unbekannt.
- **TOM:** Platzhalter „Bild laden“, das Bild lädt erst nach Klick und nur für dieses eine Bild;
  der Klick wird nicht gemerkt (DSE „Bilder von fremden Servern“).

### T12 Herkunft prüfen (Basisfunktion mit Not-Aus)

- **Zweck:** tote oder umgezogene Links unter „Herkunft“ für Admins auflisten (#759).
- **Personenbezug:** keiner. Der Dienst ruft die Adressen der Herkünfte nachts selbst ab, ohne
  Bezug zu einer Person: kein Cookie, ein User-Agent nur mit dem Namen des Werkzeugs
  (`GutGesagt-Herkunftspruefung/1.0`). Der fremde Server sieht die IP-Adresse des Servers von
  Gut gesagt, nicht die einer Person. Gespeichert werden Adresse, Ergebnis, Status, Ziel und
  Zeitpunkte (`herkunft_pruefung`), ohne Kennung oder Beitrag.
- **TOM:** Not-Aus `SEMANTIC_SEARCH_HERKUNFT_PRUEFEN_AKTIV` (Standard an); nur http/https, keine internen Adressen,
  auch nicht nach Weiterleitungen (`utils/sicherer_abruf.py`); höchstens ein Abruf je Sekunde.
  Als Eintrag geführt, weil der Dienst damit fremde Server anspricht.

### T13 Teams über Einladungen (Basisfunktion ohne Schalter)

- **Zweck:** der Person zeigen, in welchen Teams sie dabei ist, und die Nummer im Team vergeben
  (GLOSSARY „Team“, „Teamlink“, „Mitgliedschaft“, „Saison“); mit derselben Einwilligung die
  Zahl der Beiträge, Bewertungen und Kommentare und der Meldungen „Ja, gepostet“ in eine Summe
  des Teams einbeziehen (T17); mit eigener, zweiter Einwilligung
  die Teams der aktuellen Saison am Anzeigenamen zeigen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a über eine eigene,
  ausdrückliche Einwilligung je Team (Wortlaut `team-2026-11-28`, vorher `team-2026-11-26`, Knopf „Ja, speichert, dass ich
  im Team X bin“, gleichwertig „Nein, ohne Team weiter“), getrennt von der Art.-9-Einwilligung
  und von „Punkte und Meilensteine“; für die Anzeige am Namen eine zweite, eigene Einwilligung
  (`team-oeffentlich-2026-12-09`, vorher `-2026-11-25`; Jura
  09.12.2026). DSE „Teams“.
- **Betroffene:** angemeldete Personen, die über einen Teamlink beitreten und einwilligen, auch
  nach dem Anlegen eines Kontos über den Link. Vor dem Ja steht an einem neu angelegten Konto
  nur die offene Team-Einladung (T1, ADR 0008), ohne Teamname und in keiner Zahl.
- **Daten:** je Mitgliedschaft Kennung, Teamname, Motiv (aus einer festen Liste ohne Symbole
  zu Religion, Gesundheit, Sexualität oder Herkunft), Saison, laufende Nummer, Tag des
  Beitritts, Kennung des Wortlauts und Zeitpunkt der Einwilligung (`team_mitgliedschaften`),
  ohne Bezug zur Einladung; je Konto die jüngste Antwort auf die Anzeige am Namen
  (`team_oeffentlich`); Zähler je Team und Saison ohne Kennung (`team_nummern`); die aktuelle
  Saison mit der Kennung des ändernden Admins (`einstellungen`). Zusammen mit dem Teamnamen
  kann die Mitgliedschaft auf politische Haltung und Ort schließen lassen (Art. 9).
- **Empfänger:** die Person selbst („Meine Teams“); Admins nur die Zahl der Mitglieder je
  Team, keine Liste, kein Export, keine API; am Namen für andere Angemeldete nur mit
  zweiter Einwilligung, Besucher nie; die Summe des Teams (T17) nur Mitglieder des Teams, nur für abgeschlossene Wochen, erst ab fünf Einwilligenden,
  gerundet und ohne Namen.
- **Fristen:** LK „Teams“ und „Fristen“: „Team verlassen“ löscht sofort, die Kontolöschung
  alle Mitgliedschaften (LK „Ablauf“, Schritt 2); Sicherungskopien bis zu ihrem Ablauf.
- **TOM:** DSFA-Nachtrag „Teams“. Teams und ihre Anzeige am Namen haben keinen Schalter mehr.
  Gilt weiter (Jura 09.12.2026): Anzeige am Namen nur mit der eigenen Einwilligung und nur für
  Angemeldete, die DSE zeigt den Absatz unter „Teams“; der Rat der Datenschutzbeauftragten geht mit
  der DSFA mit. Restrisiko neu zu bewerten (DSFA R10). Teamnamen nach Anlass, Ort oder Saison oder, als Team
  nach Gruppe, nach einer Gruppe, die öffentlich unter diesem Namen auftritt, mit vorheriger
  schriftlicher, widerruflicher Zustimmung der Gruppenleitung (Tag der Zustimmung an der
  Einladung, nur für Admins; nach Widerruf wird das Team neutral umbenannt, im Admin-Dashboard
  mit „Team umbenennen“; ein Team nach Anlass mit dem Namen der Gruppe wird nach ihrer
  Zustimmung ohne neue Ja-Frage zum Team nach Gruppe, die Mitglieder sehen einmal einen Hinweis);
  die Gruppe bekommt nie Namen, Listen oder
  eigene Zahlen und steuert nichts; keine Namen, die eine weitere besondere Kategorie erkennen
  lassen (Hinweis im Admin-Formular, GLOSSARY „Team“). Keine Nummer am Namen.

### T14 Merkliste (Basisfunktion ohne Schalter)

- **Zweck:** Beiträge, die eine Person öfter braucht, für sie selbst vormerken und unter „Meine
  Antworten“, „Gemerkt“ wiederfinden (#758).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, zusätzlich Art.-9-Einwilligung: Was jemand merkt,
  kann politische Meinungen erkennen lassen. Ohne Einwilligung kein Merken (403). Jura
  09.12.2026: gedeckt von der Art.-9-Einwilligung ohne eigene Kennung (nur selbst sichtbar,
  beim Widerruf gelöscht); die nächste Fassung nennt „was ich mir merke“ (#976). DSE
  „Bewertungen“.
- **Betroffene:** angemeldete Personen, die etwas merken.
- **Daten:** Kennung, Beitrag, Zeitpunkt des letzten Merkens (Tabelle `merkliste`).
- **Empfänger:** nur die Person selbst; keine Zähler für andere. Admins nur in der Datenbank.
- **Fristen:** LK „Fristen“: bis die Person den Eintrag entfernt, mit dem Konto, sofort beim
  Widerruf der Art.-9-Einwilligung und mit dem endgültig entfernten Beitrag. Ausnahme: Wird der
  Beitrag beim Widerruf oder bei der Kontolöschung der Person, die ihn geschrieben hat, ganz
  gelöscht, bleibt der Eintrag als „nicht mehr da“ stehen, bis die merkende Person ihn entfernt;
  höchstens 500 Einträge je Person.
- **TOM:** nur über die eigene Kennung aus der Anmeldung erreichbar (`X-User`, #284). Gilt weiter
  (Jura 09.12.2026): nur selbst sichtbar, nur mit Art.-9-Einwilligung, beim Widerruf gelöscht.

### T15 Seitenaufrufe je Seite und Tag (Basisfunktion ohne Schalter)

- **Zweck:** zählen, wie oft Seiten und Beiträge gelesen werden, auch ohne Suche (#761).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (Jura 09.12.2026). § 25 TDDDG greift nicht: nichts im
  Endgerät, keine Besucher. Gezählt wird am Server aus Abrufen, die die App ohnehin macht; der
  Browser schickt keine eigene Zähl-Anfrage.
- **Betroffene:** alle, die die Startseite, eine Suche, ein Thema oder einen Beitrag abrufen,
  angemeldet oder nicht.
- **Daten:** je Seite (Startseite, Suche ohne Suchtext, Thema, Beitrag mit ID) und Tag eine
  Zahl; kein Pseudonym, keine IP-Adresse, keine Kennung, nichts im Browser. Keine
  personenbezogenen Daten.
- **Empfänger:** Admins (Kennzahlen, Summen je Tag).
- **Fristen:** zwölf Monate je Zeile (Löschfrist-Task).
- **TOM:** Rate-Limit je Anschluss nur im Arbeitsspeicher, ohne Seite. Gilt weiter (Jura
  09.12.2026): nur Aufrufe je Seite und Tag am Server, kein Besuchermerkmal.

### T16 Spielgefühl, Rangliste und Punkte (DSFA V28; Basisfunktion ohne Schalter, Häppchen-Punkte samt Wochen-Serie Basisfunktion seit 19.12.2026)

- **Zweck:** Mitwirkenden auf Wunsch die Wirkung ihrer Mitwirkung als Punkte zeigen und, wenn sie
  es wählen, in einer Saison-Rangliste mit anderen Mitspielenden vergleichen. Aus den geübten
  Häppchen außerdem die Admin-Auswertung „Kommen Leute wieder?“ (#1019, Jura 12.12. und
  13.12.2026; eigene Rechtsgrundlage, siehe „Auswertung für Admins“).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a über eine eigene,
  freiwillige Einwilligung, die Frage „Spielgefühl“ (Wortlaut `spielgefuehl-2026-12-23`, die kurze
  Fassung mit Quest-Punkten und Zustimmungen, die die Frage immer zeigt, Jura 17.12.2026, seit
  23.12.2026 mit den Übungen als Quelle in der Einleitung; `spielgefuehl-2026-11-28`,
  `spielgefuehl-2026-12-09` und `spielgefuehl-2026-12-18` haben dieselben Zwecke,
  `spielgefuehl-2026-11-26` und `spielgefuehl-2026-11-27` weniger; alle gelten weiter, bis neu
  gefragt wird, und Bestehende werden weich neu gefragt: Die bisherige Stufe wirkt bis zur
  Antwort).
  Drei gleichwertige Knöpfe ohne Vorauswahl: „Aus“, „Nur für mich“, „In der
  Saison-Rangliste mitspielen“. Getrennt von der Art.-9-Einwilligung zum Beitragen (Art. 7
  Abs. 4). Ersetzt die Einwilligungen „Punkte und
  Meilensteine“, Abzeichen am Namen und Rangliste (T7). DSE „Spielgefühl“. Gilt nicht für die
  Auswertung für Admins (nächster Punkt).
- **Auswertung für Admins** („Kommen Leute wieder?“, #1019, Jura 13.12.2026; die
  Spielgefühl-Einwilligung trägt sie nicht): Rechtsgrundlage der Auswertung: Art. 9 Abs. 2 lit. j DSGVO i. V. m. § 27 BDSG; Abwägung: nur Summen ohne Kennung, Schwelle 5, fester Zeitraum, nur Admins;
  Widerspruchsvermerk (Kennung, Tag des Eingangs) bis zur Löschung des Kontos; Art. 6 Abs. 1 lit. c i. V. m. Art. 21 Abs. 6 DSGVO; sonst keine zusätzliche Speicherung.
  Widerspruch nach Art. 21 Abs. 6 DSGVO (DSE „Kontern-Häppchen“): Kommt er per E-Mail, trägt
  ein Admin die Kennung des Kontos mit dieser Adresse im Realm mit dem Tag des Eingangs in
  `auswertung_widerspruch` ein (`mvp/scripts/manual/auswertung_widerspruch.sql`);
  ab dem nächsten Abruf zählt das Konto in der Auswertung nicht mehr mit, auch nicht in
  „Wie weit kommen Leute?“ (T25). Die Zeile geht mit dem
  Konto (LK Schritt 2). Antwort an die Person binnen eines Monats (Art. 12 Abs. 3 DSGVO).
- **Betroffene:** angemeldete Personen mit Stufe „Nur für mich“ oder „Saison-Rangliste“, ohne
  Startkonten. In der Rangliste sichtbar nur Personen der Stufe 3.
- **Daten:** je Antwort eine Zeile mit Kennung, Stufe, Namenswahl (Anzeigename oder
  Zufallsname), Ranglistenname, Kennung des Wortlauts und Zeitpunkt (`spielgefuehl`, auch
  „Aus“). Punkte, Plätze und Abzeichen werden nicht gespeichert, sondern bei jedem Abruf
  berechnet: aus der Nutzung der eigenen Beiträge (`usage_events`), aus Zustimmung anderer,
  eigenen Beiträgen, Einwürfen und Bewertungen fremder Beiträge (Richtung zählt nicht, höchstens
  3 je Tag (Standardwert der Konfiguration)) und aus Team-Quests (T17), seit 19.12.2026 auch aus geübten Kontern-Häppchen (`haeppchen_geuebt`: Woche, Art und 15 oder 5 Punkte, der Tipp nie; 400 Tage, bei „Aus“, beim Art.-9-Widerruf und mit dem Konto sofort; daraus lesbar, ob der erste Tipp passte; für die Auswertung für Admins (siehe dort) wird aus den Zeilen außerdem gezählt, wie viele Konten je abgeschlossener Woche ein Häppchen geübt haben und wie viele Konten in mindestens zwei der letzten sechs abgeschlossenen Wochen; nur Admins, nur als Summe ohne Kennung, Werte unter 5 ohne Zahl, fester Zeitraum von sechs Wochen). Die Kombination kann politische Haltung und Aktivität
  erkennen lassen (Art. 9). Nach einem Widerspruch gegen die Auswertung für Admins je Konto eine
  Zeile mit Kennung und Tag des Eingangs (`auswertung_widerspruch`; Grundlage und Frist siehe „Auswertung für Admins“).
  Das Level (Punkteflug) wird beim Abruf aus den Gesamtpunkten gerechnet und nicht gespeichert;
  es kann sinken und ist nur für die Person selbst sichtbar, nicht in Rangliste oder Teams (Jura
  10.12.2026).
- **Empfänger:** Punkte nur die Person selbst. Rangliste (Name, Platz, Punkte, Abzeichen) nur
  angemeldete Mitspielende der Stufe 3, erst ab 10 Teilnehmenden, kein Abruf ohne Anmeldung.
  Admins in der Datenbank und im Admin-Dashboard die Summen der geübten Häppchen je Woche und
  über sechs Wochen, ohne Kennung, Werte unter 5 ohne Zahl.
- **Fristen:** LK „Fristen“: `spielgefuehl` als Nachweis (Art. 7 Abs. 1), solange das Konto
  besteht. Nutzungsereignisse 90 Tage als Einzelzeilen. Widerruf („Aus“) nimmt die Person sofort
  aus Rangliste, Punkten und Abzeichen. Widerspruchsvermerk gegen die Auswertung für Admins
  (`auswertung_widerspruch`: Kennung, Tag des Eingangs) bis zur Löschung des Kontos (LK „Fristen“).
- **TOM:** DSFA-Nachtrag Spielgefühl, Zeilen V28. Kein Schalter mehr, seit 19.12.2026 auch
  nicht für die Häppchen-Punkte samt Wochen-Serie (Bedingung DSFA-Versand entfallen,
  Entscheidung Maintainer 19.12.2026). Widerruf
  jederzeit speicherbar, sichtbar auf der Datenschutzseite („Einwilligung widerrufen“) und in „Meine
  Antworten“ (#862, #864). Rangliste nur mit Anmeldung (BFF und `require_user`), Mindestzahl 10.
  Zufallsname wählbar. Unter zehn Mitspielenden zeigt „Fortschritt“
  nur die eigenen Punkte und die Zahl der Mitspielenden, diese erst ab fünf und ohne Namen
  (bis 22.12.2026 ab sechs; Jura-Kurzprüfung 22.12.2026). Restrisiko neu zu bewerten (DSFA 8.7).

### T16a Spickzettel im Konto (neben `haeppchen_geuebt`; gebaut, ausgeschaltet)

- **Zweck:** Die Regeln, die eine Person in Kontern-Häppchen gelernt hat (Spickzettel, ADR 0007),
  auf jedem Gerät zeigen, auf dem sie angemeldet ist. Lernhilfe, kein Spiel.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a zusammen mit Art. 9 Abs. 2 lit. a über die bestehende
  Art.-9-Einwilligung (T2), ohne eigenen Knopf, auf derselben Linie wie `haeppchen_geuebt` (T16;
  Jura 10.12.2026): Eine gelernte Regel zu einem Thema kann zusammen mit dem Konto eine
  politische Haltung andeuten. Ohne Einwilligung bleibt der Spickzettel nur im Browser
  (`gutgesagt-haeppchen`). Restrisiko mittel, trägt der Verein: Der Wortlaut nennt Lernstände
  nicht ausdrücklich (Punkt fürs Rechtstext-Ticket). Eigener Zweck „Spickzettel im Konto“ in der
  DSE unter den Häppchen.
- **Betroffene:** angemeldete Personen mit Art.-9-Einwilligung, die ein Häppchen zu Ende üben
  oder Regeln aus dem Browser übernehmen.
- **Daten:** je Eintrag Kennung, Häppchen (Woche, Art) und Tag (Tabelle `spickzettel`); kein
  Text, Regel, Masche und Antwort kommen beim Lesen aus dem freigegebenen Häppchen.
- **Empfänger:** nur die Person selbst; keine Zähler, kein Einfluss auf Punkte, Rangliste oder
  Team. Admins nur in der Datenbank.
- **Fristen:** LK „Fristen“: keine Höchstdauer, solange die Person den Eintrag behält; sofort
  durch „Entfernen“, beim Widerruf der Art.-9-Einwilligung, mit dem Häppchen und mit dem Konto.
  Spielgefühl „Aus“ ändert nichts.
- **TOM:** hinter dem Schalter `spickzettel_konto` (Standard aus), nur
  über die eigene Kennung aus der Anmeldung erreichbar (`X-User`, #284); Übernahme aus dem Browser
  nur auf Klick, „Nein“ lässt den Eintrag im Browser bis zum Abmelden; Entfernen auch ohne
  Einwilligung offen.

### T16b „Das will ich“ (gebaut, ausgeschaltet; DSFA V37)

- **Zweck:** Vor dem Bau erfahren, wie viele Personen selbst Übungen vorschlagen wollen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f, berechtigtes Interesse, vor dem Bau zu erfahren, wie
  groß der Bedarf ist. Widerspruch (Art. 21) jederzeit; dann wird die Stimme gelöscht. Art. 9 ist
  nicht berührt.
- **Betroffene:** angemeldete Personen, die den Knopf antippen.
- **Daten:** Kennung und Tag, eine Zeile je Konto (Tabelle `uebung_wuensche`).
- **Empfänger:** niemand sieht, wer gestimmt hat; alle sehen die Zahl, erst ab fünf. Admins
  nur in der Datenbank.
- **Fristen:** LK „Fristen“: Rücknahme (Tipp, ohne Knopf per Mail) und Kontolöschung sofort; alle Stimmen, sobald das
  Vorschlagen gebaut oder aufgegeben ist.
- **Auskunft:** von Hand (einen Export gibt es nicht).
- **TOM:** hinter dem Schalter `uebung_wunsch` (Standard aus), Schreiben nur über die eigene
  Kennung aus der Anmeldung (`X-User`).

### T16c Übungen einreichen und freigeben (gebaut, ausgeschaltet; DSFA V38)

- **Zweck:** Übungen aus der Gemeinschaft sammeln, vor der Veröffentlichung prüfen und
  wöchentlich anbieten.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b (Nutzungsvertrag); Art. 9 Abs. 2 lit. a, soweit der
  Text eine politische Meinung zeigt. Punkte daraus nur mit einem Spielgefühl-Wortlaut, der
  Übungen nennt (ab `spielgefuehl-2026-12-23`, T16). Jura 23.12.2026, Kurzprüfung.
- **Betroffene:** angemeldete Personen, die einreichen; Personen der Redaktion und Admins.
- **Daten:** Kennung, Text der Übung, Fassung des CC0-Hinweises, Status, Ablehngrund,
  Zeitpunkte, Kennung der Person, die entschieden hat (Tabelle `uebung_einreichungen`).
- **Empfänger:** Redaktion und Admins sehen den Text ohne Namen und Kennung; nach dem Erscheinen
  alle, ohne Bezug zur Person.
- **Fristen:** LK „Fristen“: offene/freigegebene bis Entscheidung/Erscheinen; erschienene Einträge
  solange das Konto besteht; abgelehnte 90 Tage; Kontolöschung und Widerruf sofort.
- **Auskunft:** die eigenen stehen auf der Seite „Übung einreichen“; sonst von Hand.
- **TOM:** Schalter `uebung_einreichen` (Standard aus); Rollenprüfung im Suchdienst an Headern,
  die nur das BFF setzt; höchstens fünf offene je Konto; nie über die eigene entscheiden.

### T16d Themen zu Aussagen (Schalter `themen_gemeinsam`; gebaut, ausgeschaltet)

- **Zweck:** Aussagen verlässlich Themen zuordnen; Punkte bei Übereinstimmung.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b; Punkte zusätzlich Art. 9 Abs. 2 lit. a (Wortlaut
  `spielgefuehl-2026-12-23`). Der Art.-9-Wortlaut nennt Themenwahlen nicht: Das Speichern trägt
  lit. b, die Art.-9-Einwilligung als Sperre ist zusätzliche Vorsicht; „Themenwahlen“ kommen in die
  nächste Wortlautfassung.
- **Betroffene:** Angemeldete mit Art.-9-Einwilligung, ohne Startkonten.
- **Daten:** Kennung, Aussage, Themen, Tag (Tabelle `themen_stimmen`; dazu die erste Wahl und ob
  sie ohne Kenntnis anderer abgegeben wurde, für die Punkte).
- **Empfänger:** keine; andere sehen nur Anzahlen ohne Namen; keine Admin-Ansicht je Person,
  kein Export.
- **Frist:** 400 Tage ab der ersten Wahl; sofort beim Art.-9-Widerruf und mit dem Konto; bei
  Missbrauch früher durch Admins (`DELETE /api/v1/statement/themen/stimmen`, Kennung im Body, ohne
  Oberfläche).
- **Auskunft:** von Hand (Abfrage in LK „Fristen“).
- **Stand der Prüfung:** Jura-Kurzprüfung 23.12.2026 (KI-Entwurf, keine Rechtsberatung);
  Durchsicht und Zweitreview am 23.12.2026, Befunde eingearbeitet.

### T17 Team-Fortschritt und Team-Quests (DSFA V29; Basisfunktion ohne Schalter, auch Team live seit v1.8.0)

- **Zweck:** Mitgliedern eines Teams zeigen, was das Team in der letzten abgeschlossenen Woche
  und, ab 20 Mitgliedern, am Vortag oder an Veranstaltungstagen am laufenden Tag bis zur
  letzten vollen Stunde gemeinsam bewirkt hat
  (Basisfunktion: Stand des Vortags ab 10 verschiedenen Beitragenden; Stundenstand nur an Veranstaltungstagen bis `team_live_bis`, Jura-Akte 28.11.2026, Dauerbetrieb Jura 19.12.2026), und ihnen
  ein gemeinsames Wochenziel aus dem Bedarf geben.
- **Rechtsgrundlage:** die Team-Einwilligung aus T13 (Wortlaut `team-2026-11-26` oder `team-2026-11-28`), die die
  Team-Summe ausdrücklich nennt (Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a). Für Quest-Punkte
  an der Person zusätzlich die Einwilligung aus T16 im Wortlaut `spielgefuehl-2026-11-28`,
  `spielgefuehl-2026-12-09`, `spielgefuehl-2026-12-18` oder `spielgefuehl-2026-12-23`, die die Quest-Punkte nennen (siehe „Offen“).
- **Betroffene:** Mitglieder von Teams mit Team-Einwilligung, ohne Startkonten.
- **Daten:** Wochenzähler je Team, Saison und Woche (Zahl der Beiträge einschließlich
  Kommentaren, Bewertungen und Meldungen „Ja, gepostet“, `team_wochen`). Je Team und Woche eine
  Quest mit Thema und Ziel (`team_quests`). Beides ohne Kennung, Beitrag und Zeitpunkt. Entdoppelt wird über
  einen Wochen-Prüfwert nur im Arbeitsspeicher, der Schlüssel entsteht jede Woche neu.
  Quest-Punkte werden beim Abruf berechnet und nicht gespeichert. Team live:
  Stundenzähler je Team (Zahl, ohne Kennung; `team_stunden` mit Stand der Vorberechnung,
  freigegebener Zahl und Mitgliederzahl zum Zeitpunkt), Löschung mit Wochenende; die
  verschiedenen Beitragenden je Stunde zählt der Dienst über HMAC-Prüfwerte nur im
  Arbeitsspeicher (Schlüssel je Tag).
- **Empfänger:** nur Mitglieder des Teams, erst ab 5 Mitgliedern mit Einwilligung, gerundet,
  ohne Namen: die letzte abgeschlossene Woche und, in Teams ab 20 Mitgliedern mit
  Einwilligung, der abgeschlossene Vortag (erst ab 10 verschiedenen Beitragenden am Tag, auf 10
  abgerundet; montags keiner, die Zähler gehen mit dem Wochenwechsel), an angekündigten
  Veranstaltungstagen (`team_live_von` bis `team_live_bis`) stattdessen der laufende Tag bis zur
  letzten vollen Stunde (eine Stunde erst ab 10 verschiedenen Beitragenden, sonst mit der
  nächsten; auf 10 abgerundet), die Mitgliederzahl (auf 10 abgerundet, täglich, an
  Veranstaltungstagen stündlich) und die Quest in Dritteln. Nur in der App, kein öffentlicher
  Endpunkt, keine Anzeige auf Beamer oder Saalbildschirm. Admins keine Liste. Bekannte
  Restinformation: „geschafft“ und das Ziel verraten grob die Zahl der Mitglieder mit
  Einwilligung; mit Team live dazu, dass an einem Tag (an Veranstaltungstagen in einer Stunde)
  weniger als 10 Mitglieder aktiv waren, und das Beitrittsfenster einer beobachteten Person auf
  etwa einen Tag (an Veranstaltungstagen eine Stunde).
- **Fristen:** LK „Fristen“: `team_wochen` und `team_quests` ohne Personenbezug, unbefristet,
  gehen mit dem Team (wenn ein Admin dessen letzten, nie eingelösten Link löscht und es keine Mitglieder hat). `team_stunden` mit dem
  Wochenwechsel; die Prüfwerte der Stunden verfallen mit ihrer Freigabe, sonst mit dem Tag. Prüfwerte verfallen mit dem
  Wochenwechsel. „Team verlassen“ und die Kontolöschung lassen die Zähler stehen; das geht, weil
  sie keiner Person zugeordnet sind.
- **TOM:** DSFA-Nachtrag „Teams“ und Spielgefühl V23/V29. Team-Fortschritt und
  Team-Quests haben keinen Schalter mehr. Gilt weiter (Jura 09.12.2026): Geänderte Wortlaute des
  Team-Stands gehen vorher an Jura; Quest-Punkte nur mit den oben genannten Wortlauten.
  Restrisiko neu zu bewerten (DSFA 8.7). Schwelle 5, Rundung,
  keine laufende Woche (gegen Rückschluss aus der Differenz zweier Stände). Team live
  (Basisfunktion seit v1.8.0, Jura 19.12.2026 Weg A): im Alltag nur der abgeschlossene Tag,
  freigegeben mit dem letzten Block des Tages ab 10 verschiedenen Beitragenden am Tag;
  1-h-Blöcke nur an Veranstaltungstagen zwischen den Einstellungen `team_live_von` und
  `team_live_bis` (Standard 04. bis 06.12.2026), 15 min nach Blockende einmal vorberechnet,
  Freigabe ab 10 verschiedenen Beitragenden mit Übertrag; nach einem Neustart zählen nur
  Beitragende ab dem Neustart (seltener frei, nie zu früh), Live ab 20, Tagessumme auf 10 abgerundet, kein laufender Stand. Kein
  gesonderter Hinweis an Bestandsmitglieder (Maintainer 20.12.2026); informiert wird über die
  Datenschutzerklärung.

### T17a Duell der Woche (DSFA-Nachtrag Spielgefühl; gebaut, ausgeschaltet)

Duell der Woche. Zweck: Ansporn für Teams ohne Antagonismus. Betroffene: Mitglieder mit Duell-Einwilligung; Mitglieder des gepaarten Teams als Empfänger. Daten: Einwilligung je Mitgliedschaft (Antwort, Kennung, Zeitpunkt); je Team und Woche Wert, Mitgliederzahl am Montag, Partner; je Duell Liste der Aussagen und Beantwortet. Grundlage: Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a. Empfänger: Mitglieder des gepaarten Teams (Name, Motiv, Klasse, Wert je Mitglied). Frist: Wochenzeilen 400 Tage und mit dem Team; Einwilligung wie Mitgliedschaft.

- **Dazu (Admin):** je Team das Häkchen „nicht ins Duell“ (Widerspruch der Gruppenleitung) und der Tag, an dem die einmalige Info an die Gruppenleitung verschickt ist (`team_duell_einstellungen`, ohne Namen, mit dem Team).

### T18 Muster-Hinweise gegen Absprachen, auch aus Zustimmungen (DSFA V30; Basisfunktion ohne Schalter)

- **Zweck:** Punkte und Rangliste vor Zweitkonten und Absprachen schützen. Admins einen Hinweis
  geben, wenn sich zwei Konten auffällig oft gegenseitig nutzen oder einander zustimmen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a über den Absatz zu
  Absprachen in der Einwilligung „Spielgefühl“ ab „Nur für mich“ (T16). Für Zustimmungen der
  Wortlaut `spielgefuehl-2026-11-27`, `spielgefuehl-2026-11-28`, `spielgefuehl-2026-12-09`, `spielgefuehl-2026-12-18` oder `spielgefuehl-2026-12-23` plus die
  Art.-9-Einwilligung, beide bei beiden Konten.
- **Betroffene:** Paare angemeldeter Konten, die beide aktuell eingewilligt haben.
- **Daten:** Paar-Prüfwerte (HMAC, keinem Konto zuordenbar, Schlüssel nur im Arbeitsspeicher,
  `muster_pruefwerte`). Muster-Hinweise mit den Kennungen beider Konten, Art (Nutzung oder
  Zustimmung), erstem und letztem Tag und der Zahl der Tage mit gegenseitiger Nutzung bzw.
  Zustimmung (`muster_hinweise`). Ablehnungen zählen nicht.
- **Empfänger:** nur Admins; das Admin-Dashboard zeigt Anzeigename und Kennung beider Konten und
  prüft beim Zeigen erneut die Einwilligungen. Ein Mensch entscheidet; keine Wirkung auf Punkte
  oder Rangliste, keine automatische Sperre (Art. 22 greift nicht).
- **Fristen:** LK „Fristen“: Paar-Prüfwerte 7 Tage, Hinweise höchstens 56 Tage nach dem letzten
  Tag. Sofort gelöscht: alle Hinweise, die eine Person nennen, wenn sie „Aus“ wählt; die Hinweise
  aus Zustimmungen, wenn sie die Art.-9-Einwilligung widerruft oder auf einen Wortlaut ohne
  Zustimmungen zurückgeht. Im Übrigen spätestens im nächsten täglichen Lauf, sobald nicht mehr
  beide Konten wirksam eingewilligt haben.
- **TOM:** DSFA-Nachtrag V30, DSFA V11. Admins prüfen jeden Hinweis selbst und halten fest, wie
  sie geprüft haben (sonst kann trotz menschlicher Entscheidung Art. 22 greifen, EuGH
  C-634/21). Hinweise gehören zur Auskunft nach Art. 15; sie wird von Hand erteilt. Kein
  Schalter mehr; Restrisiko neu zu bewerten (DSFA 8.7). Einwilligung beim Erzeugen und beim
  Zeigen geprüft; täglicher Löschlauf unabhängig vom abschaltbaren Bereinigungsjob.

### T19 Wirkungs-Echo und Danke (DSFA V31; Basisfunktion ohne Schalter)

- **Zweck:** Schreibenden zeigen, dass ihre Beiträge anderen helfen: wie oft sie öffentlich
  gepostet wurden und wie oft sich jemand bedankt hat.
- **Rechtsgrundlage:** getrennt nach Seite. Das Danke selbst samt Tages-Prüfwert: Art. 9 Abs. 2
  lit. a über die Art.-9-Einwilligung (403 ohne sie), weil ein Danke Zustimmung zu einem
  politischen Inhalt zeigt; offen ist, ob „Mitwirkung“ im Wortlaut `2026-11-13` das Danke trägt,
  obwohl die Aufzählung nur „Beiträge, Einwürfe, Sätze und Bewertungen“ nennt. Die Anzeige der
  Summen ohne Personenbezug an die Schreibenden und deren eigener Zählerstand: Art. 6 Abs. 1
  lit. f (DSE „Rückmeldung zur Nutzung deiner Beiträge“). Danke ohne Konto
  (`danke_ohne_konto`, Variante B, Jura 09.12.2026): lit. f, je Klick +1 an der Summe ohne
  Prüfwert, ohne Besuchermerkmal und ohne Speicher im Browser, deshalb kein § 25 TDDDG; die
  Drosselung je Adresse liegt nur im Arbeitsspeicher und kennt den Beitrag nicht.
- **Betroffene:** Schreibende (Empfang der Summen); angemeldete Dankende mit
  Art.-9-Einwilligung; Personen, die „Ja, gepostet“ melden (T6).
- **Daten:** je Beitrag zwei Summen ohne Kennung und Zeitpunkt (`wirkung_je_beitrag`). Für das
  Danke ein Tages-Prüfwert in `nutzung_heute`, gelöscht mit dem Tageswechsel; beim Echo nur im
  Arbeitsspeicher. Je Konto zwei Zählerstände „Echo beim letzten Besuch“ und „Danke beim letzten
  Besuch“ (`gesehene_nutzung`, Spalten `echo` und `danke`, Rundgang 28.11. Fund 8); die
  Startseite nennt nur den Zuwachs, ohne Uhrzeit und ohne Aufschlüsselung je Beitrag.
- **Empfänger:** die schreibende Person sieht nur Summen, nie, wer gedankt oder gepostet hat.
  Admins nur in der Datenbank.
- **Fristen:** LK „Fristen“: Summen ohne Frist, ohne Personenbezug; Tages-Prüfwerte bis zum
  Tageswechsel; `gesehene_nutzung` geht mit dem Konto.
- **TOM:** DSFA-Nachtrag V31. Kein Schalter mehr; auch das Danke ohne Konto gehört zum
  Betrieb. Gilt weiter (Jura 09.12.2026): Danke ohne Konto nur als Variante B (siehe
  Rechtsgrundlage), der Beitrag steht nur im Body am neutralen Pfad. Restrisiko neu zu bewerten
  (DSFA 8.7). Höchstens ein Danke je Person, Beitrag und Tag; eigene Beiträge und Startkonten zählen
  nicht; Rate-Limit; keine Punkte für Danke.

### T20 Ankünfte je Kampagnenwort (Basisfunktion ohne Schalter)

- **Zweck:** sehen, welche Wege zu Gut gesagt führen, etwa welches Sticker-Motiv (`?k=m1`) wie
  oft geöffnet wird (Sticker-Aktion München, Dezember 2026).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (DSE „Messung der Nutzung“, Satz der Jura-Akte
  08.12.2026, J4). § 25 TDDDG: Restrisiko gegen die Linie des EDPB (Leitlinien 2/2023), vom
  Maintainer am 08.12.2026 entschieden („Ja“).
- **Betroffene:** alle, die die App über einen Link oder QR-Code mit einem Kampagnenwort der
  Positivliste öffnen.
- **Daten:** je Wort und UTC-Tag eine Zahl (`ankuenfte_je_tag`); keine Kennung, kein Konto,
  keine Adresse, kein Beitrag. Das Wort nennt nur Motiv, Ort-Typ, Stadtteil oder Welle, nie
  einen Menschen. Die App nimmt `?k=` nach dem Lesen aus der Adresse, damit es nicht im
  Rückkehrziel einer Anmeldung zum Server geht. Der Gruß zur Sticker-Aktion (`k_gruss`) und die
  Begrüßung (`k_begruessung`) zeigen nur an und speichern nichts. Die Kurzadresse der Sticker
  (gutgesagt.net) leitet nur weiter und speichert nichts (DSE, Jura 08.12.2026).
- **Empfänger:** Admins (Übersicht, letzte 30 Tage).
- **Fristen:** LK „Fristen“: zwölf Monate ab dem Tag; Zugriffsprotokoll des vorgelagerten
  Webservers 14 Tage (T10).
- **TOM:** Positivliste `SEMANTIC_SEARCH_K_WOERTER`. Gilt weiter (Jura 08.12.2026): Neue Wörter
  sieht Jura, bevor sie auf die Liste kommen; nur Motiv, Stadtteil, Ort-Typ oder Welle, nie Namen
  oder ein einzelner Mensch. Drosselung nur im
  Arbeitsspeicher; der Frontend-nginx schreibt für `POST /api/v1/ankunft` keine Zeile.
- **Erster Weg (19.12.2026; fest eingebaut seit 23.12.2026 mit Not-Aus
  `SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV`, Entscheidung Maintainer):** Die
  App zählt einmal je geöffneter Seite mit Kampagnenwort auch den ersten Schritt danach (Perle des
  Wegweisers, gesucht, kopiert, gepostet) je Wort, Tag und Schritt (`erster_weg_je_tag`), ohne
  Kennung, Adresse, Beitrag oder Suchtext und ohne Verknüpfung mit der Ankunft. Zweck: sehen, ob
  Wege über verschiedene Kanäle unterschiedlich beginnen. Admins sehen Summen der letzten 30 Tage,
  erst ab 5, nur Admins. Frist zwölf Monate. Rechtsgrundlage Art. 6 Abs. 1 lit. f, DSE-Satz nach
  der Jura-Kurzprüfung 19.12.2026 (ohne Schalter: Jura 23.12.2026, KI-Entwurf) („oder geteilt“, „nur Admins“). Speicherung je Tag statt je Woche
  (Maintainer 19.12.2026, „B Je Tag lassen“; Jura empfahl je Woche wegen der Verknüpfung mit
  `ankuenfte_je_tag` bei kleinen Zahlen). Restrisiko nach § 25 TDDDG (die App liest das
  Kampagnenwort aus dem Link und meldet den ersten Schritt ohne Einwilligung; klein, aber nicht
  null): vom Maintainer am 23.12.2026 bestätigt („Fest einbauen, mit Not-Aus am Server“).

### T21 Update-Mail (DSFA V34; gebaut, ausgeschaltet)

- **Zweck:** Personen, die es ausdrücklich wollen, höchstens alle 28 Tage per Mail über
  Neuigkeiten zu Gut gesagt informieren (GLOSSARY.md „Update-Mail“, Jura-Akte 09.12.2026).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a: eigenes Häkchen in den
  Datenschutz-Einstellungen, nichts vorbelegt, an keine andere Einwilligung gekoppelt, Wortlaut
  mit Kennung `update-mail-2026-12-09`; Nachweis nach Art. 7 Abs. 1. Gefragt wird nur in der
  App, nie per Rundmail. Widerruf jederzeit in den Einstellungen oder mit einem Klick über den
  Abmeldelink (Art. 7 Abs. 3).
- **Betroffene:** angemeldete Personen, die eingewilligt haben.
- **Daten:** je Antwort Kennung, Ja/Nein, Kennung des Wortlauts, Zeitpunkt, Weg (App oder
  Abmeldelink) und ob die Adresse im Realm beim Einwilligen bestätigt war
  (`update_mail_einwilligung`); die Mail-Adresse aus dem Realm, nur beim Versand und nur für
  Konten mit Einwilligung und bestätigter Adresse, ohne eigene Liste in der App; je Versand nur
  Zeitpunkt, Betreff und Anzahlen (`update_mail_versand`), keine Adressen, keine Kennungen.
- **Empfänger:** Mailversand der verdigado eG als Auftragsverarbeiter (wie T1); die Liste der
  Empfänger:innen verlässt den Auftragsverarbeiter nie und ist für niemanden sichtbar, auch
  Admins sehen nur die Zahl.
- **Fristen:** bis zum Widerruf; der Nachweis danach drei Jahre (Fristenlauf), mit dem Konto
  sofort (LK „Ablauf“, Schritt 2).
- **TOM:** Schalter `update_mail`, Obergrenze Standard aus; kein Öffnungs- oder Klick-Zähler,
  keine Kennung in Links außer dem Abmelde-Token, Bilder eingebettet; Abmelde-Token per HMAC
  ohne Kennung im Klartext, nur mit dem Geheimnis zuzuordnen; im Link der Mail hinter `#`;
  `List-Unsubscribe` mit One-Click (RFC 8058) muss es in der Query tragen, dort steht es mit der
  IP des Mailanbieters im Protokoll des vorgelagerten Gateways (T10, 14 Tage); das
  Frontend-nginx schreibt für `/api/v1/update-mail/abbestellen` keine Zeile; abgemeldet wird
  nur per POST, ein GET leitet zur Seite weiter; höchstens ein Versand je 28 Tage,
  serverseitig mit Tabellensperre (ein Versand ohne zugestellte Mail sperrt nicht); wer
  während eines Versands widerruft, bekommt keine Mail mehr; Test nur an die eigene Adresse
  des Admins; kein Log mit Adressen oder Kennungen.
- **Offen:** ob der AVV zwischen Netzbegrünung und verdigado den neuen Zweck deckt (Art. 28
  Abs. 3; Jura-Akte 09.12.2026, Review Punkt 5).

### T22 Gestaffeltes Ausrollen und Vergleich (Anteils-Schalter, #1097, #1098)

- **Zweck:** Funktionen schrittweise freischalten (Stufen intern, 50/50, an; GLOSSARY.md
  „Stufe“); später Vergleich der beiden Gruppen (Folgeschritt).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f DSGVO (DSE „Messung der Nutzung“, „Neue
  Funktionen schrittweise“, Jura-Kurzprüfung 19.12.2026); § 25 TDDDG nicht berührt, nichts im
  Endgerät (Antwort mit `no-store`). Eigene Einwilligungen einer Funktion (Art. 9,
  Spielgefühl, Team) gelten auf jeder Stufe unverändert; die Stufe ersetzt keine
  Rechtsgrundlage.
- **Betroffene:** Angemeldete; Konten der intern-Liste (nur mit ihrer Zustimmung eingetragen);
  Abgemeldete nicht.
- **Daten:** Kennungen der intern-Liste mit Zeitpunkt und Kennung des eintragenden Admins
  (`schalter_intern`); Stufe und Salz je Schalter (kein Personenbezug); keine gespeicherte
  Zuordnung, sie wird je Anfrage aus Kennung und Salz gerechnet; Summen je Gruppe und Tag erst
  mit dem Folgeschritt.
- **Widerspruch (Art. 21):** Liste der Kennungen mit Eingangstag (`schalter_widerspruch`),
  Eintrag durch einen Admin nach Mail, Antwort binnen eines Monats (Art. 12 Abs. 3);
  Rechtsgrundlage der Liste Art. 6 Abs. 1 lit. c i. V. m. Art. 21; bis zur Kontolöschung.
  Diese Konten sehen bis „an“ den bisherigen Stand und zählen nicht zum Vergleich, ebenso
  Admins und die intern-Liste.
- **Empfänger:** Admins.
- **Fristen:** intern-Liste bis zum Austragen oder zur Kontolöschung; Widerspruchsliste bis
  zur Kontolöschung; Salz bis zum Verlassen der Stufe 50/50; Verlauf der Stufen 12 Monate wie
  bisher.
- **TOM:** Die Datenschutzerklärung zeigt den Absatz einer Funktion ab Stufe „intern“ für
  alle, auch für Abgemeldete und die Gruppe „bisher“ (`laeuft` in `GET /api/v1/funktionen`).
  Ist die Widerspruchsliste nicht lesbar, wirken intern und 50/50 nur für Admins.

### T23 Vorgangszähler (Basisfunktion, Schalter `aufrufe_zaehlen`)

- **Vorgangszähler:** Zweck: Abbrüche erkennen. Daten: Tag, Vorgang, Stufe, Anzahl; aus ohnehin nötigen Abrufen (angefangen: eine gültige Einladung ohne Anmeldung geöffnet; fertig: das Einlösen angenommen). Art. 6 Abs. 1 lit. f. Kein Personenbezug im Zähler. 365 Tage. Zugriffsprotokoll des Webservers wie jeder Aufruf (14 Tage); keine Meldung des Browsers; Drosselung nur im Arbeitsspeicher.

### T24 Betriebszahlen für Admins

- **Betriebszahlen:** neue Beiträge, Einwürfe, Sätze je Tag, geübte Häppchen je Woche (mit dem Schalter `mehr_auswertung` auch je Tag und Art, `haeppchen_tage`, 365 Tage); Summen für Admins; Art. 6 Abs. 1 lit. f. Gezählt werden Einträge aus dem vorhandenen Bestand, ohne Aufschlüsselung nach Person, Team, Gruppe oder Thema, bei Beiträgen, Einwürfen und Sätzen ohne Startkonten (der Häppchen-Zähler trägt keine Kennung); außer dem Tageszähler `haeppchen_tage` wird nichts zusätzlich gespeichert.

### T25 Einstiegs-Auswertung (Schalter `mehr_auswertung`, aus)

- **Einstiegs-Auswertung:** Zweck: erkennen, wo der Einstieg hakt. Betroffene: Konten ohne Startkonten. Daten: Zeitpunkte aus `nutzungsbedingungen_zustimmungen`, `art9_einwilligungen`, Beiträgen, Einwürfen, Sätzen, `haeppchen_geuebt`, `art9_ohne_einwilligung`, `auswertung_widerspruch`; beim Abruf gerechnet. Grundlage: Art. 6 Abs. 1 lit. f, Art. 9 Abs. 2 lit. j i. V. m. § 27 BDSG; Widerspruchsvermerk Art. 6 Abs. 1 lit. c i. V. m. Art. 21 Abs. 6. Empfänger: Admins, gerundete Summen. Fristen: nichts gespeichert außer `auswertung_widerspruch` (bis Kontolöschung). TOM: §§ 22 Abs. 2, 27 BDSG: nur Admins, kein Export, Rundung auf 5, Wochen erst ab 10 Konten, Median erst ab gerundet 15, § 27-Abwägung, keine Kennung in Antwort und Log.
- § 27 Abs. 1 BDSG: „Erforderlich für statistische Zwecke; das Interesse überwiegt das der Betroffenen erheblich, weil nur gerundete Summen entstehen, nichts gespeichert wird, keine Maßnahme an Einzelne anknüpft und Widerspruch möglich ist.“

## Offen

Gesammelt in DSFA 8.6: AV-Vertrag (F1), SMTP-Server (F2), Verschlüsselung der Sicherungen (F3),
Rollen und Zugriff (F4), Schlüssel des Tagespseudonyms (F5), Frist der Protokolle (F6). Dazu
die Lücken aus DSFA 8.5: Anzeigename vor der Einwilligung (T1), Widerruf ohne volle Folgen (T2, nach #658 nur Stimmen gelöscht).

Aus dem DSFA-Nachtrag Spielgefühl (T16 bis T19):

- Mindestalter 16 für Spielgefühl ab Stufe 2 (Art. 8), falls Mitglieder unter 16 die App
  nutzen.
- Rechtsgrundlage für Quest-Punkte: Wortlaut `spielgefuehl-2026-11-28`, `spielgefuehl-2026-12-09`, `spielgefuehl-2026-12-18` oder `spielgefuehl-2026-12-23` (T16).
- Danke (T19): im Art.-9-Wortlaut nicht ausdrücklich genannt. Mindestens die DSE ergänzen, dass
  das Danke auf der Einwilligung nach Art. 9 beruht; bei der nächsten Änderung des
  Art.-9-Wortlauts „Danke“ aufnehmen.
- DSE „Teams“: Satz ergänzen, dass Zahlen, die schon in die Team-Summe eingegangen sind, nach
  „Team verlassen“ als Zahl ohne Namen bleiben (Art. 7 Abs. 3, Art. 13 Abs. 2).
