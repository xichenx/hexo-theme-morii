'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { localFile, prepare, safeURL, lazyArticleImages, captionArticleImages } = require('../scripts/lib/images.cjs');
let sharp; try { sharp = require('sharp'); } catch {}

test('local image lookup stays in the configured sources and never downloads remote resources', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'morii-images-'));
  try {
    const source = path.join(root, 'source'); fs.mkdirSync(source); fs.writeFileSync(path.join(source, 'cover.jpg'), 'image');
    const site = { source_dir: source, theme_dir: root, config: { root: '/blog/', url: 'https://example.test/blog/' } };
    assert.equal(localFile('/blog/cover.jpg', site), fs.realpathSync(path.join(source, 'cover.jpg')));
    assert.equal(localFile('https://example.test/blog/cover.jpg', site), fs.realpathSync(path.join(source, 'cover.jpg')));
    assert.equal(localFile('https://outside.test/cover.jpg', site), null); assert.equal(localFile('/%2e%2e/private.jpg', site), null);
    fs.symlinkSync(path.join(root, 'outside.jpg'), path.join(source, 'escape.jpg')); fs.writeFileSync(path.join(root, 'outside.jpg'), 'outside');
    assert.equal(localFile('/escape.jpg', site), null); assert.equal(safeURL('javascript:alert(1)'), ''); assert.equal(safeURL('//outside.test/x'), '');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('responsive covers are real WebP files, preserve aspect ratios, reuse cache and avoid upscaling', { skip: !sharp }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'morii-variants-'));
  try {
    const file = path.join(root, 'cover.png');
    await sharp({ create: { width: 960, height: 540, channels: 3, background: '#347a60' } }).png().toFile(file);
    const output = await prepare(file, { widths: [480, 800, 1200], quality: 78 }, sharp, path.join(root, 'cache'));
    assert.equal(output.width, 960); assert.equal(output.height, 540); assert.match(output.color, /^#[a-f0-9]{6}$/i);
    assert.deepEqual(output.variants.map(item => item.width), [480, 800, 960]);
    const first = path.join(root, 'cache', path.basename(output.variants[0].src)); const stamp = fs.statSync(first).mtimeMs;
    const meta = await sharp(first).metadata(); assert.equal(meta.format, 'webp'); assert.equal(meta.width, 480); assert.equal(meta.height, 270);
    await prepare(file, { widths: [480, 800, 1200], quality: 78 }, sharp, path.join(root, 'cache')); assert.equal(fs.statSync(first).mtimeMs, stamp);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('explicit remote candidates and reserved dimensions work without the optional image library', () => {
  const vm = require('node:vm');
  const helpers = {};
  const config = { images: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../scripts/images.js'), 'utf8'), { require: name => { if (name === 'sharp') throw Error('optional'); return require(name); }, hexo: { theme: { config }, extend: { filter: { register() {} }, generator: { register() {} }, helper: { register(name, fn) { helpers[name] = fn; } } } } });
  const cover = helpers.morii_cover;
  const context = { url_for: src => src.startsWith('/') ? '/blog' + src : src };
  const result = cover.call(context, 'https://cdn.test/cover.webp', { cover_width: 1600, cover_height: 900, cover_srcset: [{ src: 'https://cdn.test/480.webp', width: 480 }, { src: '/covers/800.webp', width: 800 }, { src: 'javascript:bad', width: 900 }] });
  assert.equal(result.width, 1600); assert.equal(result.height, 900); assert.match(result.srcset, /\/blog\/covers\/800.webp 800w/); assert.ok(!result.srcset.includes('javascript'));
  assert.equal(cover.call(context, 'javascript:bad').src, undefined);

  const content = '<img src="first.jpg"><img src="second.jpg">';
  const article = helpers.morii_article_images;
  assert.equal(article({ content }), lazyArticleImages(content));
  assert.equal(article({ content, password: true }), content);
  assert.equal(article({ content, lazy_images: false }), content);
  config.images.lazy_article = false;
  assert.equal(article({ content }), content);
  assert.equal(article({ content, lazy_images: true }), lazyArticleImages(content));
  const captioned = '<img src="diagram.png" alt="Diagram">';
  assert.equal(article({ content: captioned }), captioned);
  assert.equal(article({ content: captioned, image_captions: true }), captionArticleImages(captioned));
  config.images.article_captions = true;
  assert.equal(article({ content: captioned }), captionArticleImages(captioned));
  assert.equal(article({ content: captioned, image_captions: false }), captioned);
  assert.equal(article({ content: captioned, password: true }), captioned);
});

test('captions use escaped title or alt and preserve responsive, linked and inline image markup', () => {
  const linked = '<p id="diagram"><a href="/full.jpg"><picture><source srcset="/retina.jpg 2x"><img src="/preview.jpg" alt="Alt" title=" &lt;test&gt; &amp; preview "></picture></a></p>';
  const raw = '<IMG src="/second.jpg" alt=" Second " />';
  const unchanged = '<p>In text <img src="a.jpg" alt="Inline"></p><img src="icon.svg" class="content-inline-image" alt="Icon">' +
    '<p><img src="a.jpg" alt="A"><img src="b.jpg" alt="B"></p><img src="decorative.png" alt="">' +
    '<figure><img src="diagram.png" alt="Has caption"><figcaption>Original</figcaption></figure>' +
    '<template><img src="hidden.jpg" alt="Template"></template><img hidden src="hidden.jpg" alt="Hidden">';
  const output = captionArticleImages(linked + raw + unchanged);
  assert.equal(output, '<figure class="article-figure">' + linked + '<figcaption>&lt;test&gt; &amp; preview</figcaption></figure>' +
    '<figure class="article-figure">' + raw + '<figcaption>Second</figcaption></figure>' + unchanged);
  assert.equal(captionArticleImages(output), output);
});

test('native lazy loading preserves the first image, explicit attributes and self-closing responsive markup', () => {
  const inert = '<!-- <img src="comment.png"> --><template><img src="template.png"></template><noscript><img src="fallback.png"></noscript><textarea><img src="text.png"></textarea>';
  const initial = '<img src="data:image/png;base64,AA"><img src="first.jpg"><img src="high.jpg" fetchpriority="high"><img src="eager.jpg" LOADING="eager">';
  const responsive = '<picture><source srcset="large.webp 1200w"><IMG src="small.jpg" alt="A > B" srcset="small.jpg 400w, medium.jpg 800w" /></picture>';
  const html = inert + initial + responsive + '<img srcset="other.webp 800w"><img data-src="plugin.jpg">';
  const output = lazyArticleImages(html);
  assert.equal(output, inert + initial + responsive.replace('<IMG ', '<IMG loading="lazy" ') + '<img loading="lazy" srcset="other.webp 800w"><img data-src="plugin.jpg">');
  assert.equal(lazyArticleImages(output), output);
});

test('cover tones distinguish pastels from dark artwork and keep remote requests public', async () => {
  const { palette, publicIP, download } = require('../scripts/lib/cover-tone.cjs');
  assert.equal(palette('#f7ebd4', '#f7ebd4').light, '#f7ebd4');
  assert.equal(palette('#f7ebd4', '#f7ebd4').useInk, true);
  assert.equal(palette('#172737', '#172737').useInk, false);
  for (const ip of ['127.0.0.1', '169.254.169.254', '10.0.0.7', '192.168.1.1', '::1']) assert.equal(publicIP(ip), false);
  assert.equal(publicIP('104.21.68.215'), true);
  for (const url of ['http://example.com/', 'https://127.1/', 'https://[::1]/', 'https://example.com:8080/']) {
    await assert.rejects(download(new URL(url)), /Unsupported/);
  }
});

test('remote tones cache only color, skip hits and keep a stale tone on failure', { skip: !sharp }, async () => {
  const { remoteTone } = require('../scripts/lib/cover-tone.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'morii-tones-'));
  try {
    const src = 'https://cdn.example.com/foo?signature=private';
    const bytes = await sharp({ create: { width: 160, height: 90, channels: 3, background: '#59ccaf' } }).png().toBuffer();
    let requests = 0;
    const read = () => remoteTone(src, sharp, dir, Date.now()+2000, async () => {
      if (++requests > 1) throw Error('offline');
      return bytes;
    });
    assert.equal(await read(), '#59ccaf');
    assert.equal(await read(), '#59ccaf');
    assert.equal(requests, 1);
    const file = path.join(dir, fs.readdirSync(dir)[0]);
    const cached = JSON.parse(fs.readFileSync(file));
    assert.deepEqual(Object.keys(cached), ['color','expires']);
    fs.writeFileSync(file, JSON.stringify({ ...cached, expires: 0 }));
    assert.equal(await read(), '#59ccaf');
    assert.equal(requests, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
