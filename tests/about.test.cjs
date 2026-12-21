'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function aboutHelper() {
  const helpers = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../scripts/content-data.js'), 'utf8'), {
    require, Date,
    hexo: { extend: { helper: { register: (name, helper) => { helpers[name] = helper; } } } }
  });
  return helpers.morii_about;
}

test('portrait preserves badge groups and filters invalid rotating words', () => {
  const about = aboutHelper();
  const profile = about([{
    avatarSkills: { left: [' Android ', null], right: ['Java'] },
    aboutsiteTips: { title1: '源于', title2: '热爱', word: ['学习', {}, '', '生活'] }
  }]);
  assert.deepEqual(Array.from(profile.badges, group => Array.from(group)), [['Android'], ['Java']]);
  assert.deepEqual([...profile.skills], ['Android', 'Java']);
  assert.deepEqual([...profile.pursuit.words], ['学习', '生活']);
  assert.equal(about(null).pursuit.words.length, 0);
});

test('about milestones preserve authored order, legacy entries and safe destinations', () => {
  const { careers } = aboutHelper()({ careers: { list: [
    { desc: 'Legacy milestone' },
    { title: 'Local milestone', date: '2024-02', url: '/posts/milestone/' },
    { title: 'External milestone', date: new Date('2024-02-29T00:00:00Z'), url: 'https://example.test/' },
    { desc: 'Display only', date: '2026-02-31', url: '//external.test/' },
    { date: '2024–至今', title: 'Ongoing', url: 'javascript:alert(1)' },
    { date: '2026-10' }
  ] } });
  assert.deepEqual(Array.from(careers, entry => [
    entry.title, entry.description, entry.date, entry.datetime, entry.link?.path, entry.link?.local
  ]), [
    ['', 'Legacy milestone', '', '', undefined, undefined],
    ['Local milestone', '', '2024-02', '2024-02', '/posts/milestone/', true],
    ['External milestone', '', '2024-02-29', '2024-02-29', 'https://example.test/', false],
    ['', 'Display only', '2026-02-31', '', undefined, undefined],
    ['Ongoing', '', '2024–至今', '', undefined, undefined]
  ]);
});

test('about stack, projects and anime use site data and safe links', () => {
  const about = aboutHelper();
  const creativity = [{ creativity_list: [
    { name: 'Java', icon: '/icons/java.png', color: '#fff' },
    { name: 'Plain', icon: 'javascript:alert(1)', color: 'red; color: white' },
    { icon: '/icons/missing-name.png' }
  ] }];
  const profile = about({
    projects: [
      { name: 'Project A', url: 'https://example.test/project' },
      { name: 'Display only', url: 'javascript:alert(1)' }
    ],
    anime: { url: '/bangumis/' }
  }, creativity);
  assert.deepEqual(Array.from(profile.stack, ({ name, icon, color }) => [name, icon, color]), [
    ['Java', '/icons/java.png', '#fff'], ['Plain', '', '']
  ]);
  assert.equal(profile.projects[0].link.path, 'https://example.test/project');
  assert.equal(profile.projects[1].link, undefined);
  assert.equal(profile.anime.link.path, '/bangumis/');
  assert.equal(about({ techStack: false }, creativity).stack.length, 0);
  assert.equal(about({}).projects.length, 0);
  assert.equal(about({}).anime, undefined);
});

test('about cards normalize legacy profile data and omit private game details and invalid amounts', () => {
  const about = aboutHelper();
  const data = about([{
    comic: { comic_list: [null, { name: 'Series', cover: 'javascript:x', href: '//bad.test' }] },
    game: { game_title: 'Game', game_uid: 'private', game_bg: '/game.webp' },
    map: { StrengthenTitle: 'City', backgroundDark: '/night.webp' },
    selfInfo: { selfInfoContentYear: 2002, selfInfoTips3: 'Job', selfInfoContent3: 'AI' },
    personalities: { personality_type: 'ENFP', name_url: 'javascript:x' },
    reward_list: [{ name: 'Reader', datatime: new Date('2024-05-26'), amount: 'private' }, {}]
  }]);
  assert.equal(data.comics.length, 1);
  assert.equal(data.comics[0].link, undefined);
  assert.equal(data.comics[0].cover, '');
  assert.equal(data.game.image, '/game.webp');
  assert.equal(data.game.uid, '');
  assert.equal(about({ game: { game_uid: 'UID： 123456789' } }).game.uid, 'UID: 123456789');
  assert.equal(data.city.dark, '/night.webp');
  assert.deepEqual(Array.from(data.facts, entry => entry.value), ['2002', 'AI']);
  assert.equal(data.personality.link, undefined);
  assert.equal(data.supporters.length, 1);
  assert.equal(data.supporters[0].amount, '');
  const supporter = about({ reward_list: [{ name: 'ZenYeb', amount: 5.20 }] }).supporters[0];
  assert.equal(supporter.amount, '5.20');
  assert.equal(data.supporters[0].datetime, '2024-05-26');
  assert.equal(JSON.stringify(data).includes('private'), false);
  assert.equal(about({}).facts.length, 0);
});

test('about uses the current bangumi feed only when requested, with a curated fallback', () => {
  const about = aboutHelper();
  const comic = { comic_list: [{ name: 'Manual' }] };
  const watching = Array.from({ length: 7 }, (_, i) => ({ title: 'Series ' + i, cover: '/cover' + i, id: 100 + i }));
  watching.unshift(null, { title: 'Unsafe', cover: 'javascript:x' });
  assert.equal(about({ comic }, [], { watching }).comics[0].name, 'Manual');
  comic.source = 'bangumis';
  assert.equal(about({ comic }, [], {}).comics[0].name, 'Manual');
  const items = about({ comic }, [], { watching }).comics;
  assert.equal(items.length, 5);
  assert.equal(items[0].link.path, 'https://www.bilibili.com/bangumi/media/md100/');
  assert.equal(items[4].cover, '/cover4');
});
