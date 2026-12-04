'use strict';

const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const test = require('node:test');
const { reportUsage, siteId, productionBuild, isCI } = require('../scripts/lib/usage.cjs');

const url = 'https://blog.morii-docs.pages.dev/notes/';
const endpoint = 'https://collector.morii-docs.pages.dev/v1/installations';
const id = siteId(url);
const secret = 'test-signing-key';
const token = createHmac('sha256', secret).update(id).digest('hex');
const version = '1.2.0';

function sqlite() {
  try { return require('node:sqlite').DatabaseSync; } catch (error) {
    if (error.code === 'ERR_UNKNOWN_BUILTIN_MODULE') return null;
    throw error;
  }
}

function usageSql(file) {
  return readFileSync(require.resolve('../tools/usage/' + file), 'utf8');
}

async function sendReport(worker, env, site, version, { country, source } = {}) {
  const body = JSON.stringify({ siteId: site, version, source });
  const signature = createHmac('sha256', secret).update(site).digest('hex');
  const request = new Request(endpoint, {
    method: 'POST', body,
    headers: {
      authorization: 'Bearer ' + signature,
      'content-length': String(Buffer.byteLength(body)),
      'content-type': 'application/json',
      'CF-IPCountry': 'ZZ'
    }
  });
  Object.defineProperty(request, 'cf', { value: { country } });
  return worker.fetch(request, env);
}

test('usage schedules automatic reporting only after a configured Hexo deployment', async () => {
  const hook = require.resolve('../scripts/usage.js');
  let beforeExit;
  let requests = 0;
  const hexo = new EventEmitter();
  hexo.config = { url, deploy: { type: 'git' } };
  hexo.log = { info() {}, warn() {} };
  hexo.extend = {
    console: { register() {} },
    deployer: { get: type => type === 'git' },
    filter: { register: (name, callback) => { assert.equal(name, 'before_exit'); beforeExit = callback; } }
  };
  runInNewContext(readFileSync(hook, 'utf8'), {
    hexo,
    process: { env: { MORII_USAGE_ENDPOINT: endpoint, MORII_USAGE_TOKEN: token } },
    require: name => name.endsWith('package.json') ? { version } : {
      isCI,
      reportUsage: async args => {
        assert.equal(args.url, url);
        assert.equal(args.endpoint, endpoint);
        assert.equal(args.token, token);
        assert.equal(args.source, 'direct');
        requests++;
        return 'reported';
      }
    }
  });
  assert.equal(beforeExit, undefined);
  hexo.emit('deployAfter');
  assert.equal(requests, 0);
  await beforeExit();
  assert.equal(requests, 1);
});

test('automatic reporting skips previews, failed builds and sites that disable it', async () => {
  const run = ({ env = { CI: 'true' }, cmd = 'generate', args = {}, enable = true } = {}) => {
    const hexo = new EventEmitter();
    const sent = [];
    let manual;
    hexo.config = { url, deploy: { type: 'git' } };
    hexo.theme = { config: { usage: { enable } } };
    hexo.env = { cmd, args };
    hexo.log = { info() {}, warn() {} };
    hexo.extend = {
      console: { register: (name, description, callback) => { manual = callback; } },
      deployer: { get: () => true },
      filter: { register: (name, callback) => { hexo.beforeExit = callback; } }
    };
    runInNewContext(readFileSync(require.resolve('../scripts/usage.js'), 'utf8'), {
      hexo, process: { env },
      require: name => name.endsWith('package.json') ? { version } : {
        productionBuild, isCI,
        reportUsage: async data => { sent.push(data); return 'reported'; }
      }
    });
    return { hexo, sent, manual };
  };
  const successful = run();
  successful.hexo.emit('exit');
  assert.equal(successful.sent.length, 1);
  assert.equal(successful.sent[0].automatic, true);
  assert.equal(successful.sent[0].source, 'ci');
  const deploy = run();
  deploy.hexo.emit('deployAfter');
  await deploy.hexo.beforeExit();
  deploy.hexo.emit('exit');
  assert.equal(deploy.sent.length, 1);
  for (const options of [
    { env: {} }, { env: { CI: 'true', GITHUB_EVENT_NAME: 'pull_request_target' } },
    { env: { CI: 'true', VERCEL_ENV: 'preview' } }, { env: { CI: 'true', CONTEXT: 'deploy-preview' } },
    { env: { CI: 'true', MORII_USAGE_ENDPOINT: endpoint } }, { args: { watch: true } },
    { cmd: 'server' }, { enable: false }
  ]) {
    const attempt = run(options);
    attempt.hexo.emit('exit');
    assert.equal(attempt.sent.length, 0);
  }
  const failed = run();
  failed.hexo.emit('exit', new Error('build failed'));
  assert.equal(failed.sent.length, 0);
  const disabled = run({ enable: false });
  await disabled.manual();
  assert.equal(disabled.sent.length, 0);
});

test('automatic sender uses the built-in HTTPS endpoint and sends no token', async () => {
  const fetcher = async (target, options) => {
    assert.equal(target, 'https://morii-usage.xichen-dev.workers.dev/v2/installations');
    assert.deepEqual(options.headers, { 'content-type': 'application/json' });
    assert.deepEqual(JSON.parse(options.body), { siteId: id, version, source: 'ci' });
    return new Response(null, { status: 204 });
  };
  assert.equal(await reportUsage({ url, version, automatic: true, source: 'ci', fetcher }), 'reported');
});

test('usage IDs identify a site and its mount path, ignoring scheme and URL decorations', () => {
  assert.match(id, /^[a-f0-9]{64}$/);
  assert.equal(siteId('http://BLOG.MORII-DOCS.PAGES.DEV/notes?ref=home#intro'), id);
  assert.notEqual(siteId('https://blog.morii-docs.pages.dev/other/'), id);
  assert.equal(siteId('http://localhost:4000'), '');
  assert.equal(siteId('https://127.0.0.1'), '');
  assert.equal(siteId('https://example.com'), '');
});

test('incomplete usage configurations make no requests', async () => {
  let requests = 0;
  const fetcher = () => { requests++; };
  const args = { endpoint, url, version, token, fetcher };
  assert.equal(await reportUsage({ ...args, endpoint: '' }), 'unconfigured');
  assert.equal(await reportUsage({ ...args, endpoint: 'http://receiver.local' }), 'unconfigured');
  assert.equal(await reportUsage({ ...args, token: '' }), 'unconfigured');
  assert.equal(await reportUsage({ ...args, url: 'http://localhost:4000' }), 'unconfigured');
  assert.equal(requests, 0);
});

test('deployment usage reports send only the site ID and version and fail softly', async () => {
  const args = { endpoint, url, version, token };
  const fetcher = async (target, options) => {
    assert.equal(target, endpoint);
    assert.equal(options.headers.authorization, 'Bearer ' + token);
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(options.body), { siteId: id, version });
    return new Response(null, { status: 204 });
  };
  assert.equal(await reportUsage({ ...args, fetcher }), 'reported');
  assert.equal(await reportUsage({ ...args, fetcher: async () => { throw new Error('Network unavailable'); } }), 'unavailable');
});

test('the receiver rejects a token from another site before writing to D1', async () => {
  const { default: worker } = await import('../tools/usage/worker.mjs');
  const writes = [];
  const env = {
    MORII_USAGE_SIGNING_KEY: secret,
    DB: { prepare: () => ({ bind: (...values) => ({ run: async () => writes.push(values) }) }) }
  };
  const send = (siteId, version) => reportUsage({
    endpoint, url, version, token, fetcher: (target, options) => {
      options.body = JSON.stringify({ siteId, version });
      options.headers['content-length'] = String(Buffer.byteLength(options.body));
      return worker.fetch(new Request(target, options), env);
    }
  });
  assert.equal(await send('f'.repeat(64), version), 'unavailable');
  assert.equal(writes.length, 0);
  assert.equal(await send(id, version), 'reported');
  assert.equal(await send(id, '1.2.1'), 'reported');
  assert.deepEqual(writes.map(values => values.slice(0, 2)), [[id, version], [id, '1.2.1']]);
});

const DatabaseSync = sqlite();
test('usage migration preserves unknown first reports and counts new sites by UTC week and month', { skip: !DatabaseSync }, async t => {
  const { default: worker } = await import('../tools/usage/worker.mjs');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const epoch = iso => Date.parse(iso) / 1000;
  const old = 'a'.repeat(64);
  const sunday = 'b'.repeat(64);
  const monday = 'c'.repeat(64);
  const december = 'd'.repeat(64);
  db.exec(usageSql('schema.sql'));
  db.prepare('INSERT INTO sites VALUES (?, ?, ?)').run(old, '1.1.3', epoch('2026-11-25T00:00:00Z'));
  db.exec(usageSql('migrations/0001_first_seen.sql'));
  db.exec(usageSql('migrations/0002_signed_reports.sql'));
  db.exec(usageSql('migrations/0003_report_distribution.sql'));
  db.exec(usageSql('migrations/0004_report_country_source.sql'));
  const env = {
    MORII_USAGE_SIGNING_KEY: secret,
    DB: { prepare: sql => ({ bind: (...values) => ({ run: () => db.prepare(sql).run(...values) }) }) }
  };
  let clock;
  t.mock.method(Date, 'now', () => clock * 1000);
  const reportAt = async (site, time, version = '1.2.0', metadata) => {
    clock = epoch(time);
    assert.equal((await sendReport(worker, env, site, version, metadata)).status, 204);
  };
  const read = site => ({ ...db.prepare('SELECT version, first_seen, last_seen FROM sites WHERE site_id = ?').get(site) });
  assert.deepEqual({ ...db.prepare('SELECT report_country, report_source FROM sites').get() }, { report_country: null, report_source: null });
  await reportAt(old, '2026-11-29T23:59:59Z', '1.2.0', { country: 'XX', source: 'unrecognized' });
  assert.deepEqual(read(old), { version: '1.2.0', first_seen: null, last_seen: clock });
  await reportAt(sunday, '2026-11-29T23:59:59Z', '1.2.0', { country: 'CN', source: 'direct' });
  await reportAt(monday, '2026-11-30T00:00:00Z', '1.2.0', { country: 'CN', source: 'direct' });
  const firstMonday = clock;
  await reportAt(december, '2026-12-01T00:00:00Z', '1.2.0', { country: 'T1', source: 'ci' });
  await reportAt(monday, '2026-12-02T00:00:00Z', '1.2.1', { country: 'US', source: 'ci' });
  assert.deepEqual(read(monday), { version: '1.2.1', first_seen: firstMonday, last_seen: clock });
  await reportAt(monday, '2026-11-30T01:00:00Z', '1.2.0');
  assert.equal(read(monday).version, '1.2.1');

  const [summary, , weekly, monthly, distribution] = usageSql('stats.sql').trim().split(/;\s*(?:\n|$)/);
  const rows = sql => db.prepare(sql).all().map(row => ({ ...row }));
  assert.equal(rows(summary)[0].total_sites, 4);
  assert.equal(rows(summary)[0].unknown_first_seen_sites, 1);
  assert.deepEqual(rows(weekly), [
    { week_start_utc: '2026-11-30', new_sites: 2 },
    { week_start_utc: '2026-11-23', new_sites: 1 }
  ]);
  assert.deepEqual(rows(monthly), [
    { month_utc: '2026-12', new_sites: 1 },
    { month_utc: '2026-11', new_sites: 2 }
  ]);
  assert.deepEqual(rows(distribution).map(({ country_code, build_source, total_sites }) =>
    [country_code, build_source, total_sites]), [
    ['CN', 'direct', 2], ['unknown', 'ci', 1], ['unknown', 'unknown', 1]
  ]);
});

test('a recognized direct region outranks CI and survives reports with no usable country', { skip: !DatabaseSync }, async t => {
  const { default: worker } = await import('../tools/usage/worker.mjs');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(usageSql('schema.sql'));
  db.exec(usageSql('migrations/0001_first_seen.sql'));
  db.exec(usageSql('migrations/0002_signed_reports.sql'));
  db.exec(usageSql('migrations/0003_report_distribution.sql'));
  db.prepare('INSERT INTO sites (site_id, version, last_seen, signed_report, report_country, report_source) VALUES (?, ?, ?, 1, ?, ?)').run(id, version, 10, 'US', 'ci');
  db.exec(usageSql('migrations/0004_report_country_source.sql'));
  const read = () => ({ ...db.prepare('SELECT preferred_report_country AS report_country, preferred_report_country_source AS report_country_source, report_source, last_seen FROM sites WHERE site_id = ?').get(id) });
  assert.deepEqual(read(), { report_country: 'US', report_country_source: 'ci', report_source: 'ci', last_seen: 10 });
  const env = {
    MORII_USAGE_SIGNING_KEY: secret,
    DB: { prepare: sql => ({ bind: (...values) => ({ run: () => db.prepare(sql).run(...values) }) }) }
  };
  let timestamp = 10;
  t.mock.method(Date, 'now', () => ++timestamp * 1000);
  for (const [country, source, expectedCountry, expectedCountrySource] of [
    ['ZZ', 'direct', 'US', 'ci'],
    ['DE', 'ci', 'DE', 'ci'],
    ['CN', 'direct', 'CN', 'direct'],
    ['US', 'ci', 'CN', 'direct'],
    [undefined, 'direct', 'CN', 'direct'],
    ['GB', undefined, 'CN', 'direct'],
    ['JP', 'direct', 'JP', 'direct']
  ]) {
    assert.equal((await sendReport(worker, env, id, version, { country, source })).status, 204);
    assert.deepEqual(read(), {
      report_country: expectedCountry, report_country_source: expectedCountrySource,
      report_source: source ?? null, last_seen: timestamp
    });
  }
});

test('public reports are write-only and rate-limited, with shared site deduplication', { skip: !DatabaseSync }, async t => {
  const { default: worker } = await import('../tools/usage/worker.mjs');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(usageSql('schema.sql'));
  db.exec(usageSql('migrations/0001_first_seen.sql'));
  db.exec(usageSql('migrations/0002_signed_reports.sql'));
  db.exec(usageSql('migrations/0003_report_distribution.sql'));
  db.exec(usageSql('migrations/0004_report_country_source.sql'));
  let allowed = true;
  const env = {
    MORII_USAGE_SIGNING_KEY: secret,
    USAGE_RATE_LIMITER: { limit: ({ key }) => {
      assert.equal(key, '192.0.2.10');
      return { success: allowed };
    } },
    DB: { prepare: sql => ({ bind: (...values) => ({ run: () => db.prepare(sql).run(...values) }) }) }
  };
  const publicEndpoint = endpoint.replace('/v1/', '/v2/');
  const send = (siteId, version, bindings = env) => {
    const body = JSON.stringify({ siteId, version });
    return worker.fetch(new Request(publicEndpoint, {
      method: 'POST', body,
      headers: { 'content-length': String(Buffer.byteLength(body)), 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.10' }
    }), bindings);
  };
  assert.equal((await worker.fetch(new Request(publicEndpoint), env)).status, 405);
  assert.equal((await send(id, '1.1.5', { ...env, USAGE_RATE_LIMITER: undefined })).status, 503);
  allowed = false;
  assert.equal((await send(id, '1.1.5')).status, 429);
  assert.equal(db.prepare('SELECT count(*) AS n FROM sites').get().n, 0);
  allowed = true;
  assert.equal((await send(id, '1.1.5')).status, 204);
  const firstSeen = db.prepare('SELECT first_seen FROM sites').get().first_seen;
  assert.equal((await send(id, '1.1.6')).status, 204);
  assert.equal(db.prepare('SELECT version FROM sites').get().version, '1.1.6');
  assert.equal((await sendReport(worker, env, id, '1.1.7')).status, 204);
  assert.equal((await send(id, '9.9.9')).status, 204);
  assert.deepEqual(db.prepare('SELECT version, first_seen, signed_report FROM sites').all().map(row => ({ ...row })), [
    { version: '1.1.7', first_seen: firstSeen, signed_report: 1 }
  ]);
});
