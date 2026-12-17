# Last und Kosten: ab welcher Nutzung reicht der heutige Server nicht mehr?

Recherche zu #1140 (Karte #1135, Technik 2027). Stand 18.12.2026. Grundlage sind nur das Repo und
die Compose-Datei des Betriebs (gelesen, nicht auf dem Host gemessen); keine Abrufe auf Produktion.
Preise sind öffentliche Listenpreise vom 18.12.2026, netto.

## Ergebnis

- **Der erste Engpass ist der eine Prozess des Semantic-Search-Service, nicht die Vektorsuche.**
  Einbettungen werden synchron in der Ereignisschleife berechnet, das NLI-Modell urteilt immer
  nur für eine Anfrage zugleich. Unter Last steigt zuerst der Anteil der Suchen, die ohne
  NLI-Urteil auskommen müssen, erst danach die Antwortzeit.
- **Qdrant und PostgreSQL sind auf absehbare Zeit kein Engpass.** 100 000 Einträge brauchen
  in Qdrant rund 0,4 GB RAM.
- **RAM ist heute vor allem Modellspeicher:** der Suchdienst braucht mit den eingeschalteten
  Modellen grob 5 bis 6 GB, unabhängig von der Nutzung.
- **Der nächste Schritt kostet zuerst Code, kein Geld:** Einbettung aus der Ereignisschleife
  nehmen, Thread-Zahl setzen (#480), Last auf Test messen. Erst wenn das nicht reicht: größere
  VM (rund 70 bis 140 € im Monat bei Hetzner), dann getrennter Modelldienst. Eine GPU (ab 214 €
  im Monat) lohnt nur für größere Modelle (#413), nicht für Last.
- **Die Auslöser fehlen heute als Zahl,** weil Host-Auslastung und Last unter Spitzen nicht
  gemessen sind. Was zu messen ist, steht unten.

## Welche Dienste laufen

Produktion, laut Compose-Datei des Betriebs (gelesen am 18.12.2026):

| Dienst | Image | Aufgabe | Ressourcenvorgaben |
|---|---|---|---|
| `qdrant` | `qdrant/qdrant` (v1.20.x) | Vektorsuche | keine |
| `postgres-app` | eigenes Image | Anwendungsdaten | keine |
| `gutgesagt-semantic-search` | eigenes Image | FastAPI, Modelle, gesamte Fachlogik | keine |
| `gutgesagt-bff` | eigenes Image | .NET/YARP, Anmeldung, Weiterleitung | keine |
| `gutgesagt-frontend` | eigenes Image | nginx mit Angular-Build | keine |

Kein Dienst hat `mem_limit`, `cpus` oder `deploy.resources`: Alle teilen sich CPU und RAM der
einen VM. Test läuft getrennt auf einer eigenen VM mit fast gleicher Compose-Datei. Die Größe
der Produktions-VM steht weder im Repo noch in der Compose-Datei; sie muss auf dem Host gelesen
werden (siehe „Was gemessen werden muss“).

## Was der Suchdienst an RAM braucht

Aus `docs/DEPLOYMENT.md` (gemessen auf der Dev-VM) und dem Docstring von
`tests/regression/suche_messen.py`:

| Teil | RAM | In Produktion an? |
|---|---|---|
| Einbettungsmodell `intfloat/multilingual-e5-base` (12 Schichten, 768 Dimensionen, [Model Card](https://huggingface.co/intfloat/multilingual-e5-base)) | rund 1,5 GB | ja |
| spaCy `de_core_news_sm` und CharSplit (Gegenlesen, Inhaltstor) | rund 0,5 GB | ja |
| Lingua (Sprachhinweis) | rund 45 MB | ja |
| NLI-Modell mDeBERTa-v3-base-xnli | rund 1,2 GB, beim Laden bis 2 GB | ja (`DIESELBE_AUSSAGE_NLI=an`) |
| Bestätiger `xlm-roberta-large-xnli` | bis rund 2,2 GB (lokal Spitze +1,4 bis +1,6 GB) | ja (`NLI_BESTAETIGER=true`) |

Summe grob 5 bis 6 GB für den Suchdienst, dazu Qdrant, PostgreSQL, BFF und Frontend. Diese
Menge wächst nicht mit der Nutzung, sondern mit jedem weiteren Modell (ADR 0005).

## Wo der Engpass bei wachsender Nutzung liegt

### 1. Ein Prozess, blockierende Einbettung (zuerst)

- Der Dienst läuft absichtlich mit **einem Uvicorn-Worker** (`Dockerfile` des Dienstes):
  Rate-Limiter, Sperre je Suchtext und Abzeichen leben im Prozessspeicher. Mehr Worker oder
  mehr Container brauchen vorher einen geteilten Speicher dafür.
- `QdrantEmbeddingsManager.encode_text()` ruft `SentenceTransformer.encode()` synchron auf,
  auch aus `async`-Funktionen (Suche, `upsert_batch`, `vektor_neu_berechnen`). Solange eine
  Einbettung rechnet, steht die Ereignisschleife: Jede andere Anfrage wartet, auch solche ohne
  Modell.
- Torch nutzt ohne Vorgabe so viele Threads, wie der Host Kerne hat. In #480 dauerte auf einem
  ausgelasteten Host eine kurze Einbettung mit 8 Threads 3,5 bis 4,5 s, mit 2 Threads 0,07 bis
  0,36 s. Ob Produktion das trifft, ist nicht geprüft; die Einstellung dafür gibt es seit #480,
  gesetzt ist sie in Produktion nicht.

### 2. NLI-Modell mit einer Sperre (gleichzeitig)

- Das NLI-Modell (`services/dieselbe_behauptung/nli_modell.py`) urteilt hinter einer
  `threading.Lock`. Laut `docs/DEPLOYMENT.md` kostet ein Urteil zur Polarität 0,3 bis 0,45 s
  CPU je Suche mit ganzem Satz; die Prüfung des Bezugs kommt dazu (Median +0,07 s).
- Grobe Rechnung, nicht gemessen: Bei rund 0,4 s je Urteil schafft die Sperre etwa 2 bis 3
  Suchen mit ganzem Satz je Sekunde. Darüber zählt die Polarität „belegt“ bzw.
  „uebersprungen“ (`services/search/polaritaet_nli.py`), und NLI-Stufe und „Antwort auf“ fallen
  nach 3 bzw. 2 s Warten auf die Schwelle zurück. Die Qualität sinkt also, bevor die Suche
  merklich langsamer wird.
- Zum Vergleich: Die Karte setzt Messen erst ab etwa 100 Nutzungen pro Woche an. Im Mittel ist
  das weit unter der Grenze; kritisch sind Spitzen (Aktionstag, Parteitag, Sticker-Kampagne).

### 3. Vektorsuche (spät)

Qdrant hält 768-dimensionale `float32`-Vektoren im RAM, HNSW mit `m=8`, Payload im Speicher
(`qdrant_embeddings_manager.py`, Kommentar „optimal for <10k documents“). Nach der Formel aus
Qdrants [Capacity Planning](https://qdrant.tech/documentation/guides/capacity-planning/)
(Vektoren `n × 768 × 4 B`, HNSW `n × m × 2 × 4 B × 1,2`, ID-Tracker `n × 52 B`, dazu 20 %
Reserve):

| Einträge | RAM für Vektoren und Index, mit Reserve |
|---|---|
| 10 000 | rund 40 MB |
| 100 000 | rund 0,4 GB |
| 1 000 000 | rund 3,8 GB |

Dazu kommen die Payloads im RAM (Texte und Metadaten), die mit der Textlänge wachsen. Vor dem
RAM wird bei etwa 100 000 Einträgen eher die Trefferqualität des kleinen HNSW (`m=8`) eine
Frage; das zeigt das Suchtestset (`tests/regression/suche_messen.py`).

### 4. PostgreSQL

Kleine Tabellen, eine Instanz ohne Limits; aus dem Repo ist kein Engpass erkennbar. Beobachten:
Plattenwachstum der Zähltabellen (Suchereignisse werden nachts zu Tageszählern verdichtet).

## Grobe Kosten des nächsten Schritts

Öffentliche Listenpreise Hetzner, Standort Nürnberg (NBG1), netto, abgerufen am 18.12.2026
([Regular Performance](https://www.hetzner.com/cloud/regular-performance/),
[General Purpose](https://www.hetzner.com/cloud/general-purpose/),
[GPU-Server](https://www.hetzner.com/dedicated-rootserver/matrix-gpu/)). Für eine VM auf
eigener Proxmox-Hardware gibt es keinen öffentlichen Preis; die internen Kosten je vCPU und GB
RAM sind beim Betreiber zu erfragen. Die Hetzner-Preise dienen als Vergleichsmaßstab.

| Schritt | Was | Geld je Monat | Zeit |
|---|---|---|---|
| 0. Code | Einbettung per `asyncio.to_thread`, `SEMANTIC_SEARCH_EMBEDDING_THREADS` setzen, Lasttest auf Test | 0 € | 1 bis 3 Tage |
| 1. Größere VM | CPX42 (8 vCPU geteilt, 16 GB) 69,99 €; CCX23 (4 dedizierte vCPU, 16 GB) 86,49 €; CCX33 (8 dedizierte vCPU, 32 GB) 138,99 € | 70 bis 140 € | Umzug, rund 1 Tag |
| 2. Getrennter Modelldienst | Einbettung und NLI als eigener Dienst (z. B. Text Embeddings Inference, siehe #413) auf zweiter VM: CPX32 (4 vCPU, 8 GB) 35,99 € oder CCX13 (2 dedizierte vCPU, 8 GB) 43,49 €; dazu Rate-Limiter und Sperren in geteilten Speicher, damit der Hauptdienst mehrere Worker haben kann | 36 bis 87 € zusätzlich | 1 bis 2 Wochen |
| 3. GPU | GEX45: RTX PRO 4000 Blackwell (24 GB), 64 GB RAM, 214 € plus 209 € Einrichtung; GEX63: RTX PRO 6000 Blackwell (96 GB) 999 € plus 999 € | ab 214 € | Wochen (Modellwechsel, Messset neu, #413) |

Die Zeitangaben sind Schätzungen aus dem Code, nicht gemessen. Schritt 2 bringt nur dann mehr
als Schritt 1, wenn mehrere Worker möglich sind; sonst wartet der eine Prozess eben auf das Netz
statt auf die CPU. Schritt 3 ist eine Qualitätsfrage (größere Modelle), keine Lastfrage: Die
heutigen Modelle laufen auf CPU (ADR 0005).

## Was gemessen werden muss, um Auslöser als Zahl zu setzen

| Messgröße | Woher | Vorschlag für den Auslöser |
|---|---|---|
| Größe der Produktions-VM (vCPU, RAM, Platte) und freier RAM | Host, einmal lesend (`nproc`, `free -h`, `df -h`) | Grundlage für alles andere |
| CPU- und RAM-Auslastung je Container über die Woche, Spitzen | Host-Monitoring (`docker stats` bzw. Monitoring des Betreibers) | RAM verfügbar < 20 % an 3 Tagen einer Woche → Schritt 1 |
| Antwortzeit der Suche, p95 | `/metrics`, `gutgesagt_search_duration_seconds` (schon da) | p95 > 1,5 s in den Spitzenstunden einer Woche → Schritt 0, danach 1 |
| Anteil „belegt“/„uebersprungen“ der Polarität | Zähler in `polaritaet_nli.py` (schon da) | > 20 % der Suchen mit ganzem Satz → Schritt 0, danach 2 |
| Suchen je Minute in der Spitze | `/metrics`, `gutgesagt_http_requests_total` (Rate) | Spitze nahe der gemessenen Grenze aus dem Lasttest (unten) → Schritt 1 |
| Grenze des Dienstes | Lasttest auf Test mit steigender Zahl gleichzeitiger Suchen (ganze Sätze); ein solches Skript fehlt noch, `suche_messen.py` misst Qualität, nicht Last | liefert die Zahl, an der sich die Zeile darüber ausrichtet |
| Einträge in Qdrant | `/api/v1/stats` intern bzw. Qdrant-Collection | > 100 000 → `m` und Trefferqualität neu messen |

Lasttests nur auf Test oder lokal, nie gegen Produktion: Schnelle Abrufserien lösen die
Rate-Limits aus.
