import { expectNoAxeViolations } from './helpers/accessibility';
import { useStoreFixture } from './helpers/store';
import { test, expect } from '@playwright/test';
import { expectNoHorizontalOverflow } from './helpers/mobile';
import { gotoDomReady } from './helpers/navigation';
import { routeCheckoutHold } from './helpers/checkout';
import { applyTextScale } from './helpers/rendering';

const SITE_BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4002';
const CART_ROOT = '[data-store-cart-root]';

async function expectAriaSnapshotToContain(locator: any, fragments: string[]) {
  const snapshot = await locator.ariaSnapshot();
  for (const fragment of fragments) {
    expect(snapshot).toContain(fragment);
  }
}

test.describe('Public Page Accessibility', () => {
  for (const prefix of ['', '/es']) {
    test(`gallery and share panel stay operable at phone sizes (${prefix || 'en'})`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await gotoDomReady(page, prefix + '/');
      await page.keyboard.press('Tab');
      await expect(page.locator('.skip-link')).toBeFocused();
      await expect(page.locator('.skip-link')).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Enter');
      await expect(page.locator('main')).toBeFocused();
      const toggle = page.locator('.album-toggle');
      await toggle.press('Enter');
      const sport = page.locator('[data-filter-options="sport"] button[value="football"]');
      await sport.press('Space');
      await expect(sport).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-store-filter-status]')).toContainText('1/6');
      await expectNoAxeViolations(page);
      await page.locator('[data-store-filter-clear]').press('Enter');
      await expect(toggle).toBeFocused();
      await expectNoHorizontalOverflow(page);
      for (const link of await page.locator('footer nav a').all()) {
        if (await link.isVisible()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
      }
      await page.setViewportSize({ width: 568, height: 320 });
      await gotoDomReady(page, prefix + '/products/buggin-out/');
      await expect(page.locator('main a.store-product-card__media')).toHaveCount(0);
      const share = page.locator('.share-open');
      await share.press('Enter');
      const dialog = page.locator('#share');
      await expect(dialog.locator('[data-close]')).toBeFocused();
      await expect(dialog.locator('[data-copy]')).toBeInViewport({ ratio: 1 });
      await expectNoAxeViolations(page);
      await page.keyboard.press('Escape');
      await expect(share).toBeFocused();
    });

    test(`admin login fits a narrow phone with enlarged text (${prefix || 'en'})`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await gotoDomReady(page, prefix + '/admin/');
      await applyTextScale(page);
      await expect(page.locator('label[for="admin-email"]')).toBeInViewport();
      await expect(page.locator('#admin-email')).toHaveAccessibleName(/\S/);
      await expect(page.locator('.site-footer__logo')).toHaveCSS('width', '40px');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
    });
  }

  test('home page stays tidy on a small phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoDomReady(page, '/');
    await expect(page.locator('main')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const productCard = page.locator('.store-product-card').first();
    await expect(productCard).toBeVisible();
    await productCard.scrollIntoViewIfNeeded();
    await expect(productCard).toBeInViewport();
  });

  test('home page has no obvious axe violations', async ({ page }) => {
    await gotoDomReady(page, '/');
    await expect(page.locator('main')).toBeVisible();
    await expect.poll(() => page.locator('.store-product-card').count()).toBeGreaterThan(0);
    await expectNoAxeViolations(page);
    await expectAriaSnapshotToContain(page.locator('main'), [
      'heading "Buggin Out"',
      'button "Add to Cart - $50 · Buggin Out"'
    ]);
  });

  for (const [home, shipping, returns] of [
    ['/', 'Shipping', 'Return Policy'],
    ['/es/', 'Envío', 'Política de devoluciones']
  ]) {
    test('policy links stay in the card shop footer at every size on ' + home, async ({ page }) => {
      await gotoDomReady(page, home);
      const footer = page.locator('.site-footer');
      for (const width of [1280, 820, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        for (const [name, id] of [[shipping, 'shipping-policy'], [returns, 'returns-refunds']]) {
          const link = footer.getByRole('link', { name, exact: true });
          await expect(link).toBeVisible();
          await expect(link).toHaveAttribute('href', home + 'terms/#' + id);
        }
        await expectNoHorizontalOverflow(page);
      }
      await footer.getByRole('link', { name: shipping, exact: true }).click();
      await expect(page.locator('#shipping-policy')).toBeInViewport();
      await footer.getByRole('link', { name: returns, exact: true }).click();
      await expect(page.locator('#returns-refunds')).toBeInViewport();
    });
  }

  test('product detail page has no obvious axe violations', async ({ page }) => {
    await gotoDomReady(page, '/products/buggin-out/');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('h1')).toContainText('Buggin Out');
    await expectNoAxeViolations(page);
    await expectAriaSnapshotToContain(page.locator('main'), [
      'heading "Buggin Out"',
      'button "Add to Cart - $50 · Buggin Out"'
    ]);
  });

  test('product detail page stays tidy on a small phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoDomReady(page, '/products/buggin-out/');
    await expect(page.locator('main')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const addButton = page.getByRole('button', { name: 'Add to Cart - $50 · Buggin Out' });
    await expect(addButton).toBeVisible();
    await addButton.scrollIntoViewIfNeeded();
    await expect(addButton).toBeInViewport();
  });

  test('cart and checkout panel have no obvious axe violations', async ({ page }) => {
    await useStoreFixture(page);
    await routeCheckoutHold(page);
    await gotoDomReady(page, '/');
    const productCard = page.locator('.store-product-card').filter({ hasText: 'Fronteras T-Shirt' });
    await expect(productCard).toHaveCount(1);
    await productCard.locator('button.store-add-item').click();

    const cart = page.locator(CART_ROOT);
    await expect(cart).toBeVisible();
    await expect(cart).toContainText('Fronteras T-Shirt');
    await expectNoAxeViolations(page);

    await cart.getByRole('button', { name: 'Checkout' }).click();
    await expect(cart.getByLabel('Email address')).toBeVisible();
    await expect(cart.getByText('Payment method', { exact: true })).toBeHidden();
    await expect(cart.locator('#store-first-party-cart-title')).toHaveText('Checkout');
    await expect(cart.locator('#store-first-party-cart-title')).toHaveCSS('font-family', /Anton/);
    await expect(cart.getByRole('button', { name: 'Payment', exact: true })).toBeDisabled();
    await expect(cart).toContainText('Order summary');
    await expect(cart).toContainText('All sales are final, subject to our fulfillment policy and your statutory rights.');
    await expect(cart.getByRole('link', { name: 'View policy' })).toHaveAttribute('href', '/terms/#returns-refunds');
    await expectNoAxeViolations(page);
  });

  test('terms page has no obvious axe violations', async ({ page }) => {
    await gotoDomReady(page, '/terms/');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('h1')).toContainText('Studio preview');
    await expect(page.locator('#shipping-policy')).toContainText('Shipping');
    await expect(page.locator('#returns-refunds')).toContainText('Returns');
    await expectNoAxeViolations(page);
    await expectAriaSnapshotToContain(page.locator('main'), [
      'heading "Studio preview"',
      'heading "Shipping"',
      'heading "Returns"'
    ]);
  });

  test('order lookup page has no obvious axe violations', async ({ page }) => {
    await useStoreFixture(page);
    await page.route('**/api/orders/lookup', async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': SITE_BASE,
          'access-control-allow-credentials': 'true'
        },
        body: JSON.stringify({
          ok: true,
          message: 'If that email has Shop orders, a secure lookup link has been sent.'
        })
      });
    });
    await gotoDomReady(page, '/orders/');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('h1')).toContainText('Find your order');
    await expect(page.locator('h1')).toHaveCSS('font-family', /Anton/);
    await page.getByLabel('Email address').fill('customer@example.com');
    await page.getByRole('button', { name: 'Email lookup link' }).click();
    await expect(page.locator('[data-store-order-lookup-status]')).toContainText('If that email has Shop orders');
    await expectNoAxeViolations(page);
    await expectAriaSnapshotToContain(page.locator('main'), [
      'heading "Find your order"',
      'textbox "Email address"',
      'button "Email lookup link"'
    ]);
  });

  test('order success page has no obvious axe violations', async ({ page }) => {
    await useStoreFixture(page);
    await page.route('**/api/orders/store-order-demo123', async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderToken: 'store-order-demo123',
          status: 'confirmed',
          fulfillmentReady: true,
          confirmedAt: '2026-06-11T18:00:00.000Z',
          totals: {
            totalCents: 3500,
            currency: 'USD'
          },
          items: [{
            name: 'Buggin Out',
            sku: 'poster-1',
            quantity: 1,
            subtotalCents: 3500,
            fulfillmentType: 'physical'
          }]
        })
      });
    });
    await gotoDomReady(page, '/order-success/?orderToken=store-order-demo123');
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('h1')).toContainText('Order received');
    await expect(page.locator('h1')).toHaveCSS('font-family', /Anton/);
    await expect(page.locator('[data-store-order-status]')).toContainText('Ready for fulfillment.');
    await expectNoAxeViolations(page);
    await expectAriaSnapshotToContain(page.locator('main'), [
      'heading "Order received"',
      'heading "Order confirmed"',
      'heading "Buggin Out"',
      'link "Return to the store"'
    ]);
  });

  test('release checkout and order surfaces tolerate 200% text scaling', async ({ page }) => {
    await useStoreFixture(page);
    await routeCheckoutHold(page);
    await page.setViewportSize({ width: 640, height: 900 });
    await gotoDomReady(page, '/');
    await applyTextScale(page);
    await expect(page.locator('main')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const productCard = page.locator('.store-product-card').filter({ hasText: 'Fronteras T-Shirt' });
    await expect(productCard).toHaveCount(1);
    await productCard.locator('button.store-add-item').click();

    const cart = page.locator(CART_ROOT);
    await expect(cart).toBeVisible();
    await expect(cart.getByRole('button', { name: 'Checkout' })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await cart.getByRole('button', { name: 'Checkout' }).click();
    await expect(cart.getByLabel('Email address')).toBeVisible();
    await expect(cart).toContainText('Order summary');
    await expectNoHorizontalOverflow(page);

    await gotoDomReady(page, '/orders/');
    await applyTextScale(page);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Email lookup link' })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.route('**/api/orders/store-order-zoom', async (route) => {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderToken: 'store-order-zoom',
          status: 'confirmed',
          fulfillmentReady: true,
          confirmedAt: '2026-06-11T18:00:00.000Z',
          totals: { totalCents: 3500, currency: 'USD' },
          items: [{
            name: 'Buggin Out',
            sku: 'poster-1',
            quantity: 1,
            subtotalCents: 3500,
            fulfillmentType: 'physical'
          }]
        })
      });
    });
    await gotoDomReady(page, '/order-success/?orderToken=store-order-zoom');
    await applyTextScale(page);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('[data-store-order-status]')).toContainText('Ready for fulfillment.');
    await expectNoHorizontalOverflow(page);
  });
});
