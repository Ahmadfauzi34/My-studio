// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 10_tokens_stt.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 10: ТОЧНЫЙ ПОДСЧЁТ ТОКЕНОВ (Google CountTokens), СЖАТИЕ КОД-БЛОКОВ (10+10), СКРЫТИЕ МЫСЛЕЙ И ГОЛОСОВОЙ ВВОД === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('10_tokens_stt', { name: 'Token Counter, Code Trimmer & Voice Input' })) return;

  const { h, makeSvg, ICONS } = Z.dom;
  const utf8Enc = new TextEncoder();

  // ---------- Вспомогательное форматирование ----------
  function formatBytesCompact(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    return n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;
  }

  function formatTokCompact(tok) {
    const n = Math.max(0, Math.round(Number(tok) || 0));
    if (n >= 999500) {
      const m = n / 1000000;
      return `${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, '')}kk`;
    }
    if (n >= 100000) return `${Math.round(n / 1000)}k`;
    if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return String(n);
  }

  function fastHash32(str) {
    const s = String(str || '');
    const n = s.length;
    if (n <= 262144) {
      let h1 = 0x811c9dc5 ^ n;
      for (let i = 0; i < n; i++) {
        h1 ^= s.charCodeAt(i);
        h1 = Math.imul(h1, 0x01000193);
      }
      return `${n}_${(h1 >>> 0).toString(36)}`;
    }
    let h1 = 0x811c9dc5 ^ n;
    for (let i = 0; i < 2048; i++) {
      h1 ^= s.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
    }
    const step = Math.max(1, Math.floor(n / 4096));
    for (let i = 2048; i < n - 2048; i += step) {
      h1 ^= s.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
    }
    for (let i = n - 2048; i < n; i++) {
      h1 ^= s.charCodeAt(i);
      h1 = Math.imul(h1, 0x01000193);
    }
    return `${n}_${(h1 >>> 0).toString(36)}`;
  }

  // ---------- 1. Вырезание середины код-блоков и текстовых файлов (от 20 строк) ----------
  const TRIM_MIN_LINES = 20;

  function getLineOffsets(str) {
    const s = String(str ?? '').replace(/\r\n?/g, '\n');
    const clean = s.endsWith('\n') ? s.slice(0, -1) : s;
    const hadTrailNl = s.endsWith('\n');
    const starts = [0];
    for (let i = 0; i < clean.length; i++) {
      if (clean.charCodeAt(i) === 10) starts.push(i + 1);
    }
    return { clean, hadTrailNl, starts, totalLines: starts.length };
  }

  function getTextLineCount(rawBody) {
    const clean = String(rawBody ?? '').replace(/\r\n?/g, '\n');
    const trimmedEnd = clean.endsWith('\n') ? clean.slice(0, -1) : clean;
    if (!trimmedEnd) return 0;
    let totalLines = 1;
    for (let i = 0; i < trimmedEnd.length; i++) {
      if (trimmedEnd.charCodeAt(i) === 10) totalLines++;
    }
    return totalLines;
  }

  function isTextTrimmable(rawBody) {
    return getTextLineCount(rawBody) >= TRIM_MIN_LINES;
  }

  function getOmittedLineBounds(codeBody) {
    const totalLines = getTextLineCount(codeBody);
    if (totalLines < TRIM_MIN_LINES) {
      return { headKeep: 0, tailKeep: 0, totalLines, charCut: false, trimmable: false };
    }
    if (totalLines > 22) return { headKeep: 10, tailKeep: 10, totalLines, charCut: false, trimmable: true };
    return { headKeep: 6, tailKeep: 6, totalLines, charCut: false, trimmable: true };
  }

  function sliceCodeZones(codeBody) {
    const { clean, hadTrailNl, starts, totalLines } = getLineOffsets(codeBody);
    const bounds = getOmittedLineBounds(codeBody);
    if (bounds.headKeep > 0 && bounds.tailKeep > 0 && totalLines > bounds.headKeep + bounds.tailKeep) {
      const headEndOff = starts[bounds.headKeep];
      const tailStartOff = starts[totalLines - bounds.tailKeep];
      const head = clean.slice(0, headEndOff > 0 ? headEndOff - 1 : 0);
      const mid = clean.slice(headEndOff, tailStartOff > 0 ? tailStartOff - 1 : headEndOff);
      const tail = clean.slice(tailStartOff);
      return { zoned: true, head, mid, tail, hadTrailNl, omittedLines: totalLines - bounds.headKeep - bounds.tailKeep };
    }
    return { zoned: false, head: '', mid: clean, tail: '', hadTrailNl, omittedLines: totalLines };
  }

  function formatOmittedBody(rawBody, labelKind = 'code') {
    const src = String(rawBody ?? '');
    if (!isTextTrimmable(src)) return src;
    const z = sliceCodeZones(src);
    const suffix = z.hadTrailNl ? '\n' : '';
    const tag = labelKind === 'text' ? 'file omitted' : 'code omitted';
    if (z.zoned) {
      const bytes = utf8Enc.encode(z.mid).length;
      return `${z.head}\n...[${tag}: ${z.omittedLines} lines, ${formatBytesCompact(bytes)}]...\n${z.tail}${suffix}`;
    }
    return src;
  }

  function formatOmittedCodeBody(codeBody) {
    return formatOmittedBody(codeBody, 'code');
  }

  function findCodeFencesInText(rawText) {
    const spans = [];
    if (!rawText || (!rawText.includes('```') && !rawText.includes('~~~'))) return spans;
    const text = String(rawText);
    let pos = 0;
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    let lang = '';
    let contentStart = 0;

    while (pos <= text.length) {
      const nl = text.indexOf('\n', pos);
      const end = nl === -1 ? text.length : nl;
      let lineNoCr = text.slice(pos, end);
      if (lineNoCr.endsWith('\r')) lineNoCr = lineNoCr.slice(0, -1);

      if (!inFence) {
        const m = lineNoCr.match(/^[ \t>]*(`{3,}|~{3,})([^\n]*)$/);
        if (m) {
          const ch = m[1][0];
          const info = (m[2] || '').trim();
          if (!(ch === '`' && info.includes('`'))) {
            inFence = true;
            fenceChar = ch;
            fenceLen = m[1].length;
            lang = info;
            contentStart = nl === -1 ? text.length : nl + 1;
          }
        }
      } else {
        const closeMatch = lineNoCr.match(/^[ \t>]*(`{3,}|~{3,})[ \t]*$/);
        if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
          spans.push({
            idx: spans.length,
            lang,
            contentStart,
            contentEnd: pos,
            content: text.slice(contentStart, pos),
          });
          inFence = false;
        }
      }
      if (nl === -1) break;
      pos = nl + 1;
    }

    if (inFence && contentStart <= text.length) {
      spans.push({
        idx: spans.length,
        lang,
        contentStart,
        contentEnd: text.length,
        content: text.slice(contentStart),
      });
    }
    return spans;
  }

  function applyTurnCodeCompression(rawText, omittedArr) {
    const arr = Array.isArray(omittedArr) ? omittedArr : (omittedArr instanceof Set ? Array.from(omittedArr) : []);
    if (!rawText || !arr.length) return String(rawText || '');
    const blockedSet = new Set(arr);
    const spans = findCodeFencesInText(rawText);
    if (!spans.length) return String(rawText || '');

    let out = '';
    let cursor = 0;
    let changed = false;
    for (let i = 0; i < spans.length; i++) {
      const sp = spans[i];
      if (!blockedSet.has(sp.idx)) continue;
      const compressed = formatOmittedCodeBody(sp.content);
      if (compressed === sp.content) continue;
      out += rawText.slice(cursor, sp.contentStart) + compressed;
      cursor = sp.contentEnd;
      changed = true;
    }
    if (!changed) return String(rawText || '');
    out += rawText.slice(cursor);
    return out;
  }

  function getEffectiveMessageText(msg) {
    if (!msg) return '';
    const raw = String(msg.text || '');
    if (!Array.isArray(msg.omittedCodeBlocks) || !msg.omittedCodeBlocks.length) return raw;
    return applyTurnCodeCompression(raw, msg.omittedCodeBlocks);
  }

  function isCodeBlockOmitted(msg, cbIdx) {
    return Boolean(msg && Array.isArray(msg.omittedCodeBlocks) && msg.omittedCodeBlocks.includes(cbIdx));
  }

  function toggleCodeBlockOmission(msgId, cbIdx) {
    const chat = Z.db?.getActiveChat?.();
    const msgs = Z.db?.getActiveMessages?.() || [];
    const m = msgs.find(x => x.id === msgId);
    if (!m || !chat || !Number.isInteger(cbIdx) || cbIdx < 0) return false;
    if (!Array.isArray(m.omittedCodeBlocks)) m.omittedCodeBlocks = [];
    const pos = m.omittedCodeBlocks.indexOf(cbIdx);
    const nextOmitted = pos === -1;
    if (nextOmitted) m.omittedCodeBlocks.push(cbIdx);
    else m.omittedCodeBlocks.splice(pos, 1);
    if (!m.omittedCodeBlocks.length) delete m.omittedCodeBlocks;
    Z.db.markChatDirty(chat.id);
    const liveCard = Z.uiRefs?.chatCol?.querySelector(`.zs-turn[data-msg-id="${m.id}"] .zs-code-card[data-cb-idx="${cbIdx}"]`);
    if (liveCard && typeof liveCard._zsSetCompressed === 'function') {
      Z.perf?.invalidateTurnHeight?.(chat.id, m.id);
      liveCard._zsSetCompressed(nextOmitted);
      Z.minimap?.scheduleUpdate?.();
      Z.turns?.schedulePinnedSubheads?.();
      Z.tokens?.scheduleVisualSync?.();
    } else {
      Z.turns?.patchTurnCard?.(m.id);
    }
    updateDomBadges();
    scheduleTokenRefresh(true);
    return nextOmitted;
  }

  // ---------- 2. Точный подсчёт токенов (кэш + IDB-персистенция + batched Google CountTokens) ----------
  const exactCache = new Map(); // cacheKey -> number
  const exactAnyModelCache = new Map(); // `${role}|${hash}` -> number (быстрый fallback для неактивных чатов без RPC)
  const inflightMap = new Map(); // cacheKey -> Promise<number|null>
  const requestQueue = [];
  const bgRequestQueue = [];
  let exactCacheSeq = 0;
  let exactResetVer = 0;
  const RECENT_RESOLVED_MAX = 512;
  const recentResolvedRing = [];
  const STR_META_MAX = 2500;
  const stringMetaCache = new Map();
  let lastLongStr = '';
  let lastLongMeta = null;
  let exactCacheHydrated = false;
  let tokSaveTimer = 0;
  let unsavedExactAdds = 0;
  let activeWorkers = 0;
  let refreshTimer = 0;
  let draftTimer = 0;
  let ctCooldownUntil = 0;
  let ctBackoffMs = 20000;
  let ctResumeTimer = 0;
  let didInitialStatusRefresh = false;

  function recordResolvedKey(key) {
    exactCacheSeq++;
    const bar = key.indexOf('|');
    const shortKey = bar >= 0 ? key.slice(bar + 1) : '';
    recentResolvedRing.push({ seq: exactCacheSeq, key, shortKey });
    if (recentResolvedRing.length > RECENT_RESOLVED_MAX) recentResolvedRing.shift();
  }

  function hasAnyPendingKeyResolved(pendingKeys, fromSeq, allowShortFallback = false) {
    if (!pendingKeys || !pendingKeys.length) return false;
    const delta = exactCacheSeq - fromSeq;
    if (delta <= 0) return false;
    if (delta <= recentResolvedRing.length) {
      const pendingSet = pendingKeys.length > 6 ? new Set(pendingKeys) : null;
      for (let i = recentResolvedRing.length - 1; i >= 0; i--) {
        const ev = recentResolvedRing[i];
        if (ev.seq <= fromSeq) break;
        if (pendingSet) {
          if (pendingSet.has(ev.key) || (allowShortFallback && ev.shortKey && pendingSet.has(ev.shortKey))) return true;
        } else {
          for (let j = 0; j < pendingKeys.length; j++) {
            const pk = pendingKeys[j];
            if (pk === ev.key || (allowShortFallback && ev.shortKey && pk === ev.shortKey)) return true;
          }
        }
      }
      return false;
    }
    for (let j = 0; j < pendingKeys.length; j++) {
      const pk = pendingKeys[j];
      if (exactCache.has(pk) || (allowShortFallback && exactAnyModelCache.has(pk))) return true;
    }
    return false;
  }

  function getStringMeta(str) {
    const s = String(str ?? '');
    if (!s) return { hash: '0_0', est: 0 };
    if (s.length <= 512000) {
      const hit = stringMetaCache.get(s);
      if (hit) return hit;
      const meta = { hash: fastHash32(s), est: estimateTokens(s) };
      if (stringMetaCache.size >= STR_META_MAX) {
        const oldest = stringMetaCache.keys().next().value;
        if (oldest !== undefined) stringMetaCache.delete(oldest);
      }
      stringMetaCache.set(s, meta);
      return meta;
    }
    if (lastLongStr === s && lastLongMeta) return lastLongMeta;
    const meta = { hash: fastHash32(s), est: estimateTokens(s) };
    lastLongStr = s;
    lastLongMeta = meta;
    return meta;
  }

  function indexAnyModelKey(key, val) {
    const bar = key.indexOf('|');
    if (bar >= 0) {
      const shortKey = key.slice(bar + 1);
      if (shortKey) exactAnyModelCache.set(shortKey, val);
    }
  }

  function hydrateExactCacheFromDb() {
    if (exactCacheHydrated) return;
    const entries = Z.db?.store?.exactTokEntries;
    if (!Z.db?.store?.ready || !Array.isArray(entries)) return;
    exactCacheHydrated = true;
    let added = 0;
    for (let i = 0; i < entries.length; i++) {
      const pair = entries[i];
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const k = String(pair[0] || '');
      const v = Number(pair[1]);
      if (k && Number.isFinite(v) && v >= 0 && !exactCache.has(k)) {
        const rounded = Math.round(v);
        exactCache.set(k, rounded);
        indexAnyModelKey(k, rounded);
        added++;
      }
    }
    if (added > 0) {
      exactResetVer++;
      exactCacheSeq++;
      scheduleVisualSync();
    }
  }

  function flushExactCacheToDb() {
    if (tokSaveTimer) { clearTimeout(tokSaveTimer); tokSaveTimer = 0; }
    unsavedExactAdds = 0;
    if (!Z.db?.store?.ready || !Z.db?.saveKvImmediate || !exactCache.size) return;
    const MAX_PERSIST = 12000;
    const all = Array.from(exactCache.entries());
    const trimmed = all.length > MAX_PERSIST ? all.slice(all.length - MAX_PERSIST) : all;
    Z.db.saveKvImmediate('tokcache_v1', trimmed);
  }

  function scheduleSaveExactCache() {
    if (unsavedExactAdds >= 200) {
      if (tokSaveTimer) clearTimeout(tokSaveTimer);
      tokSaveTimer = setTimeout(flushExactCacheToDb, 40);
      return;
    }
    if (tokSaveTimer) return;
    tokSaveTimer = setTimeout(flushExactCacheToDb, 1100);
  }

  function estimateTokens(str) {
    const s = String(str || '');
    if (!s) return 0;
    let ascii = 0;
    let punct = 0;
    const sampleLen = Math.min(s.length, 4096);
    for (let i = 0; i < sampleLen; i++) {
      const c = s.charCodeAt(i);
      if (c < 128) {
        ascii++;
        if (c === 10 || (c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126)) punct++;
      }
    }
    const nonAsciiRatio = 1 - (ascii / Math.max(1, sampleLen));
    const punctRatio = punct / Math.max(1, sampleLen);
    const avgCharsPerTok = 3.65 - nonAsciiRatio * 1.65 - Math.min(0.95, punctRatio * 3.1);
    return Math.max(1, Math.ceil(s.length / Math.max(1.5, avgCharsPerTok)));
  }

  function makeCacheKey(text, role = 'user', modelId = '') {
    const mid = modelId || Z.db?.store?.prefs?.modelId || 'default';
    return `${mid}|${role}|${getStringMeta(text).hash}`;
  }

  function lookupTokens(text, role = 'user', modelId = '', allowAnyModelFallback = false) {
    hydrateExactCacheFromDb();
    const s = String(text ?? '');
    if (!s.trim()) return { tokens: 0, exact: true, key: '', shortKey: '' };
    const mid = modelId || Z.db?.store?.prefs?.modelId || 'default';
    const meta = getStringMeta(s);
    const shortKey = `${role}|${meta.hash}`;
    const key = `${mid}|${shortKey}`;
    if (exactCache.has(key)) return { tokens: exactCache.get(key), exact: true, key, shortKey };
    if (allowAnyModelFallback && exactAnyModelCache.has(shortKey)) {
      return { tokens: exactAnyModelCache.get(shortKey), exact: false, anyModel: true, key, shortKey };
    }
    return { tokens: meta.est, exact: false, key, shortKey };
  }

  function storeExactCount(key, n) {
    while (exactCache.size >= 14000) {
      const oldest = exactCache.keys().next().value;
      if (oldest === undefined) break;
      exactCache.delete(oldest);
    }
    exactCache.set(key, n);
    indexAnyModelKey(key, n);
    recordResolvedKey(key);
    unsavedExactAdds++;
    scheduleSaveExactCache();
    scheduleVisualSync();
  }

  function pruneQueueForModel(activeModelId) {
    const dropWrong = (arr) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        const job = arr[i];
        if (!job || (activeModelId && job.modelId && job.modelId !== activeModelId)) {
          arr.splice(i, 1);
          inflightMap.delete(job.key);
          try { job.resolve(null); } catch (_) {}
        }
      }
    };
    dropWrong(requestQueue);
    dropWrong(bgRequestQueue);
  }

  function clearAllTokenQueues() {
    for (const arr of [requestQueue, bgRequestQueue]) {
      while (arr.length) {
        const job = arr.shift();
        if (!job) continue;
        inflightMap.delete(job.key);
        try { job.resolve(null); } catch (_) {}
      }
    }
  }

  function triggerRateLimitCooldown() {
    ctCooldownUntil = Date.now() + ctBackoffMs;
    ctBackoffMs = Math.min(120000, ctBackoffMs * 2);
    clearAllTokenQueues();
  }

  function pumpQueue() {
    const curModelId = Z.db?.store?.prefs?.modelId || '';
    pruneQueueForModel(curModelId);
    const now = Date.now();
    if (now < ctCooldownUntil) {
      if ((requestQueue.length > 0 || bgRequestQueue.length > 0) && !ctResumeTimer) {
        ctResumeTimer = setTimeout(() => {
          ctResumeTimer = 0;
          pumpQueue();
        }, Math.max(500, ctCooldownUntil - now + 100));
      }
      return;
    }
    while (activeWorkers < 2 && (requestQueue.length > 0 || (bgRequestQueue.length > 0 && activeWorkers === 0 && !Z.rpc?.isAnyGenerating?.()))) {
      const item = requestQueue.length > 0 ? requestQueue.shift() : bgRequestQueue.shift();
      if (!item) continue;
      if (curModelId && item.modelId && item.modelId !== curModelId) {
        inflightMap.delete(item.key);
        item.resolve(null);
        continue;
      }
      if (exactCache.has(item.key)) {
        inflightMap.delete(item.key);
        item.resolve(exactCache.get(item.key));
        continue;
      }
      activeWorkers++;
      Promise.resolve()
        .then(() => Z.rpc?.countTokensExact?.(item.text, item.role, item.modelId))
        .then((res) => {
          const n = Number(res);
          if (Number.isFinite(n) && n >= 0) {
            ctBackoffMs = 20000;
            storeExactCount(item.key, n);
            item.resolve(n);
          } else {
            item.resolve(null);
          }
        })
        .catch((err) => {
          if (err?.isRateLimit || /\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit|too many/i.test(String(err?.message || err || ''))) {
            triggerRateLimitCooldown();
          }
          item.resolve(null);
        })
        .finally(() => {
          inflightMap.delete(item.key);
          activeWorkers--;
          if (activeWorkers === 0 && requestQueue.length === 0 && bgRequestQueue.length === 0) {
            scheduleVisualSync();
          } else {
            pumpQueue();
          }
        });
    }
  }

  function enqueueExactCount(text, role = 'user', modelId = '', priority = true) {
    hydrateExactCacheFromDb();
    if (Date.now() < ctCooldownUntil) return Promise.resolve(null);
    const s = String(text ?? '');
    if (!s.trim() || s.length > 40000000) return Promise.resolve(s.trim() ? null : 0);
    if (!Z.rpc?.state?.liveFy || !Z.rpc?.state?.countTokensFn || !Z.rpc?.state?.modelProtos?.size) {
      return Promise.resolve(null);
    }
    const key = makeCacheKey(s, role, modelId);
    if (exactCache.has(key)) return Promise.resolve(exactCache.get(key));
    if (inflightMap.has(key)) return inflightMap.get(key);
    const p = new Promise((resolve) => {
      const job = { key, text: s, role, modelId, resolve };
      if (priority) requestQueue.push(job);
      else bgRequestQueue.push(job);
      pumpQueue();
    });
    inflightMap.set(key, p);
    return p;
  }

  function formatAttTextRawForTokens(att) {
    if (Z.rpc?.formatTextAttachmentForModel) return Z.rpc.formatTextAttachmentForModel(att, true);
    const nm = String(att?.name || 'file.txt').trim();
    const body = String(att?.text ?? '');
    return body ? `Attachment: ${nm}\n\n${body}` : `Attachment: ${nm} (empty file)`;
  }

  function formatAttTextForTokens(att) {
    if (Z.rpc?.formatTextAttachmentForModel) return Z.rpc.formatTextAttachmentForModel(att, false);
    const nm = String(att?.name || 'file.txt').trim();
    let body = String(att?.text ?? '');
    if (att?.trimmed && isTextTrimmable(body)) body = formatOmittedBody(body, 'text');
    return body ? `Attachment: ${nm}\n\n${body}` : `Attachment: ${nm} (empty file)`;
  }

  function lookupTextAttachmentMemo(att, isTrimmedVariant, mid, allowAnyModelFallback = false) {
    hydrateExactCacheFromDb();
    const sRef = att?.text ?? '';
    const nmRef = att?.name || '';
    const memoKey = isTrimmedVariant ? '_zsTokTrimMemo' : '_zsTokRawMemo';
    const m = att[memoKey];
    let hash;
    let est;
    let roleKey;
    if (m && m.text === sRef && m.name === nmRef) {
      hash = m.hash;
      est = m.est;
      roleKey = m.roleKey;
    } else {
      const formatted = isTrimmedVariant ? formatAttTextForTokens(att) : formatAttTextRawForTokens(att);
      if (!formatted.trim()) {
        att[memoKey] = { text: sRef, name: nmRef, hash: '', est: 0, roleKey: '' };
        return { tokens: 0, exact: true, key: '' };
      }
      const meta = getStringMeta(formatted);
      hash = meta.hash;
      est = meta.est;
      roleKey = `user|${hash}`;
      att[memoKey] = { text: sRef, name: nmRef, hash, est, roleKey };
    }
    if (!hash) return { tokens: 0, exact: true, key: '' };
    const key = `${mid}|user|${hash}`;
    if (exactCache.has(key)) return { tokens: exactCache.get(key), exact: true, key };
    if (allowAnyModelFallback && exactAnyModelCache.has(roleKey)) {
      return { tokens: exactAnyModelCache.get(roleKey), exact: false, anyModel: true, key };
    }
    return { tokens: est, exact: false, key };
  }

  function getAttachmentTokenInfo(att, modelId = '', allowAnyModelFallback = false) {
    if (!att) return { tokens: 0, origTokens: 0, exact: true, trimmed: false, key: '' };
    const mid = modelId || Z.db?.store?.prefs?.modelId || 'default';
    if (att.kind === 'text') {
      const rawInfo = lookupTextAttachmentMemo(att, false, mid, allowAnyModelFallback);
      if (rawInfo.exact && att.tokenCount !== rawInfo.tokens) {
        att.tokenCount = rawInfo.tokens;
        att.tokenExact = true;
      }
      const isTrim = Boolean(att.trimmed && isTextTrimmable(att.text));
      if (!isTrim) {
        return { tokens: rawInfo.tokens, origTokens: rawInfo.tokens, exact: rawInfo.exact, origExact: rawInfo.exact, trimmed: false, key: rawInfo.key };
      }
      const compInfo = lookupTextAttachmentMemo(att, true, mid, allowAnyModelFallback);
      return {
        tokens: compInfo.tokens,
        origTokens: rawInfo.tokens,
        exact: compInfo.exact,
        origExact: rawInfo.exact,
        trimmed: true,
        key: compInfo.key,
        origKey: rawInfo.key,
      };
    }
    hydrateExactCacheFromDb();
    const tcSig = (att.kind === 'youtube' || att.kind === 'video' || att.kind === 'audio')
      ? `|tc:${att.startSec ?? ''}:${att.endSec ?? ''}:${att.fps ?? ''}`
      : '';
    const baseMediaId = att.kind === 'youtube'
      ? (att.youtubeId || att.url || att.id)
      : (att.sha256 || att.driveId || att.mediaId || att.id);
    const key = `${mid}|media|mr3|${att.kind}|${baseMediaId}${tcSig}`;
    if (Z.db?.isAttachmentCleared?.(att)) {
      return { tokens: 0, exact: true, cleared: true, key };
    }
    if (exactCache.has(key)) {
      const n = Number(exactCache.get(key));
      if (Number.isFinite(n) && n > 0) {
        att.tokenCount = n;
        att.tokenExact = true;
        att.tokenTcSig = tcSig;
        att.mediaRes = 3;
        return { tokens: n, exact: true, key, tcSig };
      }
      exactCache.delete(key);
    }
    if (att.tokenExact && Number(att.tokenCount) > 0 && Number(att.mediaRes) === 3 && (att.tokenTcSig || '') === tcSig) {
      exactCache.set(key, Number(att.tokenCount));
      return { tokens: Number(att.tokenCount), exact: true, key, tcSig };
    }
    const mr = Z.rpc?.getDefaultMediaResolutionForModel?.(mid) || 3;
    const perPage = mr === 3 ? 1120 : 560;
    const fpsMul = (att.kind === 'youtube' || att.kind === 'video') && Number(att.fps) >= 1
      ? Math.min(24, Math.round(Number(att.fps)))
      : 1;
    let est;
    if (att.kind === 'image') {
      est = mr === 3 ? 1090 : 258;
    } else if (att.kind === 'youtube' || att.kind === 'video') {
      const sSec = (att.startSec != null && Number.isFinite(Number(att.startSec)) && Number(att.startSec) >= 0) ? Number(att.startSec) : 0;
      const eSec = (att.endSec != null && Number.isFinite(Number(att.endSec)) && Number(att.endSec) > sSec)
        ? Number(att.endSec)
        : (Number(att.duration) > sSec ? Number(att.duration) : 0);
      const baseVidEst = eSec > sSec
        ? Math.max(258, Math.round((eSec - sSec) * 295))
        : (att.kind === 'youtube' ? 2950 : Math.max(516, Math.round((Number(att.size) || 262144) / 300)));
      est = Math.round(baseVidEst * fpsMul);
    } else if (att.kind === 'audio') {
      est = Number(att.duration) > 0
        ? Math.max(32, Math.round(Number(att.duration) * 32))
        : Math.max(32, Math.round((Number(att.size) || 32768) / 500));
    } else if (Number(att.pageCount) > 0) {
      est = (Number(att.pageCount) * perPage) + 1;
    } else {
      est = Math.max(perPage + 1, Math.round((Number(att.size) || 2048) / 60));
    }
    const useStoredEst = Number(att.tokenCount) > 0 && Number(att.mediaRes) === mr && (att.tokenTcSig || '') === tcSig;
    return { tokens: useStoredEst ? Number(att.tokenCount) : est, exact: false, key, tcSig };
  }

  const mediaTokInflight = new Map();
  const failedMediaKeys = new Set();
  Z.on('tokens:cleared', () => {
    exactCache.clear();
    exactAnyModelCache.clear();
    recentResolvedRing.length = 0;
    exactResetVer++;
    exactCacheSeq++;
    failedMediaKeys.clear();
    clearAllTokenQueues();
    scheduleVisualSync();
  });
  Z.on('media:changed', () => {
    scheduleVisualSync();
  });

  function enqueueAttachmentTokenCount(att, modelId = '') {
    if (!att || att._uploading) return Promise.resolve(null);
    if (Date.now() < ctCooldownUntil) return Promise.resolve(null);
    if (Z.db?.isAttachmentCleared?.(att)) return Promise.resolve(0);
    const mid = modelId || Z.db?.store?.prefs?.modelId || '';
    if (att.kind === 'text') {
      const pRaw = enqueueExactCount(formatAttTextRawForTokens(att), 'user', mid, true).then((n) => {
        if (Number.isFinite(Number(n))) {
          att.tokenCount = Math.round(Number(n));
          att.tokenExact = true;
          scheduleVisualSync();
        }
        return n;
      });
      if (att.trimmed && isTextTrimmable(att.text)) {
        return enqueueExactCount(formatAttTextForTokens(att), 'user', mid, true).then((n) => {
          if (Number.isFinite(Number(n))) scheduleVisualSync();
          return n;
        });
      }
      return pRaw;
    }
    if (!Z.rpc?.state?.liveFy || !Z.rpc?.state?.countTokensFn || !Z.rpc?.state?.modelProtos?.size) {
      return Promise.resolve(null);
    }
    const cur = getAttachmentTokenInfo(att, mid);
    if (cur.exact) return Promise.resolve(cur.tokens);
    const failKey = `${cur.key}|${att.driveId ? 'd' : 'l'}`;
    if (failedMediaKeys.has(failKey)) return Promise.resolve(null);
    if (mediaTokInflight.has(cur.key)) return mediaTokInflight.get(cur.key);
    const p = Promise.resolve()
      .then(() => Z.rpc?.countMediaTokensExact?.(att, mid))
      .then((n) => {
        if (Number.isFinite(Number(n)) && Number(n) > 0) {
          const val = Math.round(Number(n));
          att.tokenCount = val;
          att.tokenExact = true;
          att.tokenTcSig = cur.tcSig || '';
          att.mediaRes = 3;
          storeExactCount(cur.key, val);
          scheduleVisualSync();
          return val;
        }
        if (att._countErr) failedMediaKeys.add(failKey);
        return null;
      })
      .catch((err) => {
        if (err?.isRateLimit || /\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit|too many/i.test(String(err?.message || err || ''))) {
          triggerRateLimitCooldown();
        }
        return null;
      })
      .finally(() => {
        mediaTokInflight.delete(cur.key);
      });
    mediaTokInflight.set(cur.key, p);
    return p;
  }

  function isThoughtExcluded(msg, prefsArg = null) {
    if (!msg) return false;
    if (msg.hidden) return true;
    if (typeof msg.thoughtHidden === 'boolean') return msg.thoughtHidden;
    const prefs = prefsArg || Z.db?.store?.prefs;
    return Boolean(prefs?.hideThoughtsCtx && !msg.shielded);
  }

  function setTextAndTitleIfChanged(el, text, title) {
    if (!el) return;
    if (el.textContent !== text) el.textContent = text;
    if (title !== undefined && el.title !== title) el.title = title;
  }

  function getMessageTokenInfo(msg, allowAnyModelFallback = false) {
    if (!msg) return { sent: 0, fullBodyTokens: 0, effBodyTokens: 0, exact: true, saved: 0, thoughtTok: 0, thoughtActive: 0, thoughtExact: true };
    const modelId = Z.db?.store?.prefs?.modelId || '';
    const hideTh = Boolean(Z.db?.store?.prefs?.hideThoughtsCtx);
    const fullBody = String(msg.text || '');
    const thStr = String(msg.thought || '');
    const atts = Array.isArray(msg.attachments) ? msg.attachments : null;
    let attSig = '';
    if (atts && atts.length) {
      for (let i = 0; i < atts.length; i++) {
        const a = atts[i];
        if (!a) continue;
        attSig += `${a.id}:${a.hidden ? 1 : 0}:${a.trimmed ? 1 : 0}:${a.tokenCount || 0}:${a.startSec ?? ''}:${a.endSec ?? ''}:${a.fps ?? ''};`;
      }
    }
    const memoKey = `${msg.role}|${msg.hidden ? 1 : 0}|${msg.thoughtHidden ?? ''}|${msg.shielded ? 1 : 0}|${msg.thoughtTokenCount || 0}|${(msg.omittedCodeBlocks || []).join(',')}|${modelId}|${hideTh ? 1 : 0}|${allowAnyModelFallback ? 1 : 0}|${exactResetVer}|${attSig}`;
    const memo = msg._zsMsgTokMemo;
    if (memo && memo.key === memoKey && memo.text === fullBody && memo.thought === thStr && memo.atts === atts) {
      if (!memo.pendingKeys || memo.pendingKeys.length === 0 || !hasAnyPendingKeyResolved(memo.pendingKeys, memo.seq, allowAnyModelFallback)) {
        memo.seq = exactCacheSeq;
        return memo.val;
      }
    }

    const pendingKeys = [];
    const effBody = getEffectiveMessageText(msg);
    const fullInfo = lookupTokens(fullBody, msg.role, modelId, allowAnyModelFallback);
    if (!fullInfo.exact && fullInfo.key) {
      pendingKeys.push(fullInfo.key);
      if (allowAnyModelFallback && fullInfo.shortKey) pendingKeys.push(fullInfo.shortKey);
    }
    const effInfo = effBody === fullBody ? fullInfo : lookupTokens(effBody, msg.role, modelId, allowAnyModelFallback);
    if (effBody !== fullBody && !effInfo.exact && effInfo.key) {
      pendingKeys.push(effInfo.key);
      if (allowAnyModelFallback && effInfo.shortKey) pendingKeys.push(effInfo.shortKey);
    }

    let attFull = 0;
    let attActive = 0;
    let attExact = true;
    if (atts) {
      for (const att of atts) {
        if (!att) continue;
        const ai = getAttachmentTokenInfo(att, modelId, allowAnyModelFallback);
        const origTok = ai.origTokens ?? ai.tokens;
        attFull += origTok;
        if (!att.hidden) {
          attActive += ai.tokens;
          if (!ai.exact && ai.key) {
            pendingKeys.push(ai.key);
            attExact = false;
          }
          if (ai.trimmed && ai.origExact === false) {
            if (ai.origKey) pendingKeys.push(ai.origKey);
            attExact = false;
          }
        }
      }
    }

    const serverThTok = Number(msg.thoughtTokenCount);
    const hasServerThTok = Number.isFinite(serverThTok) && serverThTok > 0;
    const thInfo = hasServerThTok
      ? { tokens: serverThTok, exact: true, fromServer: true, key: '', shortKey: '' }
      : (thStr.trim() ? { ...lookupTokens(thStr, 'model', modelId, allowAnyModelFallback), fromServer: false } : { tokens: 0, exact: true, fromServer: false, key: '', shortKey: '' });
    if (!thInfo.exact && thInfo.key) {
      pendingKeys.push(thInfo.key);
      if (allowAnyModelFallback && thInfo.shortKey) pendingKeys.push(thInfo.shortKey);
    }

    const thExcl = isThoughtExcluded(msg);
    const isThoughtOnlyExcluded = Boolean(thExcl && !msg.hidden && msg.role === 'model' && thStr.trim() && !fullBody.trim() && !attFull);
    const turnExcluded = Boolean(msg.hidden || isThoughtOnlyExcluded);
    const bodySent = turnExcluded ? 0 : (effInfo.tokens + attActive);
    const thoughtActive = !thExcl ? thInfo.tokens : 0;

    const val = {
      sent: bodySent,
      fullBodyTokens: fullInfo.tokens + attFull,
      effBodyTokens: effInfo.tokens + attActive,
      exact: effInfo.exact && (effBody === fullBody || fullInfo.exact) && (turnExcluded || attExact),
      saved: ((fullInfo.tokens + attFull) - bodySent) + (!msg.hidden && thExcl ? thInfo.tokens : 0),
      thoughtTok: thInfo.tokens,
      thoughtActive,
      thoughtExact: thInfo.exact,
      thoughtFromServer: Boolean(thInfo.fromServer),
      excluded: turnExcluded,
    };
    msg._zsMsgTokMemo = {
      key: memoKey,
      text: fullBody,
      thought: thStr,
      atts,
      seq: exactCacheSeq,
      pendingKeys: pendingKeys.length ? pendingKeys : null,
      val,
    };
    return val;
  }

  function getCodeBlockTokenInfo(rawCode, isOmitted) {
    const modelId = Z.db?.store?.prefs?.modelId || '';
    const orig = lookupTokens(rawCode, 'model', modelId);
    if (!isOmitted || !isTextTrimmable(rawCode)) {
      return { orig: orig.tokens, compressed: orig.tokens, exact: orig.exact, trimmed: false };
    }
    const compText = formatOmittedCodeBody(rawCode);
    const comp = lookupTokens(compText, 'model', modelId);
    return { orig: orig.tokens, compressed: comp.tokens, exact: orig.exact && comp.exact, trimmed: true };
  }

  function computeHeaderSummary() {
    const store = Z.db?.store;
    if (!store) return { totalSent: 0, limit: 1048576, pct: 0, sysTokens: 0, historySent: 0, draftTokens: 0, savedTokens: 0, exactAll: true };
    const modelId = store.prefs.modelId || '';
    const meta = Z.rpc?.getModelMeta?.(modelId);
    const limit = meta?.inputTokenLimit || 1048576;

    const sysPrompt = Z.db.getActiveSystemPrompt?.();
    const sysText = sysPrompt && sysPrompt.text ? sysPrompt.text.trim() : '';
    const sysInfo = lookupTokens(sysText, 'user', modelId);

    const draftVal = Z.uiRefs?.composerTa ? (Z.uiRefs.composerTa.value || '') : '';
    const draftInfo = draftVal.trim() ? lookupTokens(draftVal, 'user', modelId) : { tokens: 0, exact: true };
    let draftAttTokens = 0;
    let draftAttExact = true;
    let draftSaved = 0;
    const activeCid = store.prefs?.activeChatId;
    const draftAtts = activeCid ? (Z.db?.getDraftAttachments?.(activeCid) || []) : [];
    for (const att of draftAtts) {
      if (!att) continue;
      const ai = getAttachmentTokenInfo(att, modelId);
      const origTok = ai.origTokens ?? ai.tokens;
      if (att.hidden) {
        draftSaved += origTok;
        continue;
      }
      if (ai.trimmed) draftSaved += Math.max(0, origTok - ai.tokens);
      draftAttTokens += ai.tokens;
      if (!ai.exact) draftAttExact = false;
    }

    const msgs = Z.db.getActiveMessages?.() || [];
    let historySent = 0;
    let historySaved = 0;
    let historyExact = true;
    const pendingSet = new Set();
    if (!sysInfo.exact && sysInfo.key) pendingSet.add(sysInfo.key);
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const info = getMessageTokenInfo(m);
      historySent += info.sent;
      if (info.saved > 0) historySaved += info.saved;
      if (!info.exact) {
        historyExact = false;
        const pks = m?._zsMsgTokMemo?.pendingKeys;
        if (pks) for (let j = 0; j < pks.length; j++) pendingSet.add(pks[j]);
      }
    }

    const savedTokens = historySaved + draftSaved;
    const exactAll = sysInfo.exact && draftInfo.exact && draftAttExact && historyExact;
    const totalDraftTokens = draftInfo.tokens + draftAttTokens;
    const totalSent = sysInfo.tokens + historySent + totalDraftTokens;
    const pct = Math.min(100, (totalSent / Math.max(1, limit)) * 100);
    return {
      totalSent,
      limit,
      pct,
      sysId: sysPrompt?.id || '',
      sysTokens: sysInfo.tokens,
      sysExact: sysInfo.exact,
      historySent,
      historySaved,
      historyExact,
      draftTokens: totalDraftTokens,
      savedTokens,
      exactAll,
      pendingBaseKeys: pendingSet.size ? Array.from(pendingSet) : null,
    };
  }

  let lastHeaderBaseCache = null;

  function renderHeaderButtonSummary(s) {
    const hdrBtn = Z.uiRefs?.hdrTokBtn;
    if (!hdrBtn) return;
    hdrBtn.classList.toggle('is-warn', s.pct >= 80 && s.pct < 95);
    hdrBtn.classList.toggle('is-danger', s.pct >= 95);
    const prefix = s.exactAll ? '' : '~';
    const curEl = hdrBtn.querySelector('.zs-hdr-tok-cur');
    const limEl = hdrBtn.querySelector('.zs-hdr-tok-limit');
    const savEl = hdrBtn.querySelector('.zs-hdr-tok-saved');
    const curTxt = `${prefix}${s.totalSent.toLocaleString('en-US')}`;
    const limTxt = `/ ${formatTokCompact(s.limit)} tok`;
    if (curEl && limEl && ((s.savedTokens > 0) === Boolean(savEl))) {
      if (curEl.textContent !== curTxt) curEl.textContent = curTxt;
      if (limEl.textContent !== limTxt) limEl.textContent = limTxt;
      if (savEl) {
        const savTxt = `-${formatTokCompact(s.savedTokens)}`;
        if (savEl.textContent !== savTxt) savEl.textContent = savTxt;
      }
    } else {
      const nodes = [
        h('span', { className: 'zs-hdr-tok-cur', textContent: curTxt }),
        h('span', { className: 'zs-hdr-tok-limit', textContent: limTxt }),
      ];
      if (s.savedTokens > 0) {
        nodes.push(h('span', { className: 'zs-hdr-tok-saved', textContent: `-${formatTokCompact(s.savedTokens)}` }));
      }
      hdrBtn.replaceChildren(...nodes);
    }
    hdrBtn.title = `Context (${s.exactAll ? 'Google CountTokens' : 'estimating...'}): ${s.totalSent.toLocaleString('en-US')} / ${s.limit.toLocaleString('en-US')} (${s.pct.toFixed(1)}%)\nSystem: ${s.sysTokens.toLocaleString('en-US')} · Messages: ${s.historySent.toLocaleString('en-US')} · Draft: ${s.draftTokens.toLocaleString('en-US')} · Saved: ${s.savedTokens.toLocaleString('en-US')}\nClick to open Context Manager`;
  }

  function updateDraftDomOnly() {
    const store = Z.db?.store;
    if (!store) return;
    const cid = store.prefs?.activeChatId || '';
    const mid = store.prefs?.modelId || '';
    const sysId = Z.db.getActiveSystemPrompt?.()?.id || '';
    const msgCnt = (Z.db.getActiveMessages?.() || []).length;
    const baseInvalid = !lastHeaderBaseCache
      || lastHeaderBaseCache.cid !== cid
      || lastHeaderBaseCache.mid !== mid
      || lastHeaderBaseCache.sysId !== sysId
      || lastHeaderBaseCache.msgCnt !== msgCnt
      || lastHeaderBaseCache.exactResetVer !== exactResetVer
      || hasAnyPendingKeyResolved(lastHeaderBaseCache.pendingKeys, lastHeaderBaseCache.seq, false);
    if (baseInvalid) {
      updateDomBadges();
      return;
    }
    lastHeaderBaseCache.seq = exactCacheSeq;
    const base = lastHeaderBaseCache;
    const draftVal = Z.uiRefs?.composerTa ? (Z.uiRefs.composerTa.value || '') : '';
    const draftInfo = draftVal.trim() ? lookupTokens(draftVal, 'user', mid) : { tokens: 0, exact: true };
    const draftAtts = cid ? (Z.db?.getDraftAttachments?.(cid) || []) : [];
    let draftAttTokens = 0;
    let draftAttExact = true;
    let draftAttSaved = 0;
    for (const att of draftAtts) {
      if (!att) continue;
      const ai = getAttachmentTokenInfo(att, mid);
      const origTok = ai.origTokens ?? ai.tokens;
      if (att.hidden) {
        draftAttSaved += origTok;
        continue;
      }
      if (ai.trimmed) draftAttSaved += Math.max(0, origTok - ai.tokens);
      draftAttTokens += ai.tokens;
      if (!ai.exact) draftAttExact = false;
    }
    const totalDraftTokens = draftInfo.tokens + draftAttTokens;
    const totalSent = base.sysTokens + base.historySent + totalDraftTokens;
    const pct = Math.min(100, (totalSent / Math.max(1, base.limit)) * 100);
    renderHeaderButtonSummary({
      totalSent,
      limit: base.limit,
      pct,
      sysTokens: base.sysTokens,
      historySent: base.historySent,
      draftTokens: totalDraftTokens,
      savedTokens: base.historySaved + draftAttSaved,
      exactAll: base.sysExact && base.historyExact && draftInfo.exact && draftAttExact,
    });
  }

  function updateDomBadges() {
    // 1. Шапка чата
    const hdrBtn = Z.uiRefs?.hdrTokBtn;
    if (hdrBtn) {
      const s = computeHeaderSummary();
      const store = Z.db?.store;
      if (store) {
        const cid = store.prefs?.activeChatId || '';
        const mid = store.prefs?.modelId || '';
        const msgs = Z.db.getActiveMessages?.() || [];
        lastHeaderBaseCache = {
          cid,
          mid,
          sysId: s.sysId,
          msgCnt: msgs.length,
          exactResetVer,
          seq: exactCacheSeq,
          pendingKeys: s.pendingBaseKeys,
          limit: s.limit,
          sysTokens: s.sysTokens,
          sysExact: s.sysExact,
          historySent: s.historySent,
          historySaved: s.historySaved,
          historyExact: s.historyExact,
        };
      }
      renderHeaderButtonSummary(s);
    }

    // 2. Видимые сообщения + мысли + код-блоки
    const chatCol = Z.uiRefs?.chatCol;
    if (!chatCol) return;
    const msgs = Z.db?.getActiveMessages?.() || [];
    const byId = new Map();
    for (let i = 0; i < msgs.length; i++) byId.set(msgs[i].id, msgs[i]);

    const turnEls = chatCol.querySelectorAll('.zs-turn[data-msg-id]');
    for (const turnEl of turnEls) {
      const m = byId.get(turnEl.dataset.msgId);
      if (!m) continue;
      const info = getMessageTokenInfo(m);

      const tBadge = turnEl.querySelector('.zs-turn-tok-badge');
      if (tBadge) {
        const pre = info.exact ? '' : '~';
        const hasCompressedParts = (
          (Array.isArray(m.omittedCodeBlocks) && m.omittedCodeBlocks.length > 0) ||
          (Array.isArray(m.attachments) && m.attachments.some(a => a?.trimmed && !a?.hidden))
        ) && info.effBodyTokens < info.fullBodyTokens;
        if (m.hidden) {
          const nextTxt = `${pre}${info.fullBodyTokens.toLocaleString('en-US')} tok`;
          const nextTitle = `Excluded from AI context (${info.fullBodyTokens.toLocaleString('en-US')} tok)`;
          setTextAndTitleIfChanged(tBadge, nextTxt, nextTitle);
          tBadge.classList.add('is-excluded');
          tBadge.classList.remove('is-compressed');
        } else if (hasCompressedParts) {
          const nextTxt = `${pre}${info.effBodyTokens.toLocaleString('en-US')} / ${info.fullBodyTokens.toLocaleString('en-US')} tok`;
          const nextTitle = `Active in AI context: ${info.effBodyTokens.toLocaleString('en-US')} tok (saved ${(info.fullBodyTokens - info.effBodyTokens).toLocaleString('en-US')} tok via trimmed code/files)`;
          setTextAndTitleIfChanged(tBadge, nextTxt, nextTitle);
          tBadge.classList.remove('is-excluded');
          tBadge.classList.add('is-compressed');
        } else {
          const nextTxt = `${pre}${info.effBodyTokens.toLocaleString('en-US')} tok`;
          const nextTitle = `${info.exact ? 'Exact Google tokens' : 'Estimated tokens'}: ${info.fullBodyTokens.toLocaleString('en-US')}`;
          setTextAndTitleIfChanged(tBadge, nextTxt, nextTitle);
          tBadge.classList.remove('is-excluded', 'is-compressed');
        }
      }

      const thBadge = turnEl.querySelector('.zs-th-tok-badge');
      if (thBadge && m.thought) {
        const preTh = info.thoughtExact ? '' : '~';
        const excluded = isThoughtExcluded(m);
        const nextTxt = `${preTh}${info.thoughtTok.toLocaleString('en-US')} tok`;
        const nextTitle = info.thoughtFromServer
          ? `Server thinking + signature usage: ${info.thoughtTok.toLocaleString('en-US')} tok${excluded ? ' (hidden from context)' : ''}`
          : `Thinking summary text (${info.thoughtExact ? 'CountTokens' : 'est.'}): ${info.thoughtTok.toLocaleString('en-US')} tok${excluded ? ' (hidden from context)' : ''}`;
        setTextAndTitleIfChanged(thBadge, nextTxt, nextTitle);
        thBadge.classList.toggle('is-excluded', excluded);
      }

      const cbCards = turnEl.querySelectorAll('.zs-code-card[data-cb-idx]');
      for (const card of cbCards) {
        const cbIdx = Number(card.dataset.cbIdx);
        const rawCode = card._zsRawCode || '';
        const omitted = isCodeBlockOmitted(m, cbIdx);
        const cbInfo = getCodeBlockTokenInfo(rawCode, omitted);
        const cbBadge = card.querySelector('.zs-cb-tok-badge');
        if (cbBadge) {
          const preCb = cbInfo.exact ? '' : '~';
          const nextTxt = cbInfo.trimmed
            ? `${preCb}${formatTokCompact(cbInfo.compressed)} / ${formatTokCompact(cbInfo.orig)} tok`
            : `${preCb}${formatTokCompact(cbInfo.orig)} tok`;
          const nextTitle = cbInfo.trimmed
            ? `Compressed for AI: ${cbInfo.compressed.toLocaleString('en-US')} of ${cbInfo.orig.toLocaleString('en-US')} tokens`
            : `${cbInfo.exact ? 'Exact Google tokens' : 'Estimated tokens'}: ${cbInfo.orig.toLocaleString('en-US')}`;
          setTextAndTitleIfChanged(cbBadge, nextTxt, nextTitle);
        }
      }
    }

    // 3. Обновление токенов чатов в левом сайдбаре (сообщения | токены)
    const activeCid = Z.db?.store?.prefs?.activeChatId;
    const listBox = Z.uiRefs?.chatsListBox;
    if (listBox && Z.db?.store?.chats) {
      const chatById = new Map();
      for (const c of Z.db.store.chats) chatById.set(c.id, c);
      for (const badge of listBox.querySelectorAll('.zs-chat-nav-cnt[data-chat-id]')) {
        const cid = badge.dataset.chatId;
        const c = chatById.get(cid);
        if (!c) continue;
        if (cid === activeCid) c._zsTokCache = null;
        const info = getChatListTokenInfo(c);
        const cMsgs = Z.db.store.bodies.get(cid);
        const cnt = Array.isArray(cMsgs) ? cMsgs.length : (c.messageCount || 0);
        const cntStr = formatTokCompact(cnt);
        const msgEl = badge.querySelector('.zs-cnt-msgs');
        const tokEl = badge.querySelector('.zs-cnt-toks');
        const nextTokTxt = info.tokens === null ? '...' : `${info.exact ? '' : '~'}${formatTokCompact(info.tokens)}`;
        const nextTitle = info.tokens === null
          ? `${cnt.toLocaleString('en-US')} messages (loading token estimate...)`
          : `${cnt.toLocaleString('en-US')} messages | ${info.exact ? '' : '~'}${info.tokens.toLocaleString('en-US')} tokens`;
        if (msgEl && tokEl) {
          if (msgEl.textContent !== cntStr) msgEl.textContent = cntStr;
          if (tokEl.textContent !== nextTokTxt) tokEl.textContent = nextTokTxt;
          if (badge.title !== nextTitle) badge.title = nextTitle;
        } else {
          setTextAndTitleIfChanged(badge, `${cntStr} | ${nextTokTxt}`, nextTitle);
        }
      }
    }

    // 4. Бейджи токенов на вложениях в окне ввода и в чате
    const modelId = Z.db?.store?.prefs?.modelId || '';
    const attMap = new Map();
    for (const a of (activeCid ? Z.db?.getDraftAttachments?.(activeCid) : null) || []) {
      if (a?.id) attMap.set(a.id, a);
    }
    for (const m of msgs) {
      for (const a of (m?.attachments || [])) {
        if (a?.id) attMap.set(a.id, a);
      }
    }
    const rootEl = document.getElementById('__zero_root');
    if (rootEl && attMap.size) {
      for (const el of rootEl.querySelectorAll('.zs-att-tok-badge[data-att-id]')) {
        const a = attMap.get(el.dataset.attId);
        if (!a) continue;
        const info = getAttachmentTokenInfo(a, modelId);
        const pre = info.exact ? '' : '~';
        const showTrim = !a.hidden && info.trimmed && (info.origTokens ?? info.tokens) > info.tokens;
        setTextAndTitleIfChanged(
          el,
          `${pre}${formatTokCompact(info.tokens)} tok`,
          showTrim
            ? `Trimmed in AI context: ${pre}${info.tokens.toLocaleString('en-US')} of ${info.origTokens.toLocaleString('en-US')} tokens`
            : ''
        );
      }
    }
    Z.ui?.refreshContextManagerIfOpen?.();
  }

  function getTextTokenInfo(text, role = 'user') {
    const s = String(text ?? '');
    if (!s.trim()) return { tokens: 0, exact: true };
    const modelId = Z.db?.store?.prefs?.modelId || '';
    const info = lookupTokens(s, role, modelId);
    return { tokens: info.tokens, exact: info.exact };
  }

  function getChatListTokenInfo(chat) {
    if (!chat) return { tokens: 0, exact: true };
    hydrateExactCacheFromDb();
    const store = Z.db?.store;
    const msgs = store?.bodies?.get(chat.id);
    if (!Array.isArray(msgs)) return { tokens: null, exact: false };
    const modelId = store.prefs?.modelId || '';
    const isInactive = chat.id !== store.prefs?.activeChatId;
    const hideTh = Boolean(store.prefs?.hideThoughtsCtx);
    const cacheKey = `${msgs.length}|${chat.updatedAt || 0}|${chat._zsTokVer || 0}|${modelId}|${hideTh ? 1 : 0}|${exactResetVer}`;
    const prev = chat._zsTokCache;
    if (prev && prev.key === cacheKey && isInactive) {
      if (!prev.pendingKeys || prev.pendingKeys.length === 0 || !hasAnyPendingKeyResolved(prev.pendingKeys, prev.seq, true)) {
        prev.seq = exactCacheSeq;
        return prev.val;
      }
    }
    let total = 0;
    let exactAll = true;
    const pendingSet = new Set();
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m) continue;
      const info = getMessageTokenInfo(m, isInactive);
      total += info.sent;
      if (!info.exact) {
        exactAll = false;
        const pks = m._zsMsgTokMemo?.pendingKeys;
        if (pks) for (let j = 0; j < pks.length; j++) pendingSet.add(pks[j]);
      }
    }
    const val = { tokens: total, exact: exactAll };
    chat._zsTokCache = {
      key: cacheKey,
      val,
      seq: exactCacheSeq,
      pendingKeys: pendingSet.size ? Array.from(pendingSet) : null,
    };
    return val;
  }

  let visualSyncPending = false;
  let visualSyncTimer = 0;
  let draftVisualSyncPending = false;
  function scheduleVisualSync(immediate = false) {
    draftVisualSyncPending = false;
    if (immediate) {
      visualSyncPending = false;
      if (visualSyncTimer) { clearTimeout(visualSyncTimer); visualSyncTimer = 0; }
      updateDomBadges();
      return;
    }
    if (visualSyncPending) return;
    visualSyncPending = true;
    const isQueueActive = activeWorkers > 0 || requestQueue.length > 0 || bgRequestQueue.length > 0;
    const isScrolling = Boolean(Z.perf?.isFastScrolling?.() || Z.minimap?.state?.dragging);
    const delayMs = isScrolling ? 120 : (isQueueActive ? 140 : 0);
    const flush = () => {
      if (!visualSyncPending) return;
      if (Z.perf?.isFastScrolling?.() || Z.minimap?.state?.dragging) {
        visualSyncTimer = setTimeout(flush, 90);
        return;
      }
      visualSyncPending = false;
      visualSyncTimer = 0;
      updateDomBadges();
    };
    if (delayMs > 0) {
      visualSyncTimer = setTimeout(flush, delayMs);
    } else {
      requestAnimationFrame(flush);
      visualSyncTimer = setTimeout(flush, 32);
    }
  }

  function scheduleDraftVisualSync() {
    if (visualSyncPending || draftVisualSyncPending) return;
    draftVisualSyncPending = true;
    const flush = () => {
      if (!draftVisualSyncPending) return;
      draftVisualSyncPending = false;
      updateDraftDomOnly();
    };
    requestAnimationFrame(flush);
    setTimeout(flush, 32);
  }

  function queueAllActiveCounts(forceIncludeDraft = false) {
    hydrateExactCacheFromDb();
    if (!Z.rpc?.state?.liveFy || !Z.rpc?.state?.countTokensFn || !Z.rpc?.state?.modelProtos?.size) return;
    const store = Z.db?.store;
    if (!store) return;
    const modelId = store.prefs.modelId || '';
    pruneQueueForModel(modelId);
    if (Date.now() < ctCooldownUntil) return;

    const sysPrompt = Z.db.getActiveSystemPrompt?.();
    if (sysPrompt?.text?.trim()) enqueueExactCount(sysPrompt.text.trim(), 'user', modelId, true);

    if (forceIncludeDraft && Z.uiRefs?.composerTa?.value?.trim()) {
      enqueueExactCount(Z.uiRefs.composerTa.value, 'user', modelId, true);
    }

    const activeChatId = store.prefs?.activeChatId;
    for (const att of (activeChatId ? Z.db?.getDraftAttachments?.(activeChatId) : null) || []) {
      enqueueAttachmentTokenCount(att, modelId);
    }
    const msgs = Z.db.getActiveMessages?.() || [];
    // Считаем от конца к началу и ограничиваем некэшированные сообщения активного чата (чтобы чат на 1к сообщений не вызывал 429)
    let uncachedQueued = 0;
    const MAX_UNCACHED_PER_REFRESH = 60;
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (!m || m.isStreaming) continue;
      if (Array.isArray(m.attachments)) {
        for (const att of m.attachments) enqueueAttachmentTokenCount(att, modelId);
      }
      if (m.text && m.text.trim()) {
        const eff = getEffectiveMessageText(m);
        const needFull = !lookupTokens(m.text, m.role, modelId).exact;
        const needEff = eff !== m.text && !lookupTokens(eff, m.role, modelId).exact;
        if (needFull || needEff) {
          if (uncachedQueued >= MAX_UNCACHED_PER_REFRESH) continue;
          uncachedQueued++;
        }
        enqueueExactCount(m.text, m.role, modelId, true);
        if (eff !== m.text) enqueueExactCount(eff, m.role, modelId, true);
      }
      if (m.thought && m.thought.trim() && !(Number(m.thoughtTokenCount) > 0)) {
        if (lookupTokens(m.thought, 'model', modelId).exact || uncachedQueued < MAX_UNCACHED_PER_REFRESH) {
          if (!lookupTokens(m.thought, 'model', modelId).exact) uncachedQueued++;
          enqueueExactCount(m.thought, 'model', modelId, true);
        }
      }
    }

    const chatCol = Z.uiRefs?.chatCol;
    if (chatCol) {
      for (const card of chatCol.querySelectorAll('.zs-code-card[data-cb-idx]')) {
        const rawCode = card._zsRawCode || '';
        if (!rawCode.trim()) continue;
        if (lookupTokens(rawCode, 'model', modelId).exact || uncachedQueued < MAX_UNCACHED_PER_REFRESH) {
          if (!lookupTokens(rawCode, 'model', modelId).exact) uncachedQueued++;
          enqueueExactCount(rawCode, 'model', modelId, true);
        }
        const turnEl = card.closest('.zs-turn[data-msg-id]');
        const msg = turnEl ? msgs.find(x => x.id === turnEl.dataset.msgId) : null;
        if (msg && isCodeBlockOmitted(msg, Number(card.dataset.cbIdx))) {
          const omittedBody = formatOmittedCodeBody(rawCode);
          if (lookupTokens(omittedBody, 'model', modelId).exact || uncachedQueued < MAX_UNCACHED_PER_REFRESH) {
            if (!lookupTokens(omittedBody, 'model', modelId).exact) uncachedQueued++;
            enqueueExactCount(omittedBody, 'model', modelId, true);
          }
        }
      }
    }
  }

  function scheduleTokenRefresh(immediate = false) {
    scheduleVisualSync(Boolean(immediate));
    if (immediate) {
      if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = 0; }
      queueAllActiveCounts(true);
      return;
    }
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshTimer = 0;
      queueAllActiveCounts(false);
    }, 120);
  }

  function scheduleDraftTokenRefresh() {
    scheduleDraftVisualSync();
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      draftTimer = 0;
      const val = Z.uiRefs?.composerTa?.value || '';
      if (val.trim()) enqueueExactCount(val, 'user', Z.db?.store?.prefs?.modelId || '');
    }, 280);
  }

  // ---------- 3. Массовое сворачивание код-блоков и скрытие мыслей ----------
  function applyCollapseAllCode(nextCollapsed) {
    const prefs = Z.db?.store?.prefs;
    if (!prefs) return;
    const sc = Z.uiRefs?.scroller;
    const chatCol = Z.uiRefs?.chatCol;

    // Якорим скролл на верхнем видимом сообщении, чтобы лента не прыгала при схлопывании кода
    let anchorMsgId = null;
    let anchorTopOff = 0;
    if (sc && chatCol) {
      const sRect = sc.getBoundingClientRect();
      for (const t of chatCol.querySelectorAll('.zs-turn[data-msg-id]')) {
        const r = t.getBoundingClientRect();
        if (r.bottom >= sRect.top + 8) {
          anchorMsgId = t.dataset.msgId;
          anchorTopOff = r.top - sRect.top;
          break;
        }
      }
    }

    prefs.collapseAllCode = Boolean(nextCollapsed);
    Z.uiState.collapsedCodeBlocks.clear();
    Z.uiState.expandedCodeBlocks?.clear?.();
    Z.db.markPrefsDirty(true);

    Z.perf?.invalidateAllTurnHeights?.();
    const allCards = new Set();
    if (chatCol) {
      for (const card of chatCol.querySelectorAll('.zs-code-card')) allCards.add(card);
    }
    for (const card of (Z.perf?.getAllSliceCodeCards?.() || [])) allCards.add(card);

    for (const card of allCards) {
      card.classList.toggle('collapsed', prefs.collapseAllCode);
      const key = card.dataset.stateKey;
      if (key && prefs.collapseAllCode) Z.uiState.collapsedCodeBlocks.add(key);
      if (prefs.collapseAllCode) {
        card._zsCodeCtrl?.clear?.();
      } else if (card._zsPendingHl && card._zsCodeEl) {
        card._zsPendingHl = false;
        if (card._zsIsCompressed || card._zsCodeCtrl || (card._zsRawCode || '').length >= (Z.perf?.CODE_WINDOW_MIN_CHARS || 24000)) {
          Z.md?.renderCodeCardBody?.(card, card._zsRawCode || '', Boolean(card._zsIsCompressed));
        } else {
          Z.md?.renderHighlightedCode?.(card._zsCodeEl, card._zsRawCode || '');
        }
      }
    }
    Z.perf?.syncAllMdWidths?.(true);
    Z.perf?.syncBidirectionalTurnWindow?.();

    if (anchorMsgId && sc && chatCol) {
      const target = chatCol.querySelector(`.zs-turn[data-msg-id="${anchorMsgId}"]`);
      if (target) {
        const sRect = sc.getBoundingClientRect();
        const delta = (target.getBoundingClientRect().top - sRect.top) - anchorTopOff;
        if (Math.abs(delta) > 1) sc.scrollTop += delta;
      }
    }
    Z.perf?.syncBidirectionalTurnWindow?.();

    Z.ui?.syncBottomToggles?.();
    Z.minimap?.scheduleUpdate?.();
    Z.turns?.syncPinnedSubheads?.();
  }

  function applyHideThoughtsToggle(nextHidden) {
    const prefs = Z.db?.store?.prefs;
    if (!prefs) return;
    prefs.hideThoughtsCtx = Boolean(nextHidden);
    Z.db.markPrefsDirty(true);

    const chatCol = Z.uiRefs?.chatCol;
    const msgs = Z.db.getActiveMessages?.() || [];
    const byId = new Map();
    for (const m of msgs) byId.set(m.id, m);

    if (chatCol) {
      for (const thCard of chatCol.querySelectorAll('.zs-thought-card')) {
        const turnEl = thCard.closest('.zs-turn[data-msg-id]');
        const m = turnEl ? byId.get(turnEl.dataset.msgId) : null;
        const excl = isThoughtExcluded(m, prefs);
        thCard.classList.toggle('is-ctx-excluded', excl);
        if (excl) {
          thCard.classList.remove('expanded');
          if (m) Z.uiState.expandedThoughts.delete(m.id);
        }
        const thEyeBtn = thCard.querySelector('.zs-th-eye-btn');
        if (thEyeBtn) {
          thEyeBtn.classList.toggle('is-excluded', excl);
          thEyeBtn.title = excl ? 'Include thoughts in AI context' : 'Exclude thoughts from AI context';
          const p = thEyeBtn.querySelector('path');
          if (p) p.setAttribute('d', excl ? ICONS.eyeOff : ICONS.eye);
        }
      }
    }

    Z.ui?.syncBottomToggles?.();
    scheduleTokenRefresh(true);
    Z.minimap?.scheduleUpdate?.();
    Z.turns?.syncPinnedSubheads?.();
  }

  // ---------- 4. Голосовой ввод (1-в-1 Google STT + 5-полосный live canvas) ----------
  function kBfPulse(a) {
    return Math.pow(4 * a * (1 - a), 10);
  }

  function mountSttButton(btn) {
    if (!btn || btn.__zsSttMounted) return;
    btn.__zsSttMounted = true;

    const icSpan = btn.querySelector('.zs-stt-ic');
    const canvas = btn.querySelector('canvas');
    const st = {
      recording: false,
      transcribing: false,
      error: false,
      audioCtx: null,
      analyser: null,
      freqBuf: null,
      srcNode: null,
      recorder: null,
      chunks: [],
      rafId: 0,
      mimeType: 'audio/webm',
    };

    const syncBtnVisual = () => {
      const busy = st.recording || st.transcribing;
      btn.classList.toggle('is-recording', st.recording);
      btn.classList.toggle('is-transcribing', st.transcribing);
      btn.classList.toggle('is-error', st.error && !busy);
      if (icSpan) {
        icSpan.style.display = busy ? 'none' : 'inline-flex';
        const svgPath = icSpan.querySelector('path');
        if (svgPath) svgPath.setAttribute('d', st.error ? ICONS.warn : ICONS.mic);
      }
      if (canvas) {
        canvas.style.display = busy ? 'block' : 'none';
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const w = Math.round(28 * dpr);
        const hh = Math.round(28 * dpr);
        if (canvas.width !== w || canvas.height !== hh) {
          canvas.width = w;
          canvas.height = hh;
        }
      }
      btn.title = st.recording
        ? 'Stop voice recording (click to transcribe via Google STT)'
        : (st.transcribing ? 'Transcribing audio...' : (st.error ? 'Voice input error — click to retry' : 'Speech to text (Google STT)'));
    };

    const drawCanvasFrame = () => {
      if (!st.recording && !st.transcribing) {
        st.rafId = 0;
        return;
      }
      if (canvas) {
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const w = canvas.width || Math.round(28 * dpr);
        const hh = canvas.height || Math.round(28 * dpr);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, hh);
          let hasSignal = false;
          const sums = new Array(8).fill(0);
          const counts = new Array(8).fill(0);

          if (st.recording && st.analyser && st.freqBuf) {
            st.analyser.getByteFrequencyData(st.freqBuf);
            for (let i = 0; i < st.freqBuf.length; i++) {
              if (st.freqBuf[i] > 1) hasSignal = true;
              const v = st.freqBuf[i];
              const bin = Math.min(7, Math.max(0, Math.floor(Math.log2(1 + i) / Math.log2(st.freqBuf.length) * 7)));
              sums[bin] += v;
              counts[bin]++;
            }
          }

          if (st.recording && hasSignal) {
            ctx.lineCap = 'round';
            ctx.lineWidth = 2.6 * dpr;
            ctx.strokeStyle = '#ff4d4d';
            const cxStart = (w - 16 * dpr) / 2;
            for (let c = 0; c < 5; c++) {
              const avg = counts[c] ? (sums[c] / counts[c]) : 0;
              const barH = Math.max(3 * dpr, Math.min(hh - 4 * dpr, (avg / 14) * dpr));
              const x = cxStart + c * 4 * dpr;
              ctx.beginPath();
              ctx.moveTo(x, hh / 2 - barH / 2);
              ctx.lineTo(x, hh / 2 + barH / 2);
              ctx.stroke();
            }
          } else {
            // Спокойные красные точки в тишине или пульсирующие синие во время транскрибации
            const cxStart = (w - 16 * dpr) / 2;
            const r = Math.max(1.2, 1.45 * dpr);
            const tSec = performance.now() / 1000;
            for (let c = 0; c < 5; c++) {
              if (st.transcribing) {
                const ph = (c * 2 * Math.PI) / 20 - tSec;
                const a = 0.25 + 0.75 * kBfPulse(0.5 + 0.5 * Math.sin(ph));
                ctx.fillStyle = `rgba(138, 180, 248, ${a.toFixed(2)})`;
              } else {
                ctx.fillStyle = '#ff4d4d';
              }
              ctx.beginPath();
              ctx.arc(cxStart + c * 4 * dpr, hh / 2, r, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
      st.rafId = requestAnimationFrame(drawCanvasFrame);
    };

    const insertSpokenText = (rawText) => {
      const spoken = String(rawText || '').trim();
      if (!spoken) return;
      const ta = Z.uiRefs?.composerTa;
      if (!ta) return;
      const cur = ta.value || '';
      const s = Number.isInteger(ta.selectionStart) ? ta.selectionStart : cur.length;
      const e = Number.isInteger(ta.selectionEnd) ? ta.selectionEnd : cur.length;
      const before = cur.slice(0, s);
      const after = cur.slice(e);
      const needSpaceLeft = before.length > 0 && !/\s$/.test(before);
      const needSpaceRight = after.length > 0 && !/^\s/.test(after);
      const insertChunk = (needSpaceLeft ? ' ' : '') + spoken + (needSpaceRight ? ' ' : '');
      const next = before + insertChunk + after;
      const caret = (before + insertChunk).length;
      ta.value = next;
      try { ta.setSelectionRange(caret, caret); } catch (_) {}
      if (ta.dataset?.zsVcActive !== '1') Z.dom.autoResize(ta, 18, 210);
      ta.focus();
      Z.ui?.saveActiveDraft?.(next);
      scheduleDraftTokenRefresh();
    };

    const stopRecordingAndTranscribe = () => {
      st.recording = false;
      const rec = st.recorder;
      if (!rec) {
        syncBtnVisual();
        return;
      }
      rec.onstop = async () => {
        try { rec.stream?.getTracks?.().forEach(t => t.stop()); } catch (_) {}
        try { st.srcNode?.disconnect?.(); } catch (_) {}
        try { await st.audioCtx?.close?.(); } catch (_) {}
        st.audioCtx = null;
        st.analyser = null;
        st.srcNode = null;
        st.recorder = null;

        const blob = new Blob(st.chunks, { type: st.mimeType });
        st.chunks.length = 0;
        if (!blob.size) {
          st.transcribing = false;
          syncBtnVisual();
          return;
        }
        st.transcribing = true;
        syncBtnVisual();
        if (!st.rafId) st.rafId = requestAnimationFrame(drawCanvasFrame);
        try {
          const text = await Z.rpc.transcribeAudioBlob(blob);
          if (text) insertSpokenText(text);
          else Z.io?.showToast?.('No speech detected');
        } catch (err) {
          st.error = true;
          Z.io?.showToast?.('Speech-to-Text: ' + String(err?.message || err));
        } finally {
          st.transcribing = false;
          if (st.rafId) { cancelAnimationFrame(st.rafId); st.rafId = 0; }
          syncBtnVisual();
        }
      };
      try {
        rec.stop();
      } catch (_) {
        st.transcribing = false;
        syncBtnVisual();
      }
    };

    const startRecording = async () => {
      st.error = false;
      st.recording = true;
      syncBtnVisual();
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        st.recording = false;
        st.error = true;
        syncBtnVisual();
        Z.io?.showToast?.('Microphone access denied or unavailable');
        return;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        st.audioCtx = new AC();
        if (st.audioCtx.state === 'suspended') await st.audioCtx.resume().catch(() => {});
        st.analyser = st.audioCtx.createAnalyser();
        st.analyser.fftSize = 2048;
        st.analyser.smoothingTimeConstant = 0.8;
        st.freqBuf = new Uint8Array(st.analyser.frequencyBinCount);
        st.srcNode = st.audioCtx.createMediaStreamSource(stream);
        st.srcNode.connect(st.analyser);

        st.mimeType = (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm'))
          ? 'audio/webm'
          : (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
        st.recorder = st.mimeType ? new MediaRecorder(stream, { mimeType: st.mimeType }) : new MediaRecorder(stream);
        st.chunks.length = 0;
        st.recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) st.chunks.push(ev.data);
        };
        st.recorder.start();
        if (!st.rafId) st.rafId = requestAnimationFrame(drawCanvasFrame);
      } catch (err) {
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        st.recording = false;
        st.error = true;
        syncBtnVisual();
        Z.io?.showToast?.('Voice recorder error: ' + String(err?.message || err));
      }
    };

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (st.transcribing) return;
      if (st.recording) stopRecordingAndTranscribe();
      else startRecording();
    });

    syncBtnVisual();
  }

  Z.on('models:loaded', () => scheduleTokenRefresh(true));
  Z.on('chats:indexed', () => scheduleTokenRefresh(false));
  Z.on('chat:rendered', () => scheduleTokenRefresh(true));
  Z.on('rpc:generating', (isGen) => {
    if (!isGen) {
      pumpQueue();
      scheduleTokenRefresh(true);
    }
  });
  Z.on('rpc:status', () => {
    if (!didInitialStatusRefresh && Z.rpc?.state?.liveFy && Z.rpc?.state?.countTokensFn && Z.rpc?.state?.modelProtos?.size) {
      didInitialStatusRefresh = true;
      scheduleTokenRefresh(false);
    }
  });

  const initUiHooks = () => {
    hydrateExactCacheFromDb();
    if (Z.uiRefs?.sttBtn) mountSttButton(Z.uiRefs.sttBtn);
    Z.ui?.syncBottomToggles?.();
    scheduleTokenRefresh(true);
  };
  if (Z.uiRefs?.sttBtn || Z.uiRefs?.hdrTokBtn) {
    initUiHooks();
  }
  Z.on('ui:mounted', initUiHooks);
  Z.on('db:ready', initUiHooks);
  Z.on('ui:renderAll', initUiHooks);
  window.addEventListener('pagehide', flushExactCacheToDb);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushExactCacheToDb();
  });

  const ctxRecalcState = {
    running: false,
    cancelled: false,
    rateLimited: false,
    done: 0,
    total: 0,
    updated: 0,
  };
  let recalcRunSeq = 0;

  function emitRecalcProgress() {
    Z.emit('tokens:recalc-progress', { ...ctxRecalcState });
  }

  function cancelRecalcActiveChat() {
    if (!ctxRecalcState.running) return false;
    recalcRunSeq++;
    ctxRecalcState.cancelled = true;
    ctxRecalcState.running = false;
    scheduleVisualSync(true);
    emitRecalcProgress();
    Z.io?.showToast?.(`Recalc stopped (${ctxRecalcState.done}/${ctxRecalcState.total})`, 2200);
    return true;
  }

  async function recalcActiveChatExactTokens() {
    if (ctxRecalcState.running) {
      cancelRecalcActiveChat();
      return { ...ctxRecalcState };
    }
    hydrateExactCacheFromDb();
    if (typeof Z.rpc?.countTokensExact !== 'function') {
      Z.io?.showToast?.('Google CountTokens API is not ready yet', 2400);
      return { ...ctxRecalcState };
    }
    if (Date.now() < ctCooldownUntil) {
      Z.io?.showToast?.('Google API cooldown active — try again in a few seconds', 2800);
      return { ...ctxRecalcState };
    }
    const store = Z.db?.store;
    if (!store) return { ...ctxRecalcState };
    const modelId = store.prefs?.modelId || '';
    const activeChatId = store.prefs?.activeChatId || '';

    const tasks = [];
    const seenKeys = new Set();
    const pushTextTask = (rawText, role, onDone) => {
      const s = String(rawText ?? '');
      if (!s.trim() || s.length > 40000000) return;
      const key = makeCacheKey(s, role, modelId);
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      tasks.push({ kind: 'text', key, text: s, role, onDone });
    };
    const pushAttTask = (att) => {
      if (!att || att._uploading || Z.db?.isAttachmentCleared?.(att)) return;
      if (att.kind === 'text') {
        pushTextTask(formatAttTextRawForTokens(att), 'user', (n) => {
          att.tokenCount = n;
          att.tokenExact = true;
        });
        if (att.trimmed && isTextTrimmable(att.text)) {
          pushTextTask(formatAttTextForTokens(att), 'user');
        }
        return;
      }
      if (typeof Z.rpc?.countMediaTokensExact !== 'function') return;
      const cur = getAttachmentTokenInfo(att, modelId);
      if (!cur.key || seenKeys.has(cur.key)) return;
      seenKeys.add(cur.key);
      tasks.push({ kind: 'att', key: cur.key, att });
    };

    const sysPrompt = Z.db.getActiveSystemPrompt?.();
    if (sysPrompt?.text?.trim()) pushTextTask(sysPrompt.text.trim(), 'user');

    const draftVal = Z.uiRefs?.composerTa?.value || '';
    if (draftVal.trim()) pushTextTask(draftVal, 'user');

    const draftAtts = activeChatId ? (Z.db?.getDraftAttachments?.(activeChatId) || []) : [];
    for (const att of draftAtts) pushAttTask(att);

    const msgs = Z.db.getActiveMessages?.() || [];
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (!m || m.isStreaming) continue;
      if (Array.isArray(m.attachments)) {
        for (const att of m.attachments) pushAttTask(att);
      }
      if (m.text && m.text.trim()) {
        pushTextTask(m.text, m.role);
        const eff = getEffectiveMessageText(m);
        if (eff !== m.text) pushTextTask(eff, m.role);
        const spans = findCodeFencesInText(m.text);
        for (let sIdx = 0; sIdx < spans.length; sIdx++) {
          const sp = spans[sIdx];
          if (!sp.content || !sp.content.trim()) continue;
          pushTextTask(sp.content, 'model');
          if (isCodeBlockOmitted(m, sp.idx) && isTextTrimmable(sp.content)) {
            pushTextTask(formatOmittedCodeBody(sp.content), 'model');
          }
        }
      }
      if (m.thought && m.thought.trim()) {
        pushTextTask(m.thought, 'model');
      }
    }

    if (!tasks.length) {
      Z.io?.showToast?.('Nothing in active chat to recount via API', 2000);
      return { ...ctxRecalcState };
    }

    clearAllTokenQueues();
    const mySeq = ++recalcRunSeq;
    Object.assign(ctxRecalcState, {
      running: true,
      cancelled: false,
      rateLimited: false,
      done: 0,
      total: tasks.length,
      updated: 0,
    });
    emitRecalcProgress();

    let cursor = 0;
    const concurrency = Math.min(3, tasks.length);
    const runWorker = async () => {
      while (!ctxRecalcState.cancelled && recalcRunSeq === mySeq) {
        const idx = cursor++;
        if (idx >= tasks.length) break;
        const item = tasks[idx];
        try {
          if (item.kind === 'text') {
            const res = await Z.rpc?.countTokensExact?.(item.text, item.role, modelId);
            if (recalcRunSeq !== mySeq) return;
            const n = Number(res);
            if (Number.isFinite(n) && n >= 0) {
              const val = Math.round(n);
              ctBackoffMs = 20000;
              storeExactCount(item.key, val);
              if (item.onDone) item.onDone(val);
              ctxRecalcState.updated++;
            }
          } else if (item.kind === 'att') {
            const res = await Z.rpc?.countMediaTokensExact?.(item.att, modelId);
            if (recalcRunSeq !== mySeq) return;
            const n = Number(res);
            if (Number.isFinite(n) && n > 0) {
              const val = Math.round(n);
              ctBackoffMs = 20000;
              item.att.tokenCount = val;
              item.att.tokenExact = true;
              item.att.mediaRes = 3;
              storeExactCount(item.key, val);
              if (activeChatId) Z.db?.markChatDirty?.(activeChatId);
              ctxRecalcState.updated++;
            }
          }
        } catch (err) {
          if (recalcRunSeq !== mySeq) return;
          if (err?.isRateLimit || /\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit|too many/i.test(String(err?.message || err || ''))) {
            triggerRateLimitCooldown();
            ctxRecalcState.rateLimited = true;
            ctxRecalcState.cancelled = true;
          }
        } finally {
          if (recalcRunSeq === mySeq) {
            ctxRecalcState.done++;
            emitRecalcProgress();
          }
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: concurrency }, runWorker));
    } finally {
      if (recalcRunSeq === mySeq) {
        ctxRecalcState.running = false;
        scheduleVisualSync(true);
        emitRecalcProgress();
        if (ctxRecalcState.rateLimited) {
          Z.io?.showToast?.('Google CountTokens rate limit (429) — recalc stopped', 3200);
        } else if (ctxRecalcState.cancelled) {
          Z.io?.showToast?.(`Recalc stopped (${ctxRecalcState.done}/${ctxRecalcState.total})`, 2200);
        } else {
          Z.io?.showToast?.(`API token recalc complete (${ctxRecalcState.updated}/${ctxRecalcState.total})`, 2200);
        }
      }
    }
    return { ...ctxRecalcState };
  }

  Z.tokens = {
    formatBytesCompact,
    formatTokCompact,
    TRIM_MIN_LINES,
    getTextLineCount,
    isTextTrimmable,
    getOmittedLineBounds,
    sliceCodeZones,
    formatOmittedBody,
    formatOmittedCodeBody,
    findCodeFencesInText,
    applyTurnCodeCompression,
    getEffectiveMessageText,
    isCodeBlockOmitted,
    toggleCodeBlockOmission,
    isThoughtExcluded,
    getMessageTokenInfo,
    getAttachmentTokenInfo,
    enqueueAttachmentTokenCount,
    getCodeBlockTokenInfo,
    getTextTokenInfo,
    getChatListTokenInfo,
    computeHeaderSummary,
    updateDomBadges,
    scheduleTokenRefresh,
    scheduleDraftTokenRefresh,
    scheduleVisualSync,
    recalcActiveChatExactTokens,
    cancelRecalcActiveChat,
    getRecalcState: () => ({ ...ctxRecalcState }),
    applyCollapseAllCode,
    applyHideThoughtsToggle,
  };
  Z.stt = {
    mountSttButton,
  };
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 10_tokens_stt.js <<<<<<<<<<<<<<<<<<<<


