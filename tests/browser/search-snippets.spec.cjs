'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
installHooks(test);

test('search keeps the background at its scroll position while results can scroll', async ({ page, context, browserName, hasTouch }) => {
  await ready(page, 'posts/layout-stress/');
  await page.evaluate(() => scrollTo({ top: 600, behavior: 'instant' }));
  const pageOffset = () => page.evaluate(() => scrollY);
  await expect.poll(pageOffset).toBe(600);
  const root = page.locator('html');
  const originalOverflow = await root.evaluate(element => getComputedStyle(element).overflowY);
  await page.locator('#search-open').click();
  const dialog = page.locator('#search-dialog');
  await expect(dialog).toBeVisible();
  await expect(root).toHaveCSS('overflow-y', 'hidden');
  const panel = await dialog.boundingBox();
  const backdropX = Math.floor(panel.x / 2);
  const middleY = Math.floor(panel.y + panel.height / 2);
  const wheel = async (x, y, delta) => {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, delta);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  // Playwright does not dispatch wheel events to mobile WebKit.
  const canWheel = browserName !== 'webkit' || !hasTouch;
  if (canWheel) await wheel(backdropX, middleY, 400);
  expect(await pageOffset()).toBe(600);
  if (browserName === 'chromium' && hasTouch) {
    const session = await context.newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: backdropX, y: middleY }] });
    for (let step = 1; step <= 5; step++) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: backdropX, y: middleY - step * 24 }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
    expect(await pageOffset()).toBe(600);
  }
  const results = dialog.locator('.search-scroll');
  if (hasTouch) {
    // WebKit has no Playwright swipe API. Exercise the actual cancelable handler in both engines.
    const gestures = await dialog.evaluate(panel => {
      const list = panel.querySelector('.search-scroll');
      const drag = (target, dx, dy) => {
        const dispatch = (type, x, y) => {
          const event = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperty(event, 'touches', { value: [{ clientX: x, clientY: y }] });
          return target.dispatchEvent(event);
        };
        dispatch('touchstart', 100, 100);
        return dispatch('touchmove', 100 + dx, 100 + dy);
      };
      list.scrollTop = 0;
      const top = drag(list, 0, 30);
      const inward = drag(list, 0, -30);
      list.scrollTop = list.scrollHeight;
      const bottom = drag(list, 0, -30);
      list.scrollTop = 0;
      return { top, inward, bottom, backdrop: drag(panel, 0, 30),
        header: drag(panel.querySelector('.search-header'), 0, -30),
        horizontal: drag(panel.querySelector('.search-suggestions'), 30, 1) };
    });
    expect(gestures).toEqual({ top: false, inward: true, bottom: false, backdrop: false, header: false, horizontal: true });
  }
  const list = await results.boundingBox();
  const resultX = Math.floor(list.x + list.width / 2);
  const resultY = Math.floor(list.y + list.height / 2);
  if (canWheel) await wheel(resultX, resultY, 250);
  else await results.evaluate(element => { element.scrollTop = 250; });
  await expect.poll(() => results.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await results.evaluate(element => { element.scrollTop = element.scrollHeight; });
  if (canWheel) await wheel(resultX, resultY, 400);
  expect(await pageOffset()).toBe(600);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(root).toHaveCSS('overflow-y', originalOverflow);
  expect(await pageOffset()).toBe(600);
  if (canWheel) {
    await wheel(backdropX, middleY, 300);
    await expect.poll(pageOffset).toBeGreaterThan(600);
  }
});

test('a search result shows separated highlighted passages and opens the article once', async ({ page }) => {
  await ready(page);
  await page.locator('#search-open').click();
  const dialog = page.locator('#search-dialog');
  await expect(dialog).toHaveAttribute('data-search-ready', 'true');
  await dialog.locator('#search-input').fill('orioncache nebularender');
  const links = dialog.locator('#search-results a');
  await expect(links).toHaveCount(1);
  const snapshots = links.first().locator('.search-result-summary');
  await expect(snapshots).toHaveCount(2);
  await expect(snapshots.first().locator('mark')).toHaveText('orioncache');
  await expect(snapshots.last().locator('mark')).toHaveText('nebularender');
  await noOverflow(page);
  await links.first().click();
  await expect(page).toHaveURL(/\/layout\/posts\/search-matches\/$/);
});

test('software keyboard fits the search panel without rewinding Safari during a pan', async ({ page, hasTouch }) => {
  test.skip(!hasTouch);
  await ready(page, 'posts/layout-stress/');
  await page.evaluate(() => scrollTo({ top: 600, behavior: 'instant' }));
  await page.click('#search-open');
  const dialog = page.locator('#search-dialog');
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperties(visualViewport, {
      height: { configurable: true, value: 340 },
      offsetTop: { configurable: true, value: 32 }
    });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  await expect(dialog).toHaveAttribute('data-keyboard', '');
  const bounds = await dialog.boundingBox();
  expect(bounds.y).toBeGreaterThanOrEqual(32);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(372);
  expect((await dialog.locator('.search-scroll').boundingBox()).height).toBeGreaterThan(100);
  await expect(page.locator('#search-input')).toBeFocused();
  await page.evaluate(async () => {
    scrollTo({ top: 640, behavior: 'instant' });
    visualViewport.dispatchEvent(new Event('scroll'));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  expect(await page.evaluate(() => scrollY)).toBe(640);
  await page.click('#search-close');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(600);
  await expect(dialog).not.toHaveAttribute('data-keyboard', '');
});

test('phone status area matches the search backdrop and restores the page tint', async ({ page, hasTouch }) => {
  test.skip(!hasTouch);
  for (const route of ['', 'posts/welcome/', 'music/']) {
    await ready(page, route);
    const root = page.locator('html');
    const meta = page.locator('meta[name="theme-color"]');
    const original = await meta.getAttribute('content');
    const paint = await root.evaluate(el => getComputedStyle(el).backgroundColor);
    await page.click('#search-open');
    await expect(page.locator('#search-dialog')).toBeVisible();
    const { tint, background } = await page.locator('#search-dialog').evaluate((dialog, base) => {
      const ctx = document.createElement('canvas').getContext('2d');
      for (const color of [base, getComputedStyle(dialog, '::backdrop').getPropertyValue('--search-overlay').trim()]) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
      }
      const rgb = [...ctx.getImageData(0,0,1,1).data].slice(0,3);
      return { tint: document.querySelector('meta[name="theme-color"]').content, background: rgb };
    }, original);
    expect(tint).not.toEqual(original);
    const channels = tint.slice(1).match(/../g).map(ch => parseInt(ch, 16));
    channels.forEach((value, i) => expect(Math.abs(value - background[i])).toBeLessThanOrEqual(1));
    await expect(root).toHaveCSS('background-color', 'rgb(' + channels.join(', ') + ')');
    await expect(page.locator('.site-header')).toHaveCSS('background-color', 'rgb(' + channels.join(', ') + ')');
    await page.click('#search-close');
    await expect(meta).toHaveAttribute('content', original);
    await expect(root).toHaveCSS('background-color', paint);
  }
});
