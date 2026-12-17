import { describe, expect, it } from 'vitest';
import catalog from '../../worker/src/generated/catalog-snapshot.js';
import { validateStoreOrderDraft } from '../../worker/src/catalog.js';

const original = catalog.products.find(product => product.shipping_preset === 'card')!;
const card = { id: original.id, price: original.price_cents / 100, quantity: 1 };
const snapshot = { ...catalog, products: [{ ...original, status: 'active', inventory: 1 }] };
const validate = (items: typeof card[]) => validateStoreOrderDraft({ items }, { snapshot });

describe('Whole Card Burners originals', () => {
  it('uses the canonical shipping profile and price for one physical card', () => {
    const result = validate([card]);
    expect(result.valid).toBe(true);
    expect(result.items[0]).toMatchObject({ sku: original.sku, shippable: true,
      shippingPreset: 'card', unitPriceCents: original.price_cents });
  });
  it('rejects duplicate lines and extra copies before a hold', () => {
    for (const items of [[card, card], [{ ...card, quantity: 2 }]]) {
      expect(validate(items).errors.map(error => error.code)).toContain('insufficient_inventory');
    }
  });
  it('rejects stale prices, sold items and zero stock at checkout', () => {
    expect(validate([{ ...card, price: card.price + 1 }]).errors[0].code).toBe('price_mismatch');
    for (const overrides of [{status: 'sold_out'}, {inventory: 0}]) {
      const result = validateStoreOrderDraft({ items: [card] }, {
        snapshot: { ...snapshot, products: [{ ...snapshot.products[0], ...overrides }] }, enforceInventory: true
      });
      expect(result.valid).toBe(false);
    }
  });
});
