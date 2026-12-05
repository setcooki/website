# setcooki · website

Personal site of **setcooki**: Tech for Good & Research Engineer, with essays from
[Substack](https://setcooki.substack.com).

**Live:** https://setcooki.github.io/website/

## How it works

A static page in `src/`, plus one zero-dependency Node script (`scripts/build.mjs`) that pulls
the latest Substack posts (RSS) and public GitHub repos into the HTML at build time.
GitHub Actions rebuilds and deploys on every push and once a day, so new essays appear automatically.

```
config.json          name, role, links, featured repos
src/                 index.html + assets (edit these)
scripts/build.mjs    fetch data → render → dist/
data/                last fetched posts/repos (fallback cache)
```

## Develop

```sh
npm run dev            # build + serve on http://localhost:8080
npm run build:offline  # build from cached data only
```

Requires Node 22+.

## Deploy

Repo **Settings → Pages → Source: GitHub Actions**. Pushing to `main` deploys.
To use a custom domain (e.g. `set.cooki.me`), add `src/CNAME` with the domain and
set `siteUrl` in `config.json`.
