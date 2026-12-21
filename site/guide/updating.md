# 更新 Morii 主题

本指南的目标版本为 **v1.1.7**。本次更新重做了关于页，并改进平板导航、图表预览和 404 页面。[v1.1.7 更新日志](https://github.com/xichenx/hexo-theme-morii/blob/v1.1.7/CHANGELOG.md#117)

从较旧版本升级时，也可参考 [Morii 1.1 系列升级指南](/guide/upgrade-1-1)中的配置变更和验证清单。

在博客根目录确认主题安装位置。如果存在 `themes/morii/`，Hexo 优先使用该目录。如果只有 `node_modules/hexo-theme-morii/`，就按 npm 安装方式更新。

升级前可查看[关于页的数据与验证方式](/guide/upgrade-1-1#about-117)。从 v1.1.5 或更早版本升级时，也请确认[稍后阅读、评论和流程图的默认行为](/guide/upgrade-1-1#changes)。

## 1. 先备份自己的内容

至少备份这些博客文件：

```text
_config.yml
_config.morii.yml
source/_posts/
source/_data/
source/images/
```

如果还用了音视频，也备份 `source/audio/`、`source/videos/`。个人资料应保存在博客目录，不应只放在主题安装目录里。

## 2. 查看更新内容

先读 [Morii 更新日志](https://github.com/xichenx/hexo-theme-morii/blob/main/CHANGELOG.md)。如果更新涉及配置项，再对照新版[默认配置](https://github.com/xichenx/hexo-theme-morii/blob/main/_config.yml)检查自己的 `_config.morii.yml`。

## 3. 执行更新

### npm 安装

在博客根目录运行：

```bash
npm install --save-exact hexo-theme-morii@latest
npm list hexo-theme-morii
```

此命令安装 npm 上的最新正式版，并将实际版本号写入依赖。需要固定到 v1.1.7 时，可将 `@latest` 改为 `@1.1.7`。

### Git 安装

如果 `themes/morii/` 跟踪主题的远端分支，在博客根目录运行：

```bash
git -C themes/morii status --short --branch
git -C themes/morii pull --ff-only
npm --prefix themes/morii ci --omit=dev
```

如果主题检出的是发布标签，可以用下面的命令升级到 v1.1.7。有主题源码改动时，先备份或提交，再更新。站点设置可以统一放在博客根目录的 `_config.morii.yml` 中。

```bash
git -C themes/morii fetch --tags
git -C themes/morii switch --detach v1.1.7
npm --prefix themes/morii ci --omit=dev
```

## 4. 重新生成并检查

```bash
hexo clean
hexo generate
hexo server
```

检查首页、文章和你已启用的功能。搜索弹窗打开时，结果列表可以独立滚动，关闭后可以从原位置继续浏览。已使用相关功能的站点可以再检查以下项目：

- **关于页**。打开 `/about/`，检查头像、技术栈和作品。若已配置追番、地图或赞赏，分别核对图片、链接与弹窗。[关于页配置](/features/pages)
- **文章**。打开一篇含 Mermaid 图表的文章，检查图表预览和 SVG 下载。可用 `article.toc.number: true` 开启目录编号，或在分享面板复制当前章节链接。[文章配置](/config/article) · [图表配置](/config/iteration)
- **首页和侧栏**。现有文章仍使用 `cover` 和 `top_img`。如需为无封面卡片补图，配置 `images.default_cover`。侧栏最近文章默认按更新时间显示 4 篇，可通过 `sidebar.recent_posts` 调整。[封面配置](/config/content) · [侧栏配置](/config/widgets)
- **电影院**。检查片单、已有分集和播放器重试入口。使用 B 站片源时，检查点击后才加载播放器，以及原平台链接可用。[电影院配置](/features/media)

本地生成并验证后，按博客的托管方式重新部署。

## 新版默认配置迁移

本节适用于加入初始化向导后的版本；安装前先确认更新日志。已有 `_config.morii.yml` 的显式设置继续生效，主题不会自动删除账号、改写页面或清理旧数据。

| 配置 | 新的默认行为 | 升级时检查 |
| --- | --- | --- |
| `brand`、`tagline`、`intro` | 沿用博客 `title`、`subtitle`、`description` | 需要独立文字时保留覆盖；`tagline: false` / `intro: false` 隐藏对应文字 |
| `hero.title` | 沿用博客标题与副标题 | 原字符串、两项列表、`0:` / `1:` 写法继续支持 |
| `avatar` | 博客 `avatar`，否则内置图片 | 保留自己的头像路径 |
| `menu` | 首页、文章 | 保留现有完整菜单；新页面可用向导生成 |
| `featured`、`explore`、`social` | 空列表 | 保留自己的卡片与链接 |
| 评论、时钟、电影、Meting | 默认关闭 | 原先只填写地址或 ID、依赖默认开启的配置，补上对应 `enable: true` |
| GitHub 日历 | 未设置用户时关闭 | 配置自己的 `user` 并显式设置 `enable: true`；旧 `githubcalendar` 兼容入口保留 |
| 朋友圈接口、备案、运行时间 | 不预填作者资料；备案与运行时间默认关闭 | 填自己的值并显式开启需要的模块 |
| `clock` 坐标 | 不预填城市与坐标 | 启用后默认按访客 IP 估算城市。只想显示站点天气时设置 `location_mode: fixed` 并填写经纬度 |

如果曾整份复制旧版 `_config.yml` 到个人覆盖文件，里面的示例账号仍会保留。请自行检查并删除不需要的示例；新版默认值不会清空你的显式配置。

先备份、更新主题，手动检查自己的配置即可。需要查看向导的补页建议时，可选运行下面第一条命令；第二条用于检查配置：

```bash
npx hexo morii:init --pages about,categories,tags --dry-run
npx hexo morii:check
```

需要补页时去掉 `--dry-run`。已有配置会另存为建议文件，合并需要的字段后删除建议文件即可；不要将建议文件直接覆盖到原配置。最后重新生成并检查已有页面和服务。
