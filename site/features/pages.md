# 创建分类、关于和即刻等页面

::: tip 第一次建这些页面？
先完成[第 4 步：补齐页面和菜单](/guide/complete-site)。那里使用同一个示例，把页面文件、数据和菜单一起配好。本页用于后续单独新增页面或扩充关于资料。
:::

文章能显示后，可以逐步添加其他页面。**数据文件和页面文件是两件事**：`source/_data/album.yml` 提供相册内容，`source/album/index.md` 才让 `/album/` 页面存在。只建立其中一个，页面就可能是 404 或没有内容。

## 哪些页面需要自己创建？

以下路径都相对于**你的博客根目录**：

| 想要的页面 | 页面文件 | `type` | 还需要的数据 |
| --- | --- | --- | --- |
| 分类总览 `/categories/` | `source/categories/index.md` | `categories` | 文章的 `categories` |
| 标签总览 `/tags/` | `source/tags/index.md` | `tags` | 文章的 `tags` |
| 关于 `/about/` | `source/about/index.md` | `about` | 可选 `source/_data/about.yml` |
| 即刻 `/essay/` | `source/essay/index.md` | `essay` | `source/_data/essay.yml` |
| 相册 `/album/` | `source/album/index.md` | `album` | `source/_data/album.yml` |
| 友链 `/link/` | `source/link/index.md` | `link` | `source/_data/link.yml` |
| 音乐馆 `/music/` | `source/music/index.md` | `music` | 主题配置中的 `music` |
| 朋友圈 `/fcircle/` | `source/fcircle/index.md` | `fcircle` | 自己可用的朋友圈接口 |

`/archives/` 由 Hexo 的归档生成器提供；`/cinema/` 在 `cinema.enable: true` 时由主题生成；`/reading-list/` 在 `reading_list.enable: true` 时由主题生成。它们不需要同名 `index.md`。电影院仍需要自己的片单数据。不要把主题**文档站**的 `site/` 当成你博客的 `source/`。

## 1. 先做分类和标签

在博客根目录运行：

```bash
hexo new page categories
hexo new page tags
```

打开 `source/categories/index.md`，把文件内容改为：

```yaml
---
title: 分类
type: categories
comments: false
---
```

打开 `source/tags/index.md`，写入：

```yaml
---
title: 标签
type: tags
comments: false
---
```

有文章使用了 `categories` 或 `tags` 后，这两页才会列出对应内容。`type` 是 Morii 选择页面样式的关键；写成别的单词会变成普通页面。

标签总览默认按文章数从多到少排列，文章数相同的标签按当前页面语言的名称顺序排列。读者也可以选择「按名称」。排序只改变总览的展示顺序，标签链接和文章列表保持原样。禁用 JavaScript 时仍可使用按文章数排列的完整标签列表。

## 2. 创建关于页

在博客根目录运行 `hexo new page about`，把 `source/about/index.md` 改为：

```yaml
---
title: 关于我
type: about
comments: false
---
```

即使没有数据文件，关于页也能使用博客作者、简介和主题头像。想写更多资料，再创建博客根目录的 `source/_data/about.yml`：

```yaml
name: 我的名字
description: 我在这里记录学习与生活。
subtitle: 很高兴认识你。
avatarImg: /images/avatar.png
```

如果没有准备头像文件，请删除 `avatarImg` 这一行，页面会沿用 `_config.morii.yml` 里的 `avatar`。

### 进一步填写技能、经历与兴趣

下面的字段可以继续添加到**同一个** `source/_data/about.yml` 中。这是数据文件，不要放到 `_config.morii.yml`：

```yaml
maxim:
  maxim_top: 保持好奇，
  maxim_bottom: 慢慢积累。
avatarSkills:
  left:
    - JavaScript
    - 写作
  right:
    - 摄影
    - 阅读
careers:
  list:
    - date: '2026-10'
      title: 开始记录学习过程
      desc: 把每周的学习笔记整理成文章。
      url: /archives/
    - date: 持续更新
      desc: 继续写作和记录。
music:
  music_title: 喜欢安静的纯音乐
like:
  like_title: 阅读与旅行
  like_bottom: 从书本和路上寻找新的灵感。
```

| 字段 | 展示内容 |
| --- | --- |
| `name`、`description` | 姓名与介绍，未填时使用站点备用资料 |
| `avatarImg` | 关于页单独使用的头像 |
| `subtitle` | 关于页补充介绍 |
| `maxim.maxim_top` / `maxim_bottom` | 两段拼接为一句格言 |
| `avatarSkills.left` / `right` | 合并展示的技能文字列表 |
| `careers.list[].date` | 月份、具体日期或「2024–至今」这样的时间说明 |
| `careers.list[].title` / `desc` | 经历标题和说明，只填其中一项也可以 |
| `careers.list[].url` | 可选入口，支持以 `/` 开头的站内路径或完整 HTTP(S) 地址 |
| `music.music_title` | 音乐偏好文字，不是播放器歌单配置 |
| `like.like_title` / `like_bottom` | 兴趣标题与说明 |

技术栈读取博客自己的 `source/_data/creativity.yml`，沿用 AnZhiYu 的 `creativity_list`。每项填写 `name`，也可填 `icon` 和十六进制 `color`。满 8 项时双排反向轮播，悬停暂停。关闭主题动效或系统开启减少动态效果时自动平铺。没有技能条目时自动隐藏。已有技能配置但想隐藏这张卡片，可以在 `about.yml` 设置 `techStack: false`。

作品和追番入口也通过站点的 `about.yml` 配置。下面是可选示例：

```yaml
projects:
  - name: 我的项目
    description: 用一句话介绍这个项目。
    url: https://example.com/project
anime:
  title: 追番
  description: 我的番剧清单
  url: /bangumis/
```

项目可以选填 `icon`。追番入口位于「屏幕之外」，站内目标页面存在时才显示。未填写 `projects` 或 `anime` 的站点会隐藏相应内容。

关于页也会读取以下可选资料。留空的卡片自动隐藏。

| 配置 | 展示内容 |
| --- | --- |
| `comic.source` | 设为 `bangumis` 时从 `source/_data/bangumis.json` 的 `watching` 按顺序取前 5 部有标题和封面的番剧，无可用数据时回退到手动列表 |
| `comic.comic_list` | 每项填写 `name`，可选 `cover` 和 `href`，窄屏可横向浏览 |
| `game.game_title` | 游戏名，可配 `game_tips`、`game_bg`、`game_bg_mobile` 和桌面显示的 `game_uid` |
| `map.StrengthenTitle` | 城市名，可配 `title`、地图预览 `preview`、OpenStreetMap 嵌入地址 `embed` 和导航链接 `url`，旧 `background` 与 `backgroundDark` 继续支持 |
| `selfInfo` | `selfInfoTips1/2/3` 分别对应 `selfInfoContentYear`、`selfInfoContent2`、`selfInfoContent3` |
| `personalities` | `author_name`、`personality_type`、`personality_img` 和 `name_url` |
| `reward_list` | 在关于页独立展示赞赏名单，显示署名 `name` 和日期 `date`，兼容 `datatime`，有有效 `amount` 时显示金额，可选 `suffix`。留空时自动隐藏 |

另可配置 `reward_methods`。每项填写 `label`，并提供二维码路径 `qr` 或支持链接 `url`，关于页的充电按钮会打开这些方式。

时间线按数据文件中的顺序展示，原有只填 `desc` 的条目可直接使用。建议把具体日期写成带引号的 `YYYY-MM` 或 `YYYY-MM-DD`，时间范围可直接写成文字。

番剧、游戏、兴趣与音乐偏好区域还受主题配置 `about.show_interests` 控制。想隐藏它，在 `_config.morii.yml` 中设置：

```yaml
about:
  show_interests: false
```

`source/about/index.md` 在 Front Matter 后也可以继续写 Markdown 正文，适合补充较长的个人介绍。

## 3. 创建即刻页

运行 `hexo new page essay`，把 `source/essay/index.md` 改为：

```yaml
---
title: 即刻
type: essay
comments: false
---
```

再创建 `source/_data/essay.yml`：

```yaml
- title: 随手记
  home_essay: true
  essay_list:
    - content: 博客搭好了，记下这一刻。
      date: '2026-10-21'
```

`home_essay: true` 会让该组短文也能出现在首页即刻速览。日期请改成你发布短文的实际日期。

短文分属不同月份时，即刻页会提供「按月份查找」入口，显示当前筛选的条数。日期推荐使用 `YYYY-MM-DD`，也支持 `YYYY/MM/DD`。没有可识别月份的记录可在「未注明日期」或「全部月份」中查看。已有单条即刻链接仍可直接打开，关闭 JavaScript 时可以浏览全部记录。

## 4. 重新生成并检查页面

运行 `hexo clean`、`hexo generate`，然后重启 `hexo server`。先**直接访问** `/categories/`、`/tags/`、`/about/`、`/essay/`，确认不再是 404。首页固定的“关于我”“看看即刻”和侧栏入口此时也应能打开。接着按[相册与友链](/features/album-links)建立其余页面，再按[外观与导航](/features/customization)开启顶部菜单。
