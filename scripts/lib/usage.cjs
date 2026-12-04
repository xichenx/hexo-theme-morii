'use strict';

const { createHash } = require('node:crypto');
const { isIP } = require('node:net');
const defaultEndpoint = 'https://morii-usage.xichen-dev.workers.dev/v2/installations';

function webUrl(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch { /* A missing or invalid URL cannot identify a deployment. */ }
  return null;
}

function siteId(value) {
  const url = webUrl(value);
  if (!url) return '';
  const host = url.hostname.replace(/\.$/, '');
  if (!host.includes('.') || isIP(host) || /\.(?:test|invalid|example|localhost|local|lan|internal)$/.test(host)
      || /(?:^|\.)example\.(?:com|net|org)$/.test(host)) return '';
  const port = url.port ? ':' + url.port : '';
  const path = url.pathname.replace(/\/+$/, '');
  return createHash('sha256').update(host + port + path).digest('hex');
}

function isCI(env) {
  return env.CI === 'true' || env.CI === '1';
}

function productionBuild(env) {
  return isCI(env)
    && !['preview', 'development'].includes(env.VERCEL_ENV)
    && (!env.CONTEXT || env.CONTEXT === 'production')
    && !/^pull_request/.test(env.GITHUB_EVENT_NAME || '')
    && !env.GITHUB_HEAD_REF && !env.CI_MERGE_REQUEST_IID;
}

async function reportUsage({ endpoint, url, version, token, automatic = false, source, fetcher = globalThis.fetch }) {
  const receiver = webUrl(automatic ? defaultEndpoint : endpoint);
  const id = siteId(url);
  if (!id || receiver?.protocol !== 'https:' || receiver.search || receiver.hash
      || (!automatic && !/^[a-f0-9]{64}$/.test(token || '')) || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version || '')
      || version.length > 64) return 'unconfigured';

  const headers = { 'content-type': 'application/json' };
  if (!automatic) headers.authorization = 'Bearer ' + token;
  const payload = { siteId: id, version };
  if (source === 'ci' || source === 'direct') payload.source = source;
  try {
    const response = await fetcher(receiver.href, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(1500)
    });
    await response.body?.cancel();
    return response.ok ? 'reported' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

module.exports = { siteId, reportUsage, productionBuild, isCI };
