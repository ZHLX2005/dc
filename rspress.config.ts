import { defineConfig } from '@rspress/core';

export default defineConfig({
  root: 'docs',
  base: '/dc/',
  title: 'DC 技术文档',
  description: '技术文档与研发记录',
  themeConfig: {
    nav: [
      { text: '首页', link: '/' },
      { text: '技术博客', link: '/blog/auth-logic' },
    ],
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
