#!/usr/bin/env node
import { auditPageMetadata } from '../shared/dust-wave-platform/packages/test-core/src/page-metadata.js';
import { hasCanonicalSitemap } from '../shared/dust-wave-platform/packages/test-core/src/robots.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAbsoluteSiteUrl, auditHreflang } from '../shared/dust-wave-platform/packages/test-core/src/hreflang.js';
import { JSDOM } from 'jsdom';
import { listProductFiles, readTopLevelScalar, splitFrontMatter } from './audit-product-content.mjs';
import {
  validateSitemapResponse,
  validateTextSitemapResponse
} from './audit-crawl-endpoints.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const siteDir = process.env.SEO_SITE_DIR || path.join(repoRoot, '_site');
const configPath = path.join(repoRoot, '_config.yml');

function fail(message) {
  throw new Error(message);
}

function readFile(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function siteBaseFromConfig() {
  const config = readFile(configPath);
  const platformSiteUrl = config.match(/^\s{2}site_url:\s*("?)(https?:\/\/[^\s"]+)\1\s*$/m);
  if (platformSiteUrl) return platformSiteUrl[2].replace(/\/+$/, '');
  const rootUrl = config.match(/^url:\s*("?)(https?:\/\/[^\s"]+)\1\s*$/m);
  if (rootUrl) return rootUrl[2].replace(/\/+$/, '');
  fail('Missing site URL in _config.yml');
}

function walkFiles(dir, suffix, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, suffix, files);
    } else if (entry.isFile() && fullPath.endsWith(suffix)) {
      files.push(fullPath);
    }
  }
  return files;
}

function routeForHtml(filePath) {
  return '/' + path.relative(siteDir, filePath).split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1');
}

function isAdminRoute(route) {
  return route === '/admin/' || route.startsWith('/admin/') || route === '/es/admin/' || route.startsWith('/es/admin/');
}

function isNoindex(document) {
  const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
  return /(^|,)\s*noindex\b/i.test(robots);
}

function parseJsonLd(document, route, errors) {
  const nodes = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
  return nodes.flatMap((node) => {
    const payload = node.textContent.trim();
    if (!payload) return [];
    try {
      const parsed = JSON.parse(payload);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch (error) {
      errors.push(`${route}: invalid JSON-LD (${error.message})`);
      return [];
    }
  });
}

function flattenGraph(jsonLd) {
  return jsonLd.flatMap((item) => Array.isArray(item['@graph']) ? item['@graph'] : [item]);
}

function hasType(node, typeName) {
  const type = node && node['@type'];
  return Array.isArray(type) ? type.includes(typeName) : type === typeName;
}

if (!fs.existsSync(siteDir)) {
  fail(`Built site not found at ${siteDir}. Run bundle exec jekyll build first.`);
}

const htmlFiles = walkFiles(siteDir, '.html');
const sitemapPath = path.join(siteDir, 'sitemap.xml');
const textSitemapPath = path.join(siteDir, 'sitemap.txt');
const robotsPath = path.join(siteDir, 'robots.txt');
const errors = [];
const sitemapLocs = new Set();
const sitemapUrls = [];
const seenCanonicals = new Map();
const titles = new Map();
const descriptions = new Map();
const alternates = new Map();
const locales = ['en', 'es', 'x-default'];

function checkUnique(seen, label, value, route) {
  if (seen.has(value)) errors.push(`${route}: duplicate ${label} also used by ${seen.get(value)}`);
  seen.set(value, route);
}

let siteBase = process.env.SEO_SITE_BASE || siteBaseFromConfig();
if (!process.env.SEO_SITE_BASE && fs.existsSync(robotsPath)) {
  const robotsSitemap = readFile(robotsPath).match(/^Sitemap:\s*(https?:\/\/[^\s]+)\/sitemap\.xml\s*$/m);
  if (robotsSitemap) siteBase = new URL(robotsSitemap[1]).origin;
}
if (!process.env.SEO_SITE_BASE && fs.existsSync(sitemapPath)) {
  const firstLoc = readFile(sitemapPath).match(/<loc>(https?:\/\/[^<]+)<\/loc>/);
  if (firstLoc) siteBase = new URL(firstLoc[1]).origin;
}

if (!fs.existsSync(sitemapPath)) errors.push('missing /sitemap.xml');
if (!fs.existsSync(textSitemapPath)) errors.push('missing /sitemap.txt');
if (!fs.existsSync(robotsPath)) errors.push('missing /robots.txt');

if (fs.existsSync(sitemapPath)) {
  const sitemapText = readFile(sitemapPath);
  const validation = validateSitemapResponse({
    response: new Response(sitemapText, { status: 200, headers: { 'content-type': 'application/xml' } }),
    body: sitemapText,
    baseUrl: siteBase
  });
  errors.push(...validation.errors.map((error) => `sitemap.xml: ${error}`));
  for (const loc of validation.urls) {
    sitemapLocs.add(loc);
    sitemapUrls.push(loc);
  }
  if (!sitemapText.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"')) {
    errors.push('sitemap.xml: missing xhtml namespace for hreflang alternates');
  }
  const sitemapDocument = new JSDOM(sitemapText, { contentType: 'text/xml' }).window.document;
  for (const entry of sitemapDocument.getElementsByTagName('url')) {
    const url = entry.querySelector('loc')?.textContent.trim();
    const links = entry.querySelectorAll('[rel="alternate"][hreflang]');
    const targets = new Map(Array.from(links, link => [link.getAttribute('hreflang'), link.getAttribute('href')]));
    if (targets.size !== links.length || targets.size !== locales.length || targets.get('x-default') !== targets.get('en')) {
      errors.push(`sitemap.xml: duplicate or incorrect default language for ${url}`);
    }
    alternates.set(url, targets);
  }
  if (sitemapDocument.querySelector('parsererror')) errors.push('sitemap.xml: malformed XML');
  if (!sitemapText.includes('xhtml:link rel="alternate"')) {
    errors.push('sitemap.xml: missing hreflang alternate links');
  }
}

if (fs.existsSync(textSitemapPath)) {
  const textSitemap = readFile(textSitemapPath);
  const validation = validateTextSitemapResponse({
    response: new Response(textSitemap, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } }),
    body: textSitemap,
    baseUrl: siteBase
  });
  errors.push(...validation.errors.map((error) => `sitemap.txt: ${error}`));
  if (JSON.stringify(validation.urls) !== JSON.stringify(sitemapUrls)) {
    errors.push('sitemap.txt: URL list must exactly match sitemap.xml');
  }
}

if (fs.existsSync(robotsPath)) {
  const robotsText = readFile(robotsPath);
  for (const required of ['Disallow: /admin/', 'Disallow: /es/admin/', 'Disallow: /api/']) {
    if (!robotsText.includes(required)) errors.push(`robots.txt: missing ${required}`);
  }
  for (const removed of ['Disallow: /orders/', 'Disallow: /es/orders/', 'Disallow: /order-success/', 'Disallow: /es/order-success/']) {
    if (robotsText.includes(removed)) errors.push(`robots.txt: ${removed} blocks crawlers from seeing noindex`);
  }
  if (!hasCanonicalSitemap(robotsText, siteBase)) {
    errors.push('robots.txt: sitemap directive is missing or not canonical');
  }
}

for (const filePath of htmlFiles) {
  const route = routeForHtml(filePath);

  const dom = new JSDOM(readFile(filePath));
  const { document } = dom.window;
  const robotsMeta = document.querySelector('meta[name="robots"]');
  if (!robotsMeta) errors.push(`${route}: missing robots meta tag`);

  const noindex = isNoindex(document);
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
  const description = document.querySelector('meta[name="description"]')?.content.trim() || '';
  if (/\{[{%]/.test(description + document.title)) errors.push(`${route}: unresolved template in metadata`);
  if (!noindex && (isAdminRoute(route) || /^\/(?:es\/)?(?:orders|order-success)\/|^\/404\.html$/.test(route))) {
    errors.push(`${route}: expected noindex`);
  }

  if (noindex) {
    if (canonical && sitemapLocs.has(canonical)) {
      errors.push(`${route}: noindex page appears in sitemap`);
    }
    continue;
  }

  const lang = document.documentElement.getAttribute('lang') || '';
  const h1Count = document.querySelectorAll('h1').length;

  if (!description || description.length < 40) errors.push(`${route}: missing or thin meta description`);
  if (lang !== (route.startsWith('/es/') ? 'es' : 'en')) errors.push(`${route}: incorrect html lang`);
  if (h1Count !== 1 || !document.querySelector('h1')?.textContent.trim()) errors.push(`${route}: expected one nonempty h1`);
  for (const selector of ['head title', 'meta[name="description"]', 'link[rel="canonical"]']) {
    if (document.querySelectorAll(selector).length !== 1) errors.push(`${route}: expected one ${selector}`);
  }
  checkUnique(titles, 'title', document.title, route);
  checkUnique(descriptions, 'description', description, route);
  if (document.querySelector('a:not([href]), a[href=""]')) errors.push(`${route}: anchor missing href`);
  if (canonical !== siteBase + route || document.querySelector('meta[property="og:url"]')?.content !== canonical) {
    errors.push(`${route}: canonical and og:url must match the rendered URL`);
  }

  const canonicalUrl = assertAbsoluteSiteUrl(canonical, siteBase, 'canonical', route, errors);
  if (canonicalUrl) {
    checkUnique(seenCanonicals, 'canonical', canonical, route);
    if (!sitemapLocs.has(canonical)) {
      errors.push(`${route}: indexable canonical is missing from sitemap`);
    }
  }

  errors.push(...auditPageMetadata(document, route));
  errors.push(...auditHreflang(document, {
    route, siteBase, lang, expectedLanguages: locales
  }));
  for (const locale of locales) {
    const links = document.querySelectorAll(`link[rel="alternate"][hreflang="${locale}"]`);
    const target = links[0]?.getAttribute('href');
    if (links.length !== 1 || target !== alternates.get(canonical)?.get(locale) ||
        (locale === lang && target !== canonical) || alternates.get(target)?.get(lang) !== canonical) {
      errors.push(`${route}: hreflang ${locale} must match the sitemap and link back`);
    }
  }

  const graph = flattenGraph(parseJsonLd(document, route, errors));
  const organization = graph.find((node) => hasType(node, 'Organization'));
  if (!organization) {
    errors.push(`${route}: JSON-LD missing Organization`);
  } else {
    const returnPolicy = organization.hasMerchantReturnPolicy;
    if (!returnPolicy || typeof returnPolicy !== 'object') {
      errors.push(`${route}: Organization JSON-LD missing merchant return policy`);
    } else {
      for (const field of ['applicableCountry', 'returnPolicyCategory']) {
        if (!returnPolicy[field]) errors.push(`${route}: MerchantReturnPolicy missing ${field}`);
      }
      if (returnPolicy.returnPolicyCategory === 'https://schema.org/MerchantReturnFiniteReturnWindow' && !returnPolicy.merchantReturnDays) {
        errors.push(`${route}: finite MerchantReturnPolicy missing merchantReturnDays`);
      }
      if (returnPolicy.returnPolicyCategory === 'https://schema.org/MerchantReturnNotPermitted' && returnPolicy.merchantReturnDays) {
        errors.push(`${route}: no-returns MerchantReturnPolicy must not publish merchantReturnDays`);
      }
    }
  }

  const isProductRoute = /^\/(?:es\/)?products\//.test(route);
  if (isProductRoute) {
    const product = graph.find((node) => hasType(node, 'Product'));
    if (!product) {
      errors.push(`${route}: JSON-LD missing Product`);
    } else {
      const itemPage = graph.find(node => hasType(node, 'ItemPage'));
      if (itemPage?.url !== canonical || product.url !== canonical || itemPage?.mainEntity?.['@id'] !== product['@id'] ||
          !product.image?.contentUrl || itemPage?.primaryImageOfPage?.['@id'] !== product.image['@id']) {
        errors.push(`${route}: ItemPage must identify this product and its primary image`);
      }
      if (product.inLanguage !== lang) {
        errors.push(`${route}: Product JSON-LD inLanguage (${product.inLanguage || 'missing'}) does not match html lang (${lang})`);
      }
      for (const field of ['name', 'description', 'image', 'sku', 'brand', 'offers']) {
        if (!product[field]) errors.push(`${route}: Product JSON-LD missing ${field}`);
      }
      const offers = Array.isArray(product.offers) ? product.offers : [product.offers];
      if (offers.length < 1) errors.push(`${route}: Product JSON-LD has no offers`);
      for (const offer of offers) {
        for (const field of ['price', 'priceCurrency', 'availability', 'itemCondition', 'seller']) {
          const isFreePrice = field === 'price' && offer?.[field] === 0;
          const isVariablePrice = field === 'price' && offer?.priceSpecification?.['@type'] === 'PriceSpecification' &&
            Number.isFinite(offer.priceSpecification.minPrice) && offer.priceSpecification.minPrice > 0 &&
            offer.priceSpecification.priceCurrency === offer.priceCurrency;
          if (!offer?.[field] && !isFreePrice && !isVariablePrice) errors.push(`${route}: Offer JSON-LD missing ${field}`);
        }
        const policyId = organization?.hasMerchantReturnPolicy?.['@id'];
        if (!policyId || offer?.hasMerchantReturnPolicy?.['@id'] !== policyId) {
          errors.push(`${route}: Offer JSON-LD must reference the Organization merchant return policy`);
        }
      }
    }
    const breadcrumbs = graph.find((node) => hasType(node, 'BreadcrumbList'));
    if (!breadcrumbs) {
      errors.push(`${route}: JSON-LD missing BreadcrumbList`);
    } else {
      const items = Array.isArray(breadcrumbs.itemListElement) ? breadcrumbs.itemListElement : [];
      if (items.length < 2) {
        errors.push(`${route}: BreadcrumbList should include home and product entries`);
      }
      for (const [index, item] of items.entries()) {
        if (item.position !== index + 1) errors.push(`${route}: BreadcrumbList position ${index + 1} is not stable`);
        if (!item.name) errors.push(`${route}: BreadcrumbList item ${index + 1} missing name`);
        assertAbsoluteSiteUrl(item.item, siteBase, `BreadcrumbList item ${index + 1}`, route, errors);
      }
    }
  } else {
    if (!graph.some((node) => hasType(node, 'WebSite'))) errors.push(`${route}: JSON-LD missing WebSite`);
    const list = graph.find(node => hasType(node, 'CollectionPage'))?.mainEntity;
    const cards = Array.from(document.querySelectorAll('.store-product-card__title a'), a => siteBase + a.getAttribute('href'));
    if (list?.numberOfItems !== cards.length || JSON.stringify(list?.itemListElement?.map(item => item.url)) !== JSON.stringify(cards)) {
      errors.push(`${route}: ItemList must match the visible cards in order`);
    }
  }
}

for (const url of sitemapLocs) {
  if (!seenCanonicals.has(url)) errors.push(`sitemap.xml: no indexable page for ${url}`);
}

for (const file of listProductFiles(repoRoot)) {
  const { frontMatter } = splitFrontMatter(readFile(file));
  const value = key => readTopLevelScalar(frontMatter, key);
  const route = value('permalink') || '/products/' + path.basename(file, '.md') + '/';
  const shouldIndex = ['active', 'sold_out'].includes(value('status') || 'active') && value('type') !== 'archive' &&
    !['public', 'sitemap', 'indexable'].some(key => value(key) === 'false') &&
    !['test_only', 'launch_test'].some(key => value(key) === 'true');
  if (shouldIndex !== sitemapLocs.has(siteBase + route)) {
    errors.push(`sitemap.xml: ${shouldIndex ? 'missing public' : 'unexpected hidden'} product ${route}`);
  }
}

if (errors.length > 0) {
  console.error('SEO audit failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`SEO audit passed for ${htmlFiles.length} HTML pages and ${sitemapLocs.size} sitemap URLs.`);
