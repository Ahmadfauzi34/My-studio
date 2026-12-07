import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcDir = path.join(__dirname, 'src');
const distFile = path.join(__dirname, 'dist', 'Remake_for_AI_Studio.user.js');

// Ensure the userscript bundle is built and syntax-checked on startup
function runBuild() {
  execFileSync(process.execPath, [path.join(__dirname, 'build.mjs')], { stdio: 'inherit' });
}

function getModuleFiles() {
  return [
    'meta.user.js',
    ...fs.readdirSync(srcDir)
      .filter((f) => /^\d{2}_.*\.js$/.test(f))
      .sort(),
  ];
}

function ensureFreshBuild() {
  if (!fs.existsSync(distFile)) {
    runBuild();
    return;
  }
  const distMtime = fs.statSync(distFile).mtimeMs;
  const newestSrc = getModuleFiles().reduce((max, f) => {
    const m = fs.statSync(path.join(srcDir, f)).mtimeMs;
    return m > max ? m : max;
  }, 0);
  if (newestSrc > distMtime) {
    runBuild();
  }
}

runBuild();

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderIndexHtml() {
  const modules = getModuleFiles();
  const stat = fs.statSync(distFile);
  const sizeKb = (stat.size / 1024).toFixed(1);
  const moduleItems = modules
    .map((f) => `<li><a href="/src/${encodeURIComponent(f)}"><code>src/${escapeHtml(f)}</code></a></li>`)
    .join('\n          ');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Remake for AI Studio (Modular)</title>
  <meta name="description" content="Modular Tampermonkey userscript build system for Remake for AI Studio." />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; line-height: 1.6; color: #1f2937; background: #f9fafb; }
    h1, h2 { color: #111827; }
    .card { background: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0; }
    .btn { display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 6px; font-weight: 600; }
    .btn:hover { background: #1d4ed8; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    ul { padding-left: 20px; }
    li { margin: 4px 0; }
  </style>
</head>
<body>
  <h1>Remake for AI Studio (Modular)</h1>
  <p>Modular Tampermonkey userscript project (<code>remake-for-ai-studio</code> v2.0.0). Bundles 15 source modules into a single <code>.user.js</code> file.</p>

  <div class="card">
    <h2>Built Userscript</h2>
    <p>Output: <code>dist/Remake_for_AI_Studio.user.js</code> (${sizeKb} KB, ${modules.length - 1} modules)</p>
    <p><a class="btn" href="/Remake_for_AI_Studio.user.js">Install / Download Remake_for_AI_Studio.user.js</a></p>
    <p><small>In Tampermonkey (PC or Lemur Browser on Android), open the link above or import <code>dist/Remake_for_AI_Studio.user.js</code>.</small></p>
  </div>

  <div class="card">
    <h2>Source Modules (${modules.length})</h2>
    <ul>
      ${moduleItems}
    </ul>
  </div>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/' || urlPath === '/index.html') {
    ensureFreshBuild();
    const html = renderIndexHtml();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  if (urlPath === '/Remake_for_AI_Studio.user.js' || urlPath === '/dist/Remake_for_AI_Studio.user.js') {
    ensureFreshBuild();
    fs.readFile(distFile, 'utf8', (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Failed to read built userscript');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  if (urlPath.startsWith('/src/')) {
    const fileName = decodeURIComponent(urlPath.slice('/src/'.length));
    if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Invalid module path');
      return;
    }
    const targetPath = path.join(srcDir, fileName);
    if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Module not found');
      return;
    }
    fs.readFile(targetPath, 'utf8', (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Failed to read module');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
