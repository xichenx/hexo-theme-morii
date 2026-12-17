'use strict';
const beautiful = require('../scripts/lib/beautiful-mermaid.cjs');
let render;
hexo.extend.filter.register('before_generate', async () => {
  if (hexo.theme.config.article?.enhancements?.mermaid_renderer !== 'beautiful') return;
  try { render = await beautiful.load(); }
  catch (error) { hexo.log.warn('Beautiful Mermaid unavailable, using Mermaid: %s', error.message); }
});
hexo.extend.helper.register('morii_diagrams', (html, page, resources) => {
  if (!render || page.password || !resources.mermaid || page.mermaid_renderer === 'native') return html;
  return beautiful.diagrams(html, render);
});
