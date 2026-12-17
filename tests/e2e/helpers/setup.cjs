const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

module.exports = async ({ projects }) => {
  if (process.env.WCB_STORE_FIXTURES) return; // Rendered by the Jekyll sidecar under Podman.
  const dir = mkdtempSync(join(tmpdir(), 'wcb-fixtures-'));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    execFileSync('bundle', ['exec', 'ruby', 'tests/fixtures/store.rb', dir,
      projects[0].use.baseURL, process.env.PLAYWRIGHT_WORKER_BASE_URL || 'http://127.0.0.1:8989'
    ], { stdio: 'inherit' });
    process.env.WCB_STORE_FIXTURES = dir;
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
};
