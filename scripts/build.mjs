#!/usr/bin/env node
// Builds the static site: src/ -> dist/.
// Fetches the latest Substack posts and public GitHub repos, caches them in
// data/*.json, and renders them into the HTML at build time (no client JS).
// If a fetch fails, the last cached data is used so a deploy never breaks.
// Usage: node scripts/build.mjs [--offline]

import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
const dataDir = path.join(root, 'data');
const offline = process.argv.includes('--offline');

const config = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8'));

// ---------- helpers ----------

const escapeHtml = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const decodeEntities = (s = '') =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  if (!m) return '';
  return decodeEntities(m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim());
};

const safeUrl = (u = '') => (/^https:\/\//.test(u) ? u : '');

const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

async function readCache(name) {
  const file = path.join(dataDir, `${name}.json`);
  return existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : [];
}

async function writeCache(name, data) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, `${name}.json`), JSON.stringify(data, null, 2) + '\n');
}

async function withCache(name, fetcher) {
  if (offline) return readCache(name);
  try {
    const data = await fetcher();
    await writeCache(name, data);
    return data;
  } catch (err) {
    console.warn(`! ${name}: fetch failed (${err.message}), using cached data`);
    return readCache(name);
  }
}

async function get(url, headers = {}) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'personal-site-build', ...headers },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

// ---------- data ----------

async function fetchPosts() {
  const xml = await (await get(`${config.substack}/feed`)).text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  return items.slice(0, config.maxPosts).map((item) => ({
    title: tag(item, 'title'),
    description: tag(item, 'description'),
    url: tag(item, 'link'),
    date: new Date(tag(item, 'pubDate')).toISOString(),
    image: (item.match(/<enclosure[^>]*url="([^"]+)"/) ?? [])[1] ?? '',
  }));
}

async function fetchRepos() {
  const headers = process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  const repos = await (
    await get(`https://api.github.com/users/${config.github}/repos?per_page=100&sort=pushed`, headers)
  ).json();

  const pool = repos.filter(
    (r) => !r.fork && !r.archived && !r.private && r.description && !config.excludeRepos.includes(r.name),
  );
  const featured = config.featuredRepos.map((n) => pool.find((r) => r.name === n)).filter(Boolean);
  const rest = pool.filter((r) => !featured.includes(r));

  return [...featured, ...rest].slice(0, config.maxRepos).map((r) => ({
    name: r.name,
    description: r.description,
    url: r.html_url,
    language: r.language ?? '',
    stars: r.stargazers_count,
    pushed: r.pushed_at,
  }));
}

// ---------- render ----------

const renderPosts = (posts) =>
  posts.length
    ? posts
        .map(
          (p) => `
        <li class="post">
          <a href="${escapeHtml(safeUrl(p.url))}" rel="noopener">
            ${p.image ? `<img src="${escapeHtml(safeUrl(p.image))}" alt="" loading="lazy" width="320" height="180">` : ''}
            <time datetime="${escapeHtml(p.date)}">${formatDate(p.date)}</time>
            <h3>${escapeHtml(p.title)}</h3>
            <p>${escapeHtml(p.description)}</p>
          </a>
        </li>`,
        )
        .join('')
    : `<li class="empty">New essays coming soon — <a href="${escapeHtml(config.substack)}">read on Substack</a>.</li>`;

const renderRepos = (repos) =>
  repos
    .map(
      (r) => `
        <li class="repo">
          <a href="${escapeHtml(safeUrl(r.url))}" rel="noopener">
            <h3>${escapeHtml(r.name)}</h3>
            <p>${escapeHtml(r.description)}</p>
            <span class="meta">${[r.language, r.stars ? `★ ${r.stars}` : ''].filter(Boolean).map(escapeHtml).join(' · ')}</span>
          </a>
        </li>`,
    )
    .join('');

// ---------- build ----------

const [posts, repos] = await Promise.all([withCache('posts', fetchPosts), withCache('repos', fetchRepos)]);

await rm(dist, { recursive: true, force: true });
await cp(src, dist, { recursive: true });

const vars = {
  NAME: escapeHtml(config.name),
  ROLE: escapeHtml(config.role),
  SITE_URL: escapeHtml(config.siteUrl),
  SUBSTACK: escapeHtml(config.substack),
  GITHUB: escapeHtml(config.github),
  YEAR: String(new Date().getFullYear()),
  POSTS: renderPosts(posts),
  REPOS: renderRepos(repos),
};

const indexPath = path.join(dist, 'index.html');
const html = (await readFile(indexPath, 'utf8')).replace(/\{\{(\w+)\}\}/g, (m, k) => vars[k] ?? m);
await writeFile(indexPath, html);
await writeFile(path.join(dist, '.nojekyll'), '');

console.log(`✓ built dist/ — ${posts.length} posts, ${repos.length} repos`);
