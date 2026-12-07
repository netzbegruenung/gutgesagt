# docs/ – was wo liegt

Eine Zeile je Datei oder Ordner. **⚖ Rechtsnachweis:** belegt, was rechtlich gilt oder galt
(Datenschutz, Einwilligungen, Wortlaute, Stände); Pfade nicht ändern, Inhalte nur über einen
eigenen PR (`CODING_STANDARDS.md`, Rechtstexte). Begriffe: [`GLOSSARY.md`](../GLOSSARY.md).

## Produkt

- [`VISION.md`](VISION.md) – wofür Gut gesagt da ist, für wen, wo die Grenzen liegen
- [`ROADMAP.md`](ROADMAP.md) – Weg vom MVP zur Plattform (Richtung, keine Zusage)
- [`STATUS.md`](STATUS.md) – kurze Lageseite mit Datum; Planung in den Forgejo-Meilensteinen
- [`BILANZ.md`](BILANZ.md) – Signale und Konsequenzen acht Wochen nach dem Launch
- [`NUTZERTEST.md`](NUTZERTEST.md) – Protokoll des Nutzertests vor dem Launch

## Entwicklung

- [`ARCHITECTURE.md`](ARCHITECTURE.md) – Aufbau, Umgebungsvariablen, Anmeldearten, Container
- [`CONTENT_MODEL.md`](CONTENT_MODEL.md) – Beitragstypen und Registry
- [`DEV-SETUP.md`](DEV-SETUP.md) – `ng serve` gegen den Dev-Stack, Ports
- [`DEV_GUIDE.md`](DEV_GUIDE.md) – Entwicklerleitfaden
- [`adr/`](adr/) – Entscheidungen, die schwer umkehrbar sind
- [`agents/`](agents/) – Regeln für Agenten: Domäne, Issue-Tracker, Triage-Labels
- [`bilder/`](bilder/) – Bilder für die READMEs

## Betrieb

- [`CI.md`](CI.md) – Woodpecker, Prüfschritte, Image-Registry
- [`DEPLOYMENT.md`](DEPLOYMENT.md) – Test und Produktion, Releases, Migrationen, Logs
- [`DEMO_MODUS.md`](DEMO_MODUS.md) – Spezifikation der Demo-Instanz (Rollenwahl, Startsperre,
  Reset), Bau ab KW 51
- [`KEYCLOAK_REALM.md`](KEYCLOAK_REALM.md), [`keycloak/`](keycloak/) – Realm „Gut gesagt“ und
  seine Vorlage (Tests lesen die JSON)

## Recht und Nachweise

- ⚖ [`DSFA.md`](DSFA.md), ⚖ [`DSFA_NACHTRAG_SPIELGEFUEHL.md`](DSFA_NACHTRAG_SPIELGEFUEHL.md) –
  Datenschutz-Folgenabschätzung (Art. 35 DSGVO) und Nachtrag
- ⚖ [`VERARBEITUNGSVERZEICHNIS.md`](VERARBEITUNGSVERZEICHNIS.md) – Verzeichnis der
  Verarbeitungstätigkeiten (Art. 30 DSGVO)
- ⚖ [`LOESCHKONZEPT.md`](LOESCHKONZEPT.md) – Löschfristen und -wege für personenbezogene Daten
- ⚖ [`ART9_EINWILLIGUNG.md`](ART9_EINWILLIGUNG.md) – Art.-9-Einwilligung: Wortlaut, Widerruf
- ⚖ [`CC0_HINWEIS_WORTLAUTE.md`](CC0_HINWEIS_WORTLAUTE.md) – Wortlaute des CC0-Hinweises je
  Kennung; ⚖ [`CC0_LEGALCODE_DE_2026-11-19.md`](CC0_LEGALCODE_DE_2026-11-19.md) – CC0-Wortlaut
- ⚖ [`nutzungsbedingungen-staende/`](nutzungsbedingungen-staende/) – welcher Stand der
  Nutzungsbedingungen wann galt
- [`FRAGEN_DATENSCHUTZBEAUFTRAGTE.md`](FRAGEN_DATENSCHUTZBEAUFTRAGTE.md) – offene Fragen an die
  Datenschutzbeauftragte
- [`rechtstexte-luecken/`](rechtstexte-luecken/) – offene Punkte der Rechtstexte, eine Datei je
  Eintrag; Wiki-Seite „Rechtstexte Übersicht“

## Archiv

- [`archiv/`](archiv/) – Abgeschlossenes, das noch als Beleg oder Herkunft dient:
  ⚖ `rechtstexte-luecken-2026-09/` (erledigte Lückenliste), ⚖ `DATENSCHUTZ_BESTANDSAUFNAHME.md`,
  `AUTH_REGISTRIERUNG_OPTIONEN.md`, `ROHINPUT.md`, `SPEC_*.md` <!-- retired-ok: Dateiname -->
