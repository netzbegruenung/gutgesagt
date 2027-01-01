# DSFA-Nachtrag: Spielgefühl und Wirkung (Vorstands-Go)

> **KI-gestützter Entwurf, keine Rechtsberatung.**
> Herkunft: juristischer Entwurf vom 27.11.2026, Teil A, inhaltlich unverändert übernommen.
> Einschübe in eckigen Klammern [Prüfvermerk …] sind nachträglich ergänzt und verweisen auf
> die Prüfvermerke am Code am Ende. Mit ❔ markierte Stellen sind Fragen an die
> Datenschutzbeauftragte; wo ein Prüfvermerk eine ❔-Frage am Code beantwortet, steht das in
> der Klammer dahinter.
>
> **Stand 27.11.2026 (Entscheidung des Maintainers):** Rat der Datenschutzbeauftragten:
> angenommen (27.11.). Go des Vorstands: angenommen (27.11.). Vermerkt auf Entscheidung des
> Maintainers; ein schriftlicher Beleg liegt dem Repo nicht bei. Die ❔-Stellen bleiben als
> Fragen markiert und halten das Go nicht auf.

Ergänzt [`docs/DSFA.md`](./DSFA.md) um die Daten, die mit dem Spielgefühl-Modell und den
Wirkungs-Funktionen dazukommen. Die Nummern sind die der Verarbeitungen in `docs/DSFA.md`:
V9a, V10 und V21 stehen dort und im Verzeichnis
([`docs/VERARBEITUNGSVERZEICHNIS.md`](./VERARBEITUNGSVERZEICHNIS.md)); V23 kommt mit dem
DSFA-Stand vom 25.11. (#780, Zählung bis V27) in die DSFA, ins Verzeichnis noch nicht;
V28 bis V31 sind neu und dort noch **offen**, bis die DSFA sie als eigene Verarbeitungen
beschreibt. Eine Zeile je Datum: Risiko · Maßnahme · Restrisiko. Fundstellen auf `main` @
`d3b3def7` (27.11.2026), in den Prüfvermerken 2 und 4 auf `main` @ `62adefa3` (27.11.2026,
nach #862, #863 und #864), `ss/` = `mvp/backend/semantic-search-service/app/`.

**Nachgezogen 16.12.2026 (#1048, Entwurf, nicht juristisch geprüft):** Seit der Schalter-Diät
(14.12.2026) sind die Funktionen aus V28 bis V31, die Anzeige des Teams am Namen und die
Merkliste Basisfunktion ohne Schalter. Schalter sind hier nur noch `spickzettel_konto`
und `team_duelle`; Team live ist seit v1.8.0 Basisfunktion (V29, Weg A), `start_einfach`, die Häppchen-Punkte samt Wochen-Serie und der
Punkteflug sind seit der zweiten Schalter-Diät (19.12.2026) Basisfunktion. Welche
Bedingungen weiter gelten, steht in DSFA 8.7. Die Restrisiken der Zeilen V28 bis V31 und das
„Restrisiko gesamt“ sind **neu zu bewerten**; unten stehen die alten Werte.

Rahmen: alles Opt-in, für die Person Standard aus (bis 14.12.2026 dazu Schalter, Standard aus); Art.-9-Nähe, weil Nutzung auf politische Haltung schließen
lässt; Rechtsgrundlage Art. 9 Abs. 2 lit. a (Einwilligung), wo Profil oder Vergleich entsteht,
sonst Art. 6 Abs. 1 lit. f mit Art.-9-Mitwirkung wie V10.

| # | Datum (neu) | Risiko | Maßnahme | Restrisiko |
|---|---|---|---|---|
| V28 | Spielgefühl-Stufe (aus / nur für mich / Saison-Rangliste), Namenswahl, Zufallsname, Kennung des Wortlauts, Zeitpunkt (#849) | Vorbelegung, gebündelte Einwilligung | eine Auswahl (Radiogruppe) mit drei gleichwertigen Stufen, keine Vorauswahl; Kurzzeilen je Stufe (Berechnung und Sichtbarkeit) vor dem Speichern, seit spielgefuehl-2026-12-18 Teil des Wortlauts; Satz „Mit „Speichern“ willige ich in die gewählte Stufe ein (Art. 9 DSGVO)“ über dem Knopf, seit spielgefuehl-2026-12-18 Teil des Wortlauts; voller Wortlaut aufklappbar, die ausdrückliche Einwilligung einmal im Fuß; Namenswahl Pflicht ohne Vorauswahl, die Warnung „Ein Zufallsname schützt nicht sicher davor, erkannt zu werden.“ sichtbar daran; Kennung spielgefuehl-2026-12-23 (Jura 23.12.2026; die Einleitung nennt auch die Übungen und die Punkte für gleich gewählte Themen; davor spielgefuehl-2026-12-18, Jura 17.12.2026), frühere Antworten werden weich neu gefragt: Die bisherige Stufe wirkt bis zur Antwort, die Frage steht ohne Vorauswahl | gering |
| V28 | Rangliste: Name, Platz, Punkte, Abzeichen, sichtbar nur für angemeldete Mitspielende | Offenlegung von Aktivität und Parteinähe ggü. Dritten (Art. 9) | nur Stufe 3; Zufallsname wählbar; erst ab 10 Teilnehmenden sichtbar; kein Abruf ohne Anmeldung (Code prüfen ❔) [Prüfvermerk 1: bestätigt]; im Wortlaut: Mitspielende sehen deinen Namen, ein Zufallsname erschwert das Erkennen, schützt aber nicht sicher; Übergang: alle zurückgesetzt und neu gefragt; Abzeichen = Zahl aller erreichten Meilensteine, seit 28.11.2026 (Entscheidung Maintainer) auch der für das eigene Tun (erster Einwurf, erster sichtbarer Beitrag, erste Gegenrede, erste 10 Bewertungen), ohne die zwei nur im Gerät. Zusätzliches Risiko gering: Die Punkte fürs Tun zeigt die Rangliste ohnehin, nur Stufe 3 ab 10 Teilnehmenden, der Wortlaut nennt den Rückschluss auf das Engagement; nur eine Zahl, keine neuen Daten oder Empfänger. | gering bis mittel |
| V28 | Widerruf (#853) | Widerruf schwerer als Erteilung (Art. 7 Abs. 3) | Nein/Aus/Widerruf immer speicherbar, auch bei Schalter aus; Widerruf entfernt Rangliste, Punkte, Abzeichen sofort; sichtbarer Weg auf der Datenschutzseite (Folge-PR) **Bedingung fürs Go**, spätestens vor Vorhut-Ausweitung [Prüfvermerk 4: sichtbarer Weg gemergt mit #862 und #864, Bedingung fürs Go erfüllt] „Aus“ in derselben Gruppe, gleiche Schrittzahl wie die Erteilung. | gering, sobald Folge-PR da [Prüfvermerk 4: da] |
| V28 | Punkte aus Nutzungsereignissen, 90 Tage (ab 2. Saison 100) | Profilbildung über Zeit | nur mit Stufe ≥2; Löschung nach Frist (LOESCHKONZEPT); 100 Tage nur für neu erhobene Ereignisse, DSE vorher | gering |
| V28 | Punkt je Bewertung fremder Beiträge, ≤3/Tag, Richtung zählt nicht | Rückschluss auf Meinung | Richtung fließt nicht ein; Deckel | gering |
| V30 | Muster-Hinweise und Paar-Prüfwerte (Zweitkonten/Absprachen; ab Kennung spielgefuehl-2026-11-27 auch Zustimmungen, nur Admin-Hinweis, keine Wirkung auf Punkte/Rangliste) | Verdacht gegen Einzelne, Art.-9-Profil | nur wenn beide aktuell eingewilligt (auch beim Erzeugen geprüft); Paar-Prüfwerte ohne Kontozuordnung, Schlüssel nur im Arbeitsspeicher, nicht einzeln löschbar, Verfall nach 7 Tagen; Hinweise (am Konto) höchstens 56 Tage, beim Widerruf sofort gelöscht; Zustimmungen nur für Konten mit neuer Kennung [Prüfvermerk 2: auf `main` gebaut mit #863]; nur Admin, ein Mensch entscheidet, keine automatische Sperre (Art. 22 greift nicht ❔) | gering |
| V9a | Nutzung ohne Anmeldung: Tages-Prüfwert aus dem Anschluss (IPv6 /64, Schlüssel je Tag nur im Speicher, nach Tageswechsel verworfen, Adresse nicht gespeichert; bestehend, M2) [Prüfvermerk 3: bestätigt] plus Deckel (#857): Platz-Prüfwert aus Beitrag, Tag, Platznummer | Erfassung Besuchender | Deckel ohne Besuchermerkmal; kein Speicherzugriff im Endgerät (kein § 25 TDDDG ❔); ≤1 je Anschluss und ≤3 insgesamt je Beitrag und Tag | gering |
| V9a | öffentliche Saison-Summe (#814), Zähler „Meldungen ohne Konto“ | Einzelne erkennbar bei kleinen Zahlen | erst ab 3 Wochen × 25 Personen; Drosselung insgesamt, ohne Adresse | gering |
| V10 | „Dein nächster Schritt“ (#789/#816), Antworten-Hinweis (#760) | Profil aus eigenem Verhalten | beim Abruf berechnet, nichts gespeichert; Weggeklicktes nur im Browser 7 Tage | gering |
| V21 | Profilbildwahl, „schon gesehen“, „Ton bei Erfolgen“ (#809) | Speicher im Endgerät | vom Nutzer gewünscht (§ 25 Abs. 2 Nr. 2 TDDDG ❔) | gering |
| V23/V29 | Teams nach Gruppe, Team-Fortschritt/Quests (#813/#815) | Rückschluss auf Einzelne im Team (auch aus der Differenz zweier Stände) | Team-Summe erst ab 5 Mitgliedern; Gruppenname nur mit schriftlicher Zustimmung; Option: Summe nur wöchentlich | gering |
| V29 | Team live (bis v1.8.0 Schalter `team_live`, Jura-Akte 28.11.2026; seit v1.8.0 Basisfunktion, Jura 19.12.2026 Weg A): im Alltag der Stand des abgeschlossenen Vortags, an Veranstaltungstagen die Tagessumme bis zur letzten vollen Stunde; Mitgliederzahl, Quest in Dritteln; Stunden- und Tageszähler je Team ohne Kennung (`team_stunden`) | Echtzeit-Differenz/Saalbeobachtung an Veranstaltungstagen: Zählersprung zeitgleich mit einem öffentlichen Beitrag verrät die Teamzugehörigkeit, Sprung der Mitgliederzahl den Beitritt einer beobachteten Person; im Dauerbetrieb dazu Dauerbeobachtung (Schnittmenge über viele Tage) | Im Alltag gibt nur der letzte Block eines Tages frei, mit allen Blöcken des Tages, ab 10 verschiedenen Beitragenden am Tag; Mitgliederzahl täglich. 1-h-Blöcke nur an angekündigten Veranstaltungstagen (Einstellungen `team_live_von` bis `team_live_bis`), vorberechnet 15 min nach Blockende, ab 10 verschiedenen Beitragenden (Übertrag), Mitgliederzahl dort stündlich. Nach einem Neustart zählen nur Beitragende ab dem Neustart (Prüfwerte nur im Arbeitsspeicher): Es wird seltener freigegeben, nie zu früh. Live ab 20 Mitgliedern, Summen auf 10 abgerundet, Quest-Stufe nur aus freigegebenen Blöcken, kein laufender Stand, kein Rauschen, nur App (kein öffentlicher Endpunkt, kein Beamer); Zähler mit dem Wochenwechsel gelöscht, montags kein Vortag. Restrisiko (neu bewertet 19.12.2026): Plausibilitätsgewinn zur Teamzugehörigkeit bei Personen, die viel öffentlich posten; dass an einem Tag (an Veranstaltungstagen in einer Stunde) weniger als 10 Mitglieder aktiv waren; Beitrittsfenster auf etwa einen Tag (an Veranstaltungstagen eine Stunde). Art. 36 entfällt | gering |
| V28 | Häppchen-Punkte (`haeppchen_punkte`, #931/#936, Basisfunktion seit 19.12.2026): je Person, Woche und Art eine Zeile mit 15 oder 5 Punkten; Team-Wochenzahl geübter Häppchen; Mini-Rangliste am Ende | Rückschluss, ob jemand die beste Antwort erkannt hat (Übungsstand, kein Art.-9-Inhalt); Profil über Zeit; Teamzahl verrät Einzelne | unter der heutigen Spielgefühl-Einwilligung ohne Zusatzknöpfe (Entscheidung Maintainer 08.12.2026, kalkuliertes Risiko; seit spielgefuehl-2026-12-23 nennt die Einleitung die Übungen, Jura 23.12.2026, das Restrisiko bleibt nur für frühere Antworten bis zur neuen); nur ab „Nur für mich“; Tipp nie gespeichert; 400 Tage, bei „Aus“, beim Art.-9-Widerruf und mit dem Konto sofort; Team-Ziel aus der auf 10 abgerundeten Mitgliederzahl (Rest: „geschafft“ der Vorwoche kann beim Zehnersprung kippen); `beste` meldet der Browser (Neuladen bringt 15 statt 5, Deckel 45 je Woche hält); Teamzahl wie die anderen erst ab 5 Mitgliedern, gerundet, nur abgeschlossene Wochen, nie Team gegen Team; Mini-Rangliste nur Stufe 3 ab 10 Teilnehmenden; seit 19.12.2026 Basisfunktion ohne Schalter (Bedingung DSFA-Versand entfallen, Entscheidung Maintainer 19.12.2026); weiter nur ab „Nur für mich“, Tipp nie gespeichert, 400 Tage. Admin-Auswertung „Kommen Leute wieder?“ (#1019, Jura 12.12.2026, DSE-Satz im Punkte-Absatz): aus denselben Zeilen je abgeschlossener Woche die Zahl der Konten, die ein Häppchen geübt haben, und wie viele davon in mindestens zwei Wochen; nur Admins, nur Summen ohne Kennung, Werte unter 5 ohne Zahl, fester Zeitraum von sechs Wochen, damit sich nicht über Differenzen verschiedener Zeiträume kleine Zahlen herausrechnen lassen; nichts zusätzlich gespeichert, nichts veröffentlicht. Rest: Wer vor und nach einem bekannten Widerruf oder Wochenwechsel abruft, kann an einer Differenz von 1 ablesen, ob eine Person in einer Woche bzw. mehrfach geübt hat; nur Admins, die ohnehin Zugriff auf die Datenbank haben. Rechtsgrundlage der Auswertung: Art. 9 Abs. 2 lit. j DSGVO i. V. m. § 27 BDSG; Abwägung: nur Summen ohne Kennung, Schwelle 5, fester Zeitraum, nur Admins, keine zusätzliche Speicherung außer dem Widerspruchsvermerk. Widerspruchsvermerk (Kennung, Tag des Eingangs) bis zur Löschung des Kontos; Art. 6 Abs. 1 lit. c i. V. m. Art. 21 Abs. 6 DSGVO; sonst keine zusätzliche Speicherung. (Jura 13.12.2026: die Spielgefühl-Einwilligung trägt die Auswertung nicht; Hinweis mit Widerspruchsrecht nach Art. 21 Abs. 6 DSGVO in der DSE vor dem Ausrollen.) Widerspruch per E-Mail: Ein Admin trägt die Kennung mit dem Tag des Eingangs in `auswertung_widerspruch` ein; das Konto zählt ab dem nächsten Abruf nicht mehr mit, die Zeile geht mit dem Konto; Antwort an die Person binnen eines Monats (Art. 12 Abs. 3 DSGVO). Wochen-Serie (mit den Häppchen-Punkten Basisfunktion seit 19.12.2026; ADR 0004, Ergänzung 09.12.2026; Jura 09.12.2026: unter derselben Einwilligung): beim Abruf aus denselben Zeilen gerechnet, nichts zusätzlich gespeichert; die Serie sieht nur die Person selbst; keine Erinnerung, kein Countdown und kein „Serie in Gefahr“, damit kein Druck entsteht; keine Punkte, kein Einfluss auf Rangliste oder Team. Spickzettel im Konto (Schalter `spickzettel_konto`, Jura 10.12.2026): je Person, Häppchen (Woche, Art) und Tag eine Zeile ohne Text, nur mit Art.-9-Einwilligung und sonst nur im Browser; Risiko wie bei `haeppchen_geuebt` (Rückschluss auf Lernstand und Themen), gemindert durch „Entfernen“, Löschen beim Widerruf, mit dem Häppchen und mit dem Konto, Übernahme nur auf Klick mit gleich gestaltetem „Nein“; unabhängig vom Spielgefühl, ohne Punkte | gering |
| V31 | Wirkungs-Echo, Danke-Knopf (#817), Spalte gesehene_nutzung.echo | Autor erfährt Nutzung | nur Zahlen, keine Personen; danke_ohne_konto nur als Variante B (+1 ohne Prüfwert, Jura 09.12.2026) | gering |

**Schwelle (Art. 35 Abs. 1):** DSFA durchgeführt, weil zwei Kriterien vorliegen (Daten zu
politischer Meinung, Bewertung/Scoring); dagegen stehen kleiner Kreis, Freiwilligkeit,
Voreinstellung aus, Pseudonymwahl.

**Bedingungen fürs Go:** sichtbarer Widerrufsweg (#853-Folge-PR) [Prüfvermerk 4: erfüllt mit
#862 und #864], Rangliste ohne Abruf ohne
Anmeldung (✅ belegt im Code: require_user, test_rangliste_api.py:215) [Prüfvermerk 1],
Wortlaut Stufe 3 (✅ selbst gelesen, spielgefuehl.py:93–104 origin/main 27.11.)
[`ss/domain/spielgefuehl.py`, Zeilen auf `d3b3def7`], DSE und VVT ergänzt vor dem Einschalten
[Stand 27.11.: DSE-Satz zu `muster_stimmen` laut Einschalthinweis drin
(`ss/services/schalter_service.py:685`); Verzeichnis für V28 bis V31 noch offen, vor dem
Einschalten nötig] [Nachtrag: im Verzeichnis als T16 bis T19 ergänzt].
Offen ❔: Mindestalter 16 für Stufe ≥2 (Art. 8, falls Mitglieder unter 16 die App nutzen).

**Restrisiko gesamt:** kein hohes. Begründung: Jede Verarbeitung mit Profil- oder
Vergleichscharakter hängt an einer gesonderten, widerrufbaren Einwilligung ohne Vorauswahl.
Sichtbar wird nur, wer es wählt, auf Wunsch unter Zufallsnamen. Fristen sind kurz (7 bis 100
Tage), Ereignisse ohne Konto tragen kein Besuchermerkmal [Prüfvermerk 3: gilt für den Deckel; der Tages-Prüfwert entsteht aus dem Merkmal und gilt bis zum Tageswechsel], und kleine Zahlen sind gesperrt.
**Ausgenommen** und damals deshalb aus (Schalter seit 14.12.2026 weg): teams_oeffentlich, merkliste (aufrufe_zaehlen zählt seit Jura 09.12.2026 ohne Personenbezug und fällt hier heraus). Für sie wäre
ein hohes Restrisiko möglich, also gesonderte Prüfung und gegebenenfalls Konsultation der
Aufsicht (Art. 36, bis 8 Wochen 📖) nach der BDK. [Stand 09.12.2026: merkliste gesondert
geprüft, Jura frei, Restrisiko gering: nur selbst sichtbar, gedeckt von der Art.-9-Einwilligung,
beim Widerruf gelöscht; „was ich mir merke“ kommt in die nächste Fassung des Wortlauts (#976); teams_oeffentlich:
Jura frei mit eigener Einwilligung, Restrisiko neu zu bewerten (DSFA 8.7, R10).]

## Prüfvermerke am Code

1. **Rangliste ohne Anmeldung nicht abrufbar: bestätigt.** Beide Endpunkte
   (`GET /api/v1/rangliste` und `PUT /api/v1/rangliste/einwilligung`) hängen an
   `Depends(require_user)` (`ss/api/v1/rangliste.py:161` und `:211`). `require_user`
   antwortet 401, wenn `X-User` fehlt oder `anonymous` ist, wie es das BFF für öffentliche
   Aufrufe setzt (`ss/dependencies.py:769–779`). Der Test `test_ohne_anmeldung_401`
   (`ss/tests/unit/api/test_rangliste_api.py:215`) prüft beide Endpunkte ohne `X-User` auf
   401; den Fall `X-User: anonymous` deckt er nicht eigens ab. Davor sperrt schon das BFF:
   `/api/v1/rangliste` steht nicht in `EndpointPolicy.AllowAnonymous`
   (`mvp/backend/BFF/Proxy/EndpointPolicy.cs:24`), ohne Anmeldung antwortet es 401
   (`mvp/backend/BFF/Program.cs:537–540`). Andere Wege zur Rangliste gibt es nicht: Die übrigen
   Aufrufer des Ranglisten-Dienstes nehmen nur Einträge zurück (Widerruf). Die Rangliste
   selbst liefert der Dienst nur Teilnehmenden und erst ab `MIN_TEILNEHMENDE` = 10
   (`ss/services/rangliste_service.py:104`, `ss/domain/rangliste.py:44`).
2. **Zustimmungen als Merkmal der Muster-Prüfung (V30): auf `main` gebaut mit #863.**
   Fundstellen auf `62adefa3`
   (den Schalter gibt es seit 14.12.2026 nicht mehr):
   - Schalter `muster_stimmen`, Obergrenze von Haus aus aus, wirkt nur mit
     `spielgefuehl_buehne` (`ss/services/schalter_service.py:672`, Feld `muster_stimmen_aktiv`
     in `ss/core/config.py:429`).
   - Kennung `spielgefuehl-2026-11-27` (`STIMMEN_WORTLAUT`, `ss/domain/spielgefuehl.py:41`); die
     Frage zeigt sie nur bei wirksamem Schalter und fragt Konten, die zu
     `spielgefuehl-2026-11-26` ab „Nur für mich“ eingewilligt haben, neu (`neu_fragen`,
     `ss/domain/spielgefuehl.py:196`).
   - Erzeugen: Eine Zustimmung (nicht eine Ablehnung) meldet `zustimmung_fuer_muster` nur bei
     wirksamem Schalter und wenn beide Konten dem neuen Wortlaut und der Art.-9-Einwilligung
     zugestimmt haben, geprüft bei jeder Meldung (`ss/api/v1/voting.py:83`, Aufruf `:130`);
     das Admin-Dashboard prüft beim Zeigen erneut (`ss/services/muster_hinweise_service.py`,
     `hinweise`).
   - Löschlauf `ohne_einwilligung_loeschen` (`ss/services/muster_hinweise_service.py:211`, im
     täglichen Lauf `:279`): löscht alle Hinweise, bei denen nicht mehr beide Konten wirksam
     eingewilligt haben; der Widerruf der Art.-9-Einwilligung löscht die Hinweise aus
     Zustimmungen sofort mit (`ss/api/v1/art9_einwilligung.py:175`).
   - Fristen wie in der Zeile: Paar-Prüfwerte 7 Tage (`MUSTER_FENSTER_TAGE`,
     `ss/services/entdoppelung.py:51`), Hinweise höchstens 56 Tage (`MUSTER_FRIST_TAGE`,
     `ss/services/muster_hinweise_service.py:70`).
3. **Nutzung ohne Anmeldung (V9a): bestätigt.** Ohne Anmeldung bildet der Zähl-Endpunkt den
   Tages-Prüfwert aus dem Besuchermerkmal (`ss/api/v1/usage.py:485`). Das Merkmal ist der
   Anschluss, bei IPv6 sein /64, unter einem HMAC mit einem Schlüssel, der je Tag zufällig
   entsteht und nur im Speicher liegt; die Adresse wird weder gespeichert noch geloggt
   (`ss/utils/besucher_pseudonym.py`, Kopf). Dazu kommt der Deckel je Beitrag und Tag
   (`deckel_pruefwerte`, `ss/api/v1/usage.py:488–490`; `punkte_nutzung_ohne_anmeldung_je_tag`
   = 3 in `ss/core/config.py:459`). Der Tages-Prüfwert liegt in der Tabelle `nutzung_heute`;
   `pruefwerte_verwerfen_im_takt` verwirft die Zeilen nach jedem Tageswechsel
   (`ss/services/entdoppelung.py:17–19`, `:190`).
4. **Sichtbarer Widerrufsweg (V28, Bedingung fürs Go): gemergt mit #862 und #864, Bedingung
   erfüllt.** Fundstellen auf `62adefa3`:
   - Datenschutzseite: Kasten „Einwilligung widerrufen“ unter „Deine Rechte“ mit den Knöpfen
     zum Ausschalten, auch wenn die Schalter aus sind; ohne Anmeldung ein Weg zum Anmelden
     (`mvp/frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.html:1636`),
     dazu ein Sprung dorthin aus dem Abschnitt zum Spielgefühl (#862).
   - „Meine Antworten“: je gespeicherter Einwilligung eine Zeile „Ausschalten“, auch wenn die
     Spielgefühl-Karte leer ist
     (`mvp/frontend/gutgesagt-frontend/src/app/meine-beitraege/meine-beitraege.component.html:66`,
     #862). Seit dem 01.12.2026 (juristische Prüfung vom selben Tag) stehen die Zeilen
     „Ausschalten“ in den Datenschutz-Einstellungen (`einwilligung/einwilligung.component.html`,
     `app-widerrufbar` unter der Spielgefühl-Karte); „Meine Antworten“ zeigt dafür immer, ohne
     Bedingung, die Links „Spielgefühl und Einwilligungen ändern oder ausschalten“ (dorthin) und „Meine Teams“
     (Seite Fortschritt, Reiter Teams, mit „Team verlassen“), per Spec abgesichert.
   - Dieselbe Liste nennt auch „Team öffentlich am Namen“; zurückgenommen wird es über
     `PUT /api/v1/teams/oeffentlich`, auch ohne Schalter (`ss/api/v1/widerrufbar.py:74`,
     `ss/api/v1/teams.py:224`; #864).

## Nachtrag Duell der Woche (Jura 10.12.2026)

„Duell der Woche (Schalter `team_duelle`): Neu ist, dass ein zweites Team Name und gerundeten Wert je Mitglied eines Teams sieht. Bei Teams nach Ort oder Gruppe verrät das Ort bzw. Gruppe und politische Nähe der Mitglieder in Summe. Maßnahmen: eigene Einwilligung je Person und Team; ab 5 Einwilligenden; nur der Wert je Mitglied, auf 0,5 gerundet, nur die Größenklasse; nur angemeldet und in der App; keine Tabelle aller Duelle; Gruppenleitung informiert, Widerspruch per Admin-Häkchen; keine Kennung in den Wochenzeilen, 400 Tage. Restrisiko gering. Offen bleibt: Beim Zählen wird im Moment nachgeschlagen, ob nutzende Personen in einem der Teams sind (nicht gespeichert); und wer über `team_oeffentlich` die Mitglieder kennt, sieht dazu einen Wert je Mitglied. Beides bleibt ein Aggregat ab 5.“

Umsetzung: Wortlaut `team-duell-2026-12-10` in `ss/domain/team_duell.py`, Häkchen „nicht ins Duell“ und Tag der Info in `team_duell_einstellungen` (Admin → Einladungen, `PUT /api/v1/einladungen/teams/duell`), Satz an die Gruppenleitung `DUELL_GRUPPEN_SATZ` ebenda; DSE-Absatz hinter dem Schalter, Abschnitt „Teams“; Verzeichnis T17a. Widerruf jederzeit: „Ohne Duell weiter“ unter „Fortschritt“, Reiter „Teams“, bei jedem gespeicherten Ja, auch bei Schalter aus, „nicht ins Duell“ oder in einer anderen Saison (`duell_ja_gespeichert`), und eine Zeile in den Datenschutz-Einstellungen (`GET /api/v1/usage/users/me/widerrufbar`, `team_duelle`); `PUT /api/v1/teams/meine/{id}/duell` nimmt ein Nein immer an.

## Nachtrag Anregungen Stufe 1 (Jura 09.12.2026, #804)

Anregungen Stufe 1: Galerie über vorhandene Beiträge, keine neuen Daten außer Kniff/‚Darum wirkt’s‘ (Teil des Beitrags); ‚Gepostet von‘ Dritter nur bei öffentlichen Konten (lit. f, Art. 14 Abs. 5 lit. b, DSE); Melden an Kachel und Detail; kein Targeting/Entgelt (TTPA); Risiko gering.

Ergänzung 15.12.2026 (Jura 16.12.2026 frei): Bis zu zwei Anregungen zeigt auch die einfache Startseite (Basisfunktion `start_einfach` seit 19.12.2026), nur mit Titel, Kniff und Plattform, ohne „Gepostet von“. Melden geht dort nicht an der Kachel, sondern auf der Beitragsseite, zu der sie führt. Die Daten kommen aus derselben Schnittstelle (`GET /api/v1/anregungen`): Ein gesperrter Post fehlt auf beiden Seiten.

Ergänzung 01.01.2027 (Startseite ruhiger): Die Startseite zeigt keine Anregungen mehr; das Raster mit den zwei Kacheln ist entfernt. Es bleibt ein Link „Alle Anregungen ansehen“, der nur erscheint, wenn es mindestens eine Anregung gibt (ein Abruf derselben Schnittstelle mit `limit=1`, angezeigt wird daraus nichts). Der Satz dazu in der Datenschutzerklärung ist gestrichen.
