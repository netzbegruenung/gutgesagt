#!/bin/bash
# Full check for a working tree: retired words (and old words in visible app texts), Python lint + format + unit tests (and scripts/tests/),
# frontend tests, frontend production build (budgets), BFF tests. The same command for people, agents and CI. Runs from any directory.
# Images: the BFF SDK image is the one of mvp/backend/BFF/Dockerfile (scripts/tests/test_woodpecker_ci.py).
# Frontend tests need a Chrome/Chromium: set CHROME_BIN, otherwise the Playwright Chromium is used if present.
# --integration: also run app/tests/integration against Qdrant (QDRANT_URL, default localhost:6333) and
# PostgreSQL (POSTGRES_TEST_DATABASE_URL or a throwaway container); aborts if either is missing.
# tests/integration/api/ additionally needs the running dev-stack BFF (GUTGESAGT_BFF_URL, default
# localhost:5054, `mvp/run-local.sh up`); without it those tests fail in this mode, except in CI (`CI` set),
# which starts no BFF: there they are skipped.
# --schritt <name>: run only that step (retired-words, lint, unit, integration, frontend, frontend-build, bff);
# the Woodpecker pipeline (.woodpecker/ci.yaml) runs each step this way, see docs/CI.md.
# --include <pfad>: only the frontend specs under <pfad> (relative to the frontend directory, as for
# `ng test --include`; repeatable); implies --schritt frontend (no production build).
# --geaendert: only the steps the files changed since the branch left CHECK_BASE (default origin/main)
# need, the working tree included, and for the frontend only the specs that reach them
# (scripts/geaendert.py prints the choice and why). Includes integration whenever the changes reach
# it, without --integration. Enough before a push; the full run is the CI's job (docs/CI.md).
# CHECK_VOLL=1 shows the full output instead of the summary lines; CHECK_OHNE_DOCKER=1 runs the
# BFF tests with the local dotnet instead of the .NET SDK container; BFF_ZEITLIMIT (default 15m)
# caps the BFF step. CHECK_WORKER=<n> sets the pytest-xdist workers of the unit step (default 4,
# 0 runs serially in one process; CI: 2); the integration step always uses two, or one process with
# CHECK_WORKER=0.
# CHECK_OHNE_SOURCEMAPS=1 runs the frontend tests without source maps (less memory, CI).
set -e
INTEGRATION=
SCHRITT=
GEAENDERT=
INCLUDE=()
SCHRITTE="retired-words lint unit integration frontend frontend-build bff"
while [ $# -gt 0 ]; do
  case "$1" in
    --integration) INTEGRATION=1 ;;
    --schritt)
      SCHRITT=$2; shift
      case " $SCHRITTE " in *" $SCHRITT "*) ;; *) echo "Unknown step: $SCHRITT (one of: $SCHRITTE)" >&2; exit 2 ;; esac ;;
    --include) INCLUDE+=(--include "$2"); shift; SCHRITT=frontend ;;
    --geaendert) GEAENDERT=1 ;;
    *) echo "Unknown option: $1 (usage: check.sh [--integration] [--schritt <name>] [--include <pfad>] [--geaendert])" >&2; exit 2 ;;
  esac
  shift
done
# Not git rev-parse: the CI images for Python and the BFF have no git
ROOT=$(cd "$(dirname "$0")/.." && pwd); PY=$ROOT/mvp/backend/semantic-search-service; FE=$ROOT/mvp/frontend/gutgesagt-frontend
if [ -n "$GEAENDERT" ]; then
  [ -z "$SCHRITT$INTEGRATION" ] || { echo "--geaendert chooses the steps itself, not with --schritt/--include/--integration" >&2; exit 2; }
  echo "== Geaendert"
  auswahl=$(python3 "$ROOT/scripts/geaendert.py" --base "${CHECK_BASE:-origin/main}")
  SCHRITT=$(sed -n 's/^schritte //p' <<<"$auswahl")
  while read -r spec; do INCLUDE+=(--include "$spec"); done < <(sed -n 's/^spec //p' <<<"$auswahl")
fi
# Whether step $1 runs: all steps without --schritt (integration only with --integration), else the ones asked for
laeuft() { if [ -n "$SCHRITT" ]; then [[ " $SCHRITT " == *" $1 "* ]]; else [ "$1" != integration ] || [ -n "$INTEGRATION" ]; fi; }
# Summary lines of a test run (grep pattern $1, last $2 lines), or everything with CHECK_VOLL=1
kurz() { if [ -n "$CHECK_VOLL" ]; then cat; else grep -aE "$1" | tail -n "$2"; fi; }
if [ -z "$CHROME_BIN" ]; then CHROME_BIN=$(ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | tail -1); export CHROME_BIN; fi

if laeuft retired-words; then
  echo "== Retired words"; python3 "$ROOT/scripts/retired_words.py" --base "${CHECK_BASE:-origin/main}"
  echo "== Namen"; python3 "$ROOT/scripts/namen_im_code.py" --base "${CHECK_BASE:-origin/main}"
  # Old words in the visible texts of the app, whole frontend (Woerterbuch 13.12.2026)
  echo "== Sichtbare Woerter"; python3 "$ROOT/scripts/sichtbare_woerter.py"
fi

cd "$PY"
if laeuft lint; then
  echo "== Python lint"
  ./venv/bin/python -m ruff check app/
  ./venv/bin/python -m black --check -q app/
fi
if laeuft unit; then
  echo "== Python unit"
  # In parallel (pytest-xdist): every worker collects on its own, so test IDs must not contain
  # random values (fixed UUIDs in parametrize). Fixed 4 rather than auto: on a large CI runner
  # auto starts one worker per core, each importing the app, next to the other steps.
  # The CI sets CHECK_WORKER=2: its runner is shared (docs/CI.md).
  # The integration step runs with two workers, see there.
  ./venv/bin/python -m pytest app/tests/unit/ --ignore=app/tests/unit/services/test_seeding_implementation.py -q -n "${CHECK_WORKER:-4}" 2>&1 | kurz . 2; test "${PIPESTATUS[0]}" -eq 0
  # Tests of scripts/ need git, but a venv whose Python runs in a container of the dev image has none.
  # Then this machine's python3 runs them; if it cannot either, the step fails rather than skip them
  # (scripts/tests/programme.py). In CI the venv runs them, a missing git skips there.
  skript_py=./venv/bin/python
  if [ -z "$CI" ] && ! "$skript_py" -c 'import shutil, sys; sys.exit(not shutil.which("git"))'; then
    python3 -c 'import PIL, pytest, shutil, sys, xdist, yaml; sys.exit(not shutil.which("git"))' || {
      echo "scripts/tests need git and pytest, pytest-xdist, PyYAML, Pillow: neither the venv nor python3 has all" >&2; exit 1; }
    echo "scripts/tests with python3 of this machine: the venv has no git"; skript_py=python3
  fi
  "$skript_py" -m pytest "$ROOT/scripts/tests/" -q -n "${CHECK_WORKER:-4}" 2>&1 | kurz . 2; test "${PIPESTATUS[0]}" -eq 0
fi
# A template that loses a class breaks the browser specs; the unit step, which checks that, is not chosen then
if [ -n "$GEAENDERT" ] && laeuft frontend && ! laeuft unit; then
  echo "== Browser-Specs (static)"
  ./venv/bin/python -m pytest "$ROOT/scripts/tests/test_e2e_selektoren.py" -q 2>&1 | kurz . 2; test "${PIPESTATUS[0]}" -eq 0
fi
if laeuft integration; then
  echo "== Python integration"
  # Shown: skip/failure/error summary lines, the abort message of a missing stack (Exit: and
  # its "- " lines, without pytest's repeat ending in "!") and the final count. For a
  # traceback rerun the failing test with pytest directly.
  # A test hanging longer than 5 min dumps the stacks of all threads (faulthandler), the
  # whole step stops after INTEGRATION_ZEITLIMIT (SIGINT, so pytest still prints its summary):
  # main pipeline 1257 sat silent for 46 min until Woodpecker cancelled it. The summary keeps
  # the stack dump and the interrupt lines (CI shows everything, CHECK_VOLL=1).
  # Two xdist workers, whole files per worker (--dist loadfile), not more: each worker loads
  # the embedding model once (about 1 GB). Every test starts on a clean schema and every worker
  # has its own Qdrant collection (tests/integration/). Measured 14.12. in the CI image, 2 CPUs:
  # 9:35 min serially, 5:28 with two workers (docs/CI.md). CHECK_WORKER=0: one process.
  iw=2; [ "${CHECK_WORKER:-}" != 0 ] || iw=0
  INTEGRATION_STACK_PFLICHT=1 timeout -s INT -k 60 "${INTEGRATION_ZEITLIMIT:-25m}" \
    ./venv/bin/python -m pytest app/tests/integration/ -q -rfEs -o faulthandler_timeout=300 -n "$iw" --dist loadfile 2>&1 \
    | kurz '^(SKIPPED|FAILED|ERROR|Exit: |Timeout \(|Thread 0x|  File ")|KeyboardInterrupt|^- .*[^!]$|^=+ .*[0-9.]+s( \([0-9:]+\))? =+$' 80
  test "${PIPESTATUS[0]}" -eq 0
fi

# environment.ts is gitignored; tests and build need it. Copy and rename, so no step that
# shares the workspace ever reads a half-written file.
frontend_umgebung() {
  cd "$FE"; local ziel=src/environments/environment.ts
  [ -f "$ziel" ] || { cp "$ziel.template" "$ziel.$$" && mv -f "$ziel.$$" "$ziel"; }
}
if laeuft frontend; then
  echo "== Frontend"; frontend_umgebung
  # A run that fails before Karma starts (no node_modules, no browser) prints no summary line: then the tail.
  log=$(mktemp); status=0
  npx ng test --watch=false --browsers=ChromeHeadless --progress=false ${CHECK_OHNE_SOURCEMAPS:+--source-map=false} "${INCLUDE[@]}" >"$log" 2>&1 || status=$?
  kurz 'Executed [0-9]+ of [0-9]+.*(SUCCESS|FAILED)|ERROR' 2 <"$log"
  [ "$status" -eq 0 ] || [ -n "$CHECK_VOLL" ] || { echo "-- ng test exit $status, last lines:"; tail -n 15 "$log"; }
  rm -f "$log"; test "$status" -eq 0
fi
# The image build (Dockerfile) runs `ng build --configuration production`, whose budgets ng test
# does not check: an exceeded budget stopped the :main images after merge (10.11.). Own step
# (own CI step too); not with --include, and with --geaendert not for spec-only changes.
if laeuft frontend-build; then
  echo "== Frontend build (production)"; frontend_umgebung; log=$(mktemp); status=0
  npx ng build gutgesagt-frontend --configuration production --progress=false >"$log" 2>&1 || status=$?
  [ "$status" -eq 0 ] && [ -z "$CHECK_VOLL" ] && echo "build ok" || cat "$log"
  rm -f "$log"; test "$status" -eq 0
fi

if laeuft bff; then
  echo "== BFF"; cd "$ROOT/mvp/backend"
  # Restore on its own with its normal output, so a stuck package download shows where it hangs
  # (dotnet test -v q is silent through the restore). A test hanging over 5 min aborts the run and
  # names the test (--blame-hang-timeout, no dump); the whole step stops after BFF_ZEITLIMIT
  # (default 15 min, timeout inside the container so it reaches dotnet). Before that, main
  # pipeline 2228 sat silent in this step for 1 h until Woodpecker cancelled it.
  bff=(timeout -s INT -k 60 "${BFF_ZEITLIMIT:-15m}" sh -c 'dotnet restore GutGesagt.sln --nologo &&
    dotnet test GutGesagt.sln --no-restore --nologo -v q --blame-hang-timeout 5m --blame-hang-dump-type none')
  if [ -n "$CHECK_OHNE_DOCKER" ]; then
    "${bff[@]}" 2>&1 | kurz 'Passed!|Failed!|error|hang|aborted' 3
  else
    docker run --rm -e HOME=/tmp -e DOTNET_CLI_HOME=/tmp -e NUGET_PACKAGES=/tmp/nuget \
      -v "$PWD":/src -v "${NUGET_CACHE:-$HOME/.cache/gutgesagt-nuget}":/tmp/nuget -w /src \
      mcr.microsoft.com/dotnet/sdk:9.0@sha256:840f3b62b9742dde4461a3c31e38ffd34d41d7d33afd39c378cfcfd5dcb82bd5 \
      "${bff[@]}" 2>&1 | kurz 'Passed!|Failed!|error|hang|aborted' 3
  fi
  status=${PIPESTATUS[0]}
  [ "$status" -ne 124 ] || echo "BFF step stopped after ${BFF_ZEITLIMIT:-15m} (BFF_ZEITLIMIT), exit 124"
  [ "$status" -ne 137 ] || echo "BFF step killed (exit 137: 60 s past BFF_ZEITLIMIT, or out of memory)"
  test "$status" -eq 0
fi
echo "CHECK OK"
