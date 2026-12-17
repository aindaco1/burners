import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readWorkerConfig } from './helpers/config';

const root = path.resolve(__dirname, '..', '..');
const production = readWorkerConfig();
const staging = readWorkerConfig('wrangler.staging.toml');

describe('Whole Card Burners staging Worker', () => {
  it('serves only the staging entry point and studio assets on workers.dev', () => {
    expect(staging).toMatchObject({
      name: 'whole-card-burners-staging',
      main: 'src/staging.js',
      workers_dev: true,
      preview_urls: false,
      assets: { binding: 'ASSETS', directory: '../dist/studio', run_worker_first: true }
    });
    expect(staging.route).toBeUndefined();
    expect(staging.routes ?? []).toEqual([]);
    expect(staging.triggers?.crons ?? []).toEqual([]);
    const origin = 'https://whole-card-burners-staging.jogo.workers.dev';
    expect(staging.vars).toMatchObject({
      SITE_BASE: origin, WORKER_BASE: origin, CORS_ALLOWED_ORIGIN: origin
    });
    expect(origin).not.toBe(production.vars.WORKER_BASE);
  });

  it('isolates mutable storage and has no downloads bucket', () => {
    const namespaces = staging.kv_namespaces;
    expect(namespaces.map(({ binding }) => binding).sort()).toEqual(['RATELIMIT', 'STORE_STATE']);
    expect(new Set(namespaces.map(({ id }) => id)).size).toBe(2);
    const productionIds = production.kv_namespaces.map(({ id }) => id);
    for (const { id } of namespaces) {
      expect(id).toBeTruthy();
      expect(productionIds).not.toContain(id);
    }
    expect(staging.durable_objects.bindings).toEqual([
      { name: 'STORE_INVENTORY_COORDINATOR', class_name: 'StoreInventoryCoordinator' }
    ]);
    expect(staging.r2_buckets ?? []).toEqual([]);
  });

  it('publishes through the card shop preview workflow, with local writes off', () => {
    expect(staging.vars).toMatchObject({
      GITHUB_OWNER: 'aindaco1',
      GITHUB_REPO: 'whole-card-burners',
      GITHUB_REF: 'main',
      GITHUB_WORKFLOW: 'preview.yml'
    });
    expect(staging.vars.ADMIN_LOCAL_REPO_WRITES_ENABLED ?? 'false').toBe('false');
  });

  it('keeps payments and background deliveries off without disabling admin sign-in', () => {
    expect(staging.vars).toMatchObject({
      APP_MODE: 'test',
      EMAIL_OUTBOX_ENABLED: 'false',
      PAYMENT_RECONCILIATION_ENABLED: 'false'
    });
    expect(Object.keys(staging.vars).filter(key => key.includes('STRIPE'))).toEqual([]);
  });

  it('does not spoof Cloudflare-owned client headers during remote smoke checks', () => {
    const paymentSmoke = fs.readFileSync(path.join(root, 'scripts', 'release-payment-smoke.mjs'), 'utf8');
    const workerSmoke = fs.readFileSync(path.join(root, 'scripts', 'test-worker.sh'), 'utf8');
    expect(paymentSmoke).toContain('...localSyntheticClientHeaders(workerUrl)');
    expect(paymentSmoke).not.toContain("Origin: siteUrl,\n      'CF-Connecting-IP'");
    expect(workerSmoke).toContain('case "$WORKER_URL" in');
    expect(workerSmoke).toContain('http://127.0.0.1:*');
    expect(workerSmoke).toContain('https://localhost:*)\n    ruby ./scripts/sync-worker-config.rb');
  });
});
