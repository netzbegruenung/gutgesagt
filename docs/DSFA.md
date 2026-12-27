# Datenschutz-Folgenabschätzung

> **Entwurf, nicht juristisch geprüft.** Keine Rechtsberatung. Verantwortlich ist der Vorstand
> der Netzbegrünung; die Datenschutzbeauftragte ist zu beteiligen (Art. 35 Abs. 2), die Fragen
> an beide stehen in Abschnitt 6. **Stand 27.11.2026 (Entscheidung des Maintainers):** AV-Vertrag
> laut Vorstand geschlossen; Go des Vorstands angenommen. Beides ist hier als Annahme vermerkt,
> nicht als Beleg (AV-Vertrag: 8.6, F1; Go: Abschnitt 7); Datum und Unterzeichnung des Vertrags stehen nicht im Repo.
> Die Punkte haben seit der Schalter-Diät (14.12.2026) keinen Schalter mehr (8.7). Aussagen ohne Beleg im Repo oder in der Konfiguration des Betreibers stehen als
> **offen** da.

Abschnitte 1 bis 7 prüfen Punkte, Quests und Ranglisten, Abschnitte 8 und 9 alle übrigen
Verarbeitungen des Dienstes (#374). Das Verzeichnis der Verarbeitungstätigkeiten (Art. 30)
steht in [`docs/VERARBEITUNGSVERZEICHNIS.md`](./VERARBEITUNGSVERZEICHNIS.md) und verweist je
Tätigkeit hierher.

**Nachgezogen 16.12.2026 (#1048, Entwurf, nicht juristisch geprüft):** Seit der Schalter-Diät
(14.12.2026) haben viele hier geprüfte Funktionen keinen Schalter mehr und sind Basisfunktion.
Berichtigt sind die Stellen, die sie „ausgeschaltet“ oder „nicht im Betrieb“ nannten. Die
Bedingungen, die an den Schaltern hingen, und die Liste der Einstufungen, die **neu zu bewerten**
sind, stehen in 8.7; neu eingestuft ist hier nichts. Welche Fassung wo läuft, sagt diese DSFA nicht.

**Nachgezogen 27.11.2026:** `main` @ `62adefa3` eingemergt, darin der Absatz zu Zustimmungen in
den Muster-Hinweisen (#863, V11); die Spielgefühl- und Wirkungs-Funktionen (V28 bis V31) bewertet
der Nachtrag `docs/DSFA_NACHTRAG_SPIELGEFUEHL.md` (#860). Annahmen nach Entscheidung des
Maintainers: AV-Vertrag laut Vorstand geschlossen (F1), Go des Vorstands (Abschnitt 7). Die
übrigen Fundstellen sind nicht neu geprüft und gelten auf dem Stand vom 25.11.

**Stand 25.11.2026:** Code `main` @ `34f8b1fb` (einschließlich #779), letzter Tag `v0.9.11` (20.11.2026,
auf `088ac0bf`). Seit dem Stand vom 13.11. in diese DSFA eingearbeitet: #657 (Nacharbeit,
Verzeichnis), #661 (Löschauftrag, R9b), #670 (Wortlaut ohne Spielelemente), #672 und #741
(Rückmeldung „Seit deinem letzten Besuch“, V10), #686 (Vormoderation der Suchanfragen, V6;
Meilensteine nur mit eigener Einwilligung, Abschnitt 1), #691 (Schleifensperre, V21), #711
(Admin-Schalter mit Obergrenze, #708, Abschnitt 7), #713 und #734 (Gegenlesen, V20), #718 (Wortlaut `2026-11-19`), #739 (Punkte
fürs Bewerten, Sofort-Dank, V11), #748 (Themen am Einwurf, V4), #770 (Antworten-Hinweis,
V10) und #779 (Besucher ohne 401; berührt keine Verarbeitung dieser DSFA). Neu an diesem Stand: die offenen Fakten F1 bis F6 (8.6), soweit sie sich in der
Konfiguration des Betreibers belegen lassen, die Haken in Abschnitt 7 und 9 und die Verarbeitung
„Teams“ (nicht im Betrieb) (V23, R10, Frage 8). Fundstellen `Salt:<Datei>` zeigen auf die
Konfiguration des Betreibers (nicht öffentlich, Stand 24.11.2026); die Zeilenbelege liegen
beim Betreiber. In `main` enthalten, nicht in `v0.9.11` und damit damals nicht im Betrieb, geprüft als V24 bis V27 (V24 im Betrieb ab `v0.9.12`, siehe dort):
#746 (Linkvorschau), #765 (Herkunft prüfen), #767 (Teilen als Bild) und #778 (Tagesdeckel).
Fundstellen dort auf `34f8b1fb`.

**Stand 13.11.2026:** Code `main` @ `5816e358`, Tag `v0.8.4` (Release-PR #656);
eingearbeitet sind #622, #643, #651 und #655 (Tagespseudonym
ohne User-Agent, Suchereignisse am Tagesende zu Tageszählern verdichtet). Neu an diesem Stand:
Risikomethode nach DSK-Kurzpapier Nr. 18 (8.4), Verhältnismäßigkeit des Grundbetriebs (8.5),
Widerruf der Art.-9-Einwilligung (V2, R9) und die Liste der offenen Fakten (8.6).
Fundstellen mit Zeilennummer zeigen auf den Stand, an dem sie geprüft wurden: in Abschnitt 1
bis 7 auf `cdb7ec64` mit #476 (Datenschutzerklärung nach #499), in V6, V7 und V9 auf
`c4a95e9c` (nach #655, nachgezogen mit #656), sonst in Abschnitt 8 und 9 auf `c2c9bbe5`, auch
die Zeilen `LK:` laut `c2c9bbe5` (`git show c2c9bbe5:docs/LOESCHKONZEPT.md`).
Was danach dazukam, steht ohne Zeile mit seinem Ticket. Nachgetragen: der Löschauftrag beim
Widerruf (R9b als Löschauftrag, #661; V2, R9, 8.4).
`ss/` = `mvp/backend/semantic-search-service/app/`, `DSE` = die Datenschutzerklärung
(`mvp/frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.html`), in
Abschnitt 1 bis 7 zitiert mit dem Titel ihres Abschnitts, in Abschnitt 8 und 9 mit Zeile
(`DSE:<Zeile>`); `LK` = [`docs/LOESCHKONZEPT.md`](./LOESCHKONZEPT.md), `A9` =
[`docs/ART9_EINWILLIGUNG.md`](./ART9_EINWILLIGUNG.md); **(#476)** = Stand nach dem Merge von #476.
Begriffe wie in
[`GLOSSARY.md`](../GLOSSARY.md), dort auch Prüfwert, Paar-Prüfwert, Fensterschlüssel und
Muster-Hinweis; Ausbaustufe steht in
`docs/VISION.md:14-23`, die Krone unter „Siegel“ (`GLOSSARY.md:278-279`).

## 1. Worum es geht

- **Gebaut (#476):** Entdoppelte Nutzung über einen Prüfwert, der nach seinem Tag
  verworfen wird (`ss/services/entdoppelung.py:1-30` (#476)), wirkt ab dem Einspielen auf
  „Diese Woche oft genutzt“. Dazu (seit 14.12.2026 ohne Schalter) ein Punktestand, den ohne
  Rangliste nur die Person selbst sieht und der nicht gespeichert, sondern bei jedem Abruf berechnet wird
  (`ss/services/punkte_service.py:1-7` (#476), `ss/api/v1/usage.py:389-415` (#476));
  Muster-Hinweise für Admins, wenn zwei Konten sich innerhalb von 7 Tagen gegenseitig nutzen
  (`ss/services/muster_hinweise_service.py:1-24` (#476)).
- **Gebaut (#351):** Meilensteine, die die Person selbst in
  „Meine Antworten“ sieht, bei jedem Abruf aus denselben Zählern berechnet und nicht gespeichert,
  ohne Startkonten und nur mit Einwilligung, heute dem Spielgefühl (Nachtrag, V28; früher „Punkte
  und Meilensteine“, V11) (`ss/services/meilensteine_service.py`). Das Abzeichen am Anzeigenamen
  (V22) gibt es nicht mehr.
- **Seit dem Stand vom 25.11. dazugekommen:** Rangliste und Team-Quests; geprüft im Nachtrag
  Spielgefühl (V28, V29), nicht in den Abschnitten 1 bis 7.
- **Nicht gebaut:** Krone, Wochenthema (`docs/VISION.md:99-103`).
- **Fristen** (`docs/LOESCHKONZEPT.md:161-163` (#476)): Prüfwert 1 Tag, Paar-Prüfwert 7 Tage,
  Muster-Hinweis 56 Tage und mit dem Konto gelöscht
  (`mvp/scripts/manual/person_loeschen.sql:55` (#476)).

## 2. Ist eine DSFA Pflicht?

**Ja, nach Art. 35 Abs. 1** (voraussichtlich hohes Risiko). Die Regelbeispiele aus Abs. 3
treffen nicht zu: Es gibt keine Entscheidung mit Rechtswirkung (lit. a), die Zahl der
Mitwirkenden ist nicht „umfangreich“ (lit. b), und Gut gesagt beobachtet nichts Öffentliches
(lit. c). Auch die DSK-Mussliste (Art. 35 Abs. 4) nennt den Fall nicht ausdrücklich;
sie ist aber nicht abschließend. Nach den Leitlinien WP 248, die der EDSA übernommen hat, reichen
in der Regel zwei von neun Kriterien, und zwei treffen sicher zu:

- **Bewerten oder Einstufen:** Punkte und Rangplatz stufen Personen nach ihrem Verhalten ein
  (`ss/domain/punkte.py:55-73` (#476)).
- **Besondere Kategorien:** Schon die Mitwirkung lässt auf eine politische Meinung schließen
  (Art. 9 Abs. 1; DSE „Rückschlüsse auf deine politische Haltung“; `docs/VISION.md:101`).

Die DSFA muss stehen, **bevor die Punkte eingeschaltet werden**, nicht erst vor den Ranglisten,
wie `docs/VISION.md:134` es vorsieht: Schon der eigene Punktestand ist eine Bewertung von
Personen. Das ist eine Empfehlung; ändern sollte VISION erst, wer die DSFA übernimmt.
Neu zu prüfen ist sie vor Ausbaustufe 2 (Grünes Netz), weil dann lit. b anders aussehen kann.
Für den Grundbetrieb ohne Punkte trifft sicher nur WP-248-Kriterium 4 (vertrauliche Daten) zu
(Abschnitt 8.1).

## 3. Die drei wichtigsten Risiken und die Maßnahmen

| Risiko | Maßnahmen | Rest |
|---|---|---|
| **1. Politische Aktivität wird sichtbar.** Rangliste, Abzeichen, Krone und Wochenthema zeigen anderen, wer wie aktiv ist. Unter den Angemeldeten sind auch Nicht-Mitglieder (Beta-Zugänge, Einladungen; `GLOSSARY.md:489-490`), und Screenshots können nach außen gehen. | **Ein eigenes Opt-in** für alles, was andere an der Person sehen. Zwei gleichwertige Knöpfe, nichts vorbelegt, jederzeit widerrufbar (`docs/VISION.md:101`). Gezeigt wird nur der Anzeigename, nur die ersten 10 und der eigene Platz, nur für Angemeldete. Vorschlag zusätzlich: keine Linkvorschau für Ranglisten und eine Rangliste erst ab etwa 5 Personen mit Opt-in. Ohne Opt-in sieht nur die Person selbst ihre Punkte. | geringes Risiko (8.4) |
| **2. Ein Netz, wer wessen Beiträge nutzt.** PR #476 speichert kein Protokoll, nur Prüfwerte als HMAC. Mit einem Schlüssel aus der Konfiguration könnte, wer Datenbank und Schlüssel hat, für jedes Kontenpaar 7 Tage lang nachrechnen, wer einen Beitrag von wem genutzt hat (#499). | **Umgesetzt** (PR #476): Entdoppelung über Prüfwerte statt Protokoll, und beide Schlüssel liegen nur im Speicher, nach dem Muster des Tagesschlüssels der Besucher (`ss/utils/besucher_pseudonym.py:45-73`): Prüfwerte mit einem eigenen Tagesschlüssel, Paar-Prüfwerte mit einem Fensterschlüssel, der je 7 Tage wechselt und den vorigen einen Block lang zum Vergleich behält (`ss/services/entdoppelung.py:10-30,54-86` (#476)). Kein Bezug mehr zu `SEMANTIC_SEARCH_ACTOR_HASH_SECRET`. Nach einem Neustart beginnt ein Muster neu, und eine Nutzung zählt am selben Tag ein zweites Mal; das ist hinnehmbar. Muster-Hinweise lösen nichts automatisch aus; ein Admin prüft und hört die Personen an. | geringes Risiko (8.4) |
| **3. Zweckentfremdung und Druck.** Punkte könnten als Maßstab für Ämter, Listen oder Kampagnen dienen oder Masse und Schärfe belohnen. | Zweckbindung in Datenschutzerklärung und Nutzungsbedingungen: keine Weitergabe, keine Auswahl nach Punkten. Kein Geld und keine Sachleistung (`docs/VISION.md:31`). Punkte vor allem für Wirkung, Tagesdeckel, kein Abzug; Bewerten bringt seit 20.11.2026 nur einen kleinen, je Tag eigens gedeckelten Punkt je Stimme, unabhängig von der Richtung (`docs/adr/0004-punkte-aus-wirkung-bei-anderen.md`, Ergänzung 20.11.2026). | Risiko (mittlere Klasse, 8.4); in der Acht-Wochen-Bilanz ansehen |

Eingestuft nach DSK-Kurzpapier Nr. 18 (Methode in 8.4): Mit diesen Maßnahmen bleibt für die
Punkte selbst höchstens die mittlere Klasse „Risiko“ (Risiko 3). Ob die Aufsichtsbehörde
konsultiert werden muss (Art. 36 Abs. 1), entscheidet das Gesamtrisiko der Plattform; das
steht in 8.4 und hängt heute an den offenen Fakten (8.6) und an Frage 7 zum Widerruf (R9).
**Risiko 1 und Risiko 3: neu zu bewerten** (16.12.2026), weil Punkte und Rangliste seit dem
14.12.2026 keinen Schalter mehr haben (8.7).

## 4. Rechtsgrundlage

**Empfehlung: ausdrückliche Einwilligung, Art. 9 Abs. 2 lit. a, in zwei Stufen.**

1. **Beim ersten Login** fragt die App seit #489 nach der Art.-9-Einwilligung (Lückenliste
   D-N15, `docs/ART9_EINWILLIGUNG.md`); die DSE nennt sie seit #557. Die Wortlaute `2026-11-05-b`
   (#559) bis `2026-11-12` nannten zusätzlich Punktestand, Level, Quests, Meilenstein-Abzeichen,
   Freischaltungen und Muster-Hinweise. Seit `2026-11-13` gehören sie nicht mehr dazu
   (Entscheidung Maintainer, 13.11.2026, nach juristischer Prüfung): Ohne diese Einwilligung kann
   niemand beitragen, die Spielelemente braucht es dafür nicht (ErwG 43 S. 2, Art. 7 Abs. 4).
   Level, Quests und Freischaltungen gibt es ohnehin nicht. Für Punkte, Meilensteine und
   Muster-Hinweise fragt die App vor dem Einschalten eine eigene, freiwillige Einwilligung ab
   (#668, Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a); für die Muster-Hinweise reicht
   Art. 6 Abs. 1 lit. f allein nicht, weil sie Art. 9-Daten betreffen.
2. **Beim ersten Punkt** fragt die App nach dem Opt-in aus Risiko 1, das ist eine eigene
   Einwilligung für die Sichtbarkeit. Für Meilenstein-Abzeichen gebaut (#351): gefragt ab dem
   ersten erreichten Meilenstein, `GLOSSARY.md` „Zustimmung zur Sichtbarkeit“, V22.

**Warum nicht lit. d** (politisch ausgerichtete Organisation): Die Norm deckt nur Mitglieder und
Personen mit regelmäßigem Kontakt und keine Offenlegung „nach außen“. Beta-Zugänge und
Eingeladene sind keine Mitglieder, und spätestens mit Ausbaustufe 2 geht der Kreis darüber hinaus.
Ob die Netzbegrünung überhaupt unter lit. d fällt, ist offen (`docs/VISION.md:134`). Lit. d bleibt
deshalb höchstens eine interne Hilfsbegründung und gehört nicht in die Datenschutzerklärung.

**Besucher** haben nicht eingewilligt. Ihre Kopie erzeugt für einen Tag einen Prüfwert aus dem
Besuchermerkmal (#470), gebildet mit einem Tagesschlüssel nur im Speicher
(`ss/services/entdoppelung.py:93-114` (#476)). Nach dem Tag verweist nichts mehr auf den
Besucher. Für diesen Stand trägt Art. 6 Abs. 1 lit. f wie bei der bestehenden Nutzungsmessung
(DSE „Verwendung von Beiträgen“); zu prüfen mit #495.

**Lücke vor der Einwilligung:** Zwischen Anmeldung und Einwilligung, und nach einem Widerruf,
verarbeitet Gut gesagt trotzdem Art.-9-relevante Daten: das Konto, den Anzeigenamen, Suchereignisse
mit Tagespseudonym und Meldungen mit Kennung (Abschnitt 8.2, V1, V7, V12). Drei Wege:

1. Für Mitglieder der Netzbegrünung lit. d als Grundlage für das Konto; für Einladungen und
   Beta-Zugänge bleibt die Lücke.
2. Den Anzeigenamen erst nach der Einwilligung ablegen und Suchereignisse ohne Einwilligung wie
   bei Besuchern bilden. Kostet eine kleine Codeänderung.
3. Die Einwilligung vor der Kontoanlage einholen (Einladung, Realm). Kostet Änderungen in Keycloak.

Empfehlung: Weg 2; lit. d bleibt, wie oben, höchstens Hilfsbegründung.

## 5. Notwendigkeit und Verhältnismäßigkeit (Art. 35 Abs. 7 lit. b)

Zweck ist, Wirkung bei anderen sichtbar zu machen und zum Mitmachen zu motivieren
(ADR 0004); ohne Zuordnung zu einer Person gibt es keine Punkte. Darüber hinaus entsteht nichts:
Punkte werden beim Abruf berechnet, nicht gespeichert (`ss/services/punkte_service.py:4-7`
(#476)); statt eines Protokolls, wer was genutzt hat, gibt es nur Prüfwerte mit kurzen Fristen
(Abschnitt 1); andere sehen etwas nur mit Opt-in. **Widerruf** (Vorschlag): Wer das Opt-in
zurücknimmt, verschwindet sofort aus Ranglisten und Abzeichen; die eigenen Punkte sieht die
Person weiter. Nach dem Widerruf der Login-Einwilligung kann die Person nichts mehr beitragen und
nichts bewerten, ihre Punkte sind 0, und ihre Kopien zählen nur noch am Zähler der Karte, ohne
Prüfwert und ohne Meldung für Muster-Hinweise (#559). Mit #658 (Wortlaut `2026-11-12`) werden
beim Widerruf ihre Bewertungen gelöscht; für Beiträge, Einwürfe und Sätze legt der Widerruf seit
#661 einen Löschauftrag an, den ein Admin binnen sieben Tagen ausführt; bis dahin bleiben sie an
ihrem Konto (#489, `docs/ART9_EINWILLIGUNG.md`). Bewertung und Maßnahmen in V2 und R9. Geht das Konto, gehen die
Muster-Hinweise mit, die Paar-Prüfwerte laufen nach 7 Tagen aus. Notwendigkeit und
Verhältnismäßigkeit des Grundbetriebs ohne Punkte: 8.5.

## 6. Fragen an Vorstand und Datenschutzbeauftragte

1. Ist eine DSFA nach Art. 35 Abs. 1 nötig, und genügt dieser Umfang (Abschnitt 2)? Tragen die
   Methode und die Einstufung in 8.4?
2. Trägt Art. 9 Abs. 2 lit. a in zwei Stufen, auch für die Muster-Hinweise (Abschnitt 4)?
3. Trägt Art. 6 Abs. 1 lit. f den Prüfwert und das Tagespseudonym der Besucher, und ist das
   Auswerten der Adresse ohne User-Agent schon ein Zugriff nach § 25 Abs. 1 TDDDG (Abschnitt 4, V7,
   #495)?
4. Erledigt: Der Schlüssel der Prüfwerte liegt nur im Speicher (Risiko 2, PR #476).
5. Ist eine DSFA auch für den Grundbetrieb ohne Punkte zu führen, und genügt Abschnitt 8 dafür?
   Wie wird die Lücke vor der Einwilligung geschlossen (Abschnitt 4), trägt Art. 6 Abs. 1 lit. c
   Meldungen angemeldeter Personen ohne Einwilligung (V12), und gibt es eine Altersgrenze für
   Konten (WP 248 Kriterium 7)?
6. Trägt die gesonderte Einwilligung das Meilenstein-Abzeichen am Anzeigenamen, und genügt die
   Zahl der erreichten Meilensteine als einzige Angabe (8.2, V22, #351)?
7. Widerruf der Art.-9-Einwilligung (V2, R9): Ist ohne Antrag zu löschen oder zu anonymisieren,
   oder erst auf Antrag? Genügt die Anonymisierung wie bei der Kontolöschung? Muss der Wortlaut
   den Verein als Verantwortlichen nennen statt „Gut gesagt“? #658 löscht beim Widerruf die
   Stimmen, #661 legt für Beiträge, Einwürfe und Sätze einen Löschauftrag an, den ein Admin binnen
   sieben Tagen ausführt (R9b): Genügen Frist und Ausführung von Hand, oder ist ohne den
   vollautomatischen Ablauf vor dem Start die Aufsichtsbehörde zu konsultieren (Art. 36, 8.4)?
8. Teams (V23): Trägt eine eigene ausdrückliche Einwilligung die Speicherung der
   Teamzugehörigkeit, die nur die Person selbst sieht? Unter welchen Bedingungen darf das Team
   mit einer zweiten Einwilligung am Namen für andere Angemeldete erscheinen (Mindestgröße eines
   Teams, Saison)? Gebündelt mit Frage 6. Jura 09.12.2026 zur zweiten Hälfte: keine Mindestgröße;
   die Anzeige verrät nur die eigene, eingewilligte Zugehörigkeit (V23).

## 7. Vor dem Einschalten der Punkte

**Überholt seit 14.12.2026:** Punkte, Meilensteine und Rangliste haben keinen Schalter mehr; ein
Einschalten gibt es nicht. Es gilt die Einwilligung ins Spielgefühl (Nachtrag, V28). Was dafür
weiter gilt, steht in 8.7. Der Rest dieses Abschnitts ist der Stand vom 27.11.2026, als Nachweis.

Einschalten = Obergrenze und Admin-Klick (#708): Die Umgebungsvariable (`SEMANTIC_SEARCH_PUNKTE_AKTIV`,
`SEMANTIC_SEARCH_ABZEICHEN_SICHTBAR_AKTIV`) erlaubt den Schalter nur; wirksam wird er erst, wenn
ein Admin ihn unter „Admin“, „Schalter“ einschaltet (`docs/DEPLOYMENT.md`). **Stand 25.11.2026:**
In Produktion sind beide Obergrenzen gesetzt (`Salt:states/gutgesagt/files/docker-compose.yml`);
ob der Admin-Schalter an ist, steht in der Datenbank, nicht in der Konfiguration (**offen**).
Bedingung für das Einschalten: die Punkte unten unter „Offen“.

Offen:

- Datenschutzerklärung, Abschnitt „Punkte“: nennt Punkte fürs Bewerten, die Wegmarke „Erste 10
  Bewertungen“ und den Hinweis nach einer Stimme (eigenes Ticket, Rechtstexte; V11 Nachtrag
  20.11.2026).
- Für die Abzeichen am Anzeigenamen zusätzlich (zweiter Schalter `abzeichen_sichtbar_aktiv`):
  Frage 6 beantwortet, Wortlaut der Frage nach der Sichtbarkeit und Absatz der
  Datenschutzerklärung freigegeben (8.2, V22).

Erledigt:

- Go des Vorstands angenommen (Entscheidung des Maintainers, 27.11.2026), ohne den Rat der
  Datenschutzbeauftragten abzuwarten; die Fragen in Abschnitt 6 bleiben gestellt (Art. 35
  Abs. 2). Die förmliche Übernahme der DSFA ist im Repo nicht belegt.
- Datenschutzerklärung angepasst (#499): Prüfwert und Vermerk der ersten Kopie unter
  „Verwendung von Beiträgen“, eigener Abschnitt „Punkte“ mit Paar-Prüfwert (7 Tage) und
  Muster-Hinweisen (8 Wochen), Startkonten; „kein Pseudonym“ beim Kopieren gestrichen, „kein
  Profiling“ gilt nur, solange Punkte aus sind; „Rückmeldung zur Nutzung“ nennt Muster-Hinweise
  als Ausnahme.
- Umstellung auf #470 und Schlüssel im Speicher aus Risiko 2 (PR #476).
- Im Code Punkte und Muster-Hinweise nur für Konten mit geltender Einwilligung (#559, PR #560):
  Der Zählendpunkt der Nutzung (`ss/api/v1/usage.py`) bildet ohne Einwilligung keinen Prüfwert
  und meldet nichts für Muster-Hinweise, auch nicht, wenn die Autorin nicht eingewilligt hat;
  `GET /users/me/punkte` liefert ohne Einwilligung 0. Gefragt wird je Kopie und je Abruf.
- Login-Einwilligung um die Zwecke aus Abschnitt 4 ergänzt (PR #560, Wortlaut `2026-11-05-b`);
  seit `2026-11-13` wieder ohne Spielelemente (PR #670), dafür eine eigene, freiwillige
  Einwilligung „Punkte und Meilensteine“ (#668, über PR #670; V11).
- Schalter mit Server-Obergrenze und Admin-Klick (#708, PR #711).
- Nutzungsbedingungen und Art.-9-Einwilligung auf einer Seite der App, zwei getrennte, nicht
  vorbelegte Häkchen, Nachweis samt Stand in der App statt in Keycloak (PR #731, in `v0.9.11`;
  V2).

## 8. Übrige Verarbeitungen des Dienstes (#374)

Abschnitt 1 bis 7 prüfen Punkte, Quests und Ranglisten. Dieser Abschnitt nimmt alles auf, was `main`
sonst verarbeitet, mit Belegen als `Datei:Zeile`.

**Ergebnis:** Art. 9 betrifft den Kern: Schon ein Konto, ein Beitrag, eine Stimme oder ein Einwurf
kann auf eine politische Meinung schließen lassen (`DSE:1081-1084`); Rechtsgrundlage der Mitwirkung
ist die Art.-9-Einwilligung (`A9:3-6`, `DSE:1094-1122`). Empfohlen wird eine DSFA für die ganze
Plattform (8.1). Vier Lücken sind offen: Konto und Anzeigename entstehen vor der Einwilligung (V1);
nach einem Widerruf der Einwilligung bleiben Beiträge, Einwürfe und Sätze an der Person, bis ein
Admin den Löschauftrag ausführt, höchstens sieben Tage (#658 löscht die Stimmen sofort, #661 legt
den Auftrag an; V2, R9); das
Tagespseudonym angemeldeter Personen ist am laufenden Tag mit dem Schlüssel aus der Konfiguration
nachrechenbar, weil er in Produktion gesetzt ist (V7, F5); für die Container-Logs ist die Frist von 14 Tagen
Voraussetzung für den Livebetrieb (V16, F6). Nach der Methode in 8.4 liegt R9 mit dem Löschauftrag (#661) in der mittleren Klasse
„Risiko“, ebenso R2, R3, R4 und R6. Ob die Ausführung von Hand binnen sieben Tagen genügt oder
erst der vollautomatische Ablauf, ist eine Frage an die Datenschutzbeauftragte (Frage 7;
Folgerung in 8.4). **Erst wenn die vier Lücken geschlossen
sind**, die Maßnahmen aus 8.2 und 8.3 stehen
und die offenen Fakten (8.6) belegt sind (F1 angenommen), bleibt außer den Daten Dritter (R3) nur geringes Risiko.

### 8.1 Schwellwert für den Grundbetrieb ohne Punkte

WP 248 rev.01 wie in Abschnitt 2 (Wortlaut für diesen Abschnitt nicht erneut im Original geprüft),
hier für den Grundbetrieb neben dem Stand mit Punkten:

| Kriterium | Grundbetrieb | mit Punkten |
|---|---|---|
| 1 Bewerten, Einstufen | nein | **ja**: Punkte stufen Personen nach ihrem Verhalten ein (`ss/services/punkte_service.py:1-7`) |
| 3 Systematische Überwachung | **offen**: Nutzung ohne Kennung (V9), Suchereignisse mit Tagespseudonym nur am laufenden Tag; das der Angemeldeten ist bis dahin nachrechenbar, weil der Schlüssel in Produktion gesetzt ist (V7, F5); nein, sobald V7 umgestellt ist | wie links |
| 4 Vertrauliche oder höchstpersönliche Daten | **ja**: politische Meinung (`DSE:1081-1084`) | **ja** |
| 5 Umfangreich | nein (Ausbaustufe 1) | nein |
| 6 Abgleich von Datensätzen | nein | teilweise: Nutzung, Stimmen und Beiträge fließen in den Punktestand |
| 7 Schutzbedürftige Betroffene | **offen**: eine Altersgrenze für Konten steht nirgends | wie links |
| 2, 8, 9 | nein | nein |

**Schluss:** Für den Grundbetrieb ist die Pflicht grenzwertig, solange Kriterium 3 offen ist; Art.
35 Abs. 3 und die DSK-Mussliste ändern daran nichts (Abschnitt 2). Ein begründetes Verwerfen wäre
möglich, aber angreifbar: Die Plattform sammelt genau die Daten, die Art. 9 schützt, und die Punkte
sind gebaut und nur abgeschaltet (`ss/core/config.py:238-244`). Die Datenschutzbeauftragte ist zu
beteiligen (Art. 35 Abs. 2).

### 8.2 Die Verarbeitungen (Art. 35 Abs. 7 lit. a)

Je Verarbeitung: Zweck, Rechtsgrundlage, Daten, Frist, wer es sieht, Risiko, Maßnahmen. Ohne
Personenbezug und deshalb nicht einzeln aufgeführt sind die Tabellen `usage_tracking`,
`nutzung_je_fassung`, `suchen_je_tag`, `varianten` und `aussage_themen` (Zähler bzw. IDs ohne
Kennung; `ss/infrastructure/database/models.py:37,96,287,373,391`, `LK:364-390`). Wo die
Datenschutzerklärung eine Rechtsgrundlage nennt, ist das der heutige Stand; geprüft hat ihn niemand
juristisch (#296). **Empfänger** sind bei allen Verarbeitungen gleich und stehen unter „Für alle:
Empfänger und Ort“.

#### Für alle: Empfänger und Ort

- verdigado eG als Auftragsverarbeiterin; sonst keine Empfänger (`DSE:66-75`).
  **Ort (Stand 25.11.2026, F1):** Die Hosts gutgesagt* (Test und Produktion) laufen seit dem
  Umzug auf Proxmox im Rechenzentrum von verdigado in Nürnberg (#206, Stand 22.11.2026;
  Zuordnung `Salt:states/top.sls`, `Salt:pillars/top.sls`). Hetzner betrifft nur
  noch die Altsysteme unter dem früheren Projektnamen, die noch in der Konfiguration stehen
  (`Salt:states/top.sls`, `Salt:pillars/top.sls`; Abbau offen in #206). Die
  Datenschutzerklärung nennt Hetzner als Unterauftragsverarbeiterin (`DSE:66-75`,
  `docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md`, Frage 3).
  **AV-Vertrag (F1):** verdigado hat am 04.09.2026 bestätigt, dass AV-Verträge vorliegen
  (`docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md`, Frage 3); die Datenschutzerklärung nennt den Vertrag
  (`DSE:66-75`). **Stand 27.11.2026:** AV-Vertrag laut Vorstand geschlossen, so dass er Gut
  gesagt mit Zweck, Datenarten (auch politische Meinung, Art. 9) und Kategorien der Betroffenen
  erfasst (Annahme nach Entscheidung des Maintainers, #506). Den Vertrag selbst, sein Datum und
  seine Unterzeichnung belegt das Repo nicht. Ohne ihn fehlte die Grundlage für die
  Verarbeitungen bei verdigado, auch für die Art.-9-Daten (R4).
- Keine Übermittlung außerhalb der EU, kein KI-Anbieter (`DSE:1048-1051`, `CLAUDE.md`, Abschnitt
  „Datenschutz — keine KI-Anbieter“). Ausnahme: Bilder von fremden Servern lädt der Browser erst
  nach Klick (`DSE:996-1022`).
- Mails (Bestätigung einer Meldung, Entscheidung) gehen über einen SMTP-Server aus der Konfiguration
  (`ss/core/config.py:196-198`, auf `c4a95e9c` Zeile 209-214, Standard STARTTLS). **In
  Produktion (F2, belegt):** `mail.verdigado.net`, Port 465 mit TLS, über ein Postfach von Gut
  gesagt (`Salt:states/gutgesagt/files/docker-compose.yml`); den Server betreibt verdigado,
  er fällt damit unter den AV-Vertrag (F1). Ob der Anmeldedienst die Mails beim Einlösen einer
  Einladung über dasselbe Postfach schickt, ist eine Einstellung des Realms und nicht geprüft
  (**offen**); den übrigen Mailversand des Anmeldedienstes (Passwort) ordnet die
  Datenschutzerklärung verdigado zu (`DSE:66-75`).
- Admins sehen Kennungen, Meldungen samt Name und E-Mail-Adresse, Sperren und Muster-Hinweise
  (`DSE:268-269`, `DSE:720`, `DSE:759-760`, `DSE:631-632`).
- **Zugriffe (Stand 25.11.2026, F4):**
  - *Admins in der App:* Admin ist, wessen Kennung in der Liste `ADMIN_USER_IDS` (BFF) und
    `SEMANTIC_SEARCH_ADMIN_USERS` (Suchdienst) steht; beide setzt der Betreiber aus derselben
    Angabe (`Salt:states/gutgesagt/files/docker-compose.yml`). In Produktion ist das ein kleiner
    Kreis. Den zweiten Weg, einen Admin-Claim aus
    dem Realm (`mvp/backend/BFF/Proxy/AdminPolicy.cs`), legt die Realm-Vorlage nicht an: Sie hat
    keinen Protocol-Mapper (`docs/keycloak/gutgesagt-realm.json`). Ob der laufende Realm davon
    abweicht, steht nicht im Repo (**offen**). Startkonten sind keine Admins.
  - *Host, Datenbank, Konfiguration:* Anmelden am Host können nur die Konten, die die Konfiguration
    des Betreibers dort anlegt, alle mit `sudo`: das Betriebsteam von verdigado (eine Gruppe
    für alle Hosts) und eine kleine Gruppe für gutgesagt* (`Salt:pillars/top.sls`), dazu der
    Sicherungsdienst von verdigado (V17). Anmelden geht nur mit Schlüssel, nicht mit Passwort;
    Konten, die nicht mehr in diesen Gruppen stehen, entfernt der nächste Lauf der Konfiguration. Die Datenbanken
    haben keinen Port nach außen, Qdrant, BFF und Frontend nur auf `127.0.0.1`
    (`Salt:states/gutgesagt/files/docker-compose.yml`); Datenbank und Konfiguration
    erreicht also nur, wer am Host `root` wird, die Sicherungen außerdem der Sicherungsdienst (V17). Die Konfiguration mit Secrets ist nur für
    `root` lesbar (`Salt:states/gutgesagt/init.sls`), die Secrets selbst liegen in Passbolt, freigegeben für eine Gruppe des Betreibers. Wer dieser Gruppe
    angehört und wie Zugänge vergeben und entzogen werden, steht nicht in der Konfiguration
    (**offen**).

#### V1 Konto, Anmeldung und Anzeigename

- **Zweck:** Anmelden, Mitwirkung zuordnen, Anzeigename an Beiträgen (`DSE:133-134`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b für das Konto, lit. f für den Anzeigenamen
  (`DSE:135-136`, `DSE:297-300`).
- **Daten:** Kennung, E-Mail-Adresse und Name im verschlüsselten Cookie (`DSE:117-127`); in der
  Datenbank nur Kennung und Anzeigename (`ss/infrastructure/database/models.py:654-675`). Konto im
  eigenen Realm (ADR 0006).
- **Frist:** Cookie 14 Tage nach letzter Nutzung (`DSE:137-139`); Anzeigename bis zur Kontolöschung
  (`DSE:300`); nie benutzte Konten aus Einladungen etwa 33 Tage (`LK:164`).
- **Risiko:** Schon das Konto verrät die Nähe zu einer politischen Richtung (`DSE:1081-1083`). Der
  Anzeigename kommt mit jeder angemeldeten Anfrage an und wird bei der ersten und nach jeder
  Änderung abgelegt, auch **vor und ohne Art.-9-Einwilligung** (`ss/main.py:282-283`,
  `ss/dependencies.py:464-476`, `ss/services/anzeigename_service.py:74-89`); die Einwilligung kommt
  erst nach der ersten Anmeldung (`A9:10-14`). Für Mitglieder der Netzbegrünung käme lit. d in
  Frage, für Konten aus Einladungen nicht (Abschnitt 4, „Lücke vor der Einwilligung“).
- **Maßnahmen:** Besucher sehen weder Anzeigename noch Kennung (`DSE:263-266`); nur Vorname und
  Initial (`DSE:125-127`); E-Mail-Adresse und voller Name nicht in der Plattform (`DSE:123-124`);
  keine dauerhafte Zuordnung von Einladung und Konto (ADR 0006; befristete Ausnahme ADR 0008).

#### V2 Art.-9-Einwilligung

- **Zweck:** Rechtsgrundlage der Mitwirkung und ihr Nachweis (Art. 7 Abs. 1, `DSE:1117-1122`).
- **Rechtsgrundlage:** Art. 9 Abs. 2 lit. a; der Nachweis nach Art. 7 Abs. 1 (`DSE:1119-1122`).
- **Daten:** Kennung, Zeitpunkt, Kennung des Wortlauts, Zeitpunkt des Widerrufs
  (`ss/infrastructure/database/models.py:715-721`).
- **Frist:** bis zur Kontolöschung, auch widerrufene (`DSE:1123-1125`, `LK:102-103`).
- **Risiko:** Die Zeile selbst belegt die Mitwirkung. Die Prüfung unterscheidet nicht nach Wortlaut
  (`A9:68-72`): Nennt ein neuer Wortlaut neue Zwecke, gilt eine alte Einwilligung still für sie mit.
- **Maßnahmen:** eigenes Häkchen, nicht vorbelegt, getrennt von den Nutzungsbedingungen
  (`A9:12-14`); Widerruf im Profilmenü (`A9:40-45`); ohne Einwilligung sind die Endpunkte gesperrt,
  die Mitwirkung speichern (Beitragen, Einwerfen, Bewerten); Melden, Feedback und Löschen bleiben
  offen; die Liste ist durch einen Test abgesichert (`A9:17-27`).
- **Widerruf, heute:** Der Widerruf setzt den Zeitpunkt an der Zeile
  (`ss/repositories/art9_einwilligung_repository.py`, `widerrufen`) und nimmt das
  Meilenstein-Abzeichen weg (`ss/api/v1/art9_einwilligung.py`, V22). In derselben Transaktion
  löscht er alle Stimmen der Person (#658, `Art9EinwilligungService.widerrufen`,
  `VoteRepository.loeschen_fuer_person`) und legt einen Löschauftrag an (#661,
  `LoeschauftragRepository.anlegen`): Kennung, Zeitpunkt, Frist sieben Tage, je Person höchstens
  ein offener. Scheitert eins davon, gilt der Widerruf nicht, die API antwortet mit 500, und die
  Person kann erneut widerrufen. Ein Admin führt den Auftrag unter „Moderation“, „Löschaufträge“
  aus (`ss/services/loeschauftrag_service.py`); bis dahin behalten Beiträge, Einwürfe und Sätze
  Kennung und Anzeigenamen (LK „Löschauftrag nach dem Widerruf“). Was die Person nach einer neuen
  Einwilligung beiträgt, bleibt; ohne neue Einwilligung erfasst der Auftrag alles (Entscheidung
  Maintainer, 13.11.2026). Der Wortlaut `2026-11-13` (in diesen Sätzen wortgleich `2026-11-19`)
  (`ss/domain/art9_einwilligung.py`) sagt das: „Innerhalb von sieben Tagen werden auch meine
  Beiträge, Einwürfe und Sätze von mir gelöst: […] Was ich nach einer neuen Einwilligung
  beitrage, bleibt davon unberührt. Mein Konto bleibt.“ Wer einem früheren Wortlaut zugestimmt
  hat, wird neu gefragt, weil die Folgen des Widerrufs weiter gehen (`docs/ART9_EINWILLIGUNG.md`,
  „Wortlaut ändern“). Der Wortlaut nennt als
  Verantwortlichen nur „Gut gesagt“, nicht den Verein (dazu Abschnitt 6, Frage 7).
- **Widerruf, Bewertung (Vorschlag, nicht juristisch geprüft, #296):** Nach Art. 7 Abs. 3 wirkt
  der Widerruf für die Zukunft. Fehlt danach eine andere Rechtsgrundlage, sind die Daten nach
  Art. 17 Abs. 1 lit. b zu löschen, und zwar auch ohne Antrag; still auf eine andere
  Rechtsgrundlage auszuweichen, ist nicht zulässig (EDSA-Leitlinien 05/2020 zur Einwilligung,
  Rn. 117 bis 120; Randnummer am Original prüfen). Als andere Ausnahme nach Art. 9 Abs. 2 käme nur lit. e in Betracht
  („offensichtlich öffentlich gemacht“). Sie setzt voraus, dass die Person ihre Daten bewusst
  einer unbegrenzten Zahl von Personen zugänglich gemacht hat (EuGH C-252/21); der Anzeigename ist
  aber nur für Angemeldete sichtbar, Stimmen sind gar nicht sichtbar. Also trägt „Gespeichertes
  bleibt“ voraussichtlich nicht.
- **Rechtsgrundlage der Beiträge nach dem Widerruf:** Die Datenschutzerklärung stützt Beiträge auf
  Art. 6 Abs. 1 lit. b (Funktion) und lit. f (Herkunft, Änderungsverlauf, Anzeigename)
  (`DSE:299-302`, `DSE:308-310` auf `c4a95e9c`) und für alles, was auf die politische Meinung
  schließen lässt, „zusätzlich“ auf Art. 9 Abs. 2 lit. a (`DSE:1199-1202`); der Wortlaut nennt
  Beiträge, Einwürfe, Sätze und den Anzeigenamen daran ausdrücklich
  (`ss/domain/art9_einwilligung.py:75-77`), ebenso V3 und V4. Lit. e nennen weder Erklärung
  noch DSFA für die eigenen Beiträge, und sie trüge nicht (oben). Art. 6 Abs. 1 lit. b oder f
  heben das Verbot aus Art. 9 Abs. 1 nicht auf. Mit dem Widerruf fällt deshalb für die
  Zuordnung von Beiträgen, Einwürfen und Sätzen zur Person (Kennung, Anzeigename) die
  Art.-9-Grundlage weg; der Text selbst darf als CC0-Beitrag ohne Personenbezug bleiben.
- **Widerruf, Maßnahmen (R9):**
  - **R9a, Stimmen löschen:** gebaut (#658, in `v0.8.5`; Wortlaut `2026-11-12`).
  - **R9b, Mitwirkung anonymisieren:** gebaut als Löschauftrag (#661). Der Widerruf wirkt für
    die Mitwirkung wie die Kontolöschung: Beiträge anonymisieren (`LK` „Ablauf“, Schritt 3), Sätze
    an fremden Einwürfen mit Platzhalter versehen, eigene Einwürfe löschen (Schritt 2); das Konto
    und die Zeile der Einwilligung als Nachweis (Art. 7 Abs. 1) bleiben. Der Widerruf legt den
    Auftrag an, ein Admin führt ihn binnen sieben Tagen mit einem Knopf aus; überfällige stehen
    hervorgehoben (LK „Löschauftrag nach dem Widerruf“). Datenschutzerklärung und Wortlaut
    (`2026-11-13`) sind angepasst; **offen** ist der vollautomatische Ablauf ohne Admin (nach
    dem Freeze).
  - Alternative zu R9b: Löschen erst auf
  Antrag, schwächer, weil die Leitlinien eine Pflicht ohne Antrag sehen; das entscheidet die
  Datenschutzbeauftragte (Abschnitt 6, Frage 7).

#### V3 Beiträge, Herkunft, Änderungsverlauf

- **Zweck:** durchsuchbarer Bestand, Nachvollziehbarkeit (`DSE:286-287`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, lit. f für Herkunft und Änderungsverlauf
  (`DSE:288-291`); zusätzlich Art. 9 Abs. 2 lit. a (`A9:22`, `DSE:1119-1121`).
- **Daten:** Text, Kennung von Autor und letzter Änderung, Zeitpunkte, Änderungsverlauf ohne alten
  Wortlaut, Kennung des CC0-Hinweises (`DSE:225-252`); in Qdrant (`docs/ARCHITECTURE.md:115`).
- **Frist:** keine, solange die Plattform läuft (`DSE:292-296`); vom Autor gelöschte nach 30 Tagen
  endgültig (`LK:157`); bei Kontolöschung anonymisiert statt gelöscht (`LK:121-131`).
- **Risiko:** Angemeldete können Beiträge über den Anzeigenamen einer Person zusammenführen
  (`DSE:266-267`), auch Nicht-Mitglieder aus Einladungen. Beiträge nennen oft Dritte, auch deren
  Namen und Profile (`DSE:279-283`); diese Dritten werden nicht informiert (Art. 14, **offen**).
  CC0-Texte bleiben nach der Anonymisierung weiterverwendbar (`DSE:1183-1185`).
- **Maßnahmen:** Kennung nur für Admins und den eigenen Browser (`DSE:267-270`); Anonymisierung mit
  Platzhalter (`LK:121-131`); Einzelfall-Löschung, wenn der Text die Person erkennbar macht
  (`DSE:307-308`); Gegenlesen speichert nichts (`DSE:326-328`).
- **„Gepostet von“ am Post (#622, gemergt am 09.11.2026):**
  - *Zweck:* zeigen, woher ein Post stammt.
  - *Daten:* Kontoname des ursprünglichen Posters auf der anderen Plattform („@konto“), Freitext
    im Qdrant-Payload (`ss/domain/models/post.py:26,49-50`); ist es das Konto einer Person, sind es Daten
    Dritter, oft mit politischer Zuordnung.
  - *Rechtsgrundlage (Vorschlag, nicht juristisch geprüft, #296):* Art. 6 Abs. 1 lit. f;
    berechtigtes Interesse an der Herkunft, abgewogen gegen die Person, die ihr Konto
    öffentlich gepostet hat. Für eine Person, die nicht öffentlich auftritt, trägt die Abwägung
    nicht; Art. 9 Abs. 2 lit. e greift nur, wenn sie ihre Haltung selbst öffentlich gemacht hat. Die
    Erklärung nennt lit. f ohne diesen Vorbehalt; danach in #296 ausdrücklich fragen.
  - *Wer es sieht:* alle, auch Besucher (`PostResponse.author`, `ss/dtos/beitrag.py:111-112`).
  - *Frist:* wie der Post (keine, solange die Plattform läuft); nicht anonymisiert, wenn das
    Konto der einstellenden Person gelöscht wird.
  - *Minimierung:* Feld freiwillig, leer wird `null` gesendet (#622); Melden und
    Einzelfall-Löschung wie oben (Entscheidung Maintainer 09.11.2026: keine Bitte, nur bestimmte
    Konten einzutragen). Art. 14 (Information der Person) bleibt wie bei R3 **offen**.
- **Braunbrocken: Interessenabwägung für Dritte (Fundstück-Feature, Jura-Akte 17.12.2026, Frage 4;
  zu R3):**
  - *Daten:* Text und Link eines fremden, öffentlich erreichbaren Kommentars, im Link meist der
    Handle der Person, manchmal die Adresse eines Bildes (`image_url`, nur als Link gezeigt, das
    Bild nicht gespeichert); bei Hass oft mit politischer Zuordnung oder Religion (Art. 9).
  - *Zweck und Interesse:* Gegenrede: Hass und Falschaussagen sichtbar machen und ihnen
    antworten (Art. 6 Abs. 1 lit. f; bei politischen Aussagen Art. 9 Abs. 2 lit. e, wenn die
    Person sie selbst öffentlich gemacht hat).
  - *Mittel, die das Interesse der Person wahren:* nur Angemeldete sehen Text und Link (BFF lässt
    `/rawinput` ohne Anmeldung nicht durch, `_gefiltert` gibt nur Goldnuggets); nie öffentlich,
    nie in Suche und Teilen-Vorschau; „verdeckt bis Zeigen“ ist nur Oberfläche, die API liefert
    den Text an Angemeldete, so steht es auch in der DSE; keine Weitergabe; Bitte ohne Namen;
    der Weg Antworten führt ins normale Beitragsformular (Sebastian 18.12.2026): Das Zitat kommt
    weder ins Formular noch in die Adresse, das Aussagefeld ist leer mit dem Hinweis „in deinen
    Worten“, und Aussage und Antwort laufen durch das Gegenlesen jedes Beitrags. Einen
    Server-Abgleich mit dem Zitat (vorher 422 bei wortgleicher Übernahme) gibt es auf diesem Weg
    nicht mehr, weil der Beitrag nicht mit dem Braunbrocken verknüpft ist; Löschfrist der
    Einwürfe (365 Tage).
  - *Abwägung:* Nur für öffentlich erreichbare Beiträge (die DSE bittet, nichts aus privaten
    Chats oder geschlossenen Gruppen abzulegen; Art. 9 Abs. 2 lit. e deckt nur Offenkundiges).
    Die Person hat sich öffentlich geäußert; der Kreis, der ihre Worte hier sieht, ist kleiner
    als dort, und der Zweck ist Antwort, nicht Bloßstellung. Das Interesse überwiegt.
  - *Betroffene im Kommentar* (Menschen, die er angreift): Ihr Interesse deckt sich mit der
    Gegenrede; Namen sollen nicht abgelegt werden (Bitte ohne Namen) und sollen nicht in der
    Aussage stehen (Hinweis „ohne Zitat und ohne Namen“ am Feld; die Regeln für Beiträge gelten).
  - *Information und Widerspruch:* Art. 14 Abs. 5 lit. b (meist nicht erreichbar), die DSE ist
    ihre Information; Widerspruch nach Art. 21 an die Kontaktadresse, dann geht der Einwurf heraus.
    Eine Aussage daraus bleibt: Sie enthält nach den Regeln keine Angabe zu einer Person.
  - *Kein Abruf beim Einwerfen:* Der Server ruft Links eines Einwurfs nicht ab, auch keine
    Linkvorschau (geprüft 18.12.2026: `utils/sicherer_abruf.py` nutzt nur „Herkunft prüfen“, und
    das nur für Herkünfte von Beiträgen).

#### V4 Einwürfe und Sätze im Fangkorb

- **Zweck:** Rohmaterial sammeln, aus dem Beiträge werden (`DSE:840`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, lit. f für die Herkunft (`DSE:841-843`); Art. 9 Abs. 2
  lit. a (`A9:22-23`).
- **Daten:** Hinweis, Link, Zeitpunkt, Weg, Kennung der einwerfenden Person und der Personen mit
  Sätzen (`DSE:814-822`); optional bis zu zwei Themen aus der festen Liste, ohne eigene Kennung
  oder eigenen Zeitpunkt (Tabelle `einwurf_themen`, geht mit dem Einwurf).
- **Frist:** 365 Tage nach der letzten Arbeit, ausformulierte solange der Beitrag (`LK:155-156`).
- **Risiko:** Alle Mitwirkenden sehen, wer was eingeworfen hat (`DSE:825-831`). Links zeigen oft auf
  Profile Dritter (`DSE:835-837`). Angemeldete sehen am fertigen Beitrag, wer ihn gefunden und auf
  den Punkt gebracht hat.
- **Maßnahmen:** nur angemeldet erreichbar (`DSE:828`); Kennungen nur für Admins (`DSE:831-832`);
  bei Kontolöschung Platzhalter je Satz (`LK:108-120`).

#### V5 Bewertungen (Stimmen), Güte und Siegel

- **Zweck:** Beiträge nach Brauchbarkeit sortieren (`DSE:668`) und ihre Güte im Siegel zeigen
  (#427, `DSE:663-665`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b (`DSE:669`); Art. 9 Abs. 2 lit. a (`A9:22-23`).
- **Daten:** Kennung, Beitrag, Richtung, Zeitpunkt (`ss/repositories/vote_repository.py:41-47`).
  Die Güte und die Zähler werden bei jedem Abruf aus diesen Zeilen und dem Gegenlesen berechnet
  und nicht gespeichert (`ss/services/guete_service.py`, `ss/domain/guete.py`); das Ergebnis des
  Gegenlesens liegt nur im Arbeitsspeicher.
- **Empfänger:** alle, die einen Beitrag sehen, auch Besucher: Güte, Siegel und, ab der
  Mindestzahl, die Summen „hilfreich“/„nicht hilfreich“. Einzelstimmen und Kennungen sehen nur
  Admins in der Datenbank, nicht über die Oberfläche.
- **Frist:** solange der Beitrag besteht, oder bis zur Rücknahme bzw. Kontolöschung (`LK:160`,
  `DSE:670-673`). Trifft ein geänderter Titel nach der NLI-Stufe eine andere Behauptung, werden
  die Stimmen zum Beitrag gelöscht (#427, `ss/services/content/beitrag_aendern_service.py`),
  ebenso bei einem ganz anderen Text (#636, ohne eigenen
  Schalter, nur mit `dieselbe_aussage_nli = an`); ein Gegenteil im Text erkennt die Prüfung nicht (`tests/regression/MESSSET.md`, „Geänderter Text“). Ohne
  Entscheidung der Stufe (nicht `an`, kein Modell, keine Antwort) bleiben sie.
- **Risiko:** Eine Stimme zu einem politischen Text ist eine Meinungsäußerung. Bei kleinen Zählern
  oder aus einer Änderung der Güte ließe sich eine einzelne Stimme erraten, besonders wer die
  Seite vor und nach einer Stimme vergleicht (R8).
- **Maßnahmen (M5, Entscheidung des Maintainers vom 09.11.2026 in #427):** Gezählt werden nur
  Stimmen anderer, ohne Startkonten und ohne die Stimme der schreibenden Person. Erst ab drei
  verschiedenen Stimmenden (`SEMANTIC_SEARCH_GUETE_STIMMEN_AB`, Standard 3) gehen Stimmen in die
  Güte ein und liefert die Schnittstelle die Summen; darunter enthält die Antwort keine Zahl, nicht
  einmal 0, durchgesetzt im Dienst und nicht erst in der Oberfläche. Das Gewicht der Stimmen in der
  Güte ist gedeckelt (`SEMANTIC_SEARCH_GUETE_STIMMEN_GEWICHT_MAX`), damit sich eine Güte nicht
  allein durch Absprachen bewegen lässt. Die Erklärung am Siegel nennt nur erfüllte Kriterien,
  keine Anmerkungen des Gegenlesens.
- **Restrisiko:** Ab der Schwelle kann, wer eine Seite unmittelbar vor und nach einer Stimme
  sieht, die Richtung dieser einen Stimme ablesen; die Person dahinter bleibt verborgen. Gering.

#### V6 Suchanfragen als Aussage

- **Zweck:** Bestand aufbauen; was gesucht wird, zeigt, welche Antworten fehlen (`DSE:364-367`,
  `DSE:387`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (`DSE:388`).
- **Daten:** der Suchtext als Aussage mit dem Systemautor `system:suchanfrage`, ohne Kennung
  (`ss/services/search/search_query_statement.py:4,58-63`, `ss/domain/models/content_origin.py:29`).
- **Frist:** keine (`DSE:389`).
- **Risiko:** Suchtexte können Namen, Orte oder Angaben über die suchende Person oder Dritte
  enthalten und werden sichtbar, sobald jemand antwortet oder zwei Personen ohne Treffer danach
  suchten (`DSE:370-374`). Seit der Vormoderation (Entscheidung des Maintainers vom 13.11.2026)
  sichtbar nur nach Freigabe durch das Moderationsteam; ein gleichlautender Beitrag oder eine
  vorab angelegte Aussage hängt nicht an einer nicht freigegebenen Suchanfrage, sondern ergibt
  eine eigene Aussage. Über den Anlagezeitpunkt ließe sich eine Aussage einem Suchereignis
  zuordnen; dagegen trägt das Suchereignis nur den Tag (`LK:330-332`). Zur Zuordnung über das
  Tagespseudonym siehe V7.
- **Maßnahmen:** kein Autor, kein Pseudonym an der Aussage (`DSE:377-379`); Warnhinweis
  (`DSE:382-384`); Vormoderation: das Moderationsteam gibt eine unbeantwortete Suchanfrage über
  der Schwelle frei oder lehnt sie ab, etwa bei Namen Dritter
  (`ss/services/suchen_ohne_treffer_service.py`, `sichtbar_fuer_alle`;
  `ss/services/content/statement_service.py`, `add_statement`); Rate-Limit ohne Speicherung der Adresse (`DSE:398-403`); keine Suchtexte in
  Protokollen ab INFO (`LK:427-433`).

#### V7 Suchereignisse

- **Zweck:** Personen pro Tag zählen, die suchen (`DSE:464-465`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (`DSE:466-468`). Für Besucher **offen** mit § 25 TDDDG
  (#495, `docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md:18-36`).
- **§ 25 TDDDG für das Tagespseudonym der Besucher (Vorschlag, nicht juristisch geprüft, #296):**
  Der EDSA legt Art. 5 Abs. 3 der ePrivacy-Richtlinie weit aus: Auch IP-Adressen und Header wie
  der User-Agent können erfasst sein, wenn sie zum Wiedererkennen ausgewertet werden
  (Leitlinien 2/2023, Rn. 42 f. und 55; Randnummer am Original prüfen). Die DSK-Orientierungshilfe Digitale Dienste beschreibt
  Fingerprinting als serverseitige Bildung eines möglichst eindeutigen und langlebigen Werts.
  Das Tagespseudonym ist beides nicht: Es steht für einen Anschluss (IPv6: das /64, der Host-Teil
  geht nicht ein), mehrere Geräte dahinter zählen als einer; der Schlüssel wechselt täglich und
  liegt nur im Speicher, die Zeilen werden am Tagesende verdichtet (#655). Seit #655 geht auch der
  User-Agent nicht mehr ein, also kein Merkmal des Geräts
  (`ss/utils/besucher_pseudonym.py`). Die Geräteklasse an der Nutzung (V9) liest den User-Agent
  weiter, schreibt aber nur eine von vier groben Klassen (`ss/utils/device_category.py`). Ergebnis:
  Lit. f trägt, die Eingriffstiefe ist gering; ob schon das Auswerten der Adresse ein Zugriff im
  Sinne von § 25 Abs. 1 ist, bleibt eine Frage an die Datenschutzbeauftragte (Abschnitt 6,
  Frage 3). Für das Pseudonym an anonymen Meldungen (V12) läge, falls § 25 greift, Abs. 2 Nr. 2
  näher, weil die Meldung von der Person ausgeht. Für Besucher bleibt geringes Risiko; R2 betrifft
  die Angemeldeten.
- **Daten:** Tag, Trefferzahl, Tagespseudonym; kein Suchtext, keine Kennung
  (`ss/infrastructure/database/models.py:258-304`), verdichtet in `suchen_je_tag`
  (`ss/infrastructure/database/models.py:307-326`).
- **Frist:** Einzelzeilen nur bis zum Ende ihres UTC-Tages; kurz nach Mitternacht verdichtet der
  Task der Löschfristen sie zu Tageszählern ohne Pseudonym, ohne Schalter
  (`ss/services/loeschfristen_service.py`, `SearchTrackingRepository.verdichten_vor`, LK „Was nicht
  gelöscht wird“). Vor der Umstellung zu #495 blieben sie 90 Tage.
- **Risiko:** Bei Besuchern liegt der Tagesschlüssel nur im Speicher, und das Besuchermerkmal ist
  nur noch der Anschluss, ohne User-Agent (`ss/utils/besucher_pseudonym.py`); weniger Merkmale des
  Geräts, weniger Nähe zu einem Fingerabdruck (§ 25 TDDDG). **Bei Angemeldeten nicht:** Ihr Pseudonym ist ein HMAC
  über Kennung und Datum mit dem Schlüssel `SEMANTIC_SEARCH_ACTOR_HASH_SECRET` aus der Konfiguration
  (`ss/services/search_tracking_service.py:52-63,77-88`, `ss/core/config.py:300-305`); nur wenn er
  nicht gesetzt ist, gilt ein Zufallsschlüssel je Prozess. **In Produktion ist er gesetzt** (F5,
  Stand 25.11.2026): Die Konfiguration des Hosts füllt ihn aus Passbolt
  (`Salt:states/gutgesagt/files/docker-compose.yml`), wie es `ss/core/config.py` empfiehlt.
  Deshalb kann, wer Datenbank und Konfiguration hat, für eine bekannte Kennung ausrechnen, ob und
  wie oft sie am laufenden Tag gesucht hat und wie oft ohne Treffer (vor der Umstellung zu #495: 90 Tage lang) (`LK:323` nennt
  das „nur für den laufenden Tag nachrechenbar“). An einem ruhigen Tag mit einer neuen Aussage aus einer Suche ohne
  Treffer könnte das auf den Suchtext dieser Person führen. Die Datenschutzerklärung sagt nur, dass
  sich die Kennung „nicht zurückrechnen“ lasse (`DSE:439-440`), nicht, dass sie nachrechenbar ist.
- **Maßnahmen:** nur der Tag, keine Uhrzeit (`LK:330-332`); zufällige ID; abgeschlossene Tage nur
  noch als Zähler, deshalb auch kein Mischen mehr. Personen pro Tag werden beim Verdichten gezählt,
  die Bilanz bleibt so möglich. Vorschlag: Schlüssel der Angemeldeten wie bei Besuchern nur im Speicher
  (Abschnitt 9, Punkt 3).

#### V8 Suchen ohne Treffer

- **Zweck:** erkennen, wo Antworten fehlen (`DSE:513-514`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (`DSE:515-516`).
- **Daten:** je Aussage und Woche Zahl der Suchen und Personen (Summe der Personen je Tag, Besucher
  je Anschluss), kein Pseudonym (`LK:368-374`).
- **Frist:** acht Wochen (`DSE:517-518`).
- **Risiko:** gering; der Zähler „n Personen“ ist für alle Angemeldeten sichtbar (`DSE:497-500`).
  Seit #362 (Basisfunktion mit Not-Aus `null_treffer_anzahl`, Standard an) nennt die Ergebnisseite
  ohne Treffer auch Suchenden ohne Anmeldung „Danach wurde in den letzten vier Wochen schon
  n-mal gesucht“, erst ab drei und die eigene Suche eingerechnet, aber nur zu einer Aussage, die
  sie ohnehin sehen (mit Antwort oder freigegeben, Vormoderation P6); zu einer verborgenen oder
  abgelehnten Suchanfrage gibt es keine Zahl. Gezählt wird je Tagespseudonym (Anschluss bzw.
  Kennung je Tag), nicht je Mensch; deshalb „n-mal“ statt „n Personen“ (vorläufige rechtliche Einschätzung vom 26.11.).
- **Maßnahmen:** Merkliste nur im Speicher bis Mitternacht (`DSE:469-476`); erst ab zwei Personen
  auf der Liste (`DSE:490-491`).

#### V9 Nutzung (Kopieren, Teilen)

- **Zweck:** erkennen, welche Beiträge gebraucht werden (`DSE:562`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (`DSE:563`).
- **Daten:** `usage_events` mit Beitrag, Art, Zeitpunkt, Geräteklasse, Fassung und dem Vermerk der
  ersten Kopie des Tages, ohne Kennung (`ss/infrastructure/database/models.py:107-153`); ältere
  Zeilen noch mit Sitzungskennung (`ss/infrastructure/database/models.py:139-142`). Prüfwert für die
  entdoppelte Nutzung in `nutzung_heute` (`ss/infrastructure/database/models.py:165-181`).
- **Frist:** Einzelzeilen 90 Tage, danach nur Zähler je Beitrag (`ss/core/config.py:320`,
  `DSE:585-589`); Prüfwert bis Tagesende (`LK:161`).
- **Risiko:** gering. Der Vermerk „erste Kopie“ zeigt, dass mehrere Kopien am selben Tag von
  derselben Person kamen, nicht von wem (`DSE:537-541`). Besucher haben nicht eingewilligt, ihre
  Kopie bildet trotzdem einen Prüfwert aus dem Besuchermerkmal (`DSE:544-547`).
- **Maßnahmen:** Schlüssel des Prüfwerts nur im Speicher, täglich neu
  (`ss/services/entdoppelung.py:10-20`); angemeldete Konten ohne Einwilligung bekommen keinen
  Prüfwert (`A9:28-36`); Startkonten gar nicht gezählt (`DSE:558-559`).

#### V9a Rückmeldung „Ja, gepostet“ (#643)

- **Stand:** gebaut (#651, gemergt am 10.11.2026); Basisfunktion ohne Schalter, ohne Konto mit Not-Aus
  `gepostet_ohne_konto` (Standard an). **Vor dem öffentlichen Start neu prüfen** (Vorgabe vom
  10.11.2026; ob das geschehen ist, ist hier nicht belegt: **offen**).
- **Zweck:** messen, wie viele verschiedene Menschen je Woche öffentlich kontern (Nordstern,
  `docs/VISION.md`); der Person danken. Die Person meldet nach dem Kopieren mit einem Klick
  „Ja, gepostet“; das ist eine Selbstauskunft, ein Link zum Post wird nicht abgefragt.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f für die Zählung, dazu Art. 9 Abs. 2 lit. a über die
  Art.-9-Einwilligung (Wortlaut 2026-11-05-b bzw. redaktionell 2026-11-10). Begründung: Gespeichert wird keine Kennung, nur
  ein Prüfwert, der sich ohne den Wochenschlüssel im Arbeitsspeicher nicht auf die Person
  zurückführen lässt, und nach Wochenende nur die Zahl der Woche; das berechtigte Interesse
  (Wirkung des Angebots messen) überwiegt bei diesem Umfang. Der Klick selbst lässt aber auf
  politische Aktivität schließen, deshalb zählt nur, wer eingewilligt hat. Der Wortlaut nennt
  „meine Mitwirkung … für den Betrieb der Plattform“, nicht ausdrücklich diese Meldung.
  **Offen:** Vor dem öffentlichen Start klären, ob der Wortlaut sie ausdrücklich nennen muss
  (dann ein neuer Wortlaut, `docs/ART9_EINWILLIGUNG.md`).
- **Daten:** je Person und Kalenderwoche (UTC, ab Montag) ein Prüfwert, HMAC über die Kennung mit
  einem Wochenschlüssel nur im Arbeitsspeicher (`ss/services/gepostet_service.py`), mit dem
  Montag der Woche (`gepostet_pruefwerte`); kein Beitrag, kein Zeitpunkt. Nach Wochenende nur die
  Zahl der Personen je Woche (`gepostet_wochen`).
- **Frist:** Prüfwert bis kurz nach Wochenende, verdichtet beim ersten täglichen Lauf danach
  (`docs/LOESCHKONZEPT.md`); die Zahl je Woche ohne Personenbezug unbefristet.
- **Risiko:** gering. Auch mit Datenbank und Konfiguration lässt sich ein Prüfwert nicht
  nachrechnen; die Person sieht nur die Gesamtzahl der Woche, Admins nur die Zahl je Woche.
  Nach einem Neustart zählt eine erneute Meldung derselben Woche doppelt (zu hoch, nie zu
  niedrig).
- **Maßnahmen:** nur angemeldet und mit geltender Art.-9-Einwilligung (sonst 403), keine
  Startkonten, keine Weitergabe; der Prüfwert ändert sich jede Woche.

#### V10 Rückmeldung zur Nutzung

- **Zweck:** Mitwirkenden zeigen, dass ihre Beiträge helfen (`DSE:589`), und auf der Startseite unter „Seit deinem letzten Besuch“, was seitdem neu ist (Nutzerführung 13.11.). Die Meldung beim Öffnen der App ist seit 15.12.2026 entfallen; Daten und Stände sind unverändert.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (`DSE:590-592`).
- **Daten:** je Kennung zwei Zählerstände (Nutzung, Einwürfe anderer beim letzten Besuch), kein Zeitpunkt (`ss/infrastructure/database/models.py`, `GeseheneNutzung`). Nur Zählerstand, Zeitpunkt nur grob ableitbar (für Admins mit DB-Zugriff): Der Einwurf-Stand und `raw_inputs.created_at` grenzen ein, wann der letzte Besuch etwa war. „Wann du da warst, speichern wir nicht“ bleibt wahr; gerundet wird nicht. Dazu zwei Zahlen über die letzten 7 Tage, beim Besuch berechnet und nicht gespeichert: eigene Einwürfe, die andere ausformuliert haben, und neue Kommentare und Hintergrundinfos anderer (#741). Dazu eine dritte Zahl dieser Art: Antworten anderer auf die eigenen Aussagen, aus den Antwortvorschlägen der Aussage und deren Zeitpunkt der Verknüpfung (#760); die Liste „Meine Aussagen“ zeigt je Antwort nur „von dir“ oder nicht, keine Kennung und keinen Namen anderer. Nichts davon wird gespeichert.
- **Frist:** bis zur Kontolöschung (`DSE:593`).
- **Risiko:** gering. **Offen:** Die Rückmeldung läuft unter lit. f, obwohl sie an der Mitwirkung
  hängt, die sonst unter Art. 9 Abs. 2 lit. a steht.
- **Maßnahmen:** wer genutzt hat, steht nirgends (`DSE:583-584`).

#### V11 Punkte und Muster-Hinweise (Altmodell; heute Spielgefühl, Nachtrag V28 und V30)

Seit 14.12.2026 ohne Schalter: Es gilt immer die Einwilligung ins Spielgefühl. Die Einwilligung
„Punkte und Meilensteine“ bietet die App nicht mehr an; ihre gespeicherten Antworten bleiben als
Nachweis. Wo unten `punkte_aktiv` steht, ist das Altmodell gemeint. Restrisiko: **neu zu
bewerten** (8.7).

- **Zweck:** Wirkung der Mitwirkung zeigen, Punkte gegen Absprachen schützen (`DSE:637-638`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a über die eigene,
  freiwillige Einwilligung „Punkte und Meilensteine“ (#351, Entscheidung Maintainer 13.11.2026
  nach juristischer Vorprüfung), nicht mehr über die Art.-9-Einwilligung zur Mitwirkung: Ohne
  diese kann niemand beitragen, Punkte braucht man dazu nicht (Art. 7 Abs. 4, ErwG 43). Eigenes
  Häkchen, nichts vorausgewählt, nur mit `punkte_aktiv` angeboten; Widerruf jederzeit, danach
  wird nichts mehr berechnet (`ss/domain/punkte_einwilligung.py`,
  `ss/repositories/punkte_einwilligung_repository.py`). Muster-Hinweise nur, wenn beide Konten
  eingewilligt haben.
- **Daten:** Punktestand nicht gespeichert, bei jedem Abruf berechnet
  (`ss/services/punkte_service.py:1-7`); Paar-Prüfwerte und Muster-Hinweise mit zwei Kennungen
  (`ss/infrastructure/database/models.py:184-223`); je Antwort auf die Einwilligung eine Zeile
  in `punkte_einwilligung` (Kennung, ja/nein, Wortlaut, Zeitpunkt; Nachweis nach Art. 7 Abs. 1).
- **Frist:** Paar-Prüfwert 7 Tage, Muster-Hinweis 56 Tage (`LK:162-163`); Antworten auf die
  Einwilligung bis zur Kontolöschung (LK Schritt 2).
- **Zustimmungen (Basisfunktion ohne Schalter):** Gegenseitige Zustimmungen als
  weiteres Merkmal der Muster-Hinweise, mit denselben Garantien: Paar-Prüfwerte ohne
  Kontozuordnung, Schlüssel nur im Arbeitsspeicher, 7 Tage; Hinweis 56 Tage. Ausgewertet nur bei
  Paaren, die beide einem Spielgefühl-Wortlaut mit Zustimmungen (`spielgefuehl-2026-11-27`, `-11-28`, `-12-09`, `-12-18` oder `-12-23`) zugestimmt haben
  (rechtliche Einschätzung vom 27.11.), geprüft beim Erzeugen und beim Zeigen; Ablehnungen zählen nicht. Kein Einfluss auf
  Punkte oder Rangliste. Bewertet im Nachtrag Spielgefühl und Wirkung, Zeile V30
  (`docs/DSFA_NACHTRAG_SPIELGEFUEHL.md`, #860); in Abschnitt 3 (Nutzungsnetz) noch nicht
  eingearbeitet.
- **Risiko und Maßnahmen:** Abschnitt 3 (Sichtbarkeit, Nutzungsnetz, Zweckentfremdung),
  Rechtsgrundlage Abschnitt 4.
- **Meilensteine, nur für die Person selbst (#615, gemergt am 09.11.2026):** gleiche
  Rechtsgrundlage, nicht gespeichert, bei jedem Abruf berechnet
  (`ss/services/meilensteine_service.py`). Neu gegenüber den Punkten: gezählt wird auch, wie viele
  Einwürfe anderer die Person ausformuliert hat (Ausformulierer an der Verknüpfung,
  `ss/infrastructure/database/models.py:577`, V4), nicht nur
  ihre eigenen Einwürfe, die andere ausformuliert haben. Die Daten liegen schon in V4; neu ist nur
  die Zählung je Person, und die sieht nur sie selbst. Die Erklärung nennt das unter „Punkte“.
- **Wegmarken, Texte und Bilder (#351):** vier neue Meilensteine aus gespeicherten Daten,
  die schon unter die Art.-9-Einwilligung fallen: erster Einwurf (eigene, nicht verworfene
  Einwürfe, V4), erster fremder Einwurf ausformuliert (dieselbe Zählung wie oben, Schwelle 1),
  erster Beitrag, der heute sichtbar ist (sichtbare Beiträge, ab dem Speichern, Regel wie bei den
  Punkten), erster Kommentar, den eine sichtbare Aussage als Antwort führt (Payload
  `antwort_ids` in Qdrant). Keine neue Speicherung, kein zeitliches Muster, keine Suchen, Kopien,
  Meldungen oder Anmeldetage. Drei davon sind Wegmarken: nur für die Person, nicht in der Zahl am
  Namen und nicht für die Krone (V22 unverändert) (Altmodell; in der Rangliste zählen sie seit 28.11.2026 mit, Nachtrag V28). Der Hinweis beim Erreichen (nach dem eigenen
  Tun) merkt sich die angezeigten Kennungen der Meilensteine nur im Browser (localStorage) unter
  einem festen Schlüssel ohne Angaben über die Person; gelöscht bei jedem Anmelden, beim Abmelden
  und beim Widerruf der Art.-9-Einwilligung, nach dem Anmelden still neu angelegt. Ohne
  Server-Eintrag, keine Erinnerungen. Geprüft nach § 25 TDDDG am 13.11.2026 in dieser Form;
  Schalter `MEILENSTEIN_MERKER_AKTIV` im Frontend (an). Das Abzeichen rechnet ohne Wegmarken (Altmodell; in der Rangliste zählen sie seit 28.11.2026 mit, Nachtrag V28). Ob ein Einwurf der erste ist, liest die Karte nach dem
  Einwurf aus der Zahl der eigenen Einwürfe (`getOwnRawInputs`, vorhanden).
  Die Erklärung nennt die neue Liste unter „Punkte“.
- **„Zuletzt von dir genutzt“ (Rundgang 28.11.2026, gebaut, an):** Nach dem Kopieren oder
  Teilen merkt sich der Browser im localStorage (`gutgesagt-zuletzt-genutzt`) nur die Nummern der
  Antworten und den Tag, höchstens zehn, nur angemeldet; keine Kennung, kein Prüfwert, nichts
  geht an den Server. Gelöscht bei jedem Anmelden, beim Abmelden, beim Widerruf der
  Art.-9-Einwilligung und mit „Liste leeren“; Einträge über 14 Tage verwirft die App beim Start
  und beim Lesen, eine Antwort, die nicht mehr da ist (404), fällt heraus. Für die Titel ruft die
  Liste die Antworten ab wie beim normalen Lesen (Zugriffsprotokoll mit Adresse und Pfad wie bei
  jedem Aufruf einer Beitragsseite). Jura 28.11.2026, § 25 Abs. 2 Nr. 2 TDDDG; Schalter
  `ZULETZT_GENUTZT_MERKER_AKTIV` im Frontend (an).
- **Weg-Zeile der einfachen Startseite (13.12.2026, gebaut, Basisfunktion seit 19.12.2026):**
  Die Zeile liest nur Vorhandenes: den Häppchen-Eintrag im Browser und mit Konto „Zuletzt
  genutzt“ und die eigenen Beiträge; ein Kopieren ohne Konto, eine Suche mit Treffern
  und ob gerade geübt wurde, gelten nur im Arbeitsspeicher dieses App-Starts. Neu gespeichert wird
  nur, wenn die Person die Zeile mit „×“ schließt, der Vermerk
  `gutgesagt-weg-ausgeblendet` (nur „geschlossen“, keine Kennung, kein Zeitpunkt),
  erst beim Klick; er geht mit den Websitedaten. Jura 13.12.2026, § 25 Abs. 2 Nr. 2 TDDDG wie
  beim Home-Hinweis; Restrisiko gering, weil „Zuletzt genutzt“ für die Zeile neu gelesen wird.
  Not-Aus `WEG_AUSBLENDEN_MERKER_AKTIV` im Frontend (an). Entfallen am 19.12.2026: Der Wegweiser hat
  kein „×“ mehr, der Vermerk wird nicht mehr geschrieben und ein alter beim Start der App entfernt.
- **Wegweiser der einfachen Startseite (17.12.2026, gebaut, Basisfunktion seit 19.12.2026):**
  Ersetzt die Weg-Zeile. Er liest weiter nur Vorhandenes (Häppchen-Eintrag im Browser, mit Konto
  eigene Beiträge und Einwürfe; für das Ziel „Mitschreiben“ die erste Seite der Fundstücke wie die
  Seite Fundstücke selbst). Neu ist ein Vermerk im Browser, `gutgesagt-richtung`, erst beim Tipp auf
  eine Perle: gewählte Richtung, schon angetippte Richtungen, schon gezeigte Rundgänge, ohne Kennung und
  Zeitpunkt; der Server erfährt nichts. Neu-Punkte in der Navigation nur im Arbeitsspeicher.
  § 25 Abs. 2 Nr. 2 TDDDG (auf Tipp, für die gewählte Funktion), Jura 17.12.2026, Kurzprüfung.
  Not-Aus `RICHTUNG_MERKER_AKTIV` im Frontend (an). Seit 19.12.2026 bleibt der Wegweiser immer da:
  Das „×“ und sein Vermerk `gutgesagt-weg-ausgeblendet` entfallen, die Verarbeitung wird kleiner.
- **Rundgang-Angebote (21.12.2026):** Rundgang-Angebote (localStorage `gutgesagt-angebot-…-angeboten`, nur „1“): erst nach Handlung der Person, nichts geht an den Server, § 25 Abs. 2 Nr. 2 TDDDG, Jura 21.12.2026, Kurzprüfung.
- **Punkte fürs Bewerten und Wegmarke „Erste 10 Bewertungen“ (Entscheidung Maintainer
  20.11.2026):** Je eigener Stimme zu einem fremden Beitrag ein Punkt
  fürs Tun, je Tag höchstens drei (`punkte_bewertung`, `punkte_deckel_bewertungen_je_tag`), und
  die Wegmarke ab zehn solchen Stimmen. Gelesen werden nur die eigenen Zeilen der Person aus V5
  (Beitrag und Tag der letzten Änderung, ohne die Richtung auszuwerten); Stimmen zu den eigenen
  sichtbaren Beiträgen zählen nicht. Keine neue Speicherung, nichts für andere sichtbar, nur mit
  Einwilligung (bei Einführung „Punkte und Meilensteine“, deren Wortlaut „aus meiner Mitwirkung“
  das Bewerten umfasst; heute das Spielgefühl, Nachtrag V28). Neu ist die Zählung der eigenen Stimmen je Tag; sie sieht nur die Person, und sie
  verrät ihr nichts, was sie nicht selbst getan hat. Der Hinweis auf einen neu erreichten
  Meilenstein kommt jetzt auch nach einer Stimme. Die Erklärung nennt
  Punkt und Wegmarke (Abschnitt „Punkte“).
- **Sofort-Dank nach einer Stimme (20.11.2026):** Eine kurze Einblendung (Snackbar, nur auf
  ihrem Gerät) dankt der abstimmenden Person; liegt der Beitrag noch unter der Mindestzahl
  (M5), sagt der Dank, dass die Person unter den Ersten ist und ihre Stimme ab drei
  Stimmenden zählt. Daraus erfährt sie, dass weniger als drei andere abgestimmt haben, nicht
  wie. Das ist nicht neu: Jede Antwort trägt schon
  `guete_stimmen_zaehlen` an jedem Beitrag, für alle, die ihn sehen (V5), und die Zähler fehlen
  darunter. Der Dank nimmt den Stand, den die Karte schon hat; der Dienst liefert dafür nichts
  Neues und keinen Zähler. M5 bleibt unverändert.

#### V12 Meldungen

- **Zweck:** gemeldete Inhalte prüfen, Pflichten nach DSA (`DSE:723-725`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. c mit Art. 16 DSA, lit. f für Rate-Limit und
  Tagespseudonym (`DSE:726-730`). Melden geht ohne Art.-9-Einwilligung (`A9:23-24`).
- **Daten:** Beitrag, Grund, Freitext, Erklärung guten Glaubens, freiwillig Name und E-Mail-Adresse,
  Kennung oder Tagespseudonym, Bearbeitungsvermerk (`ss/infrastructure/database/models.py:400-437`,
  `DSE:687-698`).
- **Frist:** 180 Tage nach Bearbeitung; offene ohne Frist; Tagespseudonym bis zum Abschluss
  (`LK:152-154`, `LK:166-187`).
- **Risiko:** Name und E-Mail-Adresse bei Admins; ein Freitext kann Meinung oder Daten Dritter
  tragen (`DSE:708-709`). **Offen:** Ob eine Meldung einer angemeldeten Person Art. 9 berührt und
  dann ohne Einwilligung auf lit. c allein gestützt werden kann.
- **Maßnahmen:** nur Admins (`DSE:720`); Auskunft und Löschung über „Nach Person“ (`LK:168-184`);
  Rate-Limit ohne gespeicherte Adresse (`DSE:712-717`).

#### V13 Sperren und Widerspruch

- **Zweck:** Entscheidung mitteilen, Widerspruch prüfen (`DSE:763-764`).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. c mit Art. 17 und 20 DSA (`DSE:765-766`).
- **Daten:** Sperrgrund, Begründung, Kennung des Autors und der Admins, Widerspruch, Prüfergebnis
  (`ss/infrastructure/database/models.py:440-474`).
- **Frist:** solange gesperrt, danach 180 Tage (`LK:158-159`).
- **Risiko:** gering; nur Admins und die betroffene Person sehen es (`DSE:759-760`).
- **Maßnahmen:** bei Kontolöschung Kennung und Widerspruch auf `NULL` (`LK:96-97`).

#### V14 Feedback

- **Zweck, Rechtsgrundlage:** Plattform verbessern, antworten; Art. 6 Abs. 1 lit. f (DSE „Feedback“).
  Beim Einladungswunsch freiwillig „Woher kennst du uns?“; zeigt die Antwort die politische Meinung
  oder Nähe, ausdrückliche Einwilligung (Art. 9 Abs. 2 lit. a; Jura 23.12.2026).
- **Daten:** Text, freiwillige Kontaktangabe, Tag; keine Kennung (`LK:239-243`).
- **Frist:** 180 Tage (`LK:245-248`).
- **Risiko:** gering; Freitext ungefiltert (`DSE:789-790`).
- **Einladung zur Nutzerumfrage (Entwurf; nur mit hinterlegtem Link):** Die App verlinkt eine
  Umfrage außerhalb der App, unverändert und mit `rel="noopener noreferrer"`: keine Kennung, kein
  Team, keine Rolle, kein Referrer, keine Zählung der Klicks; beim Öffnen gehen IP-Adresse und
  Browserangaben an den Umfrageanbieter. Im Browser entsteht erst nach „✕“ oder Klick auf den Link,
  und nur, solange das Zeitfenster der Zeile läuft, `gutgesagt-umfrage-weggeklickt` mit dem ersten
  Tag der Runde (§ 25 Abs. 2 Nr. 2 TDDDG, Prüfung offen). Was die Umfrage selbst verarbeitet, ist
  vor dem Einschalten eigens zu klären (Verantwortliche, Werkzeug, Angaben wie die IP-Adresse).

#### V15 Einladungen

- **Zweck, Rechtsgrundlage:** Konto auf Anfrage einrichten (lit. b), Missbrauch abwehren (lit. f)
  (`DSE:183-188`).
- **Daten:** an der Einladung nur Zähler und Notiz, keine Adresse und keine Kennung (`LK:266-271`);
  E-Mail-Adresse und Passwort-Hash im Realm (`DSE:154-157`).
- **Frist:** Einladung keine (ohne Personenbezug); nie benutzte Konten etwa 33 Tage (`LK:164`).
- **Risiko:** Bei einem persönlichen Link lässt sich die Kontoanlage über Zeitpunkte zuordnen
  (`DSE:162-165`, `LK:278-281`); eine Einladung für eine Gruppe verriete sonst die Zugehörigkeit.
- **Maßnahmen:** keine dauerhafte Zuordnung von Einladung und Konto (ADR 0006; befristete Ausnahme
  ADR 0008); Notiz ohne Namen
  (`LK:273-275`).
- **Teams (V23):** Einladungen, die zu einem Team gehören. Dauerhaft steht auch dann nicht am
  Konto, über welche Einladung es entstand; das Team wird nur mit eigener Einwilligung
  gespeichert, erst angemeldet. Ausnahme, befristet (ADR 0008): An einem beim Einlösen neu
  angelegten Konto steht bis zur Antwort, höchstens 14 Tage, eine offene Team-Einladung
  (Kennung, Code, Ablauftag). Solange sie offen ist, verbindet sie Konto und Einladung (V23).
  Auch ein neu angelegtes Konto kann zu einer fremden Adresse gehören; der Eintrag verfällt dann
  nach höchstens 14 Tagen, das unbenutzte Konto nach etwa 33 Tagen.

#### V16 Protokolle

- **Zweck, Rechtsgrundlage:** Betrieb, Fehlersuche, Abwehr; Art. 6 Abs. 1 lit. f (`DSE:870-871`).
- **Daten:** vorgelagerter Webserver mit voller IP (`DSE:863-867`); Anwendung ohne Suchtext und mit
  gekürzter Kennung (`DSE:896-899`, `LK:398-406`).
- **Frist, vorgelagerter Webserver:** 14 Tage, täglich umgebrochen, 14 Dateien; lesbar nur für
  `root` (`DSE:872-873`; Zählung des Betreibers am 25.11.2026).
- **Frist, Container (Anwendung und Frontend-nginx):** **Voraussetzung für den Livebetrieb:**
  Frist 14 Tage für die Container-Logs (Salt#5653).
  Die Datenschutzerklärung nennt für diese Protokolle noch „keine Löschfrist“ (`DSE:889-891`,
  `DSE:910-911`).
- **Altbestand auf den Hosts gutgesagt\*:** keiner. Die Container laufen seit dem 20.11.2026,
  ihre Logs enthalten keinen Suchtext (Zählung des Betreibers am 25.11.2026). Ob auf den
  Altsystemen unter dem früheren Projektnamen (Abbau offen, #206) noch Protokolle von vor #275
  und #284 liegen (`LK:491-498`), ist **offen**.
- **Risiko:** Der vorgelagerte Webserver schreibt die aufgerufene Adresse mit voller IP und
  Uhrzeit. Der Suchtext steht darin nur, wenn jemand die Ergebnisseite direkt aufruft (Neuladen,
  geteilter Link); normale Suchen laufen per POST, und der Referrer trägt nur den Ursprung
  (`mvp/frontend/gutgesagt-frontend/src/index.html:7`). Gezählt am 25.11.2026: 30 solche Zeilen
  in 14 Tagen. Ein geteilter Link auf die Ergebnisseite wird zur Vorschau abgerufen, vom
  Crawler des Messengers oder vom Gerät der teilenden Person; dann steht der Suchtext mit
  dieser IP in diesem Protokoll. Das gilt unabhängig von der Linkvorschau (V24) und fällt
  unter die Entscheidung unten. Das
  Log-Pseudonym der Anwendung ist ungesalzen und bei bekannten Kennungen
  zurückrechenbar (`LK:402-404`).
- **Bewusst akzeptiert (Entscheidung Maintainer, 25.11.2026):** die Suchtexte in den Zeilen des
  vorgelagerten Webservers bei direktem Aufruf der Ergebnisseite. Begründung: wenige Zeilen,
  Zugriff nur für `root`, Frist 14 Tage; die Datenschutzerklärung nennt es im Abschnitt
  „Zugriffe auf den vorgelagerten Webserver“.
- **Maßnahmen:** keine Suchtexte, Pfade und Fehlertexte im Log der Anwendung (`LK:427-464`);
  Referrer nur Ursprung (`LK:499-502`).

#### V17 Sicherungskopien

- **Daten, Frist:** Datenbanken; 7 Tages- und 4 Wochenstände (`mvp/scripts/backup/backup.sh:28-29`),
  Gelöschtes bis zu 28 Tage (`DSE:1031-1034`).
- **Maßnahmen:** nach jeder Wiederherstellung den Löschlauf wiederholen (`DSE:1037-1039`).
- **Ablage (Stand 25.11.2026, F3):** Sicherungen auf dem Host und als Kopie beim Betreiber
  im selben Rechenzentrum (`Salt:states/gutgesagt/init.sls`,
  `Salt:states/backup/files/config.yml.j2`); aufbewahrt innerhalb der vier Wochen, die die
  Datenschutzerklärung nennt (`DSE:1031-1034`).
- **Zugriff (F3, F4):** wer am Host `root` wird, und das Betriebsteam von verdigado mit dem
  Sicherungsdienst („Für alle“, Zugriffe).
- **Bewusst akzeptiert (Entscheidung Maintainer, 25.11.2026):** Die Verschlüsselung der Kopie
  beim Betreiber ist nicht belegt. Restrisiko, angemessen, weil nur `root` und das Betriebsteam
  zugreifen, die Kopie im Rechenzentrum des Betreibers verdigado liegt und der AV-Vertrag gilt
  (F1: laut Vorstand geschlossen, angenommen 27.11.2026).

#### V18 Flüchtige Zähler gegen Missbrauch

Rate-Limits für Suche (samt ähnlichen Aussagen unter „Nicht dabei?“, #642), Meldungen, Feedback, Einladungen und Gegenlesen verarbeiten die IP-Adresse
oder Kennung nur gekürzt im Arbeitsspeicher, höchstens etwa 16 Minuten, mit Schlüssel je Neustart
(`DSE:175-180`, `DSE:344-348`, `DSE:398-403`, `DSE:712-717`, `DSE:793-796`). Risiko gering.
Dazu zwei Limits am Braunbrocken (#1148): Ignorieren und Abruf der Wege, je Kennung (hier
ungekürzt) die Zeitpunkte, ohne Fund, höchstens etwa elf Minuten im Arbeitsspeicher (DSE, Absatz unter den Wegen;
Art. 6 Abs. 1 lit. f, Jura 23.12.2026).

#### V19 Zugang von Hand (Beta-Zugang; abgelöst am 20.11.2026)

- **Zweck, Rechtsgrundlage:** Anmeldung für einzelne Personen ohne Netzbegrünung-Konto, ohne den
  Identitätsdienst; Art. 6 Abs. 1 lit. b (`DSE:198-209`).
- **Daten:** E-Mail-Adresse, Anzeigename, Kennung und Prüfsumme des Passworts in einer
  Konfigurationsdatei auf dem Server (`DSE:201-205`, `LK:20`, `LK:55-56`); für Fehlversuche ein
  Zähler im Speicher, 15 Minuten (`DSE:215-217`).
- **Frist:** bis zur Entfernung von Hand, keine automatische Löschung (`DSE:210-212`); der Weg steht
  im Löschkonzept (`LK:55-56`, `LK:133`).
- **Risiko:** Wer die Konfigurationsdatei lesen kann, sieht Adressen und Passwort-Prüfsummen.
- **Stand 25.11.2026:** In Test und Produktion abgelöst. Seit dem Umzug in den eigenen Realm
  (20.11.2026) entfernt die Konfiguration des Hosts die Datei, und die Direktanmeldung ist aus
  (`Salt:states/gutgesagt/init.sls`, `Salt:states/gutgesagt/files/docker-compose.yml`;
  PR #738: Datenschutzerklärung ohne Abschnitt zum Beta-Zugang). Die Beta-Zugänge sind Konten im Realm (V1, V15). Die
  Direktanmeldung bleibt im Code nur für den Entwicklungsstand (`docs/KEYCLOAK_REALM.md`).
- **Maßnahmen:** Passwort nur als Prüfsumme (`DSE:203-204`); Sperre nach Fehlversuchen
  (`DSE:215-217`).

#### V20 Gegenlesen, Sprachhinweis, Kürzungsvorschlag

- **Zweck, Rechtsgrundlage:** dem Schreibenden Anmerkungen, Sprachhinweis und Kürzungsvorschlag zeigen;
  Art. 6 Abs. 1 lit. b (`DSE:320-361`).
- **Daten:** Titel, Text und die Aussage, auf die geantwortet wird, gehen an den eigenen Server, ohne
  KI und ohne externen Dienst; beim Kommentar und bei der Hintergrundinfo dazu `hat_herkunft` und
  `herkunft_ohne_fundstelle`, nur Ja/Nein, ob eine Herkunft eingetragen ist und ob sie nur eine
  Startseite oder ein lokaler Pfad ist (das prüft das Formular, die Herkunft selbst geht nicht mit),
  beim Kommentar der gewählte Zweck; gespeichert wird nichts, nur ein flüchtiger Zähler gegen
  Überlastung (`DSE:320-361`).
- **Frist:** keine Speicherung; der Zähler höchstens etwa elf Minuten (`DSE:320-361`).
- **Risiko:** gering. Die Entwürfe können politische Haltung enthalten, werden aber nicht abgelegt.
  Ohne Art.-9-Einwilligung fragt die App diese Hilfen nicht an, und der Server lehnt solche
  Anfragen ab (`docs/ART9_EINWILLIGUNG.md`, „Sperren“).
- **Maßnahmen:** keine Speicherung (`DSE:320-361`).

#### V21 Speicherung auf dem Gerät

- **Zweck, Rechtsgrundlage:** Anmeldung und Bedienkomfort; § 25 TDDDG (`DSE:924-993`).
- **Daten im Browser:** Anmelde-Cookie (V1) und zwei kurzlebige Cookies im Anmeldevorgang;
  nur bis zum Tabschluss Rücksprungseite, Filter im Fangkorb, ein geteilter Link, der Zeitpunkt
  eines automatischen Neuladens nach einer neuen Version (Schleifensperre, zehn Minuten) und,
  höchstens eine Stunde, ein angefangener Kommentar mit Prüfwert des Kontos (E1, 14.11.2026);
  dauerhaft die Wahl des Profilbilds und zwei Vermerke „schon gesehen“; ein Service Worker, der nichts speichert
  (`DSE:924-993`).
- **Frist:** Cookie 14 Tage nach letzter Nutzung, sonst bis der Browser die Websitedaten löscht.
- **Risiko:** gering. Keine Kennung zum Wiedererkennen; die alte Sitzungskennung wird beim nächsten
  Aufruf entfernt (`DSE:951-958`). Ob § 25 Abs. 2 TDDDG die Ausnahme für alle Einträge trägt, ist
  nicht geprüft (**offen**, Frage an die Datenschutzbeauftragte).

#### V22 Meilenstein-Abzeichen am Anzeigenamen (entfallen; #351)

Seit dem Schalter-Umbau (27.11.2026) toter Pfad, der Schalter ist weg: Es gibt kein Abzeichen am Anzeigenamen; die Zahl steht nur in der Rangliste (Nachtrag Spielgefühl, V28). Die Regel ‚ohne die Meilensteine für das eigene Tun‘ gilt nur hier.

Wiederholte Prüfung von Risiko 1 (Abschnitt 3) für diesen einen Teil, vor dem Bau verlangt
unten unter „Nicht gebaut“.

- **Zweck:** Anerkennung durch andere sichtbar machen (`docs/VISION.md` „Meilensteine“).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a, eine eigene Einwilligung
  neben der Art.-9-Einwilligung (`ss/domain/abzeichen_sichtbarkeit.py`, Wortlaut `2026-12-09`, vorher `2026-11-09-b` mit „Meine Beiträge“ als Ort: kurze Frage, die
  Hinweise auf Nicht-Mitglieder, Screenshots und die Datenschutzerklärung aufklappbar unter
  „Mehr dazu“ direkt darunter).
  Ohne Einwilligung „Punkte und Meilensteine“ (V11) keine Meilensteine und damit kein Abzeichen.
- **Daten:** je Antwort eine Zeile mit Kennung, Ja/Nein, Wortlaut und Zeitpunkt
  (`abzeichen_sichtbarkeit`, Nachweis nach Art. 7 Abs. 1); die Zahl der erreichten
  Meilensteine nur im Arbeitsspeicher, alle 15 Minuten neu berechnet
  (`ss/services/abzeichen_service.py`).
- **Empfänger:** andere Angemeldete, an Beiträgen der Person neben dem Anzeigenamen
  (`ss/services/beitrag_fuer_aufrufer.py`); Besucher nie. Ab 5 erreichten Meilensteinen
  trägt das Siegel ihrer Beiträge außerdem eine Krone; sie kommt aus derselben Zahl, für
  dieselben Empfänger, mit derselben Zustimmung (Frontend, `siegel-auszeichnung.ts`). Glanz am
  Siegel betrifft den Beitrag, nicht die Person, und folgt dem Zähler der Karte, den alle sehen.
- **Frist:** Antworten solange das Konto besteht, mit ihm gelöscht (`LK` Schritt 2,
  `mvp/scripts/manual/person_loeschen.sql`); die Zahl hat keine Speicherung.
- **Risiko:** Das Abzeichen zeigt, dass und wie viel jemand mitmacht; unter den Angemeldeten
  sind Nicht-Mitglieder, Screenshots können nach außen gehen. Mehr als der Anzeigename am
  Beitrag verrät es nur in der Menge: Schon der Name am Beitrag zeigt die Mitwirkung (R1).
- **Maßnahmen:** gesonderte Einwilligung, einmal gefragt ab dem ersten erreichten Meilenstein, der keine Wegmarke ist,
  zwei gleichwertige Knöpfe, nichts vorbelegt; Nein und Widerruf der Art.-9-Einwilligung
  nehmen das Abzeichen sofort weg; gezeigt wird nur eine Zahl, keine Einzelheiten, ohne
  Wegmarken (eigenes Tun, `ss/domain/meilensteine.py`), damit sie Anerkennung durch andere
  zeigt und nicht die Menge des eigenen Tuns; nur für
  Angemeldete.
  Zwei Wegmarken („Erste Antwort gepostet“, „Neugier befriedigt“) existieren nur im Gerät
  (`gutgesagt-wegmarken-geraet`, ADR 0004 Ergänzung 28.11.2026) und kommen weder in die Zahl
  noch an den Server.
- **Widerruf:** Ein Widerruf der Art.-9-Einwilligung nimmt das Abzeichen sofort weg und hält
  ein früheres Ja als Nein fest; nach einer neuen Art.-9-Einwilligung erscheint es erst nach
  einem neuen Ja.
- **Rest:** gering, wie Risiko 1. **Offen:** Frage 6 an die Datenschutzbeauftragte
  (Abschnitt 6). Die Datenschutzerklärung beschreibt das Abzeichen im Abschnitt „Punkte“
  (Absatz „Abzeichen an deinem Namen“, Fachfrage in PR #634).

#### V23 Teams über Einladungslinks (Basisfunktion ohne Schalter)

Nachtrag vom 25.11.2026, geprüft an der Ausgestaltung vom 24.11.2026, also vor dem Bau. Der
Schalter `teams` ist seit 14.12.2026 weg. Bedingung für das Einschalten war, diese Prüfung am
gebauten Stand zu wiederholen; dass das geschehen ist, ist hier nicht belegt (**offen**, 8.7).

- **Zweck:** Eine Einladung kann zu einem Team gehören, etwa einem Treffen, einem Ort oder einer
  Saison („Team BDK 26 Berlin“). Die Person sieht, in welchen Teams sie ist, und bekommt im Team
  eine laufende Nummer.
- **Rechtsgrundlage (Vorschlag, nicht juristisch geprüft, #296):** Art. 6 Abs. 1 lit. a und
  Art. 9 Abs. 2 lit. a, eine **eigene** ausdrückliche Einwilligung. Die Zugehörigkeit zu einem
  Team einer Plattform für grüne Argumente lässt mit dem Teamnamen auf grünes Engagement und oft
  auf den Ort schließen; schon mittelbare Rückschlüsse genügen für Art. 9. Weder die
  Art.-9-Einwilligung zur Mitwirkung (V2, Wortlaut `2026-11-19`: Beiträge, Einwürfe, Sätze,
  Bewertungen und Anzeigename) noch „Punkte und Meilensteine“ (V11) nennen die Teamzugehörigkeit.
  Lit. d trägt nicht, auch weil Eingeladene keine Mitglieder sein müssen (Abschnitt 4).
- **Ablauf:** Bis zum Ja steht das Team an der Einladung; der Browser merkt sich bis zu drei
  Tage den Code (auch über das Schließen hinaus). Wird beim Einlösen ohne Anmeldung ein Konto
  neu angelegt, steht an diesem Konto eine offene Team-Einladung (Kennung, Code, Ablauftag;
  Art. 6 Abs. 1 lit. b, das Formular sagt es vor „Konto anlegen“), damit die Frage auf jedem
  Gerät kommt und der spätere Beitritt nicht zweimal zählt. An ein vorhandenes Konto wird
  nichts geschrieben. Andere sehen den Eintrag nicht, im Admin-Bereich wird er nicht angezeigt
  (wer die Datenbank betreibt, könnte ihn technisch lesen), er wird nicht geloggt, sein Code
  steht in keinem Pfad, und er zählt in keiner Teamzahl; gelöscht bei Ja, Nein, wenn sich die Frage erübrigt, mit dem Konto, sonst nach
  höchstens 14 Tagen (ADR 0008). Der datensparsamere Rücksprung über den Link der
  Keycloak-Mail ist nicht gewählt: Wer die Mail nicht bis zum Ende durchklickt, würde nicht
  gefragt. Gespeichert wird die Mitgliedschaft erst, wenn die Person auf der Begrüßung „Ja,
  speichert, dass ich im Team X bin“ wählt; gleichwertig daneben „Nein, ohne Team weiter“,
  nichts vorausgewählt. Davor steht in wenigen Sätzen, was gespeichert wird, dass nur die
  Person es sieht und wie sie widerruft. Die Frage kommt nur im angemeldeten Konto: Wer ohne
  Konto einlöst, hat nicht gezeigt, dass die Adresse ihm gehört. Bei Nein bleibt es beim
  bloßen Zählen an der Einladung (V15).
- **Daten:** je Mitgliedschaft Kennung, Teamname, Saison, laufende Nummer und Tag des Beitritts;
  eindeutig je Konto, Team und Saison. **Keine Kennung der Einladung** an der Mitgliedschaft:
  Sie verriete den Link und damit, wer eingeladen hat. Als Nachweis (Art. 7 Abs. 1) Kennung des
  Wortlauts (`team-2026-11-25`) und Zeitpunkt.
- **Empfänger:** nur die Person selbst, unter „Meine Teams“. Admins sehen je Team nur die Zahl
  der Mitglieder: keine Liste, kein Export, keine Schnittstelle für fremde Teams.
- **Öffentliche Anzeige am Namen:** seit 14.12.2026 ohne Schalter; nur mit einer zweiten, gesonderten
  Einwilligung („Team öffentlich am Namen zeigen“, Standard nein; Kennung
  `team-oeffentlich-2026-12-09`, Widerruf im Profilmenü unter „Datenschutz-Einstellungen“).
  Sichtbar nur für Angemeldete, nie für Besucher. Jura 09.12.2026: frei, Restrisiko gering
  (freiwillig, einzeln, widerruflich); der Rat der Datenschutzbeauftragten ist keine gesetzliche
  Voraussetzung und geht mit dieser DSFA mit (Abschnitt 6, Frage 8). Mindestgröße eines Teams
  für die Anzeige (Frage 8): keine Mindestgröße; die Anzeige verrät nur die eigene, eingewilligte
  Zugehörigkeit.
- **Frist:** „Team verlassen“ widerruft die Einwilligung für dieses Team und löscht die
  Mitgliedschaft sofort; ebenso mit dem Konto. Die Nummer wird nicht neu vergeben. Nachweise der
  Einwilligung bis zur Kontolöschung. In Sicherungen bis zu deren Ablauf (V17).
- **Risiko:** Zuordnung Person – Gruppe – Ort, etwa durch Admins mit Zugriff auf die Datenbank,
  ein Datenleck oder die öffentliche Anzeige bei Personen, die ihr zustimmen. Eine bisher
  dokumentierte Schutzmaßnahme wird aufgeweicht: Bisher stand am Konto nichts, was auf eine
  Gruppe schließen lässt (V15, ADR 0006); jetzt steht dort vor dem Ja befristet der Code der
  Einladung (offene Team-Einladung, ADR 0008), bei einem Team nach Gruppe also ein Bezug zur
  Gruppe, für den es vor dem Ja keine Ausnahme nach Art. 9 Abs. 2 gibt.
- **Maßnahmen:** eigene ausdrückliche Einwilligung vor dem Speichern; keine Kennung der
  Einladung; nur selbst sichtbar; Admins nur Zahlen; kein Export und keine Liste über die
  Schnittstelle; Teamnamen nur nach Anlass, Ort oder Saison, nie Personennamen und keine Namen,
  die weitere Merkmale nach Art. 9 verraten (Regel im Admin-Formular);
  Datenschutzerklärung mit eigenem Abschnitt „Teams“, Löschkonzept im Repo.
- **Team-Summe:** von der Einwilligung `team-2026-11-25` umfasst, Basisfunktion (Nachtrag V29); nur
  Teammitglieder, ab 5, gerundet, abgeschlossene Wochen.
- **Rest:** Risiko (mittlere Klasse, R10, 8.4), hinnehmbar, solange die Zugehörigkeit nur für die
  Person selbst sichtbar ist. Die öffentliche Anzeige hat keinen Schalter mehr: **neu zu
  bewerten** (8.7).

#### V24 Linkvorschau für geteilte Links (#746; im Betrieb ab `v0.9.12`)

- **Stand:** gemergt am 22.11.2026 (`71ae9b2e`), enthalten ab `v0.9.12` und damit im
  Betrieb (Kopfzeile korrigiert 12.12.2026, Jura); ohne eigenen Schalter.
- **Zweck:** Ein geteilter Link auf einen Beitrag, eine Aussage oder die Ergebnisseite zeigt
  im Messenger Titel und Textanfang statt der allgemeinen Vorschau.
- **Rechtsgrundlage (Vorschlag, nicht juristisch geprüft, #296):** Art. 6 Abs. 1 lit. f
  (Teilen mit lesbarer Vorschau).
- **Daten:** Für `/beitrag/<id>` Titel und Anfang des Texts eines sichtbaren Beitrags, für
  `/result` „Antworten auf:“ mit dem gekürzten Suchtext aus der Adresse; kein Name, kein
  Anzeigename (`ss/services/linkvorschau.py:9-11`; Beitrag `:82-95`, Ergebnisseite
  `:111-116`, Aussage `:119-129`, Stand 12.12.2026). Gesperrte, gelöschte und
  unbekannte Beiträge liefern nichts (`ss/api/v1/linkvorschau.py:8-10`). Für `/aussage/<id>`
  (#1017) der gekürzte Text der Aussage in Anführungszeichen, nur für kuratierte, sichtbare
  Aussagen, also nur, was die Aussageseite ohnehin
  öffentlich zeigt; unbeantwortete Suchanfragen liefern nichts.
- **Weg:** Der Frontend-nginx setzt das Stück per SSI ein und fragt den Suchdienst nur im
  internen Netz, ohne Header und Cookies der Anfrage; der Suchtext geht im Header
  `X-Suchtext`, die interne Anfrage steht in keinem Protokoll
  (`mvp/frontend/gutgesagt-frontend/nginx.docker.conf:93-120`). Der Suchdienst loggt den
  Suchtext nicht (`ss/api/v1/linkvorschau.py:12-13`). Es gibt keinen Abruf fremder Server.
- **Empfänger:** wer den Link aufruft, auch Crawler von Messengern und damit der Anbieter des
  Messengers, der die Vorschau anzeigt; sie bekommen nur öffentliche Beitragsinhalte bzw. den
  Suchtext, der schon in der geteilten Adresse steht.
- **Frist:** keine Speicherung; die Seite wird nicht gecacht
  (`nginx.docker.conf:88-90`, `:100-102`). Protokoll des vorgelagerten Webservers wie V16.
- **Risiko:** gering. Kein neuer Eintrag im Protokoll des vorgelagerten Webservers: Geteilte
  Links werden auch ohne Linkvorschau zur Vorschau abgerufen (V16).

#### V25 Herkunft prüfen (#765; Basisfunktion mit Not-Aus `herkunft_pruefen`)

- **Stand:** gemergt am 23.11.2026 (`7b7e9dd0`), enthalten ab `v0.9.12`; kein Admin-Schalter
  mehr, Standard an, `SEMANTIC_SEARCH_HERKUNFT_PRUEFEN_AKTIV=false` schaltet ab
  (`ss/services/schalter_service.py`, `NOTAUS`).
- **Zweck:** tote und umgezogene Links unter „Herkunft“ finden (Qualität des Bestands).
- **Rechtsgrundlage (Vorschlag, nicht juristisch geprüft, #296):** Art. 6 Abs. 1 lit. f.
- **Abruf fremder Server:** Ausgelöst nachts vom Dienst oder von einem Admin per Knopf, nie von
  einem Aufruf durch Nutzende (`ss/services/herkunft_pruefen.py:1-21`). An den fremden Server
  gehen die IP-Adresse des Servers, die öffentliche Adresse der Herkunft (bei Weiterleitungen auch deren Ziele, höchstens fünf,
  `ss/utils/sicherer_abruf.py:16-17`, `:39`) und die Kopfzeilen
  `Host`, `User-Agent` (`GutGesagt-Herkunftspruefung/1.0`, nur das Werkzeug) und `Accept`;
  keine Cookies, kein Referrer, nichts von Nutzenden (`ss/utils/sicherer_abruf.py:20`, `:38`,
  `:228-234`). Gelesen wird nur der Kopf der Antwort, nie der Inhalt
  (`ss/utils/sicherer_abruf.py:18-19`). Ein Schutz gegen Abrufe ins interne Netz ist
  vorhanden (`ss/utils/sicherer_abruf.py:1-15`).
- **Daten:** Tabelle `herkunft_pruefung`: Herkunft, Adresse, Ergebnis, Status, Ziel einer
  Weiterleitung, Zeitpunkte; keine Kennung einer Person
  (`mvp/backend/postgres-app/migrations/2026-11-22-759-herkunft-pruefung.sql:19-28`).
- **Empfänger:** Admins (Admin, Übersicht).
- **Frist:** Zeilen zu gelöschten oder gesperrten Herkünften entfernt der nächste Lauf; mit
  dem Not-Aus leert der Dienst die Tabelle (`ss/services/herkunft_pruefen.py:13-19`, `:179`).
- **Risiko:** gering. Herkunftsadressen können Dritte nennen (Profil-Links); das ist R3.

#### V26 Teilen als Bild (#767; Basisfunktion ohne Schalter)

- **Stand:** gemergt am 23.11.2026 (`1cb93c23`), enthalten ab `v0.9.12`; ohne Schalter.
- **Zweck:** einen Beitrag als Bild teilen.
- **Rechtsgrundlage (Vorschlag, nicht juristisch geprüft, #296):** keine Verarbeitung auf dem
  Server; das Teilen ist eine eigene Handlung der Person.
- **Daten:** Das Bild entsteht nur im Browser auf einem Canvas aus Thema, Aussage, Titel, Text
  und Adresse des Beitrags; kein Anzeigename, keine fremden Bilder
  (`mvp/frontend/gutgesagt-frontend/src/app/shared/sharepic/sharepic.ts:1-50`). Der Server
  speichert nichts. Er beantwortet nur `GET /api/v1/funktionen` ohne Anmeldung und ohne
  Personenbezug mit dem Stand öffentlicher Schalter (`ss/api/v1/funktionen.py:1-31`).
  Protokolle dieser Abrufe wie V16.
- **Empfänger:** nur wem die Person das Bild gibt, über das Teilen-Menü ihres Geräts oder als
  heruntergeladene Datei (`mvp/frontend/gutgesagt-frontend/src/app/shared/sharepic/sharepic-dialog.component.ts:105-110`).
- **Frist:** keine Speicherung.
- **Risiko:** gering.

#### V27 Tagesdeckel (#778; Basisfunktion ohne Schalter)

- **Stand:** gemergt am 23.11.2026 (`23b211b7`), enthalten ab `v0.9.12`; ohne Schalter, Grenze
  `SEMANTIC_SEARCH_TAGESDECKEL_BEITRAEGE` (Standard 20, `ss/core/config.py:345-348`).
- **Zweck:** Spamschutz: je Person höchstens so viele neue Beiträge, Aussagen und Einwürfe je
  UTC-Tag.
- **Rechtsgrundlage (Vorschlag, nicht juristisch geprüft, #296):** Art. 6 Abs. 1 lit. f.
- **Daten:** je Kennung eine Zahl für den laufenden UTC-Tag, nur im Arbeitsspeicher
  (`ss/utils/tagesdeckel.py:1-10`, `:28-30`); Admins und Startkonten ausgenommen
  (`ss/middleware/tagesdeckel.py:78-91`). Im Log nur das Log-Pseudonym
  (`ss/middleware/tagesdeckel.py:96-97`).
- **Frist:** bis kurz nach dem Ende des UTC-Tags; Zähler vergangener Tage räumt der Takt der
  Rate-Limiter alle 60 Sekunden ab (`ss/utils/tagesdeckel.py:66-70`, `ss/main.py:177-178`,
  `ss/utils/rate_limiter.py:164`), ein Neustart setzt
  alle zurück.
- **Empfänger:** niemand; die Person sieht nur die Meldung am Deckel.
- **Derselbe Zähler für das Lagebild der Braunbrocken-Wege (#1148; Jura 22. und
  23.12.2026, Kurzprüfung: Art. 6 Abs. 1 lit. f):** je
  Kennung eine Zahl für den laufenden UTC-Monat, höchstens neun, ohne Weg und Einwurf, nur im
  Arbeitsspeicher bis zum Monatswechsel (`wege_monatsdeckel`, `ss/utils/tagesdeckel.py`). Zweck:
  Niemand bringt allein eine Zelle über die Schwelle von zehn (außer nach einem Neustart,
  der den Zähler leert). Darüber gibt es keine Meldung.
- **Risiko:** gering.

#### V32 Suchrückmeldung (Entwurf 30.11.2026; Basisfunktion mit Not-Aus `suche_rueckmeldung`)

- **Zweck:** die Suche verbessern: Fehltreffer erkennen, Gewichtung und Schwellen prüfen,
  fehlende Antworten finden (GLOSSARY.md „Suchrückmeldung“).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f, keine Einwilligung (Jura 30.11.2026;
  DSE „Rückmeldung zur Suche“).
- **Daten:** Suchtext (höchstens 500 Zeichen), erkannte Aussage, Themenfilter, gezeigte Treffer
  mit Gruppe und Rohscore, markierter Treffer oder „nichts passend“, optional Freitext
  (höchstens 300 Zeichen), UTC-Tag; keine Kennung, kein Pseudonym, keine Adresse, auch bei
  Angemeldeten (`ss/services/suche_rueckmeldung_service.py`). Rate-Limit über einen
  prozesslokalen Hash der Adresse, höchstens elf Minuten im Arbeitsspeicher.
- **Frist:** 90 Tage ab Eingangstag, täglicher Löschlauf (LK „Suchrückmeldung“).
- **Empfänger:** nur Admins (Liste „Unpassende Treffer“).
- **Risiko:** Namen Dritter oder eigene politische Angaben im Such- oder Freitext; der
  kopierte Wortlaut der erkannten Aussage bleibt bis zur Frist, auch wenn die Aussage auf
  Antrag gelöscht wird (LK „Suchrückmeldung“: mit dem Antrag mitlöschen).
- **Maßnahmen:** keine Zuordnung zu einer Person, nur Admins, 90 Tage, Hinweis am Freitext
  („Bitte keine Namen oder Daten anderer und nichts, woran man dich erkennt.“); im Browser wird
  nichts gespeichert, „schon gemeldet“ merkt sich die Seite nur im Arbeitsspeicher.
- **Ergebnis:** gering.

Keine der Verarbeitungen V24 bis V27 und V32 braucht eine Einwilligung oder hebt ein Risiko
aus 8.3.

#### V33 Satz-Feed auf der Startseite (Entwurf 08.12.2026; Basisfunktion ohne Schalter)

- **Zweck:** Die Startseite zeigt, woran die Community arbeitet: einzelne Sätze aus dem Fangkorb
  ohne Namen (GLOSSARY.md „Satz-Feed“, Jura-Akte 08.12.2026).
- **Rechtsgrundlage:** Art. 9 Abs. 2 lit. a, eine Einwilligung je Satz: Unter dem eigenen Satz
  steht nur für die Autorin der Knopf „Ja, ohne Namen auf die Startseite“ mit der Erklärung in
  Ich-Form darüber; Standard aus, keine Runde für alle, Bestand nur nach eigenem Klick.
- **Daten:** am Satz Zeitpunkt der Freigabe und Kennung des Erklärungstexts
  (`raw_input_drafts.startseite_freigabe_am`, `startseite_wortlaut`; die Kennung der Person steht
  schon in `user_id`). Öffentlich nur Satz, Themen, Netzwerk als Wort und Alter in Tagen; kein
  Name, keine Kennung einer Person, kein Link, Bild-Link oder Text aus dem Einwurf
  (`ss/domain/satz_feed.py`). Die ID des Satzes geht für „Melden“ mit.
- **Frist:** Ein Satz steht höchstens sieben Tage nach der Wartezeit auf der Startseite; die
  Freigabe bleibt am Satz, bis die Autorin ihn ändert oder herunternimmt, die Art.-9-Einwilligung
  widerruft oder das Konto gelöscht wird, und geht mit dem Satz (LK wie V4). Nimmt ein Admin einen
  Satz heraus, steht eine Sperre je Einwurf und Person (`startseite_sperren`, nur Einwurf, Kennung,
  Zeitpunkt); sie geht mit dem Einwurf oder der Person.
- **Empfänger:** alle im Internet, auch Suchmaschinen (nur der Satz); im Fangkorb weiter
  Angemeldete mit Anzeigenamen.
- **Risiko:** R11.
- **Maßnahmen:** Wartezeit vor dem Erscheinen (Admin-Einstellung `satz_feed_wartezeit_stunden`,
  Standard 24, der Server lehnt weniger ab), in der Admins alle freigegebenen Sätze in der
  Moderation sehen; kein Satz, der den Hinweis des Einwurfs übernimmt (gleich, ab vier Wörtern auch ihn
  enthaltend oder ein Stück aus ihm: den Hinweis deckt die Einwilligung der Autorin nicht); Filter gegen @,
  Links, Domains, Mail-Adressen und lange Ziffernfolgen; „Melden“ an jedem Satz (DSA Art. 16), ein
  offen oder bearbeitet gemeldeter Satz verschwindet; Admins nehmen Sätze dauerhaft heraus, auch
  ohne Meldung und auch neu geschriebene, mit einem Grund, den die Autorin am Satz mit ihren
  Rechtsbehelfen liest (Art. 17 DSA); freigegeben wird nur der Text, den die Autorin über dem
  Knopf gesehen hat; höchstens ein Satz je Einwurf (der zuerst freigegebene), höchstens sechs
  zugleich; ändern nimmt die Freigabe zurück; „Von der Startseite nehmen“ jederzeit; ohne
  zählende Art.-9-Einwilligung der Autorin kein Satz; verworfene Einwürfe nicht.
- **Ergebnis:** Risiko (R11); ohne Schalter **neu zu bewerten** (8.7).

#### V34 Update-Mail (Entwurf 09.12.2026; Schalter `update_mail` aus)

- **Zweck:** höchstens alle 28 Tage eine Mail mit Neuigkeiten zu Gut gesagt an Personen, die es
  ausdrücklich wollen (GLOSSARY.md „Update-Mail“, Jura-Akte 09.12.2026).
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a: Auf der Liste einer
  politisch ausgerichteten Plattform zu stehen, kann eine politische Meinung zeigen. Eigenes,
  nicht vorbelegtes Häkchen in den Datenschutz-Einstellungen, an keine andere Einwilligung
  gekoppelt, Wortlaut `update-mail-2026-12-09`; § 7 Abs. 2 Nr. 2 UWG bzw. §§ 823, 1004 BGB nach
  demselben Maßstab tragen damit ebenfalls. Bestand nur in der App gefragt, nie per Rundmail.
- **Daten:** Kennung, Antwort samt Zeitpunkt, Kennung des Wortlauts, Weg und ob die Adresse im
  Realm bestätigt war (`update_mail_einwilligung`); die Adresse nur beim Versand aus dem Realm;
  je Versand Zeitpunkt, Betreff, Anzahlen (`update_mail_versand`).
- **Frist:** bis zum Widerruf, der Nachweis danach drei Jahre; mit dem Konto sofort (LK).
- **Empfänger:** Mailversand der verdigado eG als Auftragsverarbeiter; die Liste verlässt den
  Auftragsverarbeiter nie. Admins sehen nur die Zahl der Empfänger:innen.
- **Risiko:** gering. Die Liste zeigt, wer bei einer politischen Plattform mitmacht (R1, Art.-9-
  Nähe); bekäme sie jemand Unbefugtes, wäre das ein Rückschluss auf politische Haltung. Es gibt
  sie aber nur flüchtig im Arbeitsspeicher während eines Versands.
- **Maßnahmen:** keine Adressliste in der App; Versand nur an Konten mit Einwilligung und
  `emailVerified=true`, vor jeder Mail noch einmal geprüft (Widerruf während des Versands
  zählt); kein Öffnungs- oder Klick-Zähler, keine Kennung in Links außer dem Abmelde-Token,
  Bilder eingebettet (sonst § 25 TDDDG); Abmelde-Token per HMAC ohne Kennung im Klartext, nur
  mit dem Geheimnis zuzuordnen. Im Link der Mail steht es hinter `#` (keine Zeile im
  Frontend-nginx); die `List-Unsubscribe`-Adresse trägt es nach RFC 8058 in der Query, dort
  landet es mit der IP des Mailanbieters im Protokoll des Gateways (14 Tage, pseudonym). Nur
  POST meldet ab, ein GET leitet zur Seite weiter; ein Linkscanner, der die Seite samt Skript
  ausführt, kann abbestellen (hingenommen: ein falsches Nein schadet niemandem). Höchstens ein
  Versand je 28 Tage, serverseitig erzwungen; Test nur an die eigene Adresse; Protokoll nur mit
  Zeitpunkt, Betreff, Anzahl; Logs ohne Adressen und Kennungen; Dienst-Infos bleiben ein eigener
  Mailtyp ohne Update-Teil.
- **Offen:** AVV-Abdeckung des neuen Zwecks (Art. 28 Abs. 3), vor dem Einschalten.
- **Ergebnis:** Risiko gering, nach den Maßnahmen tragbar; Einschalten nach Jura-Prüfung des Diffs
  und Klärung des AVV.

#### V35 Probiermodus „Ausprobieren“ ohne Konto (Entwurf 09.12.2026; Basisfunktion ohne Schalter)

- **Zweck:** Besucher:innen probieren Kommentar, Einwurf, Abstimmen und ein Häppchen aus, bevor
  sie ein Konto haben (GLOSSARY.md „Probiermodus“, Jura-Akte 09.12.2026).
- **Rechtsgrundlage:** für den Eintrag im Browser § 25 Abs. 2 Nr. 2 TDDDG (von der Person
  gestartete Funktion); eine Verarbeitung am Server gibt es im Probiermodus nicht. Nach dem
  Anmelden gilt für das Veröffentlichen dasselbe wie für Beiträge (V1) und Einwürfe (V4), erst nach
  den Einwilligungen und mit eigenem Klick je Entwurf. Beim Kommentar wählt die Person die Aussage
  selbst (Beispiel-Aussage bestätigen oder eine echte nennen); sie wird als Aussage angelegt oder
  eine gleiche vorhandene genommen, und der Satz über den Knöpfen sagt das.
- **Daten:** nur im sessionStorage des Tabs unter `gutgesagt-probe`: Titel und Text des
  Probe-Kommentars, Link und Hinweis des Probe-Einwurfs, ob die Karte „noch nicht veröffentlicht“
  steht. Keine Kennung, kein Prüfwert, kein Zeitpunkt. Abstimmen und Häppchen nur in der Seite.
  Kein Gegenlesen des eigenen Texts (kein Aufruf von `/api/v1/gegenlesen`); gezeigt wird ein
  fester Beispieltext. Fangkorb, Karten und Häppchen sind erfundene Beispieldaten ohne Namen.
- **Frist:** bis der Tab schließt; sofort bei „Verwerfen“, nach dem letzten veröffentlichten oder
  verworfenen Entwurf, beim Abmelden und wenn die Person ohne Art.-9-Einwilligung weitergeht
  (LOESCHKONZEPT.md).
- **Empfänger:** niemand; der Eintrag verlässt das Gerät nicht.
- **Risiko:** Der Entwurf kann politische Meinung enthalten (Art. 9) und liegt im Browser; wer
  dasselbe Gerät im selben Tab nutzt, kann ihn lesen; „Tab duplizieren“ im Browser kopiert den
  Eintrag in den neuen Tab (Restrisiko, gering; die DSE nennt es: „und in Kopien, die du selbst
  davon machst“). **Nachtrag Minderjährige:** Besucher:innen
  ohne Konto können minderjährig sein; ihr Alter kennt der Dienst nicht. Der Probiermodus fragt
  keine Einwilligung ab und schickt nichts an den Server, Art. 8 DSGVO greift deshalb nicht.
  Veröffentlichen geht erst mit Konto, also mit Einladung oder Mitgliedschaft und den
  Einwilligungen wie heute. Der Hinweis am Ende ist sachlich, ohne Schuld- oder Verlustsprache,
  erscheint höchstens einmal von selbst, und „Verwerfen“ wiegt gleich viel wie „Anmelden und
  behalten“ (Art. 5 Abs. 1 lit. a, Fairness; DSA Art. 25 als Leitlinie).
- **Maßnahmen:** Test, dass im Probiermodus keine Anfrage
  an den Server geht (`probieren/probieren.component.spec.ts`); fester Schlüssel ohne Kennung,
  Felder beim Lesen auf die bekannten beschränkt und gekürzt; kein beforeunload-Dialog;
  Einwilligungsseite nennt den Entwurf nicht (Art. 7 Abs. 4).
- **Ergebnis:** Risiko gering; die Maßnahme „Schalter aus“ ist weggefallen, **neu zu bewerten** (8.7).

#### V36 Blockieren (Schalter `blockieren` aus)

Blockieren, nur selbst sichtbar, Risiko gering (Jura-Kurzprüfung 10.12.2026; Daten,
Rechtsgrundlage und Fristen: VERARBEITUNGSVERZEICHNIS.md T1, LOESCHKONZEPT.md).

#### V37 „Das will ich“ (Schalter `uebung_wunsch` aus)

Eine zurücknehmbare Stimme je Konto (Kennung und Tag), nach außen nur die Zahl ab fünf,
keine Liste, auch nicht für Admins. Risiko gering: kein Inhalt, keine Haltung; die Zahl nennt
niemanden. An der Schwelle lässt sich ableiten, dass es neben der eigenen genau vier weitere
Stimmen gibt, nicht von wem. Rechtsgrundlage und Fristen:
VERARBEITUNGSVERZEICHNIS.md T16b, LOESCHKONZEPT.md. Jura 22.12.2026, Kurzprüfung.

#### V38 Übungen einreichen (Schalter `uebung_einreichen` aus)

Selbst geschriebene Übungen werden nach Freigabe durch die Redaktion öffentlich, ohne Namen.
Risiken: politische Meinung aus dem Text (Art. 9, deshalb nur mit Einwilligung, Widerruf löscht);
personenbezogene Daten Dritter oder rechtswidriger Inhalt (Freigabe vor jeder Veröffentlichung,
Hinweis über dem Knopf, Zurückziehen durch die Redaktion, Link „Melden“ an jeder erschienenen
Einreichung als Mail an die Kontaktadresse nach Art. 16 DSA, von Hand bestätigt und mit Grund
beantwortet; bei einer Ablehnung steht der Weg zum Widerspruch);
Zuordnung Person zu Text (die Redaktion sieht keine Namen, das Häppchen trägt keine Kennung).
Rechtsgrundlage und Fristen: VERARBEITUNGSVERZEICHNIS.md T16c, LOESCHKONZEPT.md. Jura
23.12.2026, Kurzprüfung.

#### Nicht gebaut

Nachtrag 16.12.2026: Rangliste und Quests sind gebaut und haben keinen Schalter (Nachtrag
Spielgefühl, V28 und V29; 8.7). Das Level (Punkteflug) ist seit 19.12.2026 Basisfunktion
(Entscheidung Maintainer 19.12.2026): aus den Gesamtpunkten gerechnet, nicht gespeichert, kann
sinken, nur für die Person selbst, nicht in Rangliste oder Teams (Jura 10.12.2026); eingeführt
mit Ankündigung. Der folgende Absatz ist der Stand davor.

Ranglisten, Quests, Level, Krone und Wochenthema (`docs/VISION.md:99-103`,
#351, #564). Sie machen sichtbar, wer wie aktiv ist, und brauchen ein eigenes Opt-in
(`docs/VISION.md:101`, Abschnitt 3 Risiko 1). Abschnitt 1 bis 7 prüft sie als Entwurf; vor dem Bau ist
die Prüfung zu wiederholen; `docs/VISION.md:134` legt die DSFA vor die Ranglisten, Abschnitt 2
empfiehlt sie schon vor dem Einschalten der Punkte.

### 8.3 Risiken über alle Verarbeitungen (Art. 35 Abs. 7 lit. c, d)

| # | Risiko | Maßnahmen | Rest |
|---|---|---|---|
| R1 | **Politische Haltung wird sichtbar**: Anzeigename an Beiträgen, Einwürfen und Sätzen für alle Angemeldeten, darunter Nicht-Mitglieder (V1, V3, V4) | nur Angemeldete, nur Vorname und Initial, Kennung nur für Admins; Einwilligung vor dem Beitragen (V2) | geringes Risiko |
| R2 | **Zuordnung pseudonymer Daten**: Tagespseudonym der Angemeldeten am laufenden Tag nachrechenbar, der Schlüssel ist in Produktion gesetzt (V7, F5), Uhrzeiten im vorgelagerten Webserver (V16) | Tag statt Uhrzeit, Verdichten am Tagesende, Schlüssel der Besucher nur im Speicher, Besucher ohne User-Agent; für Angemeldete am laufenden Tag **offen** | Risiko; geringes Risiko, sobald V7 umgestellt ist |
| R3 | **Daten Dritter** in Beiträgen, Einwürfen und Suchtexten, auch deren politische Zuordnung (V3, V4, V6), darunter „Gepostet von“ am Post und Braunbrocken (Zitat und Handle im Link) | Hinweise im Formular und in der Erklärung; „Gepostet von“ freiwillig; Melden; Einzelfall-Löschung; Braunbrocken nur für Angemeldete, DSE-Absatz mit Art. 14 Abs. 5 lit. b und Widerspruch nach Art. 21, Abwägung unter V3 | Risiko, hinnehmbar |
| R4 | **Datenpanne oder Zugriff durch Admins**: Kennungen, Meldungen mit Name und E-Mail-Adresse, Muster-Hinweise | Fristen (`LK:150-164`), Kennungen nur gekürzt im Log, keine Weitergabe (`DSE:74-75`); Host nur für benannte Gruppen mit Schlüssel, Datenbanken ohne Port nach außen, kleiner Kreis von Admins in der App (F4, Stand 25.11.); AV-Vertrag laut Vorstand geschlossen, angenommen 27.11. (F1); Verschlüsselung der Kopie der Sicherungen nicht belegt, bewusst akzeptiert (F3, V17) | Risiko unter Vorbehalt von 8.6 (F4 teilweise) |
| R5 | **Protokolle**: Container-Logs ohne Frist, Suchtexte im vorgelagerten Webserver bei direktem Aufruf der Ergebnisseite (V16) | Container-Logs ohne Suchtext und ohne Altbestand (Zählung 25.11.); Frist 14 Tage Voraussetzung für den Livebetrieb (Salt#5653); vorgelagerter Webserver 14 Tage, nur `root`, bewusst akzeptiert | geringes Risiko mit der Frist für die Container-Logs |
| R6 | **Löschung von Hand, nie an echten Daten erprobt** (`LK:3-13`, `DSE:1161-1163`) | Skript getestet gegen Testdaten (`LK:531-532`); Backup und Protokoll beim ersten Lauf | Risiko; geringes Risiko nach dem ersten belegten Lauf |
| R7 | **Scoring und Zweckentfremdung** durch Punkte (V11) | Abschnitt 3 | Risiko (wie Risiko 3); **neu zu bewerten** (8.7) |
| R8 | **Rückschluss auf einzelne Stimmen** über kleine Zähler oder die Güte (V5) | M5: Summen und Stimmenanteil der Güte erst ab drei verschiedenen Stimmenden, darunter keine Zahl in der Antwort; ohne Startkonten und eigene Stimme; Gewicht der Stimmen gedeckelt (#427) | geringes Risiko |
| R9 | **Widerruf ohne volle Folgen**: Beiträge, Einwürfe, Sätze (und ohne #658 auch Stimmen) bleiben nach dem Widerruf der Art.-9-Einwilligung mit Kennung und Anzeigenamen (V2) | R9a (#658, gebaut): Stimmen werden beim Widerruf gelöscht; R9b (#661, gebaut als Löschauftrag): ein Admin anonymisiert Beiträge, Einwürfe und Sätze wie bei der Kontolöschung binnen sieben Tagen (V2) | Risiko; geringes Risiko, wenn der Ablauf ohne Admin läuft |
| R10 | **Teamzugehörigkeit** (V23): Zuordnung Person – Gruppe – Ort | eigene Einwilligung vor dem Speichern, erst angemeldet (beim Einlösen nur an einem neu angelegten Konto eine offene Team-Einladung: Kennung, Code, höchstens 14 Tage, für andere und im Admin-Bereich nicht angezeigt, mit Datenbankzugang lesbar, Code in keinem Pfad, ADR 0008), keine Kennung der Einladung, nur selbst sichtbar, Admins nur Zahlen; Anzeige am Namen nur mit zweiter, eigener Einwilligung, nur für Angemeldete (Jura 09.12.2026); Team-Summe: von der Einwilligung team-2026-11-25 umfasst; nur Teammitglieder, ab 5, gerundet, abgeschlossene Wochen. | bisher Risiko, hinnehmbar, solange nur selbst sichtbar; **neu zu bewerten** (8.7) |
| R11 | **Feed**: Sätze ohne Namen öffentlich auf der Startseite (V33); Angemeldete sehen denselben Satz im Fangkorb mit Namen, ein Satz kann die Aussage Dritter fast wörtlich wiedergeben und ist über Suchmaschinen auffindbar | Einwilligung je Satz mit Erklärung in Ich-Form, Standard aus, Widerruf mit einem Klick; nur Satz, Thema, Netzwerk als Wort, grobes Alter; Wartezeit vor dem Erscheinen, Filter für @ und Adressen, Melden, Admins nehmen heraus, höchstens sieben Tage; Dritte: Satz in der DSE mit Grundlage (Art. 6 Abs. 1 lit. f, Art. 9 Abs. 2 lit. e) und Widerspruch als eigener Absatz (Art. 21), kein Satz aus dem Hinweis des Einwurfs | bisher Risiko; Namen Dritter erkennt kein Filter, dafür Wartezeit und Moderation; **neu zu bewerten** (8.7) |
| R12 | **Konten zusammenführen** (Jura 16.12.2026): Ein Admin zieht ein fremdes Konto in ein anderes (auch Art.-9-Daten). | Bestätigung von beiden Adressen, Probelauf, Häkchen und Rückfrage, gleicher Art.-9-Stand als Bedingung, nur Anfragen aus der App, Protokoll mit Pseudonymen. | Restrisiko gering: Die Prüfung der Adressen ist Handarbeit, ein Rückweg fehlt. |
| R13 | **Einstiegs-Auswertung** (Schalter `mehr_auswertung`, aus): Rückschluss auf Einzelne aus kleinen Gruppen oder Differenzen; Auswertung von Art.-9-nahen Daten. § 27 Abs. 1 BDSG: „Erforderlich für statistische Zwecke; das Interesse überwiegt das der Betroffenen erheblich, weil nur gerundete Summen entstehen, nichts gespeichert wird, keine Maßnahme an Einzelne anknüpft und Widerspruch möglich ist.“ | nur Admins, kein Export, Rundung auf 5, Wochen erst ab 10 Konten, keine Kennung in Antwort und Log, Widerspruch, Widerrufene ausgeschlossen, Median erst ab gerundet 15. Wertänderungen nach Widerspruch, Widerruf oder Löschung sind gewollt. Ein einzelner Abgang kann sichtbar werden, weil er das Zusammenlegen von Wochen ändern kann; wer es war, folgt daraus nicht ohne Zusatzwissen. Zugriff nur Admins; Restrisiko gering. | gering |

### 8.4 Risikomethode und Einstufung (DSK-Kurzpapier Nr. 18)

Bis zum 11.11.2026 stufte diese DSFA mit „gering“, „gering bis mittel“ und „mittel“ ohne
benannte Methode ein. Ab hier gilt das Kurzpapier Nr. 18 der Datenschutzkonferenz („Risiko
für die Rechte und Freiheiten natürlicher Personen“):

- Je Risiko werden **Eintrittswahrscheinlichkeit** und **Schwere des möglichen Schadens** für
  die betroffenen Personen geschätzt, je in vier Stufen: geringfügig, überschaubar,
  substanziell, groß.
- Aus beiden ergibt sich eine von drei **Risikoklassen**: geringes Risiko, Risiko, hohes Risiko.
- **Gesamtrisiko** der Verarbeitung ist grundsätzlich die höchste Klasse der Einzelrisiken.
- Bleibt nach den Maßnahmen ein hohes Risiko, ist die Aufsichtsbehörde vorher zu konsultieren
  (Art. 36 Abs. 1).

Matrix, wie sie hier angewendet wird (Zeilen Schwere, Spalten Wahrscheinlichkeit). Die
Zuordnung der Felder folgt der Abbildung im Kurzpapier; vor der Übernahme am Original
abgleichen.

| Schwere \ Wahrscheinlichkeit | geringfügig | überschaubar | substanziell | groß |
|---|---|---|---|---|
| **groß** | Risiko | hoch | hoch | hoch |
| **substanziell** | gering | Risiko | hoch | hoch |
| **überschaubar** | gering | gering | Risiko | hoch |
| **geringfügig** | gering | gering | gering | Risiko |

Die alte Skala bildet sich so ab: „gering“ → geringes Risiko, „mittel“ → Risiko; „gering bis
mittel“ ist je Risiko unten neu entschieden. Die Schätzungen sind die der Verfasser dieses
Entwurfs; sie zu bestätigen oder zu ändern, ist Teil der Beratung (Abschnitt 6, Frage 1).

| Risiko | Wahrscheinlichkeit | Schwere | Klasse heute | nach den offenen Maßnahmen |
|---|---|---|---|---|
| 1 Sichtbarkeit der Aktivität (Punkte, Abschnitt 3) | geringfügig: nur mit Opt-in | substanziell: politische Meinung | gering | gering |
| 2 Netz der Nutzung (Abschnitt 3) | geringfügig: Schlüssel nur im Speicher | überschaubar | gering | gering |
| 3 Zweckentfremdung, Druck (Abschnitt 3, R7) | überschaubar: keine technische Sperre gegen interne Auswertung | substanziell: Auswahl für Ämter oder Listen | **Risiko** | Risiko (Bilanz nach acht Wochen) |
| R1 Haltung sichtbar | überschaubar | überschaubar: Vorname und Initial, nur Angemeldete | gering | gering |
| R2 Zuordnung pseudonymer Daten | überschaubar: braucht Datenbank und Konfiguration, nur der laufende Tag | substanziell: kann auf einen Suchtext führen | **Risiko** | gering (V7 umgestellt) |
| R3 Daten Dritter | substanziell: Beiträge nennen oft Dritte | überschaubar: öffentliche Äußerungen, Melden möglich | **Risiko** | Risiko, hinnehmbar |
| R4 Datenpanne, Zugriff durch Admins | überschaubar, unter Vorbehalt von 8.6 (F2, F3 und F5 belegt, F4 teilweise, Stand 25.11.; F1 angenommen, 27.11.) | substanziell: Art.-9-Daten, Name und E-Mail in Meldungen | **Risiko** | gering (F4 belegt, Zugriff geregelt) |
| R5 Protokolle | geringfügig: Wahrscheinlichkeit eines Schadens, nicht Zahl der Zeilen; kein Altbestand auf gutgesagt\*, Suchtexte nur bei direktem Aufruf, nur `root`, 14 Tage; die Speicherbegrenzung (Art. 5 Abs. 1 lit. e) gilt unabhängig von der Klasse | substanziell: Suchtext mit IP | **gering**, unter der Voraussetzung der Frist für die Container-Logs vor dem Livebetrieb | gering |
| R6 Löschung von Hand | überschaubar: nie an echten Daten gelaufen | substanziell: Art.-9-Daten bleiben | **Risiko** | gering (erster Lauf belegt) |
| R8 Rückschluss auf Stimmen | geringfügig: Schwelle drei | überschaubar | gering | gering |
| R9 Widerruf ohne volle Folgen | überschaubar: mit dem Löschauftrag (#661) bleibt die Zuordnung bis zur Ausführung, höchstens sieben Tage, länger nur, wenn ein Admin die Frist versäumt (überfällige hervorgehoben) | substanziell: in dieser Zeit bleibt die Zuordnung politischer Beiträge zur Person ohne Rechtsgrundlage (wie R6), für alle Angemeldeten sichtbar | **Risiko** (vor #661 **hoch**) | gering, wenn der Ablauf ohne Admin läuft: Wahrscheinlichkeit geringfügig |
| R10 Teamzugehörigkeit (V23), **neu zu bewerten** (8.7) | überschaubar: in der App nur selbst sichtbar, keine Liste, keine dauerhafte Kennung der Einladung (vor dem Ja befristet die offene Team-Einladung, V23); wer Zugang zur Datenbank hat, sieht sie aber (wie R2) | substanziell: politische Meinung und Ort | **Risiko** | Risiko; mit öffentlicher Anzeige neu einstufen |
| R11 Feed (V33), **neu zu bewerten** (8.7) | noch nicht geschätzt | noch nicht geschätzt | in 8.3 bisher Risiko | offen |
| R13 Einstiegs-Auswertung (`mehr_auswertung`; Vorschlag Jura 23.12.2026, KI-Entwurf) | gering | überschaubar | gering | gering |
| Erster Weg je Kampagnenwort: Rückschluss bei kleinen Tageszahlen. Maßnahmen: ohne Kennung, nur der erste Schritt, Anzeige ab 5, zwölf Monate, Not-Aus; § 25 TDDDG vom Maintainer am 23.12.2026 bestätigt (Jura 23.12.2026, KI-Entwurf) | gering | überschaubar | gering | gering |

**Neu zu bewerten (16.12.2026, #1048):** Die Einstufungen von Risiko 1 und 3, R7, R10 und R11
setzten voraus, dass die Funktionen ausgeschaltet sind. Das gilt seit dem 14.12.2026 nicht mehr
(8.7). Bis zur neuen Bewertung stehen hier die alten Werte; Gesamtrisiko und die Folgerung zu
Art. 36 gelten so lange nur unter diesem Vorbehalt.

**Gesamtrisiko (Stand 27.11.2026): Risiko**, unter dem Vorbehalt der offenen Fakten (8.6): Mit dem
Löschauftrag (#661) liegt R9 in der mittleren Klasse, vorher war es **hoch**. **Folgerung zu
Art. 36:** Nach den Maßnahmen bleibt kein hohes Risiko. Bedingung dafür ist, dass der
AV-Vertrag Gut gesagt erfasst (F1); das gilt als angenommen (AV-Vertrag laut Vorstand
geschlossen, Entscheidung des Maintainers, 27.11.2026). Stellt sich das als falsch heraus, wären R4 und das
Gesamtrisiko **hoch** (Art. 36). Für R5
ist die Frist für die Container-Logs Voraussetzung für den Livebetrieb (F6); F3 ist bewusst
akzeptiert (V17). Ob für R9 die Ausführung von Hand binnen sieben Tagen genügt oder erst der
vollautomatische Ablauf, ist Frage 7 an die Datenschutzbeauftragte.
Nach den offenen Maßnahmen bleibt Risiko bei Risiko 3 und R3;
beide sind hinnehmbar, Risiko 3 nur, solange die Bilanz nichts
anderes zeigt. Die Prüfung, die vor den Ranglisten und vor Ausbaustufe 2 vorgesehen war
(Abschnitt 2), gehört zur neuen Bewertung (8.7).

### 8.5 Notwendigkeit und Verhältnismäßigkeit des Grundbetriebs (Art. 35 Abs. 7 lit. b)

Abschnitt 5 prüft das für die Punkte. Für den Grundbetrieb ohne Punkte:

- **Zweck:** Argumente für die politische Auseinandersetzung sammeln, durchsuchbar machen und
  verbessern (`docs/VISION.md`, `DSE:1081-1084`). Ein legitimer Zweck des Vereins; ohne Konto
  und Zuordnung von Beiträgen, Stimmen und Meldungen lässt er sich nicht erreichen, ohne Namen
  und Kennungen lässt sich weder Doppelstimmen verhindern noch Missbrauch abwehren
  (LK „Stimmen“, V12).
- **Erforderlichkeit, Datenminimierung (Art. 5 Abs. 1 lit. c):**
  - Suchen und Lesen ohne Konto (`DSE` „Was diese Erklärung abdeckt“).
  - In der Datenbank nur Kennung und Anzeigename, kein Name, keine E-Mail-Adresse; gezeigt
    werden Vorname und Initial (V1).
  - Suchtexte ohne Autor und Pseudonym (V6); Suchereignisse nur mit Tag und seit #655 am
    Tagesende zu Zählern verdichtet (V7).
  - Nutzung ohne Kennung, Prüfwerte mit Schlüsseln nur im Speicher (V9, V9a, V11).
  - Summen der Stimmen erst ab drei Stimmenden (V5); Rate-Limits nur flüchtig (V18).
  - Kein KI-Anbieter, keine Übermittlung außerhalb der EU („Für alle“).
- **Speicherbegrenzung (Art. 5 Abs. 1 lit. e):** Fristen je Datenart in LK „Fristen“, gelöscht
  von einem täglichen Task. Ohne Frist und begründet: Beiträge (Zweck ist der Bestand, bei
  Kontolöschung anonymisiert), offene Meldungen und aktive Sperren (laufende Arbeit), der
  Anzeigename (solange das Konto besteht). Für die Protokolle der Anwendung und des
  Frontend-nginx ist die Frist von 14 Tagen Voraussetzung für den Livebetrieb
  (V16, R5, F6).
- **Angemessenheit:** Mitwirkung, aus der eine politische Meinung folgt, nur mit ausdrücklicher
  Einwilligung (V2), die Sperre ist durch einen Test abgesichert. Unter den Angemeldeten sind
  Nicht-Mitglieder; deshalb sehen auch Angemeldete keine Kennungen, und Besucher sehen keine
  Namen (R1). Wo die Lücken unten offen sind, fällt die Abwägung noch nicht für die Verarbeitung
  aus.
- **Rechte der Betroffenen (Art. 12 bis 22):** Information in der Datenschutzerklärung, in
  Abschnitten je Verarbeitung. Auskunft und Löschung auf Anfrage an die Kontaktadresse, von Hand
  nach dem Löschkonzept (`DSE` „Deine Rechte“, LK „Ablauf“); selbst kann die Person eigene
  Beiträge löschen und die Einwilligung widerrufen. Widerspruch nach Art. 21 steht in der
  Erklärung. **Offen:** Einen Export für die Datenübertragbarkeit (Art. 20) gibt es im Code
  nicht; die Erklärung nennt das Recht. Ob Art. 20 hier greift und wie eine Anfrage bedient
  wird, steht nicht im Repo.
- **Auftragsverarbeitung, Drittland:** Keine Übermittlung außerhalb der EU; Hosts im
  Rechenzentrum von verdigado in Nürnberg. AV-Vertrag laut Vorstand geschlossen, angenommen
  27.11.2026 (8.6, F1).

**Ergebnis:** Der Grundbetrieb ist im Kern notwendig und verhältnismäßig. Nicht verhältnismäßig
sind heute vier Punkte, die Maßnahmen dazu stehen in Abschnitt 9: Anzeigename vor der
Einwilligung (V1), Widerruf ohne volle Folgen (V2, R9; mit dem Löschauftrag aus #661 nur noch bis zur Ausführung, höchstens sieben Tage), nachrechenbares Tagespseudonym der
Angemeldeten (V7), Container-Logs ohne Frist, Voraussetzung für den Livebetrieb (V16).

### 8.6 Offene Fakten

Diese Angaben standen am 13.11.2026 nicht im Repo. Die DSFA erfindet sie nicht; wer sie belegt,
trägt sie hier und an den genannten Stellen nach. Spalte „Stand 25.11.2026“: belegt aus der
Konfiguration des Betreibers (`Salt:…`, Stand 24.11.2026) oder aus Tickets dieses Repos.

| # | Offen | Warum es zählt | Stand 25.11.2026 | Stellen |
|---|---|---|---|---|
| F1 | **AV-Vertrag** mit verdigado: erfasst er Gut gesagt mit Zweck, Datenarten (auch Art. 9) und Betroffenen (Art. 28 Abs. 3)? Rolle von Hetzner? | Ohne Vertrag fehlt die Grundlage für die Verarbeitung bei verdigado, und die Aussage der Datenschutzerklärung stimmt nicht. | **angenommen (27.11.2026):** AV-Vertrag laut Vorstand geschlossen (Entscheidung des Maintainers); Vertrag, Datum und Unterzeichnung nicht im Repo belegt. **Belegt:** gutgesagt* im Rechenzentrum von verdigado in Nürnberg; Hetzner nur noch für die Altsysteme unter dem früheren Projektnamen (Abbau offen, #206). | „Für alle“, R4, #506 |
| F2 | **SMTP-Server** in Produktion: welcher, wer betreibt ihn? Ebenso der Mailversand des Anmeldedienstes. | Mails tragen E-Mail-Adresse und Anlass (Meldung, Entscheidung). | **belegt:** `mail.verdigado.net`, betrieben von verdigado, Port 465 mit TLS (`Salt:states/gutgesagt/files/docker-compose.yml`). **offen:** Mailversand des Anmeldedienstes (Einstellung des Realms). | „Für alle“ |
| F3 | **Sicherungen**: Verschlüsselung, Ablage außerhalb des Hosts, Zugriff. | Sicherungen halten alles bis zu 28 Tage, auch Gelöschtes. | **belegt:** Ablage auf dem Host und als Kopie beim Betreiber im selben Rechenzentrum, innerhalb der Frist der Datenschutzerklärung (`Salt:states/gutgesagt/init.sls`, `Salt:states/backup/files/config.yml.j2`). **Verschlüsselung der Kopie:** nicht belegt, bewusst akzeptiert (V17). | V17, R4 |
| F4 | **Rollen und Zugriff**: wer Admin ist, wer an Host, Datenbank, Konfiguration und die Datei der Beta-Zugänge kommt, wie Zugänge vergeben und entzogen werden. | Admins sehen Kennungen, Meldungen mit Name und E-Mail-Adresse, Muster-Hinweise. | **belegt:** Admins in Produktion ein kleiner Kreis, nur über die Liste, die Realm-Vorlage setzt keinen Claim; Host nur für das Betriebsteam von verdigado und eine kleine Gruppe für gutgesagt*, Anmeldung nur mit Schlüssel; Datenbank und Konfiguration nur über `root`; Datei der Beta-Zugänge entfernt. **offen:** Admin-Claim im laufenden Realm, Mitglieder der Passbolt-Gruppe, Ablauf für Vergabe und Entzug. | „Für alle“, R4, V19 |
| F5 | **Schlüssel des Tagespseudonyms** der Angemeldeten (`SEMANTIC_SEARCH_ACTOR_HASH_SECRET`): in Produktion gesetzt? | Davon hängt ab, ob das Pseudonym am laufenden Tag nachrechenbar ist. | **belegt: ja** (`Salt:states/gutgesagt/files/docker-compose.yml`, aus Passbolt). Folge: V7 und R2 gelten wie beschrieben; Abhilfe ist Abschnitt 9, Punkt 3. | V7, R2 |
| F6 | **Frist der Protokolle** am Host: 14 Tage ausgerollt, Altbestand gelöscht? | Speicherbegrenzung, Altbestand mit Suchtexten. | **Container-Logs:** Frist 14 Tage Voraussetzung für den Livebetrieb (Salt#5653); kein Altbestand, kein Suchtext (Zählung des Betreibers 25.11.). **Vorgelagerter Webserver:** 14 Tage, 14 Dateien, nur `root`. | V16, R5 |

### 8.7 Frühere Schalter: Bedingungen, die weiter gelten, und neu zu bewertende Risiken

Entwurf vom 16.12.2026 (#1048), nicht juristisch geprüft. Seit der Schalter-Diät (14.12.2026,
die letzten vier Zeilen seit der zweiten am 19.12.2026, `ss/services/schalter_service.py`, `BASIS`) lassen sich die Funktionen unten nicht mehr
ausschalten. Die Bedingungen standen bis dahin als Hinweis zum Einschalten am Schalter
(`einschalt_hinweis`, Git-Historie derselben Datei). Sie gelten weiter; wer eine Funktion ändert,
prüft sie hier.

| Funktion | Bedingung, die weiter gilt |
|---|---|
| Teams (V23, V29) | Summe des Teams erst ab 5 Mitgliedern mit Einwilligung; geänderte Wortlaute des Team-Stands vorher zu Jura; Quest-Punkte nur mit Wortlaut `spielgefuehl-2026-11-28`, `-12-09`, `-12-18` oder `-12-23` |
| Team am Namen (V23) | eigene Einwilligung `team-oeffentlich-2026-12-09`, nur für Angemeldete; der Rat der Datenschutzbeauftragten geht mit dieser DSFA mit (Frage 8) |
| Spielgefühl und Rangliste (V28) | Rangliste erst ab 10 Mitspielenden; darunter nur die eigenen Punkte und die Zahl der Mitspielenden, erst ab 5 und ohne Namen (bis 22.12.2026 ab 6) |
| Muster-Hinweise aus Zustimmungen (V30) | nur Konten mit einem Wortlaut, der die Zustimmungen nennt (`STIMMEN_WORTLAUTE`: `spielgefuehl-2026-11-27`, `-11-28`, `-12-09`, `-12-18`, `-12-23`; der frühere Hinweis nannte nur die beiden letzten, zu klären); die DSE nennt die Zustimmungen |
| Wirkungs-Echo und Danke (V31) | die DSE nennt beide Summen; Danke ohne Konto nur als Variante B: Beitrag nur im Body an `/api/v1/ereignis`, Drosselung nur im Arbeitsspeicher und ohne Beitrag |
| Merkliste | nur die Person sieht sie, nur mit Art.-9-Einwilligung, beim Widerruf gelöscht; die nächste Fassung des Wortlauts nennt „was ich mir merke“ |
| Seitenaufrufe | nur Aufrufe je Seite und Tag am Server, ohne Besuchermerkmal |
| Ankünfte je Kampagnenwort, Begrüßung | neue Wörter vorher zu Jura; nur Motiv, Stadtteil, Ort-Typ oder Welle, nie Namen oder einzelne Menschen; die Begrüßung speichert nichts |
| Sortierrunde | DSE-Satz steht; keine Punkte dafür, bevor der Wortlaut des Spielgefühls sie nennt (`THEMEN_WORTLAUTE`: `spielgefuehl-2026-12-23`) |
| Themenwahl je Konto (`themen_gemeinsam`) | Risiko: Rückschluss auf Interessen oder Haltung; Gruppendruck und Absprachen. Maßnahmen: blind wählen, nur die erste Wahl gibt Punkte, Wochendeckel, keine Namen, keine Auswertung je Person, 400 Tage, Löschung bei Widerruf. Der Art.-9-Wortlaut nennt Themenwahlen nicht: Das Speichern trägt Art. 6 Abs. 1 lit. b, die Art.-9-Sperre ist Vorsicht; „Themenwahlen“ kommen in die nächste Wortlautfassung. Restrisiko gering (Jura 23.12.2026, KI-Entwurf; Durchsicht und Zweitreview erledigt) |
| Satz-Feed (V33) | Wartezeit vor dem Erscheinen bleibt; „Melden“ ist bedient, Reaktion binnen weniger Tage; tägliche Durchsicht empfohlen, keine Pflicht |
| Häppchen | Eintrag im Browser (`gutgesagt-haeppchen`) unter festem Schlüssel, ohne Kennung |
| Verbindungen auf der Detailseite | „aus dem Fangkorb“ nur als Ja/Nein; mehr (Text des Einwurfs, Zeitpunkt, Kette) vorher zu Jura; „gesucht“ erst ab 3, ab 10 gerundet, wahr beschriftet und in der DSE genannt |
| Anregungen, Stufe 1 | „Gepostet von“ nur bei öffentlichen Konten von Organisationen, Mandatsträger:innen und Creators oder bei offen politischem Post, sonst leer; Melden auch mit dem Grund „Original ist rechtswidrig“ (Startseite: Ergänzung im Nachtrag); Danke nur angemeldet und mit Art.-9-Einwilligung, an die einstellende Person; eigene Worte, keine Kinder; Plattform nur als Wort; Link aufs Original, kein Targeting, kein Entgelt (TTPA); Einbetten oder Zählen (Stufe 2 und 3) eigene Prüfung |
| Probiermodus (V35) | die DSE-Absätze stehen; nichts geht an den Server |
| Einfache Startseite samt Fangkorb-Stapel (seit 19.12.2026) | kein Speicher für den Stand; im Browser nur `gutgesagt-richtung` nach Antippen einer Perle (§ 25 Abs. 2 Nr. 2 TDDDG, Jura 17.12.2026); die Perlen bleiben immer, ohne „×“ (Maintainer 19.12.2026, #1155), der frühere Ausblende-Vermerk `gutgesagt-weg-ausgeblendet` entfällt; der CC0-Hinweis steht direkt über „Satz speichern“ |
| Punkteflug und Level (seit 19.12.2026) | Level nicht gespeichert, kann sinken, nur für die Person selbst, nicht in Rangliste oder Teams (Jura 10.12.2026); eingeführt mit Ankündigung |
| Ton im Gegenlesen (seit 19.12.2026) | liest nur Titel und Text, speichert nichts; ändert die Güte bestehender Beiträge sofort, vorher die Vorher/Nachher-Verteilung aus dem PR zu #897 ansehen |
| Häppchen-Punkte samt Wochen-Serie (V28, seit 19.12.2026) | nur ab „Nur für mich“, Tipp nie gespeichert, 400 Tage; Wochen-Serie nur für die Person selbst, ohne Erinnerung (Bedingung DSFA-Versand entfallen, Entscheidung Maintainer 19.12.2026) |

**Neu zu bewerten**, weil die bisherige Einstufung den ausgeschalteten Schalter voraussetzt oder
als Maßnahme nennt: Risiko 1 und Risiko 3 (Abschnitt 3, R7), R10 (V23, samt Anzeige am Namen und
Prüfung am gebauten Stand), R11 (V33), V28 bis V31 (Nachtrag, Rahmen „Standard aus“), V35.
Wer neu bewertet, trägt Ergebnis und Datum in 8.3, 8.4 und im Nachtrag ein.

## 9. Offene Entscheidungen für den Maintainer

1. **Umfang:** diese DSFA für die ganze Plattform führen (Abschnitt 1 bis 9), statt den Grundbetrieb
   begründet herauszunehmen? Empfehlung: ja.
2. **Lücke vor der Einwilligung** (Abschnitt 4): Anzeigename erst nach der Einwilligung speichern
   (Weg 2)? Empfehlung: ja, als eigenes Ticket. **Stand 25.11.2026: offen.** Der Anzeigename wird
   weiter mit jeder angemeldeten Anfrage abgelegt, ohne Prüfung der Einwilligung
   (`ss/services/anzeigename_service.py`); PR #731 (`v0.9.11`) bündelt Nutzungsbedingungen und
   Einwilligung auf einer Seite, ändert aber nicht, dass Konto und Anzeigename vorher entstehen.
3. **Tagespseudonym der Angemeldeten** (V7): Schlüssel nur im Speicher wie bei Besuchern? Preis:
   Nach einem Neustart zählt eine Person am selben Tag doppelt. Empfehlung: ja. Seit dem Verdichten
   am Tagesende (Umstellung zu #495) betrifft es nur noch den laufenden Tag. **Stand 25.11.2026:
   offen.** Der Code nimmt weiter den Schlüssel aus der Konfiguration
   (`ss/services/search_tracking_service.py`), und er ist in Produktion gesetzt (F5).
4. **Frist für Protokolle** (V16, `LK` „Protokolle“, #485, #336): Frist 14 Tage für die
   Container-Logs ist Voraussetzung für den Livebetrieb (Salt#5653), Betrieb
   am Host, nicht Code. Altbestand auf den Hosts gutgesagt*: keiner (Zählung des Betreibers,
   25.11.2026, F6). Suchtexte im vorgelagerten Webserver bei direktem Aufruf der Ergebnisseite:
   bewusst akzeptiert (V16).
5. **Formales:** Wer übernimmt die DSFA (Vorstand mit Datenschutzbeauftragter, Art. 35 Abs. 2)?
   **Stand 27.11.2026:** der Vorstand; Go angenommen (Entscheidung des Maintainers), der Rat
   der Datenschutzbeauftragten wird nicht abgewartet (Abschnitt 7). Das Verzeichnis der Verarbeitungstätigkeiten steht als Entwurf in
   `docs/VERARBEITUNGSVERZEICHNIS.md`; führen muss es der Verein (Art. 30 Abs. 1).
6. **Fragen an die Datenschutzbeauftragte:** Lücke aus Abschnitt 4, Meldungen ohne Einwilligung
   (V12) und Altersgrenze (WP 248 Kriterium 7) zu `docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md` hinzufügen
   (vorbereitet als Abschnitt 6, Frage 5)? Empfehlung: ja, gebündelt mit Frage 1 dort.
7. **Widerruf der Art.-9-Einwilligung** (V2, R9): Stimmen löschen ist gebaut (R9a, #658), R9b
   als Löschauftrag (#661): Der Widerruf legt ihn an, ein Admin führt binnen sieben Tagen den
   Löschablauf aus; der Widerrufstext der Datenschutzerklärung und der Wortlaut `2026-11-13` sind
   angepasst. Nicht gebaut ist der vollautomatische Ablauf; mit ihm wäre R9 gering.
   Empfehlung: eigenes Ticket. **Stand 25.11.2026: offen.** Der Löschauftrag wird weiter von
   einem Admin ausgeführt (`ss/services/loeschauftrag_service.py`, `ausfuehren`); der tägliche
   Lauf räumt nur erledigte Aufträge nach einem Jahr ab (`ss/services/loeschfristen_service.py`).
   Die Frist von sieben Tagen hängt am kleinen Kreis der Admins (F4); Vertretung: offen.
8. **Offene Fakten** (8.6): F2 bis F6 belegen, bevor Art.-9-Daten echter Personen verarbeitet
   werden; F1 gilt als angenommen (AV-Vertrag laut Vorstand geschlossen, 27.11.2026). **Stand 25.11.2026:** F2, F3 (Verschlüsselung der Kopie
   bewusst akzeptiert) und F5 belegt; F4 teilweise; F6 belegt bis auf die Frist der
   Container-Logs (Voraussetzung für den Livebetrieb). **Stand 27.11.2026:** F1 angenommen,
   AV-Vertrag laut Vorstand geschlossen (8.6).
