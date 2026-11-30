'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
installHooks(test);

test('Mermaid fences are detected by default and the renderer waits until the diagram is near', async ({ page }) => {
  let requests = 0;
  await page.route('https://cdn.jsdelivr.net/npm/mermaid@*/dist/mermaid.esm.min.mjs', route => {
    requests++;
    return route.fulfill({
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: `export default {
        initialize(options) { if (options.securityLevel !== 'strict') throw Error('expected strict mode'); },
        async render(id, code) {
          const kind = code.trim().split(/\\s+/)[0];
          if (!['flowchart', 'sequenceDiagram'].includes(kind) || !code.trim().includes('\\n')) throw Error('lost original source');
          return { svg: '<svg><title>' + kind + '</title></svg>' };
        }
      };`
    });
  });
  await ready(page, 'posts/reading/');
  await expect(page.locator('script[data-mermaid]')).toHaveCount(0);
  await ready(page, 'posts/diagrams/');
  await expect(page.locator('script[data-mermaid]')).toHaveCount(1);
  const pending = page.locator('pre.morii-diagram-source').first();
  await expect(pending).toContainText('flowchart TD');
  expect(requests).toBe(0);
  await pending.scrollIntoViewIfNeeded();
  await expect(page.locator('.article-diagram svg').first()).toBeVisible();
  await expect(page.locator('.article-diagram svg title').first()).toHaveText('flowchart');
  await expect(page.locator('.article-diagram svg')).toHaveCount(2);
  await expect(page.locator('.article-diagram svg title').last()).toHaveText('sequenceDiagram');
  expect(requests).toBe(1);
  await page.locator('.article-diagram summary').first().click();
  await expect(page.locator('.article-diagram pre').first()).toHaveText('flowchart TD\n  A[开始] --> B[结束]');
  await noOverflow(page);
});
