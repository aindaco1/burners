#!/bin/bash
# Run Store checks against the preview and an isolated, never-served SEO build.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run sync:worker-config
npm run test:content-security
npm run test:i18n
npm run test:preview
npm run build:preview
npm run assets:minify:check -- --site-dir=dist
npm run test:performance:budgets -- --site-dir=dist
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
printf 'preview_only: false\n' > "$scratch/seo.yml"
JEKYLL_ENV=production bundle exec jekyll build --config "_config.yml,$scratch/seo.yml" --destination "$scratch/site" --quiet
SEO_SITE_DIR="$scratch/site" npm run test:seo
export WRANGLER_SEND_METRICS=false
(cd worker && ./node_modules/.bin/wrangler deploy --dry-run --env dev --outdir "$scratch/api-worker")
(cd worker && ./node_modules/.bin/wrangler deploy --dry-run --config wrangler.staging.toml --outdir "$scratch/staging-worker")
