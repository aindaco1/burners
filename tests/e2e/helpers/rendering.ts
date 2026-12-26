import { expect, type Locator, type Page } from '@playwright/test';
import { applyTextScale as sharedApplyTextScale } from '../../../shared/dust-wave-platform/packages/test-core/src/rendering.js';
export { waitForStableRendering } from '../../../shared/dust-wave-platform/packages/test-core/src/rendering.js';
export function applyTextScale(page: Page, percent = 200) {
  return sharedApplyTextScale(page, percent, { pathPrefix: '/__store-text-scale-' });
}

// Native select behavior with space for both the label and its inset arrow.
export async function expectInsetCaret(select: Locator) {
  await expect(select).toBeVisible();
  for (const focused of [false, true]) {
    if (focused) await select.focus();
    await expect(select).toHaveCSS('appearance', 'none');
    await expect(select).toHaveCSS('background-image', /linear-gradient/);
    await expect(select).toHaveCSS('background-position-x', /14px/);
    await expect(select).toHaveCSS('padding-right', '38px');
  }
}
