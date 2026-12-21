---
description: 将现有 Hexo 博客中的 Morii 更新到 1.1 系列的新版本，保留配置并验证常用页面。
prev: false
next:
  text: 通用更新流程
  link: /guide/updating
---

# 升级 Morii 1.1 系列

这份指南适用于已经在用 Morii 的博客，当前目标版本为 **v1.1.7**。首次接入可从[安装教程](/guide/getting-started)开始。

[在线预览](https://xichenx.github.io/hexo-theme-morii/) · [44 秒功能演示](https://github.com/xichenx/hexo-theme-morii/blob/main/docs/media/morii-demo.mp4) · [v1.1.7 更新日志](https://github.com/xichenx/hexo-theme-morii/releases/tag/v1.1.7)

## 从 v1.1.6 升级 {#about-117}

保留博客目录中的 `_config.morii.yml`、`source/_data/about.yml` 和自有图片。新版关于页继续读取原有资料，新区块随配置显示。

| 区块 | 配置与检查 |
| --- | --- |
| 首屏和技术栈 | 继续使用 `about.yml` 中的头像、介绍和标签。技术栈从 `source/_data/creativity.yml` 读取，手机上也可双排轮播。 |
| 作品与档案 | 在 `about.yml` 中使用 `projects` 添加作品，使用 `map`、`selfInfo` 和 `personalities` 配置城市、档案与性格。 |
| 追番和游戏 | 设置 `comic.source: bangumis` 可复用追番页数据。游戏图由 `game.game_bg` 提供，也可用 `game.game_bg_mobile` 单独配置手机背景。 |
| 赞赏 | `reward_list` 配置名字、日期及可选金额。`reward_methods` 配置充电按钮打开后的赞赏方式。 |

用桌面和手机打开 `/about/`，检查卡片重排、地图导航和赞赏弹窗。原神加载条在卡片可见时自动循环，开启系统「减少动态效果」时显示静态效果。[完整字段与示例](/features/pages)

## 从 v1.1.5 升级 {#changes}

保留博客根目录的 `_config.morii.yml`。先检查以下三项，已有配置只需修改对应字段。

| 功能 | v1.1.6 的变化 | 如何保留原有体验 |
| --- | --- | --- |
| [稍后阅读和续读](/config/article) | 稍后阅读默认关闭，阅读进度独立保留。文章顶部的工具栏已移除，续读提示移到阅读时长旁。 | 需要清单时设置 `reading_list.enable: true`，在快捷导航中收藏文章。已有的显式开启配置仍然生效。 |
| 评论 | 启用评论服务后，文章、友链、即刻和留言板默认显示评论。相册等其他页面默认隐藏。 | 在页面 Front Matter 中写 `comments: true` 或 `comments: false` 单独控制。全站关闭时单页无法开启。 |
| [流程图](/config/iteration) | 普通流程图由 Beautiful Mermaid 在构建时生成 SVG，其他图表继续使用原生 Mermaid。 | 需要保留原布局的文章可在 Front Matter 中设置 `mermaid_renderer: native`。 |

只需要续读时，可以使用以下配置。重新打开未读完的长文，点击「继续阅读」才会跳转。点击 × 仅收起本次提示，进度仍保存在当前浏览器。

```yaml
reading_list:
  enable: false
article:
  resume:
    enable: true
```

升级后还可以检查分类页的最新文章链接、空相册、留言板信封和紧凑页脚。手机上打开快捷导航，滑动蒙层时底下的页面应保持原位。播放音乐时，可在支持系统媒体控制的设备上检查锁屏封面、歌名和切歌按钮。

## 从 v1.1.4 或更早版本升级还需检查 {#previous}

保留博客根目录的 `_config.morii.yml`。如果想沿用原来的行为，在首次构建前把需要的字段合并到已有配置中，同名配置块只保留一个。

| 功能 | v1.1.5 起的默认行为 | 如何调整 |
| --- | --- | --- |
| [天气卡片](/config/widgets) | 卡片仍默认关闭。已启用时，访客浏览器会向 IP125 请求估算城市，定位失败再用站点坐标。 | 要固定城市，设置 `clock.location_mode: fixed` 并保留经纬度。 |
| [文章封面](/config/content) | 构建时会尝试读取公网 HTTPS 封面并缓存主色，首次构建可能更慢。 | 设置 `images.remote_cover_tone: false` 可关闭外链取色，保留本地取色。 |
| 主题使用统计 | 部署或 CI 生成成功后，默认向 Morii 统计服务发送站点散列标识、版本和构建来源。统计不记录地区。 | 不希望上报时，设置 `usage.enable: false`。 |

下面的示例同时关闭这三项自动行为，可以只选需要的部分。

```yaml
clock:
  location_mode: fixed
images:
  remote_cover_tone: false
usage:
  enable: false
```

## 1. 备份并确认安装方式

在自己的博客目录备份 `_config.yml`、`_config.morii.yml` 和 `source/`。如果直接改过 `themes/morii/` 里的模板、样式或默认配置，也一起备份。已有的主题配置继续放在博客根目录的 `_config.morii.yml`。

| 博客中的目录 | 更新方式 |
| --- | --- |
| `themes/morii/` | 更新这个目录里的 Git 主题。如果同时安装了 npm 包，Hexo 仍优先使用这个目录。 |
| 只有 `node_modules/hexo-theme-morii/` | 更新博客的 npm 依赖。 |

## 2. 更新主题

在博客根目录选择与自己安装方式对应的一组命令。

::: code-group

```bash [npm 安装]
npm install --save-exact hexo-theme-morii@latest
npm list hexo-theme-morii
```

```bash [Git 安装]
git -C themes/morii status --short --branch
git -C themes/morii fetch origin tag v1.1.7
git -C themes/morii switch --detach v1.1.7
npm --prefix themes/morii ci --omit=dev
git -C themes/morii describe --tags --exact-match
```

:::

npm 会下载当前标记为 `latest` 的版本，并将实际版本号写入 `package.json` 和锁文件。要复现 v1.1.7，可以将 `@latest` 改为 `@1.1.7`。Git 命令适用于从官方仓库克隆的主题，最后应显示 `v1.1.7`。切换前先保存主题源码中的本地改动。

## 3. 按需调整首页

新版推广卡默认占据桌面首页首屏右栏，手机上排在主卡下方。若想让「随手记」和「博客手账」回到首屏，在博客的 `_config.morii.yml` 中合并以下设置：

```yaml
home:
  theme_promo:
    enable: false
```

如果想同时显示推广卡和两张手账卡，将 `enable` 设为 `true`，再同级添加 `journal_below: true`。两张小卡会排在首屏下方。若想让「随便逛逛」只在点击「换一篇」时切换，将 `home.random.autoplay` 设为 `false`。[查看首页配置与更多示例](/config/home)

## 4. 本地验证并发布

```bash
npx hexo morii:check
npx hexo clean
npx hexo generate
npx hexo server
```

1. **首页**。检查主卡、推广卡或手账卡是否符合设置。手机上打开「从这里开始」的入口，确认链接能到对应页面。
2. **文章**。分别打开有封面和无封面的文章，检查头图、手机顶栏和深浅色切换。目录跟随当前章节，章节链接移到分享面板。字号调节已移除，专注阅读仍可用。[文章设置](/config/article)
3. **内页与服务**。如果启用了电影院，试试打开详情、切换分集和重新加载片源。打开一篇含 Mermaid 的文章，直接点击图表放大并试着下载 SVG。打开搜索弹窗，确认列表可滚动，软键盘弹出时背景不跟着滚动，关闭后仍在原阅读位置。
4. **音乐**。若已启用音乐，在快捷导航点击播放胶囊，切到文章页后检查上一首、下一首按钮和目录入口。

本地验证通过后，按博客现有的[发布流程](/guide/publishing)重新上线。如果通过 Git 自动部署，npm 安装的博客需提交更新后的 `package.json` 和 `package-lock.json`；以 Git 子模块安装主题的博客需提交更新后的子模块引用。
