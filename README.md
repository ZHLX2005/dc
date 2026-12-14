# dc

基于 Rspress 的技术文档 / 博客站点，部署在 GitHub Pages。

## 本地开发

```bash
npm install
npm run dev
```

## 构建

```bash
npm run build
```

产物在 `doc_build/`。

## 新增文章

在 `docs/blog/` 下新建 `.md` 文件即可，侧边栏会自动收录——`rspress.config.ts` 会扫描 `docs/blog/` 顶层的 `.md` 生成侧边栏，标题取 frontmatter 的 `title`（没有就取正文第一个 `#` 标题，再没有就用文件名）。

Rspress 本身不会自动生成侧边栏：只要 `themeConfig` 里配置了 `nav` 或 `sidebar`，它就不再扫描目录。所以本站用配置里的 `scanBlogSidebar()` 显式扫描，替代自动生成。

文章顺序按 frontmatter 的 `order` 升序（小的在前），没写 `order` 的排在最后、按文件名排。例如：

```markdown
---
title: 插件系统和运行时沙箱
description: wasm、执行引擎与插件跨语言桥接的研发记录
order: 2
---
```

图片放在 `docs/blog/assets/` 下，用相对路径引用：`![](./assets/xxx.png)`；站点级静态文件（favicon、LOGO）放 `docs/public/`。

## 附件 / 子文档

Rspress 没有专门的「附件」语法——附件就是层级更低的独立页面。本站沿用 Rspress 的同名目录约定：

```
docs/blog/
├── gc和内存管理.md          → /blog/gc和内存管理
└── gc和内存管理/
    └── SIL.md               → /blog/gc和内存管理/SIL
```

- 与文章同名的目录里的 `.md` 是这篇文章的**子文档（附件）**，不会进顶层文章列表，而是折叠挂在文章条目下面（由 `scanBlogSidebar()` 扫描）。
- 正文里用普通相对链接引用：`[SIL](./gc和内存管理/SIL.md)`。Rspress 会把 `.md` 相对链接解析成路由，并在构建时做死链检查。
- 子文档顶部可以放 `:::info` 容器写一句回链，说明它只是参考附件。
- Obsidian 的 `[[...]]` / `![[...]]` 语法 Rspress 不认，会按纯文本渲染；站内链接和图片请用标准 Markdown 写法。

## 标题自动编号

`plugins/heading-numbering.mjs` 给标题自动加「一、」「（一）」这类前缀，正文标题与右侧目录同步。开关在 `rspress.config.ts` 的 `HEADING_NUMBERING`（当前默认**开启**）：

```ts
const HEADING_NUMBERING = {
  enabled: true,    // 全站开关
  levels: [1, 2],   // 参与编号的标题层级
  skipNumbered: true, // 文档里已手写编号（如「一、源码」）就整页跳过，避免两种编号混排
};
```

规则：

- 一级标题「一、」，二级标题「（一）」；二级编号在每个一级标题下重新从「（一）」开始。
- 文档标题（与页面 `title` 相同的那条首个 H1）不编号，编号从正文第一节开始。
- 空标题不编号、也不占号。
- 锚点 id 保持不变——编号是在 Rspress 生成锚点之后才插进标题的，旧链接不会失效。
- 单篇文章可用 frontmatter 覆盖全局开关：`headingNumber: true` / `headingNumber: false`。

实现上拆成两个插件：`remarkHeadingNumbering` 负责改目录数据（TOC 来自 remark 阶段的 `pageMeta.toc`），`rehypeHeadingNumbering` 负责改正文标题（必须在 rehype 阶段、Rspress 生成锚点之后），两者共用同一份编号计划，所以目录和正文不会对不上。

单测：`npm test`（`node --test`，覆盖中文数字互转、编号分配、手写编号跳过、TOC/正文一致性）。

## 站点图标

`docs/public/` 下有 LOGO 全套（`logo.svg` / `logo-rounded.svg` / `logo.png` / `favicon*.png` / `favicon.ico`），由 nx-ft 的 `logo gen dc --scheme klein` 生成，配色为克莱因蓝底 `#002EA6` + 亮黄字 `#FFE76F`。换色重新生成即可：

```bash
nx-ft logo gen dc --scheme klein --out docs/public --force
```

在线地址：https://zhlx2005.github.io/dc/
