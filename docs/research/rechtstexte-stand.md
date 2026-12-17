# Stand der vier Rechtspunkte vor dem öffentlichen Start

Stand: 18.12.2026. Research zu #1115 (Karte #1110). Keine Rechtsberatung; nur Rollen, keine Namen.

## Frage

Je Punkt (Prüfliste Rechtstexte #296, vorgelagerter Webserver #336, Log-Frist #485,
AV-Vertrag #506): Was fehlt, wer muss handeln, was kann der Maintainer selbst schließen,
realistische Frist?

## Kurzantwort

| Punkt | Was fehlt | Wer handelt | Maintainer allein? | Realistische Frist |
|---|---|---|---|---|
| #485 Log-Frist | Prüfung am Host, dann Doku- und DSE-Text nachziehen | Maintainer | **ja** | vor Welle 2, 1–2 Tage Arbeit |
| #336 Vorgelagerter Webserver | Salt-Änderung am nginx des Hosts (keine Zeile je Suche, ohne Query-String und Referrer) | Maintainer (Salt-PR, Ausrollen) | **ja**, im Rahmen der Salt-Regeln | vor Welle 2 machbar, sonst nachlaufend |
| #506 AV-Vertrag | schriftlicher Beleg, dass der Vertrag Gut gesagt abdeckt; Hetzner-Nennung nach dem Umzug | Vorstand (Beleg), Betreiber (Bestätigung), DSB (Frage 3) | nein, nur nachfragen | Januar, abhängig von Antworten |
| #296 Prüfliste | Ergebnis je P1–P11 in den Punktdateien; drei DSB-Fragen; I11 (USt-IdNr.) | Maintainer (P2–P10), DSB (Art. 9, P1, AV), Vorstand (I11) | zum größeren Teil | Maintainer-Teil vor Welle 2; DSB-Antworten realistisch Mitte bis Ende Januar |

Neu belegt: Die Log-Frist (#485) ist im Salt-Code seit 25.11.2026 umgesetzt, aber in
Löschkonzept, P7 und Datenschutzerklärung nicht nachgezogen. Das ist der schnellste Punkt.

## #485 Log-Frist

**Stand im Repo.** `docs/LOESCHKONZEPT.md` (Tabelle Fristen, Zeile „Zugriffsprotokolle des
Webservers der Anwendung, Protokolle der Anwendung“) nennt „keine; Ziel 14 Tage, noch nicht
ausgerollt“ und beschreibt den `json-file`-Treiber mit 10 MB × 3 Dateien. P7
(`docs/rechtstexte-luecken/pruefliste/P7.md`) und die Datenschutzerklärung
(`datenschutz.component.html`, Abschnitt „Protokolldateien“, „Dauer: keine Löschfrist“) sagen
dasselbe.

**Stand im Betriebscode (Salt, `origin/master` 34643ef03, 17.12.2026).** Commit 6e0eb9536
„Gut gesagt: change container logs to 14 days“ (25.11.2026): `states/gutgesagt/files/docker-compose.yml`
schreibt alle Container über den Treiber `journald`; `journald-retention.conf` setzt
`MaxRetentionSec=13day`, `MaxFileSec=1day`; `rsyslog-drop-containers.conf` hält die Zeilen vom
zentralen Logserver fern. Der Ansatz ist also ein anderer als im Löschkonzept beschrieben
(Frist statt Größe), und er ist strenger.

**Was fehlt.**
1. Am Host prüfen, dass der Stand ausgerollt ist (ältester Journal-Eintrag ≤ 14 Tage, keine
   alten `*-json.log` der Container mehr). Ein Merge in Salt ist noch kein Rollout.
2. Löschkonzept (Fristen und Abschnitt „Fristen“ unter den Protokollen), P7 und
   Datenschutzerklärung auf „14 Tage“ und `journald` umstellen; danach Release und Pin wie üblich.

**Wer:** Maintainer allein. **Frist:** vor Welle 2, eine Prüfung plus ein Doku-PR.

## #336 Vorgelagerter Webserver

**Stand.** Der nginx am Host (Salt `states/gutgesagt/files/backend-nginx.conf` für den
BFF-Host, Frontend-Host über `nginx-reverse-proxy`) hat kein eigenes `access_log` für
`POST /api/v1/search/searchByText`, `/result` oder `/beitrag/:id` und kein Format ohne
Query-String und Referrer. Kein offener Salt-PR dazu (Abfrage 18.12.2026). Der Frontend-nginx
im Repo (`nginx.protokoll.conf`) ist das Vorbild.

**Rechtlich drängend?** Weniger als beim Anlegen des Tickets: Die Datenschutzerklärung sagt
heute offen, dass diese Protokolle die volle IP-Adresse und bei direktem Aufruf der
Ergebnisseite den Suchtext enthalten und nach 14 Tagen gelöscht werden. Der Text ist also
nicht falsch; #336 ist Datensparsamkeit und ein Versprechen aus der VISION (geteilte Links
werden nicht protokolliert).

**Was fehlt.** Salt-Änderung: für die drei Pfade `access_log off`, sonst ein Format ohne
`$request_uri`-Query und ohne Referrer; ob das IPv4-Gateway davor eigene Zugriffszeilen
schreibt, dabei mitprüfen. Danach Test-Highstate, Prüfung per Aufruf und Log, Prod; dann
`docs/LOESCHKONZEPT.md` und den Abschnitt „Protokolldateien“ der Datenschutzerklärung anpassen.

**Wer:** Maintainer (PR in Salt, Ausrollen erst Test, dann Prod); Review nach den Salt-Regeln.
**Frist:** vor Welle 2 machbar. Kann ohne Risiko nachlaufen, weil der Text heute stimmt.

## #506 AV-Vertrag

**Stand.** DSFA (Kopf und 8.4, Stand 27.11.2026): „AV-Vertrag laut Vorstand geschlossen“, als
Annahme vermerkt, nicht als Beleg; Datum und Unterzeichnung stehen nicht im Repo. Die
Gesamtrisiko-Einstufung „kein hohes Risiko“ hängt ausdrücklich daran; wäre die Annahme
falsch, wären R4 und das Gesamtrisiko hoch (Art. 36). `docs/VERARBEITUNGSVERZEICHNIS.md`
führt die Abdeckung noch als **offen**, auch für den neuen Zweck Update-Mail (T21).
Die Datenschutzerklärung („Wo deine Daten liegen“) nennt weiter Hetzner als
Unterauftragsverarbeiterin; die DSFA spricht von Hosts im Rechenzentrum in Nürnberg.
`docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md` Frage 3 ist ohne Ergebnis.

**Was fehlt.**
1. Ein Beleg mit Datum, dass der Vertrag Gut gesagt (Server, Anmeldedienst, Mailversand)
   abdeckt, etwa eine schriftliche Bestätigung des Vorstands oder des Betreibers. Nicht der
   Vertrag selbst ins Repo, nur der Vermerk „belegt am …, durch Rolle …“.
2. Klären, ob Hetzner nach dem Umzug noch Unterauftragsverarbeiterin ist; danach den Satz in
   der Datenschutzerklärung anpassen oder bestätigen.
3. Vermerke in DSFA, Verarbeitungsverzeichnis und Frage 3 nachziehen.

**Wer:** Vorstand (Beleg), Betreiber (Bestätigung Unterauftrag), Datenschutzbeauftragte
(Frage 3). Der Maintainer kann nur anfragen und danach die Texte nachziehen.
**Frist:** Januar; hängt an Antworten über die Feiertage.

## #296 Prüfliste Rechtstexte

**Stand.** Seit 02.11.2026 gilt: nur die Fragen mit echtem Risiko gehen an die
Datenschutzbeauftragte (Art. 9 bei Ranglisten, P1, AV-Vertrag), P2 bis P10 entscheidet der
Maintainer selbst und vermerkt das Ergebnis in der Datei des Punkts
(`docs/rechtstexte-luecken/pruefliste/README.md`). Stand 18.12.2026:

- Keine der Dateien P1 bis P11 trägt ein Ergebnis; P12 ist mit 0.9.8 entfallen.
- `docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md`: alle drei Fragen „Ergebnis: …“, Stand 02.11.2026.
  Die DSFA (Abschnitt 6) sammelt dazu acht Fragen an Vorstand und DSB; Frage 7 (Widerruf,
  Löschauftrag binnen sieben Tagen) entscheidet laut DSFA über eine Konsultation nach Art. 36.
- I11 (USt-IdNr.): offen, Rückfrage an den Vorstand.
- Anrede: erledigt (überall „du“, #222).
- Einzelne Punkte hat die juristische Begleitung inzwischen geprüft (Jura-Akten 26.11., 28.11.,
  08.12. und 09.12.2026, etwa Kampagnenwörter, Empfänger, Teams); diese Ergebnisse sind in den
  Fachdokumenten vermerkt, aber nicht als Ergebnis in den Punktdateien.
- Der Ticket-Text nennt noch `docs/RECHTSTEXTE_LUECKEN.md`; die Liste liegt heute in
  `docs/rechtstexte-luecken/`. Die Kriterien zu X4 und „Community-Richtlinien“ betreffen das
  Archiv.
- Seit der Schalter-Diät (14.12.2026) sind laut DSFA 8.7 mehrere Einstufungen neu zu bewerten
  (Risiko 1 und 3, R7, R10, R11); das hängt an derselben Prüfrunde.

**Was der Maintainer selbst schließen kann.** P2 bis P10 je mit einer Zeile „Ergebnis
(Maintainer, Datum): …“; die Akzeptanzkriterien des Tickets auf die neue Ablage umschreiben;
Ergebnisse der Jura-Akten in die Punktdateien übernehmen.

**Was nicht.** P1, P11 und die Art.-9-Frage brauchen die DSB (oder die juristische Begleitung);
I11 den Vorstand; die Neubewertung nach 8.7 ist eine DSFA-Aufgabe mit DSB-Beteiligung.

**Frist.** Maintainer-Teil: zwei bis drei Arbeitsstunden, vor Welle 2 machbar. DSB-Teil:
realistisch Mitte bis Ende Januar.

## Folgerung für #1116 (Start vor Abschluss?)

- Vor Welle 2 schließbar ohne Dritte: #485 komplett, #336 technisch, #296 Maintainer-Teil.
- Nachlaufend mit offenem Vermerk: #506 und die DSB-Fragen. Der Prüfstein dafür ist die DSFA:
  Sie trägt „kein hohes Risiko“ nur unter der Annahme zum AV-Vertrag. Ein schriftlicher Beleg
  dazu ist deshalb der wichtigste Punkt, der nicht in der Hand des Maintainers liegt.

## Quellen

- Issues #296 (mit drei Kommentaren vom 30.10.2026), #336, #485, #506; Abruf über die API am
  18.12.2026. #336, #485 und #506 haben keine Kommentare.
- Repo `main` @ 5d4fe91e6: `docs/LOESCHKONZEPT.md`, `docs/DSFA.md`,
  `docs/VERARBEITUNGSVERZEICHNIS.md`, `docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md`, `docs/STATUS.md`,
  `docs/rechtstexte-luecken/` (README, `pruefliste/P1.md` bis `P12.md`, `1-impressum/I11.md`),
  `mvp/frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.html`.
- Salt `origin/master` 34643ef03 (17.12.2026): `states/gutgesagt/files/docker-compose.yml`,
  `journald-retention.conf`, `rsyslog-drop-containers.conf`, `backend-nginx.conf`,
  `states/gutgesagt/init.sls`; Commit 6e0eb9536 (25.11.2026). Offene Salt-PRs am 18.12.2026:
  nur ein Renovate-Update zu Gut gesagt, nichts zu #336.
