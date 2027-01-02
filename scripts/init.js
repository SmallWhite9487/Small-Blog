// ===== 初始化 =====
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parseArticleHead, applyArticleHead } = require('../assets/js/article-head');
const { parseMomentHead } = require('../assets/js/moment-head');

const root = path.resolve(__dirname, '..');
const postsDir = path.join(root, 'Articles');
const files = fs.readdirSync(postsDir)
  .filter(file => file.endsWith('.md') || file.endsWith('.html'))
  .sort()
  .reverse();

// ===== 生成文章列表 =====
const posts = files.map(file => {
  let name = file;
  let priority = 0;
  let secret = false;
  let rssTitleVisible = false;
  let tag;
  while ((tag = /^\[(T[1-3]?|\*?S)\]/.exec(name))) {
    if (tag[1] === 'S' || tag[1] === '*S') {
      secret = true;
      if (tag[1] === '*S') rssTitleVisible = true;
    } else {
      const level = tag[1] === 'T' ? 1 : Number(tag[1].slice(1));
      priority = Math.max(priority, 4 - level);
    }
    name = name.slice(tag[0].length);
  }
  const pinned = priority > 0;
  // 1. 以去除日期和副檔名的檔名作為標題
  const title = name.replace(/\.(md|html)$/, '').replace(/^\d{4}-\d{2}-\d{2}[-_\s]+/, '');

  // 2. 提取日期
  const dateMatch = name.match(/^(\d{4}-\d{2}-\d{2})/);
  const date = dateMatch ? dateMatch[1] : '';

  // ===== 初始化日期 =====
  const post = {
    file: `Articles/${file}`,
    title,
    date,
    pinned,
    priority,
    secret,
    ...(rssTitleVisible ? { rssTitleVisible: true } : {})
  };
  const source = fs.readFileSync(path.join(postsDir, file), 'utf8');
  return applyArticleHead(post, parseArticleHead(source).metadata);
});

const momentsDir = path.join(root, 'Moments');
const moments = (fs.existsSync(momentsDir) ? fs.readdirSync(momentsDir) : [])
  .filter(file => file.toLowerCase().endsWith('.md')).sort().map(file => {
    const prefixes = /^(?:(?:\[(?:T[1-3]?|\*?S)\]))*/.exec(file)[0];
    const tags = [...prefixes.matchAll(/\[(T[1-3]?|\*?S)\]/g)].map(match => match[1]);
    const priority = Math.max(0, ...tags.filter(tag => tag.startsWith('T'))
      .map(tag => 4 - (tag === 'T' ? 1 : Number(tag.slice(1)))));
    try {
      const { date } = parseMomentHead(fs.readFileSync(path.join(momentsDir, file), 'utf8'));
      return { file: `Moments/${file}`, date, priority, secret: tags.some(tag => tag === 'S' || tag === '*S') };
    } catch (error) {
      throw new Error(`雑記 ${file}：${error.message}`);
    }
  });
fs.writeFileSync(path.join(root, 'moments.json'), JSON.stringify(moments, null, 2), 'utf8');

fs.writeFileSync(path.join(root, 'posts.json'), JSON.stringify(posts, null, 2), 'utf-8');

// ===== 生成 RSS =====
const siteUrl = 'https://blog.smallweb.work/';
const xmlEscape = value => String(value).replace(/[<>&"']/g, char => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;'
})[char]);

// ===== 生成 RSS 項目 =====
const statePath = path.join(root, 'rss-state.json');
const state = fs.existsSync(statePath)
  ? JSON.parse(fs.readFileSync(statePath, 'utf8'))
  : { version: 1, articles: {} };
if (state.version !== 1 || !state.articles || typeof state.articles !== 'object' || Array.isArray(state.articles)) {
  throw new Error('RSS 狀態檔格式無效。');
}
const now = new Date();
const items = [];
for (const post of posts) {
  // 沿用更名前的識別鍵，保留 RSS 文章紀錄。
  const key = crypto.createHash('sha256').update(post.file.replace(/^Articles\//, 'articles/'), 'utf8').digest('hex');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, post.file))).digest('hex');
  let record = state.articles[key];
  if (!Object.prototype.hasOwnProperty.call(state.articles, key)) {
    record = { hash, updates: [] };
    state.articles[key] = record;
  }
  if (!record || typeof record !== 'object' || typeof record.hash !== 'string' || !Array.isArray(record.updates)) {
    throw new Error('RSS 文章狀態格式無效。');
  }
  const file = encodeURIComponent(post.file)
    .replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+');
  const link = post.secret ? `${siteUrl}?article=HID` : `${siteUrl}?article=${file}`;
  const title = post.secret && !post.rssTitleVisible ? '已隱藏 / Hidden' : post.title;
  if (!Object.prototype.hasOwnProperty.call(record, 'guid')) {
    if (record.updates.length) {
      const update = record.updates[record.updates.length - 1];
      if (!update || typeof update.id !== 'string') throw new Error('RSS 文章識別碼無效。');
      record.guid = `urn:uuid:${update.id}`;
    } else {
      record.guid = post.secret ? `urn:sha256:${key}` : link;
    }
  }
  if (typeof record.guid !== 'string' || !record.guid) throw new Error('RSS 文章識別碼無效。');
  if (post.secret && !record.guid.startsWith('urn:uuid:') && !record.guid.startsWith('urn:sha256:')) {
    record.guid = `urn:sha256:${key}`;
  }
  if (record.hash !== hash) {
    record.updates = [{ date: now.toISOString() }];
    record.hash = hash;
  }
  record.updates = record.updates.slice(-1);
  const guid = record.guid;
  let date = null;
  let description = title;
  if (post.date) {
    date = new Date(`${post.date}T00:00:00+09:00`);
    if (Number.isNaN(date.getTime()) || new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10) !== post.date) {
      throw new Error(`無效的文章日期：${post.date}`);
    }
  }
  if (record.updates.length) {
    const update = record.updates[0];
    const updated = new Date(update.date);
    if (Number.isNaN(updated.getTime())) throw new Error('RSS 更新日期無效。');
    date = updated;
    const japanTime = new Date(updated.getTime() + 9 * 3600000);
    const formatted = japanTime.toISOString().slice(0, 16).replace('T', ' ').replace(/-/g, '/');
    description = `${title} UTC+9 ${formatted} Updated`;
  } else if (post.secret) {
    description = `${title} (最後編輯時間未記錄 / Last edit not recorded)`;
  }
  if (post.metadata) {
    const parts = [post.metadata.TYPE, post.metadata.TAGS?.join('・'), post.metadata.LANG].filter(Boolean);
    if (parts.length) description = parts.join('｜');
  }
  items.push({ date, title, description, link, guid, permalink: !post.secret && guid === link });
}
items.sort((a, b) => (b.date ? b.date.getTime() : -Infinity) - (a.date ? a.date.getTime() : -Infinity));
const itemXml = items.map(item => {
  const title = xmlEscape(item.title);
  const japanTime = item.date && new Date(item.date.getTime() + 9 * 3600000);
  const published = japanTime ? `\n      <pubDate>${japanTime.toUTCString().replace('GMT', '+0900')}</pubDate>` : '';
  return `    <item>
      <title>${title}</title>
      <link>${xmlEscape(item.link)}</link>
      <guid isPermaLink="${item.permalink ? 'true' : 'false'}">${xmlEscape(item.guid)}</guid>
      <description>${xmlEscape(item.description)}</description>${published}
    </item>`;
}).join('\n');

// ===== 生成 RSS =====
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>千穹日記 - ちそらにっき</title>
    <link>${siteUrl}</link>
    <description>千穹日記的文章更新</description>
${itemXml}
  </channel>
</rss>
`;
function atomicWrite(target, data) {
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, data, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporary, target);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
atomicWrite(path.join(root, 'rss.xml'), rss);
atomicWrite(statePath, `${JSON.stringify(state, null, 2)}\n`);