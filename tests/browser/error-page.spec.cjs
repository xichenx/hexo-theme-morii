'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
const { prefix } = require('../../tools/lib/browser-fixture.cjs');
installHooks(test);

test('404 keeps home and search accessible under a deployment subdirectory', async ({ page }) => {
  await ready(page, '404.html');
  const main = page.locator('main');
  await expect(main.getByRole('heading', { level: 1 })).toContainText('404');
  await expect(main.locator('.lost-orbit')).toBeVisible();
  await noOverflow(page);
  await main.getByRole('button', { name: '搜索文章' }).click();
  await expect(page.locator('#search-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#search-dialog')).toBeHidden();
  await expect(main.getByRole('link', { name: '返回首页' })).toHaveAttribute('href', prefix);
});
