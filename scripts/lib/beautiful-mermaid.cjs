'use strict';
const { unescapeHTML } = require('hexo-util');

// Load the ESM renderer outside Hexo's script sandbox.
exports.load = () => import('beautiful-mermaid');

// Only handle plain flowcharts. Keep directives, links and custom styles in Mermaid's strict renderer.
function supported(code) {
  return /^(?:flowchart|graph)\s+(?:LR|RL|TB|TD|BT)\s*$/i.test(code.split('\n')[0]) &&
    code.length <= 12000 && !/[<;&@%]|:::|^\s*(?:click|style|classDef|class|linkStyle)\b/im.test(code);
}

// Give ELK a forward constraint for simple loop returns so it doesn't split
// the main path. Restore the original arrow and endpoints on the routed edge.
function flowchart(code, { parseMermaid, renderMermaidSVG }) {
  const { edges } = parseMermaid(code);
  const links = new Map();
  const returns = [];
  const reachable = (start, end) => {
    const pending = new Set([start]);
    for (const node of pending) {
      if (node === end) return true;
      for (const next of links.get(node) || []) pending.add(next);
    }
    return false;
  };
  for (const { source, target } of edges) {
    if (source !== target && /^\w+$/.test(source) && /^\w+$/.test(target) && reachable(target, source)) {
      const line = new RegExp('^([ \\t]*)' + source + '[ \\t]*-->[ \\t]*' + target + '[ \\t]*$', 'm');
      if (line.test(code) && !links.get(target)?.includes(source)) {
        code = code.replace(line, '$1' + target + ' --> ' + source);
        returns.push({ source, target });
      }
    }
    if (!links.has(source)) links.set(source, []);
    links.get(source).push(target);
  }
  let svg = renderMermaidSVG(code, { padding: 10, layerSpacing: 34, nodeSpacing: 22, transparent: true });
  if ((svg.match(/class="edge"/g) || []).length !== edges.length) throw Error('Incomplete flowchart');
  for (const { source, target } of returns) {
    const pair = 'data-from="' + target + '" data-to="' + source + '"';
    const matches = svg.split(pair);
    if (matches.length !== 2 || !/^ [^>]*points="[^"]+"/.test(matches[1])) throw Error('Ambiguous loop');
    svg = matches[0] + 'data-from="' + source + '" data-to="' + target + '"' +
      matches[1].replace(/points="([^"]+)"/, (_, points) => 'points="' + points.split(' ').reverse().join(' ') + '"');
  }
  return svg;
}

exports.diagrams = (html, render) => {
  let serial = 0;
  return html.replace(/<pre class="morii-diagram-source">([^<]*)<\/pre>/g, (original, text) => {
    const code = unescapeHTML(text.replaceAll('&#123;', '{').replaceAll('&#125;', '}')).trim();
    if (!supported(code)) return original;
    try {
      const id = 'morii-flow-' + ++serial;
      const svg = flowchart(code, render);
      // The library embeds global selectors and a Google Fonts import. Scope all
      // styling to this SVG and keep local marker references unique per article.
      const result = svg.replace(/<style>[\s\S]*?<\/style>/, '')
        .replace(/style="--bg:[^"]*"/, 'class="morii-flow"')
        .replace(/(id="|url\(#)arrowhead/g, '$1' + id + '-arrowhead')
        .replace(/width="([\d.]+)" height="([\d.]+)"/, (_, w, h) =>
          'width="' + Math.round(w * 1.25) + '" height="' + Math.round(h * 1.25) + '"')
        .replace(/rx="0" ry="0"/g, 'rx="7" ry="7"');
      if (!result.includes('class="node"') || /<(?!\/?(?:svg|defs|marker|polygon|polyline|path|g|rect|text|tspan|circle|ellipse|line)\b)|\s(?:on\w+|style|href|src)=|url\((?!#morii-flow-)/i.test(result)) return original;
      return '<figure class="article-diagram" data-beautiful-mermaid><div class="article-diagram-image">' + result + '</div></figure>';
    } catch {
      return original;
    }
  });
};
