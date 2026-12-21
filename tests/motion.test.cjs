'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const source = fs.readFileSync(path.join(__dirname, '../source/js/motion.js'), 'utf8');
function fixture({ reduced = false, support = true, enabled = true, desktop = true, content = null } = {}) {
  const dom = new JSDOM(`<html data-motion="${enabled ? 'on' : 'off'}"><body><main id="main"><section class="hero__main"><div class="eyebrow">MORII</div><h1>首页</h1><p>介绍</p><div class="hero__actions"><a href="#">开始阅读</a></div></section><article class="post-card"><a href="#">阅读</a></article></main></body></html>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  if (content) window.document.querySelector('main').innerHTML = content;
  const observers = []; const mutations = []; const animations = [];
  const preference = { matches: reduced, addEventListener(type, listener) { this.changed = listener; } };
  window.matchMedia = query => query.includes('pointer: fine') ? { matches: desktop, addEventListener() {} } : preference;
  window.Element.prototype.getClientRects = function () { return this.hidden ? [] : [{}]; };
  if (support) {
    window.IntersectionObserver = class {
      constructor(callback) { this.callback = callback; this.elements = new Set(); observers.push(this); }
      observe(element) { this.elements.add(element); }
      unobserve(element) { this.elements.delete(element); }
      disconnect() { this.elements.clear(); }
      enter(elements) { this.callback(elements.map(target => ({ target, isIntersecting: true }))); }
    };
    window.MutationObserver = class {
      constructor(callback) { this.callback = callback; mutations.push(this); }
      observe() {} disconnect() {}
    };
    window.Element.prototype.animate = function (frames, options) {
      const animation = { element: this, frames, options, cancelled: false, pause() { this.paused = true; }, play() { this.paused = false; }, finished: new Promise(() => {}), cancel() { this.cancelled = true; } };
      animations.push(animation); return animation;
    };
  }
  window.eval(source);
  return { dom, window, observers, mutations, animations, preference };
}

test('cards reveal once, newly inserted cards join, and keyboard focus cancels the reveal', () => {
  const f = fixture(); const { document } = f.window;
  const card = document.querySelector('.post-card');
  f.observers[0].enter([card]);
  assert.equal(f.animations.length, 1);
  assert.equal(f.observers[0].elements.has(card), false);
  f.observers[0].enter([card]);
  assert.equal(f.animations.length, 1);
  card.querySelector('a').focus();
  assert.equal(f.animations[0].cancelled, true);
  const added = document.createElement('article'); added.className = 'friend-card';
  document.querySelector('main').append(added);
  f.mutations[0].callback([{ addedNodes: [added] }]);
  assert.equal(f.observers[0].elements.has(added), true);
  f.observers[0].enter([added]);
  assert.equal(f.animations.length, 2);
  f.window.dispatchEvent(new f.window.Event('pagehide'));
  assert.equal(f.animations[1].cancelled, true);
  f.dom.window.close();
});

test('reduced motion, hidden pages and print cancel effects without hiding content', () => {
  const f = fixture(); const { document } = f.window;
  const hero = document.querySelector('.hero__main');
  f.observers[0].enter([hero]); f.observers[1].enter([hero]);
  assert.equal(hero.style.getPropertyValue('--morii-ambient-state'), 'running');
  f.preference.matches = true; f.preference.changed();
  assert.equal(f.animations[0].cancelled, true);
  f.observers[0].enter([document.querySelector('.post-card')]);
  f.mutations[0].callback([{ addedNodes: [document.createElement('article')] }]);
  assert.equal(f.animations.length, 4);
  assert.equal(hero.style.getPropertyValue('--morii-ambient-state'), 'paused');
  f.preference.matches = false; f.preference.changed();
  const latest = f.observers.at(-2);
  const card = document.querySelector('.post-card'); latest.enter([card]);
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new f.window.Event('visibilitychange'));
  assert.equal(document.documentElement.hasAttribute('data-motion-paused'), true);
  assert.equal(f.animations.at(-1).cancelled, true);
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new f.window.Event('visibilitychange'));
  f.window.dispatchEvent(new f.window.Event('beforeprint'));
  assert.equal(latest.elements.size, 0);
  assert.equal(card.style.opacity, '');
  assert.equal(card.hidden, false);
  f.dom.window.close();
});

test('desktop hero text enters in layers without fading the title or the large background', () => {
  const f = fixture(); const hero = f.window.document.querySelector('.hero__main');
  f.observers[0].enter([hero]);
  assert.deepEqual(f.animations.map(a => a.options.delay), [0, 45, 90, 135]);
  assert.ok(f.animations.every(a => a.element !== hero && a.frames.every(frame => frame.opacity === undefined)));
  hero.querySelector('a').focus();
  assert.equal(f.animations.at(-1).cancelled, true);
  f.preference.matches = true; f.preference.changed();
  assert.ok(f.animations.every(a => a.cancelled));
  f.dom.window.close();
});

test('compact homepages display readable content without starting entrance observers', () => {
  const f = fixture({ desktop: false });
  assert.equal(f.observers.length, 0);
  assert.equal(f.animations.length, 0);
  assert.equal(f.window.document.querySelector('h1').textContent, '首页');
  f.dom.window.close();
});

test('nested cards avoid duplicate movement and focused cards never fade', () => {
  const f = fixture(); const doc = f.window.document;
  const card = doc.querySelector('.post-card');
  const nested = doc.createElement('div'); nested.className = 'related-card'; card.append(nested);
  f.mutations[0].callback([{ addedNodes: [nested] }]);
  assert.equal(f.observers[0].elements.has(nested), false);
  card.querySelector('a').focus(); f.observers[0].enter([card]);
  assert.equal(f.animations.length, 0);
  f.dom.window.close();
});

test('hero atmosphere pauses outside the viewport and after page exit', () => {
  const f = fixture();
  const hero = f.window.document.querySelector('.hero__main');
  const ambient = f.observers[1];
  assert.ok(ambient.elements.has(hero));
  ambient.enter([hero]);
  assert.equal(hero.style.getPropertyValue('--morii-ambient-state'), 'running');
  ambient.callback([{ target: hero, isIntersecting: false }]);
  assert.equal(hero.style.getPropertyValue('--morii-ambient-state'), 'paused');
  ambient.enter([hero]);
  f.window.dispatchEvent(new f.window.Event('pagehide'));
  assert.equal(hero.style.getPropertyValue('--morii-ambient-state'), 'paused');
  assert.equal(ambient.elements.size, 0);
  f.dom.window.close();
});

test('disabled motion, unsupported browsers and initial reduced motion keep all content visible', () => {
  for (const options of [{ enabled: false }, { support: false }, { reduced: true }]) {
    const f = fixture(options);
    assert.equal(f.observers.length, 0);
    assert.equal(f.animations.length, 0);
    assert.equal(f.window.document.querySelector('.post-card').hidden, false);
    assert.equal(f.window.document.querySelector('.post-card').style.opacity, '');
    f.dom.window.close();
  }
});

test('about words glide to a repeated first row and pause outside the viewport', () => {
  const f = fixture({ content: '<section class="about-card about-pursuit"><div class="about-words"><div><strong>A</strong><strong>B</strong><strong aria-hidden="true">A</strong></div></div></section>' });
  const card = f.window.document.querySelector('.about-pursuit');
  const [rotation] = f.animations;
  assert.equal(rotation.paused, true);
  assert.equal(rotation.frames.at(-1).transform, 'translateY(-200%)');
  assert.equal(rotation.frames[1].transform, rotation.frames[0].transform);
  assert.ok(rotation.frames[1].offset < rotation.frames[2].offset);
  assert.ok(f.observers[1].elements.has(card));
  f.observers[1].enter([card]);
  assert.equal(rotation.paused, false);
  f.observers[1].callback([{ target: card, isIntersecting: false }]);
  assert.equal(rotation.paused, true);
  f.preference.matches = true;
  f.preference.changed();
  assert.equal(rotation.cancelled, true);
  f.dom.window.close();
});

test('about portrait staggers labels without starting a loop for one word', () => {
  const f = fixture({ content: '<div class="about-portrait"><div class="about-avatar"></div><div class="about-badges"><span>A</span><span>B</span></div></div><div class="about-words"><div><strong>A</strong></div></div>' });
  assert.equal(f.animations.length, 0);
  f.observers[0].enter([f.window.document.querySelector('.about-portrait')]);
  assert.deepEqual(f.animations.map(a => a.options.delay), [0, 60, 115]);
  f.dom.window.close();
});
