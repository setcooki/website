// Text helpers: escaping, decoding, URL checks, dates and {{PLACEHOLDER}} templates.

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s = '') => String(s).replace(/[&<>"']/g, (c) => escapes[c]);

const entities = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
};

// One pass, so "&amp;lt;" stays the text "&lt;". Unknown entities are left alone.
export const decodeEntities = (s = '') =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (match, dec, hex, name) => {
    if (name) return entities[name] ?? match;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });

export const safeUrl = (u = '') => (/^https:\/\//.test(u) ? u : '');

export const hostOf = (url) => new URL(url).host.replace(/^www\./, '');

// UTC, so a local build and the CI build print the same day.
export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// JSON-LD block; "<" is escaped so no value can close the script element.
export const jsonLd = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

// One pass, so braces inside inserted text are never treated as placeholders.
// An unknown placeholder is a typo in a template: stop instead of publishing it.
export const fill = (template, values) =>
  template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`unknown placeholder {{${key}}}`);
    return values[key];
  });
