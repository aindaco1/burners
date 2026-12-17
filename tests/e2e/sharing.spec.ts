import { expect, test } from '@playwright/test';

test('sharing a filtered binder keeps multiple real selections and drops unrelated data', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (url: string) => { document.body.dataset.copied = url; }
    } });
  });
  await page.goto('/es/?tag=creatures&tag=flight&collection=in-flight&stock=sold&token=private#fragment');
  const button = page.getByRole('button', { name: 'Compartir', exact: true });
  await expect(page.locator('#share a[download]').first()).toHaveAttribute('href', /\S/);
  await expect(page.locator('#share img')).not.toHaveAttribute('src');
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Compartir' });
  await expect(dialog.locator('[data-native]')).toBeHidden();
  await dialog.getByRole('button', { name: 'Copiar enlace' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Enlace copiado');
  const link = new URL((await page.locator('body').getAttribute('data-copied'))!);
  expect(link.pathname).toBe('/es/');
  expect(link.hash).toBe('');
  expect([...link.searchParams.entries()].sort()).toEqual([
    ['collection','in-flight'], ['stock','sold'], ['tag','creatures'], ['tag','flight']
  ]);
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await page.locator('[data-store-filter-clear]').click();
  await button.click();
  await dialog.locator('[data-copy]').click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', new URL('/es/', page.url()).href);
});

test('a card shares its canonical URL, handles a canceled share and supports manual copy', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      if (!document.body.dataset.shared) {
        document.body.dataset.shared = JSON.stringify(data);
        throw new DOMException('Canceled', 'AbortError');
      }
    } });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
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
  await expect(dialog.locator('input')).toBeHidden();
  expect(JSON.parse((await page.locator('body').getAttribute('data-shared'))!)).toEqual({
    title: 'Buggin Out · Whole Card Burners', url: canonical
  });
  await dialog.locator('[data-copy]').click();
  await expect(dialog.locator('input')).toBeFocused();
  await expect(dialog.locator('input')).toHaveValue(canonical);
  await dialog.locator('[data-native]').click();
  await expect(dialog).toBeHidden();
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
