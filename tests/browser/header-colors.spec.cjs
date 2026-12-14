'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
installHooks(test);
const chromeColors = { light: '#f6f8fc', dark: '#111827', inverse: '#252a40' };
const chromePaint = { light: 'rgb(246, 248, 252)', dark: 'rgb(17, 24, 39)', inverse: 'rgb(37, 42, 64)' };
const homeColors = { light: '#e9f0f9', dark: '#172238' };
const homePaint = { light: 'rgb(233, 240, 249)', dark: 'rgb(23, 34, 56)' };
const clear = 'rgba(0, 0, 0, 0)';

test('header and navigation follow the accent in both color modes', async ({ page, colorScheme, viewport, isMobile }, info) => {
  await ready(page);
  const header = page.locator('.site-header');
  const root = page.locator('html');
  const chrome = page.locator('meta[name="theme-color"]');
  const menu = header.locator('#menu-toggle');
  const themeToggle = header.locator('#theme-toggle');
  const active = header.locator('.site-nav [aria-current="page"]');
  await expect(chrome).toHaveAttribute('content', homeColors[colorScheme]);
  await expect(root).toHaveCSS('background-color', homePaint[colorScheme]);
  await expect(header).toHaveCSS('background-color', isMobile ? homePaint[colorScheme] : clear);
  await page.evaluate(() => window.scrollTo({ top: 160, behavior: 'instant' }));
  await expect(header).not.toHaveAttribute('data-header-top', '');
  if (viewport.width <= 800) await menu.click();
  await expect(active).toBeVisible();

  const palette = () => header.evaluate(element => {
    const paint = selector => getComputedStyle(element.querySelector(selector)).backgroundColor;
    return {
      header: getComputedStyle(element).backgroundColor,
      nav: paint('.site-nav'),
      active: paint('[aria-current="page"]'),
      button: paint('#search-open'),
      ...(matchMedia('(max-width:800px)').matches && { inactive: paint('.site-nav a:not([aria-current="page"])') })
    };
  });
  const original = await palette();
  await root.evaluate(html => {
    html.style.setProperty('--brand-color', '#ae531a');
    html.style.setProperty('--brand-color-dark', '#68d6ad');
  });
  const customized = await palette();
  for (const key of Object.keys(original)) {
    if (isMobile && key === 'header') expect(customized[key]).toBe(chromePaint[colorScheme]);
    else expect(customized[key]).not.toBe(original[key]);
  }
  expect(customized.active).not.toBe(customized.nav);
  if (customized.inactive) expect(customized.active).not.toBe(customized.inactive);

  const next = colorScheme === 'dark' ? 'light' : 'dark';
  await themeToggle.click();
  await expect(root).toHaveAttribute('data-theme', next);
  await expect(chrome).toHaveAttribute('content', (isMobile ? chromeColors : homeColors)[next]);
  if (viewport.width <= 800) await menu.click();
  await expect(active).toBeVisible();
  const switched = await palette();
  for (const key of Object.keys(customized)) expect(switched[key]).not.toBe(customized[key]);
  await noOverflow(page);
  await info.attach('custom accent', { body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png' });

  await root.evaluate(html => { html.dataset.glass = 'off'; });
  await expect(header).toHaveCSS('backdrop-filter', 'none');
  expect((await palette()).header).toBe(isMobile ? chromePaint[next] : switched.button);
});

test('header and browser chrome follow immersive surfaces and restore the normal palette after a cover', async ({ page, colorScheme, viewport, isMobile }) => {
  const header = page.locator('.site-header');
  const root = page.locator('html');
  const chrome = page.locator('meta[name="theme-color"]');
  const headerStyles = () => header.evaluate(node => {
    const styles = getComputedStyle(node);
    return { top: node.getBoundingClientRect().top, bottom: node.getBoundingClientRect().bottom, background: styles.backgroundColor, color: styles.color };
  });

  await ready(page, 'about/');
  const regular = await headerStyles();
  await expect(chrome).toHaveAttribute('content', chromeColors[colorScheme]);
  expect(regular.background).toBe(isMobile ? chromePaint[colorScheme] : clear);
  for (const [route, tone] of [['music/', 'inverse'], ['posts/welcome/', 'article'], ['posts/layout-stress/', 'article']]) {
    await ready(page, route);
    const backdrop = page.locator(`main [data-header-backdrop="${tone}"]`);
    expect((await backdrop.boundingBox()).y).toBeCloseTo(0, 0);
    const immersive = await headerStyles();
    expect(immersive.top).toBeCloseTo(0, 0);
    const pageColor = tone === 'article' ? await chrome.getAttribute(`data-${colorScheme}`) : chromeColors[tone === 'inverse' ? tone : colorScheme];
    await expect(chrome).toHaveAttribute('content', pageColor);
    const pagePaint = tone === 'article' ? await backdrop.evaluate(node => getComputedStyle(node).backgroundColor) : chromePaint[tone === 'inverse' ? tone : colorScheme];
    await expect(root).toHaveCSS('background-color', pagePaint);
    expect(immersive.background).toBe(isMobile ? pagePaint : clear);
    const placeholder = await root.getAttribute('data-article-cover') === 'placeholder';
    const darkText = colorScheme === 'light' && await root.getAttribute('data-hero-ink') === 'dark';
    expect(immersive.color).toBe(placeholder ? regular.color : darkText ? 'rgb(22, 33, 53)' : 'rgb(255, 255, 255)');
    if (tone === 'article') await expect(backdrop.locator('h1')).toHaveCSS('color', immersive.color);
    if (viewport.width <= 800) {
      const menu = header.locator('#menu-toggle');
      await menu.click();
      await expect(header.locator('.site-nav')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await menu.click();
    }
    if (route === 'music/') continue;

    await page.evaluate(() => window.scrollTo({ top: 48, behavior: 'instant' }));
    await expect(header).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect((await headerStyles()).color).toBe(immersive.color);
    await expect(chrome).toHaveAttribute('content', pageColor);
    await backdrop.evaluate(element => window.scrollTo({ top: scrollY + element.getBoundingClientRect().bottom, behavior: 'instant' }));
    await expect(header).toHaveCSS('color', regular.color);
    await expect(chrome).toHaveAttribute('content', chromeColors[colorScheme]);
    await expect(root).toHaveCSS('background-color', chromePaint[colorScheme]);
    if (isMobile) {
      await expect(header).toHaveCSS('background-color', chromePaint[colorScheme]);
      const next = colorScheme === 'dark' ? 'light' : 'dark';
      const toggle = header.locator('#theme-toggle');
      const chromeAfterClick = await toggle.evaluate(button => {
        button.click();
        return {
          meta: document.querySelector('meta[name="theme-color"]').content,
          root: getComputedStyle(document.documentElement).backgroundColor,
          nav: getComputedStyle(button.closest('.site-header')).backgroundColor
        };
      });
      expect(chromeAfterClick).toEqual({ meta: chromeColors[next], root: chromePaint[next], nav: chromePaint[next] });
      await toggle.click();
    }
    expect((await headerStyles()).top).toBeCloseTo(0, 0);

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(header).toHaveCSS('background-color', immersive.background);
    await expect(header).toHaveCSS('color', immersive.color);
    await expect(chrome).toHaveAttribute('content', pageColor);
    if (tone === 'article') {
      const next = colorScheme === 'dark' ? 'light' : 'dark';
      const nextTint = await chrome.getAttribute(`data-${next}`);
      expect(nextTint).not.toBe(pageColor);
      await header.locator('#theme-toggle').click();
      await expect(chrome).toHaveAttribute('content', nextTint);
      await expect(root).toHaveCSS('background-color', await backdrop.evaluate(node => getComputedStyle(node).backgroundColor));
      if (isMobile) await expect(header).toHaveCSS('background-color', await backdrop.evaluate(node => getComputedStyle(node).backgroundColor));
      await expect(header.locator('#theme-toggle')).not.toHaveAttribute('aria-busy', 'true');
      await header.locator('#theme-toggle').click();
      await expect(chrome).toHaveAttribute('content', pageColor);
    }
    await noOverflow(page);
  }
});

test('phone chrome and navigation switch together at the top and while scrolled', async ({ page, colorScheme, isMobile }) => {
  test.skip(!isMobile);
  await ready(page);
  const root = page.locator('html');
  await root.evaluate(html => {
    html.style.setProperty('--safe-top', '54px');
    html.dataset.themeTransition = 'on';
    html.dataset.motion = 'on';
    html.dataset.glass = 'on';
  });
  const header = page.locator('.site-header');
  await expect(header).toHaveCSS('padding-top', '54px');
  const initialBounds = await header.boundingBox();
  expect(initialBounds.y).toBe(0);
  const main = page.locator('main');
  expect((await main.boundingBox()).y).toBeCloseTo(initialBounds.height, 1);
  await expect(main).toHaveCSS('background-image', new RegExp(`linear-gradient\\(rgb\\(${homePaint[colorScheme].slice(4, -1)}\\)`));
  const next = colorScheme === 'dark' ? 'light' : 'dark';
  const switchTheme = () => header.locator('#theme-toggle').evaluate(button => {
    button.click();
    const root = document.documentElement;
    return {
      theme: root.dataset.theme,
      tint: document.querySelector('meta[name="theme-color"]').content,
      canvas: getComputedStyle(root).backgroundColor,
      header: getComputedStyle(button.closest('.site-header')).backgroundColor,
      busy: button.hasAttribute('aria-busy')
    };
  });
  expect(await switchTheme()).toEqual({ theme: next, tint: homeColors[next], canvas: homePaint[next], header: homePaint[next], busy: false });
  await expect(main).toHaveCSS('background-image', new RegExp(`linear-gradient\\(rgb\\(${homePaint[next].slice(4, -1)}\\)`));
  expect(await header.boundingBox()).toEqual(initialBounds);

  await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
  const chrome = page.locator('meta[name="theme-color"]');
  await expect(chrome).toHaveAttribute('content', chromeColors[next]);
  await expect(header).toHaveCSS('background-color', chromePaint[next]);
  await expect(header).toHaveCSS('backdrop-filter', 'none');
  expect(await switchTheme()).toEqual({ theme: colorScheme, tint: chromeColors[colorScheme], canvas: chromePaint[colorScheme], header: chromePaint[colorScheme], busy: false });

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(chrome).toHaveAttribute('content', homeColors[colorScheme]);
  await expect(header).toHaveCSS('background-color', homePaint[colorScheme]);
  await expect(root).toHaveCSS('background-color', homePaint[colorScheme]);
});

test('mobile dialogs tint the header by their own overlay and restore the current theme', async ({ page, hasTouch }) => {
  test.skip(!hasTouch);
  await ready(page, 'posts/layout-stress/');
  const root = page.locator('html');
  const header = page.locator('.site-header');
  const chrome = page.locator('meta[name="theme-color"]');
  const blend = (base, overlay) => {
    const alpha = parseInt(overlay.slice(-2), 16) / 255;
    const rgb = [1,3,5].map(i => Math.round(parseInt(base.slice(i,i+2),16) * (1-alpha) + parseInt(overlay.slice(i,i+2),16) * alpha));
    return '#' + rgb.map(c => c.toString(16).padStart(2,'0')).join('');
  };
  const body = page.locator('body');
  const surface = await body.evaluate(el => getComputedStyle(el).backgroundColor);
  const check = async (base, overlay) => {
    await expect(chrome).toHaveAttribute('content', blend(base, overlay));
    const tint = await root.evaluate(el => getComputedStyle(el).backgroundColor);
    await expect(header).toHaveCSS('background-color', tint);
    await expect(body).toHaveCSS('background-color', tint);
    await expect(root).toHaveCSS('overflow-y', 'hidden');
  };
  const base = await chrome.getAttribute('content');
  await page.click('#navigation-open');
  await expect(page.locator('#navigation-dialog')).toBeVisible();
  await check(base, '#111c36a6');
  await page.click('#navigation-close');
  await expect(body).toHaveCSS('background-color', surface);
  await page.click('#navigation-open');
  await expect(page.locator('#navigation-dialog')).toBeVisible();
  await page.click('#navigation-dialog [data-control="theme-toggle"]');
  const next = await chrome.getAttribute('data-' + await root.getAttribute('data-theme'));
  expect(next).not.toBe(base);
  await check(next, '#111c36a6');
  await page.keyboard.press('Control+k');
  await expect(page.locator('#search-dialog')).toBeVisible();
  await check(next, '#111c368c');
  await page.click('#search-close');
  await expect(chrome).toHaveAttribute('content', next);
  for (const [selector, overlay] of [['[data-reading-toc]', '#111c368f'], ['[data-share-article]', '#111c368f']]) {
    await page.locator(selector).evaluate(el => el.click());
    await expect(page.locator('dialog[open]')).toBeVisible();
    await check(next, overlay);
    await page.keyboard.press('Escape');
    await expect(chrome).toHaveAttribute('content', next);
  }
  // Exercise lazy dialogs without depending on third-party media or QR data.
  for (const [name, overlay] of [
    ['social-dialog', '#111c368f'], ['lightbox', '#070d1ce0'],
    ['code-dialog', '#070d1cc7'], ['diagram-viewer', '#070d1cc7']
  ]) {
    await page.evaluate(className => {
      const panel = document.createElement('dialog');
      panel.className = className;
      panel.id = 'modal-test';
      document.body.append(panel);
      window.MoriiShowModal(panel);
    }, name);
    await expect(page.locator('#modal-test[open]')).toHaveCount(1);
    await check(next, overlay);
    await page.locator('#modal-test').evaluate(panel => { panel.close(); panel.remove(); });
    await expect(chrome).toHaveAttribute('content', next);
  }
});
