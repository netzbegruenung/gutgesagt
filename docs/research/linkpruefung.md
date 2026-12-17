# Linkprüfung: Wie prüfen andere Dienste Links auf Erreichbarkeit?

Recherche zu #1105 (Karte #1096), Stand 18.12.2026. Frage: Wann gilt eine Herkunft als tot,
und was lässt sich von etablierten Diensten für „Herkunft prüfen“ (#759) übernehmen?
Quellen sind Primärquellen (Doku, Quellcode, Spezifikation); wo nur eine Sekundärquelle
existiert, steht das dabei.

## Kurz

1. **Nie nach einem Fehlschlag „tot“.** Wikipedias InternetArchiveBot erklärt einen Link erst
   für tot, wenn er „3 times in a row, during 3 separately spaced out checks“ nicht geht
   ([IABot-FAQ][iab-faq]). Gut gesagt meldet heute schon nach einer Nacht; `auffaellig_seit`
   reicht, um daraus „seit N Nächten“ abzuleiten, ohne etwas Neues zu speichern.
2. **Soft-404 erkennt man an der Weiterleitung, nicht am Inhalt.** Der Prüfer hinter IABot
   wertet eine Weiterleitung auf die Startseite der Domain („REDIRECT TO ROOT“) oder auf eine
   Adresse mit `/404/`, `/404.htm`, `notfound` als tot; den Seiteninhalt liest er nicht
   ([CheckIfDead.php][dlc]). Gut gesagt ordnet so etwas heute als „umgezogen“ ein.
3. **Bot-Sperren und Paywalls sind kein „tot“.** Alle Werkzeuge kennen das Problem, keines
   löst es sauber; üblich ist eine eigene Gruppe „nicht prüfbar“ und Ausnahmelisten.
   Gut gesagt hat diese Gruppe schon (400, 429).
4. **Archiv-Rückgriff geht nur über einen US-Dienst gut.** Die Wayback-Availability-API ist
   einfach und ohne Konto nutzbar; das Internet Archive sitzt in San Francisco, Recht
   Kalifornien, und protokolliert IP, angefragte Seite und Zeit ([Terms/Privacy][ia-terms]).
   Das einzige EU-Archiv mit vergleichbarem Angebot (Arquivo.pt) zeigt Aufnahmen erst nach
   einem Jahr ([Arquivo.pt-FAQ][arq-faq]). Die Datenschutzerklärung von Gut gesagt sagt, dass
   nichts außerhalb der EU verarbeitet wird (`CLAUDE.md`); ein Wayback-Rückgriff müsste sie
   vorher ändern.
5. **Höflichkeit ist bei Gut gesagt schon strenger als üblich** (1 Abruf/s, nur Kopf, nachts,
   eigener User-Agent). robots.txt beachtet nur LinkChecker standardmäßig; für eine
   Einzelprüfung zitierter Links ist das kein Muss (RFC 9309 gilt für Crawler).

## Wie Gut gesagt heute prüft (Repo, origin/main 5d4fe91e6)

- **Gespeichert:** Eine Herkunft hat `reference_string` (Link oder andere Fundstelle) und
  `text` (`mvp/backend/semantic-search-service/app/dtos/reference.py`). Geprüft wird nur, was
  mit `http://` oder `https://` beginnt (`services/herkunft_pruefen.py`, `ist_link`).
- **Takt:** einmal je UTC-Tag zwischen 02 und 06 Uhr, höchstens 2000 Herkünfte, 1 s Abstand,
  gleiche Adressen nur einmal (`services/herkunft_pruefen.py`).
- **Abruf:** HEAD, bei 400/403/404/405/406/500/501 noch einmal GET; 429 und 503 bewusst nicht
  wiederholt. Nur Kopf, nie Inhalt. Bis 5 Weiterleitungen, 8 s je Schritt, 25 s gesamt,
  User-Agent `GutGesagt-Herkunftspruefung/1.0`, SSRF-Schutz beim Verbinden
  (`utils/sicherer_abruf.py`).
- **Ergebnis:** `ok`, `umgezogen`, `tot` (404, 410), `fehler`, `nicht_erreichbar`, `gesperrt`.
  Tabelle `herkunft_pruefung` je Herkunft: Adresse, Ergebnis, Status, Ziel, `geprueft_am`,
  `auffaellig_seit` (bleibt stehen, solange der Link auffällig ist;
  `repositories/herkunft_pruefung_repository.py`).
- **Einordnung beim Lesen:** kaputt / umgezogen / harmlos umgezogen (nur Schreibweise oder DOI)
  / nicht prüfbar (400, 429) (`domain/herkunft_einordnung.py`). Prod 01.12.2026: 153 auffällig,
  viele davon Fehlalarme (Kommentar dort).
- **Datenschutz:** DSFA V25 und Verarbeitungsverzeichnis T12 beschreiben den Abruf: an den
  fremden Server gehen Server-IP, Adresse, `Host`, `User-Agent`, `Accept`; keine Cookies, kein
  Referrer, nichts von Nutzenden (`docs/DSFA.md`, `docs/VERARBEITUNGSVERZEICHNIS.md`).

## Was andere tun

### InternetArchiveBot (Wikipedia)

- **Wann tot:** „the site failed to validate as alive 3 times in a row, during 3 separately
  spaced out checks“; danach gilt der Link als dauerhaft tot. Fehlalarme entstehen, wenn
  eine Seite lange genug down war oder den Bot gesperrt hat ([IABot-FAQ][iab-faq]).
  Der Abstand von mindestens 3 Tagen je Prüfung stammt aus einer Diskussion von 2016 und ist
  nicht in der aktuellen Doku belegt.
- **Prüfer (CheckIfDead, [Quelltext][dlc]):** erst ein Kopf-Abruf (`CURLOPT_NOBODY`, 30 s),
  bei 4xx/5xx ein voller GET (60 s), weil „Some servers don't support NOBODY requests“.
  Tot sind 400–599, DNS-Fehler, Verbindungsfehler, Zeitüberschreitung, Weiterleitung auf die
  Startseite und 404-artige Zieladressen. Inhalt und Titel werden nicht ausgewertet, Paywalls
  nicht besonders behandelt. User-Agent: ein Chrome-String mit Browser-Kopfzeilen, also
  bewusst getarnt. Zwischen Stapeln `sleep(1)`.
- **Archiv:** prüft, ob ein Link archiviert ist, und lässt ihn sonst archivieren; für tote
  Links nimmt er eine Aufnahme nahe dem Zugriffsdatum ([README][iab-gh]). Neue Links in der
  englischen Wikipedia werden „within about 24 hours“ in der Wayback Machine gesichert
  ([WP:Link rot][wp-rot]).
- **Redaktionelle Regel:** „do not delete cited information solely because the URL to the
  source does not work any longer“; Werte für `url-status` sind u. a. `live`, `dead`,
  `usurped`/`unfit` (Domain gekapert), `deviated` (Inhalt hat sich verändert)
  ([WP:Link rot][wp-rot]).

### lychee (CLI, Rust)

Standardwerte laut [README][lychee]: User-Agent `lychee/x.y.z`, `--max-retries 3`,
`--retry-wait-time 1` s, `--accept 100..=103,200..=299` (403 und 429 gelten also als Fehler),
`--max-redirects 10`, `--timeout 20`, `--host-concurrency 10`, `--host-request-interval 50ms`
(„The adaptive algorithm may increase this based on server responses“), Cache
`--max-cache-age 1d`. `--suggest` schlägt für kaputte Links eine Wayback-Aufnahme vor
(`--archive wayback`, einziger Wert). robots.txt erwähnt die Doku nicht.

### LinkChecker (Python)

Laut [linkcheckerrc(5)][lc]: robots.txt ist Standard („The default is to use robots.txt
files“, abschaltbar mit `--no-robots`), User-Agent `LinkChecker/X.Y`,
`maxrequestspersecond` 10 je Host (im Mittel etwa ein Drittel davon), Werte über 10 nur, wenn
der Server einen `LinkChecker`-Kopf zurückgibt; 10 Threads, Timeout 60 s.

### Zotero

Prüft Links nicht nachträglich. Stattdessen sichert es beim Anlegen eine Kopie: „should Zotero
save a snapshot of the web page as an attachment to the new item (enabled by default)“
([Zotero-Einstellungen][zotero]). Das Muster: sichern beim Speichern statt später prüfen.

### Perma.cc (Harvard Library Innovation Lab)

Ebenfalls Sichern beim Zitieren; ein Perma-Link hält eine WARC-Aufnahme und ein Bildschirmfoto
fest. Seiten mit Perma-spezifischem `noarchive` oder Perma-Ausschluss in robots.txt werden
gesichert, aber als privat geführt; ein allgemeines `noarchive` macht seit 2018 nicht mehr
automatisch privat ([Perma-Blog 04.10.2018][perma]). perma.cc selbst antwortete am 18.12.2026
auf Abrufe dieser Recherche mit 403: ein Beispiel für Bot-Schutz, an dem jede Prüfung scheitert.

### Google (als Referenz für Statuscodes)

Soft-404 ist eine Seite mit Erfolgscode, die leer ist oder eine Fehlermeldung zeigt. 5xx und
429 bringen Googles Crawler dazu, „temporarily slow down“; alle anderen 4xx behandelt Google
gleich, 404 und 410 ohne Unterschied ([Google Search Central][google]).

## Querschnitt

| Thema | Üblich | Gut gesagt heute | Lücke |
|---|---|---|---|
| Rhythmus | IABot: 3 getrennte Prüfungen; lychee: Cache 1 Tag; Zotero/Perma: einmal sichern | jede Nacht, meldet nach 1. Fehlschlag | „tot“ erst nach mehreren Nächten |
| Soft-404 | Weiterleitung auf Startseite / 404-Pfad = tot (IABot) | wird „umgezogen“ | als kaputt einordnen |
| Paywall | keine Sonderbehandlung (IABot); 401/402/403 = Fehler | 401/403 = kaputt | „nicht prüfbar“ erwägen |
| Bot-Sperre | IABot tarnt sich als Browser; lychee/LinkChecker nicht | 400/429 = nicht prüfbar | ehrlich bleiben, Gruppe behalten |
| Weiterleitung | folgen, Endstand zählt; lychee 10, SPN2 3 | 5, Form-Änderung und DOI harmlos | passt |
| Wiederholung | lychee 3×, 1 s Abstand | keine im Lauf; 429/503 nicht | passt (nächste Nacht ist der Retry) |
| Archiv | IABot und lychee: Wayback | keiner | Entscheidung nötig (s. u.) |
| robots.txt | nur LinkChecker standardmäßig | nicht beachtet | s. u. |

## Archiv-Rückgriff

### Wayback Availability API (Internet Archive)

- `https://archive.org/wayback/available?url=<adresse>[&timestamp=YYYYMMDDhhmmss]` liefert
  JSON mit `archived_snapshots.closest` (`available`, `url`, `timestamp`, `status`) oder ein
  leeres Objekt; ohne `timestamp` die jüngste Aufnahme ([Wayback API][wb-api]). Am 18.12.2026
  live geprüft: Antwort wie beschrieben, ohne Konto.
- Nur lesend: erfährt das Archive nur, welche Adresse Gut gesagt nachschlägt.

### Save Page Now 2 (Aufnahme anstoßen)

Aus der offiziellen [SPN2-API-Doku][spn2] (Stand 18.12.2026):

- `POST https://web.archive.org/save`, bevorzugt mit S3-Schlüsseln eines archive.org-Kontos
  (`Authorization: LOW key:secret`).
- `if_not_archived_within=<Dauer>`: nur aufnehmen, wenn die letzte Aufnahme älter ist
  (Standard 1 Stunde).
- Grenzen: 7 Aufnahmen/Minute mit Konto, 3 ohne; 200/Tag anonym, 30k/Tag mit Konto; dieselbe
  Adresse höchstens 5×/Tag; 10 s Verbindungs-Timeout, 3 Weiterleitungen; Seiten auf
  Tracker-Sperrlisten werden nicht aufgenommen (`error:blocked-url`).
- Aufnahmen sind öffentlich in der Wayback Machine.

### Wo und mit welchen Daten

- Internet Archive: 300 Funston Ave., San Francisco; „governed by California law“. Die
  Datenschutzerklärung (Stand 10.03.2001) sagt, der Webserver erfasse „each Visitor's IP
  address, what Web page the Visitor requests, and the time of the request“; das Archive
  „may transfer the information on its machines … to third parties“
  ([Terms/Privacy, Aufnahme 30.11.2024][ia-terms]; archive.org liefert die Seite nur per
  JavaScript aus, gelesen über die Wayback-Aufnahme).
- Also ein Dienst außerhalb der EU. Personenbezug entsteht bei Gut gesagt nur schwach: Die
  Anfrage käme vom Server (Server-IP), mit der Adresse der Herkunft, ohne Nutzende. Die Adresse
  kann aber Dritte nennen (Profil-Links, DSFA R3), und Save Page Now würde die Seite dauerhaft
  öffentlich archivieren.
- Die Datenschutzerklärung von Gut gesagt sagt heute, dass nichts außerhalb der EU verarbeitet
  wird (`CLAUDE.md`, Abschnitt Datenschutz). Jeder Archiv-Abruf beim Internet Archive bräuchte
  vorher eine Änderung dieser Erklärung und die Rechtsprüfung.
- **EU-Alternative Arquivo.pt** (Portugal, FCT/FCCN): Memento-API (TimeGate/TimeMap) und ein
  „SavePageNow“-Formular ([Arquivo.pt SavePageNow][arq-spn]), Crawler beachtet robots.txt; aber
  Aufnahmen sind „only available for consultation after one year“, Schwerpunkt `.pt`
  ([Arquivo.pt-FAQ][arq-faq]); eine dokumentierte API zum Anstoßen fehlt. Für deutsche Quellen
  kaum brauchbar.

## Höflichkeit

- **robots.txt:** RFC 9309 richtet sich an „Crawlers … automated clients“ und ist „not a form of
  access authorization“; robots.txt höchstens 24 h cachen; 5xx auf robots.txt heißt
  „complete disallow“ ([RFC 9309][rfc9309], §1, §2.3.1.4, §2.4). Gut gesagt folgt keinen Links,
  sondern ruft je Nacht genau die zitierten Adressen einmal ab, eher wie ein Mensch, der seine
  Quellen nachschaut. LinkChecker beachtet robots.txt trotzdem standardmäßig; das Internet
  Archive hat sich 2017 öffentlich davon abgewandt, robots.txt für Archivzwecke zu befolgen
  ([IA-Blog 17.04.2017][ia-robots]).
- **Rate:** Gut gesagt (1 Abruf/s gesamt, nachts) liegt weit unter lychee (50 ms je Host, 10
  parallel) und LinkChecker (bis 10/s je Host).
- **User-Agent:** Gut gesagt, lychee und LinkChecker nennen sich ehrlich; IABot tarnt sich als
  Chrome. Getarnt kämen mehr Prüfungen durch, ehrlich ist es nachvollziehbar und sperrbar.
  Üblich und für Betreiber hilfreich wäre eine Kontakt-URL im User-Agent
  (`GutGesagt-Herkunftspruefung/1.0 (+https://…/linkpruefung)`); das verrät nur, dass der
  Dienst existiert.

## Was die Prüfung über Gut gesagt preisgibt

- An den fremden Server: dass irgendwer bei Gut gesagt diese Adresse als Herkunft nutzt, die
  Server-IP, den Zeitpunkt (nachts, alle Adressen in einem Lauf, also keine Zuordnung zu einer
  Person oder einem Beitrag). Keine Cookies, kein Referrer (DSFA V25).
- An ein Archiv (falls eingeführt): dieselbe Adresse, an einen US-Dienst; bei Save Page Now
  zusätzlich eine dauerhafte öffentliche Kopie und, mit Konto, die Zuordnung aller Aufnahmen
  zu diesem Konto.

## Optionen für „wann gilt eine Herkunft als tot“

Zur Entscheidung im Grilling (#1096), nicht entschieden:

- **A ⭐ Zählen statt neu speichern:** „tot“ erst, wenn `auffaellig_seit` mindestens 3 Nächte
  bzw. 7 Tage zurückliegt; Weiterleitung auf die Startseite oder einen 404-Pfad als kaputt
  einordnen; 401/402/403 als „nicht prüfbar“. Alles beim Lesen abgeleitet, kein Archiv, keine
  neue Datenverarbeitung. Preis: zählt Nächte nicht genau, wenn ein Lauf ausfällt.
- **B** wie A, dazu für tote Links nur lesend die Wayback-Availability-API, um dem Admin eine
  Ersatzadresse vorzuschlagen (wie lychee `--suggest`). Preis: Adressen gehen an einen
  US-Dienst; DSFA/Verarbeitungsverzeichnis nachziehen, vorher Rechtsprüfung.
- **C** wie B, dazu beim Anlegen einer Herkunft Save Page Now (Muster Zotero/Perma/Wikipedia).
  Preis: Konto beim Internet Archive, öffentliche Kopien, 7/min-Grenze; stärkster Eingriff.
- **D** wie A, Archiv-Rückgriff nur über Arquivo.pt (EU). Preis: kaum deutsche Aufnahmen,
  ein Jahr Sperrfrist; praktisch wirkungslos.

## Offen

- Der Mindestabstand von IABot zwischen den drei Prüfungen ist nur in einer
  Diskussion von 2016 belegt, nicht in der aktuellen Doku.
- Die Datenschutzerklärung des Internet Archive ist von 2001; ob es eine neuere gibt, war ohne
  JavaScript nicht lesbar.
- Wie viele der 153 auffälligen Links (Prod 01.12.2026) Weiterleitungen auf die Startseite
  sind, ist nicht gemessen; das wäre die Gegenprobe für Option A.
- Ob Arquivo.pt eine API für SavePageNow anbietet, ist nicht dokumentiert.

[iab-faq]: https://meta.wikimedia.org/wiki/InternetArchiveBot/FAQ/en
[iab-gh]: https://github.com/internetarchive/internetarchivebot
[dlc]: https://github.com/wikimedia/DeadlinkChecker/blob/master/src/CheckIfDead.php
[wp-rot]: https://en.wikipedia.org/wiki/Wikipedia:Link_rot
[lychee]: https://github.com/lycheeverse/lychee/blob/master/README.md
[lc]: https://linkchecker.github.io/linkchecker/man/linkcheckerrc.html
[zotero]: https://www.zotero.org/support/preferences/general
[perma]: https://archive.blogs.harvard.edu/perma/2018/10/04/new-perma-policy-regarding-no-archive-metatags
[google]: https://developers.google.com/search/docs/crawling-indexing/http-network-errors
[wb-api]: https://archive.org/help/wayback_api.php
[spn2]: https://docs.google.com/document/d/1Nsv52MvSjbLb2PCpHlat0gkzw0EvtSgpKHu4mk0MnrA
[ia-terms]: https://web.archive.org/web/20241130085839/https://archive.org/about/terms.php
[ia-robots]: https://blog.archive.org/2017/04/17/robots-txt-meant-for-search-engines-dont-work-well-for-web-archives/
[arq-spn]: https://sobre.arquivo.pt/en/savepagenow-to-record-webpages-immediately-on-arquivo-pt/
[arq-faq]: https://sobre.arquivo.pt/en/help/crawling-and-archiving-web-content/
[rfc9309]: https://www.rfc-editor.org/rfc/rfc9309.html
