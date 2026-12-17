import { assertPreviewFiles } from '../shared/dust-wave-platform/packages/test-core/src/preview-files.js';
// Only the storefront, admin UI and their static dependencies go to Pages.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { JSDOM } from 'jsdom';
import { checkPrivateRoutes } from './audit-crawl-endpoints.mjs';
import { collectPoster, renderPosters } from './share-posters.mjs';
import { parseWranglerConfig } from './lib/wrangler-config.mjs';

const { vars } = parseWranglerConfig(readFileSync('worker/wrangler.staging.toml', 'utf8'));
process.chdir('dist');
const home = new JSDOM(readFileSync('index.html', 'utf8')).window.document;
const base = new URL(home.querySelector('link[rel="canonical"]').href);
const buildVersion = home.querySelector('[data-store-cart-runtime-loader]').dataset.assetVersion;
assert.match(buildVersion, /^\d+$/);
assert.equal(base.href, vars.SITE_BASE + '/');
// Admin preview frame, lazy imports and styles loaded on demand.
const files = new Set([
  'robots.txt',
  'index.html', '404.html', 'admin/email-preview-frame/index.html', 'assets/admin-event-followup.css',
  'assets/js/admin-settings-review.js', 'assets/js/software-management.js', 'assets/i18n.json'
]);
for (const name of ['marketing-assets', 'html-attribute']) {
  files.add('shared/dust-wave-platform/packages/admin-shell/src/' + name + '.js');
}
const adminEntries = new Set(['admin/index.html', 'es/admin/index.html']);
const posters = new Map();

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
  if (file.endsWith('.html')) {
    const html = readFileSync(file, 'utf8');
    const doc = new JSDOM(html).window.document;
    const poster = collectPoster(doc, file, base);
    if (poster) posters.set(file, poster);
    const config = doc.querySelector('[data-store-config-script]');
    if (config) {
      const messages = JSON.parse(config.dataset.runtimeMessages);
      assert.deepEqual(Object.keys(messages).sort(), adminEntries.has(file) ? ['admin', 'software'] : ['cart'], file);
    }
    assert.match(doc.querySelector('meta[name=robots]').content, /noindex/);
    assert.doesNotMatch(html, /studio@example\.com|127\.0\.0\.1|wholecardburners\.invalid|data-stripe-publishable-key="[^"]+|stripe\.com/);
    if (adminEntries.has(file)) {
      const dashboard = doc.querySelector('[data-admin-dashboard-script]').dataset;
      add(dashboard.adminDownloadModule);
      add(dashboard.adminQrModule);
      assert.equal(doc.querySelector('meta[http-equiv="refresh"]'), null);
      assert.equal(doc.querySelector('[data-worker-base]').dataset.workerBase, vars.WORKER_BASE);
      assert.match(doc.querySelector('#admin-login-form').dataset.adminTurnstileSiteKey, /^0x[\w-]+$/);
      assert.ok(doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content.includes(vars.WORKER_BASE));
    } else if (file !== 'admin/email-preview-frame/index.html') {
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
      assert.match(doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content, /connect-src 'none'/);
      assert.doesNotMatch(html, /data-worker-base="[^"]+/);
      const cart = JSON.parse(doc.querySelector('[data-add-ons]').dataset.addOns);
      for (const product of cart.products) {
        add(product.image_url);
        add(product.source_url);
        if (product.status === 'active' && product.shipping_preset === 'card') assert.equal(product.inventory, 1);
      }
    }
    for (const element of doc.querySelectorAll('[href],[src],[data-item-image],[data-item-url]')) {
      for (const key of ['href', 'src', 'data-item-image', 'data-item-url']) add(element.getAttribute(key));
    }
    for (const element of doc.querySelectorAll('[srcset],[imagesrcset]')) {
      const set = element.getAttribute('srcset') || element.getAttribute('imagesrcset');
      set.split(',').forEach(entry => add(entry.trim().split(/\s+/)[0]));
    }
  }
}

await renderPosters(posters.values(), files);

// Keep cached scripts and styles across card publishes. The lazy cart and
// dashboard modules share the same version as their loaders.
const assets = createHash('sha256');
for (const file of [...files].sort()) {
  if (/\.(css|js)$/.test(file)) assets.update(file).update('\0').update(readFileSync(file));
}
const version = assets.digest('hex').slice(0, 16);
for (const file of files) {
  const destination = 'pages/' + file;
  mkdirSync(dirname(destination), {recursive: true});
  if (file.endsWith('.html')) {
    const html = readFileSync(file, 'utf8')
      .replaceAll('.css?v=' + buildVersion, '.css?v=' + version)
      .replaceAll('.js?v=' + buildVersion, '.js?v=' + version)
      .replaceAll('data-asset-version="' + buildVersion + '"', 'data-asset-version="' + version + '"');
    const poster = posters.get(file);
    writeFileSync(destination, poster ? html
      .replaceAll(poster.directory + 'poster.jpg', poster.directory + 'poster.jpg?v=' + poster.landscape)
      .replaceAll(poster.directory + 'story.jpg', poster.directory + 'story.jpg?v=' + poster.story) : html);
  } else {
    copyFileSync(file, destination);
  }
}
assertPreviewFiles('pages', files);
const robots = readFileSync('pages/robots.txt', 'utf8');
assert.doesNotMatch(robots, /^\s*Sitemap:/im);
assert.deepEqual(checkPrivateRoutes(robots), []);
assert.ok(files.has('es/index.html') && [...files].some(file => file.startsWith('products/')));
for (const entry of adminEntries) assert.ok(files.has(entry), entry);
console.log('Verified ' + files.size + ' public Pages files for ' + base.href);
