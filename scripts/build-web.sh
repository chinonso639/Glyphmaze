#!/usr/bin/env bash
# Builds a static web version with relative paths (works from any sub-folder).
# Usage: scripts/build-web.sh [out-dir]   (default: dist-web)
set -euo pipefail
OUT="${1:-dist-web}"
rm -rf "$OUT"
npx expo export -p web --output-dir "$OUT"
mkdir -p "$OUT/js"
mv "$OUT"/_expo/static/js/web/*.js "$OUT/js/app.js"
rm -rf "$OUT/_expo" "$OUT/metadata.json"
sed -i 's#"/assets/assets/#"./assets/assets/#g' "$OUT/js/app.js"
sed -i 's#src="/_expo/static/js/web/[^"]*"#src="./js/app.js"#; s#href="/favicon.ico"#href="./favicon.ico"#' "$OUT/index.html"
# stop phone browsers from pull-to-refresh / bounce-scrolling while you swipe
sed -i 's#</head>#<style>html,body{overscroll-behavior:none}</style></head>#' "$OUT/index.html"
echo "Built $OUT"
