import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  applyAdminStoreProductPatchToMarkdown,
  normalizeAdminStoreProductPublishBody
} from '../../worker/src/index.js';

describe('admin product status publishing', () => {
  it.each(['active', 'draft', 'archived', 'sold_out'])(
    'persists %s through the canonical product patch',
    (status) => {
      const previousStatus = status === 'active' ? 'archived' : 'active';
      const normalized = normalizeAdminStoreProductPublishBody({
        intent: 'publish',
        productId: 'buggin-out',
        fields: { status }
      });

      expect(normalized.ok).toBe(true);
      if (!normalized.ok) return;

      const source = [
        '---',
        'identifier: "buggin-out"',
        'name: "Buggin Out"',
        `status: "${previousStatus}"`,
        '---',
        'Buggin Out details.',
        ''
      ].join('\n');
      const applied = applyAdminStoreProductPatchToMarkdown(source, normalized.patch);

      expect(applied.ok).toBe(true);
      if (!applied.ok) return;
      expect(applied.content).toContain(`status: "${status}"`);
      expect(applied.content).not.toContain(`status: "${previousStatus}"`);
    }
  );

  it('allows incomplete previews but stops missing images before a catalog commit', () => {
    const card = { createProduct: true, productId: 'new-card', fields: { name: 'New Card', price: 50, status: 'archived' } };
    const preview = normalizeAdminStoreProductPublishBody({ ...card, intent: 'preview' }, {}, { intent: 'preview' });
    expect(preview.ok).toBe(true);

    for (const edit of [
      card,
      { ...card, fields: { ...card.fields, image: '' } },
      { productId: 'buggin-out', fields: { image: '  ' } }
    ]) {
      const result = normalizeAdminStoreProductPublishBody({ ...edit, intent: 'publish' });
      expect(result.ok).toBe(false);
      expect(result.errors).toContain('Product image is required.');
    }
  });

  it('returns exact-commit deployment metadata for product order saves', () => {
    const source = readFileSync('worker/src/index.js', 'utf8');
    const start = source.indexOf('async function handleAdminStoreProductOrderPublish');
    const end = source.indexOf('async function buildAdminStoreInventorySnapshot', start);
    const handler = source.slice(start, end);

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(handler).toContain(
      'deployment: adminRepoDeployment(env, rebuild, committedProducts[0]?.commitSha)'
    );
  });

  it('preserves service as the product type when an admin creates a service product', () => {
    const normalized = normalizeAdminStoreProductPublishBody({
      intent: 'publish',
      createProduct: true,
      productId: 'event-sponsorship',
      fields: {
        name: 'Event sponsorship',
        price: 100,
        status: 'draft',
        fulfillmentType: 'service',
        image: '/assets/images/products/event-sponsorship.png',
        taxCategory: 'standard',
        inventoryTracking: false,
        inventory: 0
      },
      variants: []
    });

    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;
    expect(normalized.patch.frontMatter).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'fulfillment_type', replacement: 'fulfillment_type: "service"' }),
      expect.objectContaining({ key: 'type', replacement: 'type: "service"' })
    ]));
  });
});
