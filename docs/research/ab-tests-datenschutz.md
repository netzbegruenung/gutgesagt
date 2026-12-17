# A/B-Tests und gestaffeltes Ausrollen: was Datenschutzerklärung und Recht erlauben

> **Recherche, keine Rechtsberatung, nicht juristisch geprüft.** Stand 18.12.2026, Code `main`
> @ `5d4fe91e6`. Befunde stehen mit Quelle; was eine Einschätzung ist, steht als **Einschätzung**,
> was Jura oder die Datenschutzbeauftragte klären muss, als **offen**. Ticket #1098, Karte #1096,
> Gegenstück zur Technik: #1097 (Anteils-Schalter).

## Frage

Darf Gut gesagt Nutzende zufällig einer Gruppe zuordnen (je Konto oder je Gerät, auch ohne
Anmeldung) und den Vergleich messen, ohne neue Einwilligung? Was müsste in Datenschutzerklärung
(DSE) und Verarbeitungsverzeichnis (VVT), welche Messung bleibt anonym genug, und gilt § 25 TDDDG
für eine Gruppen-Kennung im Browser-Speicher?

## Kurzantwort

| Variante | § 25 TDDDG | DSGVO | Neue Einwilligung? |
|---|---|---|---|
| **A. Gestaffeltes Ausrollen je Konto**, Gruppe am Server aus der Kennung berechnet, nichts gespeichert, keine Messung je Person | berührt nicht, solange nichts Neues im Browser liegt (Einschätzung, s. 2.2) | Art. 6 Abs. 1 lit. f für die flüchtige Zuordnung | **Nein**; DSE-Satz und VVT-Ergänzung |
| **B. Vergleich nur über Zähler je Variante**, ohne Kennung, ohne Prüfwert über Tage, am Server gezählt | wie A | Ergebnis anonym; Zuordnung lit. f | **Nein**; DSE-Satz, VVT, Mindestzahlen |
| **C. Vergleich je Konto über Zeit** (etwa „kommt wieder“), aus Zeilen mit Kennung | wie A | Art.-9-Nähe; heutige Einwilligungen tragen das nicht ohne Weiteres; Muster „Kommen Leute wieder?“: Art. 9 Abs. 2 lit. j i. V. m. § 27 BDSG mit Widerspruch | **Nein, aber** DSE-Hinweis mit Widerspruchsrecht **vor** dem Start, DSFA-Nachtrag, Jura-Prüfung (**offen**) |
| **D. Ohne Anmeldung, stabil je Gerät** über eine Gruppen-Kennung in localStorage, sessionStorage oder Cookie | **greift** (§ 25 Abs. 1); Ausnahme Abs. 2 Nr. 2 trägt nach DSK-Linie nicht | lit. f wäre denkbar, scheitert aber vorher an § 25 | **Ja** (Einwilligung nach § 25 Abs. 1), also praktisch: nicht so bauen |
| **E. Ohne Anmeldung, Zufall je Aufruf**, Variante vom Server je Anfrage gewählt und am Server gezählt, nichts im Browser abgelegt | nach Jura-Linie zu T15 nicht berührt; Restfrage zum Rücksenden der Variante **offen** (s. 2.3) | anonyme Zähler; lit. f | **Nein**; DSE-Satz |

Empfehlung (Einschätzung): A für das Ausrollen, B als Standard für den Vergleich, E für Besuche
ohne Anmeldung. C nur, wenn ein Bauthema die Frage „kommen Leute wieder“ wirklich braucht, und
dann nach dem Muster der Häppchen-Auswertung mit Jura. D nicht bauen.

## 1. Was die heutigen Rechtstexte schon sagen

- **Keine Analysedienste Dritter, Messung in der eigenen Anwendung.** DSE: „wir setzen keine
  Analysedienste Dritter ein“; „Messung der Nutzung … findet in unserer eigenen Anwendung statt
  und verlässt unsere Server nicht“, ausdrücklich „nicht anonym, sondern pseudonym“
  (`mvp/frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.html`, Abschnitte
  „Empfänger“ und „Messung der Nutzung“). Ein internes A/B-Verfahren widerspricht dem nicht.
  Das Wort „Tracking“ kommt in der DSE nicht vor; ein ausdrückliches Versprechen „kein Tracking“
  gibt es dort also nicht (geprüft per Volltextsuche im HTML). Die Linie der DSE ist trotzdem
  klar: im Browser nur, was die Person selbst auslöst (alle localStorage-Einträge stehen auf
  § 25 Abs. 2 Nr. 2 TDDDG „für diese von dir gewählte Funktion“, DSE „Speicherung auf deinem
  Gerät“; `docs/LOESCHKONZEPT.md`, Zeilen zu `gutgesagt-richtung`, `gutgesagt-weg-ausgeblendet`).
- **Zählen am Server ohne Browser-Speicher ist schon geprüftes Muster.** Seitenaufrufe je Seite
  und Tag: „§ 25 TDDDG greift nicht: nichts im Endgerät, keine Besucher. Gezählt wird am Server
  aus Abrufen, die die App ohnehin macht“ (`docs/VERARBEITUNGSVERZEICHNIS.md` T15, Jura
  09.12.2026). Genau so lässt sich „Variante gezeigt“ zählen.
- **Nutzungsereignisse tragen schon eine Fassung.** `usage_events` speichert „Beitrag, Art,
  Zeitpunkt, Geräteklasse, Fassung“ ohne Kennung, gestützt auf lit. f (`docs/DSFA.md` V9; VVT
  T6). Eine Variante ist dieselbe Art Merkmal wie die Fassung; das ist das naheliegende Vorbild
  für B (Einschätzung).
- **Nutzung kann auf politische Meinung schließen lassen.** „Mitwirkung bei Gut gesagt kann auf
  eine politische Meinung schließen lassen (Art. 9 DSGVO)“ (`docs/ART9_EINWILLIGUNG.md`, Satz 1);
  das VVT führt Art.-9-Daten als „nicht nur gelegentlich“ (VVT, „Warum ein Verzeichnis“). Für den
  Grundsatz, dass schon mittelbare Rückschlüsse genügen: EuGH, Urteil vom 4.7.2023, C-252/21
  (Meta/Bundeskartellamt), Rn. 68–73 (Randnummern am Original prüfen; der Volltext war hier nicht
  abrufbar).
- **Vorbild für Auswertungen je Konto.** Die Admin-Auswertung „Kommen Leute wieder?“ zählt aus
  Zeilen mit Kennung nur Summen, „Werte unter 5 ohne Zahl“, fester Zeitraum von sechs Wochen,
  Rechtsgrundlage „Art. 9 Abs. 2 lit. j DSGVO i. V. m. § 27 BDSG“, Widerspruch nach Art. 21
  Abs. 6, Vermerk in `auswertung_widerspruch`; Jura 13.12.2026: „die Spielgefühl-Einwilligung
  trägt die Auswertung nicht; Hinweis mit Widerspruchsrecht … in der DSE vor dem Ausrollen“
  (`docs/DSFA_NACHTRAG_SPIELGEFUEHL.md`, V28; DSE „Punkte“).
- **Mindestzahlen im Repo:** Admin-Summen ab 5 (Häppchen-Auswertung), Teams ab 5, quasi-live ab
  10 Beitragenden je Block und 20 Mitgliedern, „Widerspruchs-Wochen“ erst nach drei Wochen mit
  je mindestens 25 Personen (DSFA-Nachtrag V28, V29; DSE „Rückmeldung ‚Ja, gepostet‘“).
- **Protokolle.** Der vorgelagerte Webserver hält „die vollständige IP-Adresse, den Zeitpunkt,
  die aufgerufene Adresse“ 14 Tage; Zugriffe und Protokolle der Anwendung haben „keine
  Löschfrist“ (DSE „Protokolldateien“; DSFA 8.6 F6 offen). Was in der URL steht, landet also mit
  IP-Adresse im Protokoll.
- **Pflege-Regel:** „Wer eine Verarbeitung neu baut oder ändert, zieht im selben PR die DSFA
  (Abschnitt 8.2) und dieses Verzeichnis mit“ (VVT, „Pflege“).
- ADR 0003 regelt KI-Texte; für A/B gilt aus ihr nur der allgemeine Grundsatz, dass eine neue
  Verarbeitung vorher in die DSE gehört („Consequences“).

## 2. § 25 TDDDG und eine Gruppen-Kennung im Browser

### 2.1 Was die Norm und die Leitlinien sagen

- **§ 25 Abs. 1 TDDDG:** Speichern von Informationen in der Endeinrichtung und Zugriff auf dort
  gespeicherte Informationen nur mit Einwilligung. **Abs. 2 Nr. 2:** keine Einwilligung, wenn
  „unbedingt erforderlich“, damit der Anbieter einen „vom Nutzer ausdrücklich gewünschten
  digitalen Dienst“ bereitstellen kann
  ([gesetze-im-internet.de, § 25 TDDDG](https://www.gesetze-im-internet.de/ttdsg/__25.html)).
- **Kein Personenbezug nötig:** DSK, OH Digitale Dienste, Version 1.2, Nov. 2024, Rn. 26;
  EDSA-Leitlinien 2/2023 zu Art. 5 Abs. 3 ePrivacy-RL, Version 2.0 (16.10.2024), Rn. 9–12 mit
  EuGH Planet49 („regardless of whether or not it is personal data“). Auch ein nicht
  eindeutiger Wert wie „B“ ist also „Information“.
- **Web Storage zählt:** „Eine Speicherung … erfolgt im Webseitenkontext darüber hinaus z. B. auch
  durch Web-Storage-Objekte (Local- und Session-Storage-Objekte)“ (DSK OH Rn. 21). EDSA Rn. 36:
  Speichern durch Anweisung an die Software im Gerät gilt als vom Anbieter veranlasst.
- **A/B-Tests ausdrücklich genannt:** „zusätzliche allgemeine Funktionen …, wie beispielsweise
  die Messung und/oder Analyse von Besucherzahlen oder A/B-Tests. Diese sind nicht per se dem
  Basisdienst zuzurechnen. … Hier kommt es für die Bewertung darauf an, ob die konkreten … Zwecke
  der Funktionen nutzerorientiert erfolgen“ (DSK OH Rn. 77).
- **Strenger Maßstab:** „unbedingt erforderlich“ heißt technisch erforderlich für den gewünschten
  Dienst; wirtschaftliche Erforderlichkeit genügt nicht (DSK OH Rn. 78). Auch nicht
  identifizierende Werte („language: de“) brauchen die Ausnahme; sie sind nur der mildere Fall
  (Rn. 81). Ein Mehrzweck-Eintrag ist nur frei, wenn jeder Zweck die Ausnahme erfüllt (Rn. 86).
- **Reichweitenmessung:** keine Pauschalaussage der DSK; reine Zählung je Abruf, Logfiles ohne
  Personenbezug oder ein einfaches Zählpixel des eigenen Dienstes als Beispiel des Harmlosen;
  maßgeblich ist der konkrete Zweck (Rn. 87–90).
  ([DSK OH Digitale Dienste, PDF](https://datenschutzkonferenz-online.de/media/oh/OH_Digitale_Dienste.pdf);
  [EDSA-Leitlinien 2/2023](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-22023-technical-scope-art-53-eprivacy-directive_en))

### 2.2 Anwendung auf Gut gesagt

- **Gruppen-Kennung in localStorage, sessionStorage oder Cookie (Variante D):** Speichern im
  Sinne von § 25 Abs. 1 (DSK Rn. 21). Die Person hat den Test nicht „ausdrücklich gewünscht“ und
  nimmt ihn nicht wahr (Rn. 77); der Test dient der Weiterentwicklung, nicht der technischen
  Bereitstellung des gewünschten Dienstes (Rn. 78). **Einschätzung:** Abs. 2 Nr. 2 trägt nicht,
  also bräuchte es eine Einwilligung nach § 25 Abs. 1. Das Argument „nutzerorientiert“ (Rn. 77)
  bleibt eine kleine, ungeprüfte Tür; darauf zu bauen wäre gegen die strenge Linie in Rn. 78.
  Das gilt auch, wenn der Eintrag nur „A“ oder „B“ enthält.
- **Je Konto, am Server aus der Kennung berechnet (A, B, C):** Neu im Browser liegt nichts. Das
  Anmelde-Cookie wird ohnehin für die Anmeldung gelesen; die Gruppe entsteht danach am Server aus
  der Kennung. **Einschätzung:** Das ist kein zusätzlicher Zugriff auf das Endgerät, sondern
  Verarbeitung am Server nach DSGVO. Gegenargument (**offen**): DSK Rn. 86 zum Mehrzweck-Cookie,
  falls man die Gruppenbildung als zweiten Zweck des Anmelde-Cookies liest.
- **Ohne Anmeldung, Zufall je Aufruf (E):** Der Server wählt die Variante je Anfrage und zählt
  „gezeigt“ selbst, wie bei T15. Im Browser wird nichts abgelegt; die Variante gilt nur für die
  geladene Seite. Preis: Wer neu lädt, sieht unter Umständen die andere Variante.
- **Ohne Anmeldung über die IP-Adresse:** technisch möglich wie beim Tagespseudonym, aber genau
  diese Frage liegt schon unbeantwortet bei der Datenschutzbeauftragten
  (`docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md`, Frage 2; EDSA Rn. 43 zu Header-Daten). Zudem teilen sich
  im Mobilfunk viele Menschen eine Adresse. Nicht empfohlen.

### 2.3 Offene Grenzfälle

- **Arbeitsspeicher:** EDSA Rn. 38 zählt auch RAM als Speichermedium; EDSA Rn. 44 sagt zugleich,
  Verarbeitung nur im Browser sei kein „Zugriff“, solange die Information das Gerät nicht
  verlässt. Hält die App eine Variante nur im Speicher des Tabs und schickt sie mit einem
  Ereignis zurück, ist unklar, ob das ein Zugriff ist (**offen**). Sauberer: Der Server erkennt
  die Variante an dem, was ohnehin angefragt wird (etwa am Endpunkt der neuen Funktion), statt
  sie vom Browser zurückzubekommen.
- **Digital Omnibus:** Der Kommissionsvorschlag (Nov. 2025) sieht einen neuen Art. 88a DSGVO vor,
  der aggregierte Reichweitenmessung des Anbieters für eigene Zwecke ohne Einwilligung erlauben
  würde. Laut Sekundärquellen hat der Rat am 21.10.2026 seine Position festgelegt, das Parlament
  voraussichtlich erst 2027 (nicht am Original geprüft,
  [Osborne Clarke](https://www.osborneclarke.com/de/insights/digital-omnibus-rat-legt-verhandlungsmandat-fest)).
  **Kein geltendes Recht**, nicht darauf bauen.

## 3. DSGVO: Zuordnung und Vergleich

- **Zuordnung je Konto ist Verarbeitung personenbezogener Daten** (Kennung → Gruppe), auch wenn
  nichts gespeichert wird. Rechtsgrundlage **Einschätzung:** Art. 6 Abs. 1 lit. f, Interesse:
  Weiterentwicklung und sicheres Ausrollen; geringe Eingriffstiefe, wenn nichts gespeichert wird
  und die Gruppe aus einem Experiment-Salz neu berechnet wird. DSE muss das Interesse nennen
  (Art. 13 Abs. 1 lit. c, d) und auf das Widerspruchsrecht hinweisen (Art. 21 Abs. 1, 4).
- **Aggregierte Zähler je Variante (B)** ohne Kennung und ohne Prüfwert über den Tag hinaus
  sind anonym, wenn eine Person nach allgemeinem Ermessen nicht mehr bestimmbar ist
  (ErwG 26). Dann gilt die DSGVO für das Ergebnis nicht mehr; für die Zuordnung davor schon.
- **Vergleich je Konto über Zeit (C)** nutzt Zeilen mit Kennung (etwa `haeppchen_geuebt`,
  Beiträge, Stimmen) für einen neuen Zweck: Zweckänderung nach Art. 6 Abs. 4, Information
  **vor** der Weiterverarbeitung (Art. 13 Abs. 3). Wegen der Art.-9-Nähe reicht lit. f allein
  nach der Linie des Repos nicht; Vorbild ist Art. 9 Abs. 2 lit. j i. V. m. § 27 BDSG:
  erforderlich für statistische Zwecke, Interessen „erheblich“ überwiegend, Schutzmaßnahmen nach
  § 22 Abs. 2 BDSG, anonymisieren, sobald der Zweck es erlaubt (§ 27 Abs. 1, 3 BDSG,
  [gesetze-im-internet.de](https://www.gesetze-im-internet.de/bdsg_2018/__27.html)). Statistische
  Zwecke setzen voraus, dass die Ergebnisse „aggregierte Daten sind“ und „nicht für Maßnahmen
  oder Entscheidungen gegenüber einzelnen natürlichen Personen verwendet werden“ (ErwG 162);
  Art. 89 Abs. 1 verlangt Datenminimierung und, wo möglich, Pseudonymisierung. Widerspruch nach
  Art. 21 Abs. 6. Ob ein Produkt-Vergleich als „statistischer Zweck“ durchgeht, hat Jura für die
  Häppchen-Auswertung bejaht; für A/B allgemein ist es **offen**.
- **Bestehende Einwilligungen tragen C nicht ohne Weiteres:** Jura 13.12.2026 zur
  Spielgefühl-Einwilligung (s. 1). Der Art.-9-Wortlaut nennt keine Auswertung zu
  Produktvergleichen (`docs/ART9_EINWILLIGUNG.md`; **offen**, ob eine Ergänzung des Wortlauts
  der bessere Weg wäre; das hieße Neu-Einwilligung aller).
- **Was nie getestet werden sollte, ohne Jura:** Einwilligungsdialoge, Widerruf, Datenschutz-
  Einstellungen und Texte der DSE selbst. Art. 7 verlangt eine freie, informierte Einwilligung
  und einen Widerruf so einfach wie die Erteilung (Art. 7 Abs. 3); das Repo hält „‚Aus‘ in
  derselben Gruppe, gleiche Schrittzahl wie die Erteilung“ fest (DSFA-Nachtrag V28). Eine
  Variante, die eine Einwilligung wahrscheinlicher macht, wäre angreifbar (Einschätzung).
- **Gestaffeltes Ausrollen und DSE-Absätze hinter Schaltern:** Die DSE blendet heute Absätze je
  nach Schalter ein (`*ngIf` in `datenschutz.component.html`). Bei einem Anteils-Schalter muss
  der Absatz für **alle** sichtbar sein, sobald der Anteil über 0 % liegt, nicht nur für die
  Gruppe, die die Funktion sieht: Die DSE informiert alle möglichen Betroffenen (Art. 13).
  (Einschätzung, folgt aus der Logik der heutigen Schalter-Absätze.)

## 4. Was in DSE und VVT müsste

### 4.1 DSE (Entwurf, nicht von Jura geprüft)

Ein Absatz unter „Messung der Nutzung“, sinngemäß:

> Neue Funktionen schalten wir schrittweise frei. Bist du angemeldet, entscheidet ein Zufallswert,
> den wir aus deiner Kennung berechnen, ob du eine neue Funktion schon siehst; gespeichert wird
> dafür nichts, auch nicht in deinem Browser. Ohne Anmeldung wählen wir bei jedem Aufruf neu.
> Um zwei Fassungen zu vergleichen, zählen wir je Fassung und Tag nur, wie oft sie gezeigt und
> genutzt wurde, ohne Kennung und ohne Bezug zu dir. Zahlen unter [5] zeigen wir nicht. Zweck:
> Funktionen sicher ausrollen und prüfen, ob sie helfen. Rechtsgrundlage: Art. 6 Abs. 1 lit. f
> DSGVO; unser berechtigtes Interesse ist, Gut gesagt zu verbessern, ohne alle auf einmal einer
> ungeprüften Änderung auszusetzen. Du kannst widersprechen; dann zeigen wir dir immer die
> bisherige Fassung. Dauer: die Zahlen [zwölf Monate].

Für Variante C zusätzlich: welche Zeilen ausgewertet werden, Art. 9 Abs. 2 lit. j i. V. m. § 27
BDSG, Widerspruchsrecht nach Art. 21 Abs. 6 und wie (etwa per E-Mail), getrennt hervorgehoben
(Art. 21 Abs. 4).

**Offen:** Wie ein Widerspruch ohne Speichern einer Kennung umgesetzt wird. Vorbild ist der
Widerspruchsvermerk der Häppchen-Auswertung (Kennung und Tag bis zur Kontolöschung, Art. 6
Abs. 1 lit. c i. V. m. Art. 21; DSE „Punkte“).

### 4.2 VVT (neue Tätigkeit, etwa T22 „Gestaffeltes Ausrollen und Vergleich von Fassungen“)

Nach dem Aufbau der übrigen Tätigkeiten (Art. 30 Abs. 1 lit. b–g):

- **Zweck:** Funktionen schrittweise freischalten; Fassungen vergleichen.
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f (A, B, E); für C Art. 9 Abs. 2 lit. j i. V. m. § 27
  BDSG. § 25 TDDDG nicht berührt, weil nichts im Endgerät abgelegt wird (Begründung wie T15).
- **Betroffene:** Angemeldete (Zuordnung je Konto); Besucher nur über Zufall je Aufruf.
- **Daten:** keine gespeicherte Zuordnung; je Experiment, Fassung und Tag Zähler „gezeigt“ und
  „genutzt“; das Experiment-Salz (kein Personenbezug); ggf. Widerspruchsvermerk.
- **Empfänger:** Admins, nur Summen.
- **Fristen:** im Löschkonzept (Zähler; Salz mit Ende des Experiments verwerfen, damit sich die
  Zuordnung nicht mehr nachrechnen lässt).
- **TOM:** s. 5.

Dazu nach der Pflege-Regel des VVT eine Zeile in DSFA 8.2 (oder Nachtrag) im selben PR, und ein
Eintrag im Löschkonzept.

## 5. Welche Messung anonym genug bleibt

Eine feste Mindestzahl schreibt weder die DSGVO noch die DSK vor; ErwG 26 stellt auf die
Mittel ab, die „nach allgemeinem Ermessen wahrscheinlich“ genutzt werden. Die Art.-29-Gruppe
beschreibt k-Anonymität als Technik mit bekannten Schwächen (Stellungnahme 05/2014 zu
Anonymisierungstechniken, WP 216; **am Original nicht geprüft**). Deshalb hier die Regeln, die das
Repo selbst schon anwendet, übertragen:

1. **Keine Kennung, kein Prüfwert über den Tag hinaus** an Zeilen mit Variante (wie V9).
2. **Mindestzahl je Zelle** (Experiment × Fassung × Kennzahl × Zeitraum): unter 5 ohne Zahl,
   wie die Häppchen-Auswertung. Für Aufschlüsselungen nach Team, Thema oder Gliederung höher
   oder gar nicht (Teams erst ab 5, live erst ab 10/20).
3. **Feste Zeiträume, keine Live-Ansicht**, damit sich kleine Zahlen nicht über Differenzen
   herausrechnen lassen (Vorbild: „fester Zeitraum von sechs Wochen“, DSFA-Nachtrag V28).
4. **Variante nie in der URL** (kein `?v=b`): sonst steht sie 14 Tage mit voller IP-Adresse im
   Protokoll des vorgelagerten Webservers (DSE „Protokolldateien“).
5. **Keine Zeile mit Kennung und Variante in Anwendungsprotokollen**; diese haben keine
   Löschfrist (DSFA 8.6 F6). Also die Zuordnung nicht loggen, auch nicht auf Debug-Stufe.
6. **Salz je Experiment, nach Ende verwerfen**: Dann lässt sich auch mit Datenbank und
   Konfiguration nicht mehr nachrechnen, wer in welcher Gruppe war (die Lehre aus V7/F5).
7. **Nur Admins, nur Summen, nichts öffentlich.**

Praktische Folge (kein Rechtsbefund): Bei den heutigen Zahlen sind Zellen unter 5 häufig; ein
statistisch belastbarer Vergleich braucht ohnehin deutlich größere Gruppen. Für viele Bauthemen
reicht deshalb A (gestaffelt ausrollen, Rückmeldungen lesen) statt eines echten Vergleichs.

## 6. Offene Punkte für Jura bzw. die Datenschutzbeauftragte

1. Trägt lit. f die Zuordnung je Konto (A, B), oder sieht Jura wegen der Art.-9-Nähe schon dort
   lit. j / § 27 BDSG?
2. Ist ein Produktvergleich (C) ein „statistischer Zweck“ im Sinne von Art. 89, ErwG 162 und
   § 27 BDSG, wie bei der Häppchen-Auswertung?
3. § 25 TDDDG: Ist eine Variante, die die App nur im Tab-Speicher hält und mit einem Ereignis
   zurückschickt, ein Zugriff (EDSA Rn. 38, 44)? Und gilt DSK Rn. 86 (Mehrzweck) für das
   Anmelde-Cookie, wenn der Server daraus auch die Gruppe ableitet?
4. Widerspruch gegen A/B ohne Speichern einer Kennung möglich, oder Vermerk wie bei der
   Häppchen-Auswertung?
5. Welche Mindestzahl je Zelle Jura für Admin-Summen festlegt (Repo-Standard 5).

## Quellen

- § 25 TDDDG: https://www.gesetze-im-internet.de/ttdsg/__25.html
- § 27 BDSG: https://www.gesetze-im-internet.de/bdsg_2018/__27.html
- DSGVO (Art. 6, 9, 13, 21, 89; ErwG 26, 162): https://eur-lex.europa.eu/eli/reg/2016/679/oj
- DSK, OH Digitale Dienste, Version 1.2, Nov. 2024, Rn. 21, 26, 76–90:
  https://datenschutzkonferenz-online.de/media/oh/OH_Digitale_Dienste.pdf
- EDSA, Leitlinien 2/2023 zum technischen Anwendungsbereich von Art. 5 Abs. 3 ePrivacy-RL,
  Version 2.0, 16.10.2024, Rn. 9–12, 36–39, 43–44:
  https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-22023-technical-scope-art-53-eprivacy-directive_en
- EuGH, C-252/21, Urteil vom 4.7.2023, ECLI:EU:C:2023:537 (Randnummern nicht am Original geprüft)
- Art.-29-Gruppe, WP 216 (Anonymisierung), 10.4.2014 (nicht am Original geprüft)
- Repo: DSE (`mvp/frontend/gutgesagt-frontend/src/app/datenschutz/datenschutz.component.html`),
  `docs/DSFA.md` (V7, V9, 8.1, 8.6), `docs/DSFA_NACHTRAG_SPIELGEFUEHL.md` (V28, V29),
  `docs/VERARBEITUNGSVERZEICHNIS.md` (T5, T6, T15, Pflege), `docs/ART9_EINWILLIGUNG.md`,
  `docs/LOESCHKONZEPT.md`, `docs/FRAGEN_DATENSCHUTZBEAUFTRAGTE.md` (Frage 2),
  `docs/adr/0003-keine-generierten-antworten.md`
