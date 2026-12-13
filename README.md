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

在 `docs/blog/` 下新建 `.md` 文件即可，侧边栏会自动收录——`rspress.config.ts` 会扫描 `docs/blog/*.md` 生成侧边栏，标题取 frontmatter 的 `title`（没有就取正文第一个 `#` 标题，再没有就用文件名）。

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

## 站点图标

`docs/public/` 下有 LOGO 全套（`logo.svg` / `logo-rounded.svg` / `logo.png` / `favicon*.png` / `favicon.ico`），由 nx-ft 的 `logo gen dc --scheme klein` 生成，配色为克莱因蓝底 `#002EA6` + 亮黄字 `#FFE76F`。换色重新生成即可：

```bash
nx-ft logo gen dc --scheme klein --out docs/public --force
```

在线地址：https://zhlx2005.github.io/dc/
