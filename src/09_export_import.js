// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 09_export_import.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 09: MARKDOWN ЭКСПОРТ / ИМПОРТ ЧАТОВ И ПРОМПТОВ (+ ZIP АРХИВЫ) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('09_export_import', { name: 'Markdown & ZIP Export / Import' })) return;

  const { h, uid, makeSvg, ICONS, triggerBlobDownload } = Z.dom;

  let toastEl = null;
  let toastTimer = null;

  function showToast(msg, ms = 3200) {
    const text = String(msg || '').trim();
    if (!text) return;
    if (!toastEl || !toastEl.isConnected) {
      const host = document.getElementById('__zero_root') || document.body || document.documentElement;
      if (!host) return;
      toastEl = h('div', { className: 'zs-toast', role: 'status', 'aria-live': 'polite' });
      host.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.classList.remove('visible');
      toastTimer = null;
    }, ms);
  }

  // ---------- ZIP (CRC32 + Store Writer + Store/DeflateRaw Reader) ----------
  const CRC32_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32Bytes(u8) {
    let crc = 0xffffffff;
    for (let i = 0; i < u8.length; i++) crc = CRC32_TABLE[(crc ^ u8[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeDosDateTime(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const yr = Math.max(1980, d.getFullYear()) - 1980;
    const mo = d.getMonth() + 1;
    const da = d.getDate();
    const hr = d.getHours();
    const mn = d.getMinutes();
    const sc = Math.floor(d.getSeconds() / 2);
    return {
      dosDate: ((yr & 0x7f) << 9) | ((mo & 0x0f) << 5) | (da & 0x1f),
      dosTime: ((hr & 0x1f) << 11) | ((mn & 0x3f) << 5) | (sc & 0x1f),
    };
  }

  function buildZipBlob(files) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    const { dosDate, dosTime } = makeDosDateTime(new Date());
    let offset = 0;

    for (const f of files) {
      const nameU8 = enc.encode(String(f.name || 'file.txt').replace(/^\/+/, ''));
      const dataU8 = f.data instanceof Uint8Array ? f.data : enc.encode(String(f.data ?? ''));
      const crc = crc32Bytes(dataU8);

      const lh = new ArrayBuffer(30);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataU8.length, true);
      lv.setUint32(22, dataU8.length, true);
      lv.setUint16(26, nameU8.length, true);
      lv.setUint16(28, 0, true);
      localParts.push(new Uint8Array(lh), nameU8, dataU8);

      const ch = new ArrayBuffer(46);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataU8.length, true);
      cv.setUint32(24, dataU8.length, true);
      cv.setUint16(28, nameU8.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralParts.push(new Uint8Array(ch), nameU8);

      offset += 30 + nameU8.length + dataU8.length;
    }

    let centralLen = 0;
    for (const p of centralParts) centralLen += p.length;
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralLen, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  function decodeZipFileName(nameBytes, isUtf8) {
    if (isUtf8) return new TextDecoder('utf-8', { fatal: false }).decode(nameBytes);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
    } catch (_) {
      try { return new TextDecoder('windows-1251', { fatal: false }).decode(nameBytes); } catch (_) {}
      return new TextDecoder('utf-8', { fatal: false }).decode(nameBytes);
    }
  }

  async function inflateDeflateRaw(compressedU8) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('ZIP deflate decompression is not supported in this browser');
    }
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([compressedU8]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function readZipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 22) throw new Error('Invalid ZIP file (too small)');

    let eocdOff = -1;
    const minSearch = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minSearch; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        const commentLen = dv.getUint16(i + 20, true);
        if (i + 22 + commentLen <= bytes.length) {
          eocdOff = i;
          break;
        }
      }
    }
    if (eocdOff < 0) throw new Error('Invalid ZIP archive (EOCD header not found)');

    const totalEntries = dv.getUint16(eocdOff + 10, true);
    const cdSize = dv.getUint32(eocdOff + 12, true);
    const cdOffset = dv.getUint32(eocdOff + 16, true);
    if (cdOffset + cdSize > eocdOff) throw new Error('Invalid ZIP Central Directory');

    const entries = [];
    let pos = cdOffset;
    for (let idx = 0; idx < totalEntries && pos + 46 <= cdOffset + cdSize; idx++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      const flags = dv.getUint16(pos + 8, true);
      const method = dv.getUint16(pos + 10, true);
      const compSize = dv.getUint32(pos + 20, true);
      const nameLen = dv.getUint16(pos + 28, true);
      const extraLen = dv.getUint16(pos + 30, true);
      const commentLen = dv.getUint16(pos + 32, true);
      const localOff = dv.getUint32(pos + 42, true);

      const nameBytes = bytes.subarray(pos + 46, pos + 46 + nameLen);
      const name = decodeZipFileName(nameBytes, (flags & 0x0800) !== 0).replace(/\\/g, '/');
      pos += 46 + nameLen + extraLen + commentLen;

      if (!name || name.endsWith('/') || name.startsWith('__MACOSX/') || name.endsWith('/.DS_Store')) continue;
      if (localOff + 30 > bytes.length || dv.getUint32(localOff, true) !== 0x04034b50) continue;

      const lfhNameLen = dv.getUint16(localOff + 26, true);
      const lfhExtraLen = dv.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + lfhNameLen + lfhExtraLen;
      if (dataStart + compSize > bytes.length) continue;

      const rawSlice = bytes.subarray(dataStart, dataStart + compSize);
      let outBytes;
      if (method === 0) outBytes = rawSlice;
      else if (method === 8) outBytes = await inflateDeflateRaw(rawSlice);
      else throw new Error(`Unsupported ZIP compression method (${method}) for ${name}`);

      entries.push({ name, bytes: outBytes });
    }
    return entries;
  }

  // ---------- Вспомогательные функции имён и Markdown ----------
  function sanitizeFileSlug(name, fallback = 'untitled') {
    const clean = String(name || '')
      .trim()
      .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/^\.+|\.+$/g, '')
      .trim()
      .slice(0, 120);
    return clean || fallback;
  }

  function uniqueZipPath(usedLower, baseName, ext = '.md', folder = '') {
    const safe = sanitizeFileSlug(baseName, 'untitled');
    const prefix = folder ? folder.replace(/\/+$/, '') + '/' : '';
    let idx = 1;
    let candidate = `${prefix}${safe}${ext}`;
    while (usedLower.has(candidate.toLowerCase())) {
      idx++;
      candidate = `${prefix}${safe} (${idx})${ext}`;
    }
    usedLower.add(candidate.toLowerCase());
    return candidate;
  }

  function stripExt(fileName) {
    return String(fileName || '').replace(/\.[^/.]+$/, '').trim();
  }

  function escapeMarkerCollision(text) {
    const s = String(text ?? '');
    if (!s.includes('<!--')) return s;
    return s.replace(/<!--\s*(ais-turn|zs-chat|zs-prompt|ais-vfile):/gi, '<!--\u200B$1:');
  }

  function unescapeMarkerCollision(text) {
    const s = String(text ?? '');
    if (!s.includes('\u200B')) return s;
    return s.replace(/<!--\u200B(ais-turn|zs-chat|zs-prompt|ais-vfile):/g, '<!--$1:');
  }

  function closeUnclosedFencesFast(text) {
    const s = String(text ?? '');
    if (!s.includes('```') && !s.includes('~~~')) return s;
    let openCh = '';
    let openLen = 0;
    let pos = 0;
    while (pos <= s.length) {
      const nl = s.indexOf('\n', pos);
      const end = nl === -1 ? s.length : nl;
      const line = s.slice(pos, end);
      const m = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
      if (m) {
        const seq = m[1];
        if (!openCh) {
          openCh = seq[0];
          openLen = seq.length;
        } else if (seq[0] === openCh && seq.length >= openLen && !(m[2] || '').trim()) {
          openCh = '';
          openLen = 0;
        }
      }
      if (nl === -1) break;
      pos = nl + 1;
    }
    return openCh ? `${s}\n${openCh.repeat(openLen)}` : s;
  }

  function formatBlockquote(text) {
    const s = String(text ?? '').replace(/\r\n?/g, '\n').trimEnd();
    if (!s) return '>';
    return s.replace(/^/gm, '> ');
  }

  // ---------- Сериализация и парсинг ЧАТОВ ----------
  function buildChatMarkdown(chat, msgs, zipPathMap = null) {
    const title = String(chat?.title || '').trim() || 'Untitled';
    const list = Array.isArray(msgs) ? msgs : [];
    const sysPrompt = Z.db.getActiveSystemPrompt?.(chat) || null;
    const sysId = Z.db.getChatSystemPromptId ? Z.db.getChatSystemPromptId(chat) : (chat?.systemPromptId ?? null);
    const headerMeta = {
      title,
      exportedAt: new Date().toISOString(),
      turnCount: list.length,
    };
    if (sysPrompt) {
      headerMeta.systemPromptId = sysPrompt.id;
      headerMeta.systemPromptTitle = String(sysPrompt.title || '').trim() || 'Untitled';
    } else if (sysId === null) {
      headerMeta.systemPromptId = null;
    }

    const chunks = [
      `# ${title}\n\n`,
      `<!-- zs-chat: ${JSON.stringify(headerMeta)} -->\n\n`,
    ];

    if (sysPrompt && (String(sysPrompt.text || '').trim() || String(sysPrompt.title || '').trim())) {
      const sysMeta = {
        id: sysPrompt.id,
        title: String(sysPrompt.title || '').trim() || 'Untitled',
      };
      const sysBody = escapeMarkerCollision(closeUnclosedFencesFast(String(sysPrompt.text || '').replace(/\r\n?/g, '\n'))).trimEnd();
      chunks.push(
        `<!-- ais-system: ${JSON.stringify(sysMeta)} -->\n`,
        `## System Instructions${sysMeta.title ? ` (${sysMeta.title})` : ''}\n\n`,
        `${sysBody}\n\n`
      );
    }

    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m) continue;
      const role = m.role === 'model' ? 'model' : 'user';
      // Мысли без thoughtSignature не сохраняем в MD-бэкап, чтобы не раздувать архивы мёртвым контекстом
      const turnMeta = { role };
      if (m.modelId) turnMeta.modelId = m.modelId;
      if (m.modelName) turnMeta.modelName = m.modelName;
      if (m.timestamp) turnMeta.timestamp = m.timestamp;
      if (m.durationMs) turnMeta.durationMs = m.durationMs;
      if (m.hidden) turnMeta.hidden = true;
      if (m.shielded) turnMeta.shielded = true;
      if (typeof m.thoughtHidden === 'boolean') turnMeta.thoughtHidden = m.thoughtHidden;
      if (m.edited) turnMeta.edited = true;
      if (m.abGroupId) turnMeta.abGroupId = m.abGroupId;
      if (m.abSide) turnMeta.abSide = m.abSide;
      if (Array.isArray(m.attachments) && m.attachments.length) {
        turnMeta.attachments = m.attachments.filter(Boolean).map((a) => {
          const out = {
            id: a.id,
            kind: a.kind || 'text',
            name: a.name || 'file',
            mimeType: a.mimeType || 'application/octet-stream',
            size: Number(a.size) || 0,
          };
          if (a.sha256) out.sha256 = a.sha256;
          else if (typeof a.mediaId === 'string' && a.mediaId.startsWith('m_') && a.mediaId.length > 2) out.sha256 = a.mediaId.slice(2);
          if (a.mediaId) out.mediaId = a.mediaId;
          if (a.driveId) out.driveId = a.driveId;
          if (a.driveOwner) out.driveOwner = a.driveOwner;
          if (a.pageCount != null && Number.isFinite(Number(a.pageCount)) && Number(a.pageCount) > 0) out.pageCount = Math.round(Number(a.pageCount));
          if (a.kind === 'youtube') {
            if (a.youtubeId) out.youtubeId = a.youtubeId;
            if (a.url) out.url = a.url;
          }
          if (a.startSec != null && Number.isFinite(Number(a.startSec)) && Number(a.startSec) >= 0) out.startSec = Math.round(Number(a.startSec));
          if (a.endSec != null && Number.isFinite(Number(a.endSec)) && Number(a.endSec) > 0) out.endSec = Math.round(Number(a.endSec));
          if (a.fps != null && Number.isFinite(Number(a.fps)) && Number(a.fps) >= 1 && Number(a.fps) <= 24) out.fps = Math.round(Number(a.fps));
          if (a.duration != null && Number.isFinite(Number(a.duration)) && Number(a.duration) > 0) out.duration = a.duration;
          if (a.hidden) out.hidden = true;
          if (a.trimmed) out.trimmed = true;
          if (Number.isFinite(Number(a.tokenCount)) && Number(a.tokenCount) > 0) out.tokenCount = Math.round(Number(a.tokenCount));
          if (a.tokenExact) out.tokenExact = true;
          if (out.kind === 'text') out.text = String(a.text ?? '');
          const mapKey = a.mediaId || a.driveId || a.sha256 || a.id;
          if (zipPathMap && mapKey && zipPathMap.has(mapKey)) {
            out.zipPath = zipPathMap.get(mapKey);
          }
          return out;
        });
      }

      const label = role === 'model'
        ? (m.modelName ? `Model (${m.modelName})` : 'Model')
        : 'User';
      const bodyStr = escapeMarkerCollision(closeUnclosedFencesFast(String(m.text || '').replace(/\r\n?/g, '\n')));
      chunks.push(
        `<!-- ais-turn: ${JSON.stringify(turnMeta)} -->\n`,
        `## ${label}\n\n`,
        `${bodyStr.trimEnd()}\n\n`
      );
    }

    return chunks.join('').trimEnd() + '\n';
  }

  function extractQuotedThought(block) {
    let b = String(block || '').replace(/^>\s*\*\[Thinking\]\*\s*\n(?:>\s*\n)?/i, '');
    b = b.replace(/^> ?/gm, '');
    return unescapeMarkerCollision(b).trimEnd();
  }

  function mergeRawTurns(rawTurns) {
    const out = [];
    for (let i = 0; i < rawTurns.length; i++) {
      const cur = rawTurns[i];
      if (cur.role === 'model' && cur.isThoughtChunk) {
        const thoughts = cur.text ? [cur.text] : [];
        let lastTh = cur;
        while (i + 1 < rawTurns.length && rawTurns[i + 1].role === 'model' && rawTurns[i + 1].isThoughtChunk) {
          i++;
          lastTh = rawTurns[i];
          if (lastTh.text) thoughts.push(lastTh.text);
        }
        const combinedThought = thoughts.join('\n\n');
        const next = rawTurns[i + 1];
        if (next && next.role === 'model' && !next.isThoughtChunk) {
          out.push({
            role: 'model',
            text: next.text,
            thought: combinedThought,
            modelId: next.modelId || null,
            modelName: next.modelName || null,
            timestamp: next.timestamp || Date.now(),
            durationMs: next.durationMs || 0,
            hidden: Boolean(next.hidden),
            shielded: Boolean(next.shielded),
            thoughtHidden: typeof next.thoughtHidden === 'boolean' ? next.thoughtHidden : undefined,
            edited: Boolean(next.edited),
            abGroupId: next.abGroupId || lastTh.abGroupId || undefined,
            abSide: next.abSide || lastTh.abSide || undefined,
            attachments: Array.isArray(next.attachments) ? next.attachments : undefined,
          });
          i++;
          continue;
        }
        out.push({
          role: 'model',
          text: '',
          thought: combinedThought,
          modelId: lastTh.modelId || null,
          modelName: lastTh.modelName || null,
          timestamp: lastTh.timestamp || Date.now(),
          durationMs: lastTh.durationMs || 0,
          hidden: Boolean(lastTh.hidden),
          shielded: Boolean(lastTh.shielded),
          thoughtHidden: typeof lastTh.thoughtHidden === 'boolean' ? lastTh.thoughtHidden : undefined,
          edited: Boolean(lastTh.edited),
          abGroupId: lastTh.abGroupId || undefined,
          abSide: lastTh.abSide || undefined,
        });
        continue;
      }
      out.push({
        role: cur.role === 'model' ? 'model' : 'user',
        text: cur.text,
        thought: '',
        modelId: cur.modelId || undefined,
        modelName: cur.modelName || undefined,
        timestamp: cur.timestamp || Date.now(),
        durationMs: cur.durationMs || undefined,
        hidden: cur.hidden ? true : undefined,
        shielded: cur.shielded ? true : undefined,
        thoughtHidden: typeof cur.thoughtHidden === 'boolean' ? cur.thoughtHidden : undefined,
        edited: cur.edited ? true : undefined,
        abGroupId: cur.abGroupId || undefined,
        abSide: cur.abSide || undefined,
        attachments: Array.isArray(cur.attachments) ? cur.attachments : undefined,
      });
    }
    return out;
  }

  function stripOptionalMetaLines(src) {
    const secMatches = [];
    let openCh = '';
    let openLen = 0;
    let pos = 0;
    const hRe = /^#{2,3}\s+(System Instructions|User|Assistant|Model)(?:\s*\(([^)]*)\))?\s*$/i;
    const boldRe = /^\*\*(User|Assistant|Model)\*\*:?\s*$/i;

    while (pos <= src.length) {
      const nl = src.indexOf('\n', pos);
      const end = nl === -1 ? src.length : nl;
      const line = src.slice(pos, end);
      const fm = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
      if (fm) {
        const seq = fm[1];
        if (!openCh) { openCh = seq[0]; openLen = seq.length; }
        else if (seq[0] === openCh && seq.length >= openLen && !(fm[2] || '').trim()) { openCh = ''; openLen = 0; }
      }
      if (!openCh) {
        const hm = line.match(hRe) || line.match(boldRe);
        if (hm) {
          secMatches.push({
            kind: hm[1].toLowerCase(),
            paren: (hm[2] || '').trim(),
            start: pos,
            bodyStart: nl === -1 ? src.length : nl + 1,
          });
        }
      }
      if (nl === -1) break;
      pos = nl + 1;
    }
    return secMatches;
  }

  function parseChatMarkdown(rawMd, fallbackTitle = 'Imported chat') {
    const src = String(rawMd || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    let title = null;
    let headerPromptId;
    let headerPromptTitle = '';

    const metaMatch = src.match(/^<!--\s*zs-chat:\s*(\{.*?\})\s*-->\s*$/m);
    if (metaMatch) {
      try {
        const parsedMeta = JSON.parse(metaMatch[1]);
        if (parsedMeta?.title && String(parsedMeta.title).trim()) title = String(parsedMeta.title).trim();
        if (Object.prototype.hasOwnProperty.call(parsedMeta || {}, 'systemPromptId')) {
          headerPromptId = parsedMeta.systemPromptId === null ? null : String(parsedMeta.systemPromptId || '');
        }
        if (parsedMeta?.systemPromptTitle) headerPromptTitle = String(parsedMeta.systemPromptTitle).trim();
      } catch (_) {}
    }
    if (!title) {
      const h1 = src.match(/^#\s+(.+)$/m);
      if (h1 && h1[1].trim()) title = h1[1].trim();
    }
    if (!title) title = String(fallbackTitle || '').trim() || 'Imported chat';

    const extractHeadSystemPrompt = (prefixSlice) => {
      if (!prefixSlice) return null;
      let sysMeta = null;
      const sysMetaM = prefixSlice.match(/^<!--\s*ais-system:\s*(\{.*?\})\s*-->\s*$/m);
      if (sysMetaM) {
        try { sysMeta = JSON.parse(sysMetaM[1]); } catch (_) {}
      }
      const sysHdrRe = /^#{2,3}\s+System Instructions(?:\s*\(([^)]*)\))?\s*$/im;
      const hm = sysHdrRe.exec(prefixSlice);
      if (!hm) return null;
      const bodyStart = hm.index + hm[0].length;
      const body = unescapeMarkerCollision(prefixSlice.slice(bodyStart).replace(/^\s*\n/, '')).trim();
      const sTitle = String(sysMeta?.title || hm[1] || headerPromptTitle || '').trim() || `${title} prompt`;
      const sId = sysMeta?.id || (typeof headerPromptId === 'string' && headerPromptId ? headerPromptId : null);
      if (!body && !sysMeta?.title) return null;
      return { id: sId, title: sTitle, text: body };
    };

    const markerRe = /^<!--\s*ais-turn:\s*(\{.*?\})\s*-->\s*$/gm;
    const markers = [];
    let m;
    while ((m = markerRe.exec(src)) !== null) {
      try {
        const meta = JSON.parse(m[1]);
        markers.push({ start: m.index, afterMarker: m.index + m[0].length, meta });
      } catch (_) {}
    }

    if (markers.length > 0) {
      const systemPrompt = extractHeadSystemPrompt(src.slice(0, markers[0].start));
      const rawTurns = [];
      for (let i = 0; i < markers.length; i++) {
        const cur = markers[i];
        const nextStart = i + 1 < markers.length ? markers[i + 1].start : src.length;
        let block = src.slice(cur.afterMarker, nextStart).replace(/^\s*\n/, '');
        block = block.replace(/^##\s+(?:User|Assistant|Model)(?:\s*\([^)]*\))?\s*\n+/i, '');
        if (cur.meta.thought) {
          block = extractQuotedThought(block);
        } else {
          if (cur.meta.vfile || cur.meta.file) {
            const fm = block.match(/^\[Attachment:\s*[^\]]+\]\s*\n+(`{3,})[^\n]*\n([\s\S]*)\n\1\s*$/);
            if (fm) block = fm[2];
          }
          block = unescapeMarkerCollision(block).trimEnd();
        }
        rawTurns.push({
          role: cur.meta.role === 'model' ? 'model' : 'user',
          isThoughtChunk: Boolean(cur.meta.thought),
          text: block,
          modelId: cur.meta.modelId || null,
          modelName: cur.meta.modelName || null,
          timestamp: Number(cur.meta.timestamp) || Date.now() + i,
          durationMs: Number(cur.meta.durationMs) || 0,
          hidden: Boolean(cur.meta.hidden),
          shielded: Boolean(cur.meta.shielded),
          thoughtHidden: typeof cur.meta.thoughtHidden === 'boolean' ? cur.meta.thoughtHidden : undefined,
          edited: Boolean(cur.meta.edited),
          abGroupId: cur.meta.abGroupId || undefined,
          abSide: cur.meta.abSide || undefined,
          attachments: Array.isArray(cur.meta.attachments) ? cur.meta.attachments : null,
        });
      }
      return { title, systemPrompt, systemPromptId: headerPromptId, messages: mergeRawTurns(rawTurns) };
    }

    const secs = stripOptionalMetaLines(src);
    if (secs.length > 0) {
      let systemPrompt = null;
      const sysMetaM = src.slice(0, secs[0].start).match(/^<!--\s*ais-system:\s*(\{.*?\})\s*-->\s*$/m);
      let sysMeta = null;
      if (sysMetaM) {
        try { sysMeta = JSON.parse(sysMetaM[1]); } catch (_) {}
      }
      const rawTurns = [];
      for (let i = 0; i < secs.length; i++) {
        const cur = secs[i];
        const end = i + 1 < secs.length ? secs[i + 1].start : src.length;
        const body = src.slice(cur.bodyStart, end).trim();
        if (cur.kind === 'system instructions') {
          const cleanBody = unescapeMarkerCollision(body).trim();
          const sTitle = String(sysMeta?.title || cur.paren || headerPromptTitle || '').trim() || `${title} prompt`;
          if (cleanBody || sysMeta?.title) {
            systemPrompt = {
              id: sysMeta?.id || (typeof headerPromptId === 'string' && headerPromptId ? headerPromptId : null),
              title: sTitle,
              text: cleanBody,
            };
          }
          continue;
        }
        const isModel = cur.kind === 'model' || cur.kind === 'assistant';
        const isThought = /thinking/i.test(cur.paren);
        rawTurns.push({
          role: isModel ? 'model' : 'user',
          isThoughtChunk: isThought,
          text: isThought ? extractQuotedThought(body) : unescapeMarkerCollision(body),
          modelName: (!isThought && isModel && cur.paren) ? cur.paren : null,
        });
      }
      if (rawTurns.length > 0 || systemPrompt) {
        return { title, systemPrompt, systemPromptId: headerPromptId, messages: mergeRawTurns(rawTurns) };
      }
    }

    // Чистый .md без маркеров ролей: убираем заголовок # Title вверху и кладём как 1 сообщение User
    let plain = src;
    if (/^#\s+.+/.test(plain)) {
      plain = plain.replace(/^#\s+[^\n]*\n+/, '');
    }
    plain = plain.replace(/^<!--\s*zs-chat:[\s\S]*?-->\s*\n*/m, '').trim();
    const messages = plain ? [{ role: 'user', text: plain, timestamp: Date.now() }] : [];
    return { title, systemPrompt: null, systemPromptId: headerPromptId, messages };
  }

  // ---------- Сериализация и парсинг ПРОМПТОВ и СНИППЕТОВ ----------
  function buildPromptMarkdown(prompt, markerTag = 'zs-prompt') {
    const title = String(prompt?.title || '').trim() || 'Untitled';
    const meta = { title, exportedAt: new Date().toISOString() };
    const body = escapeMarkerCollision(String(prompt?.text || '').replace(/\r\n?/g, '\n'));
    return `# ${title}\n\n<!-- ${markerTag}: ${JSON.stringify(meta)} -->\n\n${body}${body && !body.endsWith('\n') ? '\n' : ''}`;
  }

  function parsePromptsFromMarkdown(rawMd, fallbackTitle = 'Imported prompt') {
    const src = String(rawMd || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

    // 1. Наш формат одного промпта/сниппета с маркером <!-- zs-prompt: {...} --> / <!-- zs-snippet: {...} -->
    const zpMatch = src.match(/^<!--\s*zs-(?:prompt|snippet):\s*(\{.*?\})\s*-->\s*\n?/m);
    if (zpMatch) {
      let meta = {};
      try { meta = JSON.parse(zpMatch[1]); } catch (_) {}
      const h1 = src.match(/^#\s+(.+)$/m);
      const title = (meta.title && String(meta.title).trim()) || (h1 && h1[1].trim()) || fallbackTitle || 'Untitled';
      const after = src.slice(zpMatch.index + zpMatch[0].length).replace(/^\n/, '');
      const text = unescapeMarkerCollision(after).replace(/\n$/, '');
      return [{ title, text }];
    }

    // 2. Сводный Markdown (формат ALL_PROMPTS.md / backup: "## 1. Name" + тело + "---")
    const multiRe = /^##\s+(?:\d+\.\s+)?(.+?)(?:\s+\[(?:ON|OFF)\])?\s*$/gm;
    const matches = [];
    let mm;
    while ((mm = multiRe.exec(src)) !== null) {
      matches.push({ title: mm[1].trim(), start: mm.index, bodyStart: mm.index + mm[0].length });
    }
    if (matches.length >= 1 && /^#\s+.*(?:System Instructions|Modular Tail Prompts)/im.test(src)) {
      const items = [];
      for (let i = 0; i < matches.length; i++) {
        const cur = matches[i];
        const end = i + 1 < matches.length ? matches[i + 1].start : src.length;
        let body = src.slice(cur.bodyStart, end).trim();
        body = body.replace(/\n+---\s*$/, '').trim();
        if (body === '*(empty)*') body = '';
        items.push({ title: cur.title || `Prompt ${i + 1}`, text: body });
      }
      if (items.length) return items;
    }

    // 3. Обычный одиночный .md / .txt файл
    const h1 = src.match(/^#\s+(.+)\n?/);
    let title = String(fallbackTitle || '').trim() || 'Imported prompt';
    let body = src;
    if (h1 && h1.index === 0) {
      if (h1[1].trim()) title = h1[1].trim();
      body = src.slice(h1[0].length).replace(/^\n/, '');
    }
    return [{ title, text: body.replace(/\n$/, '') }];
  }

  function parsePromptsFromJson(rawText, fallbackTitle = 'Imported prompt') {
    const parsed = JSON.parse(rawText);
    const list = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed?.prompts)
        ? parsed.prompts
        : (Array.isArray(parsed?.snippets)
          ? parsed.snippets
          : (Array.isArray(parsed?.modules) ? parsed.modules : null)));
    if (!Array.isArray(list)) return [];
    return list
      .filter(x => x && typeof x === 'object')
      .map((x, idx) => ({
        title: String(x.title ?? x.name ?? '').trim() || `${fallbackTitle} ${idx + 1}`,
        text: String(x.text ?? x.instruction ?? x.content ?? ''),
      }));
  }

  // ---------- Операции с локальными чатами и промптами (только IndexedDB Zero-Site) ----------
  async function exportChatMarkdown(chatId) {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const chat = Z.db.store.chats.find(c => c.id === chatId);
    if (!chat) return false;
    const msgs = await Z.db.loadChatBody(chatId);
    const md = buildChatMarkdown(chat, msgs);
    const fname = `${sanitizeFileSlug(chat.title, 'chat')}.md`;
    triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), fname);
    showToast(`Exported "${chat.title || 'Untitled'}" (${msgs.length} msgs)`);
    return true;
  }

  function guessMediaZipExt(att) {
    const nm = String(att?.name || '');
    const m = nm.match(/(\.[a-z0-9]{1,8})$/i);
    if (m) return m[1].toLowerCase();
    const mime = String(att?.mimeType || '').toLowerCase();
    if (mime === 'application/pdf') return '.pdf';
    if (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/')) {
      const sub = mime.split('/')[1]?.replace(/[^a-z0-9]/g, '') || 'bin';
      if (sub === 'jpeg') return '.jpg';
      if (sub === 'quicktime') return '.mov';
      if (sub === 'mpeg') return mime.startsWith('audio/') ? '.mp3' : '.mpg';
      return '.' + sub;
    }
    return '.bin';
  }

  function promptZipExportOptions(config = null) {
    const prefs = Z.db.store.prefs;
    const allowMd = Boolean(config?.allowMd);
    const modalTitle = String(config?.title || 'Export all local chats (.zip)');
    const modalMsg = String(config?.msg || 'Text & YouTube links are always preserved. Choose which binary attachments to pack into the archive (fetched from local IndexedDB or Google Drive):');
    return new Promise((resolve) => {
      const host = document.getElementById('__zero_root') || document.body;
      if (!host) {
        resolve({ format: 'zip', includeImages: true, includePdfs: true, includeMedia: true });
        return;
      }
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKey, true);
        backdrop.remove();
        resolve(val);
      };
      const imgCb = h('input', { type: 'checkbox', checked: prefs.exportIncludeImages !== false });
      const pdfCb = h('input', { type: 'checkbox', checked: prefs.exportIncludePdfs !== false });
      const mediaCb = h('input', { type: 'checkbox', checked: prefs.exportIncludeMedia !== false });
      const onConfirm = () => {
        const opts = {
          format: 'zip',
          includeImages: Boolean(imgCb.checked),
          includePdfs: Boolean(pdfCb.checked),
          includeMedia: Boolean(mediaCb.checked),
        };
        prefs.exportIncludeImages = opts.includeImages;
        prefs.exportIncludePdfs = opts.includePdfs;
        prefs.exportIncludeMedia = opts.includeMedia;
        Z.db.markPrefsDirty?.(true);
        finish(opts);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onConfirm(); }
      };
      const actions = [
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Cancel', onClick: () => finish(null) }),
      ];
      if (allowMd) {
        actions.push(h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Export (.md)', onClick: () => finish({ format: 'md' }) }));
      }
      actions.push(h('button', { type: 'button', className: 'zs-pill-btn primary', textContent: 'Export (.zip)', onClick: onConfirm }));
      const box = h('div', { className: 'zs-confirm-box', onClick: (e) => e.stopPropagation() },
        h('div', { className: 'zs-confirm-title', textContent: modalTitle }),
        h('div', { className: 'zs-confirm-msg', textContent: modalMsg }),
        h('div', { className: 'zs-zip-checks' },
          h('label', { className: 'zs-zip-chk-row' }, imgCb, h('span', { textContent: 'Download images into .zip' })),
          h('label', { className: 'zs-zip-chk-row' }, pdfCb, h('span', { textContent: 'Download PDFs into .zip' })),
          h('label', { className: 'zs-zip-chk-row' }, mediaCb, h('span', { textContent: 'Download videos & audio into .zip' }))
        ),
        h('div', { className: 'zs-confirm-actions' }, ...actions)
      );
      const backdrop = h('div', { className: 'zs-confirm-backdrop', onClick: () => finish(null) }, box);
      document.addEventListener('keydown', onKey, true);
      host.appendChild(backdrop);
    });
  }

  async function buildChatBackupZipBlob(opts = { includeImages: true, includePdfs: true, includeMedia: true }) {
    const chats = (Array.isArray(opts?.chats) && opts.chats.length) ? opts.chats : Z.db.store.chats;
    const usedNames = new Set();
    const zipPathMap = new Map();
    const files = [];

    const loadedBodies = await Promise.all(chats.map(async (chat) => ({
      chat,
      msgs: await Z.db.loadChatBody(chat.id),
    })));

    if (opts.includeImages || opts.includePdfs || opts.includeMedia) {
      const mediaTasks = [];
      for (const { msgs } of loadedBodies) {
        for (const m of msgs) {
          if (!Array.isArray(m?.attachments)) continue;
          for (const a of m.attachments) {
            if (!a) continue;
            const isImg = a.kind === 'image';
            const isPdf = a.kind === 'pdf';
            const isVidAud = a.kind === 'video' || a.kind === 'audio';
            if (!isImg && !isPdf && !isVidAud) continue;
            if ((isImg && !opts.includeImages) || (isPdf && !opts.includePdfs) || (isVidAud && opts.includeMedia === false)) continue;
            const mapKey = a.mediaId || a.driveId || a.sha256 || a.id;
            if (!mapKey || zipPathMap.has(mapKey)) continue;

            const rawStem = stripExt(a.name || '') || a.sha256 || a.id || 'media';
            const stem = sanitizeFileSlug(rawStem, 'media');
            const zp = uniqueZipPath(usedNames, stem, guessMediaZipExt(a), 'media');
            zipPathMap.set(mapKey, zp);
            mediaTasks.push({ mapKey, zp, att: a, blob: null });
          }
        }
      }

      // 1. Быстро забираем локальные блобы из IndexedDB параллельно
      await Promise.all(mediaTasks.map(async (task) => {
        if (!task.att.mediaId) return;
        try {
          const rec = await Z.db.getMediaRecord(task.att.mediaId);
          if (rec?.blob) task.blob = rec.blob;
        } catch (_) {}
      }));

      // 2. Все недостающие файлы с Google Drive скачиваем параллельным пулом (до 6 одновременно)
      const driveTasks = mediaTasks.filter(t => !t.blob && t.att.driveId && Z.rpc?.downloadDriveBlob);
      if (driveTasks.length) {
        let nextIdx = 0;
        let doneCount = 0;
        const concurrency = Math.min(6, driveTasks.length);
        showToast(`Downloading ${driveTasks.length} file(s) from Drive...`, 4000);
        const worker = async () => {
          while (nextIdx < driveTasks.length) {
            const task = driveTasks[nextIdx++];
            try {
              task.blob = await Z.rpc.downloadDriveBlob(task.att.driveId);
            } catch (_) {}
            doneCount++;
            if (driveTasks.length > 3 && (doneCount === driveTasks.length || doneCount % 3 === 0)) {
              showToast(`Downloading Drive files (${doneCount}/${driveTasks.length})...`, 2500);
            }
          }
        };
        await Promise.all(Array.from({ length: concurrency }, () => worker()));
      }

      for (const task of mediaTasks) {
        if (task.blob) {
          const bytes = new Uint8Array(await task.blob.arrayBuffer());
          files.push({ name: task.zp, data: bytes });
        } else {
          zipPathMap.delete(task.mapKey);
        }
      }
    }

    for (const { chat, msgs } of loadedBodies) {
      const md = buildChatMarkdown(chat, msgs, zipPathMap);
      const entryName = uniqueZipPath(usedNames, chat.title || 'Untitled', '.md');
      files.push({ name: entryName, data: md });
    }
    return { blob: buildZipBlob(files), chatCount: loadedBodies.length, mediaCount: zipPathMap.size };
  }

  async function exportAllChatsZip(explicitOpts = null) {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const chats = Z.db.store.chats;
    if (!chats.length) {
      showToast('No local chats to export');
      return false;
    }
    const opts = (explicitOpts && typeof explicitOpts === 'object')
      ? {
          includeImages: explicitOpts.includeImages !== false,
          includePdfs: explicitOpts.includePdfs !== false,
          includeMedia: explicitOpts.includeMedia !== false,
        }
      : await promptZipExportOptions();
    if (!opts) return false;

    const { blob, chatCount, mediaCount } = await buildChatBackupZipBlob(opts);
    const zipName = `remake_chats_${new Date().toISOString().slice(0, 10)}.zip`;
    triggerBlobDownload(blob, zipName);
    showToast(`Exported ${chatCount} chat(s)${mediaCount ? ` + ${mediaCount} media file(s)` : ''} to ${zipName}`);
    return true;
  }

  async function exportSingleChat(chatId, explicitOpts = null) {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const chat = Z.db.store.chats.find(c => c.id === chatId);
    if (!chat) return false;
    const opts = (explicitOpts && typeof explicitOpts === 'object')
      ? explicitOpts
      : await promptZipExportOptions({
          allowMd: true,
          title: `Export "${chat.title || 'Untitled'}"`,
          msg: 'Text & YouTube links are always preserved. Export as .zip to pack images, PDFs & audio/video inside the archive, or .md for text-only with local IDB/Drive links:',
        });
    if (!opts) return false;
    if (opts.format === 'md') {
      return exportChatMarkdown(chatId);
    }
    const zipOpts = {
      includeImages: opts.includeImages !== false,
      includePdfs: opts.includePdfs !== false,
      includeMedia: opts.includeMedia !== false,
      chats: [chat],
    };
    const { blob, mediaCount } = await buildChatBackupZipBlob(zipOpts);
    const zipName = `${sanitizeFileSlug(chat.title, 'chat')}.zip`;
    triggerBlobDownload(blob, zipName);
    const msgsLen = Z.db.store.bodies.get(chatId)?.length || chat.messageCount || 0;
    showToast(`Exported "${chat.title || 'Untitled'}" (${msgsLen} msgs${mediaCount ? `, ${mediaCount} media` : ''}) to ${zipName}`);
    return true;
  }

  function makeImportedChatRecord(parsed, sortOrderTs) {
    const chatId = uid('chat');
    const cleanMsgs = (parsed.messages || []).map((m, idx) => {
      const msg = {
        id: uid('msg'),
        role: m.role === 'model' ? 'model' : 'user',
        text: String(m.text || ''),
        timestamp: Number(m.timestamp) || (sortOrderTs + idx),
      };
      if (m.thought) msg.thought = String(m.thought);
      if (m.modelId) msg.modelId = m.modelId;
      if (m.modelName) msg.modelName = m.modelName;
      if (m.durationMs) msg.durationMs = m.durationMs;
      if (m.hidden) msg.hidden = true;
      if (m.shielded) msg.shielded = true;
      if (typeof m.thoughtHidden === 'boolean') msg.thoughtHidden = m.thoughtHidden;
      if (m.edited) msg.edited = true;
      if (m.abGroupId) msg.abGroupId = m.abGroupId;
      if (m.abSide) msg.abSide = m.abSide;
      if (Array.isArray(m.attachments) && m.attachments.length) {
        msg.attachments = m.attachments.map(a => ({ ...a }));
      }
      return msg;
    });
    const chatMeta = {
      id: chatId,
      title: String(parsed.title || '').trim() || 'Imported chat',
      sortOrder: sortOrderTs,
      updatedAt: sortOrderTs,
      messageCount: cleanMsgs.length,
    };
    return { chatMeta, cleanMsgs };
  }

  function normPromptText(text) {
    return String(text ?? '').replace(/\r\n?/g, '\n').trim();
  }

  function findExistingPromptByText(list, rawText) {
    const norm = normPromptText(rawText);
    if (!norm) return null;
    for (let i = 0; i < (list?.length || 0); i++) {
      if (normPromptText(list[i]?.text) === norm) return list[i];
    }
    return null;
  }

  const TEXT_EXT_RE = /\.(txt|md|markdown|js|mjs|cjs|ts|tsx|jsx|css|scss|less|html|htm|xml|svg|json|jsonl|yaml|yml|toml|ini|cfg|conf|env|csv|tsv|py|java|c|cc|cpp|h|hpp|cs|go|rs|rb|php|sh|bash|zsh|ps1|bat|cmd|sql|r|kt|swift|dart|lua|pl|tex|log)$/i;
  function isTextFileMeta(name = '', mimeType = '') {
    const m = String(mimeType || '').toLowerCase();
    if (m.startsWith('text/')) return true;
    if (m === 'application/json' || m === 'application/javascript' || m === 'application/x-javascript'
      || m === 'application/typescript' || m === 'application/xml' || m === 'application/xhtml+xml'
      || m === 'application/x-sh' || m === 'application/yaml' || m === 'application/sql') return true;
    return TEXT_EXT_RE.test(String(name || '').trim());
  }

  function inferDriveMediaKind(name = '', mimeType = '', hint = 'pdf') {
    if (isTextFileMeta(name, mimeType)) return 'text';
    const m = String(mimeType || '').toLowerCase();
    const nm = String(name || '');
    if (m.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(nm)) return 'image';
    if (m === 'application/pdf' || /\.pdf$/i.test(nm)) return 'pdf';
    if (m.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi|m4v)$/i.test(nm)) return 'video';
    if (m.startsWith('audio/') || /\.(mp3|wav|ogg|opus|m4a|flac|aac|weba)$/i.test(nm)) return 'audio';
    return hint === 'image' || hint === 'video' || hint === 'audio' ? hint : 'pdf';
  }

  function decodeBase64ToBytes(b64Raw) {
    const clean = String(b64Raw || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    if (!clean) return new Uint8Array(0);
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function extractNativeTextFromObj(obj) {
    if (!obj || typeof obj !== 'object') return '';
    if (typeof obj.text === 'string' && obj.text) return obj.text;
    if (Array.isArray(obj.parts)) {
      return obj.parts
        .filter(p => p && typeof p.text === 'string' && !p.thought)
        .map(p => p.text)
        .join('');
    }
    return '';
  }

  async function parseNativeAiStudioPromptAsync(jsonObj, fallbackTitle = 'Imported chat', opts = {}) {
    if (!jsonObj || typeof jsonObj !== 'object' || !jsonObj.chunkedPrompt) return null;
    const chunks = Array.isArray(jsonObj.chunkedPrompt?.chunks) ? jsonObj.chunkedPrompt.chunks : [];
    const title = String(jsonObj.title || fallbackTitle || 'Imported chat').trim() || 'Imported chat';
    const curAcctEmail = String(opts.ownerEmail ?? Z.rpc?.getAccountInfo?.()?.email ?? '').trim();
    const dlUnder25 = opts.downloadUnder25Mb !== false;
    const dlOver25 = opts.downloadOver25Mb !== false;
    const textDecoder = new TextDecoder('utf-8', { fatal: false });

    const sysText = extractNativeTextFromObj(jsonObj.systemInstruction);
    const sysTitle = String(jsonObj.systemInstruction?.title || jsonObj.systemInstruction?.name || '').trim() || `${title} prompt`;
    const systemPrompt = normPromptText(sysText) ? { title: sysTitle, text: sysText } : null;

    const saveInlineObj = async (obj, kindHint = 'image', fallbackName = 'attachment') => {
      if (!obj || !obj.data) return null;
      const mime = String(obj.mimeType || (kindHint === 'image' ? 'image/png' : (kindHint === 'audio' ? 'audio/mpeg' : 'application/octet-stream')));
      const extGuess = mime.includes('/') ? `.${mime.split('/')[1].split(';')[0].replace(/[^a-z0-9]/gi, '') || 'bin'}` : '';
      const name = String(obj.displayName || obj.name || '').trim() || `${fallbackName}${extGuess}`;
      const bytes = decodeBase64ToBytes(obj.data);
      if (!bytes.byteLength) return null;
      if (isTextFileMeta(name, mime)) {
        return {
          id: uid('att'),
          kind: 'text',
          name,
          mimeType: mime,
          size: bytes.byteLength,
          text: textDecoder.decode(bytes),
        };
      }
      const kind = inferDriveMediaKind(name, mime, kindHint);
      const blob = new Blob([bytes], { type: mime });
      const rec = await Z.db.saveMediaBlob({ blob, mimeType: mime, name, kind });
      if (!rec) return null;
      return {
        id: uid('att'),
        kind,
        name,
        mimeType: mime,
        size: rec.size,
        sha256: rec.sha256,
        mediaId: rec.id,
      };
    };

    const resolveDriveAtt = async (driveId, kindHint = 'pdf') => {
      if (!driveId) return null;
      let meta = null;
      if (Z.rpc?.getDriveFileMeta) {
        try { meta = await Z.rpc.getDriveFileMeta(driveId); } catch (_) {}
      }
      const name = String(meta?.name || '').trim() || `drive_${driveId.slice(0, 8)}${kindHint === 'image' ? '.png' : ''}`;
      const mime = String(meta?.mimeType || (kindHint === 'image' ? 'image/png' : (kindHint === 'audio' ? 'audio/mpeg' : (kindHint === 'video' ? 'video/mp4' : 'application/pdf'))));
      let size = Math.max(0, Number(meta?.size) || 0);
      const kind = inferDriveMediaKind(name, mime, kindHint);

      if (kind === 'text' && Z.rpc?.downloadDriveBlob) {
        try {
          const blob = await Z.rpc.downloadDriveBlob(driveId);
          if (blob) {
            const text = await blob.text();
            return {
              id: uid('att'),
              kind: 'text',
              name,
              mimeType: mime,
              size: blob.size,
              text,
            };
          }
        } catch (_) {}
      }

      const att = {
        id: uid('att'),
        kind,
        name,
        mimeType: mime,
        size,
        driveId: String(driveId),
      };
      if (curAcctEmail) att.driveOwner = curAcctEmail;

      const overInline = size > 25 * 1024 * 1024;
      const shouldDl = Z.rpc?.downloadDriveBlob && ((!overInline && dlUnder25) || (overInline && dlOver25));
      if (shouldDl) {
        try {
          const blob = await Z.rpc.downloadDriveBlob(driveId);
          if (blob && blob.size > 0) {
            const rec = await Z.db.saveMediaBlob({ blob, mimeType: mime, name, kind });
            if (rec) {
              att.mediaId = rec.id;
              att.sha256 = rec.sha256;
              att.size = rec.size;
            }
          }
        } catch (_) {}
      }
      return att;
    };

    const messages = [];
    let curTurn = null;
    const flushTurn = () => {
      if (!curTurn) return;
      if (curTurn.text || curTurn.thought || (curTurn.attachments && curTurn.attachments.length)) {
        if (curTurn.attachments && !curTurn.attachments.length) delete curTurn.attachments;
        messages.push(curTurn);
      }
      curTurn = null;
    };

    const modelRaw = String(jsonObj.runSettings?.model || '').replace(/^models\//, '');
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (!c || typeof c !== 'object') continue;
      const role = c.role === 'model' ? 'model' : 'user';
      if (curTurn && curTurn.role === 'model' && role === 'model' && c.isThought && curTurn.text) {
        flushTurn();
      }
      if (!curTurn || curTurn.role !== role) {
        flushTurn();
        const tsParsed = c.createTime ? Date.parse(c.createTime) : NaN;
        curTurn = {
          role,
          text: '',
          thought: '',
          timestamp: Number.isFinite(tsParsed) ? tsParsed : (Date.now() + i),
          modelName: role === 'model' && modelRaw ? modelRaw : undefined,
        };
      }

      const cText = extractNativeTextFromObj(c);
      if (role === 'model' && c.isThought) {
        if (cText) curTurn.thought = curTurn.thought ? `${curTurn.thought}\n\n${cText}` : cText;
      } else if (cText) {
        curTurn.text = curTurn.text ? `${curTurn.text}\n\n${cText}` : cText;
      }

      const chunkAtts = [];
      if (c.driveImage?.id) {
        const a = await resolveDriveAtt(c.driveImage.id, 'image');
        if (a) chunkAtts.push(a);
      }
      if (c.driveDocument?.id) {
        const a = await resolveDriveAtt(c.driveDocument.id, 'pdf');
        if (a) chunkAtts.push(a);
      }
      if (c.driveAudio?.id) {
        const a = await resolveDriveAtt(c.driveAudio.id, 'audio');
        if (a) chunkAtts.push(a);
      }
      if (c.driveVideo?.id) {
        const a = await resolveDriveAtt(c.driveVideo.id, 'video');
        if (a) chunkAtts.push(a);
      }
      if (c.inlineImage?.data) {
        const a = await saveInlineObj(c.inlineImage, 'image', 'image');
        if (a) chunkAtts.push(a);
      }
      if (c.inlineFile?.data) {
        const a = await saveInlineObj(c.inlineFile, 'pdf', 'file');
        if (a) chunkAtts.push(a);
      }
      if (c.inlineAudio?.data) {
        const a = await saveInlineObj(c.inlineAudio, 'audio', 'audio');
        if (a) chunkAtts.push(a);
      }
      if (c.inlineData?.data) {
        const a = await saveInlineObj(c.inlineData, inferDriveMediaKind('', c.inlineData.mimeType || ''), 'file');
        if (a) chunkAtts.push(a);
      }
      if (c.youtubeVideo && (c.youtubeVideo.id || c.youtubeVideo.url)) {
        const yInfo = c.youtubeVideo.url ? Z.dom?.parseYouTubeUrlInfo?.(c.youtubeVideo.url, true) : null;
        const vid = String(c.youtubeVideo.id || yInfo?.videoId || '').trim();
        if (vid) {
          chunkAtts.push({
            id: uid('att'),
            kind: 'youtube',
            name: `YouTube · ${vid}`,
            mimeType: 'video/youtube',
            size: 0,
            youtubeId: vid,
            url: c.youtubeVideo.url || `https://www.youtube.com/watch?v=${vid}`,
          });
        }
      }
      if (chunkAtts.length) {
        if (!curTurn.attachments) curTurn.attachments = [];
        curTurn.attachments.push(...chunkAtts);
      }
    }
    flushTurn();
    return { title, systemPrompt, systemPromptId: systemPrompt ? undefined : null, messages };
  }

  async function importChatsFromFiles(fileList) {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const files = Array.from(fileList || []);
    if (!files.length) return { count: 0, chatIds: [] };

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const parsedBatch = [];

    for (const file of files) {
      const name = String(file.name || 'import');
      if (/\.zip$/i.test(name)) {
        const buf = await file.arrayBuffer();
        const entries = await readZipEntries(buf);
        const zipMedia = new Map();
        for (const ent of entries) {
          if (ent.name.startsWith('media/')) zipMedia.set(ent.name, ent.bytes);
        }
        for (const ent of entries) {
          if (ent.name.startsWith('media/')) continue;
          const baseTitle = stripExt(ent.name.split('/').pop());
          if (/\.(json|prompt)$/i.test(ent.name)) {
            try {
              const obj = JSON.parse(decoder.decode(ent.bytes));
              const nat = await parseNativeAiStudioPromptAsync(obj, baseTitle);
              if (nat) parsedBatch.push(nat);
            } catch (_) {}
            continue;
          }
          if (!/\.(md|markdown|txt)$/i.test(ent.name)) continue;
          const text = decoder.decode(ent.bytes);
          const parsed = parseChatMarkdown(text, baseTitle);
          parsed._zipMedia = zipMedia;
          parsedBatch.push(parsed);
        }
      } else {
        const text = await file.text();
        const trimmed = text.trim();
        let handledJson = false;
        if (/\.(json|prompt)$/i.test(name) || trimmed.startsWith('{')) {
          try {
            const obj = JSON.parse(trimmed);
            if (obj && typeof obj === 'object' && obj.chunkedPrompt) {
              const nat = await parseNativeAiStudioPromptAsync(obj, stripExt(name));
              if (nat) parsedBatch.push(nat);
              handledJson = true;
            }
          } catch (_) {}
        }
        if (!handledJson) {
          parsedBatch.push(parseChatMarkdown(text, stripExt(name)));
        }
      }
    }

    if (!parsedBatch.length) {
      showToast('No chats found in selected file(s)');
      return { count: 0, chatIds: [] };
    }

    return commitParsedChatsBatch(parsedBatch);
  }

  async function commitParsedChatsBatch(parsedBatch) {
    const store = Z.db.store;
    const baseTs = Date.now();
    const addedIds = [];
    let addedPromptsCount = 0;

    const resolveImportedSystemPromptId = (parsed) => {
      const sp = parsed?.systemPrompt;
      if (sp && (normPromptText(sp.text) || String(sp.title || '').trim())) {
        const spNorm = normPromptText(sp.text);
        const spTitle = String(sp.title || '').trim() || `${String(parsed.title || '').trim() || 'Chat'} prompt`;
        if (sp.id && spNorm) {
          const byId = store.prompts.find(p => p.id === sp.id && normPromptText(p.text) === spNorm);
          if (byId) return byId.id;
        }
        const existing = spNorm
          ? findExistingPromptByText(store.prompts, spNorm)
          : store.prompts.find(p => String(p.title || '').trim() === spTitle);
        if (existing) return existing.id;

        const nowPr = Date.now() + addedPromptsCount;
        const newPrId = uid('pr');
        const newPr = {
          id: newPrId,
          title: spTitle,
          text: String(sp.text || ''),
          sortOrder: nowPr,
          updatedAt: nowPr,
        };
        store.prompts.unshift(newPr);
        Z.db.markPromptDirty(newPrId, false);
        addedPromptsCount++;
        return newPrId;
      }
      if (parsed?.systemPromptId === null) return null;
      return undefined;
    };

    // Идём в обратном порядке sortOrder, чтобы первый файл оказался самым верхним и активным
    for (let i = 0; i < parsedBatch.length; i++) {
      const parsed = parsedBatch[i];
      const zipMedia = parsed._zipMedia || null;
      const sortOrderTs = baseTs + (parsedBatch.length - i);
      const { chatMeta, cleanMsgs } = makeImportedChatRecord(parsed, sortOrderTs);
      const resolvedSysId = resolveImportedSystemPromptId(parsed);
      if (resolvedSysId !== undefined) chatMeta.systemPromptId = resolvedSysId;
      else chatMeta.systemPromptId = null;
      for (const msg of cleanMsgs) {
        if (!Array.isArray(msg.attachments)) continue;
        for (const a of msg.attachments) {
          if (!a) continue;
          if (a.zipPath && zipMedia && zipMedia.has(a.zipPath)) {
            const u8 = zipMedia.get(a.zipPath);
            const blob = new Blob([u8], { type: a.mimeType || 'application/octet-stream' });
            const rec = await Z.db.saveMediaBlob({ sha256: a.sha256, blob, mimeType: a.mimeType, name: a.name, kind: a.kind });
            if (rec) {
              a.mediaId = rec.id;
              a.sha256 = rec.sha256;
              a.size = rec.size;
            }
          } else if (a.kind !== 'text' && a.kind !== 'youtube') {
            const candId = a.mediaId || (a.sha256 ? `m_${a.sha256}` : '');
            if (candId) {
              let hasLocal = Boolean(Z.db.hasMediaBlobSync?.(candId));
              let existingRec = null;
              if (!hasLocal && Z.db.getMediaRecord) {
                try { existingRec = await Z.db.getMediaRecord(candId); } catch (_) {}
                hasLocal = Boolean(existingRec?.blob);
              }
              if (hasLocal) {
                a.mediaId = candId;
                if (!a.sha256 && (existingRec?.sha256 || candId.startsWith('m_'))) {
                  a.sha256 = existingRec?.sha256 || candId.slice(2);
                }
              } else {
                delete a.mediaId;
              }
            }
          }
          delete a.zipPath;
        }
      }
      store.chats.unshift(chatMeta);
      store.bodies.set(chatMeta.id, cleanMsgs);
      Z.db.markChatDirty(chatMeta.id, false);
      addedIds.push(chatMeta.id);
    }

    // Сортируем порядок чатов по убыванию sortOrder и активируем первый импортированный чат
    store.chats.sort((a, b) => (b.sortOrder || b.updatedAt || 0) - (a.sortOrder || a.updatedAt || 0));
    if (addedPromptsCount > 0) {
      store.prompts.sort((a, b) => (b.sortOrder || b.updatedAt || 0) - (a.sortOrder || a.updatedAt || 0));
    }
    store.prefs.activeChatId = addedIds[0];
    Z.db.syncActivePromptFromChat?.(store.chats.find(c => c.id === addedIds[0]));
    Z.uiState.editingTurnId = null;
    await Z.db.acquireChatLock?.(addedIds[0]);
    Z.db.markPrefsDirty(false);
    await Z.db.flushPendingSaves();

    Z.emit('ui:renderAll');
    showToast(`Imported ${addedIds.length} chat(s)${addedPromptsCount ? ` + ${addedPromptsCount} prompt(s)` : ''}`);
    return { count: addedIds.length, chatIds: addedIds, addedPromptsCount };
  }

  function getNamedTextStoreConfig(kind = 'prompt') {
    const isSnip = kind === 'snippet';
    const store = Z.db.store;
    return {
      isSnip,
      list: isSnip ? (Z.db.getSnippets ? Z.db.getSnippets() : (store.snippets || (store.snippets = []))) : store.prompts,
      idPrefix: isSnip ? 'sn' : 'pr',
      markerTag: isSnip ? 'zs-snippet' : 'zs-prompt',
      singular: isSnip ? 'snippet' : 'prompt',
      plural: isSnip ? 'snippets' : 'prompts',
      zipPrefix: isSnip ? 'remake_snippets' : 'remake_prompts',
      markItemDirty: (id, immediate = false) => (isSnip ? Z.db.markSnippetsDirty?.(immediate) : Z.db.markPromptDirty?.(id, immediate)),
      onUpdated: () => {
        if (isSnip) Z.emit('snippets:changed', { snippets: Z.db.store.snippets });
        else Z.ui?.renderPromptsList?.();
      },
    };
  }

  async function exportNamedTextMarkdown(itemId, kind = 'prompt') {
    await Z.db.initDb();
    const cfg = getNamedTextStoreConfig(kind);
    const p = cfg.list.find(x => x.id === itemId);
    if (!p) return false;
    const md = buildPromptMarkdown(p, cfg.markerTag);
    const fname = `${sanitizeFileSlug(p.title, cfg.singular)}.md`;
    triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), fname);
    showToast(`Exported ${cfg.singular} "${p.title || 'Untitled'}"`);
    return true;
  }

  async function exportAllNamedTextZip(kind = 'prompt') {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const cfg = getNamedTextStoreConfig(kind);
    if (!cfg.list.length) {
      showToast(`No local ${cfg.plural} to export`);
      return false;
    }
    const usedNames = new Set();
    const files = [];
    for (const p of cfg.list) {
      const md = buildPromptMarkdown(p, cfg.markerTag);
      const entryName = uniqueZipPath(usedNames, p.title || 'Untitled', '.md');
      files.push({ name: entryName, data: md });
    }
    const blob = buildZipBlob(files);
    const zipName = `${cfg.zipPrefix}_${new Date().toISOString().slice(0, 10)}.zip`;
    triggerBlobDownload(blob, zipName);
    showToast(`Exported ${files.length} ${cfg.singular}(s) to ${zipName}`);
    return true;
  }

  async function importNamedTextBatchWithDedupe(parsedBatch, kind = 'prompt') {
    const cfg = getNamedTextStoreConfig(kind);
    const seenTexts = new Set();
    const seenEmptyTitles = new Set();
    for (let i = 0; i < cfg.list.length; i++) {
      const nt = normPromptText(cfg.list[i]?.text);
      if (nt) seenTexts.add(nt);
      else seenEmptyTitles.add(String(cfg.list[i]?.title || '').trim());
    }

    const baseTs = Date.now();
    const addedIds = [];
    let skippedDupes = 0;
    for (let i = 0; i < (parsedBatch?.length || 0); i++) {
      const item = parsedBatch[i];
      if (!item || typeof item !== 'object') continue;
      const rawText = String(item.text || '');
      const nt = normPromptText(rawText);
      const cleanTitle = String(item.title || '').trim() || 'Untitled';
      if (nt) {
        if (seenTexts.has(nt)) { skippedDupes++; continue; }
        seenTexts.add(nt);
      } else {
        if (seenEmptyTitles.has(cleanTitle)) { skippedDupes++; continue; }
        seenEmptyTitles.add(cleanTitle);
      }
      const newId = uid(cfg.idPrefix);
      const ts = baseTs + (parsedBatch.length - i);
      cfg.list.unshift({
        id: newId,
        title: cleanTitle,
        text: rawText,
        sortOrder: ts,
        updatedAt: ts,
      });
      cfg.markItemDirty(newId, false);
      addedIds.push(newId);
    }

    if (addedIds.length) {
      cfg.list.sort((a, b) => (b.sortOrder || b.updatedAt || 0) - (a.sortOrder || a.updatedAt || 0));
      await Z.db.flushPendingSaves();
      cfg.onUpdated();
    }
    return { count: addedIds.length, skippedDupes, ids: addedIds, promptIds: addedIds };
  }

  async function importNamedTextFromFiles(fileList, kind = 'prompt') {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const cfg = getNamedTextStoreConfig(kind);
    const files = Array.from(fileList || []);
    if (!files.length) return { count: 0, skippedDupes: 0, ids: [], promptIds: [] };

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const parsedBatch = [];

    for (const file of files) {
      const name = String(file.name || cfg.singular);
      if (/\.zip$/i.test(name)) {
        const buf = await file.arrayBuffer();
        const entries = await readZipEntries(buf);
        const hasFolderMds = entries.some(e => /^(?:prompts|modules|snippets)\/.*\.(?:md|markdown|txt)$/i.test(e.name));
        for (const ent of entries) {
          const base = ent.name.split('/').pop();
          if (hasFolderMds && /^(?:ALL_PROMPTS\.md|ALL_MODULES\.md|aistudio_system_prompts\.json|modular_prompts_v1\.json)$/i.test(ent.name)) {
            continue;
          }
          const text = decoder.decode(ent.bytes);
          if (/\.json$/i.test(ent.name)) {
            try { parsedBatch.push(...parsePromptsFromJson(text, stripExt(base))); } catch (_) {}
          } else if (/\.(md|markdown|txt)$/i.test(ent.name)) {
            parsedBatch.push(...parsePromptsFromMarkdown(text, stripExt(base)));
          }
        }
      } else if (/\.json$/i.test(name)) {
        try {
          parsedBatch.push(...parsePromptsFromJson(await file.text(), stripExt(name)));
        } catch (err) {
          showToast(`Invalid JSON ${cfg.singular} file: ` + (err?.message || err));
        }
      } else {
        parsedBatch.push(...parsePromptsFromMarkdown(await file.text(), stripExt(name)));
      }
    }

    if (!parsedBatch.length) {
      showToast(`No ${cfg.plural} found in selected file(s)`);
      return { count: 0, skippedDupes: 0, ids: [], promptIds: [] };
    }

    const res = await importNamedTextBatchWithDedupe(parsedBatch, kind);
    const msg = res.count
      ? `Imported ${res.count} ${cfg.singular}(s)${res.skippedDupes ? ` (${res.skippedDupes} duplicate(s) skipped)` : ''}`
      : `All ${res.skippedDupes} ${cfg.singular}(s) already exist locally`;
    showToast(msg, 3600);
    return res;
  }

  function exportPromptMarkdown(promptId) { return exportNamedTextMarkdown(promptId, 'prompt'); }
  function exportAllPromptsZip() { return exportAllNamedTextZip('prompt'); }
  function importPromptsBatchWithDedupe(parsedBatch) { return importNamedTextBatchWithDedupe(parsedBatch, 'prompt'); }
  function importPromptsFromFiles(fileList) { return importNamedTextFromFiles(fileList, 'prompt'); }
  function exportSnippetMarkdown(snippetId) { return exportNamedTextMarkdown(snippetId, 'snippet'); }
  function exportAllSnippetsZip() { return exportAllNamedTextZip('snippet'); }
  function importSnippetsBatchWithDedupe(parsedBatch) { return importNamedTextBatchWithDedupe(parsedBatch, 'snippet'); }
  function importSnippetsFromFiles(fileList) { return importNamedTextFromFiles(fileList, 'snippet'); }

  function inspectNativeLocalStoragePrompts() {
    try {
      const raw = localStorage.getItem('aistudio_all_system_instructions');
      if (!raw) return { total: 0, nonEmpty: 0, uniqueNew: 0, items: [] };
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return { total: 0, nonEmpty: 0, uniqueNew: 0, items: [] };
      const existing = new Set((Z.db?.store?.prompts || []).map(p => normPromptText(p?.text)).filter(Boolean));
      const seenBatch = new Set();
      const items = [];
      for (let i = 0; i < arr.length; i++) {
        const x = arr[i];
        if (!x || typeof x !== 'object') continue;
        const text = String(x.text ?? x.instruction ?? x.content ?? '');
        const nt = normPromptText(text);
        if (!nt) continue;
        const title = String(x.title ?? x.name ?? '').trim() || `AI Studio Prompt ${i + 1}`;
        items.push({ title, text });
        if (!existing.has(nt)) seenBatch.add(nt);
      }
      return { total: arr.length, nonEmpty: items.length, uniqueNew: seenBatch.size, items };
    } catch (_) {
      return { total: 0, nonEmpty: 0, uniqueNew: 0, items: [] };
    }
  }

  async function importPromptsFromNativeLocalStorage() {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const info = inspectNativeLocalStoragePrompts();
    if (!info.items.length) {
      showToast('No non-empty AI Studio prompts found in localStorage');
      return { count: 0, skippedDupes: 0, promptIds: [] };
    }
    const res = await importPromptsBatchWithDedupe(info.items);
    const msg = res.count
      ? `Imported ${res.count} prompt(s) from localStorage${res.skippedDupes ? ` (${res.skippedDupes} duplicate(s) skipped)` : ''}`
      : `All ${res.skippedDupes} prompt(s) already exist locally`;
    showToast(msg, 3800);
    return res;
  }

  async function duplicateChat(chatId) {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const orig = Z.db.store.chats.find(c => c.id === chatId);
    if (!orig) return null;
    const origMsgs = await Z.db.loadChatBody(chatId);
    const now = Date.now();
    const newId = uid('chat');
    const clonedMsgs = (origMsgs || []).map((m, idx) => {
      const copy = {
        id: uid('msg'),
        role: m.role === 'model' ? 'model' : 'user',
        text: String(m.text || ''),
        timestamp: Number(m.timestamp) || (now + idx),
      };
      if (m.thought) copy.thought = String(m.thought);
      if (m.modelId) copy.modelId = m.modelId;
      if (m.modelName) copy.modelName = m.modelName;
      if (m.durationMs) copy.durationMs = m.durationMs;
      if (m.hidden) copy.hidden = true;
      if (m.shielded) copy.shielded = true;
      if (typeof m.thoughtHidden === 'boolean') copy.thoughtHidden = m.thoughtHidden;
      if (m.edited) copy.edited = true;
      if (m.abGroupId) copy.abGroupId = m.abGroupId;
      if (m.abSide) copy.abSide = m.abSide;
      if (m.groundingData) copy.groundingData = JSON.parse(JSON.stringify(m.groundingData));
      if (Array.isArray(m.attachments)) copy.attachments = m.attachments.map(a => ({ ...a }));
      return copy;
    });
    const baseTitle = String(orig.title || '').trim() || 'Untitled';
    const dupMeta = {
      id: newId,
      title: `${baseTitle} (copy)`,
      sortOrder: now,
      updatedAt: now,
      messageCount: clonedMsgs.length,
      systemPromptId: Z.db.getChatSystemPromptId ? Z.db.getChatSystemPromptId(orig) : (orig.systemPromptId ?? null),
      folderId: orig.folderId || null,
    };
    Z.db.store.chats.unshift(dupMeta);
    Z.db.store.bodies.set(newId, clonedMsgs);
    await Z.db.markChatDirty(newId, true);
    await Z.db.selectChat(newId);
    showToast(`Duplicated "${baseTitle}"`);
    return newId;
  }

  async function duplicateNamedText(itemId, kind = 'prompt') {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const cfg = getNamedTextStoreConfig(kind);
    const orig = cfg.list.find(p => p.id === itemId);
    if (!orig) return null;
    const now = Date.now();
    const newId = uid(cfg.idPrefix);
    const baseTitle = String(orig.title || '').trim() || 'Untitled';
    const newRec = {
      id: newId,
      title: `${baseTitle} (copy)`,
      text: String(orig.text || ''),
      sortOrder: now,
      updatedAt: now,
    };
    if (!cfg.isSnip && orig.folderId) newRec.folderId = orig.folderId;
    cfg.list.unshift(newRec);
    await cfg.markItemDirty(newId, true);
    cfg.onUpdated();
    showToast(`Duplicated "${baseTitle}"`);
    return newId;
  }
  function duplicatePrompt(promptId) { return duplicateNamedText(promptId, 'prompt'); }
  function duplicateSnippet(snippetId) { return duplicateNamedText(snippetId, 'snippet'); }

  function pickFilesAndRun(accept, handler) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = true;
    inp.style.display = 'none';
    inp.addEventListener('change', async () => {
      try {
        if (inp.files && inp.files.length) await handler(inp.files);
      } catch (err) {
        showToast('Import failed: ' + String(err?.message || err));
      } finally {
        inp.remove();
      }
    });
    (document.body || document.documentElement).appendChild(inp);
    inp.click();
  }

  async function importDrivePromptEntries(entries, opts = {}, onProgress = null) {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const list = Array.isArray(entries) ? entries.filter(Boolean) : [];
    if (!list.length) return { count: 0, chatIds: [], addedPromptsCount: 0 };

    const curAcctEmail = String(Z.rpc?.getAccountInfo?.()?.email || '').trim();
    const parsedBatch = new Array(list.length).fill(null);
    let nextIdx = 0;
    let doneCount = 0;
    const worker = async () => {
      while (nextIdx < list.length) {
        const i = nextIdx++;
        const ent = list[i];
        try {
          const blob = await Z.rpc.downloadDriveBlob(ent.id);
          const jsonObj = JSON.parse(await blob.text());
          const nat = await parseNativeAiStudioPromptAsync(jsonObj, ent.name || 'Drive chat', {
            downloadUnder25Mb: opts.downloadUnder25Mb !== false,
            downloadOver25Mb: opts.downloadOver25Mb !== false,
            ownerEmail: curAcctEmail,
          });
          if (nat) parsedBatch[i] = nat;
        } catch (err) {
          console.warn('[AISZero:driveImport]', ent?.name, err);
        } finally {
          doneCount++;
          onProgress?.(doneCount, list.length, ent?.name || '');
        }
      }
    };
    const concurrency = Math.min(3, list.length);
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    const valid = parsedBatch.filter(Boolean);
    if (!valid.length) {
      showToast('Failed to parse selected Google Drive chats');
      return { count: 0, chatIds: [], addedPromptsCount: 0 };
    }
    return commitParsedChatsBatch(valid);
  }

  function makeDropzone(acceptStr, titleText, subText, onFilesSelected) {
    const dropEl = h('div', {
      className: 'zs-imp-drop',
      tabIndex: 0,
      onClick: () => pickFilesAndRun(acceptStr, onFilesSelected),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pickFilesAndRun(acceptStr, onFilesSelected);
        }
      },
      onDragover: (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropEl.classList.add('is-drag-over');
      },
      onDragleave: (e) => {
        if (!dropEl.contains(e.relatedTarget)) dropEl.classList.remove('is-drag-over');
      },
      onDrop: async (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropEl.classList.remove('is-drag-over');
        const files = e.dataTransfer?.files;
        if (files && files.length) await onFilesSelected(files);
      },
    },
      makeSvg ? makeSvg(ICONS.upload, 20) : null,
      h('strong', { textContent: titleText }),
      h('span', { textContent: subText })
    );
    return dropEl;
  }

  function openChatImportModal() {
    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    let closed = false;
    let busy = false;
    const closeModal = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) { e.preventDefault(); e.stopPropagation(); closeModal(); }
    };

    const acct = Z.rpc?.getAccountInfo?.() || {};
    const acctText = acct.email ? `${acct.email} (/u/${acct.uIndex || '0'})` : `Current account (/u/${acct.uIndex || '0'})`;

    const dropEl = makeDropzone(
      '.md,.markdown,.txt,.zip,.json,.prompt',
      'Drop files here or click to choose',
      'Supports exported .md / .zip backups & native AI Studio .json / .prompt files',
      async (files) => {
        if (busy) return;
        busy = true;
        try {
          const res = await importChatsFromFiles(files);
          if (res?.count > 0) closeModal();
        } finally {
          busy = false;
        }
      }
    );

    const fmtBytes = (b) => Z.ui?.formatStorageBytes ? Z.ui.formatStorageBytes(b) : `${Math.max(1, Math.round((Number(b) || 0) / 1024))} KB`;
    let driveFiles = [];
    const selectedIds = new Set();
    let filterText = '';

    const statusEl = h('div', { className: 'zs-imp-status', textContent: '' });
    const searchIn = h('input', {
      type: 'text',
      className: 'zs-input',
      style: 'display:none; padding:5px 9px; font-size:12px;',
      placeholder: 'Filter Drive chats...',
      onInput: () => { filterText = searchIn.value.trim().toLowerCase(); renderDriveRows(); },
    });
    const listBox = h('div', { className: 'zs-imp-drv-list', style: 'display:none;' });
    const selControls = h('div', { className: 'zs-imp-drv-tools', style: 'display:none;' });
    const selCountSpan = h('span', { className: 'zs-imp-drv-meta', textContent: '' });

    const cbUnder25 = h('input', { type: 'checkbox', checked: true });
    const cbOver25 = h('input', { type: 'checkbox', checked: true });
    const checksBox = h('div', { className: 'zs-zip-checks', style: 'display:none; margin:2px 0 0;' },
      h('label', { className: 'zs-zip-chk-row', style: 'padding:6px 9px; font-size:12px;' }, cbUnder25, h('span', { textContent: 'Save media/PDF <= 25 MB to IndexedDB (works offline & across accounts)' })),
      h('label', { className: 'zs-zip-chk-row', style: 'padding:6px 9px; font-size:12px;' }, cbOver25, h('span', { textContent: 'Also cache > 25 MB files in IndexedDB (for re-upload to another account Drive)' }))
    );

    const importDriveBtn = h('button', {
      type: 'button',
      className: 'zs-pill-btn primary',
      style: 'display:none;',
      textContent: 'Import selected (0)',
    });
    const loadDriveBtn = h('button', {
      type: 'button',
      className: 'zs-pill-btn primary',
      style: 'padding:5px 11px; font-size:12px;',
      textContent: 'Load from Google Drive',
    });

    const syncImportBtnLabel = () => {
      importDriveBtn.textContent = `Import selected (${selectedIds.size})`;
      importDriveBtn.disabled = busy || selectedIds.size === 0;
      selCountSpan.textContent = driveFiles.length ? `Selected ${selectedIds.size} of ${driveFiles.length}` : '';
    };

    const getVisibleDriveFiles = () => (!filterText ? driveFiles : driveFiles.filter(f => String(f.name || '').toLowerCase().includes(filterText)));

    const renderDriveRows = () => {
      const visible = getVisibleDriveFiles();
      listBox.replaceChildren(...visible.map((f) => {
        const cb = h('input', {
          type: 'checkbox',
          checked: selectedIds.has(f.id),
          onChange: () => {
            if (cb.checked) selectedIds.add(f.id);
            else selectedIds.delete(f.id);
            syncImportBtnLabel();
          },
        });
        const dt = f.modifiedTime ? new Date(f.modifiedTime).toLocaleDateString() : '';
        return h('label', { className: 'zs-imp-drv-row', title: f.name || '' },
          cb,
          h('span', { className: 'zs-imp-drv-name', textContent: f.name || 'Untitled' }),
          h('span', { className: 'zs-imp-drv-meta', textContent: `${fmtBytes(f.size)}${dt ? ` · ${dt}` : ''}` })
        );
      }));
      syncImportBtnLabel();
    };

    selControls.append(
      h('button', {
        type: 'button',
        className: 'zs-pill-btn',
        style: 'padding:3px 9px; font-size:11.5px;',
        textContent: 'Select all',
        onClick: () => { for (const f of getVisibleDriveFiles()) selectedIds.add(f.id); renderDriveRows(); },
      }),
      h('button', {
        type: 'button',
        className: 'zs-pill-btn',
        style: 'padding:3px 9px; font-size:11.5px;',
        textContent: 'Clear',
        onClick: () => { for (const f of getVisibleDriveFiles()) selectedIds.delete(f.id); renderDriveRows(); },
      }),
      selCountSpan
    );

    loadDriveBtn.addEventListener('click', async () => {
      if (busy) return;
      if (!Z.rpc?.listDrivePromptFiles) {
        statusEl.textContent = 'Google Drive API helper unavailable';
        return;
      }
      busy = true;
      loadDriveBtn.disabled = true;
      statusEl.textContent = 'Loading AI Studio chats from Google Drive...';
      try {
        driveFiles = await Z.rpc.listDrivePromptFiles(500);
        selectedIds.clear();
        for (const f of driveFiles) selectedIds.add(f.id);
        if (!driveFiles.length) {
          statusEl.textContent = 'No AI Studio prompt files found on this account Google Drive.';
          listBox.style.display = 'none';
          checksBox.style.display = 'none';
          selControls.style.display = 'none';
          searchIn.style.display = 'none';
          importDriveBtn.style.display = 'none';
        } else {
          statusEl.textContent = `Found ${driveFiles.length} chat(s) in Google Drive. Existing prompt texts will not duplicate.`;
          searchIn.style.display = driveFiles.length > 6 ? '' : 'none';
          selControls.style.display = '';
          listBox.style.display = '';
          checksBox.style.display = '';
          importDriveBtn.style.display = '';
          loadDriveBtn.textContent = 'Refresh';
          renderDriveRows();
        }
      } catch (err) {
        statusEl.textContent = 'Drive error: ' + String(err?.message || err);
      } finally {
        busy = false;
        loadDriveBtn.disabled = false;
        syncImportBtnLabel();
      }
    });

    importDriveBtn.addEventListener('click', async () => {
      if (busy || !selectedIds.size) return;
      const chosen = driveFiles.filter(f => selectedIds.has(f.id));
      busy = true;
      loadDriveBtn.disabled = true;
      importDriveBtn.disabled = true;
      try {
        const res = await importDrivePromptEntries(chosen, {
          downloadUnder25Mb: Boolean(cbUnder25.checked),
          downloadOver25Mb: Boolean(cbOver25.checked),
        }, (done, total, nm) => {
          statusEl.textContent = `Importing ${done}/${total}: ${nm}`;
        });
        if (res?.count > 0) closeModal();
      } finally {
        busy = false;
        loadDriveBtn.disabled = false;
        syncImportBtnLabel();
      }
    });

    const box = h('div', { className: 'zs-confirm-box is-wide', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-confirm-title', textContent: 'Import chats' }),
      dropEl,
      h('div', { className: 'zs-imp-sep', textContent: 'or Google Drive' }),
      h('div', { className: 'zs-imp-drv-panel' },
        h('div', { className: 'zs-imp-drv-head' },
          h('div', null,
            h('div', { style: 'font-size:13px; font-weight:600; color:var(--ais-text,#e3e3e3);', textContent: 'Import from Google AI Studio Drive' }),
            h('div', { style: 'font-size:11px; color:var(--ais-muted,#9aa0a6);', textContent: acctText })
          ),
          loadDriveBtn
        ),
        searchIn,
        selControls,
        listBox,
        checksBox,
        statusEl
      ),
      h('div', { className: 'zs-confirm-actions' },
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Close', onClick: () => { if (!busy) closeModal(); } }),
        importDriveBtn
      )
    );
    const backdrop = h('div', { className: 'zs-confirm-backdrop', onClick: () => { if (!busy) closeModal(); } }, box);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
  }

  function openPromptImportModal() {
    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    let closed = false;
    let busy = false;
    const closeModal = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) { e.preventDefault(); e.stopPropagation(); closeModal(); }
    };

    const dropEl = makeDropzone(
      '.md,.markdown,.txt,.zip,.json',
      'Drop prompt files here or click to choose',
      'Supports .md / .zip / .json — duplicate prompt texts are skipped automatically',
      async (files) => {
        if (busy) return;
        busy = true;
        try {
          await importPromptsFromFiles(files);
          closeModal();
        } finally {
          busy = false;
        }
      }
    );

    const lsInfo = inspectNativeLocalStoragePrompts();
    const lsSubText = lsInfo.nonEmpty
      ? `Found ${lsInfo.nonEmpty} instruction(s) in localStorage (${lsInfo.uniqueNew} new, duplicates skipped automatically)`
      : 'No saved AI Studio system instructions in localStorage';

    const box = h('div', { className: 'zs-confirm-box', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-confirm-title', textContent: 'Import prompts' }),
      dropEl,
      h('div', { className: 'zs-imp-sep', textContent: 'or native AI Studio' }),
      h('div', { className: 'zs-imp-drv-panel' },
        h('div', { style: 'font-size:13px; font-weight:600; color:var(--ais-text,#e3e3e3);', textContent: 'AI Studio localStorage prompts' }),
        h('div', { style: 'font-size:11.5px; color:var(--ais-muted,#9aa0a6); line-height:1.35;', textContent: lsSubText }),
        h('button', {
          type: 'button',
          className: 'zs-pill-btn primary',
          style: 'margin-top:4px; width:100%; justify-content:center;',
          disabled: lsInfo.nonEmpty === 0,
          textContent: lsInfo.uniqueNew > 0 ? `Import from localStorage (${lsInfo.uniqueNew} new)` : 'Import from localStorage (check dupes)',
          onClick: async () => {
            if (busy) return;
            busy = true;
            try {
              await importPromptsFromNativeLocalStorage();
              closeModal();
            } finally {
              busy = false;
            }
          },
        })
      ),
      h('div', { className: 'zs-confirm-actions' },
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Close', onClick: () => { if (!busy) closeModal(); } })
      )
    );
    const backdrop = h('div', { className: 'zs-confirm-backdrop', onClick: () => { if (!busy) closeModal(); } }, box);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
  }

  function openSnippetImportModal() {
    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    let closed = false;
    let busy = false;
    const closeModal = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) { e.preventDefault(); e.stopPropagation(); closeModal(); }
    };

    const dropEl = makeDropzone(
      '.md,.markdown,.txt,.zip,.json',
      'Drop snippet / prompt files here or click to choose',
      'Supports .md / .txt / .zip / .json — duplicate snippet texts are skipped automatically',
      async (files) => {
        if (busy) return;
        busy = true;
        try {
          await importSnippetsFromFiles(files);
          closeModal();
        } finally {
          busy = false;
        }
      }
    );

    const box = h('div', { className: 'zs-confirm-box', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-confirm-title', textContent: 'Import quick snippets' }),
      dropEl,
      h('div', { className: 'zs-confirm-actions' },
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Close', onClick: () => { if (!busy) closeModal(); } })
      )
    );
    const backdrop = h('div', { className: 'zs-confirm-backdrop', onClick: () => { if (!busy) closeModal(); } }, box);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
  }

  Z.io = {
    showToast,
    buildZipBlob,
    readZipEntries,
    buildChatMarkdown,
    parseChatMarkdown,
    parseNativeAiStudioPromptAsync,
    buildPromptMarkdown,
    parsePromptsFromMarkdown,
    parsePromptsFromJson,
    exportChatMarkdown,
    exportSingleChat,
    buildChatBackupZipBlob,
    exportAllChatsZip,
    importChatsFromFiles,
    importDrivePromptEntries,
    openChatImportModal,
    duplicateChat,
    duplicatePrompt,
    duplicateSnippet,
    exportPromptMarkdown,
    exportAllPromptsZip,
    exportSnippetMarkdown,
    exportAllSnippetsZip,
    importPromptsFromFiles,
    importPromptsFromNativeLocalStorage,
    openPromptImportModal,
    importSnippetsFromFiles,
    importSnippetsBatchWithDedupe,
    openSnippetImportModal,
    pickChatImportFiles: () => pickFilesAndRun('.md,.markdown,.txt,.zip,.json,.prompt', importChatsFromFiles),
    pickPromptImportFiles: () => pickFilesAndRun('.md,.markdown,.txt,.zip,.json', importPromptsFromFiles),
    pickSnippetImportFiles: () => pickFilesAndRun('.md,.markdown,.txt,.zip,.json', importSnippetsFromFiles),
  };
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 09_export_import.js <<<<<<<<<<<<<<<<<<<<


