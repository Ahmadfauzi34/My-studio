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
    <p>
      <a class="btn" href="/Remake_for_AI_Studio.user.js">Install / Download Remake_for_AI_Studio.user.js</a>
      <a class="btn" style="background:#0f766e;margin-left:8px;" href="/preview">Buka Preview UI Sandbox</a>
    </p>
    <p><small>GitHub Release URL (untuk ditempel di <strong>Tampermonkey → Utilitas → Import from URL</strong>):</small><br />
    <code>https://github.com/Ahmadfauzi34/My-studio/releases/latest/download/Remake_for_AI_Studio.user.js</code></p>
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

function renderPreviewHtml() {
  const scriptTags = getModuleFiles()
    .filter((f) => /^\d{2}_.*\.js$/.test(f))
    .map((f) => `  <script src="/preview/src/${encodeURIComponent(f)}"></script>`)
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Preview UI Sandbox — Remake for AI Studio</title>
</head>
<body>
${scriptTags}
  <script>
  (() => {
    const Z = window.__aisZero;
    if (!Z) return;

    const DEMO_MODELS = [
      {
        id: 'models/gemini-2.5-pro',
        name: 'Gemini 2.5 Pro',
        defaultTemp: 1,
        defaultTopP: 0.95,
        thinkingLevels: [1, 2, 3],
        defaultThinkingLevel: 2,
      },
      {
        id: 'models/gemini-2.5-flash',
        name: 'Gemini 2.5 Flash',
        defaultTemp: 1,
        defaultTopP: 0.95,
        thinkingLevels: [6, 4, 1, 2, 3],
        defaultThinkingLevel: 2,
      },
      {
        id: 'models/gemini-2.0-flash',
        name: 'Gemini 2.0 Flash',
        defaultTemp: 1,
        defaultTopP: 0.95,
        thinkingLevels: [],
        defaultThinkingLevel: null,
      },
    ];

    function applySandboxRpcState() {
      if (!Z.rpc?.state) return;
      const st = Z.rpc.state;
      st.models = DEMO_MODELS.slice();
      st.imageModels = [DEMO_MODELS[1]];
      st.ttsModels = [{ id: 'models/gemini-2.5-flash-preview-tts', name: 'Gemini 2.5 Flash TTS' }];
      st.modelsFetched = true;
      st.waaReady = true;
      st.siteWiped = true;
      st.errorText = '';
      st.statusTone = 'ok';
      st.statusText = 'Preview Sandbox (Offline Demo)';
      st.accountInfo = { email: 'preview@sandbox.local', uIndex: '0', avatarUrl: '' };

      if (Z.db?.store?.prefs && !DEMO_MODELS.some((m) => m.id === Z.db.store.prefs.modelId)) {
        Z.db.store.prefs.modelId = DEMO_MODELS[0].id;
      }

      Z.emit('models:loaded', st.models);
      Z.emit('account:updated', st.accountInfo);
      Z.emit('rpc:status');
    }

    function seedSampleConversation() {
      if (!Z.db?.store?.ready) return;
      const chat = Z.db.getActiveChat?.();
      if (!chat) return;
      const msgs = Z.db.getActiveMessages?.() || [];
      if (msgs.length > 0) return;

      const uid = Z.dom?.uid || ((p) => p + '_' + Math.random().toString(36).slice(2, 8));
      const now = Date.now();
      chat.title = 'Preview Sandbox — Remake UI';
      const sample = [
        {
          id: uid('msg'),
          role: 'user',
          text: 'Tampilkan contoh respons Markdown, blok kode, dan panel pemikiran untuk preview tampilan modular.',
          timestamp: now - 4000,
        },
        {
          id: uid('msg'),
          role: 'model',
          thought: 'Memeriksa komponen UI modular: Turn Cards, Markdown renderer, syntax highlighter, Theme Studio, dan Minimap.',
          text: [
            '### Preview UI Modular Aktif',
            '',
            'Seluruh **15 modul** dari \\x60src/\\x60 dimuat langsung ke halaman sandbox ini:',
            '',
            '- **Theme Studio & Preset**: Coba tombol palet tema di sidebar/header untuk mengganti tema secara langsung.',
            '- **Markdown & Code Blocks**: Blok kode di bawah dirender oleh \\x6004_markdown.js\\x60.',
            '- **Composer Demo**: Anda bisa mengetik pesan lalu tekan **Send** untuk simulasi streaming.',
            '',
            '\\x60\\x60\\x60javascript',
            'function helloModularStudio(name = "AI Studio") {',
            '  return "Remake modular berjalan di " + name;',
            '}',
            'console.log(helloModularStudio());',
            '\\x60\\x60\\x60',
          ].join('\\n'),
          modelId: DEMO_MODELS[0].id,
          modelName: DEMO_MODELS[0].name,
          timestamp: now - 2000,
          isStreaming: false,
        },
      ];
      Z.db.store.bodies.set(chat.id, sample);
      chat.messageCount = sample.length;
      chat.updatedAt = now;
      Z.db.markChatDirty?.(chat.id);
      Z.emit('chats:indexed');
      Z.emit('chat:render');
      Z.emit('ui:renderAll');
    }

    if (Z.rpc) {
      const activeTimers = new Map();
      Z.rpc.fetchModels = async () => applySandboxRpcState();
      Z.rpc.stopGeneration = (chatId) => {
        const cid = chatId || Z.db?.getActiveChat?.()?.id;
        if (!cid) return;
        const timer = activeTimers.get(cid);
        if (timer) {
          clearInterval(timer);
          activeTimers.delete(cid);
        }
        Z.rpc.state.activeStreams?.delete(cid);
        Z.emit('rpc:generating', { chatId: cid, generating: false, cancelled: true });
        Z.emit('chat:render');
      };
      Z.rpc.runGeneration = async () => {
        if (!Z.db?.store?.ready) await Z.db.initDb();
        const chat = Z.db.getActiveChat?.();
        if (!chat) return;
        const cid = chat.id;
        const ta = Z.uiRefs?.composerTa;
        const draft = String(ta?.value ?? Z.db.getChatDraft?.(cid) ?? '').trim();
        if (!draft) return;

        const uid = Z.dom?.uid || ((p) => p + '_' + Math.random().toString(36).slice(2, 8));
        const messages = await Z.db.loadChatBody(cid);
        const userMsg = { id: uid('msg'), role: 'user', text: draft, timestamp: Date.now() };
        messages.push(userMsg);

        if (ta) {
          ta.value = '';
          Z.dom?.autoResize?.(ta, 18, 210);
        }
        Z.db.setChatDraft?.(cid, '', false);

        const modelId = Z.db.store.prefs.modelId || DEMO_MODELS[0].id;
        const modelName = Z.rpc.getModelDisplayName?.(modelId) || 'Gemini 2.5 Pro';
        const modelMsg = {
          id: uid('msg'),
          role: 'model',
          thought: 'Menjalankan simulasi respons di mode Preview Sandbox lokal...',
          text: '',
          modelId,
          modelName,
          timestamp: Date.now(),
          isStreaming: true,
        };
        messages.push(modelMsg);
        chat.messageCount = messages.length;
        chat.updatedAt = Date.now();
        Z.db.markChatDirty?.(cid);

        Z.rpc.state.activeStreams.set(cid, { chatId: cid, modelMsg, cancelled: false });
        Z.emit('rpc:generating', { chatId: cid, generating: true });
        Z.emit('chat:render');

        const reply = [
          'Ini adalah **simulasi streaming** dari mode **Preview Sandbox** untuk pesan Anda:',
          '',
          '> ' + draft.replace(/\\n/g, '\\n> '),
          '',
          'Semua tampilan kartu, tema, tombol aksi, dan penyimpanan lokal IndexedDB berasal langsung dari modul di \\x60src/\\x60.',
        ].join('\\n');

        let idx = 0;
        const timer = setInterval(() => {
          idx = Math.min(reply.length, idx + 8);
          modelMsg.text = reply.slice(0, idx);
          if (idx >= reply.length) {
            clearInterval(timer);
            activeTimers.delete(cid);
            modelMsg.isStreaming = false;
            Z.rpc.state.activeStreams.delete(cid);
            Z.db.markChatDirty?.(cid);
            Z.emit('rpc:generating', { chatId: cid, generating: false });
          }
          Z.emit('chat:render');
        }, 35);
        activeTimers.set(cid, timer);
      };
    }

    applySandboxRpcState();
    if (Z.db?.store?.ready) {
      seedSampleConversation();
      applySandboxRpcState();
    } else {
      Z.on('db:ready', () => {
        applySandboxRpcState();
        seedSampleConversation();
      });
    }
  })();
  </script>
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

  if (urlPath === '/preview' || urlPath === '/preview/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderPreviewHtml());
    return;
  }

  if (urlPath.startsWith('/preview/src/')) {
    const fileName = decodeURIComponent(urlPath.slice('/preview/src/'.length));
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
      const patched = fileName === '00_core.js'
        ? data.replace('try { if (window.top !== window.self) return; } catch (_) { return; }', '/* preview sandbox iframe allowed */')
        : data;
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(patched);
    });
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
