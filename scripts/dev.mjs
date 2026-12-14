#!/usr/bin/env node
// Live-preview dev server (zero dependencies).
// Builds once (with fresh data unless --offline), serves dist/, watches src/, scripts/,
// config.json and data/summaries.json, rebuilds offline on change and reloads the browser via SSE.
// Usage: node scripts/dev.mjs [--offline]   env: PORT (default 8096)

import { createServer } from 'node:http';
import { watch } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const port = Number(process.env.PORT) || 8096;
const offline = process.argv.includes('--offline');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const reloadSnippet = `<script>
  new EventSource('/__reload').addEventListener('reload', () => location.reload());
</script>`;

const clients = new Set();

const build = (args = []) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/build.mjs'), ...args], { stdio: 'inherit' });
    child.on('exit', (code) => resolve(code === 0));
  });

// ---------- server ----------

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/__reload') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  const send = async (status, file) => {
    let body = await readFile(file);
    const ext = path.extname(file);
    if (ext === '.html') body = body.toString().replace('</body>', `${reloadSnippet}\n</body>`);
    res.writeHead(status, { 'content-type': types[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  };

  try {
    let file = path.join(dist, decodeURIComponent(url.pathname)); // throws on a malformed URL
    if (file !== dist && !file.startsWith(dist + path.sep)) return void res.writeHead(403).end('Forbidden');
    if ((await stat(file)).isDirectory()) {
      // like GitHub Pages: add the slash, or the page's relative links break
      if (!url.pathname.endsWith('/')) return void res.writeHead(301, { location: `${url.pathname}/` }).end();
      file = path.join(file, 'index.html');
    }
    await send(200, file);
  } catch {
    await send(404, path.join(dist, '404.html')).catch(() => res.writeHead(404).end('Not found'));
  }
});

// ---------- watch ----------

let timer;
let building = false;
let queued = false;

async function rebuild(reason) {
  if (building) return void (queued = true);
  building = true;
  console.log(`\n↻ ${reason}`);
  if (await build(['--offline'])) {
    for (const res of clients) res.write('event: reload\ndata: 1\n\n');
  }
  building = false;
  if (queued) {
    queued = false;
    rebuild('changes during build');
  }
}

const onChange = (label) => (_event, name) => {
  clearTimeout(timer);
  timer = setTimeout(() => rebuild(`${label}${name ? `/${name}` : ''} changed`), 100);
};

// ---------- start ----------

await build(offline ? ['--offline'] : []);

watch(path.join(root, 'src'), { recursive: true }, onChange('src'));
watch(path.join(root, 'scripts'), { recursive: true }, onChange('scripts'));
// Watch the folders, not the files: editors that save by renaming would drop a file watch.
const only = (file, handler) => (event, name) => name === file && handler(event, name);
watch(root, only('config.json', onChange('.')));
watch(path.join(root, 'data'), only('summaries.json', onChange('data')));

server.listen(port, 'localhost', () => {
  console.log(`\n● Live preview at http://localhost:${port}  (Ctrl+C to stop)`);
});
