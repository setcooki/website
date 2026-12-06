# setcooki · website

Personal site of **setcooki**: Tech for Good & Reset Engineer, with essays from
[Substack](https://setcooki.substack.com).

**Live:** https://set.cooki.me/ (GitHub Pages; https://setcooki.github.io/website/ redirects there)

## How it works

A static page in `src/`, plus one zero-dependency Node script (`scripts/build.mjs`) that pulls
the latest Substack posts (RSS) and each project's description + icon (from its own site) into the HTML at build time.
GitHub Actions rebuilds and deploys on every push and once a day, so new essays and project copy changes appear automatically.

```
config.json          name, role, links, projects
src/                 index.html + assets (edit these)
scripts/build.mjs    fetch data → render → dist/
data/                last fetched posts/projects (fallback cache)
```

## Develop

```sh
yarn dev            # live preview on http://localhost:8096 (auto rebuild + reload)
yarn dev:offline    # live preview without fetching Substack/GitHub
yarn preview        # one-off offline build, static serve (python)
yarn build          # fetch fresh data + build dist/
yarn build:offline  # build from cached data/ only
yarn serve          # serve existing dist/
yarn clean          # remove dist/
```

Requires Node 22+ and Yarn 1 (`yarn serve`/`preview` also need Python 3). With `yarn dev`,
saving anything in `src/` or `config.json` rebuilds and reloads the browser automatically.
Set `PORT=3000 yarn dev` to change the port.

## Deploy

Repo **Settings → Pages → Source: GitHub Actions**. Pushing to `main` deploys.
To use a custom domain (e.g. `set.cooki.me`), add `src/CNAME` with the domain and
set `siteUrl` in `config.json`.
