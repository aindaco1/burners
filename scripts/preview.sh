#!/bin/bash
# Local-only Store. No Stripe CLI, remote resources or automatic port cleanup.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
export WRANGLER_SEND_METRICS=false JEKYLL_ENV=development
for port in 4096 8996 8796 9296; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
    echo "Port $port is in use. Stop the existing preview first." >&2
    exit 1
  fi
done
if [[ ! -e _config.local.yml ]]; then cp scripts/preview.yml _config.local.yml; fi
if [[ ! -e worker/.dev.vars ]]; then
  {
    echo 'ADMIN_LOCAL_REPO_SERVICE_PORT=8796'
    echo 'RESEND_EMAIL_DRY_RUN=true'
    echo 'CANONICAL_SITE_BASE=http://127.0.0.1:4096'
    echo 'CANONICAL_WORKER_BASE=http://127.0.0.1:8996'
    for key in ADMIN_SECRET ADMIN_SESSION_SECRET MAGIC_LINK_SECRET CHECKOUT_INTENT_SECRET ADMIN_LOCAL_REPO_TOKEN; do
      printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
    done
  } > worker/.dev.vars
fi
npm run sync:worker-config
pids=()
cleanup() { for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT
trap 'exit 0' INT TERM
(cd worker && exec node src/local-repo-service.mjs) & pids+=($!)
(cd worker && exec ./node_modules/.bin/wrangler dev --local --env dev --ip 127.0.0.1 --port 8996 --inspector-port 9296) & pids+=($!)
bundle exec jekyll serve --host 127.0.0.1 --port 4096 --config _config.yml,_config.local.yml --quiet & pids+=($!)
echo 'Whole Card Burners • http://127.0.0.1:4096/ • /admin/ • studio@example.com'
while sleep 3; do
  for pid in "${pids[@]}"; do
    if ! kill -0 "$pid" 2>/dev/null; then echo 'A preview service stopped.' >&2; exit 1; fi
  done
done
