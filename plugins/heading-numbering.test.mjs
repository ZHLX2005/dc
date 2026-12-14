import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeHeadingLabels,
  defaultFormat,
  hasManualNumbering,
  matchLeadingNumber,
  normalizeText,
  parseChineseNumber,
  rehypeHeadingNumbering,
  remarkHeadingNumbering,
  toChineseNumber,
} from './heading-numbering.mjs';

describe('中文数字转换', () => {
  it('toChineseNumber 覆盖个位到千位', () => {
    const cases = [
      [1, '一'],
      [9, '九'],
      [10, '十'],
      [11, '十一'],
      [20, '二十'],
      [21, '二十一'],
      [99, '九十九'],
      [100, '一百'],
      [105, '一百零五'],
      [110, '一百一十'],
      [120, '一百二十'],
      [1000, '一千'],
    ];
    for (const [n, expected] of cases) assert.equal(toChineseNumber(n), expected, String(n));
  });

  it('parseChineseNumber 与 toChineseNumber 互逆', () => {
    for (const n of [1, 5, 10, 11, 20, 21, 99, 100, 105, 110, 120, 250, 999]) {
      assert.equal(parseChineseNumber(toChineseNumber(n)), n, String(n));
    }
    assert.equal(parseChineseNumber('abc'), 0);
    assert.equal(parseChineseNumber(''), 0);
  });

  it('matchLeadingNumber 识别已有手写编号', () => {
    assert.equal(matchLeadingNumber('一、源码'), 1);
    assert.equal(matchLeadingNumber('（二）小节'), 2);
    assert.equal(matchLeadingNumber('(三) 小节'), 3);
    assert.equal(matchLeadingNumber('3. 安装'), 3);
    assert.equal(matchLeadingNumber('2.1 细节'), 2);
    assert.equal(matchLeadingNumber('十二、收尾'), 12);
    assert.equal(matchLeadingNumber('普通标题'), 0);
  });

  it('normalizeText 去掉行内标记与空白', () => {
    assert.equal(normalizeText('**ARC**（自动引用计数）。'), 'arc（自动引用计数）。');
    assert.equal(normalizeText('  `-O` 优化 '), '-o优化');
  });
});

describe('computeHeadingLabels', () => {
  const headings = [
    { depth: 1, text: '程序对象序列化' },
    { depth: 2, text: 'java的闭包' },
    { depth: 2, text: 'go的闭包' },
    { depth: 3, text: '不编号的三级' },
    { depth: 1, text: '栈上分配' },
    { depth: 2, text: '指针' },
  ];

  it('一级「一、」、二级「（一）」，二级随一级重置', () => {
    assert.deepEqual(computeHeadingLabels(headings), ['一、', '（一）', '（二）', null, '二、', '（一）']);
  });

  it('支持自定义层级与样式', () => {
    assert.deepEqual(computeHeadingLabels(headings, { levels: [1, 2, 3], format: (d, n) => `[${d}-${n}]` }), [
      '[1-1]',
      '[2-1]',
      '[2-2]',
      '[3-1]',
      '[1-2]',
      '[2-1]',
    ]);
  });

  it('文档标题（首条 H1 且等于页面 title）不编号也不占号', () => {
    const withTitle = [{ depth: 1, text: 'gc和内存管理' }, ...headings];
    assert.deepEqual(computeHeadingLabels(withTitle, { title: 'gc和内存管理' }), [
      null,
      '一、',
      '（一）',
      '（二）',
      null,
      '二、',
      '（一）',
    ]);
    // 关掉 skipTitle 时标题也参与编号
    assert.equal(computeHeadingLabels(withTitle, { title: 'gc和内存管理', skipTitle: false })[0], '一、');
    // title 与正文 H1 不同时，正文 H1 照常编号
    assert.equal(computeHeadingLabels(withTitle, { title: '别的标题' })[0], '一、');
  });

  it('空标题不编号也不占号', () => {
    assert.deepEqual(
      computeHeadingLabels([
        { depth: 2, text: '甲' },
        { depth: 2, text: '' },
        { depth: 2, text: '乙' },
      ]),
      ['（一）', null, '（二）'],
    );
  });

  it('默认样式：一级中文顿号、二级中文括号、三级阿拉伯数字', () => {
    assert.equal(defaultFormat(1, 3), '三、');
    assert.equal(defaultFormat(2, 3), '（三）');
    assert.equal(defaultFormat(3, 3), '3. ');
    assert.equal(defaultFormat(4, 3), '（3）');
  });
});

describe('手写编号检测', () => {
  it('只看参与编号的层级', () => {
    assert.equal(hasManualNumbering([{ depth: 2, text: '一、源码' }]), true);
    assert.equal(hasManualNumbering([{ depth: 3, text: '一、源码' }]), false);
    assert.equal(hasManualNumbering([{ depth: 1, text: '普通标题' }]), false);
  });
});

function makeMdast(items) {
  return {
    type: 'root',
    children: items.map(([depth, text]) => ({
      type: 'heading',
      depth,
      children: text ? [{ type: 'text', value: text }] : [],
    })),
  };
}

function runRemark(tree, pageMeta, options = { enabled: true, levels: [1, 2] }) {
  const ctx = { data: () => ({ pageMeta }) };
  const file = { data: {} };
  remarkHeadingNumbering.call(ctx, options)(tree, file);
  return file;
}

describe('remarkHeadingNumbering', () => {
  it('只给 TOC 加编号，不改标题文本、不写 pageMeta.title', () => {
    const toc = [
      { id: 'a', text: 'java的闭包', depth: 2 },
      { id: 'b', text: 'go的闭包', depth: 2 },
    ];
    const pageMeta = { title: '', toc, frontmatter: {} };
    const tree = makeMdast([[1, '匿名内部类'], [2, 'java的闭包'], [2, 'go的闭包']]);
    const file = runRemark(tree, pageMeta);

    assert.equal(file.data.headingNumbering.active, true);
    assert.deepEqual(
      toc.map((item) => item.text),
      ['（一）java的闭包', '（二）go的闭包'],
    );
    assert.equal(tree.children[0].children[0].value, '匿名内部类');
    assert.equal(pageMeta.title, '');
  });

  it('frontmatter.title 对应的 H1 不编号', () => {
    const toc = [{ id: 'a', text: 'java的闭包', depth: 2 }];
    const pageMeta = { title: '', toc, frontmatter: { title: 'gc和内存管理' } };
    const tree = makeMdast([[1, 'gc和内存管理'], [1, '匿名内部类'], [2, 'java的闭包']]);
    const file = runRemark(tree, pageMeta);
    assert.deepEqual(file.data.headingNumbering.labels, [null, '一、', '（一）']);
  });

  it('已手写编号的文档整页跳过', () => {
    const toc = [
      { id: 'a', text: '一、源码', depth: 2 },
      { id: 'b', text: '小结', depth: 2 },
    ];
    const pageMeta = { title: '', toc, frontmatter: {} };
    const tree = makeMdast([[2, '一、源码'], [2, '小结']]);
    const file = runRemark(tree, pageMeta);
    assert.equal(file.data.headingNumbering.active, false);
    assert.deepEqual(
      toc.map((item) => item.text),
      ['一、源码', '小结'],
    );
  });

  it('frontmatter 的 headingNumber 可覆盖全局开关', () => {
    const toc = [{ id: 'a', text: 'java的闭包', depth: 2 }];
    const offMeta = { title: '', toc, frontmatter: { headingNumber: false } };
    assert.equal(runRemark(makeMdast([[1, 'x'], [2, 'java的闭包']]), offMeta).data.headingNumbering.active, false);

    const onToc = [{ id: 'a', text: 'java的闭包', depth: 2 }];
    const onMeta = { title: '', toc: onToc, frontmatter: { headingNumber: true } };
    const file = runRemark(makeMdast([[1, 'x'], [2, 'java的闭包']]), onMeta, { enabled: false, levels: [1, 2] });
    assert.equal(file.data.headingNumbering.active, true);
    assert.deepEqual(
      onToc.map((item) => item.text),
      ['（一）java的闭包'],
    );
  });

  it('TOC 与标题数量不一致时按文本宽松匹配', () => {
    // 文档里有一个嵌套在引用块里的标题没进 TOC
    const toc = [
      { id: 'a', text: '甲', depth: 2 },
      { id: 'c', text: '丙', depth: 2 },
    ];
    const pageMeta = { title: '', toc, frontmatter: {} };
    const tree = makeMdast([[2, '甲'], [2, '乙'], [2, '丙']]);
    runRemark(tree, pageMeta);
    assert.deepEqual(
      toc.map((item) => item.text),
      ['（一）甲', '（三）丙'],
    );
  });
});

function hastHeading(depth, id, text) {
  return {
    type: 'element',
    tagName: `h${depth}`,
    properties: { id, className: ['rp-toc-include'] },
    children: [
      {
        type: 'element',
        tagName: 'a',
        properties: { className: ['rp-header-anchor', 'rp-link'] },
        children: [{ type: 'text', value: '#' }],
      },
      { type: 'text', value: text },
    ],
  };
}

describe('rehypeHeadingNumbering', () => {
  it('编号插在锚点之后，id 保持不变', () => {
    const tree = {
      type: 'root',
      children: [hastHeading(1, 'a', '匿名内部类'), hastHeading(2, 'b', 'java的闭包'), hastHeading(2, 'c', 'go的闭包')],
    };
    const file = { data: { headingNumbering: { active: true, labels: ['一、', '（一）', '（二）'] } } };
    rehypeHeadingNumbering({ enabled: true, levels: [1, 2] })(tree, file);

    assert.equal(tree.children[0].properties.id, 'a');
    assert.equal(tree.children[1].properties.id, 'b');
    assert.equal(
      tree.children[0].children.map((child) => child.value ?? child.children?.[0]?.value).join(''),
      '#一、匿名内部类',
    );
    assert.equal(tree.children[1].children[1].value, '（一）');
    assert.equal(tree.children[2].children[1].value, '（二）');
  });

  it('remark 判定本页关闭时不改正文', () => {
    const tree = { type: 'root', children: [hastHeading(2, 'b', 'java的闭包')] };
    rehypeHeadingNumbering({ enabled: true, levels: [1, 2] })(tree, {
      data: { headingNumbering: { active: false } },
    });
    assert.equal(tree.children[0].children.length, 2);
  });

  it('没有 remark 状态时按 options.enabled 决定', () => {
    const tree = { type: 'root', children: [hastHeading(2, 'b', 'java的闭包')] };
    rehypeHeadingNumbering({ enabled: false })(tree, { data: {} });
    assert.equal(tree.children[0].children.length, 2);
  });

  it('编号计划长度对不上时本地重算', () => {
    const tree = { type: 'root', children: [hastHeading(2, 'b', 'java的闭包')] };
    rehypeHeadingNumbering({ enabled: true, levels: [1, 2] })(tree, {
      data: { headingNumbering: { active: true, labels: [null, '（一）'], title: '' } },
    });
    assert.equal(tree.children[0].children[1].value, '（一）');
  });
});
