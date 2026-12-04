const securityHeaders = {
  'cache-control': 'private, no-store',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow, noarchive'
};

const numbers = new Intl.NumberFormat('zh-CN');
const countries = new Intl.DisplayNames(['zh-CN'], { type: 'region' });
const sourceNames = new Map([['ci', 'CI 构建'], ['direct', '直接上报'], ['unknown', '未知']]);

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function response(body, status, type = 'text/plain') {
  return new Response(body, {
    status,
    headers: { ...securityHeaders, 'content-type': `${type}; charset=utf-8` }
  });
}

function count(value) {
  return numbers.format(value || 0);
}

function distribution(rows, label) {
  if (!rows.length) return '<p class="empty">暂无站点记录。</p>';
  return `<table>
    <thead><tr><th scope="col">${label}</th><th scope="col">累计</th><th scope="col">近 30 天</th></tr></thead>
    <tbody>${rows.map(row => `<tr><th scope="row">${escapeHtml(row.label)}${row.detail ? `<span class="detail">${escapeHtml(row.detail)}</span>` : ''}</th><td>${count(row.total_sites)}</td><td>${count(row.active_sites_30d)}</td></tr>`).join('')}</tbody>
  </table>`;
}

function regionLabel(code) {
  return code === 'unknown' ? '未知地区' : countries.of(code);
}

function trend(rows, period) {
  if (!rows.length) return '<p class="empty">暂无带首次上报时间的记录。</p>';
  const recent = rows.slice(0, 12).reverse();
  const max = Math.max(1, ...recent.map(row => row.new_sites));
  return `<ol class="chart" aria-label="新增站点趋势">${recent.map(row => {
    const date = period === 'month' ? row.month_utc : row.week_start_utc;
    return `<li><time datetime="${escapeHtml(date)}">${escapeHtml(date)}</time><meter min="0" max="${max}" value="${row.new_sites}" aria-hidden="true"></meter><span>${count(row.new_sites)}<span class="sr-only"> 个站点</span></span></li>`;
  }).join('')}</ol>`;
}

function render(css, summary, versions, timeSeries, regions, period) {
  const updated = new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai'
  }).format(new Date());
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Morii 使用统计</title><style>${css}</style>
</head>
<body>
<main>
  <header class="heading">
    <h1>Morii 使用统计</h1>
    <form action="/auth/logout" method="post"><button>退出登录</button></form>
    <p>查询于 ${updated}（北京时间）</p>
  </header>
  <dl class="metrics">
    <div><dt>累计站点</dt><dd>${count(summary.total_sites)}</dd></div>
    <div><dt>近 30 天活跃</dt><dd>${count(summary.active_sites_30d)}</dd></div>
  </dl>
  <section class="panel">
    <div class="section-heading">
      <h2>新增趋势</h2>
      <nav aria-label="新增统计周期">
        <a href="?period=week"${period === 'week' ? ' aria-current="page"' : ''}>按周</a>
        <a href="?period=month"${period === 'month' ? ' aria-current="page"' : ''}>按月</a>
      </nav>
    </div>
    ${trend(timeSeries, period)}
    <p class="note">按首次上报时间统计，使用 UTC。首次上报时间未知的站点有 ${count(summary.unknown_first_seen_sites)} 个。</p>
  </section>
  <div class="distributions">
    <section class="panel">
      <h2>主题版本</h2>
      ${distribution(versions.map(row => ({ ...row, label: row.version })), '版本')}
    </section>
    <section class="panel">
      <h2>上报地区</h2>
      ${distribution(regions.map(row => ({
        ...row, label: regionLabel(row.country_code), detail: sourceNames.get(row.build_source) || '未知'
      })), '国家或地区 / 来源')}
      <p class="note">地区按最近一次上报的网络出口统计。CI 上报通常显示构建机所在地区。</p>
    </section>
  </div>
</main>
</body></html>`;
}

export function createDashboard(statsSql, css) {
  const statements = statsSql.trim().split(/;\s*(?:\n|$)/).map(sql => sql.trim()).filter(Boolean);
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname !== '/') return response('Not found', 404);
      if (request.method !== 'GET') return response('Method not allowed', 405);
      const period = url.searchParams.get('period') === 'month' ? 'month' : 'week';
      try {
        const queries = [0, 1, period === 'month' ? 3 : 2, 4];
        const [summary, versions, timeSeries, regions] = await env.DB.batch(queries.map(index => env.DB.prepare(statements[index])));
        return response(render(css, summary.results[0], versions.results, timeSeries.results, regions.results, period), 200, 'text/html');
      } catch {
        return response('暂时无法读取统计，请刷新重试。', 503);
      }
    }
  };
}
