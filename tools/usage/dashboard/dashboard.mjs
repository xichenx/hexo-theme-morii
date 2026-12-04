const securityHeaders = {
  'cache-control': 'private, no-store',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow, noarchive'
};

const numbers = new Intl.NumberFormat('zh-CN');
const countries = new Intl.DisplayNames(['zh-CN'], { type: 'region' });
const sourceNames = new Map([['ci', 'CI 构建'], ['direct', '直接上报']]);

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

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const timeLabel = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  hourCycle: 'h23', timeZone: 'Asia/Shanghai'
});

function share(part, whole) {
  return whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;
}

function distribution(rows, label, total, kind) {
  if (!rows.length) return '<p class="empty">暂无站点记录</p>';
  return `<table class="ranking ${kind}">
    <thead><tr><th scope="col">${label}</th><th scope="col">累计</th><th scope="col">近 30 天</th></tr></thead>
    <tbody>${rows.map((row, index) => {
      const portion = share(row.total_sites, total);
      return `<tr>
        <th scope="row">
          <span class="rank-label">${escapeHtml(row.label)}${row.detail ? ` <span class="source">${escapeHtml(row.detail)}</span>` : ''}</span>
          <span class="rank-track" aria-hidden="true"><span style="--share:${portion * 100}%;--tone:${kind === 'versions' ? Math.min(index, 4) : 0}"></span></span>
          <span class="sr-only">占累计站点 ${percent.format(portion)}</span>
        </th>
        <td>${count(row.total_sites)}</td><td>${count(row.active_sites_30d)}</td>
      </tr>`;
    }).join('')}</tbody>
  </table>`;
}

function regionDistribution(rows, total) {
  if (!rows.length) return '<p class="empty">暂无站点记录</p>';
  const recorded = [];
  const missing = [];

  for (const row of rows) {
    const detail = sourceNames.get(row.build_source);
    const code = row.country_code;
    if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'ZZ') {
      recorded.push({ ...row, label: countries.of(code), detail: detail || '来源未记录' });
    } else {
      missing.push({ ...row, label: detail || '来源未记录' });
    }
  }

  const ranking = recorded.length
    ? distribution(recorded, '国家或地区', total, 'regions')
    : '<p class="empty">目前还没有可用于地区排行的记录。</p>';
  if (!missing.length) return ranking;

  let missingTotal = 0;
  let missingActive = 0;
  for (const row of missing) {
    missingTotal += row.total_sites;
    missingActive += row.active_sites_30d;
  }
  const sources = missing.length > 1 ? `<details>
    <summary>查看上报来源</summary>
    ${distribution(missing, '上报来源', total, 'regions')}
  </details>` : '';
  const singleSource = missing.length === 1 && sourceNames.get(missing[0].build_source);
  return `${ranking}
    <div class="region-missing">
      <p><strong>地区未记录</strong>${singleSource ? ` <span class="source">${singleSource}</span>` : ''}</p>
      <p>累计 ${count(missingTotal)} 个站点 · 近 30 天活跃 ${count(missingActive)} 个</p>
      ${sources}
    </div>`;
}

function trend(rows, period, currentDate) {
  const monthly = period === 'month';
  const periods = monthly ? 6 : 8;
  const day = new Date(currentDate);
  day.setUTCHours(0, 0, 0, 0);
  if (monthly) day.setUTCDate(1);
  else day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  const values = new Map(rows.map(row => [monthly ? row.month_utc : row.week_start_utc, row.new_sites]));
  const points = [];
  for (let i = 0; i < periods; i++) {
    const date = day.toISOString().slice(0, monthly ? 7 : 10);
    points.unshift({ date, value: values.get(date) || 0 });
    if (monthly) day.setUTCMonth(day.getUTCMonth() - 1);
    else day.setUTCDate(day.getUTCDate() - 7);
  }
  const max = Math.max(0, ...points.map(point => point.value));
  if (!max) {
    const message = rows.length ? '这段时间没有新站点' : '暂无带首次上报时间的记录';
    return `<div class="chart-empty"><span aria-hidden="true"></span><p>${message}</p></div>`;
  }
  return `<ol class="chart ${monthly ? 'chart-month' : 'chart-week'}" aria-label="按${monthly ? '月' : '周'}新增站点">${points.map(({ date, value }, index) => `<li>
    <div class="chart-plot">
      <span class="bar ${index === points.length - 1 ? 'current' : ''}" style="--height:${share(value, max) * 100}%">
        <span class="bar-value">${count(value)}<span class="sr-only"> 个站点</span></span>
      </span>
    </div>
    <time datetime="${date}"><span class="sr-only">${date}</span>${monthly
      ? `<span class="date-wide" aria-hidden="true">${date.replace('-', '.')}</span><span class="date-short" aria-hidden="true">${Number(date.slice(5))}月</span>`
      : `<span aria-hidden="true">${date.slice(5).replace('-', '/')}</span>`}</time>
  </li>`).join('')}</ol>`;
}

function render(css, summary, versions, timeSeries, regions, period) {
  const now = new Date();
  const total = summary.total_sites;
  const active = summary.active_sites_30d;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Morii 使用统计</title><style>${css}</style>
</head>
<body>
<div class="shell">
  <aside class="sidebar">
    <a class="brand" href="/">
      <span class="brand-mark" aria-hidden="true">M</span>
      <span><strong>Morii</strong><small>统计后台</small></span>
    </a>
    <nav class="side-nav" aria-label="看板导航">
      <a href="#overview">数据概览</a>
      <a href="#growth">新增趋势</a>
      <a href="#versions">版本分布</a>
      <a href="#regions">地区分布</a>
    </nav>
    <form class="logout" action="/auth/logout" method="post"><button>退出登录</button></form>
  </aside>
  <main id="overview">
    <header class="heading">
      <div><h1>主题使用概览</h1><p>按站点去重，查看 Morii 的使用情况。</p></div>
      <p class="timestamp"><time datetime="${now.toISOString()}">${timeLabel.format(now)}</time> <span>北京时间</span></p>
    </header>
    <dl class="metrics">
      <div><dt>累计站点</dt><dd>${count(total)}</dd><dd class="metric-note">独立站点总数</dd></div>
      <div><dt>近 30 天活跃</dt><dd>${count(active)}</dd><dd class="metric-note">占累计站点 ${total ? percent.format(share(active, total)) : '–'}</dd></div>
      <div><dt>已上报版本</dt><dd>${count(versions.length)}</dd><dd class="metric-note">按最新版本统计</dd></div>
    </dl>
    <section class="panel growth" id="growth">
      <div class="section-heading">
        <div><h2>新增趋势</h2><p>最近 ${period === 'month' ? '6 个月' : '8 周'} · 按首次上报时间统计（UTC）</p></div>
        <nav class="switch" aria-label="新增统计周期">
          <a href="?period=week#growth"${period === 'week' ? ' aria-current="page"' : ''}>按周</a>
          <a href="?period=month#growth"${period === 'month' ? ' aria-current="page"' : ''}>按月</a>
        </nav>
      </div>
      ${trend(timeSeries, period, now)}
      ${summary.unknown_first_seen_sites ? `<p class="note">有 ${count(summary.unknown_first_seen_sites)} 个站点的首次上报时间未知，未计入趋势。</p>` : ''}
    </section>
    <div class="distributions">
      <section class="panel" id="versions">
        <div class="section-heading"><div><h2>版本分布</h2><p>各版本站点数及活跃情况</p></div></div>
        ${distribution(versions.map(row => ({ ...row, label: row.version })), '版本', total, 'versions')}
      </section>
      <section class="panel" id="regions">
        <div class="section-heading"><div><h2>地区分布</h2><p>按已识别的上报网络出口分组，优先采用直接上报</p></div></div>
        ${regionDistribution(regions, total)}
        <p class="note">CI 地区反映构建机的网络出口。识别失败时沿用已有地区。</p>
      </section>
    </div>
  </main>
</div>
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
