# Gut gesagt

Gut gesagt ist eine Webapp, die Nutzende dabei unterstützt, schnell gute Argumente und Framings zu finden und ihre eigene Argumentation zu verbessern. Neue Beiträge entstehen entlang einer Kette: Einwerfen, Destillieren, Ausformulieren.

## Die Kette

**Kette**:
Die drei Arbeitsschritte, über die aus einem Fundstück ein Beitrag wird: Einwerfen, Destillieren, Ausformulieren. Jeder Schritt kann von einer anderen Person erledigt werden. Destillieren ist eine Umwandlung, Ausformulieren ebenfalls, wenn dabei ein neuer Beitrag entsteht.
_Avoid_: Workflow, Ablauf, Dreischritt, Pipeline

**Einwurf**:
Ein roh abgelegtes Fundstück (ein Link, ein Hinweis oder beides), das später jemand zu einem Beitrag macht. Ein Einwurf ist Arbeit, kein Inhalt: Er wird nicht gesucht, nicht kopiert und nicht bewertet. In der Oberfläche heißt er überall „Fundstück“ (Wörterbuch 13.12.2026, Sebastian 17.12.2026); „Einwurf“ bleibt in Code, API, Glossar und den Rechtstexten.
_Avoid_: Rohinput, Raw Input, Rohling, Eintrag, Arbeitsauftrag

**Einwerfen**:
Einen Einwurf in den Fangkorb legen, ohne dabei schon über Typ, Titel oder Argument zu entscheiden.
_Avoid_: Einreichen, Ablegen, Erfassen

**Fangkorb**:
Der gemeinsame Vorrat aller Einwürfe, den alle angemeldeten Mitwirkenden sehen und bearbeiten dürfen. Er zeigt seine Einwürfe in zwei Arbeitslisten.
_Avoid_: Warteschlange, Queue, Rohliste, Arbeitsvorrat

**Arbeitsliste**:
Eine der beiden Ansichten im Fangkorb, benannt nach der Arbeit, die an ihren Einwürfen als Nächstes ansteht: „Destillieren“ mit den offenen, „Ausformulieren“ mit den destillierten. Ausformulierte Einwürfe stehen in keiner Arbeitsliste, sondern in „Meine Einwürfe“ und als Herkunft am Beitrag.
_Avoid_: Spalte, Stapel (das ist die Ansicht eins nach dem anderen), Aufgabenliste

**Stapel**:
Die Ansicht des Fangkorbs, die eine Karte nach der anderen zeigt statt der Arbeitslisten (Schalter `fangkorb_stapel`): eigene Einwürfe zuerst, dann fremde mit Satz, dann fremde offene, je Karte das Stufen-Bild (siehe dort; bis 17.12.2026 das Goldband und darunter „Mach eine Antwort draus“ mit der Schrittzeile „① Der Punkt in einem Satz → ② Antwort“) mit der nächsten Arbeit („Satz speichern“ oder „Antwort schreiben“), dazu „✕ Nicht für mich“ (legt die Karte für diese Runde weg; Verwerfen bleibt im Kartenmenü der Liste) und „Später“ (legt sie nach hinten, nach „Noch einmal von vorn“ kommt sie wieder); bis 17.12.2026 hießen die beiden „Passt nicht“ und „Überspringen“, die Wirkung ist gleich. Unter der Karte führen „Alle ansehen“ zur Liste und „Hier fehlt eine Antwort“ zu den Aussagen ohne Antwort. Nach drei erledigten Karten fragt er einmal „Genug für heute?“. Er zeigt keine Gesamtzahl und keine Punkte; dass noch mehr liegt, deuten bis zu fünf lose Blätter hinter der Karte an, nach rechts und unten versetzt (keins bei der letzten Karte, eins ab zwei Karten, zwei ab vier, drei ab sieben, vier ab elf, fünf ab einundzwanzig; Sebastian 16.12.2026 nach Aila: „ein Gefühl dafür, wie viele da liegen“). Die Arbeitslisten stehen unter „Alle ansehen“. Nach höchstens zwei fremden mit Satz in Folge kommt eine offene, solange es eine gibt (Maintainer 13.12.2026). Öffentlich heißt er nicht „Stapel“, sondern „Eins nach dem anderen“.
_Avoid_: Queue, Karteikarten, Swipe

**Goldband**:
Bis 17.12.2026 der Kopf einer Karte im Stapel (Fundgold V1): ein Nugget, „Mira hat etwas Gutes gefunden“, wie alt, rechts die Themen. Seit 17.12.2026 gibt es es im Stapel nicht mehr: Der Fund ist eine eigene Fund-Karte (siehe dort) im neutralen Formular und trägt Name, Zeit und Themen.
_Avoid_: Sandband (das ist das Band der Karten in der Liste), Fundgold (das ist der Farbton des Fundes, siehe Hervorhebung)

**Stufen-Bild**:
Wie eine Karte im Stapel zeigt, wie weit ihr Fund ist, als Form statt als Erklärsatz (Entwurf V3 „Form zum Ausfüllen“, Sebastian 17.12.2026): Jede Stufe hat eine Form, der **Fund** die Fund-Karte (siehe dort; bis 17.12.2026 ein Zettel), der **Satz** eine Sprechblase wie die Aussagen, die **Antwort** eine Karte mit Siegel. Das Feld hat die Form dessen, was entsteht: Ohne Satz liegt der Fund als Fund-Karte im Formular und das Satzfeld ist eine gestrichelte Blase; mit Satz steht er als volle Blase unter der kompakten Fund-Karte (Text auf zwei Zeilen gekürzt), daneben bzw. darunter eine gestrichelte Karte mit blassem Siegel und „Antwort schreiben“. **Gestrichelt** heißt „fehlt noch“, wie die leere Antwort-Blase an der Aussagekarte. Die Wörter sind überall kurz: „Fund · Satz · Antwort“. Dieselben Formen stehen klein in der Bildzeile der Richtung Mitschreiben (erledigt mit Haken, der aktuelle Schritt groß, offen gestrichelt; auf den Fundstücken folgt der aktuelle Schritt der obersten Karte im Stapel) und in der Liste „Alle ansehen“ im Kopf jeder Karte (links die Form, die da ist, daneben gestrichelt die, die fehlt). Bedeutung nie nur über Form oder Farbe: Für Screenreader sagt die Fund-Karte „Gold. Stufe 1 von 3: Fund. Als Nächstes: der Punkt in einem Satz.“, die Liste „Fund, Satz fehlt noch“, die Bildzeile „erledigt“, „jetzt“ oder „noch offen“; die Formen selbst sind stumm. Gold trägt nur der Fund (Fund-Karte); das Formular drumherum, Blase und Karte bleiben in ihren Farben. In der Liste trägt eine Karte auf Stufe Fund das Kopfband der Fund-Karte (Gold mit Glanz, Linie, rechts das Icon), in der Bildzeile ist der Fund eine Mini-Fund-Karte mit Band und kleinem Icon. Im Code `shared/stufen-bild/`.
_Avoid_: Schrittzeile (bis 17.12.2026), Fortschrittsbalken, Stufe eines Einwurfs (das sind Offen, Destilliert, Ausformuliert, Verworfen)

**Goldnugget**:
Ein Fund mit etwas Gutem, das zu einer Antwort werden soll (Art `gold`, Knopf „Gut“ beim Ablegen). Der Standard; jeder Fund vor der Fundstück-Feature ist einer. Nur ein Goldnugget kann nachträglich an eine bestehende Antwort gehängt werden; das heißt dann „Dazu passt ein Fundstück“, nie „Entstanden aus“, und lässt sich lösen (Schalter `fund_als_herkunft`, aus).

**Mist (Braunbrocken)**:
Ein Fund mit Mist, etwa einem Troll-Kommentar, auf den Gut gesagt eine Antwort finden soll (Art `braun`, Knopf „Mist“ beim Ablegen; Fundstück-Feature, Sebastian 17.12.2026). Das Wortspiel trägt nur das Wort, das 💩 bleibt freundlich. Braunbrocken sehen nur Angemeldete, und das Zitat bleibt in der Oberfläche verdeckt, bis man „Zeigen“ tippt (die API liefert es Angemeldeten); beim Ablegen bittet das Feld, keine Namen Dritter zu nennen. Sie stehen nie in Suche, Satz-Feed, Teilen-Vorschau, auf der Startseite oder in öffentlichen Zahlen. Die Art lässt sich später ändern (Einwerfer oder Admin). Am Braunbrocken wählt man einen Braunbrocken-Weg (siehe dort). In der Oberfläche heißen Art und Knopf „Mist“ (Entscheidung Maintainer 19.12.2026: „A ⭐ Gold / Mist“, überall, auch Karte und Kopfband); „Braunbrocken“ bleibt Name im Glossar, im Code (`braun`) und in den Rechtstexten. Eine Unterart (etwa für Rechtsextremes, „brauner Scheiß“) ist als Idee vermerkt, nicht gebaut. Die Wahl Gold oder Mist erscheint beim Ablegen, sobald ein Link oder eine Notiz da ist (Sebastian 19.12.2026: „Link einfügen, dann Wahl sofort“); ein automatischer Vorschlag („Mistometer“) ist Idee, nicht gebaut.
_Avoid_: Troll-Fund, Hassfund

**Braunbrocken-Weg**:
Was man mit einem Braunbrocken tut, einer von fünf: **Übertönen** (drei passende Antworten aus Gut gesagt zum Kopieren, gefunden über die Suche mit dem Text des Funds, ohne Spuren in Suchstatistik und Vormoderation; Tipp „Eigener Kommentar, nicht an die Person. Gute liken.“), **Antworten** (öffnet das normale Formular für einen Kommentar, die Themen des Braunbrockens vorausgewählt; die Person schreibt die Aussage in eigenen Worten, das Feld ist leer mit dem Hinweis „in deinen Worten“, das Zitat wird nie übernommen; Aussage und Antwort entstehen in einem Schritt wie jeder Beitrag, mit Gegenlesen und ohne Wartezeit; gibt es eine ähnliche Aussage, hängt die Antwort dort; Sebastian 18.12.2026), **Ignorieren** (der Fund geht für alle aus dem Stapel, Stufe „Ignoriert“; „Gute Entscheidung – Trolle wachsen mit Aufmerksamkeit.“), **Melden** und **Anzeigen** (nur Wegweiser nach außen: Netzwerk, Online-Wache, HateAid, Tipp zum Screenshot, „Allgemeine Hinweise, keine Rechtsberatung.“; Gut gesagt schickt nichts weiter). Welchen Weg eine Person wählt, wird nicht gespeichert (Jura 17.12.2026, „C Nur Summen“), außer bei Antworten, das ein normaler Beitrag mit der Person als Autorin ist: nur die Zahl je Monat und Weg, ohne Person; Zahlen unter zehn und den laufenden Monat zeigt keine Ansicht (**Lagebild**). Punkte gibt es fürs Ablegen und für die Antwort wie für jeden Beitrag, nicht je Weg. Einer ist als **Empfehlung** markiert, mit einem Satz Grund und dem Wort „Vorschlag“. Die Empfehlung kommt aus einer festen Regel ohne KI (Drohung → Anzeigen, Beleidigung → Melden, kaum Inhalt → Ignorieren, mindestens drei passende Antworten → Übertönen, sonst Antworten; `domain/braunbrocken_empfehlung.py`); die Stelle ist so gebaut, dass später ein eigenes Modell auf eigener Infrastruktur sie liefern kann. Nicht zu verwechseln mit dem Weg eines Einwurfs (Eingangskanal, `EinwurfWeg`).

**Themenfilter (Fundstücke)**:
Die Themen-Chips über Stapel und Liste der Fundstücke („Ich kenne mich bei … aus“): Gewählt sind nur Funde mit einem dieser Themen zu sehen. Es sind die Themen am Einwurf, häufigste zuerst, fünf Chips und „Mehr …“; sie ersetzen in Stapel und Liste den Link „Filter ▾“ (Design-Review 17.12.2026). Die Wahl hält wie die übrigen Filter nur in der Sitzung (sessionStorage).

**Fund-Karte**:
Der Fund im Stapel als eigene kleine Karte innerhalb des neutralen Formulars (Entwurf zettel6, Sebastian 17.12.2026: „A ⭐ Ja, so bauen“): weiß, darin der Text, der Herkunftslink und die Themen. Oben ein Kopfband in Gold mit Glanz und dünner Linie in der Akzentfarbe, die ganze Karte mit feinem Goldrand, links das Wort der Art und die Metazeile („Mira hat etwas Gutes gefunden · vor 2 Std.“), rechts allein das große Icon, das leicht über die Oberkante ragt. Die Art des Fundes ist **Gold** (früher „Goldnugget“) (Gold mit Glanz; Nugget mit Glanz, goldenem Leuchten, zwei Lichtpunkten und drei kräftigen Funken, die einmal aufploppen, nur ohne Wunsch nach weniger Bewegung) oder **Braunbrocken** (Hauch Braun; ein matschiges, freundliches Häufchen mit kleiner Pfütze). Wer ablegt, wählt die Art (Fundstück-Feature, siehe Goldnugget und Braunbrocken); ältere Funde und Funde ohne Angabe sind Goldnuggets. Beim Braunbrocken liegt das Zitat verdeckt, bis man „Zeigen“ tippt. Die Karte sagt Art und Stufe an („Gold. Stufe 1 von 3: Fund. …“). Farben nur aus `--fund-gold-*` bzw. `--fund-braun-*`. Im Code `shared/stufen-bild/fund-karte.component.ts`.
_Avoid_: Zettel (bis 17.12.2026, Z2 „Goldrand + Glanz“), Goldband, Fundgold (das ist der Farbton, siehe Hervorhebung), Gelb (Gold ist nicht Gelb)

**Einwerfer**:
Die Person, die einen Einwurf angelegt hat. Verwerfen dürfen nur sie und Admins.
_Avoid_: Finder, Einreicher, Submitter

**Hinweis**:
Der optionale Freitext an einem Einwurf, mit dem der Einwerfer anderen sagt, was am Fundstück wichtig ist. Nicht zu verwechseln mit „Hinweis geben“ an einer Karte.
_Avoid_: Notiz, Kommentar, Beschreibung

**Plattform**:
Das soziale Netzwerk oder die Website, aus der der Link eines Einwurfs oder eines Posts stammt (etwa Instagram, Facebook, YouTube, TikTok oder Web). Ebenso heißt das Netzwerk, in dem eine Aussage gefallen ist; dort meldet man kleine Accounts, statt ihnen zu antworten (Rat auf der Ergebnisseite).
_Avoid_: Kanal, Quelle

**Weg**:
Wie ein Einwurf in den Fangkorb kam: über das Formular, über das Teilen-Menü des Geräts oder über das Importskript aus einer Liste (etwa für den Startbestand). Nicht zu verwechseln mit der Plattform, aus der sein Link stammt.
_Avoid_: Kanal, Quelle, Herkunft

**Gleicher Link**:
Zwei Links, die übereinstimmen, sobald Tracking-Parameter, „www.“, der Schrägstrich am Ende und der Unterschied zwischen http und https weggelassen sind. Liegt beim Einwerfen schon ein Einwurf mit gleichem Link im Fangkorb, sieht die Person dessen Stufe und, wenn er ausformuliert ist, seinen Beitrag; einwerfen kann sie trotzdem.
_Avoid_: Dublette (gibt es nur bei Beiträgen), Duplikat, doppelter Link

**Destillieren**:
Das Argument eines Einwurfs in genau einem Satz formulieren, bevor ein Beitrag entsteht. Wer das nicht kann, verwirft.
_Avoid_: Verarbeiten, Bearbeiten, Zusammenfassen

**Satz**:
Die Kernaussage, die eine Person beim Destillieren zu einem Einwurf festhält: eine Behauptung mit Haltung, die beim Ausformulieren zum Titel des Beitrags wird und dort noch geändert werden darf. Jede Person hat höchstens einen Satz je Einwurf, mehrere Personen dürfen je einen haben.
_Avoid_: Entwurf, Entwurfssatz, Draft, Kernsatz

**Destillierer**:
Die Person, die als Erste einen Satz zu einem Einwurf gespeichert hat.
_Avoid_: Bearbeiter, Verarbeiter

**Ausformulieren**:
Der letzte Schritt der Kette: aus einem Satz zu einem Einwurf einen fertigen Beitrag machen (Typ wählen, Text schreiben, Herkunft angeben) und den Einwurf damit verknüpfen. Der Satz kann der eigene sein oder der einer anderen Person zum selben Einwurf („Mit diesem Satz ausformulieren“); der fremde Satz wird dabei nur Vorlage für den Titel und bleibt selbst unverändert. Ist der neue Beitrag eine Dublette, kann die Person den Einwurf stattdessen mit dem vorhandenen verknüpfen; auch das ist Ausformulieren, aber keine Umwandlung, weil nichts Neues entsteht.
_Avoid_: Verfassen, Verarbeiten, Fertigstellen

**Verfassen**:
Einen Beitrag direkt anlegen, ohne dass ein Einwurf dahintersteht.
_Avoid_: Ausformulieren, Erstellen, Beitragen

**Ausformulierer**:
Die Person, die einen Einwurf mit einem Beitrag verknüpft hat, mit einem neuen oder, bei einer Dublette, mit dem vorhandenen. Wer aus dem Fangkorb einem vorhandenen Beitrag zustimmt oder den eigenen vorhandenen nimmt, ist Ausformulierer; Autor des vorhandenen wird man dadurch nicht, Autor bleibt, wer ihn gespeichert hat.
_Avoid_: Verarbeiter, Bearbeiter, Autor

**Vorbelegen**:
Ein Feld der Kette mit dem Text der vorigen Stufe füllen, damit niemand fast dasselbe noch einmal tippt und kein leeres Feld bremst (Entscheidung Maintainer 28.11.2026): Ohne eigenen Satz steht beim Destillieren der Hinweis des Einwurfs im Satzfeld (ohne Links; ist er zu lang, sein erster Satz, sonst nichts), beim Ausformulieren der Satz im Titel. Solange der vorbelegte Text unverändert ist, sagt eine Zeile darunter „Vorschlag aus dem Hinweis – passe ihn an.“ bzw. „Vorschlag aus dem Satz – passe ihn an.“ und bietet „Leeren“. Ein unveränderter Vorschlag wird nie im Hintergrund gespeichert; zum Satz wird er erst, wenn die Person mit ihm „Ausformulieren“ wählt.
_Avoid_: Entwurf (der ist beim Satz ein Avoid-Wort), Vorbefüllung in UI-Texten

**Verwerfen**:
Einen Einwurf als nicht verwertbar markieren. Er bleibt sichtbar, damit niemand ihn erneut prüft, bis seine Löschfrist abläuft, ist aber nicht gesperrt: Andere dürfen ihn trotzdem destillieren und ausformulieren.
_Avoid_: Löschen, Ablehnen

**Ausformuliert in**:
Die Verknüpfung eines Einwurfs mit einem Beitrag, die beim Ausformulieren entsteht; festgehalten wird auch, wer verknüpft hat und aus welchem Satz (dem eigenen oder einem fremden zum selben Einwurf). Ein Einwurf kann in mehreren Beiträgen ausformuliert sein und ein Beitrag mehrere Einwürfe ausformulieren.
_Avoid_: Markierung, Verarbeitung, Verknüpfung (Oberbegriff)

**Verknüpfung**:
Oberbegriff für jede festgehaltene Beziehung zwischen zwei Inhalten. Jede Art hat ihren eigenen Namen, „Verknüpfung“ allein bezeichnet keine bestimmte:

| Von → nach | Name |
|---|---|
| Einwurf → Beitrag | ausformuliert in |
| Beitrag → Aussage | antwortet auf |
| Beitrag → Herkunft | stützt sich auf |
| Variante → Original | beruht auf |
| Umwandlung → Ausgangsinhalte | entstanden aus |
| Aussage ↔ Aussage | verwandt mit, widerspricht |

Gleiche Aussagen sind keine Verknüpfung, sie werden zu einer zusammengeführt (ADR 0005); nur ein unsicherer Fall wird als „vielleicht gleich“ zur Prüfung festgehalten. Beiträge, die denselben Punkt machen, werden unter einem Kernpunkt gruppiert, nicht verknüpft.

**Messset**:
Textpaare, die Menschen entschieden haben und an denen gemessen wird, wie gut ein Modell gleiche Aussagen von verwandten und widersprechenden trennt. Jedes Paar hat ein Paar-Label und liegt fest im Train-Teil (zum Kalibrieren) oder im Test-Teil (nur zum Messen). Grundlage für jede Schwelle und jeden Modellwechsel (ADR 0005); Regeln für Grenzfälle in `tests/regression/MESSSET.md` des Semantic-Search-Service.
_Avoid_: Testset, Goldstandard, Benchmark

**Paar-Label**:
Die Entscheidung eines Menschen über ein Paar im Messset: *gleich* (dieselbe Behauptung), *widerspricht* (beide können nicht zugleich stimmen), *verwandt* (selbes Thema, andere Behauptung) oder *fremd* (anderes Thema). Die Labels entsprechen den Verknüpfungen zwischen Aussagen.
_Avoid_: Klasse, Kategorie (die Kategorie A–E im Messset beschreibt die Textabweichung)

**Suchtestset**:
Suchanfragen, zu denen Menschen festgelegt haben, an welchen Aussagen passende Beiträge hängen (oder dass keine passen), und an denen gemessen wird, wie gut die Suche findet: je Suchanfrage ein Treffer (der erste angezeigte Beitrag passt), ein Fehltreffer (er passt nicht, oder es wird etwas angezeigt, obwohl nichts passt) oder eine Suche ohne Treffer (nichts angezeigt). Grundlage für die Schwelle der Suche. Es misst auch die Zerfaserung: wie viele Suchanfragen, die dieselbe Behauptung wie eine vorhandene Aussage sind, trotzdem eine neue Aussage ergeben. Regeln und Ergebnis in `tests/regression/SUCHTESTSET.md` des Semantic-Search-Service. Anders als das Messset misst es die ganze Suche, nicht Textpaare.
_Avoid_: Testset (allein), Messset (das sind Textpaare)

**Bezug**:
Ob eine Aussage inhaltlich zu einer Suchanfrage passt und nicht nur im Satzbau oder in einem Schlagwort ähnelt („Open Source ist unsicher!“ und „Migranten machen unsere Städte unsicher.“). Die Suche prüft ihn bei Suchanfragen ab drei Wörtern an einer Untergrenze der Ähnlichkeit: Darunter zählt eine Aussage nicht als Treffer. Bei Behauptungen prüft knapp darüber das Modell der NLI-Stufe, ob es in einer Richtung etwas folgert. Ihre Antworten zeigt die Suche auch direkt nur, wenn sie selbst der Suchanfrage sehr ähnlich sind. Schlagwörter prüft sie nicht. Messung in `tests/regression/SUCHTESTSET.md`, Abschnitt „Bezug“.
_Avoid_: Relevanz (das ist das Gewicht einer Antwort an ihrer Aussage)

**Inhaltstor**:
Ob Suchanfrage und Treffer ein Inhaltswort teilen. Bei Suchanfragen ab drei Wörtern zählt ein Treffer knapp über der Schwelle nur, wenn ein Nomen oder Eigenname der Suchanfrage (als Lemma) in seiner Aussage, im Titel oder Text des Beitrags oder in den Aussagen steht, auf die er antwortet. Ergänzt den Bezug für Treffer, die er nicht sieht, etwa direkte Antworten von Aussagen außerhalb der fünf Aussagetreffer. Suchanfragen ohne Nomen und Schlagwörter prüft es nicht. Messung in `tests/regression/SUCHTESTSET.md`, Abschnitt „Inhaltstor“.
_Avoid_: Schlagwortfilter (es vergleicht Lemmata, nur im unsicheren Band), Thema (kein Themenmodell)

**Fehltreffer**:
Eine Suche, deren erster angezeigter Beitrag nicht auf die Suchanfrage passt, oder die etwas anzeigt, obwohl im Bestand nichts passt. Gemessen im Suchtestset; das Gegenstück zur Suche ohne Treffer, bei der nichts angezeigt wird. Für die Suche selbst passt bei einem Fehltreffer etwas ausreichend (über der Schwelle); er zählt deshalb nur dann als Suche ohne Treffer, wenn die Suche Nächstbeste ist.
_Avoid_: falsch positiv

**Ähnliche Aussagen**:
Vorhandene gepflegte Aussagen, die einer Eingabe nahekommen, auch dieselbe Behauptung in anderen Worten: höchstens drei, ab einer unteren Grenze der Ähnlichkeit (heute 0,885). Das Beitragsformular schlägt sie im Feld „Antwort auf“ vor; bei null Treffern soll die Ergebnisseite sie als „passt vielleicht“ zeigen (`docs/VISION.md`). Das Suchtestset misst, wie oft die erwartete Aussage darunter ist; die untere Grenze dafür prüft der nächtliche Lauf.
_Avoid_: Dubletten (Dubletten sind gleiche Beiträge)

**Nächtlicher Lauf**:
Die CI-Pipeline, die jede Nacht und auf Anstoß Messset und Suchtestset mit dem echten Einbettungsmodell misst und mit dem Soll vergleicht, dazu das Tor für Roadmap-Stufe 3 und die untere Grenze für ähnliche Aussagen (`.woodpecker/nacht.yaml`, `docs/CI.md`). Kein Pflichtstatus für PRs.

**Zerfaserung**:
Wenn dieselbe Behauptung als mehrere Aussagen im Bestand liegt, etwa weil eine Suchanfrage in anderen Worten nicht auf der vorhandenen Aussage landet, sondern eine neue ergibt. Antworten, Nutzung und Suchen ohne Treffer verteilen sich dann auf mehrere Aussagen. Das Suchtestset misst sie, die NLI-Stufe (#387) soll sie verhindern.
_Avoid_: Fragmentierung, Dubletten (Dubletten sind gleiche Beiträge)

**NLI-Stufe**:
Die zweite Stufe der Prüfung, ob ein neuer Text dieselbe Aussage ist wie eine vorhandene (#387): Die Einbettung sucht wenige ähnliche Aussagen als Kandidaten, ein lokales NLI-Modell prüft je Paar, ob beide Texte einander folgern und keiner dem anderen widerspricht. Fragen gegen Behauptungen und Texte mit anderen Quantoren („manche“, „alle“, „nie“) prüft es nicht, sie bleiben getrennt. Bei einer Übernahme bleibt der Wortlaut der vorhandenen Aussage. Seit #575 entscheidet sie standardmäßig (`an`, wie auf Test und Produktion); im **Schattenbetrieb** entscheidet weiter die Ähnlichkeitsschwelle, die NLI-Stufe urteilt nur mit und wird gezählt. Ist das Modell nicht verfügbar, gilt die Schwelle. Dasselbe Modell filtert die Vorschläge im Feld „Antwort auf“: Eine Aussage, die dem Getippten widerspricht, wird nicht vorgeschlagen. In der Suche kann es die Polaritätsstrafe übernehmen (#574, schaltbar): Eine Aussage, die einer Suchanfrage in beiden Richtungen widerspricht, rückt nach hinten, und ihre Antworten zeigt die Suche nicht; Fragen und Schlagwörter prüft es dort nicht. Dasselbe Modell prüft auch den Bezug (siehe dort) knapp über dessen Untergrenze.
_Avoid_: Paraphrasen-Erkennung, KI-Prüfung (es erzeugt keinen Text)

**Bestätiger**:
Ein zweites NLI-Modell in der NLI-Stufe, abschaltbar. Verfehlt das erste Modell ein Paar knapp, ohne zu widersprechen, darf der Bestätiger es als dieselbe Aussage bestätigen, wenn er beide Richtungen sicher folgert. Das erste Modell behält ein Veto: Widerspricht es oder folgert es kaum, bleibt das Paar getrennt.

### Stufen eines Einwurfs

**Offen**:
Ein Einwurf, zu dem noch niemand einen Satz gespeichert hat.
_Avoid_: Neu, Zu destillieren

**Destilliert**:
Ein Einwurf mit mindestens einem Satz, der noch mit keinem Beitrag verknüpft ist.
_Avoid_: In Arbeit, In Bearbeitung, Auszuformulieren

**Ausformuliert**:
Ein Einwurf, der mit mindestens einem Beitrag verknüpft ist, gleich ob der Beitrag dabei neu entstanden ist oder schon vorhanden war.
_Avoid_: Verarbeitet, Erledigt, Fertig

**Verworfen**:
Ein Einwurf, den sein Einwerfer oder ein Admin als nicht verwertbar markiert hat.
_Avoid_: Gelöscht, Abgelehnt

**Ignoriert**:
Ein Braunbrocken, an dem jemand den Weg Ignorieren gewählt hat (Status `ignored`, Fundstück-Feature). Ein Zustand ohne Person: Wer ignoriert hat, steht nirgends. Er geht für alle aus Stapel und Liste und bleibt bis zu seiner Löschfrist; gezählt wird nur in der Monatssumme der Wege. Nur offene und destillierte Braunbrocken lassen sich ignorieren; wird er zum Goldnugget, ist er wieder offen bzw. destilliert.
_Avoid_: Erledigt, Verworfen

Die Arbeitslisten im Fangkorb heißen nach der nächsten Arbeit („Destillieren“, „Ausformulieren“), nicht nach der Stufe. Für Ausformuliertes gibt es keine eigene Ansicht, weil daran keine Arbeit mehr ansteht. Verworfenes blendet ein Filter ein, und zwar in der Arbeitsliste, in der es ohne Verwerfen stünde: ohne Satz unter „Destillieren“, mit Satz unter „Ausformulieren“; dort lässt es sich weiter destillieren. Verworfenes, das schon mit einem Beitrag verknüpft ist, zeigt auch der Filter nicht, weil daran keine Arbeit mehr ansteht. „In Arbeit“, „Verarbeitet“ und „Erledigt“ sind keine Stufen.

## Umwandlungen

**Umwandlung**:
Eine Aktion, die aus einem oder mehreren vorhandenen Inhalten einen neuen macht und dabei festhält, woraus er entstanden ist. Beispiele: Destillieren, Ausformulieren mit einem neuen Beitrag. Wer einen Beitrag nur für die eigene Verwendung zuschneidet, etwa auf eine Zielgruppe, macht keine Umwandlung: Der Zuschnitt wird kopiert und kommt nicht in den Bestand.
_Avoid_: Konvertierung, Transformation, Verarbeitung

**Synthese**:
Eine Umwandlung, die mehrere Inhalte zu einem neuen zusammenführt.
_Avoid_: Zusammenfassung, Merge, Aggregation

**KI-Vorschlag**:
Ein Text, den ein Sprachmodell auf Klick einer Person vorschlägt, etwa ein Zuschnitt für die eigene Verwendung. Die Person übernimmt, bearbeitet oder verwirft ihn; wer ihn übernimmt und speichert, ist Autor (ADR 0003).
_Avoid_: Entwurf, KI-Entwurf, Draft, generierte Antwort

## Schreiben

**Tagesdeckel**:
Die Obergrenze, wie viele Beiträge, Aussagen und Einwürfe eine Person an einem UTC-Tag anlegen darf, gegen Spam (Entscheidung Maintainer 23.11.2026; Standard 20, `SEMANTIC_SEARCH_TAGESDECKEL_BEITRAEGE`). Gezählt wird jede Anlage einmal: ein Kommentar, eine Hintergrundinfo, ein Post, ein Bild, ein Einwurf, eine Aussage vorab oder über die Schnittstelle. Herkünfte, die ein Beitrag mitbringt, zählen nicht eigens, ebenso wenig eine Dublette, bei der nichts angelegt wird, oder ein gescheitertes Speichern. Admins und Startkonten sind ausgenommen (Redaktion, Import). Darüber antwortet der Suchdienst mit 429 und der Kennung `TAGESDECKEL`, die App sagt „Für heute ist Schluss mit neuen Beiträgen, morgen geht’s weiter.“ Die Zähler liegen nur im Arbeitsspeicher und fallen am Tageswechsel (UTC) oder bei einem Neustart weg. Nicht zu verwechseln mit dem Rate-Limit, das je Minute und Stunde bremst, und mit den Deckeln der Punkte.
_Avoid_: Tageslimit, Quota, Kontingent

**Formularhilfe**:
Die Erklärung oben in einem Beitragsformular: eine Zeile, worauf es beim Beitragstyp ankommt, und hinter dem Info-Symbol die Regeln dazu, bei Kommentar und Post auch die Schreibregeln und Schreibhilfen. Beim Kommentar führt am Ende „Im Rundgang zeigen“ zum Schritt „Weiterschreiben“ (seit 16.12.2026, vorher „Antwort schreiben“: Der zeigte den Weg ins Formular, in dem man schon war). Sie lenkt sanft und sperrt kein Speichern.
_Avoid_: Tooltip, Anleitung, Hilfetext

**CC0-Hinweis**:
Der Text über dem Absende-Knopf jedes Formulars, das etwas für andere sichtbar speichert: Mit dem Absenden stellt die Person ihre eigene Formulierung unter CC0; die Nutzungsbedingungen gelten, beide sind verlinkt. Bis zum Stand der Nutzungsbedingungen vom 19. November 2026 waren sie über ihn einbezogen (#415); seit dem Stand vom 20. November 2026 stimmt man ihnen mit dem Häkchen auf `/einwilligung` zu (NB §2). Beim Satz, der beim Tippen gespeichert wird, hat er einen eigenen Wortlaut. Jeder Wortlaut hat eine Kennung, die mit jedem neuen Beitrag, Satz und Einwurf gespeichert wird, damit nachvollziehbar bleibt, welchem Wortlaut jemand zugestimmt hat (Verzeichnis: `docs/CC0_HINWEIS_WORTLAUTE.md`). Nicht zu verwechseln mit dem Hinweis an einem Einwurf.
_Avoid_: Consent-Text, Disclaimer, Einwilligung; Fassung für einen Wortlaut des Hinweises (Fassung ist eine Länge eines Kommentars)

**Stand der Nutzungsbedingungen**:
Ein Text der Nutzungsbedingungen, benannt nach dem Tagesdatum in seiner Stand-Zeile. Jede Änderung am Text ergibt einen neuen Stand. Ein wesentlicher Stand gilt für eine Person erst, wenn sie ihm zugestimmt hat (mit dem Häkchen auf `/einwilligung`, NB §10; bis zum Stand vom 19. November 2026 mit dem nächsten Absenden unter dem CC0-Hinweis); eine reine Korrektur, die Rechte und Pflichten nicht ändert, gilt ohne erneute Zustimmung. Verzeichnis und Ablauf: `docs/nutzungsbedingungen-staende/`. Nicht zu verwechseln mit dem Stand der Nutzung in der Rückmeldung.
_Avoid_: Fassung (eine Länge eines Kommentars), Version

**Zustimmung zu den Nutzungsbedingungen**:
Die Annahme der Nutzungsbedingungen durch eine angemeldete Person, in der App mit einem eigenen, nicht vorbelegten Häkchen auf `/einwilligung`, zusammen mit, aber getrennt von der Art.-9-Einwilligung (Entscheidung Maintainer, 20.11.2026). Sie ist Pflicht, um mit Konto beizutragen und zu bewerten, und ein Vertrag (Art. 6 Abs. 1 lit. b DSGVO), keine Einwilligung. Gespeichert werden Person, Zeitpunkt und Stand der Nutzungsbedingungen (`nutzungsbedingungen_zustimmungen`). Bis 0.9.8 fragte die Keycloak-Pflichtaktion „Terms and Conditions“; sie entfällt. Ablauf: `docs/ART9_EINWILLIGUNG.md`, „Nutzungsbedingungen auf derselben Seite“.
_Avoid_: NB-Einwilligung, Consent, Alle annehmen

**Schreibregel**:
Eine der sechs Regeln für Kommentare und Posts: für Unentschiedene schreiben; den Vorwurf nicht wiederholen; erst die Gemeinsamkeit; wofür statt wogegen; nichts erfinden, eigene Erlebnisse nur als Platzhalter; kurz, ohne Belehrung, ohne Häme. Sie stehen in der Formularhilfe und im Hilfe-Dialog. Was das Gegenlesen nicht oder nur in einfachen Fällen erkennt (ein Gedanke je Beitrag, Zahlen mit selbst geöffneter Quelle u. a.), nennt es als drei Inhaltsfragen; ausführlich steht es im Hilfe-Dialog.
_Avoid_: Richtlinien, Policy, Netiquette

**Verhaltensregel**:
Eine der vier Regeln für den Umgang miteinander, entschieden am 14.12.2026: auf Aussagen antworten, nie auf Personen oder Gruppen; Kritik an Beiträgen freundlich, konkret, mit Vorschlag; nichts Erfundenes, Zahlen nur mit Quelle; wer andere herabsetzt oder stört, wird angesprochen und beim zweiten Mal entfernt. Anders als eine Schreibregel gilt sie für das Verhalten, nicht für einen Text. Kurz stehen sie unter „So gehen wir miteinander um“ beim Beitritt (Begrüßung nach dem ersten Anmelden über eine Einladung, dort seit 15.12.2026 zum Aufklappen, Ergebnis „Neu in deiner Sammlung“ eines Teamlinks), vollständig im Hilfe-Dialog; einen Bestätigungsklick gibt es nicht. Wortlaut an einer Stelle: `shared/leitbild.ts`, dort auch Vision und Mission für die Über-Seite.
_Avoid_: Netiquette, Hausordnung, Community-Richtlinien

**Platzhalter**:
Die Stelle in eckigen Klammern im Text eines Beitrags, „[Hier …]“, die die Person vor dem Posten selbst füllt, etwa mit einem eigenen Erlebnis (Schreibregel: eigene Erlebnisse nur als Platzhalter). Die Karte hebt ihn als Feld hervor, und nach dem Kopieren erinnert der Hinweis daran, ihn auszufüllen. Andere eckige Klammern wie „[1]“ sind kein Platzhalter. Bis 13.11. hieß er „Lücke“; im Code tragen Datei und Bezeichner (`vorlagen-luecke.ts`, `.vorlagen-luecke`) noch den alten Namen.
_Avoid_: Lücke (das ist eine unbeantwortete Aussage), Vorlagen-Lücke, Leerstelle

**Lücke**:
Früheres Oberflächenwort für eine unbeantwortete Aussage; seit 01.12.2026 heißt sie dort „Aussage ohne Antwort“. Übrig ist nur der Ausruf „Lücke zu“, weil die Datenschutzerklärung „Lücke zu!“ als Beispiel nennt (bis nach der BDK eingefroren). Beantwortet jemand eine unbeantwortete Aussage, sagt die Ergebnisseite „Lücke zu“ mit der Zahl der Personen, die ohne Treffer danach gesucht haben, und bietet mit „Noch eine beantworten“ die nächste an; seit #787 steht das einmal je Antwort groß als „Lücke zu!“. Die Startseite nennt Angemeldeten unter „Seit deinem letzten Besuch“, wie viele Aussagen ohne Antwort warten. Im Code steht das Wort nur in `shared/luecke-texte.ts`. Bis 13.11. hieß so der Platzhalter.
_Avoid_: Platzhalter (das ist die Stelle „[Hier …]“ im Text), offene Frage

**Schreibhilfe**:
Etwas, mit dem ein Text besser ankommt, etwa der Küchenzuruf („Was würdest du in einem Satz durch die Küche rufen?“) als Leitfrage für die Kurzfassung, der Aufhänger vor der Begründung, die Lesenden als Hauptfigur oder Zahlen, die in den Alltag übersetzt sind. Anders als eine Schreibregel ist sie ein Angebot.
_Avoid_: Tipp, Trick

## Beiträge

Argument und Framing sind keine eigenen Begriffe: Ein Beitrag enthält ein Argument, oft mit einem Framing.

**Beitrag**:
Ein fertiger, durchsuchbarer Inhalt, den Nutzende finden, kopieren und bewerten können. Jeder Beitrag hat genau einen Beitragstyp. Aussage und Herkunft sind keine Beiträge: Beiträge antworten auf Aussagen und stützen sich auf Herkünfte.
_Avoid_: Content, Inhalt, Contribution, Eintrag

**Beitragstyp**:
Die Art eines Beitrags. Sie bestimmt, welche Felder er hat und wie er angezeigt wird.
_Avoid_: Content-Typ, Inhaltsart, Kategorie

**Aussage**:
Eine Behauptung oder Frage aus der Debatte, auf die man eine gute Antwort braucht, etwa ein Vorwurf gegen grüne Politik oder „Wie erkläre ich die Wärmepumpe?“. In der Oberfläche heißt sie „Aussage“ (Entscheidung 01.12.2026); wo das Wort steif wirkt, steht die Aufforderung ohne Substantiv („Was hat dich zuletzt geärgert?“, „Antwort suchen“). Werbung darf umgangssprachlich „Spruch“ sagen; der frühere Saal-Spruch heißt in der Oberfläche „Aktion“ (12.12.2026), im Code bleibt der Name.
_Avoid_: Statement, These, Angriff, Spruch (in der App; nur in Werbung)

**Aussageseite**:
Die eigene Seite einer Aussage unter `/aussage/…` (Schalter `detail_netz`): oben die Aussage mit ihren Merkmalen, darunter die beste Antwort als Karte mit „Kopieren“, die weiteren Antworten und das Netz; Zeiger oder Fokus auf einer weiteren Antwort hebt ihren Punkt im Netz hervor. Die beste Antwort ist ein Kommentar vor anderen Typen, dann die meistgenutzte. Eine unbeantwortete Suchanfrage hat keine Aussageseite. Ohne Schalter ist die Aussage weiter die Ergebnisseite ihrer Suche.
_Avoid_: Detailseite, Aussage-Detail

**Aussagekarte**:
Eine unbeantwortete Aussage als Karte, im Stil der Karte eines Beitrags: das Kopfband mit der Aussage, darunter die Nachfrage als Marke und die Themen, im Fuß „Antworten“, klein „Hinweis geben“ wie an Beiträgen (bis 16.12.2026 „Melden“; seit 09.12.2026 unabhängig von der Anmeldung; vorher im Menü und nur angemeldet; ihre Seiten sind derzeit nur angemeldet erreichbar) und für Admins ein Menü mit „Aussage entfernen“ (endgültig, nach Rückfrage). Sie steht in „Hier fehlt eine Antwort“ und im leeren Zustand von „Meine Antworten“. Inhalte erscheinen als Karten: Beiträge und Einwürfe als Karte, Aussagen als Aussagekarte.
_Avoid_: Aussagezeile, Statement-Karte

**Zu dieser Antwort**:
Der Kasten auf der Ergebnisseite am Desktop rechts neben der besten Antwort mit dem, was ihre schlichte Karte nicht oder nur hinter einem Antippen zeigt: Länge und Plattform je Fassung, Erklärung von Stil und Güte, das Alter; keine Angaben zu Personen.
_Avoid_: Hintergrundinfo (ein Beitragstyp), Details, Seitenleiste

**Kommentar**:
Eine Antwort, die man direkt posten kann, mit einer Mittelfassung und optional einer Kurz- und einer Langfassung, mit einem Stil und einem Zweck.
_Avoid_: Commentary, Fertiger Kommentar, Antwort, Reply

**Hintergrundinfo**:
Fakten und Zahlen, die eine Antwort stützen. Kein Sammelbecken für Inhalte ohne eigenen Typ.
_Avoid_: Generic Text, generischer Text, Hintergrundinformation

**Bild**:
Ein Bild mit Unterschrift, das für sich spricht.
_Avoid_: Grafik, Image

**Unterschrift**:
Der Text zu einem Bild, über den es gefunden wird. Die Person schreibt ihn beim Einstellen selbst; ohne Unterschrift wird kein Bild gespeichert (ADR 0003).
_Avoid_: Caption, Bildtext

**Bild von einem fremden Server**:
Ein Bild, das ein Beitrag über eine Adresse einbindet und das nicht bei Gut gesagt liegt. Der Browser lädt es erst, wenn die Person auf den Platzhalter „Bild laden“ klickt; gemerkt wird der Klick nicht. Bilder, die Gut gesagt selbst ausliefert (Logo, Profilbilder), laden sofort.
Im Code heißt es kurz „fremdes Bild“ (`app-fremdes-bild`, `istFremdeAdresse`).
_Avoid_: externes Bild; „fremd“ ohne Bezug auf Bild oder Server (das ist ein Paar-Label)

**Post**:
Ein Beitrag, der einen gelungenen Beitrag aus einem sozialen Netzwerk als Vorbild zum Teilen festhält. Er ist fertig und wird so verwendet; ein Einwurf mit demselben Link ist dagegen Material, aus dem erst ein Beitrag werden soll. Sein Link ist Pflicht und ersetzt die Herkunft. Mit dem Schalter `anregungen` erscheint jeder sichtbare Post mit Kniff zusätzlich als Anregung.
_Avoid_: Social-Media-Post, Posting

**Anregung**:
Ein Post mit mindestens einem Kniff, gezeigt auf der Seite „Anregungen“ als Kachel zum Selbstposten: mit Kniff, „Darum wirkt’s“ und Kopiervorlage, ohne Bild oder Zitat aus dem Original; das Original öffnet erst ein Klick. Bis zu zwei stehen schlank (Kniff, Titel, Plattform) auch im Raster der einfachen Startseite. Keine eigene Beitragsart, sondern eine Ansicht auf Posts (#804, Schalter `anregungen`).
_Avoid_: Inspiration, Feed-Eintrag

**Kniff**:
Was an einem Post funktioniert, gewählt aus einer festen Liste (höchstens zwei): Humor, Vorleben, Zahl im Alltag, Vorher – nachher, Von vor Ort, Mitmachen. Anders als eine Schreibhilfe beschreibt er einen fertigen Post, nicht einen Text im Entstehen.
_Avoid_: Trick, Kategorie, Masche

**Darum wirkt’s**:
Ein Satz in eigenen Worten (höchstens drei je Post, je bis 280 Zeichen), warum ein Post wirkt, aufklappbar unter „✨ Darum wirkt’s“ an der Anregung. Keine Namen oder Beschreibungen anderer Personen. Lernen passiert, steht aber nicht drauf (Spielen statt Lernen, 09.12.2026). Wo das Feld für Menschen benannt wird, heißt es „Darum wirkt’s“ (intern `lernpunkte`), auch in der Datenschutzerklärung und im Satz zu Personen im Post-Formular (Jura 09.12.2026); Code, API und Datenbank bleiben bei `lernpunkte`.
_Avoid_: Lernpunkt, Takeaway, Erkenntnis

**Kopiervorlage**:
Ein Text in eigenen Worten an einer Anregung (bis 2000 Zeichen), den andere als Gerüst für ihren eigenen Post kopieren, gern mit Platzhaltern „[Hier …]“. Kein Auszug aus dem Original.
_Avoid_: Template, Mustertext

**Mach ich auch**:
Der Kopierknopf einer Anregung: kopiert die Kopiervorlage (sonst „Darum wirkt’s“, sonst den Text) über den vorhandenen Kopierweg, mit „Ja, gepostet“ und Danke wie an jedem Beitrag. Danke geht an die Person, die den Post eingestellt hat, nie an „Gepostet von“.
_Avoid_: Nachmachen, Übernehmen

### Zustände eines Beitrags

**Sichtbar**:
Der Normalfall: Alle Nutzenden, auch Besucher, können den Beitrag finden und kopieren.
_Avoid_: Veröffentlicht, Freigegeben, Grün-Intern

**Blockieren**:
Eine angemeldete Person blendet eine andere für sich aus: im ⋮-Menü eines fremden Beitrags „Person blockieren“, nach einer Rückfrage. Danach sieht sie deren Kommentare und Texte in Suche, Neueste und unter „Weitere Antworten“ auf der Beitragsseite, deren Einwürfe und Sätze im Fangkorb und deren Sätze im Satz-Feed nicht mehr, und andere Karten der Person auf der Seite verschwinden sofort mit (Posts und Bilder bleiben, sie sind anonym; ein Beitrag unter seiner eigenen Adresse bleibt, ebenso das Netz; Entscheidung Sebastian 10.12.2026); die blockierte Person erfährt nichts, und niemand sonst sieht etwas davon. Die Liste „Blockiert“ steht in „Meine Antworten“, dort hebt man es auf. Anders als Melden und Sperren betrifft es nur die eigene Ansicht. Hinter dem Schalter `blockieren`.
_Avoid_: Stummschalten, Muten, Ignorieren, Sperren

**Gesperrt**:
Ein Beitrag, den ein Admin aus Suche und Ansicht genommen hat, mit Sperrgrund und Begründung. Er bleibt erhalten, und nur Admins finden ihn noch, über die Moderation; sein Autor erfährt davon durch die Sperrnachricht.
_Avoid_: Blockiert (das ist Blockieren durch Nutzende), Abgelehnt, Versteckt

**Sperrgrund**:
Warum ein Admin einen Beitrag sperrt, gewählt aus einer festen Liste nach Abschnitt 6 der Nutzungsbedingungen: Rechtswidriger Inhalt, Verletzt Rechte Dritter, Personenbezogene Daten Dritter, Unterstellung über Motive oder pauschale Zuschreibung an Gruppen, Werbung oder ohne Bezug zum Zweck der Plattform, Anderer Verstoß gegen die Nutzungsbedingungen. Ohne Sperrgrund und ohne Begründung (Freitext, was genau nicht stimmt) gibt es keine Sperre. Der Meldegrund ist etwas anderes: Er sagt, warum jemand meldet.
_Avoid_: Sperrkategorie, Meldegrund (für die Sperre)

**Sperrnachricht**:
Was der Autor eines gesperrten Beitrags über die Sperre erfährt: Entscheidung, Sperrgrund, Begründung und wie er widerspricht, nach einem Widerspruch in Meine Antworten sein Text und das Ergebnis der erneuten Prüfung (bleibt die Sperre, mit Begründung); solange die Sperre gilt, auch ihre Dauer, die Klausel der Nutzungsbedingungen und die weiteren Rechtsbehelfe (Art. 17 Abs. 3 DSA). Sie steht oben in Meine Antworten, nur für ihn, auch noch, nachdem eine Sperre auf seinen Widerspruch hin aufgehoben wurde; eine Mail gibt es nicht. Ist der Autor nicht bekannt, etwa eine Ehemalige Person, sieht niemand sie, und die Moderation vermerkt das als „keine Kontaktdaten“.
_Avoid_: Benachrichtigung, Notification, Rückmeldung (das ist die Nutzung der eigenen Beiträge)

**Widerspruch**:
Der Einwand des Autors gegen die Sperre seines Beitrags, formlos in Meine Antworten oder per Mail; ein Text ist freiwillig. Je Sperre gibt es einen. Ein Admin prüft erneut: Die Sperre bleibt, mit Begründung, oder er entsperrt. Ein Widerspruch per Mail steht nicht in der Moderation; über ihn entscheidet ein Admin ebenso, indem er entsperrt oder die Sperre stehen lässt, und die Antwort geht per Mail, nicht in die Sperrnachricht. Offene Widersprüche stehen in der Moderation zuerst. Der Widerspruch nach Art. 21 DSGVO gegen eine Verarbeitung ist etwas anderes.
_Avoid_: Beschwerde, Einspruch, Appeal

**Entsperren**:
Eine Sperre aufheben: Der Beitrag ist danach wieder so sichtbar wie vor der Sperre. Die Meldungen zu ihm bleiben bearbeitet; ein offener Widerspruch gilt damit als erfolgreich geprüft.
_Avoid_: Freigeben, Wiederherstellen

**Gelöscht**:
Ein Beitrag, den sein Autor entfernt hat. Niemand findet ihn mehr, aber er bleibt bis zu seiner Löschfrist gespeichert; zurückholen lässt er sich nicht. Danach wird er endgültig entfernt, mit seinen Stimmen; Einwürfe sind danach in ihm nicht mehr ausformuliert. Vorher entfernt ihn nur ein Admin endgültig, nach dem Löschkonzept. Ein gelöschtes Konto ist etwas anderes: Seine Person wird nach dem Löschkonzept entfernt, an ihre Stelle tritt die Ehemalige Person.
_Avoid_: Archiviert

**Ändern**:
Der Autor ersetzt Titel, Text oder Herkunft seines Kommentars oder seiner Hintergrundinfo, aus „Meine Antworten“; beim Kommentar auch Kurz- und Langfassung, damit sie zum neuen Text passen. Es gelten dieselben Grenzen wie beim Anlegen, die Titelregel und der CC0-Hinweis eingeschlossen, aber keine Dublettenprüfung; die Suche findet danach den neuen Text. Stimmen, Nutzung und Verknüpfungen bleiben. Festgehalten wird nur, wer wann geändert hat, nicht der alte Wortlaut. Gesperrte und gelöschte Beiträge lassen sich nicht ändern, Posts und Bilder noch nicht. Solange eine Meldung offen ist, auch nicht: Der Admin sieht den gemeldeten Wortlaut.
_Avoid_: Bearbeiten (heißt bei Meldungen etwas anderes), Editieren

**Änderungsverlauf**:
Was an einem Beitrag über das Ändern festgehalten wird: je Änderung die Kennung und der Zeitpunkt, nie der alte Wortlaut. Angezeigt wird er nirgends; bei der Kontolöschung bekommt er wie die anderen Kennungen am Beitrag den Platzhalter.
_Avoid_: Bearbeitungsgeschichte, Versionsgeschichte, Historie

**Titel**:
Der eine Satz über einem Kommentar oder einer Hintergrundinfo: eine Behauptung mit Haltung, keine Frage und kein Thema. Bild und Post haben auch einen Titel; er beschreibt den Inhalt und folgt dieser Regel nicht.
_Avoid_: Überschrift, Etikett (für den Titel; „Etikett“ heißt der Stil in der Auswertung, siehe Merkmal), Thema

**Herkunft**:
Die Angabe, worauf sich ein Beitrag stützt: ein Link oder eine andere Fundstelle mit kurzer Beschreibung, etwa eine Rede. Beim Kopieren steht der erste Link darunter als „Quelle: <Link>“: Der kopierte Text wird draußen gelesen, dort ist „Quelle“ das vertraute Wort (Maintainer 14.12.2026); in der Oberfläche bleibt es „Herkunft“.
_Avoid_: Quelle, Referenz, Reference, Beleg (und nicht für den Einstieg in ein Formular)

**Herkunft prüfen**:
Der nächtliche Lauf, der die Links aller sichtbaren Herkünfte abruft und für Admins auflistet, welche nicht mehr gehen (nicht gefunden, Fehler, nicht erreichbar) oder umgezogen sind. Am Beitrag ändert er nichts. Basisfunktion mit Not-Aus (#759). Die Admin-Seite „Links“ ordnet die auffälligen ein: echte Fälle (nicht erreichbar, nicht gefunden, Serverfehler) zuerst, dann echt umgezogene; zugeklappt „nicht prüfbar“ (Bot-Schutz oder Drosselung, HTTP 400 oder 429) und „harmlos umgezogen“ (nur Schreibweise, Schrägstrich, http zu https, oder ein DOI, der zum Verlag führt). Die Einordnung wird beim Anzeigen abgeleitet, nicht gespeichert.
_Avoid_: Quellen-Prüfer, Linkchecker

**Stil**:
Die Tonlage eines Kommentars, etwa sachlich, persönlich, humorvoll oder brückenbauend. „Bissig“ gibt es nur beim Zweck „Für die eigenen Leute“. Die Oberfläche zeigt „brückenbauend“ als „freundlich“ und „bissig“ als „deutlich“ (Persona-Runde 18.11.); die Werte bleiben.
_Avoid_: Ton, Tonalität

**Fassung**:
Eine der Längen eines Kommentars: Kurz (bis 280 Zeichen), Mittel (der Haupttext, Pflicht) oder Lang (mit Begründung und Herkunft). Kopiert und gezählt wird je Fassung.
_Avoid_: Version, Variante, Länge

**Zweck**:
Für wen ein Kommentar geschrieben ist: als Antwort in Kommentarspalten an die Unentschiedenen, die mitlesen (Standard), oder für die eigenen Leute (in der Oberfläche „Für Gleichgesinnte“).
_Avoid_: Zielgruppe, Modus, Kanal

**Variante**:
Ein Beitrag, der aus einem anderen entstanden ist, weil jemand ihn als Vorlage genommen hat. Er hat einen eigenen Autor und „beruht auf“ dem Original.
_Avoid_: Remix, Kopie, Fassung, Fork

**Thema**:
Ein Eintrag aus einer festen, kurzen Liste, mit dem Aussagen geordnet werden; eine Aussage hat höchstens drei. Schon beim Einwerfen lassen sich bis zu zwei wählen; sie sind ein Fingerzeig für andere und beim Ausformulieren die Vorauswahl für eine neue Aussage. Ändern darf sie danach jede angemeldete Person, die den Nutzungsbedingungen zugestimmt hat, in jeder Stufe wie beim Destillieren, im Fangkorb, in „Meine Einwürfe“ und beim Destillieren. Die Themen einer Aussage ordnet jede angemeldete Person zu oder ändert sie, überall, wo sie zu sehen sind, auch im Beitragsformular bei einer vorhandenen Aussage. Ein Beitrag hat keine eigenen Themen; er steht unter denen seiner Aussage. Freie Schlagworte gibt es nicht. Jedes Thema hat ein Motiv, ein kleines Bild neben seinem Namen (Fluent Emoji wie bei den Meilensteinen, bei Europa eine eigene Zeichnung der Europaflagge); es ist rein dekorativ, der Name steht immer daneben.
_Avoid_: Tag, Topic, Kategorie, Schlagwort

**Album**:
Die eigenen Beiträge in „Meine Antworten“, als volle Karten, ab vier Beiträgen in einklappbaren Abschnitten je Thema der Aussage, auf die sie antworten, meistgenutzte zuerst; Beiträge ohne Thema stehen zuletzt unter „Ohne Thema“; bis drei Beiträge stehen die Karten ohne Abschnitte untereinander. Ein Beitrag, dessen Aussage mehrere Themen hat, steht in jedem dieser Abschnitte. Oben ein Deckel mit einem Satz zur Wirkung aus vorhandenen Zahlen („Deine Antworten wurden 2-mal öffentlich gepostet und 30-mal genutzt, 3-mal diese Woche. Dazu kamen 2 Danke.“), der zur meistgenutzten Antwort führt (Gefüllt = tun, 16.12.2026; vorher eine Zahlenleiste); ohne jede Nutzung steht dort groß die Zahl der Beiträge und Themen. Einen nächsten Meilenstein oder „X von Y“ zeigt das Album nicht (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026). Ab sieben Beiträgen gibt es eine Suche nur über die eigenen Beiträge. Jede Karte trägt klein im Fuß ihr Datum kurz („14. Dez.“), ohne Namen; nur hier, nicht in anderen Listen und nicht in der Karte „gespeichert“ nach dem Absenden (Sebastian 17.12.2026).
_Avoid_: Sammlung, Galerie, Profil

**Zuordnungsart**:
Wie ein Thema an eine Aussage kam: von Hand durch eine Person oder als Vorschlag ohne Menschen (Wartungsskript `themen_vorschlagen.py` für Aussagen ohne Thema). Nur die Zuordnungen von Hand gehen ins Testset; wer die Themen später von Hand setzt, macht daraus eine Zuordnung von Hand. Wer zugeordnet hat und wann, wird nicht gespeichert.
_Avoid_: Quelle, Herkunft (das ist die Angabe, worauf sich ein Beitrag stützt)

**Stichwort**:
Ein gängiger Begriff aus der Kommentarspalten-Debatte, der zu genau einem Thema gehört, etwa „Wärmepumpe“ zu „Energie und Heizen“; jedes Thema hat fünf bis zwölf. Stichwörter hängen nicht an Aussagen, sie sind kein freies Schlagwort: Sie ordnen nur kurze Sucheingaben aus einem bis drei Wörtern einem Thema zu. Dann steht unter der besten Antwort „Alles zum Thema“ mit den meistgenutzten Aussagen des Themas; ohne passende Antwort steht es oben (Entscheidung Maintainer 15.12.2026); der Name des Themas zählt dabei wie ein Stichwort.
_Avoid_: Tag, Schlagwort, Keyword

**Testset**:
Die Zuordnungen von Hand mit dem Text ihrer Aussage, als Datei für Admins. Damit wird geprüft, wie gut spätere Themenvorschläge treffen. Es enthält keine Personendaten; Aussagen aus Suchanfragen gehören nicht dazu.
_Avoid_: Eval-Set, Trainingsdaten, Goldstandard

**Themen-Runde**:
Eine kurze Runde für Angemeldete mit Art.-9-Einwilligung auf `/sortieren`, in der Oberfläche „3 Aussagen einordnen“: drei Aussagen ohne Thema, die mit den meisten Antworten zuerst und ohne die eigenen, je ein bis drei Themen zuordnen; „Passt keins“ zeigt die nächste und speichert nichts. Nach drei zugeordneten kommt ein Abschluss mit „Noch eine Runde?“. Die Zuordnung zählt als von Hand und ersetzt keine vorhandene; gespeichert wird nur sie, nicht, wer sie gewählt hat. Keine Punkte (Entscheidung Maintainer 01.12.2026; Punkte frühestens mit einer neuen Fassung des Spielgefühl-Wortlauts), keine Themenvorschläge. Den Weg dorthin zeigt „Dein nächster Schritt“, solange es mindestens drei Aussagen ohne Thema gibt. Name entschieden am 01.12.2026 (Sachsprache); im Code heißt sie `sortierrunde` (Schalter, Route, Dateien), alle sichtbaren Texte stehen an einer Stelle (`sortierrunde/sortierrunde-texte.ts`).
_Avoid_: Sortier-Runde (früherer Arbeitsname), Quest (bringt hier keine Punkte), Tagesaufgabe, Tagging-Spiel

**Themenvorschlag**:
Ein Thema, das die Themenwahl beim Anlegen einer Aussage oder beim Einwerfen in einer eigenen Zeile „Vorschlag:“ über der Liste anbietet (gestrichelter Chip „+ Thema“, dazu „Übernehmen“), weil der getippte Text den Aussagen mit diesem Thema und seinem Namen nahekommt; höchstens drei, beim Einwerfen zwei. Die Liste selbst hebt nichts hervor. Ein Tipp übernimmt es, in der App wird nichts von selbst gesetzt. Nur das Wartungsskript `themen_vorschlagen.py` setzt Vorschläge ohne Menschen, gekennzeichnet (siehe Zuordnungsart). Beim nachträglichen Zuordnen (Ergebnis- und Detailseite, Admin-Seite) gibt es keine Vorschläge, damit das Testset möglichst unbeeinflusst bleibt. Vorerst aus, bis es etwa 200 Zuordnungen von Hand gibt. Messung in `tests/regression/THEMEN.md` des Semantic-Search-Service.
_Avoid_: Auto-Tagging, Klassifikation, automatische Zuordnung

**Blogbeitrag**:
Eine Neuigkeit zu einem Release, geschrieben als eine Markdown-Datei unter `blog/` nach `blog/_vorlage.md`: Titelbild, 3–5 Neuigkeiten mit je Bild und einem Satz, „Als Nächstes“, höchstens 300 Wörter. Daraus entstehen die Blogseite mit RSS und die Kanalfassungen (Entscheidung 09.12.2026, docs/BLOG.md). Kein Beitrag im Sinne der App: Er steht nicht in der Suche und wird nicht bewertet. Im Code und in Dateinamen kurz „Beitrag“ (`blog_bauen.py`, `beitrag-entwurf.sh`).
_Avoid_: Post, Release Notes, Changelog (das ist die Änderungsliste von `scripts/changelog.sh`)

**Kanalfassung**:
Die Fassung eines Blogbeitrags für einen Kanal, als Abschnitt „## Kanal: …“ in derselben Datei: Mastodon (höchstens 500 Zeichen plus Alt-Texte), Chatbegrünung (eine Zeile plus Thread-Text), Instagram (ein Satz, reine Promo). Sie erscheint nicht auf der Blogseite.
_Avoid_: Social-Media-Text, Teaser

## Nutzung und Bewertung

**Nutzung**:
Ein Kopiervorgang oder das Teilen eines Beitrags durch eine andere Person als seinen Autor. Die Nutzung ist das Hauptmaß dafür, dass ein Beitrag hilft. Sie ist immer echt: Kein Zähler wird vorbelegt oder geschätzt, ein neuer Beitrag beginnt bei 0.
_Avoid_: Usage, Aufruf, Klick

**Entdoppelte Nutzung**:
Die Nutzung, wie sie für Punkte und „Diese Woche oft genutzt“ zählt: höchstens eine je Person (bei Besuchern je Besuchermerkmal), Beitrag und Tag. Der Zähler an der Karte zählt weiter jede Nutzung. Dafür merkt sich Gut gesagt bis zum Tagesende nur einen Prüfwert aus Person und Beitrag, keinen Eintrag, wer welchen Beitrag genutzt hat.
_Avoid_: eindeutige Nutzung, Unique Usage

**Prüfwert**:
Ein Wert, an dem Gut gesagt bis zum Tagesende wiedererkennt, dass dieselbe Person (bei Besuchern dasselbe Besuchermerkmal) denselben Beitrag schon genutzt hat: aus Kennung bzw. Besuchermerkmal, Beitrag und Datum mit einem eigenen Tagesschlüssel berechnet, der nur im Arbeitsspeicher liegt. Auch mit Datenbank und Konfiguration lässt er sich weder auf die Person noch auf den Beitrag zurückführen oder nachrechnen. Nach seinem Tag wird er verworfen; nach einem Neustart zählt eine Nutzung am selben Tag ein zweites Mal. Für ein Konto ohne Art.-9-Einwilligung entsteht keiner (#559); seine Kopien fehlen deshalb in der entdoppelten Nutzung.
_Avoid_: Hash, Fingerabdruck

**Paar-Prüfwert**:
Der Prüfwert der Muster-Hinweise für „ein Konto hat einen Beitrag eines anderen Kontos genutzt“: aus den Kennungen beider Konten mit dem Fensterschlüssel berechnet, ohne Beitrag und Datum, weil er das Fenster von sieben Tagen überdauern muss. Er bleibt sieben Tage nach der letzten Nutzung in dieser Richtung; nach einem Neustart beginnt ein Muster neu. Er entsteht nur, wenn beide Konten eine Art.-9-Einwilligung haben (#559). Mit dem Schalter `muster_stimmen` gibt es ihn mit eigenem Präfix und gleichem Schlüssel auch für „ein Konto hat einem Beitrag eines anderen Kontos zugestimmt“; eine Nutzung trifft nie auf eine Zustimmung. Wie der Prüfwert lässt er sich auch mit Datenbank und Konfiguration nicht nachrechnen.

**Öffentlich gekontert**:
Was eine angemeldete Person nach dem Kopieren mit „Ja, gepostet“ meldet: Sie hat den Text öffentlich als Antwort gepostet. Gezählt wird je Kalenderwoche jede Person einmal, nicht jeder Klick, und ohne den Beitrag; das ist der Nordstern (verschiedene Menschen je Woche, die öffentlich kontern). Gemerkt wird dafür bis Wochenende nur ein Prüfwert aus der Kennung mit einem Wochenschlüssel im Arbeitsspeicher, danach nur die Zahl der Woche. Nur mit Art.-9-Einwilligung, ohne Startkonten, Basisfunktion (#643). Den Link zum eigenen Post fragt Gut gesagt nicht ab.
_Avoid_: geteilt (das ist Nutzung), Conversion

**Meldung ohne Konto**:
Ein Klick auf „Ja, gepostet“ nach dem Kopieren ohne Anmeldung (#799). Gezählt wird je Kalenderwoche nur die Zahl der Klicks, ohne Prüfwert, ohne Beitrag, ohne Adresse; im Browser wird nichts gespeichert. Entdoppelt wird nur auf der offenen Seite: Nach dem Klick fragt die Karte nicht mehr. Meldungen ohne Konto sind keine Menschen: Sie zählen nicht zum Nordstern, nicht zum Gemeinschaftsziel und nicht zu dessen Schwelle, sondern stehen getrennt daneben. Hinter dem Unterschalter `gepostet_ohne_konto`, der nur mit `gepostet` wirkt. Nach dem Dank steht im Kopiert-Kasten der nächste Schritt „Noch eine Aussage? Antwort finden“ (Startseite, Fokus im Suchfeld), darunter leiser der Weg ins Konto mit seinem Gewinn und dem Link „So kommst du zu einem Konto“ auf „Noch kein Konto?“ der Anmeldeseite (mit Schalter `probiermodus` Ausprobieren, Einladung einlösen, Mitglied werden, Warteliste über „Feedback“; ohne Einladung oder Mitgliedschaft gibt es kein Konto). Das ersetzt seit dem 14.12.2026 (Sebastian: „⭐ Sackgasse + Wirkung“, Reise-Review Lücke 1) die Entscheidung Rundgang 2, V13 vom 28.11.2026, nach der dort nur „Schon einen Einladungslink?“ mit Ziel `/einladung` stand; weiter ohne Aufforderung, sich anzumelden.
_Avoid_: anonym gekontert, Besucher-Konter (es zählt keine Person)

**Kampagnenwort**:
Das Wort hinter `?k=` in einem Link oder QR-Code, mit dem jemand Gut gesagt öffnet, etwa `?k=sticker` am Sticker, `?k=bdk` auf der BDK, `?k=karte` auf der Visitenkarte, `?k=technik` am Technik-Flyer oder `?k=g1` für eine Gruppe. Die App liest es einmal beim Start und hält es nur im Arbeitsspeicher, nie im Browser-Speicher. Drei Funktionen hängen daran, je hinter ihrem Schalter (Standard aus): die Begrüßung in der Zeile des Willkommens („Vom Sticker? Probier’s direkt aus – das Beispiel steht schon drin.“, Schalter `k_begruessung`, nur Anzeige), der Gruß zur Sticker-Aktion für die Wörter in `SEMANTIC_SEARCH_K_GRUSS_WOERTER` (eine eigene Zeile unter dem Suchfeld, einmal je geöffneter Seite, Schalter `k_gruss`, nur Anzeige) und die Ankünfte (Schalter `k_ankuenfte`). Im Wort stehen nur Motiv, Stadtteil, Ort-Typ oder Welle, nie ein Name oder ein einzelner Mensch (Jura-Akte 08.12.2026). Gezählt werden nur Wörter der Positivliste in der Konfiguration (`SEMANTIC_SEARCH_K_WOERTER`).
_Avoid_: Kampagnen-ID, UTM, Tracking-Parameter (es folgt keiner Person)

**Ankunft**:
Ein Öffnen der App mit einem Kampagnenwort der Positivliste: einmal je geöffneter Seite +1 auf die Zahl dieses Worts und UTC-Tags (`ankuenfte_je_tag`). Ohne Kennung, Konto, Adresse und Beitrag; nichts verknüpft eine Ankunft mit einer Person oder einem Beitrag (vorläufige Jura-Einschätzung 26.11.2026, Jura-Akte 08.12.2026). Ankünfte sind keine Menschen: Wer den Link weitergibt oder ihn erneut öffnet, zählt erneut (Neuladen nicht: Die App nimmt `?k=` nach dem Lesen aus der Adresse), und wer will, kann die Zahl aufblähen; sie sind nur Richtwerte. Admins sehen die Zahlen der letzten 30 Tage in der Übersicht; nach zwölf Monaten werden sie gelöscht. Schalter `k_ankuenfte`.
_Avoid_: Besucher, Besuch, Conversion (es zählt keine Person)

**Wirkungs-Echo**:
Die Summe „öffentlich gepostet“ je Beitrag, die nur die Autorin sieht, in „Meine Antworten“ und in „Seit deinem letzten Besuch“ als Zuwachs über alle eigenen Beiträge seit dem letzten Besuch (ein Zählerstand am Konto wie bei der Nutzung, kein Zeitpunkt). Sie entsteht, wenn jemand nach dem Kopieren „Ja, gepostet“ meldet und dabei der Beitrag mitgeht; getrennt von der Wochenzahl unter „Öffentlich gekontert“, die keinen Beitrag kennt. Am Zähler stehen nur Beitrag und Summe, keine Kennung, kein Zeitpunkt; entdoppelt je Person, Beitrag und Tag nur im Arbeitsspeicher. Eigene Beiträge und Startkonten zählen nicht. Angezeigt als „3-mal öffentlich gepostet“, nie als Zahl von Menschen. Paket `wirkungs_echo` (#790), zusammen mit dem Danke-Knopf.
_Avoid_: Reichweite, Shares

**Danke**:
Ein Klick auf „Danke an die Autorin“ (wo die Karte den Namen zeigt: „Danke an Anna“, mit dem ersten Wort des Anzeigenamens) nach dem Kopieren; der Knopf steht unter der Aktionsleiste und erscheint erst, wenn der Kopiert-Kasten zu ist (der zeigt seit dem 14.12.2026 nur „Kopiert.“ und „Gepostet?“). Beide bleiben getrennte Handlungen: „Ja, gepostet“ sagt kein Danke. Die Autorin sieht je Beitrag nur die Summe („5 Danke“), nie von wem. Mit Konto höchstens ein Danke je Person, Beitrag und Tag, entdoppelt wie die Nutzung über einen Tages-Prüfwert, nur mit Art.-9-Einwilligung; keine Punkte, eigene Beiträge und Startkonten zählen nicht. Ohne Konto nur mit dem Unterschalter und als Variante B (Jura 09.12.2026): jeder Klick zählt eins am Beitrag, ohne Prüfwert und ohne Besuchermerkmal, der Beitrag steht nur im Body des neutralen Pfads `/api/v1/ereignis`. Paket `wirkungs_echo` (früher Schalter `danke_knopf`), Unterschalter `danke_ohne_konto` (#791).
_Avoid_: Like (das ist eine Stimme), Kudos

**Oft genutzt**:
Ein Beitrag, der in den letzten sieben Tagen (nicht der Kalenderwoche) mehrfach genutzt wurde, gezählt als entdoppelte Nutzung. „Diese Woche oft genutzt“ auf der Startseite zeigt die meistgenutzten zuerst und nur, wenn genug Beiträge oft genutzt wurden; sonst gibt es den Bereich nicht. Gesperrte und gelöschte Beiträge stehen dort nie. Die Schwellen (Mindestnutzung, Mindestzahl, Höchstzahl) sind Stellschrauben und stehen nicht hier: Mindestnutzung und Mindestzahl in der Konfiguration (`SEMANTIC_SEARCH_OFT_GENUTZT_*`, `docs/ARCHITECTURE.md`), die Höchstzahl in `services/oft_genutzt_service.py`.
_Avoid_: Trending, Trend, beliebt, Top-Beiträge

**Frisch aus der Community**:
Der Bereich auf der Startseite mit den neuesten Beiträgen aller vier Typen (Kommentare, Hintergrundinfos, Posts und Bilder, gemischt nach Zeit; Posts und Bilder seit 07.12.2026), für alle sichtbar. Posts und Bilder zeigt er mit genau den Feldern der Suche ohne Konto, auch Angemeldeten: ohne Anzeigenamen. Frisch heißt wie bei der Kachel unter „Seit deinem letzten Besuch“: in den letzten 7 Tagen ergänzt. Ist mindestens einer der neuesten frisch, zeigt er bis zu fünf (mobil drei, darunter mindestens eine Antwort, wenn unter den fünf eine ist); ist keiner frisch, heißt er „Zuletzt ergänzt“ und zeigt die drei zuletzt ergänzten jeden Alters. Leer ist er nie; nur ganz ohne Beiträge steht dort ein Anfang („Hier wächst bald was“), der Weg dazu ist die Kachel „Beitragen“ darunter (Entscheidung 26.11.2026). Neueste heißt nach dem Datum der Karte über alle sichtbaren Beiträge. Gesperrte und gelöschte Beiträge stehen dort nie. Auf der einfachen Startseite (Schalter `start_einfach`) stehen dort ein bis zwei Gespräche, nach Themen gestreut: das neueste und das neueste zu einem anderen Thema (15.12.2026), darunter das Raster.

**Raster** (einfache Startseite):
Die höchstens drei Kacheln (am Handy zwei) unter „Frisch aus der Community“: Antworten aus den neuesten Beiträgen, nach Themen gestreut und die mit hoher Güte zuerst, als dritte eine Anregung (seit 17.12.2026 mit der Themen-Reihe darüber; vorher neun, am Handy sechs, mit zwei Anregungen und einer Kachel „Zum Üben“, die jetzt der Wegweiser trägt). Eine Antwort-Kachel steht als zwei Nachrichten: die Aussage links grau, die Antwort rechts grün mit dem Siegel als Reaktion (16.12.2026). Es hat ein Ende und wiederholt nichts, was weiter oben steht; mit weniger als drei Kacheln gibt es keins (Entscheidung 15.12.2026).
_Avoid_: Feed, Endlosliste

**Fangkorb diese Woche**:
Der Kasten auf der Startseite, auch ohne Konto, direkt vor „Frisch aus der Community“ (seit den Zwei Türen 09.12.2026; vorher weiter oben). Er zeigt in einer Zeile mit dem Korb als Zeichen (seit 09.12.2026 ohne eigenen Titel), wie viele Einwürfe in den letzten 7 Tagen in den Fangkorb kamen und wie viele davon noch auf einen Beitrag warten (offen oder destilliert), dazu Themen ab drei Einwürfen je Thema. Verworfene Einwürfe zählen nicht mit, weder insgesamt noch je Thema. Nur grobe Zahlen: 1 und 2 heißen „einige“, 3 bis 9 genau, ab 10 gerundet („rund 10“); zwischen 3 und 9 sieht, wer zuschaut, also jeden neuen Einwurf. Im Themen-Chip steht unter 10 keine Zahl, nur das Thema, ab 10 gerundet wie oben (Jura, 08.12.2026). Nie ein Satz, Zitat, Link oder Name aus einem Einwurf (Entscheidung 07.12.2026). Mit Konto führt er zum Fangkorb; ohne Einwürfe in der Woche gibt es ihn nicht.

**Satz-Feed**:
Sätze aus dem Fangkorb ohne Namen im Kasten „Fangkorb diese Woche“, auch ohne Konto (Schalter `satz_feed`, Jura-Akte 08.12.2026). Ein Satz erscheint nur, wenn seine Autorin ihn unter dem eigenen Satz mit „Ja, ohne Namen auf die Startseite“ freigegeben hat (eine Einwilligung je Satz, keine Runde für alle); fremde Sätze haben keinen Knopf. Ändert sie den Satz, fällt die Freigabe weg; „Von der Startseite nehmen“ nimmt ihn jederzeit herunter. Gezeigt werden nur Satz, Themen, Netzwerk als Wort und das Alter in Tagen, nach einer Wartezeit (Standard 24 Stunden) höchstens sieben Tage, je Einwurf der zuerst freigegebene Satz und höchstens sechs; nie Name, Link, Bild-Link oder Text aus dem Einwurf. Ein gemeldeter Satz verschwindet, bis die Meldung abgewiesen ist. Admins sehen alle freigegebenen Sätze schon in der Wartezeit (Moderation, „Startseite“); „Aus dem Feed nehmen“ nimmt einen Satz mit einem Grund dauerhaft heraus, auch ohne Meldung und auch neu geschrieben; die Autorin liest den Grund mit ihren Rechtsbehelfen am Satz, im Fangkorb bleibt er. Ein Satz, der den Hinweis des Einwurfs übernimmt, lässt sich nicht freigeben und erscheint nie. Die Wartezeit beträgt mindestens 24 Stunden. Ein Widerruf der Art.-9-Einwilligung hebt alle Freigaben auf. Der Feed steht im Kasten und damit nur in Wochen mit Einwürfen. Wer angemeldet eine Person blockiert hat, sieht ihre Sätze hier nicht (Schalter `blockieren`, siehe „Blockieren“).
_Avoid_: Aktivitäts-Feed (das ist „Frisch aus der Community“), Satz veröffentlichen

**Stimme**:
Die Zustimmung oder Ablehnung einer angemeldeten Person zu einem Beitrag. Ein Qualitätssignal, keine Nutzung. Sie gilt der Behauptung im Titel: Ändert die Autorin den Titel so, dass er nach der NLI-Stufe etwas anderes behauptet, verfallen die Stimmen, ebenso bei einem ganz anderen Text (nur mit der Prüfung auf dieselbe Aussage); kleine Korrekturen, Ergänzungen und Umformulierungen lassen sie stehen. Ein geändertes Urteil im Text (Gegenteil, anderer Standpunkt) erkennt die Prüfung nicht.
_Avoid_: Vote, Like, Daumen

**Merkmal**:
Eine Eigenschaft einer Aussage oder eines Beitrags, auf der Aussageseite und der Seite eines Beitrags (`/beitrag/…`, Schalter `detail_netz`). Wie auf einer Sammelkarte: Merkmale der Art (Thema, Typ, Stil, Form) sind farbige Abzeichen mit einem Symbol, Zahlen (Güte, Nutzung, Herkünfte, Länge, Antworten) stehen darunter in einer Werteleiste; höchstens drei Abzeichen und vier Werte auf einen Blick, der Rest hinter „Mehr“ (Sebastian 08.12.2026); jeder Wert zeigt mit einem dezenten Pfeil, dass er antippbar ist (17.12.2026, statt der Zeile „Antippen erklärt ein Merkmal …“, die nur noch Screenreader hören). Ein Klick erklärt ein Merkmal und sagt, woher es kommt: ✋ von Menschen zugeordnet (Thema, Typ, Stil), 📐 aus einer festen Regel ohne KI (pauschal, als Frage, Güte) oder 📈 gezählt (Antworten, Länge, Herkünfte, Nutzung, Nachfrage). Automatisch erkannte Merkmale (✨) gibt es noch nicht; Masche, Tonlage und Bedürfnis kommen erst von Hand, automatisch erst nach Messung und rechtlicher Prüfung (Entscheidung Sebastian 08.12.2026). Merkmale nennen nie Personen; „aus dem Fangkorb“ steht ohne Namen und nur als Ja/Nein: Mehr aus dem Fangkorb (Text des Einwurfs, Zeitpunkt, Kette) geht vorher zu Jura (Jura 08.12.2026). Die Zahl der Suchen heißt wahr „rund N-mal ohne Antwort gesucht“ (Schalter `detail_netz_gesucht`), denn gezählt werden nur Suchen ohne Treffer. Auf der Seite eines Beitrags stehen sie rechts als „Auswertung dieser Antwort“ (Entwurf A, Sebastian 17.12.2026): ein Zettel mit Lasche zur Karte, darin die Herkünfte als Liste (Domain als Link, Titel aus der Beschreibung der Herkunft, je Zeile „Link kaputt?“), „Gemessen“ mit Güte, Nutzung und „mit einer Frage“ (erkennt eine Regel) und gestrichelt abgetrennt das Etikett, nur der Stil mit „von <Name> gewählt“ (ohne Anmeldung „beim Schreiben gewählt“). Die erste Zeile unter „Herkünfte“ sagt „Entstanden aus einem Fundstück“, mit Link zum Fund, solange es ihn gibt und nur angemeldet (Sebastian 17.12.2026; vorher stand es im Etikett). Das Etikett ist gewählt, nicht gemessen, und hat darum eine eigene kurze Erklärung ohne „Woher“. Herkunftszeile und Stil-Chip fallen dort auf der Karte weg, und der Name steht voll („Lena aus der Community · 14. Dez. 2026“); auf Karten in Listen bleibt er klein.
_Avoid_: Badge, Tag, Label

**Netz**:
Auf der Aussageseite und der Seite eines Beitrags (`/beitrag/…`, Schalter `detail_netz`) vor allem zum Finden anderer Antworten, als **Sternbild je Aussage** (Entscheidung Maintainer 16.12.2026): die Aussage in der Mitte, ihre Antworten als ihr Sternbild darum, die meistgenutzten zuerst (ab oben im Uhrzeigersinn) und größer (Größe = Nutzung, Form = Art); die Beitragsseite zeigt das Sternbild ihrer Aussage mit dem Beitrag darin deutlich hervorgehoben (Ring, fette Schrift, `aria-current`), auch wenn er wenig genutzt ist. Ähnliche Aussagen, gleiches Thema und Varianten stehen nur angedeutet als blasse kleinere Sterne am Rand. Verbindungen gibt es nur aus vorhandenen Daten: **Antwort** (Beitrag antwortet auf Aussage), **Variante** (beruht auf), **ähnlich** (ähnliche Aussagen wie unter „Nicht dabei?“) und **gleiches Thema** (meistgenutzte Aussagen eines gemeinsamen Themas). Jede Art hat eine eigene Linie (durchgezogen, doppelt, gestrichelt, gepunktet), nicht nur eine Farbe; darunter erklärt eine leise **Zeichenerklärung** in Textgröße die Linien, die gerade im Bild sind, nicht klickbar (bis 17.12.2026 eine Legende als Filter; seitdem ist der Zoom der einzige Regler); Aussagen sind Kreise, Beiträge Quadrate. Die Liste der weiteren Antworten steht auf der Seite selbst (Aussageseite „Weitere Antworten“, Beitragsseite „Weitere Antworten zu dieser Aussage“), nicht noch einmal im Netz; Zeiger oder Fokus auf einer Zeile hebt ihren Punkt im Netz hervor. Antippen (oder Enter) hebt einen Punkt mit seinen Verbindungen hervor und dimmt den Rest, eine kleine Karte mit Titel und „Öffnen“ führt weiter; das zweite Antippen öffnet ebenso, Escape oder ein Tipp ins Leere hebt auf. Zwischen Aussage und ihren Antworten wechselt dabei nur die Hervorhebung; ein Nachbar rückt in die Mitte, die Seite lädt ohne Neuaufbau nach, das Netz bleibt an seiner Stelle, Zurück und Vor stellen Stelle und Fokus wieder her. Das Netz wählt aus statt alles zu zeigen (**semantischer Zoom**): Der **Maßstab** (der Zoomfaktor, eingepasst 1×) bestimmt die **Detailstufe**, sechs Stufen in drei **Zoomebenen**, je fein und grob. Zoomebene 1 (ab 1× fein, ab 0,78 grob) ist das Sternbild, am Handy bis 6, am Desktop bis 8 Antworten und 4 bzw. 6 Nachbarn; grob trägt nur die meistgenutzte Antwort ihren Titel. Zoomebene 2 (ab 0,6 fein, ab 0,45 grob) ist die Nachbarschaft mit weiteren Nachbarn außen, weiteren Antworten innen und Themen als Regionen, die Antworten nur noch als Punkte; fein bleiben sie antippbar (der Titel steht dann in der Karte), und ohne Nachbarn endet das Herauszoomen dort. Zoomebene 3 (der ganze Himmel) ist nur benannt, dafür fehlen Daten. Die Stufe ändert nur die Darstellung, nie die Lage; der Wechsel blendet weich über (mit weniger Bewegung sofort). Liegen draußen weitere Nachbarn oder Antworten, deutet ein stummer blasser Punkt am Rand es ohne Zahl an; er zoomt eine Zoomebene heraus („Weiter herauszoomen“), wo sie bedienbar sind. Knöpfe und Tasten + − 0 gehen unter 1× je eine Stufe, darüber um den Zoomfaktor; das Mausrad erst nach einem Klick ins Netz. Knoten und Schrift skalieren nicht mit; ab 1,5× ist **Ring 2** (die Nachbarn der Nachbarn, blass dahinter; nicht dasselbe wie Zoomebene 2) beschriftet und bedienbar. Am Desktop (ab 1024 px) ist die Bühne höher und die Ringe weiter. Der Weg durch das Netz bleibt nur im Speicher des Tabs. Die Lage folgt der Nähe: Nahes steht dichter an der Mitte und hat eine kräftigere Linie, Verwandtes liegt nebeneinander, Nachbarn mit gemeinsamem Thema tragen einen zarten Hof; gleiche Daten ergeben immer dasselbe Bild. Auf der einfachen Startseite steht dasselbe volle Netz als Abschluss ganz unten, um die Aussage der Woche (oder, fehlt sie, die Aussage des ersten Gesprächs), erst geladen, wenn es fast in Sicht ist; ohne Knopf darunter: Ein Punkt öffnet nach dem Hervorheben seine Seite, die Mitte die Aussageseite. Darüber steht leise „Tipp einen Stern an“; wird das Netz zum ersten Mal zur Hälfte sichtbar, leuchtet die Mitte einmal sanft auf (mit weniger Bewegung nur der Satz; 17.12.2026). Ohne Antwort darauf entfällt es.
_Avoid_: Graph, Netzwerk, Mindmap

**Nähe**:
Wie nah sich zwei Knoten im Netz stehen, von 0 (fern) bis 1 (fast gleich). Sie wird bei jedem Aufruf aus dem berechnet, was es schon gibt: vor allem dem Kosinus der Einbettungen (dasselbe Maß wie die Suche, auf die Spanne gestreckt, in der das Modell unterscheidet), dazu dem Anteil gemeinsamer Themen und einem Zuschlag für eine direkte Verknüpfung (Antwort, Variante). Fehlt ein Teil (Beiträge haben keine Themen), zählt der andere allein; fehlt beides, gilt eine Grundnähe je Art der Verbindung. Jede Verbindung im Netz trägt ihre Nähe; dazu kommen wenige **starke Paare** zwischen Nachbarn ohne eigene Verbindung, die im Bild zusammenrücken, ohne Linie. Nur gezeigte, sichtbare Knoten fließen ein; gespeichert wird nichts.
_Avoid_: Ähnlichkeit (das ist die Kante „ähnlich“), Score, Distanz

**Siegel**:
Das Zeichen auf einer Karte, das die Güte eines Beitrags zeigt: die kleine Fassung des Logos, eine Sprechblase mit Daumen. Ohne Güte ist es grau und waagrecht; mit steigender Güte dreht der Daumen nach oben und wird über Gelb tannengrün. Nach unten zeigt es nie, rot wird es nie. Glanz ist ein eigenes Abzeichen am Siegel, keine Stufe der Güte, und kann bei jeder Güte auftreten: Der Beitrag hat viel Wirkung (ab 25 Nutzungen am Zähler der Karte, auch für Besucher, #351). Eine Krone für die Person trägt das Siegel nicht mehr: Sie beschrieb die Autorin, nicht den Beitrag (Entscheidung 14.11.); die Meilensteine stehen als Abzeichen am Anzeigenamen. Das Siegel ist kein Knopf: Stimmen gibt man über die Stimm-Knöpfe, runde Knöpfe mit schlanken Umriss-Daumen ohne Sprechblase (#641). Auf den Antwortkarten im Raster der einfachen Startseite steht kein Siegel, sondern ein fester grüner Daumen als Reaktion an der rechten unteren Ecke der Antwortblase, in jeder Karte gleich und ohne Güte (Tester 17.12.2026: „warum ist der Daumen mal so, mal so“).
_Avoid_: Badge, Qualitätsdaumen

**Güte**:
Die Zahl hinter dem Siegel, 1 bis 10, aus prüfbaren Kriterien und den Stimmen anderer. Der Teil aus den Kriterien heißt **Kriterienanteil**; beim Schreiben liefert ihn das Gegenlesen, auf der Karte dasselbe Gegenlesen ohne die Aussage (ohne die Regel zu übernommenen Schlüsselwörtern, denn ein Beitrag kann auf mehrere Aussagen antworten). Stimmen anderer zählen erst ab einer Mindestzahl verschiedener Stimmender, ohne Startkonten und ohne die eigene Stimme; ihr Anteil an der Güte wächst mit ihrer Zahl, bleibt aber begrenzt. Die App erklärt das so: Die Güte startet mit dem Gegenlesen als erster Einschätzung, und je mehr Menschen bewerten, desto mehr zählt ihr Urteil. Ein Beitrag ohne Daten hat keine Güte, er ist „neu“. Die Nutzung zählt nicht hinein.
_Avoid_: Stufe (die hat ein Einwurf), Score, Qualität, Punkte

**Gegenlesen**:
Das Lesen eines Beitrags beim Schreiben gegen feste Regeln, ohne generative KI: Verneinung am Anfang, übernommene Schlüsselwörter der Aussage, lange Sätze, Wörter aus der Liste „statt X sag Y“, Passiv, lange zusammengesetzte Wörter, Gedankenstriche, Parteistimme, ein Titel als Frage (nur bei behauptenden Titeln, Kommentar und Hintergrundinfo; es zählt nur das Fragezeichen am Ende) und Zahlen ohne Herkunft (nur im Formular mit Herkunftsfeld; die Karte prüft diese Regel nicht, sie kennt die Herkunft beim Gegenlesen nicht). Dazu fünf Regeln zum Inhalt aus der Gegenlesen-Messung an 535 KI-Inputs (19.11.2026): ein Scheinbeleg („Studien zeigen“ ohne Ziffer, Jahr oder genannte Quelle im selben oder nächsten Satz), eine Herkunft ohne Fundstelle (nur eine Startseite oder ein lokaler Pfad; zählt wie eine fehlende Herkunft und ersetzt bei Zahlen deren Anmerkung, nur im Formular), ein Erlebnis ohne Platzhalter („mein Nachbar“, „bei uns im Dorf“ außerhalb von „[Hier …]“; ohne Abzug), Häme („Aber klar, …“, 🙄) und eine Floskel am Satzanfang („Im Alltag zeigt sich, dass …“). Mit dem Schalter `gegenlesen_ton` (#897) kommen zwei Regeln zum Ton dazu: Fragen statt Argument (im Text mindestens zwei Fragen, die mindestens ein Drittel der Sätze ausmachen, oder er besteht nur aus Fragen und endet mit einer; Fragen im Zitat, im Platzhalter und das „?“ in Links zählen nicht) und ein Urteil über das Gegenüber („du“, „dir“ oder „dich“ höchstens fünf Wörter von einem Wertungswort der Liste `urteil.yaml` wie „weltfremd“, nicht direkt nach „nicht“ oder „kein“). Beim Zweck „Für Gleichgesinnte“ ziehen die Parteistimme und Fragen statt Argument nicht ab, Häme zählt nur, wenn sie die angesprochene Person trifft („du“, „dein“), und das Urteil über das Gegenüber zählt immer. Es läuft etwa eine Sekunde nach der letzten Eingabe, nur die schreibende Person sieht das Ergebnis, und Speichern geht immer. Aus seinen Anmerkungen folgt der Kriterienanteil der Güte, den das Siegel unter der Vorschau zeigt. Erst danach kommt eine KI-Hilfe.
_Avoid_: Prüfung, Lektorat, Check, Validierung

**Anmerkung**:
Was das Gegenlesen an einem Beitrag beim Schreiben findet, je Regel höchstens eine, mit einem Satz dazu, wie es besser geht. Die meisten ziehen von der Güte ab; das Erlebnis ohne Platzhalter und die Parteistimme sowie Fragen statt Argument bei Gleichgesinnten sind Anmerkungen ohne Abzug. In der Oberfläche heißen sie „Tipps“ (Zeile „Gegenlesen: 2 Tipps“), daneben nennt das Gegenlesen eine erfüllte Regel als Stärke („💪 Setzt eigene Begriffe“).
_Avoid_: Hinweis (das ist der Freitext an einem Einwurf; der CC0-Hinweis steht über dem Absende-Knopf), Warnung, Fehler

**Sprachhinweis**:
Der Satz über dem CC0-Hinweis eines Beitragsformulars oder unter einer neuen Aussage, wenn der Text ab fünf Wörtern offenbar nicht deutsch ist; Gut gesagt ist auf deutsche Texte ausgelegt. Er erscheint etwa eine Sekunde nach der letzten Eingabe, sperrt nichts und zählt nicht in die Güte. Suchanfragen und vorhandene Aussagen bekommen keinen. Er ist keine Anmerkung des Gegenlesens und nicht der Hinweis an einem Einwurf.
_Avoid_: Sprachwarnung, Sprachprüfung, Spracherkennung (das ist das Werkzeug dahinter)

**Kürzungsvorschlag**:
Eine Kurzfassung, die das Formular auf Klick aus den eigenen Sätzen eines Kommentars vorschlägt, der länger ist als die Kurzfassung sein darf, ohne generative KI: Die zentralen Sätze bleiben, Einschübe (Klammern, Gedankenstriche, Appositionen) fallen weg; Relativsätze, Verneinungen und Zahlen bleiben stehen, und ein Satz mit Verneinung fällt nie weg. Er besteht nur aus Wörtern des Originals in ihrer Reihenfolge und formuliert nichts um. Die Person übernimmt oder verwirft ihn; nichts wird automatisch ersetzt, und gespeichert wird er erst mit dem Kommentar.
_Avoid_: Zusammenfassung, KI-Vorschlag (der kommt von einem Sprachmodell), Zuschnitt

**Meldung**:
Der Hinweis einer Person an die Admins, dass ein Beitrag problematisch ist; auch eine Aussage lässt sich so melden (Aussagekarte), ein Admin kann sie dann endgültig entfernen. Eine Meldung ist offen, bearbeitet oder abgewiesen; sie selbst ändert am Beitrag nichts, erst ein Admin kann ihn sperren. Bearbeitete und abgewiesene Meldungen werden nach ihrer Löschfrist gelöscht. Offene bleiben, bis ein Admin sie bearbeitet oder ihr Beitrag endgültig entfernt wird; dann gelten sie als bearbeitet. Melden auf der Plattform einer Aussage ist keine Meldung. Wer meldet, gibt die Erklärung guten Glaubens ab und kann Name und E-Mail-Adresse angeben; beides sehen nur Admins. Verlangt die Person Auskunft oder Löschung, findet ein Admin ihre Meldungen über genau diese Angaben; Löschen entfernt erledigte Meldungen ganz, offene behalten Grund und Beschreibung ohne Name, E-Mail-Adresse und Tagespseudonym. Eine E-Mail-Adresse braucht es nur für die Mails an die Person: Den Eingang bestätigt die App sofort und, mit Adresse, auch eine Mail; die Entscheidung über die Meldung (gesperrt, abgewiesen oder Beitrag entfernt) samt den Möglichkeiten, dagegen vorzugehen, kommt per Mail, sobald ein Admin entscheidet oder der Beitrag endgültig entfernt wird. Beim Abweisen und Sperren kann der Admin der Person mit Adresse zusätzlich eine eigene Nachricht schreiben (vorbelegt, editierbar, ohne Angaben über andere); sie steht an der Meldung, geht mit ihr und ist getrennt von der Begründung an den Autor. In der Moderation steht aufgeklappt die ganze Beschreibung der Meldung. Ohne eingerichteten Mailversand teilt ein Admin sie per Hand mit.
_Avoid_: Report, Flag, Beschwerde

**Hinweis geben**:
Der eine Eintrag mit Fahne (🚩) klein am Ende der Meta-Zeile jeder vollen Beitragskarte und im Fuß der Aussagekarte, für alle sichtbar, auch ohne Konto (seit 16.12.2026; vorher „Melden“ dort und „Passt nicht zu meiner Suche“ im ⋮-Menü). Er fragt „Was ist los?“ mit drei Wahlen: „Fehler oder Idee zur Verbesserung“ (ein Freitext, gespeichert als Feedback mit dem Inhalt, siehe Feedback; keine Meldung, nicht in der Moderation; unter dem Feld führt „Geht es um einen Verstoß gegen Regeln oder Recht? Dann hier melden.“ in den Meldeweg; danach „Danke! Die Redaktion schaut sich das an.“), nur auf der Trefferseite „Passt nicht zu meiner Suche“ (die Suchrückmeldung) und „Verstößt gegen Regeln oder Recht (melden)“ (der Melde-Dialog, unverändert; siehe Meldeweg). Anlass: Wer einen Fehler im Titel zeigen wollte, kam mangels anderem Weg als Meldung „Unangemessener Inhalt“ in die Moderation. Nennt ein Hinweis einen Rechtsverstoß, bearbeitet ein Admin ihn wie eine Meldung (Jura 16.12.2026). An Anregungen und Sätzen der Startseite heißt der Knopf weiter „Melden“. Im Code die Feedback-Kategorie `hinweis`. Einen zweiten Einstieg hat das Formular beim Weiterschreiben (Variante): Der Hinweis oben „Deine Variante von „…“, unter deinem Namen. Das Original bleibt. Fehler im Original?“ endet mit dem Link „Hinweis geben“, der denselben Dialog für das Original öffnet (17.12.2026). Einen dritten hat jede Herkunft in der Auswertung auf der Seite eines Beitrags: „Link kaputt?“ öffnet denselben Dialog gleich bei „Fehler oder Idee zur Verbesserung“ mit dem Text „Link geht nicht: <Domain> – <Titel>“; gespeichert wird er wie jeder Hinweis, geprüft wird der Link dabei nicht (17.12.2026).
_Avoid_: Rückmeldung (das ist die Nutzung der eigenen Beiträge), Melden (das ist nur die dritte Wahl), Hinweis (das ist der Freitext am Einwurf)

**Meldeweg**:
Wie eine Person einen Beitrag meldet: über „Hinweis geben“ und dort „Verstößt gegen Regeln oder Recht (melden)“ an der Beitragskarte (bis 16.12.2026 „Melden“), auch ohne Konto, oder per E-Mail an die Funktionsadresse aus dem Impressum (Abschnitt DSA-Kontaktstelle, Art. 11/12, mit den Meldungen nach Art. 16). Seit dem Schalter-Umbau steht „Melden“ klein am Ende der Meta-Zeile der Karte, und der Fuß jeder Seite führt mit „Kontakt“ zum Abschnitt DSA-Kontaktstelle im Impressum (bis zum Rundgang 28.11. „Melden & Kontakt“ mit einem Absatz samt Adresse); wie man über die Karte meldet, sagt die Hilfe. Seit 09.12.2026 ist der Eintrag im Fuß der einzige Meldeweg an der Beitragskarte, für alle sichtbar; den Eintrag „Inhalt melden“ im ⋮-Menü gibt es nicht mehr. Seit 16.12.2026 heißt er „Hinweis geben“ (siehe dort).
_Avoid_: Beschwerdeweg, Report-Link

**Erklärung guten Glaubens**:
Was jede Person beim Melden ankreuzt: dass sie in gutem Glauben davon überzeugt ist, dass ihre Angaben richtig und vollständig sind (Art. 16 Abs. 2 lit. d DSA). Ohne sie gibt es keine Meldung über die App; ältere Meldungen tragen sie nicht.
_Avoid_: Bestätigung, Einverständnis, Zustimmung (das ist der CC0-Hinweis)

**Meldegrund**:
Warum jemand einen Beitrag meldet, gewählt aus einer festen Liste: Spam oder unerwünschte Werbung, Unangemessener Inhalt, Erfunden oder sachlich falsch, Dublette, Rechtswidriger Inhalt, nur an Posts „Original ist rechtswidrig“, Andere. „Erfunden oder sachlich falsch“ ist der Grund für erfundene Erlebnisse oder Zahlen; „Dublette“ heißt, dass der gemeldete Beitrag einem vorhandenen fast gleicht. Was genau nicht stimmt, schreibt die Person in die Beschreibung der Meldung; bei „Rechtswidriger Inhalt“ und „Original ist rechtswidrig“ muss sie dort begründen, warum (Art. 16 Abs. 2 lit. a DSA), bei den anderen Gründen ist die Beschreibung freiwillig. Der Meldegrund „Rechtswidriger Inhalt“ ist nicht der gleichnamige Sperrgrund: Ob ein Beitrag wirklich rechtswidrig ist, entscheidet erst ein Admin.
_Avoid_: Kategorie, Report-Grund

**Feedback**:
Was eine Person dem Team über Gut gesagt selbst mitteilt, über den Knopf „Feedback“: ein Freitext und, wenn sie eine Antwort will, eine Kontaktangabe (Pflicht nur beim Wunsch nach einer Einladung, siehe Warteliste). Es betrifft die App, nicht einen einzelnen Beitrag (das ist eine Meldung), und trägt keinen Bezug zum Konto. Ausnahme: Über „Hinweis geben“ → „Fehler oder Idee zur Verbesserung“ an einer Karte kommt Feedback mit dem Beitrag oder der Aussage, um die es geht (Kategorie `hinweis`, ohne Kontakt); Admins sehen es in der Feedback-Liste als „Hinweis zu …“ mit Link. Nur Admins lesen es. Feedback ist offen, bis ein Admin es als erledigt markiert; das lässt sich zurücknehmen. Nach der Frist im Löschkonzept wird es gelöscht, offen oder erledigt; vorher kann ein Admin es einzeln löschen. Für die Startphase gibt es auf der Startseite (Basisfunktion mit Not-Aus) zusätzlich den Knopf „Was hat dich gestört?“: dasselbe Formular mit der Kategorie „gestört“ (im Code `gestoert`), nur Freitext ohne Kontakt und mit dem Hinweis „Bitte keine Namen oder Daten anderer.“; diese Einträge werden am 31.12.2026 alle gelöscht, und ab dann nimmt der Knopf keine mehr an.
_Avoid_: Kontaktformular, Rückmeldung (in `docs/VISION.md` die Rückmeldung zur Nutzungsstatistik der eigenen Beiträge), Ticket

**Suchrückmeldung**:
Was eine Person auf der Ergebnisseite über die Treffer ihrer Suche sagt: „Passt nicht zu meiner Suche“ in „Hinweis geben“ an einer Trefferkarte (bis 16.12.2026 im ⋮-Menü) oder einmal im Kasten „Nicht dabei?“ unter allen Treffern „Sag uns Bescheid“, dazu auf Wunsch ein kurzer Text (höchstens 300 Zeichen). Gespeichert wird, was die Seite gezeigt hat (Suchtext, erkannte Aussage, Themenfilter, die gezeigten Treffer in ihrer Reihenfolge mit Gruppe und Rohscore), der markierte Treffer oder „nichts passend“, der Text und der Tag; kein Bezug zum Konto, auch ohne Anmeldung möglich. Anders als Feedback betrifft sie eine bestimmte Suche, anders als eine Meldung keinen Fehler am Beitrag selbst: Ein Treffer kann gut sein und trotzdem nicht zur Suche passen. Admins lesen sie in der Liste „Unpassende Treffer“, markieren sie als erledigt (umkehrbar) oder löschen sie einzeln; nach 90 Tagen wird sie gelöscht. Basisfunktion mit Not-Aus `suche_rueckmeldung`; in der Datenschutzerklärung „Rückmeldung zur Suche“.
_Avoid_: Feedback (das ist der Knopf „Feedback“), Meldung (die betrifft den Beitrag), Bewertung

**Dublette**:
Ein neuer Beitrag, der einem vorhandenen desselben Beitragstyps fast gleicht; ein Kommentar ist keine Dublette einer Hintergrundinfo, auch wenn beide denselben Punkt machen. Die Person sieht den vorhandenen und entscheidet, ob sie ihm zustimmt oder trotzdem speichert; ist der vorhandene ihr eigener, nimmt sie ihn, statt zuzustimmen. Antwortet der Beitrag auf eine Aussage, wird erst nach dieser Entscheidung mit ihr verknüpft: beim Nehmen der vorhandene, bei „Trotzdem speichern“ nur der neue; ein fremder vorhandener nie. Kommt der Beitrag aus dem Fangkorb, wird der Einwurf beim Zustimmen oder Nehmen mit dem vorhandenen verknüpft: Er ist damit ausformuliert, Autor des vorhandenen bleibt dessen Autor.
_Avoid_: Duplikat, Doppelung

**Unbeantwortete Aussage**:
Eine Aussage ohne Kommentar, auch eine, nach der mindestens zwei Personen ohne Treffer gesucht haben; stammt sie aus einer noch unbeantworteten Suchanfrage, erst nach Freigabe in der Vormoderation. Mitwirkende sehen sie in „Hier fehlt eine Antwort“ und dürfen dort Aussagen auch vorab anlegen. Sobald ein sichtbarer Kommentar an ihr hängt, ist sie beantwortet und verschwindet von der Liste, auch wenn ihre Suchen ohne Treffer noch gezählt sind; ein gesperrter oder gelöschter Kommentar zählt nicht. In der Oberfläche heißt sie „Aussage ohne Antwort“ („3 Aussagen ohne Antwort“); die Seite selbst heißt weiter „Hier fehlt eine Antwort“. Im Code heißt sie teils noch `brachflaeche`.
_Avoid_: Offene Aussage (offen ist eine Stufe eines Einwurfs), Wunsch, Anfrage, Spruch ohne Antwort, Lücke (nur noch im Ausruf „Lücke zu“), Brachfläche

**Themen-Reihe** (einfache Startseite):
„Worum geht’s?“ direkt unter der Suche (Entwurf start-karten V1, Entscheidung Maintainer 17.12.2026): fünf Themen als flache weiße Kacheln mit Motiv und Name, am Handy 3 × 2 mit „Alle Themen“ als sechster, ab 900 px eine Reihe. Die fünf sind die Themen mit den meisten Antworten aus der Gartenansicht, sonst die feste Liste Klima, Energie und Heizen, Migration, Soziales, Verkehr. Ein Tipp sucht nach dem Namen wie eine Kachel der Gartenansicht (Treffer, darunter „Alles zum Thema“); „Alle Themen“ öffnet die Gartenansicht. Keine Kachel ist gefüllt: Das eine Ziel oben bleibt das Ziel (siehe Hervorhebung).
_Avoid_: Kategorien, Tags, Schlagworte

**Gartenansicht**:
Die Seite „Themen im Überblick“ (#783): je Thema eine Kachel mit Motiv und Name, der Zahl der Antworten (sichtbare Kommentare) und der Zahl der unbeantworteten Aussagen, für alle. Besucher sehen nur Zahlen; den Wortlaut zeigt weiter nur „Hier fehlt eine Antwort“. Die Oberfläche spricht Sachsprache („Thema“, „Antworten“, „ohne Antwort“), der Garten ist nur Deko (🌱, Keim, Pflanzen-Avatare, „ein Stück grüner“; Entscheidung 01.12.2026). Die Code-Namen `garten`, `Beet` und `brachflaeche` bleiben intern; einzige Ausnahme ist „im Beet“ im Satz zur geschafften Team-Quest (siehe Team-Quest). Basisfunktion.
_Avoid_: Lagekarte, Karte, Dashboard

**Nächster Schritt**:
Die Karte „Dein nächster Schritt“ auf der Startseite (#789): genau ein Vorschlag aus dem eigenen Stand (einwerfen, bewerten, eine unbeantwortete Aussage beantworten, eine Kurzfassung ergänzen, im Fangkorb Funde anderer weiterbringen; dafür nur die Zahl wartender Einwürfe, ohne Namen; mit dem Schalter `sortierrunde` die Themen-Runde), ohne Frist und ohne Zähler. Wegklicken zeigt den nächsten Vorschlag; das merkt sich nur der Browser für sieben Tage. Wer alle weggeklickt hat, holt sie über die Kachel „Nächster Schritt · Vorschlag holen“ in „Seit deinem letzten Besuch“ zurück; der Klick löscht den Eintrag im Browser (Rundgang 28.11.). Den Vorschlag „suchen“ des Servers zeigt die Karte seit den Zwei Türen (09.12.2026) nie: Das Suchfeld steht in der Tür „Antwort finden“. Basisfunktion.
_Avoid_: Tagesaufgabe, Quest (eine Quest ist eine gestellte Aufgabe mit Punkten), Mission

**Suchanfrage**:
Der Text, mit dem jemand nach passenden Beiträgen sucht. Keine Aussage, aber häufige Suchanfragen ohne Treffer zeigen, welche Aussagen noch Antworten brauchen.
_Avoid_: Query, Suchbegriff

**Testeingabe**:
Eine Suchanfrage, die nur ausprobiert, grüßt oder nach der App fragt: die ganze Eingabe ist, klein geschrieben und ohne Satzzeichen am Ende, genau ein Wort der Liste („test“, „hallo“, „hilfe“, „was ist das“ …; im Code `TESTEINGABEN`), dazu nur Ziffern oder ein einzelnes wiederholtes Zeichen ab drei Zeichen („1234“, „xxxx“) und eine Eingabe nur aus Satzzeichen („?“). Statt Treffern zeigt die Ergebnisseite eine freundliche Karte mit einem zufälligen Text und einem Beispiel zum Suchen. Gesucht wird nicht: Es entsteht keine Aussage, keine Suche ohne Treffer und kein Suchereignis, und nichts landet in „Hier fehlt eine Antwort“. Steht das Wort nur in einer längeren Eingabe („Testergebnis Corona“), wird normal gesucht.
_Avoid_: Spam, Unsinnseingabe, Leersuche

**Vormoderation**:
Die Prüfung einer unbeantworteten Suchanfrage durch das Moderationsteam (die Admins), bevor andere sie sehen (Entscheidung des Maintainers vom 13.11.2026). Erreicht eine Aussage aus einer Suchanfrage, auf die noch niemand geantwortet hat, die Schwelle der Suchen ohne Treffer, steht sie in der Moderation unter „Suchanfragen“; das Moderationsteam gibt sie frei oder lehnt sie ab, etwa wenn der Text Namen Dritter enthält. Für alle anderen sichtbar ist sie nur über der Schwelle und freigegeben; eine ungeprüfte oder abgelehnte bleibt unsichtbar. Sie gilt dann auch nicht als dieselbe Aussage, wenn jemand den gleichen Text als Aussage anlegt oder beantwortet: Es entsteht eine neue Aussage mit dessen Wortlaut, nur eine weitere Suche landet weiter auf ihr. Eine freigegebene, auf die jemand antwortet, gilt wie jede Aussage. Auch der Bestand bei der Einführung geht durch die Vormoderation; vorab freigegeben wurde nichts. „Freigeben“ meint nur diese Entscheidung, nicht den Zustand Sichtbar eines Beitrags.
_Avoid_: Offene Aussage, Veröffentlichen

**Suche ohne Treffer**:
Eine Suche, zu der kein Beitrag ausreichend passt: Keine Aussage passt zur Suchanfrage, und kein Beitrag ist ihr allein vom Text her sehr ähnlich. Dazu zählen die Suchen ganz ohne angezeigte Beiträge und die Nächstbesten. Den Hinweis „Danach wurde schon n-mal gesucht“ zeigt die Ergebnisseite in beiden Fällen; der Anteil der Suchen ohne Treffer in der Bilanz zählt ebenfalls nur diese (Suchereignis mit null Treffern). Gezählt wird sie an der Aussage, auf der die Suchanfrage landet (ähnliche Suchanfragen landen auf derselben), je Woche und ohne Bezug zur suchenden Person. Admins sehen als Kennzahl die Aussagen mit den meisten Suchen ohne Treffer, nicht die eingegebenen Suchanfragen, und eine Aussage erst, wenn mindestens zwei verschiedene Personen ohne Treffer danach gesucht haben. Mitwirkende sehen dieselben Aussagen in „Hier fehlt eine Antwort“, mit der Zahl der Personen und danach geordnet, aber ohne die Zahl der Suchen und jede nur, solange sie keinen sichtbaren Kommentar hat (unbeantwortete Aussage). Unterschieden werden die Personen über ihr Tagespseudonym, nur am selben Tag und nur im Arbeitsspeicher; gespeichert wird je Woche die Summe der Personen der einzelnen Tage. Dieselbe Person zählt an zwei Tagen deshalb zweimal, ein Pseudonym über Tagesgrenzen braucht es nicht. Weil das Tagespseudonym eines Besuchers für seinen Anschluss steht, zählt je Anschluss und Aussage am Tag höchstens ein Besucher als Person; mehrere Besucher hinter demselben Anschluss zählen als eine, auch mit verschiedenen Browsern.
_Avoid_: Nulltreffer, Fehlsuche, leere Suche

**Nächstbeste**:
Eine Suche, zu der die Ergebnisseite Beiträge zeigt, von denen keiner ausreichend passt: Keine Aussage passt zur Suchanfrage, und die Beiträge kamen nur über ihren Text (direkte Treffer), keiner mit einer Ähnlichkeit ab einer Grenze (heute 0,84, `suche_naechstbeste_direkt_ab`). Die Seite zeigt dann keine „Beste Antwort“, sondern „Zu „…“ haben wir nichts genau Passendes. Das kommt am nächsten:“, darunter denselben Block wie ohne Treffer (ähnliche Aussagen unter „Meintest du …?“, Antworten, Hintergrundinfo, Einwerfen) und die Beiträge offen im Bereich der weniger passenden. Sie zählt als Suche ohne Treffer. Messung in `tests/regression/SUCHTESTSET.md`, Abschnitt „Nächstbeste“.
_Avoid_: Fallback, Fast-Treffer

**Suchereignis**:
Die gespeicherte Spur einer Suche für die Reichweitenmessung: der Tag, die Zahl der Treffer und das Tagespseudonym der suchenden Person, aber weder die Suchanfrage noch die Uhrzeit noch eine fortlaufende Nummer, die die Reihenfolge der Suchen eines Tages verriete. Über Uhrzeit oder Nummer lässt sich ein Suchereignis deshalb nicht mit der Aussage verbinden, die dieselbe Suche angelegt hat (nur wer die Datenbank selbst liest, sieht die Reihenfolge der Zeilen des laufenden Tages). Es besteht nur bis zum Ende seines Tages: Kurz nach Mitternacht (UTC) wird es gelöscht und lebt nur im Tageszähler der Suchen weiter, ohne Schalter (#495; bis dahin nach 90 Tagen).
_Avoid_: Search Event, Suchprotokoll, Suchlog

**Tageszähler der Suchen**:
Was von den Suchereignissen eines Tages bleibt, sobald er abgeschlossen ist: das Datum, die Zahl der Suchen, die Zahl der Suchen ohne Treffer und die Zahl der Personen (verschiedene Tagespseudonyme, beim Verdichten gezählt), aber kein Tagespseudonym. Tage, die vor dieser Spalte verdichtet wurden, kennen die Suchen ohne Treffer nicht. Kennzahlen über mehrere Tage zählen ihn mit; Personen pro Tag und ihr Wochenmittel kommen für abgeschlossene Tage nur aus ihm. Wie sich die Suchen eines Tages auf die Personen verteilen (etwa ein Median), weiß er nicht.
_Avoid_: Tagesstatistik, Aggregat

**Tagespseudonym**:
Ein Wert, der dasselbe Konto oder denselben Besucher an einem Tag wiedererkennbar macht, aber nicht über Tagesgrenzen hinweg: aus der Kennung und dem Datum berechnet, bei Besuchern am Server aus dem Besuchermerkmal und dem Datum mit dem Tagesschlüssel. Im Browser liegt dafür keine Kennung. Ohne den geheimen Schlüssel lässt er sich nicht auf die Kennung zurückführen. Er steht an Suchereignissen des laufenden Tages statt einer Kennung (danach bleibt nur der Tageszähler der Suchen), an offenen anonymen Meldungen, bis sie abgeschlossen sind; bei Suchen ohne Treffer unterscheidet dasselbe Tagespseudonym die Personen, gespeichert wird es dort nicht. Wer an zwei Tagen sucht oder sich im Laufe des Tages anmeldet, hat zwei Tagespseudonyme; Kennzahlen, die Personen zählen, zählen Tagespseudonyme, bei Besuchern also Anschlüsse.
_Avoid_: Nutzer-ID, Actor-Hash, Hash, anonyme ID

**Aufruf**:
Ein Abruf einer Seite der App, gezählt je Seite (bei Thema und Beitrag mit ihrer ID) und Tag. Besucher zählt der Server seit Jura 09.12.2026 nicht mehr: kein Tagespseudonym, keine Wiederholsperre. Gezählt wird am Server aus Abrufen, die die App ohnehin macht: Startseite (neueste Beiträge), Suche, Thema und Beitrag; Seiten ohne eigenen Abruf (etwa Impressum) zählen nicht. Kleine Abweichung: Findet „Oft gesucht“ auf der Ergebnisseite keine oft genutzten Beiträge, holt es einmal je Sitzung die neuesten und zählt damit als Startseite. Jeder Abruf zählt, auch Nachladen. Kein Suchtext, keine Kennung, keine Adresse, keine eigene Anfrage aus dem Browser. Hinter dem Schalter `aufrufe_zaehlen` (#761).
_Avoid_: Pageview, Hit, Impression

**Besuchermerkmal**:
Woraus der Server das Tagespseudonym eines Besuchers bildet: der Anschluss, also die IP-Adresse (bei IPv6 nur ihr vorderer Teil), sonst nichts. Den User-Agent nimmt es seit #495 nicht mehr auf, damit das Pseudonym möglichst wenig über das Gerät trägt. Es existiert nur während einer Anfrage und wird weder gespeichert noch protokolliert. Alle Besucher am selben Anschluss haben dasselbe Besuchermerkmal, auch mit verschiedenen Browsern oder Geräten.
_Avoid_: Fingerprint

**Tagesschlüssel**:
Der geheime Schlüssel, mit dem der Server aus dem Besuchermerkmal das Tagespseudonym bildet. Er entsteht jeden Tag neu zufällig und liegt nur im Arbeitsspeicher; die erste Suche eines neuen Tages ersetzt ihn, ein Neustart verwirft ihn; deshalb lassen sich Tagespseudonyme von Besuchern verschiedener Tage auch mit Datenbank und Konfiguration nicht verknüpfen. Die Prüfwerte der entdoppelten Nutzung bildet ein zweiter, davon unabhängiger Tagesschlüssel, der beim ersten Prüfwert eines neuen Tages wechselt.
_Avoid_: Salt, Secret

**Fensterschlüssel**:
Der geheime Schlüssel der Paar-Prüfwerte. Er entsteht je Block von sieben Tagen neu zufällig und liegt nur im Arbeitsspeicher; der des vorigen Blocks bleibt einen Block lang zum Vergleich, damit gegenseitige Nutzung über den Wechsel hinweg erkannt wird. Danach ist er weg, ein Neustart verwirft beide.
_Avoid_: Wochenschlüssel, Salt, Secret

**Anschluss**:
Die Einheit, die der Server einem Aufrufer ohne Anmeldung zurechnet: bei IPv4 die Adresse, bei IPv6 ihr /64, weil Datenschutz-Erweiterungen die Adresse darin laufend wechseln. Mehrere Geräte hinter demselben Router teilen sich einen Anschluss. Er ist das Besuchermerkmal und geht in das Rate-Limit ein; Kennzahlen, die Personen zählen, zählen je Anschluss höchstens einen Besucher am Tag (außer nach einem Neustart, der den Tagesschlüssel verwirft).
_Avoid_: IP, Netz

**Anschluss-Prüfwert**:
Nur noch historisch: der Wert, der seit #496 bis zur Umstellung für #495 (November 2026) bei Suchen ohne Treffer den Anschluss eines Besuchers neben seinem Tagespseudonym wiedererkennbar machte, weil das Tagespseudonym damals auch den User-Agent enthielt. Seit das Besuchermerkmal nur noch der Anschluss ist, leistet das Tagespseudonym dasselbe; den Anschluss-Prüfwert gibt es nicht mehr. Gespeichert wurde er nie.
_Avoid_: Anschluss-Pseudonym, Anschluss-Tagespseudonym

**Sitzungskennung**:
Nur noch historisch: die Zufallskennung, die die SPA bis #446 für 30 Tage im Browser ablegte und bei Suche, Meldung und Nutzung mitschickte. Seit #446 gibt es sie nicht mehr; ältere Nutzungsereignisse tragen sie bis zu ihrer Frist, ältere Meldungen bis zu ihrem Abschluss (Spalten `session_id`, `reported_by_session_id`). Für Besucher heute: Tagespseudonym.
_Avoid_: Session-ID

**Meine Antworten**:
Die persönliche Übersicht einer Person über ihre eigenen Beiträge und deren Nutzung. Die Seite hat die Reiter „Meine Antworten“ mit den Beiträgen als Album, darüber den Sperrnachrichten zu gesperrten eigenen Beiträgen, „Meine Einwürfe“ und, je mit Schalter, „Meine Aussagen“, „Gemerkt“ und „Spickzettel“ (Schalter `haeppchen`, ADR 0007); sichtbar stehen sie kurz ohne „Meine“, der Kopf nennt den vollen Namen des gewählten Reiters (01.12.2026). Spielgefühl, Punkte, Meilensteine, Rangliste und „Meine Teams“ stehen seit dem 01.12.2026 auf der eigenen Seite Fortschritt; Punkte und Platz stehen nur dort (seit 16.12.2026 nicht mehr im Deckel). Spielgefühl und die übrigen Einwilligungen ändert und widerruft man in den Datenschutz-Einstellungen; unten führen immer zwei Links dorthin („Spielgefühl und Einwilligungen ändern oder ausschalten“) und zu „Meine Teams“.
_Avoid_: Meine Beiträge (Name bis 14.12.2026), Contributions, Profil

**Fortschritt**:
Die eigene Seite für Spielgefühl, Punkte, Meilensteine, Rangliste und „Meine Teams“, ein Ziel der Hauptnavigation (Suchen · Fangkorb · Meine · Fortschritt · Mehr, seit 01.12.2026; Einwerfen ist seitdem kein eigenes Ziel mehr, sondern der Knopf im Fangkorb). Mit dem Wegweiser (Schalter `start_einfach`) steht sie in der Navigation, sobald die wirksame Spielgefühl-Stufe über „Aus“ liegt oder eine Neu-Frage offen ist (dort steht sie), und solange Üben an ist (Sebastian 17.12.2026: Fortschritt hängt am Spielgefühl, nicht an Üben). Ist das Spielgefühl aus oder noch offen, zeigt sie die Frage dazu und darunter „Meine Teams“, die nicht am Spielgefühl hängen; sonst unter der Pflanze ein Satz, wie viele der Punkte aus der Wirkung bei anderen kommen, mit der Aufschlüsselung hinter ⓘ (16.12.2026, vorher als Kästen im Reiter), und die Reiter „Rangliste“ (die Rangliste als schlichte Zeilen, die eigene getönt; bis 16.12.2026 „Rangliste & Punkte“ mit der Aufschlüsselung darüber), Teams und Meilensteine, und die Wahl selbst liegt in den Datenschutz-Einstellungen. Den Reiter Teams gibt es, solange „Meine Teams“ etwas zeigt (Paket `teams` an oder eigene Teams zum Verlassen). Die eigenen Punkte stehen im Kopf der Seite; am Ziel der Navigation steht nur ein Punkt für einen erreichten, noch nicht angezeigten Meilenstein, keine Punktzahl.
_Avoid_: Profil, Dashboard, Gamification

**Rückmeldung**:
Was eine Person über die Nutzung ihrer Beiträge erfährt, ohne danach zu suchen: in Meine Antworten je Beitrag der Zuwachs der letzten 7 Tage, am Kommentar auch je Fassung. Eine eigene Meldung beim Anmelden gibt es seit 15.12.2026 nicht mehr, sie verdeckte auf Unterseiten den Knopf zum Weitermachen. Auf der Startseite steht für Angemeldete „Seit deinem letzten Besuch“ mit bis zu vier kleinen Kacheln nebeneinander, je eine große Zahl mit kurzem Text, die ganze Kachel ein Link (seit 20.11.2026; 18.11. höchstens drei, davor eine Zeile mit Links): neue Nutzungen, eigene Einwürfe, die andere in den letzten 7 Tagen ausformuliert haben, neue Einwürfe anderer im Fangkorb, wie viele Aussagen ohne Antwort in „Hier fehlt eine Antwort“ warten und neue Kommentare und Hintergrundinfos anderer der letzten 7 Tage („Frisch aus der Community“); bei mehr als vier fallen die hinteren weg. Bleibt nur eine, ist sie eine breite Zeile mit Satz und Knopf; ohne Neues steht nichts da. Die einfache Startseite (Schalter `start_einfach`) zeigt statt der Kacheln eine Zeile mit höchstens zwei Zahlen und darin nur Eigenes (neue Antworten auf eigene Aussagen, Nutzung, Wirkungs-Echo, Danke, ausformulierte eigene Einwürfe), ohne Einwürfe und Beiträge anderer und ohne, was „Deins“ schon zeigt; ohne Eigenes fehlt sie ganz (Reise-Review 14.12.2026: Erfolge zeigen, keine Aufgaben). Nutzung und Einwürfe sind ein Zählerstand am Konto, kein Zeitpunkt; die beiden Zahlen über 7 Tage nennen ihren Zeitraum und brauchen keinen Stand. Nichts davon liegt im Browser.
_Avoid_: Hinweis (das ist der Freitext an einem Einwurf), Benachrichtigung, Notification

**Bühne**:
Die eine Stelle im Frontend, die je Bildschirm genau einer Stimme das Wort gibt (Einführung A+, 12.12.2026, `shared/buehne/`). Stimme heißt alles, was um Aufmerksamkeit bittet und nicht der Inhalt selbst ist: Bänder, Rundgang, Meldungen (Snackbars), Setzling, Moment, die Ziel-Karte der Startseite (die Richtung im Sinne des Glossars wechselt sie, ruft aber nicht). Vorrang fest: 1. was die Person gerade tut (Rundgang, Probiermodus), 2. die eine Rückmeldung auf ihre Handlung (Kopiert-Kasten, Setzling, Dank, Meilenstein-Hinweis; im ersten Kopiert-Kasten des Besuchs steht als Kick einmal der Keim aus „Lücke zu!“ und Meilenstein, mit Bewegung wachsend, auch ohne Konto und ohne Text, gemerkt nur im Arbeitsspeicher, 14.12.2026), 3. Neues zu eigenen Beiträgen („Seit deinem letzten Besuch“), 4. der nächste Schritt (Willkommen, „Dein nächster Schritt“), 5. eine Einladung (App installieren; die Einladungskarte zur Rangliste entfällt seit 13.12.2026); Gemeinschaft (Saisonziel, Fangkorb-Woche) ist Inhalt und meldet sich nicht an. Leise sind der Neu-Punkt und die Zeichen an der Navigation (Zähler an „Fundstücke“, Punkte an „Meine“ und „Fortschritt“): Sie zeigen sich nur, solange sonst niemand spricht und kein Kernweg offen ist, und halten niemanden auf; der vorgelesene Name des Eintrags nennt das Neue weiter. Kernweg heißt für die Bühne nur die Seiten Treffer, Beitrag und Varianten (ohne die Startseite): Dort hat die Antwort zum Kopieren das Wort (14.12.2026). Bei gleichem Rang spricht, wer zuerst kam. Eine Rückmeldung spricht jetzt oder gar nicht (kommt zugleich eine zweite, etwa der Dank zum Setzling, entfällt sie); eine Bestätigung, die etwas mitteilt, steht immer und hält solange den Rest auf. Nach einer Stimme bleibt der Kopiert-Kasten mit seiner Frage stehen, tritt aber zurück. Bänder, Karten und Einladungen warten; nur im Kopiert-Kasten selbst stehen ohne Konto nach dem Dank „Noch eine Aussage?“ und leiser der Weg ins Konto, als Teil derselben Rückmeldung (14.12.2026, siehe Meldung ohne Konto). Was im Seitenfluss steht, bleibt für eine Rückmeldung stehen, damit nichts unter dem Finger springt. Wer unten steht, geht nach oben, wenn er dort einen Kopieren-Knopf verdecken würde. Die Reihenfolge der drei Karten auf der Startseite entscheidet weiter `startVorrang`; die Bühne bekommt nur deren Ergebnis. Gespeichert wird nichts. Auf der einfachen Startseite (Schalter `start_einfach`) spricht ihr Ziel als `start-ziel`: nur „Deins“ mit Neuem, als Eigenes; die Ziele einer Richtung (Aussage des Tages, Häppchen, Fundstück) und ein wartender Einwurf allein rufen nicht (Wegweiser, 17.12.2026). Die Begrüßung nach einer Einladung (`/willkommen`) und die Einladungsseite (`/einladung`) melden sich als Station, solange sie offen sind; daneben schweigen der Neu-Punkt samt Sprechblase und die leisen Zeichen der Navigation, und die Sprechblase öffnet sich dort nicht von selbst (Reise-Review 14.12.2026).
_Avoid_: Dirigent (nur im Gespräch), Orchestrierung, Notification-Center

**Große Sprechblase**:
Die Öffnung der einfachen Startseite (Schalter `start_einfach`): das Logo in groß, eine tannengrüne Sprechblase, aus der der Daumen ragt, darin „Nie wieder sprachlos“ und wer dahintersteht, mit Konto „Hallo …!“ (am Handy dann nur als Zeile ohne Blase; ist „Deins“ das Ziel, trägt die Blase am Handy „Deins“ statt des Satzes unter dem Gruß, siehe dort, Entscheidung Maintainer 16.12.2026). Ohne Konto kommt sie einmal je App-Start an: Tipp-Punkte laufen und stocken, dann steht der Slogan da, der Daumen holt kurz aus und schwingt nach oben, beim Einrasten sprühen Funken und die Blase gibt nach. Mit Konto steht der Gruß sofort da und nur der Daumen schwingt, ebenfalls einmal je App-Start; trägt sie „Deins“, tauchen danach die Chips nacheinander auf (nicht bei weniger Bewegung und nicht bei der Rückkehr). In der Blase trägt der gelbe Knopf die eine Handlung, nicht der Schein (siehe Hervorhebung). Die Fläche wechselt die Farbe nicht (Entscheidung Maintainer 15.12.2026). Sie bewertet nichts; das tut nur das Siegel.
_Avoid_: Bühne (das ist die Stelle, die einer Stimme das Wort gibt), Siegel, Hero

**Richtung**:
Wofür eine Person Gut gesagt gerade nutzt: Finden (Standard), Üben oder Mitschreiben (Entwurf Wegweiser, Entscheidung Maintainer 17.12.2026). Sie wird an den Perlen des Wegweisers gewählt, nie abgefragt, und nur im Browser gemerkt (gewählte Richtung, schon angetippte Richtungen, schon gezeigte Rundgänge). Sie bestimmt Ziel-Karte, Navigation und Rundgang; Seiten einer Richtung tragen oben ihre Richtungsmarke („✍️ Mitschreiben“, siehe dort) und eine Bildzeile ihrer Schritte (Mitschreiben: die Formen des Stufen-Bilds Fund → Satz → Antwort, bis 17.12.2026 Ablegen → In einem Satz → Antwort mit Symbolen, auf den Fundstücken folgt der aktuelle Schritt der obersten Karte im Stapel; Üben: Häppchen → Spickzettel → Fortschritt), der aktuelle Schritt hervorgehoben. Sichtbar steht das Wort nur im Screenreader-Namen des Wegweisers („Deine Richtung“). Sie ist keine Stufe und keine Währung: keine Punkte, kein Meilenstein, auch mit Spielgefühl nicht.
_Avoid_: Modus, Rolle, Level

**Richtungsmarke**:
Die kleine Marke oben auf einer Seite, die zu einer Richtung gehört (Fundstücke, Meine Antworten, Üben, Fortschritt; der Start nicht): Symbol und Name der Richtung („✍️ Mitschreiben“), daneben die Bildzeile ihrer Schritte. Sie sagt nur, wo man ist, und wählt nichts. Im Code `RichtungKopfComponent`, Klasse `.marke`.
_Avoid_: Etikett (das ist der Stil in der Auswertung, siehe Merkmal), Badge, Abzeichen

**Wegweiser**:
Die Zeile oben auf der einfachen Startseite (Schalter `start_einfach`, seit 17.12.2026, vorher Weg-Zeile mit vier Stationen): drei antippbare Perlen Finden · Üben · Mitschreiben, je mit ihrem Namen darunter, mit Konto daneben ein „×“. Jede Perle hat einen von drei Zuständen: **jetzt** (die gewählte Richtung, in Tanne gefüllt mit Schein, Name fett; ohne Unterstrich, der heißt in der Kopfleiste „du bist hier“, Design-Review 17.12.2026), **an** (schon genutzt, zart getönt mit Rand) und **offen** (sanft und grau wie ein freier Platz, gestrichelter Rand, blasses Symbol mit „+“), als Einladung und nicht als Aufgabe. Finden ist immer an; Üben wird an durch eigenes Tippen oder sobald im Browser ein Häppchen geübt ist, Mitschreiben, sobald es eigene Beiträge oder Einwürfe gibt. Das Spielgefühl schaltet Üben nicht an (bis 17.12.2026 tat es das, und dann stand eine Üben-Perle, die niemand gewählt hatte); Fortschritt hängt am Spielgefühl, nicht an Üben (siehe Fortschritt). Das rechnet die App beim Start auf jeder Seite, nicht erst auf der Startseite, und nur im Arbeitsspeicher: Es schreibt nichts in den Browser. Ein Tipp macht eine Perle zu „jetzt“; die Wahl merkt sich nur der Browser (`gutgesagt-richtung`, mit gewählter Richtung, schon angetippten Richtungen und schon gezeigten Rundgängen), erst der Tipp schreibt ihn. Mit der Wahl folgen die Ziel-Karte (Finden: mit Konto die Aussage des Tages mit „Antwort holen“, sonst die Suche; Üben: das Häppchen der Woche; Mitschreiben: das nächste Fundstück aus dem Stapel mit „In einem Satz sagen“; fehlt das Ziel der Richtung, ist „Seit deinem letzten Besuch“ das Ziel und ohne Neues die Suche; Vorrang vor der Richtung haben am Aktionstag die Aussage des Tages, danach „Deins“) und die Navigation (Finden: Suchen; Üben: dazu Fortschritt; Mitschreiben: dazu Fundstücke, Meine und Beitragen; die offene Seite steht immer da). Was eine neue Richtung in die Navigation bringt, trägt dort einmal einen Neu-Punkt, gemerkt nur im Arbeitsspeicher. Beim ersten Tipp auf eine Perle startet sofort ihr Rundgang mit drei Schritten; ohne Konto führt Mitschreiben zur Vorschau mit Konto. Pfeiltasten wandern zwischen den Perlen, Pos1 und Ende springen zur ersten und letzten, gewählt wird mit Tipp, Leertaste oder Enter. Ohne Spielgefühl gleich; mit Spielgefühl zählt ein beendeter Rundgang wie jeder andere für „Neugier befriedigt“. Den Stand liest der Wegweiser sonst nur aus dem, was schon da ist. Er steht auch neben der Karte „Deins“ und endet nur mit „×“; dieser Klick schreibt einen eigenen Vermerk.
_Avoid_: Fortschrittsbalken, Onboarding, Perlenkette, Weg-Zeile (bis 17.12.2026)

**Hervorhebung**:
Die Regel, wie die Oberfläche zeigt, was man tun kann (Gefüllt = tun, Entscheidung Maintainer 16.12.2026). Gefüllt ist nur der Knopf für die eine Handlung je Bildschirm: hell in Tanne, auf Tanne und im Dunkeln in Gelb. Gelb (#e2e88a mit dunkler Schrift, im Code `--knopf-auf-band-grund`) gilt im Dunkeln für die vollen Knöpfe auf Bändern und Startseite: Suchen, die Ziel-Knöpfe der einfachen Startseite, Mit Konto, Rundgang starten. Alle übrigen vollen Knöpfe, vor allem die Material-Knöpfe, sind im Dunkeln Klee (#008939 mit weißer Schrift, im Code `--primaer`), eine Markenfarbe, nie ein aufgehellter Zwischenton; heller werden im Dunkeln nur Schrift und Links (Design-Review 17.12.2026). Der Token `--akzent-klee` ist nicht diese Füllung: Er heißt nach seiner Rolle im Hellen (Klee als Schrift und kleine Markierung, gleich `--primaer-text`) und ist im Dunkeln Grashalm (#8abd24). Weitere Handlungen sind Umriss, Link oder Pfeil. Gewählt oder aktiv (Chip, Filter, gedrückter Daumen) zeigt eine zarte Tönung mit Strich, nie eine Füllung. Was ganz antippbar ist (Kachel, Zeile, Karte), hat Rand oder Schatten und einen Pfeil; was nichts tut, hat beides nicht. Reine Auskunft und Zahlen stehen als Text, flach und am liebsten als Satz („Deine Antworten wurden 30-mal genutzt, 3-mal diese Woche.“), nicht als Zahlenkacheln. Gold heißt nur „fehlt“ oder „Vorsicht“. Gelb hat keine eigene Bedeutung mehr; Siegel und Rundgang-Kegel bleiben gelb. Davon getrennt ist **Fundgold** (17.12.2026): Gold ist nicht Gelb, sondern ein eigener Ton nur für den Fund (Kopfband und Nugget der Fund-Karte), Sattgold mit einem schrägen Glanzstreifen und, an der Fund-Karte, einem feinen Goldrand mit Schein (Sebastian 17.12.2026, bis dahin ein Honigton), später Braun für den Braunbrocken; es ist keine Hervorhebung und kein Knopf. Für alles andere gilt die Regel vom 16.12.2026. Jede Angabe steht einmal: was der Kartenkopf sagt, wiederholt keine Pille.
_Avoid_: Akzentfarbe als Bedeutung, „Deins“-Gelb, Hervorhebung durch Füllung

**Deins**:
Die Karte der einfachen Startseite für Angemeldete (Schalter `start_einfach`), die Lohn und Arbeit zusammen zeigt: oben die Wirkung eigener Beiträge, zuerst das Wirkungs-Echo seit dem letzten Besuch („Deine Antwort wurde 2-mal öffentlich gepostet.“, bei mehreren eigenen Beiträgen „Deine Antworten wurden …“; ohne Zuwachs keine Zeile; Reise-Review 14.12.2026), dann die Nutzung mit dem Titel („Deine Antwort „…“ wurde diese Woche 3-mal genutzt.“) und Danke seit dem letzten Besuch, darunter der älteste eigene Einwurf, der noch nicht ausformuliert ist (mit seinem Text, sonst dem gespeicherten Satz, sonst der Plattform oder Domain seines Links), mit dem Knopf „Antwort schreiben“. Wie lange der Einwurf wartet, steht nicht da (seit 15.12.2026: „wartet seit 95 Tagen“ klang wie ein Vorwurf). Nur aus Daten, die es schon gibt; ohne Wirkung und ohne offenen Einwurf erscheint sie nicht. Sie ist dann das eine Ziel der Startseite, außer am Tag einer Aktion mit Antwort und nach „Ansehen“ bis zum nächsten Öffnen der App (Entscheidung Maintainer 15.12.2026): Dann steht sie leise unter der Suche. Am Handy steht sie als Ziel nicht als Karte, sondern in der großen Sprechblase unter „Hallo …!“ (Entscheidung Maintainer 16.12.2026): der Lohn als schlichte Zeile mit Zahl und einem Wort („1× gepostet“, „2× genutzt“, „1× Danke“; der ganze Satz für Screenreader), dann „Seit deinem letzten Besuch …“ als eigene Zeile, der wartende Einwurf und ein gelber Knopf („Deins ansehen“ oder „Antwort schreiben“): gelb, weil er auf Tanne die eine Handlung ist, nicht weil es „Deins“ ist. Ab 900 px steht „Deins“ als weiße Karte (Gefüllt = tun, Entscheidung Maintainer 16.12.2026; vorher hieß Gelb dort „Deins“).
_Avoid_: Dashboard, Statistik, „X warten“

**Willkommen**:
Das gelbe Band beim ersten Besuch auf der Startseite, unter den Türen (vorher darüber; mobil stand das Suchfeld dann erst weit unten), kein Fenster (#587; seit #599 nicht mehr über den Treffern): ein Satz, wofür Gut gesagt da ist, und das Angebot des Rundgangs „Antwort finden“, daneben „Ausblenden“. Wer auf einer Antwort ankommt (Beitrag oder Varianten über einen geteilten Link, Treffer über einen Direktlink), liest seit dem 14.12.2026 kein Willkommen mehr: Dort hat die Antwort zum Kopieren das Wort (Bühne, Kernweg); die Zeilen „Neu bei Gut gesagt? …“ (08.12.2026) und „Neu hier? Gut gesagt sammelt Antworten mit Quelle. …“ (v1.1.1) entfallen. Die Einladung zum Konto kommt erst nach dem Kopieren und „Ja, gepostet“ im Kopiert-Kasten, nach „Noch eine Aussage?“ und mit ihrem Gewinn (eigene Antworten schreiben und sehen, wie oft andere sie nutzen; siehe Meldung ohne Konto). Davor steht im ersten Kopiert-Kasten der Kick (siehe Bühne). Ob die Person reagiert hat (Rundgang gestartet oder ausgeblendet), merkt sich nur der Browser; danach kommt das Band nicht wieder. Seit der Einführung A+ (12.12.2026) gilt jedes Willkommen auch mit der ersten eigenen Suche oder dem ersten Kopieren als beantwortet, mit demselben Vermerk und nur, wenn es in diesem Besuch stand: Wer gefunden hat, braucht „Neu hier?“ nicht bei jedem Besuch (vorher kam es bei 7 von 7 Startseiten-Besuchen ohne Konto wieder); den Rundgang gibt es weiter in der Hilfe. Nach der Anmeldung kommt nur die Art.-9-Einwilligung; „Selbst beitragen“ bietet erst ein Band auf Beitragen an (#587, gestaffelt; seit #644 nicht mehr im Fangkorb).

**App-Abkürzung**:
Ein Eintrag im Menü, das langes Drücken aufs Symbol der installierten App öffnet: Einwerfen, Suchen, Fangkorb. Das Gerät liest sie beim Installieren aus dem Manifest und zeigt sie immer; ist ihr Schalter aus, öffnet jede die Startseite wie das Symbol selbst (#757).
_Avoid_: Shortcut, Schnellzugriff

**App-Hinweis**:
Das Band „Gut gesagt als App“ auf der Startseite, unter dem Suchfeld, frühestens im Besuch nach dem Willkommen und nie zugleich mit einem anderen Band. Auf iPhone und iPad in Safari ist es eine Anleitung (Teilen, dann „Zum Home-Bildschirm“); in Chrome und Edge auf Android und Computer steht es nur da, wenn der Browser das Installieren anbietet, und hat dann einen Knopf „Installieren“ (18.11.). Nach „Ausblenden“ kommt es nicht wieder; der Browser merkt sich das unter demselben Vermerk auf allen Geräten, und nur, solange der Schalter für diesen Merker an ist. Nach dem Installieren ist es weg. Die Hilfe erklärt das Installieren je Gerät im Abschnitt „Als App aufs Handy“, mit demselben Knopf, wenn der Browser ihn anbietet.
_Avoid_: PWA-Banner, Install-Prompt

**Rundgang**:
Eine kurze Folge von Schritten durch die echte Oberfläche: Die Seite dahinter wird abgedunkelt und gesperrt, ein Lichtkegel hebt je Schritt ein Element hervor, daneben (am Handy unten in voller Breite) steht eine Sprechblase mit einem Symbol, dem Zähler „2/5“ und Weiter, Zurück und Beenden. Zeigen statt erklären (08.12.2026): Je Schritt ein Satz, höchstens zwei ganz kurze, ein Ring pulst dreimal vom Ziel weg (bei weniger Bewegung ein fester Ring). Schritte zum Tun heißen im Knopf wie die Handlung („Suchen“, „Beitragen“), eine Hand tippt aufs Ziel, und ein Tipp in den Lichtkegel tut sie auch; das gibt es nur, wo der nächste Schritt die Handlung ohnehin ausführt (Seitenwechsel). Sonst nur zeigen, nicht klicken: Ein Rundgang legt nichts an und braucht keine Beispieldaten. Fünf Rundgänge mit je höchstens fünf Schritten (seit 07.12.2026): „Antwort finden“ für alle (Suche, Treffer, Kopieren, Abstimmen; ohne Konto zuletzt „Mit Konto mitmachen“), „Selbst beitragen“ (bis #644 „Mitmachen“; Beitragen, Antwort schreiben, Darauf aufbauen, Bewerten, Meine), „Fangkorb“ (Einwerfen, Destillieren, Ausformulieren, Weitermachen, „Nur meine“; steht der Fangkorb als Stapel, ohne „Nur meine“, also vier Schritte, 15.12.2026; Schritt 2 und 3 sagen „Erst …“ und „Dann …“ statt „Hier …“, weil sie dort auf dieselbe Karte zeigen, 16.12.2026), „Fortschritt und Teams“ (Punkte, Rangliste, Teams, Meilensteine, Spielgefühl) und „Moderation“ nur für Admins (Offen, Aufklappen, Abweisen, Sperren, Gesperrt). Dazu je Richtung des Wegweisers ein Rundgang mit drei Schritten, der beim ersten Tipp auf ihre Perle startet und nicht in Hilfe oder Menü steht (17.12.2026; ids `richtung-finden`, `richtung-ueben`, `richtung-mitschreiben`, auch als Startlink). Fehlt ein Ziel (keine Meldung offen, Fangkorb leer), zeigt der Schritt auf ein Ersatzziel; die Schrittzahl bleibt fest. Von selbst startet kein Rundgang (Einführung A+, 12.12.2026, vorher „Selbst beitragen“ beim ersten Besuch des Kontos und Fangkorb, Fortschritt und Moderation beim ersten Öffnen): Besucher bekommen „Antwort finden“ über das Willkommen angeboten, Angemeldete finden „Selbst beitragen“ unter „Mehr“ und in der Hilfe (das Band „Kurz zeigen, wie Beitragen geht?“ ist seit 15.12.2026 weg: „Beitragen“ erklärt sich selbst). „Im Rundgang zeigen“ in einer aufgeklappten Erklärung (Beitragen, Fundstücke, „Was ist der Punkt?“, Formularhilfe beim Kommentar) öffnet einen Rundgang gleich beim passenden Schritt; „Beenden“ und „Fertig“ führen an dieselbe Stelle zurück, angefangener Text bleibt stehen. Ohne Konto ist „Selbst beitragen“ die Vorschau mit Konto Bild für Bild („Selbst beitragen (3 Bilder)“). Alle stehen in der Hilfe mit Schrittzahl, etwa „Selbst beitragen (5 Schritte)“; „Rundgänge“ unter „Mehr“ öffnet die Hilfe dort; das sagt je Rolle genau ein Schritt, ohne Konto am Ende von „Antwort finden“, angemeldet am Ende von „Selbst beitragen“ (09.12.2026, vorher am Ende jedes Rundgangs). Ein **Startlink** `?rundgang=<id>` (ids `antwort-finden`, `mitmachen`, `fangkorb`, `fortschritt`, `moderation`, fest) startet einen Rundgang an jeder Adresse; die App nimmt den Parameter gleich aus der Adresse, ignoriert unbekannte ids und Rundgänge, die es für die Rolle nicht gibt, und wartet, solange Anmeldung, Einwilligung, Einladung oder ein Dialog davorstehen. Gemerkt wird nur im Browser, ob das Willkommen beantwortet und ob „Beitragen“ schon geöffnet ist; die Vermerke für Fangkorb, Fortschritt und Moderation schreibt die App seit dem Ende des Autostarts nicht mehr.
_Avoid_: Tour, Onboarding, Tutorial

**Vorschau mit Konto**:
Die Seite „Das erwartet dich mit Konto“ (/mit-konto) für Besucher: drei Bilder aus der angemeldeten Oberfläche mit je einem Satz (Einwerfen, Ausformulieren, Bewerten), darunter „Anmelden“ und „Erst mal weiter suchen“. Besucher landen dort statt auf der Anmeldung, wenn sie Einwerfen, Beitragen oder den Fangkorb öffnen; nach der Anmeldung geht es zum ursprünglichen Ziel. Angemeldete sehen sie nie. Dieselben drei Bilder und Sätze zeigt `?ansicht=rundgang` eines nach dem anderen, für Besucher hinter „Selbst beitragen“ in Hilfe und Menü (Entscheidung 17.11.). Bilder sind eine Vorschau, kein Rundgang: Der Parameterwert `rundgang` blieb nur, weil Links ihn tragen (07.12.2026). Zweite Vorschau auf derselben Seite: **So moderieren wir** (`?ansicht=moderation`, 07.12.2026), vier Bilder Bild für Bild (Melden, Prüfen, Abweisen oder sperren, Wieder freigeben), jedes sichtbar als „Beispiel“ gekennzeichnet, nur mit erfundenen Beiträgen, Meldungen und Namen aus dem lokalen Entwicklungsstand, nie mit Material aus Test oder Produktion (Vorgabe Jura); erreichbar aus der Hilfe (ohne Konto) und von „Über Gut gesagt“, auch angemeldet.
_Avoid_: Teaser, Paywall, Rundgang (für die Bilder)

**Neu-Punkt**:
Der gelbe Punkt mit Tanne-Rand an „Beitragen“ im Kopf (Desktop und Handy): Er erscheint nach der Art.-9-Einwilligung und erlischt, sobald die Person „Beitragen“ zum ersten Mal öffnet (seit 15.12.2026, vorher mit der Antwort auf den Rundgang „Selbst beitragen“, #587). Sein Tooltip sagt „Neu: so geht Beitragen“ (#644); am Handy geht er nicht mehr von selbst auf, weil er dort Text verdeckte. Der Vermerk steht nur im Browser, ohne Angaben über die Person. Auf der Bühne ist er leise: zu sehen nur, solange keine andere Stimme spricht und kein Kernweg (Treffer, Beitrag, Varianten) offen ist (Einführung A+, 12.12.2026). Seit dem Wegweiser (17.12.2026) trägt derselbe Punkt jeder Eintrag, den eine neu gewählte Richtung in die Navigation bringt, bis er geöffnet ist; vorgelesen „…, neu“, gemerkt nur im Arbeitsspeicher.
_Avoid_: Badge, Benachrichtigungspunkt

**Punkte**:
Was eine Person sammelt, in drei Stufen (ADR 0004): wenige, gedeckelte Punkte fürs Tun (Beitrag gespeichert, Einwurf ausformuliert, beide ab dem Speichern ohne Wartezeit und wieder weg, sobald der Beitrag gesperrt oder gelöscht wird, seit 28.11.2026; dazu je Stimme zu einem fremden Beitrag ein Punkt mit eigenem Tagesdeckel, seit 20.11.2026), mehr für abgeschlossene Quests, die meisten für die Wirkung bei anderen (Nutzung und Zustimmung durch andere). Ein Konto ohne geltende Einwilligung „Punkte und Meilensteine“ (nie erteilt oder widerrufen) hat keine Punkte, wie ein Startkonto (#351; bis dahin hing das an der Art.-9-Einwilligung, #559). Den Punktestand sieht nur die Person selbst, gesamt und je Stufe auf der Seite Fortschritt (bis 01.12.2026 in „Meine Beiträge“), nur bei eingeschalteten Punkten; er wird nicht gespeichert, sondern bei jedem Abruf berechnet (#352). Dort heißt er „insgesamt“, weil die Rangliste darunter nur die Punkte der jeweiligen Saison zählt (08.12.2026).
_Avoid_: XP, Score, Karma

**Muster-Hinweis**:
Der Hinweis an Admins, dass zwei Konten sich gegenseitig nutzen: Innerhalb von sieben Tagen hat jedes einen Beitrag des anderen genutzt. Er nennt beide Konten und an wie vielen Tagen eine Nutzung auf eine der Gegenrichtung traf, und verschwindet acht Wochen nach dem letzten solchen Tag. Mit dem Schalter `muster_stimmen` gibt es ihn nach derselben Regel auch für Zustimmungen (Art „Zustimmung“ neben „Nutzung“, je Art ein eigener Hinweis): Innerhalb von sieben Tagen hat jedes Konto einem Beitrag des anderen zugestimmt; Ablehnungen zählen nicht. Das gilt nur für Paare, die beide einem Spielgefühl-Wortlaut mit Zustimmungen (`spielgefuehl-2026-11-27`, `spielgefuehl-2026-11-28`, `spielgefuehl-2026-12-09` oder `spielgefuehl-2026-12-18`) zugestimmt haben. Er ist kein Urteil; keine Automatik zieht Punkte ab oder ändert die Rangliste, ein Admin prüft.
_Avoid_: Betrugsverdacht, Alarm, Sockenpuppen-Erkennung

**Rangliste**:
Die Reihenfolge der Mitwirkenden nach ihren Punkten in der laufenden Saison (#793, ersetzt Woche und Monat). Darin steht und sie sieht nur, wer angemeldet ist, ausdrücklich eingewilligt hat (Wortlaut `rangliste-2026-12-09`, vorher `rangliste-2026-11-25` mit „Meine Beiträge“ als Ort zum Widerrufen) und die Art.-9-Einwilligung und „Punkte und Meilensteine“ gegeben hat; fällt eine weg, ist die Person beim nächsten Abruf draußen. Gezeigt werden die ersten zehn Plätze und der eigene, erst ab zehn Teilnehmenden, mit dem Ranglistennamen; vergangene Saisons nur als eigene Summe. Paket `spielgefuehl_buehne` (früher Schalter `rangliste`). Solange weniger als zehn mitspielen, zeigt der Schalter `rangliste_fortschritt` allen Angemeldeten auf der Seite Fortschritt, wie weit es bis dorthin ist: ab sechs „N von 10 machen schon mit“ mit Leiste, ohne Namen; gezählt wird wie für die Liste. Wer noch nicht mitspielt („Aus“ oder „Nur für mich“), bekommt dazu eine Einladung zur Spielgefühl-Wahl, unter sechs ohne Zahl: „Die Rangliste startet ab 10. Mach mit, wenn du magst.“; wer mitspielt, liest unter sechs weiter „Die Rangliste erscheint, sobald 10 mitmachen.“ (08.12.2026). Die aufpoppende **Einladungskarte** vom 10.12.2026 (einmal nach der ersten Aktion mit Punkten) zeigt die App seit 13.12.2026 nicht mehr, den Schalter `rangliste_einladung_karte` und seine Endpunkte gibt es seit 14.12.2026 nicht mehr; „N von 10“ mit Leiste und die Einladung auf der Seite Fortschritt bleiben, als gemeinsames Ziel, nicht als Aufgabe (Maintainer 14.12.2026: „Nur Popup weg“). Die alten Vermerke „gezeigt“ (`rangliste_einladung`) löscht die Migration vom 16.12.2026, neue schreibt niemand.
_Avoid_: Leaderboard, Highscore

**Spielgefühl** (als Einstellung):
Eine Frage in drei Stufen statt der Einwilligungen „Punkte und Meilensteine“, Zustimmung zur Sichtbarkeit und Rangliste (Schalter `spielgefuehl_buehne`, Wortlaut `spielgefuehl-2026-12-18` unabhängig von den übrigen Schaltern: die kurze Fassung, Jura 17.12.2026. Sie nennt Quest-Punkte und im Satz zu Absprachen gegenseitige Zustimmungen; die ausdrückliche Einwilligung steht einmal im Fuß, der Satz über „Speichern“, die Kurzzeilen je Stufe und die Warnung an der Namenswahl gehören zum Wortlaut. `spielgefuehl-2026-11-28` und `-12-09` haben dieselben Zwecke, `-12-09` nennt nur den richtigen Ort zum Umstellen (Jura 09.12.2026). Wer zu einer früheren Fassung (`-26`, `-27`, `-11-28`, `-12-09`) mehr als „Aus“ gewählt hat, wird einmal weich neu gefragt: Die bisherige Stufe wirkt bis zur Antwort weiter und steht so in „Fortschritt“ und den Datenschutz-Einstellungen, oben ein Satz, der sie nennt, darunter die Frage ohne Vorauswahl; Quest-Punkte und Zustimmungen gelten bis dahin für `-11-28` und `-12-09` weiter, für `-26` und `-27` nicht): **Aus** (nichts wird berechnet), **Nur für mich** (Punkte und Meilensteine, nur die Person sieht sie) und **In der Saison-Rangliste mitspielen** (zusätzlich in der Rangliste mit Platz, Punkten und Abzeichen). Abzeichen erscheinen dann nur in der Rangliste, nie am Anzeigenamen. Für die Rangliste wählt die Person ohne Vorauswahl, ob sie dort mit ihrem Anzeigenamen oder dem Ranglistennamen steht, und kann den Ranglistennamen neu würfeln. Knöpfe gleich groß, ohne Vorauswahl, die Gemeinschafts-Option zuerst; Herabstufen wirkt sofort. Mit dem Schalter gilt nur die Tabelle `spielgefuehl`; die Antworten auf die bisherigen Einwilligungen bleiben als Nachweis, zählen aber nicht, alle werden neu gefragt. Seit dem Schalter-Umbau (27.11.2026) ist `spielgefuehl_buehne` das Paket mit Punkten und Rangliste: Mit ihm gilt immer dieses Modell, ohne es gibt es keine Punkte; das bisherige Modell ist ein toter Pfad. Seit 17.12.2026 ist die Frage eine Auswahl (Radiogruppe) mit Kurzzeilen je Stufe und einem Knopf „Speichern“: Antippen einer Stufe speichert nichts; beim ersten Mal und beim Neu-Fragen ist nichts gewählt, sonst die gespeicherte Stufe, und „Aus“ steht in derselben Gruppe. Über „Speichern“ steht bei einer Stufe außer „Aus“ der Satz aus dem Wortlaut („Mit „Speichern“ willige ich in die gewählte Stufe ein (Art. 9 DSGVO). Jederzeit änderbar.“); der volle Wortlaut steht dahinter aufklappbar („Ganzen Wortlaut lesen“, beantwortet „So funktioniert’s“; Jura 17.12.2026).
_Avoid_: Gamification-Einwilligung, Spielmodus

**Ranglistenname**:
Der Name einer Person in der Rangliste: zufällig aus festen Listen (Eigenschaft, Tier, Zahl, etwa „Flinke Amsel 42“), beim ersten Ja echt zufällig gewürfelt und mit der Einwilligung gespeichert, ohne Freitext. Aus der Kennung lässt er sich nicht ausrechnen; die Person behält ihn, auch über Saisons hinweg. Stehen zwei gleiche Namen in einer Liste, bekommt der zweite eine Nummer („(2)“). Den Anzeigenamen zeigt die Rangliste nur, wenn die Person ihn selbst wählt (bei der Spielgefühl-Frage auf „Fortschritt“ oder im Profilmenü unter „Datenschutz-Einstellungen“).
_Avoid_: Spitzname, Nickname

**Quest**:
Eine Aufgabe mit prüfbarem Ergebnis, die Punkte bringt, etwa eine unbeantwortete Aussage beantworten. Tagesaufgaben sind Quests für einen Tag, das Wochenziel ist eine gemeinsame Quest aller. Auch ein zu Ende geübtes Kontern-Häppchen ist eine Quest, keine Wirkung (Schalter `haeppchen_punkte`, ADR 0004, Ergänzung 08.12.2026): 15 Punkte für die beste Wahl, 5 fürs Dranbleiben, je Woche und Art höchstens einmal. Für Teams ab 5 Mitgliedern gibt es dazu ein eigenes Wochenziel „🎯 N Häppchen“ (die Hälfte der Mitglieder, mindestens 3), neben der Team-Quest und ohne in sie zu zählen.
_Avoid_: Mission, Challenge, Auftrag

**Wochenthema**:
Das Thema, auf das sich eine Woche lang das Wochenziel richtet und für das Punkte doppelt zählen. Platz 1 der Wochen-Rangliste wählt es aus den Themen mit dem meisten Bedarf.
_Avoid_: Schwerpunkt der Woche, Fokus-Thema

**Lagekarte**:
Die Übersicht, wo Antworten fehlen, gebildet aus eigenen Signalen von Gut gesagt (Suchen ohne Treffer, unbeantwortete Aussagen, Einwürfe) und aus Hinweisen von Partnern ohne Personendaten Dritter. Sie lenkt Aufmerksamkeit; fremde Plattformen beobachtet sie nicht.
_Avoid_: Kommandozentrale, Monitoring, Radar

**Werkstatt**:
Gut gesagt als Ort, an dem Mitwirkende Beiträge gemeinsam herstellen und dabei Fähigkeiten entlang realer Tätigkeiten aufbauen, bis hin zur eigenen Stimme. Die Werkstatt gibt keine Aufträge und betreut keine Kanäle.
_Avoid_: Kommandozentrale, Armee, Agentur

**Level**:
Was eine Person mit ihren Punkten erreicht, in aufsteigender Folge, als Zahl ab 1. Seit [#564](https://git.verdigado.com/Netzbegruenung/gutgesagt/issues/564) (Entscheidung Maintainer 09.12.2026) ist es nur eine Darstellung der Punkte: Es wird bei jedem Abruf aus den Gesamtpunkten gerechnet, die Schwellen stehen in der Konfiguration, gespeichert wird nichts, und es entstehen keine neuen Daten je Konto. Sinken die Punkte (Sperre, Löschen, Spielgefühl „Aus“, Häppchen nach 400 Tagen), sinkt das Level mit. Es schaltet nichts frei. Nur die Person selbst sieht es, ab Spielgefühl „Nur für mich“; es geht nicht in die Saison-Rangliste und nicht in Teams. Sichtbar wird es mit dem Punkteflug (Schalter `punkteflug`). Bis `2026-11-12` im Wortlaut der Art.-9-Einwilligung genannt (#559), seit `2026-11-13` nicht mehr. Der Wortlaut der Spielgefühl-Einwilligung (`spielgefuehl-2026-12-09`, ebenso `-12-18`, das dieselben Punkte nennt; die Berechnung hängt an keiner Kennung) deckt es, solange es nicht gespeichert wird, nicht gegen Sinken abgesichert wird und nicht in Rangliste oder Teams auftaucht (Jura 10.12.2026); sonst braucht es eine neue Prüfung. Die Datenschutzerklärung nennt es im Wortlaut der Rechtsprüfung „eine Stufe (Level)“: „Aus deinen Punkten berechnen wir eine Stufe (Level), die nur du siehst; gespeichert wird sie nicht, sie kann also auch sinken.“
_Avoid_: Rang, Stufe (das sind die drei Herkünfte der Punkte); Ausnahme ist der Level-Satz der Datenschutzerklärung, ein geprüfter Rechtstext, der nur mit Jura geändert wird

**Punkteflug**:
Der Setzling steht dauerhaft groß auf der Seite Fortschritt, unter dem gemeinsamen Erfolg der Saison, und zeigt das erreichte Level, ohne Balken und ohne Zahl bis zum nächsten. Nur wenn eine Aktion mit Punkten (Häppchen, Stimme, Beitrag) ein neues Level bringt, fährt er kurz herein (am Desktop als Topf vom rechten Rand, auf dem Handy als Pille unten rechts), Sternchen fliegen hinein, und danach fährt er wieder hinaus; Hover oder Fokus halten ihn, Antippen führt zum Fortschritt, den Fokus nimmt er nicht. Punkte ohne neues Level zählen still mit (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026). Mit den Punkten wächst der Setzling; ist er voll, blüht die Knospe (Level-up), die Blüte wandert ins Beet darunter, und ein neuer Keim beginnt. Der Level-up wird einmal gefeiert, ohne Dialog: „Level N!“ steht im Setzling, der etwas länger draußen bleibt; Grundlage sind Level vorher und nachher in der Antwort der Aktion, ohne Speicher. Ohne Konto, bei Spielgefühl „Aus“ und ohne Einwilligung gibt es keinen Setzling; bei reduzierter Bewegung blendet er nur kurz ein, nichts fliegt, er steht sofort auf dem neuen Stand. Hinter dem Schalter `punkteflug`.
_Avoid_: Punkteglas, Sternchenglas, Fortschrittsbalken

**Merkliste**:
Die Beiträge, die eine angemeldete Person mit „Merken“ an der Karte für sich vorgemerkt hat, zuletzt gemerkt zuerst; sie stehen unter Meine Antworten im Reiter „Gemerkt“. Nur die Person selbst sieht sie, Zähler für andere gibt es nicht. Nur mit Art.-9-Einwilligung; sie geht mit dem Konto, beim Widerruf und mit einem endgültig entfernten Beitrag. Hinter einem Schalter (#758). Sie hält Inhalte (Beiträge anderer), der Spickzettel das Gelernte aus den Häppchen; beide bleiben getrennt (ADR 0007).
_Avoid_: Lesezeichen, Favoriten, Bookmarks

**Zuletzt von dir genutzt**:
Die Liste der zuletzt kopierten oder geteilten Antworten unter Meine Antworten, höchstens zehn, neueste zuerst. Anders als die Merkliste liegt sie nur im Browser (Beitragsnummer und Tag, keine Kennung) und geht nie an den Server; nur angemeldet, gelöscht beim An- und Abmelden, beim Widerruf der Art.-9-Einwilligung und mit „Liste leeren“, Einträge über 14 Tage fallen weg. Gesperrte und gelöschte Beiträge fehlen in der Anzeige. Hinter dem Not-Aus `ZULETZT_GENUTZT_MERKER` (Jura 28.11.2026).
_Avoid_: Verlauf, History

**Meilenstein**:
Eine erreichte Schwelle bei der eigenen Mitwirkung, etwa die erste Nutzung durch andere. Jeder hat einen sprechenden Namen (wofür es ihn gibt, etwa „Erstes Fundstück“; seit 14.12.2026 nach dem Wörterbuch, vorher „Erster Einwurf“), darunter klein einen Untertitel mit einer Redewendung (etwa „Augen auf“), eine kurze Beschreibung und ein Bild: ein Motiv aus Fluent Emoji in einem Medaillon, tannengrün mit Haken, wenn erreicht, grau gestrichelt mit Schloss, wenn offen; Bild und Bildnachweis stehen je Meilenstein und lassen sich einzeln durch ein eigenes Bild ersetzen. Drei Arten (#351): Wirkung (erste Nutzung durch andere, 10, 50 und 100 Nutzungen, entdoppelt wie für Punkte, erste Zustimmung anderer), Unterstützungsarbeit (der erste und 10 ausformulierte Einwürfe anderer, 10 eigene Einwürfe, die andere ausformuliert haben) und Meilensteine für das eigene Tun (interne Art `weg`, „Wegmarke“). Seit dem 28.11.2026 zählen alle Meilensteine des Servers für das Abzeichen, auch die für das eigene Tun; nur die zwei Meilensteine auf dem Gerät nicht. In sichtbaren Texten gibt es nur noch Meilensteine, das Wort „Wegmarke“ nicht mehr. Das Abzeichen steht heute nur in der Rangliste (Spielgefühl); im alten Modell stand es am Anzeigenamen, das nur steht, wenn die Person gesondert zustimmt, es anderen zu zeigen, und dann nur für Angemeldete. Gezählt wird nur mit nicht gesperrten Beiträgen; Startkonten zählen auf keiner Seite mit (weder ihre Nutzung, Stimmen und Einwürfe noch ihr Ausformulieren), und ein Startkonto und ein Konto ohne Einwilligung „Punkte und Meilensteine“ haben keine. Meilensteine werden nicht gespeichert: Wird ein Beitrag gesperrt oder gelöscht, kann ein erreichter wieder verschwinden. Die Person sieht die erreichten auf der Seite Fortschritt (bis 01.12.2026 in „Meine Beiträge“), wie die Punkte nur bei eingeschalteten Punkten; „n von m“, Stand und Balken zeigt die Seite seit 13.12.2026 nicht mehr (Erfolge zeigen, keine Aufgaben); die offenen stehen seit 14.12.2026 wieder darunter (seit 15.12.2026 zugeklappt in einer Zeile „Was es noch gibt (Anzahl)“, auch solange keiner erreicht ist), grau wie leere Plätze im Sammelalbum, nur mit Namen und einer Zeile, wie man ihn bekommt (etwa „Bewerte 10 Antworten.“), ohne Stand und ohne „noch X“ (Maintainer 14.12.2026: „Grau, mit Hinweis wie“; die zwei Meilensteine auf dem Gerät stehen erst da, wenn erreicht); einen neu erreichten nennt ein kurzer Hinweis, direkt nach dem Einwerfen (auf der Karte nach dem Einwurf), Ausformulieren, Speichern eines Kommentars oder Abstimmen; was schon genannt wurde, merkt sich nur der Browser, ohne Angaben über die Person, gelöscht bei jedem An- und Abmelden; nach dem Anmelden gilt alles bis dahin Erreichte still als gesehen. Andere Angemeldete sehen an ihren Beiträgen neben dem Anzeigenamen nur die Zahl der erreichten Meilensteine ohne die für das eigene Tun (altes Modell, ausgeschaltet), und nur nach ihrer Zustimmung zur Sichtbarkeit; Besucher nie (#351).
_Avoid_: Achievement, Badge, Erfolg

**Einwilligung Punkte und Meilensteine**:
Die eigene, freiwillige Einwilligung einer angemeldeten Person, dass Gut gesagt aus ihrer Mitwirkung Punkte und Meilensteine berechnet, die nur sie sieht, und dass Admins einen Muster-Hinweis bekommen, wenn sich zwei Konten auffällig oft gegenseitig nutzen (Art. 9 Abs. 2 lit. a DSGVO, #351). Getrennt von der Art.-9-Einwilligung zur Mitwirkung, damit niemand Punkte hinnehmen muss, um beitragen zu dürfen (Art. 7 Abs. 4); ohne sie kann die Person genauso beitragen und bewerten. Ein eigenes Häkchen in „Meine Antworten“ und in den Datenschutz-Einstellungen, in „Meine Antworten“ stattdessen eine Frage mit zwei gleichwertigen Knöpfen nach dem Einwilligungs-Budget; nichts vorausgewählt, nur mit eingeschalteten Punkten angeboten; gespeichert wird jede Antwort mit Kennung des Wortlauts und Zeitpunkt, ein Widerruf ist eine neue Antwort und wirkt sofort. Ohne sie keine Punkte, keine Meilensteine (auch nicht die für das eigene Tun), kein Abzeichen und kein Muster-Hinweis, der das Konto nennt. Das Abzeichen am Namen braucht zusätzlich die Zustimmung zur Sichtbarkeit.
_Avoid_: Opt-in, Gamification-Einwilligung

**Wegmarke** (nur intern, Art `weg`):
Ein Meilenstein für das eigene Tun, nicht für die Wirkung bei anderen (#351): der erste Einwurf (nicht verworfen), der erste Beitrag, der heute sichtbar ist (dieselbe Regel wie für die Punkte; bis 28.11.2026 erst nach drei Tagen, „Erster Beitrag hält“), der erste Kommentar, den eine sichtbare Aussage als Antwort führt, und die ersten 10 Stimmen zu fremden Beiträgen („Erste 10 Bewertungen“, 20.11.2026). Seit dem 28.11.2026 ein Meilenstein wie die anderen: Er zählt für das Abzeichen in der Rangliste, und in sichtbaren Texten heißt er nur Meilenstein; „Wegmarke“ bleibt der Name der Art im Code (`weg`) und im Schlüssel `gutgesagt-wegmarken-geraet`, damit nichts migriert werden muss. Nicht zu verwechseln mit dem Weg eines Einwurfs.
_Avoid_: Achievement, Erfolg, „Wegmarke“ in sichtbaren Texten

**Wegmarke auf dem Gerät** (nur intern):
Ein Meilenstein, den nur der Browser kennt (28.11.2026, ADR 0004), und der einzige, der nicht für das Abzeichen zählt: „Erste Antwort gepostet“ nach dem ersten erfolgreichen „Ja, gepostet“ mit Konto und „Neugier befriedigt“ nach „Fertig“ am letzten Schritt eines Rundgangs, als Moment nur angemeldet mit Spielgefühl ab „Nur für mich“ (ohne Konto keine Meilenstein-Sprache, Einführung A+). Der Server kennt sie nicht, weil „Ja, gepostet“ absichtlich nicht festhält, wer gemeldet hat. Gemerkt wird nur unter dem festen Schlüssel `gutgesagt-wegmarken-geraet`, ohne Angaben über die Person, nur bei Anmeldung und Spielgefühl ab „Nur für mich“; gelöscht beim An- und Abmelden, bei Spielgefühl „Aus“ und beim Art.-9-Widerruf. „Meine Antworten“ zeigt sie mit dem Zusatz „Auf diesem Gerät“. Keine Punkte, kein Abzeichen, keine Rangliste, keine Teamsumme.
_Avoid_: Geräte-Meilenstein, lokaler Erfolg

**Konter-Probe**:
Ein kleines Spiel ohne Konto (#786, Basisfunktion): Zu einer Aussage stehen drei sichtbare Kommentare in verschiedenen Stilen; wer spielt, tippt an, welcher bei Mitlesenden am besten wirkt, und sieht danach die echte Nutzung aller drei und die Karten zum Kopieren. Ausgewählt werden nur Kommentare für die Kommentarspalte, die drei zusammen mindestens sechsmal genutzt, mit einem klaren Spitzenreiter; dafür zählt die Nutzung je Person, Beitrag und Tag einmal (#352). Der Tipp wird nur im Browser ausgewertet und nirgends gespeichert; keine Punkte, kein Countdown, keine Rangliste. Ohne passende Aussage gibt es keinen Einstieg auf der Startseite.
_Avoid_: Quiz, Ratespiel

**Kontern-Häppchen**:
Eine freiwillige Übung in drei Schritten (Schalter `haeppchen`): 🗨️ wählen, 💡 verstehen, 📌 merken. Zu einer Aussage stehen drei Antworten mit je einem Kurzurteil, je Woche und Art fest gemischt (die Buchstaben A bis C vergibt die Anzeige); wer übt, tippt eine an; liegt der erste Tipp daneben, kommt zuerst eine **Hilfe** ohne Urteil („🧭 Tipp: Achte darauf, …“, gepflegt je Häppchen, sonst ein allgemeiner Satz je Art) und ein zweiter Versuch. Danach sieht man, welche am besten wirkt („✅ Genau: …“ oder nach zwei Tipps daneben ehrlich „🤔 Knapp daneben: …“ in Amber, ohne Abzug); als erster Treffer zählt nur der erste Tipp. Über den Antworten steht auf Wunsch die **Masche** der Aussage in einer Zeile mit Motiv aus der festen Emoji-Liste der Team-Motive (etwa „💸 Masche: Angst vor Kosten“, ohne Motiv 🎭). Wer in der Vorwoche auf diesem Gerät geübt hat und diese Woche noch nichts, beginnt mit **Auffrischen**: „Erkennst du die Masche noch?“ zur Aussage eines Häppchens der Vorwoche, zwei Masken-Chips, sofort aufgelöst, mit der Regel aus dem Spickzettel, ohne Punkte und überspringbar; die zweite Masche stammt aus früheren Häppchen, nie aus dieser Woche. Zum Ergebnis gehört eine Regel mit Beispiel und auf Wunsch „Warum wirkt das?“ mit einem Begriff aus der Kommunikationspsychologie und der Quelle (nur der Werktitel, keine Personennamen). Am Ende kommt die Regel in den **Spickzettel**, den man dort und in der Tür „Üben“ der Startseite aufklappen kann und der als Reiter in Meine Antworten steht (ADR 0007). Drei Arten: **Antworten** (welcher Kommentar wirkt bei Mitlesenden), **Nachfragen** (eine echte Frage an die Person, ohne zu argumentieren) und **Einladen** (aus einer eigenen Forderung eine Einladung machen). Je Woche (Montag, deutsche Zeit) und Art gibt es höchstens eines, erst als **Entwurf** (etwa von einem Skript über die Admin-Schnittstelle), sichtbar erst, wenn ein Admin es mit einem Klick freigibt; jede Änderung macht es wieder zum Entwurf, ohne freigegebenes Häppchen gibt es keinen Einstieg (#933). Gepflegt auf der eigenen Admin-Seite „Häppchen“ (09.12.2026): oben, ob die Tür „Üben“ diese Woche offen ist, je Art „Freigeben“ oder der Schnellweg „Vorlage nehmen + freigeben“; der nimmt aus dem **Vorrat** im Code (eine Liste je Art) das erste Häppchen, dessen Aussage noch in keinem gespeicherten Häppchen steht, legt es fest und gibt es frei. Auf der Startseite steht es in der **Tür** „Üben“ (siehe dort): die Masche des Häppchens, das als nächstes dran ist (zuerst die erste Art der Woche), ohne die Aussage selbst (erst warnen), die Häkchen der Woche und der Knopf „🎯 Los geht’s“; wer angemeldet ist und wiederkommt, sieht die Tür am Handy zuerst (**Trichter**, #934). Anders als die Konter-Probe sind die Antworten keine Beiträge, sondern gepflegter Übungstext. Der Tipp geht an keinen Server; Spickzettel, geübte Arten (acht Wochen) und der Stand nach „Später“ liegen nur im Browser und werden beim Abmelden gelöscht, außer man nutzt den Spickzettel im Konto (siehe „Spickzettel“). Gemessen wird nur, wie oft Häppchen je Woche zu Ende geübt wurden (eine Summe je Woche und Art, ohne Person und Tipp, in der Admin-Bilanz neben „Öffentlich gekontert“, #935); unter 20 je Woche nach sechs Wochen gilt das Häppchen als gescheitert. Mit Schalter `haeppchen_punkte` bringt ein geübtes Häppchen Punkte als **Quest** (siehe dort; 15, wenn schon der erste Tipp die beste Antwort war, sonst 5, auch nach dem zweiten Versuch), zeigt am Ende den Meilenstein „Drei Häppchen“, das eigene Team mit seinem Häppchen-Ziel und, nur wer in der Saison-Rangliste mitspielt, die ersten drei und den eigenen Platz. Keine Leben, keine Erinnerung, kein Kopieren oder Posten im Häppchen; Wochen-Serie siehe dort. Kurz „Häppchen“. Ist für die laufende Woche keins freigegeben, erscheint das der zuletzt freigegebenen Woche als Häppchen dieser Woche; es zählt beim Üben, bei Punkten und Serie wie ein neues (Maintainer 17.12.2026: „Letztes Häppchen“). Ein solcher **Ersatz** ist kein eigenes Häppchen der Woche: Er verdrängt die Aussage der Woche (Saal-Spruch) nicht, bringt keine Auffrischen-Frage zur selben Aussage, und in der Admin-Liste und der Bilanz steht für die Woche kein Häppchen; was mit ihm geübt wird, zählt in der Bilanz unter der laufenden Woche.
_Avoid_: Quiz, Lektion, Challenge, Streak

**Spickzettel**:
Was eine Person in Kontern-Häppchen gelernt hat, also Lernen, kein Inhalt anderer (ADR 0007): je geschafftem Häppchen eine Regel, automatisch nach dem Schritt „📌 merken“. Er steht als Reiter „Spickzettel“ in Meine Antworten, je Regel als Karte mit Masche, der besten Antwort des Häppchens („So klingt das“) und „Kopieren“. Mit **Wiederholen** deckt man bis zu fünf Karten mit Masche wie Karteikarten auf, ohne Punkte und ohne gespeicherten Stand. Welche Regeln drinstehen, weiß der Browser unter dem festen Schlüssel `gutgesagt-haeppchen` (mit Einwilligung auch das Konto, siehe unten); Masche und Antwort kommen aus der für alle gleichen Liste der freigegebenen Häppchen (`GET /api/v1/haeppchen/regeln`), ohne dass der Browser mitschickt, was er hat. Am Ende eines Häppchens steht „Neu im Spickzettel · N von M“: N Regeln im Spickzettel, M verschiedene Regeln aller Häppchen bis heute; aufklappen lässt er sich auch in der Tür „Üben“. Daneben zählt der Browser „X Häppchen geschafft“ nur aus den gemerkten acht Wochen; beim Abmelden wird der Eintrag gelöscht. Beides zählt nicht für Punkte, Rangliste oder Team. Gemerkte Antworten anderer stehen nicht im Spickzettel, sondern in der Merkliste; der Reiter verlinkt dorthin. Mit Schalter `spickzettel_konto` steht er bei Art.-9-Einwilligung auch im Konto (Häppchen und Tag, kein Text; Jura 10.12.2026, dieselbe Linie wie die geübten Häppchen), ohne eigenen Knopf; ohne Einwilligung bleibt er nur im Browser. Jede Karte lässt sich **entfernen**; Regeln, die nur im Browser stehen, bietet der Reiter zur **Übernahme** ins Konto an, „Nein“ lässt sie dort bis zum Abmelden. Das Spielgefühl „Aus“ ändert am Spickzettel nichts, er ist Lernhilfe.
_Avoid_: Lernfortschritt, Sammlung, Merkliste

**Wochen-Serie**:
Wie viele Wochen in Folge eine Person mindestens ein Häppchen zu Ende gespielt hat. Die Tür „Üben“ der Startseite zeigt davon seit 13.12.2026 nur „✓ Diese Woche dabei“ (Wortlaut Maintainer 14.12.2026, damit es nicht wie „alle Arten geschafft“ klingt), sobald die laufende Woche gespielt ist; Zahl, Rekord, Pause und die Wochenpunkte zeigt sie nicht mehr (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026), der Server liefert sie weiter. Nur für Angemeldete mit Spielgefühl ab ‚Nur für mich‘ (Schalter `wochen_serie`, nur mit `haeppchen_punkte`); der Server rechnet sie bei jedem Abruf aus den Punkte-Zeilen der Häppchen, nichts wird dafür gespeichert. Je Kalendermonat überbrückt am Server eine **Pause** eine Woche ohne Häppchen von selbst, nie zwei Wochen in Folge, auch nicht über eine Monatsgrenze. Fehlt danach eine Woche, beginnt die Zahl neu, der Rekord bleibt. Die laufende Woche gilt nie als verpasst. Die Wochenpunkte beginnen mit dem ersten Häppchen. Weil die Zeilen nach 400 Tagen gehen, reichen Serie und Rekord höchstens gut 57 Wochen zurück. Keine Punkte, keine Erinnerung, keine Verlust-Texte (ADR 0004, Ergänzung 09.12.2026).
_Avoid_: Streak, Strähne

**Tür**:
Einer der zwei gleich großen Einstiege oben auf der Startseite (Entscheidung Maintainer 09.12.2026, „Zwei Türen gleichwertig“): **Üben** (🎯, bis 10.12.2026 „Spielen“; Unterzeile „1 Minute am Tag“, ohne Konto „1 Minute am Tag, ohne Konto“; das offene Kontern-Häppchen der Woche mit seiner Masche und den Häkchen der Woche, sonst die Konter-Probe) und **Antwort finden** (bis 10.12.2026 „Spruch kontern“; das Suchfeld mit der Bestandszahl, der Knopf heißt ebenfalls „Antwort finden“). Neue sehen am Handy zuerst „Antwort finden“, Wiederkehrende zuerst „Üben“ (Regel des Trichters, #934). Gibt es weder Häppchen noch Konter-Probe, fällt „Üben“ weg. Im Code heißen die Komponenten weiter `app-spielen-tuer` und `app-kontern-tuer`.
_Avoid_: Kachel (das sind die Kacheln weiter unten), Einstieg

**Aktion (früher Saal-Spruch)**:
Eine öffentliche Aussage, die ein Admin für einen bestimmten Tag festlegt (Paket `k_begruessung`), weil sie gerade im Netz kursiert, auf Wunsch mit einem Anlass-Titel aus Emoji und höchstens 30 Zeichen (etwa „❄️ Eis am Windrad“). Bis v1.1.1 hieß sie „Saal-Spruch“: an den Tagen der BDK jeden Morgen die Aussage, die gerade unter Beiträgen zur BDK im Netz kursierte. Seit v1.1.2 heißt sie in der Oberfläche „Aktion“ (Entscheidung 12.12.2026: „als Aktionsfeature macht das ja Sinn“); Schalter, Schnittstellen (`/saal-spruch`, `/moderation/saal-sprueche`), Code und Tabelle (`saal_sprueche`) behalten den alten Namen. Die Startseite zeigt sie oben als Karte: im BDK-Zeitfenster der Admin-Einstellungen „Heute im Netz zur BDK:“ mit der Aktion von heute; sonst an ihrem eigenen Tag „Heute im Netz: <Anlass>“, wenn sie einen Anlass hat, und ohne Anlass „Aussage der Woche:“. Außerhalb des BDK-Zeitfensters zeigt die Karte die jüngste Aktion seit Montag, ein Eintrag trägt so die ganze Woche (Rückkehr-Rundgang 07.12.2026); an den Folgetagen heißt sie wieder „Aussage der Woche:“, denn „Heute im Netz“ stimmt nur am Tag selbst. Gibt es in der Woche ein freigegebenes Kontern-Häppchen, trägt die Tür „Üben“ die Woche (seit 09.12.2026 mit der Masche, nicht der Aussage), und die Karte entfällt außerhalb des BDK-Zeitfensters; nur eine Aktion mit Anlass zeigt sie an ihrem eigenen Tag trotzdem (Entscheidung 12.12.2026: „Anlass geht vor“). Die Karte trägt die Frage „Wie würdest du antworten?“ und den Knopf „Antworten ansehen“, der die Suche mit der Aussage startet; findet die Suche dazu nichts, steht dort „Dazu gibt es noch keine Antwort“ und der Knopf „Antwort beitragen“ öffnet das Kommentar-Formular (Rundgang 2, 28.11.2026). Beim Speichern warnt die Admin-Seite, wenn die Suche zur Aussage nichts findet. Je Tag höchstens eine, der Tag gilt in deutscher Zeit; gepflegt auf der Admin-Seite „Häppchen“, eingeklappt unter „Aktionen“, einzeln oder mit „Aktionen-Datei importieren“: eine YAML-Datei mit `themen` und `tage`, aus der nur die Tage mit `aktion: true` mit Anlass und Aussage ihres Themas kommen; erst eine Vorschau (neu, ersetzt, unverändert, vergangen, nicht lesbar), dann „Übernehmen“. Links, Kanaltexte und alles Übrige der Datei bleiben unbeachtet. Nur Text, keine Namen, nichts zur Person. Die Karte geht allgemeinen Zahlen und „Dein nächster Schritt“ vor (Rundgang 2, 28.11.2026), nicht eigenem Neuem, und wartet, solange ein Rundgang-Angebot auf der Startseite steht. Auf der einfachen Startseite (Schalter `start_einfach`) ist die Aktion an ihrem eigenen Tag (und im BDK-Zeitfenster) das eine Ziel: die Zielkarte (seit 16.12.2026 weiß, vorher gelb) „Heute im Netz: <Anlass>“ mit „Antwort ansehen“, sofern die Suche dazu Antworten hat (Entscheidung Maintainer 15.12.2026); Eigenes steht dann unter der Suche. Sonst, also als „Aussage der Woche“ oder ohne Antwort, ist sie das erste Gespräch im Bereich „Frisch aus der Community“, mit demselben Titel als kleiner Zeile darüber; am Handy ersetzt sie dort das eine Gespräch.
_Avoid_: Saal-Spruch (in der Oberfläche; nur noch im Code), Spruch, Spruch des Tages (klingt nach Kalenderspruch), Tagesaussage, Aktionstag

**Zustimmung zur Sichtbarkeit**:
Die gesonderte Einwilligung einer Person, dass andere Angemeldete ihre Meilenstein-Abzeichen am Anzeigenamen sehen (#351, ADR 0004). Ab dem ersten erreichten Meilenstein, der nicht für das eigene Tun ist, fragt „Meine Antworten“ einmal mit einer kurzen Frage und zwei gleichwertigen Knöpfen, nichts ist vorbelegt; was die Einwilligung außerdem wissen muss (nicht nur Mitglieder sind angemeldet, Screenshots, Datenschutzerklärung), steht aufklappbar unter „Mehr dazu“ direkt darunter; die Antwort lässt sich dort jederzeit ändern, ein Nein wirkt sofort. Gespeichert wird jede Antwort mit Zeitpunkt und Kennung des Wortlauts. Sie setzt die Art.-9-Einwilligung voraus, ersetzt sie aber nicht: Ohne Art.-9-Einwilligung gibt es keine Meilensteine und damit nichts zu zeigen, und ein Widerruf der Art.-9-Einwilligung hält ein früheres Ja als Nein fest. Gilt bisher nur für Abzeichen; Punkte, Level, Quests und Ranglisten bekommen ihre eigene.
_Avoid_: Opt-in, Freigabe, Sichtbarkeitseinstellung

**Einwilligungs-Budget**:
Die Regel, wann die App eine Einwilligungsfrage stellen darf (#788, Basisfunktion): höchstens eine neue Frage je Besuch und höchstens vier im ersten Monat des Kontos. Ein Besuch ist ein Laden der App im Tab; was schon gefragt wurde, steht nur im Arbeitsspeicher, nicht im Browser und nicht auf dem Server. Die Art.-9-Einwilligung und das Team beim Einlösen eines Teamlinks gehören zum Beitreten und kommen immer, verbrauchen aber den Besuch. Die Frage nach Punkten und Meilensteinen kommt erst beim Öffnen von „Meine Antworten“ nach der ersten Stimme oder einem „Ja, gepostet“ im selben Besuch, nie direkt nach einem Lob; die Zustimmung zur Sichtbarkeit wartet, wenn im Besuch schon eine Frage kam. Die Wortlaute bleiben dieselben. Die Regel steht an einer Stelle im Frontend (`shared/einwilligungs-budget`).
_Avoid_: Consent-Management, Einwilligungswand

**Update-Mail**:
Eine Mail mit Neuigkeiten zu Gut gesagt, höchstens alle 28 Tage, an Konten, die in den Datenschutz-Einstellungen das Häkchen „Neuigkeiten per Mail“ gesetzt haben (Schalter `update_mail`, Jura-Akte 09.12.2026). Das Häkchen ist eine eigene Einwilligung nach Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a DSGVO mit eigener Kennung (`update-mail-2026-12-09`), nichts vorbelegt, an keine andere gekoppelt; gefragt wird nur in der App, nie per Rundmail, und es ist keine Frage im Sinn des Einwilligungs-Budgets. Empfänger:innen sind nur Konten mit Einwilligung und bestätigter Adresse im Realm; die Adresse liest der Server erst beim Versand, eine Adressliste gibt es in der App nicht. Ein Admin schreibt sie auf der Admin-Seite „Update-Mail“ (Betreff, Markdown, bis zu drei Bilder), sieht eine Vorschau, schickt einen Test an die eigene Adresse und verschickt nach einer Rückfrage mit der Zahl der Empfänger:innen. Kein Öffnungs- oder Klick-Zähler, keine Kennung in Links; abbestellen geht mit einem Klick über den Abmeldelink (signiertes Token ohne Kennung im Klartext, dazu `List-Unsubscribe`) oder in den Datenschutz-Einstellungen. Eine Dienst-Info (geänderte Nutzungsbedingungen, Sicherheitsvorfall) ist keine Update-Mail und enthält keinen Update-Teil.
_Avoid_: Newsletter, Rundmail, Marketing-Mail

**Meine Einwürfe**:
Der Tab in „Meine Antworten“, in dem eine Person ihre eigenen Einwürfe mit ihrer Stufe sieht: Ausformulierte führen zu ihren Beiträgen, verworfene sind als solche erkennbar. Ist keiner der Beiträge eines ausformulierten Einwurfs mehr sichtbar, steht statt „Ausformuliert“ „Beitrag gesperrt“ oder „Beitrag gelöscht“, und es gibt nichts anzusehen; so auch beim Einwerfen. Im Fangkorb steht Ausformuliertes nicht. Nach dem Ausformulieren des eigenen Einwurfs führt „Zu meinen Einwürfen“ hierher; nach einem fremden geht es mit „Zum Fangkorb“ in den Fangkorb. Hier erfährt der Einwerfer, was aus seinen Fundstücken geworden ist. Die Karten bieten dieselben Griffe wie im Fangkorb; ein offener Einwurf lässt sich von hier aus gleich destillieren.
_Avoid_: Meine Funde, Mein Fangkorb, Eingereichtes

**Meine Aussagen**:
Der dritte Tab in „Meine Antworten“: die Aussagen, die eine Person selbst angelegt hat, je mit den Beiträgen, die darauf antworten. Antworten anderer aus den letzten sieben Tagen tragen „Neu“; ihre Zahl steht als Kachel unter „Seit deinem letzten Besuch“, und ein Punkt am Ziel „Meine“ der Hauptnavigation zeigt sie an, bis „Meine Antworten“ offen war; denselben Punkt setzen neues Wirkungs-Echo und neues Danke, deren Kacheln ebenfalls nach „Meine Antworten“ führen. Wer geantwortet hat, steht nicht da, nur ob es die Person selbst war (#760).
_Avoid_: Meine Behauptungen, Meine Fragen

**Nutzungsstatistik**:
Wie oft die Beiträge einer Person genutzt wurden, insgesamt und je Beitrag; unter Meine Antworten steht die Gesamtzahl. Jede Person sieht nur die eigene; wessen Statistik gemeint ist, ergibt sich aus der Anmeldung, nie aus einer Kennung in der Adresse.
_Avoid_: Usage Stats, Nutzerstatistik

**Bilanz**:
Der Abgleich der Kennzahlen nach dem öffentlichen Launch mit der Basislinie aus dem internen Launch (#417). Admins sehen die Kennzahlen dafür je Kalenderwoche: Personen pro Tag, die suchen (Wochenmittel der Personen aus den Tageszählern der Suchen), Nutzungen pro Woche, Anteil der Suchen ohne Treffer und Nutzungen je Suche. Feste Zielwerte gibt es nicht; ein Signal ist eine Abweichung von der Basislinie.
_Avoid_: Zielerreichung, KPI, MVP-Ziele

**Basislinie**:
Die Werte der Kennzahlen aus dem internen Launch, an denen die Bilanz misst: je Kennzahl der Median der Wochen 2 bis 4. Sie wird in #348 festgehalten, solange die Nutzungen dieser Wochen noch nicht gelöscht sind. Keine Zielvorgabe, sondern der Vergleichswert.
_Avoid_: Zielwert, Benchmark

**Betriebskennzahlen**:
Zahlen über den Betrieb der Anwendung, nicht über Inhalte oder Personen: wie viele Anfragen mit welchem Ergebnis eingehen und wie lange die Suche dauert. Der Betrieb liest sie für Alarme; sie tragen keine Kennung, keine Suchanfrage und keine Sitzung. Die Kennzahlen, die Admins sehen, sind etwas anderes.
_Avoid_: Metriken (ohne Zusatz), Monitoring

## Personen

**Nutzende**:
Alle Personen, die Gut gesagt verwenden, angemeldet oder nicht. Sie sind entweder Besucher oder Mitwirkende.
_Avoid_: User, Nutzer, Anwender

**Mitwirkende**:
Angemeldete Personen, die suchen, einwerfen, destillieren, ausformulieren und bewerten dürfen. Heute sind das Mitglieder der Netzbegrünung und Personen mit einem Konto aus einer Einladung oder aus einem umgezogenen Beta-Zugang.
_Avoid_: User, Mitglieder

**Beta-Zugang**:
Ein einzeln freigeschaltetes Konto für eine Person, die ohne Netzbegrünung-Mitgliedschaft mitwirken soll. Bis zum Umstellen auf den eigenen Realm steht es mit eigener Kennung und Passwort in einer Datei der BFF (Anmeldung über „Direktanmeldung“). Beim Umstellen zieht es in das Konto im Realm mit derselben Mail-Adresse um, samt Beiträgen; danach ist es ein Konto mit Mail und Passwort wie eines aus einer Einladung, und die Datei entfällt (#488). In der Entwicklung bleibt die Datei mit Beispielkonten.
_Avoid_: Beta-Account, manueller User, Managed User

**Direktanmeldung**:
Die Anmeldung eines Beta-Zugangs mit Mail-Adresse und Passwort direkt an der BFF, ohne Keycloak. Nach dem Umzug der Beta-Zugänge in den Realm (#488) gibt es sie nur noch in der Entwicklung. Nicht zu verwechseln mit der Anmeldung mit Mail und Passwort im Realm, die über Keycloak läuft.
_Avoid_: Managed Login, Managed Auth, Dummy-Login

**Netzbegrünung-Login**:
Die Anmeldung mit dem Konto bei der Netzbegrünung, der Weg für Mitglieder der Netzbegrünung. Seit dem 20. November 2026 läuft sie über den eigenen Realm von Gut gesagt (#429), in dem die Netzbegrünung Identity Provider ist; die Kennung ist die des Kontos in diesem Realm. „Mit Netzbegrünung anmelden“ auf der Login-Seite führt direkt zur Netzbegrünung, ohne die Anmeldeseite des Realms; Konten aus einer Einladung melden sich dort über „Mit Einladungskonto anmelden“ an. Die anderen Kontoarten sind der Beta-Zugang und das Konto aus einer Einladung. Wird ein Konto gelöscht, endet seine Sitzung in Gut gesagt erst, wenn seine Kennung auch in Gut gesagt als gelöscht eingetragen ist (Löschkonzept).
_Avoid_: Keycloak-Login, SSO-Login, Vereinslogin

**Realm**:
Der eigene Bereich von Gut gesagt im Identitätsdienst Keycloak, der Realm „gutgesagt“ (#429, ADR 0006). Darin liegen die Konten aus dem Netzbegrünung-Login und aus Einladungen, mit Mail-Adresse als Benutzername, Passwort, Mail-Bestätigung und Zustimmung zu den Nutzungsbedingungen; Gut gesagt selbst speichert davon nur die Kennung und den Anzeigenamen. In Texten für Nutzende, etwa der Datenschutzerklärung, heißt er Anmeldedienst.
_Avoid_: Mandant, Tenant, Keycloak (für den Realm allein)

**Einladung**:
Ein Link, mit dem Personen ohne Netzbegrünung-Mitgliedschaft selbst ein Konto in Gut gesagt anlegen: Vor- und Nachname und Mail-Adresse eingeben, Passwort über die Mail von Keycloak festlegen (der Link bestätigt dabei die Adresse), danach anmelden. Nach dem Anmelden (und der Frage nach Nutzungsbedingungen und Einwilligung) begrüßt die App mit einem Satz zum Gewinn und dem Knopf „Erste Antwort suchen“, der ins Suchfeld der Startseite führt; bei einem Teamlink steht nach dem Teamergebnis derselbe Knopf als „Antwort suchen“ vor „Zu meinen Teams“. Ein Admin legt sie im Admin-Dashboard an, mit einer Notiz für Admins (wofür sie ist, ohne Namen; nicht zu verwechseln mit dem Hinweis an einem Einwurf), der Zahl erlaubter Einlösungen und dem letzten gültigen Tag, und kann sie ab- und wieder einschalten. Gruppenlink und persönlicher Link sind dieselbe Einladung mit anderen Zahlen. Trägt sie zusätzlich ein Team, ist sie ein Teamlink. Gezählt wird nur, wie oft sie eingelöst wurde, auch für eine Adresse, die schon ein Konto hat; von wem, steht nirgends. Ein Konto aus einer Einladung, für das nie ein Passwort gesetzt wurde (Link nie geöffnet oder danach abgebrochen), wird nach der Frist im Löschkonzept gelöscht.
_Avoid_: Einladungscode, Registrierungslink, Invite, Gutschein

**Warteliste**:
Interessierte ohne Einladung schicken über „Feedback“ ihre Mail-Adresse und bekommen daraus eine Einladung. Auf der Anmeldeseite heißt der Weg seit 15.12.2026 „Ich hätte gern eine Einladung“ und öffnet direkt das Feedbackfeld, dort mit dem Titel „Einladung“ und der Mail-Adresse als Pflicht. Keine eigene Liste im System: Die Einträge sind Feedback mit vorbelegtem Text, die Adresse dient nur der Einladung.
_Avoid_: Anmeldeliste, Vormerkung

**Einlösung**:
Ein Aufruf einer Einladung mit einer Mail-Adresse, solange sie gilt. Sie zählt, auch wenn es zur Adresse schon ein Konto gibt oder die Adresse einen Tippfehler hat; nur wenn Keycloak das Konto nicht anlegen konnte, wird sie zurückgenommen. Die Zahl erlaubter Einlösungen begrenzt eine Einladung.
_Avoid_: Platz, Anmeldung (für den Zähler), Registrierung

**Team**:
Eine Gruppe, die eine Einladung stiftet. Es gibt zwei **Teamarten**, die der Admin an der Einladung wählt: ein **Team nach Anlass, Ort oder Saison** (Standard), etwa „Team BDK 26 Berlin“ oder „Team Bayreuth“, und ein **Team nach Gruppe**, benannt nach einer Gruppe, etwa „Netzfeuerwehr“ oder „Die grüne Welle“. Für ein Team nach Gruppe gelten vier Bedingungen (juristische Prüfung 25.11.2026): 1. nur Gruppen, die öffentlich unter diesem Namen auftreten; 2. vorher schriftliche, widerrufliche Zustimmung der Gruppenleitung, nach Widerruf wird das Team umbenannt; 3. die Gruppe bekommt nie Namen, Listen oder eigene Zahlen und steuert nichts; 4. keine Namen, die eine weitere besondere Kategorie erkennen lassen. Bei einem Team nach Gruppe ist der Teamname genau der Name der Gruppe, so wie sie öffentlich heißt, ohne Zusätze wie Ort oder Jahr (die Saison steht getrennt); so nennt ihn die Begrüßung. Nach einem Widerruf wird nur in einen neutralen Namen nach Anlass, Ort oder Saison umbenannt; eine Umbenennung in eine andere Gruppe braucht eine neue Einwilligung der Mitglieder, also einen neuen Teamlink. Ein Team nach Anlass, das schon den Namen der Gruppe trägt, wird erst nach deren schriftlicher Zustimmung und dann ohne neue Ja-Frage zum Team nach Gruppe (juristische Nachfrage 08.12.2026); der Gruppenname muss dabei, ohne Groß/klein, Leerraum und Satzzeichen, als ganze Wörter im bisherigen Namen stehen, denn die Mitglieder haben nur diesem Namen zugestimmt. Ein Team nach Gruppe darf nur eine **Schreibkorrektur** bekommen: dieselbe Gruppe, höchstens 2 Zeichen Unterschied, mit dem Häkchen „gleiche Gruppe, nur Schreibweise“, ohne neuen Hinweis. Beim Wechsel zum Team nach Gruppe sehen die Mitglieder unter „Meine Teams“ einmal einen Hinweis, dass das Team jetzt mit Zustimmung der Gruppe so heißt und (in der laufenden Saison) für die ganze Saison gilt, wer verantwortlich ist und dass sie es jederzeit verlassen können. Umbenannt wird im Admin-Dashboard unter Einladungen mit **„Team umbenennen“**, je Team und Saison in einer Transaktion an Einladungen, Mitgliedschaften, Nummernzähler, Wochen- und Stundenzählern und Quests; Nummern, Beitrittstage und Einwilligungen bleiben, und jede Umbenennung steht ohne Personendaten und ohne alten Namen im Nachweis `team_umbenennungen`. Den Tag der schriftlichen Zustimmung trägt der Admin an der Einladung ein, als Nachweis nur für Admins, ohne Namen. Ohne den Tag lässt sich ein Teamlink nach Gruppe nur **abgeschaltet** anlegen (vorbereiten); den Tag trägt der Admin einmal nach (nicht in der Zukunft, danach nur über „Team setzen“ oder „Team umbenennen“ änderbar), erst dann lässt sich der Link einschalten; die Begrüßung sagt dann über der Frage, dass das Team mit Zustimmung der Gruppe nach ihr benannt ist, allein die Netzbegrünung verantwortlich ist und die Gruppe keine Daten bekommt. Lehnt die Gruppe ab oder antwortet sie bis zur Frist nicht, löscht ein Admin den vorbereiteten Link („Löschen“ geht nur ohne Einlösung). Die Teamart eines bestehenden Teams ändert nur „Team umbenennen“: Ein neuer Link nach Gruppe unter dem Namen eines Teams nach Anlass wird abgelehnt, ebenso ein Link nach Anlass unter dem Namen eines Teams nach Gruppe; ein Team mit Links beider Arten aus alten Daten gilt als Gruppe. Den letzten Link eines Teams nach Gruppe mit Mitgliedern nimmt „Team setzen“ nicht weg. Kein Team trägt den Namen einer Person oder einen Namen zu Religion, Gesundheit, sexueller Orientierung, Herkunft oder Gewerkschaft. Ein Team ist kein eigener Datensatz: Es besteht aus Name, Motiv (ein Emoji aus einer festen Liste ohne Symbole zu Religion, Gesundheit, Sexualität oder Herkunft, ohne Personen und Flaggen, immer mit seinem deutschen Namen daneben, auf der Begrüßung des Teamlinks groß mit dem Namen als Alternativtext neben dem Teamnamen (Entwurf J, 28.11.2026); Teams von vor dem 28.11.2026 tragen eines der Motive der Meilensteine) und Saison an den Einladungen und an den Mitgliedschaften; dasselbe Team in einer anderen Saison zählt neu. Ein Konto kann in mehreren Teams sein. Die Zugehörigkeit kann zusammen mit dem Namen auf politische Haltung und Ort schließen lassen (Art. 9 DSGVO), deshalb sehen Admins je Team nur die Zahl der Mitglieder, keine Liste und keinen Export, und die Person selbst sieht ihre Teams unter „Meine Teams“. Am Anzeigenamen erscheinen die Teams der aktuellen Saison nur, wenn der Schalter `teams_oeffentlich` an ist und die Person dafür gesondert eingewilligt hat, und nur für Angemeldete. Alles nur mit dem Schalter `teams`; ist er aus, ist jede Einladung ein reiner Kontolink.
_Avoid_: Gruppe, Clan, Gilde, Community

**Teamlink**:
Eine Einladung mit einem Team (Name, Motiv, Saison, Teamart; bei einem Team nach Gruppe dazu der Tag der schriftlichen Zustimmung der Gruppenleitung). Ohne Konto legt sie wie jede Einladung ein Konto an; wer schon angemeldet ist, tritt über sie nur dem Team bei, ohne neues Konto, und das zählt wie eine Einlösung gegen die erlaubten Einlösungen. Zweimal derselbe Teamlink zählt einmal. Ob die Person dem Team beitritt, entscheidet sie auf der Begrüßung mit zwei gleichwertigen Knöpfen („Ja, speichert, dass ich im Team X bin“ und „Nein, ohne Team weiter“); ohne Ja bleibt es bei der Einlösung wie bei jeder Einladung. Welche Einladung jemand genutzt hat, steht auch hier nirgends. Vor den Knöpfen steht der ganze Kurzwortlaut der Einwilligung (`team-2026-11-28`, Seite nach Entwurf J vom 28.11.2026). Mitglieder geben den Teamlink ihres Teams selbst weiter: Unter „Meine Teams“ steht je Team der aktuellen Saison der Knopf **„Leute einladen“** (Entscheidung 28.11.2026). Er zeigt einen aktiven Teamlink genau dieses Teams (gleicher Name, gleiche Saison; nicht abgeschaltet, nicht abgelaufen, nicht aufgebraucht) zum Kopieren oder Teilen: „Bring Leute mit: Über diesen Link kommen sie ins Team X. Noch Plätze frei.“, ab weniger als 10 freien Plätzen „Nur noch wenige Plätze.“ Die genaue Zahl sehen Mitglieder nie: Sie wäre ein Live-Zähler der Beitritte, und wer den Link einer bestimmten Person gibt, sähe, dass sie beigetreten ist (Jura-Kurzprüfung 28.11.2026). Weil die Mitgliedschaft nicht speichert, über welchen Link sie entstand, ist es bei mehreren der mit den meisten Restplätzen (intern gezählt); gibt es keinen, steht „Gerade ist kein Einladungslink offen.“ Mitglieder sehen nur den Link und diese Stufe, keine Notiz, keine Zähler anderer Links, keine Personen; die Plätze zählen gegen dasselbe Kontingent.
_Avoid_: Team-Einladung, Gruppenlink (das ist eine Einladung für viele), Invite

**Vertrauenssatz**:
Entfallen mit dem Kurzwortlaut `team-2026-11-28` (28.11.2026), der ihn als „Du zählst zur Teamsumme.“ enthält; der Schalter `teamlink_vertrauenssatz` wirkt seitdem nicht mehr. Früher: der Satz auf der Begrüßung eines Teamlinks nach den Sätzen vor der Frage und vor den Knöpfen: „Beitreten heißt: Du zählst zu diesem Team und trägst zu seiner Summe bei.“, bei einem Team nach Gruppe dazu „Die Gruppe, nach der es benannt ist, bekommt keine Daten über dich.“ (vorläufige juristische Einschätzung 26.11.2026). Bei einem Team nach Anlass, Ort oder Saison steht nur der erste Satz, weil es nach keiner Gruppe benannt ist. Nur mit dem Paket `teams`, weil der Satz dessen Summe verspricht; eingeschaltet wird er erst, wenn Jura geprüft hat, was Mitglieder voneinander sehen. Nicht zu verwechseln mit dem Satz über der Frage bei einem Team nach Gruppe (Zustimmung der Gruppe, allein die Netzbegrünung verantwortlich), der unabhängig davon steht.
_Avoid_: Vertrauenszeile, Datenschutzsatz, Disclaimer

**Mitgliedschaft**:
Der Eintrag, dass ein Konto in einem Team ist: Kennung, Teamname, Motiv, Saison, laufende Nummer, Tag des Beitritts sowie Kennung des Wortlauts und Zeitpunkt der Einwilligung, ohne Bezug zur Einladung. Sie entsteht nur nach der eigenen, ausdrücklichen Einwilligung (Wortlaut `team-2026-11-28`, der Kurzwortlaut, vorher `team-2026-11-26`, beide gelten; Art. 6 Abs. 1 lit. a und Art. 9 Abs. 2 lit. a DSGVO), die auch abdeckt, dass die Zahl der Beiträge, Bewertungen und Kommentare und der Meldungen „Ja, gepostet“ in eine Summe des Teams eingeht, die nur Mitglieder des Teams sehen (Team-Fortschritt), getrennt von der Art.-9-Einwilligung und von „Punkte und Meilensteine“. Beim Einlösen ohne Anmeldung entsteht sie nur, wenn Keycloak dabei ein neues Konto anlegt; wer schon ein Konto hat, tritt angemeldet bei. Je Konto, Team und Saison gibt es höchstens eine. Die Nummer zählt je Team und Saison ab 1 und wird nie neu vergeben, auch nicht nach „Team verlassen“; am Anzeigenamen steht sie nicht. „Team verlassen“ unter „Meine Teams“ widerruft die Einwilligung und löscht die Mitgliedschaft sofort, die Löschung des Kontos alle (Löschkonzept). Ob die Teams am Namen erscheinen dürfen, ist eine zweite, eigene Einwilligung je Konto (Wortlaut `team-oeffentlich-2026-12-09`, vorher `team-oeffentlich-2026-11-25`, beide gelten), die nur gefragt wird, solange der Schalter `teams_oeffentlich` an ist; zurücknehmen lässt sie sich jederzeit im Profilmenü unter „Datenschutz-Einstellungen“ (Zeile „Teams am Namen: sichtbar“), auch bei ausgeschaltetem Schalter, und unter „Meine Teams“.
_Avoid_: Mitglied (ohne Zusatz meint es die Netzbegrünung), Membership

**Saison**:
Der Zeitraum, zu dem ein Team gehört, frei benannt, höchstens 20 Zeichen, etwa „Winter 26/27“ oder das Jahr „2026“. Saisons laufen im Jahreszeiten-Takt, je etwa drei Monate (etwa „Winter 26/27“ vom 30.11.2026 bis 28.02.2027); Ereignisse wie BDK oder Wahlkämpfe sind keine eigene Saison, sondern Teams nach Anlass innerhalb der laufenden. Pflicht an jedem Teamlink und jeder Mitgliedschaft. Ein Admin kann Saisons auf der Admin-Seite „Schalter“ anlegen, mit Name, erstem und letztem Tag und einem Gemeinschaftsziel (#782); sie überschneiden sich nie, es läuft also höchstens eine. Die laufende Saison ist die **aktuelle Saison**, in einer Lücke zwischen zwei Saisons die zuletzt beendete, bis die nächste beginnt, unabhängig vom Balken; solange noch keine Saison begonnen hat, gilt die Einstellung „Rückfall-Saisonname (nur ohne laufende Saison)“ auf derselben Seite (Standard: das laufende Jahr; zugeklappt, solange eine Saison läuft). Die aktuelle Saison entscheidet, welche Teams am Anzeigenamen erscheinen. Neue Teamlinks bekommen als Vorschlag die laufende Saison, sonst die nächste angelegte, ohne beides die aktuelle Saison; lässt der Admin die Saison leer, trägt der Dienst diesen Vorschlag ein. So trägt ein Teamlink, der vor dem Saisonbeginn angelegt wird, schon den Namen der Saison, in die er fällt, und „Meine Teams“ zählt Teams dieser nächsten Saison nicht zu den vergangenen. Name und erster Tag stehen fest, sobald eine Saison läuft, weil Teamlinks und Mitgliedschaften den Namen als Kopie tragen; löschen lässt sie sich nur vor ihrem Beginn. Ein Teamlink trägt dazu die ID seiner Saison; sobald es Saisons gibt, muss er eine vorhandene nennen. Benennt ein Admin eine geplante Saison um, ziehen Teamlinks, Mitgliedschaften, Nummern, Wochenzähler und Quests mit (Befund 6 des Gamification-Checks). „Meine Teams“ zeigt alle Saisons, vergangene als Abzeichen.
_Avoid_: Season, Staffel, Spielzeit

**Gemeinschaftsziel**:
Das Ziel aller zusammen in einer Saison, gezählt in Widerspruchs-Wochen. Seit 13.12.2026 zeigt die App nur das Erreichte („zusammen schon N-mal öffentlich widersprochen“), ohne Ziel und Balken und nur auf der Seite Fortschritt, also nur mit Konto; dort steht es seit 15.12.2026 für alle zuoberst, vor Pflanze und Punkten, unter dem Titel „Gemeinsam gut gesagt“ (vorher auf der Startseite als Fortschrittsbalken, auch ohne Konto; Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026); das Ziel pflegen Admins weiter an der Saison. Für alle sichtbar erst, wenn es einmal drei abgeschlossene Wochen hintereinander mit je mindestens 25 verschiedenen Menschen gab, die „Ja, gepostet“ gemeldet haben (Stellschrauben `SEMANTIC_SEARCH_SAISON_ZIEL_SCHWELLE_WOCHEN` und `_MENSCHEN`; die Datenschutzerklärung nennt die Zahlen; wer eine der beiden ändert, zieht den Satz dort nach); vorher sehen nur Admins den Stand. Solange die Saisonzahl 0 ist, gibt es den Bereich nicht. Kein Ende und keine Frist, nichts verfällt. Basisfunktion.
_Avoid_: Challenge, Quest (die bringt Punkte)

**Bestandszahl**:
Wie viel schon da ist und was dazukommt, in der Tür „Antwort finden“ der Startseite: „800 Antworten parat · +10 diese Woche“ (seit den Zwei Türen, 09.12.2026; vorher in der Unterzeile unter „Nie wieder sprachlos“ mit „ist deine die nächste?“, das entfällt). Der Bestand zählt die sichtbaren Kommentare, dieselbe Zahl, die `/getMetrics` ohnehin für alle liefert; die Aussagen zählen nur noch für die Mindestgrenze (mindestens eine), die Zeile nennt sie nicht. Er ist nach unten gerundet (unter 10 genau, bis 99 auf Zehner, bis 999 auf 50er, bis 9.999 auf Hunderter, darüber auf Tausender), damit er nicht täglich zuckt und nie mehr nennt, als da ist. Unter 10 Kommentaren oder ohne Zahl steht „Antworten aus der Community“; nach einer gescheiterten Zählung bleibt die letzte Zahl. Der **Zuwachs** ist die Zahl der Kommentare, die in den letzten sieben Tagen (rollierend, in der Oberfläche „diese Woche“) sichtbar dazukamen, gerundet wie der Bestand und nie größer als er, gezeigt erst ab 3; nie „+0“ (Entscheidung des Maintainers 09.12.2026: „„+N“ behalten“). Nur Inhalte, nie Personen, Nutzung oder Konten; der Bestand hängt deshalb an keinem Schalter (Entscheidungen des Maintainers vom 25. und 26.11.2026). Die Oberfläche schreibt hier bewusst „Antworten“; im Code heißen sie Kommentare.
_Avoid_: Statistik, Zähler, Nutzerzahl

**Widerspruchs-Woche**:
Die Einheit der Saisonzahl: je Kalenderwoche eine Person, die öffentlich gekontert hat. Die Saisonzahl ist die Summe der Wochenzahlen von „Öffentlich gekontert“ über die abgeschlossenen Wochen der Saison, angebrochene Wochen am Rand eingeschlossen; grenzen zwei Saisons in einer Woche aneinander, zählt diese Woche nur für die Saison, in der ihr Montag liegt; die laufende Woche zählt erst nach ihrem Ende. Wer drei Wochen dabei ist, zählt dreimal, deshalb heißt es in der Oberfläche (Seite Fortschritt) „zusammen schon N-mal öffentlich widersprochen“ und beim Ziel „N von Z“, nie „N Menschen“ und auch nicht „N Widerspruchs-Wochen“ (das Wort bleibt im Code, in der Admin-Seite „Saisons“ und in den Texten über die Zählung; zwei Einheiten nebeneinander lasen sich wie zwei Zahlen, UX-Review 26.11.2026 Nr. 14): Verschiedene Menschen über die ganze Saison lassen sich ohne neue Datenspur nicht zählen. Hat nichts mit dem Widerspruch gegen eine Sperre zu tun.
_Avoid_: Menschen, Teilnehmende, Widerspruch (das ist der Einwand gegen eine Sperre)

**Team-Fortschritt**:
Was ein Team in der letzten abgeschlossenen Woche gemeinsam bewirkt hat, unter „Meine Teams“ je Team der aktuellen Saison: die Zahl der Beiträge (jeder Beitragstyp, Kommentare eingeschlossen), Bewertungen und Meldungen „Ja, gepostet“ seiner Mitglieder, aus dem Wochenzähler. Nur Mitglieder sehen ihn, nie die laufende Woche, und erst ab 5 Mitgliedern mit Einwilligung `team-2026-11-26` oder `team-2026-11-28`; darunter steht „Euer Team wächst noch, ab 5 zeigen wir eure gemeinsame Wirkung“. Keine genaue Zahl: unter 10 „weniger als 10“, darüber auf 5 gerundet. Team gegen Team nur im Duell der Woche (ADR 0004); Zahlen eines Teams sieht außer seinen Mitgliedern nur das gepaarte Team. Im Paket `teams` (#784). Mit dem Schalter `team_live` dazu der **Live-Stand** (siehe „Stundenblock“). Mit dem Schalter `team_stand` steht statt dreimal „weniger als 10“ ein Satz und nach „Ja, gepostet“ „Dein „Ja, gepostet“ zählt diese Woche auch für dein Team.“; keine neue Zahl, ohne Teamnamen.
_Avoid_: Team-Statistik, Team-Score, Teamrangliste

**Stundenblock** (Live-Stand):
Eine volle Stunde (deutsche Zeit), in der der Team-Fortschritt quasi-live zählt (Schalter `team_live`, nur zusammen mit dem Paket `teams`, für Veranstaltungen wie die BDK, endet automatisch nach der Einstellung `team_live_bis`; Jura-Akte 28.11.2026). Je Team und Block nur die Zahl, ohne Kennung (`team_stunden`). 15 Minuten nach Blockende wird jeder Block einmal vorberechnet: **freigegeben**, wenn in ihm samt den übertragenen Blöcken desselben Tages mindestens 10 verschiedene Mitglieder beigetragen haben (gezählt über Prüfwerte nur im Arbeitsspeicher), sonst **übertragen** in den nächsten („läuft noch“); nach einem Neustart wird übertragen, nie freigegeben. Der **Live-Stand** unter „Meine Teams“, nur in Teams ab 20 Mitgliedern mit Einwilligung und nur für Mitglieder: die Summe der heute freigegebenen Blöcke („Heute bis 14 Uhr: rund 80“, auf 10 abgerundet, unter 10 „weniger als 10“), die Mitgliederzahl (auf 10 abgerundet) und die Quest in Dritteln aus den freigegebenen Blöcken der Woche. Die Stundenzähler gehen mit dem Wochenwechsel.

**Wochenzähler**:
Die Zahlen eines Teams je Saison und Woche, aus denen Team-Fortschritt und Team-Quests rechnen: wie viele Beiträge, Bewertungen und Meldungen „Ja, gepostet“ seine Mitglieder mit Einwilligung `team-2026-11-26` oder `team-2026-11-28` in der Woche hatten, ohne Kennung und ohne Beitrag. Gezählt wird nur für Teams ab 5 solchen Mitgliedern, keine Startkonten, „Ja, gepostet“ nur mit Art.-9-Einwilligung. Entdoppelt wird über einen Wochen-Prüfwert im Arbeitsspeicher (ein Beitrag einmal, eine Stimme je Person und Beitrag einmal, „Ja, gepostet“ je Person einmal je Woche); Stimmen zu eigenen Beiträgen zählen nicht; in der Datenbank steht keiner. Er bleibt bei „Team verlassen“ und bei der Löschung eines Kontos.
_Avoid_: Team-Summe (umgangssprachlich ok), Zählerstand

**Team-Quest**:
Ein gemeinsames Wochenziel je Team aus dem Bedarf (#792): Ziel ist die Zahl der unbeantworteten Aussagen im Thema mit dem meisten Bedarf, höchstens die Zahl der Mitglieder mit Einwilligung geteilt durch 3 (aufgerundet), mindestens 3; das Thema nennt die Quest beim Namen („Gern im Thema …“; nur der Satz „… ist geschafft“ in `team-texte.ts` sagt bis nach der BDK noch „im Beet“). Sie entsteht beim ersten Abruf von „Meine Teams“ in der Woche, nur ab 5 Mitgliedern mit Einwilligung, und zählt mit dem Wochenzähler. Seit 13.12.2026 zeigt die App während der Woche keinen Stand (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026), außer dem Live-Stand in Dritteln mit dem Veranstaltungsschalter `team_live` (DSE, VVT und DSFA beschreiben die Drittel; offen beim Maintainer); nach Wochenende nur, ob sie geschafft ist. Das Ziel steht seit 14.12.2026 hinten in der Team-Karte unter „Zum Sammeln“ als grauer Platz wie ein offener Meilenstein: „Wochenziel“ und der Weg „Gemeinsam N-mal beitragen, bewerten oder „Ja, gepostet“ melden. Gern im Thema …“, ohne Stand, Balken, Link oder „noch X“; ein in der Woche schon erreichtes Ziel bleibt bis Montag grau. Zeigt der Live-Stand (`team_live`, ab 20 Mitgliedern) schon ein Drittel, fehlt der Platz. Ebenso das Häppchen-Wochenziel (#936): nach Wochenende „Letzte Woche Häppchen-Ziel geschafft.“, während der Woche der graue Platz „Häppchen-Ziel“ mit „Gemeinsam N Häppchen üben.“; nach einem Häppchen kein „🎯 Ziel diese Woche: N Häppchen“. Verfehlt passiert nichts, kein Hinweis. Geschafft bekommen Mitglieder mit Einwilligung, die in der Woche einen Beitrag gespeichert haben, der heute sichtbar ist, Quest-Punkte (ADR 0004, Stufe 2), nur mit wirksamem Schalter `spielgefuehl_buehne` und der Einwilligung zum Spielgefühl-Wortlaut `spielgefuehl-2026-11-28` oder `spielgefuehl-2026-12-09` ab „Nur für mich“; es zählen nur Beiträge ab dieser Einwilligung, Wochen davor werden nicht nachträglich gutgeschrieben. Team gegen Team nur im Duell der Woche (ADR 0004); ein Doppelsieg zählt wie eine geschaffte Team-Quest. Hinter dem Schalter `team_quests`, der nur mit `team_fortschritt` wirkt.
_Avoid_: Team-Challenge, Mission, Wettbewerb

**Duell der Woche**:
Zwei ähnlich große Teams der aktuellen Saison arbeiten eine Kalenderwoche gegen dieselbe Liste von Aussagen ohne Antwort aus dem Bedarf (ADR 0004, Ergänzung 10.12.2026). Es gibt keine Seiten und keine Positionen: Beide kontern dieselben Aussagen von außen, und zuerst zählt, was sie zusammen schaffen. Gepaart wird am Montag innerhalb einer **Größenklasse** (5–9, 10–24, 25–99, ab 100 Mitglieder mit Duell-Einwilligung), darin Nachbarn nach dem Schnitt des Werts je Mitglied der letzten vier Wochen; wer keinen Partner hat, spielt gegen die eigene Bestmarke. Teams nach Gruppe dürfen mitmachen, die Gruppe bekommt keine Zahlen; ihre Gruppenleitung bekommt vom Admin einmal eine Info (neue Gruppen einen Satz in der Zustimmungsmail) und kann widersprechen, dann setzt der Admin am Team **„nicht ins Duell“**: Das Team wird nie gepaart und erscheint nirgends im Duell. Häkchen und Tag der Info gelten über die Saison hinaus: Ohne eigene Einstellung erbt ein Team gleichen Namens sie aus der jüngsten früheren Saison, die eine hat; Umbenennen oder Löschen schreibt das Geerbte vorher fest. Seit 13.12.2026 zeigt die App nur das Ergebnis der Vorwoche (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026); während der Woche steht unter „Fortschritt“, Reiter „Teams“, nur „Euer Ergebnis dieser Woche steht ab Montag hier.“, kein Partner, kein gemeinsamer Balken, kein „Jetzt antworten“. Nach Wochenende die beiden Werte je Mitglied als Balken und welches Team „lag vorn“ (Abstand „knapp“ oder „deutlich“), „gleichauf“ oder dass beide gewonnen haben (Doppelsieg). Nie „verloren“, keine Tabelle aller Duelle, keine Farbe Rot, kein Countdown. Mitmachen braucht die **Duell-Einwilligung** je Person und Team (Wortlaut `team-duell-2026-12-10`, von Jura geprüft am 10.12.2026; Widerruf gilt sofort und geht bei jedem gespeicherten Ja, auch bei Schalter aus, „nicht ins Duell“ oder in einer anderen Saison), ein Team tritt erst ab 5 Mitgliedern mit ihr an. Hinter dem Schalter `team_duelle` (Obergrenze `SEMANTIC_SEARCH_TEAM_DUELLE_AKTIV`), der nur mit dem Paket `teams` wirkt.
_Avoid_: Wettkampf, Match, Liga, Gegner, verloren

**Duellwert**:
Was ein Team im Duell der Woche bei anderen bewirkt hat, an allen sichtbaren Beiträgen seiner Mitglieder mit Duell-Einwilligung: Nutzung durch Menschen außerhalb beider Teams 1 (höchstens 5 je Beitrag und Woche), Zustimmung durch sie 1 (höchstens 3 je Beitrag und Woche), eine **Antwort mit Echo** 3 (ein Mitglied beantwortet eine Aussage der Liste, und jemand außerhalb beider Teams nutzt die Antwort oder stimmt ihr zu, je Aussage und Team einmal) und „Ja, gepostet“ 2 (je Person und Woche einmal, nur mit Art.-9-Einwilligung). Außerhalb heißt: in keinem der beiden Teams Mitglied oder ohne Anmeldung. Was innerhalb der beiden Teams hin und her geht, zählt nicht, Startkonten nie. Verglichen wird nur der **Wert je Mitglied**: Duellwert geteilt durch die Mitglieder mit Duell-Einwilligung am Montag, auf 0,5 gerundet. Gespeichert wird je Team und Woche nur die Summe mit der Größe vom Montag, ohne Kennung; entdoppelt wird im Arbeitsspeicher wie beim Wochenzähler. Bringt keine Punkte.
_Avoid_: Score, Teampunkte

**Doppelsieg**:
Beide Teams eines Duells haben zusammen alle Aussagen ihrer Liste beantwortet. Dann haben beide gewonnen: Beide bekommen einen Wimpel, und der Doppelsieg zählt für ihre Mitglieder mit Duell-Einwilligung wie eine weitere geschaffte Team-Quest (Quest-Punkte nach deren Regeln, nur mit `team_quests`).
_Avoid_: Unentschieden

**Wimpel**:
Die Belohnung für ein Team, das im Duell der Woche vorn lag oder einen Doppelsieg geschafft hat, gezählt je Saison. Nur Mitglieder sehen ihn, unter „Meine Teams“; er bringt keine Punkte und steht nirgends am Namen.
_Avoid_: Pokal, Trophäe, Abzeichen (das gehört zu den Meilensteinen)

**Bestmarke**:
Der beste Wert je Mitglied eines Teams in der laufenden Saison, gezeigt nur seinen Mitgliedern als Stufe 1 bis 5 (ab 0,5, 1, 2, 4 und 7), ohne Wochenzahl; erreichte Stufen farbig, die offenen seit 14.12.2026 dahinter grau als leere Plätze mit dem Satz „Was eure Antworten bei anderen bewirken, bringt die nächste Stufe.“ (ohne Stufe „Bestmarke zum Sammeln“). Teams, die diese Woche warten, sehen nur die erreichten Stufen, ohne offene und ohne den Satz. Die Stufen heißen in der App Keim, Spross, Busch, Baum und Wald (wachsende Pflanze, keine Zahl). Teams mit 3 oder 4 Mitgliedern mit Duell-Einwilligung spielen nur gegen sie und erscheinen bei keinem anderen Team; Teams ohne Partner spielen in der Woche ebenso dagegen. Eine neue Stufe bringt keine Punkte und keinen Wimpel.
_Avoid_: Rekord (das ist die Wochen-Serie), Highscore

**Startbeispiel**:
Die Aussage, die das leere Suchfeld auf der Startseite als erste vortippt und hinter „Beispiel ausprobieren“ sucht; danach tippt es weitere Aussagen des Startbestands vor (im Code `HOT_TAKES`) und bleibt am Ende beim Startbeispiel stehen. Der Rundgang „Antwort finden“ füllt sie in Schritt 1 ins Suchfeld und zeigt ihre Treffer. Sie steht wörtlich im Startbestand und in den Testdaten des Dev-Stacks (`mvp/data/seed`), damit die Suche sicher Kommentare findet.
_Avoid_: Beispielsuche, Demo-Aussage

**Startbestand**:
Die Kommentare zu häufigen Aussagen, die das Gründungsteam vor dem Start schreibt, damit Gut gesagt nicht leer beginnt. Er wird wie jeder Beitrag angelegt, über das Formular oder das Importskript aus einer Datei.
_Avoid_: Seed, Grundbestand, Demo-Inhalt

**Startkonto**:
Ein Beta-Zugang, unter dem das Gründungsteam den Startbestand schreibt, damit er nicht von einer einzigen Person zu kommen scheint. Admins kennen die Person dahinter. Ein Startkonto vergibt keine Stimmen und keine Nutzung und sammelt keine Punkte: Seine Nutzung wird gar nicht gezählt, seine Stimmen stehen in keinem Zähler und bringen keine Punkte. Vom Tagesdeckel und vom Rate-Limit beim Anlegen ist es ausgenommen, damit der Startbestand per Import in einem Zug hineinkommt. Ein Startkonto ist ein Funktionskonto, keine Person: Sein Anzeigename ist der volle Name aus der Anmeldung, nicht Vorname und Initial. Welche Beta-Zugänge Startkonten sind, steht in der Konfiguration.
_Avoid_: Persona, Sammelkonto, Redaktionskonto, Bot

**Art.-9-Einwilligung**:
Die ausdrückliche Einwilligung einer angemeldeten Person, dass Gut gesagt ihre Mitwirkung verarbeitet, auch wenn sich daraus auf ihre politische Meinung schließen lässt (Art. 9 Abs. 2 lit. a DSGVO, #489). Die App fragt nach dem ersten Anmelden mit einem eigenen Häkchen, getrennt von den Nutzungsbedingungen und nicht vorbelegt; gespeichert werden der Zeitpunkt und die Kennung des Wortlauts, die sein Stand-Datum ist (ein zweiter Wortlaut vom selben Tag mit Suffix). Punkte, Meilensteine, Level, Quests und Muster-Hinweise gehören seit dem Wortlaut `2026-11-13` nicht mehr dazu (Entscheidung Maintainer, 13.11.2026, ErwG 43 und Art. 7 Abs. 4 DSGVO); für Punkte und Meilensteine fragt die App vor dem Einschalten gesondert und freiwillig (#668). Die Wortlaute `2026-11-05-b` bis `2026-11-12` nannten sie noch (#559). Ohne sie kann die Person suchen und lesen, aber nichts beitragen und nichts bewerten, und sie hat keine eigenen Punkte; kopiert sie einen Beitrag, zählt das am Zähler der Karte, aber ohne Prüfwert und Paar-Prüfwert: Die Kopie bringt der Autorin keine Punkte und ergibt keinen Muster-Hinweis (#559). Widerrufen geht jederzeit im Profilmenü unter „Datenschutz-Einstellungen“ (bis #644 „Einwilligung“); dann werden ihre Bewertungen gelöscht, und es entsteht ein Löschauftrag für ihre Beiträge, Einwürfe und Sätze. Eine Einwilligung zählt nur zu einem geltenden Wortlaut; wer einem früheren zugestimmt hat, wird neu gefragt (seit `2026-11-13`). Nicht zu verwechseln mit der Zustimmung zu den Nutzungsbedingungen und mit der Zustimmung zur Sichtbarkeit (bisher für Abzeichen; Punkte, Level, Quests und Ranglisten bekommen ihre eigene). Ablauf: `docs/ART9_EINWILLIGUNG.md`.
_Avoid_: Consent, Opt-in, Datenschutz-Häkchen, Zustimmung (die gilt den Nutzungsbedingungen)

**Besucher**:
Nicht angemeldete Personen, die suchen und Beiträge lesen, aber nichts beitragen dürfen.
_Avoid_: Gast, anonymer Nutzer

**Teaser**:
Ein Mitmach-Element, das Besucher sehen, obwohl sie es erst nach dem Anmelden benutzen können: ausgegraut oder mit einem kurzen Hinweis zur Anmeldung, etwa die Kacheln „Einwerfen“ und „Beitrag verfassen“ mit dem Zusatz „mit Konto“, die Stimm-Knöpfe (ein Tipp zeigt „Bitte melde dich an, um abzustimmen“ mit „Anmelden“) und die Führung „Selbst beitragen“. Grundsatz (Entscheidung Maintainer, 13.11.2026, UX-Review): Mitmach-Elemente werden Besuchern als Teaser gezeigt, nicht ausgeblendet, damit sie sehen, was mit Konto geht. Ein Teaser führt zur Anmeldung und danach an dieselbe Stelle zurück; er speichert nichts. Dasselbe Muster gilt für Angemeldete ohne Art.-9-Einwilligung: Formulare zeigen einen Hinweis mit „Einwilligen“, statt zu verschwinden.
_Avoid_: Anteaser, Lockangebot

**Profilbild**:
Das Bild, das Mitwirkende im Kopf der Seite vertritt. Ohne eigene Wahl ist es fest aus der Kennung abgeleitet und nirgends gespeichert; wählen Mitwirkende im Profilmenü selbst eines der Bilder, merkt sich ihr Browser diese Wahl, bis sie sie zurücksetzen. Die Auswahl ist nicht nach Geschlecht eingeteilt. Besucher haben kein Profilbild, nur einen Platzhalter. Am PC steht daneben, wenn Platz ist, der Vorname aus der Anmeldung (höchstens 10 Zeichen), nie die Mail-Adresse.
_Avoid_: Avatar (in Texten für Nutzende), Profilfoto

**Autor**:
Die Person, die einen Beitrag beim Ausformulieren oder Verfassen gespeichert hat. Wer einen Einwurf nur mit einem vorhandenen Beitrag verknüpft, wird dadurch nicht dessen Autor. Einwerfer und Destillierer eines Beitrags aus dem Fangkorb sind nicht seine Autoren, sondern wirken an der Kette mit. Wer einen von KI vorgeschlagenen Text übernimmt und speichert, ist dessen Autor.
_Avoid_: Ersteller, Owner, Urheber

**Kennung**:
Der feste, technische Bezeichner eines Kontos aus der Anmeldung. Er ist personenbezogen: In Adressen steht er nicht, in Logs nur als gekürzter Hash. Dieser Hash ist ungesalzen und bei bekannten Kennungen zurückrechenbar, also kein Tagespseudonym. An Beiträgen, Aussagen, Herkünften, Einwürfen und Sätzen sehen ihn nur Admins; andere Mitwirkende sehen stattdessen den Anzeigenamen der Person und ob es ihr eigener ist. Wessen Beiträge Meine Antworten zeigt, ergibt sich aus der Anmeldung.
_Avoid_: User-ID, Nutzer-ID

**Anzeigename**:
Der Name, unter dem eine Person anderen Mitwirkenden gezeigt wird: Vorname und Initial des Nachnamens aus der Anmeldung, etwa „Anna B.“. Besucher sehen keine Anzeigenamen, und niemand sieht den vollen Namen aus dem Login. Ausnahme Startkonto: Als Funktionskonto zeigt es Vor- und Nachname aus der Anmeldung ungekürzt, etwa „Redaktion Gut gesagt“.
_Avoid_: Benutzername, Klarname, Kennung

**Ehemalige Person**:
Der Anzeigename, der an die Stelle einer Person tritt, die ihr Konto gelöscht hat oder deren Löschauftrag ausgeführt ist: an ihren Sätzen zu Einwürfen anderer im Fangkorb und an ihren Beiträgen. Sätze und Beiträge bleiben, nur der Personenbezug geht.
_Avoid_: Gelöschter Nutzer, Ehemaliges Mitglied, Anonym

**Löschauftrag**:
Was der Widerruf der Art.-9-Einwilligung anlegt: Ein Admin führt binnen sieben Tagen den Löschablauf für die Person aus. Ihre Beiträge zeigen danach „ehemalige Person“, ihre Einwürfe sind gelöscht, ihre Sätze an Einwürfen anderer tragen einen Platzhalter. Konto, Anzeigename und die Einwilligung als Nachweis bleiben. Was die Person nach einer neuen Einwilligung beiträgt, bleibt; ohne neue Einwilligung erfasst er alles. Je Person gibt es höchstens einen offenen; Admins sehen offene unter „Moderation“, „Löschaufträge“, überfällige hervorgehoben. Ein erledigter Auftrag geht nach seiner Löschfrist.
_Avoid_: Löschantrag (den stellt eine Person selbst), Löschanfrage, Ticket

**Löschantrag**:
Was eine Person in der App mit „Konto löschen“ stellt (Datenschutz-Einstellungen, auch im Profilmenü), nach einer Rückfrage; danach ist sie abgemeldet. Ein Admin führt unverzüglich, spätestens nach einem Monat (intern 30 Tage), die Kontolöschung nach dem Löschkonzept von Hand aus und vermerkt ihn unter „Moderation“, „Löschaufträge“ als erledigt; danach bleibt er ohne Kennung als Nachweis mit Antrags-, Frist- und Erledigt-Datum, ein Jahr lang (Jura 10.12.2026). Vor dem Löschen des Keycloak-Kontos bekommt die Person eine kurze Mail, dass ihr Konto gelöscht ist; sie wird nicht aufbewahrt. Zieht sie den Antrag per Mail zurück, vermerkt ein Admin „Zurückgezogen“: Es bleibt nur der Tag, ohne Kennung, ein Jahr lang; die Mail wird sofort gelöscht. Je Person gibt es höchstens einen. Anders als der Löschauftrag geht dabei das ganze Konto.
_Avoid_: Löschanfrage, Kündigung, Kontoauflösung

**Konten zusammenführen**:
Was ein Admin tut, wenn eine Person zwei Konten hat, etwa eines aus einer Einladung und eines über die Netzbegrünung, und sie das von beiden Adressen aus wünscht: Alles aus der Quelle (Beiträge, Einwürfe, Sätze, Bewertungen, Merkliste, Einwilligungen samt Verlauf, Fortschritt, Teams) gehört danach zum Ziel, unter dessen Kennung. Wo beide dasselbe haben, bleibt das des Ziels; steht die Art.-9-Einwilligung in beiden verschieden, entscheidet die Person erst in einem Konto neu; ein Satz der Quelle an einem Einwurf, an dem das Ziel schon einen hat, bleibt unter der Quelle stehen. Die Quelle wird im Realm deaktiviert, nicht gelöscht; ihre Verknüpfung mit der Netzbegrünung zieht ans Ziel. Erst ein Probelauf, dann ausführen nach Bestätigung, unter „Konten“ im Admin-Bereich.
_Avoid_: Konten verschmelzen, Merge, Konto übertragen

**Löschfrist**:
Wie lange eine Datenart gespeichert bleibt, bevor ein täglicher Task sie von selbst löscht. Die Fristen stehen im Löschkonzept. Eine Löschfrist ist etwas anderes als das Löschen auf Antrag einer Person.
_Avoid_: Retention, Aufbewahrungszeit

**Bereinigungsjob**:
Der tägliche Task für die Fristen der Nutzungsereignisse und der Suchereignisse: Er löscht Nutzungsereignisse nach ihrer Frist, verdichtet ältere Suchereignisse zum Tageszähler der Suchen und schreibt abgeschlossene Tage gemischt neu. Ein Schalter schaltet ihn ganz ab; dann gelten diese Fristen nicht. Die übrigen Löschfristen hängen nicht an ihm.
_Avoid_: Usage-Cleanup, Cleanup-Service

**Admin**:
Eine Person, die Meldungen bearbeitet, Beiträge sperrt, Widersprüche prüft, Einwürfe verwirft, Einladungen verwaltet und Kennzahlen sieht. Endgültig entfernt ein Admin einen Beitrag nur nach dem Löschkonzept; sonst geschieht das nur mit einem gelöschten Beitrag nach seiner Löschfrist. Moderation ist keine eigene Rolle.
_Avoid_: Moderator, Redaktion

**Schalter**:
Eine Funktion, die sich ein- und ausschalten lässt, ohne den Code zu ändern. Ein Schalter hat zwei Teile: die **Obergrenze**, die der Server aus seiner Umgebung setzt, und den **Admin-Wert**, den ein Admin auf der Admin-Seite „Schalter“ setzt. Wirksam ist der Schalter nur, wenn beide an sind; ohne Admin-Wert ist er aus. Über die Obergrenze hinaus einschalten kann kein Admin, ausschalten jederzeit; jede Änderung steht mit Zeitpunkt und Kennung des Admins im Verlauf (#708). Seit der Schalter-Diät (14.12.2026, „Ziel ist max 10“) gibt es neun: zwei **Pakete** (`haeppchen_punkte`, `start_einfach`) und sieben Einzelschalter (`team_live`, `team_duelle`, `gegenlesen_ton`, `spickzettel_konto`, `punkteflug`, `update_mail`, `blockieren`), nach Bereichen geordnet (siehe **Bereichsschalter**), alle mit Obergrenze von Haus aus aus. Es bleibt ein Schalter, was auf Prod aus ist oder woran Jura eine eigene Bedingung knüpft (Frist, Datum, ausstehende Prüfung); was an war und keinen solchen Vorbehalt hat, ist eine **Basisfunktion**; vier davon haben einen **Not-Aus**. Abzeichen am Anzeigenamen gibt es nicht mehr, nur in der Rangliste. Die Tabelle steht in `docs/ARCHITECTURE.md`, „Schalter nach dem Umbau“.
_Avoid_: Feature-Flag, Toggle, Flag

**Bereichsschalter**:
„Alle an“ und „Alle aus“ je Bereich auf der Admin-Seite „Schalter“ (Teams, Spielen, Beiträge und Startseite, Zählen und Mail, Veranstaltung): schaltet alle Schalter des Bereichs auf einmal (Sebastian 09.12.2026). Ist der Bereich teils an, fragt „Alle an“ erst nach und nennt, welche Schalter angehen. Gespeichert bleibt der Admin-Wert je Schalter, mit Verlauf je Schalter; Schalter ohne Obergrenze bleiben beim Einschalten aus. Eigene Schalter setzt er nie mit: `haeppchen_punkte` (Jura knüpft daran eine eigene Frist), `update_mail` und `team_duelle` (warten auf Recht). Die einzelnen Schalter stehen darunter zum Aufklappen.
_Avoid_: Sammelschalter, Gruppenschalter, Master-Switch

**Probiermodus**:
Ohne Konto ausprobieren, was Gut gesagt kann (Schalter `probiermodus`): „Ausprobieren“ steht nur auf der Anmeldeseite unter „Noch kein Konto?“ (nicht im Kopf), ein Band unter dem Kopf sagt „Probe – nur du siehst das“. Kommentar und Einwurf werden zur **Probe**, Abstimmen und Häppchen laufen nur in der Seite; alles auf erfundenen Beispieldaten mit der Marke „Beispiel“, ohne Anfrage an den Server und ohne Gegenlesen des eigenen Texts. Nach dem Anmelden kommen zuerst die Einwilligungen, dann je Probe „Veröffentlichen“ oder „Verwerfen“.
_Avoid_: Demo-Modus, Testmodus, Gastmodus, Sandbox

**Probe**:
Was jemand im Probiermodus abgelegt hat, ein Kommentar oder ein Einwurf: liegt nur im Tab (sessionStorage `gutgesagt-probe`, ohne Kennung), gestrichelt in Bernstein mit leerem Siegelplatz. Höchstens eine je Art. Veröffentlicht wird sie erst mit Konto und eigenem Klick; „Verwerfen“ löscht sie sofort.
_Avoid_: Entwurf (das ist der angefangene Kommentar im Formular), Gast-Beitrag, Testbeitrag

**Paket**:
Ein Schalter, der mehrere früher getrennte Schalter ersetzt, die nur zusammen Sinn ergeben: seit der Schalter-Diät (14.12.2026) `haeppchen_punkte` (Punkte fürs Häppchen und die Wochen-Serie) und `start_einfach` (einfache Startseite und der Fangkorb als Stapel). Es trägt Name, Obergrenze und Admin-Wert seines früheren Hauptschalters; die Admin-Werte der früheren Teile zählen nicht mehr. Die Pakete vom 27.11.2026 (`teams`, `spielgefuehl_buehne`, `wirkungs_echo`, `k_begruessung`, dazu `detail_netz`) sind seit der Schalter-Diät Basisfunktionen.
_Avoid_: Bündel, Feature-Set

**Basisfunktion**:
Eine Funktion, die immer an ist und keinen Schalter mehr hat: seit dem Schalter-Umbau (27.11.2026) etwa Teilen als Bild, „Ja, gepostet“, die Gartenansicht oder „Dein nächster Schritt“, seit der Schalter-Diät (14.12.2026) alles, was auf Prod an war und woran Jura keinen eigenen Schalter knüpft (Teams, Spielgefühl, Wirkungs-Echo samt Danke ohne Konto, BDK-Begrüßung, Netz, Merkliste, Satz-Feed, Häppchen, Anregungen, Probiermodus und weitere). Die Schalternamen bleiben im Code als Abfrage stehen und sagen immer ja. Schutzgrenzen, die früher am Schalter hingen, stehen in der Funktion selbst (etwa „schon N-mal gesucht“ erst ab drei).
_Avoid_: Standardfunktion

**Not-Aus**:
Die Umgebungsvariable, mit der sich eine Basisfunktion auf einem Server abschalten lässt, ohne Admin-Wert und ohne Eintrag auf der Admin-Seite; von Haus aus an. Gibt es für den Knopf „Was hat dich gestört?“, „Ja, gepostet“ ohne Konto, „schon N-mal gesucht“ und „Herkunft prüfen“.
_Avoid_: Kill-Switch, Notschalter

**Teilen als Bild**:
Eine Beitragskarte als Bild im Stil der App teilen: Thema mit Motiv, „Antwort auf“ mit der Aussage, Titel und Text der gewählten Fassung, die Marke „Gut gesagt“ und die Adresse des Beitrags. Das Bild entsteht im Browser, als Quadrat oder als Story (9:16), im Aussehen „Gelb“ (weiße Karte, Standard) oder „Tanne“ (Tannengrün mit gelbem Band „Antwort auf:“ wie das Werbematerial; Sebastian 28.11.; im Code `SharepicStil`, nicht der Stil eines Kommentars), und geht über das Teilen-Menü des Geräts oder als Datei zum Herunterladen; der Server sieht es nicht. Basisfunktion (#756).
_Avoid_: Sharepic (nur im Code), Screenshot, Kachel

**Vertrauenszeile**:
Die Zeile über den Anmeldewegen auf der Anmeldeseite: „Was du beiträgst, erscheint unter deinem Anzeigenamen. Wie viel du sonst mitmachst, sehen andere nicht, außer als Teil der Summe deiner Teams und, wenn du es selbst wählst, in der Rangliste oder mit deinen Teams an deinem Namen.“ mit Link „Datenschutz“, Wortlaut nach der vorläufigen juristischen Einschätzung vom 26.11.2026, ergänzt um die Teams am Namen (`teams_oeffentlich`, 09.12.2026). Sie stimmt mit und ohne die Schalter und fragt deshalb keinen. Speichert und zählt nichts. Basisfunktion seit dem Schalter-Umbau; früher hinter dem Schalter `vertrauenszeile`, den die App ohne Anmeldung abfragt (Grundsatz 26.11.: Neues hinter einem Schalter, Standard aus).
_Avoid_: Datenschutzhinweis, Disclaimer
