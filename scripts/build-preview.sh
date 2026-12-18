#!/bin/bash
# Package the preview separately so a running Jekyll server stays in development.
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/optimize-media.mjs --publish-check
JEKYLL_ENV=production bundle exec jekyll build --config _config.yml,scripts/pages.yml --destination dist --quiet
# Keep shared source, tooling, and tests out of the build.
packages=shared/dust-wave-platform/packages
rm -rf dist/shared
for package in site-shell admin-shell; do
  directory="$packages/$package/src"
  mkdir -p "dist/$directory"
  cp -R "$directory/." "dist/$directory/"
done
find dist/shared -type f ! -name '*.js' ! -name share-bar.css ! -name share-icons.svg -delete
find dist/assets -name '*.map' -delete
npm run assets:minify -- --site-dir dist
node scripts/package-pages.mjs
