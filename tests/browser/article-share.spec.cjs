'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready } = require('./helpers.cjs');
installHooks(test);

test('share current section follows the reading position on desktop and mobile', async ({ page, viewport }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async () => { throw Error('Clipboard denied'); }
    } });
  });
  await ready(page, 'posts/layout-stress/');
  const article = page.locator('.article-body');
  const id = await article.locator('h2').nth(2).evaluate(node => {
    scrollTo({ top: scrollY + node.getBoundingClientRect().top - 120, behavior: 'instant' });
    return node.id;
  });
  await expect(article).toHaveAttribute('data-active-section', id);
  const mobile = viewport.width <= 960;
  if (mobile) await page.locator('[data-reading-toc]').click();
  const opener = page.locator(mobile ? '#reading-toc-dialog' : '.toc-card').locator('[data-share-section]');
  await opener.click();
  const dialog = page.locator('#article-share-dialog');
  const field = dialog.locator('textarea');
  const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
  await expect(dialog).toBeVisible();
  await expect(field).toHaveValue(canonical + '#' + encodeURIComponent(id));
  await dialog.locator('#article-share-section').click();
  await expect(field).toBeFocused();
  expect(await field.evaluate(node => node.selectionEnd - node.selectionStart)).toBe((await field.inputValue()).length);
  expect(new URL(page.url()).hash).toBe('');
  await dialog.locator('#article-share-close').click();
  await expect(opener).toBeFocused();

  // Reopen the copied fragment on the test deployment to check the actual jump.
  const preview = new URL(page.url());
  preview.hash = encodeURIComponent(id);
  await page.goto(preview.href);
  await expect(article).toHaveAttribute('data-active-section', id);
  await expect(article.locator('h2').nth(2)).toBeInViewport();
});
