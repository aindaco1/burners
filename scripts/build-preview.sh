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
find dist/shared -type f ! -name '*.js' -delete
find dist/assets -name '*.map' -delete
npm run assets:minify -- --site-dir dist
node scripts/package-pages.mjs

# Only the dashboard needs first-party session cookies. Reuse the minified
# bundles and build its two HTML entry points without the Pages project prefix.
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
JEKYLL_ENV=production bundle exec jekyll build --config _config.yml,scripts/staging.yml --destination "$scratch/site" --quiet
studio=dist/studio
mkdir -p "$studio/es" "$studio/assets/js"
cp -R "$scratch/site/admin" "$studio/"
cp -R "$scratch/site/es/admin" "$studio/es/"
cp -R dist/shared "$studio/"
cp -R dist/assets/{*.css,fonts,icons,i18n.json} "$studio/assets/"
cp dist/assets/js/{admin-*,logger,store-config,store-product-options,software-management}.js "$studio/assets/js/"
for file in "$studio"/{,es/}admin/index.html; do
  grep -q 'data-worker-base="https://whole-card-burners-staging.jogo.workers.dev"' "$file"
  grep -Eq 'data-admin-turnstile-site-key="0x[A-Za-z0-9_-]+"' "$file"
  grep -q 'name="robots" content="noindex' "$file"
  if grep -Eq 'studio@example.com|127\.0\.0\.1|wholecardburners\.invalid|stripe\.com' "$file"; then
    echo 'Unexpected local or commerce settings in staging admin' >&2
    exit 1
  fi
done
