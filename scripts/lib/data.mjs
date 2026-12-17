// Fetches the Substack posts and each project's site meta, caching them in data/*.json.
// If a fetch fails (or with --offline) the last cached data is used, so a deploy never breaks.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { decodeEntities, hostOf } from './html.mjs';

export function createSource({ dataDir, offline }) {
  const jsonFile = (name) => path.join(dataDir, `${name}.json`);

  async function readJson(name, fallback) {
    return existsSync(jsonFile(name)) ? JSON.parse(await readFile(jsonFile(name), 'utf8')) : fallback;
  }

  async function writeJson(name, data) {
    await mkdir(dataDir, { recursive: true });
    await writeFile(jsonFile(name), JSON.stringify(data, null, 2) + '\n');
  }

  async function withCache(name, fetcher) {
    if (offline) return readJson(name, []);
    try {
      const data = await fetcher();
      await writeJson(name, data);
      return data;
    } catch (err) {
      console.warn(`! ${name}: fetch failed (${err.message}), using cached data`);
      return readJson(name, []);
    }
  }

  async function get(url) {
    const res = await fetch(url, {
      headers: { 'user-agent': 'personal-site-build' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res;
  }

  // ---------- posts ----------

  const tag = (xml, name) => {
    const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
    if (!m) return '';
    return decodeEntities(m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim());
  };

  // Opening paragraph as plain text, shown until an essay has a summary in data/summaries.json.
  function introOf(item) {
    const html = (item.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/) ?? [])[1] ?? '';
    const text = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
      .map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim())
      .find((t) => !/^(note|scope)\b/i.test(t) && t.split(/\s+/).length >= 15);
    if (!text) return '';
    const words = text.split(/\s+/);
    return words.length > 60 ? `${words.slice(0, 60).join(' ')}…` : text;
  }

  async function fetchPosts(substack) {
    const xml = await (await get(`${substack}/feed`)).text();
    const posts = (xml.match(/<item>[\s\S]*?<\/item>/g) ?? [])
      .map((item) => ({
        title: tag(item, 'title'),
        description: tag(item, 'description'),
        url: tag(item, 'link'),
        date: new Date(tag(item, 'pubDate')).toISOString(),
        image: decodeEntities((item.match(/<enclosure[^>]*url="([^"]+)"/) ?? [])[1] ?? ''),
        intro: introOf(item),
      }))
      .filter((p) => p.title !== 'Coming soon'); // Substack's placeholder post
    if (!posts.length) throw new Error('feed has no posts');

    // The feed only carries the newest posts, so keep cached ones that are older than its last entry.
    const oldest = posts.reduce((min, p) => (p.date < min ? p.date : min), posts[0].date);
    const older = (await readJson('posts', [])).filter((p) => p.date < oldest);
    return [...posts, ...older];
  }

  // ---------- projects ----------

  // Parse <meta> and <link> tags into attribute maps (attribute order varies by site).
  const attrs = (tagHtml) =>
    Object.fromEntries(
      [...tagHtml.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)].map((m) => [
        m[1].toLowerCase(),
        decodeEntities(m[3] ?? m[4]),
      ]),
    );

  function readSiteMeta(html, baseUrl) {
    const metas = (html.match(/<meta\b[^>]*>/gi) ?? []).map(attrs);
    const links = (html.match(/<link\b[^>]*>/gi) ?? []).map(attrs);
    const meta = (key) => metas.find((m) => m.name === key || m.property === key)?.content ?? '';
    const link = (rel, pred = () => true) =>
      links.find((l) => l.href && l.rel?.split(/\s+/).includes(rel) && pred(l))?.href ?? '';
    const icon =
      link('apple-touch-icon') ||
      link('icon', (l) => l.type === 'image/svg+xml') ||
      link('icon', (l) => /png/.test(l.type ?? '') || /\.png/.test(l.href));

    return {
      description: meta('description') || meta('og:description'),
      icon: icon ? new URL(icon, baseUrl).href : '',
    };
  }

  // Icons are self-hosted: some sites block hotlinking (Cross-Origin-Resource-Policy),
  // and serving them ourselves keeps visitors from pinging third-party hosts.
  const iconTypes = { 'image/png': '.png', 'image/svg+xml': '.svg', 'image/jpeg': '.jpg', 'image/webp': '.webp' };

  async function downloadIcon(iconUrl, siteUrl) {
    const res = await get(iconUrl);
    const ext = iconTypes[(res.headers.get('content-type') ?? '').split(';')[0].trim()];
    if (!ext) throw new Error(`unsupported icon type at ${iconUrl}`);
    const file = hostOf(siteUrl) + ext;
    await mkdir(path.join(dataDir, 'icons'), { recursive: true });
    await writeFile(path.join(dataDir, 'icons', file), Buffer.from(await res.arrayBuffer()));
    return file;
  }

  // The projects themselves (name, url, tagline) live in config.json; description and icon
  // are pulled from each site's own meta tags. A config `description` overrides the site's;
  // a config `iconFile` (a file committed in data/icons/) replaces the downloaded icon.
  async function fetchProjects(list) {
    const cached = await readJson('projects', []);
    return Promise.all(
      list.map(async (p) => {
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

  return {
    posts: (substack) => withCache('posts', () => fetchPosts(substack)),
    projects: (list) => withCache('projects', () => fetchProjects(list)),
    // Hand-written, keyed by Substack slug: a paragraph or a list of paragraphs.
    summaries: () => readJson('summaries', {}),
    // Hand-written, keyed by Substack slug: the essay's own article on Medium.
    medium: () => readJson('medium', {}),
  };
}
