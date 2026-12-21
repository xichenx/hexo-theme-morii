'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
installHooks(test);
test.use({ javaScriptEnabled: false });

test('the about timeline shows dates and its internal link works without JavaScript', async ({ page }) => {
  await ready(page, 'about/');
  const timeline = page.locator('.about-journey');
  await expect(timeline.getByRole('listitem')).toHaveCount(3);
  await expect(timeline.locator('time').first()).toHaveAttribute('datetime', '2026-10-15');
  await expect(timeline.locator('time').last()).toHaveAttribute('datetime', '2026-10');
  await expect(timeline.getByRole('listitem').last()).toContainText('持续更新');
  const link = timeline.getByRole('link', { name: '写下第一篇主题笔记' });
  await expect(link).toHaveAttribute('href', '/layout/posts/welcome/');
  await link.scrollIntoViewIfNeeded();
  await noOverflow(page);
  await link.press('Enter');
  await expect(page).toHaveURL(/\/layout\/posts\/welcome\/$/);
});

test('about cards reflow from split view to portrait and landscape', async ({ page }) => {
  await ready(page, 'about/');
  await expect(page.locator('main h1')).toHaveCount(1);
  for (const [width, height] of [[600, 900], [768, 1024], [834, 1194], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    const directory = await page.locator('.about-directory').boundingBox();
    const topics = await page.locator('.about-topics').boundingBox();
    const side = await page.locator('.about-side').boundingBox();
    if (width < 980) {
      expect(topics.width).toBeCloseTo(directory.width, 0);
      expect(side.y).toBeGreaterThan(topics.y + topics.height);
    } else {
      expect(side.x).toBeGreaterThan(topics.x + topics.width);
    }
    for (const date of await page.locator('.about-post time').all()) {
      await expect(date).toHaveCSS('white-space', 'nowrap');
    }
  }
});
