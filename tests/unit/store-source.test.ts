import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

// Git blob IDs let an isolated Burners checkout enforce the reviewed Store files.
const revision = 'da246542ec9a65521a80dc60db1b2d75b090e0bf';
const sources = {
  'assets/js/store-admin-fields.js': '8a83cf31b92e78f558773b76981be54724006d62',
  'worker/src/coupons.js': '4dbf847c6160de321b7f2cf05782b1462d822fbe'
};

it.each(Object.entries(sources))('keeps %s in sync with Store', (file, blob) => {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  expect(git('hash-object', file)).toBe(blob);
  const store = process.env.DUSTWAVE_STORE;
  if (store) expect(git('-C', store, 'rev-parse', revision + ':' + file)).toBe(blob);
});
