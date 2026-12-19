import { useStoreFixture } from './helpers/store';
import { test, expect } from '@playwright/test';
import { expectNoHorizontalOverflow } from './helpers/mobile';
import { gotoDomReady } from './helpers/navigation';
import { routeCheckoutHold } from './helpers/checkout';
import { expectInsetCaret, waitForStableRendering } from './helpers/rendering';

const SITE_BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4002';

const CART_ROOT = '[data-store-cart-root]';
const PRODUCT_CARD = '[data-store-product-card]';
const LEGACY_CART_SELECTORS = [
  '[data-' + 'pool-cart-root]',
  '.' + 'pool' + 'cart-add-item',
  '[data-' + 'pool' + 'cart-add-item]'
].join(', ');

async function clearCartStorage(page: any) {
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
}

async function firstProductCard(page: any) {
  const card = page.locator(PRODUCT_CARD).filter({ hasText: 'Fronteras T-Shirt' });
  await expect(card).toHaveCount(1);
  await expect(card.locator('[data-store-availability]')).toHaveAttribute('data-store-inventory-state', 'low');
  return card;
}

async function productCardImageMetrics(page: any, limit = 3) {
  return page.locator(`${PRODUCT_CARD} img.store-product-card__image`).evaluateAll((images: HTMLImageElement[], limit: number) => images
    .slice(0, limit)
    .map((image) => ({
      alt: image.alt,
      src: image.getAttribute('src') || '',
      loading: image.getAttribute('loading') || '',
      complete: image.complete,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      currentSrc: image.currentSrc,
      objectFit: window.getComputedStyle(image).objectFit
    })), limit);
}

test.describe('Store Public Page Controls', () => {
  test.beforeEach(async ({ page }) => {
    await clearCartStorage(page);
  });

  test('Spanish card titles open the localized artwork and keep the Pages route', async ({ page }) => {
    await gotoDomReady(page, '/es/');
    const titleLink = page.locator('.store-product-card__title a').first();
    const title = await titleLink.innerText();
    await expect(titleLink).toHaveAttribute('href', /^\/es\/products\/[^/]+\/$/);
    const href = await titleLink.getAttribute('href');
    await titleLink.click();
    await expect(page).toHaveURL(new URL(href!, SITE_BASE).href);
    await expect(page.locator('h1')).toHaveText(title, { useInnerText: true });
  });

  test('the binder fits desktop and mobile layouts without clipping the artwork labels', async ({ page }) => {
    await gotoDomReady(page, '/');
    for (const [width, columns] of [[1280, 3], [768, 2], [390, 2], [320, 2]]) {
      await page.setViewportSize({ width, height: 900 });
      await waitForStableRendering(page);
      const grid = page.locator('.storefront__grid');
      expect(await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(columns);
      await expectNoHorizontalOverflow(page);
      expect(await grid.locator('.store-product-card__title a, .card-facts a').evaluateAll(
        links => links.filter(link => link.scrollWidth > link.clientWidth + 1).map(link => link.textContent)
      )).toEqual([]);
    }
  });

  test('mobile cards preload the first visible artwork and size responsive portraits appropriately', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    try {
      const page = await context.newPage();
      await gotoDomReady(page, '/');
      const firstCard = page.locator(PRODUCT_CARD).first();
      const preload = page.locator('link[rel="preload"][as="image"]');
      const firstSource = firstCard.locator('source');
      if (await firstSource.count()) {
        await expect(preload).toHaveAttribute('imagesrcset', (await firstSource.getAttribute('srcset'))!);
        await expect(preload).toHaveAttribute('imagesizes', (await firstSource.getAttribute('sizes'))!);
      } else {
        await expect(preload).toHaveAttribute('href', (await firstCard.locator('img').getAttribute('src'))!);
      }
      const picture = page.locator(`${PRODUCT_CARD} picture`).first();
      const sizes = await picture.locator('source').getAttribute('sizes');
      expect(sizes).toBeTruthy();
      // The 158px binder slot needs only the 320px file at 2x, including its preload.
      await expect.poll(() => picture.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.currentSrc)).toMatch(/-320\.webp$/);
    } finally {
      await context.close();
    }
  });

  test('product card images survive product navigation and browser back', async ({ page }) => {
    await gotoDomReady(page, '/');
    await expect.poll(async () => {
      const images = await productCardImageMetrics(page, 3);
      return images.length === 3 && images.every((image) => image.complete && image.naturalWidth > 0);
    }).toBe(true);

    await page.locator('a.store-product-card__media[href="/products/buggin-out/"]').click();
    await expect(page).toHaveURL(/\/products\/buggin-out\/$/);
    await expect(page.locator('h1')).toContainText('Buggin Out');
    await expect.poll(async () => {
      const images = await productCardImageMetrics(page, 1);
      return images.length === 1 && images[0].loading === 'eager' && images[0].complete && images[0].naturalWidth > 0;
    }).toBe(true);

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(async () => {
      const images = await productCardImageMetrics(page, 3);
      return images.length === 3 && images.every((image) => image.complete && image.naturalWidth > 0);
    }).toBe(true);
    await expectNoHorizontalOverflow(page);
  });

  for (const home of ['/', '/es/']) {
    test('the admin link opens the localized dashboard and returns to ' + home, async ({ page }) => {
      await gotoDomReady(page, home);
      const link = page.locator('.studio-note a');
      await expect(link).toHaveAttribute('href', home + 'admin/');
      await link.click();
      await expect(page).toHaveURL(new URL(home + 'admin/', SITE_BASE).href);
      await expect(page.locator('#admin-login-form')).toBeVisible();
      await page.locator('.studio-note a').click();
      await expect(page).toHaveURL(new URL(home, SITE_BASE).href);
    });

    test('compact controls keep their names, keyboard actions and framing at ' + home, async ({ page }) => {
      await gotoDomReady(page, home);
      const toggle = page.locator('.album-toggle');
      const mat = page.locator('[data-view="mat"]');
      await toggle.press('Enter');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      for (const width of [1280, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await waitForStableRendering(page);
        await expectNoHorizontalOverflow(page);
        await expect(toggle).toHaveAccessibleName(/Filters|Filtros/);
        await expect(mat).toHaveAccessibleName(/Work mat|Mesa/);
        const tops = await page.locator('.album-tools button').evaluateAll(buttons =>
          buttons.map(button => Math.round(button.getBoundingClientRect().top)));
        expect(new Set(tops).size, `Toolbar at ${width}px: ${tops}`).toBe(1);
      }
      await mat.press('Space');
      await expect(page.locator('.binder')).toHaveClass(/work-mat/);
      await toggle.press('Enter');
      await expect(page.locator('#album-filters')).toBeHidden();
      await expect(mat).toHaveAttribute('aria-pressed', 'true');
    });

    test('teams follow the chosen sport and browser history at ' + home, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoDomReady(page, home);
      const team = page.locator('[data-team-picker]');
      const options = team.locator('option:not([value=""])');
      await expect(page.locator('.album-toggle')).toBeVisible();
      await expect(options).toHaveCount(0);
      await page.locator('.album-toggle').click();
      const sport = (id: string) => page.locator(`[data-filter-options="sport"] button[value="${id}"]`);
      await expect(options).toHaveCount(276);
      await waitForStableRendering(page);
      await expect(team).toHaveCSS('font-size', '16px');
      // Compare the rendered lowercase height while keeping the native select at 16px.
      const probe = await page.addStyleTag({ content: '#album-filters :is(select, button) { text-underline-offset: 1ex; }' });
      const buttonHeight = await sport('football').evaluate(el => getComputedStyle(el).textUnderlineOffset);
      const pickerHeight = await team.evaluate(el => getComputedStyle(el).textUnderlineOffset);
      await probe.evaluate(el => el.remove());
      expect(Math.abs(parseFloat(pickerHeight) - parseFloat(buttonHeight))).toBeLessThan(0.25);
      await expectInsetCaret(team);
      const browns = await team.locator('option[value="cleveland browns"]').elementHandle();
      await team.selectOption('cleveland browns');
      expect(await browns!.evaluate(option => option.isConnected && option.matches(':disabled'))).toBe(true);
      const football = page.url();
      await sport('basketball').click();
      expect(new URL(page.url()).searchParams.has('team')).toBe(false);
      await expect(team.locator('option[value="cleveland browns"]')).toHaveCount(0);
      await expect(page.locator('[data-filter-options="team"] button')).toHaveCount(0);
      await expect(page.locator('#horsin-around')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(football);
      await expect(page.locator('#buggin-out')).toBeVisible();
      await expect(page.locator('[data-filter-options="team"] button')).toHaveText('Cleveland Browns');
      for (const [id, count, example] of [
        ['basketball', 71, 'Seattle SuperSonics'], ['football', 52, 'Houston Oilers'],
        ['soccer', 45, 'Miami Fusion'], ['hockey', 49, 'Quebec Nordiques'], ['baseball', 62, 'Montreal Expos']
      ] as const) {
        await sport(id).click();
        await expect(options).toHaveCount(count);
        await expect(team.locator('option[value="new york giants"]')).toHaveCount(
          ['baseball', 'football'].includes(id) ? 1 : 0
        );
        await team.selectOption({ label: example });
        await expect(page.locator('[data-filter-options="team"] button')).toHaveText(example);
        await expectNoHorizontalOverflow(page);
      }
      await page.locator('[data-store-filter-clear]').click();
      await expect(options).toHaveCount(276);
      await gotoDomReady(page, home + '?sport=soccer&team=cleveland+browns');
      await expect(page).toHaveURL(new URL(home + '?sport=soccer', SITE_BASE).href);
      await expect(options).toHaveCount(45);
      await gotoDomReady(page, home + '?year=2022');
      await expect(page).toHaveURL(new URL(home + '?season=2022', SITE_BASE).href);
      await expect(page.locator('[data-filter-options="year"]')).toHaveCount(0);
    });

    test('combined card filters survive sharing, back, forward and clear at ' + home, async ({ page }) => {
      await gotoDomReady(page, home);
      const cards = page.locator(PRODUCT_CARD + ':visible');
      const total = await cards.count();
      await expect(page.locator('[data-filter-options="tag"] button').filter({ hasText: /football|basketball/i })).toHaveCount(0);
      await page.locator('.album-toggle').click();
      await page.locator('[data-filter-options="collection"] button[value="creature-features"]').click();
      await page.locator('[data-team-picker]').selectOption('cleveland browns');
      await expect(cards).toHaveCount(1);
      await expect(cards).toHaveAttribute('id', 'buggin-out');
      const shared = page.url();
      await page.reload();
      await expect(cards).toHaveCount(1);
      await page.locator('[data-stock="sold"]').click();
      await expect(page.locator('[data-binder-empty]')).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(shared);
      await expect(cards).toHaveCount(1);
      await page.goForward();
      await expect(cards).toHaveCount(0);
      await page.locator('[data-store-filter-clear]').click();
      await expect(cards).toHaveCount(total);
      await expect(page).toHaveURL(new URL(home, SITE_BASE).href);
    });

    test('metadata on the binder and detail pages links to the same filtered cards at ' + home, async ({ page }) => {
      await gotoDomReady(page, home);
      const card = page.locator('#buggin-out');
      const links = card.locator('a[data-card-filter]');
      const facts = card.locator('.card-facts');
      const labels = await facts.ariaSnapshot();
      await expect(links.locator('svg[aria-hidden="true"]')).toHaveCount(5);
      const urls = await links.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).href));
      expect(urls.map(href => new URL(href).search)).toEqual(expect.arrayContaining([
        '?collection=creature-features', '?sport=football', '?team=cleveland+browns&sport=football',
        '?season=2022', '?tag=creatures'
      ]));
      await card.locator('[data-card-filter="sport"]').click();
      await expect(card).toBeVisible();
      await card.locator('.store-product-card__media').click();
      await expect(page.locator('h1')).toHaveText('Buggin Out');
      expect(await facts.ariaSnapshot()).toBe(labels);
      expect(await links.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).href))).toEqual(urls);
      for (const href of urls) {
        await links.filter({ visible: true }).nth(urls.indexOf(href)).click();
        await expect(page).toHaveURL(href);
        await expect(card).toBeVisible();
        await expect(page.locator('[data-store-filter-clear]')).toBeVisible();
        const filter = new URL(href).search;
        expect(await page.locator(PRODUCT_CARD + ':visible').evaluateAll((cards, query) =>
          cards.every(item => Array.from(item.querySelectorAll('a[data-card-filter]')).some(link =>
            (link as HTMLAnchorElement).search === query)), filter)).toBe(true);
        await page.goBack();
      }
    });
  }

  for (const width of [390, 768, 1280]) {
    test('unique originals and sold artwork have correct preview controls at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await gotoDomReady(page, '/');
      await expect(page.locator(LEGACY_CART_SELECTORS)).toHaveCount(0);
      await expect(page.locator(PRODUCT_CARD + ' [data-store-quantity]:visible')).toHaveCount(0);
      await expect(page.locator('#buggin-out .store-add-item')).toHaveAttribute('data-item-max-quantity', '1');
      await expect(page.locator('#love-lizard [data-store-availability]')).toBeVisible();
      await expect(page.locator('#love-lizard .store-add-item')).toBeDisabled();
      await expect(page.locator('#love-lizard .card-facts')).toBeVisible();
      await waitForStableRendering(page);
      for (const add of await page.locator('.binder .store-add-item:enabled').all()) {
        await add.scrollIntoViewIfNeeded();
        expect(await add.evaluate(button => {
          const { x, y, width } = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(x + width / 2, y + 5));
        })).toBe(true);
      }
      await expectNoHorizontalOverflow(page);
    });
  }

  for (const localePrefix of ['', '/es']) {
    test(`product detail option caret stays visible during focus and selection (${localePrefix || 'en'})`, async ({ page }) => {
      await useStoreFixture(page);
      await gotoDomReady(page, `${localePrefix}/products/fronteras-t-shirt/`);
      const select = page.locator('[data-store-variant-select]');
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await expectInsetCaret(select);
        await select.selectOption('l');
        await select.press('Tab');
        await expect(select).toHaveValue('l');
        await expect(page.locator('button.store-add-item')).toContainText('$30');
        await expectNoHorizontalOverflow(page);
      }
    });
  }

  test('archived Film Fatale stays out of the catalog and cannot be added from its direct page', async ({ page }) => {
    await useStoreFixture(page);
    await gotoDomReady(page, '/');
    await expect(page.locator('#film-fatale-at-the-guild-cinema')).toHaveCount(0);

    const catalog = await page.evaluate(async () => (await fetch('/api/products.json')).json());
    expect(catalog.products).toContainEqual(expect.objectContaining({ id: 't-shirt-2' }));
    expect(catalog.products.some((product: { id?: string }) => (
      product.id === 'film-fatale-at-the-guild-cinema'
    ))).toBe(false);

    await gotoDomReady(page, '/products/film-fatale-at-the-guild-cinema/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);
    const archivedCard = page.locator('.storefront__product-detail [data-store-product-card]').first();
    const addButton = archivedCard.locator('button.store-add-item');
    await expect(archivedCard).toBeVisible();
    await expect(addButton).toBeDisabled();
    await expect(addButton).toHaveAttribute('aria-disabled', 'true');
    await expect(addButton).toHaveAttribute('data-product-status', 'archived');
    await expect(addButton).toHaveText(/sold out/i);
  });

  test('card language links and canonical URLs use the corresponding localized detail page', async ({ page }) => {
    await gotoDomReady(page, '/products/buggin-out/');
    for (const locale of ['en', 'es']) {
      const path = (locale === 'es' ? '/es' : '') + '/products/buggin-out/';
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', SITE_BASE + path);
      await expect(page.locator('a[hreflang="' + locale + '"]')).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('h1')).toHaveText('Buggin Out');
      await expect(page.locator('button.store-add-item')).toHaveAccessibleName(/Buggin Out/);
      await expect(page.locator('.card-facts [data-card-filter="sport"]')).toHaveText(locale === 'es' ? 'Fútbol americano' : 'Football');
      await expectNoHorizontalOverflow(page);
      if (locale === 'en') await page.locator('a[hreflang="es"]').click();
    }
  });

  test('product availability warning follows selected variant inventory', async ({ page }) => {
    await useStoreFixture(page);
    await gotoDomReady(page, '/');

    const card = await firstProductCard(page);
    const variantSelect = card.locator('[data-store-variant-select]');
    await variantSelect.evaluate((select: HTMLSelectElement) => {
      const option = select.options[select.selectedIndex];
      option.setAttribute('data-inventory', '3');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await expect(card.locator('[data-store-availability]')).toHaveText('Only 3 left');
    await expect(card.locator('[data-store-availability]')).toHaveAttribute('data-store-inventory-state', 'low');
    await expect(card.locator('button.store-add-item')).toHaveAttribute('data-product-inventory', '3');
    await expectNoHorizontalOverflow(page);
  });

  test('homepage and product detail refresh the mug from confirmed live inventory', async ({ page }) => {
    await useStoreFixture(page);
    let inventoryRequests = 0;
    await page.route('**/api/store/inventory', async (route: any) => {
      inventoryRequests += 1;
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': '*',
          'cache-control': 'public, max-age=15'
        },
        body: JSON.stringify({
          ok: true,
          status: 'ready',
          inventory: {
            'mug-1': { available: 4 }
          }
        })
      });
    });

    await gotoDomReady(page, '/');
    const homeMug = page.locator(PRODUCT_CARD).filter({ hasText: 'DUST WAVE Mug' });
    await expect(homeMug.locator('[data-store-availability]')).toHaveText('Only 4 left');
    await expect(homeMug.locator('.store-add-item')).toHaveAttribute('data-product-inventory', '4');
    expect(inventoryRequests).toBe(1);

    await gotoDomReady(page, '/products/dust-wave-mug/');
    const detailMug = page.locator('.storefront__product-detail > .store-product-card').first();
    await expect(detailMug.locator('[data-store-availability]')).toHaveText('Only 4 left');
    await expect(detailMug.locator('.store-add-item')).toHaveAttribute('data-product-inventory', '4');
    expect(inventoryRequests).toBe(2);
    await expectNoHorizontalOverflow(page);
  });

  test('product quantity stepper updates the card button total', async ({ page }) => {
    await useStoreFixture(page);
    await gotoDomReady(page, '/');

    const card = await firstProductCard(page);
    await card.locator('[data-store-quantity-step="1"]').click();

    await expect(card.locator('[data-store-quantity]')).toHaveValue('2');
    await expect(card.locator('[data-store-price]')).toHaveText('$30');
    await expect(card.locator('button.store-add-item')).toHaveText(/Add to Cart - \$60/i);

    await card.locator('[data-store-quantity-step="-1"]').click();
    await expect(card.locator('[data-store-quantity]')).toHaveValue('1');
    await expect(card.locator('button.store-add-item')).toHaveText(/Add to Cart - \$30/i);
  });

  test('cart quantity controls update item quantity and order totals', async ({ page }) => {
    await useStoreFixture(page);
    await gotoDomReady(page, '/');

    const card = await firstProductCard(page);
    await card.locator('[data-store-quantity-step="1"]').click();
    await card.locator('button.store-add-item').click();

    const cart = page.locator(CART_ROOT);
    await expect(cart).toBeVisible();
    await expect(cart).toContainText('Fronteras T-Shirt');
    await expect(cart.locator('input[type="number"]').first()).toHaveValue('2');
    await expect(cart).toContainText('Subtotal $60.00');

    const increase = cart.getByRole('button', { name: 'Increase quantity' });
    await increase.press('Enter');
    await expect(increase).toBeFocused();
    await expect(cart.locator('input[type="number"]').first()).toHaveValue('3');
    await expect(cart).toContainText('Subtotal $90.00');

    await cart.getByRole('button', { name: 'Decrease quantity' }).click();
    await expect(cart.locator('input[type="number"]').first()).toHaveValue('2');
    await expect(cart).toContainText('Subtotal $60.00');
    await expectNoHorizontalOverflow(page);
  });

  test('collects direct-link RSVP attendee details without persisting responses in browser storage', async ({ page }) => {
    await useStoreFixture(page);
    await routeCheckoutHold(page);
    let checkoutBody: Record<string, any> | null = null;
    await page.route('**/api/store/inventory**', async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': SITE_BASE
        },
        body: JSON.stringify({
          ok: true,
          status: 'ready',
          inventory: {
            'rsvp-1': { available: 4 }
          }
        })
      });
    });
    await page.route('**/api/checkout/intent', async (route) => {
      checkoutBody = JSON.parse(route.request().postData() || '{}');
      await route.fulfill({
        status: 422,
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': SITE_BASE,
          'access-control-allow-credentials': 'true'
        },
        body: JSON.stringify({ error: 'Captured RSVP browser test payload' })
      });
    });

    await gotoDomReady(page, '/products/dust-wave-free-rsvp/');
    const card = page.locator('.storefront__product-detail > .store-product-card').first();
    await card.locator('[data-store-quantity-step="1"]').click();
    await expect(card.locator('[data-store-quantity]')).toHaveValue('2');
    await card.locator('button.store-add-item').click();

    const cart = page.locator(CART_ROOT);
    await expect(cart).toBeVisible();
    await expect(cart.locator('[data-cart-tip-box]')).toHaveCount(0);
    await cart.getByRole('button', { name: 'Checkout' }).click();
    const registrationSection = cart.locator('[data-rsvp-registration]');
    await expect(registrationSection).toHaveClass(/store-first-party-cart__callout--base/);
    await expect.poll(() => cart.locator('[data-cart-custom-checkout-name]').evaluate((field) => {
      const contact = field.closest('.store-first-party-cart__callout');
      const registration = document.querySelector('[data-rsvp-registration]');
      return Boolean(contact && registration && (contact.compareDocumentPosition(registration) & Node.DOCUMENT_POSITION_FOLLOWING));
    })).toBe(true);
    await expect(cart.getByText('RSVP details: DUST WAVE Free RSVP')).toBeVisible();
    await expect(cart.getByText(/Respond by/)).toBeVisible();
    await expect(cart.getByLabel('Attendee name')).toHaveCount(2);
    await expect(cart.getByText('Payment method', { exact: true })).toHaveCount(0);
    await expect(cart.getByRole('button', { name: 'Complete order' })).toBeVisible();

    await cart.getByLabel('Full name').fill('Casey Host');
    await cart.getByLabel('Email address').fill('casey@example.com');
    await cart.getByLabel('Accessibility needs or accommodations').fill('Step-free access');
    await cart.getByLabel('Attendee name').nth(0).fill('Alex Guest');
    await cart.getByLabel('Attendee name').nth(1).fill('Sam Guest');
    await cart.getByLabel('Age group').nth(0).selectOption('18_plus');
    await cart.getByLabel('Age group').nth(1).selectOption('under_18');
    await expect(cart.getByRole('button', { name: 'Complete order' })).toBeEnabled();
    await page.waitForTimeout(500); // Longer than paid checkout's automatic preparation debounce.
    expect(checkoutBody).toBeNull();
    await cart.getByRole('button', { name: 'Complete order' }).click();

    await expect.poll(() => checkoutBody).not.toBeNull();
    expect(checkoutBody).toMatchObject({
      customer: { name: 'Casey Host', email: 'casey@example.com' },
      items: [{
        productId: 'rsvp-1',
        quantity: 2,
        registration: {
          answers: { accessibility_needs: 'Step-free access' },
          attendees: [
            { name: 'Alex Guest', answers: { age_group: '18_plus' } },
            { name: 'Sam Guest', answers: { age_group: 'under_18' } }
          ]
        }
      }]
    });
    expect(await page.evaluate(() => JSON.stringify({
      local: { ...localStorage },
      session: { ...sessionStorage }
    }))).not.toMatch(/Alex Guest|Sam Guest|Step-free access/);
    await expectNoHorizontalOverflow(page);
  });

  test('order lookup sends a generic email response and renders token results', async ({ page }) => {
    await useStoreFixture(page);
    const lookupCalls: any[] = [];
    await page.route('**/api/orders/lookup**', async (route: any) => {
      const request = route.request();
      const url = new URL(request.url());
      const fulfillJson = (payload: Record<string, any>, status = 200) => route.fulfill({
        status,
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': SITE_BASE,
          'access-control-allow-credentials': 'true'
        },
        body: JSON.stringify(payload)
      });

      if (request.method() === 'POST') {
        const body = JSON.parse(request.postData() || '{}');
        lookupCalls.push(body);
        return fulfillJson({
          ok: true,
          message: 'If that email has Shop orders, a secure lookup link has been sent.'
        });
      }

      if (request.method() === 'GET' && url.searchParams.get('token') === 'lookup-token') {
        return fulfillJson({
          ok: true,
          orders: [{
            orderToken: 'store-order-demo123',
            status: 'confirmed',
            fulfillmentReady: true,
            confirmedAt: '2026-06-11T18:00:00.000Z',
            totalCents: 3500,
            currency: 'USD',
            itemCount: 1,
            orderUrl: '/order-success/?orderToken=store-order-demo123',
            items: [{
              name: 'Fronteras Poster (Big)',
              variantLabel: '',
              quantity: 1,
              subtotalCents: 3500,
              fulfillmentType: 'physical'
            }]
          }]
        });
      }

      return fulfillJson({ error: 'Unexpected lookup request' }, 500);
    });

    await gotoDomReady(page, '/orders/');
    await expect(page.locator('h1')).toContainText('Find your order');
    await page.getByLabel('Email address').fill('customer@example.com');
    await page.getByRole('button', { name: 'Email lookup link' }).click();

    await expect(page.locator('[data-store-order-lookup-status]')).toContainText('If that email has Shop orders');
    expect(lookupCalls).toEqual([{ email: 'customer@example.com' }]);

    await gotoDomReady(page, '/orders/?token=lookup-token');
    await expect(page.locator('[data-store-order-lookup-status]')).toContainText('Lookup link verified.');
    await expect(page.locator('.store-order-lookup__order')).toContainText('Fronteras Poster (Big)');
    await expect(page.locator('.store-order-lookup__order')).toContainText('$35.00');
    await expect(page.getByRole('link', { name: 'View order' })).toHaveAttribute('href', /order-success\/\?orderToken=store-order-demo123/);
    await expectNoHorizontalOverflow(page);
  });

  for (const home of ['/', '/es/']) {
    test('keyboard-only cart stays at one copy and never starts checkout on ' + home, async ({ page }) => {
      const calls: string[] = [];
      page.on('request', req => { if (/stripe\.com|checkout\//.test(req.url())) calls.push(req.url()); });
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoDomReady(page, home);
      const add = page.locator('#buggin-out button.store-add-item');
      await add.focus();
      await expect(add).toBeFocused();
      await page.keyboard.press('Enter');
      const cart = page.locator(CART_ROOT);
      await expect(cart).toBeVisible();
      await expect(cart).toContainText('Buggin Out');
      await expect(cart.locator('[data-cart-continue]')).toBeDisabled();
      await expect(cart.locator('#store-first-party-cart-title')).toHaveCSS('font-family', /Anton/);
      await expect(cart.locator('.store-first-party-cart__item-image')).toHaveCSS('clip-path', /polygon/);
      await expect(cart.locator('.store-first-party-cart__summary-row--total strong')).toHaveCSS('background-color', 'rgb(255, 120, 168)');
      await expect(cart.locator('input[type="email"]')).toHaveCount(0);
      await expect(cart.getByRole('group', { name: /Buggin Out/ }).getByRole('spinbutton')).toHaveValue('1');
      await expect(cart.locator('[data-remove-item]')).toHaveAccessibleName(/Buggin Out/);
      await expect(page.locator('#header-cart-btn')).toHaveAttribute('aria-label', /\$50\.00/);
      await page.keyboard.press('Escape');
      await expect(add).toBeFocused();
      await expect(page.locator('#header-cart-btn')).toHaveAccessibleName(/\$50\.00/);
      await page.locator('#header-cart-btn').press('Enter');
      await cart.locator('[data-remove-item]').press('Enter');
      await expect(cart.locator('button.store-first-party-cart__close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator('#header-cart-btn')).toBeFocused();
      await expectNoHorizontalOverflow(page);
      expect(calls).toEqual([]);
    });
  }
});
