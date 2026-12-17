// Only the admin shares the Worker's origin. The public site stays on Pages.
import { timingSafeEqual } from '../../shared/dust-wave-platform/packages/worker-core/src/crypto.js';
import { readBoundedText } from '../../shared/dust-wave-platform/packages/worker-core/src/request-validation.js';
import { storeWorker } from './index.js';
export { StoreInventoryCoordinator } from './index.js';

const CATALOG = 'staging:catalog';
const reads = new Set([
  'session', 'sessions', 'dashboard/summary', 'audit', 'audit.csv', 'settings', 'plan-usage',
  'store/health', 'store/orders', 'store/orders.csv', 'store/analytics', 'store/inventory',
  'store/products', 'store/products/media', 'store/deployments/status', 'store/coupons',
  'store/marketing/referrals', 'store/marketing/draft', 'store/marketing/abandoned-checkout/health'
]);
const writes = new Set([
  'auth/start', 'auth/exchange', 'logout', 'sessions/revoke',
  'settings/preview', 'settings/publish', 'settings/image-upload', 'settings/logo-upload',
  'store/products/preview', 'store/products/publish', 'store/products/bulk-publish',
  'store/products/order', 'store/inventory', 'store/coupons', 'store/coupons/delete'
]);

// GitHub Actions updates only the catalog after Pages succeeds. No Cloudflare
// account credential, Worker deployment, or public draft feed is needed.
async function syncCatalog(request, env) {
  const auth = request.headers.get('Authorization');
  if (!env.STAGING_CATALOG_SECRET || !timingSafeEqual(auth, 'Bearer ' + env.STAGING_CATALOG_SECRET)) {
    return new Response('Unauthorized', { status: 401 });
  }
  let snapshot;
  try {
    snapshot = JSON.parse(await readBoundedText(request, 2_000_000));
    if (snapshot.source !== '_products' || !Array.isArray(snapshot.products) ||
        !/^[a-f0-9]{64}$/.test(snapshot.source_hash)) throw new Error();
  } catch {
    return new Response('Invalid catalog', { status: 400 });
  }
  await env.STORE_STATE.put(CATALOG, JSON.stringify(snapshot));
  return new Response(null, { status: 204 });
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const read = request.method === 'GET' || request.method === 'HEAD';
  if (path === '/staging/catalog' && request.method === 'PUT') return syncCatalog(request, env);
  if (read && /^\/(es\/)?admin$/.test(path)) return Response.redirect(url.origin + path + '/', 302);
  if (read && /^\/(es\/)?(products\/[\w-]+\/|terms\/)?$/.test(path)) {
    return Response.redirect(env.STOREFRONT + path, 302);
  }
  if (read && /^\/assets\/images\/[\w/-]+\.(jpg|jpeg|webp|png|gif|avif)$/i.test(path)) {
    // Forward just the image path. Never send admin credentials to Pages.
    const image = await fetch(env.STOREFRONT + path, { redirect: 'manual' });
    return image.ok && image.headers.get('Content-Type')?.startsWith('image/')
      ? image : new Response('Image not found', { status: 404 });
  }
  if (read && (/^\/(es\/)?admin\/(email-preview-frame\/)?$/.test(path) ||
      path.startsWith('/assets/') || path.startsWith('/shared/'))) {
    return env.ASSETS.fetch(new Request(url.origin + path, { method: request.method }));
  }
  const routeName = path.slice('/admin/'.length);
  if (!path.startsWith('/admin/') || !(request.method === 'GET' && reads.has(routeName) ||
      request.method === 'POST' && writes.has(routeName))) {
    return new Response('Not found', { status: 404 });
  }
  if (request.method === 'POST' && request.headers.get('Origin') !== env.SITE_BASE) {
    return new Response('Forbidden', { status: 403 });
  }
  const catalog = request.headers.has('Cookie') && (routeName.startsWith('store/') || routeName === 'dashboard/summary')
    ? await env.STORE_STATE.get(CATALOG) : null;
  return storeWorker.fetch(request, {
    ...env,
    STORE_CATALOG_JSON: catalog || undefined,
    RESEND_API_KEY: routeName === 'auth/start' ? env.RESEND_API_KEY : undefined,
    ADMIN_TURNSTILE_REQUIRED: 'true',
    ADMIN_TURNSTILE_BYPASS: 'false',
    ADMIN_EXPOSE_LOGIN_LINK: 'false',
    ADMIN_DEV_LOGIN_LINKS: 'false',
    ADMIN_LOCAL_REPO_WRITES_ENABLED: 'false'
  }, ctx);
}

export default {
  async fetch(request, env, ctx) {
    const result = await route(request, env, ctx);
    const response = new Response(result.body, result);
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    response.headers.set('X-Frame-Options', 'SAMEORIGIN');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    if (!/^\/(assets|shared)\//.test(new URL(request.url).pathname)) {
      response.headers.set('Cache-Control', 'private, no-store');
    }
    return response;
  }
};
