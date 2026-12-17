import { test, type Page } from '@playwright/test';
import { join } from 'node:path';

// The real preview always has checkout disabled. Exercise inherited Store-only
// modules with local documents and provider mocks, never an external service.
export async function useStoreFixture(page: Page) {
  const origin = new URL(process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4002').origin;
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/products.json') {
      return route.fulfill({ path: join(process.env.WCB_STORE_FIXTURES!, 'api/products.json') });
    }
    if (route.request().resourceType() === 'document' && /^\/(es\/)?(admin\/|orders\/|order-success\/|products\/[a-z0-9-]+\/)?$/.test(url.pathname)) {
      return route.fulfill({ path: join(process.env.WCB_STORE_FIXTURES!, url.pathname, 'index.html') });
    }
    return route.continue();
  });
}

export const storeTest = test.extend({
  page: async ({ page }, use) => {
    await useStoreFixture(page);
    await use(page);
  }
});
