import { expect, type Page } from '@playwright/test';
import path from 'node:path';
import { waitForStableRendering } from './rendering';

// Load axe from the same origin so these checks work with the storefront CSP.
export async function expectNoAxeViolations(page: Page, selector = '') {
  if (!await page.evaluate(() => Boolean((window as any).axe))) {
    await page.route('**/__axe-core.js', route => route.fulfill({
      path: path.resolve('node_modules/axe-core/axe.min.js'),
      contentType: 'application/javascript'
    }), { times: 1 });
    await page.addScriptTag({ url: '/__axe-core.js' });
  }
  await waitForStableRendering(page);
  const violations = await page.evaluate(async scope => {
    const context = scope ? document.querySelector(scope) : document;
    if (!context) throw new Error('Missing axe context ' + scope);
    const { violations } = await (window as any).axe.run(context, { resultTypes: ['violations'] });
    return violations.map(({ id, nodes }: import('axe-core').Result) => ({
      id, failures: nodes.map(({ target, failureSummary }) => ({ target, failureSummary }))
    }));
  }, selector);
  expect(violations).toEqual([]);
}
