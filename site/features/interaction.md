# 搜索、社交与评论

这几项可以在博客基本页面正常之后逐个开启。**站内搜索不需要申请服务**；社交链接只需要你自己的主页地址；评论则需要单独部署服务。

## 站内搜索

Morii 构建博客时会生成 `morii-search.json`。打开博客后点击搜索按钮，或按 **Ctrl+K / ⌘K**，即可搜索标题、正文、分类和标签。先写好[第一篇文章](/guide/first-post)，搜索它的标题来验证。

如果不想把文章正文放进索引，在 `_config.morii.yml` 中设置：

```yaml
search:
  content: false
  page_size: 10
```

此时仍能搜索标题、描述、摘要和分类标签；`content: false` 只排除完整正文，不会自动排除文章描述或摘要。未发布文章不会进入索引；加密文章不会把正文写进索引。若线上搜索失败，先尝试直接访问你博客域名下的 `/morii-search.json`，再检查站点的 `url` 和 `root`。部署在子目录时，该地址也需要带上站点前缀。

| 字段 | 默认值 | 作用 |
| --- | --- | --- |
| `search.content` | `true` | 是否把完整文章正文加入搜索索引 |
| `search.page_size` | `10` | 每批展示的搜索结果数量，范围 5–30 |
| `search.snippets_per_article` | `2` | 全部内容搜索时，每篇文章最多显示的命中片段数，范围 1–3 |

同一篇文章在不同位置命中时，结果会在一个条目下显示多处高亮片段。靠得较近的命中会共用同一片段。设为 `1` 可使用单片段预览。

普通页面内容不在当前文章索引范围内。搜索新文章前需要重新生成博客；不要手工修改 `public/morii-search.json`，下次构建会覆盖它。主题自带搜索不需要额外安装第三方搜索插件。

## 添加自己的社交入口

准备好自己的主页地址后，把首次配置中的 `social: false` **替换为**：

```yaml
social:
  - name: GitHub
    icon: github
    url: https://github.com/你的用户名
    description: 在 GitHub 找到我
```

把“你的用户名”换成真实用户名。v1.1.0 的社交列表默认为空，可以从一个账号开始。添加其他账号时，为每项填写 `name`、`icon`、`url`，也可以加上 `description`。`url` 使用完整的 `https://` 或 `http://` 地址。要隐藏整个社交区，使用 `social: false`。

### 字段说明

| 字段 | 必填情况 | 作用 |
| --- | --- | --- |
| `enable` | 可省略 | `false` 时隐藏这一项，重新启用时改为 `true` |
| `name` | 必填 | 平台或入口名称 |
| `icon` | 可选 | 使用内置平台图标 / 标记 |
| `url` | 与 `qrcode` 至少有一个 | 完整的个人主页网址 |
| `qrcode` | 与 `url` 至少有一个 | 二维码图片的站内路径或完整网址 |
| `account` | 可选 | 展示的账号文字 |
| `description` | 可选 | 对入口的说明 |

内置 `icon` 值包括 `github`、`csdn`、`bilibili`、`wechat`、`weibo`、`zhihu`、`douyin`、`xiaohongshu`、`telegram`。不认识的值会退回名称文字标记，并不会自动下载新平台图标。

### GitHub 加微信二维码示例

把二维码图片放到 `source/images/wechat-qr.png`，然后**替换整个已有社交列表**：

```yaml
social:
  - enable: true
    name: GitHub
    icon: github
    url: https://github.com/你的用户名
    qrcode: ''
    account: 你的用户名
    description: 查看我的开源项目
  - enable: true
    name: 微信
    icon: wechat
    url: ''
    qrcode: /images/wechat-qr.png
    account: 你的微信号
    description: 扫码联系我
```

第二项 `url: ''` 很重要：它清除该位置继承的默认 CSDN 地址，避免微信二维码入口还带着旧链接。替换已有项时，也要清空不再需要的 `qrcode`。本例同时写 `enable: true`，方便从先前关闭的项重新启用。

保存并生成后，在作者卡片检查两个入口；二维码先单独打开图片地址，再查看入口的展示效果。

## 开启评论

Morii 支持 **Twikoo** 评论入口。评论需要你自己的 Twikoo 后端；不能沿用主题默认配置里的作者服务地址。先按 [Twikoo 官方部署指南](https://twikoo.js.org/quick-start.html)部署并验证后端，再把 `_config.morii.yml` 中的 `comments` 改为：

```yaml
comments:
  enable: true
  provider: twikoo
  env_id: https://twikoo.example.com
```

`env_id` 具体格式取决于你部署 Twikoo 的方式，按 [Twikoo 前端配置说明](https://twikoo.js.org/frontend.html)填写。评论区默认在接近视口时加载，访客也可以点击「加载评论」提前加载。若某篇文章不想显示评论，可在文章 Front Matter 添加 `comments: false`。如果还没准备好后端，保持 `comments.enable: false`。

### 按这个顺序接入

1. 先完成自己的 Twikoo 后端部署，取得环境标识或服务地址。
2. 把示例的 `https://twikoo.example.com` 换成真实值。它是占位地址，不能直接使用。
3. 使用 Twikoo 时保持 `provider: twikoo`。使用 Waline 时参阅[增强配置说明](/config/iteration)。
4. 在一篇文章中删除 `comments: false` 或改为 `comments: true`。
5. 重新生成，打开**这篇文章**，点击“加载评论”，确认表单能正常出现。

不要把管理密码、访问密钥写进 `env_id`，该值会出现在网页里。如果评论区尚未加载，可点击「加载评论」。

| 现象 | 检查方法 |
| --- | --- |
| 完全没有评论区域 | 全局开关、`provider`、文章 / 页面 `comments` 是否正确 |
| 首页没有评论 | 首页、归档、分类、标签等列表页面本来就不展示该评论区域 |
| 有按钮，点击后失败 | 浏览器能否访问评论脚本和后端，后端地址是否填错 |
| 新评论没出现 | 查看评论服务的审核设置和后端状态 |
| 修改后仍连接旧服务 | 检查生成页面、平台构建和浏览器缓存 |

## 哪些页面显示评论？

Twikoo 和 Waline 共用同一套规则。全站关闭时，单页无法开启评论。全站开启后，文章、留言板（`/comments/`）、友链（`type: link`）和即刻（`type: essay`）默认显示评论。相册、相册详情、游戏厅和其他功能页默认关闭。

在文章或独立页面的 Front Matter 中写 `comments: true` 可开启评论，写 `comments: false` 可关闭。已有页面的显式设置会保留。使用自定义路径的留言板可以直接写 `comments: true`。首页和归档等列表模板不提供评论区。侧栏的最新评论单独控制。

## 留言板怎么创建？

在博客根目录运行：

```bash
hexo new page comments
```

将 `source/comments/index.md` 写成下面的内容，并确保全局评论服务已可用：

```markdown
---
title: 留言板
comments: true
comments_load: immediate
---

欢迎留言，分享你的想法。
```

用 `comments.load_mode` 设置全站默认加载方式。页面或文章可用 Front Matter 的 `comments_load` 覆盖，对 Twikoo 和 Waline 均有效。

- `viewport`（默认）在评论区接近视口时加载。浏览器不支持视口检测时，保留手动按钮。
- `immediate` 在页面打开后加载，适合留言板。
- `manual` 等访客点击「加载评论」后再请求评论组件。

加载失败后可以点击重试。全局评论关闭或页面为 `comments: false` 时，不会显示评论区。

直接访问 `/comments/` 检查，确认正常后再把链接加入[菜单或探索入口](/features/customization)。创建文件和添加菜单是两个步骤。

新增的搜索分片、阅读中控台、Waline 与最新评论配置见[增强配置说明](/config/iteration)。
