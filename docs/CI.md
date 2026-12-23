# CI on Woodpecker

Every pull request on Forgejo runs the pipeline `.woodpecker/ci.yaml` (workflow `ci`) on
verdigado's Woodpecker. It checks what `scripts/check.sh` checks locally; the integration
tests run only on `main` (when the push reaches them), on tags and manually (see
[Integration tests on main only](#integration-tests-on-main-only)). Its status
`ci/woodpecker/pr/ci` is required before a merge into `main` once a person has completed the
[setup](#setup-by-a-person).

After the merge, `.woodpecker/build.yaml` and, on `v*` tags, `release.yaml` build the images
(see [Images and releases](#images-and-releases)); a tag on a commit that `main` has already
tested and built neither tests again nor rebuilds the backend images (see
[Releases without a second test run](#releases-without-a-second-test-run)). Every night `.woodpecker/nacht.yaml`
measures search quality against the real model (see [Nightly run](#nightly-run)).
`.woodpecker/ci-image.yaml` builds the images the pipeline itself can run in, with the Python
packages, the models and `node_modules` already installed (see [CI images](#ci-images)). The
GitHub mirror runs no CI.

## What runs

| Step | Image | Runs |
|---|---|---|
| `tag-vorpruefung` | `node:22` (as `retired-words`) | tags only: `scripts/main_images.py pruefen`; if this commit passed `ci` on `main`, the steps below end green at once (see [Releases without a second test run](#releases-without-a-second-test-run)) |
| `retired-words` | `node:22` (frontend Dockerfile; has git and python3) | `check.sh --schritt retired-words`, lines added since the branch left the target branch, and the old words in the visible texts of the whole frontend (`scripts/sichtbare_woerter.py`, list `scripts/sichtbare-woerter.txt`); pull requests only (push, tag and manual runs have no target branch) |
| `python-installieren` | `gutgesagt-ci-python:latest` ([CI image](#ci-images) on `python:3.13-slim` of the semantic-search Dockerfile) | `scripts/ci-installieren.sh python`: venv at `mvp/backend/semantic-search-service/venv`, `requirements.txt` (only a link to the packages of the [CI image](#ci-images) when they match) |
| `frontend-installieren` | `gutgesagt-ci-node:latest` (CI image on `node:22`) | `scripts/ci-installieren.sh frontend`: `npm ci` in the frontend directory, once for the two frontend steps (or a link to the `node_modules` of the CI image) |
| `lint` | `gutgesagt-ci-python` | `check.sh --schritt lint`: Ruff and Black with the versions pinned in `requirements.txt` |
| `bff` | `mcr.microsoft.com/dotnet/sdk:9.0` (BFF Dockerfile) | `check.sh --schritt bff` with `CHECK_OHNE_DOCKER=1` |
| `unit` | `gutgesagt-ci-python` | `check.sh --schritt unit`: Python unit tests and `scripts/tests/`, each with two pytest-xdist workers (`CHECK_WORKER=2`; locally four) |
| `frontend-build` | `gutgesagt-ci-node` | after `unit`: `check.sh --schritt frontend-build` (`ng build --configuration production`, for the budgets of the image build) with `NG_BUILD_MAX_WORKERS=2` |
| `frontend` | same | after `frontend-build`: Chromium from Debian (`scripts/ci-chromium.sh`, already in the CI image), `check.sh --schritt frontend` (Karma tests) with `CHECK_OHNE_SOURCEMAPS=1` (`ng test --source-map=false`) |
| `integration` | `gutgesagt-ci-python` | push to `main` when it changes files the integration tests read, tags and manual runs only, never in pull requests (see [Integration tests on main only](#integration-tests-on-main-only)): after `frontend`, `check.sh --schritt integration` with `INTEGRATION_STACK_PFLICHT=1` against the services below, with two pytest-xdist workers |
| `ci-bericht` | `python:3.13-slim` | red pull-request runs only, see below |

Services (started only when `integration` runs, same `when` without `status`): `qdrant`
(same version as the compose files, `entrypoint: /qdrant/qdrant`; without the absolute path the service does not start) and `postgres` (base image of
`mvp/backend/postgres-app`). The integration step reaches them through `QDRANT_URL` and
`POSTGRES_TEST_DATABASE_URL`, after `scripts/ci_dienste_warten.py` has waited (up to two
minutes) until both accept connections; the throwaway container of the suite is not used, the runner
has no Docker socket. There is no BFF either: the tests in `tests/integration/api/`, which need
the dev-stack BFF, skip in CI (`CI` set) instead of failing, and show up in the `SKIPPED` lines.
A hanging integration test fails instead of stalling the step: every test session has
`lock_timeout` 60 s and `statement_timeout` 120 s (`tests/integration/postgres.py`), a test
running over 5 min dumps the stacks of all threads (`faulthandler_timeout`), and `check.sh` stops
the whole step after `INTEGRATION_ZEITLIMIT` (default 25 min). Before that, main pipeline 1257
sat silent for 46 min until it was cancelled.
The BFF step works the same way: `dotnet restore` runs on its own with its normal output, a
test hanging over 5 min aborts the run with its name (`--blame-hang-timeout`), and `check.sh`
stops the step after `BFF_ZEITLIMIT` (default 15 min). Before that, main pipeline 2228 sat
silent in `bff` for 1 h until Woodpecker cancelled it.
The same holds for `test_webserver_protokoll.py`, which starts nginx in a container. The
app database the code under test would open (`localhost:5433`, the dev stack) does not exist
in CI either: tests replace the repositories that need it (`tests/conftest.py`), and in unit
tests a fixture blocks `get_app_database()` (`tests/fixtures/ohne_app_datenbank.py`).
The CI image of the unit step (on `python:3.13-slim`) has no git: tests that call a program ask for it
with `programme.noetig` (`scripts/tests/programme.py`) and skip in CI when it is missing; locally
a missing program is an error.

Rules the pipeline keeps, checked by `scripts/tests/test_woodpecker_ci.py` (part of
`check.sh`):

- **One source for versions.** Woodpecker cannot read a Dockerfile, so the images appear a
  second time in `ci.yaml` and in `Dockerfile.ci`, whose CI images build on them. The test fails if they differ from the Dockerfiles, the
  compose files or the SDK image `check.sh` uses for
  the BFF. When raising a version, change all of them.
- **One source for commands.** Each step calls `check.sh --schritt <name>`, one pipeline step
  per step of `check.sh` (the test compares the names). Only the preparation a working tree
  already has locally stays out of `check.sh`: the venv (`python-installieren`), `npm ci`
  (`frontend-installieren`), both through `scripts/ci-installieren.sh`, and Chromium for the
  frontend (`scripts/ci-chromium.sh`). `check.sh` installs nothing, so it needs no
  knowledge of the CI images. `CHECK_VOLL=1`
  makes `check.sh` print the full output instead of its summary lines.
- **No path filter on the workflow.** A skipped workflow reports no status, and the
  required status then blocks the pull request. Filters only per step, and only so that
  `ci` still reports (see [Path filters](#path-filters)).
- **Events:** `pull_request`, `push` on `main`, `tag` and `manual`. Without `manual`,
  "Run pipeline" in the Woodpecker UI filters the workflow out.
- The clone step fetches the full history and the target branch (`fetch-target-branch`),
  so `retired-words` can find where the branch started.

**Staggered steps.** The runner is shared with the other pipelines of the Woodpecker
instance. With the heavy steps side by side, on 13.11. its memory ran out and many pipelines
were cancelled together. So the four heavy steps (three in pull requests, without
`integration`) run one after the other, never two at once, in one chain of `depends_on`;
the light ones (`retired-words`, `bff` and the two installations) run alongside, and `lint`
after `unit`, next to `frontend-build` (both may write to the venv, see
[CI images](#ci-images)).
The chain goes shortest first, so a quick failure shows early: `unit` (about 1.5 min, 1:35 measured
locally on 20.12. with 2 CPUs),
`frontend-build`, `frontend` (Chromium and Karma), `integration` (loads the embedding model,
the longest). Each of the four also runs when the run is already red
(`status: [success, failure]`): Woodpecker's default skips a step once any step has failed,
so an early red light step would skip `unit`, and a red `unit` would leave `ci-bericht`
without the results after it. A failed installation therefore makes the heavy steps that
need it red as well. A run takes longer than with the
steps in parallel; that is the price of not running the host out of memory.
`scripts/tests/test_woodpecker_ci.py` checks the chain and the settings below.

- `unit` runs pytest with two xdist workers in CI (`CHECK_WORKER=2`), four locally (`-n`;
  `CHECK_WORKER=0` runs serially). Every worker collects the tests itself, so parametrized
  test IDs must not contain random values such as `uuid4()`, otherwise xdist aborts with
  "Different tests were collected".
- `integration` runs with two xdist workers, whole files per worker (`--dist loadfile`;
  `CHECK_WORKER=0` runs it in one process). Each worker loads the embedding model once
  and keeps its two torch threads (`tests/integration/conftest.py`); every test starts on a
  clean schema, every worker has its own Qdrant collection. Measured on 14.12. in the CI image
  with 2 CPUs: 9:35 min serially, 5:28 and 5:33 min with two workers; peak memory of the
  container 0.9 GB serially, 2.0 GB with two workers. On 20.12. (dev image, 2 CPUs, two
  workers) 6:29 min before and 3:12 min after two changes: the repeatable migrations are
  checked on one database instead of one each (`test_migrationen.py`), and tests on the full
  model share one schema per worker that is emptied between tests instead of running
  `create_all` each (`modell_datenbank`, see the
  [testing guide](../mvp/backend/semantic-search-service/app/tests/TESTING_GUIDE.md)).
  More workers would load the model once more each. Locally without
  `POSTGRES_TEST_DATABASE_URL` each worker starts its own throwaway PostgreSQL container. On the runner the step took about 19 min of the 26 to 30 min of a
  `main` run (status times 10.–13.12., `main` minus pull-request runs).
- `frontend-build` sets `NG_BUILD_MAX_WORKERS=2`: `@angular/build` otherwise starts
  min(4, cores - 1) worker threads for the JavaScript transformer and Sass
  (`src/utils/environment-options.js`). `frontend` runs `ng test --source-map=false`
  (`CHECK_OHNE_SOURCEMAPS=1`): the same specs, but stack traces of a failing spec point
  into the bundle instead of the `.ts` file; rerun it locally for the mapped trace.
- `frontend` and `frontend-build` share one `npm ci` (`frontend-installieren`). Steps share
  the workspace, so only one step may run `npm ci` there; a second one would delete
  `node_modules` under the other step (`scripts/tests/test_woodpecker_ci.py` checks it).
  Angular switches its build cache off only for `CI=1` or `CI=true`
  (`@angular/build`, `normalize-cache.js`); Woodpecker sets `CI=woodpecker`, so the cache
  is on and starts empty in the fresh workspace, except for the copy from the CI image in
  pull requests (see [Angular cache](#angular-cache)).

**Path filters.** In pull requests a step drops out when every changed file of the pull
request lies in parts of the repository it does not read. Woodpecker asks Forgejo for the
files of the pull request (the whole diff against the target branch, not only the last
push) and checks them against `path.exclude`: the step is skipped only if all files match.
Anything not listed, `.woodpecker/`, `scripts/check.sh` and the other shell scripts, the
documentation and `mvp/config/` therefore run everything. If Forgejo returns no file list,
everything runs too (`on_empty`). Tags and manual runs always run every step; a push to
`main` runs every step except `integration` and its services when the push changes nothing the
integration tests read (see [Integration tests on main only](#integration-tests-on-main-only)).

| Step | Skipped when only these change |
|---|---|
| `frontend-installieren`, `frontend-build`, `frontend` | `mvp/backend/**`, `mvp/scripts/**`, `scripts/**/*.py` |
| `lint` | `mvp/frontend/**`, the BFF (`mvp/backend/BFF/**`, `BFF.Tests/**`, `GutGesagt.sln`) |
| `bff` | `mvp/frontend/**`, `mvp/backend/semantic-search-service/**`, `mvp/backend/postgres-app/**`, `mvp/scripts/**`, `scripts/**/*.py` |
| `retired-words`, `python-installieren`, `unit` | never |
| `integration` | never runs in pull requests; on a push to `main`, see [Integration tests on main only](#integration-tests-on-main-only) |

- `python-installieren` and `unit` always run: unit tests and `scripts/tests/` also read
  frontend and BFF files (CSS variables, unused endpoints, profile pictures, ...), so a
  frontend-only change can turn them red.
- A step that `when` filters out is not part of the pipeline at all. Woodpecker rejects
  a pipeline in which a step depends on a missing step, unless the dependency is marked
  `optional: true` (Woodpecker 3.15 and later). So `integration` depends on `frontend`
  optionally (without it, it waits for `unit`), and `ci-bericht` lists every filtered
  step as optional; `integration` is not in its list at all, since the report only runs in
  pull requests, where `integration` never runs. Skipped steps do not make the run red;
  `ci-bericht` lists them under
  "Nicht gelaufen".
- `scripts/tests/test_woodpecker_ci.py` replays Woodpecker's filtering for typical
  pull requests and checks that the heavy steps never overlap and no dependency is missing.

**No light runs for WIP pull requests.** A lighter pipeline while the title starts with
"WIP:" was considered and dropped. Editing the title or a label makes Woodpecker 3.20
start a run with the event `pull_request_metadata`, and its status context is
`ci/woodpecker/pull_request_metadata/ci`, not the required `ci/woodpecker/pr/ci`. The
required status would stay green from the light run, and the full run after removing
"WIP:" would not be required for the merge. An empty push after removing "WIP:" would
fix the status but depends on nobody forgetting it.

## Placeholders before a release

On tags only, the step `release-platzhalter` runs `scripts/release_platzhalter.py`: it fails
while „[Datum des Einspielens]“ still stands in the privacy policy or in
`docs/LOESCHKONZEPT.md`. The release pull request for v0.9.0 replaced the last one with the
day of the production rollout; the step stays as a guard in case the placeholder comes back.
For the tags in `STICHTAG_TAGS` (releases whose pull request sets the dates of the legal texts
to the production day, so far `v0.9.0`) it also fails when the „Stand“ of the privacy policy or
a „Wer vor dem …“ date in the privacy policy or `docs/LOESCHKONZEPT.md` lies before the day of
the tag run: a tag set a day later than planned would otherwise ship a privacy policy naming a
day on which nothing was rolled out. Later releases leave those dates alone. Locally:
`python3 scripts/release_platzhalter.py --tag v0.9.0 [--stichtag YYYY-MM-DD]`.
Pull-request and `main` runs skip it.

## Integration tests on main only

Decided on 14.11.: `integration` runs on a push to `main`, on tags (`release.yaml` waits for
`ci`, so no release skips them; a tag on a commit that passed them on `main` does not run them
again, see [Releases without a second test run](#releases-without-a-second-test-run)) and on
"Run pipeline", never in pull-request runs. The
services `qdrant` and `postgres` have the same `when` and do not start in pull requests
either. Pull-request runs lose their longest step (several minutes on the shared runner,
loading the embedding model).

- **The price:** a pull request can be green and still break the integration tests on
  `main`. Then a red `main` takes precedence over new work: fix it first (or revert), and
  check `ci/woodpecker/push/ci` after every merge; nothing reports a red `main` by itself.
  As long as `main` is red, `build.yaml` (it waits for `ci`) builds no images, so nothing
  new reaches test or production.
- Whoever wants the integration tests before the merge runs them locally
  (`bash scripts/check.sh --schritt integration`, or `--geaendert`, which picks them when
  the changes reach them) or starts "Run pipeline" on the branch.
- Woodpecker 3.20.1 (`pipeline/frontend/yaml/compiler/dag.go`): a step that `when` filters out
  is dropped together with every optional dependency on it; a missing required one rejects
  the pipeline. Nothing depends on `integration`, so pull requests lose only that step.
  Services are filtered by the same `when` (`compiler.go`, services stage).

**On `main` only when the push reaches them.** Decided on 20.12.: a push to `main` runs
`integration` (and starts `qdrant` and `postgres`) only when at least one changed file lies
outside `OHNE_INTEGRATION` in `scripts/main_images.py`, the same list as `path.exclude` in
`ci.yaml` (`scripts/tests/test_woodpecker_ci.py` keeps both equal). The list holds what the
integration tests do not read: the frontend sources (`src/app/`, styles, `public/`, `e2e/`,
`angular.json`, `package*.json`, `tsconfig*.json`), the BFF code (`*.cs`, `*.json`, `*.csproj`,
`BFF.Tests/`, `GutGesagt.sln`), `docs/`, `blog/`, `keycloak-theme/` and Markdown files at the
root. The Python service, `postgres-app` (migrations), `mvp/scripts/` (SQL scripts the tests run),
`scripts/`, `.woodpecker/`, every Dockerfile and compose file, the frontend's nginx
configuration and `src/index.html` (read by the nginx tests), and anything not listed run
`integration`. Of the last 40 merges before 20.12., 20 changed only listed files.

- **Which files Woodpecker sees on a push.** Woodpecker 3.20.1 (`server/forge/forgejo/helper.go`,
  `getChangedFilesFromPushHook`) joins the files of every commit in Forgejo's push webhook and
  of the head commit. Forgejo 17 (`modules/git/commit.go`, `GetCommitFileStatus`) lists a
  commit's files with `git log -m --first-parent --name-status --no-renames`, so a merge commit
  carries the whole diff of the pull request against `main`, and a rename counts as old and
  new path. The webhook holds at most 15 commits (`PAYLOAD_COMMIT_LIMIT`), the head commit is
  always in it. An empty list runs `integration` (`on_empty`, default true). After a rebase or
  fast-forward merge the head commit holds only its own files: the tag check below then
  often finds no proof and runs `integration` once more, which costs time, not safety.
- **Tags never go without it.** A tag runs `integration` unless `main` ran it for exactly this
  commit, see [Releases without a second test run](#releases-without-a-second-test-run).
- **The price:** after a frontend-only merge, `main` is not proven against the integration
  tests until the next merge that reaches them or the next tag. Nothing in the listed files can
  change their result, as long as the list stays limited to what they do not read; a new test
  that reads such a file needs the list changed in both places.

## CI images

`Dockerfile.ci` has two targets, built by `.woodpecker/ci-image.yaml` with the same plugin,
registry and secrets as `build.yaml`:

| Image | Base | Contains | For the steps |
|---|---|---|---|
| `gutgesagt-ci-python` | `python:3.13-slim` | the packages of `requirements.txt` system-wide; the models `intfloat/multilingual-e5-base` and `MoritzLaurer/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7` under `HF_HOME=/opt/ci/huggingface` | `python-installieren`, `lint`, `unit`, `integration` |
| `gutgesagt-ci-node` | `node:22` (same digest) | Chromium with the wrapper of `scripts/ci-chromium.sh`; `node_modules` from `package-lock.json` under `/opt/ci/node_modules`; the npm cache; the Angular cache of a build and a test run of the built commit under `/opt/ci/angular-cache` | `frontend-installieren`, `frontend-build`, `frontend` |

Tags: `latest` and the first 12 characters of the checksum of the files the image is built
from (`scripts/ci-installieren.sh --pruefsumme python|frontend`: `Dockerfile.ci` with
`requirements.txt`, or with `package.json` and `package-lock.json`). `Dockerfile.ci` is part
of it so that a pull request raising the Python or Node version does not run on the old
image with matching lockfiles. Measured locally on 13.11.: about 1.9 GB (Python)
and 0.8 GB (Node) compressed in the registry; the Node image shares its base layers with
`node:22`. The layer with the Angular cache adds about 27 MB compressed (measured 14.11.).
Every change to a lockfile or to `Dockerfile.ci` leaves a new checksum tag behind; the old
ones stay in the registry until a cleanup rule removes them (`latest` and the untagged
`sha256:` versions are never touched by Forgejo's cleanup rules).

- **Every run checks the image**, in the installation step and again at the start of
  `unit`, `lint`, `integration`, `frontend-build` and `frontend` (`--nachpruefen`): each step
  pulls `:latest` itself, and an image pushed in between could no longer match. Then pip
  installs what is missing into the venv, or `npm ci` replaces the link. The steps that may
  write to the venv (`unit`, `lint`, `integration`) and to `node_modules` (`frontend-build`,
  `frontend`) never run at the same time. The image keeps the checksum under `/opt/ci/`.
  `scripts/ci-installieren.sh` compares it with the checkout. If it matches, the venv is
  created with `--system-site-packages` and pip does nothing (2 s instead of about 85 s
  locally, about 2 min in CI), and `node_modules` becomes a link to `/opt/ci/node_modules`.
  If it does not match (a pull request changes `Dockerfile.ci`, `requirements.txt` or
  `package-lock.json`, or the image is behind), the step installs as without an image: pip only installs what differs
  from the packages in the image (13 s locally for one changed pin), `npm ci --prefer-offline`
  takes what it can from the npm cache of the image. Known price: a package that the pull
  request removes from `requirements.txt` is still importable from the image until it is
  rebuilt; the service image would then fail on the import, the CI not. Without a checksum
  in the image (a plain `python:3.13-slim` or `node:22`) everything is installed. No pull
  request turns red because the image is old.
- **Models without offline mode.** Unlike the service image, the CI image does not set
  `HF_HUB_OFFLINE`: if a pull request switches to a model the image does not have, the
  run downloads it as before. The confirmer (`NLI_BESTAETIGER_MODELL`, 2.2 GB) is left out;
  it is off by default and no test loads it. Locally the integration suite passed with
  `HF_HUB_OFFLINE=1` in the image, so the two models are all it needs.
- **When it is built:** after a push to `main` that changes what an image contains (path
  filter per build step: `Dockerfile.ci`, `Dockerfile.ci.dockerignore`, the lockfiles,
  `scripts/ci-installieren.sh`, for Node also `scripts/ci-chromium.sh`, and the workflow),
  weekly by the cron job `ci-image` (new versions within the `>=` ranges of
  `requirements.txt`, new model revisions, security updates of `python:3.13-slim`), and
  with "Run pipeline" on `main`. The workflow waits for `ci` and `build` (both optional:
  a cron run has neither, and `build` drops out when no image step matches), so it never
  builds next to the heavy steps; if `ci` is red on `main`, it does not build and the next
  cron run catches up. The two images are built one after the other; `ci-node` does not
  build after a red step before it.
- The build context is the repository root, cut down by `Dockerfile.ci.dockerignore` to the
  files the Dockerfile copies and the frontend sources it mounts for the Angular cache
  (`scripts/tests/test_woodpecker_ci.py` keeps the lists and the path filters equal).

**Angular cache.** The Node image also carries Angular's cache (`.angular/cache`, 123 MB on
disk, 27 MB compressed)
from `ng build` and `ng test` of the commit it was built from, normally `main`.
`frontend-installieren` copies it into the workspace in pull-request runs only, and only
when the image matches the lockfiles; the steps write to the copy, the image stays as it
is. Push, tag and manual runs build without it, as a clean reference.

| Locally, 2 CPUs, freshly touched checkout | without | with cache | one component changed |
|---|---|---|---|
| `frontend-build` | 14.8 s | 12.3 s | 12.5 s |
| `frontend` (Karma) | 42.4 s | 35.5 s | 37.3 s |

- **Built at the workspace path of Woodpecker**
  (`/woodpecker/src/git.verdigado.com/Netzbegruenung/gutgesagt`, `ARG CI_WORKSPACE`): the
  webpack cache of the Karma tests is keyed by absolute paths; copied to another path, the
  test run saved 3 s instead of 7–15 s. Files of the app webpack checks by timestamp, so in a
  fresh checkout they count as changed anyway; the gain comes from `node_modules` and the
  content cache. If `ci.yaml` ever sets its own `workspace`, or the
  repository moves, the argument has to follow (`scripts/tests/test_woodpecker_ci.py` checks
  the default).
- The same `ng` calls as `check.sh` in CI (production build with
  `NG_BUILD_MAX_WORKERS=2`; tests without source maps), otherwise the cache keys differ.
  Each call is capped at 15 minutes (`timeout 900`). A red, aborted or timed-out build does
  not stop the image; without a cache the directory stays empty and pull requests build
  without it.
- The sources are mounted, not copied, and a frontend change does not rebuild the image.
  The cache goes stale in practice only with the lockfile, and a lockfile change rebuilds
  the image anyway.
- Pull requests only read it: nothing a pull request writes reaches another run or the
  image. Release images are built from the Dockerfiles without any cache.
- The images contain nothing secret and are public like the other images of
  `netzbegruenung-images`, so the pipeline pulls them without a login.
- `ci.yaml` names `gutgesagt-ci-python:latest` and `gutgesagt-ci-node:latest` with
  `pull: true` (`:latest` moves with every build); `retired-words` and `ci-bericht` stay on
  the plain images, they need neither packages nor models. A missing image is what the
  checksum cannot catch: a step with an image that is not in the registry cannot start.
  So the images must never be deleted from the registry; if they are, the cron job
  `ci-image` with "Run now" rebuilds them.

## CI report

Woodpecker logs need a Woodpecker login, which agents do not have. If a pull-request run is
red, the last step `ci-bericht` writes one comment into the pull request: per red step the
exit code and its error lines (the `FAILED`/`ERROR` lines of the pytest short summary, not
the `ERROR` lines of captured logs; the `… FAILED` line of each red Karma spec with the first
two lines of its reason, without the stack, since Karma prints it long before the end of
the log; or else the last non-empty line, the summary of Karma (no red spec), dotnet or
Ruff), the last 80 lines of its output folded in
`<details>` ("Log <step>"), and the steps that did not run.

- **Same error, one line.** Each report ends with an invisible HTML comment
  `<!-- ci-bericht fingerabdruck=… -->`: a hash of the red steps, their exit codes and their
  `FAILED`/`ERROR` lines (for a step without such lines its last 20 non-empty lines, since a
  summary like "Found 1 error." alone looks the same for different errors), without
  timestamps, clock times, durations and memory addresses. Before posting, the step reads
  the comments of the pull request. If the most recent earlier report has the same
  fingerprint, it posts only one line ("Unverändert rot", commit, pipeline, link to the last
  full report) carrying the marker again. If the comments cannot be read (refused,
  connection broken, unexpected answer), the full report is posted.
- **Which comments count as a report.** Only comments of the account that owns the token
  (`CI_BERICHT_KONTO` in `ci.yaml`) that start with the report header. A marker in a new
  comment of another account, or in an agent comment of the same account that quotes a
  report, is ignored. Whoever can write to the repository can still edit a report's marker,
  at worst turning the next report into the one line; they could change `ci.yaml` anyway.
  Without `CI_BERICHT_KONTO` the full report is posted without comparing. If the token moves
  to another account and the variable stays, every run posts the full report and the log
  says that markers exist only in comments of other accounts.
- A green run writes nothing: the step only runs on red runs, the last report stays.
- Each step runs its commands through `scripts/ci-protokoll.sh`: output to the Woodpecker
  log and appended to `.ci/<step>.log`, exit code to `.ci/<step>.status`. A log without a
  status counts as aborted.
- `scripts/ci_bericht.py` builds the comment (standard library only, so it also reports a
  failed installation). The output is stripped of ANSI codes and control characters, the
  token value is replaced if it shows up, the comment stays below 60 000 characters.
- One attempt per request (reading the comments, posting), at most 30 seconds each. If
  Forgejo refuses the post, the step turns red and logs only the HTTP status, never the
  response body (Forgejo echoes an invalid token in it). Without a token value the step
  logs a line and ends green.
- **Known limit:** the step runs `ci.yaml` and `scripts/` from the pull-request branch with
  the token. Anyone who can push a branch, or whose fork pull request is approved, can read
  the token through a changed pipeline. It must therefore never be able to do more than the
  bot in this repository: this repository only, `write:issue` and `read:repository`, event
  `pull_request` only.

## Wiki page of the legal-text files

The gap list and the Stände der Nutzungsbedingungen are stored as one file per entry (#500); a
checked-in overview would again be the file every pull request appends to. So the workflow
`.woodpecker/rechtstexte-wiki.yaml` renders both tables after every push to `main` and
overwrites the wiki page „Rechtstexte Übersicht“ (#503). Readers without Python find the
overview there; the head of the page names the commit and says to change the entry files,
not the page.

- `scripts/rechtstexte_wiki.py` (standard library only, Forgejo helpers shared with
  `ci-bericht` in `scripts/forgejo_api.py`) writes only if its commit is still the head of
  `main` and the tables changed: of two merges running in parallel only the newer one
  writes, and most runs write nothing. Then it updates the page (`PATCH`) or, on 404,
  creates it (`POST /wiki/new`). Errors log the HTTP status only. Without a token the step
  is red: its only job is the page.
- No path filter: whether the Ablage changed is the script's decision, not Woodpecker's
  list of changed files, which is unverified for merge commits.
- The title has no hyphen: Forgejo stores a title with "-" under a path ending in `.-`, and
  reading the page by its title would then never find it again (`seitenpfad`).
- After a red run, restart the last push pipeline on `main` in Woodpecker; there is no
  manual or cron trigger, so the secret stays out of branch runs.
- Own workflow, not a step in `ci`: a red run here leaves the status of `ci` alone.
- `push` on `main` only, and the secret is released for `push` only: pull-request and manual
  runs of a branch never see it. Whoever can push a branch to this repository could still
  read it through a changed workflow; they have write access already. The scope
  `write:repository` is wider than the wiki: the token could also push to unprotected
  branches and create tags. Forgejo has no narrower scope for the wiki, so a leaked token
  is revoked and replaced at once.

## Nightly run

`.woodpecker/nacht.yaml` (workflow `nacht`, #391) measures the Messset and the
Suchtestset against the real embedding model, every night and on request. Both decide
whether a change to the model, a threshold, the stemmer or the normalisation shifts
results; they are too slow for every pull request (several minutes, over 1 GB RAM for the
model), so the run is not a required status.

| Step | Runs | Red when |
|---|---|---|
| `messset` | `pytest tests/regression/test_aehnlichkeit_messset.py -m langsam`, then the table per Paar-Label | a score differs from `aehnlichkeit_gemessen.py` by more than 0.005, or a decision of the Dublettenprüfung changes (`MESSSET.md`) |
| `suchtest` | waits for the services (`scripts/ci_dienste_warten.py`), `tests.regression.seed_laden` loads the seed into an empty collection of the service `qdrant`, `tests.regression.nachtlauf` measures the Suchtestset at today's threshold and prints the tables and the checks | a number differs from the Soll by more than one case (in either direction), or the gate for Roadmap-Stufe 3 or the lower bound for ähnliche Aussagen is not met (`SUCHTESTSET.md`, „Nächtlicher Lauf“) |

- **Model cache:** both steps run in the image of the semantic search service
  (`gutgesagt-semantic-search:main`, pulled anew each run, `pull: true`; the package is
  public, no registry login), which downloads the model at build time. The code
  measured is the checkout; pip only installs what `requirements.txt` changed.
  `HF_HUB_OFFLINE=1` keeps the run on the model revision baked into the image instead of
  whatever the hub serves that night. The image itself sets it too, after the preload
  steps of its Dockerfile, so production and the dev stack never ask the hub either (#578);
  the step's `environment` overrides the image. A pull request that switches to another
  model adds a preload step for it to the Dockerfile and sets `HF_HUB_OFFLINE` to `"0"` in
  `nacht.yaml` on its branch for the manual run, so the run downloads the new model (the
  `:main` image does not have it yet), and back to `"1"` before the merge:
  `scripts/tests/test_woodpecker_ci.py` keeps `ci` red until then, so `"0"` never lands on
  `main`.
- **Services:** `qdrant` and `postgres`, the same as in `ci.yaml` (`scripts/tests/test_woodpecker_ci.py`
  keeps them equal). `suchtest` needs the database: starting the services
  (`dependencies.initialize_services`) creates the `VotingService`, which opens the app
  database and creates its tables. The step points `SEMANTIC_SEARCH_APP_DATABASE_URL` at
  `postgres:5432`; without it the run fails with „Connection refused“ on `localhost:5433` (#576).
- `suchtest` also runs after a red `messset`, one after the other: each step loads the
  model.
- The log line „Folder not found: …/index_data/content_index“ while loading the seed is
  harmless: the aggregated `ContentRepository` looks for initial data in
  `index_data/content_index`, which the seed does not have (it keeps everything under
  `statements_with_*`), finds nothing and loads the seed the regular way. Seeding logs it in
  the dev stack too.
- Always against the seed in the service `qdrant` of the run, never against test or
  production. No secret and no report step (there is no pull request to comment on): a red
  run is visible in Woodpecker.
- **When a pull request must trigger the run:** if it changes the embedding model,
  a threshold (`MINIMUM_SCORE_THRESHOLD` in `services/search/search_orchestrator.py`,
  `aussage_vorschlag_schwelle` in `core/config.py`),
  the stemmer, the normalisation (`utils/text_normalisierung.py`), the search pipeline, the
  seed, the Messset or the Suchtestset. Run it with "Run pipeline" on the pull-request
  branch (not on `main`: there a manual run also builds every image, `build.yaml`) and name
  the result in the pull request. `ci` runs alongside (it reacts to `manual` too), so the
  agent carries both at once for a few minutes. The other way round as well: every manual
  run, also one meant for `ci` or the images, starts the nightly run. If a number changes
  on purpose, update the Soll in the same pull request (`aehnlichkeit_gemessen.py` or
  `SOLL` in `nachtlauf.py`).
- Locally: the commands in `MESSSET.md` and `SUCHTESTSET.md`.

## Images and releases

Two workflows build the four images (frontend, BFF, semantic search, postgres-app) with the
plugin `woodpeckerci/plugin-docker-buildx` and push them to
`git.verdigado.com/netzbegruenung-images/gutgesagt-*`, the names and tags the former GitHub
Actions on the mirror used, so deployment and Renovate keep working (#327). Both start only after a green `ci` run
(`depends_on: [ci]`): a tag cannot ship what `main` would have rejected.

| Workflow | Runs on | Builds | Tags |
|---|---|---|---|
| `build.yaml` | push to `main`; "Run pipeline" on `main` | all four | `main` |
| `release.yaml` | tag `v*` | frontend; BFF, semantic search and postgres-app taken over from `:main` when it carries the tagged commit, otherwise built | `X.Y.Z`, `X.Y`, `latest`; a prerelease only `X.Y.Z` |

- **Tags from one script.** The step `image-tags` runs `scripts/image_tags.py`, which writes
  the tags to `.image-tags`; the build steps read them (`tags_file`). A tag that is not a
  SemVer version `vX.Y.Z` turns the step red and nothing is built.
- **Version in the footer from the tag.** The release build passes the tag as build
  argument `APP_VERSION` to the frontend image; a release needs no version change in
  `package.json` (`docs/DEPLOYMENT.md`, "Releases").
  Builds of `main` pass `APP_VERSION=main`: the footer shows „main · <commit>“ instead of a
  version that would go stale.
  `replace-env.sh` writes commit and version into two meta tags of `index.html` (served
  without cache), not into the `*.js` files: their hashed names are fixed before the
  substitution and nginx caches them for a year, so browsers kept an old commit.
- **No path filters: every push to `main` builds all four images.** Woodpecker compares only
  with the files of the single push. With path filters, a run that was cancelled (the next
  merge came during its `ci`, "Cancel previous pipelines") or that failed lost its image
  build, and that image stayed silently on its old `:main` on test; only the frontend shows
  its commit in the footer. The former GitHub CI compared with its last successful run
  instead; it got that logic after 10.11.2026, when three merges within 13 s left a BFF change
  without a `:main` image. The price: more build time per merge (frontend and BFF build from
  scratch), every merge gives all four images a new digest (test still pulls only when the
  operators roll out), and some registry churn that `cleanup_packages` removes after 24 h.
- `scripts/tests/test_woodpecker_images.py` keeps the two workflows identical except for
  `APP_VERSION` and the Dockerfiles `image-quelle` writes, checks the image names, that no step has a `when` filter and that only the
  plugin steps see the registry secret.
- **Build cache only for the semantic search image:** `cache_from` its `:main`,
  `cache_to: type=inline` (the cache metadata travel inside the image, no extra cache image).
  Without it every build pushed about 4 GB of new layers (the models), even for a code change;
  with it the layers up to the model downloads stay the same blobs as long as the base image
  and `requirements.txt` do, so building it on every merge costs little.
  **No `WORKDIR` before the models.** In CI, `SOURCE_DATE_EPOCH` is the commit time (it is the
  `created` time of every `:main`), and BuildKit gives the directory of a `WORKDIR` that time,
  so its cache key changes with every commit. Until 07.12. the Dockerfile had `WORKDIR /app`
  right after `apt-get`: every build missed the cache from there and ran pip and all three
  model downloads again (the release images 0.9.0 to 0.9.17 each have their own pip and model layers;
  the inline cache of `:main` from 07.12. holds `apt-get` from 25.11., everything after it
  from that day). Pipeline 2264 (04.12.) needed 836 s for the E5 model alone and over an hour
  in total, so the clone token of the waiting `ci-image` workflow had expired ("could not
  read Username"). `COPY` and `RUN` do not depend on the epoch (checked locally with buildx
  0.36, 07.12.), so `requirements.txt` is copied to `/app/requirements.txt` directly and
  `WORKDIR /app` follows the models; `scripts/tests/test_woodpecker_images.py` keeps it there.
  The first build after the change builds the layers from `apt-get` on once more. A change
  to `requirements.txt` or the base image still downloads the models again. The frontend and BFF
  images build from scratch: they are multi-stage, and an inline cache holds only the layers
  of the final stage, not the expensive `npm ci` or `dotnet restore` of the build stage;
  a separate cache image would cost registry space again.
- **Registry space:** `build.yaml` tags only `main`, no tag per commit. Forgejo deletes an
  overwritten tag right away and its blobs with the cron task `cleanup_packages` (daily, older
  than 24 h); a `sha-` tag per merge kept every build forever and filled the package disk on
  14.11.2026. The `sha-` tags the former GitHub workflow set go by a cleanup rule of the
  organisation `netzbegruenung-images` (older than 7 days, the 5 newest versions stay).
  A release taken over from `:main` reuses its layers and adds only a config, a manifest
  and an attestation of a few KB each; a rebuilt release needs its own layers.

## Releases without a second test run

Until 26.11. a tag on the commit just merged ran everything a second time: `ci` with the
integration tests (about 18 min) and all four image builds, although `main` had just tested and
built the same commit. Now (Woodpecker 3.20.1):

- **Proof from the registry.** `build.yaml` runs only after a green `ci` on `main` and pushes
  `:main` with the label `org.opencontainers.image.revision` = commit (set by the plugin's
  `auto_labels`). An image `:main` carrying the tagged commit therefore proves that this commit
  passed `ci` on `main`, integration tests included if the push reached them (see below).
  The registry is readable without login
  (anonymous pull token), so no secret is needed; the repository is internal, so the Forgejo
  status API would need one. The proof is only as strong as the registry secret: whoever can
  push `:main` with a forged label can skip the tests of a tag and slip that image into the
  release. The same person can already overwrite `:X.Y.Z` directly (see the known limit in
  [Setup by a person](#setup-by-a-person)), so this adds no new power.
- **Skipping the tests.** On tags, `tag-vorpruefung` (`scripts/main_images.py pruefen`) reads
  the four `:main` images. If one carries the commit, it writes `.ci/main-schon-gruen`, and
  `scripts/ci-protokoll.sh` ends every following command green at once, except
  `release-platzhalter`, which only tags run, and `integration` with `python-installieren`.
  Those two end green only if `.ci/main-mit-integration` holds the commit as well. The check
  writes it only when `git diff --name-only --no-renames <commit>^1 <commit>` is not empty and
  has a file outside `OHNE_INTEGRATION`: Woodpecker saw at least these files on the push, so
  `integration` ran on `main` (see
  [Integration tests on main only](#integration-tests-on-main-only)).
  An empty or unreadable list, or one with listed files only, gives no proof, and the tag run
  tests the integration once more. So no release comes out of a commit whose integration run
  is missing. Every other step waits for the check
  (`depends_on` optional, so pull requests and `main` do not have the step). Woodpecker 3.20.1
  cannot leave out a step depending on an earlier one at runtime: `when` is evaluated when the
  pipeline is created, and there is no skip exit code (`pipeline/runtime/step.go` only knows
  success and failure). So the steps still start, which takes a minute or two. The check
  deletes a marker from the checkout first, and the marker counts only on tags and only if it
  holds the commit of the run (a file in the checkout cannot hold the hash of its own commit).
- **Waiting for `main`.** `ci` and `build` of a merge take about 22 and 8 min (status times
  of v0.9.12 and v0.9.13, 26.11.), so a tag set right after the merge finds `:main` still on
  the previous commit. While every `:main` that does not carry the commit carries an ancestor
  of it, the check waits, every 30 s, at most 25 min and at most until 40 min after the commit.
  With the full run after it (about 22 min) the tag run stays under 60 min, Woodpecker's
  default time limit per workflow (the repository's setting is not visible to the bot). So
  set the tag once `ci/woodpecker/push/ci` of the merge is green; then the wait is the 8 min of
  `build` at most. A later commit on `:main` (a merge after the tag commit), an unreadable
  registry or a missing label mean: no proof, everything runs at once. A red `main` and a tag on
  a commit next to `main` that branches off the current `:main` cannot be told apart from a
  `build` still running: they wait the full time, then everything runs. Meanwhile the services
  `qdrant` and `postgres` of the tag run sit idle on the runner, and the waiting step holds an
  agent slot; `build` of `main` was queued before it and is not blocked by it. Any error in the
  check also runs everything; it never turns red.
- **Taking over the images.** `release.yaml` builds the frontend as before (the footer shows
  the tag, `APP_VERSION`). For BFF, semantic search and postgres-app, `image-quelle`
  (`scripts/main_images.py quelle`) writes `.release/<name>.Dockerfile`: only
  `FROM <image>@<digest of :main>` when `:main` carries the commit, otherwise a copy of the
  real Dockerfile. Before that it waits like the check while every one of the three `:main`
  that does not carry the commit still carries an ancestor, every 30 s, at most 30 min and at
  most until 90 min after the commit. The check may already have given up (one image with the
  commit is enough proof), while semantic search, the slowest build, was still running on
  `main`; without the wait the release built it in full next to it on the shared runner
  (suspected for v0.9.14, pipeline 2066: red, green on restart). The wait counts towards the
  60 min of the `release` workflow: 30 min plus up to 25 min for a full build that finds the
  cache of `:main` (only the code layers are new; an assumption until the first release with
  a full build shows it). With a changed `requirements.txt` or base image the full build
  downloads the models again and takes over an hour by itself (pipeline 2264), with or
  without the wait: then set the tag only once `build` of the merge on `main` is green.
  The ancestor test needs the history, so `release.yaml` clones it in full like `ci.yaml`.
  The plugin builds from that file with the same context. A `FROM`-only
  build is expected to check only that the layers exist and push a new config and manifest:
  tried locally on 26.11. with buildx 0.36 and the `docker-container` driver, which the plugin
  also uses (`docker buildx create` without `--driver`, `plugin/docker.go`), against a
  registry: HEAD requests for the layers, no layer download or upload, 3 s. The log of the
  first release shows whether the plugin's BuildKit does the same. The release image has the same layers as the tested `:main`, but its own
  digest (new labels, attestation); Renovate and Salt keep reading `:<version>@sha256:…`.
  A plugin step cannot be skipped at runtime either, hence the generated Dockerfile instead of a
  registry copy with crane.
- **No tag per commit.** A `sha-` tag per merge would keep the image of a commit for the
  fallback when `main` moved on, but filled the package disk on 14.11.2026. Without it a tag
  on an older commit builds as before.
- **Duration:** a tag on a commit whose `build` has finished: about 2 min for `ci` and 3 to
  4 min for `release` (the frontend build; v0.9.12 needed 18 min for `ci` and 3 min for
  `release`). Set while `build` of the merge runs: until it is done, then the same. Without
  proof: as before, plus up to 25 min of waiting when the tag commit's `main` run is red or
  still queued.
- **Undo:** revert the pull request; `ci.yaml` then tests every tag again and
  `release.yaml` builds all four images.

**Switch from GitHub Actions** (#327), steps for a person, once:

1. Before the merge, check on the GitHub mirror (Actions) that no build run is still active.
   A running GitHub build of the previous commit is no longer cancelled and could overwrite
   `:main` after Woodpecker.
2. After the merge, merge nothing else until the first `build` run on `main` is green.
   Otherwise the next merge can cancel it, and the semantic search image stays on the GitHub
   `:main`, which may lack migrations and data changes (its filter covered only the service).
3. Check that this run is green and the four `:main` tags in the registry carry the merge
   commit. Its semantic search build finds no inline cache in the old `:main` and pushes the
   full layers once.
4. Delete the GitHub Actions secrets only once release 0.9.0 is built: a tag on a commit before
   the merge still builds with the old configuration (GitHub, plus the `woodpecker-` prefix).
   Then, on the GitHub mirror, delete the Actions secrets `VERDIGADO_REGISTRY_USER` and
   `VERDIGADO_REGISTRY_TOKEN` (Settings, Secrets and variables, Actions) and revoke the
   registry token they held; optionally switch off Actions on the mirror.
5. Delete the tags with the prefix `woodpecker-` of the parallel run in the registry
   (`:woodpecker-main`, `:woodpecker-0.8.5`, `:woodpecker-0.8`, `:woodpecker-0.9.0`,
   `:woodpecker-0.9`, `:woodpecker-latest`, for all four images); nothing deployed follows them.

## Setup by a person

The bot can write the pipeline, but cannot enable a repository, create secrets or change the
branch protection. In this order (the secret can only be created once the repository is
enabled, and the pull request that adds the pipeline already needs it):

1. **Enable the repository in Woodpecker:** visibility internal, pull requests allowed, not
   trusted, approval required for forks (the default). Pull requests from forks are released
   by any person with Woodpecker access (staff and authorised members of Netzbegrünung); check the diff for changes to `.woodpecker/` and
   `scripts/` first (see the known limit above).
2. **Secret, right after enabling and before the first pull-request run.** Create a token
   `woodpecker-ci-bericht-gutgesagt` for the bot account (its login is `CI_BERICHT_KONTO` in
   `ci.yaml`): this repository only, scopes
   `write:issue` and `read:repository`, nothing else. Store it in the team's password
   manager and add it in Woodpecker as secret `forgejo_ci_bericht_token`, event "Pull
   Request" only, no image filter. Woodpecker resolves secrets when it compiles a run: if
   the secret is missing or not released for pull requests, **every pull-request run fails
   with "secret not found"** before any step.
3. **Wiki secret, before merging the pull request that adds `rechtstexte-wiki.yaml`.** Create
   a token `woodpecker-rechtstexte-wiki-gutgesagt` for the bot account: this repository only,
   scope `write:repository` (the wiki needs it; what else it allows is above), no other
   scope. Store it in the team's password manager and add it in Woodpecker as secret
   `forgejo_wiki_token`, event "Push" only, no image filter. The wiki of the repository must
   stay enabled.
4. **Registry secrets, before merging the pull request that adds `build.yaml`.** A registry
   account with write access to the packages of `netzbegruenung-images`, and a token for it
   with the scope `write:package` only. The account is the Forgejo user `WoodpeckerCI` in the
   team "Pipelines" of the organisation `netzbegruenung-images` (unit "Packages": write); the
   release bot of the organisation has no package rights. When creating the token, choose the
   repository access "All (public, private, and limited)" and only "package: Read and Write":
   with "Specific repositories" Forgejo offers no package scope. Store it in the team's password
   manager and add it in Woodpecker as secrets `registry_user` (the account name) and
   `registry_token`, events "Push", "Tag" and "Manual" (for "Run pipeline" on `main`), image filter
   `woodpeckerci/plugin-docker-buildx` (so only the build steps see them). The plugin needs
   Docker inside its container: it must be on the list of privileged plugins of the
   Woodpecker server as `woodpeckerci/plugin-docker-buildx`, without a tag. The workflows pin
   the plugin by tag and digest, and an entry with a tag only matches that exact reference.
   In the repository settings, switch on "Cancel previous pipelines" for "Push": otherwise
   two quick merges can build in parallel, and the older one, finishing last, leaves `:main`
   on the older commit (the former GitHub CI cancelled superseded runs too). Since
   `build.yaml` builds all four images on every push, a cancelled run loses nothing: the
   next one builds everything again. Without the secrets
   the workflows fail before any step; `ci` is not affected. Known limit: Woodpecker has no
   branch filter for secrets. Whoever can push a branch or a tag (write access, the bot
   included) can run a changed `build.yaml` or `release.yaml` with the secret, limited to
   the plugin, which can push any image under any tag to the registry, `:main` included.
   The same holds for `forgejo_wiki_token`. Tags are set by the maintainer only.
5. **Required status:** after the first pull-request run, add `ci/woodpecker/pr/ci` as a
   required status check in the branch protection of `main`, and switch on "pull request
   must be up to date", so combinations of two pull requests run before the merge. A branch
   is brought up to date by merge ("Update branch"), not by rebase. Whoever wants a linear
   `main` sets the merge style to squash.

6. **CI images, before merging the pull request that adds `ci-image.yaml`:** release the
   secrets `registry_user` and `registry_token` (step 4) also for the event "Cron", so the
   weekly build can push; nothing else changes (same plugin, same image filter, already
   privileged). After the merge, add a cron job named `ci-image` (the workflow only reacts
   to this name), branch `main`, schedule e.g. `0 4 * * 0` (Sundays at 04:00, after the
   nightly run). The merge itself builds both images, since it changes the workflow; if
   that run is red, start the cron job once with "Run now", so `:latest` exists: `ci.yaml`
   cannot start its steps without it.

7. **Cron job for the nightly run,** after the pull request that adds `nacht.yaml` is
   merged: in the repository settings of Woodpecker, "Cron", add a job named `nachtlauf`
   (the workflow only reacts to this name), branch `main`, schedule e.g. `0 3 * * *`
   (every night at 03:00). No secret needed.

8. **Release token, before merging the first pull request that adds a file
   `releases/vX.Y.Z.md`** ([releases/README.md](../releases/README.md)). Create a token
   `woodpecker-release-gutgesagt` with the scope `write:repository` and nothing else, for an
   account that may create `v*` tags but may neither push nor merge to `main`. Add it in
   Woodpecker as secret `forgejo_release_token`, event "Push" only, no image filter. In
   Forgejo, protect the tags `v*` so that only this account and the maintainer can create them.
   Without the secret, a push that changes a release file fails before any step ("secret not
   found", `ci` included); all other pushes are not affected. Known limit: as with
   `forgejo_wiki_token`, whoever can push a branch can read the secret with a changed workflow.

Check without admin rights: `GET /api/v1/repos/<owner>/<repo>/branches/main` shows
`enable_status_check` and `status_check_contexts`.

## Running a step locally

`bash scripts/check.sh --schritt <name>` runs one step against the working tree (for
`integration` with Qdrant and PostgreSQL as described in the
[testing guide](../mvp/backend/semantic-search-service/app/tests/TESTING_GUIDE.md)).
`bash scripts/check.sh --integration` runs all of them.

**Before a push, `bash scripts/check.sh --geaendert` is enough.** The full run, with
all specs and the BFF, is the pipeline's job (the integration tests on `main`); run it
locally only when the pipeline is red and you need the full output.

`bash scripts/check.sh --geaendert` runs only the steps the files changed
since the branch left `origin/main` (`CHECK_BASE`) reach, the working tree included; for the
frontend only the specs of the changed components and services and the specs that import them.
The production build (`frontend-build`) runs for every frontend change except one touching only
specs or `tsconfig.spec.json`, which the build does not read; `e2e/` (Playwright against the dev
stack) runs neither Karma nor the build.
`integration` runs when migrations, repositories or Python modules the integration tests import
directly or indirectly changed, without `--integration`, and then needs Qdrant and PostgreSQL like
`--schritt integration`. It prints the chosen steps and why (`scripts/geaendert.py`, tests in
`scripts/tests/test_geaendert.py`). When in doubt it runs more: changes under `scripts/` or
`.woodpecker/` and paths it does not know run everything, documentation runs only
`retired-words`. The pipeline does not use `--geaendert`; on `main` it runs every step except
`integration` when the push does not reach it (its own list, see
[Integration tests on main only](#integration-tests-on-main-only)), pull
requests see [Path filters](#path-filters) and [Integration tests on main only](#integration-tests-on-main-only).
