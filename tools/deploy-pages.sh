#!/usr/bin/env bash
# Build the game and publish dist/ to the gh-pages branch, which GitHub Pages serves.
# Usage: bash tools/deploy-pages.sh
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/build.mjs
out=$(mktemp -d)
cp -r dist/. "$out/"
cp CREDITS.md "$out/"
cp -r licenses "$out/"
touch "$out/.nojekyll"
rev=$(git rev-parse --short HEAD)
remote=$(git remote get-url origin)
git -C "$out" init -q -b gh-pages
git -C "$out" add -A
git -C "$out" commit -qm "Deploy $rev"
git -C "$out" push -f "$remote" gh-pages
rm -rf "$out"
echo "deployed $rev"
