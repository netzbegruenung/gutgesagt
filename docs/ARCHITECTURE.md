# Gut gesagt Architecture Documentation

## Overview

Gut gesagt is a progressive content platform with semantic search capabilities for green political activism. The application runs in multiple environments with different configurations.

## Environment Overview

### 1. Local Development
- **Purpose**: Active development with hot-reload
- **Access**: http://localhost:4200 (frontend), http://localhost:5054 (BFF), http://localhost:8000 (API)
- **Infrastructure**: Services run locally, only Qdrant and PostgreSQL in Docker (`docker-compose.local-dbs.yml`)
- **Authentication**: E-mail login against `managed-users.json` (`test.user@example.com`/`Liebe>Hass!`)

### 2. Docker Development
- **Purpose**: Testing containerized deployment locally
- **Access**: http://localhost:8080 (frontend via nginx proxy; `docker-compose.dev.yml` publishes container port 80 on host port 8080)
- **Infrastructure**: All services in Docker containers
- **Authentication**: E-mail login against `managed-users.json` (`test.user@example.com`/`Liebe>Hass!`)

### 3. Test Environment
- **Purpose**: Integration testing and demos
- **Access**: https://gutgesagt-test.netzbegruenung.de
- **Infrastructure**: Docker containers on verdigado's internal infrastructure
- **Authentication**: Whatever the BFF configuration enables (`GET /api/auth/modes`); since the realm
  move on 20 November 2026 only the own Keycloak realm `gutgesagt`, like production. The accounts are
  not part of this repository. The login selection shows only the enabled ways (#600)
- **Management**: Rolled out manually on verdigado's internal infrastructure; details are documented internally

### 4. Production Environment
- **Purpose**: Live system for Netzbegrünung members
- **Access**: https://gutgesagt.netzbegruenung.de (contentgruen.de redirects here)
- **Infrastructure**: Docker containers on verdigado's internal infrastructure
- **Authentication**: Own Keycloak realm `gutgesagt`, Netzbegrünung as identity provider
  (`docs/KEYCLOAK_REALM.md`)
- **Management**: Rolled out on verdigado's internal infrastructure; details are documented internally

## Service Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         User Browser                            │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                    External Nginx (Prod/Test)                   │
│                  OR Direct Access (Local/Docker)                │
└─────────────────────────────────────────────────────────────────┘
                                │
                ┌───────────────┼───────────────┐
                ▼               ▼               ▼
┌─────────────────────┐ ┌─────────────┐ ┌──────────────────┐
│  Frontend (Angular) │ │  BFF (.NET) │ │ Semantic Search  │
│  Port: 8080/4200    │ │ Port: 5054  │ │   (FastAPI)      │
│                     │ │             │ │  Port: 8000      │
│  Container nginx    │ │   YARP      │ │                  │
│  serves static      │ │   Proxy     │ │  E5 embeddings   │
└─────────────────────┘ └─────────────┘ └──────────────────┘
                                │               │
                                └───────┬───────┘
                                        ▼
                    ┌──────────────────────────────────────┐
                    │  Qdrant (Vector DB)  │  PostgreSQL     │
                    │  Port: 6333          │  (application   │
                    │                      │   data)         │
                    │                      │  Port: 5433→5432│
                    └──────────────────────────────────────┘

Host ports are shown. In Docker, PostgreSQL is published on host port 5433 and
listens on 5432 inside the container.
```

## Component Details

### Frontend (Angular)
- **Technology**: Angular 20+, Angular Material UI
- **Deployment**:
  - **Local**: Angular CLI dev server (webpack) on port 4200
  - **Docker/Test/Prod**: nginx container serving static files on port 80
- **Environment Config**:
  - `environment.ts` - Active configuration
  - `environment.local.ts` - Local development (baseUrl: empty, `ng serve` proxies to the BFF via `proxy.conf.json`)
  - `environment.docker.ts` - Docker mode (baseUrl: empty for proxy)
  - `environment.prod.ts` - Production (uses placeholders replaced at runtime)

#### Start page: order and priority of the cards

The start page (`search-view.component.html`) stacks its cards in this fixed order. Rule: per
visit at most one card that points the person somewhere new (review Spielgefühl 25.11.). Since the
two doors (Zwei Türen, V4, decision of the maintainer 09.12.2026) the top holds only the slogan and
two doors of equal size; what used to stand between them and „Frisch aus der Community“ moved down.

| # | Card | Who sees it | Shown when |
|---|------|-------------|------------|
| 1 | Slogan „Nie wieder sprachlos“, nothing else | everyone | always |
| D | Two doors (`start-tueren/`): „Üben“ (`app-spielen-tuer`, 🎯) and „Antwort finden“ (`app-kontern-tuer`: the search field inside, the Bestandszahl „N Antworten parat · +N diese Woche“ from `/getMetrics`, the growth only from 3, no Schalter). „Üben“ shows, in this order: the open Kontern-Häppchen of the week with its Masche (not the Aussage), the ticks of the week's arts and the Spickzettel, „🎯 Los geht’s“ / „🎯 Weiter: …“; all done: „✅ Diese Woche geschafft“ with the button to the Konter-Probe, else „Neues Häppchen ab Montag“; no Häppchen: the Konter-Probe; neither: no door, „Antwort finden“ spans the width. Signed in with `wochen_serie`: the Wochen-Serie below the ticks | everyone; the ticks signed in, or signed out with progress on this device | phones: one below the other; from 900 px side by side. Signed in and not the very first visit (`erster_besuch` false) sees „Üben“ first, everyone else „Antwort finden“ first (rule of the Trichter, #934); only „Üben“ changes place, so a started search text stays |
| 1a | Team line „Dein Team: [Pille] →“, one link to Meine Teams (`app-team-zeile`, no number, no Jura needed; Rückkehr-Rundgang 07.12.2026) | signed in with a team of the current season (`GET /teams/meine`) | always for them; a quiet text line directly below the doors, no card |
| 1b | Greeting of the sticker campaign (`app-k-gruss`, Schalter `k_gruss`): one slim line pointing at the search („Servus! …“), with a close button | everyone who opened the app with a Kampagnenwort of the campaign (words only in `SEMANTIC_SEARCH_K_GRUSS_WOERTER`, text in `K_GRUSS`, `search-view/k-gruss.component.ts`) | once per page load: gone after closing or after leaving the start page, nothing stored in the browser; displaces no other card |
| 2 | Rundgang line (`app-rundgang-band`, Willkommen) | everyone | until answered; signed in without „Ein Konto brauchst du nicht“ (`WILLKOMMEN_ANGEMELDET`) |
| 3 | „Seit deinem letzten Besuch“ | signed in | not on the very first visit (`erster_besuch` from `POST /users/me/besuch`); next to a suggestion of card 4 only with news about the person's own Beiträge (`EIGENES_NEUES`: answers, uses, Wirkungs-Echo, ausformulierte Einwürfe). Extra tile „Nächster Schritt · Vorschlag holen“ when card 4 has a suggestion the person clicked away (`naechsterSchrittHolbar$`); a click clears the browser entry and lets card 4 win for this App-Start (`vorschlagGewuenscht$`) |
| 4 | „Dein nächster Schritt“ | signed in, Schalter `naechster_schritt` | has a suggestion (never the search tip `suchen` any more: the door „Antwort finden“ shows the field, 09.12.2026), card 3 shows no own news and there is no Saal-Spruch today (card 2a), or the person fetched one through the tile in card 3 |
| 2a | „Heute im Netz zur BDK:“ while the BDK window runs (`anlass: "bdk"`, admin settings `bdk_hinweis_von`/`bdk_hinweis_bis`), otherwise „Aussage der Woche:“ (`app-saal-spruch`, Rückkehr-Rundgang 07.12.2026); below card 4 since the doors | everyone, Schalter `saal_spruch` | during the BDK window an admin has set a Saal-Spruch for today (Europe/Berlin), otherwise the latest Saal-Spruch since Monday, but not in a week with a released Kontern-Häppchen (the door „Üben“ carries the week then); not while a Rundgang offer (`imInhalt`: Willkommen, home screen, app install) is on the start page, except the slim Willkommen line („Neu hier?“, or its Kampagnenwort greeting such as „Von der BDK?“); signed in only when card 3 shows no own news (it also wins over a suggestion of card 4, Rundgang 2, 28.11.2026); without hits for the Spruch (`antworten: false` from `GET /saal-spruch/heute`) the button reads „Antwort beitragen“ and opens the Kommentar form; the flag is counted in the background (at most every 5 min per Spruch, stale-while-revalidate), so `/heute` never waits for a search |
| 6a | Oft genutzt | everyone | as it decides (#364) |
| 6b | „Im Fangkorb diese Woche“ (`app-fangkorb-woche`, rough numbers only; signed in with a link to the Fangkorb) | everyone once sign-in is known | there were Einwürfe in the last seven days; directly before „Frisch aus der Community“ |
| 6 | Frisch aus der Community, the action tiles Einwerfen, Beitragen and Themen im Überblick (one tile kind, `app-start-kachel`; three side by side from 720 px), „Was hat dich gestört?“ as a text line below them (Schalter `feedback_gestoert`), About as the quiet closing card | everyone | as each card decides |

Cards 2a, 3 and 4 are never shown together: own news wins (it is what the person caused), then
on its days the Saal-Spruch (the occasion of the day, above all for people who just signed up at
the BDK stand), then the single suggestion (a general prompt); the general numbers (new Einwürfe of others, Aussagen waiting,
new Beiträge) step back (proposal, open as Fachfrage in #829). One place decides:
`SeitLetztemBesuchService.start$` (rule in `seit-letztem-besuch/neues-liste.ts`, `startVorrang`);
the cards only read it, card 4 reports whether it has a suggestion through `naechsterSchrittDa$`,
card 2a whether it has a Saal-Spruch today through `saalSpruchDa$` (without card 2a nothing waits
for it). Visitors without an account never see cards 3 and 4, so card 2a shows for them as soon as
its answer is in.
Until both answers (Besuch, suggestions) are in, neither card shows, at most `START_WARTEZEIT_MS`
(1.5 s), so no card appears and vanishes under the finger. Back on the start page the last
answers apply at once (kept in the service) and are refreshed silently; nothing needs a reload.

#### Simple start page (basic function `start_einfach`)

Since the second diet (19.12.2026) a basic function, before a single switch (start page check
13.12.2026, decision of the maintainer 13.12.: „Ja, hinter Schalter“): the start page shows
`app-start-einfach` (`start-einfach/`) instead of the table above. Rules: three type sizes
(title GrueneType 28 px, from 900 px 40; text 17 px; small 14 px), one card level, a white goal
card (yellow has no meaning of its own since 16.12.2026), exactly one filled button with a ring,
everything else outline or link; the full rule is GLOSSARY „Hervorhebung“ (Gefüllt = tun).
Order: the Wegweiser (`app-wegweiser`, `wegweiser/`, since 17.12.2026; three pearls Finden · Üben ·
Mitschreiben that choose the Richtung, see below), the
slogan (under it „Gute Antworten, frei
für deine Diskussionen. Ein Projekt der Netzbegrünung e.V.“, not under a greeting by name), the card „Deins“ (signed in: the
Wirkungs-Echo since the last visit first („Deine Antwort wurde N-mal öffentlich gepostet.“ from
`neu_oeffentlich_gepostet`, no line without growth), then the own Beitrag with the most uses in the last 7 days
from `getContributionsOfUser`, „thanks“ since the last visit from `POST /users/me/besuch`, and
the oldest own Einwurf still open or destilliert from `getOwnRawInputs`, button „Antwort schreiben“
to `/destillieren/<id>`; without both no card; below 900 px, while „Deins“ is the goal, it
stands inside the large speech bubble instead: the Lohn as chips with number and one word from
`Deins.zahlen`, the full sentence for screen readers, no greeting line; decision of the
maintainer 16.12.2026), „Seit deinem letzten Besuch“ as one line (at most
two numbers, only own news: answers to own Aussagen, uses, Wirkungs-Echo, thanks, own Einwürfe
answered by others; no new Einwürfe or Beiträge of others, no waiting Aussagen, not what „Deins“
already shows; without own news no line, review of the user journey 14.12.2026), then the goal card
(per Richtung: the Aussage of the day, „Üben“ or the next Fundstück) and the search card „Antwort finden“ (`app-search`,
field id `suche` as before), the quiet team line under the search (`app-team-zeile`, own teams of
the running season, no number; back since 14.12.2026), a slim „Üben“ line once practised, the
Themen-Reihe „Worum geht’s?“ (since 17.12.2026: five Themen with the most answers from `GET
/api/v1/search/garten`, else a fixed list, as flat tiles with motif and name plus „Alle Themen“ to
`/garten`; a tap searches the name like a tile of the Gartenansicht; while it loads it keeps its place
invisibly, after `START_WARTEZEIT_MS` the fixed list stands; `start-einfach/themen-reihe.ts`), and
„Frisch aus der Community“ as small conversations of speech bubbles: the Aussage and the answer (short version
first) from the same `GET /content/recent` as the old page (the conversations choose from the first 10; first those with an Aussage
and an answer, then the others with their title; one conversation per Aussage;
`start-einfach/community.ts`). The title says „Zuletzt ergänzt“ when nothing shown is from the last
7 days (the Aussage of the day counts as fresh). On its own day a Saal-Spruch with an occasion (or
during the BDK window) whose search has answers (`antworten: true`) is the goal card „Heute im Netz: …“ with
„Antwort ansehen“ (`aktionstag`, decision of the maintainer 15.12.2026); it is then not repeated as a
conversation, and „Deins“ and „Seit deinem letzten Besuch“ stand below the search. Otherwise („Aussage der
Woche“, or no known answer) the normal goal rule holds and it is the first conversation, with its title as a small
line above; the endpoint has no answer text, so its link stands there as the answer bubble. The two requests wait for each other at most `START_WARTEZEIT_MS`, and for the Häppchen of the week while the line „Üben“ could still appear above them: a later Aussage of
the day is ignored, and when it stands as a conversation later ones are too, so nothing jumps. The phone shows one conversation.

The opening is the logo in large (`app-start-blase`, decision of the maintainer 15.12.2026, „R1: always dark green“):
a speech bubble with the slogan and who is behind it, signed in with „Hallo …!“ (on the phone then no bubble, only the
line). The hand is `app-siegel` with `nurHand`, the bubble is plain CSS around the text, so it grows with it and
nothing is measured. Signed out it arrives once per app start (`StartBlaseStand`, memory only, about 2.6 s): typing
dots, the slogan, the thumb swings up. Signed in the greeting stands at once and only the thumb swings, as soon as the
page shows the bubble (`wartet`). The swing (`siegel-schwung`, 1.65 s with the sparks) is one CSS animation on the SVG
of `app-siegel`, so it runs on the compositor while the page still loads: it winds up, turns up, overshoots and
settles; at the moment it is upright (0.645 s) the sparks fly and the bubble gives way. These times are fixed in the
two stylesheets and, for the end, in `SCHWUNG_DAUER_MS`; they belong together. On return, with reduced motion and
after signing in or out on the open page the final picture stands at once. The text is in the DOM from the start and
only transparent, the space is taken from the start. On low phones (up to 700 px) and on the action day it is flatter,
so the search stays on the first screen, also when the Aussage arrives late.

From 900 px („Helle Öffnung“, design round 15.12.2026, chosen by the maintainer) a band
runs across the whole window with the big speech bubble and the Wegweiser, centred (signed
in from 1100 px side by side); `styles.css` lets it paint beyond `main`. Behind every page lies `app-himmel`, fixed: sunshine from the theme
switch on sand, moonshine and twinkling stars at night (stars on the start page only). Behind the bubble
`--start-schein` adds a light from above, in dark mode a few warm stars and a faint nebula; it fades into
the page without an edge. Sunset and sunrise on the switch: `shared/sonnenlauf/` and `styles/sonne.css`. The goal
card lies on its lower edge (`--e-auflage`). Everything below shares the two outer edges of the page
header: the search as a strip when it is not the goal, then „Seit deinem letzten Besuch“, team and
Üben lines, two conversations side by side with their links on one line, the Raster (below), and „Zum Ausprobieren“
(three example Aussagen of the search field's `HOT_TAKES`, minus those already shown) when the
Raster is thin and the search is the goal or there are fewer than two whole conversations. What exists only there has the
class `nur-breit`, what exists only on the phone `nur-schmal`, so the DOM order is the visible one in
both. An own Einwurf without text names its sentence, platform or domain, never how long it waits.
The goal (`zielWaehlen`, `start-einfach/weg.ts`):
on an action day the Aussage of the day, else „Deins“ (after „Ansehen“ or a tap on a pearl it stands below the search until the app
is opened again; in memory only), else the goal of the Richtung (Finden: signed in the Aussage of the day when its search has
answers, „Antwort holen“; Üben: the Häppchen of the week; Mitschreiben: the first card of the Fundstücke stack, `stapelReihe` from
`fangkorb/fangkorb-stapel.ts` over `GET` Fangkorb page 1, „In einem Satz sagen“ to `/destillieren/<id>`), else the line, else the search. The goal waits at most `START_WARTEZEIT_MS` for the
Aussage of the day; greeting, Wegweiser and goal appear together with the search (`obenWartet`, 16.12.2026). Signed in, the search card keeps its place but stays invisible until the
goal is known; when the time is up it appears as the goal and stays on top. Signed out it waits only `AKTION_WARTEZEIT_MS`
(250 ms) for the Aussage of the day, together with greeting and Wegweiser; a later one no longer moves above the search but stands below as a
conversation. It waits longer, the same way as signed in, only when another Richtung is chosen (Üben, Mitschreiben). A link to
`#suchen` makes the search the goal. When „Üben“ is next, it also waits
for the Häppchen of the week, equally long; a later one is ignored. Whoever touches the search while nothing
stands above it keeps it as the goal for that visit: no card moves above it, own news stand below and the Aussage as a conversation.
On return the last answer of the day (`saalSpruchGemerkt`, memory only) holds at once, and so do own Beiträge and
Einwürfe, teams, Häppchen and newest Beiträge (`StartMerker`, memory only, at most 10 minutes, per account, not after an own
change to content): the page stands in the first frame and refreshes silently for the next time. Otherwise what arrives after the
first frame fades in once (opacity only, `--e-blende` 0.18 s, none on return or with reduced motion).
After an outage the page reloads by itself (`mitNachladen`, LadeWiederholung): Community, own Beiträge and Einwürfe, the
Häppchen of the week and the Aussage of the day; the visit is asked again by `RueckmeldungService`. What comes this late
refreshes `StartMerker` and fades in like the rest; if the search already is the goal it stays, and a late Aussage of the
day is never the goal, only a conversation below. A merely slow answer after the waiting time still does not count.
The Wegweiser (`wegweiser/richtung.ts` pure, `RichtungService` state) has three pearls with three states each
(jetzt, an, offen; GLOSSARY „Richtung“, „Wegweiser“). Finden is the default and always an; Üben is an once a Häppchen was
practised in this browser, Mitschreiben once own Beiträge or Einwürfe exist (memory only). A tap writes the browser note
`gutgesagt-richtung` (JSON: jetzt, an, gezeigt; emergency off `RICHTUNG_MERKER_AKTIV`, legal short check 17.12.2026) and, the
first time per Richtung, starts its Rundgang of three steps (`richtung-*` in `rundgang-daten.ts`, `nurWegweiser`, not
listed in Hilfe and menu); signed out Mitschreiben opens the Vorschau mit Konto. The main navigation follows the Richtung
(`NAV_JE_RICHTUNG`; the open page always stays), entries a new Richtung brings carry the Neu-Punkt until opened (memory
only), and pages of a Richtung show its label and picture line above the content (`app-richtung-kopf`). It also shows
next to „Deins“ and always stays: since 19.12.2026 there is no „×“ (the Richtung is the central setting, maintainer
19.12.2026); the former browser note `gutgesagt-weg-ausgeblendet` is removed once at app start
(`alterWegVermerkEntfernen` in `start-einfach/weg-merker.ts`). While the switch is on, the
Willkommen (including the Kampagnenwort greeting `k_begruessung`) and the other Rundgang offers
inside the start page (home screen, app install) do not show, the Neu-Punkt is off while the
start page is open, and Wochen-Serie, Spickzettel count, Saison goal, points and Level are not
on the start page (they stay under „Fortschritt“). Also not on the simple start page (decided by
the maintainer 13.12.: „Ja, weg“): sticker greeting `k_gruss`, „Im Fangkorb diese Woche“, „Oft genutzt“, the
tiles Einwerfen/Beitragen/Themen, „Was hat dich gestört?“ and About. Like every switch it counts
as off until `/api/v1/funktionen` answers; on a cold start the route waits for that answer (`startGuard`, at most 3 s) while it
loads the page's code, so the old page does not flash up, and it checks the session alongside; inside the simple page the top (Wegweiser, „Deins“, the line, the goal) waits for the own data and the Besuch answer (at most
`START_WARTEZEIT_MS`), so nothing moves under the finger. With the goal on „Seit deinem letzten
Besuch“ no button is filled; the search button stays an
outline then. The goal registers on the Bühne as
`start-ziel` (rank `eigenes` for „Deins“ with news; „Deins“ with only a
waiting Einwurf, the goals of a Richtung and the line do not register, so they never hold back invitations); if another voice has the
word the button stays filled and only the ring goes.

Below the conversations, on phone and desktop, with and without an account, stands the Raster
(`app-start-raster`, `start-raster/`; decision of the maintainer 15.12.2026, „S2: gemischt“): at most
three tiles in one row (phone: the first two, one column; since 17.12.2026 with the Themen-Reihe above,
before nine and six), and then two text links, to the search
and to `/anregungen`. It is finite, no loading on scroll. Place 3 is an Anregung (a Post with a
Kniff); the later places for a second Anregung and „Zum Üben“ (8 and 6) lie beyond the three tiles, so
Üben lives in the Wegweiser now; all others are answers; never more of the former than answers, and
answers fill what is missing. The answers come from the same `GET /content/recent` (so it asks for
its maximum, 20, with `gemischt=true`: out of the 200 newest the newest answer of each Thema first,
then the second newest, one per Aussage; an import brings its Aussagen ordered by Thema, so the 20
newest alone often hold only a few Themen; Aussagen without a Thema count as one group, Posts and
images only fill up): with an Aussage and a text, by Güte, then date, one per Aussage, Themen taking
turns, those of the conversations counted, nothing that already stands above. No Güte means „neu“
and sorts like the middle of the scale. Fewer than three tiles: no Raster. When the number does not
divide by three, the last two or four
tiles stand two per row, so every row is full. „Zum Ausprobieren“ is its projected content and shows
only with fewer than two answers in it (`ANTWORTEN_GENUG`), i.e. when there is no Raster. The Raster builds after everything above stands, asks for the Anregungen only then
(`GET /anregungen?limit=6`), waits at most `START_WARTEZEIT_MS` and keeps its first state; an error or
the switch off only means no Anregungen. Recent content too late for the conversations still fills
the Raster. Accepted: the conversation hidden on the phone is not
repeated in the Raster there either. The selection is without Angular in `start-raster/raster.ts`.
An answer tile turns over like a playing card into the Karte of its Beitragsseite (wish of the
maintainer 15.12.2026): the same View Transition as from a Treffer (`netz/uebergang.ts`), with the
class `vt-drehen`, 700 ms there (the maintainer chose the slower one), 550 ms back, rules in
`styles.css`. The Karte is built from what the tile knows, so a slow page never turns to nothing;
Aussage, Merkmale and Netz fade in afterwards. Below the Karte, turning or gliding from a
Treffer, lies only the new page from the first frame; the old one is gone at once (16.12.2026). A tap in the second half ends it; only „Kopieren“
also gets that tap, where the turning picture shows it. On the direct way back the start page stands
as it was left (`RasterMerker`, memory only, for ten minutes; back means the browser or the arrow in
the header; a link to `/search` loads it afresh), the tile turns back, focus and scroll position
return. Without View Transitions or with reduced motion the page changes plainly, focus and scroll
position still return. Anregungen and „Zum Üben“ do not turn.

#### One voice per screen (Bühne)

Above the start-page rule sits a second, app-wide one (Einführung A+, decision of the maintainer
12.12.2026): `BuehneService` (`shared/buehne/`, rule without Angular in `buehne-regel.ts`) gives
exactly one voice the word per screen. Voices register with a rank and read whether they are
visible: 1 `tun` (running Rundgang, Probier-Band), 2 `rueckmeldung` (Kopiert-Kasten, Setzling of
the Punkteflug, thanks and milestone snackbars, moment after a Rundgang), 3 `eigenes` („Seit
deinem letzten Besuch“), 4 `station` (Rundgang band incl. Willkommen, card 4, the pages `/willkommen` and `/einladung` as `willkommen` and `einladung`), 5 `einladung` (app install band; the
Rangliste card is gone since 13.12.2026). The first Kopiert-Kasten of a visit shows the Kick once
(the Keim of the celebration moment, no text, kept in memory only; copying without the box does
not use it up, `KopiertErfolgStelle`, 14.12.2026).
The Neu-Punkt at „Beitragen“ (with its tooltip) and the marks in the navigation (the counter at
„Fundstücke“, the dots at „Meine“ and „Fortschritt“) are quiet (`leise`): they do not register
and show only while no other voice speaks and never on the Kernweg (results, Beitrag, Varianten,
`aufKernweg` in `buehne-regel.ts`), where the answer to copy has the word (14.12.2026); the
accessible name of the navigation entry still names the news. So they never hold back cards or
invitations.
Community content (cards 2a, 5, 6a, 6b) does not register. Ties go to whoever came first.
Feedback is one-shot (`einmalig`): if another voice speaks, it is dropped instead of queued.
Confirmations that must stand (e.g. „Einwurf verknüpft“) register as fixed feedback while open.
After a vote the Kopiert-Kasten keeps its „Gepostet?“ question but steps back to `station`, so
the vote's feedback gets the word. Fixed voices (`fest`: Probier-Band, Kopiert-Kasten, the block with own news) always show but
silence lower ranks; voices in the page flow (`imInhalt`) stay during feedback so nothing
jumps under the finger. Overlays that sit at the bottom ask `BuehneService.lage()` and move to
the top when they would cover a visible „Kopieren“ button. `startVorrang` still decides between
cards 2a, 3 and 4; the winner then registers with the Bühne. No Rundgang starts by itself any
more; the Willkommen counts as answered after the first own search or copy (same browser entry
as „Ausblenden“), and it shows on the start page only: arriving on an answer (shared link to a
Beitrag or Varianten, direct link to results) shows no Willkommen, the answer to copy has the word
(pacing of the first visit, 14.12.2026: find, copy, then the account invitation in the
Kopiert-Kasten). Nothing is stored.

### BFF (Backend-for-Frontend)
- **Technology**: .NET 9.0, YARP reverse proxy
- **Purpose**:
  - Authentication handling (Keycloak or Direktanmeldung)
  - API gateway/proxy to semantic search service
  - User context injection via headers
- **Configuration**:
  - `USE_KEYCLOAK` - Enable/disable Keycloak SSO
  - `BACKEND_URL` - Semantic search service URL
  - `FRONTEND_URL` - Frontend URL for redirects

### Semantic Search Service
- **Technology**: Python FastAPI, Qdrant vector database, E5 multilingual embeddings
- **Databases**:
  - Qdrant for vector embeddings and content storage
  - PostgreSQL for application metadata (usage tracking)
- **Features**:
  - Unified content storage with type filtering
  - Semantic similarity search using 768-dimensional E5 embeddings, stored as the named vector
    `e5_base` and queried with `query_points`, so that further models can sit next to it (#395)
  - "Alles zum Thema" (#754): a search input of one to three words that matches a Stichwort or the
    name of a Thema (`domain/themen.json`, normalised in `domain/themen_abgleich.py`, no model)
    adds `passende_themen` to the search response, at most two, each with the most used Aussagen
    of the Thema (`services/themen_aussagen_service.py`); the result page shows them below the best
    answer, or on top when no answer fits (decision of the maintainer 15.12.2026); `GET /api/v1/search/thema/{schluessel}`
    lists all of them, open to visitors like the search. The Themenseite also requests
    `GET /api/v1/search/thema/{schluessel}/ueberblick` (`services/themenseite_service.py`): the
    numbers of the Gartenansicht (`null` if it fails) and at most three Kommentare, picked by Güte among
    the 100 most used of the Thema, without authors the person has blocked. Only the IDs are cached (120 s); each request loads the cards fresh. The wording
    of unanswered Aussagen comes from `GET /api/v1/statement/unbeantwortet?thema=…&vorschau=true`, for
    logged-in people only; its order is cached the same way, visibility is checked on each request.
    The matching runs after the hits and does not
    change them or their order; the search text is matched in memory only, neither stored nor
    logged.
  - Asynchronous data seeding
  - RESTful API with OpenAPI docs
- **Architecture**:
  - Repository pattern for data access
  - Service layer for business logic
  - Dependency injection for testability

### PostgreSQL
- **Purpose**: Application data — votes, usage tracking, search tracking, moderation reports,
  Sperren with Sperrgrund and Widerspruch (`sperren`), and per person the usage last shown in the Rückmeldung (`gesehene_nutzung`); for the entdoppelte Nutzung the check values of the current day (`nutzung_heute`, HMAC only), the pair check values of the last seven days (`muster_pruefwerte`, HMAC only) and the Muster-Hinweise for admins (`muster_hinweise`, #352); for „Ja, gepostet“ after copying the check values of the current calendar week (`gepostet_pruefwerte`, HMAC only) and one number per past week (`gepostet_wochen`, #643, switch `SEMANTIC_SEARCH_GEPOSTET_AKTIV`, default off); for „Ja, gepostet“ without an account only the number of clicks per week (`gepostet_ohne_konto_wochen`, #799, no check value, no address, no Beitrag; switch `SEMANTIC_SEARCH_GEPOSTET_OHNE_KONTO_AKTIV`, default off, works only with `gepostet`), reported via the neutral path `POST /api/v1/ereignis` with the kind only in the body (`{"art": "gepostet_ohne_konto"}`), throttled in memory per second for all callers together (`SEMANTIC_SEARCH_EREIGNIS_JE_SEKUNDE`, default 10), without an access log line in the frontend nginx (`nginx.protokoll.conf`, like the search), shown next to the Nordstern and the Saison but never added to people or to the threshold; for the Teams the Mitgliedschaften without any reference to the invitation (`team_mitgliedschaften`), the counter per team and Saison (`team_nummern`), the answer on showing teams at the name (`team_oeffentlich`) and admin settings such as the current Saison (`einstellungen`), switch `SEMANTIC_SEARCH_TEAMS_AKTIV`, default off; per person the saved Beiträge with the time of saving (`merkliste`, #758, Schalter `merkliste`, default off).
  Content and its vector embeddings live in Qdrant, not in PostgreSQL.
- **Image**: `postgres:16-alpine` (service `postgres-app`, container `gutgesagt-app-postgres`)
- **Access**:
  - Local/Docker: localhost:5433 (container port 5432)
  - Test/Prod: Internal Docker network

> The schema is defined by the SQLAlchemy models
> (`app/infrastructure/database/models.py`); the semantic service creates missing tables
> with `create_all` on start. `mvp/backend/postgres-app/init.sql` additionally creates
> `usage_tracking` and `usage_events` on an empty volume and must match the models
> exactly (checked by `tests/integration/test_migrationen.py`). It is baked into the
> `gutgesagt-postgres-app` image used by test and production, and bind-mounted by the
> local compose files. Existing databases get schema changes from
> `mvp/backend/postgres-app/migrations/`: the semantic service applies them on start,
> after `create_all`, and records each in the table `migrationsprotokoll`
> (`app/infrastructure/database/migrationen.py`).

## Nginx Configuration

Both frontend configurations (`nginx.conf`, `nginx.docker.conf`) share
`nginx.protokoll.conf`: the access log carries the path without query string and no
referrer, and no line for searches or the results page (#275, see
`docs/LOESCHKONZEPT.md`). It also switches on gzip for JS, CSS, JSON, SVG, the manifest and the
TTF fonts.

Link previews (#360): for `/beitrag/<id>`, `/aussage/<id>` and `/result` both configurations serve
`index.html` with SSI. An internal subrequest goes straight to
`gutgesagt-semantic-search:8000/api/v1/linkvorschau/...` on the Docker network (resolved at
request time via Docker's DNS; 1 s each for lookup, connect and read), and the returned
`og:title`, `og:description` and `og:url` replace the block `linkvorschau_allgemein` in
`index.html`. On 204 (gesperrt, gelöscht, unknown), any status other than 200, an error or a
timeout the general block stays. The search text travels only in the header `X-Suchtext`, not
in a URL, and subrequests are not logged. The BFF blocks `/api/v1/linkvorschau` at the edge
(`EndpointPolicy.Blocked`). An Aussage only gets its own preview (its text in quotation marks)
when it is curated and visible and the switch `detail_netz` is on, like its page. Every other
path gets `index.html` unchanged.

### Local Development
- **No nginx** - Direct access to services

### Docker Development
- **Frontend Container nginx** (`nginx.docker.conf`):
  - Serves Angular static files
  - Proxies `/api/*`, `/login`, `/logout` to BFF container
  - Single entry point on port 80

### Test Environment
- **Frontend Container nginx**: Serves static files
- **External nginx**: Routes traffic to containers

### Production Environment
- **Frontend Container nginx**: Serves static files
- **External nginx** (part of the operated infrastructure):
  - TLS termination
  - Routes gutgesagt.netzbegruenung.de → frontend container
  - Routes bff.gutgesagt.netzbegruenung.de → BFF container
  - Keycloak integration

## Authentication Flow

### Direktanmeldung (development only)
Login with e-mail address and password from a users file. It does not depend on the
environment: it is on whenever `ENABLE_MANAGED_AUTH` is true (the default) and the BFF finds a
non-empty users file. Local and Docker development log in this way. Since the realm move on
20 November 2026 it is off in test and production: the former Beta-Zugänge moved into the
Keycloak realm (#488, `docs/KEYCLOAK_REALM.md`, „Beta-Zugänge umziehen“).

1. User enters e-mail address and password in frontend ("Direktanmeldung")
2. Frontend POSTs to BFF `/api/auth/login/managed`
3. BFF validates against `managed-users.json` (bcrypt hashes; example users in
   `mvp/config/managed-users.example.json`, e.g. `test.user@example.com`/`Liebe>Hass!`)
4. BFF sets session cookie
5. BFF returns user info

`managed-users.json` is gitignored. `mvp/run-local.sh` creates it from the example file for
the Docker dev stack; for the local mode copy it by hand (`docs/DEV-SETUP.md`). Without the
file the Direktanmeldung is off.

The old dummy login (`POST /login`, user id `test-user-id-1`) is gone since #488;
`DUMMY_AUTH_USERNAME`/`DUMMY_AUTH_PASSWORD` have no effect any more.

### Keycloak (Production)
1. User accesses protected resource
2. BFF redirects to Keycloak login
3. User authenticates with Keycloak
4. Keycloak redirects back with token
5. BFF validates token and creates session
6. BFF injects user context in API calls

On every request with the session cookie the BFF also checks that its issuer is the configured
realm (`Keycloak:Authority`) and ends sessions from another realm, e.g. after a realm switch
(`BFF/Services/KontoPruefung.cs`, `AnmeldeAussteller.cs`).

### Session checks answer visitors with 200, not 401
`GET /api/check-session` and `GET /api/user-info` always answer 200; whether someone is logged
in is the field `isAuthenticated` (`false` for visitors, also right after the BFF ended a
session). The frontend asks on every page view (`AppComponent`, the guards) and reads only the
field (`src/app/auth/sitzung.ts`); steps within one page family do not count as a new view (the
result page per search, the Netz between Aussage and Beitrag: the guard sits on the shell route).
`/result` does not wait for the answer (`sitzungNebenher`): what needs an account appears once it is there. Reason: test and production sit behind the verdigado IPv4
gateway, whose fail2ban bans an IP for 10 minutes after 20 responses 401 in 5 minutes
(`haproxy-auth-flood`; 50 × 404 for `haproxy-probing`). In a hall WLAN hundreds of visitors
share one IP (BDK), so a 401 for every visitor would lock out the whole hall. Real 401s stay
where a login is needed and missing: the auth gate in front of the proxy (`EndpointPolicy`).

### Automatically requested endpoints never answer 401 or 404 in the normal case
Rule for every endpoint the frontend calls without a user action (page load, start page, cards,
self-reloading lists): in the normal case it answers 200, never 401 or 404 (the codes the
fail2ban counts), also while its Schalter is off or there is nothing yet. The empty case is a clear field
in the 200 answer, e.g. `{"balken": null, "aktiv": false}`, `{"proben": [], "aktiv": false}`,
`{"teams": [], "teams_aktiv": false}` or `{"angeboten": false}`. Reason: the gateway fail2ban
above (`haproxy-probing`: 50 × 404 in 5 minutes, `haproxy-auth-flood`: 20 × 401) counts per IP,
and a hall WLAN is one IP; one 404 per page view of hundreds of phones locks out the hall within
minutes. Real 404s stay for unknown resources by id (a Beitrag, a Saison) and for actions
(`PUT`/`POST`) on a building block that is off; real 401 where a page needs a login. Exception:
a withdrawal (no, `aus`, a lower Spielgefühl level) is always accepted, also while its switch is
off (Art. 7 Abs. 3 DSGVO: as easy as giving consent, at any time); only a yes is refused then,
with 409 rather than 404 (points consent, badge visibility, Rangliste, Spielgefühl, Team
öffentlich). A 403
for missing consent is not counted, but stays the exception (only `gepostet`, and only while
it is on).

The frontend asks building blocks behind a public Schalter only when the Schalter is not
surely off, which saves the request: either through `FunktionenService.stand$()` (one shared
`GET /api/v1/funktionen`, cached 5 minutes, per person when signed in (stages, „Schalter nach dem
Umbau“); unknown after an error or timeout, then the card
asks its endpoint and relies on the 200; Saisonbalken, Gartenansicht) or through
`FunktionenService.an()`, which treats unknown as off (Konter-Probe, Nächster Schritt). Where a
page treats "off" as a safe signal (#812, Einwilligung im Moment des Gewinns), only the
endpoint's own `aktiv: false` counts, not a cached `/api/v1/funktionen`; an error or timeout
stays "unknown". A 404 from an older backend is still read as off. Cards whose Schalter is
reported off reload every 5 minutes instead of every 30 seconds (`AUS_NACHLADEN_MS`).

| Endpoint | Asked by | Empty or off |
|----------|----------|--------------|
| `GET /api/v1/saisons/aktuell` | Fortschritt, every 5 min | `balken: null`, `aktiv: false` |
| `GET /api/v1/metrics/getMetrics` | start page (Bestandszahl in the door „Antwort finden“), every 5 min | always 200 with counts; 0 on a failed count (the last number stays); `zuwachs` always (basic function, no switch), `null` only when the growth query fails |
| `GET /api/v1/konter-probe` | start page (door „Üben“, every 5 min), page Konter-Probe | `proben: []`, `aktiv: false` |
| `GET /api/v1/haeppchen/woche` | start page (door „Üben“, every 5 min), page Kontern-Häppchen, `/einladung` once after a new join, only while `haeppchen` is not surely off; only released Häppchen (#933) | `haeppchen: []`, `aktiv: false`, `woche: null` |
| `POST /api/v1/haeppchen/geuebt` | page Kontern-Häppchen, signed in with Art. 9 consent, once per finished Häppchen (#931; `haeppchen_punkte`, basic function since 19.12.2026): week, art and whether the first tip was best; 15 or 5 points once per week and art | `aktiv: false` |
| `GET /api/v1/haeppchen/serie` | start page (door „Üben“, every 5 min), only signed in and while `wochen_serie` is not surely off: the own Wochen-Serie computed from the `haeppchen_geuebt` rows (`domain/wochen_serie.py`), nothing stored | `aktiv: false`; signed in but Spielgefühl below „Nur für mich“, without Art. 9 consent, Startkonto or a read error `sichtbar: false`; not in the BFF's anonymous list, so a call without sign-in gets 401 from the BFF, which is why the app asks only when signed in |
| `GET /api/v1/haeppchen/regeln` | tab „Spickzettel“ in „Meine Antworten“, once per opening, only while `haeppchen` is not surely off: rule, best answer and Masche of all released Häppchen up to this week, the same for everyone; the browser does not send which rules its Spickzettel holds (ADR 0007) | `aktiv: false`, `regeln: []`; not in the BFF's anonymous list, the tab exists only signed in |
| `POST /api/v1/haeppchen/gezaehlt` | page Kontern-Häppchen, once per device, week and art when a Häppchen is finished (#935): +1 for week and art, no identifier, no tip | `gezaehlt: false` |
| `GET /api/v1/nachbarn/aussage/{id}?tiefe=2` | Aussageseite `/aussage/:id`, only while `detail_netz` is not surely off; also once on the simple start page when its closing Netz comes within 400 px of view (Aussage der Woche if a loaded Beitrag answers it, else the Aussage of the first Gespräch; silent, so the Aussageseite takes it; no answer, an error or `aktiv: false` drops the section); also once per Netz node the pointer or focus rests on for 200 ms (preload, silent, taken by the page at most once within 15 s); `tiefe=2` adds `weiter` per neighbour (at most 3 each, 24 in total, „ähnlich“ only from cache); every edge carries `naehe` (0..1, GLOSSARY „Nähe“) and the answer lists up to 12 strong `paare` between neighbours: one Qdrant retrieve of the shown vectors plus one theme query, computed in `domain/netz_naehe.py`, nothing stored (measured 09.12.2026 on the dev stack: 13–22 nodes, about 8–11 ms extra, nearly all of it the retrieve); a failure leaves `naehe: null` and `paare: []`; 404 for an Aussage that is not curated | `aktiv: false` (page says "nicht verfügbar") |
| `GET /api/v1/nachbarn/beitrag/{id}?tiefe=2` | Beitragsseite, only while `detail_netz` is not surely off; preload as for Aussagen; `naehe` and `paare` as for Aussagen; `sternbild` (the constellation of its Aussage, only when it answers exactly one; with 2–3 Aussagen the Beitrag is the centre of its own net, with depth and Nähe); 404 for a hidden Beitrag | `nachbarn: []`, `aktiv: false` |
| `GET /api/v1/search/garten` | page Gartenansicht, every 30 s | `beete: []`, `aktiv: false` |
| `GET /api/v1/usage/users/me/naechster-schritt` | start page (signed in) | `vorschlaege: []`, `aktiv: false` |
| `GET /api/v1/statement/themen/sortierrunde` | page Themen-Runde (`/sortieren`, signed in), on load and on "Noch eine Runde?"; also page Fund (`/mitschreiben/fund`), once per visit, only while `sortierrunde` is not surely off: decides whether the line „3 Aussagen einordnen“ shows | `aussagen: []`, `aktiv: false`, nothing asked |
| `GET /api/v1/usage/users/me/einwilligungs-moment` | Meine Antworten | `aktiv: false` |
| `GET /api/v1/teams/meine` | Fortschritt (once, silent, decides the Teams tab), tab Teams („Meine Teams“, every 30 s) | `teams: []`, `teams_aktiv: false` |
| `GET /api/v1/teams/meine/{id}/teamlink` | Meine Teams, only on a click on "Leute einladen" (not polled) | `code: null`, `plaetze: null`; 404 only for a membership that is not the caller's |
| `GET /api/v1/rangliste` | Fortschritt, tab „Rangliste“, every 30 s | `aktiv: false`, nothing asked |
| `GET /api/v1/funktionen/muster_stimmen/seit` | privacy policy page, only while `muster_stimmen` is reported on | `seit: null` (also on a read error); 404 only for names other than `muster_stimmen` |
| `GET /api/v1/usage/users/me/punkte`, `/meilensteine`, `/abzeichen-sichtbarkeit`, `/punkte-einwilligung` | Fortschritt, Meine Antworten (Deckel), Einwilligungen | `aktiv: false` |
| `GET /api/v1/usage/users/me/gepostet` | after a copy, once per signed-in person until reload | `angeboten: false`; consent checked (403) only while on |
| `GET /api/v1/content/recent` | start page, „Frisch aus der Community“ (everyone, every 5 min and after own actions; all four types, references loaded only for the entries shown) | `results: []`, the section shows its start; a failing type (post, image) is left out, not the whole list |
| `GET /api/v1/content/recent/fangkorb` | start page, „Fangkorb diese Woche“ (everyone, every 5 min and after own actions) | `gefangen.art: "keine"`, no box; only rough numbers, under the public prefix `/api/v1/content/recent` |
| `GET /api/v1/content/recent/fangkorb/saetze` | start page, Satz-Feed inside „Fangkorb diese Woche“ (everyone, every 5 min and after own actions, only while `satz_feed` is not surely off) | `aktiv: false`, `saetze: []` without touching the database |
| `POST /api/v1/voting/votes/batch` | cards whose list sends no `user_vote` (Frisch aus der Community, Oft genutzt, Varianten, Konter-Probe), one request per list, signed in only | `{}`; also without a session (BFF lets the path through anonymously) |
| `POST /api/v1/ankunft` | app start with `?k=<word>`, once per page load, only while `k_ankuenfte` is not surely off | `gezaehlt: false` (switch off or word not on the allow list); 429 above the throttle |
| `POST /api/v1/erster-weg` | first of: a Wegweiser pearl, a search, a copy or share, „Ja, gepostet“, once per page load with `?k=<word>`, only while `k_erster_weg` is reported on (built in since 23.12.2026, emergency off) | `gezaehlt: false` (emergency off, word not on the allow list or unknown step); 429 above the throttle |

## Deployment Configurations

### Docker Compose Files
- **docker-compose.dev.yml**: Full stack for local Docker development
- **docker-compose.local-dbs.yml**: Qdrant + PostgreSQL only, for local component-based development
- **docker-compose.prd.yml**: Placeholder; the production compose file is managed outside this repository

Container names are the same in dev, test and production: `gutgesagt-app-postgres`,
`gutgesagt-semantic-search`, `gutgesagt-qdrant`.

### Container Registry
- Test/Prod images: `git.verdigado.com/netzbegruenung-images/*`
- Local: Built from source

## Data Flow

1. **User Request** → Frontend (Angular/nginx)
2. **API Call** → BFF (authentication & routing)
3. **Business Logic** → Semantic Search Service
4. **Data Storage** → Qdrant (content + vectors) and PostgreSQL (application data)
5. **Response** → Back through the chain

## Environment Variables

### Frontend
- `PRODUCTION` - Production mode flag
- `API_BASE_URL` - BFF endpoint (empty for proxy mode)
- `USE_KEYCLOAK` - Authentication mode
- `KEYCLOAK_AUTHORITY` - Optional, the same value as `Keycloak__Authority` in the BFF
  (`https://<keycloak>/realms/<realm>`). `replace-env.sh` writes it into `index.html`; the
  account menu and the Datenschutz-Einstellungen then link „Konto verwalten“ to
  `<authority>/account` (Keycloak Account Console: password, devices, and the mail address with
  confirmation once the realm enables „Update Email“, `docs/KEYCLOAK_REALM.md`). Empty or not a plain https URL: no link. Not for the Direktanmeldung.
- `KONTO_VERWALTEN` - Optional, `false` hides that link although `KEYCLOAK_AUTHORITY` is set
  (default: shown).

### BFF
- `ASPNETCORE_ENVIRONMENT` - Development/Production
- `USE_KEYCLOAK` - true/false
- `BACKEND_URL` - Semantic search service URL
- `FRONTEND_URL` - Origin the SPA is served from. Drives the OIDC redirect *and* the CORS
  allowlist, so each environment trusts only its own frontend. **Required** outside
  `Development`; startup fails if it is missing.
- `CORS_ALLOWED_ORIGINS` - Optional, comma-separated extra CORS origins for cases where more
  than one hostname serves the SPA. Unset in all current environments.
  Both lists also decide which pages may send requests that change something: the BFF forwards
  anything but GET, HEAD and OPTIONS only when its `Origin` is in the list or has the request's
  own hostname, and answers 403 otherwise (`EigeneHerkunft`; a request without `Origin` passes
  unless the browser marks it `Sec-Fetch-Site: cross-site`). A second hostname that serves the
  SPA must therefore be listed here, or its users can read but not write.
- `ADMIN_USER_IDS` - Optional, comma-separated user ids that get admin rights in addition to
  anyone carrying an admin claim (`AdminPolicy`). Values are compared to the same string the
  BFF forwards as `X-User`, i.e. the Keycloak `sub` claim or the `userId` field from
  `managed-users.json` - not e-mail addresses, not usernames. Comparison is ordinal and
  case-sensitive, matching how the Python service compares `SEMANTIC_SEARCH_ADMIN_USERS`;
  set both to the same value so one entry means one person on both sides. Unset means no
  extra admins and is not an error - the claim alone decides, as before. Whitespace around
  entries is trimmed.

  The id to enter is the `userId` field of `GET /api/user-info`, read while that person is
  logged in: it is exactly the string this check compares, whereas reading a `sub` claim by
  hand is a detour - .NET's inbound claim mapping renames `sub` to `nameidentifier` before
  the application sees it. The list is parsed once at startup, so changing it only takes
  effect after the BFF container is restarted. Never put an id from
  `managed-users.example.json` on the list: their passwords are documented in this
  repository.

  It exists because the claim route needs a Keycloak protocol mapper: `OnTokenValidated`
  copies token claims unchanged, so a flat `isAdmin`/`role` claim has to come from the realm
  configuration, which lives outside this repository.

- `REDAKTION_USER_IDS` - Optional, comma-separated user ids with the role Redaktion
  (`GLOSSARY.md`), format like `ADMIN_USER_IDS`. The other way is the claim `role` =
  `redaktion` (Keycloak protocol mapper). The BFF sends `X-Is-Redaktion` (`RedaktionPolicy`);
  admins may do what the Redaktion does.

- `STARTKONTEN` - Optional, comma-separated user ids of Startkonten (`GLOSSARY.md`), compared
  like `ADMIN_USER_IDS`. Only for these function accounts the BFF also sends the unshortened
  name in `X-User-Full-Name` ("Redaktion Gut gesagt" instead of "Redaktion G."); the full name
  of a person never leaves the BFF. Set it to the same value as `SEMANTIC_SEARCH_STARTKONTEN`,
  which the search service checks as well. Unset: every name stays shortened.

### Semantic Search

All settings use the `SEMANTIC_SEARCH_` prefix (see `app/core/config.py`):

- `SEMANTIC_SEARCH_QDRANT_URL` - Qdrant endpoint
- `SEMANTIC_SEARCH_QDRANT_COLLECTION` - Qdrant collection name
- `SEMANTIC_SEARCH_APP_DATABASE_URL` - PostgreSQL connection string
- `SEMANTIC_SEARCH_DATA_PATH` - Seed data path
- `SEMANTIC_SEARCH_METADATA_PATH` - Persistent metadata storage path
- `SEMANTIC_SEARCH_LOG_LEVEL` - DEBUG/INFO
- `SEMANTIC_SEARCH_TAGESDECKEL_BEITRAEGE` - Tagesdeckel (GLOSSARY.md): Beiträge, Aussagen and
  Einwürfe a person may create per UTC day (default 20; admins and Startkonten exempt). Above it
  the creating routes answer 429 with `"error": "TAGESDECKEL"` (`middleware/tagesdeckel.py`).
- `SEMANTIC_SEARCH_OFT_GENUTZT_MINDEST_NUTZUNGEN` (default 2, at least 2) and
  `SEMANTIC_SEARCH_OFT_GENUTZT_MINDEST_BEITRAEGE` (default 2, 1 to 5) - „Diese Woche oft genutzt“
  (GLOSSARY.md „Oft genutzt“): a Beitrag counts from that many entdoppelte Nutzungen in seven days,
  and the section appears from that many such Beiträge (`services/oft_genutzt_service.py`). The
  defaults suit the start phase with few active people; raise them once usage grows. Entdoppelt
  means per person and day, so one person alone can make the section appear by copying the needed
  Beiträge on two days; the section never shows who copied what.
- `SEMANTIC_SEARCH_ANLEGE_RATE_LIMIT_JE_MINUTE` / `_JE_STUNDE` - rate limit per person on the
  creating routes (`middleware/rate_limit.py`, default 10 / 100). Startkonten are exempt (import
  of the Startbestand), admins are not. Above it: 429 `"error": "TOO_MANY_REQUESTS"`.
- `SEMANTIC_SEARCH_<LIMIT>_RATE_LIMIT_ANFRAGEN` - requests per window of the rate limits without
  login, counted per Anschluss (`utils/rate_limiter.py`). In a venue WLAN all visitors share one
  address, so operations raise them there. `<LIMIT>` and default: `AEHNLICHE_AUSSAGEN` 60 and
  `SUCHAUSSAGE` 60 and `SUCHE_RUECKMELDUNG` 60 (10 min), `FEEDBACK` 5, `MELDUNG` 5, `EINLADUNG` 30, `EINLADUNG_PRUEFEN` 60
  (15 min each). The windows are fixed: the privacy policy names the periods that follow from them.
  `SEMANTIC_SEARCH_TEAM_BEITRETEN_RATE_LIMIT_ANFRAGEN` (default 20 in 15 min) limits
  `POST /api/v1/einladungen/beitreten` per logged-in person instead of per Anschluss, so joins in a
  venue WLAN do not use up the budget for redeeming without an account.
- `SEMANTIC_SEARCH_DIESELBE_AUSSAGE_NLI` - NLI-Stufe (#387): `aus`, `schatten` (for the
  same-Aussage check the similarity threshold decides and the NLI model only counts along) or
  `an` (default since #575, as on test and production: the NLI model decides whether a new text
  is the same Aussage). In `schatten` and `an` the model also drops contradicting Aussagen from
  the "Antwort auf" suggestions; ~1.2 GB extra RAM, threads as `SEMANTIC_SEARCH_EMBEDDING_THREADS`. Thresholds `SEMANTIC_SEARCH_NLI_*` and
  `SEMANTIC_SEARCH_AUSSAGE_VORSCHLAG_*`, measured in `tests/regression/MESSSET.md`.
- `SEMANTIC_SEARCH_NLI_BESTAETIGER` - Bestätiger, a second NLI model for the same-Aussage check
  (`true`/`false`, default `false`; no effect with the NLI-Stufe `aus`). It only judges
  candidates the first model barely misses without contradicting, and the first model keeps a
  veto (`SEMANTIC_SEARCH_NLI_BESTAETIGER_VETO_AB`, default 0.1). Up to ~2.2 GB extra RAM.
  Both models together wait at most the same 3 s for their locks as the first model alone;
  each computes with `SEMANTIC_SEARCH_EMBEDDING_THREADS`, so two searches can use both models
  at once. The Bestätiger is preloaded after the first model, not in parallel.
  Measured in `tests/regression/MESSSET.md` and `SUCHTESTSET.md` (Zerfaserung).
- `SEMANTIC_SEARCH_SUCHE_POLARITAET_NLI` - polarity penalty of the search (#574): `aus` (word
  lists in `utils/negation_detector.py`), `schatten` (default: word lists decide, the NLI model
  judges in the background, only counters in the log) or `an` (the first NLI model decides: an
  Aussage that contradicts the query in both directions with at least
  `SEMANTIC_SEARCH_SUCHE_POLARITAET_WIDERSPRUCH_AB`, default 0.9, is penalised and its answers
  do not come back via the direct path). Questions, keyword queries (under three words) and an
  unavailable or busy model (2 s) fall back to the word lists. Same model object as the
  NLI-Stufe, so no extra RAM while the NLI-Stufe is not `aus` (otherwise this switch loads the
  model itself); measured in `tests/regression/SUCHTESTSET.md`.
- `SEMANTIC_SEARCH_SUCHE_BEZUG_AB` - for a query of three words or more, an Aussage below this
  embedding similarity (default 0.87) is no hit (`services/search/bezug.py`); its answers come
  via the direct path only with their own raw similarity of at least
  `SEMANTIC_SEARCH_SUCHE_BEZUG_DIREKT_AB` (0.86). For a statement query (no
  question) `SEMANTIC_SEARCH_SUCHE_BEZUG_NLI` (default `true`) also asks the first NLI model
  about Aussagen up to `SEMANTIC_SEARCH_SUCHE_BEZUG_SICHER_AB` (0.92): they count only with
  entailment of at least `SEMANTIC_SEARCH_SUCHE_BEZUG_FOLGERUNG_AB` (0.2) in one direction; the
  search waits for it (2 s at most, then they count). Measured in
  `tests/regression/SUCHTESTSET.md`, section Bezug.
- `SEMANTIC_SEARCH_SUCHE_INHALTSTOR` - for a query of three words or more (default `true`),
  a hit in the uncertain band counts only if query and hit share a content word: a lemma of
  the query's nouns or proper nouns in the Aussage, the contribution's title or text, or on
  the direct path the Aussagen it answers (`antwort_ids`) (`services/search/inhaltstor.py`).
  Band: Aussage similarity from `…_INHALTSTOR_AB` (0.82) to below `…_INHALTSTOR_AUSSAGE_BIS`
  (0.92), direct raw score above 0.82 to below `…_INHALTSTOR_DIREKT_BIS` (0.90). spaCy model
  of Gegenlesen; open without nouns or before the model is loaded. Measured in
  `tests/regression/SUCHTESTSET.md`, section Inhaltstor.
- `SEMANTIC_SEARCH_SUCHE_NAECHSTBESTE_DIREKT_AB` - Nächstbeste (default 0.84): if no hit came
  via an Aussage and no direct hit reaches this raw score, the search response carries
  `naechstbeste: true`, the results page shows the hits as the closest ones without a
  "Beste Antwort", and the search counts as Suche ohne Treffer. Measured in
  `tests/regression/SUCHTESTSET.md`, section Nächstbeste.
- **Switch variables (`SEMANTIC_SEARCH_<NAME>_AKTIV`) below:** since the switch-over of 27.11.2026
  only the 4 packages, the 8 single switches and the 4 emergency-off variables exist (see
  "Schalter nach dem Umbau"). Entries below for other names describe the state before and have no
  effect any more; for a former partial switch read its package.
- `SEMANTIC_SEARCH_HERKUNFT_PRUEFEN_AKTIV` - upper bound of the Schalter `herkunft_pruefen`
  (#759, default `true`: no personal data); takes effect only when an admin switches it on.
  Then the service fetches the links of all visible Herkünfte once a night between 02:00 and
  06:00 UTC (`services/herkunft_pruefen.py`, one request per second at most, HEAD then GET,
  headers only, ports 80, 443, 8080 and 8443 only)
  and lists dead or moved ones for admins (table `herkunft_pruefung`). Outbound HTTP(S) from the
  semantic service to arbitrary hosts; only http/https, every resolved address must be global,
  also after redirects, IPv4 embedded in IPv6 included (`utils/sicherer_abruf.py`). No proxy
  from the environment is used. Switched off, the hourly task empties the table once.
- `SEMANTIC_SEARCH_SATZ_FEED_AKTIV` - **ignored since the Schalter-Diät (14.12.2026), basic function;** formerly upper bound of the Schalter `satz_feed` (default `false`
  until the legal review of the diff, Jura file 08.12.2026). On, the Destillieren view shows under
  one's own Satz the button „Ja, ohne Namen auf die Startseite“ with the declaration text above it
  (`PUT`/`DELETE /api/v1/rawinput/{id}/draft/startseite`, columns `startseite_freigabe_am` and
  `startseite_wortlaut` on `raw_input_drafts`; changing the Satz clears both), and
  `GET /api/v1/content/recent/fangkorb/saetze` returns released sentences after the waiting time
  (admin setting `satz_feed_wartezeit_stunden`, default 24) for at most seven days: Satz, Themen,
  network as a word, age in days; one per Einwurf, at most six (`domain/satz_feed.py`). Reports
  use `content_type` `feed_satz` with the id of a released Satz; a pending or reviewed report hides
  it. `GET /api/v1/moderation/feed-saetze` (admins) lists released sentences, waiting or shown;
  `PUT /api/v1/moderation/feed-satz/{id}/aus-dem-feed` (admins, body `grund`: a Sperrgrund) clears
  the release, adds a row to `startseite_sperren` (per Einwurf and person, so a rewritten Satz stays
  out; the author sees the reason with her remedies, Art. 17 DSA) and marks its reports reviewed.
  The release needs the Satz text the person saw and fails for a Satz that takes over the Einwurf's
  Hinweis (409 each). The waiting time is at least 24 hours. Withdrawing is always
  possible, also while off; withdrawing the Art. 9 consent clears all releases.
- `SEMANTIC_SEARCH_MERKLISTE_AKTIV` - **ignored since the Schalter-Diät (14.12.2026), basic function;** formerly upper bound of the Schalter `merkliste` (#758, default
  `false`; legally cleared 09.12.2026, the privacy policy shows its paragraph while it is on);
  takes effect only when an admin switches it on too. Then signed-in persons with the Art. 9
  consent save Beiträge (`/api/v1/merkliste`, table `merkliste`); withdrawing the consent
  deletes the list. Off, `GET` answers 200 with `aktiv: false` and an empty list, saving
  answers 404 (both without touching the database), removing stays open so entries from a time
  „on“ can always be taken back, and the frontend hides the button and the tab „Gemerkt“.
  `GET /api/v1/merkliste/datenschutz` (anonymous at the BFF, two booleans) tells the privacy
  policy whether entries are stored, so its paragraph would stay while off. On,
  `GET` marks each entry `sichtbar` (one Qdrant lookup for the list), so the tab does not
  request blocked or deleted Beiträge (no 404 on every opening).
- `SEMANTIC_SEARCH_START_EINFACH_AKTIV` - **ignored since the second diet (19.12.2026), basic
  function;** formerly upper bound of the Schalter `start_einfach` (default `false`): the simple start page with Wegweiser and card „Deins“ (see „Simple start page“).
- `SEMANTIC_SEARCH_UEBUNG_WUNSCH_AKTIV` - upper bound of the Schalter `uebung_wunsch` (default
  `false`). Then the empty practice page offers „Das will ich“: `GET /api/v1/uebung-wunsch/stand`
  (anonymous at the BFF, always 200, the count only from 5), `PUT /api/v1/uebung-wunsch` (signed
  in, 404 while off), `DELETE` (withdraw, also while off). Table `uebung_wuensche`: one row per
  account (identifier and day). `DELETE /api/v1/moderation/uebung-wuensche` (admins, button in the
  Schalter details) deletes all of them.
- `SEMANTIC_SEARCH_THEMEN_GEMEINSAM_AKTIV` - upper bound of the Schalter `themen_gemeinsam`
  (default `false`; GLOSSARY "Themen gemeinsam zuordnen"). Then `PUT /api/v1/statement/themen/zuordnen`
  records a vote per account (Art. 9 consent required) instead of overwriting, only when the request
  says so (`wahl`, `themen_wahl` when saving a Beitrag or Aussage; otherwise 409 or nothing happens),
  start accounts' votes are not stored; `GET .../themen/datenschutz` (anonymous at the BFF) says
  whether the privacy paragraph is still needed; admins set as
  Redaktion; `GET .../themen/stimme` returns the own choice and, only after it, others' counts;
  `DELETE .../themen/stimmen` (admins, the Kennung in the body so that it stays out of access logs) removes one account's votes. Off: as before.
  Tables `themen_stimmen` (kept 400 days) and `themen_redaktion_leer` (Aussagen an admin emptied, no
  personal data), migration `2026-12-23-themen-stimmen.sql`.
- `SEMANTIC_SEARCH_UEBUNG_EINREICHEN_AKTIV` - upper bound of the Schalter `uebung_einreichen`
  (default `false`). Then signed-in persons submit exercises (`/ueben/einreichen`,
  `GET/POST /api/v1/uebung-einreichen`, `DELETE .../{id}`; POST needs the Art. 9 consent, 404
  while off) and the role Redaktion or an admin approves them (`/redaktion`,
  `/api/v1/redaktion/uebungen`). `GET /api/v1/uebung-einreichen/stand` is anonymous. Table
  `uebung_einreichungen`. The weekly queue has no timer: when the Häppchen of the week are read,
  an art without one takes the next exercise approved before Monday; only at stage „an“. Admins
  delete published ones of past weeks on the page „Häppchen“ (maintained Häppchen of past weeks stay).
- `SEMANTIC_SEARCH_SPICKZETTEL_KONTO_AKTIV` - upper bound of the Schalter `spickzettel_konto`
  (default `false`, legally cleared, Jura 10.12.2026, checked 19.12.2026; effective only with `haeppchen`).
  Then signed-in persons with the Art. 9 consent also keep their Spickzettel in the account
  (`/api/v1/spickzettel`, table `spickzettel`: Häppchen (week, art) and day, no text; rule,
  Masche and best answer come from the released Häppchen when read). `PUT /{woche}/{art}` after a
  finished Häppchen, `POST /uebernahme` takes rules from the browser with one click (at most 100;
  „Nein“ calls nothing and keeps the browser entry), `DELETE /{woche}/{art}` („Entfernen“) stays
  open without consent and switch. Off, `GET` answers 200 with `aktiv: false`, writing 404,
  without touching the database. Rows go on withdrawal of the Art. 9 consent (same
  transaction), with the Häppchen and with the account; Spielgefühl „Aus“ changes nothing.
  `GET /api/v1/spickzettel/datenschutz` (anonymous at the BFF) works like the Merkliste's.
- `SEMANTIC_SEARCH_ANTWORTEN_HINWEIS_AKTIV` - upper bound of the Schalter `antworten_hinweis`
  (#760, default `false` until the privacy policy names it; nothing is stored); takes effect
  only when an admin switches it on too.
  Then the Besuch (`POST /api/v1/usage/users/me/besuch`; sent at most once per sign-in and app
  start, when the start page, Beitragen or „Meine Antworten“ first opens, because the server moves
  the last-seen counts with it, `RueckmeldungService`, 16.12.2026) also returns
  `antworten_auf_eigene_aussagen` (answers by others to one's own Aussagen, linked in the last
  7 days; `null` while off) and `GET /api/v1/usage/users/me/aussagen` lists one's own Aussagen
  with their answers (404 while off; only opened by a click on its tab, which shows only
  while on), `services/antworten_hinweis.py`.
- `SEMANTIC_SEARCH_SHAREPIC_AKTIV` - upper bound of the Schalter `sharepic` (#756, default `true`:
  the card draws the image in the browser and hands it to the device's share menu, nothing is
  sent or stored); takes effect only when an admin switches it on.
- `SEMANTIC_SEARCH_MELDEWEG_SICHTBAR_AKTIV` - upper bound of the Schalter `meldeweg_sichtbar`
  (default `false`): "Melden" in the meta line of every Beitrag card and "Kontakt" in the
  footer (until Rundgang 28.11. "Melden & Kontakt"), display only; details below (section "Schalter für das Spielgefühl").
- `SEMANTIC_SEARCH_DSE_KURZFASSUNG_AKTIV` - upper bound of the Schalter `dse_kurzfassung`
  (default `false`, public via `GET /api/v1/funktionen`): box "Kurz gesagt" at the top of the
  privacy policy with three sentences, each linking to its paragraph in the full text
  (`datenschutz/dse-kurzfassung.ts`). The wording comes from the legal review; while any
  sentence still carries the placeholder, the box stays hidden even when switched on.
- `SEMANTIC_SEARCH_STIMMEN_TEXT_VERFALL_AKTIV` - upper bound of the Schalter
  `stimmen_text_verfall` (#636, default `false`: deleted Stimmen do not come back; switch on
  only after the final legal OK on the privacy policy half-sentence "Bewertungen"); takes effect
  only when an admin switches it on too and `dieselbe_aussage_nli` is `an`. Then editing a
  Beitrag also deletes its Stimmen when the new text is an entirely different one
  (`StatementService.gleicher_text`). Public in `GET /api/v1/funktionen`, so that the privacy
  policy shows its half-sentence only while on; no endpoint of its own.
- `SEMANTIC_SEARCH_TEAMS_AKTIV` - **ignored since the Schalter-Diät (14.12.2026), basic function;** formerly upper bound of the Schalter `teams` (Teams over
  invitations, GLOSSARY.md "Team", "Teamlink", "Mitgliedschaft", "Saison"; default `false`: a
  Mitgliedschaft may reveal political leaning and place, so it needs its own consent, the DSFA
  addendum and the privacy policy section "Teams"); takes effect only when an admin switches it
  on too (`services/team_service.py`, `domain/teams.py`). While off, team fields of invitations
  are ignored, every invitation is a plain account link, and `POST /api/v1/einladungen/beitreten`
  answers 404. `GET /api/v1/teams/meine` answers an empty list when the person has no
  Mitgliedschaft (200, never 404, see "Automatically requested endpoints"); existing ones are
  still listed (`teams_aktiv: false`, no public toggle) so that leaving a team
  stays as easy as joining (Art. 7(3) GDPR). While on:
  - Admin: `GET /api/v1/einladungen` adds `team` `{name, motiv, saison, art, zustimmung_am,
    mitglieder}` per invitation (`mitglieder` is only a count; no member list, export or API on
    other people's memberships exists, admins included), plus `teams_aktiv`, `aktuelle_saison`,
    `motive` (`{schluessel, name, kategorie, stichworte}`, the emoji with its German CLDR
    short name), `motiv_kategorien` and `teamname_hinweis`; `team` responses carry
    `motiv_name`; `POST` and `PATCH /api/v1/einladungen` accept `team_name`
    (at most 40 characters, requires `team_motiv`), `team_motiv` (exactly one entry of the fixed emoji list in
    `domain/team_emoji.py`, generated by `scripts/team_emoji_erzeugen.py`, or one of the six
    earlier Meilenstein keys, which stay valid but are no longer offered),
    `team_saison` (at most 20, default the current Saison), `team_art` (`anlass`, the default,
    or `gruppe`, GLOSSARY.md "Team") and `team_zustimmung_am` (date the written consent of the
    group's leadership was given; required with `gruppe`, not in the future, rejected with
    `anlass`). Stored at the invitation (`einladungen.team_art`, `team_zustimmung_am`,
    migration `2026-11-26-teams-nach-gruppe.sql`) as evidence for admins only, no names; the
    Mitgliedschaft carries neither. A `PATCH` with `team_name` replaces the whole team: without
    `team_art` it becomes `anlass` and the date is cleared, like a missing `team_motiv` is
    rejected. With `gruppe` the team name is exactly the group's public name (no place or
    year, the Saison is separate); the greeting uses it as {gruppe}. Renaming a team (name and
    Saison) everywhere in one transaction: `POST /api/v1/einladungen/teams/umbenennen`
    (admin, also with the switch `teams` off) with `saison`, `alter_name`, `neuer_name`, `art`
    and, for `gruppe`, `zustimmung_am` (required, not in the future). It updates the
    invitations (name, `team_art`, date), memberships, `team_nummern`, `team_wochen`,
    `team_stunden` and `team_quests` (`TEAM_TABELLEN` in `repositories/team_repository.py`);
    numbers, join days and consents stay. 409 with text if the new name exists in the Saison
    in any of these tables, 404 for an unknown team, 422 if nothing changes. Members go along;
    when the team becomes a `gruppe` team (new name or from `anlass`), each membership gets
    `umbenennung_hinweis`, which `GET /api/v1/teams/meine` reports and
    `POST /api/v1/teams/meine/{id}/umbenennung-gesehen` clears (always 204); renaming into
    `anlass` clears it. Each rename writes a row to `team_umbenennungen` (time, Saison, new
    name, art before and after, number of members; no old name, no Kennung). Known limits: a
    join that commits during the rename may land under the old name, and the in-memory check
    values of the current week are keyed by name, so one event per person may count again for
    the renamed team that week, and the live state releases hour blocks more cautiously for
    the rest of the day (fewer distinct contributors seen). Rules (Jura 08.12., `domain/teams.py`, mirrored in
    `shared/teams/teams.ts`): `gruppe` → `anlass` needs a new name; `anlass` → `gruppe` only if
    the group name, normalised (case, whitespace, punctuation), stands as whole words in the old
    name; `gruppe` → `gruppe` with another name only as a spelling fix (normalised Levenshtein
    ≤ 2) with `nur_schreibweise: true`, and without a new member notice. Otherwise 422 with
    text (another group needs new consent of the members, GLOSSARY "Team"). Both renames lock both names of the Saison
    (advisory lock), so two renames onto the same name give one 409. A join for an
    open team invitation is only written while that link is on and still carries the team name and
    Saison (`FOR SHARE`), so nobody lands under a name that was just renamed. The admin page
    shows teams, and so the rename, only while the switch `teams` is on; the endpoint itself
    also works with it off.
  - Duell der Woche per team (Jura 10.12.2026): `PUT /api/v1/einladungen/teams/duell` (admin,
    also with `team_duelle` off) with `saison`, `name` and `nicht_im_duell` and/or `info_am`
    (date the one-time info to the group's leadership went out, not in the future) writes
    `team_duell_einstellungen` (team, Saison, flag, date; no names, renamed and deleted with the
    team). With `nicht_im_duell` the team is never paired, its members see nothing of the duel
    (not even the question), and it leaves a running duel at once: its rows and duels from the
    current Monday go, the paired team plays against its own Bestmarke for the rest of the
    week; earlier weeks stay for Wimpel and Bestmarke, but no team sees the flagged team as
    partner in last week's result any more. 404 for an unknown team; 422 only if both fields are missing or the
    date lies in the future (sending the current values again is fine). Without its own
    row a team inherits flag and date from the most recent earlier season (start date in
    `saisons`) with a row for the same name; renaming or deleting a team first writes the
    inherited setting as own rows (`repositories/duell_einstellungen.py`), and setting the flag
    also ends the running duel in seasons that inherit it. `GET /api/v1/einladungen` carries `nicht_im_duell` and `duell_info_am` per
    team and `duell_gruppen_satz`, the sentence for the consent mail of a new group and for the
    one-time info to existing `gruppe` teams. The app knows no address of a group's
    leadership: the admin sends both from their own mail and notes the date; without an
    answer the team takes part.
  - Redeeming: `POST /api/v1/einladungen/pruefen` returns `team` with the greeting, the next
    number, `art` (with `gruppe` the greeting shows the sentence that the team is named after the
    group with its consent; `zustimmung_am` is never sent here) and the consent wording
    `team-2026-11-28` (short wording, shown in full above the buttons) plus both button texts. For a logged-in
    member it returns `team` with `eigene_nummer` even when the invitation is no longer
    redeemable ("schon dabei"); everyone else gets no team then.
    `POST /api/v1/einladungen/einloesen` never stores a Mitgliedschaft or a consent: the person
    at the form has not shown that the account is theirs. The former `team_*` fields are still
    accepted and ignored (cached frontends send them). For an invitation with a team and the
    switch on, and only if Keycloak newly created the account in this call, table
    `offene_team_einladungen` gets the account id, the invitation code and the last day
    (redemption day + 14, `OFFENE_EINLADUNG_TAGE`), ADR 0008. An existing account gets nothing;
    the response is the same in both cases. If writing the row fails, the redemption still
    succeeds (only the error type is logged). Expired rows are deleted by the daily retention
    run.
    New consents accept only the ids in `EINWILLIGUNG_GELTEND` (the current one and
    `team-2026-11-26`, which covers the same); earlier ids stay in `EINWILLIGUNG_WORTLAUTE`
    for existing memberships, which keep them.
  - Joining while logged in: `POST /api/v1/einladungen/beitreten` `{code, einwilligung: true,
    einwilligung_kennung, oeffentlich?, oeffentlich_kennung?}` counts against the invitation's
    limit once; a second join returns the existing number (`neu: false`). An open team
    invitation of this account for this code is used up in the same transaction and replaces
    the counting, also when the invitation is used up or past its last day; it does not help
    when the invitation is off or carries no team (after a rename the join takes the new name).
  - Open team invitations: `GET /api/v1/teams/offene-einladungen` answers `{einladungen:
    [{code, team}]}` (`team` as in `/pruefen`) for the logged-in account and deletes rows whose
    question is moot (invitation off or without team, switch `teams` off, already a member);
    `POST /api/v1/teams/offene-einladungen/ablehnen` with `{code}` ("Nein", 204, also without a
    row). The code is never a path parameter, because paths are written to the access log. The
    frontend leads to `/einladung` once per page load
    (`shared/einladung/offene-einladungen.service.ts`) and fetches the list again before every
    question.
    Own rate limit per person (see above).
  - Own teams only: `GET /api/v1/teams/meine` (all Saisons, newest first),
    `DELETE /api/v1/teams/meine/{id}` ("Team verlassen", deletes at once, also with the switch
    off; the number is never reassigned) and `PUT /api/v1/teams/oeffentlich` (second consent
    `team-oeffentlich-2026-12-09`, which names the withdrawal in the profile menu under
    „Datenschutz-Einstellungen“; `-2026-11-25` stays valid for stored answers; withdrawing always
    works).
  - "Leute einladen" under "Meine Teams": `GET /api/v1/teams/meine/{id}/teamlink` answers
    `{code, plaetze}` of one active Teamlink of that team (same name and Saison; not
    switched off, not expired, not used up), the one with the most places left. `plaetze` is
    only a level, `viele` (10 or more free) or `wenige`, never the number: the exact number
    would be a live counter of joins, so whoever hands the link to one person would see that
    person join (legal check 28.11.2026). Only for the member: checked against the caller's
    own membership, otherwise 404 like leaving. No note, no counters, no other links, no
    persons; the frontend builds `/einladung#<code>`. No open
    link or switch `teams` off: 200 with both `null`. Redeeming stays as it is, the places count
    against the same limit (the membership does not record which link it came from).
  - Admin setting `aktuelle_saison` (table `einstellungen`, default the current UTC year):
    `GET /api/v1/moderation/schalter` lists it under `einstellungen`,
    `PUT /api/v1/moderation/schalter/einstellungen/{name}` `{wert}` changes it.
  - Bereichsschalter (GLOSSARY): `PUT /api/v1/moderation/schalter/bereich/{gruppe}` `{an}` sets
    every Schalter of the area (`schalter_service.GRUPPEN`) except those with `einzeln`
    (`team_duelle`, `spickzettel_konto`, `update_mail`, `fund_als_herkunft`,
    `uebung_wunsch`, `uebung_einreichen`,
    `fortschritt_zeile`, `themen_gemeinsam`, `nach_und_nach`), one history row per changed Schalter; switching on
    skips Schalter without upper bound. Unknown area: 404.
- `SEMANTIC_SEARCH_TEAM_FORTSCHRITT_AKTIV` / `SEMANTIC_SEARCH_TEAM_QUESTS_AKTIV` - **ignored since the Schalter-Diät (14.12.2026), basic functions;** formerly upper bounds
  of the Schalter `team_fortschritt` (#784) and `team_quests` (#792), default `false`; switch on
  only after DSFA addendum V29 and the legal OK. `team_fortschritt` works only with `teams`,
  `team_quests` only with `team_fortschritt`. While on, the endpoints for Beiträge, Stimmen and
  "Ja, gepostet" raise the weekly counter `team_wochen` (team, Saison, week, no Kennung), and
  `GET /api/v1/teams/meine` carries `wirkung` (last closed week, rounded texts, from 5 members)
  and `quest` per own team of the current Saison (`services/team_fortschritt_service.py`). The
  first `GET /api/v1/teams/meine` of a week writes that week's quest (`team_quests`). The weekly
  check values for deduplication live in process memory, so this assumes one uvicorn worker
  (as "Ja, gepostet" does); a restart mid-week can count something twice (too high, never too
  low). `team_wochen` and `team_quests` go with the team (docs/LOESCHKONZEPT.md). Deleting a
  team does not exist yet (invitations can only be switched off or changed, memberships go one
  by one); when it comes, the rows must go with it via `TeamFortschrittRepository.team_loeschen`
  (pass the caller's session to keep one transaction).
  `tests/unit/test_team_loeschung_nimmt_zaehler_mit.py` fails on Python, SQL and shell code that
  deletes `einladungen` or `team_nummern` in the usual forms without them (not on table names
  built at run time).
- `SEMANTIC_SEARCH_TEAM_LIVE_AKTIV` - **ignored since v1.8.0, basic function** (maintainer
  19.12.2026, „A ⭐ Alltag Vortag, Stunden nur an Veranstaltungen“, Jura 19.12.2026 path A).
  Every counted event of a team with at least 20 consenting members also raises the hour
  counter `team_stunden` (team, Saison, block start, count, no Kennung) and remembers an HMAC
  check value per member, team and block in process memory only (key per day). A task
  (`live_im_takt`, always started) computes each hour block (full hour, Europe/Berlin) once,
  15 minutes after it ended. On event days (admin settings `team_live_von` to `team_live_bis`,
  German time, defaults 2026-12-04 and 2026-12-06) a block is released from 10 distinct
  contributors together with the carried blocks of the same day, else carried; on every other
  day only the last block of the day can be released, carrying the whole day, so the day counts
  only from 10 distinct contributors. After a restart carried, never released.
  `GET /api/v1/teams/meine` carries `live` per own team, read from
  `TeamFortschrittService.live_werte` (person-free model, the only source for any later view):
  on event days today's released sum rounded down to 10, the hour it reaches and whether the
  last hour is still running; otherwise `vortag: true` with yesterday's released sum (null
  below 10 distinct contributors) and the members of yesterday's last block (daily; nothing on
  Mondays, the counters went with the week change); always members rounded down to 10, quest
  step in thirds (no separate notice for existing members, maintainer 20.12.2026). App
  only for members: no public endpoint, no big-screen view. The deletion run removes
  `team_stunden` before the Monday (UTC) of the current week. With several workers each sees
  part of the check values and releases less often, never too early.
- `SEMANTIC_SEARCH_TEAMS_OEFFENTLICH_AKTIV` - **ignored since the Schalter-Diät (14.12.2026), basic function;** formerly upper bound of the Schalter `teams_oeffentlich`
  (default `false`; legally cleared 09.12.2026 with the consent `team-oeffentlich-2026-12-09`).
  Own bound, deliberately not coupled to `SEMANTIC_SEARCH_ABZEICHEN_SICHTBAR_AKTIV`; works only
  together with `teams`, and an admin has to switch it on too. While on, logged-in viewers get
  `autor_teams` `[{name, motiv, motiv_name}]` at a post, the teams of the current Saison of
  authors who gave the second consent (no number); visitors never. While off, the second
  question is not asked, `GET /api/v1/teams/meine` reports `oeffentlich_verfuegbar: false` and
  `autor_teams` stays `null`.
- `SEMANTIC_SEARCH_VERTRAUENSZEILE_AKTIV` - upper bound of the Schalter `vertrauenszeile`
  (group Grundfunktionen, public, default `false`): the trust line above the login options on
  `/login` with the wording of the preliminary legal assessment of 26.11.2026 and a link to the
  privacy policy (`login/login-selector.component.ts`, `VERTRAUENSZEILE`). Text only, nothing
  is stored or counted. Condition for switching on, shown on the admin page: the sentence holds
  only while Rangliste and Team-Fortschritt are off or voluntary; extend it after the board's go.
- `SEMANTIC_SEARCH_TEAMLINK_VERTRAUENSSATZ_AKTIV` - upper bound of the Schalter
  `teamlink_vertrauenssatz` (default `false`; switch on only after legal has checked what team
  members see of each other, preliminary legal assessment of 26.11.2026, point d). Text only,
  stores nothing; public (`GET /api/v1/funktionen`), works only together with `team_fortschritt`
  (and thus `teams`), because the sentence promises a team sum, and an admin has to switch it on
  too. Without effect since the short consent wording `team-2026-11-28` (28.11.2026), which
  contains the sentence ("Du zählst zur Teamsumme."); the team link page no longer reads the
  Schalter. Removing it from the package is a follow-up.
- `SEMANTIC_SEARCH_FEEDBACK_GESTOERT_AKTIV` - emergency off of the basic function `feedback_gestoert`
  (default `true`, no admin value, reported by `/api/v1/funktionen`): the button „Was hat dich gestört?“ on the
  start page for the launch phase. It opens the Feedback form with category `gestoert`, free
  text only, no contact (`POST /api/v1/feedback/senden` with `kategorie: "gestoert"`; with a
  contact 422, while the emergency off is set 409, never 404). From 31.12.2026 (UTC) a date check
  stops the button regardless of the variable, and
  the feedback cleanup deletes all entries of the category (`domain/feedback_gestoert.py`).
- `SEMANTIC_SEARCH_AUFRUFE_ZAEHLEN_AKTIV` - **ignored since the Schalter-Diät (14.12.2026), basic function;** formerly upper bound of the Schalter `aufrufe_zaehlen`
  (#761, default `false`, cleared by Jura 09.12.2026, DSE sentence behind the switch); takes
  effect only when an admin switches it on too. Then `middleware/aufrufe_zaehlen.py` counts, after
  a successful response, requests the app makes anyway (`GET /api/v1/content/recent`,
  `GET /api/v1/content/beitrag/{id}`, `POST /api/v1/search/searchByText`,
  `GET /api/v1/search/thema/{key}`); the browser sends no extra request. Every request counts,
  per page (`start`, `suche`, `thema|<key>`, `beitrag|<id>`) and UTC day in `aufrufe_seiten`;
  no visitors, no day pseudonym, no IP, no cookie (Jura 09.12.2026). The only per-address state
  is the in-memory rate limit. `aufrufe_heute` and `aufrufe_tage` are no longer written.
  Admins read daily sums via `GET /api/v1/aufrufe` (Kennzahlen).
- `DOCKER_CONTAINER` - set to `true` inside containers to enforce strict path validation

#### Schalter nach dem Umbau (27.11.2026)

**Schalter-Diät (14.12.2026, maintainer: „Ziel ist max 10“):** what was on in production
(`GET /api/v1/funktionen`, 14.12.2026) and has no own legal tie to a switch became a basic function:
`teams`, `spielgefuehl_buehne`, `wirkungs_echo`, `k_begruessung`, `detail_netz` (with their parts
`team_stand`, `rangliste_fortschritt`, `k_gruss`, `detail_netz_gesucht`), `team_quests`,
`muster_stimmen`, `teams_oeffentlich`, `merkliste`, `aufrufe_zaehlen`, `k_ankuenfte`, `sortierrunde`,
`satz_feed`, `haeppchen`, `anregungen`, `probiermodus`, `danke_ohne_konto` (`BASIS` in `services/schalter_service.py`).
They have no upper bound and no admin value any more; `schalter_wirksam` answers yes, and
`GET /api/v1/funktionen` keeps reporting them as `true`, so app and privacy policy stay unchanged
until the queries go in later steps. Their admin values stay in the table, unread; the date
"Seit dem …" of `muster_stimmen` in the privacy policy still comes from its row. A still set variable
(`SEMANTIC_SEARCH_TEAMS_AKTIV` …) is ignored. Two switches went into a package (`TEIL_VON`):
`wochen_serie` into `haeppchen_punkte`, `fangkorb_stapel` into `start_einfach`; as on 27.11. the
package keeps name, upper bound and admin value of its main switch, and the part is reported with
the package's value.

**Second diet (19.12.2026, maintainer: „Alle 5 freien Schalter als Dauer-an-Feature“):**
`start_einfach` (with its part `fangkorb_stapel`), `haeppchen_punkte` (with its part
`wochen_serie`; the condition "DSFA dispatch plus one working day" was dropped by the maintainer
on 19.12.2026), `punkteflug` and `gegenlesen_ton` are basic functions too, handled as above;
`GET /api/v1/funktionen` now also reports `gegenlesen_ton` (always `true`). There is no package
any more (`PAKET_SCHALTER` and `TEIL_VON` are empty). `team_live` stayed a switch until legal
checked it again (Jura 19.12.2026, path A); since v1.8.0 it is a basic function too. `spickzettel_konto` and `blockieren` are legally cleared (Jura short check
19.12.2026) and stay off until the maintainer switches them on. Six switches remained, all off in
production or with an own legal condition; `k_erster_weg` came as the seventh and `team_live`
became a basic function with v1.8.0; `wege_monatsdeckel` (#1148), `uebung_wunsch`,
`uebung_einreichen` (22.12.2026), `fortschritt_zeile`, `formular_reiter`, `themen_gemeinsam`
and `mehr_auswertung` (23.12.2026) made it thirteen. Two of them became basic functions the same
day (below), leaving eleven; with `nach_und_nach` (27.12.2026) there are twelve switches today.

Since 23.12.2026 (maintainer) each switch has a purpose (`Schalterart.zweck`, reported by the admin
API): a **release switch** only rolls out a new function and goes away afterwards, an **instance
option** stays so that every instance can set itself up. Mechanics are the same for both. The limit
of at most ten (maintainer 14.12.2026) applies to release switches only; the admin page shows the
two in separate sections.

Also 23.12.2026 (maintainer), `k_erster_weg` and `wege_monatsdeckel` became basic functions: no
switch, no admin value, no upper bound (Jura short check 23.12.2026, AI draft). The monthly cap has
no variable either and its privacy policy sentence always stands. The first step counter keeps an
emergency off (`SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV`, default `true`), because the maintainer
accepted the § 25 TDDDG residual risk that way (23.12.2026); switched off, the privacy policy drops
its sentence. Today: six release switches, six options.

| Switch | Purpose | Kind | Why it stays |
|--------|---------|------|--------------|
| `team_duelle` | option | single | waits for legal (consent `team-duell-2026-12-10`) |
| `spickzettel_konto` | option | single | cleared (Jura 10.12.2026, texts on main, checked 19.12.2026); switching on is the maintainer's call |
| `update_mail` | option | single | waits for the AVV covering the sending |
| `blockieren` | option | single | cleared (Jura 10.12.2026, DSE review 10.12.2026); after three months off clear with `blockierungen_leeren.py` |
| `fund_als_herkunft` | release | single | Fundstück-Feature: hang a Goldnugget as „Dazu passt ein Fundstück“ onto an existing Beitrag; off until switched on after Jura (unlinking is built) |
| `uebung_wunsch` | release | single | „Das will ich“ on the empty practice page; off until the maintainer switches it on; legally cleared (short check 22.12.2026) |
| `uebung_einreichen` | option | single | submitting and approving exercises; off; legal review 23.12.2026 (short check), its conditions are built in |
| `fortschritt_zeile` | release | single | quiet line „Punkte sammeln, nur für dich?“ after the first finished Übung (maintainer 23.12.2026), a link to the Spielgefühl question; cleared by legal 23.12.2026 with the wording `spielgefuehl-2026-12-23` and a privacy policy sentence behind the switch |
| `themen_gemeinsam` | release | single | „Themen gemeinsam zuordnen“ (maintainer 23.12.2026); off; Jura short check and second review 23.12.2026 (AI), findings built in; the operator still approves the texts |
| `mehr_auswertung` | option | single, not staged | „Wie weit kommen Leute?“ and Häppchen per day for admins; off; Jura 23.12.2026, only with the new consent wording and the privacy sentences, which appear with the switch |
| `nach_und_nach` | release | single | „Nach und nach entdecken“, small version (maintainer 23.12.2026): a greeting sentence on the start page after the first consent (page shortened for one visit), „Direkt verfassen“ folded and „Deine Funde“ left out on the first Mitschreiben, points offered only after the first Übung; stores nothing new; switching on is the maintainer's call |
| `formular_reiter` | release | single | tabs Antwort · Hintergrund · Bild · Post above the contribution form instead of the step `?schritt=typwahl`, fixed rules preselect the tab from the Fund, topics collapsed (maintainer 23.12.2026); stores nothing new, only allows linking a Fund with an image; switching on is the maintainer's call |

Rows below for the basic functions keep their legal state as history.

Since the switch-over before v1.0.0, the two diets and v1.8.0 there are 12 single switches and no
package (`PAKET_SCHALTER`, `EINZEL_SCHALTER` in `services/schalter_service.py`). Each still has an
upper bound (`SEMANTIC_SEARCH_<NAME>_AKTIV`, default `false`) and an admin value (Admin, "Schalter",
off without an entry). A package keeps the name, field and variable of its former main switch; the
code asks only the package name. Admin values stored under former names are ignored, not deleted.
Basic functions have no switch, no variable and no admin entry and run as "on"; their safeguards
live in the function itself. Four of them keep their variable as an **emergency off**, joined on
30.11. by `suche_rueckmeldung` and on 23.12. by `k_erster_weg` (`NOTAUS`, `notaus_wirksam`): default `true`, `=false` turns the
function off. `abzeichen_sichtbar` is gone: badges exist only in the leaderboard of the Spielgefühl.

**Stufen (Anteils-Schalter, #1097, #1098; GLOSSARY.md „Stufe“):** the admin value is one of four
stages, `aus` · `intern` · `haelfte` (shown as 50/50) · `an` (column `schalter.stufe`, migration
`2026-12-19-schalter-stufen.sql`; `schalter.an` stays true exactly on `an`, so an older service sees
`intern` and 50/50 as off). `intern` works for admins (`X-Is-Admin`) and the accounts on the intern list
(table `schalter_intern`, Kennung only, maintained on the admin page: `POST /api/v1/moderation/schalter/intern`,
`DELETE …/intern/{kennung}`; only with the consent of the person); accounts on the objection list
(table `schalter_widerspruch`, Art. 21 GDPR, Kennung and day of receipt, entered by an admin after a mail:
`POST /api/v1/moderation/schalter/widerspruch`, `DELETE …/widerspruch/{kennung}`) see the old state until
`an`, even on the intern list (admins excepted); if that list cannot be read, intern and 50/50 work for
admins only; `haelfte` additionally for half of the signed-in accounts, computed per
request from the Kennung and a salt per switch (`schalter.salz`, HMAC-SHA256, `in_neuer_gruppe`), nothing
stored; the salt is created when the switch enters 50/50 and dropped when it leaves. Signed-out callers
see the old state until `an`. The upper bound applies to every stage. Stages are set with
`PUT /api/v1/moderation/schalter/{name}/stufe` (`PUT /{name}` with `an` stays for aus/an), each change
with a history row (`schalter_verlauf.stufe`). `team_duelle` and `update_mail` are not
staged (`Schalterart.gestaffelt=False`: weekly pairing without a person, a mailing to everyone) and only know aus and an. Every `schalter_wirksam` call evaluates the stage for the
person of the current request: `middleware/schalter_person.py` sets `PERSON_JETZT` from `X-User` and
`X-Is-Admin`, so the frontend and every endpoint agree; outside a request (tasks, scripts) only `an`
counts, and `fuer=NIEMAND` asks explicitly for "everyone". `GET /api/v1/funktionen` stays public: without
a login it reports what works for everyone, as before; with the login cookie the BFF sets `X-User` on
this anonymous path too, and the answer holds the values for that person. It always carries
`Cache-Control: private, no-store`, the frontend interceptor does not cache it, and `FunktionenService`
reloads it when the login changes without a page load (`anmeldungGewechselt`, called by `AuthService`);
no stage or group is stored in the browser. The answer also carries `laeuft`: per public switch, the
same for everyone, whether it works for anyone (stage from `intern`, upper bound, end date;
`laeuft_irgendwo`); the privacy policy shows a function's paragraph by it (`FunktionenService.laeuft`,
Art. 13 GDPR, Jura 19.12.2026), also to signed-out callers and the group "bisher". Admins, the intern
list and the objection list do not count in a comparison of the groups (`vergleichsgruppe`, for the
follow-up step "counting").

`GET /api/v1/funktionen` reports the public single switches, the basic functions
of both diets (always `true`) and the
emergency-off functions `gepostet_ohne_konto`, `null_treffer_anzahl`, `suche_rueckmeldung`, `k_erster_weg`,
`feedback_gestoert` (the latter also `false` from 31.12.2026), plus the derived `bdk_hinweis` (today,
German time, between the admin settings `bdk_hinweis_von` and `bdk_hinweis_bis`, defaults 2026-12-04
and 2026-12-06; `services/bdk_hinweis.py`).

| Name | Kind | Replaces / contains | Works only with | Legal state (27.11.) |
|------|------|---------------------|-----------------|----------------------|
| `teams` | package | `teams`, `team_fortschritt`, `teamlink_vertrauenssatz`, `team_stand` (14.12.2026) | – | cleared (Go des Vorstands) |
| `spielgefuehl_buehne` | package | `punkte`, `spielgefuehl_buehne`, `rangliste`, `rangliste_fortschritt` (14.12.2026) | – | cleared |
| `wirkungs_echo` | package | `wirkungs_echo`, `danke_knopf` | – | cleared |
| `k_begruessung` | package | `k_begruessung`, `saal_spruch` (BDK hint at login only with `?k=bdk`), `k_gruss` (14.12.2026; its words stay in `SEMANTIC_SEARCH_K_GRUSS_WOERTER` and in `listen.k_gruss` of `GET /api/v1/funktionen`) | – | cleared |
| `team_quests` | single | – | `teams`; quest points only with wording -28 and `spielgefuehl_buehne` | cleared |
| `team_live` | basic function since v1.8.0 (before: single, ended after `team_live_bis`) | – | `teams`; previous day, hour blocks only on event days (`team_live_von` to `team_live_bis`) | cleared (Jura file 28.11.2026; permanent operation Jura 19.12.2026, path A) |
| `muster_stimmen` | single | – | `spielgefuehl_buehne` | cleared |
| `teams_oeffentlich` | single | – | `teams` | cleared (Jura 09.12.2026, consent `team-oeffentlich-2026-12-09`); the trust line names the teams at the name, the DPO's advice comes with the DSFA |
| `merkliste` | single | – | – | cleared (Jura 09.12.2026, covered by the Art. 9 consent; the next wording names „was ich mir merke“) |
| `aufrufe_zaehlen` | single | – | – (views per page and day only, no visitors) | cleared (Jura 09.12.2026, DSE sentence behind the switch) |
| `danke_ohne_konto` | single | – | `wirkungs_echo`; Variante B: each click +1 on the Beitrag at the neutral path `POST /api/v1/ereignis` (`art: danke`, `content_id` in the body only), no check value, no visitor marker, nothing in the browser; throttled per address in memory only, without the Beitrag. The old path `/usage/content/{id}/danke` answers 404 without an account | cleared (Jura 09.12.2026, DSE sentence behind the switch) |
| `k_ankuenfte` | single | – | – | cleared (Jura file 08.12.2026, J4, decision of the maintainer 08.12.; DSE sentence behind the switch; show the word list to legal before switching on) |
| `k_erster_weg` | basic, emergency off, since 23.12.2026 | – | – (first step per page after an arrival, see „Kampagnenwort ?k=“ below) | Jura short checks 19. and 23.12.2026: may run permanently; its privacy policy sentence stands unless the emergency off is set; § 25 TDDDG residual risk accepted by the maintainer 23.12.2026 |
| `nach_und_nach` | single (not set by its area switch) | – | – (display only, nothing stored). After the first consent without another `returnUrl` the simple start page (`start_einfach`) greets for that one visit with a sentence in the search card, shows nothing below „Worum geht's?“, drops the sentence in the speech bubble, the card with the statement of the day, „Deins“, the since-your-last-visit line and the team row, so the search is the target (in-memory flag only); `/mitschreiben/fund` folds „Direkt verfassen“ and leaves out „Deine Funde“ while the account has neither a Beitrag nor a Fundstück (two existing reads, page size 1); shows the line of `fortschritt_zeile` (same conditions) and hides the Spielgefühl hint on „Meine Antworten“ while there is no own answer and no Übung in this browser | the line and its privacy policy sentence as cleared for `fortschritt_zeile`; Jura short check 27.12.2026 (AI draft) |
| `fortschritt_zeile` | single (not set by the area switch „Üben“) | – | `haeppchen`, `spielgefuehl_buehne`; the line stands last on the final screen of an Übung, only signed in, only while no Spielgefühl level is stored (`stufe: null`, so also „Aus“ ends it) and only when the browser entry `gutgesagt-haeppchen` goes from 0 to 1 Übung; links to „Fortschritt“, nothing is preselected or stored. Without browser storage it never shows; after a logout or on another device the count starts anew, so the line can come once more | cleared (legal 23.12.2026: wording `spielgefuehl-2026-12-23` names the Übungen, privacy policy sentence behind the switch); showing it again after a logout is accepted (maintainer 23.12.2026) |
| `k_gruss` | part of package `k_begruessung` since 14.12.2026 | – | – (greeting of the sticker campaign, display only) | cleared (display only, nothing stored) |
| `sortierrunde` | single | – | – (no points; points need a new Spielgefühl wording) | cleared (Jura short check 01.12.2026, DSE sentence behind the switch) |
| `team_stand` | part of package `teams` since 14.12.2026 | – | `teams`; sentences only, no new number: one sentence instead of three times „weniger als 10“ (`alle_unter_zehn`, completed week, from 5 members; with `haeppchen_punkte` the Häppchen count too and their row stays next to the sentence), (until 13.12.2026 also a line under the team quest saying that the stand of the week comes on Monday; removed with the quest goal), and „Dein „Ja, gepostet“ zählt diese Woche auch für dein Team.“ after „Ja, gepostet“ when `POST /users/me/gepostet` reports `teams_gezaehlt` ≥ 1 (teams the server counted this report for, once per person, team and week; no team name) | cleared (Jura 09.12.2026, checked with #946 at 882abfac; holds while the wording stays unchanged, changed wording goes to Jura first) |
| `team_duelle` | single (not set by the area switch „Teams“) | – | `teams`; Duell der Woche (ADR 0004 addendum 10.12.2026, `domain/team_duell.py`, `services/team_duell_service.py`): own consent per person and team (`PUT /api/v1/teams/meine/{id}/duell`, wording `team-duell-2026-12-10`, checked by Jura 10.12.2026; revoking keeps Kennung and time of the last yes as proof); teams set to „nicht ins Duell“ by an admin (`PUT /api/v1/einladungen/teams/duell`) are left out; the first `GET /api/v1/teams/meine` or counted event of a week pairs the teams of the current Saison from 5 consenting members per size class (3–4: Bestmarke only) and writes `team_duell_wochen` (team, week, members on Monday, sum, partner) and `team_duelle` (pair, shared list of Aussage IDs, answered ones); use and approval from outside both teams (`POST /usage/content/{id}`, like), „Ja, gepostet“ and answers to list Aussagen (`addCommentary`) raise the sum, deduplicated and capped in process memory only; `GET /api/v1/teams/meine` carries `duell` per own team (partner and shared bar for the running week, which the app no longer shows since 13.12.2026: it shows only last week's result and the Bestmarke stages, open ones grey behind the reached since 14.12.2026; values per member rounded to 0.5, `vorn`, `abstand`, `doppelsieg` for the last one only with a partner, `wimpel`, `bestmarke_stufe`), and `duell_ja_gespeichert` for every own team with a stored yes regardless of switch, flag and Saison, so „Ohne Duell weiter“ is always there (Jura 10.12.2026, Art. 7(3) GDPR; also listed in `GET /api/v1/usage/users/me/widerrufbar`); consents given during a week count from the next; visitor use counts at most 10 per author, team and week; a Doppelsieg counts like a Team-Quest for quest points (with `team_quests`). Rows go after 400 days; deleting a team clears its name as partner of the other team | waiting (Jura texts in, 10.12.2026; before switching on, the one-time info to existing `gruppe` teams goes out; legal release by the maintainer) |
| `haeppchen` | single | – | – (no points; points: `haeppchen_punkte`, basic function since 19.12.2026). Admins create a Häppchen as a draft (also via the admin API, e.g. a script) and release it with one click (`POST /api/v1/moderation/haeppchen/{woche}/{art}/freigabe`, #933); only released ones appear. Shortcut `POST .../{woche}/{art}/vorrat`: the next Häppchen of the in-code `VORRAT` whose statement is in no stored Häppchen yet, set and released at once (admin page "Häppchen") | cleared (Jura 09.12.2026: fixed localStorage key without identifier, DSE paragraph in place; the Spickzettel authorship is no legal reservation) |
| `haeppchen_punkte` | basic function since 19.12.2026 (before: package with `wochen_serie`) | – | `haeppchen`, `spielgefuehl_buehne`; points as a capped Quest (15 best choice, 5 staying on, once per week and art, ADR 0004 addendum 08.12.2026), milestone „Drei Häppchen“, mini leaderboard only with Saison-Rangliste, team goal „🎯 N Häppchen“ from 5 members (#936, max(3, half the members), completed weeks only; since 13.12.2026 the app shows „Letzte Woche Häppchen-Ziel geschafft.“ and, since 14.12.2026, the running goal only as a grey place „Häppchen-Ziel“ under „Zum Sammeln“ in Meine Teams, without stand); stores week, art and points per person (`haeppchen_geuebt`, 400 days) | cleared by the maintainer (08.12.2026, under today's Spielgefühl and team consent, no extra buttons); the condition of Jura 09.12.2026 (DSFA dispatch plus one working day) was dropped by the maintainer on 19.12.2026 |
| `wochen_serie` | basic function since 19.12.2026 (part of `haeppchen_punkte`) | – | `haeppchen_punkte` (and with it `haeppchen`, `spielgefuehl_buehne`); Wochen-Serie (`GET /api/v1/haeppchen/serie`; since 13.12.2026 the door „Üben“ shows only „✓ Diese Woche dabei“ (wording 14.12.2026) once the running week is played, no number, record or weeks): weeks in a row with at least one finished Häppchen, one pause per calendar month, the running week never counts as missed, record; computed per request from `haeppchen_geuebt`, no new column; only the person sees it, from „Nur für mich“; no points, no reminder, no effect on leaderboard or team (ADR 0004 addendum 09.12.2026) | cleared (Jura 09.12.2026, path c, no new consent); basic function with `haeppchen_punkte` since 19.12.2026 |
| `spickzettel_konto` | single (not set by the area switch „Üben“) | – | `haeppchen`; Spickzettel in the account under the Art. 9 consent (`/api/v1/spickzettel`, table `spickzettel`, ADR 0007 addendum 10.12.2026): Häppchen and day per rule, no text; „Entfernen“ per card, takeover from the browser with „Übernehmen“/„Nein“; without consent the Spickzettel stays in the browser; Spielgefühl „Aus“ changes nothing | cleared (Jura 10.12.2026; DSE paragraph, VVT T16a, LK row and DSFA sentence V28 on main, checked 19.12.2026); switching on is the maintainer's call |
| `punkteflug` | basic function since 19.12.2026 (before: single, not set by the area switch „Üben“) | – | `spielgefuehl_buehne`; Punkteflug and Level (#564, `domain/level.py`, `services/punkteflug_service.py`): the Level is computed per request from the total points, thresholds in `SEMANTIC_SEARCH_PUNKTEFLUG_LEVEL_SCHWELLEN` (comma-separated totals where Level 2, 3, … begin, default `30,80,150,250,400,600,850,1150,1500`; after the last each Level grows by the last gap; a broken list fails at start), nothing stored, it can sink. `GET /api/v1/usage/users/me/punkte` adds `level`, `level_punkte` (points since the Level began) and `level_spanne` (points from its start to the next); the actions Häppchen (`POST /api/v1/haeppchen/geuebt`), vote (`PUT /api/v1/voting/content/{id}/like|dislike`, only a new vote) and Beitrag (`POST /api/v1/post/addPost`, `/image/addImage`, `/commentary/addCommentary`, `/generic_text/addGenericText`; only a newly created one, a duplicate computes nothing; a vote on one's own Beitrag computes nothing either) add `punkteflug` {`punkte_dazu`, `level_vorher`, `level`, `level_punkte`, `level_spanne`}: total points before and after the action (Häppchen: after minus its credit), `null` without collecting points (Startkonto, Spielgefühl „Aus“, no consent) or when a source could not be read; a failure there costs the action nothing. The app (`shared/punkteflug/`) shows the Setzling only with a Level from the server: permanently and large at the top of Fortschritt, the Level only (no bar, no points to the next Level); elsewhere only after a Level-up it slides in (points without a new Level count silently, decision 13.12.2026) (a pot from the right edge from 1280 px, below that a pill bottom right, above the fixed bars of the form and Häppchen below 600 px), hover or focus keeps it out, it is a link to Fortschritt and never takes focus; stars fly from the action into it (with reduced motion it only fades in, no flight); the Level-up shows once from `level_vorher` < `level` as „Level N!“ inside the Setzling, no dialog, plus aria-live; points arriving during that moment land silently; nothing stored in the browser; vote, Post, Bild, Kommentar and Hintergrundinfo compute the total points twice (before and after), Häppchen once (basic function since 19.12.2026, always). Only the person sees it; not in leaderboard or teams | cleared (Jura 10.12.2026, texts on main with #1006: `spielgefuehl-2026-12-09` covers the Level while it is not stored, not protected against falling and not shown in Rangliste or Teams; DSE sentence behind the switch); on Prod only with an announcement |
| `rangliste_fortschritt` | part of package `spielgefuehl_buehne` since 14.12.2026 | – | `spielgefuehl_buehne`; below 10 participants `GET /api/v1/rangliste` returns `fortschritt` to every signed-in person: the count of participants, counted like the list (prerequisites and season points, same cache), only from 5 (`FORTSCHRITT_AB`), no names, cached 120 s, left out if counting fails; the page shows „N von 10 spielen mit“ with a bar, below 5 „Noch keine 10 spielen mit“, and participants their own points; people who do not take part get an invitation to the Spielgefühl choice; the privacy policy adds one sentence | cleared (Jura 08.12.2026, from 5 since 22.12.2026, consent wording unchanged) |
| `detail_netz` | package since 14.12.2026 | `detail_netz`, `detail_netz_gesucht` | – (Aussageseite `/aussage/:id`, Netz and Merkmale on Aussage and Beitrag pages; neighbours only from existing links: Antwort, Variante, ähnlich, gleiches Thema; `api/v1/nachbarn.py`) | cleared (Jura 08.12.2026); the Merkmal "aus dem Fangkorb" only as yes/no, anything more (Einwurf text, time, chain) goes to Jura first |
| `detail_netz_gesucht` | part of package `detail_netz` since 14.12.2026 | – | `detail_netz` and emergency off `null_treffer_anzahl` (Merkmal "rund N-mal ohne Antwort gesucht" on the Aussageseite: searches without hits, from 3, rounded to tens from 10; public so the privacy page adds "und auf der Seite der Aussage") | cleared (Jura 08.12.2026: true label, DSE half-sentence) |
| `gegenlesen_ton` | basic function since 19.12.2026 (before: single, not public) | – | – (two Gegenlesen rules on tone, #897; changes the Güte of every card at once) | no legal question (reads title and text only, stores nothing) |
| `fangkorb_stapel` | basic function since 19.12.2026 (part of `start_einfach`) | – | – (`/fangkorb` as Stapel, see „Fangkorb als Stapel“ below) | cleared (Jura 13.12.2026: the form wording of the CC0 hint holds because it stands directly above „Satz speichern“) |
| `satz_feed` | single | – (Satz-Feed: sentences their author released, without name on the start page; waiting time in the admin setting `satz_feed_wartezeit_stunden`, default 24) | cleared (Jura 09.12.2026, checked with the diff of #940 at abb3ca2b; the box line of #962 is cleared too): the waiting time before publication stays, „Melden“ is handled and someone reacts to reports within a few days; a daily look at the queue is recommended, not required (maintainer 09.12.: no moderation before publication) |
| `anregungen` | single | – | – (#804, Stufe 1: page `/anregungen`, `GET /api/v1/anregungen?kniff=&limit=` anonymous at the BFF (switch off: 200 with `aktiv: false`, no 404), newest visible Posts that have at least one Kniff (decision 09.12.2026) as tiles with Kniff, Lernpunkte and Kopiervorlage; the Post form gets the fields `kniffe` (≤2), `lernpunkte` (≤3 × 280) and `kopiervorlage` (≤2000), which the server drops while the switch is off; „Mach ich auch“ is the existing copy path, „Melden“ sits on every tile, new Meldegrund `original_illegal` for Posts; the moderation list names related Posts (same link, or same „Gepostet von“ on the same platform) and blocking can take them along (same link preselected, same account ticked one by one); the privacy policy adds the paragraph „Anregungen“) | cleared for stage 1 (Jura 09.12.2026: conditions 1–7 built; TTPA: links to statements of third parties, no targeting, no payment, not a party organ); stages 2/3 (embedding, counting) are not built and need their own review |
| `update_mail` | single | – | – (Update-Mail, GLOSSARY.md: own consent checkbox „Neuigkeiten per Mail“ in the privacy settings, `GET/PUT /api/v1/update-mail/einwilligung` (off: 200 with `aktiv: false`; withdrawing always works), `POST /api/v1/update-mail/abbestellen` anonymous at the BFF and without the switch (signed token, `?t=` for `List-Unsubscribe-Post` or JSON; `GET` only redirects to the page `/update-mail/abbestellen#t=`, which posts), admin page `/admin/update-mail` with `/api/v1/moderation/update-mail` (state, recipient count, preview, test to the admin's own address, sending at most every 28 days, logged with time, subject and counts only); addresses are read from the realm per Kennung at sending time; the privacy policy adds the paragraph „Neuigkeiten per Mail“, shown while the switch is on or answers are stored, asked through `GET /api/v1/update-mail/datenschutz` (anonymous, two booleans)) | waiting (Jura-Akte 09.12.2026: legal review of the diff and whether the AVV with verdigado covers the sending, before switching on) |
| `start_einfach` | basic function since 19.12.2026 (before: single, not set by the area switch „Beiträge und Startseite“, public) | – | – (simple start page, see „Simple start page“ above; display only; no „×“ since 19.12.2026, its former note `gutgesagt-weg-ausgeblendet` is removed at app start; `gutgesagt-richtung` only after a tap on a pearl of the Wegweiser; DSE paragraph behind the switch, Wegweiser wording by legal 17.12.2026) | cleared (legal 13.12.2026 for the Weg-Zeile before the Wegweiser; `gutgesagt-richtung` short check 17.12.2026, § 25 (2) no. 2 TDDDG; checked at 9081c1a: nothing stored for the state, the note only on click (note gone since 19.12.2026), § 25 (2) no. 2 TDDDG; small residual risk for reading „Zuletzt genutzt“); switching on is the maintainer's call |
| `feedback_gestoert` | basic, emergency off | – | ends 31.12.2026 by date check; deletion run independent | – |
| `gepostet_ohne_konto` | basic, emergency off | – | – | – |
| `null_treffer_anzahl` | basic, emergency off | – | shown only from N ≥ 3 and only for Aussagen visible to everyone | – |
| `herkunft_pruefen` | basic, emergency off | – | admin only | – |
| `suche_rueckmeldung` | basic, emergency off | – | "Passt nicht zu meiner Suche" on the results page; deletion run (90 days) independent | wording Jura 30.11. |
| `sharepic`, `abkuerzungen`, `bestandszahl_zuwachs`, `meldeweg_sichtbar`, `gepostet`, `antworten_hinweis`, `vertrauenszeile`, `hinweiszeile_kurz`, `saison_ziel`, `gartenansicht`, `kopiert_erfolg`, `konter_probe`, `luecke_zu_gross`, `naechster_schritt` | basic | – | – | – |
| `dse_kurzfassung` | basic | – | box stays hidden while a sentence is a placeholder | – |
| `einwilligung_im_gewinn` | basic | – | at most one new question per visit, four in the first month; wordings unchanged | – |
| `stimmen_text_verfall` | basic | – | only with `dieselbe_aussage_nli = an` | – |
| `abzeichen_sichtbar` | removed | – | – | – |

The old consent model without Spielgefühl (consent "Punkte und Meilensteine", own leaderboard
consent, badges at the name) is a dead path now: with the package the Spielgefühl model always
applies, without it there are no points. The code stays until it can be removed in its own change.

The sections below describe the switches before the switch-over; where they name a partial switch,
read the package.

#### Schalter für das Spielgefühl (#782 to #793)

One Schalter per building block for the BDK, registered in `SPIEL_SCHALTER`
(`services/schalter_service.py`). Upper bound `SEMANTIC_SEARCH_<NAME>_AKTIV`, default `false`
everywhere; like every Schalter it also needs the admin value (Admin, "Schalter"), which is off
without an entry. The building blocks arrive in their own PRs; until then a switch changes
nothing. "public" means `GET /api/v1/funktionen` reports the effective value without login.
Team progress (#784) and team quests (#792) get their switches later.

The admin page groups all switches by `Schalterart.gruppe` (Grundfunktionen, Teams, Spielgefühl,
Punkte & Anerkennung, order in `GRUPPEN`) and shows a status per switch: on, free to switch on,
waiting for legal clearance (`wartet_auf_recht`: a hint is set and the switch is not
`rechtlich_freigegeben`) or locked by the server. `teams` is legally cleared (25.11.) and may be
switched on before the DSFA is adopted; `teams_oeffentlich` is cleared since 09.12.2026 (own
consent, the DPO's advice comes with the DSFA).

| Schalter | Upper bound | Default | Public | Condition for switching on (issue) |
|----------|-------------|---------|--------|------------------------------------|
| `saison_ziel` | `SEMANTIC_SEARCH_SAISON_ZIEL_AKTIV` | off | yes | none; privacy policy sentence ships with #782 (see below) |
| `gartenansicht` | `SEMANTIC_SEARCH_GARTENANSICHT_AKTIV` | off | yes | none (#783) |
| `kopiert_erfolg` | `SEMANTIC_SEARCH_KOPIERT_ERFOLG_AKTIV` | off | yes | none (#785) |
| `konter_probe` | `SEMANTIC_SEARCH_KONTER_PROBE_AKTIV` | off | yes | none (#786) |
| `luecke_zu_gross` | `SEMANTIC_SEARCH_LUECKE_ZU_GROSS_AKTIV` | off | yes | none; while on (or while the browser holds the entry), the privacy policy shows the paragraph on the browser entry `gutgesagt-ton-bei-erfolgen`, DSFA V21 names it (#787) |
| `einwilligung_im_gewinn` | `SEMANTIC_SEARCH_EINWILLIGUNG_IM_GEWINN_AKTIV` | off | yes | none, wordings stay (#788) |
| `naechster_schritt` | `SEMANTIC_SEARCH_NAECHSTER_SCHRITT_AKTIV` | off | yes | DSFA addendum Spielgefühl (V10); privacy policy sentences ship with #789 |
| `null_treffer_anzahl` | `SEMANTIC_SEARCH_NULL_TREFFER_ANZAHL_AKTIV` | off | yes | legal OK, preliminary 26.11.: only from N ≥ 3, wording „N-mal gesucht“, privacy policy paragraph „Suchen ohne Treffer“ (ships with #763, shown while on); final with the legal package 27.11. (#362) |
| `wirkungs_echo` | `SEMANTIC_SEARCH_WIRKUNGS_ECHO_AKTIV` | off | yes | DSFA addendum V31 (#790); works only together with `danke_knopf` |
| `danke_knopf` | `SEMANTIC_SEARCH_DANKE_KNOPF_AKTIV` | off | yes | DSFA addendum V31 (#791); works only together with `wirkungs_echo` |
| `danke_ohne_konto` | `SEMANTIC_SEARCH_DANKE_OHNE_KONTO_AKTIV` | off | yes | V31 and visitor marker (#495); works only with `danke_knopf` |
| `rangliste` | `SEMANTIC_SEARCH_RANGLISTE_AKTIV` | off | yes | legal OK (wording, DSFA V28, privacy policy) and Punkte on (#793); works only with `punkte` |
| `saal_spruch` | `SEMANTIC_SEARCH_SAAL_SPRUCH_AKTIV` | off | yes | none: public text only, nothing about the person (see "Saal-Spruch" below) |
| `muster_stimmen` | `SEMANTIC_SEARCH_MUSTER_STIMMEN_AKTIV` | off | yes | wording `spielgefuehl-2026-12-23` (or `-11-28`, `-12-09`, `-12-18`) per the legal requirement of 27.11. (in the code), privacy policy sentence shown while on, DSFA V11 addendum; works only with `spielgefuehl_buehne` (see "Spielgefühl as one setting") |

#### Saal-Spruch (Aktion in the UI)

An admin sets a public statement per day that is currently circulating online, optionally with an
occasion title (`anlass_titel`, an emoji plus at most 30 characters, e.g. „❄️ Eis am Windrad“).
Since v1.1.2 the UI calls it „Aktion“ (GLOSSARY.md „Aktion (früher Saal-Spruch)“); switch, paths,
code and table keep the name Saal-Spruch. Card title: „Heute im Netz zur BDK:“ during the BDK
window; otherwise „Heute im Netz: <anlass_titel>“ on the entry's own day, and „Aussage der Woche:“
without an occasion and on the following days of the week.
Table `saal_sprueche` (day in Europe/Berlin, text up to 200 characters, optional `anlass_titel` up to
40 characters since migration `2026-12-12-aktion-anlass.sql`, time of the last change; no personal
data, not even which admin set it), `repositories/saal_spruch_repository.py`,
`services/saal_spruch_service.py` (today's entry cached 60 s; a read error means no Saal-Spruch).

- `GET /api/v1/saal-spruch/heute` (anonymous at the BFF): `{"spruch": "…", "anlass_titel": …}`,
  `{"spruch": null}` without one, `{"spruch": null, "aktiv": false}` while the switch is off (never
  404, the start page asks on every view). `anlass_titel` is set only when the entry is today's. In a week with a released Kontern-Häppchen
  the card is left out unless today's entry has an `anlass_titel` (decision 12.12.2026).
  The frontend skips it while `GET /api/v1/funktionen` reports the switch off.
- `/api/v1/moderation/saal-sprueche` (admin): `GET` lists today and later, `PUT /{datum}`
  `{"text": …, "anlass_titel": …}` sets or replaces a day (not for past days; without
  `anlass_titel` the day has no occasion), `DELETE /{datum}` removes it, `POST /import`
  `{"inhalt": "<YAML>", "uebernehmen": false|true}` reads an Aktionen file (`themen.<key>.{anlass,
  aussage}`, `tage[].{datum, thema, aktion: true}`, at most 256,000 characters, `yaml.safe_load`):
  `false` returns the preview per day (`neu`, `ersetzt`, `gleich`, `vergangen`, `fehler` with a
  hint), `true` sets the days marked `neu` or `ersetzt`. Every other field of the file (links,
  channel texts, groups) is ignored and never stored. Works with the switch off, so the entries are
  ready before switching on. UI: section „Aktionen“ (collapsed) on the admin page „Häppchen“.

#### Short hint line under the search button (`hinweiszeile_kurz`)

`SEMANTIC_SEARCH_HINWEISZEILE_KURZ_AKTIV`, default `false`, public, group Grundfunktionen. On,
the search field shows one line "Ohne Namen gespeichert · Datenschutz" instead of the wording
agreed on 16.11.; "Nach Prüfung können Suchtexte öffentlich werden." folds out behind an info
button and is always part of the field's `aria-describedby`. Condition for switching on: legal OK
on the short wording and on the folded sentence.

#### Probiermodus „Ausprobieren“ (`probiermodus`, Jura file 09.12.2026)

`SEMANTIC_SEARCH_PROBIERMODUS_AKTIV`, default `false`, public, single switch. On, anonymous visitors
find „Ausprobieren“ only on `/login`, under „Noch kein Konto?“ (`login/login-selector.component.html`);
the header shows only „Anmelden“, on desktop and phone (09.12.2026). `/probieren`
(`probierenGuard`: switch effective and not signed in) offers comment, Einwurf, voting and a
Häppchen on invented example data (`probieren/probe-beispiele.ts`, marked „Beispiel“). The pages
send no storing request and no content, not even to `/api/v1/gegenlesen` (only the usual reads
such as `/api/check-session` and `/api/v1/funktionen`; spec `probieren.component.spec.ts`);
comment and Einwurf are kept as Probe in `sessionStorage` under `gutgesagt-probe` without any id
(`probe-speicher.ts`); signing out deletes it. A sticky band under the header, only on the probe
pages (`probe-band.component.ts`; while it stands, `main` uses `overflow: clip` so
`position: sticky` works, `styles.css`) has „Fertig“, which shows the card „noch nicht
veröffentlicht“ at the top of „Meine Probe“ with „Anmelden und behalten“ and „Verwerfen“ (equal)
and the link to `/login#noch-kein-konto`. After sign-in (same tab, also via Keycloak)
`probeNachAnmeldung` sends the person to `/probieren/uebernehmen` once the consent pages are done,
once per sign-in (leaving it is not undone);
each Probe is published (`addCommentary` with the Aussage the person picked by an own click,
the example or a real one, as `statement_text`; an equal existing Aussage is reused; or
`addRawInput`) or discarded by its own click. Going on without Art.-9 consent deletes the Probe.
Legal state: cleared (Jura 09.12.2026, checked with #966 at b07aff8b).

#### Fangkorb als Stapel (`fangkorb_stapel`, Startseiten-Check 13.12.2026)

`SEMANTIC_SEARCH_FANGKORB_STAPEL_AKTIV`, default `false`, public, group Beiträge, single switch (`einzeln`: the Bereichsschalter does not set it).
On, `/fangkorb` shows the Stapel (`fangkorb/fangkorb-stapel.component.ts`, glossary „Stapel“)
instead of the two Arbeitslisten: one card at a time from the already loaded page
(`stapelReihe`: own Einwürfe first (open before destilliert), then foreign destilliert, then foreign open, newest first within each group; after at most 2 foreign destilliert in a row the next foreign open is pulled forward while one is left (`SATZ_IN_FOLGE_HOECHSTENS`, the component keeps the running count across cards; maintainer 13.12.2026); the Plattform chips
apply), the card looks like the one in the list, only larger (Maintainer 16.12.2026): band with stage,
person and age, the shared link row (`shared/fundstueck-linkzeile`, hostname instead of the raw address;
nothing is fetched from the linked site; addresses inside the text are split off in `fangkorb/fundstueck-link.ts`),
one filled button with a soft glow („Satz speichern“ or „Antwort schreiben“), quiet
„Überspringen“ and „Passt nicht“, after three done cards once „Genug für heute?“. Only 1 card is
rendered instead of up to 100. The Satz goes to the same `PUT /rawinput/{id}/draft` as in the
Destillier-Ansicht, but with the button wording `2026-11-20-formular` („Mit dem Absenden …“),
because it is saved with a button, not while typing; „Passt nicht“ only puts the card aside for
this round, in memory; discarding stays in the card menu of the list. What is done or
skipped lives in component memory only. While the Stapel stands it holds the Bühne with rank
`tun` (`imInhalt`), so the Setzling and other
voices do not cover the card; after „Satz speichern“ newly reached Meilensteine appear in a
line of their own below the card, until the next action, and are marked as seen only then
(Sebastian 13.12.2026: „Meilensteine zeigen“). A failed silent reload after an action keeps the
current list. `?tab=` opens the list on that tab. „Alle ansehen“ opens the list as before,
with „Einwerfen“ as outline and tabs, help and chips behind „Filter“. Legal state: cleared
(Jura 13.12.2026: the form wording holds because the hint stands directly above „Satz
speichern“).

#### Fundstück-Feature: Goldnugget und Braunbrocken (Sebastian 17.12.2026)

Every Einwurf has an Art (`raw_inputs.art`, `gold` default, `braun`; `EinwurfArt`), chosen with two
buttons when filing (`addRawInput`, field `art`) and changeable later by the Einwerfer or an admin
(`PUT /rawinput/{id}/art`, Nutzungsbedingungen only, no Art.-9 data). Braunbrocken are never public:
`getRawInputs` and `count` return only Goldnuggets without a signed-in person (the BFF blocks
`/rawinput` for anonymous anyway), the Satz-Feed candidates, the public Fangkorb box on the start page
(`seit_zaehlen`) and `startseite_freigeben` (409) leave them out, and they are never indexed for the
search. `getRawInputs` takes `art` and `themen` (repeatable, the Einwurf-Themen, 422 for unknown ones)
and hides `ignored` ones.

Five Braunbrocken-Wege (`BraunbrockenWeg`). Which Weg a person picks is never stored (Jura
17.12.2026, „C Nur Summen“): only `braunbrocken_wege_summen` (month, Weg, count; no user id, no
Einwurf, nothing finer than the month), cells below `LAGEBILD_AB` (10) and the running month are
not shown (`GET /moderation/braunbrocken-lagebild`, admins; Jura 18.12.2026, M2). The exception is
Antworten: it opens the normal commentary form, so Aussage and Antwort are an ordinary Beitrag
with the person as author (decision 18.12.2026). Log lines on this path carry neither user nor
Einwurf id.
- `GET /rawinput/{id}/wege` (Art.-9 consent like choosing a Weg, 60 per person in 10 min, #1148; the
  frontend does not ask without consent and then shows the five Wege without a recommendation): the recommendation (`domain/braunbrocken_empfehlung.py`,
  a fixed rule without AI behind the protocol `Empfehlungsquelle`, so an own model on own
  infrastructure can replace it, ADR 0005; reasons never say „strafbar“) and up to three answers
  for Übertönen. They come from `antworten_ohne_spuren` in `api/v1/search.py`: the search pipeline
  of `treffer_zaehlen` without tracking, so a Braunbrocken text never reaches search statistics,
  „Suchen ohne Treffer“ or the Vormoderation. Search down: the recommendation still comes.
  Unlike `/weg`, this path carries the Einwurf id and is logged: the access logs show that an address
  opened a Braunbrocken, not which Weg followed.
- `POST /rawinput/weg` (Art.-9 consent), body `{einwurf_id, weg}`: any of the five Wege; adds one to the month's sum. Only the
  first tap per view counts (`zaehlen: false` afterwards), and at most `LAGEBILD_AB - 1` per person and
  month (`wege_monatsdeckel`, built in since 23.12.2026; `utils/tagesdeckel.py`, in memory,
  person and number only; a restart resets it), so one person alone does not lift a cell over the threshold. `ignorieren`: 20 per person
  in 10 min (429). The id is in the body, not the path, and the
  app's nginx writes no access line for this path (`nginx.protokoll.conf`; Jura 18.12.2026, M3), so
  the access log cannot tell who ignored which Braunbrocken. `ignorieren` sets the status `ignored` (only from open or
  destilliert) for everyone, without a person. Melden/Anzeigen are signposts only.
- Weg Antworten (frontend, decision 18.12.2026): after counting, `braunbrocken-wege` navigates to
  `/workflow/add-commentary?von=braunbrocken&themen=<keys>`. Only theme keys travel, never the
  quote; the workflow shows the hint „in deinen Worten“ on the empty Aussage field, preselects the
  themes for a new Aussage and leaves `einwurf` unset, so nothing links the Beitrag to the
  Braunbrocken. Aussage and Antwort are saved in one step by the normal path (Gegenlesen, similar
  Aussagen from the search in the Antwort-auf block, an existing one is reused). There is no
  waiting period and no separate table.
- `POST /rawinput/{id}/herkunft` (Art.-9 consent, switch `fund_als_herkunft`, 404 while off):
  hangs a Goldnugget as „Dazu passt ein Fundstück“ onto an existing Beitrag (`einwurf_ziele`,
  `art='herkunft'`), never „Entstanden aus“ (`zuBeitrag` and the chain only read
  `raw_input_content_links`). `DELETE /rawinput/{id}/herkunft/{content_id}` unlinks it: the person
  who linked or an admin, independent of the switch.

Punkte: a filed Braunbrocken (not discarded) counts with the weight of an ausformulierter Einwurf
in the daily Tun cap (`braunbrocken_je_tag`), once per Fund: ausformuliert later it brings no second
point (#1148); only with the existing Punkte consent; the Antwort
counts as any Beitrag; no point per Weg. Deletion: `einwurf_ziele` goes with the Einwurf
(CASCADE); the delete command and Art.-9 withdrawal clear `einwurf_ziele.created_by`. Migration
`2026-12-17-fundstueck-art.sql`; the tables it drops (`braunbrocken_wege`, `fund_aussagen`) existed
only on the feature branch and were never rolled out, so no data is lost.

#### Kampagnenwort ?k= (preliminary legal assessment 26.11.2026)

The app reads `?k=<word>` once at start (`shared/kampagnenwort.service.ts`), lower case,
`[a-z0-9-]{1,20}`, and keeps it in memory only. Three switches in `services/schalter_service.py`
(the package `k_begruessung`, the single switches `k_gruss` and `k_ankuenfte`), all public, upper
bound default `false`; like every switch they also need the admin value.

| Schalter | Upper bound | Default | Public | Condition for switching on |
|----------|-------------|---------|--------|----------------------------|
| `k_begruessung` | `SEMANTIC_SEARCH_K_BEGRUESSUNG_AKTIV` | off | yes | final legal OK; display only, nothing stored |
| `k_ankuenfte` | `SEMANTIC_SEARCH_K_ANKUENFTE_AKTIV` | off | yes | legal: only arrivals per word and day, never linked to an account or Beitrag; words name only motif, district, kind of place or wave, never a person (Jura file 08.12.2026) |
| `k_gruss` | `SEMANTIC_SEARCH_K_GRUSS_AKTIV` | off | yes | display only, nothing stored |

- `k_begruessung`: for `sticker` and `bdk` the Willkommen line shows a matching greeting
  (`K_BEGRUESSUNG` in `rundgang/rundgang-daten.ts`) instead of "Neu hier?"; same tour, same
  browser entry, same "Ausblenden". Other words change nothing. During the BDK window
  (`bdk_hinweis`, see above) the help section „Mitmachen“ (`#mitmachen`) says where to get an
  invitation link (`BDK_EINLADUNG_HINWEIS`), for everyone, not only with `?k=bdk`.
- `k_gruss`: for words of `SEMANTIC_SEARCH_K_GRUSS_WOERTER` (comma separated, lower case; an entry
  ending in `*` is a prefix, e.g. `m1-*`; no word is in the code) the start page shows one slim line
  below the search field, independent of the Willkommen line and of its browser entry. While the
  switch is effective, `GET /api/v1/funktionen` also returns the list as `listen.k_gruss`
  (`FunktionenService.liste`); the browser compares the word itself, so the word never goes to the
  server for the greeting. Once per page load: closing it or leaving the start page ends it until
  the app is opened again via the link; nothing in browser storage. The list is separate from
  `SEMANTIC_SEARCH_K_WOERTER`, so groups (`g1`) or `sticker`/`bdk` are not greeted twice. To also
  count a greeted word, put it into `SEMANTIC_SEARCH_K_WOERTER` as well; setting that variable
  replaces the default, so repeat the old words. Prefix entries (`m3-*`) only work for the
  greeting; counting needs every word spelled out.
- `k_ankuenfte`: once per page load `POST /api/v1/ankunft` with `{"k": "<word>"}` in the body
  (unknown fields 422), only when `/api/v1/funktionen` reports the switch on; an unknown state
  (older server, failed request) sends nothing, so a mixed rollout cannot produce 401/404. The service counts only words of `SEMANTIC_SEARCH_K_WOERTER` (default
  `vorhut,g1,g2,g3,g4,bdk,sticker,karte,technik`, at most 20 characters each) into `ankuenfte_je_tag`
  (word, UTC day, count; no identifier, account, address or Beitrag), throttled in memory per
  second for all callers together (`SEMANTIC_SEARCH_ANKUNFT_JE_SEKUNDE`, default 20). The
  endpoint does not read the caller; the frontend nginx writes no access line for it
  (`nginx.protokoll.conf`), like `/api/v1/ereignis`. The upstream web server outside this
  repository may still log the page request `GET /?k=<word>` with address and time; the privacy policy
  covers this in „Protokolldateien“ („die aufgerufene Adresse“, Jura file 08.12.2026, J4 c). Counts are
  indicative only: opening the link again counts again (a reload does not: after reading,
  `KampagnenwortService.ausAdresseNehmen` drops `k` from the address with `replaceUrl`, so it also
  never travels in the return URL of a sign-in) and anyone can inflate them within the throttle. Admins see the last 30 days under
  Admin → Übersicht (`GET /api/v1/ankuenfte`, `{"aktiv": false, "tage": []}` while off);
  rows are deleted 365 days after their day (`docs/LOESCHKONZEPT.md`).
- `k_erster_weg` (basic function since 23.12.2026, emergency off `SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV`;
  public; GLOSSARY.md „Erster Weg“; the server counts only together with `k_ankuenfte`,
  because its DSE sentence builds on the arrivals sentence): with a word from `?k=`, the first of these steps per page load
  is reported once via `POST /api/v1/erster-weg` with `{"k": "<word>", "schritt": "<step>"}` in the
  body: `perle_finden`, `perle_ueben`, `perle_mitschreiben` (`WegweiserComponent.waehlen`),
  `gesucht` (`ResultViewComponent`, before the search request), `kopiert` (copy or share,
  `UsageTrackingService.trackContentUsage`), `gepostet` (`gepostetMelden`,
  `gepostetOhneKontoMelden`). `KampagnenwortService.ersterSchritt` keeps in memory that the first
  step is over, even when the switch is off or unknown, so a later step never counts as first.
  The service counts only allow-listed words and known steps into `erster_weg_je_tag` (word, UTC
  day, step, count), throttled with the arrival limiter under its own key; no access line in the
  frontend nginx. Admins see 30-day sums per word and step under Admin → Übersicht
  (`GET /api/v1/erste-wege`, sums below 5 as `null`, shown as „unter 5“; `{"aktiv": false,
  "zeilen": []}` while off). Rows go 365 days after their day.

`meldeweg_sichtbar` (group Grundfunktionen, upper bound `SEMANTIC_SEARCH_MELDEWEG_SICHTBAR_AKTIV`,
default off, public, no condition for switching on: preliminary legal assessment 26.11. without
conditions): "Melden" as a small button at the end of the meta line of every Beitrag card (no extra height);
since 09.12.2026 the only reporting route on the card (the ⋮ menu entry was removed); since 16.12.2026
it is "Hinweis geben" (flag icon) with the choices "Fehler oder Idee zur Verbesserung" (feedback with
category `hinweis` and the content id, `POST /api/v1/feedback`), "Passt nicht zu meiner Suche" (only on
the results page, formerly in the ⋮ menu) and "Verstößt gegen Regeln oder Recht (melden)" (the unchanged
report dialog, `shared/hinweis/`); since 22.12.2026 the entry is "Melden" in the ⋮ menu of the card again, for everyone; the
Aussagekarte has the same "Melden" in its footer, independent of login, and "Kontakt" in the footer link row (until Rundgang 28.11. "Melden &
Kontakt" with a sentence on the reporting route and the function address; now the help dialog explains
"Melden" on the card), linking to the imprint section
DSA-Kontaktstelle (Art. 11/12, with reports under Art. 16; `/impressum#melden`). Display only: the
report dialog and what it stores stay as they are. Because the footer reads the Schalter,
`GET /api/v1/funktionen` is now also requested on pages without cards (imprint, privacy policy);
it stays public, always 200 and shared through the 5-minute cache.

#### Saisons and Gemeinschaftsziel (#782)

Table `saisons` (name, first and last day, goal in Widerspruchs-Wochen; no personal data),
rules in `domain/saisons.py`, `repositories/saison_repository.py` (overlap check under a table
lock, so at most one season runs on any day) and `services/saison_service.py`. The running season
replaces the setting "aktuelle Saison" for teams (`einstellungen_service.aktuelle_saison()`),
whether or not `saison_ziel` is effective (the switch only governs the bar); in a gap between two
seasons the last ended season stays the current one until the next begins, before the first season
the setting applies. New team links get the running or else the next planned season as suggestion
(`einstellungen_service.saison_vorschlag()`, field `saison_vorschlag` of `GET /api/v1/einladungen`,
also used when the admin leaves the season empty); "Meine Teams" does not count teams of that next
season as past. The
count is the sum of the existing weekly numbers of "Ja, gepostet" (`gepostet_wochen`) over the
closed weeks of the season; a boundary week shared by two seasons counts only for the season that
contains its Monday (`domain.saisons.wochen_der_saison`); nothing new is stored.

- `GET /api/v1/saisons/aktuell` (anonymous at the BFF): `{"balken": {name, ziel, erreicht}}`,
  `{"balken": null}` without a running season or below the threshold, `{"balken": null,
  "aktiv": false}` while the switch is off (never 404). Since 13.12.2026 the app shows only `erreicht`
  (no goal, no bar, nothing at 0) and only on Fortschritt (signed in), no longer on the start page. There it
  stands on top for everyone („Gemeinsam gut gesagt“, 15.12.2026); the page waits for it,
  for the Spielgefühl and for the level of the plant together at most `SAISON_WARTEZEIT_MS`; a later (season: or empty)
  answer puts that card at the bottom, so nothing jumps.
- `GET|POST /api/v1/moderation/saisons`, `PUT|DELETE /api/v1/moderation/saisons/{id}` (admins):
  list with state, create, change (running: only goal and end), delete (only before the start).
- Threshold for the public bar: `SEMANTIC_SEARCH_SAISON_ZIEL_SCHWELLE_WOCHEN` (default 3) closed
  weeks in a row with at least `SEMANTIC_SEARCH_SAISON_ZIEL_SCHWELLE_MENSCHEN` (default 25) people
  each, reached once at any time. The privacy notice names these numbers (section „Rückmeldung
  ‚Ja, gepostet‘“, wording by the legal review 25.11.): whoever changes either variable must update
  that sentence in `datenschutz.component.html` in the same change.
- For later building blocks (Rangliste per season): `SaisonService.alle()`, `.laufende(heute)`
  and the dataclass `domain.saisons.Saison` (`id`, `name`, `beginn`, `ende`, `ziel`, `wochen()`).

#### Rangliste per season (#793)

Consent table `rangliste_einwilligung` (yes/no, choice of the display name, wording id, time,
the random Ranglistenname rolled on the first yes and carried into every later row; newest row
counts, every change is a new row), rules in `domain/rangliste.py`, assembly in
`services/rangliste_service.py`. Who is in is decided on every request: newest answer yes, Art. 9
consent and "Punkte und Meilensteine" both valid (one query each for all participants), no
Startkonto. Points are those of ADR 0004
within the days of the running season (`PunkteService.punkte(user, zeitraum)`): usage from
`usage_events` with `entdoppelt` (so only within their retention, `usage_retention_days` while
the cleanup job runs), approvals by the day of their last change, Tun and ratings by their day,
Team-Quest points by their quest week (its Monday within the season, not the Monday they are
credited, so a quest of the last season week still counts for that season).
A season used with the Rangliste should therefore not be longer than that retention, otherwise
usage from its first days drops out near its end. Points that miss a source (Team-Quests not
readable, `Punktestand.vollstaendig`) are used for that request only and not cached, so nobody
sits too low for 120 s. Season points of all participants are cached
in memory once per season for 120 s; one request recomputes (at most 8 people in parallel), the
others wait for it. Neither points nor places are stored.

- `GET /api/v1/rangliste` (signed in; while `rangliste` is not effective 200 with `aktiv: false`
  and nothing asked, never 404; a yes via `PUT` answers 409 then): own answer, random
  Ranglistenname, and for participants the top 10 plus the own place (only from 10 participants)
  and past seasons as own sums (only seasons that started within the retention). With the switch
  `rangliste_fortschritt` and below 10 participants also `fortschritt` `{teilnehmende, ab}` for
  every signed-in person, participant or not: the count only from `ab` (5), else null. If the own points
cannot be computed, the request fails with 500 instead of showing a list without the person.
- `PUT /api/v1/rangliste/einwilligung` `{teilnehmen, mit_anzeigename, wortlaut}`: yes only to the
  current wording and only while the question is offered (else 409); no always, to any known
  wording, also with the switch off or in the Spielgefühl model, where it also records a level
  `rangliste` as `fuer_mich`. Withdrawing the Art. 9 consent or "Punkte und Meilensteine" records
  an earlier yes as no.
- The invitation card (switch `rangliste_einladung_karte`, 10.12.2026) is gone since 14.12.2026:
  switch, `GET /api/v1/rangliste/einladung`, `POST /api/v1/rangliste/einladung/gesehen` and the
  card in the app are removed. The migration `2026-12-16-rangliste-einladung-leeren.sql` deletes
  the old rows of the table `rangliste_einladung` (#1039); nothing writes new ones, the empty
  table stays.

#### Spielgefühl as one setting (switch `spielgefuehl_buehne`)

One question in three levels (`aus`, `fuer_mich`, `rangliste`) replaces the consents "Punkte und
Meilensteine", badge visibility and Rangliste while the switch is effective (`domain/spielgefuehl.py`,
`services/spielgefuehl_service.py`, table `spielgefuehl`: level, choice of display name or random
name, wording id, time, Ranglistenname; newest row counts). The switch is effective only together
with `punkte` (`schalter_service._wirksam`): without points there is no question, and the admin
page must not report it as on. While it is effective, `abzeichen_sichtbar` is not effective
either (no badges at the name). Switching `punkte` off (emergency stop) therefore also selects
the old model; everything that depends on points is off then anyway, only the consent budget
(`einwilligungs_moment`) counts the old answers meanwhile. Switch off: the old model, unchanged.
Switch on: only the new table counts, old answers stay as proof but are neither read nor carried
over, so everyone is asked again. Points ⇔ level ≥ `fuer_mich`; Rangliste ⇔ level `rangliste`
(still only with the switches `punkte` and `rangliste`); badges never at the display name
(`AbzeichenService.abzeichen` empty), only in the Rangliste (`in_rangliste`, computed in the
15-minute cycle for participants). Pair check values and Muster-Hinweise as before for both
levels above `aus` (the wording names them in a sentence below the three levels). The old endpoints for points consent, badge visibility and `PUT /rangliste/einwilligung`
answer `aktiv: false` to reads and 409 to a yes; a no is still recorded (withdrawal). Withdrawals
carry over between the models in both directions, upgrades never: a level answer records an
earlier yes to badges at the name as no (also level `rangliste`, so the badge does not come back
when the switch goes off), below `rangliste` the Rangliste, at `aus` the points consent; a no to
the old points consent records a level above `aus` as `aus`, a no to the old Rangliste caps the
level at `fuer_mich`.

Mutual approvals (switch `muster_stimmen`, upper bound `SEMANTIC_SEARCH_MUSTER_STIMMEN_AKTIV`,
default off, effective only with `spielgefuehl_buehne`; decision of the maintainer 27.11., wording
by the legal review 27.11.). The question always shows the wording `spielgefuehl-2026-12-23`,
independent of the switches (the short version, legal review 17.12., since 23.12. with the Übungen as a
source of points in the introduction; `-12-09` only corrected,
against `-11-28`, where to change the choice: the Datenschutz-Einstellungen in the profile menu,
not „Meine Beiträge“, legal review 09.12.): it names Quest-Punkte and, in the sentence on
Absprachen, mutual approvals; the explicit consent stands once in the footer, the sentence above
„Speichern“ (`speichern_satz`), the short lines per level (`kurzzeilen`, `kurz` per level in the
response; the symbols stay in the app) and the warning at the name choice (`namenswahl_warnung`) are part
of the wording. An answer above `aus` to an earlier wording (`-26`, `-27`, `-11-28`, `-12-09`, `-12-18`)
is asked again softly (`domain/spielgefuehl.py` `neu_fragen`, `GLEICHE_ZWECKE` = only `-12-23`):
`GET` reports the effective level plus `neu_fragen: true` and `bisheriger_wortlaut` (the wording of that
answer, which decides the sentence on what changed, legal review 23.12.), the app names it in one sentence and
shows the question without preselection below it; until then the old answer keeps counting for points,
Rangliste and mutual usage, for `-11-28`, `-12-09` and `-12-18` also for Quest-Punkte and approvals
(`QUEST_WORTLAUTE`, `STIMMEN_WORTLAUTE` are listed on their own). `PUT` accepts a level above
`aus` only with `-12-23`, otherwise 422 „Unbekannter Wortlaut“; the app then reloads the wording
itself and says so. A Zustimmung (`PUT
…/like`, not a dislike) reports a pair check value of its own kind (`zustimmung|…`, same window
key, same table `muster_pruefwerte`) only if both accounts' newest answer is to a wording of `STIMMEN_WORTLAUTE` (`-27` to `-12-23`) at
level `fuer_mich` or above, checked on every report; mutual approvals within seven days give a
Muster-Hinweis of kind `zustimmung` (column `art` of `muster_hinweise`), with the same 56-day
retention. The admin dashboard shows those only while the switch is effective and both accounts
still have such a wording and a valid Art. 9 consent. The daily retention run (`loeschen_im_takt`)
also deletes every Muster-Hinweis whose two accounts no longer both consent (usage: points
consent or Spielgefühl ≥ `fuer_mich`; approvals: `STIMMEN_WORTLAUTE` ≥ `fuer_mich` plus Art. 9), so a hint
written during a withdrawal goes within one run; the dashboard request cleans up the rows it reads
the same way. No effect on points or the Rangliste. `aus` deletes all hints of the person; a
withdrawal of the Art. 9 consent deletes the hints of kind `zustimmung`. Without the switches
`spielgefuehl_buehne` and `punkte` the person does not see the question; a downgrade then keeps
the wording id of the previous answer (`SpielgefuehlService.antworten(widerruf=True)`), so no
consent to a text the person never saw is recorded. `GET /api/v1/funktionen/muster_stimmen/seit`
(no sign-in, always 200) gives the day (German time) the admin value was last switched on, for the
sentence in the privacy policy; `seit: null` while not effective.

Quest-Punkte (Team-Quests, switch `team_quests`) count only for accounts whose newest answer is
to a wording of `QUEST_WORTLAUTE` (`-11-28`, `-12-09`, `-12-18`, `-12-23`) at level `fuer_mich` or above, and only for Beiträge saved since that consent
(`SpielgefuehlRepository.quest_einwilligung_seit`: start of the uninterrupted run of `-28` answers
above `aus`; a change between `fuer_mich` and `rangliste` does not interrupt it, `aus` does).
`PunkteService` passes only those Beiträge to `TeamFortschrittService.quest_tage`, so a quest week
before the consent is never credited afterwards. Quest-Punkte also need `spielgefuehl_buehne`
to be effective (`spielgefuehl_service.quest_einwilligung_seit` returns None without it, legal
requirement of 27.11.): only `-28` carries them, and the privacy policy names them only with that
switch. With `team_quests` or `spielgefuehl_buehne` off the consent is not read at all.

- `GET /api/v1/usage/users/me/spielgefuehl`: level (null = not asked yet), name choice,
  Ranglistenname, wording in button order (community first), one-time badge note; 200 with
  `aktiv: false` without the switches `spielgefuehl_buehne` and `punkte`.
- `PUT …/spielgefuehl` `{stufe, mit_anzeigename, wortlaut}`: level `rangliste` needs the name
  choice (no preset, 422 without); the first time rolls the random name; downgrading takes the
  badges out of the Rangliste immediately. Without the switches only a withdrawal is accepted
  (`aus` always, `fuer_mich` from `rangliste`), an upgrade answers 409. `aus` also deletes the
  Muster-Hinweise naming the person. Withdrawing Art. 9 records a level above `aus` as `aus`.
- `GET /api/v1/usage/users/me/widerrufbar` (signed in, always 200, no switch): the stored
  answers above no/`aus` (Spielgefühl level with its title, old points, Rangliste and badge
  consents, „Team öffentlich am Namen zeigen" via `PUT /api/v1/teams/oeffentlich`, and as
  `team_duelle` every membership with a stored yes to the Duell der Woche, all seasons, also with
  `team_duelle` off or the team set to „nicht ins Duell", via `PUT /api/v1/teams/meine/{id}/duell`)
  with their wording; the privacy settings page, the privacy policy (box `#einwilligung-widerrufen`, signed
  in only) show one "Ausschalten" line each and send the no to the `PUT` endpoints above
  (`einwilligung/widerrufbar.component.ts`, reloads itself with silent requests). Since 01.12.2026
  „Meine Antworten" no longer shows the lines but always links to the privacy settings
  („Spielgefühl und Einwilligungen ändern oder ausschalten") and to „Meine Teams" on Fortschritt.
- `POST …/spielgefuehl/ranglistenname`: rolls a new random name (only with level `rangliste`, else
  409), a new proof row.

## Startup Scripts

### Local Development
- `run-local.bat/.sh` - Starts services locally with PostgreSQL in Docker
- Services run with hot-reload for development

### Docker Development
- `run-docker.bat/.sh` - Starts all services in Docker
- Uses docker-compose.dev.yml

### Utilities
- `mvp/scripts/setup/check-environment.sh/.bat` - Checks prerequisites
- `mvp/scripts/utils/switch-to-docker.sh/.bat` and `switch-to-local.sh/.bat` - Switch the active frontend environment config
- `mvp/scripts/utils/clean-all.sh/.bat` - Removes containers, volumes and build artifacts
- `scripts/safe-commit.bat/.sh` - Handles pre-commit hooks

## Network Architecture

### Local
- Direct connections between services
- No network isolation

### Docker
- Bridge network `mvp_default`
- Service discovery by container name
- Isolated from host network

### Production
- Docker overlay network
- External nginx for ingress
- Internal service mesh

## Security Considerations

### Local/Test
- Locally Direktanmeldung with the example accounts from `managed-users.example.json`; test signs
  in through the Keycloak realm like production
- No TLS (HTTP only)
- Open CORS for development

### Production
- Keycloak SSO authentication
- TLS termination at nginx
- Restricted CORS policy
- Network isolation
- Secrets managed outside this repository

### Known gap: seeding router
- `/api/v1/seeding/*` (`api/v1/seeding.py`) has no auth dependency. It is closed by the BFF
  edge block (`BFF/Proxy/EndpointPolicy.cs`, `Blocked`) and by port 8000 not being published
  on the hosts. `require_admin` would add nothing yet: it trusts `X-Is-Admin`, which anyone
  who reaches port 8000 can set, because the identity headers are not signed (signing is still open).
  **Secure the seeding router once the identity headers are signed.**

## Monitoring & Logging

### Current State
- Basic console logging
- Docker logs for containers
- No centralized logging yet
- Health check of the semantic search service: `GET /api/v1/health` (PostgreSQL, Qdrant,
  disk, memory)
- Betriebskennzahlen of the semantic search service: `GET /metrics` (Prometheus text
  format; requests per route template and status class, search duration; no personal
  data). Blocked at the BFF (`EndpointPolicy.Blocked`), scraped on the internal network
- What is monitored and how: `docs/DEPLOYMENT.md`, "Monitoring"; scraping and alerting
  are run by the operators

### Planned
- OpenTelemetry integration
- Centralized log aggregation

## Build & CI/CD

### Local
- Manual builds
- Hot-reload development

### Test/Production
- Woodpecker checks every pull request on Forgejo (`.woodpecker/ci.yaml`, required status
  for `main`, see `docs/CI.md`)
- Image builds after a green `ci` run: Woodpecker (`.woodpecker/build.yaml` on `main`,
  `release.yaml` on `v*` tags); the GitHub mirror runs no CI
- Container registry at git.verdigado.com (`netzbegruenung-images`)
- Test: runs the floating `:main` tag, rolled out manually by the operators
- Production: pins a release version (`:X.Y.Z`) by digest; how it updates: `docs/DEPLOYMENT.md`, "Updating Production"

## Storage & Persistence

### Development
- PostgreSQL in Docker with local volume
- Data persists between restarts

### Production
- PostgreSQL with persistent volumes
- Backup & restore with rotation (`mvp/scripts/backup/`), scheduled on verdigado's internal infrastructure
- Migrations applied by the semantic service on start (`mvp/backend/postgres-app/migrations/README.md`)
