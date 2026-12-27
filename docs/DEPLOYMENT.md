# 🚀 Deployment Guide – Gut gesagt

This guide helps you deploy Gut gesagt with Docker and `docker compose`.
The test and production environments run on verdigado's internal infrastructure; how they
are operated is documented internally, not in this repository.

We aim for a **clean, reproducible setup** with minimal manual steps.

---

## 📦 What's in the box?

| Component              | Tech              | Purpose                                          |
|-----------------------|-------------------|--------------------------------------------------|
| Frontend              | Angular           | UI served via Nginx                              |
| BFF                   | .NET + YARP       | API Gateway (PROD: with Keycloak authentication) |
| Semantic Search       | Python + FastAPI  | NLP-based semantic search backend                |
| Qdrant                | Vector DB         | Vector embeddings for semantic search            |
| PostgreSQL            | SQL Database      | Application metadata (usage tracking, etc.)      |
| Reverse Proxy         | Nginx             | TLS termination & routing (PROD: external proxy) |

---

## ⚡ Quick Deploy (Local Development)

If you're running locally for development, use Docker Compose:

```bash
cd mvp
docker compose -f docker-compose.dev.yml build
docker compose -f docker-compose.dev.yml up -d
```

Then access:

* Frontend: [http://localhost:8080](http://localhost:8080)
* BFF: [http://localhost:5054](http://localhost:5054)
* Semantic Search: [http://localhost:8000/docs](http://localhost:8000/docs)
* PostgreSQL: `localhost:5433` (for debugging; container listens on 5432)

> All containers run isolated and talk via Docker network.

---

## 🧪 Test System

- 🔗 Frontend: https://gutgesagt-test.netzbegruenung.de
- **Operation:** runs on verdigado's internal infrastructure, like production. Hosts, access
  and the deployment procedure are documented internally, not in this repository.
- **Images:** floating `:main` tag. The test host pulls `:main` by itself every ten minutes
  (systemd timer), so a merge to `main` reaches test about 10 to 30 minutes later, once the image
  build has finished. Database migrations need no manual step: the
  semantic search service applies them on startup, see "Database migrations" below.
  Changes to existing data in Qdrant ship as scripts in `mvp/scripts/manual/` and usually run
  right after the new image goes live; each script's README section gives the order.

---

## 🌻 Production System

### 🌐 Public domains

| Domain                            | Serves                  |
| --------------------------------- | ----------------------- |
| `gutgesagt.netzbegruenung.de`     | Angular Frontend        |
| `bff.gutgesagt.netzbegruenung.de` | .NET API Gateway (BFF)  |

`contentgruen.de` redirects to `gutgesagt.netzbegruenung.de`.

### 🖥 Operation

Production runs on verdigado's internal infrastructure: an external nginx reverse proxy
terminates TLS (Let's Encrypt) and routes the public domains to the frontend and BFF
containers. Server, reverse proxy, compose file, secrets and backup schedule are managed
there; the details are documented internally. `mvp/docker-compose.prd.yml` in this repository
is only a placeholder.

Memory: since #358 the semantic service also loads spaCy (`de_core_news_sm`) and CharSplit
for the Gegenlesen, about 0.5 GB more RAM than before (measured on the dev VM: ~180 MB for the
model, ~350 MB for CharSplit's n-gram table), loaded in the background about two seconds after
start. If the container has a memory limit, raise it accordingly. The Kürzungsvorschlag (#403)
uses the same spaCy model and needs no further memory. Since #405 Lingua adds about 45 MB for
the Sprachhinweis (11 languages, measured in the service image), also preloaded at start. Its
models make the image about 300 MB larger on disk (the wheel ships all languages). Since #387
the NLI-Stufe loads an NLI model (mDeBERTa-v3-base-xnli, fp32) in the background at start
(`SEMANTIC_SEARCH_DIESELBE_AUSSAGE_NLI`, default `an` since #575, as set on test and
production): about 1.2 GB more RAM in use and up to about 2 GB at the peak while loading
(measured on the dev VM, `python -m tests.regression.nli_messen --zeit`), and the image grows by
about 0.55 GB. If the container has
a memory limit, raise it accordingly; `SEMANTIC_SEARCH_DIESELBE_AUSSAGE_NLI=aus` together with
`SEMANTIC_SEARCH_SUCHE_POLARITAET_NLI=aus` (#574, below) and `SEMANTIC_SEARCH_SUCHE_BEZUG_NLI=false`
skips the model and restores the rule before #387. The image also carries a second NLI model, the Bestätiger
(`joeddav/xlm-roberta-large-xnli`, fp32, about 2.2 GB on disk, so the image grows by about that
much). It is only loaded with `SEMANTIC_SEARCH_NLI_BESTAETIGER=true` (default off, and never with
the NLI-Stufe `aus`): then plan for up to about 2.2 GB more RAM (measured locally: peak +1.4 to
+1.6 GB). Check the free memory of the host before switching it on. The polarity penalty of the search
(#574, `SEMANTIC_SEARCH_SUCHE_POLARITAET_NLI`, default `schatten`) uses the same first NLI model,
so no extra memory while the NLI-Stufe is on; with the NLI-Stufe `aus` it loads the model
itself (about 1.2 GB) unless it is `aus` too. In `schatten` each search with a full sentence
adds one background judgement of about 0.3 to 0.45 s CPU: the search itself does not wait, and
the judgement is skipped (counted as `belegt`) when the model is busy, but while it runs, the
NLI-Stufe and the "Antwort auf" filter of other requests wait for it (up to their 3 s and 2 s),
so under load they fall back to the threshold more often. In `an` the search waits for the
judgement (on the shared dev VM median +0.3 to 0.45 s, 95th percentile up to 1.4 s instead of
0.14 s). Measure on the target VM with `tests/regression/suche_messen` before switching to `an`.
The NLI check of the Bezug (`SEMANTIC_SEARCH_SUCHE_BEZUG_NLI`, default `true`) uses the same
model the same way (it loads it itself while the NLI-Stufe is `aus`): each search with a full
statement waits for one judgement of the Aussagen between 0.87 and 0.92 (on the shared dev VM
median +0.07 s, 95th percentile 0.35 s instead of 0.10 s). Together with the polarity in `an`,
a search waits for the model twice in a row, each up to 2 s, so up to 4 s when it is busy.
`SEMANTIC_SEARCH_SUCHE_BEZUG_NLI=false` keeps only the lower limit, without the model.

The Inhaltstor of the search (`SEMANTIC_SEARCH_SUCHE_INHALTSTOR`, default `true`) uses the spaCy
model `de_core_news_sm` that is already loaded at start for Gegenlesen, so it needs no extra
RAM. Until the model is loaded the gate stays open; the search does not wait for it. Runtime
cost on the dev VM: median 145 instead of 139 ms per search. `SEMANTIC_SEARCH_SUCHE_INHALTSTOR=false`
switches it off.

Visitor counting (#446): the semantic service recognises visitors by a daily pseudonym built
from the client address alone (IPv6: its /64; the User-Agent no longer counts since #495,
`utils/besucher_pseudonym.py`). Search events keep this pseudonym only for the running UTC day;
the Löschfristen task compacts closed days into day counters at midnight UTC and at start,
independent of `SEMANTIC_SEARCH_ENABLE_BEREINIGUNGSJOB`. Two preconditions:

- **`X-Real-IP` reaches the semantic service.** nginx sets it, YARP in the BFF passes it on
  (`IdentityHeaderTransformTests` checks that it is not stripped). Without it the service only
  sees its peer, and all visitors count as one person. The header is
  only trustworthy while the BFF and the semantic service are reachable through nginx alone;
  a client that reaches them directly can choose its own address and inflate the person
  counts (the report rate limit relies on the same header).
- **One uvicorn worker.** The daily key lives in the memory of the process. With several
  workers a visitor would count once per worker; a restart counts visitors again on that day.
  The milestone badges (#351, `services/abzeichen_service.py`) live there too: with several
  workers a "no" to visibility or a withdrawn Art. 9 consent would take effect only in one
  process and stay visible in the others for up to 15 minutes.

### 🔑 Login (Keycloak)

Since 20 November 2026 test and production sign in through the own realm „Gut gesagt“ (#429),
with the Netzbegrünung as identity provider; the BFF takes the realm from `Keycloak__Authority`,
and the semantic service creates accounts from Einladungen through the Keycloak admin API.

For a new instance or a rebuilt realm, keep the order of the move: **do not point
`Keycloak__Authority` at a new realm before the Kennungen are migrated**, since every member
gets a new `sub` there. Switch the BFF and enable redemption (`SEMANTIC_SEARCH_KEYCLOAK_*`)
together. Order, realm template, variables and setup steps: `docs/KEYCLOAK_REALM.md`.

The frontend container takes the same realm address as `KEYCLOAK_AUTHORITY` for the link
„Konto verwalten“ in the account menu (`<authority>/account`, the Keycloak Account Console).
Without it the app shows who is signed in, but no link. `KONTO_VERWALTEN=false` switches the link
off while the address stays set, e.g. while the Account Console is disabled in the realm. People
change their mail address there, confirmed by a link to the new address, once the realm enables the
required action „Update Email“ (`docs/KEYCLOAK_REALM.md`, Vorlage).

The Beta-Zugänge (`managed-users.json`, Direktanmeldung) moved into the realm in the same run
as the Kennungen (`--beta-zugaenge`, #488). Test and production run without the file (and should
set `ENABLE_MANAGED_AUTH=false`); the Direktanmeldung stays for the dev stack only. Steps:
`docs/KEYCLOAK_REALM.md`, „Beta-Zugänge umziehen“.

### ✉️ Mail (Meldungen)

#493: Who gives an e-mail address when reporting a Beitrag gets two mails from the semantic
service (Art. 16 (4) and (5) DSA): the Eingangsbestätigung right away, and the decision with the
available remedies once an admin sperrt the Beitrag, dismisses the Meldung or removes the
Beitrag. Texts: `services/meldung_mitteilen.py`; sending: `infrastructure/mail/versand.py`
(SMTP with STARTTLS or TLS only, one connection per mail, 10 s per step; a request waits at most 15 s for its mails, then answers while the sending finishes in the background). The mails carry no text from the Meldung
itself, only the title of a visible Beitrag.

| Variable | Default | Meaning |
|---|---|---|
| `SEMANTIC_SEARCH_SMTP_HOST` | unset | SMTP server. Unset: no mail goes out, admins inform by hand (mailto link in the moderation) |
| `SEMANTIC_SEARCH_SMTP_PORT` | `587` | |
| `SEMANTIC_SEARCH_SMTP_VERSCHLUESSELUNG` | `starttls` | `starttls` or `ssl` (port 465). Nothing else: the service refuses to start with any other value and never sends in plain text; the certificate must match the host name |
| `SEMANTIC_SEARCH_SMTP_BENUTZER` / `_PASSWORT` | unset | SMTP login; without a user no login. The password is a secret |
| `SEMANTIC_SEARCH_MAIL_ABSENDER` | unset | `From` address; required, without it no mail goes out |
| `SEMANTIC_SEARCH_MAIL_ANTWORT_AN` | unset | `Reply-To`; unset, replies go to the sender. The decision mail names a reply as the way to challenge the decision (Art. 20 DSA): set this to the contact address of the legal notice whenever the sender accepts no mail |

The sender domain needs SPF/DKIM for the SMTP server, otherwise the mails land in spam. A failed
mail never undoes a Meldung or decision; the log says `SMTP delivery failed (<error type>)`
without the address. Check after setting the variables: report a Beitrag on the test system with
your own address, then dismiss the Meldung in the moderation; both mails must arrive.

### 🛡 Moderation: objection of an account (Anregungen, #804)

„Widerspruch eines Kontos: in der Moderation nach ‚Gepostet von = <Konto>‘ suchen und alle
Treffer behandeln.“ (Jura 09.12.2026). Today there is no free search by „Gepostet von“: open
the Meldung (or report one yourself) on one Post of that account; the block dialog lists the
related Posts with the same „Gepostet von“ on the same platform (and the same link), tick all of
them. A filter for the moderation is follow-up #982.

### ✉️ Update-Mail

The Update-Mail (GLOSSARY.md, switch `update_mail`) uses the same SMTP settings. The `From`
address stays `SEMANTIC_SEARCH_MAIL_ABSENDER`; its display name becomes „Netzbegrünung e.V. / Gut
gesagt“. Every mail carries `List-Unsubscribe` and `List-Unsubscribe-Post` pointing at
`<SEMANTIC_SEARCH_APP_URL>/api/v1/update-mail/abbestellen`, so the app URL must route `/api/` to
the BFF. Addresses come from the realm at sending time, through the same admin client as
invitations (`SEMANTIC_SEARCH_KEYCLOAK_*`). The admin page says what is missing.

| Variable | Default | Meaning |
|---|---|---|
| `SEMANTIC_SEARCH_UPDATE_MAIL_AKTIV` | `false` | Upper bound of the switch `update_mail` |
| `SEMANTIC_SEARCH_UPDATE_MAIL_GEHEIMNIS` | unset | Key for the unsubscribe tokens (HMAC-SHA256), at least 32 characters, a secret. Changing it invalidates the unsubscribe links of mails already sent (the privacy settings still work) |
| `SEMANTIC_SEARCH_UPDATE_MAIL_ANSCHRIFT` | unset | Name and postal address of the association for the footer, lines separated by `|`, as in the legal notice |

Check after setting the variables: switch on `update_mail` on the test system, tick „Neuigkeiten
per Mail“ in the privacy settings, send a test from `/admin/update-mail` and click its
unsubscribe link.

### 📋 Invitation to the user survey

A link to a survey outside the app; the app only knows the link (GLOSSARY.md,
„Umfrage-Einladung“). No switch and nothing in the database. Without a link nothing is visible.

| Variable | Default | Meaning |
|---|---|---|
| `SEMANTIC_SEARCH_UMFRAGE_LINK` | unset | `https://` address of the survey, passed on unchanged (put no identifiers into it). Anything else counts as unset and logs a warning |
| `SEMANTIC_SEARCH_UMFRAGE_ZEILE_VON` / `_BIS` | unset | First and last day (`YYYY-MM-DD`, German time) of the narrow line after „Ja, gepostet“. Both are needed, at most 35 days, otherwise the line stays off (warning in the log). The first day names the round a browser remembers: a new round needs a new first day. Not a date: the service does not start |

Operating rule: the line should run **at most twice a year**; the code only enforces the 35 days.
Outside the window nothing is stored in the browser, also not after a click on the link in the
menu, on „Über Gut gesagt“ or in the help.

Before setting the link: the survey exists and states its own privacy notice, and the privacy
policy paragraphs have been legally reviewed (they appear with the link).

### 🎚 Schalter: upper bound and admin value (#708)

**Since the switch-over of 27.11.2026** there are only 4 packages (`teams`,
`spielgefuehl_buehne`, `wirkungs_echo`, `k_begruessung`) and single switches; the table is in
`docs/ARCHITECTURE.md`, "Schalter nach dem Umbau". The variables of the removed switches have no
effect any more and can be deleted from the server configuration. Admin values under former names
are ignored: for a package only the admin value under the package name counts. If it is not on,
the whole package is off, even if all former parts were on; if it is already on (the package keeps
the name of its former main switch), the whole package is on at once, including parts that were
off before. Check the admin values of `teams`, `spielgefuehl_buehne`, `wirkungs_echo` and
`k_begruessung` right after the rollout. Four basic functions keep their variable as emergency off
without admin switch (`SEMANTIC_SEARCH_FEEDBACK_GESTOERT_AKTIV`, `..._GEPOSTET_OHNE_KONTO_AKTIV`,
`..._NULL_TREFFER_ANZAHL_AKTIV`, `..._HERKUNFT_PRUEFEN_AKTIV`, since 30.11. also
`..._SUCHE_RUECKMELDUNG_AKTIV`): default `true`, `false` turns the function off. The paragraphs below describe the state before the switch-over where they name a
removed switch.

`SEMANTIC_SEARCH_PUNKTE_AKTIV`, `SEMANTIC_SEARCH_ABZEICHEN_SICHTBAR_AKTIV` and
`SEMANTIC_SEARCH_GEPOSTET_AKTIV` are only **upper bounds** now. A Schalter takes effect only when
its variable is `true` **and** an admin has switched it on in the app (Admin, „Schalter“; stored
in the table `schalter`, every change with time and admin Kennung in `schalter_verlauf`). Without
an entry the admin value is off. Admins can always switch off, but never on above the upper bound
(the API answers 409). Changes take effect without a restart, in other replicas within about 45 s.
An admin value „on“ stays when the upper bound is switched off later: the Schalter is then off, but
if a rollout sets the variable to `true` again, it takes effect without a new admin click. Switch
it off in the app first if it should stay off. The history in `schalter_verlauf` is deleted after
12 months by the Löschfristen task (`docs/LOESCHKONZEPT.md`); the current value stays.
Behaviour change on rollout: a system where a variable is already `true` (for example
`SEMANTIC_SEARCH_PUNKTE_AKTIV=true` on test) has that function **off** after the update until an
admin switches it on. Before switching on Punkte or Abzeichen on production: DSFA decided
(`docs/DSFA.md`, section 7).
`SEMANTIC_SEARCH_HERKUNFT_PRUEFEN_AKTIV` (#759) defaults to `true`, since checking links involves
no personal data; the Schalter is still off until an admin switches it on. Once on, the semantic
service makes outbound HTTP(S) requests to the hosts of the Herkünfte; where egress is
restricted, the list shows them as „nicht erreichbar“.
The growth next to the Bestandszahl on the start page is a basic function since the switch-over of
27.11.2026 (no switch, no environment variable): it only counts public content when asked and
stores nothing.
`SEMANTIC_SEARCH_AUFRUFE_ZAEHLEN_AKTIV` (#761, page views per page and day, counted on the
server from requests the app makes anyway, no visitors) is cleared by Jura 09.12.2026; the privacy
policy shows its sentence while the switch is on.

Schalter marked `oeffentlich` in `SCHALTER` (`services/schalter_service.py`) are readable without
sign-in at `GET /api/v1/funktionen` (#756): the app shows those functions only when they are on.
Their upper bound is **off** by default like every package and single switch (`app/core/config.py`,
`.env.example`): to make one switchable, the server configuration (Salt) sets its variable to
`true`, and the next rollout brings it; the function is still off until an admin switches it on.

**`SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV`** is an emergency off since 23.12.2026 (default on). A
server configuration that still carries `false` from the time it was a switch keeps the first step
counter off; remove that line before the rollout.

**`mehr_auswertung`: once switched on, go back only via the Schalter, never via an older
image.** While it is on, people consent to the wording `2026-12-23`; an older image does not know
it and treats these consents as missing (no contributing or rating until they consent again).

### 🚧 Updating Production

Pull requests are checked on Forgejo by Woodpecker (`.woodpecker/ci.yaml`, required status
for `main`, see [CI.md](CI.md)). After the merge Woodpecker builds the images
(`.woodpecker/build.yaml` and, on `v*` tags, `release.yaml`, each after a green `ci` run, see
[CI.md, "Images and releases"](CI.md#images-and-releases)). The GitHub mirror runs no CI.

Tags (`scripts/image_tags.py`):

- **Push to `main`:** `:main` for all four images, no tag per commit
  (registry space, `docs/CI.md`). The test environment runs `:main` and pulls it by itself
  (see above).
- **Tag `vX.Y.Z`:** `:X.Y.Z` (the tag without its `v`), `:X.Y` and `:latest` for all four
  images. A prerelease (`v1.2.3-rc.1`) only gets `:1.2.3-rc.1`.

Images are pushed into the Netzbegruenung/Verdigado registry:
> https://git.verdigado.com/netzbegruenung-images/-/packages

**How production updates:** production pins a release version (`:X.Y.Z`, by digest), not
`:latest`. The pinned version lives in the operators' configuration repository; Renovate
proposes the next release version there, or the operators change it by hand. Once that change
is merged, production deploys it by itself within about 15 minutes: it first checks that the
test system is healthy, takes a backup, switches, probes the new version and rolls back if the
probe fails. A release tag alone does not deploy anything. `:latest` is still
published for whoever wants the newest release, but nothing in production follows it.

**How open apps and installed PWAs get the new version:** the service worker caches nothing,
`index.html` is served with `no-cache`, so every page load gets the current version. Whoever has
the app open across a rollout keeps the old code until a route needs a chunk the new container no
longer has (404, also from an `@defer` block); the frontend then loads that route once with a
full page load and so gets the new version (`src/app/shared/neue-version.ts`). Before switching it
checks that the browser is online and, where the error names the chunk, that a `HEAD` on it
answers 404 (otherwise, as for Safari and `@defer`, that a `HEAD` on `index.html` answers 2xx;
each check gives up after 5 s); a network error only shows a message. A marker in
`sessionStorage` (only a timestamp) allows at most one automatic reload per ten minutes; while it
stands, or without `sessionStorage`, a notice "Gut gesagt wurde aktualisiert – Neu laden" appears
instead, also for a second rollout within those ten minutes. A `HEAD` answer that was redirected
(captive portal) does not count. State that only lives in memory or in the navigation's `state`
is lost by that one reload: search results, a Destillieren handover, and on the "gespeichert"
page the "Antwort auf" card and the warning that linking failed (`extras.state`). This only hits whoever
navigates there across a rollout; moving it into the address is open.

#### Releases

1. **Only the maintainer sets tags.** Agents and contributors propose, they do not tag.
2. **Version scheme:** `v0.x` releases until the public launch: `v0.8.0` first, for the move
   of production, `v0.9.0` at the internal launch, `v1.0.0` at the public launch,
   [SemVer](https://semver.org/) after that. No release candidates (`-rc`): production only
   takes release versions.
3. **Release pull request:** before tagging, one pull request prepares the release.
   - **No version change in `package.json`:** the release build passes the tag to the
     frontend image (build argument `APP_VERSION`), and the footer shows it. Builds of `main`
     show „main · <commit>“ instead of a version; local builds show the `package.json`
     version.
   - **Change list:** draft the text of the Forgejo release and show it in the description of
     the release pull request, so it is reviewed with it. The change list lives only in the
     Forgejo release, not in a file in the repository. Draft it with
     ```bash
     git fetch origin --tags
     scripts/changelog.sh origin/main             # since the previous v* tag
     scripts/changelog.sh origin/main <commit>    # first release, or a different start
     ```
     The script lists the merged pull requests on `main` (linked, grouped by their Conventional
     Commits prefix into Breaking Changes, Neu, Behoben, Sonstiges), the new migrations and the
     new scripts in `mvp/scripts/manual/`. It recognises a breaking change only by the `!` in the
     PR title (`feat!:`), not by a `BREAKING CHANGE:` footer, and links any commit on `main`
     whose subject ends in `(#N)` as pull request N. Review the draft and add, in a section
     „Ablauf beim Ausrollen“ above the generated list, the operational steps it cannot know: which
     scripts in `mvp/scripts/manual/` must run and in which order, renames that need action per
     environment, new settings, more memory.
   If `main` moves while the pull request is open, merge it in and draft the list again, so
   that it covers everything up to the tag except the release pull request itself.
4. **Tag on Forgejo:** set the tag on the merge commit of the release pull request on `main`
   on Forgejo, not on a later commit: later pull requests belong to the next release. Woodpecker
   runs `ci` and then `release` for the tag. Check that the run is
   green and the `:X.Y.Z` tags exist in the registry before announcing the release.
5. **Forgejo release:** create the release to the tag on Forgejo (Releases on the Forgejo
   repository) and paste the reviewed draft from the release pull request. `scripts/changelog.sh
   vX.Y.Z` shows the tagged range for a last comparison; for the first release give the start
   as well (`scripts/changelog.sh v0.8.0 fae44b4b`, the commit of the former `v1.1.0`).

For urgent deployments, ask in the project channel (see below).

---

## 🗄 Database migrations

The SQL migrations in `mvp/backend/postgres-app/migrations/` are part of the semantic search
image (`/migrations`). On every start, after creating missing tables and before accepting
requests, the service applies each migration that is not yet recorded in the table
`migrationsprotokoll`, ordered by file name without `.sql`. Each migration and its record are
committed in one transaction, so a migration recorded there never runs again.

What this means for a rollout:

- **Nothing to apply by hand.** Rolling out a new image is enough, in test and production alike.
  The service starts serving only after its migrations are in.
- **A failing migration stops the start.** It is rolled back and recorded as `fehlgeschlagen`;
  later migrations do not run. A migration waits at most 30 s for a lock, or less if it sets
  its own `lock_timeout`. The container exits; with a restart policy (the dev stack uses
  `restart: unless-stopped`) Docker starts it again, which retries the migration. Without one,
  start it again by hand. A migration that failed on a lock succeeds on a later attempt once
  the lock is free. If it keeps failing, the service log names the migration and the type
  of the error (not its message, which can carry values, #422); the first line of the
  message is in `migrationsprotokoll.fehler`. The failed migration leaves no trace in the
  database; migrations committed before it in the same start stay in. Before rolling back
  to the previous image, check that it works with them.
- **`VACUUM FULL` after the `COMMIT`** of three older migrations runs separately and waits at
  most 30 s for its lock. If it fails, the migration stays committed (`nachlauf_offen`), the
  service starts anyway and retries only the `VACUUM FULL` on its next start.
- **First start with this mechanism on an existing database:** migrations applied by hand
  before are not in the table yet. The repeatable ones run once more (seconds, brief table
  locks), the three non-repeatable ones are recognised by their effect and recorded as `erkannt`
  without running.
- **A new migration needs a new semantic search image.** The files are baked into it. Every
  push to `main` rebuilds all images (`.woodpecker/build.yaml` has no path filters), so a
  merged migration lands in `:main` of that image; release tags build all images too.
- **After restoring a backup** the table holds the state of the backup. `restore.sh` restarts
  the semantic search service, which then applies the migrations added since; after a restore
  by other means, restart it yourself.

Check the state with
`SELECT name, status, zeitpunkt, fehler FROM migrationsprotokoll ORDER BY name;`.
Details, the manual fallback and the convention for new migrations:
[`mvp/backend/postgres-app/migrations/README.md`](../mvp/backend/postgres-app/migrations/README.md).

### Qdrant: named vector (#395)

Since #395 the service keeps its embedding as the named vector `e5_base`, so that another
model can get its own vector next to it later. A new collection is created that way; an
existing one from before keeps its unnamed vector until the script below changes it.
Until then the service searches the old collection as before (it logs a warning on start).
Qdrant cannot rename a vector: the script copies all points with their vectors (no new
embeddings) into `<collection>_e5_base` and turns the old name into an alias for it.
Backups, restores and the other scripts keep using the old name.

Once per environment:

1. Take a backup (`mvp/scripts/backup/backup.sh`, includes the Qdrant snapshot).
2. Roll out the image with #395.
3. Run `mvp/scripts/manual/vektor_benennen.py` without `--ausfuehren`; it only counts.
4. Run it with `--ausfuehren`, at a quiet time: what is written to Qdrant while the copy runs
   can get lost (a changed number of points aborts the run without changes).
5. Restart the semantic search service right after the script has finished
   (`docker restart gutgesagt-semantic-search`). Until then it uses no vector name, so every
   search and every new or changed Beitrag fails. Not during the run: a service that starts
   while the old name is gone creates an empty collection under it. If the run aborts, run it
   again; it replaces a half copy or sets only the missing alias.

Commands are in [`mvp/scripts/manual/README.md`](../mvp/scripts/manual/README.md). Way back:
restore the backup from step 1 and restart the service. The restore goes through the alias into
`<collection>_e5_base` (checked against Qdrant 1.18.2), and the image with #395 works with
both vector layouts. To change it again after that, run the script again: it copies into
`<collection>_e5_base_2`, moves the alias in one step and only then deletes the restored
collection.

---

## 🔧 Maintenance Tasks

### Cleanup Docker Resources

```bash
# Check disk usage
df -h
docker system df

# Remove unused images (careful!)
docker image prune -a --filter "until=24h" -f

# Remove all unused resources
docker system prune -a --volumes -f
```

### Backup and Restore System

Gut gesagt uses an automated backup system that backs up both Qdrant vector data and PostgreSQL metadata.

**First-time setup:**

No setup script is required — `backup.sh` creates `/opt/gutgesagt-backups/{daily,weekly}/`
(override with `BACKUP_ROOT`) on first run. Schedule it with cron; in the test and production
environments the schedule is part of verdigado's internal infrastructure.

**Create backup:**
```bash
cd mvp/scripts/backup
./backup.sh
```

**Restore from backup:**

Paths are resolved relative to `BACKUP_ROOT` (default `/opt/gutgesagt-backups/`):
```bash
cd mvp/scripts/backup
./restore.sh daily/latest                    # Latest daily backup
./restore.sh weekly/latest                   # Latest weekly backup
./restore.sh daily/backup_YYYYMMDD_HHMMSS    # A specific backup
```

**Test backup/restore:**
```bash
cd mvp/scripts/backup
./test-backup-restore.sh
```

**What gets backed up:**
- ✅ Qdrant vector database (content embeddings)
- ✅ PostgreSQL application database (usage tracking, metadata)
- ✅ Backup metadata with checksums for integrity verification

**Storage location:**
- Backups are stored in `/opt/gutgesagt-backups/{daily,weekly}/` on the host
- Runs on Sunday additionally produce a weekly backup
- Automatic rotation keeps the last 7 daily and 4 weekly backups
  (`KEEP_DAILY` / `KEEP_WEEKLY` at the top of `backup.sh`)
- Each backup includes: `qdrant_snapshot.tar`, `postgresql.sql`, `metadata.json`

**Important notes:**
- Restore is a destructive operation - always confirm before running
- For remote admin access: Qdrant dashboard at `http://localhost:6333/dashboard` (localhost-only for security)
- See `mvp/scripts/backup/README.md` for detailed documentation

### View Logs

```bash
# All services
docker compose logs -f --tail=100

# Specific service
docker compose logs gutgesagt-bff -f --tail=50
```

---

## 🧯 Troubleshooting

### Nothing loads?

```bash
# Check container status
docker compose ps

# Check logs for errors
docker compose logs -f

# Test internal connectivity
docker exec gutgesagt-bff curl http://gutgesagt-semantic-search:8000/api/v1/health
```

### Reverse proxy or TLS issues?

In the test and production environments the reverse proxy and the TLS certificates are part
of verdigado's internal infrastructure. Report problems there in the project channel (see
below).

### PostgreSQL connection issues?

```bash
# Check if PostgreSQL is running
docker exec gutgesagt-app-postgres pg_isready

# Connect to database
docker exec -it gutgesagt-app-postgres psql -U app_user -d gutgesagt_app
```

---

## 📈 Monitoring

What the application provides so that test and production can be monitored. Scraping,
alert rules and alert routing are run by the operators, outside this repository.

| What | Where | Healthy when |
|---|---|---|
| Frontend reachable | `GET /` on the frontend (nginx) | 200 |
| BFF reachable | `GET /api/check-session` on the BFF; answered by the BFF itself, without a backend call | 200 (also for visitors; the JSON field `isAuthenticated` says whether logged in) |
| Semantic search reachable | `GET /api/v1/health` on the semantic search service, checked directly on the internal network | `status` in the JSON is `healthy` (`degraded`: disk or memory above 90 %; `unhealthy`: PostgreSQL or Qdrant unreachable, or one of the checks failed; above 80 % is only a `warning` in the check and leaves `status` at `healthy`). The endpoint always answers 200, so read the field |
| Error rate (5xx) | `GET /metrics`, counter `gutgesagt_http_requests_total{status="5xx"}` | low share of all requests |
| Search response time | `GET /metrics`, histogram `gutgesagt_search_duration_seconds` | quantiles from the buckets |

`/metrics` on the semantic search service uses the Prometheus text format:

- `gutgesagt_http_requests_total{method, route, status}`: requests per HTTP method, route
  template (`/api/v1/usage/content/{content_id}/usage`, never the path with the ID in it;
  `unmatched` for paths without a route and for requests the rate limit rejects before
  routing) and status class (`2xx` ... `5xx`).
- `gutgesagt_search_duration_seconds`: duration of `POST /api/v1/search/searchByText`.
- **No personal data:** no Kennung (account ID), no search text, no session. The labels are the
  method, the route template and the status class, nothing taken from headers or bodies.
  `tests/unit/api/test_betriebskennzahlen_suche.py` checks this after a search by a
  signed-in test person through the real router and middleware.
- The values live in the memory of the process (the service runs with one worker) and
  start at zero after a restart; alert on rates, not on absolute values.
- **Not reachable from outside:** the BFF forwards every path to the semantic search
  service, `/metrics` is therefore listed in `EndpointPolicy.Blocked` and answers 404 there,
  signed in or not. Scrape the service directly on the internal network.

Disk, RAM and container restarts of the hosts come from host monitoring, not from the
application. `/api/v1/health` also reports disk and memory, but only as seen from the
semantic search container. Through the BFF (`/api/v1/health` there, reachable without login)
only `status` and `timestamp` come back, never the individual checks or a connection error;
`/api/v1/stats` (internal Qdrant address, number of voters, last backup) is blocked at the BFF
like `/metrics` and answers 404. The same holds for the interface description of the semantic search
service (`/docs`, `/redoc`, `/openapi.json`); read it at the service itself while developing.

**Response headers.** The frontend nginx (`nginx.conf`) and the BFF set
`X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`,
`X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin` on every response they
write (not on a 500 the BFF's web server sends itself after an unhandled exception).
`Strict-Transport-Security` comes from the reverse proxy in front of both. In `nginx.conf`
every `location` with its own `add_header` repeats the four lines, because nginx inherits
`add_header` only into blocks without one (`scripts/tests/test_nginx_schutzkopf.py`).

---

## 🔮 What's next?

* Unified test/prod deployment via GitOps
* Migration to Kubernetes (long-term)

---

## 🤝 Need help?

Questions about deployment and requests for test-system or production access go in an issue on
[Forgejo](https://git.verdigado.com/Netzbegruenung/gutgesagt/issues); without Forgejo access,
see [CONTRIBUTING.md](../.github/CONTRIBUTING.md#repository). Security vulnerabilities: see
[SECURITY.md](../SECURITY.md).

---

## 💚 Thanks

This system is built to support digital democracy and collaborative communication.
Thanks for helping make it more stable and useful!

---

*Last updated: 2026-10-29*
