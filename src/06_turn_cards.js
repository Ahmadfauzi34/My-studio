// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 06_turn_cards.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 06: КАРТОЧКИ СООБЩЕНИЙ, РЕДАКТОР ХОДОВ И LIVE-СТРИМИНГ === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('06_turn_cards', { name: 'Turn Cards & Live Streaming' })) return;

  const { h, makeSvg, ICONS, autoResize, uid, fmtTime } = Z.dom;
  let lastLiveRenderTs = 0;
  let lastThoughtRenderTs = 0;

  async function branchChatFrom(idx) {
    await Z.db.initDb();
    await Z.db.flushPendingSaves();
    const cur = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    if (!cur) return;

    const cloned = msgs.slice(0, idx + 1).map(m => {
      const copy = { ...m, id: uid('msg'), isStreaming: false };
      if (Array.isArray(m.attachments)) copy.attachments = m.attachments.map(a => ({ ...a }));
      if (m.groundingData) copy.groundingData = JSON.parse(JSON.stringify(m.groundingData));
      return copy;
    });
    const now = Date.now();
    const newId = uid('chat');
    Z.db.store.chats.unshift({
      id: newId,
      title: `${cur.title || 'Chat'} (branch)`,
      sortOrder: now,
      updatedAt: now,
      messageCount: cloned.length,
      systemPromptId: cur.systemPromptId !== undefined ? cur.systemPromptId : (Z.db.store.prefs.activeSystemId ?? null),
    });
    Z.db.store.bodies.set(newId, cloned);
    Z.db.store.prefs.activeChatId = newId;
    await Z.db.acquireChatLock?.(newId);
    await Z.db.markChatDirty(newId, true);
    await Z.db.markPrefsDirty(true);
    Z.emit('ui:renderAll');
  }

  function fmtFullDateTime(ts) {
    if (!ts) return '';
    const d = new Date(Number(ts) || ts);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function syncTurnGeneratingStates() {
    const chat = Z.db?.getActiveChat?.();
    const chatCol = Z.uiRefs?.chatCol;
    if (!chatCol) return;
    const isGenerating = Boolean(chat?.id && Z.rpc?.isChatGenerating?.(chat.id));
    const msgs = Z.db?.getActiveMessages?.() || [];
    const streamingSet = new Set();
    for (let i = 0; i < msgs.length; i++) {
      if (msgs[i]?.isStreaming) streamingSet.add(msgs[i].id);
    }
    for (const el of chatCol.querySelectorAll('.zs-turn[data-msg-id]')) {
      const msgStreaming = streamingSet.has(el.dataset.msgId);
      el.querySelectorAll('.zs-act-btn[data-act="rerun"], .zs-act-btn[data-act="rerunAb"]').forEach((b) => {
        b.disabled = isGenerating;
      });
      el.querySelectorAll('.zs-act-btn[data-act="delete"]').forEach((b) => {
        b.disabled = msgStreaming;
      });
    }
    for (const pairEl of chatCol.querySelectorAll('.zs-turn-pair[data-msg-id]')) {
      const idA = pairEl.dataset.msgId || '';
      const idB = pairEl.dataset.pairBId || '';
      const pairStreaming = streamingSet.has(idA) || streamingSet.has(idB);
      pairEl.querySelectorAll('.zs-ab-pick-btn').forEach((b) => {
        b.disabled = pairStreaming;
      });
    }
  }

  function syncPairWrapperState(pairEl, msgs, msgById = null) {
    if (!pairEl) return;
    const idA = pairEl.dataset?.msgId;
    const idB = pairEl.dataset?.pairBId;
    const mA = msgById ? msgById.get(idA)?.m : msgs.find(x => x && x.id === idA);
    const mB = msgById ? msgById.get(idB)?.m : msgs.find(x => x && x.id === idB);
    const undecided = Boolean(mA && mB && !mA.hidden && !mB.hidden);
    pairEl.classList.toggle('is-undecided', undecided);
    const pairStreaming = Boolean(mA?.isStreaming || mB?.isStreaming);
    const cards = pairEl.querySelectorAll(':scope > .zs-turn[data-msg-id]');
    for (let k = 0; k < cards.length; k++) {
      const card = cards[k];
      const cid = card.dataset.msgId;
      const self = cid === idA ? mA : (cid === idB ? mB : null);
      const sib = cid === idA ? mB : (cid === idB ? mA : null);
      const isWinner = Boolean(self && sib && !self.hidden && sib.hidden);
      card.classList.toggle('is-ab-winner', isWinner);
      const pickBtn = card.querySelector('.zs-ab-pick-btn');
      if (pickBtn) {
        pickBtn.classList.toggle('is-chosen', isWinner);
        pickBtn.disabled = pairStreaming;
        pickBtn.textContent = isWinner ? 'Chosen ✓' : 'Choose';
        pickBtn.title = isWinner
          ? 'Selected variant (included in model context)'
          : 'Choose this variant and hide the other from context';
      }
    }
  }

  function syncTurnContextStates() {
    const chatCol = Z.uiRefs?.chatCol;
    const msgs = Z.db.getActiveMessages();
    if (!chatCol) return;
    const msgById = new Map();
    let anyHidden = false;
    for (let i = 0; i < msgs.length; i++) {
      msgById.set(msgs[i].id, { m: msgs[i], idx: i });
      if (msgs[i].hidden) anyHidden = true;
    }

    const prefixAllHidden = new Array(msgs.length).fill(false);
    let allNonShieldHidden = true;
    let hasNonShield = false;
    for (let i = 0; i < msgs.length; i++) {
      if (!msgs[i].shielded) {
        hasNonShield = true;
        if (!msgs[i].hidden) allNonShieldHidden = false;
      }
      prefixAllHidden[i] = anyHidden && hasNonShield && allNonShieldHidden;
    }

    const syncOneCardEl = (el) => {
      const rec = msgById.get(el.dataset?.msgId);
      if (!rec) return;
      const { m, idx } = rec;
      el.classList.toggle('is-hidden-ctx', Boolean(m.hidden));
      el.classList.toggle('is-shielded', Boolean(m.shielded));

      const shieldBtn = el.querySelector('.zs-act-btn[data-act="shield"]');
      if (shieldBtn) {
        shieldBtn.classList.toggle('shield-active', Boolean(m.shielded));
        shieldBtn.title = m.shielded ? 'Unprotect from "Hide above"' : 'Protect from "Hide above"';
      }
      const eyeBtn = el.querySelector('.zs-act-btn[data-act="eye"]');
      if (eyeBtn) {
        eyeBtn.classList.toggle('active', Boolean(m.hidden));
        eyeBtn.title = m.hidden ? 'Include in model context' : 'Exclude from model context';
        const svgPath = eyeBtn.querySelector('path');
        if (svgPath) svgPath.setAttribute('d', m.hidden ? ICONS.eyeOff : ICONS.eye);
      }
      const eyeUpBtn = el.querySelector('.zs-act-btn[data-act="eyeUp"]');
      if (eyeUpBtn) {
        const upActive = prefixAllHidden[idx];
        eyeUpBtn.classList.toggle('active', upActive);
        eyeUpBtn.title = upActive ? 'Show all hidden turns' : 'Hide this and all above (click again to unhide all)';
      }

      const authRow = el.querySelector('.zs-author-row');
      if (authRow) {
        const curHideBadge = authRow.querySelector('.zs-ctx-badge:not(.is-shield)');
        if (m.hidden && !curHideBadge) {
          authRow.appendChild(h('span', { className: 'zs-ctx-badge', textContent: 'hidden from context' }));
        } else if (!m.hidden && curHideBadge) {
          curHideBadge.remove();
        }
        const curShieldBadge = authRow.querySelector('.zs-ctx-badge.is-shield');
        if (m.shielded && !curShieldBadge) {
          authRow.appendChild(h('span', { className: 'zs-ctx-badge is-shield', textContent: 'protected' }));
        } else if (!m.shielded && curShieldBadge) {
          curShieldBadge.remove();
        }
      }

      const thCard = el.querySelector('.zs-thought-card');
      if (thCard) {
        const thExcl = Z.tokens?.isThoughtExcluded
          ? Z.tokens.isThoughtExcluded(m)
          : (typeof m.thoughtHidden === 'boolean' ? m.thoughtHidden : Boolean(Z.db?.store?.prefs?.hideThoughtsCtx && !m.shielded));
        thCard.classList.toggle('is-ctx-excluded', thExcl);
        if (thExcl) {
          thCard.classList.remove('expanded');
          Z.uiState.expandedThoughts.delete(m.id);
        }
        const thEyeBtn = thCard.querySelector('.zs-th-eye-btn');
        if (thEyeBtn) {
          thEyeBtn.classList.toggle('is-excluded', thExcl);
          thEyeBtn.title = thExcl ? 'Include thoughts in AI context' : 'Exclude thoughts from AI context';
          const p = thEyeBtn.querySelector('path');
          if (p) p.setAttribute('d', thExcl ? ICONS.eyeOff : ICONS.eye);
        }
      }
    };

    const cards = chatCol.children;
    for (let i = 0; i < cards.length; i++) {
      const el = cards[i];
      if (el.classList?.contains('zs-turn-pair')) {
        syncPairWrapperState(el, msgs, msgById);
        if (el.dataset?.zsPlaceholder !== '1') {
          const subCards = el.querySelectorAll(':scope > .zs-turn[data-msg-id]');
          for (let k = 0; k < subCards.length; k++) syncOneCardEl(subCards[k]);
        }
      } else {
        syncOneCardEl(el);
      }
    }
    Z.ui?.updateComposerButtons?.();
    Z.minimap?.updateLayout?.(true);
    Z.tokens?.scheduleTokenRefresh?.(true);
  }

  function chooseDualVariant(msgId) {
    const chat = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    if (!chat || !msgId) return false;
    const m = msgs.find(x => x && x.id === msgId);
    if (!m || !m.abGroupId) return false;
    const sib = msgs.find(x => x && x.abGroupId === m.abGroupId && x.id !== m.id);
    if (!sib) return false;
    if (m.isStreaming || sib.isStreaming) return false;
    m.hidden = false;
    sib.hidden = true;
    Z.db.markChatDirty(chat.id);
    syncTurnContextStates();
    Z.emit('rpc:status');
    return true;
  }

  function hideAboveFrom(idx) {
    const chat = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    if (!chat || idx < 0) return;
    const targetSlice = msgs.slice(0, idx + 1).filter(m => !m.shielded);
    const allHiddenHere = targetSlice.length > 0 && targetSlice.every(m => m.hidden);
    const anyHiddenAll = msgs.some(m => m.hidden);
    if (allHiddenHere && anyHiddenAll) {
      for (const m of msgs) m.hidden = false;
    } else {
      for (let i = 0; i <= idx; i++) {
        if (!msgs[i].shielded) msgs[i].hidden = true;
      }
    }
    Z.db.markChatDirty(chat.id);
    syncTurnContextStates();
  }

  function normalizeThoughtText(raw) {
    return String(raw || '')
      .replace(/\r\n/g, '\n')
      .replace(/\n[ \t]*\n+/g, '\n\n')
      .trim();
  }

  let pinnedRafId = 0;
  function syncPinnedSubheads() {
    const sc = Z.uiRefs?.scroller;
    const chatCol = Z.uiRefs?.chatCol;
    if (!sc || !chatCol) return;
    const scTop = sc.getBoundingClientRect().top;
    const scBot = scTop + (sc.clientHeight || window.innerHeight);
    const turns = chatCol.querySelectorAll('.zs-turn');
    for (let i = 0; i < turns.length; i++) {
      const turn = turns[i];
      const tr = turn.getBoundingClientRect();
      if (tr.bottom < scTop || tr.top > scBot) {
        if (turn.classList.contains('has-pinned-subhead')) turn.classList.remove('has-pinned-subhead');
        continue;
      }
      let hasPinned = false;
      const heads = turn.querySelectorAll('.zs-thought-card.expanded > .zs-thought-head, .zs-code-card:not(.collapsed) > .zs-code-head');
      for (let j = 0; j < heads.length; j++) {
        const head = heads[j];
        const hr = head.getBoundingClientRect();
        const cardRect = head.parentElement.getBoundingClientRect();
        if (hr.top <= scTop + 14 && cardRect.bottom > scTop + 68) {
          hasPinned = true;
          break;
        }
      }
      turn.classList.toggle('has-pinned-subhead', hasPinned);
    }
  }

  function schedulePinnedSubheads() {
    if (pinnedRafId) return;
    pinnedRafId = requestAnimationFrame(() => {
      pinnedRafId = 0;
      syncPinnedSubheads();
    });
  }

  function unwrapGroundingUri(rawUri) {
    const u = String(rawUri || '').trim();
    if (!u) return '';
    try {
      const parsed = new URL(u);
      if (parsed.hostname.endsWith('google.com') && parsed.pathname === '/url') {
        const inner = parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
        if (/^https?:\/\//i.test(inner)) return inner;
      }
    } catch (_) {}
    return u;
  }

  function formatGroundingSourceLabel(rawUri, rawTitle) {
    const t = String(rawTitle || '').trim();
    const cleanUri = unwrapGroundingUri(rawUri);
    let host = '';
    try {
      host = new URL(cleanUri).hostname.replace(/^www\./, '');
    } catch (_) {}
    if (t && !/vertexaisearch\.cloud\./i.test(t)) return t;
    if (!host || /vertexaisearch\.cloud\./i.test(host)) return 'Source';
    return host;
  }

  function formatShortUrlLabel(rawUrl) {
    const clean = unwrapGroundingUri(rawUrl);
    try {
      const u = new URL(clean);
      const path = (u.pathname && u.pathname !== '/') ? u.pathname : '';
      return u.hostname.replace(/^www\./, '') + path + (u.search || '');
    } catch (_) {
      return clean;
    }
  }

  function encodeMdCiteHref(href) {
    return String(href || '').replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\|/g, '%7C').replace(/\]/g, '%5D');
  }

  function getFencedCodeRanges(str) {
    const ranges = [];
    let pos = 0;
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    let fenceStart = 0;
    const len = str.length;
    while (pos <= len) {
      const nl = str.indexOf('\n', pos);
      const end = nl < 0 ? len : nl;
      const trimmed = str.slice(pos, end).trimStart();
      const m = trimmed.match(/^(`{3,}|~{3,})/);
      if (m) {
        if (!inFence) {
          inFence = true;
          fenceChar = m[1][0];
          fenceLen = m[1].length;
          fenceStart = pos;
        } else if (m[1][0] === fenceChar && m[1].length >= fenceLen && trimmed.slice(m[1].length).trim() === '') {
          inFence = false;
          ranges.push([fenceStart, end]);
        }
      }
      if (nl < 0) break;
      pos = nl + 1;
    }
    if (inFence) ranges.push([fenceStart, len]);
    return ranges;
  }

  function mapUtf8BytesToChars(str, sortedBytes) {
    const map = new Map();
    if (!sortedBytes.length) return map;
    let targetIdx = 0;
    let bytePos = 0;
    const n = str.length;
    for (let i = 0; i < n && targetIdx < sortedBytes.length; ) {
      const c = str.charCodeAt(i);
      let charLen = 1;
      let byteLen = 1;
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < n) {
        const c2 = str.charCodeAt(i + 1);
        if (c2 >= 0xDC00 && c2 <= 0xDFFF) {
          charLen = 2;
          byteLen = 4;
        } else {
          byteLen = 3;
        }
      } else if (c <= 0x7F) {
        byteLen = 1;
      } else if (c <= 0x7FF) {
        byteLen = 2;
      } else {
        byteLen = 3;
      }
      bytePos += byteLen;
      const charEnd = i + charLen;
      while (targetIdx < sortedBytes.length && sortedBytes[targetIdx] <= bytePos) {
        map.set(sortedBytes[targetIdx], charEnd);
        targetIdx++;
      }
      i = charEnd;
    }
    while (targetIdx < sortedBytes.length) {
      map.set(sortedBytes[targetIdx], n);
      targetIdx++;
    }
    return map;
  }

  function applyInlineGroundingToText(rawText, groundingData) {
    const text = String(rawText || '');
    const chunks = groundingData?.chunks;
    const supports = groundingData?.supports;
    if (!text || !Array.isArray(chunks) || !chunks.length || !Array.isArray(supports) || !supports.length) {
      return { displayText: text, citeMap: null };
    }
    const byteTargets = [...new Set(supports.map(s => Number(s?.endByte)).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
    if (!byteTargets.length) return { displayText: text, citeMap: null };

    const byteMap = mapUtf8BytesToChars(text, byteTargets);
    const codeRanges = getFencedCodeRanges(text);
    const isInCode = (pos) => codeRanges.some(([s, e]) => pos > s && pos <= e);
    const citeMap = new Map();
    const byPos = new Map();

    for (const sup of supports) {
      const rawChar = byteMap.get(Number(sup?.endByte));
      if (rawChar === undefined || !sup?.chunkIndices?.length) continue;
      let pos = Math.min(text.length, Math.max(0, rawChar));
      while (pos > 0 && (text[pos - 1] === '\n' || text[pos - 1] === '\r')) pos--;
      if (pos === 0 || isInCode(pos)) continue;
      let list = byPos.get(pos);
      if (!list) { list = []; byPos.set(pos, list); }
      for (const ci of sup.chunkIndices) {
        const ch = chunks[ci];
        if (!ch?.uri || list.includes(ci)) continue;
        list.push(ci);
      }
    }

    if (!byPos.size) return { displayText: text, citeMap: null };
    const positions = [...byPos.keys()].sort((a, b) => a - b);
    let out = '';
    let prev = 0;
    for (const pos of positions) {
      const idxs = byPos.get(pos);
      if (!idxs?.length) continue;
      out += text.slice(prev, pos);
      for (const ci of idxs) {
        const ch = chunks[ci];
        const href = encodeMdCiteHref(unwrapGroundingUri(ch.uri));
        citeMap.set(href, formatGroundingSourceLabel(ch.uri, ch.title));
        out += `[\u2063${ci + 1}](${href})`;
      }
      prev = pos;
    }
    out += text.slice(prev);
    return { displayText: out, citeMap };
  }

  function getStreamingShimmerText(msg) {
    if (msg?.groundingData?.liveStatus) return msg.groundingData.liveStatus;
    return msg?.thought ? 'Thinking...' : 'Generating...';
  }

  function buildGroundingFooter(msg) {
    const gnd = msg?.groundingData;
    if (!gnd) return null;
    const chunks = Array.isArray(gnd.chunks) ? gnd.chunks : [];
    const validChunks = [];
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (ch?.uri) validChunks.push({ idx: i, uri: ch.uri, title: ch.title || '' });
    }
    const urls = Array.isArray(gnd.urls) ? gnd.urls.filter(u => u?.url) : [];
    const rawSuggestions = Array.isArray(gnd.searchSuggestions) && gnd.searchSuggestions.length
      ? gnd.searchSuggestions
      : (Array.isArray(gnd.queries) ? gnd.queries.map(q => ({ query: q, url: `https://www.google.com/search?q=${encodeURIComponent(q)}` })) : []);

    if (!validChunks.length && !urls.length && !rawSuggestions.length) return null;

    const wrap = h('div', { className: 'zs-gnd-wrap' });

    if (validChunks.length) {
      const row = h('div', { className: 'zs-gnd-row' },
        h('span', { className: 'zs-gnd-label' },
          makeSvg(ICONS.globe, 12),
          'Sources',
          h('span', { className: 'zs-gnd-info', title: 'Sources retrieved to ground this response' }, makeSvg(ICONS.info, 11))
        )
      );
      for (const sc of validChunks) {
        const href = unwrapGroundingUri(sc.uri);
        const label = formatGroundingSourceLabel(sc.uri, sc.title);
        row.appendChild(h('a', {
          className: 'zs-gnd-chip',
          href,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: `${label}\n${href}`,
        },
          h('span', { className: 'zs-gnd-chip-idx', textContent: String(sc.idx + 1) }),
          h('span', { className: 'zs-gnd-chip-txt', textContent: label })
        ));
      }
      wrap.appendChild(row);
    }

    if (urls.length) {
      const row = h('div', { className: 'zs-gnd-row' },
        h('span', { className: 'zs-gnd-label' },
          makeSvg(ICONS.link, 12),
          'URL context',
          h('span', { className: 'zs-gnd-info', title: 'Retrieval status for URLs referenced in the conversation' }, makeSvg(ICONS.info, 11))
        )
      );
      for (const u of urls) {
        const st = String(u.status || '');
        const isOk = st === 'URL_RETRIEVAL_STATUS_SUCCESS';
        const isPending = st === 'PENDING';
        const cls = isOk ? 'is-url-ok' : (isPending ? 'is-url-pending' : 'is-url-err');
        const statusShort = isOk ? '' : (isPending ? 'Reading...' : 'Failed');
        const shortLabel = formatShortUrlLabel(u.url);
        row.appendChild(h('a', {
          className: `zs-gnd-chip ${cls}`,
          href: u.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: `${u.url}\nStatus: ${st || 'UNKNOWN'}`,
        },
          h('span', { className: 'zs-gnd-dot' }),
          h('span', { className: 'zs-gnd-chip-txt', textContent: statusShort ? `${shortLabel} (${statusShort})` : shortLabel })
        ));
      }
      wrap.appendChild(row);
    }

    if (rawSuggestions.length) {
      const row = h('div', { className: 'zs-gnd-row' },
        h('span', { className: 'zs-gnd-label' },
          'Google Search Suggestions',
          h('span', { className: 'zs-gnd-info', title: 'Search queries suggested/executed for grounding' }, makeSvg(ICONS.info, 11))
        )
      );
      for (const sg of rawSuggestions) {
        row.appendChild(h('a', {
          className: 'zs-gnd-chip is-search-pill',
          href: sg.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: `Search Google: ${sg.query}`,
        },
          Z.dom.makeGoogleGIcon ? Z.dom.makeGoogleGIcon(12) : makeSvg(ICONS.search, 12),
          h('span', { className: 'zs-gnd-chip-txt', textContent: sg.query })
        ));
      }
      wrap.appendChild(row);
    }

    return wrap;
  }

  function renderTurnMarkdown(container, text, keyPrefix = '', ctx = null) {
    if (Z.md?.renderMarkdownInto) Z.md.renderMarkdownInto(container, text || '', keyPrefix, ctx);
    else container.textContent = text || '';
  }

  function findPairPartnerInMessages(m, idxHint, messages) {
    if (!m?.abGroupId || !Array.isArray(messages)) return null;
    if (idxHint + 1 < messages.length && messages[idxHint + 1]?.abGroupId === m.abGroupId && messages[idxHint + 1] !== m) {
      return messages[idxHint + 1];
    }
    if (idxHint - 1 >= 0 && messages[idxHint - 1]?.abGroupId === m.abGroupId && messages[idxHint - 1] !== m) {
      return messages[idxHint - 1];
    }
    return messages.find(x => x && x.abGroupId === m.abGroupId && x.id !== m.id) || null;
  }

  function findPairSpanLocal(messages, idx) {
    const m = messages?.[idx];
    if (!m || !m.abGroupId) return { start: idx, count: 1, paired: false };
    if (idx > 0 && messages[idx - 1]?.abGroupId === m.abGroupId) return { start: idx - 1, count: 2, paired: true };
    if (idx + 1 < messages.length && messages[idx + 1]?.abGroupId === m.abGroupId) return { start: idx, count: 2, paired: true };
    return { start: idx, count: 1, paired: false };
  }

  function isAboveLastModel(messages, idx) {
    const cur = messages[idx];
    const skipGrp = cur?.abGroupId || null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m?.role === 'model') {
        if (skipGrp && m.abGroupId === skipGrp) return false;
        return idx < i;
      }
    }
    return false;
  }

  async function requestRerunTurn(idx, messages) {
    const activeChat = Z.db?.getActiveChat?.();
    if (Z.rpc?.isChatGenerating?.(activeChat?.id)) return;
    // Предупреждаем только при регене ответа MODEL выше последнего ответа модели;
    // реген с User-сообщения просто перегенерирует следующий ответ модели.
    if (messages[idx]?.role !== 'user' && isAboveLastModel(messages, idx)) {
      const ok = await Z.confirm({
        title: 'Regenerate response?',
        message: 'This model response is above the last model turn. Regenerate it?',
        confirmLabel: 'Regenerate',
        danger: true,
      });
      if (!ok) return;
    }
    Z.rpc?.rerunTurn?.(idx);
  }

  async function requestRerunDualTurn(idx, messages) {
    const activeChat = Z.db?.getActiveChat?.();
    if (Z.rpc?.isChatGenerating?.(activeChat?.id)) return;
    const m = messages[idx];
    const span = m?.abGroupId ? findPairSpanLocal(messages, idx) : { start: idx, count: 1 };
    const checkIdx = (m?.role !== 'user') ? (span.start + span.count - 1) : idx;
    if (m?.role !== 'user' && isAboveLastModel(messages, checkIdx)) {
      const ok = await Z.confirm({
        title: 'Regenerate dual A|B?',
        message: 'This model response is above the last model turn. Regenerate both A and B variants?',
        confirmLabel: 'Regenerate A|B',
        danger: true,
      });
      if (!ok) return;
    }
    Z.rpc?.rerunDualTurn?.(idx);
  }

  function watchAttachmentWrapResize(wrapEl, turnEl, chatId, turnId) {
    if (!wrapEl || !turnEl) return;
    if (typeof wrapEl._zsAttRoCleanup === 'function') wrapEl._zsAttRoCleanup();
    let lastH = wrapEl.offsetHeight;
    let alive = true;
    let timer = 0;
    let ro = null;
    const stop = () => {
      if (!alive) return;
      alive = false;
      if (timer) { clearTimeout(timer); timer = 0; }
      try { ro?.disconnect?.(); } catch (_) {}
      wrapEl._zsAttRoCleanup = null;
      wrapEl._zsSyncResize = null;
    };
    const checkResize = () => {
      if (!alive || !wrapEl.isConnected || !turnEl.isConnected) { stop(); return; }
      const curH = wrapEl.offsetHeight;
      const dh = curH - lastH;
      lastH = curH;
      if (Math.abs(dh) < 1) return;
      const sc = Z.uiRefs?.scroller;
      if (sc?.isConnected && sc.scrollTop > 1 && !Z.minimap?.state?.dragging) {
        const scRect = sc.getBoundingClientRect();
        const wrapRect = wrapEl.getBoundingClientRect();
        const turnRect = turnEl.getBoundingClientRect();
        const wasBottom = (sc.scrollHeight - dh - sc.clientHeight - sc.scrollTop) <= 48;
        if (turnRect.top < scRect.top + 4 || wrapRect.top < scRect.top + 80 || wasBottom) {
          sc.scrollTop = Math.max(0, sc.scrollTop + dh);
        }
      }
      const hostEl = turnEl.closest('.zs-turn-pair') || turnEl;
      if (hostEl.offsetHeight > 0) {
        Z.perf?.setMeasuredTurnHeight?.(chatId, hostEl.dataset?.msgId || turnId, hostEl.offsetHeight);
      }
      Z.minimap?.scheduleUpdate?.();
      schedulePinnedSubheads();
    };
    wrapEl._zsSyncResize = checkResize;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(checkResize);
      ro.observe(wrapEl);
    }
    timer = setTimeout(stop, 2600);
    wrapEl._zsAttRoCleanup = stop;
  }

  function patchTurnCard(turnId) {
    const chat = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    const chatCol = Z.uiRefs?.chatCol;
    if (!chat || !chatCol || !turnId) return null;
    const oldEl = chatCol.querySelector(`.zs-turn[data-msg-id="${turnId}"]`)
      || chatCol.querySelector(`.zs-turn-pair[data-msg-id="${turnId}"]`)
      || chatCol.querySelector(`.zs-turn-pair[data-pair-b-id="${turnId}"]`);
    if (!oldEl) return null;
    if (oldEl.dataset?.zsPlaceholder === '1') {
      const hydrated = hydrateTurnEl(oldEl);
      if (hydrated && hydrated !== oldEl) {
        if (hydrated.isConnected && hydrated.offsetHeight > 0) {
          Z.perf?.setMeasuredTurnHeight?.(chat.id, hydrated.dataset?.msgId || turnId, hydrated.offsetHeight);
        }
        Z.minimap?.scheduleUpdate?.();
        schedulePinnedSubheads();
        Z.tokens?.scheduleVisualSync?.();
        return hydrated.querySelector?.(`.zs-turn[data-msg-id="${turnId}"]`) || hydrated;
      }
      return null;
    }
    const idx = msgs.findIndex(x => x.id === turnId);
    if (idx < 0) return null;
    const pairHost = oldEl.closest('.zs-turn-pair');
    const measKey = pairHost?.dataset?.msgId || turnId;
    const sc = Z.uiRefs?.scroller;
    const savedScrollTop = sc ? sc.scrollTop : 0;
    const scRect = sc?.isConnected ? sc.getBoundingClientRect() : null;
    const oldH = (pairHost || oldEl).offsetHeight || 0;
    const oldRect = scRect ? oldEl.getBoundingClientRect() : null;
    const oldMd = oldEl.querySelector('.zs-turn-body');
    const insertBeforeY = (oldMd?.isConnected && scRect) ? oldMd.getBoundingClientRect().top : (oldRect?.top ?? 0);
    const wasAtBottom = sc ? (sc.scrollHeight - sc.clientHeight - sc.scrollTop) <= 48 : false;
    const belowAnchor = (sc && savedScrollTop > 1 && !Z.minimap?.state?.dragging)
      ? Z.perf?.captureVisualAnchor?.(sc, chatCol, new Set([measKey, turnId]))
      : null;
    const oldStrip = oldEl.querySelector('.zs-media-strip');
    const prevScrollLeft = oldStrip ? oldStrip.scrollLeft : 0;
    const prevCardCount = oldEl.querySelectorAll('.zs-media-strip .zs-media-card').length;
    oldEl.querySelector('.zs-att-turn-wrap')?._zsAttRoCleanup?.();
    Z.perf?.invalidateTurnHeight?.(chat.id, measKey);
    oldEl._zsMdCtrl?.clear?.();
    const fresh = buildTurnCard(msgs[idx], idx, chat, msgs);
    oldEl.replaceWith(fresh);
    if (pairHost) syncPairWrapperState(pairHost, msgs);
    const newStrip = fresh.querySelector('.zs-media-strip');
    if (newStrip) {
      const newCardCount = newStrip.querySelectorAll('.zs-media-card').length;
      if (newCardCount > prevCardCount) {
        requestAnimationFrame(() => {
          if (newStrip.isConnected) newStrip.scrollLeft = newStrip.scrollWidth;
        });
      } else if (prevScrollLeft > 0) {
        requestAnimationFrame(() => {
          if (newStrip.isConnected) newStrip.scrollLeft = prevScrollLeft;
        });
      }
    }
    const measHost = fresh.closest('.zs-turn-pair') || fresh;
    if (sc && savedScrollTop > 1 && !Z.minimap?.state?.dragging) {
      if (belowAnchor?.el?.isConnected && scRect && oldRect && oldRect.bottom <= scRect.top + 8) {
        sc.scrollTop = savedScrollTop;
        Z.perf?.applyVisualAnchor?.(sc, chatCol, belowAnchor);
      } else if (scRect && oldRect && (oldRect.top < scRect.top + 4 || insertBeforeY < scRect.top + 80 || wasAtBottom)) {
        const dh = (measHost.offsetHeight || 0) - oldH;
        sc.scrollTop = Math.max(0, savedScrollTop + dh);
      } else if (Math.abs(sc.scrollTop - savedScrollTop) > 2) {
        sc.scrollTop = savedScrollTop;
      }
    } else if (sc && savedScrollTop > 0 && Math.abs(sc.scrollTop - savedScrollTop) > 2) {
      sc.scrollTop = savedScrollTop;
    }
    const freshAttWrap = fresh.querySelector('.zs-att-turn-wrap');
    if (freshAttWrap) watchAttachmentWrapResize(freshAttWrap, fresh, chat.id, turnId);
    Z.perf?.syncBidirectionalTurnWindow?.();
    if (measHost.isConnected && measHost.offsetHeight > 0) {
      Z.perf?.setMeasuredTurnHeight?.(chat.id, measHost.dataset?.msgId || turnId, measHost.offsetHeight);
    }
    Z.minimap?.scheduleUpdate?.();
    schedulePinnedSubheads();
    Z.tokens?.scheduleVisualSync?.();
    return fresh;
  }

  function patchTurnAttachments(turnId) {
    const chat = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    const chatCol = Z.uiRefs?.chatCol;
    if (!chat || !chatCol || !turnId) return null;
    const turnEl = chatCol.querySelector(`.zs-turn[data-msg-id="${turnId}"]`);
    if (!turnEl || turnEl.dataset?.zsPlaceholder === '1') return patchTurnCard(turnId);
    const m = msgs.find(x => x.id === turnId);
    if (!m) return null;
    const mdHost = turnEl.querySelector('.zs-turn-body');
    if (!mdHost) return patchTurnCard(turnId);

    const oldAtt = turnEl.querySelector('.zs-att-turn-wrap');
    const sc = Z.uiRefs?.scroller;
    const scRect = sc?.isConnected ? sc.getBoundingClientRect() : null;
    const mdBeforeTop = (mdHost.isConnected && scRect) ? mdHost.getBoundingClientRect().top : null;
    const insertBeforeY = (oldAtt?.isConnected && scRect) ? oldAtt.getBoundingClientRect().top : mdBeforeTop;
    const turnBeforeTop = scRect ? turnEl.getBoundingClientRect().top : 0;
    const wasAtBottom = sc ? (sc.scrollHeight - sc.clientHeight - sc.scrollTop) <= 48 : false;
    const shouldAnchorBelow = Boolean(
      sc && scRect && mdBeforeTop !== null && sc.scrollTop > 1 && !Z.minimap?.state?.dragging
      && (turnBeforeTop < scRect.top + 4 || insertBeforeY < scRect.top + 80 || wasAtBottom)
    );
    const oldStrip = oldAtt?.querySelector('.zs-media-strip');
    const prevScrollLeft = oldStrip ? oldStrip.scrollLeft : 0;
    const prevCardCount = oldAtt ? oldAtt.querySelectorAll('.zs-media-strip .zs-media-card').length : 0;
    oldAtt?._zsAttRoCleanup?.();

    const freshAtt = buildTurnAttachmentsBlock(m, chat);
    if (freshAtt) {
      freshAtt.dataset.zsAttSig = JSON.stringify((m.attachments || []).map(a => [a.id, a.mediaId, a.driveId, a.hidden, Boolean(a.trimmed), a.name, a.youtubeId || '', a.startSec ?? '', a.endSec ?? '', a.fps ?? '']));
      if (oldAtt) oldAtt.replaceWith(freshAtt);
      else mdHost.insertAdjacentElement('beforebegin', freshAtt);
      const newStrip = freshAtt.querySelector('.zs-media-strip');
      if (newStrip) {
        const newCardCount = newStrip.querySelectorAll('.zs-media-card').length;
        if (newCardCount > prevCardCount) {
          requestAnimationFrame(() => {
            if (newStrip.isConnected) newStrip.scrollLeft = newStrip.scrollWidth;
          });
        } else if (prevScrollLeft > 0) {
          requestAnimationFrame(() => {
            if (newStrip.isConnected) newStrip.scrollLeft = prevScrollLeft;
          });
        }
      }
      watchAttachmentWrapResize(freshAtt, turnEl, chat.id, turnId);
    } else if (oldAtt) {
      oldAtt.remove();
    }

    if (shouldAnchorBelow && mdHost.isConnected) {
      const mdAfterTop = mdHost.getBoundingClientRect().top;
      const dy = mdAfterTop - mdBeforeTop;
      if (Math.abs(dy) >= 1) {
        sc.scrollTop = Math.max(0, sc.scrollTop + dy);
      }
    }
    const measHost = turnEl.closest('.zs-turn-pair') || turnEl;
    if (measHost.isConnected && measHost.offsetHeight > 0) {
      Z.perf?.setMeasuredTurnHeight?.(chat.id, measHost.dataset?.msgId || turnId, measHost.offsetHeight);
    }
    Z.perf?.syncBidirectionalTurnWindow?.();
    Z.minimap?.scheduleUpdate?.();
    schedulePinnedSubheads();
    Z.tokens?.scheduleVisualSync?.();
    return turnEl;
  }

  function estimateTurnHeightForPlaceholder(m, charsPerLine = 110) {
    const len = (m?.text || '').length;
    const nlCount = Math.min(200, (m?.text || '').split('\n').length);
    const fenceCount = ((m?.text || '').match(/```/g) || []).length >> 1;
    const attH = (Array.isArray(m?.attachments) && m.attachments.length) ? 276 : 0;
    const thH = m?.thought ? 46 : 0;
    const visLines = Math.max(nlCount, Math.ceil(len / charsPerLine));
    return Math.min(24000, Math.max(76, 52 + visLines * 19 + fenceCount * 24 + attH + thH));
  }

  function buildPlaceholderTurnCard(m, exactH = null) {
    const isUser = m.role === 'user';
    const len = (m.text || '').length;
    const chatId = Z.db?.getActiveChat?.()?.id;
    const cachedH = exactH || Z.perf?.getMeasuredTurnHeight?.(chatId, m.id) || 0;
    let styleAttr;
    if (cachedH > 0) {
      styleAttr = `height:${cachedH}px; min-height:${cachedH}px; overflow:hidden;`;
    } else {
      const estH = estimateTurnHeightForPlaceholder(m, 110);
      styleAttr = `min-height:${estH}px;`;
    }
    return h('div', {
      className: `zs-turn role-${m.role} is-placeholder${m.hidden ? ' is-hidden-ctx' : ''}${m.shielded ? ' is-shielded' : ''}`,
      'data-msg-id': m.id,
      'data-zs-placeholder': '1',
      style: styleAttr,
    },
      h('div', { className: 'zs-author-row' },
        h('span', { className: 'zs-author-name', textContent: isUser ? 'User' : 'Model' }),
        h('span', { className: 'zs-turn-time', textContent: `${len.toLocaleString('en-US')} ch` })
      )
    );
  }

  function buildPlaceholderTurnPair(mA, mB, exactH = null) {
    const chatId = Z.db?.getActiveChat?.()?.id;
    const cachedH = exactH || Z.perf?.getMeasuredTurnHeight?.(chatId, mA.id) || 0;
    let styleAttr;
    if (cachedH > 0) {
      styleAttr = `height:${cachedH}px; min-height:${cachedH}px; overflow:hidden;`;
    } else {
      const estH = Math.max(estimateTurnHeightForPlaceholder(mA, 58), estimateTurnHeightForPlaceholder(mB, 58));
      styleAttr = `min-height:${estH}px;`;
    }
    const undecided = !mA.hidden && !mB.hidden;
    const makePhCol = (m, label) => h('div', {
      className: `zs-turn role-${m.role} is-placeholder${m.hidden ? ' is-hidden-ctx' : ''}`,
      'data-msg-id': m.id,
    },
      h('div', { className: 'zs-author-row' },
        h('span', { className: `zs-ab-pill${label === 'B' ? ' is-b' : ''}`, textContent: label }),
        h('span', { className: 'zs-author-name', textContent: 'Model' }),
        h('span', { className: 'zs-turn-time', textContent: `${(m.text || '').length.toLocaleString('en-US')} ch` })
      )
    );
    return h('div', {
      className: `zs-turn-pair is-placeholder${undecided ? ' is-undecided' : ''}`,
      'data-ab-group': mA.abGroupId || '',
      'data-msg-id': mA.id,
      'data-pair-b-id': mB.id,
      'data-zs-placeholder': '1',
      style: styleAttr,
    }, makePhCol(mA, mA.abSide || 'A'), makePhCol(mB, mB.abSide || 'B'));
  }

  function buildTurnPair(mA, mB, idxA, chat, messages) {
    const idxB = (idxA + 1 < messages.length && messages[idxA + 1] === mB) ? idxA + 1 : messages.indexOf(mB);
    const cardA = buildTurnCard(mA, idxA, chat, messages);
    const cardB = buildTurnCard(mB, idxB, chat, messages);
    const undecided = !mA.hidden && !mB.hidden;
    return h('div', {
      className: `zs-turn-pair${undecided ? ' is-undecided' : ''}`,
      'data-ab-group': mA.abGroupId || '',
      'data-msg-id': mA.id,
      'data-pair-b-id': mB.id,
    }, cardA, cardB);
  }

  function hydrateTurnEl(el) {
    if (!el || el.dataset?.zsPlaceholder !== '1') return el;
    const chat = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    const turnId = el.dataset.msgId;
    if (!chat || !turnId) return el;
    const idx = msgs.findIndex(x => x.id === turnId);
    if (idx < 0) return el;
    const pairBId = el.dataset?.pairBId;
    if (pairBId) {
      const mB = msgs.find(x => x && x.id === pairBId);
      if (mB) {
        const freshPair = buildTurnPair(msgs[idx], mB, idx, chat, msgs);
        el.replaceWith(freshPair);
        Z.ui?.reapplyActiveFindOnNode?.(freshPair);
        return freshPair;
      }
    }
    const fresh = buildTurnCard(msgs[idx], idx, chat, msgs);
    el.replaceWith(fresh);
    Z.ui?.reapplyActiveFindOnNode?.(fresh);
    return fresh;
  }

  const SAFETY_HARM_TITLES = new Map([
    [7, 'Harassment'],
    [8, 'Hate'],
    [9, 'Sexually Explicit'],
    [10, 'Dangerous Content'],
  ]);
  const SAFETY_PROB_TITLES = new Map([
    [1, 'Negligible'],
    [2, 'Low'],
    [3, 'Medium'],
    [4, 'High'],
  ]);

  function cleanFeedbackMsg(rawMsg) {
    if (typeof rawMsg !== 'string' || !rawMsg.trim()) return '';
    const cleaned = rawMsg.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
    const first = cleaned.split(/(?<=[.!?])\s+/)[0] || '';
    return first.length <= 160 ? first : (first.slice(0, 157) + '…');
  }

  function buildBlockNoticeCard(m, chat) {
    const pf = m?.promptFeedback;
    if (!pf || pf.dismissed) return null;
    const fr = Number(pf.finishReason ?? 8);
    const codeLabel = pf.codeLabel || Z.rpc?.BLOCK_REASON_LABELS?.get(fr) || `CODE ${fr}`;
    const stageTxt = pf.rescueStage === 'answer'
      ? 'Generated text preserved up to the block point ("..."). Send "continue" below.'
      : pf.rescueStage === 'thought'
        ? 'Thoughts preserved above. Send "continue" below to generate the response.'
        : 'Blocked at token 0. Send "continue" below to bypass or edit your prompt.';

    const ratingsList = Array.isArray(pf.ratings) ? pf.ratings : [];
    const ratingChips = ratingsList.length
      ? h('div', { className: 'zs-block-notice-ratings' },
          ...ratingsList.map((r) => {
            const catLbl = SAFETY_HARM_TITLES.get(Number(r.category)) || `Category ${r.category}`;
            const probNum = Number(r.probability);
            const probLbl = SAFETY_PROB_TITLES.get(probNum) || String(r.probability || '');
            const sevCls = probNum >= 4 ? ' is-high' : (probNum === 3 ? ' is-med' : '');
            return h('span', { className: `zs-safety-chip${sevCls}`, textContent: `${catLbl}: ${probLbl}` });
          })
        )
      : null;

    const cleanMsg = cleanFeedbackMsg(pf.finishMessage);
    const subParts = [];
    if (cleanMsg) subParts.push(cleanMsg);
    subParts.push(stageTxt);

    const box = h('div', { className: 'zs-block-notice' },
      h('span', { className: 'zs-block-notice-icon', textContent: '🛡️' }),
      h('div', { className: 'zs-block-notice-body' },
        h('div', { className: 'zs-block-notice-head' },
          h('span', { className: 'zs-block-notice-title', textContent: `Response blocked · ${codeLabel}` }),
          h('span', { className: 'zs-block-notice-code', textContent: `finishReason: ${fr}` })
        ),
        ratingChips,
        h('div', { className: 'zs-block-notice-sub', textContent: subParts.join(' — ') })
      ),
      h('button', {
        type: 'button',
        className: 'zs-block-notice-close',
        title: 'Dismiss',
        'aria-label': 'Dismiss notice',
        textContent: '×',
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          pf.dismissed = true;
          if (chat?.id) Z.db.markChatDirty(chat.id, true);
          box.remove();
          Z.minimap?.scheduleUpdate?.();
        },
      })
    );
    return box;
  }

  function appendTurnCard(m) {
    const chat = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    const chatCol = Z.uiRefs?.chatCol;
    if (!chat || !chatCol || !m) return null;
    const empty = chatCol.querySelector('.zs-empty-state');
    if (empty) empty.remove();
    const idx = msgs.indexOf(m);
    const node = buildTurnCard(m, idx >= 0 ? idx : msgs.length - 1, chat, msgs);
    chatCol.appendChild(node);
    const sc = Z.uiRefs?.scroller;
    if (sc) sc.scrollTop = sc.scrollHeight;
    Z.perf?.scheduleSyncWindows?.();
    Z.minimap?.scheduleUpdate?.();
    schedulePinnedSubheads();
    Z.tokens?.scheduleVisualSync?.();
    return node;
  }

  function appendTurnPair(mA, mB) {
    const chat = Z.db.getActiveChat();
    const msgs = Z.db.getActiveMessages();
    const chatCol = Z.uiRefs?.chatCol;
    if (!chat || !chatCol || !mA || !mB) return null;
    const empty = chatCol.querySelector('.zs-empty-state');
    if (empty) empty.remove();
    const idxA = msgs.indexOf(mA);
    const pairNode = buildTurnPair(mA, mB, idxA >= 0 ? idxA : Math.max(0, msgs.length - 2), chat, msgs);
    chatCol.appendChild(pairNode);
    const sc = Z.uiRefs?.scroller;
    if (sc) sc.scrollTop = sc.scrollHeight;
    Z.perf?.scheduleSyncWindows?.();
    Z.minimap?.scheduleUpdate?.();
    schedulePinnedSubheads();
    Z.tokens?.scheduleVisualSync?.();
    return pairNode;
  }

  function computeInlineEditRoom(cardEl) {
    const sc = Z.uiRefs?.scroller;
    const scRect = sc?.getBoundingClientRect?.();
    const compWrap = Z.uiRefs?.composerTa?.closest?.('.zs-composer-wrap');
    const compTop = compWrap ? compWrap.getBoundingClientRect().top : (scRect ? scRect.bottom : window.innerHeight - 130);
    const cardRect = cardEl?.isConnected ? cardEl.getBoundingClientRect() : null;
    const scTop = scRect ? scRect.top : 56;
    const estEdTop = cardRect ? Math.max(cardRect.top + 46, scTop + 14) : (scTop + 56);
    return Math.max(64, Math.floor(compTop - estEdTop - 44));
  }

  function shouldAutoFullscreenEdit(m, oldCard) {
    const txt = String(m?.text || '');
    if (txt.length >= 6000) return true;
    const room = computeInlineEditRoom(oldCard);
    const colW = Math.max(320, (oldCard?.clientWidth || Z.uiRefs?.chatCol?.clientWidth || 720) - 36);
    const fs = Number(m?.role === 'model' ? Z.db?.store?.prefs?.modelFontSizePx : Z.db?.store?.prefs?.userFontSizePx) || 14;
    const lineH = Math.max(18, Math.round(fs * 1.5));
    const cpl = Math.max(32, Math.floor(colW / (fs * 0.54)));
    let wrappedLines = 0;
    const lines = txt.split('\n');
    for (let i = 0; i < lines.length; i++) {
      wrappedLines += Math.max(1, Math.ceil((lines[i].length || 1) / cpl));
      if (wrappedLines * lineH + 16 > room) return true;
    }
    return (wrappedLines * lineH + 16) > room;
  }

  function openTurnEditorModal(m, chat, messages, initialDraft = null) {
    if (!m || !chat) return;
    const existing = document.querySelector('.zs-prompt-modal-backdrop');
    if (existing) existing.remove();

    const origText = m.text || '';
    let draftText = initialDraft !== null ? String(initialDraft) : origText;
    Z.uiState.editingTurnId = m.id;
    Z.uiState.editingModalTurnId = m.id;
    if (document.querySelector(`.zs-turn[data-msg-id="${m.id}"]`)?.classList.contains('is-editing')) {
      patchTurnCard(m.id);
    }

    const rootHost = document.getElementById('__zero_root') || document.body;
    const isUser = m.role === 'user';
    let closed = false;

    const closeWithoutSave = () => {
      if (closed) return;
      closed = true;
      backdrop.remove();
      window.removeEventListener('keydown', onWinKey, true);
      if (Z.uiState.editingModalTurnId === m.id) delete Z.uiState.editingModalTurnId;
      if (Z.uiState.editingTurnId === m.id) Z.uiState.editingTurnId = null;
      patchTurnCard(m.id);
      Z.minimap?.scheduleUpdate?.();
    };

    const commitModal = async (andRerun = false) => {
      if (closed) return;
      closed = true;
      const val = hasPerf ? (ta.value ?? draftText) : ta.value;
      backdrop.remove();
      window.removeEventListener('keydown', onWinKey, true);
      if (Z.uiState.editingModalTurnId === m.id) delete Z.uiState.editingModalTurnId;
      if (Z.uiState.editingTurnId === m.id) Z.uiState.editingTurnId = null;
      if (val !== origText) {
        m.text = val;
        m.edited = true;
        chat.updatedAt = Date.now();
        Z.db.markChatDirty(chat.id);
      }
      patchTurnCard(m.id);
      Z.tokens?.scheduleTokenRefresh?.(true);
      Z.minimap?.scheduleUpdate?.();
      if (andRerun && isUser) {
        const idx = messages.findIndex(x => x.id === m.id);
        if (idx >= 0) await requestRerunTurn(idx, messages);
      }
    };

    const hasPerf = Boolean(Z.perf?.attachTextarea);
    const fmtSpNum = (n) => String(Math.max(0, Math.round(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const countLinesFast = (txt) => {
      const s = String(txt ?? '');
      let cnt = 1, pos = -1;
      while ((pos = s.indexOf('\n', pos + 1)) !== -1) cnt++;
      return cnt;
    };
    const formatEditorStats = (txt) => {
      const s = String(txt ?? '');
      return `${fmtSpNum(countLinesFast(s))} lines · ${fmtSpNum(s.length)} chars`;
    };
    const metaInfo = h('span', { textContent: formatEditorStats(draftText) });
    const ta = h('textarea', {
      className: 'zs-prompt-modal-ta',
      spellcheck: false,
      value: hasPerf ? '' : draftText,
      placeholder: isUser ? 'Edit user message...' : 'Edit model response...',
      onInput: (e) => {
        if (e.target.dataset?.zsVcActive === '1') return;
        draftText = e.target.value;
        metaInfo.textContent = formatEditorStats(draftText);
      },
      onKeydown: (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeWithoutSave();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          commitModal(false);
        }
      },
    });
    const edGutter = h('div', { className: 'zs-ed-gutter' }, h('div', { className: 'zs-ed-gutter-inner' }));
    const taWrap = h('div', { className: 'zs-turn-modal-ta-wrap' },
      edGutter,
      h('div', { className: 'zs-turn-modal-ed-pane' }, ta)
    );

    const cancelBtn = h('button', {
      type: 'button',
      className: 'zs-small-btn',
      textContent: 'Cancel (Esc)',
      onClick: closeWithoutSave,
    });
    const rerunBtn = isUser ? h('button', {
      type: 'button',
      className: 'zs-small-btn',
      textContent: 'Save & Rerun',
      onClick: () => commitModal(true),
    }) : null;
    const saveBtn = h('button', {
      type: 'button',
      className: 'zs-small-btn zs-btn-primary',
      textContent: 'Save',
      onClick: () => commitModal(false),
    });

    const rolePill = h('span', {
      className: 'zs-turn-author',
      style: 'margin-right:auto;',
      textContent: isUser ? 'Edit User Turn' : 'Edit Model Turn',
    });

    const modal = h('div', {
      className: 'zs-prompt-modal',
      onClick: (e) => e.stopPropagation(),
    },
      h('div', { className: 'zs-prompt-modal-head' }, rolePill, rerunBtn, cancelBtn, saveBtn),
      taWrap,
      h('div', { className: 'zs-prompt-modal-foot' },
        h('span', { textContent: 'Enter — newline · Ctrl+Enter — save · Esc — cancel without saving' }),
        metaInfo
      )
    );

    const backdrop = h('div', {
      className: 'zs-prompt-modal-backdrop',
      onClick: closeWithoutSave,
    }, modal);

    const onWinKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeWithoutSave();
      }
    };
    window.addEventListener('keydown', onWinKey, true);
    rootHost.appendChild(backdrop);

    if (hasPerf) {
      const edCtrl = Z.perf.attachTextarea(ta, {
        minHeight: 160,
        getMaxHeight: () => Math.max(220, taWrap.clientHeight || (window.innerHeight - 210)),
        isTurnEditor: true,
        fillContainer: true,
        gutterEl: edGutter,
        initialValue: draftText,
        onValueChange: (val) => {
          draftText = val;
          metaInfo.textContent = formatEditorStats(val);
        },
        onKeyAction: (e, val) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            closeWithoutSave();
            return true;
          }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            draftText = val;
            commitModal(false);
            return true;
          }
          return false;
        },
      });
    }
    requestAnimationFrame(() => {
      if (hasPerf) Z.perf?.attachTextarea?.(ta)?.refreshLayout?.();
      ta.focus({ preventScroll: true });
    });
  }

  const drivePreviewUrls = new Map();
  const drivePreviewLoading = new Map();
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      for (const u of drivePreviewUrls.values()) {
        try { URL.revokeObjectURL(u); } catch (_) {}
      }
      drivePreviewUrls.clear();
    }, { once: true });
  }

  function ensureDrivePreviewUrl(driveId) {
    if (!driveId) return Promise.resolve('');
    if (drivePreviewUrls.has(driveId)) return Promise.resolve(drivePreviewUrls.get(driveId));
    if (drivePreviewLoading.has(driveId)) return drivePreviewLoading.get(driveId);
    const p = (async () => {
      try {
        const blob = await Z.rpc?.downloadDriveBlob?.(driveId);
        if (!blob) return '';
        const u = URL.createObjectURL(blob);
        if (drivePreviewUrls.size >= 60) {
          const oldestKey = drivePreviewUrls.keys().next().value;
          const oldestUrl = drivePreviewUrls.get(oldestKey);
          drivePreviewUrls.delete(oldestKey);
          if (oldestUrl) { try { URL.revokeObjectURL(oldestUrl); } catch (_) {} }
        }
        drivePreviewUrls.set(driveId, u);
        return u;
      } catch (_) {
        return '';
      } finally {
        drivePreviewLoading.delete(driveId);
      }
    })();
    drivePreviewLoading.set(driveId, p);
    return p;
  }

  function buildTurnAttachmentsBlock(m, chat) {
    const atts = Array.isArray(m?.attachments) ? m.attachments.filter(Boolean) : [];
    if (!atts.length) return null;
    const wrap = h('div', { className: 'zs-att-turn-wrap' });
    const modelId = Z.db?.store?.prefs?.modelId || '';

    const fmtTok = (att) => {
      const info = Z.tokens?.getAttachmentTokenInfo?.(att, modelId) || { tokens: att.tokenCount || 0, exact: Boolean(att.tokenExact) };
      if (info.cleared) return '0 tok';
      if (!info.tokens) return '... tok';
      const pre = info.exact ? '' : '~';
      const fmtC = (n) => (Z.tokens?.formatTokCompact ? Z.tokens.formatTokCompact(n) : n);
      return `${pre}${fmtC(info.tokens)} tok`;
    };
    const fmtSize = (sz) => Z.ui?.formatStorageBytes ? Z.ui.formatStorageBytes(sz) : `${Math.round((Number(sz) || 0) / 1024)} KB`;

    const syncCardHideDom = (att, cardEl, eyeBtnEl, isClearedFlag = false) => {
      const hidden = Boolean(att?.hidden);
      cardEl.classList.toggle('is-ctx-excluded', Boolean(hidden || isClearedFlag));
      cardEl.classList.toggle('is-txt-trimmed', Boolean(att?.trimmed && !hidden));
      if (eyeBtnEl) {
        eyeBtnEl.classList.toggle('is-excluded', hidden);
        const k = att?.kind;
        const noun = k === 'pdf' ? 'PDF' : (k === 'youtube' ? 'YouTube video' : (k === 'video' ? 'video' : (k === 'audio' ? 'audio' : (k === 'text' ? 'file' : 'image'))));
        eyeBtnEl.title = isClearedFlag
          ? (hidden ? 'Local file cleared (excluded & 0 tok)' : 'Local file cleared — exclude or remove card (already 0 tok)')
          : (hidden ? `Include ${noun} in AI context` : `Exclude ${noun} from AI context`);
        const p = eyeBtnEl.querySelector('path');
        if (p) p.setAttribute('d', hidden ? ICONS.eyeOff : ICONS.eye);
      }
    };

    const getAttSig = (list) => JSON.stringify((list || []).map(a => [a.id, a.mediaId, a.driveId, a.driveOwner || '', a.hidden, Boolean(a.trimmed), a.name, a.youtubeId || '', a.startSec ?? '', a.endSec ?? '', a.fps ?? '']));

    const toggleAttHidden = (att, cardEl, eyeBtnEl, isClearedFlag = false) => {
      att.hidden = !att.hidden;
      Z.db.markChatDirty(chat.id);
      if (cardEl) {
        syncCardHideDom(att, cardEl, eyeBtnEl, isClearedFlag);
        wrap.dataset.zsAttSig = getAttSig(m.attachments);
      } else {
        patchTurnCard(m.id);
      }
      Z.tokens?.scheduleTokenRefresh?.(true);
    };

    const removeAtt = (att) => {
      m.attachments = (m.attachments || []).filter(x => x !== att && x?.id !== att.id);
      if (!m.attachments.length) delete m.attachments;
      Z.db.markChatDirty(chat.id);
      patchTurnCard(m.id);
      Z.tokens?.scheduleTokenRefresh?.(true);
    };

    const strip = h('div', { className: 'zs-media-strip' });
    const isSingle = atts.length === 1;
    for (const att of atts) {
      const isPdf = att.kind === 'pdf';
      const isYt = att.kind === 'youtube';
      const isVideo = att.kind === 'video';
      const isAudio = att.kind === 'audio';
      const isImg = att.kind === 'image';
      const isText = !isPdf && !isYt && !isVideo && !isAudio && !isImg;
      const isCleared = !isText && !isYt && Boolean(Z.db?.isAttachmentCleared?.(att));
      const canTrimText = isText && Boolean(
        Z.tokens?.isTextTrimmable
          ? Z.tokens.isTextTrimmable(att.text)
          : (String(att.text || '').replace(/\r\n?/g, '\n').split('\n').length >= 20)
      );
      const isTrimmedText = Boolean(canTrimText && att.trimmed);
      const kindCls = isPdf ? ' is-pdf-card' : (isYt ? ' is-yt-card' : (isVideo ? ' is-vid-card' : (isAudio ? ' is-aud-card' : (isText ? ' is-txt-card' : ''))));
      const card = h('div', {
        className: `zs-media-card${kindCls}${isSingle ? ' is-single-card' : ''}${(att.hidden || isCleared) ? ' is-ctx-excluded' : ''}${isTrimmedText && !att.hidden ? ' is-txt-trimmed' : ''}`,
      });
      const tokInfoInit = Z.tokens?.getAttachmentTokenInfo?.(att, modelId);
      const tokBadge = h('span', {
        className: 'zs-att-tok-badge',
        'data-att-id': att.id,
        textContent: fmtTok(att),
        title: isTrimmedText && tokInfoInit && (tokInfoInit.origTokens ?? tokInfoInit.tokens) > tokInfoInit.tokens
          ? `Trimmed in AI context: ${tokInfoInit.tokens.toLocaleString('en-US')} of ${tokInfoInit.origTokens.toLocaleString('en-US')} tokens`
          : '',
      });
      let txtSheetEl = null;
      const curAcctEmail = String(Z.rpc?.getAccountInfo?.()?.email || '').trim().toLowerCase();
      const isForeignDrive = Boolean(!isText && !isYt && att.driveId && att.driveOwner && curAcctEmail && String(att.driveOwner).trim().toLowerCase() !== curAcctEmail);
      const isOverInline = Boolean(!isText && !isYt && Number(att.size) > 25 * 1024 * 1024);
      const needsDriveSync = Boolean(!isText && !isYt && !isCleared && (isForeignDrive || (isOverInline && !att.driveId)));
      const makeSrcCornerPill = () => h('span', {
        className: 'zs-src-pill-corner ' + (isCleared ? 'is-cleared' : (isYt ? 'is-yt' : (needsDriveSync ? 'is-warn' : (!isText && att.driveId ? 'is-drive' : 'is-local')))),
        title: isCleared
          ? 'Local file deleted from IndexedDB — will not be sent to model (0 tok)'
          : (isYt
            ? 'YouTube URL — streamed via reference (no Drive/IDB storage)'
            : (needsDriveSync
              ? (isForeignDrive
                ? (att.mediaId
                  ? `Drive file from ${att.driveOwner} — local copy ready in IDB; click Upload to current Drive`
                  : `Drive file belongs to ${att.driveOwner} with no local IndexedDB copy`)
                : 'File exceeds 25 MB inline limit — click Upload to current Drive to send cleanly')
              : (!isText && att.driveId ? `Stored & sent via Google Drive${att.driveOwner ? ` (${att.driveOwner})` : ''}` : (isText ? 'Stored inline in chat' : 'Stored locally in IndexedDB')))),
        textContent: isCleared ? 'Cleared' : (isYt ? 'YouTube' : (needsDriveSync ? (att.mediaId ? 'Drive !' : 'Other acct') : (!isText && att.driveId ? 'Drive' : 'Local'))),
      });
      const noun = isPdf ? 'PDF' : (isYt ? 'YouTube video' : (isVideo ? 'video' : (isAudio ? 'audio' : (isText ? 'file' : 'image'))));
      const eyeBtn = h('button', {
        type: 'button',
        className: 'zs-media-card-btn' + (att.hidden ? ' is-excluded' : ''),
        title: isCleared
          ? (att.hidden ? 'Local file cleared (excluded & 0 tok)' : 'Local file cleared — exclude or remove card (already 0 tok)')
          : (att.hidden ? `Include ${noun} in AI context` : `Exclude ${noun} from AI context`),
        onClick: (e) => { e.stopPropagation(); toggleAttHidden(att, card, eyeBtn, isCleared); },
      }, makeSvg(att.hidden ? ICONS.eyeOff : ICONS.eye, 14));
      const dlBtn = !isYt ? h('button', {
        type: 'button',
        className: 'zs-media-card-btn',
        title: isPdf ? `Download PDF (${fmtSize(att.size)})` : (isText ? `Download file (${fmtSize(att.size)})` : (isVideo ? `Download video (${fmtSize(att.size)})` : (isAudio ? `Download audio (${fmtSize(att.size)})` : 'Download image'))),
        onClick: (e) => { e.stopPropagation(); Z.ui?.downloadAttachmentObj?.(att); },
      }, makeSvg(ICONS.download, 14)) : null;
      const delBtn = h('button', {
        type: 'button',
        className: 'zs-media-card-btn',
        title: `Remove ${noun} from message`,
        onClick: (e) => { e.stopPropagation(); removeAtt(att); },
      }, makeSvg(ICONS.close, 14));

      const toolBtns = [eyeBtn];
      if (canTrimText) {
        const trimBtn = h('button', {
          type: 'button',
          className: 'zs-media-card-btn' + (isTrimmedText ? ' is-trimmed' : ''),
          title: isTrimmedText
            ? 'Restore full file in AI context'
            : 'Trim middle from AI context (keep head & tail lines)',
          onClick: (e) => {
            e.stopPropagation();
            att.trimmed = !att.trimmed;
            const trimmedNow = Boolean(canTrimText && att.trimmed);
            const ti = Z.tokens?.getAttachmentTokenInfo?.(att, modelId) || { tokens: att.tokenCount || 0, exact: Boolean(att.tokenExact) };
            card.classList.toggle('is-txt-trimmed', trimmedNow && !att.hidden);
            trimBtn.classList.toggle('is-trimmed', trimmedNow);
            trimBtn.title = trimmedNow ? 'Restore full file in AI context' : 'Trim middle from AI context (keep head & tail lines)';
            tokBadge.textContent = fmtTok(att);
            tokBadge.title = trimmedNow && (ti.origTokens ?? ti.tokens) > ti.tokens
              ? `Trimmed in AI context: ${ti.tokens.toLocaleString('en-US')} of ${ti.origTokens.toLocaleString('en-US')} tokens`
              : '';
            if (txtSheetEl) {
              const keepNow = trimmedNow && Z.tokens?.getOmittedLineBounds ? Z.tokens.getOmittedLineBounds(att.text).headKeep : 0;
              Z.dom.applyTextPreviewZones?.(txtSheetEl, keepNow);
            }
            wrap.dataset.zsAttSig = getAttSig(m.attachments);
            Z.db.markChatDirty(chat.id);
            Z.tokens?.scheduleTokenRefresh?.(true);
          },
        }, makeSvg(ICONS.trimCut || ICONS.eye, 14));
        toolBtns.push(trimBtn);
      }
      if (isYt || isVideo) {
        const curMeta = Z.dom.formatMediaMetaLabel?.(att.startSec, att.endSec, att.fps) || '';
        toolBtns.push(h('button', {
          type: 'button',
          className: 'zs-media-card-btn' + (curMeta ? ' is-active-tc' : ''),
          title: curMeta ? `Timecodes / FPS: ${curMeta} (click to edit)` : 'Set start / end timecodes & FPS (1-24)',
          onClick: (e) => {
            e.stopPropagation();
            const onSaved = () => {
              Z.db.markChatDirty(chat.id);
              patchTurnCard(m.id);
              Z.tokens?.scheduleTokenRefresh?.(true);
            };
            if (isYt) Z.ui?.openYouTubeAttachModal?.(att, { onSave: onSaved });
            else Z.ui?.openVideoTimecodeModal?.(att, { onSave: onSaved });
          },
        }, makeSvg(ICONS.timer || ICONS.tune, 14)));
      }
      if (isYt && (att.url || att.youtubeId)) {
        const href = att.url || `https://www.youtube.com/watch?v=${att.youtubeId}`;
        toolBtns.push(h('a', {
          className: 'zs-media-card-btn',
          href,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: 'Open YouTube video in new tab',
          onClick: (e) => e.stopPropagation(),
        }, makeSvg(ICONS.openExt || ICONS.arrowRight, 14)));
      }
      if (isImg) {
        toolBtns.push(h('button', {
          type: 'button',
          'data-act': 'style-ref',
          className: 'zs-media-card-btn',
          title: 'Add to Style References & set as active image style',
          onClick: (e) => { e.stopPropagation(); Z.imageGen?.useAttachmentAsStyleRef?.(att); },
        }, makeSvg(ICONS.palette, 14)));
        toolBtns.push(h('button', {
          type: 'button',
          className: 'zs-media-card-btn',
          title: 'Add to Themes BG & apply as chat background',
          onClick: (e) => { e.stopPropagation(); Z.ui?.useAttachmentAsChatBg?.(att); },
        }, makeSvg(ICONS.image, 14)));
      }
      if (dlBtn) toolBtns.push(dlBtn);
      if (needsDriveSync && att.mediaId && Z.rpc?.uploadBlobToDrive) {
        const reupBtn = h('button', {
          type: 'button',
          className: 'zs-media-card-btn is-warn',
          title: isForeignDrive
            ? `Upload local copy to current Google Drive (${Z.rpc?.getAccountInfo?.()?.email || 'current account'})`
            : 'Upload >25 MB file from IndexedDB to current Google Drive',
          onClick: async (e) => {
            e.stopPropagation();
            if (reupBtn.disabled) return;
            reupBtn.disabled = true;
            try {
              const rec = await Z.db.getMediaRecord(att.mediaId);
              if (!rec?.blob) throw new Error('Local IndexedDB blob missing');
              const up = await Z.rpc.uploadBlobToDrive({
                blob: rec.blob,
                name: att.name,
                mimeType: att.mimeType,
                sha256: att.sha256 || rec.sha256,
              });
              if (up?.driveId) {
                att.driveId = up.driveId;
                att.driveOwner = up.driveOwner || Z.rpc?.getAccountInfo?.()?.email || '';
                delete att._countErr;
                Z.db.markChatDirty(chat.id);
                patchTurnCard(m.id);
                Z.tokens?.scheduleTokenRefresh?.(true);
                Z.io?.showToast?.(`Uploaded "${att.name || 'file'}" to current Google Drive`);
              }
            } catch (err) {
              reupBtn.disabled = false;
              Z.io?.showToast?.('Drive upload failed: ' + String(err?.message || err));
            }
          },
        }, makeSvg(ICONS.drive || ICONS.upload, 14));
        toolBtns.push(reupBtn);
      }
      toolBtns.push(delBtn);

      const bar = h('div', { className: 'zs-media-card-bar' },
        tokBadge,
        h('div', { className: 'zs-media-card-tools' }, ...toolBtns)
      );
      card.appendChild(bar);

      const bodySlot = h('div', { className: 'zs-media-card-body' });
      const mountCoverOrImg = (src) => {
        const nodes = isAudio
          ? [
              h('div', { className: 'zs-att-aud-stage', style: 'padding:6px 0;', onClick: (e) => { e.stopPropagation(); Z.ui?.openImageLightbox?.(att); } },
                makeSvg(ICONS.audio || ICONS.mic, 26),
                h('span', { style: 'font-size:11px; color:var(--ais-muted, #9aa0a6);', textContent: `${att.duration ? `${Z.dom.formatTimecodeSec?.(att.duration)} · ` : ''}${fmtSize(att.size)}` })
              ),
              (() => {
                const aEl = h('audio', {
                  className: 'zs-media-audio',
                  src,
                  controls: true,
                  preload: (att.duration > 0 && (att.size || 0) > 2097152) ? 'none' : 'metadata',
                  'data-zs-tts-audio': '1',
                  'data-zs-media-id': att.mediaId || '',
                  'data-zs-turn-id': m.id || '',
                  'data-zs-audio-title': att.name || 'Speech',
                });
                aEl.addEventListener('loadedmetadata', () => {
                  if (!att.duration && Number.isFinite(aEl.duration) && aEl.duration > 0) {
                    att.duration = Math.round(aEl.duration * 100) / 100;
                    Z.db.markChatDirty(chat.id);
                  }
                }, { once: true });
                queueMicrotask(() => {
                  try { Z.speech?.onTurnAudioMounted?.({ mediaId: att.mediaId, turnId: m.id, audioEl: aEl, att }); } catch (_) {}
                });
                return aEl;
              })(),
            ]
          : (isVideo
            ? [(() => {
                const vEl = h('video', {
                  className: 'zs-media-video',
                  src,
                  controls: true,
                  preload: 'metadata',
                  playsinline: true,
                });
                vEl.addEventListener('loadedmetadata', () => {
                  if (!att.duration && Number.isFinite(vEl.duration) && vEl.duration > 0) {
                    att.duration = Math.round(vEl.duration * 100) / 100;
                    Z.db.markChatDirty(chat.id);
                  }
                  if (att.startSec != null && Number(att.startSec) > 0) {
                    try { vEl.currentTime = Number(att.startSec); } catch (_) {}
                  }
                }, { once: true });
                return vEl;
              })()]
            : [(() => {
                const imgEl = h('img', {
                  className: 'zs-media-img',
                  src,
                  alt: att.name || (isPdf ? 'PDF Preview' : 'Image'),
                  decoding: 'async',
                  onClick: (e) => { e.stopPropagation(); Z.ui?.openImageLightbox?.(att); },
                });
                imgEl.addEventListener('load', () => { wrap._zsSyncResize?.(); }, { once: true });
                return imgEl;
              })()]);
        if (isPdf) {
          nodes.push(h('span', {
            className: 'zs-pdf-cover-pill',
            textContent: `PDF${att.pageCount ? ` · ${att.pageCount}p` : ''} · ${fmtSize(att.size)}`,
          }));
        }
        nodes.push(makeSrcCornerPill());
        bodySlot.replaceChildren(...nodes);
        queueMicrotask(() => { wrap._zsSyncResize?.(); });
      };

      const mountClearedPlaceholder = (labelText) => {
        bodySlot.replaceChildren(
          h('div', {
            className: 'zs-media-cleared',
            style: isPdf ? 'cursor:pointer;' : '',
            onClick: isPdf ? (e) => { e.stopPropagation(); Z.ui?.downloadAttachmentObj?.(att); } : undefined,
          },
            makeSvg(isPdf ? ICONS.pdf : (isVideo ? ICONS.video : (isAudio ? ICONS.audio : ICONS.image)), 22),
            h('span', { textContent: labelText || `Local file cleared · ${att.name}` }),
            h('span', { style: 'font-size:10.5px; opacity:0.75;', textContent: `${att.pageCount ? `${att.pageCount}p · ` : ''}${fmtSize(att.size)}` })
          ),
          makeSrcCornerPill()
        );
      };

      const scheduleSettledMedia = (node, fn) => {
        let done = false;
        let timer = 0;
        let entry = null;
        const tryRun = () => {
          if (done) return;
          if (!node.isConnected) {
            done = true;
            if (entry) settledMediaWaiters.delete(entry);
            return;
          }
          if (Z.perf?.isFastScrolling?.()) {
            timer = setTimeout(tryRun, 60);
            return;
          }
          done = true;
          if (entry) settledMediaWaiters.delete(entry);
          fn();
        };
        entry = () => {
          if (timer) { clearTimeout(timer); timer = 0; }
          tryRun();
        };
        if (!Z.perf?.isFastScrolling?.()) {
          if (node.isConnected) fn();
          else queueMicrotask(tryRun);
          return;
        }
        settledMediaWaiters.add(entry);
        timer = setTimeout(tryRun, 75);
      };

      if (isYt) {
        const ytId = att.youtubeId || Z.dom.parseYouTubeUrlInfo?.(att.url || '', true)?.videoId || '';
        const embedUrl = Z.dom.buildYouTubeEmbedUrl?.(ytId, att.startSec, att.endSec) || '';
        if (embedUrl && ytId) {
          const thumbUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
          const thumbImg = h('img', {
            className: 'zs-yt-thumb',
            src: thumbUrl,
            alt: att.name || `YouTube · ${ytId}`,
            loading: 'eager',
            decoding: 'async',
          });
          thumbImg.addEventListener('error', () => {
            if (thumbImg.dataset.fallbackDone === '1') return;
            thumbImg.dataset.fallbackDone = '1';
            thumbImg.src = `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`;
          }, { once: true });
          const playBadge = h('span', { className: 'zs-yt-play-btn', 'aria-hidden': 'true' },
            makeSvg(ICONS.play || 'M8 5v14l11-7z', 22)
          );
          const mountLiveIframe = () => {
            const sep = embedUrl.includes('?') ? '&' : '?';
            const autoSrc = `${embedUrl}${sep}autoplay=1`;
            const ytEl = h('iframe', {
              className: 'zs-media-yt-iframe',
              src: autoSrc,
              title: att.name || `YouTube · ${ytId}`,
              allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
              allowFullscreen: true,
            });
            bodySlot.replaceChildren(ytEl, makeSrcCornerPill());
          };
          const facadeBtn = h('button', {
            type: 'button',
            className: 'zs-yt-facade',
            title: `Play YouTube · ${att.name || ytId}`,
            'aria-label': `Play YouTube video ${att.name || ytId}`,
            onClick: (e) => {
              e.stopPropagation();
              mountLiveIframe();
            },
          }, thumbImg, playBadge);
          bodySlot.replaceChildren(facadeBtn, makeSrcCornerPill());
        } else {
          mountClearedPlaceholder(`Invalid YouTube URL · ${att.name || ''}`);
        }
      } else if (isText) {
        const keepLines = isTrimmedText && Z.tokens?.getOmittedLineBounds ? Z.tokens.getOmittedLineBounds(att.text).headKeep : 0;
        const sheet = h('div', {
          className: 'zs-txt-page-sheet',
          title: `Click to view / edit ${att.name || 'file'}`,
          onClick: (e) => {
            e.stopPropagation();
            Z.ui?.openTextAttachmentModal?.(att, {
              onSave: () => {
                Z.db.markChatDirty(chat.id);
                patchTurnCard(m.id);
              },
            });
          },
        }, Z.dom.buildTextPreviewBody(att.text, 24, 2200, true, 0, keepLines));
        txtSheetEl = sheet;
        bodySlot.replaceChildren(
          sheet,
          h('span', {
            className: 'zs-pdf-cover-pill is-txt-pill',
            textContent: `${Z.dom.getTextFilePillLabel(att)} · ${fmtSize(att.size)}`,
          }),
          makeSrcCornerPill()
        );
      } else if (isCleared) {
        mountClearedPlaceholder(`[Cleared] Local file cleared · ${att.name}`);
      } else if (isPdf) {
        if (att.coverUrl) {
          mountCoverOrImg(att.coverUrl);
        } else {
          bodySlot.appendChild(h('div', { className: 'zs-media-cleared', textContent: 'Loading preview...' }));
          scheduleSettledMedia(bodySlot, async () => {
            if (!bodySlot.isConnected) return;
            let hasLocal = true;
            if (!att.driveId && att.mediaId && Z.db?.getMediaRecord) {
              const rec = await Z.db.getMediaRecord(att.mediaId);
              hasLocal = Boolean(rec?.blob);
              if (rec?.coverUrl) att.coverUrl = rec.coverUrl;
              if (rec?.pageCount && !att.pageCount) att.pageCount = rec.pageCount;
            }
            const cov = att.coverUrl || (await Z.pdf?.ensurePdfCoverUrl?.(att)) || '';
            if (!bodySlot.isConnected) return;
            if (cov) {
              if (att.coverUrl !== cov) {
                att.coverUrl = cov;
                Z.db.markChatDirty(chat.id);
              }
              mountCoverOrImg(cov);
            } else if (!hasLocal && !att.driveId) {
              mountClearedPlaceholder(`[Cleared] Local file cleared · ${att.name}`);
            } else {
              mountClearedPlaceholder(`${att.driveId ? 'Drive PDF' : 'PDF Document'} · ${att.name}`);
            }
          });
        }
      } else {
        const useThumb = isImg && !isVideo && !isAudio;
        const cachedUrl = att.mediaId
          ? (useThumb ? (Z.db?.getCachedMediaThumbUrl?.(att.mediaId) || Z.db?.getCachedMediaUrl?.(att.mediaId)) : Z.db?.getCachedMediaUrl?.(att.mediaId))
          : (att.driveId ? (drivePreviewUrls.get(att.driveId) || '') : '');
        if (cachedUrl) {
          mountCoverOrImg(cachedUrl);
        } else if (att.mediaId) {
          bodySlot.appendChild(h('div', { className: 'zs-media-cleared', textContent: 'Loading...' }));
          scheduleSettledMedia(bodySlot, () => {
            if (!bodySlot.isConnected) return;
            const loadUrlPromise = useThumb
              ? (Z.db?.ensureMediaThumbUrl?.(att.mediaId) || Z.db?.ensureMediaUrl?.(att.mediaId))
              : Z.db?.ensureMediaUrl?.(att.mediaId);
            loadUrlPromise?.then((u) => {
              if (!bodySlot.isConnected) return;
              if (u) mountCoverOrImg(u);
              else if (att.driveId) {
                ensureDrivePreviewUrl(att.driveId).then((du) => {
                  if (!bodySlot.isConnected) return;
                  if (du) mountCoverOrImg(du);
                  else mountClearedPlaceholder();
                });
              } else {
                mountClearedPlaceholder();
              }
            });
          });
        } else if (att.driveId) {
          bodySlot.appendChild(h('div', { className: 'zs-media-cleared', textContent: 'Loading from Drive...' }));
          scheduleSettledMedia(bodySlot, () => {
            if (!bodySlot.isConnected) return;
            ensureDrivePreviewUrl(att.driveId).then((du) => {
              if (!bodySlot.isConnected) return;
              if (du) mountCoverOrImg(du);
              else mountClearedPlaceholder(`Drive preview unavailable · ${att.name}`);
            });
          });
        } else {
          mountClearedPlaceholder();
        }
      }
      card.appendChild(bodySlot);
      const baseFootName = att.name || (isPdf ? 'document.pdf' : (isYt ? `YouTube · ${att.youtubeId || 'video'}` : (isVideo ? 'video.mp4' : (isAudio ? 'audio.mp3' : (isText ? 'file.txt' : 'Image')))));
      const metaLbl = (isYt || isVideo) ? (Z.dom.formatMediaMetaLabel?.(att.startSec, att.endSec, att.fps) || '') : '';
      const durLbl = (isVideo || isAudio) && !metaLbl && att.duration ? (Z.dom.formatTimecodeSec?.(att.duration) || '') : '';
      const footSuffix = metaLbl ? ` · ${metaLbl}` : (durLbl ? ` · ${durLbl}` : ((isVideo || isAudio) && att.size ? ` · ${fmtSize(att.size)}` : ''));
      const fullFootName = `${baseFootName}${footSuffix}`;
      const footTxtEl = h('span', { className: 'zs-media-foot-txt', textContent: fullFootName });
      footTxtEl.dataset.zsFullName = fullFootName;
      card.appendChild(h('div', {
        className: 'zs-media-card-foot',
        title: fullFootName,
      }, footTxtEl));
      strip.appendChild(card);
    }
    requestAnimationFrame(() => Z.dom.refitAllMediaFootnames?.(strip));
    wrap.appendChild(strip);

    return wrap;
  }

  function buildTurnCard(m, _idx, chat, messages) {
    const isUser = m.role === 'user';
    const isEditing = Z.uiState.editingTurnId === m.id && Z.uiState.editingModalTurnId !== m.id;
    const isGenerating = Boolean(Z.rpc?.isChatGenerating?.(chat?.id));
    const getIdx = () => {
      const i = messages.indexOf(m);
      return i >= 0 ? i : 0;
    };
    const abPartner = m.abGroupId ? findPairPartnerInMessages(m, _idx, messages) : null;
    const isAbWinner = Boolean(abPartner && !m.hidden && abPartner.hidden);

    const card = h('div', {
      className: `zs-turn role-${m.role}${isEditing ? ' is-editing' : ''}${m.hidden ? ' is-hidden-ctx' : ''}${m.shielded ? ' is-shielded' : ''}${isAbWinner ? ' is-ab-winner' : ''}`,
      'data-msg-id': m.id,
    });

    const shieldBtn = h('button', {
      type: 'button',
      'data-act': 'shield',
      className: 'zs-act-btn' + (m.shielded ? ' shield-active' : ''),
      title: m.shielded ? 'Unprotect from "Hide above"' : 'Protect from "Hide above"',
      onClick: () => {
        m.shielded = !m.shielded;
        if (m.shielded) m.hidden = false;
        Z.db.markChatDirty(chat.id);
        syncTurnContextStates();
      },
    }, makeSvg(ICONS.shield, 16));

    const eyeBtn = h('button', {
      type: 'button',
      'data-act': 'eye',
      className: 'zs-act-btn' + (m.hidden ? ' active' : ''),
      title: m.hidden ? 'Include in model context' : 'Exclude from model context',
      onClick: () => {
        m.hidden = !m.hidden;
        Z.db.markChatDirty(chat.id);
        syncTurnContextStates();
      },
    }, makeSvg(m.hidden ? ICONS.eyeOff : ICONS.eye, 16));

    const curIdxInit = getIdx();
    const aboveSlice = messages.slice(0, curIdxInit + 1).filter(x => !x.shielded);
    const aboveAllHidden = aboveSlice.length > 0 && aboveSlice.every(x => x.hidden) && messages.some(x => x.hidden);
    const eyeUpBtn = h('button', {
      type: 'button',
      'data-act': 'eyeUp',
      className: 'zs-act-btn' + (aboveAllHidden ? ' active' : ''),
      title: aboveAllHidden ? 'Show all hidden turns' : 'Hide this and all above (click again to unhide all)',
      onClick: () => hideAboveFrom(getIdx()),
    }, makeSvg(ICONS.eyeUp, 16));

    const editBtn = h('button', {
      type: 'button',
      className: 'zs-act-btn' + (isEditing ? ' active' : ''),
      title: isEditing ? 'Save changes (Enter) · Esc to cancel' : 'Edit message',
      disabled: Boolean(m.isStreaming),
      onClick: () => {
        if (isEditing) {
          card._zsCommitEdit?.();
          return;
        }
        const prevEditId = Z.uiState.editingTurnId;
        if (prevEditId && prevEditId !== m.id) {
          Z.uiState.editingTurnId = null;
          patchTurnCard(prevEditId);
        }
        if (shouldAutoFullscreenEdit(m, card)) {
          openTurnEditorModal(m, chat, messages);
          return;
        }
        Z.uiState.editingTurnId = m.id;
        delete Z.uiState.editingModalTurnId;
        patchTurnCard(m.id);
      },
    }, makeSvg(isEditing ? ICONS.check : ICONS.edit, 16));

    const rerunBtn = h('button', {
      type: 'button',
      'data-act': 'rerun',
      className: 'zs-act-btn',
      title: 'Rerun from here',
      disabled: isGenerating,
      onClick: () => requestRerunTurn(getIdx(), messages),
    }, makeSvg(ICONS.rerun, 16));

    const abRerunBtn = h('button', {
      type: 'button',
      'data-act': 'rerunAb',
      className: 'zs-act-btn',
      title: 'Regenerate dual A|B split from here',
      disabled: isGenerating,
      onClick: () => requestRerunDualTurn(getIdx(), messages),
    }, makeSvg(ICONS.split, 15));

    const copyBtn = h('button', {
      type: 'button',
      className: 'zs-act-btn',
      title: 'Copy text',
      onClick: () => navigator.clipboard?.writeText(m.text || '').catch(() => {}),
    }, makeSvg(ICONS.copy, 15));

    const branchBtn = h('button', {
      type: 'button',
      className: 'zs-act-btn',
      title: 'Branch new chat from here',
      onClick: () => branchChatFrom(getIdx()),
    }, makeSvg(ICONS.branch, 15));

    const isBm = Boolean(chat?.id && Z.db?.isMsgBookmarked?.(chat.id, m.id));
    const bookmarkBtn = h('button', {
      type: 'button',
      'data-act': 'bookmark',
      className: 'zs-act-btn' + (isBm ? ' bm-active' : ''),
      title: isBm ? 'Bookmarked (click to toggle message bookmark)' : 'Bookmark this message',
      onClick: () => Z.ui?.toggleTurnBookmark?.(m, chat, getIdx()),
    }, makeSvg(isBm ? ICONS.bookmark : ICONS.bookmarkOutline, 15));

    const extraBtns = [];
    for (const provider of Z.getTurnActionProviders?.() || []) {
      try {
        const res = provider({ msg: m, idx: curIdxInit, chat, messages });
        if (Array.isArray(res)) extraBtns.push(...res.filter(Boolean));
        else if (res) extraBtns.push(res);
      } catch (err) {
        console.error('[AISZero:turnAction]', err);
      }
    }

    const delBtn = h('button', {
      type: 'button',
      'data-act': 'delete',
      className: 'zs-act-btn danger',
      title: 'Delete turn',
      disabled: Boolean(m.isStreaming),
      onClick: async () => {
        const ci = getIdx();
        if (isAboveLastModel(messages, ci)) {
          const ok = await Z.confirm({
            title: 'Delete message?',
            message: 'This message is above the last model response. Are you sure you want to delete it?',
            confirmLabel: 'Delete',
            danger: true,
          });
          if (!ok) return;
        }
        const pairHost = card.closest('.zs-turn-pair');
        const oldGrp = m.abGroupId || '';
        const liveIdx = getIdx();
        if (liveIdx >= 0) messages.splice(liveIdx, 1);
        const sib = oldGrp ? messages.find(x => x && x.abGroupId === oldGrp) : null;
        if (sib) {
          delete sib.abGroupId;
          delete sib.abSide;
          delete sib.isDualGen;
        }
        chat.messageCount = messages.length;
        Z.db.markChatDirty(chat.id);
        if (pairHost && sib) {
          Z.perf?.invalidateTurnHeight?.(chat.id, pairHost.dataset?.msgId || m.id);
          const sibIdx = messages.indexOf(sib);
          const singleCard = buildTurnCard(sib, sibIdx >= 0 ? sibIdx : 0, chat, messages);
          pairHost.replaceWith(singleCard);
        } else if (pairHost) {
          pairHost.remove();
        } else {
          card.remove();
        }
        if (!messages.length) Z.emit('chat:render');
        else {
          syncTurnContextStates();
          Z.ui?.renderChatsList?.();
        }
        Z.emit('rpc:status');
      },
    }, makeSvg(ICONS.trash, 15));

    card.appendChild(h('div', { className: 'zs-turn-actions-sticky' },
      h('div', { className: 'zs-turn-actions' },
        shieldBtn, eyeBtn, eyeUpBtn, editBtn, rerunBtn, abRerunBtn, copyBtn, bookmarkBtn, branchBtn, ...extraBtns, delBtn
      )
    ));

    const modelLabelText = (!isUser && (m.modelName || m.modelId))
      ? `(${m.modelName || String(m.modelId).replace(/^models\//, '')})`
      : '';

    const abPillEl = m.abGroupId
      ? h('span', { className: `zs-ab-pill${m.abSide === 'B' ? ' is-b' : ''}`, textContent: m.abSide || 'A' })
      : null;

    const abPickBtnEl = abPartner
      ? h('button', {
        type: 'button',
        className: 'zs-ab-pick-btn' + (isAbWinner ? ' is-chosen' : ''),
        disabled: Boolean(m.isStreaming || abPartner.isStreaming),
        title: isAbWinner
          ? 'Selected variant (included in model context)'
          : 'Choose this variant and hide the other from context',
        textContent: isAbWinner ? 'Chosen ✓' : 'Choose',
        onClick: () => chooseDualVariant(m.id),
      })
      : null;

    card.appendChild(h('div', { className: 'zs-author-row' },
      abPillEl,
      h('span', {
        className: 'zs-author-name',
        title: m.abGroupId ? 'Dual comparison variant' : 'Click to switch User / Model',
        textContent: isUser ? 'User' : 'Model',
        onClick: () => {
          if (m.abGroupId || m.isStreaming) return;
          m.role = isUser ? 'model' : 'user';
          Z.db.markChatDirty(chat.id);
          patchTurnCard(m.id);
          Z.minimap?.updateLayout?.(true);
          Z.tokens?.scheduleTokenRefresh?.(true);
        },
      }),
      modelLabelText ? h('span', { className: 'zs-turn-model-tag', textContent: modelLabelText }) : null,
      m.timestamp ? h('span', { className: 'zs-turn-time', title: fmtFullDateTime(m.timestamp), textContent: fmtTime(m.timestamp) }) : null,
      h('span', { className: 'zs-turn-tok-badge' }),
      abPickBtnEl,
      m.hidden ? h('span', { className: 'zs-ctx-badge', textContent: 'hidden from context' }) : null,
      m.shielded ? h('span', { className: 'zs-ctx-badge is-shield', textContent: 'protected' }) : null
    ));

    if (isEditing) {
      const origText = m.text || '';
      let draftText = origText;
      let edResizeCleanup = null;
      const cleanupInlineWatch = () => {
        if (edResizeCleanup) {
          edResizeCleanup();
          edResizeCleanup = null;
        }
      };
      const commitAndClose = async (val, andRerun = false) => {
        cleanupInlineWatch();
        const nextVal = String(val ?? draftText);
        if (nextVal !== origText) {
          m.text = nextVal;
          m.edited = true;
          chat.updatedAt = Date.now();
          Z.db.markChatDirty(chat.id);
        }
        Z.uiState.editingTurnId = null;
        patchTurnCard(m.id);
        Z.tokens?.scheduleTokenRefresh?.(true);
        Z.minimap?.scheduleUpdate?.();
        if (andRerun && m.role === 'user') await requestRerunTurn(getIdx(), messages);
      };
      const cancelEdit = () => {
        cleanupInlineWatch();
        Z.uiState.editingTurnId = null;
        patchTurnCard(m.id);
        Z.minimap?.scheduleUpdate?.();
      };
      card._zsCommitEdit = () => commitAndClose(hasPerf ? (ta.value ?? draftText) : ta.value, false);
      card._zsCancelEdit = cancelEdit;

      const maxEdH = () => {
        const scRect = Z.uiRefs?.scroller?.getBoundingClientRect?.();
        const compWrap = Z.uiRefs?.composerTa?.closest?.('.zs-composer-wrap');
        const compTop = compWrap ? compWrap.getBoundingClientRect().top : (scRect ? scRect.bottom : window.innerHeight - 130);
        const taTop = (ta.isConnected && ta.getBoundingClientRect().height > 0)
          ? ta.getBoundingClientRect().top
          : (card.isConnected ? (card.getBoundingClientRect().top + 46) : ((scRect ? scRect.top : 56) + 56));
        const scTop = scRect ? scRect.top : 56;
        const baseTop = Math.max(taTop, scTop + 12);
        return Math.max(56, Math.floor(compTop - baseTop - 42));
      };
      const hasPerf = Boolean(Z.perf?.attachTextarea);
      const ta = h('textarea', {
        className: 'zs-turn-editor',
        rows: 1,
        value: hasPerf ? '' : origText,
        spellcheck: false,
        onInput: (e) => {
          if (e.target.dataset?.zsVcActive === '1') return;
          draftText = e.target.value;
          const cap = maxEdH();
          e.target.style.maxHeight = `${cap}px`;
          autoResize(e.target, 52, cap);
        },
        onKeydown: (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            cancelEdit();
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            commitAndClose(ta.value, true);
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            commitAndClose(ta.value, false);
          }
        },
      });
      const edWrap = h('div', { className: 'zs-turn-editor-wrap' }, ta);
      const fullscreenBtn = h('button', {
        type: 'button',
        className: 'zs-small-btn',
        textContent: 'Fullscreen',
        title: 'Expand editor into fullscreen modal',
        onClick: () => {
          cleanupInlineWatch();
          const curDraft = hasPerf ? (ta.value ?? draftText) : ta.value;
          openTurnEditorModal(m, chat, messages, curDraft);
        },
      });
      const cancelInlineBtn = h('button', {
        type: 'button',
        className: 'zs-small-btn',
        textContent: 'Cancel (Esc)',
        onClick: cancelEdit,
      });
      const saveInlineBtn = h('button', {
        type: 'button',
        className: 'zs-small-btn zs-btn-primary',
        textContent: 'Save',
        onClick: () => commitAndClose(hasPerf ? (ta.value ?? draftText) : ta.value, false),
      });
      card.append(
        edWrap,
        h('div', { className: 'zs-edit-hint-row' },
          h('div', { className: 'zs-edit-hint', textContent: 'Enter — save · Shift+Enter — newline · Ctrl+Enter — save & rerun · Esc — cancel' }),
          h('div', { className: 'zs-edit-actions' }, fullscreenBtn, cancelInlineBtn, saveInlineBtn)
        )
      );
      if (hasPerf) {
        Z.perf.attachTextarea(ta, {
          minHeight: 52,
          getMaxHeight: maxEdH,
          isTurnEditor: true,
          initialValue: origText,
          onValueChange: (val) => {
            draftText = val;
          },
          onKeyAction: (e, val) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              cancelEdit();
              return true;
            }
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              commitAndClose(val, true);
              return true;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              commitAndClose(val, false);
              return true;
            }
            return false;
          },
        });
      }
      const syncInlineCap = () => {
        if (!ta.isConnected) { cleanupInlineWatch(); return; }
        const cap = maxEdH();
        ta.style.maxHeight = `${cap}px`;
        if (ta.dataset?.zsVcActive !== '1') autoResize(ta, 52, cap);
      };
      const scEl = Z.uiRefs?.scroller;
      const onBoundEvt = () => syncInlineCap();
      window.addEventListener('resize', onBoundEvt, { passive: true });
      scEl?.addEventListener('scroll', onBoundEvt, { passive: true });
      edResizeCleanup = () => {
        window.removeEventListener('resize', onBoundEvt);
        scEl?.removeEventListener('scroll', onBoundEvt);
      };
      requestAnimationFrame(() => {
        syncInlineCap();
        ta.focus({ preventScroll: true });
      });
    } else {
      if (!isUser && (m.thought || m.isStreaming)) {
        const isThExcl = Z.tokens?.isThoughtExcluded
          ? Z.tokens.isThoughtExcluded(m)
          : (typeof m.thoughtHidden === 'boolean' ? m.thoughtHidden : Boolean(Z.db?.store?.prefs?.hideThoughtsCtx && !m.shielded));
        const isExp = !isThExcl && Z.uiState.expandedThoughts.has(m.id);
        const thCard = h('div', {
          className: 'zs-thought-card' + (isExp ? ' expanded' : '') + (isThExcl ? ' is-ctx-excluded' : ''),
          style: m.thought ? '' : 'display:none',
        });
        const thEyeBtn = h('button', {
          type: 'button',
          className: 'zs-th-eye-btn' + (isThExcl ? ' is-excluded' : ''),
          'data-act': 'th-eye',
          title: isThExcl ? 'Include thoughts in AI context' : 'Exclude thoughts from AI context',
          onClick: (e) => {
            e.stopPropagation();
            const curExcl = Z.tokens?.isThoughtExcluded
              ? Z.tokens.isThoughtExcluded(m)
              : (typeof m.thoughtHidden === 'boolean' ? m.thoughtHidden : Boolean(Z.db?.store?.prefs?.hideThoughtsCtx && !m.shielded));
            m.thoughtHidden = !curExcl;
            if (m.thoughtHidden) Z.uiState.expandedThoughts.delete(m.id);
            Z.db.markChatDirty(chat.id);
            syncTurnContextStates();
          },
        }, makeSvg(isThExcl ? ICONS.eyeOff : ICONS.eye, 14));
        const thHead = h('div', {
          className: 'zs-thought-head',
          title: 'Click to expand / collapse thoughts',
          onClick: () => {
            const next = !thCard.classList.contains('expanded');
            thCard.classList.toggle('expanded', next);
            if (next) Z.uiState.expandedThoughts.add(m.id);
            else Z.uiState.expandedThoughts.delete(m.id);
            if (next && thBody) {
              const normTh = normalizeThoughtText(m.thought);
              if (thBody.dataset.zsRenderedTh !== normTh) {
                renderTurnMarkdown(thBody, normTh, `${m.id}:th`, { msg: m, isBody: false, isThought: true });
                thBody.dataset.zsRenderedTh = normTh;
              }
            }
            if (!next && Z.uiRefs?.scroller) {
              const scRect = Z.uiRefs.scroller.getBoundingClientRect();
              const cardTop = card.getBoundingClientRect().top;
              if (cardTop < scRect.top) card.scrollIntoView({ block: 'start' });
            }
            Z.minimap?.scheduleUpdate?.();
            schedulePinnedSubheads();
          },
        },
          h('span', { className: 'zs-thought-spark' + (m.isStreaming && !m.text ? ' spinning' : '') }, makeSvg(ICONS.spark, 15)),
          h('span', { textContent: 'Thoughts' }),
          h('span', { className: 'zs-th-tok-badge' }),
          thEyeBtn
        );
        const thBody = h('div', { className: 'zs-thought-body zs-md' });
        const initNormTh = normalizeThoughtText(m.thought);
        renderTurnMarkdown(thBody, initNormTh, `${m.id}:th`, { msg: m, isBody: false, isThought: true, isStreaming: Boolean(m.isStreaming) });
        thBody.dataset.zsRenderedTh = initNormTh;
        thCard.append(thHead, thBody);
        card.appendChild(thCard);
      }

      if (!isUser && m.isStreaming && !m.text) {
        card.appendChild(h('span', { className: 'zs-thinking-shimmer', textContent: getStreamingShimmerText(m) }));
      }

      const attWrap = buildTurnAttachmentsBlock(m, chat);
      if (attWrap) {
        attWrap.dataset.zsAttSig = JSON.stringify((m.attachments || []).map(a => [a.id, a.mediaId, a.driveId, a.hidden, Boolean(a.trimmed), a.name, a.youtubeId || '', a.startSec ?? '', a.endSec ?? '', a.fps ?? '']));
        card.appendChild(attWrap);
      }

      const mdHost = h('div', { className: 'zs-md zs-turn-body' + (isUser ? ' is-user' : '') });
      const { displayText, citeMap } = (!isUser && !isEditing)
        ? applyInlineGroundingToText(m.text || '', m.groundingData)
        : { displayText: m.text || '', citeMap: null };
      renderTurnMarkdown(mdHost, displayText, `${m.id}:body`, { msg: m, isBody: true, isThought: false, isStreaming: Boolean(m.isStreaming), citeMap });
      if (mdHost._zsMdCtrl) card._zsMdCtrl = mdHost._zsMdCtrl;
      card.appendChild(mdHost);

      if (!isUser) {
        const gndFooter = buildGroundingFooter(m);
        if (gndFooter) {
          gndFooter.dataset.zsGndSig = JSON.stringify([m.groundingData?.chunks, m.groundingData?.urls, m.groundingData?.searchSuggestions, m.groundingData?.queries]);
          card.appendChild(gndFooter);
        }
      }

      if (!isUser && m.promptFeedback && !m.promptFeedback.dismissed) {
        const noticeEl = buildBlockNoticeCard(m, chat);
        if (noticeEl) card.appendChild(noticeEl);
      } else if (!isUser && m.errorMessage && !m.isStreaming) {
        card.appendChild(h('div', { className: 'zs-block-notice' },
          h('span', { className: 'zs-block-notice-icon', textContent: '⚠️' }),
          h('div', { className: 'zs-block-notice-body' },
            h('div', { className: 'zs-block-notice-title', textContent: 'Generation interrupted' }),
            h('div', { className: 'zs-block-notice-sub', textContent: String(m.errorMessage) })
          )
        ));
      }
    }

    const footerBits = [];
    if (!isUser && m.durationMs) footerBits.push(`${(m.durationMs / 1000).toFixed(2)}s`);
    if (isEditing) footerBits.push('Editing');
    else if (m.edited) footerBits.push('Edited');
    if (footerBits.length) {
      card.appendChild(h('div', { className: 'zs-turn-footer', textContent: footerBits.join(' · ') }));
    }

    if (!isEditing && !m.isStreaming) Z.ui?.reapplyActiveFindOnNode?.(card);
    return card;
  }

  function syncLiveStreamingTurn(payload) {
    const uiRefs = Z.uiRefs;
    const msg = payload?.msg || payload;
    const chatId = payload?.chatId || null;
    if (!uiRefs || !msg) return;
    if (chatId && chatId !== Z.db?.store?.prefs?.activeChatId) return;
    const turnEl = uiRefs.chatCol.querySelector(`.zs-turn[data-msg-id="${msg.id}"]`);
    if (!turnEl) return;

    const sc = uiRefs.scroller;
    const nearBottom = sc ? (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 140) : true;

    const thCard = turnEl.querySelector('.zs-thought-card');
    if (thCard) {
      const thExclLive = Z.tokens?.isThoughtExcluded
        ? Z.tokens.isThoughtExcluded(msg)
        : (typeof msg.thoughtHidden === 'boolean' ? msg.thoughtHidden : Boolean(Z.db?.store?.prefs?.hideThoughtsCtx && !msg.shielded));
      thCard.style.display = msg.thought ? '' : 'none';
      thCard.classList.toggle('is-ctx-excluded', thExclLive);
      const thEyeBtn = thCard.querySelector('.zs-th-eye-btn');
      if (thEyeBtn) {
        thEyeBtn.classList.toggle('is-excluded', thExclLive);
        thEyeBtn.title = thExclLive ? 'Include thoughts in AI context' : 'Exclude thoughts from AI context';
        const p = thEyeBtn.querySelector('path');
        if (p) p.setAttribute('d', thExclLive ? ICONS.eyeOff : ICONS.eye);
      }
      const thBody = thCard.querySelector('.zs-thought-body');
      const thSpark = thCard.querySelector('.zs-thought-spark');
      const nowT = performance.now();
      if (thBody && thCard.classList.contains('expanded') && (nowT - lastThoughtRenderTs > 60 || (msg.thought || '').length < 400)) {
        const normTh = normalizeThoughtText(msg.thought);
        if (thBody.dataset.zsRenderedTh !== normTh) {
          renderTurnMarkdown(thBody, normTh, `${msg.id}:th`, { msg, isBody: false, isThought: true });
          thBody.dataset.zsRenderedTh = normTh;
        }
        lastThoughtRenderTs = nowT;
      }
      if (thSpark) thSpark.classList.toggle('spinning', Boolean(msg.isStreaming && !msg.text));
    }

    const shimmer = turnEl.querySelector('.zs-thinking-shimmer');
    if (shimmer) {
      if (msg.text) shimmer.style.display = 'none';
      else {
        shimmer.style.display = '';
        shimmer.textContent = getStreamingShimmerText(msg);
      }
    }

    const mdHost = turnEl.querySelector('.zs-turn-body') || turnEl.querySelector(':scope > .zs-md');
    if (Array.isArray(msg.attachments) && msg.attachments.length && mdHost) {
      const attSig = JSON.stringify(msg.attachments.map(a => [a.id, a.mediaId, a.driveId, a.hidden, Boolean(a.trimmed), a.name]));
      const oldAtt = turnEl.querySelector('.zs-att-turn-wrap');
      if (!oldAtt || oldAtt.dataset.zsAttSig !== attSig) {
        const chatObj = Z.db?.getActiveChat?.() || { id: chatId };
        const freshAtt = buildTurnAttachmentsBlock(msg, chatObj);
        if (freshAtt) {
          freshAtt.dataset.zsAttSig = attSig;
          if (oldAtt) oldAtt.replaceWith(freshAtt);
          else mdHost.insertAdjacentElement('beforebegin', freshAtt);
        }
      }
    }
    if (mdHost) {
      const now = performance.now();
      if (now - lastLiveRenderTs > 45 || (msg.text || '').length < 400) {
        const { displayText, citeMap } = applyInlineGroundingToText(msg.text || '', msg.groundingData);
        renderTurnMarkdown(mdHost, displayText, `${msg.id}:body`, { msg, isBody: true, isThought: false, isStreaming: Boolean(msg.isStreaming), citeMap });
        lastLiveRenderTs = now;
      }
    }

    if (msg.groundingData && mdHost) {
      const gndSig = JSON.stringify([msg.groundingData.chunks, msg.groundingData.urls, msg.groundingData.searchSuggestions, msg.groundingData.queries]);
      const oldGnd = turnEl.querySelector('.zs-gnd-wrap');
      if (!oldGnd || oldGnd.dataset.zsGndSig !== gndSig) {
        const freshGnd = buildGroundingFooter(msg);
        if (freshGnd) {
          freshGnd.dataset.zsGndSig = gndSig;
          if (oldGnd) oldGnd.replaceWith(freshGnd);
          else mdHost.insertAdjacentElement('afterend', freshGnd);
        } else if (oldGnd) {
          oldGnd.remove();
        }
      }
    }

    if (sc && nearBottom) sc.scrollTop = sc.scrollHeight;
    Z.minimap?.scheduleUpdate?.();
    schedulePinnedSubheads();
  }

  const settledMediaWaiters = new Set();
  function flushSettledMedia() {
    if (!settledMediaWaiters.size) return;
    const list = Array.from(settledMediaWaiters);
    settledMediaWaiters.clear();
    for (let i = 0; i < list.length; i++) {
      try { list[i](); } catch (_) {}
    }
  }

  function syncTurnBookmarkStates() {
    const chatId = Z.db?.getActiveChat?.()?.id;
    const chatCol = Z.uiRefs?.chatCol;
    if (!chatCol) return;
    for (const btn of chatCol.querySelectorAll('.zs-act-btn[data-act="bookmark"]')) {
      const card = btn.closest('.zs-turn[data-msg-id]');
      const msgId = card?.dataset?.msgId;
      const active = Boolean(chatId && msgId && Z.db?.isMsgBookmarked?.(chatId, msgId));
      btn.classList.toggle('bm-active', active);
      btn.title = active ? 'Bookmarked (click to toggle message bookmark)' : 'Bookmark this message';
      const p = btn.querySelector('path');
      if (p) p.setAttribute('d', active ? ICONS.bookmark : ICONS.bookmarkOutline);
    }
  }

  Z.on('bookmarks:changed', syncTurnBookmarkStates);
  Z.on('turn:stream', syncLiveStreamingTurn);
  Z.on('chat:rendered', () => { schedulePinnedSubheads(); syncTurnGeneratingStates(); });
  Z.on('rpc:generating', syncTurnGeneratingStates);
  Z.turns = {
    buildTurnCard,
    buildTurnPair,
    buildPlaceholderTurnCard,
    buildPlaceholderTurnPair,
    hydrateTurnEl,
    patchTurnCard,
    patchTurnAttachments,
    appendTurnCard,
    appendTurnPair,
    chooseDualVariant,
    syncTurnContextStates,
    syncTurnGeneratingStates,
    syncLiveStreamingTurn,
    branchChatFrom,
    hideAboveFrom,
    syncPinnedSubheads,
    schedulePinnedSubheads,
    flushSettledMedia,
  };
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 06_turn_cards.js <<<<<<<<<<<<<<<<<<<<


