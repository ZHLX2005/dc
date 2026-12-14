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
    └── attch-md1.md         → /blog/gc和内存管理/attch-md1
```

- 与文章同名的目录里的 `.md` 是这篇文章的**子文档（附件）**，不会进顶层文章列表，而是折叠挂在文章条目下面（由 `scanBlogSidebar()` 扫描）。
- 正文里用普通相对链接引用：`[attch-md1](./gc和内存管理/attch-md1.md)`。Rspress 会把 `.md` 相对链接解析成路由，并在构建时做死链检查。
- 子文档顶部可以放 `:::info` 容器写一句回链，说明它只是参考附件。
- Obsidian 的 `[[...]]` / `![[...]]` 语法 Rspress 不认，会按纯文本渲染；站内链接和图片请用标准 Markdown 写法。

## 站点图标

`docs/public/` 下有 LOGO 全套（`logo.svg` / `logo-rounded.svg` / `logo.png` / `favicon*.png` / `favicon.ico`），由 nx-ft 的 `logo gen dc --scheme klein` 生成，配色为克莱因蓝底 `#002EA6` + 亮黄字 `#FFE76F`。换色重新生成即可：

```bash
nx-ft logo gen dc --scheme klein --out docs/public --force
```

在线地址：https://zhlx2005.github.io/dc/
