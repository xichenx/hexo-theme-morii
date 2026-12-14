'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready } = require('./helpers.cjs');
installHooks(test);

test('desktop TOC keeps the active text clear and reveals other links on interaction', async ({ page, viewport }) => {
  test.skip(viewport.width <= 960);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await ready(page, 'posts/layout-stress/');
  const card = page.locator('.toc-card');
  const active = card.locator('a[aria-current="location"]');
  const sibling = card.locator('a:not([aria-current])', { hasText: '调试参考' });
  await expect(active).toHaveCSS('font-size', viewport.width <= 1100 ? '18px' : '20px');
  await expect(active).toHaveCSS('font-weight', '700');
  await expect(sibling).toHaveCSS('font-size', viewport.width <= 1100 ? '15px' : '16px');
  await expect(active).toHaveCSS('filter', 'none');
  await expect(sibling).toHaveCSS('filter', 'blur(0.65px)');
  await card.hover();
  await expect(sibling).toHaveCSS('filter', 'none');
  await page.mouse.move(0, 0);
  await sibling.focus();
  await expect(sibling).toHaveCSS('filter', 'none');
  await sibling.blur();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sibling).toHaveCSS('filter', 'none');
});

test('scrolling within a long section does not rewrite the active TOC link', async ({ page }) => {
  await ready(page, 'posts/layout-stress/');
  const headings = page.locator('.article-body :is(h1,h2,h3,h4,h5,h6)');
  const toc = page.locator('#reading-toc-dialog .toc-content');
  for (const index of [24, 8]) {
    const heading = headings.nth(index);
    const hash = await heading.evaluate(node => {
      const top = scrollY + node.getBoundingClientRect().top;
      scrollTo({ top: top - 110, behavior: 'instant' });
      return '#' + encodeURIComponent(node.id);
    });
    const active = toc.locator('a[aria-current="location"]');
    await expect(active).toHaveAttribute('href', hash);
    const mutations = await toc.evaluate(async outline => {
      const observer = new MutationObserver(() => {});
      observer.observe(outline, { attributes: true, attributeFilter: ['aria-current'], subtree: true });
      const result = new Promise(resolve => window.addEventListener('scroll', () => requestAnimationFrame(() => {
        const records = observer.takeRecords();
        observer.disconnect();
        resolve(records.length);
      }), { once: true }));
      scrollTo({ top: scrollY + 4, behavior: 'instant' });
      return result;
    });
    expect(mutations).toBe(0);
  }
});

test('article settings can hide the whole outline or just its percentage', async ({ page, viewport }) => {
  await ready(page, 'posts/code-styles/');
  await expect(page.locator('.article-body h2').first()).toBeVisible();
  await expect(page.locator('.toc-card, .mobile-toc, #reading-toc-dialog, [data-reading-toc]')).toHaveCount(0);
  await expect(page.locator('.reading-progress')).toHaveCount(1);

  await ready(page, 'posts/layout-stress/');
  await expect(page.locator('[data-reading-percent]')).toHaveCount(0);
  const mobile = viewport.width <= 960;
  if (mobile) await page.locator('[data-reading-toc]').click();
  const toc = page.locator(mobile ? '#reading-toc-dialog' : '.toc-card');
  const first = toc.locator('.toc-content a').first();
  await expect(first).toBeVisible();
  const href = await first.getAttribute('href');
  await first.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(href);
  if (mobile) await expect(toc).toBeHidden();
});

test('the outline keeps hierarchical numbers when folding and navigating', async ({ page, viewport }) => {
  await ready(page, 'posts/layout-stress/');
  const mobile = viewport.width <= 960;
  if (mobile) await page.locator('[data-reading-toc]').click();
  const outline = page.locator(mobile ? '#reading-toc-dialog' : '.toc-card');
  const links = outline.locator('.toc-content a');
  await expect(links.nth(0)).toHaveAttribute('data-toc-number', '1');
  await expect(links.nth(1)).toHaveAttribute('data-toc-number', '1.1');
  await expect(links.nth(2)).toHaveAttribute('data-toc-number', '1.2');
  await expect(links.nth(3)).toHaveAttribute('data-toc-number', '2');
  const match = links.filter({ hasText: '调试参考' });
  if (!mobile) {
    await expect(match).toBeVisible();
    await page.locator('.article-body h2').nth(1).evaluate(heading => {
      scrollTo({ top: scrollY + heading.getBoundingClientRect().top - 110, behavior: 'instant' });
    });
    await expect(links.nth(3)).toHaveAttribute('aria-current', 'location');
    await expect(match).toBeHidden();
    await links.first().click();
    await expect(match).toBeVisible();
  }
  await expect(outline.getByRole('searchbox')).toHaveCount(0);
  await expect(outline.locator('[data-share-section]')).toHaveCount(0);
  await expect(match).toHaveAttribute('data-toc-number', '1.2');
  const hash = await match.getAttribute('href');
  await match.click();
  await expect.poll(() => new URL(page.url()).hash).toBe(hash);
});
