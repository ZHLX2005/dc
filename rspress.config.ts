import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@rspress/core';

const BLOG_DIR = path.join(process.cwd(), 'docs', 'blog');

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
 * 侧边栏必须显式配置：只要 themeConfig 里写了 nav 或 sidebar，Rspress 就不再自动扫描目录。
 * 这里直接扫描 docs/blog/*.md 生成侧边栏，新增文章不需要再改配置；
 * 想固定顺序就在文章 frontmatter 里写 `order`（小的排前面）。
 */
function scanBlogSidebar() {
  if (!fs.existsSync(BLOG_DIR)) return [];
  return fs
    .readdirSync(BLOG_DIR)
    .filter((name) => name.endsWith('.md') && name !== 'index.md')
    .map((name) => {
      const filePath = path.join(BLOG_DIR, name);
      const { title, order } = readBlogMeta(filePath);
      return { name, title, order, link: `/blog/${name.replace(/\.md$/, '')}` };
    })
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    .map(({ title, link }) => ({ text: title, link }));
}

const blogSidebar = scanBlogSidebar();

export default defineConfig({
  root: 'docs',
  base: '/dc/',
  title: 'DC 技术文档',
  description: '技术文档与研发记录',
  icon: '/favicon.ico',
  logo: '/logo-rounded.svg',
  logoText: 'DC 技术文档',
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
