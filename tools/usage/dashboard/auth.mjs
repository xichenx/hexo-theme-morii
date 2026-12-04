const flowCookie = '__Host-morii-oauth';
const sessionCookie = '__Host-morii-session';
const flowSeconds = 600;
const sessionSeconds = 3600;
const github = 'https://github.com/login/oauth';
const encoder = new TextEncoder();

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const now = () => Math.floor(Date.now() / 1000);

function cookie(name, value, age) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
}

function readCookie(request, name) {
  const prefix = name + '=';
  return request.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length) || '';
}

async function hmacKey(env) {
  return crypto.subtle.importKey('raw', encoder.encode(env.DASHBOARD_SESSION_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

function signedData(env, name, value) {
  return encoder.encode(JSON.stringify([env.DASHBOARD_ORIGIN, env.GITHUB_CLIENT_ID, env.GITHUB_OWNER_ID, env.GITHUB_OWNER_LOGIN, env.DASHBOARD_EMAIL, name, value]));
}

async function seal(env, name, value) {
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(env), signedData(env, name, value));
  return `${value}.${base64url(new Uint8Array(signature))}`;
}

async function unseal(request, env, name) {
  const parts = readCookie(request, name).split('.');
  const signature = parts.pop();
  const [expiry, ...values] = parts;
  if (!/^\d{10}$/.test(expiry) || Number(expiry) <= now() || !/^[\w-]{43}$/.test(signature)) return [];
  const signatureBytes = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
  const verified = await crypto.subtle.verify('HMAC', await hmacKey(env), signatureBytes, signedData(env, name, parts.join('.')));
  return verified ? values : [];
}

function send(status, message, { location, cookies = [], html = false } = {}) {
  const headers = new Headers({
    'cache-control': 'private, no-store',
    'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'content-type': html ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex, nofollow, noarchive'
  });
  if (location) headers.set('location', location);
  for (const value of cookies) headers.append('set-cookie', value);
  return new Response(message, { status, headers });
}

async function beginLogin(env) {
  const state = random();
  const verifier = random();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))));
  const query = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: env.DASHBOARD_ORIGIN + '/auth/callback',
    scope: 'user:email',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    allow_signup: 'false'
  });
  const flow = await seal(env, flowCookie, `${now() + flowSeconds}.${state}.${verifier}`);
  return send(302, null, { location: `${github}/authorize?${query}`, cookies: [cookie(flowCookie, flow, flowSeconds)] });
}

const githubEndpoints = {
  token: github + '/access_token',
  account: 'https://api.github.com/user',
  email: 'https://api.github.com/user/emails'
};

async function getJson(requestGitHub, step, options) {
  let status;
  try {
    const res = await requestGitHub(githubEndpoints[step], { ...options, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    status = res.status;
    if (!res.ok) throw new Error('GitHub request failed');
    return await res.json();
  } catch (error) {
    console.warn('GitHub OAuth request failed', step, status ?? error.name);
    throw error;
  }
}

async function finishLogin(request, url, env, requestGitHub) {
  const clearFlow = cookie(flowCookie, '', 0);
  const reject = () => send(403, 'GitHub 登录未通过。', { cookies: [clearFlow] });
  const [state, verifier] = await unseal(request, env, flowCookie);
  const code = url.searchParams.get('code');
  if (!state || state !== url.searchParams.get('state') || !verifier || !code) return reject();

  const token = await getJson(requestGitHub, 'token', {
    method: 'POST',
    headers: { 'accept': 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: env.DASHBOARD_ORIGIN + '/auth/callback',
      code_verifier: verifier
    })
  });
  if (typeof token.access_token !== 'string' || !token.access_token) return reject();
  const options = { headers: {
    'accept': 'application/vnd.github+json',
    'authorization': `Bearer ${token.access_token}`,
    'user-agent': 'Morii-Usage-Dashboard'
  } };
  const user = await getJson(requestGitHub, 'account', options);
  if (!Number.isSafeInteger(user.id) || String(user.id) !== env.GITHUB_OWNER_ID || typeof user.login !== 'string' || user.login.toLowerCase() !== env.GITHUB_OWNER_LOGIN.toLowerCase()) return reject();
  const email = env.DASHBOARD_EMAIL.trim().toLowerCase();
  const addresses = await getJson(requestGitHub, 'email', options);
  if (!Array.isArray(addresses) || !addresses.some(item => item.verified === true && item.email?.toLowerCase() === email)) return reject();

  const session = await seal(env, sessionCookie, `${now() + sessionSeconds}.${random()}`);
  return send(303, null, { location: '/', cookies: [clearFlow, cookie(sessionCookie, session, sessionSeconds)] });
}

const loginPage = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Morii 使用统计</title>
<main><h1>Morii 使用统计</h1><p><a href="/auth/login">用 GitHub 登录</a></p></main></html>`;

export function withGitHubLogin(dashboard, requestGitHub = (url, options) => globalThis.fetch(url, options)) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.origin !== env.DASHBOARD_ORIGIN || url.protocol !== 'https:' ||
          !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET ||
          !/^\d+$/.test(env.GITHUB_OWNER_ID ?? '') || !env.GITHUB_OWNER_LOGIN || !env.DASHBOARD_EMAIL?.trim() ||
          !(env.DASHBOARD_SESSION_KEY?.length >= 43)) {
        return send(403, 'Access required');
      }
      try {
        if (url.pathname === '/auth/logout' && request.method === 'POST' && request.headers.get('origin') === url.origin) {
          return send(303, null, { location: '/', cookies: [cookie(sessionCookie, '', 0)] });
        }
        if (request.method !== 'GET') return send(405, 'Method not allowed');
        if (url.pathname === '/auth/login') return await beginLogin(env);
        if (url.pathname === '/auth/callback') return await finishLogin(request, url, env, requestGitHub);
        if (url.pathname !== '/') return send(404, 'Not found');

        const [session] = await unseal(request, env, sessionCookie);
        if (!session) return send(401, loginPage, { html: true });
        return await dashboard.fetch(request, env);
      } catch {
        return send(503, '登录服务暂时不可用，请稍后重试。');
      }
    }
  };
}
