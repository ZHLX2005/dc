import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@rspress/core';
import { remarkHeadingNumbering, rehypeHeadingNumbering } from './plugins/heading-numbering.mjs';

const BLOG_DIR = path.join(process.cwd(), 'docs', 'blog');
const DOC_EXT = /\.mdx?$/;

/** 取文章标题与排序权重：frontmatter 的 title / order 优先，其次正文第一个 H1，最后退回文件名 */
function readBlogMeta(filePath: string) {
  const source = fs.readFileSync(filePath, 'utf-8');
  const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const pick = (key: string) =>
    frontmatter
      .match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))?.[1]
      .trim()
      .replace(/^['"]|['"]$/g, '');
  const firstHeading = source.match(/^#\s+(.+)$/m)?.[1].trim();
  const order = Number(pick('order'));
  return {
    title: pick('title') || firstHeading || path.basename(filePath, '.md'),
    order: Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER,
  };
}

/**
 * 扫一篇文章的附件目录：与文章同名的子目录（如 gc和内存管理/）里的文档是这篇文章的子文档。
 * 这沿用 Rspress 自己的目录约定——`foo.md` 与 `foo/` 同名时，`foo/` 下的页面挂在 `foo` 下面，
 * 路由也天然低一层：/blog/foo/bar。附件不会出现在顶层文章列表里。
 */
function scanAttachments(dirPath: string, routeBase: string) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && DOC_EXT.test(entry.name) && !/^index\.mdx?$/.test(entry.name),
    )
    .map((entry) => {
      const filePath = path.join(dirPath, entry.name);
      const { title, order } = readBlogMeta(filePath);
      return {
        name: entry.name,
        title,
        order,
        link: `${routeBase}/${entry.name.replace(DOC_EXT, '')}`,
      };
    })
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    .map(({ title, link }) => ({ text: title, link }));
}

/**
 * 侧边栏必须显式配置：只要 themeConfig 里写了 nav 或 sidebar，Rspress 就不再自动扫描目录。
 * 这里直接扫描 docs/blog 下的顶层 .md 生成侧边栏，新增文章不需要再改配置；
 * 与文章同名的子目录作为该文章的子文档（附件），折叠挂在文章条目下面。
 * 想固定顺序就在 frontmatter 里写 `order`（小的排前面）。
 */
function scanBlogSidebar() {
  if (!fs.existsSync(BLOG_DIR)) return [];
  return fs
    .readdirSync(BLOG_DIR, { withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && DOC_EXT.test(entry.name) && !/^index\.mdx?$/.test(entry.name),
    )
    .map((entry) => {
      const filePath = path.join(BLOG_DIR, entry.name);
      const { title, order } = readBlogMeta(filePath);
      const baseName = entry.name.replace(DOC_EXT, '');
      const routeBase = `/blog/${baseName}`;
      return {
        name: entry.name,
        title,
        order,
        routeBase,
        items: scanAttachments(path.join(BLOG_DIR, baseName), routeBase),
      };
    })
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    .map(({ title, routeBase, items }) =>
      items.length > 0
        ? { text: title, link: routeBase, collapsible: true, collapsed: false, items }
        : { text: title, link: routeBase },
    );
}

const blogSidebar = scanBlogSidebar();

/**
 * 标题自动编号（默认开启）。
 * 打开后：一级标题加「一、」，二级标题加「（一）」，目录同步带编号。
 * 单篇文章可用 frontmatter 的 `headingNumber: true / false` 覆盖。
 * 锚点 id 保持原样，旧链接不会失效。
 */
const HEADING_NUMBERING = {
  enabled: true,
  levels: [1, 2],
  skipNumbered: true,
};

export default defineConfig({
  root: 'docs',
  base: '/dc/',
  title: 'DC 技术文档',
  description: '技术文档与研发记录',
  icon: '/favicon.ico',
  logo: '/logo-rounded.svg',
  logoText: 'DC 技术文档',
  markdown: {
    remarkPlugins: [[remarkHeadingNumbering, HEADING_NUMBERING]],
    rehypePlugins: [[rehypeHeadingNumbering, HEADING_NUMBERING]],
  },
  themeConfig: {
    nav: [
      { text: '首页', link: '/' },
      { text: '技术博客', link: blogSidebar[0]?.link ?? '/blog/' },
    ],
    sidebar: {
      '/blog/': [
        {
          text: '技术博客',
          items: blogSidebar,
        },
      ],
    },
    editLink: {
      docRepoBaseUrl: 'https://github.com/ZHLX2005/dc/edit/main/docs',
    },
    socialLinks: [
      { icon: 'github', mode: 'link', content: 'https://github.com/ZHLX2005/dc' },
    ],
    footer: {
      message: 'DC · 技术文档',
    },
  },
});
