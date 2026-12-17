# ActivityStreams und ActivityPub: welche Bibliotheken passen zum Stack?

Recherche zu #1138 (Karte #1135, Technik 2027). Stand 18.12.2026. Versionen und Daten sind
Belege mit Datum, keine Zusage über den heutigen Stand: vor einer Entscheidung neu lesen.

## Ergebnis

- **Stufe 1 braucht keine ActivityPub-Bibliothek.** ActivityStreams 2.0 ist JSON mit festem
  `@context`; die paar Typen (Aussage, Antwort, Sammlung) lassen sich als Pydantic-Modelle im
  Semantic-Search-Service abbilden. `pyld` (BSD-3-Clause) reicht als Prüfwerkzeug in Tests.
  Angular und die BFF brauchen nichts Eigenes.
- **Für Stufe 2 gibt es in Python keine gepflegte Komplettlösung.** Das einzige FastAPI-Toolkit
  (`apkit`) ist archiviert, `bovine` hat seit September 2025 keinen Release. Gepflegt sind nur
  Bausteine: `http-message-signatures` (RFC 9421) und `pyld`. Die reifste Komplettlösung ist
  Fedify (TypeScript, MIT), aber als eigener Dienst neben FastAPI ist die Anbindung laut eigener
  Doku „non-trivial“.
- **Empfehlung:** Stufe 1 ohne Bibliothek bauen, im Format so, dass Stufe 2 dieselben Objekte
  ausliefert. Die Wahl für Stufe 2 (Python-Bausteine oder Fedify-Dienst) erst treffen, wenn ihr
  Auslöser eintritt, und dann die Pflege der Kandidaten neu prüfen.

## Spezifikationen (Primärquellen)

| Was | Quelle | Status |
|---|---|---|
| ActivityStreams 2.0 Core | [W3C](https://www.w3.org/TR/activitystreams-core/) | W3C Recommendation (2017) |
| ActivityStreams 2.0 Vocabulary | [W3C](https://www.w3.org/TR/activitystreams-vocabulary/) | W3C Recommendation (2017) |
| ActivityPub | [W3C](https://www.w3.org/TR/activitypub/) | W3C Recommendation, 23.01.2018 |
| HTTP Message Signatures | [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421) | IETF-Standard (2024) |
| HTTP Signatures (älterer Entwurf, im Fediverse verbreitet) | [draft-cavage-http-signatures-12](https://datatracker.ietf.org/doc/html/draft-cavage-http-signatures-12) | Internet-Draft, nie RFC |
| WebFinger | [RFC 7033](https://www.rfc-editor.org/rfc/rfc7033) | IETF-Standard |
| Mastodons Umsetzung (De-facto-Maßstab) | [docs.joinmastodon.org/spec/activitypub](https://docs.joinmastodon.org/spec/activitypub/), [/spec/security](https://docs.joinmastodon.org/spec/security/) | laufend gepflegt |

Für die Stufen wichtig aus der ActivityPub-Empfehlung:

- Sie besteht aus zwei Schichten, Client-zu-Server und Server-zu-Server; „ActivityPub
  implementations can implement just one of these things or both of them“. Eine Stufe 1 ohne
  Server-zu-Server-Teil ist also kein Bruch mit der Spezifikation.
- Auf ein `Follow` antwortet der Server mit `Accept` oder `Reject`, automatisch oder nach
  Prüfung durch einen Menschen. Die Freigabe von Hand ist im Protokoll vorgesehen.
- `Delete` ersetzt ein Objekt durch einen `Tombstone` (Abruf dann 410 Gone). Andere Server
  sollen ihre Kopie entfernen; das Protokoll kann sie nicht dazu zwingen.

## Bibliotheken

Abgefragt am 18.12.2026 über die Registries (PyPI-, npm-, NuGet-JSON) und die Repo-Seiten.

### Python (Semantic-Search-Service, FastAPI)

| Paket | Zweck | Letzter Release | Lizenz | Bewertung |
|---|---|---|---|---|
| [pyld](https://github.com/digitalbazaar/pyld) | JSON-LD (Expand, Compact) | 3.3.0, 02.09.2026 | BSD-3-Clause | gepflegt (Digital Bazaar), seit 2013; für Stufe 1 nur in Tests nötig |
| [http-message-signatures](https://github.com/pyauth/http-message-signatures) | Signaturen nach RFC 9421 | 3.1.0, 03.12.2026 | Apache-2.0 | gepflegt; deckt den älteren cavage-Entwurf nicht ab |
| [requests-http-signature](https://github.com/pyauth/requests-http-signature) | dasselbe für `requests` | 2.0.0, 26.10.2026 | Apache-2.0 | gepflegt; der Dienst nutzt sonst `httpx` |
| [apsig](https://pypi.org/project/apsig/) | Signaturen fürs Fediverse (cavage, RFC 9421, Object Integrity Proofs) | 0.6.1, 27.11.2026 | MIT | aktiv, aber 0.x, eine Person, Repo nach [AmaseCocoa/apsig](https://github.com/AmaseCocoa/apsig) umgezogen |
| [apkit](https://github.com/fedi-libs/apkit) | ActivityPub-Server auf FastAPI (WebFinger, NodeInfo, Signaturen) | 0.3.8, 17.02.2026 | MIT | **archiviert**; README: „no longer actively maintained“ |
| [apmodel](https://github.com/fedi-libs/apmodel) | ActivityStreams-Modelle (Pydantic) | 0.5.4, 28.01.2026 | MIT | **archiviert**, „Pre-Alpha“ |
| [bovine](https://codeberg.org/bovine/bovine) | Fediverse-Bausteine (Client, Store, Herd) | 0.5.19, 24.09.2025 | MIT | 0.x, seit 15 Monaten kein Release |
| [httpsig](https://github.com/ahknight/httpsig), [little-boxes](https://github.com/tsileo/little-boxes), [activitypub](https://github.com/dsblank/activitypub) | ältere Ansätze | 2018 | MIT, ISC, AGPL-3.0 | aufgegeben |

Ein vollständiger Python-Server als Vorbild ist [Takahē](https://github.com/jointakahe/takahe)
(Django, BSD-3-Clause), letzter Push 28.08.2024: zum Lesen geeignet, nicht als Abhängigkeit.

### TypeScript/JavaScript (Frontend oder eigener Dienst)

| Paket | Zweck | Letzter Release | Lizenz | Bewertung |
|---|---|---|---|---|
| [@fedify/fedify](https://github.com/fedify-dev/fedify) | ActivityPub-Framework (Actor, Inbox, WebFinger, NodeInfo, Signaturen, Warteschlangen) | 2.4.6, 17.11.2026 | MIT | gepflegt, rund 1 000 Sterne; [Integrationen](https://fedify.dev/manual/integration) für Express, Hono, NestJS u. a., nicht für Python |
| [activitystrea.ms](https://www.npmjs.com/package/activitystrea.ms) | ActivityStreams-Objekte | 4.1.3, 14.12.2026 | Apache-2.0 | gepflegt; im Browser nicht nötig |
| [jsonld](https://www.npmjs.com/package/jsonld) | JSON-LD | 9.0.0, 21.11.2025 | BSD-3-Clause | gepflegt |
| [activitypub-express](https://www.npmjs.com/package/activitypub-express) | Server-Middleware für Express | 4.4.2, 12.02.2024 | MIT | seit fast drei Jahren kein Release |

Das Angular-Frontend zeigt nur an, was der Dienst liefert (Freigabeliste, Herkunft). Es braucht
in keiner Stufe eine ActivityStreams-Bibliothek.

### .NET (BFF)

[KristofferStrube.ActivityStreams](https://www.nuget.org/packages/KristofferStrube.ActivityStreams)
(MIT, 0.2.4 vom 08.07.2025) bietet Typen. Die BFF reicht heute alles an den Semantic-Search-Service
durch (YARP); daran ändert keine Stufe etwas. Neue öffentliche Pfade (Export, später `/.well-known/webfinger`,
Inbox) müssen nur in ihrer `EndpointPolicy` freigegeben werden.

## Stufe 1: Export, Abo mit Freigabe, ohne Server-zu-Server

Was gebraucht wird, und womit:

| Baustein | Umsetzung | Bibliothek |
|---|---|---|
| Export im ActivityStreams-Format | Aussagen und Antworten als `Note` (Antwort mit `inReplyTo` auf die Aussage), Themen als `tag`, Lizenz und Herkunft als Felder; der Bestand als seitenweise `OrderedCollection`, Content-Type `application/activity+json` | keine; Pydantic-Modelle, `pyld` im Test, ob das JSON-LD sauber expandiert |
| Abo | Die abonnierende Instanz holt die Sammlung per HTTPS ab (wie ein Feed), mit `ETag` bzw. `If-Modified-Since`; die Liste der Abos liegt in PostgreSQL | `httpx` (schon im Dienst) |
| Menschliche Freigabe | Neues landet in einer Warteschlange (ähnlich dem Fangkorb), eine berechtigte Person nimmt es an oder lehnt ab; erst dann wird es eingebettet und durchsuchbar | keine |
| Löschung | Gelöschtes erscheint in der Sammlung als `Tombstone`; der Abruf entfernt die Kopie | keine |

Damit gibt es in Stufe 1 weder Inbox noch Signaturen noch WebFinger: Niemand schreibt in die
eigene Instanz, sie liest nur. Der Abruf läuft als Hintergrundaufgabe im einen Worker des
Dienstes (Dockerfile: ein Uvicorn-Worker ist Absicht) und muss die Ereignisschleife frei lassen.

## Stufe 2: volles ActivityPub, was zusätzlich nötig ist

| Baustein | Warum | Womit (Stand 18.12.2026) |
|---|---|---|
| Actor je Instanz (und ggf. je Team), WebFinger, NodeInfo | Andere Server finden und adressieren die Instanz | eigene Endpunkte; bei Fedify eingebaut |
| Inbox (POST) und Outbox | Server-zu-Server-Zustellung | eigene Endpunkte; bei Fedify eingebaut |
| HTTP-Signaturen, eingehend prüfen und ausgehend setzen | Mastodon verlangt sie; es nutzt weiter den cavage-Entwurf und nimmt RFC 9421 eingehend seit 4.5.0 standardmäßig an ([Mastodon-Doku](https://docs.joinmastodon.org/spec/security/)) | `http-message-signatures` (nur RFC 9421) plus eigener cavage-Teil, oder `apsig` (beides, eine Person), oder Fedify |
| Zustellwarteschlange mit Wiederholung | Zustellung an viele Server darf keine Anfrage blockieren; Ziele sind oft nicht erreichbar | eigener Worker mit PostgreSQL-Tabelle; bei Fedify eingebaut |
| Schlüsselverwaltung | Ein Schlüsselpaar je Actor, Rotation | `cryptography` |
| Moderation | `Flag` (Meldungen) empfangen und senden; Mastodon schickt Meldungen über den Instanz-Actor ([Mastodon-Doku](https://docs.joinmastodon.org/spec/activitypub/)); eingehende Inhalte durchlaufen dieselbe Moderation wie eigene | eigene Logik |
| Löschung | `Delete` und `Tombstone` senden und verarbeiten; Nachweis, dass Löschaufträge weitergegeben wurden (Löschkonzept) | eigene Logik |
| Defederation | Sperrliste von Domains, eingehend verwerfen, ausgehend nicht zustellen; besser umgekehrt eine Erlaubnisliste wie Mastodons `LIMITED_FEDERATION_MODE` | eigene Logik |
| Abruf öffentlicher Objekte nur signiert | Mastodons `AUTHORIZED_FETCH` verlangt Signaturen auch beim Lesen ([Mastodon-Konfiguration](https://docs.joinmastodon.org/admin/config/)) | wie Signaturen |

Zwei Wege für Stufe 2:

- **Python-Bausteine im eigenen Dienst:** eine Sprache, ein Deployment. Preis: Inbox, Outbox,
  Warteschlange und cavage-Signaturen selbst bauen und gegen Mastodon testen. Der Dienst läuft
  mit einem Worker; die Zustellung gehört in einen eigenen Prozess.
- **Fedify als eigener Dienst:** das Protokoll ist fertig und gepflegt. Preis: ein zweiter
  Laufzeit-Stack (Node, Deno oder Bun) neben Python und .NET, und die Kopplung an die Daten des
  Semantic-Search-Service baut man selbst. Fedify sagt dazu, ein getrennter Dienst sei möglich,
  aber „non-trivial“, weil die Kommunikation zwischen beiden selbst gebaut werden muss.

## Föderierte Projekte mit Freigabe

| Projekt | Was freigegeben wird | Beleg |
|---|---|---|
| Mastodon | Gesperrte Konten (`manuallyApprovesFollowers`) prüfen jedes `Follow`; `LIMITED_FEDERATION_MODE` föderiert nur mit Servern, die die Administration von Hand freigegeben hat | [ActivityPub-Spezifikation von Mastodon](https://docs.joinmastodon.org/spec/activitypub/), [Konfiguration](https://docs.joinmastodon.org/admin/config/) |
| PeerTube | Einstellung „Manually approve new platform followers“: andere Plattformen folgen erst nach Freigabe; daneben automatisches Folgen nach einer gepflegten Liste | [PeerTube-Doku, Following instances](https://docs.joinpeertube.org/admin/following-instances) |
| Mobilizon | Instanzen folgen einander über einen Instanz-Actor; die Administration der anderen Seite muss die Anfrage annehmen („Follows us, pending approval“), mit `Follow`/`Accept`/`Reject` | [Mobilizon-Doku, Federation](https://docs.mobilizon.org/2.%20Instance%20administration/federation) |

PeerTube und Mobilizon kommen dem Abo-Modell von Gut gesagt am nächsten: Eine Instanz abonniert
eine andere als Ganzes, und die Freigabe liegt bei Menschen auf der Seite, die Inhalte annimmt.

## Offene Punkte

- Ob `bovine` oder `apsig` weiter gepflegt werden, ist offen; vor Stufe 2 Releases und Repos neu
  prüfen.
- Grobe Aufwände sind hier nicht geschätzt; das gehört zu #1136 (Stufe 1) und zur Stufe-2-Frage
  der Karte.
