/**
 * 标题自动编号：给一、二级标题（可配置层级）自动加「一、」「（一）」这类前缀。
 *
 * 为什么拆成 remark + rehype 两个插件：
 * - Rspress 的目录（右侧 Outline）来自 remark 阶段写入的 pageMeta.toc，
 *   所以 TOC 的编号必须在 remark 阶段改；
 * - 正文标题的 id（锚点）由 Rspress 的 rehypeHeaderAnchor 根据原始标题文本生成，
 *   如果在 remark 阶段改标题文本，锚点会跟着变、旧链接会失效。
 *   所以在 rehype 阶段（headerAnchor 之后）才往标题里插编号文本，id 保持不变。
 *
 * remark 阶段把整页的编号计划（labels）写进 file.data，rehype 阶段直接复用，
 * 保证正文标题与右侧目录的编号完全一致。
 *
 * 默认行为：
 * - 只给 1、2 级标题编号（levels: [1, 2]）；
 * - 文档标题（与页面 title 相同的那条首个 H1）不编号，编号从正文第一节开始；
 * - 已经手写编号的文档（如「一、源码」）整页跳过，避免两种编号混排；
 * - 空标题不编号。
 * 单篇文章可用 frontmatter 的 `headingNumber: true / false` 覆盖全局开关。
 */

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CN_VALUES = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** 1 → 一，10 → 十，11 → 十一，21 → 二十一，105 → 一百零五，110 → 一百一十 */
export function toChineseNumber(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 10) return CN_DIGITS[n];
  if (n < 20) return `十${n % 10 ? CN_DIGITS[n % 10] : ''}`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    return `${CN_DIGITS[tens]}十${ones ? CN_DIGITS[ones] : ''}`;
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    if (!rest) return `${CN_DIGITS[hundreds]}百`;
    // 10~19 在百位后读作「一百一十」，不是「一百十」
    const restText =
      rest < 10 ? `零${CN_DIGITS[rest]}` : rest < 20 ? `一${toChineseNumber(rest)}` : toChineseNumber(rest);
    return `${CN_DIGITS[hundreds]}百${restText}`;
  }
  if (n < 10000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    if (!rest) return `${CN_DIGITS[thousands]}千`;
    const restText = rest < 100 ? `零${toChineseNumber(rest)}` : toChineseNumber(rest);
    return `${CN_DIGITS[thousands]}千${restText}`;
  }
  return String(n);
}

/** 一 → 1，十 → 10，二十一 → 21，一百零五 → 105；解析不了返回 0 */
export function parseChineseNumber(text) {
  if (!text) return 0;
  if (/^\d+$/.test(text)) return Number(text);
  let total = 0;
  let number = 0;
  for (const ch of text) {
    if (ch === '百') {
      total += (number || 1) * 100;
      number = 0;
    } else if (ch === '千') {
      total += (number || 1) * 1000;
      number = 0;
    } else if (ch === '十') {
      total += (number || 1) * 10;
      number = 0;
    } else if (ch in CN_VALUES) {
      number = CN_VALUES[ch];
    } else {
      return 0;
    }
  }
  return total + number;
}

/** 默认编号样式：一级「一、」，二级「（一）」，三级「1.」，四级「（1）」 */
export function defaultFormat(depth, n) {
  if (depth === 1) return `${toChineseNumber(n)}、`;
  if (depth === 2) return `（${toChineseNumber(n)}）`;
  if (depth === 4) return `（${n}）`;
  return `${n}. `;
}

/** 识别标题里已经手写的编号，返回编号值（识别不到返回 0） */
export function matchLeadingNumber(text) {
  if (!text) return 0;
  const chinese = text.match(/^\s*([一二三四五六七八九十百]+)\s*[、.．]/);
  if (chinese) return parseChineseNumber(chinese[1]);
  const chineseParen = text.match(/^\s*[（(]\s*([一二三四五六七八九十百]+)\s*[）)]/);
  if (chineseParen) return parseChineseNumber(chineseParen[1]);
  const arabic = text.match(/^\s*(\d+(?:\.\d+)*)\s*[、.．)）]/);
  if (arabic) return Number(arabic[1].split('.')[0]);
  return 0;
}

/** 去掉 markdown 行内标记与空白并统一大小写，仅用于文本比对 */
export function normalizeText(text) {
  return String(text ?? '')
    .replace(/`/g, '')
    .replace(/\*\*|__|\*|_|~~/g, '')
    .replace(/\s+/g, '')
    .toLowerCase()
    .trim();
}

/** 本页是否已经手写了编号（只看参与编号的层级） */
export function hasManualNumbering(headings, levels = [1, 2]) {
  return headings.some(({ depth, text }) => levels.includes(depth) && matchLeadingNumber(text) > 0);
}

/**
 * 按文档顺序给标题分配编号前缀。
 * @param {{ depth: number, text: string }[]} headings
 * @param {{
 *   levels?: number[],
 *   format?: (depth: number, n: number) => string,
 *   skipTitle?: boolean,
 *   title?: string,
 * }} [options]
 * @returns {(string | null)[]} 与 headings 一一对应，null 表示该标题不加编号
 */
export function computeHeadingLabels(headings, options = {}) {
  const levels = options.levels ?? [1, 2];
  const format = options.format ?? defaultFormat;
  const skipTitle = options.skipTitle ?? true;
  const title = options.title ?? '';
  const counters = new Map(levels.map((depth) => [depth, 0]));
  // 文档标题：只可能是文档里的第一条 H1，且文本与页面 title 相同
  const titleHeading =
    skipTitle && headings[0]?.depth === 1 && normalizeText(headings[0].text) === normalizeText(title)
      ? headings[0]
      : null;

  return headings.map((heading) => {
    const { depth, text } = heading;
    if (heading === titleHeading) return null;
    if (!levels.includes(depth)) return null;
    // 空标题不编号，也不占号
    if (!normalizeText(text)) return null;
    // 进入更浅的标题时，把更深的计数器归零（二级编号按所属一级标题重新从「（一）」开始）
    for (const level of levels) {
      if (level > depth) counters.set(level, 0);
    }
    const next = (counters.get(depth) ?? 0) + 1;
    counters.set(depth, next);
    return format(depth, next);
  });
}

function resolveEnabled(frontmatterValue, options) {
  if (typeof frontmatterValue === 'boolean') return frontmatterValue;
  return options.enabled ?? true;
}

function collectMdastHeadings(tree) {
  const headings = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'heading' && typeof node.depth === 'number') headings.push(node);
    if (Array.isArray(node.children)) node.children.forEach(walk);
  };
  walk(tree);
  return headings;
}

function mdastText(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text' || node.type === 'inlineCode') return node.value ?? '';
  if (Array.isArray(node.children)) return node.children.map(mdastText).join('');
  return '';
}

/** 去掉 Rspress 的自定义锚点标记 `{#id}`，与 parseToc / rehypeHeaderAnchor 的文本保持一致 */
function stripCustomId(text) {
  return String(text ?? '').replace(/\\?\{#.*?\}/g, '').trim();
}

function isHeaderAnchor(node) {
  if (!node || node.type !== 'element' || node.tagName !== 'a') return false;
  const className = node.properties?.className;
  const classes = Array.isArray(className) ? className : String(className ?? '').split(/\s+/);
  return classes.includes('rp-header-anchor');
}

function hastText(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') return node.value ?? '';
  if (node.type === 'element' && isHeaderAnchor(node)) return '';
  if (Array.isArray(node.children)) return node.children.map(hastText).join('');
  return '';
}

/** 按 options 生成整页编号计划；remark 与 rehype 共用同一套判定 */
function buildPlan(headings, options, title) {
  const levels = options.levels ?? [1, 2];
  if ((options.skipNumbered ?? true) && hasManualNumbering(headings, levels)) {
    return { active: false, labels: headings.map(() => null) };
  }
  return {
    active: true,
    labels: computeHeadingLabels(headings, { ...options, levels, title }),
  };
}

/**
 * remark 阶段：给 pageMeta.toc 的条目加编号前缀（右侧目录）。
 * 不改标题文本，避免影响 pageMeta.title 与锚点；整页编号计划写进 file.data 供 rehype 阶段复用。
 */
export function remarkHeadingNumbering(options = {}) {
  const data = this.data();
  return (tree, file) => {
    const pageMeta = data.pageMeta ?? (data.pageMeta = {});
    const frontmatter = pageMeta.frontmatter ?? {};
    const headings = collectMdastHeadings(tree).map((node) => ({
      depth: node.depth,
      text: stripCustomId(mdastText(node)),
    }));
    // 页面标题：frontmatter.title 优先，否则取正文第一个 H1（与 Rspress 的 pageMeta.title 一致）
    const title = String(frontmatter.title ?? '').trim() || headings.find((h) => h.depth === 1)?.text || '';

    const enabled = resolveEnabled(frontmatter.headingNumber, options);
    const plan = enabled
      ? buildPlan(headings, options, title)
      : { active: false, labels: headings.map(() => null) };

    if (file) {
      file.data ??= {};
      file.data.headingNumbering = { active: plan.active, labels: plan.labels, title };
    }
    if (!plan.active) return;

    const numbered = headings
      .map((heading, index) => ({ ...heading, label: plan.labels[index] }))
      .filter((heading) => heading.depth >= 2 && heading.depth <= 4);

    const toc = pageMeta.toc;
    if (!Array.isArray(toc)) return;
    // parseToc 只收录顶层的 2~4 级标题，而且会保留 `**` 等行内标记；
    // 这里按文本顺序做宽松匹配（去掉行内标记后比对），避免嵌套标题造成下标错位。
    let cursor = 0;
    toc.forEach((item) => {
      const target = normalizeText(item.text);
      for (let i = cursor; i < numbered.length; i += 1) {
        if (normalizeText(numbered[i].text) === target) {
          const label = numbered[i].label;
          cursor = i + 1;
          if (label) item.text = `${label}${item.text}`;
          break;
        }
      }
    });
  };
}

/**
 * rehype 阶段：把编号插进正文标题（在 Rspress 生成锚点之后），锚点 id 不变。
 */
export function rehypeHeadingNumbering(options = {}) {
  return (tree, file) => {
    const state = file?.data?.headingNumbering;
    if (state && !state.active) return;
    if (!state && options.enabled === false) return;

    const headings = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'element' && /^h[1-6]$/.test(node.tagName)) headings.push(node);
      if (Array.isArray(node.children)) node.children.forEach(walk);
    };
    walk(tree);

    let labels = state?.labels;
    if (!Array.isArray(labels) || labels.length !== headings.length) {
      // remark 阶段没留下计划（或标题数量对不上）时本地重算，规则保持一致
      const texts = headings.map((node) => ({
        depth: Number(node.tagName[1]),
        text: stripCustomId(hastText(node)),
      }));
      labels = buildPlan(texts, options, state?.title ?? '').labels;
    }

    headings.forEach((node, index) => {
      const label = labels[index];
      if (!label) return;
      if (!Array.isArray(node.children)) node.children = [];
      const anchorIndex = node.children.findIndex(isHeaderAnchor);
      node.children.splice(anchorIndex >= 0 ? anchorIndex + 1 : 0, 0, {
        type: 'text',
        value: label,
      });
    });
  };
}

export default remarkHeadingNumbering;
