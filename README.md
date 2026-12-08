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

在 `docs/blog/` 下新建 `.md` 文件，然后在 `rspress.config.ts` 的 `themeConfig.sidebar` 里加一条即可。

在线地址：https://ZHLX2005.github.io/dc/
