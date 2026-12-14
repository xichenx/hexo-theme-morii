'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready } = require('./helpers.cjs');
installHooks(test);

test('modal backdrops keep long articles stationary', async ({ page, browserName, hasTouch }) => {
  await ready(page, 'posts/layout-stress/');
  const root = page.locator('html');
  const initial = await root.evaluate(el => getComputedStyle(el).overflowY);
  const cdp = hasTouch && browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  for (const name of ['navigation-dialog', 'search-dialog', 'reading-toc-dialog', 'article-share-dialog',
    'lightbox', 'social-dialog', 'code-dialog', 'diagram-viewer']) {
    await page.evaluate(name => {
      scrollTo({ top: 600, behavior: 'instant' });
      if (name === 'navigation-dialog') return document.querySelector('#navigation-open').click();
      if (name === 'search-dialog') return document.querySelector('#search-open').click();
      if (name === 'reading-toc-dialog') return document.querySelector('[data-reading-toc]').click();
      if (name === 'article-share-dialog') return document.querySelector('[data-share-article]').click();
      const panel = document.querySelector('dialog.' + name) || document.createElement('dialog');
      if (!panel.isConnected) {
        panel.className = name;
        panel.textContent = name;
        document.body.append(panel);
      }
      window.MoriiShowModal(panel);
    }, name);
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    if (cdp) {
      const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 3, y }] : [] });
      await touch('touchStart', 450);
      for (let y = 430; y >= 310; y -= 20) await touch('touchMove', y);
      await touch('touchEnd');
    } else if (!hasTouch) {
      await page.mouse.move(3, 400);
      await page.mouse.wheel(0, 320);
    }
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const state = await page.evaluate(() => [scrollY, getComputedStyle(document.documentElement).overflowY]);

    expect.soft(state, name).toEqual([600, 'hidden']);
    await dialog.evaluate(el => el.close());
    await expect(root).toHaveCSS('overflow-y', initial);
  }
  await cdp?.detach();
});

test('short navigation scrolls inside the list and stops at both ends', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await ready(page, 'posts/layout-stress/');
  await page.locator('#navigation-open').click();
  const list = page.locator('#navigation-dialog .navigation-content');
  await expect(list).toBeVisible();
  const gestures = await list.evaluate(el => {
    const drag = y => {
      const send = (type, clientY) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'touches', { value: [{ clientX: 100, clientY }] });
        return el.firstElementChild.dispatchEvent(event);
      };
      send('touchstart', 100);
      return send('touchmove', y);
    };
    el.scrollTop = 0;
    const top = drag(140);
    const down = drag(60);
    el.scrollTop = el.scrollHeight;
    return { top, down, bottom: drag(60), up: drag(140) };
  });
  expect(gestures).toEqual({ top: false, down: true, bottom: false, up: true });
});
