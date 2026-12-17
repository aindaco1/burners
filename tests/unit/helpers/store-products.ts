// Store's other product types are regression fixtures, never shop merchandise.
const base = { public: true, status: 'active', currency: 'USD', tax_category: 'standard' };
export const storeFixtures = {
  version: 1, source: 'fixture', defaults: { currency: 'USD' },
  products: [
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
