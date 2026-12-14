# CLAUDE.md

Personal site of **setcooki**: Tech for Good & Reset Engineer. It presents the person, their
open-source work, and their Substack essays (https://setcooki.substack.com).
Hosted on GitHub Pages at https://set.cooki.me/ (custom domain; repo `setcooki/website`, whose github.io URL redirects there).

## Architecture

- `src/`: hand-written static site (`index.html` + `assets/`). This is the source of truth for markup and styles.
- `scripts/build.mjs`: the only build step. It copies `src/` to `dist/`, fetches the Substack RSS feed and each
  project site's meta tags, and renders them into `{{PLACEHOLDER}}` slots in `index.html`. It also writes `sitemap.xml` and `robots.txt` from `siteUrl`. Pages: `src/index.html` and `src/essays/index.html` (all essays; the home page shows `maxPosts`).
- `data/*.json`: cache of the last successful fetch, committed. Used as the fallback when a fetch fails or with `--offline`.
- `config.json`: name, role, URLs (Substack, GitHub, LinkedIn), post limit, and the `projects` list (name, url, tagline; optional `description` and `icon` overrides, icon as a URL or path on that site, or `iconFile` for a logo committed in `data/icons/`). Each project's description and icon are pulled from its site's meta tags at build time. Change content knobs here, not in the script.
- `.github/workflows/pages.yml`: builds and deploys on push to `main`, daily at 06:00 UTC (new posts), and on manual dispatch.

## Commands

Package manager is **Yarn 1** (`packageManager` in package.json). Use `yarn`, never `npm`.

- `yarn build`: fetch data and build `dist/`
- `yarn build:offline`: build from cached `data/` only
- `yarn serve`: serve `dist/` at http://localhost:8096
- `yarn dev`: live preview (`scripts/dev.mjs`): fetch once, then watch `src/` + `config.json`, offline rebuild, and browser auto-reload via SSE
- `yarn dev:offline`: the same, without any network fetch
- `yarn preview`: offline build and static serve
- `yarn clean`: remove `dist/`

## Rules

1. **Zero dependencies.** Plain HTML, CSS and Node built-ins only. No frameworks, bundlers, npm packages or client-side JS
   unless there is a clear need that cannot be met otherwise. Ask before adding any. The one approved exception is
   `src/assets/music.js` (the owner asked for it): a Control Strip play/pause button that loops one self-hosted track,
   "Takeoff for Combat" by Spring Spring (0CC-FamiTracker, CC0, from OpenGameArt), in `src/assets/music/` as OGG plus an
   MP3 fallback. No other audio files, no third-party requests, no storage, nothing loads before play, never autoplay,
   and the page must work without it.
   Second exception: `src/assets/trail.js`, a pixel-sparkle mouse trail over the desktop margins only. Off on touch
   devices and with `prefers-reduced-motion`; no storage, nothing leaves the page.
2. **Render at build time.** Content (posts, projects) is baked into HTML so the page works without JavaScript and is indexable.
3. **Relative asset paths.** Never use root-absolute paths (`/assets/...`): the page must work both on the custom domain and under `/website/` (local previews, the github.io fallback).
4. **Escape everything external.** Every value that comes from the feed or the API goes through `escapeHtml`, and URLs through `safeUrl` (https only).
5. **Builds never fail on network.** A fetch error falls back to `data/` cache with a warning and is never a hard failure.
6. **Accessibility & performance.** Semantic landmarks, visible focus, alt text (empty for decorative images), `prefers-color-scheme`
   and `prefers-reduced-motion` respected, lazy-loaded images, colour contrast at WCAG AA or better in both themes.
7. **Privacy.** No trackers, analytics or third-party scripts. Never publish or link the owner's CV/resume, email address or other personal details
   unless the owner explicitly asks.
8. **Honest copy.** Do not invent credentials, employers, clients or achievements. Bio claims must come from the owner.
9. **Style.** 2-space indent, LF, UTF-8 (see `.editorconfig`). CSS uses the custom properties in `:root`: colours, the spacing scale (`--s1`…`--s8`) and the type scale (`--t-*`). Add tokens there rather than hard-coding values.
10. **Git.** Small, focused commits with imperative subject lines. `dist/` is never committed. Run `yarn build` before committing
    changes to `src/` or `scripts/`.
