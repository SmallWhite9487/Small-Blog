// ===== 初始化 =====
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const postsDir = path.join(__dirname, 'articles');
const files = fs.readdirSync(postsDir)
  .filter(file => file.endsWith('.md') || file.endsWith('.html'))
  .sort()
  .reverse();

// ===== 生成文章列表 =====
const posts = files.map(file => {
  let name = file;
  let priority = 0;
  let secret = false;
  let tag;
  while ((tag = /^\[(T[1-3]?|S)\]/.exec(name))) {
    if (tag[1] === 'S') {
      secret = true;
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
  return {
    file: `articles/${file}`,
    title,
    date,
    pinned,
    priority,
    secret
  };
});

fs.writeFileSync(path.join(__dirname, 'posts.json'), JSON.stringify(posts, null, 2), 'utf-8');

// ===== 生成 RSS =====
const siteUrl = 'https://blog.smallweb.work/';
const xmlEscape = value => String(value).replace(/[<>&"']/g, char => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;'
})[char]);

// ===== 生成 RSS 項目 =====
const items = posts.sort((a, b) => {
  const first = `${a.date}\0${a.file}`;
  const second = `${b.date}\0${b.file}`;
  return first < second ? 1 : first > second ? -1 : 0;
}).map(post => {
  const file = encodeURIComponent(post.file)
    .replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+');
  const link = xmlEscape(post.secret ? siteUrl : `${siteUrl}?article=${file}`);
  const guid = post.secret
    ? `urn:sha256:${crypto.createHash('sha256').update(post.file, 'utf8').digest('hex')}`
    : link;
  let published = '';
  if (post.date) {
    const date = new Date(`${post.date}T00:00:00+09:00`);
    if (Number.isNaN(date.getTime()) || new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10) !== post.date) {
      throw new Error(`無效的文章日期：${post.date}`);
    }
    published = `\n      <pubDate>${date.toUTCString()}</pubDate>`;
  }
  const title = xmlEscape(post.secret ? '已隱藏 / Hidden' : post.title);
  return `    <item>
      <title>${title}</title>
      <link>${link}</link>
      <guid isPermaLink="${post.secret ? 'false' : 'true'}">${guid}</guid>
      <description>${title}</description>${published}
    </item>`;
}).join('\n');

// ===== 生成 RSS =====
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>千穹日記 - ちそらにっき</title>
    <link>${siteUrl}</link>
    <description>千穹日記的文章更新</description>
${items}
  </channel>
</rss>
`;
fs.writeFileSync(path.join(__dirname, 'rss.xml'), rss, 'utf-8');