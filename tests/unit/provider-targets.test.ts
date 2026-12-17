import { describe, expect, it } from 'vitest';

import { findRequiredStripeWebhook, resolveProviderTargets } from '../../scripts/lib/provider-targets.mjs';
import { readWorkerConfig, readYaml } from './helpers/config';

describe('release provider targets', () => {
  it('lets explicit release targets override checked-in local Wrangler values', () => {
    expect(resolveProviderTargets({
      siteBaseOverride: ' https://shop.dustwave.xyz ',
      workerBaseOverride: ' https://checkout.dustwave.xyz ',
      vars: {
        SITE_BASE: 'http://127.0.0.1:4002',
        WORKER_BASE: 'http://127.0.0.1:8989'
      }
    })).toEqual({
      siteBase: 'https://shop.dustwave.xyz',
      workerBase: 'https://checkout.dustwave.xyz',
      testWorkerBase: ''
    });
  });

  it('keeps an explicit Stripe test target isolated from production', () => {
    expect(resolveProviderTargets({
      stripeTestWebhookBase: 'https://stripe-test.example.workers.dev',
      vars: { WORKER_BASE: 'https://checkout.dustwave.xyz' }
    }).testWorkerBase).toBe('https://stripe-test.example.workers.dev');
  });

  it('prefers canonical production origins over localhost-safe runtime defaults', () => {
    expect(resolveProviderTargets({
      vars: {
        SITE_BASE: 'http://127.0.0.1:4002',
        WORKER_BASE: 'http://127.0.0.1:8989',
        CANONICAL_SITE_BASE: 'https://shop.dustwave.xyz',
        CANONICAL_WORKER_BASE: 'https://checkout.dustwave.xyz'
      }
    })).toEqual({
      siteBase: 'https://shop.dustwave.xyz',
      workerBase: 'https://checkout.dustwave.xyz',
      testWorkerBase: ''
    });
  });

  it('checks only production by default', () => {
    expect(resolveProviderTargets()).toEqual({
      siteBase: 'https://shop.dustwave.xyz',
      workerBase: 'https://checkout.dustwave.xyz',
      testWorkerBase: ''
    });
  });

  it('keeps the Pages storefront static and the staging dashboard on its own Worker origin', () => {
    const pages = readYaml('scripts/pages.yml');
    const admin = readYaml('scripts/staging.yml');
    const { vars } = readWorkerConfig('wrangler.staging.toml');
    expect(pages.preview_only).toBe(true);
    expect(pages.pages_preview).toBe(true);
    expect(pages.platform.site_url).toBe(pages.url + pages.baseurl);
    expect(pages.platform.worker_url).toBe('');
    expect(pages.staging_admin_origin).toBe(vars.WORKER_BASE);
    expect(vars.STOREFRONT).toBe(pages.platform.site_url);
    expect(admin.preview_only).toBe(true);
    expect(admin.url).toBe(vars.WORKER_BASE);
    expect(admin.platform).toMatchObject({ site_url: admin.url, worker_url: admin.url });
  });
});


describe('Stripe webhook release readiness', () => {
  const workerBase = 'https://checkout.example.com';
  const endpoint = {
    url: `${workerBase}/webhooks/stripe`,
    status: 'enabled',
    livemode: true,
    enabled_events: ['payment_intent.succeeded', 'payment_intent.payment_failed', 'payment_intent.canceled']
  };

  it('requires cancellation delivery as well as payment success and failure', () => {
    expect(findRequiredStripeWebhook([endpoint], `${workerBase}/`, { livemode: true })).toBe(endpoint);
    for (const missing of endpoint.enabled_events) {
      expect(findRequiredStripeWebhook([{ ...endpoint, enabled_events: endpoint.enabled_events.filter(event => event !== missing) }], workerBase)).toBeUndefined();
    }
  });

  it('accepts an all-events subscription', () => {
    const wildcard = { ...endpoint, enabled_events: ['*'] };
    expect(findRequiredStripeWebhook([wildcard], workerBase)).toBe(wildcard);
  });

  it('rejects disabled, wrong-origin and wrong-mode endpoints', () => {
    expect(findRequiredStripeWebhook([{ ...endpoint, status: 'disabled' }], workerBase)).toBeUndefined();
    expect(findRequiredStripeWebhook([endpoint], 'https://another.example.com')).toBeUndefined();
    expect(findRequiredStripeWebhook([endpoint], workerBase, { livemode: false })).toBeUndefined();
    expect(findRequiredStripeWebhook([], workerBase)).toBeUndefined();
  });
});
