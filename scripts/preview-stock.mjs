// Optional demo inventory through Store admin. No changes to the catalog files.
// Never reset a local operator's adjustments or touch other products.
import assert from 'node:assert/strict';
const origin = 'http://127.0.0.1:4096';
let cookie, csrf;
async function request(path, body, retry = true) {
  const response = await fetch('http://127.0.0.1:8996/admin/' + path, {
    method: body ? 'POST' : 'GET', redirect: 'error',
    headers: { origin, 'content-type': 'application/json',
      ...(cookie && {cookie}), ...(csrf && {'x-store-admin-csrf': csrf}) },
    body: body && JSON.stringify(body)
  });
  if (response.status === 429 && retry) {
    console.log("Waiting for the Store admin rate limit to reset.");
    await new Promise(resolve => setTimeout(resolve, 61000));
    return request(path, body, false);
  }
  assert.ok(response.ok, path + ' returned HTTP ' + response.status);
  const data = await response.json();
  if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  if (data.csrfToken) csrf = data.csrfToken;
  return data;
}
const login = await request('auth/start', {email:'studio@example.com'});
const link = new URL(login.loginUrl);
assert.equal(link.origin, origin);
const session = await request('auth/exchange', {token:link.searchParams.get('admin_login')});
assert.equal(session.user.role, 'super_admin');
const {rows} = await request('store/inventory');
const {products} = await request('store/products');
for (const product of products) {
  const {productId, sku, status} = product;
  const row = rows.find(r => r.sku === sku && r.productId === productId);
  if (!/^wcb-00[1-6]$/.test(sku) || status !== 'active' || !row ||
      row.hasOverride || row.configuredInventory || row.claimed || row.reserved) continue;
  await request('store/inventory', {action:'set',productId,variantId:'',inventory:1});
  console.log('Set one simulated unit for', sku);
}
console.table((await request('store/inventory')).rows.map(({sku, available}) => ({sku, available})));
