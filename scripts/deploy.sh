#!/usr/bin/env bash
# Syncs the static app from this repo to the seoapp.test docroot and verifies it responds.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DST="/home/t8/www/seoapp.test"
URL="http://seoapp.test/"

if [ -x "$SRC/node_modules/.bin/tailwindcss" ]; then
  echo "Building Tailwind CSS..."
  (cd "$SRC" && npm run build:css --silent)
fi

echo "Deploying $SRC -> $DST"
rsync -a --delete \
  --exclude archive --exclude docs --exclude tests \
  --exclude seo-app.tar.gz --exclude .superpowers --exclude .git --exclude node_modules \
  "$SRC/" "$DST/"

code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$URL" || true)"
if [ "$code" != "200" ]; then
  echo "Deploy FAILED: $URL returned HTTP ${code:-no response}" >&2
  exit 1
fi
echo "Deployed OK: $URL -> HTTP $code"
