// Only publish the storefront and the assets it uses. The full Store build
// (including the local dashboard, order pages and APIs) stays outside Pages.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { JSDOM } from 'jsdom';

process.chdir('dist');
const home = new JSDOM(readFileSync('index.html', 'utf8')).window.document;
const base = new URL(home.querySelector('link[rel="canonical"]').href);
assert.equal(base.href, 'https://aindaco1.github.io/whole-card-burners/');
assert.doesNotMatch(readFileSync('robots.txt', 'utf8'), /^\s*Sitemap:/im);
const files = new Set(['index.html', '404.html']);
const adminEntries = new Set(['admin/index.html', 'es/admin/index.html']);

function add(link) {
  if (!link || link.startsWith('#')) return;
  const url = new URL(link, base);
  if (url.origin !== base.origin) {
    assert.equal(url.origin, 'https://www.instagram.com');
    return;
  }
  assert.ok(url.pathname.startsWith(base.pathname), 'Outside Pages project: ' + link);
  const file = url.pathname.slice(base.pathname.length) + (url.pathname.endsWith('/') ? 'index.html' : '');
  if (!adminEntries.has(file)) assert.doesNotMatch(file, /(^|\/)(admin|api|orders|order-success)\//);
  files.add(file);
}

// Cart scripts load on intent. Font URLs in main.css are relative to assets/.
for (const name of ['add-on-utils', 'cart-provider', 'cart', 'buy-buttons']) files.add('assets/js/' + name + '.js');
for (const name of ['checkout-utils', 'shipping-option-utils', 'script-loader']) {
  files.add('shared/dust-wave-platform/packages/site-shell/src/' + name + '-browser.js');
}
for (const name of ['anton.woff2', 'inter-latin-variable.woff2', 'anton-OFL.txt', 'LICENSE-Inter.txt']) {
  files.add('assets/fonts/' + name);
}

// Following generated links also exercises both languages and avoids copying draft products.
for (const file of files) {
  if (adminEntries.has(file)) {
    // Only the two fixed, script-free handoffs may be served under /admin.
    const doc = new JSDOM(readFileSync(file, 'utf8')).window.document;
    const target = 'https://whole-card-burners-staging.jogo.workers.dev/' + dirname(file) + '/';
    assert.equal(doc.querySelector('meta[http-equiv="refresh"]').content, '0;url=' + target);
    assert.equal(doc.querySelector('meta[name=referrer]').content, 'no-referrer');
    assert.match(doc.querySelector('meta[name=robots]').content, /noindex/);
    assert.equal(doc.querySelector('a').href, target);
    assert.equal(doc.querySelector('script, form, iframe, [src], [data-worker-base]'), null);
  } else if (file.endsWith('.html')) {
    const html = readFileSync(file, 'utf8');
    const doc = new JSDOM(html).window.document;
    const adminPath = doc.documentElement.lang === 'es' ? 'es/admin/' : 'admin/';
    assert.equal(doc.querySelector('.studio-note a').getAttribute('href'), base.pathname + adminPath, file);
    if (file === 'index.html' || file === 'es/index.html') {
      const terms = new URL('terms/', new URL(file, base));
      for (const id of ['shipping-policy', 'returns-refunds']) {
        const href = terms.pathname + '#' + id;
        assert.ok(doc.querySelector('footer a[href="' + href + '"]'), 'Missing policy link: ' + href);
      }
    }
    assert.ok(doc.body.hasAttribute('data-studio-preview'));
    assert.match(doc.querySelector('meta[name=robots]').content, /noindex/);
    assert.match(doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content, /connect-src 'none'/);
    assert.doesNotMatch(html, /(?:studio@example\.com|127\.0\.0\.1|wholecardburners\.invalid|data-(?:worker-base|stripe-publishable-key)="[^"]+|stripe\.com)/);
    const cart = JSON.parse(doc.querySelector('[data-add-ons]').dataset.addOns);
    for (const product of cart.products) {
      add(product.image_url);
      add(product.source_url);
      if (product.status === 'active' && product.shipping_preset === 'card') assert.equal(product.inventory, 1);
    }
    for (const element of doc.querySelectorAll('[href],[src],[data-item-image],[data-item-url]')) {
      for (const key of ['href', 'src', 'data-item-image', 'data-item-url']) add(element.getAttribute(key));
    }
    for (const element of doc.querySelectorAll('[srcset],[imagesrcset]')) {
      const set = element.getAttribute('srcset') || element.getAttribute('imagesrcset');
      set.split(',').forEach(entry => add(entry.trim().split(/\s+/)[0]));
    }
  }
  mkdirSync(dirname('pages/' + file), {recursive: true});
  copyFileSync(file, 'pages/' + file);
}
assert.ok(files.has('es/index.html') && [...files].some(file => file.startsWith('products/')));
console.log('Verified ' + files.size + ' public Pages files for ' + base.href);
