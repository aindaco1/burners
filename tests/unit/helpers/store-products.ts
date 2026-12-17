// Store's other product types are regression fixtures, never shop merchandise.
const base = { public: true, status: 'active', currency: 'USD', tax_category: 'standard' };
export const contribution = {
  ...base, id: 'support-paradiso', slug: 'support-paradiso', sku: 'support-paradiso', name: 'Support Paradiso',
  type: 'service', fulfillment_type: 'service', price_cents: 1000, inventory_tracking: false,
  pricing_mode: 'pay_what_you_want', suggested_amounts: [10, 25, 50, 100]
};
export const storeFixtures = {
  version: 1, source: 'fixture', defaults: { currency: 'USD' },
  products: [
    contribution,
    { ...base, id: 'download-1', sku: 'download-1', name: 'Test download', fulfillment_type: 'digital',
      price_cents: 500, inventory_tracking: false },
    { ...base, id: 'mug-1', sku: 'mug-1', name: 'Test mug', fulfillment_type: 'physical',
      price_cents: 1500, inventory_tracking: true, inventory: 5 },
    { ...base, id: 't-shirt-2', sku: 't-shirt-2', name: 'Fronteras T-Shirt', collection: 'fronteras',
      fulfillment_type: 'physical', category: 'apparel', shipping_preset: 'tshirt', price_cents: 3000,
      inventory_tracking: true, inventory: 0,
      localized_paths: { en: '/products/fronteras-t-shirt/', es: '/es/products/fronteras-t-shirt/' },
      variants: [{ id: 'm', label: 'M', sku: 't-shirt-2-m', price_cents: 3000, status: 'active', inventory: 0 }] },
    { ...base, id: 'ticket-1', slug: 'ticket-1', sku: 'ticket-1', fulfillment_type: 'ticket', price_cents: 2000,
      event_details: { starts_at: '2026-12-19T02:00:00Z', venue: 'Test theater' },
      variants: [{ id: 'supporter', label: 'Supporter', sku: 'ticket-1-supporter', price_cents: 2000, status: 'active' }] },
    { ...base, id: 'film-fatale-at-the-guild-cinema', status: 'archived', fulfillment_type: 'ticket',
      price_cents: 1500, event_details: { address: '3405 Central Ave NE\nAlbuquerque, NM 87106' } },
    { ...base, id: 'annihilation-1', status: 'archived', public: false, price_cents: 1000 },
    { ...base, id: 'rsvp-1', slug: 'rsvp-1', sku: 'rsvp-1', fulfillment_type: 'rsvp', price_cents: 0, turnstile_required: true,
      tax_category: 'admission', event_details: { ics: true, ticket_delivery: 'qr' } },
    { ...base, id: 'group', sku: 'group', fulfillment_type: 'rsvp', price_cents: 0, event_details: {
      registration: { max_party_size: 20, require_contact_name: false, require_attendee_names: true, questions: [] }
    } }
  ]
};

export const storeCatalogEnv = { STORE_CATALOG_JSON: JSON.stringify(storeFixtures) };
