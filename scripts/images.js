'use strict';
const path = require('node:path');
const { safeURL, localFile, prepare, lazyArticleImages, captionArticleImages } = require('../scripts/lib/images.cjs');
const { remoteTone, palette } = require('../scripts/lib/cover-tone.cjs');
const validColor = value => /^#[\da-f]{6}$/i.test(value || '');
let sharp;
try { sharp = require('sharp'); } catch { /* Optional native dependency. */ }
const prepared = new Map();
const defaultCardCover = () => {
  const value = hexo.theme.config.images?.default_cover;
  const src = typeof value === 'string' ? safeURL(value.trim()) : '';
  return /^(\/|https?:\/\/)/i.test(src) ? src : '';
};
function articleCoverSource(post) {
  if (post.top_img === false) return { source: '', explicit: false };
  const explicit = safeURL(post.top_img) || safeURL(post.cover);
  return { source: explicit || (post.cover !== false ? defaultCardCover() : ''), explicit: Boolean(explicit) };
}
hexo.extend.filter.register('before_generate', () => prepared.clear());
hexo.extend.generator.register('morii-images', async locals => {
  const settings = hexo.theme.config.images || {};
  if (settings.responsive === false && settings.cover_tone === false) return [];
  if (!sharp) { hexo.log.warn('[Morii] Optional sharp dependency is unavailable. Keeping original covers and explicit srcset.'); return []; }
  const list = value => Array.isArray(value) ? value : value?.toArray?.() || [];
  const heroSources = new Set(settings.cover_tone === false ? [] : list(locals.posts)
    .map(post => {
      const { source, explicit } = articleCoverSource(post);
      return explicit && validColor(post.cover_color) ? '' : source;
    })
    .filter(Boolean));
  const resources = [...list(locals.posts), ...list(locals.pages), ...Object.values(locals.data?.series || {})].filter(Boolean).flatMap(item => [item.cover, item.top_img]).filter(value => typeof value === 'string');
  const albums = hexo.extend.helper.get('morii_albums').call({}, locals.data?.album);
  const albumResources = albums.flatMap(album => [album.cover, ...album.photos.map(photo => photo.src)]).filter(Boolean);
  const sources = settings.responsive === false ? [...heroSources]
    : [...new Set([...resources, ...albumResources, defaultCardCover()].filter(Boolean))];
  const processed = new Map();
  let cursor = 0;
  const worker = async () => {
    while (cursor < sources.length) {
      const src = sources[cursor++], file = localFile(src, hexo, heroSources.has(src));
      if (!file) continue;
      try {
        const paletteOnly = settings.responsive === false || /\.svg$/i.test(file);
        if (!processed.has(file)) processed.set(file, prepare(file, paletteOnly ? { widths: [] } : settings, sharp, path.join(hexo.base_dir, '.cache/morii-images')));
        const result = await processed.get(file); if (result) prepared.set(src, result);
      } catch { hexo.log.warn(`[Morii] Cannot optimize cover: ${src}. Keeping the original.`); }
    }
  };
  await Promise.all([worker(), worker()]);
  if (settings.remote_cover_tone !== false) {
    const remote = [...heroSources].filter(src => /^https:\/\//i.test(src) && !prepared.has(src));
    const deadline = Date.now() + 45000;
    const directory = path.join(hexo.base_dir, '.cache/morii-images/tones');
    const sample = async () => {
      while (remote.length) {
        const src = remote.pop();
        const color = await remoteTone(src, sharp, directory, deadline);
        if (color) prepared.set(src, { color, variants: [] });
      }
    };
    await Promise.all(Array.from({ length: Math.min(remote.length, 4) }, sample));
  }
  const variants = new Map();
  for (const item of prepared.values()) for (const variant of item.variants) variants.set(variant.src.slice(1), { path: variant.src.slice(1), data: variant.data });
  return [...variants.values()];
});
hexo.extend.helper.register('morii_album_thumbnail', function (src, isPhoto) {
  const generated = prepared.get(src);
  const variants = generated?.variants || [];
  if (!variants.some(item => item.width < generated.width)) return { src: this.url_for(src) };
  const fallback = variants.find(item => item.width >= (isPhoto ? 480 : 800)) || variants.at(-1);
  return {
    src: this.url_for(fallback.src),
    srcset: variants.map(item => `${this.url_for(item.src)} ${item.width}w`).join(', '),
    sizes: isPhoto
      ? '(max-width: 580px) calc((100vw - 42px) / 2), calc((100vw - 80px) / 3)'
      : '(max-width: 580px) calc(100vw - 28px), calc((100vw - 70px) / 2)'
  };
});
function coverImage(src, owner = {}, role = 'card') {
  const generated = prepared.get(src);
  const field = src === owner.top_img && owner.top_img !== owner.cover ? 'top_img' : 'cover';
  const width = Number(owner[`${field}_width`]), height = Number(owner[`${field}_height`]);
  const explicit = Array.isArray(owner[`${field}_srcset`]) ? owner[`${field}_srcset`].filter(item => item && safeURL(item.src) && Number.isInteger(item.width) && item.width > 0) : [];
  const hasDimensions = Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width <= 100000 && height <= 100000;
  const variants = explicit.length ? explicit : generated?.variants || [];
  return {
    src: safeURL(src) ? this.url_for(src) : undefined,
    width: hasDimensions ? width : generated?.width || 1200,
    height: hasDimensions ? height : generated?.height || 675,
    srcset: variants.length ? variants.map(item => `${this.url_for(item.src).replace(/,/g, '%2C')} ${item.width}w`).join(', ') : undefined,
    sizes: variants.length ? role === 'hero' ? '100vw' : '(max-width: 760px) calc(100vw - 32px), (max-width: 1100px) calc((100vw - 64px) / 2), 560px' : undefined,
    color: /^#[\da-f]{6}$/i.test(owner.cover_color || '') ? owner.cover_color : generated?.color
  };
}
hexo.extend.helper.register('morii_cover', coverImage);
hexo.extend.helper.register('morii_article_cover', function (post) {
  const { source, explicit } = articleCoverSource(post);
  return source ? coverImage.call(this, source, explicit ? post : {}, 'hero') : null;
});
hexo.extend.helper.register('morii_hero_palette', cover => {
  const settings = hexo.theme.config;
  const sampled = settings.images?.cover_tone !== false && cover.color;
  const accent = validColor(settings.accent) ? settings.accent : '#5966ec';
  const darkAccent = validColor(settings.accent_dark) ? settings.accent_dark : accent;
  return palette(sampled || accent, sampled || darkAccent);
});
hexo.extend.helper.register('morii_card_cover', function (post) {
  if (post.cover === false) return null;
  if (safeURL(post.cover)) return coverImage.call(this, post.cover, post);
  const src = defaultCardCover();
  return src ? coverImage.call(this, src) : null;
});
hexo.extend.helper.register('morii_article_images', page => {
  const html = page.content || '';
  if (page.password) return html;
  const settings = hexo.theme.config.images || {};
  const lazy = typeof page.lazy_images === 'boolean' ? page.lazy_images : settings.lazy_article !== false;
  const captions = typeof page.image_captions === 'boolean' ? page.image_captions : settings.article_captions === true;
  const content = lazy ? lazyArticleImages(html) : html;
  return captions ? captionArticleImages(content) : content;
});
