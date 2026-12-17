#!/usr/bin/env node
// Builds the static site: src/ -> dist/.
// Content is rendered into the HTML here, so the pages work without client JS.
// Usage: node scripts/build.mjs [--offline]

import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createSource } from './lib/data.mjs';
import { escapeHtml, fill, formatDate, jsonLd, safeUrl } from './lib/html.mjs';
import { figure, linkButton, paragraphs, postCards, projectCards, readNext, sitemap, slugOf, snippet } from './lib/render.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
const dataDir = path.join(root, 'data');

const config = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8'));
const source = createSource({ dataDir, offline: process.argv.includes('--offline') });
const [posts, projects, summaries, mediumLinks] = await Promise.all([
  source.posts(config.substack),
  source.projects(config.projects),
  source.summaries(),
  source.medium(),
]);

// ---------- assets ----------

// Pages and partials are rendered below; everything else is copied as is.
await rm(dist, { recursive: true, force: true });
await cp(src, dist, {
  recursive: true,
  filter: (file) => !file.endsWith('.html') && !file.endsWith('.DS_Store') && path.basename(file) !== 'partials',
});
if (existsSync(path.join(dataDir, 'icons'))) {
  await cp(path.join(dataDir, 'icons'), path.join(dist, 'assets/projects'), { recursive: true });
}

// ---------- pages ----------

const siteUrl = config.siteUrl;
const avatar = `https://github.com/${config.github}.png?size=400`;
const sameAs = [config.substack, safeUrl(config.medium), `https://github.com/${config.github}`, safeUrl(config.linkedin)];
const author = { '@type': 'Person', name: config.name, url: siteUrl };

const shared = {
  NAME: escapeHtml(config.name),
  ROLE: escapeHtml(config.role),
  SITE_URL: escapeHtml(siteUrl),
  SUBSTACK: escapeHtml(config.substack),
  GITHUB: escapeHtml(config.github),
  LINKEDIN: escapeHtml(safeUrl(config.linkedin)),
  YEAR: String(new Date().getFullYear()),
  UPDATED: formatDate(new Date().toISOString()),
  FOLLOW: `<div class="actions follow">
        ${[linkButton('Read me on Substack', config.substack), linkButton('Read me on Medium', config.medium)].filter(Boolean).join('\n        ')}
      </div>`,
};

// {{>name}} pulls in src/partials/name.html.
async function template(file) {
  const text = await readFile(path.join(src, file), 'utf8');
  const names = [...new Set([...text.matchAll(/\{\{>(\w+)\}\}/g)].map((m) => m[1]))];
  let out = text;
  for (const name of names) {
    const partial = await readFile(path.join(src, 'partials', `${name}.html`), 'utf8');
    out = out.replaceAll(`{{>${name}}}`, partial.trimEnd());
  }
  return out;
}

// `base` is the path back to the site root, used by the partials for relative links.
async function writePage(file, html, base, values) {
  const nav =
    base === ''
      ? { HOME: './', WRITING_URL: '#writing', WRITING_LABEL: 'Writing', WRITING_CURRENT: '' }
      : {
          HOME: base,
          WRITING_URL: values.CURRENT === 'essays' ? './' : `${base}essays/`,
          WRITING_LABEL: 'Essays',
          WRITING_CURRENT: values.CURRENT === 'essays' ? ' aria-current="page"' : '',
        };
  await mkdir(path.dirname(path.join(dist, file)), { recursive: true });
  await writeFile(path.join(dist, file), fill(html, { ...shared, ...values, ...nav, ROOT: base }));
}

const newest = posts.map((p) => p.date).sort().at(-1)?.slice(0, 10);
const entries = []; // for the sitemap

await writePage('index.html', await template('index.html'), '', {
  VENTURES: String(config.projects.length),
  LATEST_TITLE: escapeHtml(posts[0]?.title ?? 'essays'),
  LATEST_URL: escapeHtml(safeUrl(posts[0]?.url) || config.substack),
  POSTS: postCards(posts.slice(0, config.maxPosts), 'essays/', config.substack),
  POST_COUNT: String(posts.length),
  PROJECTS: projectCards(projects),
  JSON_LD: jsonLd({
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: siteUrl,
    mainEntity: { ...author, jobTitle: config.role, image: avatar, sameAs: sameAs.filter(Boolean) },
  }),
});
entries.push({ url: siteUrl, lastmod: newest });

await writePage('essays/index.html', await template('essays/index.html'), '../', {
  CURRENT: 'essays',
  ALL_POSTS: postCards(posts, '', config.substack),
  JSON_LD: jsonLd({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `Essays · ${config.name}`,
    url: new URL('essays/', siteUrl).href,
    hasPart: posts
      .filter((p) => slugOf(p.url))
      .map((p) => ({ '@type': 'WebPage', name: p.title, url: new URL(`essays/${slugOf(p.url)}/`, siteUrl).href })),
  }),
});
entries.push({ url: new URL('essays/', siteUrl).href, lastmod: newest });

// One summary page per essay, linking to the full text on Substack. The summaries are written by hand.
const essay = await template('essays/_essay.html');
const essays = posts.filter((p) => slugOf(p.url));
for (const [index, p] of essays.entries()) {
  const slug = slugOf(p.url);
  if (!summaries[slug]) console.warn(`! ${slug}: no summary in data/summaries.json, showing the opening paragraph`);
  const summary = [summaries[slug] ?? p.intro].flat().filter(Boolean);
  const url = new URL(`essays/${slug}/`, siteUrl).href;
  const image = safeUrl(p.image);
  await writePage(`essays/${slug}/index.html`, essay, '../../', {
    TITLE: escapeHtml(p.title),
    DESCRIPTION: escapeHtml(p.description || snippet(summary[0]) || p.title),
    SUBTITLE: p.description ? `<p class="subtitle">${escapeHtml(p.description)}</p>` : '',
    URL: escapeHtml(url),
    IMAGE: escapeHtml(image || avatar),
    TWITTER_CARD: image ? 'summary_large_image' : 'summary',
    DATE_ISO: escapeHtml(p.date),
    DATE: formatDate(p.date),
    SOURCE: escapeHtml(safeUrl(p.url)),
    MEDIUM_BUTTON: mediumLinks[slug]
      ? linkButton('Read this essay on Medium', mediumLinks[slug])
      : linkButton('Read me on Medium', config.medium),
    FIGURE: figure(image),
    SUMMARY: paragraphs(summary),
    READ_NEXT: readNext(essays, index),
    JSON_LD: jsonLd({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: p.title,
      description: p.description || snippet(summary[0]),
      url,
      ...(image && { primaryImageOfPage: image }),
      about: { '@type': 'BlogPosting', headline: p.title, datePublished: p.date, url: p.url, author },
    }),
  });
  entries.push({ url, lastmod: p.date.slice(0, 10) });
}

// GitHub Pages serves 404.html for any missing path, at any depth, so it links from the site's full URL.
await writePage('404.html', await template('404.html'), siteUrl, {});

// ---------- crawlers ----------

await writeFile(path.join(dist, '.nojekyll'), '');
await writeFile(path.join(dist, 'sitemap.xml'), sitemap(entries));
await writeFile(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', siteUrl).href}\n`);

console.log(`✓ built dist/ — ${posts.length} posts, ${projects.length} projects`);
