# CLAUDE.md

Personal site of **setcooki**: Tech for Good & Research Engineer. It presents the person, their
open-source work, and their Substack essays (https://setcooki.substack.com).
Hosted on GitHub Pages at https://setcooki.github.io/website/ (repo `setcooki/website`).

## Architecture

- `src/`: hand-written static site (`index.html` + `assets/`). This is the source of truth for markup and styles.
- `scripts/build.mjs`: the only build step. It copies `src/` to `dist/`, fetches the Substack RSS feed and the
  GitHub repos API, and renders them into `{{PLACEHOLDER}}` slots in `index.html`.
- `data/*.json`: cache of the last successful fetch, committed. Used as the fallback when a fetch fails or with `--offline`.
- `config.json`: name, role, URLs, post and repo limits, featured and excluded repos. Change content knobs here, not in the script.
- `.github/workflows/pages.yml`: builds and deploys on push to `main`, daily at 06:00 UTC (new posts), and on manual dispatch.

## Commands

- `npm run build`: fetch data and build `dist/`
- `npm run build:offline`: build from cached `data/` only
- `npm run dev`: build and serve at http://localhost:8080

## Rules

1. **Zero dependencies.** Plain HTML, CSS and Node built-ins only. No frameworks, bundlers, npm packages or client-side JS
   unless there is a clear need that cannot be met otherwise. Ask before adding any.
2. **Render at build time.** Content (posts, repos) is baked into HTML so the page works without JavaScript and is indexable.
3. **Relative asset paths.** The site is served under `/website/`, so never use root-absolute paths (`/assets/...`).
4. **Escape everything external.** Every value that comes from the feed or the API goes through `escapeHtml`, and URLs through `safeUrl` (https only).
5. **Builds never fail on network.** A fetch error falls back to `data/` cache with a warning and is never a hard failure.
6. **Accessibility & performance.** Semantic landmarks, visible focus, alt text (empty for decorative images), `prefers-color-scheme`
   and `prefers-reduced-motion` respected, lazy-loaded images, colour contrast at WCAG AA or better in both themes.
7. **Privacy.** No trackers, analytics or third-party scripts. Never publish the owner's email address or other personal details
   unless the owner explicitly asks.
8. **Honest copy.** Do not invent credentials, employers, clients or achievements. Bio claims must come from the owner.
9. **Style.** 2-space indent, LF, UTF-8 (see `.editorconfig`). CSS uses the custom properties in `:root`, so add tokens there rather than hard-coding colours.
10. **Git.** Small, focused commits with imperative subject lines. `dist/` is never committed. Run `npm run build` before committing
    changes to `src/` or `scripts/`.
