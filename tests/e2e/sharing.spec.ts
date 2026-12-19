import { installShareProbe } from '../../shared/dust-wave-platform/packages/test-core/src/rendering.js';
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './helpers/accessibility';

test('sharing a filtered binder keeps multiple real selections and drops unrelated data', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.addInitScript(installShareProbe, {native:false});
  await page.goto('/es/?tag=creatures&tag=flight&collection=in-flight&stock=sold&token=private#fragment');
  const button = page.getByRole('button', { name: 'Compartir', exact: true });
  await expect(page.locator('#share a[download]').first()).toHaveAttribute('href', /\S/);
  await expect(page.locator('#share img')).not.toHaveAttribute('src');
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Compartir' });
  await expect(dialog.locator('[data-native]')).toBeHidden();
  await dialog.getByRole('button', { name: 'Copiar enlace' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Enlace copiado');
  const link = new URL(await page.evaluate(() => (window as any).shareProbe.calls.at(-1)));
  expect(link.pathname).toBe('/es/');
  expect(link.hash).toBe('');
  expect([...link.searchParams.entries()].sort()).toEqual([
    ['collection','in-flight'], ['stock','sold'], ['tag','creatures'], ['tag','flight']
  ]);
  const title = await page.locator('meta[property="og:title"]').getAttribute('content');
  const destinations = dialog.getByRole('link', { name: /^Compartir / });
  await expect(destinations).toHaveCount(7);
  for (const anchor of await destinations.all()) {
    const target = new URL((await anchor.getAttribute('href'))!);
    expect([...target.searchParams.values()]).toContainEqual(expect.stringContaining(link.href));
    expect(decodeURIComponent(target.href)).not.toMatch(/token|private|#fragment/);
    if (target.protocol === 'mailto:') {
      expect(target.searchParams.get('subject')).toBe(title);
    } else {
      await expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
    }
  }
  const bluesky = dialog.getByRole('link', { name: 'Compartir en Bluesky' });
  const postText = async () => new URL((await bluesky.getAttribute('href'))!).searchParams.get('text');
  expect(await postText()).toBe(title + ' ' + link.href);
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await page.locator('[data-store-filter-clear]').click();
  await button.click();
  expect(await postText()).toBe(title + ' ' + new URL('/es/', page.url()).href);
  await dialog.locator('[data-copy]').click();
  expect(await page.evaluate(() => (window as any).shareProbe.calls.at(-1))).toBe(new URL('/es/', page.url()).href);
});

test('a card shares its canonical URL, handles a canceled share and supports manual copy', async ({ page }) => {
  await page.addInitScript(installShareProbe, {cancelNext:true, clipboard:false});
  await page.goto('/products/buggin-out/?utm_source=test#sample');
  const canonical = new URL('/products/buggin-out/', page.url()).href;
  const dialog = page.locator('#share');
  await expect(dialog.locator('img')).not.toHaveAttribute('src');
  await page.locator('.share-open').click();
  await expect(dialog.locator('[data-share-title]')).toHaveText('Buggin Out · Whole Card Burners');
  await expect(dialog.locator('[data-share-description]')).toHaveText('Dusty Deen · Cleveland Browns · Football · 2022');
  await expect(dialog.locator('img')).toHaveAttribute('src', (await page.locator('meta[property="og:image"]').getAttribute('content'))!);
  await dialog.locator('[data-native]').click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[readonly]')).toBeHidden();
  const reddit = new URL((await dialog.getByRole('link', { name: 'Share on Reddit' }).getAttribute('href'))!);
  expect(reddit.searchParams.get('url')).toBe(canonical);
  expect(await page.evaluate(() => (window as any).shareProbe.calls[0])).toEqual({
    title: 'Buggin Out · Whole Card Burners', url: canonical
  });
  await dialog.locator('[data-copy]').click();
  await expect(dialog.locator('input[readonly]')).toBeFocused();
  await expect(dialog.locator('input[readonly]')).toHaveValue(canonical);
  await dialog.locator('[data-native]').click();
  await expect(dialog).toBeHidden();
});

test('the Spanish share bar keeps its icons together at the phone breakpoint', async ({ page }) => {
  await page.addInitScript(installShareProbe, {});
  await page.goto('/es/');
  await page.locator('.share-open').click();
  const icons = page.locator('.dw-share-bar svg');
  await expect(icons).toHaveCount(10);
  await expect.poll(() => icons.evaluateAll(items => items.every(svg => (svg as SVGSVGElement).getBBox().width > 0))).toBe(true);
  for (const width of [320, 544, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    const rows = await icons.evaluateAll(items => items.map(svg => svg.getBoundingClientRect().top));
    expect([...new Set(rows)].map(top => rows.filter(row => row === top).length)).toEqual([5, 5]);
  }
});

test('the Mastodon picker validates the server and shares only the public URL', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    window.open = (...args) => { (window as any).opened = args; return null; };
  });
  await page.goto('/products/godzirra/?token=private');
  await page.locator('.share-open').press('Enter');
  const dialog = page.locator('#share');
  const toggle = dialog.getByRole('button', { name: 'Share on Mastodon' });
  await toggle.press('Enter');
  const host = dialog.getByRole('textbox', { name: 'Mastodon server' });
  await expect(host).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expectNoAxeViolations(page, '#share');
  await host.fill('social.example/@artist');
  await host.press('Enter');
  await expect(host).toHaveJSProperty('validationMessage', 'Enter a server name such as mastodon.social.');
  expect(await page.evaluate(() => (window as any).opened)).toBeUndefined();
  await host.fill('social.example');
  await host.press('Enter');
  const [url, target, features] = await page.evaluate(() => (window as any).opened);
  expect([target, features]).toEqual(['_blank', 'noopener,noreferrer']);
  expect(new URL(url).origin).toBe('https://social.example');
  expect(new URL(url).searchParams.get('text')).toBe('Godzirra · Whole Card Burners ' + new URL('/products/godzirra/', page.url()).href);
  await expect(toggle).toBeFocused();
  await expect(host).toBeHidden();
});

test('copy and the original photo remain usable without the share link script', async ({ page }) => {
  await page.route('**/share-links-browser.js*', route => route.abort());
  await page.addInitScript(installShareProbe, { native: false });
  await page.goto('/products/godzirra/');
  await page.locator('.share-open').click();
  const dialog = page.locator('#share');
  await expect(dialog.locator('[data-network], [data-mastodon]')).toHaveCount(0);
  await expect(dialog.getByRole('link', { name: 'Save image' })).toHaveAttribute('download', /godzirra\.jpg$/);
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Link copied');
});

test('preview markup describes the visible binder and artwork without offering sample stock', async ({ page }) => {
  const graph = async () => JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)['@graph'];
  for (const lang of ['/', '/es/']) {
    await page.goto(lang);
    const list = (await graph()).find(node => node['@type'] === 'CollectionPage').mainEntity;
    const links = await page.locator('.store-product-card__title a').evaluateAll(links =>
      links.map(link => ({ url: (link as HTMLAnchorElement).href, name: link.textContent })));
    expect(list.numberOfItems).toBe(links.length);
    expect(list.itemListElement.map(({ url, name }) => ({ url, name }))).toEqual(links);
    for (const slug of ['buggin-out', 'godzirra']) {
      await page.goto(lang + 'products/' + slug + '/');
      const nodes = await graph();
      const card = nodes.find(node => node['@type'].includes('VisualArtwork'));
      expect(card['@type']).toContain('Product');
      expect(card.name).toBe(await page.locator('h1').textContent());
      expect(card.url).toBe(page.url());
      expect(nodes.find(node => node['@id'] === card.creator['@id'])).toMatchObject({ '@type':'Person', name:'Dusty Deen' });
      expect(card.image.caption).toBe(await page.locator('.store-product-card__image').getAttribute('alt'));
      expect(card.additionalProperty.map(({ propertyID, value }) => [propertyID, value])).toEqual(
        await page.locator('[data-card-filter]').evaluateAll(links =>
          links.map(link => [link.getAttribute('data-card-filter'), link.textContent?.trim()])));
      expect(card).not.toHaveProperty('offers');
      expect(card).not.toHaveProperty('dateCreated');
      await expect(page.locator('meta[property^="product:"]')).toHaveCount(0);
      for (const key of ['title', 'description']) {
        const content = await page.locator(`meta[property="og:${key}"]`).getAttribute('content');
        await expect(page.locator(`meta[name="twitter:${key}"]`)).toHaveAttribute('content', content!);
        expect(content).not.toMatch(/\$|\b(USD|Sold|Vendida|Agotada)\b/);
      }
      await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    }
  }
  for (const url of ['/admin/', '/es/admin/', '/orders/', '/order-success/', '/404.html']) {
    await page.goto(url);
    await expect(page.locator('meta[property^="og:"], meta[name^="twitter:"], script[type="application/ld+json"], #share')).toHaveCount(0);
  }
});

test('one Instagram control uses the prepared Story and leaves Save poster intact', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/');
  for (let n = 0; n < 2; n++) {
    await page.locator('.share-open').click();
    await expect(page.locator('#share [data-instagram]')).toHaveCount(1);
    const prepared = await page.locator('#share [data-story]').count();
    await expect(page.locator('#share [data-story]')).toBeHidden();
    await expect(page.getByRole('link', { name: prepared ? /Save poster/ : /Save image/ })).toBeVisible();
    await page.locator('.share-downloads [data-instagram]').click();
    await expect(page.locator('[data-save]')).toBeEnabled();
    if (prepared) {
      const match = await page.locator('.dw-share-art canvas').evaluate(async (canvas: HTMLCanvasElement) => {
        const img = new Image();
        img.src = document.querySelector<HTMLAnchorElement>('[data-story]')!.href;
        await img.decode();
        const original = document.createElement('canvas');
        original.width = 1080;
        original.height = 1920;
        original.getContext('2d')!.drawImage(img, 0, 0);
        return canvas.toDataURL() === original.toDataURL();
      });
      expect(match).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#share [data-instagram]')).toBeFocused();
    await page.keyboard.press('Escape');
  }
});
