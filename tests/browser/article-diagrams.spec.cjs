'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
installHooks(test);

test('Mermaid fences are detected by default and the renderer waits until the diagram is near', async ({ page }) => {
  let requests = 0;
  const viewerAssets = [];
  page.on('request', request => {
    if (/\/diagram-viewer\.[a-f0-9]{12}\.(js|css)$/.test(new URL(request.url()).pathname)) viewerAssets.push(request.url());
  });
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
          return { svg: '<svg viewBox="0 0 1600 700"><title>' + kind + '</title><style>.node{fill:#5568f6}</style><rect class="node" width="20" height="20"/></svg>' };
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
  await expect(page.locator('.article-diagram details, .article-diagram-open')).toHaveCount(0);
  await noOverflow(page);

  const figure = page.locator('.article-diagram').first();
  const trigger = figure.getByRole('button', { name: '放大查看' });
  const dialog = page.getByRole('dialog', { name: '图表预览' });
  expect(viewerAssets).toHaveLength(0);
  await expect(trigger.locator('svg')).toHaveCount(1);
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('svg title')).toHaveText('flowchart');
  expect(viewerAssets).toHaveLength(2);
  await expect(figure.locator('svg')).toHaveCount(0);
  const stage = dialog.locator('.diagram-viewer-stage');
  const canvas = stage.locator('.diagram-viewer-canvas');
  const bounds = await stage.boundingBox();
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  const viewport = page.viewportSize();
  const frame = await dialog.boundingBox();
  expect(frame.width).toBeCloseTo(viewport.width, 0);
  expect(frame.height).toBeCloseTo(viewport.height, 0);
  const tools = await dialog.locator('.diagram-viewer-tools').boundingBox();
  expect(tools.y).toBeGreaterThanOrEqual(bounds.y + bounds.height);
  expect(tools.x + tools.width / 2).toBeCloseTo(viewport.width / 2, 0);
  const close = dialog.getByRole('button', { name: '关闭' });
  expect((await close.boundingBox()).x).toBeGreaterThan(viewport.width - 80);
  await expect(stage).toBeFocused();
  await stage.dblclick();
  await expect(dialog.locator('output')).toHaveText('200%');
  await stage.dblclick();
  await expect(dialog.locator('output')).toHaveText('100%');
  const pointer = (type, id, clientX) => stage.dispatchEvent(type, { pointerId: id, pointerType: 'touch', clientX, clientY: y, bubbles: true });
  for (const percent of ['200%', '100%']) {
    for (const id of [1, 2]) {
      await pointer('pointerdown', id, x);
      await pointer('pointerup', id, x);
    }
    await expect(dialog.locator('output')).toHaveText(percent);
  }
  await pointer('pointerdown', 1, x - 30);
  await pointer('pointerdown', 2, x + 30);
  await pointer('pointermove', 2, x + 110);
  await expect(dialog.locator('output')).toHaveText('233%');
  await pointer('pointerup', 2, x + 110);
  const afterPinch = await canvas.evaluate(element => element.style.transform);
  await pointer('pointermove', 1, x - 80);
  expect(await canvas.evaluate(element => element.style.transform)).not.toBe(afterPinch);
  await pointer('pointerup', 1, x - 80);
  await dialog.getByRole('button', { name: '适应窗口' }).click();
  await expect(dialog.locator('output')).toHaveText('100%');
  await dialog.getByRole('button', { name: '放大（+）' }).click();
  await expect(dialog.locator('output')).toHaveText('135%');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: '下载 SVG' }).click()
  ]);
  expect(download.suggestedFilename()).toBe('flowchart.svg');
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const exported = Buffer.concat(chunks).toString('utf8');
  expect(exported).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(exported).toContain('viewBox="0 0 1600 700"');
  expect(exported).toContain('width="1600" height="700"');
  expect(exported).toContain('.node{fill:#5568f6}');
  expect(exported).not.toContain('scale(1.35)');
  await expect(dialog.locator('output')).toHaveText('135%');
  await noOverflow(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(figure.locator('svg')).toHaveCount(1);
  await trigger.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(requests).toBe(1);
});

test('built flowcharts keep groups, return edges, theme colors and standalone SVG export', async ({ page }) => {
  const requests = [];
  page.on('request', request => {
    if (/fonts\.googleapis|mermaid@|beautiful-mermaid/.test(request.url())) requests.push(request.url());
  });
  await ready(page, 'posts/flowchart/');
  await expect(page.locator('link[rel=preconnect][href*=jsdelivr]')).toHaveCount(0);
  const diagrams = page.locator('.article-diagram svg.morii-flow');
  await expect(diagrams).toHaveCount(2);
  await expect(diagrams.first().locator('.subgraph')).toContainText('构建');
  await expect(diagrams.last().locator('.edge[data-from="C"][data-to="A"]')).toHaveCount(1);
  const ids = await diagrams.locator('marker').evaluateAll(nodes => nodes.map(node => node.id));
  expect(new Set(ids).size).toBe(ids.length);
  const color = () => diagrams.first().locator('.node text').first().evaluate(el => getComputedStyle(el).fill);
  const before = await color();
  await page.locator('#theme-toggle').click();
  await expect.poll(color).not.toBe(before);
  await noOverflow(page);
  await diagrams.first().click();
  const dialog = page.locator('.diagram-viewer');
  await expect(dialog.locator('.morii-flow')).toBeVisible();
  await expect(dialog.locator('output')).toHaveText('100%');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: '下载 SVG' }).click()]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const svg = Buffer.concat(chunks).toString('utf8');
  expect(svg).toContain('编译');
  expect(svg).not.toMatch(/var\(--|@import/);
  expect(requests).toEqual([]);
});
