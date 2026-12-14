'use strict';
const { sampleTone } = require('./cover-tone.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { Parser, parseDocument } = require('htmlparser2');
const { escapeHTML } = require('hexo-util');
const safeURL = value => {
  if (typeof value !== 'string' || !value.trim() || /[\\\u0000-\u0020]/.test(value) || value.startsWith('//')) return '';
  if (/^[a-z][\w+.-]*:/i.test(value)) { try { if (!/^https?:$/.test(new URL(value).protocol)) return ''; } catch { return ''; } }
  return value;
};
function localFile(value, hexo, allowVector = false) {
  let name = safeURL(value);
  if (!name) return null;
  if (/^https?:/i.test(name)) { try { const url = new URL(name); if (url.origin !== new URL(hexo.config.url).origin) return null; name = url.pathname; } catch { return null; } }
  try { name = decodeURIComponent(name.split(/[?#]/)[0]); } catch { return null; }
  const root = String(hexo.config.root || '/');
  if (root !== '/' && name.startsWith(root)) name = name.slice(root.length);
  name = name.replace(/^\//, '');
  const extension = path.extname(name).toLowerCase();
  if (name.split('/').includes('..') || (!/^(?:\.jpe?g|\.png|\.webp|\.avif)$/.test(extension) && !(allowVector && extension === '.svg'))) return null;
  for (const directory of [hexo.source_dir, path.join(hexo.theme_dir, 'source')]) {
    try {
      const base = fs.realpathSync(directory);
      const file = fs.realpathSync(path.join(base, name));
      if (file.startsWith(base + path.sep) && fs.statSync(file).isFile()) return file;
    } catch { /* Resource may belong to the other source directory. */ }
  }
  return null;
}
async function prepare(file, settings, sharp, cacheDirectory) {
  const data = fs.readFileSync(file);
  fs.mkdirSync(cacheDirectory, { recursive: true });
  const sourceHash = createHash('sha256').update(data).update(sharp.versions.sharp).digest('hex').slice(0, 16);
  const infoPath = path.join(cacheDirectory, `${sourceHash}-info-v2.json`);
  let info;
  try { info = JSON.parse(fs.readFileSync(infoPath, 'utf8')); } catch { /* First build or stale cache. */ }
  if (!info || !Number.isInteger(info.width) || !Number.isInteger(info.height) || info.width <= 0 || info.height <= 0 || !/^#[a-f0-9]{6}$/i.test(info.color || '')) {
    const meta = await sharp(data, { limitInputPixels: 40000000 }).metadata();
    if (!meta.width || !meta.height || meta.pages > 1) return null;
    const rotated = [5, 6, 7, 8].includes(meta.orientation);
    const color = await sampleTone(sharp(data, { limitInputPixels: 40000000 }));
    info = { width: rotated ? meta.height : meta.width, height: rotated ? meta.width : meta.height, color };
    fs.writeFileSync(infoPath, JSON.stringify(info));
  }
  const { width, height, color } = info;
  const widths = [...new Set((Array.isArray(settings.widths) ? settings.widths : [480, 800, 1200]).filter(value => Number.isInteger(value) && value >= 160 && value <= 2400).map(value => Math.min(value, width)))].sort((a, b) => a - b);
  const quality = Math.max(40, Math.min(95, Number(settings.quality) || 78));
  const variants = [];
  const hash = createHash('sha256').update(data).update(`webp:${quality}:${sharp.versions.sharp}`).digest('hex').slice(0, 16);
  fs.mkdirSync(cacheDirectory, { recursive: true });
  for (const size of widths) {
    const name = `${hash}-${size}.webp`, cached = path.join(cacheDirectory, name);
    if (!fs.existsSync(cached)) {
      const temporary = `${cached}.${randomUUID()}.tmp`;
      try { await sharp(data, { limitInputPixels: 40000000 }).rotate().resize({ width: size, withoutEnlargement: true }).webp({ quality }).toFile(temporary); fs.renameSync(temporary, cached); }
      finally { fs.rmSync(temporary, { force: true }); }
    }
    variants.push({ src: `/images/morii/${name}`, width: size, data: () => fs.createReadStream(cached) });
  }
  return { width, height, color, variants };
}
function lazyArticleImages(html) {
  const insertions = [];
  let hasFirstImage = false;
  let inertDepth = 0;
  const inertTags = new Set(['template', 'noscript', 'script', 'style', 'textarea', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext', 'svg', 'math']);
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (inertTags.has(tag)) inertDepth++;
      if (inertDepth || tag !== 'img' || attrs.class?.split(/\s+/).includes('content-inline-image')) return;
      const src = attrs.src?.trim();
      if (!attrs.srcset?.trim() && (!src || /^data:/i.test(src))) return;
      if (!hasFirstImage) {
        hasFirstImage = true;
        return;
      }
      if (Object.hasOwn(attrs, 'loading') || attrs.fetchpriority?.toLowerCase() === 'high') return;
      // Insert after the tag name so srcset, quotes and self-closing syntax remain intact.
      insertions.push(parser.startIndex + '<img'.length);
    },
    onclosetag(tag) {
      if (inertTags.has(tag)) inertDepth--;
    }
  });
  parser.end(html);
  if (!insertions.length) return html;

  let start = 0;
  const parts = [];
  for (const end of insertions) {
    parts.push(html.slice(start, end), ' loading="lazy"');
    start = end;
  }
  parts.push(html.slice(start));
  return parts.join('');
}

function standaloneImage(node) {
  const attributes = node.attribs;
  if (!attributes || Object.hasOwn(attributes, 'hidden') || attributes['aria-hidden'] === 'true') return null;
  if (node.name === 'img') {
    const inline = attributes.class?.split(/\s+/).includes('content-inline-image');
    return !inline && (attributes.src?.trim() || attributes.srcset?.trim()) ? attributes : null;
  }
  if (!['p', 'a', 'picture'].includes(node.name)) return null;
  const items = node.children.filter(child => child.type !== 'comment' &&
    (child.type !== 'text' || child.data.trim()) && (node.name !== 'picture' || child.name !== 'source'));
  return items.length === 1 ? standaloneImage(items[0]) : null;
}

function captionArticleImages(html) {
  const document = parseDocument(html, { withStartIndices: true, withEndIndices: true });
  const parts = [];
  let start = 0;
  for (const node of document.children) {
    const image = standaloneImage(node);
    const caption = image && (image.title?.trim() || image.alt?.trim());
    if (!caption) continue;
    const end = node.endIndex + 1;
    const markup = html.slice(node.startIndex, end);
    // Keep the original tags and attributes for responsive sources, links and custom loading.
    if (node.name !== 'img' && !markup.toLowerCase().endsWith('</' + node.name + '>')) continue;
    parts.push(html.slice(start, node.startIndex), '<figure class="article-figure">', markup,
      '<figcaption>', escapeHTML(caption), '</figcaption></figure>');
    start = end;
  }
  return parts.length ? parts.join('') + html.slice(start) : html;
}

module.exports = { safeURL, localFile, prepare, lazyArticleImages, captionArticleImages };
