#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

TEMP_JEKYLL_CONFIG_DIR="$(mktemp -d /tmp/store-playwright-jekyll.XXXXXX)"
TEMP_JEKYLL_CONFIG="${TEMP_JEKYLL_CONFIG_DIR}/config.yml"
cleanup() {
  rm -rf "${TEMP_JEKYLL_CONFIG_DIR}"
}
trap cleanup EXIT

JEKYLL_CONFIG_FILES="$(./scripts/jekyll-test-config-files.sh "${TEMP_JEKYLL_CONFIG}")"

bundle exec jekyll build --config "${JEKYLL_CONFIG_FILES}" --destination "$TEMP_JEKYLL_CONFIG_DIR/site" --disable-disk-cache --quiet

# Concurrent Chromium tabs can exceed the default five pending connections.
python3 - "$TEMP_JEKYLL_CONFIG_DIR/site" <<'PYTHON'
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os, sys
os.chdir(sys.argv[1])
class Handler(SimpleHTTPRequestHandler):
    def log_request(self, code='-', size='-'):
        if str(code).startswith(('4', '5')):
            super().log_request(code, size)

ThreadingHTTPServer.request_queue_size = 128
with ThreadingHTTPServer(('127.0.0.1', 4002), Handler) as server:
    server.serve_forever()
PYTHON
