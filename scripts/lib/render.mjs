// HTML fragments built from data. Everything external is escaped here.

import { escapeHtml, formatDate, hostOf, safeUrl } from './html.mjs';

// An essay's slug comes from its Substack URL; anything unexpected gets no local page.
export const slugOf = (url = '') => (url.match(/\/p\/([a-z0-9-]+)\/?$/) ?? [])[1] ?? '';

const image = (url, size) =>
  safeUrl(url) ? `<img src="${escapeHtml(url)}" alt="" ${size}>` : '';

// Cards render as little windows: a title bar (decorative) and a body.
export const postCards = (posts, base, substack) =>
  posts.length
    ? posts
        .map(
          (p, i) => `
        <li class="post">
          <a href="${slugOf(p.url) ? `${base}${slugOf(p.url)}/` : escapeHtml(safeUrl(p.url))}">
            <div class="titlebar" aria-hidden="true"><i class="box"></i><span>${formatDate(p.date)}</span></div>
            <div class="win-body">
              ${image(p.image, 'loading="lazy" width="320" height="180"')}
              ${i === 0 ? '<span class="new">New</span>' : ''}
              <h3>${escapeHtml(p.title)}</h3>
              <p>${escapeHtml(p.description)}</p>
              <time class="visually-hidden" datetime="${escapeHtml(p.date)}">Published ${formatDate(p.date)}</time>
            </div>
          </a>
        </li>`,
        )
        .join('')
    : `<li class="empty">New essays coming soon. <a href="${escapeHtml(substack)}">Read on Substack</a>.</li>`;

export const projectCards = (projects) =>
  projects
    .map((p) => {
      const icon = /^[\w.-]+$/.test(p.icon ?? '') ? `assets/projects/${p.icon}` : '';
      return `
        <li class="project">
          <a href="${escapeHtml(safeUrl(p.url))}" rel="noopener">
            <div class="titlebar" aria-hidden="true"><i class="box"></i><span>${escapeHtml(hostOf(p.url))}</span></div>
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

// The next older essays, wrapping round to the newest, so every summary gets the same number of links.
export const readNext = (essays, index, count = 3) => {
  const next = Array.from({ length: Math.min(count, essays.length - 1) }, (_, i) => essays[(index + i + 1) % essays.length]);
  if (!next.length) return '';
  const items = next.map(
    (p) => `
          <li><a href="../${slugOf(p.url)}/">${escapeHtml(p.title)}</a> <time datetime="${escapeHtml(p.date)}">${formatDate(p.date)}</time></li>`,
  );
  return `<nav class="read-next" aria-labelledby="read-next">
        <h2 id="read-next">Read next</h2>
        <ul>${items.join('')}
        </ul>
      </nav>`;
};

export const linkButton = (label, url) =>
  safeUrl(url) ? `<a class="btn" href="${escapeHtml(url)}" rel="noopener me">${label}</a>` : '';

export const figure = (url) => image(url, 'width="640" height="360"');

export const paragraphs = (list) => list.map((text) => `<p>${escapeHtml(text)}</p>`).join('\n      ');

// Cut at a word boundary to the length search engines show in a result.
export const snippet = (text = '', max = 155) =>
  text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`;

export const sitemap = (entries) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    ({ url, lastmod }) => `  <url>
    <loc>${escapeHtml(url)}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}
  </url>`,
  )
  .join('\n')}
</urlset>
`;
