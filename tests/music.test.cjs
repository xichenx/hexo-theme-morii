const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const script = name => fs.readFileSync(path.join(root, 'source/js', name), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const musicMarkup = music => {
  const locals = { morii_t: require('../source/js/i18n.js').create('zh-CN').t, morii_has_page: () => true, morii_music: () => music, theme: {}, config: { author: '作者' }, url_for: value => value };
  const pug = require('pug');
  return pug.renderFile(path.join(root, 'layout/includes/page/music-room.pug'), locals) + pug.renderFile(path.join(root, 'layout/includes/music-hub.pug'), locals);
};


test('music configuration supports local audio and rejects unsafe URLs', () => {
  const helpers = loadHelpers('music.js', { music: { embed_url: 'http://example.test/embed', tracks: [
    { title: '本地曲目', url: '/audio/local.mp3', cover: 'javascript:alert(1)' },
    { title: '危险', url: 'javascript:alert(1)' },
    { title: '凭据', url: 'https://user:password@example.test/audio' }
  ] } });
  const music = helpers.morii_music();
  assert.equal(music.tracks.length, 1);
  assert.equal(music.tracks[0].url, '/audio/local.mp3');
  assert.equal(music.tracks[0].cover, '');
  assert.equal(music.embed, '');
});

test('music queue switches tracks, filters searches and handles playback failure', async () => {
  const music = { title: '收藏', description: '旋律', playlist: '', embed: '', tracks: [
    { title: '第一首', artist: '甲', url: '/one.mp3', cover: '' },
    { title: '第二首', artist: '乙', url: '/two.mp3', cover: '' },
    { title: '第三首', artist: '乙', url: '/three.mp3', cover: '' }
  ] };
  const html = musicMarkup(music);
  const dom = browser(html);
  const { window } = dom;
  const document = window.document;
  const player = document.querySelector('#music-player');
  let paused = true;
  let rejected = false;
  Object.defineProperty(player, 'paused', { get: () => paused });
  player.pause = () => { paused = true; player.dispatchEvent(new window.Event('pause')); };
  player.play = async () => {
    if (rejected) throw new Error('unavailable');
    paused = false;
    player.dispatchEvent(new window.Event('play'));
    player.dispatchEvent(new window.Event('playing'));
  };
  window.eval(script('music.js'));
  assert.equal(paused, true);
  const rows = [...document.querySelectorAll('.music-track-row')];
  rows[0].click();
  await tick();
  assert.equal(paused, false);
  const queueChanges = new window.MutationObserver(() => {});
  queueChanges.observe(rows[0].parentElement, { subtree: true, attributes: true, childList: true });
  player.dispatchEvent(new window.Event('timeupdate'));
  assert.equal(queueChanges.takeRecords().length, 0);
  queueChanges.disconnect();
  rows[0].click();
  assert.equal(paused, true);
  document.querySelector('#music-next').click();
  await tick();
  assert.equal(document.querySelector('#music-current-title').textContent, '第二首');
  assert.equal(rows[0].hasAttribute('aria-current'), false);
  assert.equal(rows[1].getAttribute('aria-current'), 'true');
  assert.ok(player.src.endsWith('/two.mp3'));
  player.dispatchEvent(new window.Event('ended'));
  await tick();
  assert.equal(document.querySelector('#music-current-title').textContent, '第三首');
  assert.equal(document.querySelector('#music-next').disabled, true);
  const search = document.querySelector('#music-search');
  search.value = '乙';
  search.dispatchEvent(new window.Event('input'));
  assert.equal(rows.filter(row => !row.hidden).length, 2);
  search.value = '未找到';
  search.dispatchEvent(new window.Event('input'));
  assert.equal(document.querySelector('#music-search-empty').hidden, false);
  rejected = true;
  document.querySelector('#music-previous').click();
  await tick();
  assert.ok(document.querySelector('#music-play-status').textContent.includes('暂时无法播放'));
  assert.ok(document.querySelector('#music-source').href.endsWith('/two.mp3'));
  window.close();
});

test('audio timeout restores the play icon and retry reloads the current source', async t => {
  const { window } = browser(musicMarkup({ title: '音乐', playlist: 'https://example.test/playlist', tracks: [{ url: '/one.mp3' }] }));
  t.after(() => window.close());
  const document = window.document;
  const audio = document.getElementById('music-player');
  const button = document.getElementById('music-toggle');
  const recovery = document.querySelector('.music-audio-recovery');
  let timeout;
  let rejectAttempt;
  let reloads = 0;
  const setTimeout = window.setTimeout.bind(window);
  window.setTimeout = (callback, delay) => {
    if (delay === 12000) { timeout = callback; return 1; }
    return setTimeout(callback, delay);
  };
  audio.play = () => new Promise((resolve, reject) => { rejectAttempt = reject; });
  audio.pause = () => audio.dispatchEvent(new window.Event('pause'));
  audio.load = () => { reloads++; };
  window.eval(script('music.js'));
  button.click();
  assert.equal(button.getAttribute('aria-label'), '播放');
  timeout();
  assert.equal(recovery.hidden, false);
  assert.equal(recovery.querySelector('a').href, 'https://example.test/playlist');
  assert.match(document.getElementById('music-play-status').textContent, /超时/);
  audio.play = async () => audio.dispatchEvent(new window.Event('playing'));
  recovery.querySelector('button').click();
  rejectAttempt(new Error('stale request'));
  await tick();
  assert.equal(reloads, 1);
  assert.equal(recovery.hidden, true);
  assert.equal(button.getAttribute('aria-label'), '暂停');
  assert.equal(button.hasAttribute('data-playing'), true);
  assert.ok(button.querySelector('svg'));
});

test('music room uses the base gradient on phones and restores the cover backdrop on wider screens', () => {
  const dom = browser(musicMarkup({ title: '音乐', tracks: [{ url: '/one.mp3', cover: '/one.png' }] }));
  const { window } = dom;
  const media = { matches: true, addEventListener(type, callback) { this.change = callback; } };
  window.matchMedia = () => media;
  window.eval(script('music.js'));
  const background = window.document.querySelector('.music-atmosphere');
  assert.equal(background.hasAttribute('src'), false);
  assert.equal(background.hidden, true);
  assert.ok(window.document.querySelector('[data-music-cover]').src.endsWith('/one.png'));
  media.matches = false;
  media.change();
  assert.ok(background.src.endsWith('/one.png'));
  media.matches = true;
  media.change();
  assert.equal(background.hasAttribute('src'), false);
  dom.window.close();
});

test('remote music retries failure, normalizes Meting fields and rejects unsafe tracks', async () => {
  const music = loadHelpers('music.js', { music: { meting: { enable: true, server: 'tencent', type: 'playlist', id: '123&456' } } }).morii_music();
  const html = musicMarkup(music);
  const dom = browser(html);
  const { window } = dom;
  const document = window.document;
  let fail = true;
  let endpoint;
  window.fetch = async url => {
    endpoint = url;
    if (fail) throw new Error('offline');
    return { ok: true, json: async () => [
      { title: '<安全标题>', author: '艺术家', url: 'https://audio.example.test/one.mp3', pic: 'https://cover.example.test/one.jpg' },
      { name: '旧版字段', artist: '乙', url: '/two.mp3', cover: 'javascript:bad' },
      { name: '危险', url: 'javascript:bad' },
      { name: '凭据', url: 'https://secret:password@example.test/audio.mp3' }
    ] };
  };
  window.eval(script('music.js'));
  await tick();
  assert.equal(document.querySelector('#music-retry').hidden, false);
  assert.ok(document.querySelector('#music-fetch-status').textContent.includes('获取失败'));
  fail = false;
  document.querySelector('#music-retry').click();
  await tick();
  assert.ok(endpoint.includes('id=123%26456'));
  assert.equal(document.querySelectorAll('.music-track-row').length, 2);
  assert.equal(document.querySelector('.music-track-copy strong').textContent, '<安全标题>');
  assert.equal(document.querySelector('.music-track-copy strong').children.length, 0);
  assert.equal(document.querySelector('[data-music-cover]').hidden, false);
  assert.equal(window.MoriiMusic.state.tracks[1].cover, '');
  assert.equal(document.querySelector('#music-player').paused, true);
  assert.equal(document.querySelector('#music-retry').hidden, true);
  assert.ok(document.querySelector('#music-fetch-status').textContent.includes('2 首'));
  const cacheKey = 'morii-music:tencent:playlist:123&456';
  const cached = window.sessionStorage.getItem(cacheKey);
  assert.equal(JSON.parse(cached).tracks.length, 2);
  window.close();
  const repeat = browser(html);
  repeat.window.sessionStorage.setItem(cacheKey, cached);
  let repeatedFetches = 0;
  repeat.window.fetch = () => { repeatedFetches++; throw Error('cache should avoid the request'); };
  repeat.window.eval(script('music.js'));
  assert.equal(repeat.window.document.querySelectorAll('.music-track-row').length, 2);
  assert.equal(repeatedFetches, 0);
  repeat.window.close();
});

test('QQ guest playback replaces only the audio and keeps restricted tracks in the original queue', async t => {
  const ids = ['002RZMrT40UkuM', '0013eJIe0weuDd'];
  const remote = { server: 'tencent', type: 'playlist', id: '123', api: 'https://music.example.test/list', qqAudio: true };
  const { window } = browser(musicMarkup({ title: '音乐', remote }));
  t.after(() => window.close());
  const { document } = window;
  window.fetch = async () => ({ ok: true, json: async () => ids.map(id => ({
    name: id, url: `https://music.example.test/?server=tencent&type=url&id=${id}`,
    pic: 'https://music.example.test/cover.jpg', lyrics: '[00:01.00]保留歌词'
  })) });
  const append = document.head.append.bind(document.head);
  document.head.append = element => {
    append(element);
    const url = new URL(element.src);
    assert.equal(url.hostname, 'u.y.qq.com');
    assert.deepEqual(JSON.parse(url.searchParams.get('data')).req_0.param.songmid, ids);
    window.queueMicrotask(() => window[url.searchParams.get('callback')]({
      req_0: { data: { sip: ['http://aqqmusic.tc.qq.com/'], midurlinfo: [
        { songmid: ids[0], purl: 'track.m4a' }, { songmid: ids[1], purl: '' }
      ] } }
    }));
  };
  const audio = document.querySelector('audio');
  audio.play = async () => audio.dispatchEvent(new window.Event('playing'));
  audio.pause = () => audio.dispatchEvent(new window.Event('pause'));
  window.eval(script('music.js'));
  const api = window.MoriiMusic;
  await api.ensure();
  await api.play(0);
  assert.equal(audio.src, 'https://aqqmusic.tc.qq.com/track.m4a');
  assert.equal(document.querySelector('[data-music-cover]').src, 'https://music.example.test/cover.jpg');
  assert.equal(api.state.lyrics[0].text, '保留歌词');
  assert.match(document.querySelector('[data-music-source]').href, /i2\.y\.qq\.com/);
  await api.play(1);
  assert.equal(api.state.tracks.length, 2);
  assert.equal(api.state.playing, false);
  assert.match(api.state.status, /未开放/);
});

test('configured audio stays playable when an online playlist also loads', async t => {
  const music = {
    title: '音乐',
    tracks: [{ title: '本地音频', url: '/local.mp3' }],
    remote: { server: 'tencent', type: 'playlist', id: '123', api: 'https://music.example.test/list' }
  };
  const { window } = browser(musicMarkup(music));
  t.after(() => window.close());
  window.fetch = async () => ({ ok: true, json: async () => [
    { title: '重复音频', url: '/local.mp3' },
    { title: '在线音频', url: '/remote.mp3' }
  ] });
  window.eval(script('music.js'));
  await window.MoriiMusic.ensure();
  assert.deepEqual(Array.from(window.MoriiMusic.state.tracks, track => track.title), ['本地音频', '在线音频']);
  assert.match(window.MoriiMusic.player.src, /\/local\.mp3$/);
});

test('unplayed music does not take over normal page navigation', () => {
  const dom = browser(musicMarkup({ title: '音乐', tracks: [{ title: '第一首', url: '/one.mp3' }] }) + '<a href="/archives/"><span>文章</span></a>');
  const { window } = dom;
  const audio = window.document.querySelector('#music-player');
  audio.play = async () => {};
  window.eval(script('music.js'));
  const link = window.document.querySelector('a[href="/archives/"] span');
  const click = () => {
    let intercepted;
    const inspect = event => { intercepted = event.defaultPrevented; event.preventDefault(); };
    window.document.addEventListener('click', inspect);
    link.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    window.document.removeEventListener('click', inspect);
    return intercepted;
  };
  assert.equal(click(), false);
  dom.window.close();
});

test('music lyrics reject stale responses, follow time and support seeking', async () => {
  const music = { volume: .5, title: '歌词测试', description: '', tracks: [
    { title: '第一首', artist: '甲', url: '/one.mp3', lrc: '/one.lrc' },
    { title: '第二首', artist: '乙', url: '/two.mp3', lrc: '/two.lrc' }
  ] };
  const dom = browser(musicMarkup(music));
  const { window } = dom;
  const document = window.document;
  let oldResponse;
  window.fetch = async url => ({ ok: true, text: () => url.endsWith('one.lrc') ? new Promise(resolve => { oldResponse = resolve; }) : Promise.resolve('[offset:100]\n[00:01.00][00:03.50]第二首歌词\n[00:06.000]下一行') });
  const audio = document.querySelector('#music-player');
  audio.play = async () => { audio.dispatchEvent(new window.Event('playing')); };
  Object.defineProperty(audio, 'duration', { get: () => 10 });
  window.eval(script('music.js'));
  await tick();
  document.querySelector('#music-next').click();
  await tick();
  oldResponse('[00:00.00]过期歌词');
  await tick();
  assert.equal(window.MoriiMusic.state.lyrics.length, 3);
  assert.equal(window.MoriiMusic.state.lyrics[0].time, 1.1);
  assert.equal(document.querySelector('.music-lyric-line').textContent, '第二首歌词');
  audio.currentTime = 3.8;
  audio.dispatchEvent(new window.Event('timeupdate'));
  assert.equal(document.querySelector('[data-lyric-index="1"]').getAttribute('aria-current'), 'true');
  document.querySelector('[data-lyric-index="2"]').click();
  assert.equal(audio.currentTime, 6.1);
  assert.equal(document.querySelector('[data-lyric-index="2"]').getAttribute('aria-current'), 'true');
  document.querySelector('#music-mode').click();
  assert.equal(window.MoriiMusic.state.mode, 1);
  document.querySelector('.music-volume').value = '.3';
  document.querySelector('.music-volume').dispatchEvent(new window.Event('input'));
  assert.equal(audio.volume, .3);
  window.close();
});

test('music preferences tolerate invalid fields and unavailable browser storage', t => {
  const markup = musicMarkup({ title: '音乐', volume: .45, tracks: [] });
  const key = 'morii-music-preferences:/music/';
  for (const [stored, volume, mode] of [ ['{', .45, 0], ['{"volume":1.5,"mode":3}', .45, 3], ['{"volume":0,"mode":1.5}', 0, 0] ]) {
    const { window } = browser(markup);
    t.after(() => window.close());
    window.localStorage.setItem(key, stored);
    window.eval(script('music.js'));
    assert.equal(window.MoriiMusic.player.volume, volume);
    assert.equal(window.MoriiMusic.state.mode, mode);
  }

  const { window } = browser(markup);
  t.after(() => window.close());
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } });
  window.eval(script('music.js'));
  const { MoriiMusic } = window;
  assert.equal(MoriiMusic.player.volume, .45);
  MoriiMusic.volume(.3);
  MoriiMusic.mode();
  assert.equal(MoriiMusic.player.volume, .3);
  assert.equal(MoriiMusic.state.mode, 1);
});

test('floating music capsule expands lyrics, keeps playback when collapsed and follows pause state', async () => {
  const dom = browser(musicMarkup({ title: '音乐', tracks: [{ title: '测试曲目', artist: '甲', url: '/one.mp3', lyrics: '[00:01.00]开场歌词' }] }));
  const { window } = dom;
  const document = window.document;
  const audio = document.querySelector('#music-player');
  let paused = true;
  Object.defineProperty(audio, 'paused', { get: () => paused });
  Object.defineProperty(audio, 'duration', { get: () => 120 });
  audio.play = async () => { paused = false; audio.dispatchEvent(new window.Event('playing')); };
  audio.pause = () => { paused = true; audio.dispatchEvent(new window.Event('pause')); };
  window.eval(script('music.js'));
  await tick();
  const float = document.querySelector('.music-float');
  const ball = document.querySelector('.music-ball');
  const title = document.querySelector('.music-float-track');
  ball.click();
  await tick();
  assert.equal(paused, false);
  assert.equal(float.classList.contains('is-expanded'), true);
  assert.equal(ball.getAttribute('aria-label'), '暂停音乐');
  title.click();
  assert.equal(float.classList.contains('is-expanded'), false);
  assert.equal(paused, false);
  assert.equal(document.querySelector('#music-capsule-lyrics').getAttribute('aria-hidden'), 'true');
  title.click();
  title.focus();
  title.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(title.getAttribute('aria-expanded'), 'false');
  audio.currentTime = 60;
  audio.dispatchEvent(new window.Event('timeupdate'));
  assert.equal(document.querySelector('.music-capsule-progress').style.transform, 'scaleX(0.5)');
  assert.equal(document.querySelector('[data-music-mini-lyric]').textContent, '开场歌词');
  ball.click();
  assert.equal(paused, true);
  assert.equal(float.classList.contains('is-playing'), false);
  assert.equal(title.getAttribute('aria-expanded'), 'false');
  assert.equal(ball.getAttribute('aria-label'), '播放音乐');
  window.close();
});

function browser(html) {
  const dom = new JSDOM(html, { url: 'https://blog.example.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  return dom;
}
function loadHelpers(file, theme = {}, config = {}) {
  const helpers = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'scripts', file), 'utf8'), {
    hexo: { theme: { config: theme }, config, extend: { helper: { register(name, fn) { helpers[name] = fn; } } } }, require
  });
  return helpers;
}


test('activated music keeps audio, restores original scroll on back and offers retry after timeout', async () => {
  const dom = browser('<meta name="theme-color" content="#f6f8fc">' + musicMarkup({ title: '音乐', tracks: [{ title: '第一首', url: '/one.mp3' }] }) + '<main id="main"></main><a id="next-page" href="/archives/">文章</a>');
  const w = dom.window; const d = w.document;
  let scrollY = 350;
  Object.defineProperty(w, 'scrollY', { get: () => scrollY });
  w.scrollTo = (x, y) => { scrollY = y; };
  w.requestAnimationFrame = callback => { callback(); return 1; };
  const timers = [];
  const setTimeout = w.setTimeout.bind(w);
  w.setTimeout = (callback, delay) => { if (delay === 12000) { timers.push(callback); return 999; } return setTimeout(callback, delay); };
  w.setInterval = () => 1; w.clearInterval = () => {};
  const create = d.createElement.bind(d);
  const child = new JSDOM('<meta name="theme-color" content="#252a40"><main id="main"></main>', { url: 'https://blog.example.test/archives/' });
  Object.defineProperty(child.window.document, 'readyState', { get: () => 'complete' });
  const frameWindow = { close() {}, location: { href: 'about:blank', replace(url) { this.href = url; } }, requestAnimationFrame: callback => callback(), scrollTo() {}, scrollX: 0, scrollY: 0 };
  let currentDocument = null;
  d.createElement = tag => {
    const element = create(tag);
    if (tag === 'iframe') {
      Object.defineProperty(element, 'contentWindow', { get: () => frameWindow });
      Object.defineProperty(element, 'contentDocument', { get: () => currentDocument });
    }
    return element;
  };
  const audio = d.getElementById('music-player'); audio.play = async () => { audio.dispatchEvent(new w.Event('playing')); };
  w.eval(script('music.js')); await w.MoriiMusic.play(0);
  d.getElementById('next-page').dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(w.location.pathname, '/archives/'); assert.equal(d.querySelectorAll('#music-player').length, 1);
  const frame = d.getElementById('morii-site-frame'); currentDocument = child.window.document; frame.dispatchEvent(new w.Event('load'));
  assert.equal(frame.hidden, false); assert.equal(w.MoriiMusic.player, audio);
  const chrome = d.querySelector('meta[name="theme-color"]');
  const frameChrome = child.window.document.querySelector('meta[name="theme-color"]');
  assert.equal(chrome.content, '#252a40');
  assert.equal(d.documentElement.style.getPropertyValue('--frame-chrome'), '#252a40');
  frameChrome.content = '#111827';
  await Promise.resolve();
  assert.equal(chrome.content, '#111827');
  assert.equal(d.documentElement.style.getPropertyValue('--frame-chrome'), '#111827');
  w.history.replaceState({ moriiMusicKey: 'origin' }, '', '/'); w.dispatchEvent(new w.PopStateEvent('popstate', { state: { moriiMusicKey: 'origin' } }));
  assert.equal(frame.hidden, true); assert.equal(scrollY, 350);
  assert.equal(d.documentElement.style.getPropertyValue('--frame-chrome'), '');
  d.getElementById('next-page').dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  timers.at(-1)();
  assert.equal(d.querySelector('.music-navigation-notice').hidden, false); assert.equal(w.MoriiMusic.player, audio);
  assert.equal(d.querySelector('.music-navigation-notice a').pathname, '/archives/');
  child.window.close(); dom.window.close();
});

test('quick playback loads once, skips only restricted QQ tracks and stops after four attempts', async t => {
  const remote = { server: 'tencent', type: 'playlist', id: '123', api: 'https://music.example.test/list', qqAudio: true };
  const { window } = browser(musicMarkup({ title: '音乐', remote }));
  t.after(() => window.close());
  const { document } = window;
  document.querySelector('[data-music-view]').remove();
  const ids = Array.from({ length: 6 }, (_, i) => String(i).padStart(14, '0'));
  let requests = 0;
  window.fetch = async () => {
    requests++;
    return { ok: true, json: async () => ids.map(id => ({
      name: id, url: 'https://music.example.test/?server=tencent&type=url&id=' + id
    })) };
  };
  document.head.append = element => {
    const params = new URL(element.src).searchParams;
    const batch = JSON.parse(params.get('data')).req_0.param.songmid;
    const midurlinfo = batch.map(songmid => songmid === ids[4]
      ? { songmid, result: 0, purl: 'available.m4a' }
      : { songmid, result: 104003, purl: '' });
    window.queueMicrotask(() => window[params.get('callback')]({
      req_0: { data: { sip: ['https://aqqmusic.tc.qq.com/'], midurlinfo } }
    }));
  };
  const audio = document.querySelector('audio');
  let plays = 0;
  audio.play = async () => { plays++; audio.dispatchEvent(new window.Event('playing')); };
  window.eval(script('music.js'));
  const api = window.MoriiMusic;
  assert.equal(requests, 0);
  await api.toggle({ skipRestricted: true });
  assert.equal(api.state.current, 3);
  assert.equal(api.state.audioFailed, true);
  assert.equal(api.state.audioPending, false);
  assert.equal(plays, 0);
  await api.toggle({ skipRestricted: true });
  assert.equal(api.state.current, 4);
  assert.equal(requests, 1);
  assert.equal(plays, 1);
  assert.equal(api.state.playing, true);
  assert.equal(api.state.tracks.length, 6);
  audio.play = async () => { throw new window.DOMException('blocked', 'NotAllowedError'); };
  await api.toggle({ skipRestricted: true });
  assert.equal(api.state.current, 4);
  assert.match(api.state.status, /浏览器/);
  assert.equal(api.state.audioPending, false);
});

test('lock screen follows actual playback and releases artwork for other media', async () => {
  const dom = browser(musicMarkup({ title: '音乐', tracks: [
    { title: 'A', artist: '甲', url: '/one.mp3', cover: '/one.jpg' },
    { title: 'B', artist: '乙', url: '/two.mp3', cover: '' }
  ] }));
  const { window } = dom;
  const handlers = {};
  const session = { metadata: null, setActionHandler(action, callback) { handlers[action] = callback; } };
  Object.defineProperty(window.navigator, 'mediaSession', { value: session });
  window.MediaMetadata = class { constructor(data) { Object.assign(this, data); } };
  const player = window.document.querySelector('#music-player');
  player.play = async () => player.dispatchEvent(new window.Event('playing'));
  window.eval(script('music.js'));
  assert.equal(session.metadata, null);
  await window.MoriiMusic.play(0);
  assert.equal(session.metadata.title, 'A');
  assert.equal(session.metadata.artist, '甲');
  assert.equal(session.metadata.artwork[0].src, 'https://blog.example.test/one.jpg');
  player.dispatchEvent(new window.Event('pause'));
  assert.equal(session.metadata.title, 'A');
  await handlers.nexttrack();
  assert.equal(session.metadata.title, 'B');
  assert.equal(session.metadata.artwork.length, 0);
  await handlers.previoustrack();
  assert.equal(session.metadata.title, 'A');
  const reader = window.document.createElement('audio');
  window.document.body.append(reader);
  reader.dispatchEvent(new window.Event('playing'));
  assert.equal(session.metadata, null);
  assert.equal(handlers.nexttrack, null);
  await window.MoriiMusic.play(0);
  player.dispatchEvent(new window.Event('error'));
  assert.equal(session.metadata, null);
  dom.window.close();
});
