import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from '@playwright/test';
import { auditPageMetadata } from '../shared/dust-wave-platform/packages/test-core/src/page-metadata.js';
import { detectImageType, imageDimensions } from '../shared/dust-wave-platform/packages/media-core/src/image-dimensions.js';

// Read only the public binder and card pages reached by the Pages packager.
export function collectPoster(doc, file, base) {
  const shop = !!doc.querySelector('.binder');
  const meta = key => doc.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content;
  if (!shop && !doc.querySelector('.storefront--product')) {
    assert.ok(!meta('og:image') && !meta('twitter:card') && !doc.querySelector('script[type="application/ld+json"]'), file);
    return;
  }
  assert.deepEqual(auditPageMetadata(doc, file), []);
  const directory = 'assets/share/' + file.replace(/index\.html$/, '');
  assert.equal(meta('og:url'), new URL(file.replace(/index\.html$/, ''), base).href);
  assert.equal(meta('og:image'), new URL(directory + 'poster.jpg', base).href);
  assert.deepEqual([...doc.querySelectorAll('#share a[download]')].map(link => link.getAttribute('href')),
    ['poster.jpg', 'story.jpg'].map(name => '/' + directory + name));
  assert.equal(meta('og:image:secure_url'), meta('og:image'));
  assert.equal(meta('twitter:card'), 'summary_large_image');
  for (const key of ['title', 'description', 'image', 'image:alt']) {
    assert.ok(meta('og:' + key), file + ': ' + key);
    assert.equal(meta('twitter:' + key), meta('og:' + key));
  }
  const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  assert.ok(!doc.querySelector('meta[property^="product:"]') && !graph.some(item => item.offers), file);
  const artist = doc.querySelector('.album-artist span');
  const images = [...doc.querySelectorAll('.store-product-card__image')].slice(0, 3);
  if (!shop) assert.ok(images.length, file + ': missing poster artwork');
  return {
    directory, lang: doc.documentElement.lang,
    type: meta('og:image:type'), width: Number(meta('og:image:width')), height: Number(meta('og:image:height')),
    title: shop ? '' : doc.querySelector('h1').textContent.trim(),
    category: artist.firstChild.textContent.trim(),
    by: artist.querySelector('br').nextSibling.textContent.trim(),
    artist: artist.querySelector('u').textContent.trim(),
    images: images.map(img => img.getAttribute('src'))
  };
}

export async function renderPosters(posters, files) {
  const html = readFileSync(new URL('./share-poster.html', import.meta.url), 'utf8')
    .replace('<!-- wordmark -->', readFileSync('../_includes/burners-mark.html', 'utf8'));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    // No server, remote requests, or storefront JS. Only serve already-public assets.
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const path = url.pathname.slice(1);
      if (url.origin !== 'https://poster.test') return route.abort();
      if (!path) return route.fulfill({ contentType: 'text/html', body: html });
      if (!files.has(path) || !path.startsWith('assets/')) return route.abort();
      return route.fulfill({ path });
    });
    await page.goto('https://poster.test/');
    async function render(poster, filename, width, height) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async ({ title, images, lang, artist, by, category }) => {
        document.documentElement.lang = lang;
        document.querySelector('.sheet').classList.toggle('shop', !title);
        document.querySelector('.credit span').textContent = category;
        document.querySelector('.credit b').textContent = by;
        document.querySelector('.credit u').textContent = artist;
        const name = document.querySelector('.name');
        name.textContent = title;
        const prints = document.querySelector('.prints');
        prints.replaceChildren();
        for (const src of images.reverse()) {
          const print = document.createElement('div');
          print.className = 'print';
          const image = new Image();
          image.className = 'store-product-card__image';
          image.src = src;
          print.append(image);
          prints.append(print);
          if (getComputedStyle(image).getPropertyValue('--edge')) print.classList.add('cut');
        }
        await Promise.all([...document.images].map(image => image.decode()));
        await document.fonts.ready;
        if (!(await document.fonts.load('100px Anton')).length) throw Error('Missing poster font');
        name.style.fontSize = '';
        for (let px = 144; px > 12 && (name.scrollWidth > name.clientWidth || name.offsetHeight > 295); px -= 2) {
          name.style.fontSize = px + 'px';
        }
      }, poster);
      const path = poster.directory + filename;
      mkdirSync(dirname(path), { recursive: true });
      const bytes = await page.screenshot({ path, quality: 91, type: 'jpeg' });
      assert.equal(detectImageType(bytes), poster.type);
      assert.deepEqual(imageDimensions(bytes, poster.type), { width, height });
      files.add(path);
      return createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    }
    for (const poster of posters) {
      poster.landscape = await render(poster, 'poster.jpg', poster.width, poster.height);
      poster.story = await render(poster, 'story.jpg', 1080, 1920);
    }
  } finally {
    await browser.close();
  }
}
