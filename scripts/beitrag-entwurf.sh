#!/usr/bin/env bash
# Beitragsentwurf zu einem Release: Änderungsliste (scripts/changelog.sh) plus Bilder aus den
# PR-Beschreibungen, als blog/entwuerfe/<heute>-vX-Y-Z.md nach blog/_vorlage.md (docs/BLOG.md).
#
#   FORGEJO_TOKEN=... scripts/beitrag-entwurf.sh v1.0.9
#
# Gibt es den Tag noch nicht (Release-PR offen), gilt origin/main als Stand.
set -euo pipefail

VERSION="${1:?Aufruf: scripts/beitrag-entwurf.sh <version>, z. B. v1.0.9}"
cd "$(dirname "$0")/.."

if git rev-parse --verify -q "refs/tags/${VERSION}" >/dev/null; then
  BIS="$VERSION"
else
  echo "Tag $VERSION fehlt: Stand origin/main seit dem letzten Tag" >&2
  BIS="origin/main"
fi

bash scripts/changelog.sh "$BIS" | python3 scripts/beitrag_entwurf.py "$VERSION"
