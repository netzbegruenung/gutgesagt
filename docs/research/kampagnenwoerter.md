# Kampagnenwörter je Tür, und zählt Prod sie?

Stand: 18.12.2026. Task #1117 (Karte #1110). Nur lesend geprüft; nichts im Betrieb geändert.
Begriffe nach `GLOSSARY.md` („Kampagnenwort“, „Ankunft“).

## Kurzantwort

- **Prod zählt Ankünfte.** `GET https://bff.gutgesagt.netzbegruenung.de/api/v1/funktionen`
  am 18.12.2026, 00:21 Uhr: `k_ankuenfte: true`, `k_begruessung: true`. Seit der
  Schalter-Diät (14.12.2026) ist `k_ankuenfte` eine Basisfunktion ohne Schalter
  (`schalter_service.py`, `BASIS`); sie ist an, solange der Dienst eine Fassung ab v1.4.0
  fährt.
- **Öffentlich sichtbar ist nur die Gruß-Liste**, nicht die Positivliste:
  `listen.k_gruss = ["m1", "m2", "m9"]`. Die Positivliste `k_woerter` liefert keine
  öffentliche Schnittstelle; sie steht nur in der Konfiguration.
- **Positivliste laut Betriebscode** (Salt `states/gutgesagt/files/docker-compose.yml`,
  Commit b8fa25056 vom 09.12.2026):
  `vorhut,g1,g2,g3,g4,bdk,sticker,karte,technik,m1,m2,m9,insta`. Dass sie so ausgerollt
  ist, ist nur indirekt belegt: Die Gruß-Liste aus demselben Commit ist auf Prod sichtbar.
  Sicher ist es erst mit einem Blick in Admin → Übersicht (Ankünfte der letzten 30 Tage).
- **Keine der sechs Türen hat ein eigenes Wort.** Vorschlag unten: ein Wort je Tür, die
  Welle ergibt sich aus dem Datum.

## Wie die Positivliste gesetzt wird

- Umgebungsvariable `SEMANTIC_SEARCH_K_WOERTER` des semantic-search-Dienstes, kommagetrennt,
  klein (`app/core/config.py`, `k_woerter`, `kampagnenwoerter()`). Wörter über 20 Zeichen
  fallen still weg. Erlaubte Zeichen in der App: `[a-z0-9-]` (`kampagnenwort.service.ts`).
- **Setzen ersetzt die Vorgabe**: Alle bisherigen Wörter müssen in der neuen Liste stehen,
  sonst zählen sie nicht mehr (`docs/ARCHITECTURE.md`, Abschnitt Kampagnenwort).
- Präfixe mit `*` gelten nur für den Gruß (`SEMANTIC_SEARCH_K_GRUSS_WOERTER`), nicht für die
  Zählung; jedes gezählte Wort muss ausgeschrieben sein.
- Ein Wort außerhalb der Liste zählt nicht, und die App meldet keinen Fehler
  (`gezaehlt: false`). Ein Tippfehler im Link geht also still verloren.
- Regel der juristischen Begleitung (Jura-Akte 08.12.2026, `docs/VERARBEITUNGSVERZEICHNIS.md`
  T20, TOM): **Neue Wörter sieht Jura, bevor sie auf die Liste kommen.** Ein Wort nennt nur
  Motiv, Stadtteil, Ort-Typ oder Welle, nie einen Namen oder einen einzelnen Menschen.
- Gezählt wird je Wort und UTC-Tag, einmal je geöffneter Seite, ohne Kennung; Admins sehen die
  letzten 30 Tage; Löschung nach zwölf Monaten. Ankünfte sind Richtwerte, keine Menschen.

## Vorschlag: Wörter je Tür

Gruppennamen gehören nicht zu den erlaubten Kategorien (Motiv, Stadtteil, Ort-Typ, Welle).
Die bisherigen Gruppenwörter `g1` bis `g4` sind deshalb neutrale Kürzel. Daran knüpft die
Empfehlung an. Wofür `g1` bis `g4` stehen, ist im Repo nicht dokumentiert; neue Kürzel dürfen
nicht mit ihnen kollidieren.

| Tür | ⭐ Wort (neutral) | Alternative lesbar, nur nach Jura-Blick |
|---|---|---|
| BAG Digitales und Medien | `t1` | `bag-digital` |
| esbrennt_ (Instagram, bündelt Collabs) | `t2` | `collab` |
| demosneudenken (Instagram) | `t3` | `demos` |
| Grüne Welle (Messenger-Verteiler) | `t4` | `welle-gruen` |
| Netzfeuerwehr | `t5` | `feuerwehr` |
| eigener Kanal | `insta` für die Instagram-Bio (gibt es schon); `t6` für eigene Posts auf Mastodon, Bluesky oder Messenger | `eigen` |

Warum so:

- **Ein Wort je Tür, nicht je Welle.** Die Zählung ist schon je Tag; Welle 1 (bis 22.12.),
  die Zeit zwischen den Jahren und Welle 2 (ab Januar) trennt das Datum. Doppelte Wörter je
  Welle verdoppeln Liste, Jura-Blick und Fehlerquellen.
- **Neutrale Kürzel** halten die Jura-Regel ohne Auslegung ein und verraten im geteilten Link
  nicht, aus welcher Gruppe er stammt. Die Zuordnung Tür → Kürzel führt der Maintainer intern,
  nicht im öffentlichen Repo.
- **Lesbare Wörter** sind für Multiplikatoren leichter zu prüfen, nennen aber eine Gruppe; das
  braucht ausdrücklich den Jura-Blick.
- Für Gruppen mit Team-Link (Team nach Gruppe) gibt es daneben die Einlösungen der Einladung als
  zweite Zahl; das Kampagnenwort misst Ankünfte auch ohne Konto.

## Was der Maintainer im Betrieb setzen muss

1. Wörter Jura zeigen (Liste oben), Antwort vermerken.
2. In Salt, `states/gutgesagt/files/docker-compose.yml` und `docker-compose-test.yml`, die
   Zeile ersetzen durch die volle Liste, alte Wörter eingeschlossen:
   `SEMANTIC_SEARCH_K_WOERTER=vorhut,g1,g2,g3,g4,bdk,sticker,karte,technik,m1,m2,m9,insta,t1,t2,t3,t4,t5,t6`
3. Erst Test ausrollen, dort einen Link mit `?k=t1` öffnen und in Admin → Übersicht die
   Ankunft sehen; dann Prod.
4. Prüfen, dass auf Prod alle bisherigen Wörter weiter in Admin → Übersicht auftauchen
   (das ist zugleich der fehlende Beleg, dass die Liste vom 09.12. ausgerollt ist).
5. Die Links in den Paketen für Multiplikatoren (#1113) mit dem Wort der Tür versehen,
   immer auf `https://gutgesagt.netzbegruenung.de/?k=<wort>` oder eine Ergebnisseite mit
   `&k=<wort>`.

Zeitbedarf: ein Salt-PR und zwei Rollouts. Damit die Zahlen schon für den Messpunkt zwischen
den Jahren da sind, müssten die Wörter vor dem ersten Post einer Tür auf der Liste stehen;
Links mit noch nicht gelisteten Wörtern zählen rückwirkend nicht.

## Quellen

- Prod, `GET https://bff.gutgesagt.netzbegruenung.de/api/v1/funktionen`, 18.12.2026, ein
  Abruf (Antwort 200).
- Repo `main` @ 5d4fe91e6: `mvp/backend/semantic-search-service/app/core/config.py`,
  `app/services/schalter_service.py`, `app/api/v1/funktionen.py`, `app/api/v1/ankunft.py`,
  `docs/ARCHITECTURE.md` (Kampagnenwort ?k=), `docs/VERARBEITUNGSVERZEICHNIS.md` (T20),
  `GLOSSARY.md`; Tag v1.4.0 (`BASIS` enthält `k_ankuenfte`).
- Salt `origin/master` 34643ef03 (17.12.2026): `states/gutgesagt/files/docker-compose.yml`
  (Images 1.4.0), Commit b8fa25056 (09.12.2026).
