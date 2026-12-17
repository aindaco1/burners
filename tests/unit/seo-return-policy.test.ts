import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Render the actual Liquid includes so both Offer branches and policy settings
// are exercised without relying on a stale _site build or production services.
const renderScript = `
require 'bundler/setup'
require 'jekyll'
require 'json'
site = Jekyll::Site.new(Jekyll.configuration('source' => Dir.pwd, 'quiet' => true))
site.read
template = Liquid::Template.parse('{% include seo-meta.html %}{% include seo-json-ld.html %}')
puts JSON.generate(JSON.parse(STDIN.read).map do |request|
  site.config['seo']['merchant_return_policy'] = request.fetch('policy', {})
  site.config['preview_only'] = request.fetch('preview', false)
  page = request.fetch('page')
  template.render!(
    { 'site' => site.site_payload['site'], 'page' => page },
    registers: { site: site, page: page }
  )
end)
`;

type Request = { page: Record<string, unknown>, policy?: Record<string, unknown>, preview?: boolean };

function render(requests: Request[]) {
  const result: string[] = JSON.parse(execFileSync('ruby', ['-e', renderScript], {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, JEKYLL_ENV: 'production' },
    encoding: 'utf8',
    input: JSON.stringify(requests)
  }));
  return result.map(html => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'];
    const meta = (key: string) => doc.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.getAttribute('content');
    return { html, graph, meta, title: doc.title };
  });
}

describe('card previews and offers', () => {
  const page = {
    store_product: true, lang: 'en', shipping_preset: 'card', status: 'active',
    name: 'Ink & Paint', sku: 'wcb-123', url: '/products/ink/', inventory_tracking: true,
    inventory: 1, price: 50, teams: ['Cleveland Browns'], storefront_category: 'football', season: '2022'
  };

  it('uses the same price and stock for the link, native share title and structured offer', () => {
    const cases = [
      { fields: {}, label: '$50 USD', stock: true },
      { fields: { lang: 'es', price: 42.5 }, label: '$42.50 USD', stock: true },
      { fields: { price: 1000.01, inventory: 0, inventory_tracking: false }, label: '$1,000.01 USD', stock: true },
      { fields: { status: 'sold_out' }, label: 'Sold', stock: false },
      { fields: { lang: 'es', status: 'sold_out' }, label: 'Vendida', stock: false },
      { fields: { inventory: 0 }, label: 'Out of stock', stock: false },
      { fields: { inventory: 0, lang: 'es' }, label: 'Agotada', stock: false }
    ];
    const rendered = render(cases.map(({ fields }) => ({ page: { ...page, ...fields } })));
    cases.forEach(({ fields, label, stock }, i) => {
      const { meta, graph, title } = rendered[i];
      const card = { ...page, ...fields };
      const sport = card.lang === 'es' ? 'Fútbol americano' : 'Football';
      const art = card.lang === 'es' ? 'Arte en tarjeta de fútbol americano' : 'Football card art';
      expect(title).toBe(`Ink & Paint · ${art} | Whole Card Burners`);
      for (const prefix of ['og', 'twitter']) {
        expect(meta(prefix + ':title')).toBe('Ink & Paint · ' + label);
        expect(meta(prefix + ':description')).toBe(`Dusty Deen · Cleveland Browns · ${sport} · 2022`);
      }
      expect(meta('product:retailer_item_id')).toBe(page.sku);
      expect(meta('product:availability')).toBe(stock ? 'instock' : 'oos');
      expect(meta('product:price:amount')).toBe(stock ? String(card.price) : undefined);
      expect(meta('product:price:currency')).toBe(stock ? 'USD' : undefined);
      expect(graph.find(node => node.sku === page.sku).offers).toMatchObject({
        price: card.price, priceCurrency: 'USD', availability: 'https://schema.org/' + (stock ? 'InStock' : 'OutOfStock')
      });
    });
  });

  it('skips sample prices and avoids quoting a fixed amount for variable pricing', () => {
    const results = render([
      { preview: true, page }, { preview: true, page: { ...page, status: 'sold_out' } },
      { page: { ...page, pricing_mode: 'pay_what_you_want' } },
      { page: { ...page, variants: [{ price: 12 }, { price: 24 }] } }
    ]);
    for (const { meta } of results) {
      expect(meta('og:title')).toBe('Ink & Paint · Whole Card Burners');
      expect(meta('twitter:title')).toBe('Ink & Paint · Whole Card Burners');
      expect(meta('product:price:amount')).toBeUndefined();
    }
  });

  it('keeps authored card text inside JSON and omits unverified facts and sales terms on staging', () => {
    const name = 'Two "Tags" & </script><script>test</script>';
    const [{ html, graph, meta }] = render([{
      preview: true,
      page: { store_product: true, lang: 'en', shipping_preset: 'card', name,
        url: '/products/two-tags/', inventory: 1, price: 50 }
    }]);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(meta('og:title')).toBe(name + ' · Whole Card Burners');
    const card = graph.find(node => node['@type'].includes('VisualArtwork'));
    expect(card.name).toBe(name);
    for (const key of ['offers', 'category', 'additionalProperty', 'keywords']) expect(card).not.toHaveProperty(key);
    expect(graph.find(node => node['@type'] === 'Organization')).not.toHaveProperty('hasMerchantReturnPolicy');
  });
});

describe('rendered Offer return policies', () => {
  it.each(['en', 'es'].flatMap(lang => [false, true].map(variants => ({ lang, variants }))))(
    'links every Offer to the configured policy ($lang, variants=$variants)',
    ({ lang, variants }) => {
      const categories = ['MerchantReturnNotPermitted', 'MerchantReturnFiniteReturnWindow', 'MerchantReturnUnlimitedWindow'];
      const results = render(categories.map(category => ({
        policy: {
          applicable_country: 'CA',
          return_policy_category: `https://schema.org/${category}`,
          merchant_return_days: 30,
          return_method: 'https://schema.org/ReturnByMail',
          return_fees: 'https://schema.org/FreeReturn'
        },
        page: {
          store_product: true, lang, name: 'Mug', price: 20,
          url: `${lang === 'en' ? '' : '/es'}/products/mug/`,
          ...(variants ? { variants: [{ sku: 'small', price: 15 }, { sku: 'large', price: 20 }] } : {})
        }
      })));
      for (const [i, category] of categories.entries()) {
        const { graph } = results[i];
        const policy = graph.find(node => node['@type'] === 'Organization').hasMerchantReturnPolicy;
        const product = graph.find(node => node['@type'] === 'Product');
        const offers = Array.isArray(product.offers) ? product.offers : [product.offers];
        expect(offers).toHaveLength(variants ? 2 : 1);
        expect(product).not.toHaveProperty('review');
        expect(product).not.toHaveProperty('aggregateRating');
        expect(policy).toMatchObject({ applicableCountry: 'CA', returnPolicyCategory: `https://schema.org/${category}` });
        for (const offer of offers) {
          expect(offer.hasMerchantReturnPolicy).toEqual({ '@id': policy['@id'] });
          expect(offer).not.toHaveProperty('shippingDetails');
          expect(new URL(policy['@id']).pathname).toBe('/terms/');
          expect(new URL(policy['@id']).hash).toBe('#returns-refunds');
        }
        if (category === 'MerchantReturnFiniteReturnWindow') expect(policy.merchantReturnDays).toBe(30);
        else expect(policy).not.toHaveProperty('merchantReturnDays');
        if (category === 'MerchantReturnNotPermitted') {
          expect(policy).not.toHaveProperty('returnMethod');
          expect(policy).not.toHaveProperty('returnFees');
        }
      }
    }
  );
});
