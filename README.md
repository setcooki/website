# setcooki · website

Personal site of **setcooki**: Tech for Good · Startup & Reset Engineer, with essays from
[Substack](https://setcooki.substack.com).

**Live:** https://set.cooki.me/ (GitHub Pages; https://setcooki.github.io/website/ redirects there)

## How it works

Static pages in `src/`, plus a zero-dependency Node build (`scripts/build.mjs`) that pulls
the latest Substack posts (RSS) and each project's description + icon (from its own site) into the HTML at build time.
It also writes a summary page per essay, `sitemap.xml`, `robots.txt` and a 404 page.
GitHub Actions rebuilds and deploys on every push and once a day, so new essays and project copy changes appear automatically.

```
config.json          name, role, links, projects
src/                 page templates, partials/ and assets/ (edit these)
scripts/             build.mjs (fetch → render → dist/), dev.mjs, lib/
data/summaries.json  essay summaries (edit these)
data/                otherwise: last fetched posts/projects/icons (fallback cache)
```

## Develop

```sh
yarn dev            # live preview on http://localhost:8096 (auto rebuild + reload)
yarn dev:offline    # live preview without fetching Substack or the project sites
yarn preview        # one-off offline build, static serve (python)
yarn build          # fetch fresh data + build dist/
yarn build:offline  # build from cached data/ only
yarn serve          # serve existing dist/
yarn clean          # remove dist/
```

Requires Node 22+ and Yarn 1 (`yarn serve`/`preview` also need Python 3). With `yarn dev`,
saving anything in `src/`, `scripts/`, `config.json` or `data/summaries.json` rebuilds and reloads the browser.
Set `PORT=3000 yarn dev` to change the port.

## New essay

The daily deploy picks it up by itself. To give its page a real summary, add the essay's Substack slug
to `data/summaries.json` with a list of paragraphs; until then it shows the opening paragraph.

## Deploy

Repo **Settings → Pages → Source: GitHub Actions**. Pushing to `main` deploys.
The custom domain is set under **Settings → Pages → Custom domain**; keep `siteUrl`
in `config.json` in step with it (canonical links and the sitemap come from it).
