import { renderPosters as render } from '../shared/dust-wave-platform/packages/build-core/src/posters.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  assert.deepEqual(auditPageMetadata(doc, file, { omitOffers: true, image: {type:'image/jpeg', width:1200, height:630} }), []);
  const directory = 'assets/share/' + file.replace(/index\.html$/, '');
  assert.equal(meta('og:url'), new URL(file.replace(/index\.html$/, ''), base).href);
  assert.equal(meta('og:image'), new URL(directory + 'poster.jpg', base).href);
  assert.deepEqual([...doc.querySelectorAll('#share a[download]')].map(link => link.getAttribute('href')),
    ['poster.jpg', 'story.jpg'].map(name => '/' + directory + name));
  assert.equal(meta('og:image:secure_url'), meta('og:image'));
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
  const assets = new Map([...files].filter(file => file.startsWith('assets/')).map(file => [file, file]));
  const jobs = [...posters].flatMap(data => [
    {data, key:'landscape', filename:'poster.jpg', width:data.width, height:data.height},
    {data, key:'story', filename:'story.jpg', width:1080, height:1920}
  ]);
  await render({
    launch: () => chromium.launch(), html, assets, jobs, quality: 91,
    compose({ title, images, lang, artist, by, category }) {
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
    },
    async layout() {
      const name = document.querySelector('.name');
      if (!(await document.fonts.load('100px Anton')).length) throw Error('Missing poster font');
      name.style.fontSize = '';
      for (let px = 144; px > 12 && (name.scrollWidth > name.clientWidth || name.offsetHeight > 295); px -= 2) {
        name.style.fontSize = px + 'px';
      }
    },
    write({data, key, filename, width, height}, bytes) {
      assert.equal(detectImageType(bytes), data.type);
      assert.deepEqual(imageDimensions(bytes, data.type), {width, height});
      const file = data.directory + filename;
      mkdirSync(dirname(file), {recursive:true});
      writeFileSync(file, bytes);
      files.add(file);
      data[key] = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    }
  });
}
