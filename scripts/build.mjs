#!/usr/bin/env node
// Builds the static site: src/ -> dist/.
// Fetches the latest Substack posts and each project's site meta, caches them in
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
  const posts = items
    .map((item) => ({
      title: tag(item, 'title'),
      description: tag(item, 'description'),
      url: tag(item, 'link'),
      date: new Date(tag(item, 'pubDate')).toISOString(),
      image: (item.match(/<enclosure[^>]*url="([^"]+)"/) ?? [])[1] ?? '',
    }))
    .filter((p) => p.title !== 'Coming soon'); // Substack's placeholder post
  if (!posts.length) throw new Error('feed has no posts');

  // The feed only carries the newest posts, so keep cached ones that are older than its last entry.
  const oldest = posts.reduce((min, p) => (p.date < min ? p.date : min), posts[0].date);
  const older = (await readCache('posts')).filter((p) => p.date < oldest);
  return [...posts, ...older];
}

// Parse <meta> and <link> tags into attribute maps (attribute order varies by site).
const attrs = (tagHtml) =>
  Object.fromEntries(
    [...tagHtml.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)].map((m) => [m[1].toLowerCase(), decodeEntities(m[3] ?? m[4])]),
  );

function readSiteMeta(html, baseUrl) {
  const metas = (html.match(/<meta\b[^>]*>/gi) ?? []).map(attrs);
  const links = (html.match(/<link\b[^>]*>/gi) ?? []).map(attrs);
  const meta = (key) => metas.find((m) => m.name === key || m.property === key)?.content ?? '';
  const link = (rel, pred = () => true) => links.find((l) => l.rel?.split(/\s+/).includes(rel) && pred(l))?.href ?? '';
  const abs = (u) => (u ? new URL(u, baseUrl).href : '');

  return {
    description: meta('description') || meta('og:description'),
    icon: abs(
      link('apple-touch-icon') ||
        link('icon', (l) => l.type === 'image/svg+xml') ||
        link('icon', (l) => /png/.test(l.type ?? '') || /\.png/.test(l.href)),
    ),
  };
}

// Icons are self-hosted: some sites block hotlinking (Cross-Origin-Resource-Policy),
// and serving them ourselves keeps visitors from pinging third-party hosts.
const iconTypes = { 'image/png': '.png', 'image/svg+xml': '.svg', 'image/jpeg': '.jpg', 'image/webp': '.webp' };

async function downloadIcon(iconUrl, siteUrl) {
  const res = await get(iconUrl);
  const ext = iconTypes[(res.headers.get('content-type') ?? '').split(';')[0].trim()];
  if (!ext) throw new Error(`unsupported icon type at ${iconUrl}`);
  const file = new URL(siteUrl).host.replace(/^www\./, '') + ext;
  await mkdir(path.join(dataDir, 'icons'), { recursive: true });
  await writeFile(path.join(dataDir, 'icons', file), Buffer.from(await res.arrayBuffer()));
  return file;
}

// The projects themselves (name, url, tagline) live in config.json; description and icon
// are pulled from each site's own meta tags. A config `description` overrides the site's;
// a config `iconFile` (a file committed in data/icons/) replaces the downloaded icon.
async function fetchProjects() {
  const cached = await readCache('projects');
  return Promise.all(
    config.projects.map(async (p) => {
      const prev = cached.find((c) => c.url === p.url) ?? {};
      let site = {};
      let icon = prev.icon ?? '';
      if (!offline) {
        try {
          site = readSiteMeta(await (await get(p.url)).text(), p.url);
          const iconUrl = p.icon ? new URL(p.icon, p.url).href : site.icon;
          if (iconUrl && !p.iconFile) icon = await downloadIcon(iconUrl, p.url);
        } catch (err) {
          console.warn(`! ${p.name}: fetch failed (${err.message}), using cached data`);
        }
      }
      return {
        name: p.name,
        url: p.url,
        tagline: p.tagline ?? '',
        description: p.description || site.description || prev.description || '',
        icon: p.iconFile || icon, // file name in data/icons/, served from assets/projects/
      };
    }),
  );
}

// ---------- render ----------

// Cards render as little windows: a title bar (decorative) and a body.
const renderPosts = (posts) =>
  posts.length
    ? posts
        .map(
          (p, i) => `
        <li class="post">
          <a href="${escapeHtml(safeUrl(p.url))}" rel="noopener">
            <div class="titlebar" aria-hidden="true"><i class="box"></i><span>${formatDate(p.date)}</span></div>
            <div class="win-body">
              ${p.image ? `<img src="${escapeHtml(safeUrl(p.image))}" alt="" loading="lazy" width="320" height="180">` : ''}
              ${i === 0 ? '<span class="new">New</span>' : ''}
              <h3>${escapeHtml(p.title)}</h3>
              <p>${escapeHtml(p.description)}</p>
              <time class="visually-hidden" datetime="${escapeHtml(p.date)}">Published ${formatDate(p.date)}</time>
            </div>
          </a>
        </li>`,
        )
        .join('')
    : `<li class="empty">New essays coming soon. <a href="${escapeHtml(config.substack)}">Read on Substack</a>.</li>`;

const renderProjects = (projects) =>
  projects
    .map((p) => {
      const host = new URL(p.url).host.replace(/^www\./, '');
      const icon = /^[\w.-]+$/.test(p.icon ?? '') ? `assets/projects/${p.icon}` : '';
      return `
        <li class="project">
          <a href="${escapeHtml(safeUrl(p.url))}" rel="noopener">
            <div class="titlebar" aria-hidden="true"><i class="box"></i><span>${escapeHtml(host)}</span></div>
            <div class="win-body">
              <div class="project-head">
                ${icon ? `<img src="${escapeHtml(icon)}" alt="" width="44" height="44" loading="lazy">` : ''}
                <div>
                  <h3>${escapeHtml(p.name)}</h3>
                  ${p.tagline ? `<p class="tagline">${escapeHtml(p.tagline)}</p>` : ''}
                </div>
              </div>
              <p>${escapeHtml(p.description)}</p>
            </div>
          </a>
        </li>`;
    })
    .join('');

// ---------- build ----------

const [posts, projects] = await Promise.all([withCache('posts', fetchPosts), withCache('projects', fetchProjects)]);

await rm(dist, { recursive: true, force: true });
await cp(src, dist, { recursive: true });
if (existsSync(path.join(dataDir, 'icons'))) {
  await cp(path.join(dataDir, 'icons'), path.join(dist, 'assets/projects'), { recursive: true });
}

const vars = {
  NAME: escapeHtml(config.name),
  ROLE: escapeHtml(config.role),
  SITE_URL: escapeHtml(config.siteUrl),
  SUBSTACK: escapeHtml(config.substack),
  GITHUB: escapeHtml(config.github),
  LINKEDIN: escapeHtml(safeUrl(config.linkedin)),
  VENTURES: String(config.projects.length),
  YEAR: String(new Date().getFullYear()),
  UPDATED: formatDate(new Date().toISOString()),
  LATEST_TITLE: escapeHtml(posts[0]?.title ?? 'essays'),
  LATEST_URL: escapeHtml(safeUrl(posts[0]?.url ?? '') || config.substack),
  POSTS: renderPosts(posts.slice(0, config.maxPosts)),
  ALL_POSTS: renderPosts(posts),
  POST_COUNT: String(posts.length),
  PROJECTS: renderProjects(projects),
};

const pages = ['', 'essays/']; // each has an index.html template in src/
for (const page of pages) {
  const file = path.join(dist, page, 'index.html');
  const html = (await readFile(file, 'utf8')).replace(/\{\{(\w+)\}\}/g, (m, k) => vars[k] ?? m);
  await writeFile(file, html);
}
await writeFile(path.join(dist, '.nojekyll'), '');

// One sitemap entry per page; lastmod matches the "Last updated" in the footer.
const lastmod = new Date().toISOString().slice(0, 10);
await writeFile(
  path.join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((page) => `  <url>
    <loc>${escapeHtml(new URL(page, config.siteUrl).href)}</loc>
    <lastmod>${lastmod}</lastmod>
  </url>`).join('\n')}
</urlset>
`,
);
await writeFile(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', config.siteUrl).href}\n`);

console.log(`✓ built dist/ — ${posts.length} posts, ${projects.length} projects`);
