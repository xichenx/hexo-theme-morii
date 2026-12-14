'use strict';
const { footerNav } = require('./footer-nav.cjs');
const { navigationTarget, heroTarget } = require('./navigation-url.cjs');
const { isCodeHeightLimit } = require('./code-style.cjs');
function inspect(config, site = {}, knownKeys) {
  const issues = [];
  const add = (level, field, message) => issues.push({ level, field, message });
  const get = key => key.split('.').reduce((value, part) => value?.[part], config);
  const https = value => { try { const url = new URL(value); return /^https?:$/.test(url.protocol) && !url.username && !url.password; } catch { return false; } };
  if (knownKeys) for (const key of Object.keys(config)) if (!knownKeys.includes(key)) add('warning', key, '未知顶层配置，请检查是否拼写错误。');
  const language = Array.isArray(site.language) ? site.language[0] : site.language;
  const glass = config.appearance?.effects?.glass;
  if (glass != null && ![true, false, 'liquid'].includes(glass)) add('error', 'appearance.effects.glass', '填写 true、false 或 liquid。');
  const wallpaper = config.appearance?.wallpaper;
  for (const key of ['image', 'dark_image']) {
    if (wallpaper?.[key] && !navigationTarget(wallpaper[key])) add('error', 'appearance.wallpaper.' + key, '填写站内图片路径或 HTTP(S) 链接。');
  }
  for (const key of ['overlay', 'card_opacity']) {
    const value = wallpaper?.[key];
    if (value != null && (!Number.isFinite(value) || value < 0 || value > 1)) add('error', 'appearance.wallpaper.' + key, '填写 0 到 1 之间的数字。');
  }
  const promo = config.home?.theme_promo;
  for (const key of ['enable', 'journal_below']) {
    if (promo?.[key] != null && typeof promo[key] !== 'boolean') add('error', 'home.theme_promo.' + key, '必须为 true 或 false。');
  }
  for (const key of ['docs_url', 'repository_url']) {
    if (promo?.[key] && !navigationTarget(promo[key])) add('error', 'home.theme_promo.' + key, '填写站内路径或 HTTP(S) 链接。');
  }
  for (const key of ['primary', 'secondary']) {
    const button = config.hero?.[key];
    if (button == null || button === false) continue;
    if (typeof button !== 'object' || Array.isArray(button)) add('error', `hero.${key}`, '填写按钮的 label 和 url，或使用 false 隐藏。');
    else if (button.url != null && button.url !== '' && !heroTarget(button.url)) add('error', `hero.${key}.url`, '填写首页锚点、站内路径或 HTTP(S) 链接。');
  }
  const randomAutoplay = config.home?.random?.autoplay;
  if (randomAutoplay != null && typeof randomAutoplay !== 'boolean') add('error', 'home.random.autoplay', '必须为 true 或 false。');
  if (language && !['en', 'zh-CN', 'zh-TW'].includes(language)) add('warning', 'language', '建议使用 en、zh-CN 或 zh-TW，其他语言会使用兼容或回退规则。');
  for (const key of ['structured_data', 'sitemap', 'robots']) {
    const value = config.seo?.[key];
    if (value != null && typeof value !== 'boolean') add('error', 'seo.' + key, '必须为 true 或 false。');
  }
  for (const field of ['appearance.back_to_top_percent', 'motion.enable', 'series.enable', 'images.responsive', 'images.cover_tone', 'images.remote_cover_tone', 'images.lazy_article', 'images.article_captions', 'search.inverted', 'search.worker', 'performance.diagnostics', 'cinema.enable', 'music.meting.enable', 'comments.enable', 'article.nav_title', 'article.toc.enable', 'article.toc.expand', 'article.toc.scroll_percent', 'article.toc.style_simple', 'article.reward.enable', 'article.enhancements.mermaid', 'article.enhancements.math', 'article.copyright.enable', 'article.edit.enable', 'article.code.word_wrap', 'article.code.copy', 'article.code.language', 'article.code.viewer', 'article.code.start_collapsed']) {
    if (get(field) != null && typeof get(field) !== 'boolean') add('error', field, '必须为 true 或 false，不能使用带引号的字符串。');
  }
  for (const [field, allowed] of Object.entries({ 'appearance.layouts.home': ['featured', 'grid'], 'appearance.layouts.categories': ['atlas', 'directory', 'cards'], 'appearance.layouts.category': ['list', 'cards'], 'appearance.layouts.archives': ['timeline', 'grouped'], 'comments.provider': ['twikoo', 'waline'] })) {
    if (get(field) != null && !allowed.includes(get(field))) add('error', field, `可选值：${allowed.join(', ')}。`);
  }
  if (config.comments?.enable === true) {
    const field = config.comments.provider === 'waline' ? 'comments.server_url' : 'comments.env_id';
    const value = get(field);
    if (typeof value !== 'string' || !value.trim()) add('error', field, '启用评论后必须填写服务地址或环境 ID。');
    else if (config.comments.provider === 'waline' && !https(value)) add('error', field, '必须为完整 HTTP(S) 地址。');
    if (config.comments.script_url && !https(config.comments.script_url) && !/^\/(?!\/)/.test(config.comments.script_url)) add('error', 'comments.script_url', '必须为 HTTP(S) 地址或站内绝对路径。');
  }
  const commentMode = config.comments?.load_mode;
  if (commentMode != null && !['viewport', 'immediate', 'manual'].includes(commentMode)) add('error', 'comments.load_mode', '可选值：viewport, immediate, manual。');
  const outdatedPosition = config.article?.outdated?.position;
  if (outdatedPosition != null && !['top', 'bottom'].includes(outdatedPosition)) add('error', 'article.outdated.position', '可选值：top, bottom。');
  const relatedDate = config.article?.related?.date_type;
  if (relatedDate != null && !['created', 'updated'].includes(relatedDate)) add('error', 'article.related.date_type', '可选值：created, updated。');
  const navigationOrder = config.article?.navigation_order;
  if (navigationOrder != null && !['newest_first', 'oldest_first'].includes(navigationOrder)) add('error', 'article.navigation_order', '可选值：newest_first, oldest_first。');
  const sidebarPosition = config.article?.sidebar_position;
  if (sidebarPosition != null && !['left', 'right'].includes(sidebarPosition)) add('error', 'article.sidebar_position', '可选值：left, right。');
  const codeHeightLimit = config.article?.code?.height_limit;
  if (codeHeightLimit != null && !isCodeHeightLimit(codeHeightLimit)) add('error', 'article.code.height_limit', '填写正整数像素值或 false。');
  const metaDate = config.article?.meta?.date_type;
  if (metaDate != null && !['created', 'updated', 'both'].includes(metaDate)) add('error', 'article.meta.date_type', '可选值：created, updated, both。');
  for (const field of ['article.meta.word_count', 'article.meta.reading_time']) {
    if (get(field) != null && typeof get(field) !== 'boolean') add('error', field, '必须为 true 或 false，不能使用带引号的字符串。');
  }
  for (const field of ['friends_feed.endpoint', 'music.meting.api', 'github_calendar.api']) if (get(field) && !https(get(field))) add('error', field, '必须为完整 HTTP(S) 地址。');
  for (const field of ['accent', 'accent_dark']) if (get(field) != null && !/^#[\da-f]{6}$/i.test(get(field))) add('error', field, '使用六位十六进制颜色，如 #5568f6。');
  for (const field of ['search.page_size', 'search.shard_size']) if (get(field) != null && (!Number.isInteger(get(field)) || get(field) < 1)) add('error', field, '必须为正整数。');
  const snippetLimit = config.search?.snippets_per_article;
  if (snippetLimit != null && (!Number.isInteger(snippetLimit) || snippetLimit < 1 || snippetLimit > 3)) add('error', 'search.snippets_per_article', '填写 1–3 范围内的整数。');
  for (const field of ['menu', 'explore']) if (config[field] != null && config[field] !== false) {
    if (!Array.isArray(config[field])) add('error', field, '必须为导航列表。');
    else config[field].forEach((item, index) => { if (!item || typeof item.path !== 'string' || !item.path.trim() || /^(?:javascript:|data:|\/\/)/i.test(item.path) || /[\\\u0000-\u001f]/.test(item.path)) add('error', `${field}[${index}].path`, '填写站内路径或 HTTP(S) 链接。'); });
  }
  if (config.images?.widths != null && (!Array.isArray(config.images.widths) || !config.images.widths.every(value => Number.isInteger(value) && value >= 160 && value <= 2400))) add('error', 'images.widths', '使用 160–2400 范围内的整数宽度列表。');
  if (config.images?.quality != null && (!Number.isInteger(config.images.quality) || config.images.quality < 40 || config.images.quality > 95)) add('error', 'images.quality', '图片质量必须为 40–95 范围内的整数。');
  if (config.clock?.enable === true) {
    const has = key => get('clock.' + key) != null && get('clock.' + key) !== '';
    for (const [field, limit] of [['latitude', 90], ['longitude', 180]]) if (has(field) && (typeof config.clock[field] === 'boolean' || !Number.isFinite(Number(config.clock[field])) || Math.abs(Number(config.clock[field])) > limit)) add('error', 'clock.' + field, '填写有效的经纬度数值。');
    if (has('location_mode') && !['auto', 'fixed'].includes(config.clock.location_mode)) add('error', 'clock.location_mode', '填写 auto 或 fixed。');
    if (has('latitude') !== has('longitude')) add('warning', 'clock', '固定天气需要同时填写经纬度。');
    if (config.clock.timezone) try { new Intl.DateTimeFormat('en', { timeZone: config.clock.timezone }); } catch { add('error', 'clock.timezone', '填写有效时区，如 Asia/Shanghai。'); }
  }
  const start = config.footer?.runtime?.start;
  footerNav(config.footer?.nav, (field, message) => add('error', field, message));
  const { httpURL } = require('./article-attribution.cjs');
  for (const field of ['article.copyright.author_url', 'article.copyright.license_url']) {
    if (get(field) && !httpURL(get(field))) add('error', field, '必须为不含凭据的完整 HTTP(S) 地址。');
  }
  if (config.article?.edit?.enable === true) {
    const template = config.article.edit.url;
    if (typeof template !== 'string' || !template.includes('{path}') || !httpURL(template.replaceAll('{path}', '_posts/example.md'))) add('error', 'article.edit.url', '填写包含 {path} 占位符的完整 HTTP(S) 编辑地址。');
  }
  for (const [field, allowed] of [['style', ['classic', 'mac', 'minimal']], ['theme', ['auto', 'light', 'dark']]]) {
    if (config.article?.code?.[field] != null && !allowed.includes(config.article.code[field])) add('error', 'article.code.' + field, `可选值：${allowed.join(', ')}。`);
  }
  if (config.footer?.runtime?.enable && (!start || !Number.isFinite(Date.parse(start)) || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(start))) add('error', 'footer.runtime.start', '填写包含时区的时间，如 2026-01-01T00:00:00+08:00。');
  for (const [field, value] of [['brand', '心灵涂鸦'], ['footer.filing.icp.number', '湘ICP备-2024053403号'], ['comments.env_id', 'https://martinleo-twikoo.hf.space'], ['music.meting.id', '1451608172']]) if (get(field) === value) add('warning', field, '仍使用主题作者的示例资料，请确认是否需要替换。');
  return issues;
}
module.exports = { inspect };
