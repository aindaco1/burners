import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readWorkerConfig } from './helpers/config';

const root = path.resolve(__dirname, '..', '..');
const production = readWorkerConfig();
const staging = readWorkerConfig('wrangler.staging.toml');

describe('Whole Card Burners staging Worker', () => {
  it('serves only the API on a dedicated same-site hostname', () => {
    expect(staging).toMatchObject({
      name: 'whole-card-burners-staging',
      main: 'src/staging.js',
      workers_dev: false,
      preview_urls: false
    });
    expect(staging.assets).toBeUndefined();
    expect(staging.triggers?.crons ?? []).toEqual([]);
    const { SITE_BASE, WORKER_BASE, CORS_ALLOWED_ORIGIN } = staging.vars;
    const api = new URL(WORKER_BASE);
    const site = new URL(SITE_BASE);
    expect(api.protocol).toBe('https:');
    expect(site.protocol).toBe('https:');
    expect(api.origin).not.toBe(site.origin);
    expect(CORS_ALLOWED_ORIGIN).toBe(site.origin);
    expect(staging.routes).toHaveLength(1);
    const [{ pattern, zone_name }] = staging.routes;
    expect(pattern).toBe(api.hostname + '/*');
    for (const host of [site.hostname, api.hostname]) {
      expect(host === zone_name || host.endsWith('.' + zone_name)).toBe(true);
    }
    expect(WORKER_BASE).not.toBe(production.vars.WORKER_BASE);
    const workflow = fs.readFileSync(path.join(root, '.github/workflows/preview.yml'), 'utf8');
    expect(workflow).toContain(WORKER_BASE + '/staging/catalog');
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
      GITHUB_REPO: 'burners',
      GITHUB_REF: 'main',
      GITHUB_WORKFLOW: 'preview.yml'
    });
    expect(staging.vars.ADMIN_LOCAL_REPO_WRITES_ENABLED ?? 'false').toBe('false');
  });

  it('mirrors the statement name and email design while keeping its own sender', () => {
    expect(staging.vars.CARD_STATEMENT_NAME).toBe(production.vars.CARD_STATEMENT_NAME);
    for (const [key, value] of Object.entries(production.vars)) {
      if (/^EMAIL_(COLOR_|FONT_|HEADING_|BUTTON_|LOGO_)/.test(key)) {
        expect(staging.vars[key], key).toBe(value);
      }
    }
    expect(staging.vars.UPDATES_EMAIL_FROM).not.toBe(production.vars.UPDATES_EMAIL_FROM);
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
