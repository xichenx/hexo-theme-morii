'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
installHooks(test);

test('back-to-top shows page scroll progress and still returns to the top', async ({ page }) => {
  await ready(page, 'posts/layout-stress/');
  const backToTop = page.locator('#back-to-top');
  await expect(backToTop).toBeHidden();

  const scrollToFraction = async fraction => {
    await page.evaluate(value => {
      const scroll = document.scrollingElement;
      window.scrollTo({ top: (scroll.scrollHeight - scroll.clientHeight) * value, behavior: 'instant' });
    }, fraction);
  };
  await scrollToFraction(0.5);
  await expect(backToTop).toHaveText('50%');
  await expect(backToTop).toBeVisible();

  await scrollToFraction(1);
  await expect(backToTop).toHaveText('100%');
  expect(await backToTop.evaluate(button => button.scrollWidth <= button.clientWidth)).toBe(true);
  await noOverflow(page);

  await page.locator('main').evaluate(main => {
    const extraContent = document.createElement('div');
    extraContent.style.height = '4000px';
    main.append(extraContent);
  });
  await expect(backToTop).toHaveText(/^[1-9][0-9]%$/);
  await page.getByRole('button', { name: '返回顶部' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(backToTop).toBeHidden();
});

test('tablet controls keep touch targets through rotation and split view', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Needs a touch browser');
  for (const [width, height, route] of [
    [600, 900, 'categories/'], [768, 1024, ''], [834, 1194, 'about/'],
    [1024, 768, 'posts/layout-stress/'], [1194, 834, 'archives/']
  ]) {
    await page.setViewportSize({ width, height });
    await ready(page, route);
    const buttons = page.locator('.header-actions button:visible');
    expect(await buttons.count()).toBeGreaterThanOrEqual(3);
    for (const button of await buttons.all()) {
      const rect = await button.boundingBox();
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBe(44);
      expect(rect.x + rect.width).toBeLessThanOrEqual(width);
      const icon = button.locator('svg:visible');
      await expect(icon).toHaveCSS('width', '22px');
      await expect(icon).toHaveCSS('height', '22px');
    }
    const back = page.locator('#back-to-top');
    await expect(back).toHaveCSS('width', '44px');
    await expect(back).toHaveCSS('height', '44px');
    await noOverflow(page);
  }
});
