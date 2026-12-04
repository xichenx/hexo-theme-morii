const encoder = new TextEncoder();
const idPattern = /^[a-f0-9]{64}$/;
const versionPattern = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;
// Keep the country and the source that identified it together.
const useReportedCountry = `excluded.signed_report > sites.signed_report OR (excluded.report_country IS NOT NULL AND (
  sites.preferred_report_country IS NULL
  OR sites.preferred_report_country_source IS NOT 'direct'
  OR excluded.preferred_report_country_source = 'direct'
))`;

async function authorized(secret, id, token) {
  if (!secret || !idPattern.test(token)) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const signature = Uint8Array.from(token.match(/../g), byte => Number.parseInt(byte, 16));
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(id));
}

const response = status => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const signed = path === '/v1/installations';
    if (!signed && path !== '/v2/installations') return response(404);
    if (request.method !== 'POST') return response(405);
    const length = Number(request.headers.get('content-length'));
    if (!Number.isInteger(length) || length < 1 || length > 512) return response(400);
    if (request.headers.get('content-encoding')) return response(415);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return response(415);

    let payload;
    try { payload = await request.json(); } catch { return response(400); }
    const { siteId, version, source } = payload || {};
    if (typeof siteId !== 'string' || !idPattern.test(siteId) || typeof version !== 'string'
        || version.length > 64 || !versionPattern.test(version)) return response(400);
    if (signed) {
      const token = (request.headers.get('authorization') || '').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if (!token || !await authorized(env.MORII_USAGE_SIGNING_KEY, siteId, token)) return response(401);
    } else {
      const ip = request.headers.get('CF-Connecting-IP');
      if (!env.USAGE_RATE_LIMITER || !ip) return response(503);
      const { success } = await env.USAGE_RATE_LIMITER.limit({ key: ip });
      if (!success) return response(429);
    }

    const country = request.cf?.country;
    const reportCountry = typeof country === 'string' && /^[A-Z]{2}$/.test(country)
      && country !== 'XX' && country !== 'ZZ' ? country : null;
    const reportSource = source === 'ci' || source === 'direct' ? source : null;
    const receivedAt = Math.floor(Date.now() / 1000);
    await env.DB.prepare(`INSERT INTO sites (site_id, version, last_seen, first_seen, signed_report,
        report_country, report_source, preferred_report_country, preferred_report_country_source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(site_id) DO UPDATE SET version = excluded.version, last_seen = excluded.last_seen,
        signed_report = excluded.signed_report, report_country = excluded.report_country, report_source = excluded.report_source,
        preferred_report_country = CASE WHEN ${useReportedCountry} THEN excluded.preferred_report_country ELSE sites.preferred_report_country END,
        preferred_report_country_source = CASE WHEN ${useReportedCountry} THEN excluded.preferred_report_country_source ELSE sites.preferred_report_country_source END
      WHERE excluded.signed_report > sites.signed_report
        OR (excluded.signed_report = sites.signed_report AND excluded.last_seen >= sites.last_seen)`)
      .bind(siteId, version, receivedAt, receivedAt, Number(signed), reportCountry, reportSource,
        reportCountry, reportCountry ? reportSource : null).run();
    return response(204);
  }
};
