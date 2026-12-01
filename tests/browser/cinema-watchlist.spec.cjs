'use strict';
const { test, expect } = require('@playwright/test');
const { installHooks, ready, noOverflow } = require('./helpers.cjs');
installHooks(test);

test('cinema surfaces respond to the custom accent and color mode', async ({ page, colorScheme }) => {
  await ready(page, 'cinema/');
  const paint = () => page.evaluate(() => ({
    feature: getComputedStyle(document.querySelector('.cinema-feature')).backgroundImage,
    action: getComputedStyle(document.querySelector('.cinema-button--primary')).backgroundColor,
    filter: getComputedStyle(document.querySelector('.cinema-filter[aria-pressed="true"]')).boxShadow,
    card: getComputedStyle(document.querySelector('.cinema-card')).backgroundColor,
    fallback: getComputedStyle(document.querySelector('.cinema-card .cinema-poster-art')).backgroundImage
  }));
  const original = await paint();
  await page.locator('html').evaluate(html => {
    html.style.setProperty('--brand-color', '#ae531a');
    html.style.setProperty('--brand-color-dark', '#68d6ad');
  });
  const customized = await paint();
  for (const key of ['feature', 'action', 'filter', 'fallback']) {
    expect(customized[key]).not.toBe(original[key]);
  }
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme === 'dark' ? 'light' : 'dark');
  const switched = await paint();
  for (const key of Object.keys(customized)) expect(switched[key]).not.toBe(customized[key]);
});

test('cinema restores the catalog filter and search when returning from a detail page', async ({ page }) => {
  await ready(page, 'cinema/');
  const anime = page.locator('[data-cinema-filter="anime"]');
  const search = page.getByRole('searchbox', { name: '搜索片名或年份' });
  const cards = page.locator('[data-cinema-card]:visible');
  await anime.click();
  await search.fill('三体');
  await expect(cards).toHaveCount(1);
  await cards.first().getByRole('link', { name: '我的三体' }).click();
  await page.getByRole('link', { name: '返回片单' }).click();
  await expect(page).toHaveURL(/\/cinema\/#cinema-catalog$/);
  await expect(page.getByRole('heading', { name: /^片单/ })).toBeInViewport();
  await expect(anime).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toHaveValue('三体');
  await expect(cards).toHaveCount(1);

  await search.clear();
  await page.locator('[data-cinema-filter="all"]').click();
  await page.reload({ waitUntil: 'load' });
  await expect(search).toHaveValue('');
  await expect(cards).toHaveCount(4);
});

test('cinema matches title and year together and clears filters in one step', async ({ page }) => {
  await ready(page, 'cinema/');
  const movie = page.locator('[data-cinema-filter="movie"]');
  const all = page.locator('[data-cinema-filter="all"]');
  const search = page.getByRole('searchbox', { name: '搜索片名或年份' });
  const reset = page.getByRole('button', { name: '清除筛选' });
  const count = page.locator('[data-cinema-result-count]');
  const cards = page.locator('[data-cinema-card]:visible');
  await expect(reset).toBeHidden();
  await movie.click();
  await search.fill('２０２６　花朵');
  await expect(count).toHaveText('找到 1 部作品');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('花朵');
  await search.fill('花朵 1900');
  await expect(count).toHaveText('找到 0 部作品');
  await expect(cards).toHaveCount(0);
  await noOverflow(page);
  await reset.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(count).toHaveText('4 部作品');
  await expect(cards).toHaveCount(4);
  await expect(reset).toBeHidden();
});

test('cinema watchlist filters saved titles, survives reload and supports removal', async ({ page }) => {
  await ready(page, 'cinema/');
  const saved = page.locator('[data-cinema-filter="watchlist"]');
  const cards = page.locator('[data-cinema-card]:visible');
  const empty = page.locator('[data-cinema-no-results]');
  await saved.click();
  await expect(empty).toContainText('想看片单还是空的');
  await page.locator('[data-cinema-filter="all"]').click();

  const star = page.getByRole('button', { name: '想看：花朵 · 播放示例' });
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-cinema-stage]')).toBeHidden();

  await page.reload({ waitUntil: 'load' });
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(saved).toHaveText('想看 1');
  await saved.click();
  await expect(cards).toHaveCount(1);
  const search = page.getByRole('searchbox', { name: '搜索片名或年份' });
  await search.fill('动漫');
  await expect(cards).toHaveCount(0);
  await expect(empty).toContainText('没有找到符合条件的作品');
  await search.clear();
  await noOverflow(page);

  await star.click();
  await expect(saved).toBeFocused();
  await expect(empty).toContainText('想看片单还是空的');
  await page.reload({ waitUntil: 'load' });
  await expect(saved).toHaveAttribute('aria-pressed', 'true');
  await expect(saved).toHaveText('想看 0');
  await expect(empty).toContainText('想看片单还是空的');
  await page.locator('[data-cinema-filter="all"]').click();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
});

test('cinema recommendation opens a static detail and fetches video only after play', async ({ page, viewport }, info) => {
  const requests = [];
  page.on('request', request => {
    if (request.url().includes('/cc0-videos/flower.mp4')) requests.push(request.url());
  });
  await ready(page, 'cinema/');
  const feature = page.locator('.cinema-feature');
  await expect(feature).toContainText('花朵 · 播放示例');
  await expect(feature).toContainText('想在忙碌中停一下');
  if (viewport.width <= 650) {
    const posters = await page.locator('[data-cinema-card] .cinema-poster').evaluateAll(elements =>
      elements.map(element => { const { x, y, width, height } = element.getBoundingClientRect(); return { x, y, width, height }; }));
    expect(posters[1].x).toBeGreaterThan(posters[0].x);
    expect(posters[1].y).toBe(posters[0].y);
    expect(posters[2].y).toBeGreaterThan(posters[0].y);
    expect(posters[0].width / posters[0].height).toBeCloseTo(16 / 9, 2);
    const watchButton = page.locator('[data-cinema-card] [data-cinema-watch]').first();
    const watchTarget = await watchButton.boundingBox();
    const watchBadge = await watchButton.locator('span').boundingBox();
    expect(watchTarget.width).toBeGreaterThanOrEqual(44);
    expect(watchTarget.height).toBeGreaterThanOrEqual(44);
    expect(watchBadge.width).toBeLessThan(watchTarget.width);
    await expect(watchButton).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(watchTarget.y).toBeGreaterThanOrEqual(posters[0].y);
    expect(watchTarget.y + watchTarget.height).toBeLessThanOrEqual(posters[0].y + posters[0].height);
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath('cinema-mobile-home.png'), animations: 'disabled' });
  }
  await page.getByRole('button', { name: '想看：花朵 · 播放示例' }).click();
  await feature.getByRole('link', { name: '花朵 · 播放示例' }).click();
  await expect(page).toHaveURL(/\/cinema\/detail\/flower\/$/);
  await expect(page.locator('.cinema-detail')).toContainText('为什么推荐');
  await expect(page.getByRole('link', { name: '在 MDN 查看示例' })).toBeVisible();
  await expect(page.getByRole('button', { name: '想看：花朵 · 播放示例' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cinema iframe')).toHaveCount(0);
  expect(requests).toEqual([]);
  await noOverflow(page);
  if (viewport.width <= 650) await page.screenshot({ path: info.outputPath('cinema-mobile-detail.png'), animations: 'disabled' });

  await page.getByRole('button', { name: '播放预告片' }).click();
  const player = page.locator('[data-cinema-video]');
  await expect(player).toHaveAttribute('src', /\/flower\.mp4$/);
  await expect(page.locator('[data-cinema-resume]')).toBeHidden();
  await page.getByRole('button', { name: '关闭播放器' }).click();
  await expect(player).not.toHaveAttribute('src');
  await expect(page.getByRole('button', { name: '播放预告片' })).toBeFocused();
  await page.getByRole('button', { name: '播放正片' }).click();
  await expect(player).toHaveAttribute('src', /\/flower\.mp4$/);
  await expect(page.getByRole('link', { name: '在来源站观看' })).toHaveAttribute('href', /developer\.mozilla\.org/);
  await expect(page.locator('.cinema-episodes')).toHaveCount(0);

  await ready(page, 'cinema/');
  const featuredPlay = page.locator('.cinema-feature').getByRole('button', { name: '播放正片' });
  await expect(player).not.toHaveAttribute('src');
  await featuredPlay.click();
  await expect(player).toHaveAttribute('src', /\/flower\.mp4$/);
  const close = page.getByRole('button', { name: '返回片单', exact: true });
  await expect(close).toBeFocused();
  await close.click();
  await expect(featuredPlay).toBeFocused();
  await expect(player).not.toHaveAttribute('src');
});

test('cinema surfaces a slow direct source and cancels its status when closed', async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/cc0-videos/flower.mp4', async route => {
    await held;
    await route.abort();
  });
  try {
    await ready(page, 'cinema/detail/flower/');
    await page.clock.install();
    const status = page.locator('[data-cinema-play-status]');
    await page.getByRole('button', { name: '播放正片' }).click();
    await expect(status).toHaveText('正在加载视频…');
    await expect(page.getByRole('link', { name: '在来源站观看' })).toBeVisible();
    await page.clock.fastForward(6500);
    await expect(status).toContainText('片源响应较慢');
    await page.getByRole('button', { name: '关闭播放器' }).click();
    await page.clock.fastForward(6500);
    await expect(status).toBeEmpty();
  } finally { release(); }
});

test('Bilibili episode loads the official iframe on selection and exposes the original link', async ({ page }) => {
  const playerRequests = [];
  let allowFirstResponse;
  const firstResponse = new Promise(resolve => { allowFirstResponse = resolve; });
  await page.route('https://player.bilibili.com/player.html?*', route => {
    playerRequests.push(route.request().url());
    const respond = () => route.fulfill({ status: 403, body: 'Unavailable in the test player' });
    return playerRequests.length === 1 ? firstResponse.then(respond) : respond();
  });
  await ready(page, 'cinema/detail/my-three-body/');
  const fallback = page.getByRole('link', { name: '去 B 站观看' });
  await expect(page.locator('.cinema iframe')).toHaveCount(0);
  await expect(fallback).toBeHidden();
  await page.getByRole('button', { name: '查看片源' }).click();
  expect(playerRequests).toEqual([]);
  await page.getByRole('button', { name: '第 1 集', exact: true }).click();
  const player = page.locator('.cinema iframe');
  await expect(player).toHaveAttribute('src', 'https://player.bilibili.com/player.html?episodeId=30636&autoplay=1');
  await expect.poll(() => playerRequests.length).toBe(1);
  try {
    const status = page.locator('[data-cinema-play-status]');
    await expect(status).toHaveText('正在加载视频…');
    await expect(fallback).toBeVisible();
  } finally {
    allowFirstResponse();
  }
  await expect(page.locator('[data-cinema-play-status]')).toBeEmpty();
  await page.getByRole('button', { name: '重新加载', exact: true }).click();
  await expect.poll(() => playerRequests.length).toBe(2);
  await expect(player).toHaveCount(1);
  expect(playerRequests[1]).toBe(playerRequests[0]);
  await expect(fallback).toBeVisible();
  await expect(fallback).toHaveAttribute('href', 'https://www.bilibili.com/bangumi/play/ep30636');
  await page.getByRole('button', { name: '关闭播放器' }).click();
  await expect(player).toHaveCount(0);
  await expect(fallback).toBeHidden();
});

test('cinema reports a failed direct source and retries the same episode without leaving the player', async ({ page }) => {
  let requests = 0;
  await page.route('**/cc0-videos/flower.mp4', route => {
    requests++;
    return route.fulfill({ status: 404 });
  });
  await page.route('https://player.bilibili.com/player.html?*', route => route.fulfill({ body: 'Test player' }));
  await ready(page, 'cinema/detail/my-three-body/');
  const retry = page.getByRole('button', { name: '重新加载', exact: true });
  const status = page.locator('[data-cinema-play-status]');
  const second = page.getByRole('button', { name: '第 2 集', exact: true });
  await page.getByRole('button', { name: '查看片源' }).click();
  await expect(retry).toBeHidden();
  expect(requests).toBe(0);
  await second.click();
  await expect(status).toHaveText('视频加载失败，请重试。');
  const initial = requests;
  await retry.click();
  await expect.poll(() => requests).toBeGreaterThan(initial);
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(status).toHaveText('视频加载失败，请重试。');
  await noOverflow(page);
  await page.getByRole('button', { name: '上一集' }).click();
  await expect(status).toBeEmpty();
  await expect(page.getByRole('link', { name: '去 B 站观看' })).toBeVisible();
  await page.getByRole('button', { name: '关闭播放器' }).click();
  await expect(retry).toBeHidden();
});

test('cinema remembers the selected episode locally and can clear the history', async ({ page }) => {
  await page.route('https://player.bilibili.com/player.html?*', route => route.fulfill({ body: 'Test player' }));
  await ready(page, 'cinema/');
  const recent = page.getByRole('region', { name: '最近观看' });
  await expect(recent).toBeHidden();
  await page.getByRole('link', { name: '我的三体' }).click();
  await page.getByRole('button', { name: '查看片源' }).click();
  await page.getByRole('button', { name: '第 1 集', exact: true }).click();
  await page.getByRole('link', { name: '返回片单' }).click();

  const historyLink = recent.getByRole('link', { name: '我的三体 第 1 集' });
  await expect(historyLink).toBeVisible();
  await noOverflow(page);
  await historyLink.click();
  await expect(page.locator('.cinema iframe')).toHaveCount(0);
  await page.getByRole('button', { name: '继续观看 · 第 1 集' }).click();
  await expect(page.locator('.cinema iframe')).toHaveAttribute('src', /episodeId=30636/);
  await expect(page.getByRole('button', { name: '第 1 集', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: '返回片单' }).click();
  await recent.getByRole('button', { name: '清空记录' }).click();
  await expect(recent).toBeHidden();
  await page.getByRole('link', { name: '我的三体' }).click();
  await expect(page.getByRole('button', { name: /继续观看/ })).toBeHidden();
});

test('cinema episode controls stay by the player and update resume when switching sources', async ({ page, viewport }, info) => {
  await page.route('https://player.bilibili.com/player.html?*', route => route.fulfill({ body: 'Test player' }));
  await ready(page, 'cinema/detail/my-three-body/');
  const nav = page.getByRole('group', { name: '切换分集' });
  const previous = nav.getByRole('button', { name: '上一集' });
  const next = nav.getByRole('button', { name: '下一集' });
  const frame = page.locator('.cinema iframe');
  const video = page.locator('[data-cinema-video]');
  await page.getByRole('button', { name: '查看片源' }).click();
  await expect(nav).toBeHidden();
  await expect(page.locator('[data-cinema-description]')).toBeHidden();
  if (viewport.width <= 650) {
    await page.locator('[data-cinema-stage]').screenshot({ path: info.outputPath('cinema-mobile-episode-picker.png'), animations: 'disabled' });
  }
  await page.getByRole('button', { name: '第 1 集', exact: true }).click();
  await expect(previous).toBeDisabled();
  await expect(nav.getByRole('status')).toHaveText('第 1 集（1/2）');
  if (viewport.width <= 650) {
    const fallback = page.getByRole('link', { name: '去 B 站观看' });
    const linkBox = await fallback.boundingBox();
    const episodeBox = await page.getByRole('button', { name: '第 1 集', exact: true }).boundingBox();
    expect(linkBox.y).toBeLessThan(episodeBox.y);
    expect(linkBox.height).toBeGreaterThanOrEqual(44);
    expect(episodeBox.height).toBeGreaterThanOrEqual(44);
    expect((await next.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect((await next.locator('.cinema-arrow').boundingBox()).width).toBe(14);
    await noOverflow(page);
    await page.locator('[data-cinema-stage]').screenshot({ path: info.outputPath('cinema-mobile-episode-controls.png'), animations: 'disabled' });
  }
  await next.click();
  await expect(next).toBeDisabled();
  await expect(frame).toHaveCount(0);
  await expect(video).toHaveAttribute('src', /\/flower\.mp4$/);
  await expect(nav.getByRole('status')).toHaveText('第 2 集（2/2）');
  await noOverflow(page);
  await previous.click();
  await expect(video).not.toHaveAttribute('src');
  await expect(frame).toHaveAttribute('src', /episodeId=30636/);
  await next.click();
  await page.reload({ waitUntil: 'load' });
  await expect(nav).toBeHidden();
  await page.getByRole('button', { name: '继续观看 · 第 2 集' }).click();
  await expect(nav.getByRole('status')).toHaveText('第 2 集（2/2）');
});
