import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../worker/src/staging.js';
import catalog from '../../worker/src/generated/catalog-snapshot.js';
import { createAdminLoginUrl } from '../../worker/src/admin-auth.js';

const origin = 'https://cards.example.com';
const api = 'https://api.example.com';
const email = 'owner@example.com';
function fixture() {
  const values = new Map();
  const kv = {
    async get(key, options) {
      const value = values.get(key) ?? null;
      return options?.type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) { values.set(key, value); },
    async delete(key) { values.delete(key); },
    async list() { return {keys: [], list_complete: true}; }
  };
  const env = {
    APP_MODE: 'test', ADMIN_SESSION_SECRET: 'session-test-only', ADMIN_BOOTSTRAP_EMAILS: email,
    ADMIN_EXPOSE_LOGIN_LINK: 'true', ADMIN_LOCAL_REPO_WRITES_ENABLED: 'true',
    SITE_BASE: origin, WORKER_BASE: api, CORS_ALLOWED_ORIGIN: origin,
    STAGING_CATALOG_SECRET: 'test-catalog', STORE_STATE: kv, RATELIMIT: kv,
    GITHUB_TOKEN: 'test-fixture', GITHUB_WORKFLOW: 'preview.yml'
  };
  function call(path, body?, headers = {}, method = body ? 'POST' : 'GET') {
    return worker.fetch(new Request(api + path, {
      method, headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    }), env, {waitUntil() {}});
  }
  return { call, env };
}
afterEach(() => vi.unstubAllGlobals());

describe('Staging admin', () => {
  it('blocks checkout, webhooks, roster changes and recovery even if the Store API gains routes', async () => {
    const {call} = fixture();
    for (const path of ['/api/checkout/intent','/checkout/intent','/webhooks/stripe','/admin/users',
      '/admin/store/reconciliation/run', '/admin/rebuild', '/admin/store/recovery/source']) {
      expect((await call(path, {})).status).toBe(404);
    }
    expect((await call('/admin/store/products')).status).toBe(401);
    expect((await call('/admin/auth/start', {email}, {Origin: 'https://other.example.com'})).status).toBe(403);
  });

  it('uses Store CORS only for supported admin actions from the dashboard', async () => {
    const {call} = fixture();
    const preflight = (path, method, from = origin) => call(path, undefined, {
      Origin: from, 'Access-Control-Request-Method': method,
      'Access-Control-Request-Headers': 'content-type,x-store-admin-csrf'
    }, 'OPTIONS');
    for (const [path, method] of [['/admin/session', 'GET'], ['/admin/auth/exchange', 'POST'],
      ['/admin/store/products/publish', 'POST']]) {
      const allowed = await preflight(path, method);
      expect(allowed.ok).toBe(true);
      expect(allowed.headers.get('access-control-allow-origin')).toBe(origin);
      expect(allowed.headers.get('access-control-allow-credentials')).toBe('true');
      expect(allowed.headers.get('access-control-allow-headers')).toMatch(/x-store-admin-csrf/i);
      expect((await preflight(path, method, 'https://other.example.com')).status).toBe(403);
    }
    expect((await preflight('/admin/store/products/publish', 'GET')).status).toBe(404);
    expect((await preflight('/checkout/intent', 'POST')).status).toBe(404);
    for (const path of ['/admin/', '/es/admin/', '/assets/js/admin-dashboard.js']) {
      expect((await call(path)).status).toBe(404);
    }
  });

  it('requires Store Turnstile verification before requesting a sign-in link, even in test mode', async () => {
    const {call, env} = fixture();
    const start = (turnstileToken = '') => call('/admin/auth/start', {email, turnstileToken});
    expect((await start()).status).toBe(503);
    Object.assign(env, {ADMIN_TURNSTILE_SECRET_KEY:'fixture-only', ADMIN_TURNSTILE_BYPASS:'true'});
    const verify = vi.fn()
      .mockResolvedValueOnce(Response.json({success:true, action:'other'}))
      .mockResolvedValueOnce(Response.json({success:true, action:'admin_login'}));
    vi.stubGlobal('fetch', verify);
    expect((await start()).status).toBe(400);
    expect(verify).not.toHaveBeenCalled();
    expect((await start('wrong-action')).status).toBe(400);
    const response = await start('valid');
    expect(verify).toHaveBeenCalledTimes(2);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toEqual({success: true, sent: false});
  });

  it('accepts a generated catalog only from the staging workflow', async () => {
    const {call, env} = fixture();
    const auth = {Authorization: 'Bearer ' + env.STAGING_CATALOG_SECRET};
    expect((await call('/staging/catalog', catalog, {}, 'PUT')).status).toBe(401);
    expect((await call('/staging/catalog', {}, auth, 'PUT')).status).toBe(400);
    expect((await call('/staging/catalog', catalog, auth, 'PUT')).status).toBe(204);
    expect(JSON.parse(await env.STORE_STATE.get('staging:catalog'))).toEqual(catalog);
    expect((await call('/staging/catalog')).status).toBe(404);
  });

  it('exchanges one Store link, enforces CSRF and dispatches the exact WCB revision', async () => {
    const {call, env} = fixture();
    const url = new URL(await createAdminLoginUrl(env, {email}));
    expect(url.origin).toBe(origin);
    expect(url.pathname).toBe('/admin/');
    const token = url.searchParams.get('admin_login');
    const session = await call('/admin/auth/exchange', {token});
    expect(session.status).toBe(200);
    expect(session.headers.get('access-control-allow-origin')).toBe(origin);
    expect(session.headers.get('access-control-allow-credentials')).toBe('true');
    const cookie = session.headers.get('set-cookie')!;
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/admin']) expect(cookie).toContain(flag);
    expect(cookie).not.toMatch(/Domain=/i);
    const Cookie = session.headers.get('set-cookie')!.split(';')[0];
    const csrf = (await session.json()).csrfToken;
    expect((await call('/admin/auth/exchange', {token})).ok).toBe(false);
    const refreshed = structuredClone(catalog);
    Object.assign(refreshed.products[0], {
      name: 'Dashboard refresh check', collection_label: 'Series A', additional_collections: ['burners'], category: 'red-and-blue', category_label: 'Red & Blue', teams: ['Local Team'], season: '1973-74', tags: ['1991', '18+']
    });
    refreshed.defaults.teams_by_sport['red-and-blue'] = ['local team'];
    await env.STORE_STATE.put('staging:catalog', JSON.stringify(refreshed));
    const library = await call('/admin/store/products', undefined, {Cookie});
    expect(library.status).toBe(200);
    const cards = (await library.json()).products;
    expect(cards).toHaveLength(catalog.products.length);
    expect(cards).toContainEqual(expect.objectContaining({
      name: refreshed.products[0].name, collections: ['Series A', 'burners'], storefrontCategory: 'Red & Blue', teams: ['Local Team'], season: '1973-74', tags: ['1991', '18+']
    }));
    const product = catalog.products[0];
    let source = readFileSync('_products/' + product.id + '.md', 'utf8');
    const sha = 'a'.repeat(40);
    const github = vi.fn(async (url, init) => {
      const path = String(url).split('/repos/aindaco1/whole-card-burners/')[1];
      if (path?.startsWith('contents/_products/')) {
        if (init.method === 'PUT') return Response.json({commit:{sha},content:{sha:'c'.repeat(40)}});
        return Response.json({type:'file', encoding:'base64', content:Buffer.from(source).toString('base64'), sha:'b'.repeat(40)});
      }
      if (path === 'actions/workflows/preview.yml/dispatches') return new Response(null, {status:204});
      throw new Error('Unexpected outbound request');
    });
    vi.stubGlobal('fetch', github);
    const fields = {
      name: 'Test card edit', collections: ['Series "A"', 'burners', 'Series B', 'series b'], storefrontCategory: 'Red &  Blue',
      teams: ['Local Team', 'local team'], season: '1973-74', tags: [' Ink ', '18+', 'ink']
    };
    const post = (headers, values = fields) => call('/admin/store/products/publish',
      {intent:'publish', productId:product.id, fields:values}, headers);
    const headers = {Cookie, 'x-store-admin-csrf': csrf};
    // Even a partial update must respect the team's sport, before any repository write.
    expect((await post(headers, {storefrontCategory:'basketball'})).status).toBe(422);
    expect((await post(headers, {teams:['Chicago Bulls']})).status).toBe(422);
    let client = 0;
    for (const invalid of [{storefrontCategory:'', teams:['Local Team']},
      {storefrontCategory:'basketball', teams:['Chicago Bulls', 'CLEVELAND BROWNS']},
      {storefrontCategory:'football', teams:['CF Montréal']}, {teams: ['bad,data']}, {teams: ['<b>']}, {tags:['Football']}, {storefrontCategory:'football', teams:['Montreal Expos']},
      {storefrontCategory:'constructor', teams:['Seattle Pilots']},
      ...['198', '1973-7', '1973-72', '1973-73', '1999-1999', '2000-1999', '2000-2001-2002', '1986x', 1986].map(season => ({season})), {tags: 'bad'}, {tags: ['one,two']}, {tags: [{}]}, {tags: Array(21).fill('tag')},
      {tags: ['<img>']}, {collections: ['  ']}, {collections: []}, {collections: ['One, Two']}, {storefrontCategory: 'a'.repeat(61)}]) {
      expect((await post({...headers, 'CF-Connecting-IP': '192.0.2.' + ++client}, {...fields, ...invalid})).status, JSON.stringify(invalid)).toBe(422);
    }
    expect((await post({Cookie})).status).toBe(403);
    expect(github).not.toHaveBeenCalled();
    const result = await post({Cookie, 'x-store-admin-csrf': csrf});
    expect(await result.json()).toMatchObject({published:true, repositoryMode:'github', deployment:{commitSha:sha}});
    expect(github.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'PUT', 'POST']);
    const update = JSON.parse(github.mock.calls[1][1].body);
    expect(update).toMatchObject({branch:'main',sha:'b'.repeat(40)});
    const markdown = Buffer.from(update.content,'base64').toString('utf8');
    expect(markdown).toContain('Test card edit');
    expect(markdown).toContain('store_collection: "series-a"');
    expect(markdown).toContain('additional_collections: ["burners","Series B"]');
    expect(markdown).toContain('collection_label: "Series \\"A\\""');
    expect(markdown).toContain('storefront_category: "red-and-blue"');
    expect(markdown).toContain('category_label: "Red & Blue"');
    expect(markdown).toContain('tags: ["Ink","18+"]');
    expect(markdown).toContain('teams: ["Local Team"]');
    expect(markdown).not.toContain('card_year:');
    expect(markdown).toContain('season: "1973-74"');
    for (const line of source.split('\n').filter(line => line.startsWith('instagram_post:'))) {
      expect(markdown).toContain(line);
    }
    expect(JSON.parse(github.mock.calls.at(-1)![1].body)).toMatchObject({ref:'main',inputs:{ref:sha}});
    github.mockClear();
    source = markdown;
    for (const [sport, season, compact] of [['baseball', '1986-1987', '1986-87'], ['football', '1999-00', '1999-00']]) {
      expect((await post(headers, {storefrontCategory:sport, teams:['New York Giants'], season})).ok).toBe(true);
      source = Buffer.from(JSON.parse(github.mock.calls[1][1].body).content, 'base64').toString('utf8');
      expect(source).toContain('season: "' + compact + '"');
      github.mockClear();
    }
    expect((await post(headers, {season:'1986'})).ok).toBe(true);
    source = Buffer.from(JSON.parse(github.mock.calls[1][1].body).content, 'base64').toString('utf8');
    expect(source).toContain('season: "1986"');
    github.mockClear();
    expect((await post(headers, {collections:['burners'], storefrontCategory:'', teams:[], season:'', tags:[]})).ok).toBe(true);
    const cleared = Buffer.from(JSON.parse(github.mock.calls[1][1].body).content, 'base64').toString('utf8');
    expect(cleared.match(/^tags: .*$/gm)).toEqual(['tags: []']);
    expect(cleared).not.toMatch(/^(collection_label|category_label|additional_collections|teams|storefront_category|card_year|season):/m);
    expect(cleared).toContain('store_collection: "burners"');
  });
});
