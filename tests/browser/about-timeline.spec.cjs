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
  await expect(page.locator('.about-topics, .about-stat-grid, .about-page .pill-cloud, .about-recent, .about-post')).toHaveCount(0);
  await expect(page.locator('.about-introduction__link')).toHaveAttribute('href', '/layout/archives/');
  for (const [width, height] of [[600, 900], [768, 1024], [834, 1194], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await noOverflow(page);
    const cards = await page.locator('.about-directory > .about-card').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()));
    expect(cards.length).toBeGreaterThan(0);
    const directory = await page.locator('.about-directory').boundingBox();
    if (width < 680 || cards.length === 1) {
      expect(cards[0].width).toBeCloseTo(directory.width, 0);
    } else {
      expect(cards[1].x).toBeGreaterThan(cards[0].right);
      expect(cards[1].y).toBeCloseTo(cards[0].y, 0);
    }
  }
});

test.describe('game loading motion', () => {
  test.use({ javaScriptEnabled: true, reducedMotion: 'no-preference' });

  test('the loading animation loops in view without hover and stops off screen', async ({ page }) => {
    await ready(page, 'about/');
    await page.mouse.move(1, 1);
    const card = page.locator('.about-game');
    const loading = card.locator('.about-game__loading img');
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveAttribute('data-game-in-view', '');
    await expect(loading).toHaveCSS('animation-iteration-count', 'infinite');
    await expect.poll(() => loading.evaluate(img =>
      img.getAnimations().find(item => item.animationName === 'about-game-charge')?.effect.getComputedTiming().currentIteration ?? -1
    ), { timeout: 6500 }).toBeGreaterThanOrEqual(1);
    await page.addStyleTag({ content: 'main::after { content: ""; display: block; height: 110vh; }' });
    await page.locator('.site-footer').scrollIntoViewIfNeeded();
    await expect(card).not.toHaveAttribute('data-game-in-view', '');
    await expect(loading).toHaveCSS('animation-name', 'none');
  });
});
