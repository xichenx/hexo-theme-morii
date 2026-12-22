const assert = require('node:assert/strict');
const { createHash, createHmac } = require('node:crypto');
const { register } = require('node:module');
const { test } = require('node:test');

const origin = 'https://dashboard.example.com';
const env = {
  DASHBOARD_ORIGIN: origin,
  DASHBOARD_EMAIL: 'owner@example.com',
  DASHBOARD_SESSION_KEY: 'example-test-key-not-for-production-use-00000',
  GITHUB_CLIENT_ID: 'test-client',
  GITHUB_CLIENT_SECRET: 'test-secret',
  GITHUB_OWNER_ID: '12345',
  GITHUB_OWNER_LOGIN: 'owner'
};

const cookie = (response, name) => response.headers.getSetCookie().find(value => value.startsWith(name))?.split(';')[0];

// Load the dashboard assets as text, matching the Wrangler configuration.
const textModuleLoader = `
  import { readFile } from 'node:fs/promises';
  export async function load(url, context, nextLoad) {
    if (url.startsWith('file:') && /\\.(css|sql)$/.test(url)) {
      const contents = await readFile(new URL(url), 'utf8');
      return { format: 'module', shortCircuit: true, source: 'export default ' + JSON.stringify(contents) };
    }
    return nextLoad(url, context);
  }
`;
register('data:text/javascript,' + encodeURIComponent(textModuleLoader));

async function makeApp(dashboard, github) {
  const { withGitHubLogin } = await import('../tools/usage/dashboard/auth.mjs');
  return withGitHubLogin(dashboard, github);
}

function deniedDashboard() {
  return { fetch: () => assert.fail('Unauthorized request reached dashboard') };
}

function githubStub(user, emails, calls) {
  return async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, 'manual');
    if (url.endsWith('/access_token')) {
      assert.equal(options.body.get('code'), 'test-code');
      assert.match(options.body.get('code_verifier'), /^[\w-]{43}$/);
      return Response.json({ access_token: 'test-token' });
    }
    assert.equal(options.headers.authorization, 'Bearer test-token');
    return Response.json(url.endsWith('/emails') ? emails : user);
  };
}

async function startLogin(app) {
  const start = await app.fetch(new Request(origin + '/auth/login'), env);
  assert.equal(start.status, 302);
  const authUrl = new URL(start.headers.get('location'));
  assert.equal(authUrl.origin, 'https://github.com');
  assert.equal(authUrl.searchParams.get('scope'), 'user:email');
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  const state = authUrl.searchParams.get('state');
  const flow = cookie(start, '__Host-morii-oauth');
  return { state, flow };
}

function callback(state, flow) {
  return new Request(`${origin}/auth/callback?code=test-code&state=${state}`, { headers: { cookie: flow } });
}

test('anonymous and forged requests cannot access dashboard or exchange a code', async () => {
  const app = await makeApp(deniedDashboard(), () => assert.fail('Called GitHub without valid OAuth state'));
  const res = await app.fetch(new Request(origin, { headers: {
    'CF-Access-Authenticated-User-Email': env.DASHBOARD_EMAIL,
    'cookie': '__Host-morii-session=9999999999.fake.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
  } }), env);
  assert.equal(res.status, 401);
  assert.match(await res.text(), /用 GitHub 登录/);
  assert.equal((await app.fetch(new Request(origin + '/api/stats'), env)).status, 404);
  assert.equal((await app.fetch(new Request(origin), { ...env, GITHUB_CLIENT_SECRET: '' })).status, 403);
  const { state, flow } = await startLogin(app);
  assert.equal((await app.fetch(callback(state + 'wrong', flow), env)).status, 403);
});

test('GitHub login rejects other accounts and missing or unverified owner email', async () => {
  for (const [user, emails, expectedCalls] of [
    [{ id: 12346, login: 'owner' }, [{ email: env.DASHBOARD_EMAIL, verified: true }], 2],
    [{ id: 12345, login: 'other' }, [{ email: env.DASHBOARD_EMAIL, verified: true }], 2],
    [{ id: 12345, login: 'owner' }, [{ email: env.DASHBOARD_EMAIL, verified: false }], 3],
    [{ id: 12345, login: 'owner' }, [{ email: 'other@example.com', verified: true }], 3]
  ]) {
    const calls = [];
    const app = await makeApp(deniedDashboard(), githubStub(user, emails, calls));
    const { state, flow } = await startLogin(app);
    const result = await app.fetch(callback(state, flow), env);
    assert.equal(result.status, 403);
    assert.equal(cookie(result, '__Host-morii-session'), undefined);
    assert.equal(calls.length, expectedCalls);
  }
});

test('owner login renders D1 aggregates and logout removes the session cookie', async t => {
  const { default: app } = await import('../tools/usage/service.mjs');
  let periodColumn = 'week_start_utc';
  const today = new Date();
  const monday = new Date(today);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const week = monday.toISOString().slice(0, 10);
  const month = today.toISOString().slice(0, 7);
  const DB = {
    prepare: sql => sql,
    async batch(queries) {
      assert.equal(queries.length, 4);
      assert.ok(queries.every(query => query.startsWith('SELECT') && !query.includes('country')));
      assert.match(queries[2], new RegExp(periodColumn));
      return [
        [{ total_sites: 2, active_sites_30d: 1, unknown_first_seen_sites: 1 }],
        [{ version: '<script>', total_sites: 2, active_sites_30d: 1 }],
        [{ [periodColumn]: periodColumn === 'month_utc' ? month : week, new_sites: 1 }],
        [{ build_source: 'ci', total_sites: 1, active_sites_30d: 1 }, { build_source: 'unknown', total_sites: 1, active_sites_30d: 0 }]
      ].map(results => ({ results }));
    }
  };
  const github = githubStub(
    { id: 12345, login: 'Owner' },
    [{ email: env.DASHBOARD_EMAIL.toUpperCase(), verified: true }],
    []
  );
  t.mock.method(globalThis, 'fetch', function (url, options) {
    assert.equal(this, globalThis);
    return github(url, options);
  });
  const { state, flow } = await startLogin(app);
  const login = await app.fetch(callback(state, flow), env);
  assert.equal(login.status, 303);
  assert.equal(login.headers.get('location'), '/');
  assert.match(login.headers.getSetCookie().find(value => value.startsWith('__Host-morii-session=')), /Secure; HttpOnly; SameSite=Lax; Max-Age=3600/);
  const headers = { cookie: cookie(login, '__Host-morii-session') };
  for (const [period, column, date] of [['week', 'week_start_utc', week], ['month', 'month_utc', month]]) {
    periodColumn = column;
    const res = await app.fetch(new Request(`${origin}/?period=${period}`, { headers }), { ...env, DB });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control'), /no-store/);
    const html = await res.text();
    for (const label of ['累计站点</dt><dd>2', '近 30 天活跃</dt><dd>1', `datetime="${date}"`, '累计站点 50%', '上报来源', 'CI 构建', '来源未记录', '&lt;script&gt;']) {
      assert.ok(html.includes(label), label);
    }
    assert.equal((html.match(/class="chart-plot"/g) || []).length, period === 'month' ? 6 : 8);
    assert.match(html, /--height:0%/);
    assert.doesNotMatch(html, /<script>|地区分布/);
  }
  assert.equal((await app.fetch(new Request(origin, { headers }), { ...env, GITHUB_OWNER_ID: '999' })).status, 401);
  const deniedLogout = await app.fetch(new Request(origin + '/auth/logout', { method: 'POST', headers }), env);
  assert.equal(deniedLogout.status, 405);
  const logout = await app.fetch(new Request(origin + '/auth/logout', { method: 'POST', headers: { ...headers, origin } }), env);
  assert.equal(logout.status, 303);
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
});

test('the unified Worker accepts signed reports without a dashboard session', async () => {
  const { default: app } = await import('../tools/usage/service.mjs');
  const siteId = createHash('sha256').update('blog.example.com').digest('hex');
  const signingKey = 'fixture-only-receiver-key';
  const signature = createHmac('sha256', signingKey).update(siteId).digest('hex');
  const body = JSON.stringify({ siteId, version: '1.1.7', source: 'ci' });
  const writes = [];
  const receiverEnv = {
    MORII_USAGE_SIGNING_KEY: signingKey,
    DB: {
      prepare(sql) {
        assert.match(sql, /^INSERT INTO sites/);
        return { bind: (...values) => ({ run: async () => writes.push(values) }) };
      }
    }
  };
  const reportUrl = origin + '/v1/installations';
  function report(token) {
    return app.fetch(new Request(reportUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(body)),
        authorization: 'Bearer ' + token
      },
      body
    }), receiverEnv);
  }

  assert.equal((await app.fetch(new Request(reportUrl), receiverEnv)).status, 405);
  assert.equal((await app.fetch(new Request(origin + '/unrecognized'), receiverEnv)).status, 404);
  assert.equal((await report('0'.repeat(64))).status, 401);
  assert.equal(writes.length, 0);
  assert.equal((await report(signature)).status, 204);
  assert.deepEqual(writes.map(row => [row[0], row[1], row[4], row[5]]), [[siteId, '1.1.7', 1, 'ci']]);
});
