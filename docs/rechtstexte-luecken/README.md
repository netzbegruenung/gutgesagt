# Gut gesagt — Rechtstexte: Lückenliste

Offene Punkte zu Impressum, Datenschutzerklärung und Nutzungsbedingungen. Stand: 29.11.2026.
**Dies ist keine Rechtsberatung:** Die Liste macht sichtbar, wo eine Wertung getroffen wurde;
die Texte prüft jemand mit juristischer Qualifikation (#296).

## Stand

Alle drei Rechtstexte sind seit 04.09.2026 ausformuliert, keiner der früheren Platzhalter ist
offen. Die erledigten Abschnitte (Impressum I1–I14 außer I11, Impressum-Befunde I-A bis I-F,
Datenschutz D1–D12, Art. 13 D-M1–D-M8, nicht vorhandene Vorgänge X1–X7, offene Punkte O1)
liegen unverändert als Nachweis in
[`docs/archiv/rechtstexte-luecken-2026-09/`](../archiv/rechtstexte-luecken-2026-09/), samt der
bisherigen README mit der Chronik seit 19.08.2026. Dort steht je Eintrag, wie er gelöst wurde.

## Offen (Stand 29.11.2026, maßgeblich ist die Datei des Eintrags)

- **I11** USt-IdNr. im Impressum: Rückfrage an den Vorstand ([`1-impressum/`](1-impressum/)).
- **D-N11** KI-Analyse von Beitragstexten: nichts zu beschreiben, solange es sie nicht gibt
  ([`4-fehlende-vorgaenge/`](4-fehlende-vorgaenge/)).
- **Prüfliste P1–P11** (P12 entfallen mit 0.9.8, [`pruefliste/`](pruefliste/)): Fragen mit echtem Risiko gehen an die
  Datenschutzbeauftragte (`docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md`), die übrigen entscheidet
  der Maintainer selbst und vermerkt das Ergebnis in der Datei des Punkts (#296); P11 ist der
  Art.-9-Wortlaut zur Prüfung.

## Ablage und Eintragen

Jeder Eintrag ist eine eigene Datei im Ordner seines Abschnitts, benannt nach seiner Nummer
(`4-fehlende-vorgaenge/D-N5.md`): erste Zeile `# <Nummer>`, dann Feldzeilen
`- **Feld:** Wert` in derselben Folge wie die anderen Dateien im Ordner (#500). Text und
Überschrift eines Abschnitts stehen in seiner `README.md`. Ein neuer Punkt ist eine neue
Datei; ein erledigter bekommt den Vermerk im Feld und bleibt stehen. Ist ein ganzer Abschnitt
erledigt, zieht er unverändert ins Archiv. Aktive Einträge nennen teils archivierte Nummern
(X4, D-M3, D-M6); die stehen im Archiv.
Übersicht als Tabellen: Wiki-Seite „Rechtstexte Übersicht“, nach jedem Merge auf `main` neu
erzeugt (#503), lokal `python3 scripts/rechtstexte_uebersicht.py luecken`. Sie zeigt nur die
Abschnitte in diesem Ordner, nicht das Archiv. `scripts/tests/test_rechtstexte_uebersicht.py`
prüft die Ablage.

## 5. Zustimmung zu den Nutzungsbedingungen

Seit 0.9.8 (#731, Stand vom 20. November 2026) stimmt man den Nutzungsbedingungen mit einem
eigenen Häkchen auf `/einwilligung` zu, bei der ersten Anmeldung und nach jedem wesentlichen
Stand neu (NB §2 und §10); die App speichert Zeitpunkt und Stand. Der CC0-Hinweis über dem
Absende-Knopf gibt den Text nach §4 frei; seine Wortlaute und Kennungen stehen in
`docs/CC0_HINWEIS_WORTLAUTE.md`, die Stände in `docs/nutzungsbedingungen-staende/`. Die
Keycloak-Pflichtaktion aus #429 braucht es seit 0.9.8 nicht mehr; das Abschalten im Realm
steht in `docs/KEYCLOAK_REALM.md`. Offen: juristische Prüfung der
Wortlaute (#296); ob eine Herkunft, die schon beim Hinzufügen gespeichert wird, vom Hinweis
gedeckt ist, ist nicht entschieden. Entscheidungen und Begründungen seit #415:
[Archiv, Abschnitt 5](../archiv/rechtstexte-luecken-2026-09/README.md).
