// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 07_workspace_ui.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 07: РАБОЧЕЕ ПРОСТРАНСТВО (панели, настройки, промпты, студия тем) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('07_workspace_ui', { name: 'Workspace UI & Theme Studio' })) return;

  const { h, makeSvg, ICONS, autoResize, uid, fmtTime } = Z.dom;
  let uiRefs = null;
  let previewHideTimer = null;
  let hoveredChatId = null;
  let renamingChatId = null;
  let renamingFolderKey = null;
  let confirmingDeleteChatId = null;
  let confirmingDeletePromptId = null;
  let confirmingDeleteSnippetId = null;
  let confirmingDeleteFolderKey = null;
  let draggingTreeItem = null;
  let activeMoveMenuEl = null;
  let moveMenuTriggerEl = null;
  let loadedDraftChatId = null;
  let navKeyBound = false;
  let bgPasteBound = false;
  let navHighlightTimer = 0;

  function isBgImageFile(file) {
    if (!file) return false;
    if (String(file.type || '').startsWith('image/')) return true;
    return /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(String(file.name || ''));
  }

  async function importBgImages(fileList) {
    const files = Array.from(fileList || []).filter(isBgImageFile);
    if (!files.length || !Z.db?.saveChatBg) return 0;
    let lastRec = null;
    for (let i = 0; i < files.length; i++) {
      const saved = await Z.db.saveChatBg(files[i]);
      if (saved) lastRec = saved;
    }
    if (lastRec && Z.db?.store?.prefs) {
      await Z.db.setChatBgForChat?.(lastRec.id);
      renderStudioPopover();
    }
    return files.length;
  }

  function normalizeHexColor(raw) {
    let s = String(raw || '').trim().toLowerCase();
    if (!s) return null;
    if (!s.startsWith('#')) s = '#' + s;
    if (/^#[0-9a-f]{3}$/.test(s)) {
      return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    return null;
  }

  function appendMarkedSnippet(container, fullText, start, len, radius = 90) {
    const raw = String(fullText || '');
    if (!raw) return;
    if (start < 0 || len <= 0) {
      const compact = raw.replace(/\s+/g, ' ').trim();
      container.textContent = compact.slice(0, 220) + (compact.length > 220 ? '...' : '');
      return;
    }
    const leftEdge = Math.max(0, start - radius);
    const rightEdge = Math.min(raw.length, start + len + radius * 2);
    const slice = raw.slice(leftEdge, rightEdge);
    const relStart = start - leftEdge;
    const prefix = leftEdge > 0 ? '...' : '';
    const suffix = rightEdge < raw.length ? '...' : '';
    const before = (prefix + slice.slice(0, relStart)).replace(/\s+/g, ' ');
    const hit = slice.slice(relStart, relStart + len);
    const after = (slice.slice(relStart + len) + suffix).replace(/\s+/g, ' ');
    container.replaceChildren(
      document.createTextNode(before),
      h('mark', { textContent: hit }),
      document.createTextNode(after)
    );
  }

  function appendMarkedRegex(container, fullText, query, exact = false, caseSensitive = false) {
    const raw = String(fullText || '');
    const rx = Z.db?.buildSearchRegex?.(query, exact, caseSensitive) || null;
    if (!raw || !rx) {
      container.textContent = raw;
      return;
    }
    const occs = Z.db?.collectRegexHitsInText?.(raw, rx) || [];
    if (!occs.length) {
      container.textContent = raw;
      return;
    }
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (let i = 0; i < occs.length; i++) {
      const { start, len } = occs[i];
      if (start < pos) continue;
      if (start > pos) frag.appendChild(document.createTextNode(raw.slice(pos, start)));
      frag.appendChild(h('mark', { textContent: raw.slice(start, start + len) }));
      pos = start + len;
    }
    if (pos < raw.length) frag.appendChild(document.createTextNode(raw.slice(pos)));
    container.replaceChildren(frag);
  }

  function appendMarkedMultiline(container, fullText, query) {
    const raw = String(fullText || '').replace(/\r\n/g, '\n').trim();
    const q = String(query || '').trim();
    if (!raw) {
      container.textContent = '(empty)';
      return;
    }
    if (!q) {
      container.textContent = raw.length > 2800 ? raw.slice(0, 2800) + '...' : raw;
      return;
    }
    const exact = Z.db?.store?.prefs?.chatSearchExact !== false;
    const caseSensitive = Boolean(Z.db?.store?.prefs?.chatSearchCase);
    const rx = Z.db?.buildSearchRegex?.(q, exact, caseSensitive) || null;
    const allOccs = rx ? (Z.db?.collectRegexHitsInText?.(raw, rx) || []) : [];
    const first = allOccs.length ? allOccs[0].start : -1;
    if (first === -1) {
      container.textContent = raw.length > 2800 ? raw.slice(0, 2800) + '...' : raw;
      return;
    }
    // Если совпадение глубоко в тексте (> 220 символов), смещаем начало, чтобы строка с совпадением точно попала в 3 видимые строки
    let startOffset = 0;
    if (first > 180) {
      const prevNl = raw.lastIndexOf('\n', first - 1);
      startOffset = prevNl >= 0 && first - prevNl < 140 ? prevNl + 1 : Math.max(0, first - 60);
    }
    const endOffset = Math.min(raw.length, startOffset + 2400);
    const windowStr = raw.slice(startOffset, endOffset);
    const winOccs = rx ? (Z.db?.collectRegexHitsInText?.(windowStr, rx) || []) : [];
    const frag = document.createDocumentFragment();
    if (startOffset > 0) frag.appendChild(document.createTextNode('...'));
    let pos = 0;
    for (let i = 0; i < winOccs.length; i++) {
      const { start, len } = winOccs[i];
      if (start < pos) continue;
      if (start > pos) frag.appendChild(document.createTextNode(windowStr.slice(pos, start)));
      frag.appendChild(h('mark', { textContent: windowStr.slice(start, start + len) }));
      pos = start + len;
    }
    if (pos < windowStr.length) frag.appendChild(document.createTextNode(windowStr.slice(pos)));
    container.replaceChildren(frag);
  }

  function unwrapMarksByClass(root, cls) {
    if (!root) return;
    const marks = root.querySelectorAll(`mark.${cls}`);
    if (!marks.length) return;
    const touchedParents = new Set();
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i];
      const p = m.parentNode;
      if (!p) continue;
      touchedParents.add(p);
      p.replaceChild(document.createTextNode(m.textContent || ''), m);
    }
    for (const p of touchedParents) {
      try { p.normalize(); } catch (_) {}
    }
  }

  function collectBodyTextMap(bodyEl) {
    if (!bodyEl) return { text: '', segs: [] };
    const walker = document.createTreeWalker(bodyEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('math, .zs-win-spacer, button, script, style, .zs-code-head, .zs-code-actions, .zs-cb-tok-badge, .zs-block-notice-close, .zs-gnd-wrap')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const parts = [];
    const segs = [];
    let offset = 0;
    let cur;
    while ((cur = walker.nextNode())) {
      const s = cur.nodeValue;
      const len = s.length;
      if (!len) continue;
      parts.push(s);
      segs.push({ node: cur, start: offset, end: offset + len });
      offset += len;
    }
    return { text: parts.join(''), segs };
  }

  function highlightRangesInBody(bodyEl, ranges, markCls, activeRangeIdx = -1) {
    if (!bodyEl || !Array.isArray(ranges) || !ranges.length) return [];
    const { segs } = collectBodyTextMap(bodyEl);
    if (!segs.length) return [];
    const createdByRange = new Array(ranges.length);

    // Режем узлы строго с конца в начало: правый splitText не сдвигает координаты левых диапазонов
    for (let r = ranges.length - 1; r >= 0; r--) {
      const rg = ranges[r];
      if (!rg || rg.len <= 0) continue;
      const rStart = rg.start;
      const rEnd = rg.start + rg.len;
      const marksForRange = [];

      // Бинарный поиск последнего сегмента с seg.start < rEnd
      let lo = 0, hi = segs.length - 1, si = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (segs[mid].start < rEnd) { si = mid; lo = mid + 1; }
        else hi = mid - 1;
      }
      for (; si >= 0 && segs[si].end > rStart; si--) {
        const seg = segs[si];
        const tNode = seg.node;
        if (!tNode || !tNode.parentNode) continue;
        const localStart = Math.max(0, rStart - seg.start);
        const localEnd = Math.min(tNode.nodeValue.length, rEnd - seg.start);
        if (localEnd <= localStart) continue;
        if (localEnd < tNode.nodeValue.length) tNode.splitText(localEnd);
        const midNode = localStart > 0 ? tNode.splitText(localStart) : tNode;
        const mark = document.createElement('mark');
        mark.className = markCls + (r === activeRangeIdx ? ' is-current' : '');
        midNode.parentNode.replaceChild(mark, midNode);
        mark.appendChild(midNode);
        marksForRange.push(mark);
      }
      if (marksForRange.length) {
        marksForRange.reverse();
        createdByRange[r] = marksForRange;
      }
    }
    return createdByRange;
  }

  let bmClearTimer = 0;
  function clearBookmarkMarks() {
    if (bmClearTimer) {
      clearTimeout(bmClearTimer);
      bmClearTimer = 0;
    }
    if (uiRefs?.chatCol) unwrapMarksByClass(uiRefs.chatCol, 'zs-bm-mark');
  }

  function captureSelectionBookmarkMeta() {
    const sel = window.getSelection?.();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const rawQuote = String(sel.toString() || '').trim();
    if (!rawQuote) return null;
    const range = sel.getRangeAt(0);
    const common = range.commonAncestorContainer;
    const el = common?.nodeType === 1 ? common : common?.parentElement;
    const bodyEl = el?.closest?.('.zs-turn-body, .zs-thought-body');
    const chatCol = uiRefs?.chatCol;
    if (!bodyEl || (chatCol && !chatCol.contains(bodyEl))) return null;
    const turnEl = bodyEl.closest('.zs-turn[data-msg-id]');
    const msgId = turnEl?.dataset?.msgId || null;
    if (!msgId) return null;
    const inThought = bodyEl.classList.contains('zs-thought-body');

    let occurrenceIdx = 0;
    try {
      const preRange = range.cloneRange();
      preRange.selectNodeContents(bodyEl);
      preRange.setEnd(range.startContainer, range.startOffset);
      const beforeTxt = preRange.toString();
      const shortNeedle = rawQuote.slice(0, 120);
      if (shortNeedle) {
        let p = beforeTxt.indexOf(shortNeedle);
        while (p !== -1) {
          occurrenceIdx++;
          p = beforeTxt.indexOf(shortNeedle, p + Math.max(1, shortNeedle.length));
        }
      }
    } catch (_) {}

    const chat = Z.db?.getActiveChat?.();
    const msgs = Z.db?.getActiveMessages?.() || [];
    const m = msgs.find(x => x && x.id === msgId) || null;
    return {
      chatId: chat?.id || null,
      chatTitle: chat?.title || 'Untitled',
      msgId,
      turnRole: m?.role || (turnEl.classList.contains('role-user') ? 'user' : 'model'),
      abSide: m?.abSide || '',
      inThought,
      quote: rawQuote,
      occurrenceIdx,
    };
  }

  function findQuoteRangeInText(fullText, quote, occurrenceIdx = 0) {
    if (!fullText || !quote) return null;
    let found = -1;
    let pos = -1;
    let seen = 0;
    while ((pos = fullText.indexOf(quote, pos + 1)) !== -1) {
      if (seen === occurrenceIdx) { found = pos; break; }
      if (found === -1) found = pos;
      seen++;
    }
    if (found >= 0) return { start: found, len: quote.length };

    // Fallback: если выделение пересекало разрывы строк/лишние пробелы
    const trimmedShort = quote.slice(0, Math.min(80, quote.length)).trim();
    if (trimmedShort.length >= 4) {
      const p2 = fullText.indexOf(trimmedShort);
      if (p2 >= 0) return { start: p2, len: trimmedShort.length };
      const wsEsc = trimmedShort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      try {
        const m = new RegExp(wsEsc, 'u').exec(fullText);
        if (m) return { start: m.index, len: m[0].length };
      } catch (_) {}
    }
    return null;
  }

  function ensureCodeCardExpanded(codeCard, msgId = null) {
    if (!codeCard || !codeCard.classList?.contains('collapsed')) return false;
    codeCard.classList.remove('collapsed');
    const stateKey = codeCard.dataset?.stateKey;
    if (stateKey) {
      Z.uiState?.collapsedCodeBlocks?.delete?.(stateKey);
      Z.uiState?.expandedCodeBlocks?.add?.(stateKey);
    }
    const wasPendingHl = Boolean(codeCard._zsPendingHl);
    Z.perf?.unobserveCodeCard?.(codeCard);
    if (wasPendingHl && codeCard._zsCodeEl) {
      const raw = codeCard._zsRawCode || '';
      const isComp = Boolean(codeCard._zsIsCompressed);
      if (Z.md?.renderCodeCardBody) {
        Z.md.renderCodeCardBody(codeCard, raw, isComp);
      } else {
        codeCard._zsCodeEl.textContent = raw;
      }
    }
    if (codeCard._zsCodeCtrl) {
      codeCard._zsCodeCtrl.syncWidth?.(false);
    }
    const mdBody = codeCard.closest?.('.zs-turn-body');
    mdBody?._zsMdCtrl?.syncWidth?.(true);
    const chatId = Z.db?.getActiveChat?.()?.id;
    const tid = msgId || codeCard.closest?.('.zs-turn[data-msg-id]')?.dataset?.msgId;
    if (chatId && tid) Z.perf?.invalidateTurnHeight?.(chatId, tid);
    Z.perf?.syncBidirectionalTurnWindow?.();
    Z.minimap?.scheduleUpdate?.();
    Z.turns?.syncPinnedSubheads?.();
    return true;
  }

  function revealTargetMarksInCard(cardEl, markSelector, rxOrQuote, occurrenceIdx = 0) {
    if (!cardEl) return null;
    let marks = Array.from(cardEl.querySelectorAll(markSelector));
    let target = marks[0] || null;
    if (target) {
      const colCode = target.closest('.zs-code-card.collapsed');
      if (colCode) {
        ensureCodeCardExpanded(colCode, cardEl.dataset?.msgId);
        // Если блок был отложенно подсвечен или windowed — обновляем слайс/метки
        reapplyActiveFindOnNode(cardEl);
        marks = Array.from(cardEl.querySelectorAll(markSelector));
        target = marks[0] || target;
      }
      return target;
    }

    // Если код-блок был большой (_zsPendingHl) или windowed: проверяем свёрнутые код-блоки по raw-коду
    const collapsedCards = Array.from(cardEl.querySelectorAll('.zs-code-card.collapsed'));
    let expandedAny = false;
    for (const cc of collapsedCards) {
      const raw = cc._zsRawCode || cc.querySelector('.zs-code-pre')?.textContent || '';
      if (!raw) continue;
      let hitHere = false;
      if (rxOrQuote instanceof RegExp) {
        hitHere = (Z.db?.collectRegexHitsInText?.(raw, rxOrQuote)?.length || 0) > 0;
      } else if (typeof rxOrQuote === 'string' && rxOrQuote) {
        hitHere = Boolean(findQuoteRangeInText(raw, rxOrQuote, 0));
      }
      if (hitHere) {
        ensureCodeCardExpanded(cc, cardEl.dataset?.msgId);
        expandedAny = true;
        if (cc._zsCodeCtrl && uiRefs?.scroller) {
          const sc = uiRefs.scroller;
          let offPos = -1;
          if (rxOrQuote instanceof RegExp) {
            const occs = Z.db?.collectRegexHitsInText?.(raw, rxOrQuote) || [];
            if (occs[occurrenceIdx]) offPos = occs[occurrenceIdx].start;
            else if (occs[0]) offPos = occs[0].start;
          } else if (typeof rxOrQuote === 'string') {
            offPos = raw.indexOf(rxOrQuote.slice(0, 60));
          }
          if (offPos >= 0 && raw.length > 0 && cc.offsetHeight > 0) {
            const frac = offPos / raw.length;
            sc.scrollTop = Math.max(0, cc.offsetTop + Math.round(cc.offsetHeight * frac) - ((sc.clientHeight || 600) * 0.4));
            Z.perf?.syncVisibleMdQuick?.();
          }
        }
      }
    }
    if (expandedAny) {
      reapplyActiveFindOnNode(cardEl);
      target = cardEl.querySelector(markSelector);
    }
    return target;
  }

  async function jumpToBookmark(bm) {
    if (!bm || !bm.chatId || !bm.msgId) return false;
    const chat = Z.db.store.chats.find(c => c.id === bm.chatId);
    if (!chat) {
      Z.io?.showToast?.('Chat for this bookmark was deleted');
      return false;
    }
    clearBookmarkMarks();
    if (Z.db.store.prefs.activeChatId !== bm.chatId) {
      const ok = await Z.db.selectChat(bm.chatId);
      if (!ok) return false;
      await Promise.resolve();
    }
    const jumped = jumpToTurnById(bm.msgId, Boolean(bm.inThought));
    if (!jumped) {
      Z.io?.showToast?.('Bookmarked message not found in chat');
      return false;
    }
    const col = uiRefs?.chatCol;
    const sc = uiRefs?.scroller;
    const card = col?.querySelector(`.zs-turn[data-msg-id="${bm.msgId}"]`);
    if (!card || !bm.quote) return true;

    const getTargetBody = () => card.querySelector(bm.inThought ? '.zs-thought-body' : '.zs-turn-body');
    let bodyEl = getTargetBody();
    if (!bodyEl) return true;

    if (!bm.inThought) {
      for (const cc of Array.from(bodyEl.querySelectorAll('.zs-code-card.collapsed'))) {
        if (!cc._zsPendingHl) continue;
        const raw = cc._zsRawCode || '';
        if (raw && findQuoteRangeInText(raw, bm.quote, 0)) {
          ensureCodeCardExpanded(cc, bm.msgId);
        }
      }
    }

    let { text } = collectBodyTextMap(bodyEl);
    let rg = findQuoteRangeInText(text, bm.quote, bm.occurrenceIdx || 0);
    if (!rg && card._zsMdCtrl && !bm.inThought && sc) {
      const msgs = Z.db.getActiveMessages() || [];
      const rec = msgs.find(x => x && x.id === bm.msgId);
      const fullTxt = String(rec?.text || '');
      const rawIdx = fullTxt.indexOf(bm.quote.slice(0, 60));
      if (rawIdx >= 0 && fullTxt.length > 0) {
        const frac = rawIdx / fullTxt.length;
        sc.scrollTop = Math.max(0, card.offsetTop + Math.round(card.offsetHeight * frac) - (sc.clientHeight * 0.4));
        Z.perf?.syncVisibleMdQuick?.();
        bodyEl = getTargetBody();
        if (bodyEl) {
          text = collectBodyTextMap(bodyEl).text;
          rg = findQuoteRangeInText(text, bm.quote, 0);
        }
      }
    }
    if (rg && bodyEl) {
      const created = highlightRangesInBody(bodyEl, [rg], 'zs-bm-mark', -1);
      const firstMark = created?.[0]?.[0];
      if (firstMark?.isConnected) {
        const colCode = firstMark.closest('.zs-code-card.collapsed');
        if (colCode) ensureCodeCardExpanded(colCode, bm.msgId);
        try { firstMark.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { firstMark.scrollIntoView({ block: 'center' }); }
      }
      bmClearTimer = setTimeout(clearBookmarkMarks, 4500);
    }
    return true;
  }

  function toggleTurnBookmark(m, chat, _idx) {
    if (!m || !chat) return;
    const list = Z.db?.getBookmarks?.() || [];
    const existingWhole = list.find(b => b.chatId === chat.id && b.msgId === m.id && !b.quote);
    if (existingWhole) {
      Z.db.removeBookmark(existingWhole.id);
      Z.io?.showToast?.('Bookmark removed');
      return;
    }
    const raw = String(m.text || m.thought || '').replace(/\s+/g, ' ').trim();
    Z.db.addBookmark({
      chatId: chat.id,
      chatTitle: chat.title || 'Untitled',
      msgId: m.id,
      turnRole: m.role || 'user',
      abSide: m.abSide || '',
      inThought: Boolean(!m.text && m.thought),
      quote: '',
      snippet: raw ? raw.slice(0, 200) : '(empty message)',
      occurrenceIdx: 0,
    });
    Z.io?.showToast?.('Message bookmarked');
  }

  function reapplyActiveFindOnNode(node) {
    const af = Z.uiState?.activeFind;
    const chatId = Z.db?.getActiveChat?.()?.id;
    if (!af?.query || !chatId || af.chatId !== chatId || !node) return;
    const rx = Z.db?.buildSearchRegex?.(af.query, af.exact, af.caseSensitive);
    if (!rx) return;
    const curHit = (af.flatHits && af.flatHits[af.currentIdx]) || null;
    const turns = [];
    if (node.classList?.contains('zs-turn') && node.dataset?.msgId) turns.push(node);
    if (node.querySelectorAll) {
      for (const t of node.querySelectorAll('.zs-turn[data-msg-id]')) turns.push(t);
    }
    for (let i = 0; i < turns.length; i++) {
      const turnEl = turns[i];
      if (turnEl.dataset?.zsPlaceholder === '1') continue;
      const msgId = turnEl.dataset.msgId;
      for (const isTh of [false, true]) {
        const bodyEl = turnEl.querySelector(isTh ? '.zs-thought-body' : '.zs-turn-body');
        if (!bodyEl) continue;
        unwrapMarksByClass(bodyEl, 'zs-find-mark');
        const { text } = collectBodyTextMap(bodyEl);
        if (!text) continue;
        const occs = Z.db.collectRegexHitsInText(text, rx);
        if (!occs.length) continue;
        let activeLocalIdx = -1;
        if (curHit && curHit.msgId === msgId && Boolean(curHit.inThought) === isTh) {
          activeLocalIdx = Math.min(occs.length - 1, Math.max(0, curHit.occIdxInSource || 0));
        }
        highlightRangesInBody(bodyEl, occs, 'zs-find-mark', activeLocalIdx);
      }
    }
  }

  function clearActiveFind(hideBar = true) {
    Z.uiState.activeFind = null;
    if (uiRefs?.chatCol) unwrapMarksByClass(uiRefs.chatCol, 'zs-find-mark');
    if (hideBar && uiRefs?.findBarEl) uiRefs.findBarEl.classList.remove('visible');
  }

  function syncFindBarUi() {
    const bar = uiRefs?.findBarEl;
    if (!bar) return;
    const af = Z.uiState.activeFind;
    const activeId = Z.db?.getActiveChat?.()?.id;
    if (!af?.query || !activeId || af.chatId !== activeId) {
      bar.classList.remove('visible');
      return;
    }
    const total = af.flatHits?.length || 0;
    bar.classList.add('visible');
    if (uiRefs.findBarQueryEl) {
      uiRefs.findBarQueryEl.textContent = `"${af.query}"`;
      uiRefs.findBarQueryEl.title = `${af.query}${af.exact ? ' (exact match)' : ''}`;
    }
    if (uiRefs.findBarCntEl) {
      uiRefs.findBarCntEl.textContent = total > 0 ? `${af.currentIdx + 1} / ${total}` : '0 / 0';
    }
    if (uiRefs.findBarPrevBtn) uiRefs.findBarPrevBtn.disabled = total <= 1;
    if (uiRefs.findBarNextBtn) uiRefs.findBarNextBtn.disabled = total <= 1;
  }

  function buildFlatFindHitsForChat(chat, query, exact, caseSensitive) {
    const match = Z.db?.findChatMatch?.(chat, query, { exact, caseSensitive });
    const flatHits = [];
    if (!match?.hits?.length) return flatHits;
    for (const hItem of match.hits) {
      const occs = Array.isArray(hItem.occPositions) ? hItem.occPositions : [{ start: hItem.matchStart, len: hItem.matchLen }];
      for (let oi = 0; oi < occs.length; oi++) {
        flatHits.push({
          msgIdx: hItem.msgIdx,
          msgId: hItem.msgId,
          role: hItem.role,
          abSide: hItem.abSide || '',
          inThought: Boolean(hItem.inThought),
          occIdxInSource: oi,
          start: occs[oi].start,
          len: occs[oi].len,
          textLen: (hItem.text || '').length,
        });
      }
    }
    return flatHits;
  }

  function stepToActiveFindHit(targetIdx) {
    const af = Z.uiState.activeFind;
    const col = uiRefs?.chatCol;
    const sc = uiRefs?.scroller;
    if (!af?.flatHits?.length || !col || !sc) {
      if (col) unwrapMarksByClass(col, 'zs-find-mark');
      syncFindBarUi();
      return false;
    }
    const n = af.flatHits.length;
    af.currentIdx = ((targetIdx % n) + n) % n;
    const hit = af.flatHits[af.currentIdx];

    jumpToTurnById(hit.msgId, Boolean(hit.inThought));
    const card = col.querySelector(`.zs-turn[data-msg-id="${hit.msgId}"]`);
    const rx = Z.db?.buildSearchRegex?.(af.query, af.exact, af.caseSensitive);
    if (card && !hit.inThought && rx) {
      for (const cc of Array.from(card.querySelectorAll('.zs-code-card.collapsed'))) {
        if (!cc._zsPendingHl) continue;
        const raw = cc._zsRawCode || '';
        if (raw && (Z.db?.collectRegexHitsInText?.(raw, rx)?.length || 0) > 0) {
          ensureCodeCardExpanded(cc, hit.msgId);
        }
      }
    }
    if (card && card._zsMdCtrl && !hit.inThought && hit.textLen > 0) {
      const frac = Math.max(0, Math.min(1, hit.start / hit.textLen));
      if (card.offsetHeight > (sc.clientHeight || 600) * 1.2) {
        sc.scrollTop = Math.max(0, card.offsetTop + Math.round(card.offsetHeight * frac) - (sc.clientHeight * 0.4));
        Z.perf?.syncVisibleMdQuick?.();
      }
    }
    reapplyActiveFindOnNode(col);
    const curMark = card
      ? (revealTargetMarksInCard(card, 'mark.zs-find-mark.is-current', rx || af.query, hit.occIdxInSource || 0) || col.querySelector('mark.zs-find-mark.is-current'))
      : col.querySelector('mark.zs-find-mark.is-current');
    if (curMark?.isConnected) {
      try { curMark.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { curMark.scrollIntoView({ block: 'center' }); }
    }
    syncFindBarUi();
    return true;
  }

  async function openSearchResult(chatId, hitMsgId = null, occIdxInSource = 0, inThought = false) {
    const q = Z.uiState.chatFilter.trim();
    if (!chatId) return false;
    const chat = Z.db.store.chats.find(c => c.id === chatId);
    if (!chat) return false;
    if (Z.db.store.prefs.activeChatId !== chatId) {
      const ok = await Z.db.selectChat(chatId);
      if (!ok) return false;
      await Promise.resolve();
    }
    if (q.length < 2) {
      clearActiveFind(true);
      if (hitMsgId) jumpToTurnById(hitMsgId, inThought);
      return true;
    }
    const exact = Z.db.store.prefs?.chatSearchExact !== false;
    const caseSensitive = Boolean(Z.db.store.prefs?.chatSearchCase);
    const flatHits = buildFlatFindHitsForChat(chat, q, exact, caseSensitive);
    if (!flatHits.length) {
      clearActiveFind(false);
      Z.uiState.activeFind = { query: q, exact, caseSensitive, chatId, flatHits: [], currentIdx: 0 };
      syncFindBarUi();
      return true;
    }
    let startIdx = 0;
    if (hitMsgId) {
      const found = flatHits.findIndex(x =>
        x.msgId === hitMsgId
        && Boolean(x.inThought) === Boolean(inThought)
        && x.occIdxInSource === occIdxInSource
      );
      if (found >= 0) startIdx = found;
      else {
        const byMsg = flatHits.findIndex(x => x.msgId === hitMsgId);
        if (byMsg >= 0) startIdx = byMsg;
      }
    }
    Z.uiState.activeFind = { query: q, exact, caseSensitive, chatId, flatHits, currentIdx: startIdx };
    return stepToActiveFindHit(startIdx);
  }

  function showSidePreview(anchorEl, side, builderFn, opts = {}) {
    if (Z.uiState.studioOpen) return;
    const box = uiRefs?.sidePreview;
    if (!box || !anchorEl) return;
    if (previewHideTimer) {
      clearTimeout(previewHideTimer);
      previewHideTimer = null;
    }
    const nodes = builderFn();
    if (!nodes || !nodes.length) {
      box.classList.remove('visible');
      return;
    }
    box.classList.toggle('is-chat-full', Boolean(opts.fullHeight));
    box.replaceChildren(...nodes);
    box.classList.add('visible');

    // Динамически подгоняем -webkit-line-clamp строго под реальную высоту заголовка, line-height и окна, чтобы обрыв всегда был с "..."
    const singleBody = box.querySelector('.zs-side-preview-body');
    if (singleBody) {
      singleBody.style.webkitLineClamp = 'unset';
      const titleH = box.querySelector('.zs-side-preview-title')?.offsetHeight || 20;
      const labelH = box.querySelector('.zs-side-preview-label')?.offsetHeight || 16;
      const maxBoxH = Math.max(120, window.innerHeight - 68);
      const availBodyH = Math.max(40, maxBoxH - titleH - labelH - 42);
      const cs = getComputedStyle(singleBody);
      const lh = parseFloat(cs.lineHeight) || ((Number(Z.db?.store?.prefs?.previewFontSizePx) || 12) * 1.45);
      let maxLines = Math.max(2, Math.floor(availBodyH / lh));
      singleBody.style.webkitLineClamp = String(maxLines);
      while (box.scrollHeight > box.clientHeight + 1 && maxLines > 2) {
        maxLines--;
        singleBody.style.webkitLineClamp = String(maxLines);
      }
    }

    const rect = anchorEl.getBoundingClientRect();
    const boxW = box.offsetWidth || (opts.fullHeight ? Math.min(440, window.innerWidth * 0.46) : Math.min(380, window.innerWidth * 0.42));
    const boxH = box.offsetHeight || 160;
    const top = opts.fullHeight
      ? 56
      : Math.max(56, Math.min(window.innerHeight - boxH - 12, rect.top));
    box.style.top = `${Math.round(top)}px`;
    if (side === 'right') {
      const sideRect = uiRefs.leftSide.getBoundingClientRect();
      const left = Math.max(12, Math.min(window.innerWidth - boxW - 12, sideRect.right + 10));
      box.style.left = `${Math.round(left)}px`;
      box.style.right = 'auto';
    } else {
      const sideRect = uiRefs.rightSide.getBoundingClientRect();
      const right = Math.max(12, Math.min(window.innerWidth - boxW - 12, window.innerWidth - sideRect.left + 10));
      box.style.right = `${Math.round(right)}px`;
      box.style.left = 'auto';
    }
  }

  function scheduleHidePreview() {
    if (previewHideTimer) clearTimeout(previewHideTimer);
    previewHideTimer = setTimeout(() => {
      hoveredChatId = null;
      uiRefs?.sidePreview?.classList.remove('visible');
    }, 60);
  }

  function hidePreviewNow() {
    if (previewHideTimer) clearTimeout(previewHideTimer);
    previewHideTimer = null;
    hoveredChatId = null;
    uiRefs?.sidePreview?.classList.remove('visible');
  }

  function renderStatus() {
    if (!uiRefs) return;
    const rpc = Z.rpc?.state;
    uiRefs.errLine.textContent = rpc?.errorText ? `Error: ${rpc.errorText}` : '';
  }

  function updateComposerButtons() {
    if (!uiRefs) return;
    const activeId = Z.db?.getActiveChat?.()?.id;
    const gen = Boolean(activeId && Z.rpc?.isChatGenerating?.(activeId));
    const msgs = Z.db?.getActiveMessages?.() || [];
    const undecidedGrp = !gen ? (Z.rpc?.findFirstUndecidedAbGroup?.(msgs) || null) : null;
    const lockedAb = Boolean(undecidedGrp);
    uiRefs.sendBtn.style.display = gen ? 'none' : '';
    uiRefs.sendBtn.classList.toggle('is-ab-locked', lockedAb);
    uiRefs.sendBtn.dataset.abLocked = lockedAb ? '1' : '0';
    uiRefs.sendBtn.setAttribute('aria-disabled', lockedAb ? 'true' : 'false');
    uiRefs.sendBtn.title = lockedAb
      ? 'Choose variant A or B first (click to scroll to undecided pair)'
      : 'Run single response (Enter)';
    if (uiRefs.dualSendBtn) {
      uiRefs.dualSendBtn.style.display = gen ? 'none' : '';
      uiRefs.dualSendBtn.classList.toggle('is-ab-locked', lockedAb);
      uiRefs.dualSendBtn.dataset.abLocked = lockedAb ? '1' : '0';
      uiRefs.dualSendBtn.setAttribute('aria-disabled', lockedAb ? 'true' : 'false');
      uiRefs.dualSendBtn.title = lockedAb
        ? 'Choose variant A or B first (click to scroll to undecided pair)'
        : 'Generate 2 parallel responses side-by-side (A | B)';
    }
    uiRefs.stopBtn.style.display = gen ? '' : 'none';
  }

  function renderThinkingLevelSelect() {
    if (!uiRefs?.thinkLevelSelect) return;
    const sel = uiRefs.thinkLevelSelect;
    const prefs = Z.db.store.prefs;
    const meta = Z.rpc?.getModelMeta?.(prefs.modelId);
    const labels = Z.rpc?.THINKING_LEVEL_LABELS || { 6: 'None', 4: 'Minimal', 1: 'Low', 2: 'Medium', 3: 'High', 5: 'Extra High' };
    const levels = Array.isArray(meta?.thinkingLevels) ? meta.thinkingLevels : [];

    if (!levels.length) {
      sel.disabled = true;
      sel.replaceChildren(h('option', { value: '', textContent: 'Default (fixed)' }));
      return;
    }

    sel.disabled = false;
    const ordered = [...levels].sort((a, b) => {
      const order = { 6: 0, 4: 1, 1: 2, 2: 3, 3: 4, 5: 5 };
      return (order[a] ?? 99) - (order[b] ?? 99);
    });

    sel.replaceChildren(...ordered.map((lvl) => {
      const isDef = meta.defaultThinkingLevel === lvl;
      return h('option', {
        value: String(lvl),
        textContent: (labels[lvl] || `Level ${lvl}`) + (isDef ? ' (default)' : ''),
      });
    }));

    const effective = Z.rpc?.getEffectiveThinkingLevel?.(prefs.modelId);
    if (effective !== null && effective !== undefined) {
      sel.value = String(effective);
    }
  }

  function syncToolsUi() {
    if (!uiRefs?.searchToolCtrl || !uiRefs?.urlToolCtrl) return;
    const prefs = Z.db.store.prefs;
    const isGemma = /^models\/gemma/i.test(String(prefs.modelId || ''));
    const searchOn = !isGemma && Boolean(prefs.useGoogleSearch);
    const urlOn = Boolean(prefs.useUrlContext);
    const codeOn = !isGemma && Boolean(prefs.useCodeExecution);
    const drvOn = Boolean(prefs.uploadMediaToDrive);

    uiRefs.searchToolCtrl.input.disabled = isGemma;
    uiRefs.searchToolCtrl.input.checked = searchOn;
    uiRefs.searchToolCtrl.row.classList.toggle('is-disabled', isGemma);
    uiRefs.searchToolCtrl.row.classList.toggle('is-on', searchOn);
    uiRefs.searchToolCtrl.subEl.textContent = isGemma ? 'Unavailable on Gemma' : 'Web grounding & citations';

    uiRefs.urlToolCtrl.input.checked = urlOn;
    uiRefs.urlToolCtrl.row.classList.toggle('is-on', urlOn);

    if (uiRefs.codeExecToolCtrl) {
      uiRefs.codeExecToolCtrl.input.disabled = isGemma;
      uiRefs.codeExecToolCtrl.input.checked = codeOn;
      uiRefs.codeExecToolCtrl.row.classList.toggle('is-disabled', isGemma);
      uiRefs.codeExecToolCtrl.row.classList.toggle('is-on', codeOn);
      uiRefs.codeExecToolCtrl.subEl.textContent = isGemma ? 'Unavailable on Gemma' : 'Run Python in Google sandbox';
    }

    if (uiRefs.driveToolCtrl) {
      uiRefs.driveToolCtrl.input.checked = drvOn;
      uiRefs.driveToolCtrl.row.classList.toggle('is-on', drvOn);
      if (drvOn) {
        const cfg = Z.pdf?.getDriveSplitConfig?.();
        const useTok = Boolean(prefs.driveSplitUseTok);
        const usePages = prefs.driveSplitUsePages !== false;
        const useMb = prefs.driveSplitUseMb !== false;
        const parts = [];
        if (useTok) {
          const tVal = Math.max(1000, Math.round(Number(prefs.driveSplitMaxTok) || 100000));
          const tFmt = tVal >= 1000
            ? `${(tVal / 1000).toFixed(tVal % 1000 === 0 ? 0 : 1)}k`
            : String(tVal);
          parts.push(`<= ${tFmt} tok`);
        }
        if (usePages) {
          const pCap = Z.pdf?.PDF_MAX_PAGES_PER_PART || 900;
          const pVal = Math.max(1, Math.min(pCap, Math.round(Number(prefs.driveSplitMaxPages) || cfg?.maxPages || pCap)));
          parts.push(`<= ${pVal}p`);
        }
        if (useMb) {
          const mbVal = Math.max(1, Math.min(48, Math.round(Number(prefs.driveSplitMaxMb) || 48)));
          parts.push(`<= ${mbVal}MB`);
        }
        const allowed = [];
        if (prefs.driveUploadPdf !== false) allowed.push('PDF');
        if (prefs.driveUploadVideo === true) allowed.push('Vid');
        if (prefs.driveUploadImage === true) allowed.push('Img');
        if (prefs.driveUploadAudio === true) allowed.push('Aud');
        const typeStr = allowed.length ? allowed.join('/') : 'none';
        uiRefs.driveToolCtrl.subEl.textContent = parts.length
          ? `On (${typeStr}) · ${parts.join(' · ')}`
          : `On (${typeStr}) · Drive sync`;
        uiRefs.driveToolCtrl.subEl.title = `Allowed Drive uploads: ${allowed.length ? allowed.join(', ') : 'none (all local)'}`
          + (cfg ? `\nPDF split: <= ${cfg.maxPages}p (~${((cfg.maxPages * cfg.perPage) + 1).toLocaleString('en-US')} tok @ ${cfg.perPage} tok/p) · <= ${Math.round(cfg.maxBytes / 1048576)}MB` : '');
      } else {
        uiRefs.driveToolCtrl.subEl.textContent = 'Off · all media stays local';
        uiRefs.driveToolCtrl.subEl.title = 'Images, videos, PDFs, and generated media remain strictly in Local IndexedDB';
      }
    }
    if (uiRefs.runSettingsBadges) {
      const chips = [];
      if (searchOn) chips.push(h('span', { className: 'zs-rs-badge', textContent: 'Search' }));
      if (urlOn) chips.push(h('span', { className: 'zs-rs-badge', textContent: 'URL' }));
      if (codeOn) chips.push(h('span', { className: 'zs-rs-badge', textContent: 'Code' }));
      if (drvOn) chips.push(h('span', { className: 'zs-rs-badge', textContent: 'Drive' }));
      uiRefs.runSettingsBadges.replaceChildren(...chips);
    }
  }

  function renderModelSelect() {
    if (!uiRefs) return;
    const prefs = Z.db.store.prefs;
    const models = Z.rpc?.state?.models || [];
    const sel = uiRefs.modelSelect;
    const list = models.length
      ? models
      : [{ id: prefs.modelId, name: prefs.modelId.replace(/^models\//, '') }];
    sel.replaceChildren(...list.map(m => h('option', {
      value: m.id,
      textContent: `${m.name}`,
      title: m.id,
    })));
    sel.value = prefs.modelId;
    renderThinkingLevelSelect();
    syncToolsUi();
  }

  function buildChatPreviewNodes(c, cnt, q, match) {
    const msgs = Z.db.store.bodies.get(c.id);
    const parts = [
      h('div', { className: 'zs-side-preview-title', textContent: `${c.title || 'Untitled'} (${cnt})` }),
    ];
    if (!msgs) {
      const firstPv = Z.db.getChatFirstPreview(c);
      parts.push(
        h('div', { className: 'zs-side-preview-body', textContent: firstPv.previewText || 'Loading preview...' })
      );
      return parts;
    }
    if (!msgs.length) {
      parts.push(h('div', { className: 'zs-sp-msg-body', textContent: 'Chat is empty' }));
      return parts;
    }

    // Показываем сообщения подряд до низа экрана по 3 строки на каждое
    const listWrap = h('div', { className: 'zs-side-preview-list' });
    let startIdx = 0;
    if (q && match?.matchMsgIdx >= 20) {
      startIdx = Math.max(0, match.matchMsgIdx - 1);
    }
    const maxRender = Math.min(msgs.length, startIdx + 14);
    if (startIdx > 0) {
      listWrap.appendChild(h('div', { className: 'zs-side-preview-label', textContent: `... earlier ${startIdx} turns omitted ...` }));
    }
    for (let i = startIdx; i < maxRender; i++) {
      const m = msgs[i];
      const isUser = m.role === 'user';
      const bodyEl = h('div', { className: 'zs-sp-msg-body' });
      appendMarkedMultiline(bodyEl, m.text || '', q);
      const roleTitle = isUser ? `User #${i + 1}` : `Model #${i + 1}${m.modelName ? ` (${m.modelName})` : ''}`;
      listWrap.appendChild(
        h('div', { className: 'zs-sp-msg' },
          h('div', { className: 'zs-sp-msg-role ' + (isUser ? 'is-user' : 'is-model'), textContent: roleTitle }),
          bodyEl
        )
      );
    }
    parts.push(listWrap);
    return parts;
  }

  function closeMoveMenu() {
    if (activeMoveMenuEl) {
      activeMoveMenuEl.remove();
      activeMoveMenuEl = null;
    }
    moveMenuTriggerEl = null;
  }

  function sortFoldersForRender(list) {
    return (list || []).slice().sort((a, b) => {
      const sa = Boolean(a?.starred);
      const sb = Boolean(b?.starred);
      if (sa !== sb) return sa ? -1 : 1;
      return (Number(b?.sortOrder) || Number(b?.updatedAt) || 0) - (Number(a?.sortOrder) || Number(a?.updatedAt) || 0);
    });
  }

  function sortEntriesStarFirst(entries, getItem) {
    const starred = [];
    const normal = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (getItem(e)?.starred) starred.push(e);
      else normal.push(e);
    }
    return starred.concat(normal);
  }

  function buildFolderTreeBuckets(kind, wrappedEntries, getItem) {
    const folders = sortFoldersForRender(Z.db?.getFolders?.(kind) || []);
    const folderIds = new Set(folders.map(f => f.id));
    const byFolder = new Map();
    for (const f of folders) byFolder.set(f.id, []);
    const rootRaw = [];
    for (let i = 0; i < wrappedEntries.length; i++) {
      const entry = wrappedEntries[i];
      const it = getItem(entry);
      const fid = it?.folderId || null;
      if (fid && folderIds.has(fid)) byFolder.get(fid).push(entry);
      else rootRaw.push(entry);
    }
    for (const f of folders) {
      byFolder.set(f.id, sortEntriesStarFirst(byFolder.get(f.id), getItem));
    }
    const sortedRoot = sortEntriesStarFirst(rootRaw, getItem);
    const starredRoot = [];
    const normalRoot = [];
    for (const entry of sortedRoot) {
      if (getItem(entry)?.starred) starredRoot.push(entry);
      else normalRoot.push(entry);
    }
    const starredFolders = [];
    const normalFolders = [];
    for (const f of folders) {
      if (f.starred) starredFolders.push(f);
      else normalFolders.push(f);
    }
    return { starredFolders, normalFolders, starredRoot, normalRoot, byFolder };
  }

  async function createNewChatHelper(folderId = null) {
    await Z.db.initDb();
    flushActiveDraft();
    await Z.db.flushPendingSaves();
    const store = Z.db.store;
    const now = Date.now();
    const newId = uid('chat');
    const chatObj = {
      id: newId,
      title: `Chat ${store.chats.length + 1}`,
      sortOrder: now,
      updatedAt: now,
      messageCount: 0,
      previewText: '',
      previewRole: '',
      systemPromptId: null,
      folderId: folderId || null,
    };
    store.chats.unshift(chatObj);
    store.bodies.set(newId, []);
    store.prefs.activeChatId = newId;
    if (folderId) {
      const f = Z.db.getFolders?.('chat')?.find(x => x.id === folderId);
      if (f && f.collapsed) {
        f.collapsed = false;
        Z.db.markFoldersDirty?.(false);
      }
    }
    Z.db.syncActivePromptFromChat?.(chatObj);
    Z.uiState.editingTurnId = null;
    await Z.db.acquireChatLock?.(newId);
    await Z.db.markChatDirty(newId, true);
    await Z.db.markPrefsDirty(true);
    renderAll();
    return newId;
  }

  async function createNewPromptHelper(folderId = null) {
    await Z.db.initDb();
    const store = Z.db.store;
    const now = Date.now();
    const newId = uid('pr');
    const newPrompt = {
      id: newId,
      title: `Prompt ${store.prompts.length + 1}`,
      text: '',
      sortOrder: now,
      updatedAt: now,
      folderId: folderId || null,
    };
    store.prompts.unshift(newPrompt);
    if (folderId) {
      const f = Z.db.getFolders?.('prompt')?.find(x => x.id === folderId);
      if (f && f.collapsed) {
        f.collapsed = false;
        Z.db.markFoldersDirty?.(false);
      }
    }
    await Z.db.markPromptDirty(newId, true);
    renderPromptsList();
    openPromptEditorModal(newPrompt);
    return newId;
  }

  function clearTreeDndVisuals() {
    draggingTreeItem = null;
    for (const box of [uiRefs?.chatsListBox, uiRefs?.promptsListBox]) {
      if (!box) continue;
      box.classList.remove('is-dnd-active', 'has-source-folder', 'is-root-drop-target');
      box.querySelectorAll('.is-drop-target, .is-dragging').forEach((n) => {
        n.classList.remove('is-drop-target', 'is-dragging');
      });
    }
  }

  function setupTreeItemDrag(rowEl, kind, item, getListBox, disableCheck = null) {
    rowEl.draggable = !(disableCheck && disableCheck());
    rowEl.addEventListener('dragstart', (e) => {
      if (disableCheck && disableCheck()) {
        e.preventDefault();
        return;
      }
      hidePreviewNow();
      closeMoveMenu();
      draggingTreeItem = { kind, id: item.id, fromFolderId: item.folderId || null };
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', `${kind}:${item.id}`); } catch (_) {}
      }
      const box = getListBox?.();
      if (box) {
        box.classList.add('is-dnd-active');
        if (item.folderId) box.classList.add('has-source-folder');
      }
      requestAnimationFrame(() => rowEl.classList.add('is-dragging'));
    });
    rowEl.addEventListener('dragend', () => {
      rowEl.classList.remove('is-dragging');
      clearTreeDndVisuals();
    });
  }

  function bindListRootDropHandlers(listBox, kind) {
    if (!listBox || listBox._zsRootDropBound) return;
    listBox._zsRootDropBound = true;
    listBox.addEventListener('dragover', (e) => {
      if (!draggingTreeItem || draggingTreeItem.kind !== kind) return;
      if (e.target?.closest?.('.zs-folder-wrap, .zs-root-drop-zone')) {
        listBox.classList.remove('is-root-drop-target');
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      if (draggingTreeItem.fromFolderId) listBox.classList.add('is-root-drop-target');
    });
    listBox.addEventListener('dragleave', (e) => {
      if (!listBox.contains(e.relatedTarget)) listBox.classList.remove('is-root-drop-target');
    });
    listBox.addEventListener('drop', (e) => {
      if (!draggingTreeItem || draggingTreeItem.kind !== kind) return;
      if (e.target?.closest?.('.zs-folder-wrap, .zs-root-drop-zone')) return;
      e.preventDefault();
      const dragged = draggingTreeItem;
      clearTreeDndVisuals();
      if (dragged.fromFolderId) {
        Z.db?.moveItemToFolder?.(kind, dragged.id, null);
      }
    });
  }

  function makeRootDropStrip(kind) {
    const strip = h('div', {
      className: 'zs-root-drop-zone',
      textContent: '↑ Drop here to move out to root (no folder)',
    });
    strip.addEventListener('dragover', (e) => {
      if (!draggingTreeItem || draggingTreeItem.kind !== kind) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      strip.classList.add('is-drop-target');
    });
    strip.addEventListener('dragleave', () => strip.classList.remove('is-drop-target'));
    strip.addEventListener('drop', (e) => {
      if (!draggingTreeItem || draggingTreeItem.kind !== kind) return;
      e.preventDefault();
      e.stopPropagation();
      const dragged = draggingTreeItem;
      clearTreeDndVisuals();
      Z.db?.moveItemToFolder?.(kind, dragged.id, null);
    });
    return strip;
  }

  function openTreeActionMenu({ kind, item = null, folder = null, anchorEl = null, x = null, y = null, isContext = false, onEdit = null }) {
    if (anchorEl && moveMenuTriggerEl === anchorEl && activeMoveMenuEl?.isConnected) {
      closeMoveMenu();
      return;
    }
    hidePreviewNow();
    closeMoveMenu();
    Z.emit('popovers:closeOthers', 'moveMenu');

    const host = document.getElementById('__zero_root') || document.body;
    const menu = h('div', { className: 'zs-move-menu', onClick: (e) => e.stopPropagation() });

    if (folder) {
      menu.appendChild(h('div', { className: 'zs-move-lbl', textContent: folder.title || 'Folder' }));
      menu.appendChild(h('button', {
        type: 'button',
        className: 'zs-move-item' + (folder.starred ? ' is-current' : ''),
        onClick: () => {
          closeMoveMenu();
          Z.db?.toggleFolderStar?.(kind, folder.id);
        },
      }, makeSvg(folder.starred ? ICONS.star : ICONS.starOutline, 14), h('span', { className: 'zs-move-item-txt', textContent: folder.starred ? 'Remove star from folder' : 'Star folder (pin to top)' })));
      menu.appendChild(h('button', {
        type: 'button',
        className: 'zs-move-item',
        onClick: () => {
          closeMoveMenu();
          if (kind === 'chat') createNewChatHelper(folder.id);
          else createNewPromptHelper(folder.id);
        },
      }, makeSvg(ICONS.add, 14), h('span', { className: 'zs-move-item-txt', textContent: kind === 'chat' ? 'New chat in folder' : 'New prompt in folder' })));
      menu.appendChild(h('button', {
        type: 'button',
        className: 'zs-move-item',
        onClick: () => {
          closeMoveMenu();
          renamingFolderKey = `${kind}:${folder.id}`;
          confirmingDeleteFolderKey = null;
          if (kind === 'chat') renderChatsList();
          else renderPromptsList();
        },
      }, makeSvg(ICONS.edit, 14), h('span', { className: 'zs-move-item-txt', textContent: 'Rename folder' })));
      menu.appendChild(h('div', { className: 'zs-move-sep' }));
      menu.appendChild(h('button', {
        type: 'button',
        className: 'zs-move-item',
        style: 'color:#f28b82;',
        onClick: () => {
          closeMoveMenu();
          Z.db?.deleteFolder?.(kind, folder.id);
          Z.io?.showToast?.('Folder deleted (items moved to root)');
        },
      }, makeSvg(ICONS.trash, 14), h('span', { className: 'zs-move-item-txt', textContent: 'Delete folder (keep items)' })));
    } else if (item) {
      menu.appendChild(h('button', {
        type: 'button',
        className: 'zs-move-item' + (item.starred ? ' is-current' : ''),
        onClick: () => {
          closeMoveMenu();
          Z.db?.toggleItemStar?.(kind, item.id);
        },
      }, makeSvg(item.starred ? ICONS.star : ICONS.starOutline, 14), h('span', { className: 'zs-move-item-txt', textContent: item.starred ? 'Remove from Favorites' : 'Add to Favorites (★)' })));

      menu.appendChild(h('div', { className: 'zs-move-sep' }));
      menu.appendChild(h('div', { className: 'zs-move-lbl', textContent: 'Move to folder' }));

      const curFid = item.folderId || null;
      const folders = sortFoldersForRender(Z.db?.getFolders?.(kind) || []);

      menu.appendChild(h('button', {
        type: 'button',
        className: 'zs-move-item' + (!curFid ? ' is-current' : ''),
        onClick: () => {
          closeMoveMenu();
          Z.db?.moveItemToFolder?.(kind, item.id, null);
        },
      }, makeSvg(ICONS.close, 13), h('span', { className: 'zs-move-item-txt', textContent: 'No folder (Root)' }), !curFid ? makeSvg(ICONS.check, 13) : null));

      for (const f of folders) {
        const isCur = curFid === f.id;
        menu.appendChild(h('button', {
          type: 'button',
          className: 'zs-move-item' + (isCur ? ' is-current' : ''),
          onClick: () => {
            closeMoveMenu();
            Z.db?.moveItemToFolder?.(kind, item.id, f.id);
          },
        }, makeSvg(f.starred ? ICONS.star : ICONS.folder, 14), h('span', { className: 'zs-move-item-txt', textContent: f.title || 'Untitled' }), isCur ? makeSvg(ICONS.check, 13) : null));
      }

      const newFldIn = h('input', {
        type: 'text',
        className: 'zs-chat-rename-in',
        placeholder: 'New folder name...',
        onKeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            const nm = newFldIn.value.trim();
            if (!nm) return;
            const created = Z.db?.addFolder?.(kind, nm);
            closeMoveMenu();
            if (created) Z.db?.moveItemToFolder?.(kind, item.id, created.id);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeMoveMenu();
          }
        },
      });
      menu.appendChild(h('div', { className: 'zs-move-inline-new' },
        newFldIn,
        h('button', {
          type: 'button',
          className: 'zs-nav-act save',
          title: 'Create folder & move here',
          onClick: () => {
            const nm = newFldIn.value.trim() || `Folder ${folders.length + 1}`;
            const created = Z.db?.addFolder?.(kind, nm);
            closeMoveMenu();
            if (created) Z.db?.moveItemToFolder?.(kind, item.id, created.id);
          },
        }, makeSvg(ICONS.check, 13))
      ));

      if (isContext) {
        menu.appendChild(h('div', { className: 'zs-move-sep' }));
        menu.appendChild(h('button', {
          type: 'button',
          className: 'zs-move-item',
          onClick: () => {
            closeMoveMenu();
            if (kind === 'chat') Z.io?.duplicateChat?.(item.id);
            else Z.io?.duplicatePrompt?.(item.id);
          },
        }, makeSvg(ICONS.copy, 14), h('span', { className: 'zs-move-item-txt', textContent: kind === 'chat' ? 'Duplicate chat' : 'Duplicate prompt' })));
        if (onEdit) {
          menu.appendChild(h('button', {
            type: 'button',
            className: 'zs-move-item',
            onClick: () => {
              closeMoveMenu();
              onEdit();
            },
          }, makeSvg(ICONS.edit, 14), h('span', { className: 'zs-move-item-txt', textContent: kind === 'chat' ? 'Rename chat' : 'Edit prompt' })));
        }
        menu.appendChild(h('button', {
          type: 'button',
          className: 'zs-move-item',
          onClick: () => {
            closeMoveMenu();
            if (kind === 'chat') {
              if (Z.io?.exportSingleChat) Z.io.exportSingleChat(item.id);
              else Z.io?.exportChatMarkdown?.(item.id);
            } else {
              Z.io?.exportPromptMarkdown?.(item.id);
            }
          },
        }, makeSvg(ICONS.download, 14), h('span', { className: 'zs-move-item-txt', textContent: kind === 'chat' ? 'Export chat' : 'Export prompt (.md)' })));
      }
    }

    host.appendChild(menu);
    activeMoveMenuEl = menu;
    moveMenuTriggerEl = anchorEl || null;

    const r = anchorEl ? anchorEl.getBoundingClientRect() : { left: Number(x) || 120, right: (Number(x) || 120) + 10, top: Number(y) || 120, bottom: (Number(y) || 120) + 10 };
    const mRect = menu.getBoundingClientRect();
    const mw = mRect.width || 228;
    const mh = mRect.height || 240;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, anchorEl ? r.left : (Number(x) || r.left)));
    const top = (r.bottom + mh + 10 <= window.innerHeight)
      ? Math.max(8, r.bottom + 4)
      : Math.max(8, (anchorEl ? r.top : (Number(y) || r.top)) - mh - 4);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function makeStarIndicatorBtn(kind, item) {
    if (!item?.starred) return null;
    return h('button', {
      type: 'button',
      className: 'zs-item-star-mark',
      title: 'Starred favorite (click to unstar)',
      onClick: (e) => {
        e.stopPropagation();
        Z.db?.toggleItemStar?.(kind, item.id);
      },
    }, makeSvg(ICONS.star, 12));
  }

  function buildFolderBlock({ kind, folder, childNodes, totalCount, isForcedOpen, queryText, exactSearch = false, caseSearch = false, onRenameFocus }) {
    const fKey = `${kind}:${folder.id}`;
    const isRenaming = renamingFolderKey === fKey;
    const isConfirmDel = !isRenaming && confirmingDeleteFolderKey === fKey;
    const isOpen = Boolean(!folder.collapsed || isForcedOpen || isRenaming);

    let titleNode;
    let commitFn = null;
    if (isRenaming) {
      let settled = false;
      const inp = h('input', {
        type: 'text',
        className: 'zs-chat-rename-in',
        value: folder.title || '',
        onClick: (e) => e.stopPropagation(),
        onDblclick: (e) => e.stopPropagation(),
        onKeydown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            commitFn?.();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (settled) return;
            settled = true;
            renamingFolderKey = null;
            if (kind === 'chat') renderChatsList();
            else renderPromptsList();
          }
        },
        onBlur: () => commitFn?.(),
      });
      commitFn = () => {
        if (settled) return;
        settled = true;
        const nextTitle = inp.value.trim() || folder.title || 'Untitled folder';
        renamingFolderKey = null;
        Z.db?.renameFolder?.(kind, folder.id, nextTitle);
      };
      onRenameFocus?.(inp);
      titleNode = inp;
    } else {
      const nmEl = h('span', { className: 'zs-folder-name' });
      if (queryText) appendMarkedRegex(nmEl, folder.title || 'Untitled folder', queryText, exactSearch, caseSearch);
      else nmEl.textContent = folder.title || 'Untitled folder';
      titleNode = nmEl;
    }

    const headEl = h('div', {
      className: 'zs-folder-head' + (folder.starred ? ' is-starred' : '') + (isRenaming ? ' editing' : '') + (isConfirmDel ? ' confirming-del' : ''),
      onClick: () => {
        if (renamingFolderKey === fKey) return;
        if (confirmingDeleteFolderKey === fKey) {
          confirmingDeleteFolderKey = null;
          if (kind === 'chat') renderChatsList();
          else renderPromptsList();
          return;
        }
        Z.db?.toggleFolderCollapsed?.(kind, folder.id);
      },
      onDblclick: (e) => {
        if (e.target?.closest?.('button, input')) return;
        e.stopPropagation();
        renamingFolderKey = fKey;
        confirmingDeleteFolderKey = null;
        if (kind === 'chat') renderChatsList();
        else renderPromptsList();
      },
      onContextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        openTreeActionMenu({ kind, folder, x: e.clientX, y: e.clientY, isContext: true });
      },
    },
      h('span', { className: 'zs-folder-arrow', textContent: isOpen ? '▾' : '▸' }),
      h('span', { className: 'zs-folder-ic' }, makeSvg(folder.starred ? ICONS.star : (isOpen ? ICONS.folderOpen : ICONS.folder), 14)),
      titleNode,
      isRenaming
        ? h('button', {
            type: 'button',
            className: 'zs-nav-act save',
            title: 'Save folder name',
            onMousedown: (e) => { e.preventDefault(); e.stopPropagation(); },
            onClick: (e) => { e.stopPropagation(); commitFn?.(); },
          }, makeSvg(ICONS.check, 13))
        : h('div', { className: 'zs-folder-trail' },
            h('span', { className: 'zs-folder-cnt', textContent: String(totalCount) }),
            isConfirmDel
              ? h('div', { className: 'zs-nav-actions is-confirming' },
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act confirm-del',
                    title: 'Confirm delete folder (items move to root)',
                    onClick: (e) => {
                      e.stopPropagation();
                      confirmingDeleteFolderKey = null;
                      Z.db?.deleteFolder?.(kind, folder.id);
                    },
                  }, makeSvg(ICONS.trash, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act cancel-del',
                    title: 'Cancel',
                    onClick: (e) => {
                      e.stopPropagation();
                      confirmingDeleteFolderKey = null;
                      if (kind === 'chat') renderChatsList();
                      else renderPromptsList();
                    },
                  }, makeSvg(ICONS.close, 13))
                )
              : h('div', { className: 'zs-nav-actions' },
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act' + (folder.starred ? ' is-starred' : ''),
                    title: folder.starred ? 'Unstar folder' : 'Star folder (pin above all)',
                    onClick: (e) => {
                      e.stopPropagation();
                      Z.db?.toggleFolderStar?.(kind, folder.id);
                    },
                  }, makeSvg(folder.starred ? ICONS.star : ICONS.starOutline, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: kind === 'chat' ? 'New chat in this folder' : 'New prompt in this folder',
                    onClick: (e) => {
                      e.stopPropagation();
                      if (kind === 'chat') createNewChatHelper(folder.id);
                      else createNewPromptHelper(folder.id);
                    },
                  }, makeSvg(ICONS.add, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Rename folder',
                    onClick: (e) => {
                      e.stopPropagation();
                      renamingFolderKey = fKey;
                      confirmingDeleteFolderKey = null;
                      if (kind === 'chat') renderChatsList();
                      else renderPromptsList();
                    },
                  }, makeSvg(ICONS.edit, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act danger',
                    title: 'Delete folder (items remain in root)',
                    onClick: (e) => {
                      e.stopPropagation();
                      confirmingDeleteFolderKey = fKey;
                      if (kind === 'chat') renderChatsList();
                      else renderPromptsList();
                    },
                  }, makeSvg(ICONS.trash, 13))
                )
          )
    );

    const wrapEl = h('div', { className: 'zs-folder-wrap', 'data-folder-id': folder.id }, headEl);
    if (isOpen) {
      const bodyEl = childNodes.length
        ? h('div', { className: 'zs-folder-body' }, ...childNodes)
        : h('div', { className: 'zs-folder-body' }, h('div', { className: 'zs-folder-empty', textContent: 'Empty folder — drag items here' }));
      wrapEl.appendChild(bodyEl);
    }

    wrapEl.addEventListener('dragover', (e) => {
      if (!draggingTreeItem || draggingTreeItem.kind !== kind) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      wrapEl.classList.add('is-drop-target');
    });
    wrapEl.addEventListener('dragleave', (e) => {
      if (!wrapEl.contains(e.relatedTarget)) wrapEl.classList.remove('is-drop-target');
    });
    wrapEl.addEventListener('drop', (e) => {
      if (!draggingTreeItem || draggingTreeItem.kind !== kind) return;
      e.preventDefault();
      e.stopPropagation();
      const dragged = draggingTreeItem;
      clearTreeDndVisuals();
      Z.db?.moveItemToFolder?.(kind, dragged.id, folder.id);
    });

    return wrapEl;
  }

  let prevRenderedChatsFilterKey = '';
  let pendingRevealHitsChatId = null;
  function renderChatsList() {
    if (!uiRefs) return;
    const store = Z.db.store;
    const qRaw = Z.uiState.chatFilter.trim();
    const q = qRaw.length >= 2 ? qRaw : '';

    if (q && Z.db.store.db && store.bodies.size < store.chats.length) {
      Z.db.warmAllChatBodies();
    }

    const exactSearch = store.prefs?.chatSearchExact !== false;
    const caseSearch = Boolean(store.prefs?.chatSearchCase);
    const filterKey = `${q}\x00${exactSearch ? 1 : 0}\x00${caseSearch ? 1 : 0}`;
    const keepScroll = filterKey === prevRenderedChatsFilterKey;
    const prevScrollTop = keepScroll ? (uiRefs.chatsListBox?.scrollTop || 0) : 0;
    prevRenderedChatsFilterKey = filterKey;

    const entries = [];
    for (const c of store.chats) {
      const m = Z.db.findChatMatch(c, q, { exact: exactSearch, caseSensitive: caseSearch });
      if (m.matched) entries.push({ chat: c, match: m });
    }

    const expandedSet = Z.uiState.chatSearchExpandedChats || (Z.uiState.chatSearchExpandedChats = new Set());
    let renameFocusTarget = null;
    let revealHitListEl = null;
    const revealTargetId = pendingRevealHitsChatId;
    pendingRevealHitsChatId = null;

    const buildChatItemNodes = ({ chat: c, match }) => {
      const out = [];
      const active = c.id === store.prefs.activeChatId;
      const isRenaming = renamingChatId === c.id;
      const isConfirmDel = !isRenaming && confirmingDeleteChatId === c.id;
      const loaded = store.bodies.get(c.id);
      const cnt = Array.isArray(loaded) ? loaded.length : (c.messageCount || 0);
      const isGen = Boolean(Z.rpc?.isChatGenerating?.(c.id));
      const isReady = !isGen && Boolean(Z.rpc?.hasUnreadReady?.(c.id));
      const isOtherTab = Boolean(!active && Z.db?.hasRemoteClaimSync?.(c.id));

      const flatOccs = [];
      if (!isRenaming && q && Array.isArray(match.hits)) {
        for (const hItem of match.hits) {
          const occList = Array.isArray(hItem.occPositions) && hItem.occPositions.length
            ? hItem.occPositions
            : [{ start: hItem.matchStart, len: hItem.matchLen }];
          for (let oi = 0; oi < occList.length; oi++) {
            flatOccs.push({
              msgIdx: hItem.msgIdx,
              msgId: hItem.msgId,
              role: hItem.role,
              abSide: hItem.abSide || '',
              inThought: Boolean(hItem.inThought),
              text: hItem.text,
              start: occList[oi].start,
              len: occList[oi].len,
              occIdxInSource: oi,
            });
          }
        }
      }
      const isExpandedHits = Boolean(!isRenaming && q && flatOccs.length > 1 && expandedSet.has(c.id));

      let subNode = null;
      if (!isRenaming && q && match.matchMsgIdx >= 0) {
        const subLine = h('div', { className: 'zs-chat-nav-sub' });
        appendMarkedSnippet(subLine, match.matchText, match.matchStart, match.matchLen, 12);
        if (flatOccs.length > 1) {
          const expandBtn = h('button', {
            type: 'button',
            className: 'zs-chat-hits-btn',
            title: isExpandedHits ? 'Hide all matches' : `Show all ${flatOccs.length} matches in this chat`,
            textContent: isExpandedHits ? `${flatOccs.length} ▴` : `все ${flatOccs.length} ▾`,
            onClick: (e) => {
              e.stopPropagation();
              if (expandedSet.has(c.id)) expandedSet.delete(c.id);
              else {
                expandedSet.add(c.id);
                pendingRevealHitsChatId = c.id;
              }
              renderChatsList();
            },
          });
          subNode = h('div', { className: 'zs-chat-nav-sub-row' }, subLine, expandBtn);
        } else {
          subNode = subLine;
        }
      }

      let titleNode;
      let commitRenameFn = null;
      if (isRenaming) {
        let settled = false;
        const inp = h('input', {
          type: 'text',
          className: 'zs-chat-rename-in',
          value: c.title || '',
          onClick: (e) => e.stopPropagation(),
          onDblclick: (e) => e.stopPropagation(),
          onKeydown: async (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              await commitRenameFn?.();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              if (settled) return;
              settled = true;
              renamingChatId = null;
              renderChatsList();
            }
          },
          onBlur: async () => {
            await commitRenameFn?.();
          },
        });
        commitRenameFn = async () => {
          if (settled) return;
          settled = true;
          const nextTitle = inp.value.trim() || c.title || 'Untitled';
          const changed = nextTitle !== c.title;
          c.title = nextTitle;
          c.updatedAt = Date.now();
          renamingChatId = null;
          if (c.id === store.prefs.activeChatId && uiRefs?.titleInput) {
            uiRefs.titleInput.value = nextTitle;
            uiRefs.syncTopTitleUi?.();
          }
          if (changed) await Z.db.markChatDirty(c.id, true);
          renderChatsList();
        };
        renameFocusTarget = inp;
        titleNode = inp;
      } else {
        const dotCls = isGen ? 'is-gen' : (isReady ? 'is-ready' : (isOtherTab ? 'is-locked' : ''));
        const dotTitle = isGen ? 'Generating response...' : (isReady ? 'Response ready' : (isOtherTab ? 'Open in another tab' : ''));
        const titleSpan = h('span', { className: 'zs-chat-nav-title' });
        if (q && match.inTitle) {
          appendMarkedRegex(titleSpan, c.title || 'Untitled', q, exactSearch, caseSearch);
        } else {
          titleSpan.textContent = c.title || 'Untitled';
        }
        titleNode = h('div', { className: 'zs-chat-nav-title-row' },
          dotCls ? h('span', { className: `zs-chat-state-dot ${dotCls}`, title: dotTitle }) : null,
          makeStarIndicatorBtn('chat', c),
          titleSpan
        );
      }

      const tokInfo = Z.tokens?.getChatListTokenInfo?.(c);
      const tokStr = tokInfo
        ? (tokInfo.tokens === null ? '...' : `${tokInfo.exact ? '' : '~'}${Z.tokens.formatTokCompact(tokInfo.tokens)}`)
        : '...';
      const cntStr = Z.tokens?.formatTokCompact ? Z.tokens.formatTokCompact(cnt) : String(cnt);
      let cntBadge;
      if (isGen) {
        cntBadge = h('span', { className: 'zs-chat-state-tag is-gen', textContent: 'Thinking' });
      } else if (isReady) {
        cntBadge = h('span', { className: 'zs-chat-state-tag is-ready', textContent: 'Ready' });
      } else if (isOtherTab) {
        cntBadge = h('span', { className: 'zs-chat-state-tag is-locked', title: 'Open in another browser tab', textContent: 'In tab' });
      } else {
        cntBadge = h('span', {
          className: 'zs-chat-nav-cnt',
          'data-chat-id': c.id,
          title: tokInfo && tokInfo.tokens !== null
            ? `${cnt.toLocaleString('en-US')} messages | ${tokInfo.exact ? '' : '~'}${tokInfo.tokens.toLocaleString('en-US')} tokens`
            : `${cnt.toLocaleString('en-US')} messages (loading token count...)`,
        },
          h('span', { className: 'zs-cnt-msgs', textContent: cntStr }),
          h('span', { className: 'zs-cnt-sep', textContent: '|' }),
          h('span', { className: 'zs-cnt-toks', textContent: tokStr })
        );
      }

      const startRenameChat = () => {
        hidePreviewNow();
        confirmingDeleteChatId = null;
        confirmingDeletePromptId = null;
        confirmingDeleteFolderKey = null;
        renamingChatId = c.id;
        renderChatsList();
      };

      const trailNode = isRenaming
        ? h('div', { className: 'zs-nav-trail' },
            h('button', {
              type: 'button',
              className: 'zs-nav-act save',
              title: 'Save chat name',
              onMousedown: (e) => { e.preventDefault(); e.stopPropagation(); },
              onClick: async (e) => {
                e.stopPropagation();
                await commitRenameFn?.();
              },
            }, makeSvg(ICONS.check, 14))
          )
        : h('div', { className: 'zs-nav-trail' },
            cntBadge,
            isConfirmDel
              ? h('div', { className: 'zs-nav-actions is-confirming' },
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act confirm-del',
                    title: store.chats.length <= 1 ? 'Confirm clear chat' : 'Confirm delete chat',
                    onClick: async (e) => {
                      e.stopPropagation();
                      confirmingDeleteChatId = null;
                      await deleteChatInteractive(c, true);
                    },
                  }, makeSvg(ICONS.trash, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act cancel-del',
                    title: 'Cancel',
                    onClick: (e) => {
                      e.stopPropagation();
                      confirmingDeleteChatId = null;
                      renderChatsList();
                    },
                  }, makeSvg(ICONS.close, 13))
                )
              : h('div', { className: 'zs-nav-actions' },
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act' + (c.starred ? ' is-starred' : ''),
                    title: c.starred ? 'Remove from Favorites' : 'Add to Favorites (★)',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      Z.db?.toggleItemStar?.('chat', c.id);
                    },
                  }, makeSvg(c.starred ? ICONS.star : ICONS.starOutline, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Move to folder...',
                    onClick: (e) => {
                      e.stopPropagation();
                      openTreeActionMenu({ kind: 'chat', item: c, anchorEl: e.currentTarget, onEdit: startRenameChat });
                    },
                  }, makeSvg(ICONS.moveFolder, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Duplicate chat',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      Z.io?.duplicateChat?.(c.id);
                    },
                  }, makeSvg(ICONS.copy, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Rename chat',
                    onClick: (e) => {
                      e.stopPropagation();
                      startRenameChat();
                    },
                  }, makeSvg(ICONS.edit, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Export chat (.zip / .md)',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      if (Z.io?.exportSingleChat) Z.io.exportSingleChat(c.id);
                      else Z.io?.exportChatMarkdown?.(c.id);
                    },
                  }, makeSvg(ICONS.download, 13)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act danger',
                    title: 'Delete chat',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      confirmingDeleteChatId = c.id;
                      const hadPr = confirmingDeletePromptId !== null;
                      confirmingDeletePromptId = null;
                      confirmingDeleteFolderKey = null;
                      renderChatsList();
                      if (hadPr) renderPromptsList();
                    },
                  }, makeSvg(ICONS.trash, 13))
                )
          );

      const onRowClick = () => {
        if (renamingChatId === c.id) return;
        if (confirmingDeleteChatId === c.id) {
          confirmingDeleteChatId = null;
          renderChatsList();
          return;
        }
        hidePreviewNow();
        if (q) {
          const firstHit = match.hits?.[0] || null;
          openSearchResult(c.id, firstHit?.msgId || null, 0, Boolean(firstHit?.inThought));
        } else {
          Z.db.selectChat(c.id, null);
        }
      };
      const onRowEnter = (e) => {
        if (renamingChatId === c.id) return;
        const targetEl = e.currentTarget;
        hoveredChatId = c.id;
        showSidePreview(targetEl, 'right', () => buildChatPreviewNodes(c, cnt, q, match));
        if (!store.bodies.has(c.id)) {
          Z.db.loadChatBody(c.id).then((msgs) => {
            if (hoveredChatId === c.id && targetEl.isConnected) {
              showSidePreview(targetEl, 'right', () => buildChatPreviewNodes(c, msgs.length, q, Z.db.findChatMatch(c, q, { exact: exactSearch, caseSensitive: caseSearch })));
            }
          }).catch(() => {});
        }
      };
      const onRowContext = (e) => {
        if (renamingChatId === c.id) return;
        e.preventDefault();
        e.stopPropagation();
        openTreeActionMenu({ kind: 'chat', item: c, x: e.clientX, y: e.clientY, isContext: true, onEdit: startRenameChat });
      };
      const baseCls = (subNode ? 'zs-chat-nav-item has-search-sub' : 'zs-chat-nav-item')
        + (active ? ' active' : '')
        + (isRenaming ? ' editing' : '')
        + (isConfirmDel ? ' confirming-del' : '')
        + (isOtherTab ? ' is-other-tab' : '');

      const row = subNode
        ? h('div', {
            className: baseCls,
            'data-chat-id': c.id,
            onClick: onRowClick,
            onPointerenter: onRowEnter,
            onPointerleave: scheduleHidePreview,
            onContextmenu: onRowContext,
          },
            h('div', { className: 'zs-chat-nav-top' }, titleNode, trailNode),
            subNode
          )
        : h('div', {
            className: baseCls,
            'data-chat-id': c.id,
            onClick: onRowClick,
            onPointerenter: onRowEnter,
            onPointerleave: scheduleHidePreview,
            onContextmenu: onRowContext,
          },
            h('div', { className: 'zs-chat-nav-main' }, titleNode),
            trailNode
          );
      setupTreeItemDrag(row, 'chat', c, () => uiRefs?.chatsListBox, () => renamingChatId === c.id);
      out.push(row);

      if (isExpandedHits) {
        const hitListEl = h('div', { className: 'zs-chat-hits-list' });
        const maxShow = Math.min(flatOccs.length, 150);
        for (let hi = 0; hi < maxShow; hi++) {
          const occ = flatOccs[hi];
          const txtEl = h('span', { className: 'zs-chat-hit-txt' });
          appendMarkedSnippet(txtEl, occ.text, occ.start, occ.len, 10);
          const roleTag = `${occ.role === 'user' ? 'User' : `Model${occ.abSide ? ' ' + occ.abSide : ''}`} #${occ.msgIdx + 1}${occ.inThought ? ' · Th' : ''}`;
          hitListEl.appendChild(h('button', {
            type: 'button',
            className: 'zs-chat-hit-item',
            title: `Jump to ${roleTag}`,
            onClick: (e) => {
              e.stopPropagation();
              hidePreviewNow();
              openSearchResult(c.id, occ.msgId, occ.occIdxInSource, occ.inThought);
            },
          },
            h('span', { className: 'zs-chat-hit-role' + (occ.role === 'user' ? ' is-user' : ''), textContent: roleTag }),
            txtEl
          ));
        }
        if (flatOccs.length > maxShow) {
          hitListEl.appendChild(h('div', {
            className: 'zs-chat-nav-sub',
            textContent: `... +${flatOccs.length - maxShow} more (use ▲ / ▼ inside chat)`,
          }));
        }
        out.push(hitListEl);
        if (revealTargetId && revealTargetId === c.id) revealHitListEl = hitListEl;
      }
      return out;
    };

    const buckets = buildFolderTreeBuckets('chat', entries, e => e.chat);
    const qRx = q && Z.db?.buildSearchRegex ? Z.db.buildSearchRegex(q, exactSearch, caseSearch) : null;
    const renderFolderItem = (f) => {
      const fEntries = buckets.byFolder.get(f.id) || [];
      const titleHit = Boolean(q && qRx && (Z.db.collectRegexHitsInText?.(f.title || '', qRx)?.length || 0) > 0);
      if (q && fEntries.length === 0 && !titleHit) return null;
      const childNodes = [];
      for (const e of fEntries) childNodes.push(...buildChatItemNodes(e));
      const allCount = store.chats.filter(x => x && x.folderId === f.id).length;
      return buildFolderBlock({
        kind: 'chat',
        folder: f,
        childNodes,
        totalCount: q ? fEntries.length : allCount,
        isForcedOpen: Boolean(q && fEntries.length > 0),
        queryText: q,
        exactSearch,
        caseSearch,
        onRenameFocus: (inp) => { renameFocusTarget = inp; },
      });
    };

    const nodes = [makeRootDropStrip('chat')];
    for (const f of buckets.starredFolders) { const fn = renderFolderItem(f); if (fn) nodes.push(fn); }
    for (const e of buckets.starredRoot) nodes.push(...buildChatItemNodes(e));
    for (const f of buckets.normalFolders) { const fn = renderFolderItem(f); if (fn) nodes.push(fn); }
    for (const e of buckets.normalRoot) nodes.push(...buildChatItemNodes(e));

    uiRefs.chatsListBox.replaceChildren(...nodes);
    if (keepScroll && uiRefs.chatsListBox.scrollTop !== prevScrollTop) {
      uiRefs.chatsListBox.scrollTop = prevScrollTop;
    }
    if (revealHitListEl?.isConnected) {
      try { revealHitListEl.scrollIntoView({ block: 'nearest' }); } catch (_) {}
    }
    if (renameFocusTarget) {
      requestAnimationFrame(() => {
        if (!renameFocusTarget.isConnected) return;
        try { renameFocusTarget.focus({ preventScroll: true }); } catch (_) { renameFocusTarget.focus(); }
        renameFocusTarget.select();
      });
    }
  }

  function getFirstLinePreview(text) {
    const lines = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    return lines[0] || '';
  }

  function openNamedTextEditorModal(item, opts = {}) {
    const isSnip = opts.kind === 'snippet';
    const isNewSnip = Boolean(isSnip && opts.isNew);
    if (!item && !isNewSnip) return;
    hidePreviewNow();
    const store = Z.db.store;
    const host = document.getElementById('__zero_root') || document.body;
    const existing = document.querySelector('.zs-prompt-modal-backdrop');
    if (existing) existing.remove();

    let settled = false;
    const closeModal = () => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      Z.uiState.editingPromptId = null;
      Z.uiState.editingSnippetId = null;
    };

    const draftItem = item || {
      id: uid('sn'),
      title: `Snippet ${(Z.db.getSnippets?.().length || 0) + 1}`,
      text: '',
    };

    const titleIn = h('input', {
      className: 'zs-prompt-modal-title',
      value: draftItem.title || '',
      placeholder: isSnip ? 'Snippet / idea name...' : 'Prompt name...',
    });
    const footMetaEl = h('span', {
      textContent: isSnip
        ? `Quick snippet · ${(draftItem.text || '').length} chars`
        : 'Full-screen prompt editor',
    });
    const syncBodyCount = () => {
      if (!isSnip) return;
      const len = (bodyTa.value || '').length;
      footMetaEl.textContent = len >= 10000
        ? `Quick snippet · ${(len / 1000).toFixed(1)}K chars`
        : `Quick snippet · ${len} chars`;
    };
    const bodyTa = h('textarea', {
      className: 'zs-prompt-modal-ta',
      value: draftItem.text || '',
      placeholder: isSnip ? 'Text, idea, or template to insert at cursor...' : 'System instruction text...',
      onInput: syncBodyCount,
    });

    const saveAndClose = async () => {
      const nextTitle = titleIn.value.trim() || 'Untitled';
      const nextText = bodyTa.value;
      if (isSnip) {
        if (isNewSnip || !Z.db.getSnippets?.().some(s => s.id === draftItem.id)) {
          Z.db.addSnippet({ id: draftItem.id, title: nextTitle, text: nextText });
        } else {
          Z.db.updateSnippet(draftItem.id, { title: nextTitle, text: nextText });
        }
        closeModal();
        return;
      }
      draftItem.title = nextTitle;
      draftItem.text = nextText;
      draftItem.updatedAt = Date.now();
      await Z.db.markPromptDirty(draftItem.id, true);
      closeModal();
      renderPromptsList();
    };

    const delBtn = isNewSnip ? null : h('button', {
      type: 'button',
      className: 'zs-pill-btn',
      style: 'color:#f28b82; border-color:rgba(242,139,130,0.4);',
      onClick: async () => {
        const label = isSnip ? 'snippet' : 'prompt';
        const ok = await Z.confirm({
          title: `Delete ${label}?`,
          message: `Are you sure you want to delete "${titleIn.value.trim() || draftItem.title || 'Untitled'}"?`,
          confirmLabel: 'Delete',
          danger: true,
        });
        if (!ok) return;
        if (isSnip) {
          Z.db.deleteSnippet(draftItem.id);
          closeModal();
          return;
        }
        const idx = store.prompts.findIndex(x => x.id === draftItem.id);
        if (idx >= 0) store.prompts.splice(idx, 1);
        await Z.db.deletePromptRecord(draftItem.id);
        for (const ch of store.chats) {
          if (ch.systemPromptId === draftItem.id) {
            ch.systemPromptId = null;
            Z.db.markChatDirty(ch.id);
          }
        }
        if (store.prefs.activeSystemId === draftItem.id) {
          store.prefs.activeSystemId = null;
          Z.db.markPrefsDirty(true);
        }
        closeModal();
        renderPromptsList();
        Z.tokens?.scheduleTokenRefresh?.(true);
      },
    }, makeSvg(ICONS.trash, 15), 'Delete');

    const cancelBtn = h('button', {
      type: 'button',
      className: 'zs-pill-btn',
      textContent: 'Cancel',
      onClick: closeModal,
    });

    const saveBtn = h('button', {
      type: 'button',
      className: 'zs-pill-btn primary',
      textContent: 'Save',
      onClick: saveAndClose,
    });

    const onKey = (e) => {
      if (document.querySelector('.zs-confirm-backdrop')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        saveAndClose();
      }
    };

    const expModalBtn = isNewSnip ? null : h('button', {
      type: 'button',
      className: 'zs-pill-btn',
      title: isSnip ? 'Export snippet (.md)' : 'Export prompt (.md)',
      onClick: () => (isSnip ? Z.io?.exportSnippetMarkdown?.(draftItem.id) : Z.io?.exportPromptMarkdown?.(draftItem.id)),
    }, makeSvg(ICONS.download, 15), 'Export');

    const modal = h('div', {
      className: 'zs-prompt-modal',
      onClick: (e) => e.stopPropagation(),
    },
      h('div', { className: 'zs-prompt-modal-head' }, titleIn, expModalBtn, delBtn, cancelBtn, saveBtn),
      bodyTa,
      h('div', { className: 'zs-prompt-modal-foot' },
        footMetaEl,
        h('span', { textContent: 'Ctrl+Enter — save · Esc — cancel' })
      )
    );

    const backdrop = h('div', {
      className: 'zs-prompt-modal-backdrop',
      onClick: closeModal,
    }, modal);

    if (isSnip) Z.uiState.editingSnippetId = draftItem.id;
    else Z.uiState.editingPromptId = draftItem.id;
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
    requestAnimationFrame(() => (isNewSnip ? titleIn : bodyTa).focus());
  }

  function openPromptEditorModal(p) {
    openNamedTextEditorModal(p, { kind: 'prompt' });
  }

  function openSnippetEditorModal(sn, isNew = false) {
    openNamedTextEditorModal(sn, { kind: 'snippet', isNew });
  }

  const TEXT_EXT_RE = /\.(?:txt|md|markdown|json|jsonc|jsonl|js|mjs|cjs|jsx|ts|tsx|py|pyw|java|kt|kts|scala|groovy|gradle|c|h|cc|cpp|cxx|hpp|hh|cs|go|rs|rb|php|swift|lua|r|sql|sh|bash|zsh|ps1|bat|cmd|html|htm|css|scss|sass|less|svg|xml|yaml|yml|toml|ini|cfg|conf|env|properties|log|csv|tsv|gitignore|dockerfile|makefile|user\.js)$/i;
  const TEXT_MIME_SET = new Set([
    'application/json', 'application/ld+json', 'application/javascript', 'application/x-javascript',
    'application/typescript', 'application/xml', 'application/yaml', 'application/x-yaml',
    'application/x-sh', 'application/sql', 'application/toml', 'application/csv',
    'application/vnd.google-apps.script',
  ]);

  async function deleteChatInteractive(c, skipConfirm = false) {
    const store = Z.db?.store;
    if (!c || !store) return false;
    const isOnly = store.chats.length <= 1;
    if (!skipConfirm) {
      const ok = await Z.confirm({
        title: isOnly ? 'Clear chat?' : 'Delete chat?',
        message: isOnly
          ? `"${c.title || 'Untitled'}" is the only chat. Clear all messages in it?`
          : `Permanently delete chat "${c.title || 'Untitled'}"?`,
        confirmLabel: isOnly ? 'Clear' : 'Delete',
        danger: true,
      });
      if (!ok) return false;
    }

    if (Z.rpc?.isChatGenerating?.(c.id)) Z.rpc.stopGeneration(c.id);
    if (isOnly) {
      c.title = 'New chat';
      c.updatedAt = Date.now();
      c.messageCount = 0;
      c.previewText = '';
      c.previewRole = '';
      store.bodies.set(c.id, []);
      await Z.db.setChatDraft?.(c.id, '', true);
      await Z.db.setDraftAttachments?.(c.id, [], true);
      loadedDraftChatId = null;
      await Z.db.markChatDirty(c.id, true);
      renderAll();
    } else {
      const idx = store.chats.findIndex(x => x.id === c.id);
      if (idx >= 0) store.chats.splice(idx, 1);
      await Z.db.deleteChatRecord(c.id);
      if (store.prefs.activeChatId === c.id) {
        let nextId = store.chats[0]?.id;
        for (const alt of store.chats) {
          if (!Z.db.hasRemoteClaimSync?.(alt.id) && await Z.db.acquireChatLock?.(alt.id)) {
            nextId = alt.id;
            break;
          }
        }
        if (nextId) {
          store.prefs.activeChatId = nextId;
          Z.db.syncActivePromptFromChat?.(store.chats.find(x => x.id === nextId));
          Z.db.markPrefsDirty(true);
          await Z.db.loadChatBody(nextId);
        }
      }
      renderAll();
    }
    return true;
  }

  async function deletePromptInteractive(p, skipConfirm = false) {
    const store = Z.db?.store;
    if (!p || !store) return false;
    if (!skipConfirm) {
      const ok = await Z.confirm({
        title: 'Delete prompt?',
        message: `Are you sure you want to delete "${p.title || 'Untitled'}"?`,
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!ok) return false;
    }
    const idx = store.prompts.findIndex(x => x.id === p.id);
    if (idx >= 0) store.prompts.splice(idx, 1);
    await Z.db.deletePromptRecord(p.id);
    for (const ch of store.chats) {
      if (ch.systemPromptId === p.id) {
        ch.systemPromptId = null;
        Z.db.markChatDirty(ch.id);
      }
    }
    if (store.prefs.activeSystemId === p.id) {
      store.prefs.activeSystemId = null;
      Z.db.markPrefsDirty(true);
    }
    renderPromptsList();
    Z.tokens?.scheduleTokenRefresh?.(true);
    return true;
  }

  const AUDIO_EXT_MIME_MAP = {
    mp3: 'audio/mpeg',
    flac: 'audio/flac',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    weba: 'audio/webm',
    webm: 'audio/webm',
    aiff: 'audio/aiff',
    aif: 'audio/aiff',
    wma: 'audio/x-ms-wma',
  };

  function resolveAudioMimeType(name, rawMime) {
    const clean = String(rawMime || '').toLowerCase().split(';')[0].trim();
    if (clean === 'audio/mp3' || clean === 'audio/x-mp3') return 'audio/mpeg';
    if (clean === 'audio/x-flac') return 'audio/flac';
    if (clean === 'audio/x-wav' || clean === 'audio/wave') return 'audio/wav';
    if (clean && clean !== 'application/octet-stream') return clean;
    const m = String(name || '').trim().match(/\.([a-z0-9]{2,5})$/i);
    if (m && AUDIO_EXT_MIME_MAP[m[1].toLowerCase()]) return AUDIO_EXT_MIME_MAP[m[1].toLowerCase()];
    return 'audio/mpeg';
  }

  function isTextFileObj(file) {
    if (!file) return false;
    const mime = String(file.type || '').toLowerCase().split(';')[0].trim();
    if (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/') || mime === 'application/pdf') return false;
    if (mime.startsWith('text/') || TEXT_MIME_SET.has(mime)) return true;
    return TEXT_EXT_RE.test(String(file.name || ''));
  }

  function formatStorageBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${n} B`;
  }

  async function resolveAttachmentBlob(att) {
    if (!att) return null;
    if (att.blob) return att.blob;
    if (att.kind === 'text') {
      return new Blob([String(att.text ?? '')], { type: att.mimeType || 'text/plain;charset=utf-8' });
    }
    if (att.mediaId) {
      const rec = await Z.db?.getMediaRecord?.(att.mediaId);
      if (rec?.blob) return rec.blob;
    }
    if (att.driveId && Z.rpc?.downloadDriveBlob) {
      Z.io?.showToast?.(`Downloading "${att.name || 'file'}" (${formatStorageBytes(att.size)}) from Google Drive...`, 4500);
      try {
        const blob = await Z.rpc.downloadDriveBlob(att.driveId);
        if (blob) return blob;
      } catch (_) {}
    }
    return null;
  }

  async function downloadAttachmentObj(att) {
    if (!att) return;
    if (att.mediaId && Number(att.size) > 5 * 1024 * 1024) {
      Z.io?.showToast?.(`Preparing download (${formatStorageBytes(att.size)})...`, 1800);
    }
    const blob = await resolveAttachmentBlob(att);
    if (!blob) {
      Z.io?.showToast?.('File data is no longer stored locally or on Drive');
      return;
    }
    Z.dom.triggerBlobDownload?.(blob, att.name || 'attachment');
  }

  async function useAttachmentAsChatBg(att) {
    if (!att || att.kind !== 'image') return;
    let blob = att.blob || null;
    if (!blob && att.mediaId) blob = (await Z.db?.getMediaRecord?.(att.mediaId))?.blob || null;
    if (!blob && att.driveId && Z.rpc?.downloadDriveBlob) {
      Z.io?.showToast?.('Downloading image from Google Drive...');
      try { blob = await Z.rpc.downloadDriveBlob(att.driveId); } catch (_) {}
    }
    if (!blob) {
      Z.io?.showToast?.('Image data unavailable for background');
      return;
    }
    const rec = await Z.db.saveChatBg(blob, att.name || 'Chat Background');
    if (rec) {
      await Z.db.setChatBgForChat?.(rec.id);
      renderStudioPopover();
      Z.io?.showToast?.(`Applied wallpaper to current chat: ${rec.name}`);
    }
  }

  async function openImageLightbox(att) {
    if (!att) return;
    if (att.kind === 'youtube') {
      const host = document.getElementById('__zero_root') || document.body;
      if (!host) return;
      document.querySelector('.zs-lightbox-backdrop')?.remove();
      const ytId = att.youtubeId || Z.dom.parseYouTubeUrlInfo?.(att.url || '', true)?.videoId || '';
      const embedUrl = Z.dom.buildYouTubeEmbedUrl?.(ytId, att.startSec, att.endSec) || '';
      if (!embedUrl) {
        Z.io?.showToast?.('Invalid YouTube URL');
        return;
      }
      const close = () => {
        document.removeEventListener('keydown', onKey, true);
        backdrop.remove();
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      };
      const range = Z.dom.formatMediaRangeLabel?.(att.startSec, att.endSec) || '';
      const bar = h('div', { className: 'zs-lightbox-bar', onClick: (e) => e.stopPropagation() },
        h('div', { style: 'display:flex; align-items:center; gap:8px; min-width:0;' },
          h('span', { style: 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:500;', textContent: `${att.name || `YouTube · ${ytId}`}${range ? ` (${range})` : ''}` }),
          h('span', { className: 'zs-src-badge is-local', textContent: 'YouTube' })
        ),
        h('div', { style: 'display:inline-flex; gap:6px; flex-shrink:0;' },
          h('a', {
            className: 'zs-pill-btn',
            href: att.url || `https://www.youtube.com/watch?v=${ytId}`,
            target: '_blank',
            rel: 'noopener noreferrer',
          }, makeSvg(ICONS.openExt || ICONS.arrowRight, 14), 'Open Tab'),
          h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Close', onClick: close })
        )
      );
      const frame = h('iframe', {
        className: 'zs-lightbox-yt',
        src: embedUrl,
        title: att.name || 'YouTube preview',
        allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
        allowFullscreen: true,
        onClick: (e) => e.stopPropagation(),
      });
      const backdrop = h('div', { className: 'zs-lightbox-backdrop', onClick: close }, bar, frame);
      document.addEventListener('keydown', onKey, true);
      host.appendChild(backdrop);
      return;
    }

    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    document.querySelector('.zs-lightbox-backdrop')?.remove();

    const isPdf = att.kind === 'pdf';
    const isVideo = att.kind === 'video';
    const isAudio = att.kind === 'audio';
    let src = '';
    if (isPdf) {
      src = att.coverUrl || (await Z.pdf?.ensurePdfCoverUrl?.(att)) || '';
    } else {
      src = att.previewUrl || (att.mediaId ? Z.db?.getCachedMediaUrl?.(att.mediaId) : '');
      if (!src && att.mediaId) src = await Z.db?.ensureMediaUrl?.(att.mediaId);
      if (!src && att.driveId && Z.rpc?.downloadDriveBlob) {
        const noun = isVideo ? 'video' : (isAudio ? 'audio' : 'image');
        Z.io?.showToast?.(`Loading ${noun} from Drive...`);
        try {
          const blob = await Z.rpc.downloadDriveBlob(att.driveId);
          if (blob) {
            const rec = await Z.db.saveMediaBlob({ sha256: att.sha256, blob, mimeType: blob.type || att.mimeType, name: att.name, kind: isVideo ? 'video' : (isAudio ? 'audio' : 'image') });
            if (rec) {
              att.mediaId = rec.id;
              src = await Z.db.ensureMediaUrl(rec.id);
            }
          }
        } catch (_) {}
      }
    }
    if (!src) {
      if (isPdf) downloadAttachmentObj(att);
      else Z.io?.showToast?.(`${isVideo ? 'Video' : (isAudio ? 'Audio' : 'Image')} preview unavailable`);
      return;
    }

    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    const rightBtns = [];
    if (!isPdf && !isVideo && !isAudio) {
      rightBtns.push(h('button', { type: 'button', className: 'zs-pill-btn', onClick: () => Z.imageGen?.useAttachmentAsStyleRef?.(att) }, makeSvg(ICONS.palette, 14), 'Style Ref'));
      rightBtns.push(h('button', { type: 'button', className: 'zs-pill-btn', onClick: () => useAttachmentAsChatBg(att) }, makeSvg(ICONS.image, 14), 'Make BG'));
    }
    rightBtns.push(
      h('button', { type: 'button', className: 'zs-pill-btn', onClick: () => downloadAttachmentObj(att) }, makeSvg(ICONS.download, 14), 'Download'),
      h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Close', onClick: close })
    );
    const metaLbl = isVideo ? (Z.dom.formatMediaMetaLabel?.(att.startSec, att.endSec, att.fps) || '') : '';
    const bar = h('div', { className: 'zs-lightbox-bar', onClick: (e) => e.stopPropagation() },
      h('div', { style: 'display:flex; align-items:center; gap:8px; min-width:0;' },
        h('span', { style: 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:500;', textContent: `${att.name || (isPdf ? 'PDF' : (isVideo ? 'Video' : (isAudio ? 'Audio' : 'Image')))}${isPdf && att.pageCount ? ` (${att.pageCount} pages · Page 1 preview)` : ''}${metaLbl ? ` · ${metaLbl}` : ''}` }),
        h('span', { className: 'zs-src-badge ' + (att.driveId ? 'is-drive' : 'is-local'), textContent: att.driveId ? 'Drive' : 'Local' })
      ),
      h('div', { style: 'display:inline-flex; gap:6px; flex-shrink:0;' }, ...rightBtns)
    );
    let mediaEl;
    if (isAudio) {
      mediaEl = h('audio', {
        className: 'zs-lightbox-audio',
        src,
        controls: true,
        autoplay: true,
        onClick: (e) => e.stopPropagation(),
      });
    } else if (isVideo) {
      mediaEl = h('video', {
        className: 'zs-lightbox-img',
        src,
        controls: true,
        autoplay: true,
        playsinline: true,
        onClick: (e) => e.stopPropagation(),
      });
      if (att.startSec != null && Number(att.startSec) > 0) {
        mediaEl.addEventListener('loadedmetadata', () => {
          try { mediaEl.currentTime = Number(att.startSec); } catch (_) {}
        }, { once: true });
      }
    } else {
      mediaEl = h('img', { className: 'zs-lightbox-img', src, alt: att.name || 'Preview', onClick: (e) => e.stopPropagation() });
    }
    const backdrop = h('div', { className: 'zs-lightbox-backdrop', onClick: close }, bar, mediaEl);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
  }

  function buildFpsFieldControl(initFpsVal, onAnyChange) {
    const fpsInp = h('input', {
      type: 'number',
      min: '1',
      max: '24',
      step: '1',
      className: 'zs-input',
      value: initFpsVal ? String(initFpsVal) : '',
      placeholder: 'Auto (1)',
      style: 'width: 96px; flex-shrink: 0; text-align: center;',
    });
    const chips = [
      { lbl: 'Auto', val: '' },
      { lbl: '1', val: '1' },
      { lbl: '2', val: '2' },
      { lbl: '5', val: '5' },
      { lbl: '10', val: '10' },
      { lbl: '24', val: '24' },
    ];
    let chipBtns = [];
    const syncChips = () => {
      const cur = String(fpsInp.value || '').trim();
      chips.forEach((c, idx) => chipBtns[idx]?.classList.toggle('is-active', c.val === cur));
    };
    chipBtns = chips.map(c => h('button', {
      type: 'button',
      className: 'zs-fps-chip',
      textContent: c.lbl,
      onClick: () => {
        fpsInp.value = c.val;
        syncChips();
        onAnyChange?.();
      },
    }));
    fpsInp.addEventListener('input', () => { syncChips(); onAnyChange?.(); });
    syncChips();
    const wrapEl = h('div', { style: 'display:flex; flex-direction:column; gap:4px;' },
      h('label', { style: 'font-size:11.5px; color:var(--ais-muted, #9aa0a6);', textContent: 'Video FPS (1-24, optional - default 1 fps)' }),
      h('div', { className: 'zs-fps-row' },
        fpsInp,
        h('div', { className: 'zs-fps-presets' }, ...chipBtns)
      )
    );
    return { wrapEl, fpsInp, syncChips };
  }

  async function addYouTubeAttachment(info, customName = '') {
    await Z.db.initDb();
    const cid = Z.db.store.prefs.activeChatId;
    if (!cid || !info?.videoId) return null;
    const cur = [...(Z.db.getDraftAttachments?.(cid) || [])];
    const sVal = (info.startSec != null && Number.isFinite(Number(info.startSec)) && Number(info.startSec) >= 0) ? Math.round(Number(info.startSec)) : undefined;
    const eVal = (info.endSec != null && Number.isFinite(Number(info.endSec)) && Number(info.endSec) > 0) ? Math.round(Number(info.endSec)) : undefined;
    const fVal = (info.fps != null && Number.isFinite(Number(info.fps)) && Number(info.fps) >= 1 && Number(info.fps) <= 24) ? Math.round(Number(info.fps)) : undefined;
    const dup = cur.find(a => a && a.kind === 'youtube' && a.youtubeId === info.videoId && (a.startSec ?? undefined) === sVal && (a.endSec ?? undefined) === eVal && (a.fps ?? undefined) === fVal);
    if (dup) {
      Z.io?.showToast?.('YouTube video already attached');
      return dup;
    }
    const att = {
      id: uid('att'),
      kind: 'youtube',
      youtubeId: info.videoId,
      url: info.url || `https://www.youtube.com/watch?v=${info.videoId}`,
      name: String(customName || '').trim() || `YouTube · ${info.videoId}`,
      mimeType: 'video/youtube',
      size: 0,
    };
    if (sVal !== undefined) att.startSec = sVal;
    if (eVal !== undefined) att.endSec = eVal;
    if (fVal !== undefined) att.fps = fVal;
    cur.push(att);
    await Z.db.setDraftAttachments?.(cid, cur, true);
    renderComposerAttachments();
    Z.tokens?.scheduleDraftTokenRefresh?.();
    Z.tokens?.scheduleTokenRefresh?.(true);
    return att;
  }

  function openYouTubeAttachModal(existingAtt = null, opts = {}) {
    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    document.querySelector('.zs-yt-modal-backdrop')?.remove();

    const isEdit = Boolean(existingAtt && existingAtt.kind === 'youtube');
    const initUrl = isEdit ? (existingAtt.url || (existingAtt.youtubeId ? `https://www.youtube.com/watch?v=${existingAtt.youtubeId}` : '')) : '';
    const initStart = (isEdit && existingAtt.startSec != null) ? (Z.dom.formatTimecodeSec?.(existingAtt.startSec) ?? String(existingAtt.startSec)) : '';
    const initEnd = (isEdit && existingAtt.endSec != null) ? (Z.dom.formatTimecodeSec?.(existingAtt.endSec) ?? String(existingAtt.endSec)) : '';
    const initFps = (isEdit && existingAtt.fps != null) ? existingAtt.fps : '';

    const urlInp = h('input', {
      type: 'text',
      className: 'zs-input',
      value: initUrl,
      placeholder: 'https://www.youtube.com/watch?v=... or youtu.be/...',
      style: 'width:100%; box-sizing:border-box;',
    });
    const labelInp = h('input', {
      type: 'text',
      className: 'zs-input',
      value: isEdit ? (existingAtt.name || '') : '',
      placeholder: 'Optional title / label',
      style: 'width:100%; box-sizing:border-box;',
    });
    const startInp = h('input', {
      type: 'text',
      className: 'zs-input',
      value: initStart,
      placeholder: 'e.g. 0:15 or 90',
      style: 'width:100%; box-sizing:border-box;',
    });
    const endInp = h('input', {
      type: 'text',
      className: 'zs-input',
      value: initEnd,
      placeholder: 'e.g. 1:45 or 105',
      style: 'width:100%; box-sizing:border-box;',
    });
    const prevBox = h('div', { className: 'zs-yt-modal-prev' });
    const errEl = h('div', { className: 'zs-yt-tc-err' });
    const { wrapEl: fpsWrapEl, fpsInp } = buildFpsFieldControl(initFps, () => syncPreview(false));

    let tcTouched = Boolean(initStart || initEnd);
    const syncPreview = (fromUrlEdit = false) => {
      errEl.textContent = '';
      const info = Z.dom.parseYouTubeUrlInfo?.(urlInp.value, true);
      if (fromUrlEdit && info && !tcTouched) {
        if (info.startSec != null) startInp.value = Z.dom.formatTimecodeSec?.(info.startSec) || String(info.startSec);
        if (info.endSec != null) endInp.value = Z.dom.formatTimecodeSec?.(info.endSec) || String(info.endSec);
      }
      if (!info) {
        prevBox.replaceChildren(
          makeSvg(ICONS.youtube, 24),
          h('div', { style: 'font-size:12px; color:var(--ais-muted, #9aa0a6);', textContent: 'Paste a YouTube watch, youtu.be, Shorts, or Live link (or 11-char video ID).' })
        );
        return null;
      }
      const thumbUrl = Z.dom.buildYouTubeThumbUrl?.(info.videoId) || '';
      const sParsed = Z.dom.parseTimecodeInput?.(startInp.value) || { ok: true, sec: null };
      const eParsed = Z.dom.parseTimecodeInput?.(endInp.value) || { ok: true, sec: null };
      const fParsed = Z.dom.parseFpsInput?.(fpsInp.value) || { ok: true, fps: null };
      const metaStr = Z.dom.formatMediaMetaLabel?.(
        sParsed.ok ? sParsed.sec : null,
        eParsed.ok ? eParsed.sec : null,
        fParsed.ok ? fParsed.fps : null
      ) || '';
      prevBox.replaceChildren(
        thumbUrl ? h('img', { className: 'zs-yt-modal-thumb', src: thumbUrl, alt: info.videoId }) : makeSvg(ICONS.youtube, 24),
        h('div', { style: 'display:flex; flex-direction:column; gap:3px; min-width:0; flex:1 1 auto;' },
          h('div', { style: 'font-size:12.5px; font-weight:600; color:var(--ais-text, #e3e3e3); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;', textContent: `Video ID: ${info.videoId}` }),
          h('div', { style: 'font-size:11px; color:var(--ais-muted, #9aa0a6);', textContent: metaStr ? `Metadata: ${metaStr} (zero Google Drive storage)` : 'Full video sent (zero Google Drive storage)' })
        )
      );
      return info;
    };

    urlInp.addEventListener('input', () => syncPreview(true));
    startInp.addEventListener('input', () => { tcTouched = true; syncPreview(false); });
    endInp.addEventListener('input', () => { tcTouched = true; syncPreview(false); });
    syncPreview(false);

    const closeModal = () => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const saveAndClose = async () => {
      const info = Z.dom.parseYouTubeUrlInfo?.(urlInp.value, true);
      if (!info) {
        errEl.textContent = 'Enter a valid YouTube URL or 11-character video ID.';
        urlInp.focus();
        return;
      }
      const sParsed = Z.dom.parseTimecodeInput?.(startInp.value) || { ok: true, sec: null };
      const eParsed = Z.dom.parseTimecodeInput?.(endInp.value) || { ok: true, sec: null };
      const fParsed = Z.dom.parseFpsInput?.(fpsInp.value) || { ok: true, fps: null };
      if (!sParsed.ok) { errEl.textContent = 'Invalid start timecode (use e.g. 90, 1:30, or 1:02:03).'; startInp.focus(); return; }
      if (!eParsed.ok) { errEl.textContent = 'Invalid end timecode (use e.g. 120, 2:00, or 1:05:00).'; endInp.focus(); return; }
      if (!fParsed.ok) { errEl.textContent = 'FPS must be a whole number between 1 and 24 (or empty for Auto).'; fpsInp.focus(); return; }
      const sSec = sParsed.sec;
      const eSec = eParsed.sec;
      const fVal = fParsed.fps;
      if (eSec !== null && eSec <= 0) { errEl.textContent = 'End timecode must be greater than 0.'; endInp.focus(); return; }
      if (sSec !== null && eSec !== null && eSec <= sSec) { errEl.textContent = 'End timecode must be strictly greater than start timecode.'; endInp.focus(); return; }

      const customLbl = labelInp.value.trim();
      if (isEdit && existingAtt) {
        const changedMedia = (existingAtt.youtubeId !== info.videoId)
          || ((existingAtt.startSec ?? null) !== sSec)
          || ((existingAtt.endSec ?? null) !== eSec)
          || ((existingAtt.fps ?? null) !== fVal);
        existingAtt.youtubeId = info.videoId;
        existingAtt.url = info.url;
        existingAtt.name = customLbl || `YouTube · ${info.videoId}`;
        if (sSec !== null) existingAtt.startSec = sSec; else delete existingAtt.startSec;
        if (eSec !== null) existingAtt.endSec = eSec; else delete existingAtt.endSec;
        if (fVal !== null) existingAtt.fps = fVal; else delete existingAtt.fps;
        if (changedMedia) {
          delete existingAtt.tokenCount;
          delete existingAtt.tokenExact;
          delete existingAtt.tokenTcSig;
          delete existingAtt._countErr;
        }
        closeModal();
        if (typeof opts.onSave === 'function') await opts.onSave(existingAtt);
        else {
          const cid = Z.db.store.prefs.activeChatId;
          if (cid) await Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
          renderComposerAttachments();
          Z.tokens?.scheduleDraftTokenRefresh?.();
          Z.tokens?.scheduleTokenRefresh?.(true);
        }
      } else {
        closeModal();
        await addYouTubeAttachment({ ...info, startSec: sSec, endSec: eSec, fps: fVal }, customLbl);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModal(); }
      else if (e.key === 'Enter' && e.target?.tagName === 'INPUT') { e.preventDefault(); e.stopPropagation(); saveAndClose(); }
    };

    const box = h('div', { className: 'zs-confirm-box', style: 'width: min(470px, 100%);', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-confirm-title', style: 'display:flex; align-items:center; gap:8px;' },
        makeSvg(ICONS.youtube, 19),
        h('span', { textContent: isEdit ? 'Edit YouTube video & metadata' : 'Attach YouTube video' })
      ),
      prevBox,
      h('div', { style: 'display:flex; flex-direction:column; gap:4px;' },
        h('label', { style: 'font-size:11.5px; color:var(--ais-muted, #9aa0a6);', textContent: 'YouTube URL' }),
        urlInp
      ),
      h('div', { className: 'zs-yt-tc-row' },
        h('div', { style: 'display:flex; flex-direction:column; gap:4px;' },
          h('label', { style: 'font-size:11.5px; color:var(--ais-muted, #9aa0a6);', textContent: 'Start timecode (optional)' }),
          startInp
        ),
        h('div', { style: 'display:flex; flex-direction:column; gap:4px;' },
          h('label', { style: 'font-size:11.5px; color:var(--ais-muted, #9aa0a6);', textContent: 'End timecode (optional)' }),
          endInp
        )
      ),
      fpsWrapEl,
      h('div', { style: 'display:flex; flex-direction:column; gap:4px;' },
        h('label', { style: 'font-size:11.5px; color:var(--ais-muted, #9aa0a6);', textContent: 'Custom label (optional)' }),
        labelInp
      ),
      errEl,
      h('div', { className: 'zs-confirm-actions' },
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Cancel', onClick: closeModal }),
        h('button', { type: 'button', className: 'zs-pill-btn primary', textContent: isEdit ? 'Save' : 'Attach', onClick: saveAndClose })
      )
    );
    const backdrop = h('div', { className: 'zs-confirm-backdrop zs-yt-modal-backdrop', onClick: closeModal }, box);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
    requestAnimationFrame(() => (isEdit ? startInp : urlInp).focus());
  }

  function openVideoTimecodeModal(att, opts = {}) {
    if (!att) return;
    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    document.querySelector('.zs-yt-modal-backdrop')?.remove();

    const initStart = att.startSec != null ? (Z.dom.formatTimecodeSec?.(att.startSec) ?? String(att.startSec)) : '';
    const initEnd = att.endSec != null ? (Z.dom.formatTimecodeSec?.(att.endSec) ?? String(att.endSec)) : '';
    const initFps = att.fps != null ? att.fps : '';
    const startInp = h('input', { type: 'text', className: 'zs-input', value: initStart, placeholder: 'e.g. 0:05 or 5', style: 'width:100%; box-sizing:border-box;' });
    const endInp = h('input', { type: 'text', className: 'zs-input', value: initEnd, placeholder: 'e.g. 0:45 or 45', style: 'width:100%; box-sizing:border-box;' });
    const errEl = h('div', { className: 'zs-yt-tc-err' });
    const { wrapEl: fpsWrapEl, fpsInp, syncChips } = buildFpsFieldControl(initFps, () => { errEl.textContent = ''; });

    const closeModal = () => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const saveAndClose = async () => {
      errEl.textContent = '';
      const sParsed = Z.dom.parseTimecodeInput?.(startInp.value) || { ok: true, sec: null };
      const eParsed = Z.dom.parseTimecodeInput?.(endInp.value) || { ok: true, sec: null };
      const fParsed = Z.dom.parseFpsInput?.(fpsInp.value) || { ok: true, fps: null };
      if (!sParsed.ok) { errEl.textContent = 'Invalid start timecode.'; startInp.focus(); return; }
      if (!eParsed.ok) { errEl.textContent = 'Invalid end timecode.'; endInp.focus(); return; }
      if (!fParsed.ok) { errEl.textContent = 'FPS must be a whole number between 1 and 24 (or empty for Auto).'; fpsInp.focus(); return; }
      if (eParsed.sec !== null && eParsed.sec <= 0) { errEl.textContent = 'End timecode must be > 0.'; endInp.focus(); return; }
      if (sParsed.sec !== null && eParsed.sec !== null && eParsed.sec <= sParsed.sec) {
        errEl.textContent = 'End timecode must be strictly greater than start.';
        endInp.focus();
        return;
      }
      const changed = ((att.startSec ?? null) !== sParsed.sec)
        || ((att.endSec ?? null) !== eParsed.sec)
        || ((att.fps ?? null) !== fParsed.fps);
      if (sParsed.sec !== null) att.startSec = sParsed.sec; else delete att.startSec;
      if (eParsed.sec !== null) att.endSec = eParsed.sec; else delete att.endSec;
      if (fParsed.fps !== null) att.fps = fParsed.fps; else delete att.fps;
      if (changed) {
        delete att.tokenTcSig;
      }
      closeModal();
      if (typeof opts.onSave === 'function') await opts.onSave(att);
      else {
        const cid = Z.db.store.prefs.activeChatId;
        if (cid) await Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
        renderComposerAttachments();
        Z.tokens?.scheduleDraftTokenRefresh?.();
        Z.tokens?.scheduleTokenRefresh?.(true);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModal(); }
      else if (e.key === 'Enter' && e.target?.tagName === 'INPUT') { e.preventDefault(); e.stopPropagation(); saveAndClose(); }
    };

    const durTxt = att.duration ? ` · Duration ${Z.dom.formatTimecodeSec?.(att.duration)}` : '';
    const box = h('div', { className: 'zs-confirm-box', style: 'width: min(440px, 100%);', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-confirm-title', style: 'display:flex; align-items:center; gap:8px;' },
        makeSvg(ICONS.video, 18),
        h('span', { textContent: 'Video clip timecodes & FPS' })
      ),
      h('div', { className: 'zs-confirm-msg', textContent: `${att.name || 'video'} (${formatStorageBytes(att.size)}${durTxt})\nOptional offsets & frame rate (1-24 fps) sent as videoMetadata to Gemini.` }),
      h('div', { className: 'zs-yt-tc-row' },
        h('div', { style: 'display:flex; flex-direction:column; gap:4px;' },
          h('label', { style: 'font-size:11.5px; color:var(--ais-muted, #9aa0a6);', textContent: 'Start (e.g. 0:10)' }),
          startInp
        ),
        h('div', { style: 'display:flex; flex-direction:column; gap:4px;' },
          h('label', { style: 'font-size:11.5px; color:var(--ais-muted, #9aa0a6);', textContent: 'End (e.g. 0:45)' }),
          endInp
        )
      ),
      fpsWrapEl,
      errEl,
      h('div', { className: 'zs-confirm-actions' },
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Clear', onClick: () => { startInp.value = ''; endInp.value = ''; fpsInp.value = ''; syncChips(); } }),
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Cancel', onClick: closeModal }),
        h('button', { type: 'button', className: 'zs-pill-btn primary', textContent: 'Save', onClick: saveAndClose })
      )
    );
    const backdrop = h('div', { className: 'zs-confirm-backdrop zs-yt-modal-backdrop', onClick: closeModal }, box);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
    requestAnimationFrame(() => startInp.focus());
  }

  function openTextAttachmentModal(att, opts = {}) {
    if (!att || att.kind !== 'text') return;
    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    document.querySelector('.zs-prompt-modal-backdrop')?.remove();

    const nameIn = h('input', {
      className: 'zs-prompt-modal-title-in',
      value: att.name || 'file.txt',
      placeholder: 'File name...',
    });
    const bodyTa = h('textarea', {
      className: 'zs-prompt-modal-ta',
      value: att.text || '',
      placeholder: 'File text content...',
    });

    const closeModal = () => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const saveAndClose = async () => {
      att.name = nameIn.value.trim() || att.name || 'file.txt';
      att.text = bodyTa.value;
      att.size = new Blob([att.text]).size;
      delete att.tokenExact;
      delete att.tokenCount;
      await opts.onSave?.(att);
      Z.tokens?.scheduleTokenRefresh?.(true);
      closeModal();
    };
    const onKey = (e) => {
      if (document.querySelector('.zs-confirm-backdrop')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        saveAndClose();
      }
    };

    const modal = h('div', { className: 'zs-prompt-modal', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-prompt-modal-head' },
        nameIn,
        h('button', { type: 'button', className: 'zs-pill-btn', onClick: () => downloadAttachmentObj({ ...att, name: nameIn.value.trim() || att.name, text: bodyTa.value }) }, makeSvg(ICONS.download, 14), 'Download'),
        h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Cancel', onClick: closeModal }),
        h('button', { type: 'button', className: 'zs-pill-btn primary', textContent: 'Save', onClick: saveAndClose })
      ),
      bodyTa,
      h('div', { className: 'zs-prompt-modal-foot' },
        h('span', { textContent: `${(att.text || '').length.toLocaleString('en-US')} chars` }),
        h('span', { textContent: 'Ctrl+Enter — save · Esc — cancel' })
      )
    );
    const backdrop = h('div', { className: 'zs-prompt-modal-backdrop', onClick: closeModal }, modal);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
    requestAnimationFrame(() => bodyTa.focus());
  }

  async function openStorageManagerModal() {
    const host = document.getElementById('__zero_root') || document.body;
    if (!host) return;
    document.querySelector('.zs-dbm-backdrop')?.remove();

    let activeFilter = 'all';
    let sortBy = 'size'; // 'size' | 'date'
    let sortDir = 'desc'; // 'desc' | 'asc'
    let overview = null;

    const fmtDateShort = (ts) => {
      if (!ts) return '';
      const d = new Date(Number(ts) || ts);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    };

    const sortRows = (rows, getTs) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      return [...(rows || [])].sort((a, b) => {
        if (sortBy === 'date') {
          const dt = ((Number(getTs(a)) || 0) - (Number(getTs(b)) || 0)) * dir;
          if (dt !== 0) return dt;
          return ((a.size || 0) - (b.size || 0)) * dir;
        }
        const ds = ((a.size || 0) - (b.size || 0)) * dir;
        if (ds !== 0) return ds;
        return ((Number(getTs(a)) || 0) - (Number(getTs(b)) || 0)) * dir;
      });
    };

    let activeThumbObserver = null;
    const disposeThumbObserver = () => {
      if (activeThumbObserver) {
        try { activeThumbObserver.disconnect(); } catch (_) {}
        activeThumbObserver = null;
      }
    };

    const closeModal = () => {
      disposeThumbObserver();
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const onKey = (e) => {
      if (document.querySelector('.zs-confirm-backdrop:not(.zs-dbm-backdrop)') || document.querySelector('.zs-prompt-modal-backdrop')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
      }
    };

    const fmtPct = (part, total) => {
      if (!total || total <= 0) return '0%';
      const pct = Math.max(0, Math.min(100, (part / total) * 100));
      if (pct === 0) return '0%';
      if (pct < 0.01) return '<0.01%';
      if (pct < 1) return `${pct.toFixed(2)}%`;
      return `${pct.toFixed(1)}%`;
    };

    const modal = h('div', { className: 'zs-dbm-modal', onClick: (e) => e.stopPropagation() });
    const backdrop = h('div', { className: 'zs-confirm-backdrop zs-dbm-backdrop', onClick: closeModal }, modal);

    const renderFromOverview = () => {
      const store = Z.db?.store;
      if (!overview || !store || !backdrop.isConnected) return;

      const orphanRows = overview.rows.filter(r => r.usedBy.length === 0);
      const orphanBytes = orphanRows.reduce((s, r) => s + (r.size || 0), 0);
      const filteredMedia = sortRows(overview.rows.filter((r) => {
        if (activeFilter === 'images') return r.kind === 'image';
        if (activeFilter === 'videos') return r.kind === 'video' || r.kind === 'audio';
        if (activeFilter === 'pdfs') return r.kind === 'pdf';
        if (activeFilter === 'unused') return r.usedBy.length === 0;
        return true;
      }), r => r.createdAt);

      const confirmDeleteIds = async (ids, label) => {
        if (!ids.length) return;
        const ok = await Z.confirm({
          title: `Delete ${ids.length} local file(s)?`,
          message: `Remove ${label} from local IndexedDB? Chat messages stay intact (cleared media shows a placeholder unless backed up on Drive).`,
          confirmLabel: 'Delete',
          danger: true,
        });
        if (!ok) return;
        await Z.db.deleteMediaRecords(ids);
        renderChatMessages();
        Z.tokens?.scheduleTokenRefresh?.(true);
        await refreshView(true);
      };

      const makeFilterTab = (id, text) => h('button', {
        type: 'button',
        className: 'zs-studio-tab' + (activeFilter === id ? ' active' : ''),
        textContent: text,
        onClick: () => { activeFilter = id; renderFromOverview(); },
      });

      const diskUsageBytes = overview.browserUsageBytes || overview.zeroTotalBytes;
      const quotaBytes = overview.quotaBytes || 0;
      const usedQuotaPct = quotaBytes > 0 ? fmtPct(diskUsageBytes, quotaBytes) : '—';
      const freeQuotaPct = quotaBytes > 0 ? `${Math.max(0, 100 - (diskUsageBytes / quotaBytes) * 100).toFixed(2)}%` : '—';

      const segDefs = [
        { label: 'Chats', bytes: overview.chatTextBytes, color: '#8ab4f8' },
        { label: 'Wallpapers', bytes: overview.bgBytes, color: '#c58af9' },
        { label: 'Images', bytes: overview.imagesBytes, color: '#81c995' },
        { label: 'Videos/Audio', bytes: (overview.videosBytes || 0) + (overview.audiosBytes || 0), color: '#78d9ec' },
        { label: 'PDFs', bytes: overview.pdfsBytes, color: '#f28b82' },
        { label: 'Prompts', bytes: overview.promptsBytes, color: '#fdd663' },
        { label: 'Token cache & prefs', bytes: overview.tokCacheBytes + overview.otherKvBytes, color: '#a8c7fa' },
        { label: 'AI Studio site & IDB overhead', bytes: overview.originOtherBytes, color: '#5f6368' },
      ];
      const breakdownTotal = Math.max(1, segDefs.reduce((s, x) => s + Math.max(0, Number(x.bytes) || 0), 0));
      const totalRef = breakdownTotal;

      disposeThumbObserver();
      const listEl = h('div', { className: 'zs-dbm-list' });
      const pendingThumbs = [];
      if (typeof IntersectionObserver === 'function') {
        activeThumbObserver = new IntersectionObserver((entries) => {
          for (const ent of entries) {
            if (!ent.isIntersecting) continue;
            const loadFn = ent.target.__zsLoadThumb;
            activeThumbObserver?.unobserve(ent.target);
            if (loadFn) {
              ent.target.__zsLoadThumb = null;
              loadFn();
            }
          }
        }, { root: listEl, rootMargin: '220px 0px' });
      }
      const makeLazyThumbBox = ({ initialSrc = '', ensureSrc = null, fallbackIcon, onClick = null }) => {
        const box = h('div', {
          className: 'zs-dbm-thumb',
          ...(onClick ? { style: 'cursor:pointer;', onClick } : {}),
        });
        const setImgSrc = (url) => {
          if (!url || !box.isConnected) return;
          const im = h('img', {
            src: url,
            alt: '',
            width: '46',
            height: '46',
            decoding: 'async',
            loading: 'lazy',
            onError: (e) => { try { e.currentTarget.replaceWith(fallbackIcon()); } catch (_) {} },
          });
          box.replaceChildren(im);
        };
        if (initialSrc) {
          box.appendChild(h('img', {
            src: initialSrc,
            alt: '',
            width: '46',
            height: '46',
            decoding: 'async',
            loading: 'lazy',
            onError: (e) => { try { e.currentTarget.replaceWith(fallbackIcon()); } catch (_) {} },
          }));
        } else {
          box.appendChild(fallbackIcon());
          if (typeof ensureSrc === 'function') {
            let started = false;
            const triggerLoad = () => {
              if (started || !box.isConnected) return;
              started = true;
              ensureSrc().then((url) => {
                if (url) setImgSrc(url);
              }).catch(() => {});
            };
            box.__zsLoadThumb = triggerLoad;
            pendingThumbs.push(box);
          }
        }
        return box;
      };
      const addEmpty = (msg) => {
        listEl.appendChild(h('div', {
          style: 'padding:28px; text-align:center; color:var(--ais-muted, #9aa0a6); font-size:13px;',
          textContent: msg,
        }));
      };

      if (activeFilter === 'chats') {
        const chatRows = sortRows(overview.chatRows || [], c => c.updatedAt);
        if (!chatRows.length) addEmpty('No local chats found.');
        for (const c of chatRows) {
          const chatObj = store.chats.find(x => x.id === c.id);
          const pctStr = fmtPct(c.size, totalRef);
          const metaParts = [`${formatStorageBytes(c.size)} (${pctStr})`, `${c.messageCount} msgs`];
          if (c.attachmentCount > 0) metaParts.push(`${c.attachmentCount} attachment(s)`);
          const dtStr = fmtDateShort(c.updatedAt);
          if (dtStr) metaParts.push(dtStr);
          if (c.active) metaParts.push('Active');
          listEl.appendChild(h('div', { className: 'zs-dbm-row' },
            h('div', { className: 'zs-dbm-thumb' }, makeSvg(ICONS.spark, 18)),
            h('div', { className: 'zs-dbm-meta' },
              h('div', { className: 'zs-dbm-name', textContent: c.title }),
              h('div', { className: 'zs-dbm-sub', textContent: metaParts.join(' · ') })
            ),
            h('div', { className: 'zs-dbm-row-acts' },
              h('button', {
                type: 'button',
                className: 'zs-small-btn',
                onClick: async () => { await Z.db.selectChat(c.id); closeModal(); },
                textContent: 'Open',
              }),
              h('button', {
                type: 'button',
                className: 'zs-small-btn',
                style: 'color:#f28b82; border-color:rgba(242,139,130,0.35);',
                title: 'Delete chat',
                onClick: async () => {
                  if (chatObj && await deleteChatInteractive(chatObj)) await refreshView(true);
                },
              }, makeSvg(ICONS.trash, 14))
            )
          ));
        }
      } else if (activeFilter === 'prompts') {
        const promptRows = sortRows(overview.promptRows || [], p => p.updatedAt);
        if (!promptRows.length) addEmpty('No local system prompts found.');
        for (const pr of promptRows) {
          const pObj = store.prompts.find(x => x.id === pr.id);
          const pctStr = fmtPct(pr.size, totalRef);
          const dtStr = fmtDateShort(pr.updatedAt);
          listEl.appendChild(h('div', { className: 'zs-dbm-row' },
            h('div', { className: 'zs-dbm-thumb' }, makeSvg(ICONS.tune, 18)),
            h('div', { className: 'zs-dbm-meta' },
              h('div', { className: 'zs-dbm-name', textContent: `${pr.title}${pr.active ? ' · Active' : ''} · ${formatStorageBytes(pr.size)} (${pctStr})` }),
              h('div', { className: 'zs-dbm-sub', textContent: `${pr.charCount.toLocaleString('en-US')} chars${dtStr ? ` · ${dtStr}` : ''}${pr.snippet ? ` — ${pr.snippet}` : ''}` })
            ),
            h('div', { className: 'zs-dbm-row-acts' },
              h('button', {
                type: 'button',
                className: 'zs-small-btn',
                onClick: () => {
                  Z.db.setChatSystemPrompt?.(pr.active ? null : pr.id);
                  renderPromptsList();
                  Z.tokens?.scheduleTokenRefresh?.(true);
                  refreshView(true);
                },
                textContent: pr.active ? 'Unuse' : 'Use',
              }),
              h('button', {
                type: 'button',
                className: 'zs-small-btn',
                title: 'Edit prompt',
                onClick: () => { if (pObj) { closeModal(); openPromptEditorModal(pObj); } },
              }, makeSvg(ICONS.edit, 14)),
              h('button', {
                type: 'button',
                className: 'zs-small-btn',
                style: 'color:#f28b82; border-color:rgba(242,139,130,0.35);',
                title: 'Delete prompt',
                onClick: async () => {
                  if (pObj && await deletePromptInteractive(pObj)) await refreshView(true);
                },
              }, makeSvg(ICONS.trash, 14))
            )
          ));
        }
      } else if (activeFilter === 'wallpapers') {
        const bgRows = sortRows(overview.bgRows || [], b => b.createdAt);
        if (!bgRows.length) addEmpty('No theme wallpapers saved locally.');
        for (const b of bgRows) {
          const pctStr = fmtPct(b.size, totalRef);
          const dtStr = fmtDateShort(b.createdAt);
          listEl.appendChild(h('div', { className: 'zs-dbm-row' },
            makeLazyThumbBox({
              initialSrc: b.thumbUrl || '',
              ensureSrc: (!b.builtin && Z.db.ensureChatBgThumbUrl) ? () => Z.db.ensureChatBgThumbUrl(b.id) : null,
              fallbackIcon: () => makeSvg(ICONS.image, 18),
            }),
            h('div', { className: 'zs-dbm-meta' },
              h('div', { className: 'zs-dbm-name', textContent: `${b.name}${b.active ? ' · Active Chat' : ''}${b.isDefaultStar ? ' · ★ Default' : ''}${b.builtin ? ' · Built-in' : ''}` }),
              h('div', { className: 'zs-dbm-sub', textContent: b.builtin
                ? `Built-in default (${formatStorageBytes(b.size)} in module · 0 B in IDB) · ${b.mime}`
                : `${formatStorageBytes(b.size)} (${pctStr}) · ${b.mime}${dtStr ? ` · ${dtStr}` : ''}` })
            ),
            h('div', { className: 'zs-dbm-row-acts' },
              h('button', {
                type: 'button',
                className: 'zs-small-btn',
                onClick: async () => {
                  await Z.db.setChatBgForChat?.(b.active ? '' : b.id);
                  renderStudioPopover();
                  refreshView(true);
                },
                textContent: b.active ? 'Unset' : 'Apply',
              }),
              b.builtin
                ? h('span', { className: 'zs-src-badge is-local', title: 'Built-in default wallpaper cannot be deleted', textContent: 'Protected' })
                : h('button', {
                    type: 'button',
                    className: 'zs-small-btn',
                    style: 'color:#f28b82; border-color:rgba(242,139,130,0.35);',
                    title: 'Delete wallpaper',
                    onClick: async () => {
                      const ok = await Z.confirm({
                        title: 'Delete wallpaper?',
                        message: `Remove "${b.name}" (${formatStorageBytes(b.size)}) from Themes BG?`,
                        confirmLabel: 'Delete',
                        danger: true,
                      });
                      if (!ok) return;
                      await Z.db.deleteChatBg(b.id);
                      renderStudioPopover();
                      await refreshView(true);
                    },
                  }, makeSvg(ICONS.trash, 14))
            )
          ));
        }
      } else {
        if (!filteredMedia.length) {
          addEmpty('No cached media files in this category.');
        } else {
          for (const r of filteredMedia) {
            const openMedia = () => openImageLightbox({ kind: r.kind, mediaId: r.id, sha256: r.sha256, name: r.name, mimeType: r.mimeType, size: r.size, coverUrl: r.kind === 'pdf' ? (r.thumbUrl || r.objectUrl || '') : '', pageCount: r.pageCount, driveId: r.inDrive ? (Z.db.getDriveEntry(r.sha256)?.driveId || '') : '' });
            const thumbEl = (r.kind === 'video' || r.kind === 'audio')
              ? h('div', { className: 'zs-dbm-thumb', style: 'cursor:pointer;', onClick: openMedia }, makeSvg(r.kind === 'audio' ? ICONS.audio : ICONS.video, 22))
              : makeLazyThumbBox({
                  initialSrc: r.thumbUrl || (r.kind === 'pdf' ? r.objectUrl : ''),
                  ensureSrc: (r.kind === 'image' && Z.db.ensureMediaThumbUrl) ? () => Z.db.ensureMediaThumbUrl(r.id) : null,
                  fallbackIcon: () => makeSvg(r.kind === 'pdf' ? ICONS.pdf : ICONS.image, 22),
                  onClick: openMedia,
                });
            const usedStr = r.usedBy.length
              ? `Used in ${r.usedBy.length} chat(s): ${r.usedBy.slice(0, 3).map(u => u.title).join(', ')}`
              : 'Unused (not referenced in any chat)';
            const dtStr = fmtDateShort(r.createdAt);
            const subLine = dtStr ? `${usedStr} · ${dtStr}` : usedStr;
            const pctStr = fmtPct(r.size, totalRef);
            const acts = [
              h('button', {
                type: 'button',
                className: 'zs-small-btn',
                title: 'Download file',
                onClick: () => downloadAttachmentObj({ kind: r.kind, mediaId: r.id, sha256: r.sha256, name: r.name, mimeType: r.mimeType, size: r.size }),
              }, makeSvg(ICONS.download, 14)),
            ];
            if (r.kind === 'image') {
              acts.push(h('button', {
                type: 'button',
                className: 'zs-small-btn',
                title: 'Save to Themes BG & apply',
                onClick: () => useAttachmentAsChatBg({ kind: 'image', mediaId: r.id, name: r.name }),
              }, makeSvg(ICONS.image, 14), 'BG'));
            }
            acts.push(h('button', {
              type: 'button',
              className: 'zs-small-btn',
              style: 'color:#f28b82; border-color:rgba(242,139,130,0.35);',
              title: 'Delete local media blob (keeps chat text)',
              onClick: () => confirmDeleteIds([r.id], `"${r.name}" (${formatStorageBytes(r.size)})`),
            }, makeSvg(ICONS.trash, 14)));

            listEl.appendChild(h('div', { className: 'zs-dbm-row' },
              thumbEl,
              h('div', { className: 'zs-dbm-meta' },
                h('div', { style: 'display:flex; align-items:center; gap:6px; min-width:0;' },
                  h('span', { className: 'zs-dbm-name', textContent: `${r.name} · ${formatStorageBytes(r.size)} (${pctStr})${r.pageCount ? ` · ${r.pageCount}p` : ''}` }),
                  h('span', { className: 'zs-src-badge ' + (r.inDrive ? 'is-drive' : 'is-local'), textContent: r.inDrive ? 'Local + Drive' : 'Local' })
                ),
                h('div', { className: 'zs-dbm-sub', style: r.usedBy.length ? '' : 'color:#fdd663;', textContent: subLine })
              ),
              h('div', { className: 'zs-dbm-row-acts' }, ...acts)
            ));
          }
        }
      }

      const makeSortBtn = (field, label) => {
        const isAct = sortBy === field;
        const arrow = isAct ? (sortDir === 'desc' ? ' ↓' : ' ↑') : '';
        return h('button', {
          type: 'button',
          className: 'zs-small-btn zs-dbm-sort-btn' + (isAct ? ' active' : ''),
          title: `Sort by ${label.toLowerCase()} (click to reverse)`,
          textContent: `${label}${arrow}`,
          onClick: () => {
            if (sortBy === field) sortDir = sortDir === 'desc' ? 'asc' : 'desc';
            else {
              sortBy = field;
              sortDir = 'desc';
            }
            renderFromOverview();
          },
        });
      };

      const barSegs = segDefs.filter(s => s.bytes > 0).map(s => h('div', {
        className: 'zs-dbm-seg',
        style: `width:${((s.bytes / totalRef) * 100).toFixed(2)}%; background:${s.color};`,
        title: `${s.label}: ${formatStorageBytes(s.bytes)} (${fmtPct(s.bytes, totalRef)})`,
      }));
      const legItems = segDefs.filter(s => s.bytes > 0).map(s => h('span', { className: 'zs-dbm-leg-item' },
        h('span', { className: 'zs-dbm-leg-dot', style: `background:${s.color};` }),
        h('span', { textContent: `${s.label}: ${formatStorageBytes(s.bytes)} (${fmtPct(s.bytes, totalRef)})` })
      ));

      modal.replaceChildren(
        h('div', { className: 'zs-dbm-head' },
          h('div', { style: 'display:flex; align-items:center; gap:8px;' },
            makeSvg(ICONS.db, 18),
            h('strong', { textContent: 'IndexedDB Storage Manager', style: 'font-size:15px;' })
          ),
          h('button', { type: 'button', className: 'zs-icon-btn', onClick: closeModal }, makeSvg(ICONS.close, 16))
        ),
        h('div', { className: 'zs-dbm-summary' },
          h('div', { className: 'zs-dbm-stat' },
            h('span', { className: 'zs-dbm-stat-val', textContent: `${overview.chatCount} (${formatStorageBytes(overview.chatTextBytes)})` }),
            h('span', { className: 'zs-dbm-stat-lbl', textContent: `Chats (${fmtPct(overview.chatTextBytes, totalRef)})` })
          ),
          h('div', { className: 'zs-dbm-stat' },
            h('span', { className: 'zs-dbm-stat-val', textContent: `${overview.imagesCount} (${formatStorageBytes(overview.imagesBytes)})` }),
            h('span', { className: 'zs-dbm-stat-lbl', textContent: `Local images (${fmtPct(overview.imagesBytes, totalRef)})` })
          ),
          h('div', { className: 'zs-dbm-stat' },
            h('span', { className: 'zs-dbm-stat-val', textContent: `${(overview.videosCount || 0) + (overview.audiosCount || 0)} (${formatStorageBytes((overview.videosBytes || 0) + (overview.audiosBytes || 0))})` }),
            h('span', { className: 'zs-dbm-stat-lbl', textContent: `Videos / Audio (${fmtPct((overview.videosBytes || 0) + (overview.audiosBytes || 0), totalRef)})` })
          ),
          h('div', { className: 'zs-dbm-stat' },
            h('span', { className: 'zs-dbm-stat-val', textContent: `${overview.pdfsCount} (${formatStorageBytes(overview.pdfsBytes)})` }),
            h('span', { className: 'zs-dbm-stat-lbl', textContent: `Local PDFs (${fmtPct(overview.pdfsBytes, totalRef)})` })
          ),
          h('div', { className: 'zs-dbm-stat' },
            h('span', { className: 'zs-dbm-stat-val', textContent: `${overview.bgCount} (${formatStorageBytes(overview.bgBytes)})` }),
            h('span', { className: 'zs-dbm-stat-lbl', textContent: `Wallpapers (${fmtPct(overview.bgBytes, totalRef)})` })
          )
        ),
        h('div', { className: 'zs-dbm-quota-wrap' },
          h('div', { className: 'zs-dbm-quota-head' },
            h('span', {
              style: 'font-weight:500;',
              textContent: quotaBytes > 0
                ? `Quota: ${formatStorageBytes(diskUsageBytes)} / ${formatStorageBytes(quotaBytes)} (${usedQuotaPct} used · ${freeQuotaPct} free)`
                : `Origin usage: ${formatStorageBytes(diskUsageBytes)}`,
            }),
            h('span', {
              style: 'color:var(--ais-muted, #9aa0a6); font-size:11px;',
              textContent: overview.originOtherBytes > 0
                ? `Remake Studio: ${formatStorageBytes(overview.zeroTotalBytes)} · AI Studio / IDB overhead: ${formatStorageBytes(overview.originOtherBytes)}`
                : `Remake data: ${formatStorageBytes(overview.zeroTotalBytes)} · Browser disk (compressed): ${formatStorageBytes(diskUsageBytes)}`,
            })
          ),
          h('div', { className: 'zs-dbm-bar' }, ...barSegs),
          h('div', { className: 'zs-dbm-legend' }, ...legItems)
        ),
        h('div', { className: 'zs-dbm-actions' },
          h('div', { className: 'zs-dbm-tabs' },
            makeFilterTab('all', `Media (${overview.rows.length})`),
            makeFilterTab('images', `Images (${overview.imagesCount})`),
            makeFilterTab('videos', `Vid/Aud (${(overview.videosCount || 0) + (overview.audiosCount || 0)})`),
            makeFilterTab('pdfs', `PDFs (${overview.pdfsCount})`),
            makeFilterTab('unused', `Unused (${orphanRows.length})`),
            makeFilterTab('chats', `Chats (${overview.chatCount})`),
            makeFilterTab('prompts', `Prompts (${overview.promptsCount})`),
            makeFilterTab('wallpapers', `Wallpapers (${overview.bgRows?.length ?? overview.bgCount})`)
          ),
          h('div', { style: 'display:flex; gap:6px; flex-wrap:wrap; align-items:center;' },
            h('div', { className: 'zs-dbm-sort-grp' },
              makeSortBtn('size', 'Weight'),
              makeSortBtn('date', 'Date')
            ),
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              disabled: overview.pdfsCount === 0,
              onClick: () => confirmDeleteIds(overview.rows.filter(r => r.kind === 'pdf').map(r => r.id), `all ${overview.pdfsCount} PDF(s) (${formatStorageBytes(overview.pdfsBytes)})`),
              textContent: 'Clear PDFs',
            }),
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              disabled: overview.imagesCount === 0,
              onClick: () => confirmDeleteIds(overview.rows.filter(r => r.kind === 'image').map(r => r.id), `all ${overview.imagesCount} image(s) (${formatStorageBytes(overview.imagesBytes)})`),
              textContent: 'Clear images',
            }),
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              disabled: ((overview.videosCount || 0) + (overview.audiosCount || 0)) === 0,
              onClick: () => confirmDeleteIds(overview.rows.filter(r => r.kind === 'video' || r.kind === 'audio').map(r => r.id), `all ${(overview.videosCount || 0) + (overview.audiosCount || 0)} video/audio file(s) (${formatStorageBytes((overview.videosBytes || 0) + (overview.audiosBytes || 0))})`),
              textContent: 'Clear vid/aud',
            }),
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              disabled: orphanRows.length === 0,
              onClick: () => confirmDeleteIds(orphanRows.map(r => r.id), `${orphanRows.length} unused file(s) (${formatStorageBytes(orphanBytes)})`),
              textContent: 'Clean unused',
            }),
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              disabled: overview.tokCacheBytes === 0,
              title: 'Clear cached exact token entries (recalculated on demand)',
              onClick: async () => {
                await Z.db.clearTokenCache?.();
                Z.io?.showToast?.('Token cache cleared');
                await refreshView(true);
              },
              textContent: 'Clear cache',
            })
          )
        ),
        listEl
      );
      if (activeThumbObserver && pendingThumbs.length) {
        for (const boxEl of pendingThumbs) activeThumbObserver.observe(boxEl);
      } else if (pendingThumbs.length) {
        for (const boxEl of pendingThumbs.slice(0, 12)) boxEl.__zsLoadThumb?.();
      }
    };

    const refreshView = async (force = false) => {
      if (force || !overview) {
        overview = await Z.db?.getStorageOverview?.();
      }
      renderFromOverview();
    };

    modal.replaceChildren(
      h('div', { className: 'zs-dbm-head' },
        h('div', { style: 'display:flex; align-items:center; gap:8px;' },
          makeSvg(ICONS.db, 18),
          h('strong', { textContent: 'IndexedDB Storage Manager', style: 'font-size:15px;' })
        ),
        h('button', { type: 'button', className: 'zs-icon-btn', onClick: closeModal }, makeSvg(ICONS.close, 16))
      ),
      h('div', {
        style: 'padding:36px 18px; text-align:center; color:var(--ais-muted, #9aa0a6); font-size:13px;',
        textContent: 'Loading local storage breakdown...',
      })
    );
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
    await refreshView();
  }

  function openDriveSplitSettingsModal() {
    const host = document.getElementById('__zero_root') || document.body;
    const prefs = Z.db?.store?.prefs;
    if (!host || !prefs) return;
    document.querySelector('.zs-dsplit-backdrop')?.remove();

    const maxPagesCap = Z.pdf?.PDF_MAX_PAGES_PER_PART || 900;
    const closeModal = () => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const clampInt = (v, min, max, fallback) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };

    const tokChk = h('input', { type: 'checkbox', checked: Boolean(prefs.driveSplitUseTok) });
    const tokInp = h('input', {
      type: 'number',
      className: 'zs-dsplit-inp',
      min: 2000,
      max: 1000000,
      step: 1000,
      value: String(clampInt(prefs.driveSplitMaxTok, 2000, 1000000, 100000)),
    });
    const pagesChk = h('input', { type: 'checkbox', checked: prefs.driveSplitUsePages !== false });
    const pagesInp = h('input', {
      type: 'number',
      className: 'zs-dsplit-inp',
      min: 1,
      max: maxPagesCap,
      step: 10,
      value: String(clampInt(prefs.driveSplitMaxPages, 1, maxPagesCap, maxPagesCap)),
    });
    const mbChk = h('input', { type: 'checkbox', checked: prefs.driveSplitUseMb !== false });
    const mbInp = h('input', {
      type: 'number',
      className: 'zs-dsplit-inp',
      min: 1,
      max: 48,
      step: 1,
      value: String(clampInt(prefs.driveSplitMaxMb, 1, 48, 48)),
    });
    const effBox = h('div', { className: 'zs-dsplit-eff' });

    const refreshPreview = () => {
      tokInp.disabled = !tokChk.checked;
      pagesInp.disabled = !pagesChk.checked;
      mbInp.disabled = !mbChk.checked;
      const mid = prefs.modelId || '';
      const mr = Z.rpc?.getDefaultMediaResolutionForModel?.(mid) || 3;
      const perPage = mr === 3 ? 1120 : 560;
      let effPages = maxPagesCap;
      let effMb = 48;
      if (pagesChk.checked) {
        effPages = Math.min(effPages, clampInt(pagesInp.value, 1, maxPagesCap, maxPagesCap));
      }
      if (tokChk.checked) {
        const t = clampInt(tokInp.value, perPage + 1, 1000000, 100000);
        effPages = Math.min(effPages, Math.max(1, Math.floor((t - 1) / perPage)));
      }
      if (mbChk.checked) {
        effMb = Math.min(effMb, clampInt(mbInp.value, 1, 48, 48));
      }
      const maxTokReal = (effPages * perPage) + 1;
      effBox.textContent = `Effective Drive split: <= ${effPages}p (~${maxTokReal.toLocaleString('en-US')} tok @ ${perPage} tok/p) · <= ${effMb} MB per part`;
    };

      const drivePdfChk = h('input', { type: 'checkbox', checked: prefs.driveUploadPdf !== false });
      const driveVidChk = h('input', { type: 'checkbox', checked: prefs.driveUploadVideo === true });
      const driveImgChk = h('input', { type: 'checkbox', checked: prefs.driveUploadImage === true });
      const driveAudChk = h('input', { type: 'checkbox', checked: prefs.driveUploadAudio === true });

      const saveAndClose = () => {
        prefs.driveUploadPdf = Boolean(drivePdfChk.checked);
        prefs.driveUploadVideo = Boolean(driveVidChk.checked);
        prefs.driveUploadImage = Boolean(driveImgChk.checked);
        prefs.driveUploadAudio = Boolean(driveAudChk.checked);
        prefs.driveSplitUseTok = Boolean(tokChk.checked);
        prefs.driveSplitMaxTok = clampInt(tokInp.value, 2000, 1000000, 100000);
        prefs.driveSplitUsePages = Boolean(pagesChk.checked);
        prefs.driveSplitMaxPages = clampInt(pagesInp.value, 1, maxPagesCap, maxPagesCap);
        prefs.driveSplitUseMb = Boolean(mbChk.checked);
        prefs.driveSplitMaxMb = clampInt(mbInp.value, 1, 48, 48);
        Z.db.markPrefsDirty(true);
        syncToolsUi();
        closeModal();
      };

      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeModal();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (e.target?.tagName === 'INPUT' && e.target.type !== 'checkbox'))) {
          e.preventDefault();
          e.stopPropagation();
          saveAndClose();
        }
      };

      [tokChk, pagesChk, mbChk].forEach(c => c.addEventListener('change', refreshPreview));
      [tokInp, pagesInp, mbInp].forEach(i => i.addEventListener('input', refreshPreview));
      refreshPreview();

      const makeRow = (chk, title, hint, inp) => h('div', { className: 'zs-dsplit-row' },
        h('label', { className: 'zs-dsplit-chk' },
          chk,
          h('span', { className: 'zs-tool-meta' },
            h('span', { className: 'zs-tool-name', textContent: title }),
            h('span', { className: 'zs-tool-sub', style: 'white-space:normal;', textContent: hint })
          )
        ),
        inp
      );

      const makeTypeChk = (chk, title) => h('label', { className: 'zs-dsplit-type-chk' }, chk, h('span', { textContent: title }));

      const box = h('div', { className: 'zs-confirm-box', style: 'width: min(480px, 100%);', onClick: (e) => e.stopPropagation() },
        h('div', { className: 'zs-confirm-title', textContent: 'Google Drive sync & PDF split settings' }),
        h('div', {
          className: 'zs-confirm-msg',
          textContent: 'Unchecked types stay strictly in Local IndexedDB (up to ~25 MB inline). Model-generated images & audio and YouTube links never upload to Google Drive.',
        }),
        h('div', { className: 'zs-dsplit-subhead', textContent: 'Auto-upload to Drive when "Upload to Drive" is ON:' }),
        h('div', { className: 'zs-dsplit-types-grid' },
          makeTypeChk(drivePdfChk, 'PDF documents'),
          makeTypeChk(driveVidChk, 'Uploaded videos'),
          makeTypeChk(driveImgChk, 'Uploaded images'),
          makeTypeChk(driveAudChk, 'Uploaded audio')
        ),
        h('div', { className: 'zs-dsplit-subhead', textContent: 'PDF split limits (smallest checked limit wins):' }),
        h('div', { className: 'zs-dsplit-list' },
          makeRow(tokChk, 'Max tokens per part', 'Converted to max pages via active resolution (1120 High / 560 Medium tok/p)', tokInp),
          makeRow(pagesChk, 'Max pages per part', `Pages per PDF file (1–${maxPagesCap})`, pagesInp),
          makeRow(mbChk, 'Max file size (MB)', 'Size limit per Drive part (1–48 MB)', mbInp)
        ),
        effBox,
        h('div', { className: 'zs-confirm-actions' },
          h('button', {
            type: 'button',
            className: 'zs-pill-btn',
            textContent: 'Reset',
            onClick: () => {
              drivePdfChk.checked = true;
              driveVidChk.checked = false;
              driveImgChk.checked = false;
              driveAudChk.checked = false;
              tokChk.checked = false;
              tokInp.value = '100000';
              pagesChk.checked = true;
              pagesInp.value = String(maxPagesCap);
              mbChk.checked = true;
              mbInp.value = '48';
              refreshPreview();
            },
          }),
          h('button', { type: 'button', className: 'zs-pill-btn', textContent: 'Cancel', onClick: closeModal }),
          h('button', { type: 'button', className: 'zs-pill-btn primary', textContent: 'Save', onClick: saveAndClose })
        )
      );
    const backdrop = h('div', { className: 'zs-confirm-backdrop zs-dsplit-backdrop', onClick: closeModal }, box);
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
  }

  async function openOpticalPdfModal(initialChatId = null) {
    const opt = Z.pdf?.optical;
    const host = document.getElementById('__zero_root') || document.body;
    if (!opt || !host) return;
    await Z.db.initDb();
    document.querySelector('.zs-opdf-backdrop')?.remove();

    const opState = {
      view: initialChatId ? 'workspace' : 'picker',
      pickerFilter: '',
      sourceChatId: initialChatId || '',
      rawSource: '',
      parsed: { title: 'Optical PDF', systemPrompt: '', turns: [] },
      fromChat: false,
      hasChatHidden: false,
      activePreset: null,
      hCount: 2,
      kCount: 2,
      canvases: [],
      pageUrls: [],
      previewPage: 0,
      pdfResult: null,
      buildSeq: 0,
      buildTimer: 0,
    };

    const backdrop = h('div', { className: 'zs-opdf-backdrop' });
    const modal = h('div', { className: 'zs-opdf-modal', role: 'dialog', 'aria-label': 'Optical Chat-to-PDF' });
    modal.addEventListener('click', (e) => e.stopPropagation());
    backdrop.appendChild(modal);

    const fileInput = h('input', {
      type: 'file',
      accept: '.md,.txt,.json,.log',
      style: 'display:none;',
    });
    modal.appendChild(fileInput);

    let subBackdrop = null;
    const closeSubModal = () => {
      if (subBackdrop) {
        subBackdrop.remove();
        subBackdrop = null;
      }
    };
    const closeModal = () => {
      clearTimeout(opState.buildTimer);
      closeSubModal();
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (subBackdrop) closeSubModal();
        else closeModal();
      }
    };
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });

    const openSubModal = ({ title, value, readOnly, buttons }) => {
      closeSubModal();
      const ta = h('textarea', { className: 'zs-prompt-modal-ta', readOnly: Boolean(readOnly) });
      ta.value = String(value || '');
      const actBtns = (buttons || []).map(cfg => h('button', {
        type: 'button',
        className: 'zs-opdf-btn is-sm' + (cfg.primary ? ' is-primary' : ''),
        textContent: cfg.label,
        onClick: () => cfg.onClick?.(ta.value),
      }));
      const box = h('div', { className: 'zs-prompt-modal', style: 'width: min(760px, 94vw);', onClick: (e) => e.stopPropagation() },
        h('div', { className: 'zs-prompt-modal-head' },
          h('strong', { style: 'margin-right:auto; font-size:14px;', textContent: title }),
          ...actBtns
        ),
        ta
      );
      subBackdrop = h('div', { className: 'zs-confirm-backdrop', onClick: closeSubModal }, box);
      host.appendChild(subBackdrop);
      return ta;
    };

    const copySilent = async (txt) => {
      try {
        await navigator.clipboard.writeText(String(txt || ''));
        return true;
      } catch (_) {
        try {
          const ta = h('textarea', { style: 'position:fixed;left:-9999px;top:0;opacity:0;' });
          ta.value = String(txt || '');
          document.body.appendChild(ta);
          ta.select();
          const ok = document.execCommand('copy');
          ta.remove();
          return ok;
        } catch (__) {
          return false;
        }
      }
    };

    const loadExternalText = (rawTxt, toastMsg = '') => {
      opState.view = 'workspace';
      opState.sourceChatId = '';
      opState.rawSource = String(rawTxt || '');
      opState.parsed = opt.parseSource(opState.rawSource);
      opState.fromChat = false;
      opState.hasChatHidden = false;
      applyStrategy(opState.parsed.turns.length >= 2 ? 'hk' : 'all_pdf');
      if (toastMsg) Z.io?.showToast?.(toastMsg);
    };

    fileInput.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (f) loadExternalText(await f.text(), `Loaded ${f.name}`);
      e.target.value = '';
    });

    const handlePasteClick = async () => {
      try {
        const txt = await navigator.clipboard.readText();
        if (!txt.trim()) {
          Z.io?.showToast?.('Clipboard is empty');
          return;
        }
        loadExternalText(txt, 'Pasted from clipboard');
      } catch (_) {
        const ta = openSubModal({
          title: 'Paste chat text',
          value: '',
          readOnly: false,
          buttons: [
            { label: 'Cancel', onClick: closeSubModal },
            { label: 'Load', primary: true, onClick: (v) => { loadExternalText(v, 'Loaded'); closeSubModal(); } },
          ],
        });
        requestAnimationFrame(() => ta?.focus());
      }
    };

    const loadChatIntoOptical = async (chatId) => {
      const data = await opt.extractChatForOptical(chatId);
      if (!data) {
        Z.io?.showToast?.('Chat not found');
        return;
      }
      opState.view = 'workspace';
      opState.sourceChatId = data.chatId;
      opState.rawSource = data.rawMd || '';
      opState.parsed = { title: data.title, systemPrompt: data.systemPrompt, turns: data.turns };
      opState.fromChat = true;
      opState.hasChatHidden = data.turns.some(t => t.chatHidden);
      applyStrategy(opState.hasChatHidden ? 'hidden' : 'hk');
    };

    // UI elements refreshed during builds
    let renderCurrentView = () => {};

    const rebuildPdf = async () => {
      const seq = ++opState.buildSeq;
      const pdfTurns = opState.parsed.turns.filter(t => t.mode === 'pdf');
      if (!pdfTurns.length) {
        opState.pdfResult = null;
        opState.canvases = [];
        opState.pageUrls = [];
        opState.previewPage = 0;
        if (opState.view === 'workspace') renderFooterAndPreview();
        return;
      }
      const { canvases } = opt.renderCanvases(pdfTurns);
      if (seq !== opState.buildSeq || !backdrop.isConnected) return;
      opState.canvases = canvases;
      opState.pageUrls = canvases.map(c => c.toDataURL('image/png'));
      opState.previewPage = Math.max(0, Math.min(canvases.length - 1, opState.previewPage));
      if (opState.view === 'workspace') renderFooterAndPreview();

      const pdfRes = await opt.buildGrayFlatePdf(canvases, 'chat_compressed.pdf');
      if (seq !== opState.buildSeq || !backdrop.isConnected || !pdfRes) return;
      opState.pdfResult = pdfRes;
      if (opState.view === 'workspace') renderFooterAndPreview();
    };

    const scheduleRebuild = (delay = 30) => {
      clearTimeout(opState.buildTimer);
      opState.buildTimer = setTimeout(() => {
        rebuildPdf().catch(err => Z.io?.showToast?.(`Optical PDF error: ${err?.message || err}`));
      }, delay);
    };

    const applyStrategy = (strategy) => {
      const turns = opState.parsed.turns;
      const hVal = Math.max(0, Math.min(turns.length, Number(opState.hCount) || 0));
      const kVal = Math.max(0, Math.min(turns.length, Number(opState.kCount) || 0));
      const tailStart = Math.max(0, turns.length - kVal);
      for (let i = 0; i < turns.length; i++) {
        if (strategy === 'all_pdf') turns[i].mode = 'pdf';
        else if (strategy === 'tail_only') turns[i].mode = i >= tailStart ? 'shield' : 'pdf';
        else if (strategy === 'hidden') turns[i].mode = turns[i].chatHidden ? 'pdf' : 'shield';
        else turns[i].mode = (i < hVal || i >= tailStart) ? 'shield' : 'pdf';
      }
      opState.activePreset = strategy;
      opState.previewPage = 0;
      renderCurrentView();
      scheduleRebuild(15);
    };

    let statsEl = null;
    let previewTitleEl = null;
    let previewImgSlot = null;
    let prevPageBtn = null;
    let nextPageBtn = null;
    let dlPdfBtn = null;
    let attachPdfBtn = null;
    let fastChatBtn = null;

    function renderFooterAndPreview() {
      const pdfTurns = opState.parsed.turns.filter(t => t.mode === 'pdf');
      const shieldTurns = opState.parsed.turns.filter(t => t.mode === 'shield');
      const pagesCount = opState.canvases.length || 0;
      const cfg = opt.CFG;
      const estTok = pagesCount ? (pagesCount * cfg.perPageTokens + cfg.overheadTokens) : 0;
      const bytes = opState.pdfResult?.bytes || 0;
      const sizeStr = bytes >= 1048576 ? `${(bytes / 1048576).toFixed(2)} MB` : `${Math.round(bytes / 1024)} KB`;

      if (statsEl) {
        statsEl.replaceChildren(
          'PDF turns: ', h('b', { textContent: String(pdfTurns.length) }),
          ' · Shield turns: ', h('b', { className: 'hl-good', textContent: String(shieldTurns.length) }),
          ' · Pages: ', h('b', { className: 'hl-accent', textContent: String(pagesCount) }),
          ' · PDF (High): ', h('b', { className: 'hl-good', textContent: `${estTok.toLocaleString('en-US')} tok` }),
          ' · Size: ', h('b', { textContent: bytes ? sizeStr : (pagesCount ? 'Building...' : '0 KB') })
        );
      }
      if (dlPdfBtn) dlPdfBtn.disabled = !opState.pdfResult;
      if (attachPdfBtn) attachPdfBtn.disabled = !opState.pdfResult;
      if (fastChatBtn) fastChatBtn.disabled = !opState.pdfResult;

      if (previewImgSlot) {
        if (opState.pageUrls.length) {
          const idx = Math.max(0, Math.min(opState.pageUrls.length - 1, opState.previewPage));
          opState.previewPage = idx;
          previewImgSlot.replaceChildren(h('img', { src: opState.pageUrls[idx], alt: `Optical PDF Page ${idx + 1}` }));
          if (previewTitleEl) previewTitleEl.textContent = `Page ${idx + 1} / ${opState.pageUrls.length} (1024×1024 Gray)`;
          if (prevPageBtn) prevPageBtn.disabled = idx <= 0;
          if (nextPageBtn) nextPageBtn.disabled = idx >= opState.pageUrls.length - 1;
        } else {
          previewImgSlot.replaceChildren(h('div', { style: 'color:var(--ais-muted, #9aa0a6); font-size:12.5px;', textContent: 'Select turns for PDF mode to render preview' }));
          if (previewTitleEl) previewTitleEl.textContent = 'Preview (0 pages)';
          if (prevPageBtn) prevPageBtn.disabled = true;
          if (nextPageBtn) nextPageBtn.disabled = true;
        }
      }
    }

    const createPdfAttachmentObj = async (pdfRes) => {
      const fname = `chat_${pdfRes.pages}p_${Math.round(pdfRes.bytes / 1024)}kb.pdf`;
      const file = new File([pdfRes.blob], fname, { type: 'application/pdf' });
      const sha256 = await Z.db.computeSha256Hex(file);
      const att = {
        id: uid('att'),
        kind: 'pdf',
        name: fname,
        mimeType: 'application/pdf',
        size: file.size,
        sha256,
        pageCount: pdfRes.pages,
      };
      if (opState.pageUrls[0]) att.coverUrl = opState.pageUrls[0];
      const useDrive = Boolean(Z.db.store.prefs.uploadMediaToDrive);
      const existingDrive = Z.db.getDriveEntry?.(sha256);
      if (useDrive && existingDrive?.driveId) {
        att.driveId = existingDrive.driveId;
      }
      if (!useDrive || !att.driveId) {
        const rec = await Z.db.saveMediaBlob({ sha256, blob: file, mimeType: 'application/pdf', name: fname, kind: 'pdf', pageCount: pdfRes.pages, coverUrl: att.coverUrl || '' });
        if (rec) att.mediaId = rec.id;
      }
      if (useDrive && !att.driveId && Z.rpc?.uploadBlobToDrive) {
        try {
          const res = await Z.rpc.uploadBlobToDrive({ blob: file, name: fname, mimeType: 'application/pdf', sha256 });
          if (res?.driveId) att.driveId = res.driveId;
        } catch (_) {}
      }
      return att;
    };

    const renderPickerView = () => {
      Z.db.warmAllChatBodies?.();
      const activeId = Z.db.store.prefs.activeChatId;
      const listBox = h('div', { className: 'zs-opdf-picker-list' });
      const searchIn = h('input', {
        className: 'zs-input',
        placeholder: 'Search local chats by title or content...',
        value: opState.pickerFilter,
      });

      const fillChats = () => {
        const q = String(opState.pickerFilter || '').trim().toLowerCase();
        const chats = (Z.db.store.chats || []).filter(c => {
          if (!q) return true;
          const t = String(c.title || '').toLowerCase();
          const p = String(c.previewText || '').toLowerCase();
          return t.includes(q) || p.includes(q);
        });
        if (!chats.length) {
          listBox.replaceChildren(h('div', { style: 'padding:28px; text-align:center; color:var(--ais-muted, #9aa0a6);', textContent: 'No matching local chats. You can still Paste or open a .md/.txt file above.' }));
          return;
        }
        listBox.replaceChildren(...chats.map(c => {
          const isAct = c.id === activeId;
          const cnt = c.messageCount ?? Z.db.store.bodies.get(c.id)?.length ?? 0;
          const dateStr = c.updatedAt ? new Date(c.updatedAt).toLocaleDateString() : '';
          return h('button', {
            type: 'button',
            className: 'zs-opdf-chat-card' + (isAct ? ' is-active' : ''),
            onClick: () => loadChatIntoOptical(c.id),
          },
            h('div', { className: 'zs-opdf-chat-meta' },
              h('div', { className: 'zs-opdf-chat-name', textContent: c.title || 'Untitled' }),
              h('div', { className: 'zs-opdf-chat-prev', textContent: c.previewText || '(Empty chat)' })
            ),
            h('div', { className: 'zs-opdf-chat-stats' },
              isAct ? h('span', { className: 'zs-badge', textContent: 'Active' }) : null,
              h('span', { textContent: `${cnt} turns` }),
              dateStr ? h('span', { style: 'opacity:0.7; font-weight:400;', textContent: dateStr }) : null
            )
          );
        }));
      };
      searchIn.addEventListener('input', (e) => {
        opState.pickerFilter = e.target.value;
        fillChats();
      });
      fillChats();

      const topbar = h('div', { className: 'zs-opdf-topbar' },
        h('div', { className: 'zs-opdf-title-wrap' },
          makeSvg(ICONS.pdf, 18),
          h('span', { className: 'zs-opdf-title', textContent: 'Optical PDF Studio — Select a chat to compress' })
        ),
        h('div', { className: 'zs-opdf-acts' },
          h('button', { type: 'button', className: 'zs-opdf-btn is-sm', textContent: '📋 Paste Text', onClick: handlePasteClick }),
          h('button', { type: 'button', className: 'zs-opdf-btn is-sm', textContent: '📂 Open File', onClick: () => fileInput.click() }),
          h('button', { type: 'button', className: 'zs-opdf-btn is-sm', onClick: closeModal }, makeSvg(ICONS.close, 14), 'Close')
        )
      );
      const pane = h('div', { className: 'zs-opdf-pane', style: 'flex:1 1 auto;' }, searchIn, listBox);
      modal.replaceChildren(topbar, pane, fileInput);
      requestAnimationFrame(() => searchIn.focus());
    };

    const renderWorkspaceView = () => {
      const topbar = h('div', { className: 'zs-opdf-topbar' },
        h('div', { className: 'zs-opdf-title-wrap' },
          h('button', {
            type: 'button',
            className: 'zs-opdf-btn is-sm',
            textContent: '← Switch chat',
            onClick: () => {
              clearTimeout(opState.buildTimer);
              opState.view = 'picker';
              renderCurrentView();
            },
          }),
          makeSvg(ICONS.pdf, 17),
          h('span', { className: 'zs-opdf-title', textContent: `Optical PDF · ${opState.parsed.title || 'Chat'}` })
        ),
        h('div', { className: 'zs-opdf-acts' },
          h('button', { type: 'button', className: 'zs-opdf-btn is-sm', textContent: '📋 Paste', onClick: handlePasteClick }),
          h('button', { type: 'button', className: 'zs-opdf-btn is-sm', textContent: '📂 File', onClick: () => fileInput.click() }),
          h('button', {
            type: 'button',
            className: 'zs-opdf-btn is-sm',
            textContent: '👁 Source',
            onClick: () => openSubModal({
              title: 'Source Chat Text',
              value: opState.rawSource,
              readOnly: false,
              buttons: [
                { label: 'Close', onClick: closeSubModal },
                { label: 'Apply', primary: true, onClick: (v) => { loadExternalText(v, 'Updated source'); closeSubModal(); } },
              ],
            }),
          }),
          h('button', { type: 'button', className: 'zs-opdf-btn is-sm', onClick: closeModal }, makeSvg(ICONS.close, 14))
        )
      );

      const hInp = h('input', { type: 'number', min: 0, max: 50, value: String(opState.hCount) });
      const kInp = h('input', { type: 'number', min: 0, max: 50, value: String(opState.kCount) });
      hInp.addEventListener('change', () => { opState.hCount = Number(hInp.value) || 0; applyStrategy('hk'); });
      kInp.addEventListener('change', () => { opState.kCount = Number(kInp.value) || 0; applyStrategy(opState.activePreset === 'tail_only' ? 'tail_only' : 'hk'); });

      const toolbar = h('div', { className: 'zs-opdf-toolbar' },
        h('button', { type: 'button', className: 'zs-opdf-btn is-sm' + (opState.activePreset === 'hk' ? ' is-active' : ''), textContent: '🛡 H+K', title: 'Keep first H and last K turns live under Shield, compress middle to PDF', onClick: () => applyStrategy('hk') }),
        h('button', { type: 'button', className: 'zs-opdf-btn is-sm' + (opState.activePreset === 'all_pdf' ? ' is-active' : ''), textContent: '📄 All PDF', title: 'Compress all turns into PDF', onClick: () => applyStrategy('all_pdf') }),
        h('button', { type: 'button', className: 'zs-opdf-btn is-sm' + (opState.activePreset === 'tail_only' ? ' is-active' : ''), textContent: '🛡 Tail K', title: 'Keep only last K turns live', onClick: () => applyStrategy('tail_only') }),
        h('button', {
          type: 'button',
          className: 'zs-opdf-btn is-sm' + (opState.activePreset === 'hidden' ? ' is-active' : ''),
          textContent: '👁 Hidden',
          disabled: !opState.fromChat || !opState.hasChatHidden,
          title: (!opState.fromChat || !opState.hasChatHidden) ? 'No eye-hidden turns in selected chat' : 'Put eye-hidden turns into PDF, visible turns under Shield',
          onClick: () => applyStrategy('hidden'),
        }),
        h('div', { className: 'zs-opdf-hk' },
          h('label', null, 'H:', hInp),
          h('label', null, 'K:', kInp)
        )
      );

      const turnsList = h('div', { className: 'zs-opdf-list' });
      if (!opState.parsed.turns.length) {
        turnsList.appendChild(h('div', { style: 'padding:28px; text-align:center; color:var(--ais-muted, #9aa0a6);', textContent: 'No turns found. Switch chat, paste text, or open a file.' }));
      } else {
        for (const t of opState.parsed.turns) {
          const cleanOne = String(t.text || '').replace(/\s+/g, ' ').trim();
          const roleLbl = `#${t.id} ${t.role === 'user' ? 'User' : (t.role === 'model' ? 'Model' : 'Doc')}`;
          const roleCls = t.role === 'user' ? 'is-user' : (t.role === 'model' ? 'is-model' : 'is-doc');
          const modeCtrls = h('div', { className: 'zs-opdf-modes' },
            ...[
              ['pdf', 'PDF', 'Compress into Optical PDF', 'm-pdf'],
              ['shield', 'Shield', 'Keep live under Shield in Fast Chat / .md', 'm-shield'],
              ['skip', 'Skip', 'Exclude turn completely', 'm-skip'],
            ].map(([mKey, label, tip, cls]) => h('button', {
              type: 'button',
              className: `zs-opdf-mode-btn ${cls}${t.mode === mKey ? ' active' : ''}`,
              title: tip,
              textContent: label,
              onClick: () => {
                t.mode = mKey;
                opState.activePreset = null;
                renderCurrentView();
                scheduleRebuild(15);
              },
            }))
          );
          turnsList.appendChild(h('div', { className: `zs-opdf-row state-${t.mode}` },
            h('span', { className: `zs-opdf-role ${roleCls}`, textContent: roleLbl }),
            h('div', { className: 'zs-opdf-snip', title: cleanOne.slice(0, 500) },
              cleanOne.slice(0, 84) + (cleanOne.length > 84 ? '…' : ''),
              h('small', { textContent: `(${t.text.length})` })
            ),
            modeCtrls
          ));
        }
      }

      const leftPane = h('div', { className: 'zs-opdf-pane' }, toolbar, turnsList);

      previewTitleEl = h('span', { textContent: 'Preview' });
      prevPageBtn = h('button', {
        type: 'button',
        className: 'zs-opdf-btn is-sm',
        textContent: '◀',
        onClick: () => { opState.previewPage = Math.max(0, opState.previewPage - 1); renderFooterAndPreview(); },
      });
      nextPageBtn = h('button', {
        type: 'button',
        className: 'zs-opdf-btn is-sm',
        textContent: '▶',
        onClick: () => { opState.previewPage = Math.min(Math.max(0, opState.pageUrls.length - 1), opState.previewPage + 1); renderFooterAndPreview(); },
      });
      previewImgSlot = h('div', { className: 'zs-opdf-canvas-wrap' });
      const rightPane = h('div', { className: 'zs-opdf-pane zs-opdf-preview-pane' },
        h('div', { className: 'zs-opdf-preview-head' },
          previewTitleEl,
          h('div', { style: 'display:inline-flex; gap:4px;' }, prevPageBtn, nextPageBtn)
        ),
        previewImgSlot
      );

      statsEl = h('div', { className: 'zs-opdf-stats' });
      dlPdfBtn = h('button', {
        type: 'button',
        className: 'zs-opdf-btn is-primary',
        textContent: '⬇ Download PDF',
        title: 'Download complete Optical PDF (never split)',
        onClick: () => {
          if (!opState.pdfResult) return;
          const fname = `chat_${opState.pdfResult.pages}p_${Math.round(opState.pdfResult.bytes / 1024)}kb.pdf`;
          Z.dom.triggerBlobDownload(opState.pdfResult.blob, fname);
          Z.io?.showToast?.(`PDF saved (${opState.pdfResult.pages} p., ${(opState.pdfResult.bytes / 1024).toFixed(0)} KB)`);
        },
      });
      attachPdfBtn = h('button', {
        type: 'button',
        className: 'zs-opdf-btn',
        textContent: '📎 Attach to chat',
        title: 'Save Optical PDF and append it with context hint as a User turn to the target/active chat',
        onClick: async () => {
          if (!opState.pdfResult) return;
          const pdfTurns = opState.parsed.turns.filter(t => t.mode === 'pdf');
          const targetCid = opState.sourceChatId || Z.db.store.prefs.activeChatId;
          if (!targetCid) return;
          attachPdfBtn.disabled = true;
          attachPdfBtn.textContent = 'Attaching...';
          try {
            const att = await createPdfAttachmentObj(opState.pdfResult);
            const hint = opt.buildAttachPrompt(pdfTurns, opState.pdfResult.pages);
            await copySilent(hint);
            const msgs = await Z.db.loadChatBody(targetCid);
            msgs.push({
              id: uid('msg'),
              role: 'user',
              text: hint,
              timestamp: Date.now(),
              attachments: [att],
            });
            const chatMeta = Z.db.store.chats.find(c => c.id === targetCid);
            if (chatMeta) {
              chatMeta.messageCount = msgs.length;
              chatMeta.updatedAt = Date.now();
              chatMeta.previewText = hint.slice(0, 120);
              chatMeta.previewRole = 'user';
            }
            Z.db.markChatDirty(targetCid, true);
            await Z.db.selectChat(targetCid);
            closeModal();
            Z.tokens?.scheduleTokenRefresh?.(true);
            Z.io?.showToast?.(`Attached Optical PDF (${opState.pdfResult.pages} p.) to chat`, 3600);
          } catch (err) {
            Z.io?.showToast?.(`Attach failed: ${err?.message || err}`);
            attachPdfBtn.disabled = false;
            attachPdfBtn.textContent = '📎 Attach to chat';
          }
        },
      });
      fastChatBtn = h('button', {
        type: 'button',
        className: 'zs-opdf-btn',
        textContent: '⚡ Fast Chat',
        title: 'Create a new compressed chat with the Optical PDF + Shield turns already imported',
        onClick: async () => {
          if (!opState.pdfResult) return;
          const pdfTurns = opState.parsed.turns.filter(t => t.mode === 'pdf');
          const shieldTurns = opState.parsed.turns.filter(t => t.mode === 'shield');
          fastChatBtn.disabled = true;
          fastChatBtn.textContent = 'Creating...';
          try {
            const att = await createPdfAttachmentObj(opState.pdfResult);
            const hint = opt.buildContextHint(pdfTurns, opState.pdfResult.pages);
            const now = Date.now();
            const newCid = uid('chat');
            const newTitle = `${opState.parsed.title || 'Chat'} (Optical PDF)`;
            const newMsgs = [];
            let ts = now;
            if (shieldTurns.length === 0) {
              newMsgs.push({ id: uid('msg'), role: 'user', text: hint, timestamp: ts++, attachments: [att] });
            } else {
              let attachedDone = false;
              for (const t of shieldTurns) {
                const role = t.role === 'model' ? 'model' : 'user';
                if (!attachedDone && role === 'model') {
                  newMsgs.push({ id: uid('msg'), role: 'user', text: hint, timestamp: ts++, attachments: [att] });
                  attachedDone = true;
                }
                const cloneAtts = t.origAttachments?.map(a => ({ ...a, id: uid('att') })) || [];
                let body = String(t.origText ?? t.text ?? '').trimEnd();
                const msg = { id: uid('msg'), role, text: body, timestamp: ts++ };
                if (!attachedDone && role === 'user') {
                  msg.text = body ? `${hint}\n\n${body}` : hint;
                  cloneAtts.unshift(att);
                  attachedDone = true;
                }
                if (cloneAtts.length) msg.attachments = cloneAtts;
                newMsgs.push(msg);
              }
            }
            const store = Z.db.store;
            const srcChat = opState.sourceChatId ? store.chats.find(c => c.id === opState.sourceChatId) : null;
            const lastM = newMsgs[newMsgs.length - 1];
            store.chats.unshift({
              id: newCid,
              title: newTitle,
              sortOrder: now,
              updatedAt: now,
              messageCount: newMsgs.length,
              previewText: String(lastM?.text || '').slice(0, 120),
              previewRole: lastM?.role || 'user',
              systemPromptId: srcChat?.systemPromptId ?? null,
            });
            store.bodies.set(newCid, newMsgs);
            Z.db.markChatDirty(newCid, true);
            await Z.db.selectChat(newCid);
            renderChatsList();
            closeModal();
            Z.tokens?.scheduleTokenRefresh?.(true);
            Z.io?.showToast?.(`Created Fast Chat with Optical PDF (${opState.pdfResult.pages} p.)`, 3600);
          } catch (err) {
            Z.io?.showToast?.(`Fast Chat failed: ${err?.message || err}`);
            fastChatBtn.disabled = false;
            fastChatBtn.textContent = '⚡ Fast Chat';
          }
        },
      });

      const getMdOut = () => opt.buildShieldMd(opState.parsed, opState.pdfResult ? opState.pdfResult.pages : opState.canvases.length);
      const footer = h('div', { className: 'zs-opdf-footer' },
        statsEl,
        h('div', { className: 'zs-opdf-actions' },
          dlPdfBtn,
          attachPdfBtn,
          fastChatBtn,
          h('span', { className: 'zs-opdf-spacer' }),
          h('button', {
            type: 'button',
            className: 'zs-opdf-btn is-good',
            textContent: '📋 Copy .md',
            onClick: async () => {
              await copySilent(getMdOut());
              Z.io?.showToast?.('Copied Fast Chat .md');
            },
          }),
          h('button', {
            type: 'button',
            className: 'zs-opdf-btn',
            textContent: '⬇ .md',
            onClick: () => {
              Z.dom.triggerBlobDownload(new Blob([getMdOut()], { type: 'text/markdown;charset=utf-8' }), 'shield_import_fastchat.md');
              Z.io?.showToast?.('Saved shield_import_fastchat.md');
            },
          }),
          h('button', {
            type: 'button',
            className: 'zs-opdf-btn',
            textContent: '👁 .md',
            onClick: () => {
              const out = getMdOut();
              openSubModal({
                title: 'Fast Chat Output (.md)',
                value: out,
                readOnly: true,
                buttons: [
                  { label: '⬇ .md', onClick: () => { Z.dom.triggerBlobDownload(new Blob([out], { type: 'text/markdown;charset=utf-8' }), 'shield_import_fastchat.md'); Z.io?.showToast?.('Saved shield_import_fastchat.md'); } },
                  { label: '📋 Copy', primary: true, onClick: async () => { await copySilent(out); Z.io?.showToast?.('Copied'); } },
                  { label: 'Close', onClick: closeSubModal },
                ],
              });
            },
          })
        )
      );

      modal.replaceChildren(
        topbar,
        h('div', { className: 'zs-opdf-body' }, leftPane, rightPane),
        footer,
        fileInput
      );
      renderFooterAndPreview();
    };

    renderCurrentView = () => {
      if (opState.view === 'picker') renderPickerView();
      else renderWorkspaceView();
    };

    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);

    if (initialChatId) await loadChatIntoOptical(initialChatId);
    else renderCurrentView();
  }

  function renderComposerAttachments() {
    const tray = uiRefs?.attTray;
    if (!tray || !Z.db?.store?.ready) return;
    const cid = Z.db.store.prefs.activeChatId;
    const list = cid ? (Z.db.getDraftAttachments?.(cid) || []) : [];
    if (!list.length) {
      tray.style.display = 'none';
      tray.replaceChildren();
      return;
    }
    tray.style.display = 'flex';
    const prevScrollLeft = tray.scrollLeft;
    const modelId = Z.db.store.prefs.modelId || '';
    const cards = list.map((att, idx) => {
      let cardEl = null;
      let eyeBtn = null;
      let trimBtn = null;
      let txtPreviewEl = null;
      let tokBadgeEl = null;
      const removeAtt = (e) => {
        e.stopPropagation();
        const keepScroll = tray.scrollLeft;
        const cur = [...(Z.db.getDraftAttachments?.(cid) || [])];
        cur.splice(idx, 1);
        Z.db.setDraftAttachments?.(cid, cur, true);
        renderComposerAttachments();
        if (tray.isConnected) tray.scrollLeft = keepScroll;
        Z.tokens?.scheduleDraftTokenRefresh?.();
      };
      const toggleAttHidden = (e) => {
        e.stopPropagation();
        const keepScroll = tray.scrollLeft;
        att.hidden = !att.hidden;
        if (cardEl && eyeBtn) {
          const isPdf = att.kind === 'pdf';
          const isYt = att.kind === 'youtube';
          const isVideo = att.kind === 'video';
          const isAudio = att.kind === 'audio';
          const isText = att.kind !== 'image' && !isPdf && !isYt && !isVideo && !isAudio;
          const noun = isPdf ? 'PDF' : (isYt ? 'YouTube video' : (isVideo ? 'video' : (isAudio ? 'audio' : (isText ? 'file' : 'image'))));
          const rangeMetaStr = (isYt || isVideo) ? (Z.dom.formatMediaMetaLabel?.(att.startSec, att.endSec, att.fps) || '') : '';
          cardEl.classList.toggle('is-ctx-excluded', Boolean(att.hidden));
          cardEl.classList.toggle('is-txt-trimmed', Boolean(att.trimmed && isText && !att.hidden));
          eyeBtn.classList.toggle('is-excluded', Boolean(att.hidden));
          cardEl.title = isText
            ? `Click to view / edit ${att.name} (${formatStorageBytes(att.size)})${att.hidden ? ' · Excluded from context' : ''}`
            : (isYt
              ? `${att.name || att.youtubeId} (${att.url || ''})${rangeMetaStr ? ` · ${rangeMetaStr}` : ''}${att.hidden ? ' · Excluded from context' : ''}`
              : `${att.name} (${formatStorageBytes(att.size)})${att.pageCount ? ` · ${att.pageCount} pages` : ''}${rangeMetaStr ? ` · ${rangeMetaStr}` : ''}${att.hidden ? ' · Excluded from context' : ''}${att.driveId ? ' · Drive synced' : ' · Local'}${att._uploadErr ? `\nDrive err: ${att._uploadErr}` : ''}`);
          eyeBtn.title = att.hidden
            ? `Include ${noun} in AI context`
            : `Exclude ${noun} from AI context`;
          eyeBtn.replaceChildren(makeSvg(att.hidden ? ICONS.eyeOff : ICONS.eye, 12));
          Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
        } else {
          Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
          renderComposerAttachments();
        }
        if (tray.isConnected) tray.scrollLeft = keepScroll;
        Z.tokens?.scheduleDraftTokenRefresh?.();
      };
      const tokInfo = Z.tokens?.getAttachmentTokenInfo?.(att, modelId) || { tokens: att.tokenCount || 0, exact: Boolean(att.tokenExact) };
      const fmtTok = (n) => (Z.tokens?.formatTokCompact ? Z.tokens.formatTokCompact(n) : n);
      const isPdf = att.kind === 'pdf';
      const isYt = att.kind === 'youtube';
      const isVideo = att.kind === 'video';
      const isAudio = att.kind === 'audio';
      const isImg = att.kind === 'image';
      const isText = !isImg && !isPdf && !isYt && !isVideo && !isAudio;
      const canTrimText = isText && Boolean(
        Z.tokens?.isTextTrimmable
          ? Z.tokens.isTextTrimmable(att.text)
          : (String(att.text || '').replace(/\r\n?/g, '\n').split('\n').length >= 20)
      );
      const isTrimmedText = Boolean(canTrimText && att.trimmed);
      const preTok = tokInfo.exact ? '' : '~';
      const showTrimRatio = !att.hidden && tokInfo.trimmed && (tokInfo.origTokens ?? tokInfo.tokens) > tokInfo.tokens;
      const tokTxt = tokInfo.tokens > 0 ? `${preTok}${fmtTok(tokInfo.tokens)} tok` : '... tok';
      const tokTitle = showTrimRatio
        ? `Trimmed in AI context: ${preTok}${tokInfo.tokens.toLocaleString('en-US')} of ${tokInfo.origTokens.toLocaleString('en-US')} tokens`
        : '';
      const srcCornerPill = h('span', {
        className: 'zs-src-pill-corner ' + (isYt ? 'is-yt' : (!isText && att._uploading ? 'is-uploading' : (!isText && att.driveId ? 'is-drive' : 'is-local'))),
        textContent: isYt ? 'YouTube' : (!isText && att._uploading ? 'Uploading' : (!isText && att.driveId ? 'Drive' : 'Local')),
      });
      const rangeStr = (isYt || isVideo) ? (Z.dom.formatMediaMetaLabel?.(att.startSec, att.endSec, att.fps) || '') : '';
      const durStr = isAudio && att.duration ? (Z.dom.formatTimecodeSec?.(att.duration) || '') : '';
      const cardTitle = isText
        ? `Click to view / edit ${att.name} (${formatStorageBytes(att.size)})${att.hidden ? ' · Excluded from context' : (isTrimmedText ? ' · Middle trimmed in context' : '')}`
        : (isYt
          ? `Click to edit YouTube URL, timecodes & FPS (${att.youtubeId}${rangeStr ? ` · ${rangeStr}` : ''})${att.hidden ? ' · Excluded from context' : ''}`
          : `${att.name} (${formatStorageBytes(att.size)})${att.pageCount ? ` · ${att.pageCount} pages` : ''}${rangeStr ? ` · ${rangeStr}` : (durStr ? ` · ${durStr}` : '')}${att.hidden ? ' · Excluded from context' : ''}${att.driveId ? ' · Drive synced' : ' · Local'}${att._uploadErr ? `\nDrive err: ${att._uploadErr}` : ''}`);
      cardEl = h('div', {
        className: `zs-att-img-card${isPdf ? ' is-pdf-card' : (isYt ? ' is-yt-card' : (isVideo ? ' is-vid-card' : (isAudio ? ' is-aud-card' : (isText ? ' is-txt-card' : ''))))}${att.hidden ? ' is-ctx-excluded' : ''}${isTrimmedText && !att.hidden ? ' is-txt-trimmed' : ''}`,
        title: cardTitle,
        onClick: () => {
          if (isText) {
            openTextAttachmentModal(att, {
              onSave: async () => {
                await Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
                renderComposerAttachments();
              },
            });
          } else if (isYt) {
            openYouTubeAttachModal(att, {
              onSave: async () => {
                await Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
                renderComposerAttachments();
                Z.tokens?.scheduleDraftTokenRefresh?.();
                Z.tokens?.scheduleTokenRefresh?.(true);
              },
            });
          } else {
            openImageLightbox(att);
          }
        },
      });
      if (isYt) {
        const ytId = att.youtubeId || Z.dom.parseYouTubeUrlInfo?.(att.url || '', true)?.videoId || '';
        const thumbUrl = Z.dom.buildYouTubeThumbUrl?.(ytId) || '';
        if (thumbUrl) cardEl.appendChild(h('img', { src: thumbUrl, alt: att.name || ytId }));
        cardEl.appendChild(h('span', { className: 'zs-att-yt-play' }, makeSvg(ICONS.youtube, 18)));
        cardEl.appendChild(h('span', {
          className: 'zs-pdf-cover-pill is-yt-pill',
          textContent: rangeStr ? `YT · ${rangeStr}` : 'YT',
        }));
      } else if (isVideo) {
        const cached = att.mediaId ? Z.db?.getCachedMediaUrl?.(att.mediaId) : '';
        const vidEl = h('video', {
          className: 'zs-att-vid-preview',
          muted: true,
          playsinline: true,
          preload: 'metadata',
        });
        const pillEl = h('span', {
          className: 'zs-pdf-cover-pill is-vid-pill',
          textContent: rangeStr ? `VID · ${rangeStr}` : (att.duration ? `VID · ${Z.dom.formatTimecodeSec?.(att.duration)}` : 'VID'),
        });
        vidEl.addEventListener('loadedmetadata', () => {
          if (!att.duration && Number.isFinite(vidEl.duration) && vidEl.duration > 0) {
            att.duration = Math.round(vidEl.duration * 100) / 100;
            if (!rangeStr && pillEl.isConnected) {
              pillEl.textContent = `VID · ${Z.dom.formatTimecodeSec?.(att.duration)}`;
            }
            Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), false);
          }
          try {
            const targetT = att.startSec != null && Number(att.startSec) > 0 ? Number(att.startSec) : Math.min(0.15, (vidEl.duration || 1) * 0.1);
            if (targetT > 0) vidEl.currentTime = targetT;
          } catch (_) {}
        }, { once: true });
        if (cached) {
          vidEl.src = cached;
        } else if (att.mediaId) {
          Z.db?.ensureMediaUrl?.(att.mediaId)?.then((u) => { if (u && vidEl.isConnected) vidEl.src = u; });
        }
        cardEl.appendChild(vidEl);
        cardEl.appendChild(h('span', { className: 'zs-att-yt-play' }, makeSvg(ICONS.video, 16)));
        cardEl.appendChild(pillEl);
      } else if (isAudio) {
        const cached = att.mediaId ? Z.db?.getCachedMediaUrl?.(att.mediaId) : '';
        const audProbe = h('audio', { preload: 'metadata', style: 'display:none;' });
        const ext = String(att.name || '').match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toUpperCase() || '';
        const pillEl = h('span', {
          className: 'zs-pdf-cover-pill is-aud-pill',
          textContent: durStr ? `AUD · ${durStr}` : (ext ? `AUD · ${ext}` : 'AUD'),
        });
        audProbe.addEventListener('loadedmetadata', () => {
          if (!att.duration && Number.isFinite(audProbe.duration) && audProbe.duration > 0) {
            att.duration = Math.round(audProbe.duration * 100) / 100;
            const dLbl = Z.dom.formatTimecodeSec?.(att.duration) || '';
            if (pillEl.isConnected && dLbl) pillEl.textContent = `AUD · ${dLbl}`;
            Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), false);
          }
        }, { once: true });
        if (cached) {
          audProbe.src = cached;
        } else if (att.mediaId) {
          Z.db?.ensureMediaUrl?.(att.mediaId)?.then((u) => { if (u && audProbe.isConnected) audProbe.src = u; });
        }
        cardEl.appendChild(audProbe);
        cardEl.appendChild(h('div', { className: 'zs-att-aud-stage' },
          h('span', { className: 'zs-att-aud-icon' }, makeSvg(ICONS.audio, 22))
        ));
        cardEl.appendChild(pillEl);
      } else if (isText) {
        const keepLines = isTrimmedText && Z.tokens?.getOmittedLineBounds ? Z.tokens.getOmittedLineBounds(att.text).headKeep : 0;
        txtPreviewEl = h('div', { className: 'zs-att-txt-preview' },
          Z.dom.buildTextPreviewBody(att.text, 3, 600, true, 120, keepLines)
        );
        cardEl.appendChild(txtPreviewEl);
        cardEl.appendChild(h('span', {
          className: 'zs-pdf-cover-pill is-txt-pill',
          textContent: Z.dom.getTextFilePillLabel(att),
        }));
      } else if (isPdf) {
        const slot = h('div', { style: 'width:100%; height:100%; display:flex; align-items:center; justify-content:center;' });
        const renderPdfThumb = (cov) => {
          if (cov) slot.replaceChildren(h('img', { src: cov, alt: att.name }));
          else slot.replaceChildren(h('div', { className: 'zs-att-pdf-fallback' }, makeSvg(ICONS.pdf, 26)));
        };
        renderPdfThumb(att.coverUrl || '');
        if (!att.coverUrl && Z.pdf?.ensurePdfCoverUrl) {
          Z.pdf.ensurePdfCoverUrl(att).then((cov) => {
            if (cov && slot.isConnected) {
              renderPdfThumb(cov);
              Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), false);
            }
          });
        }
        cardEl.appendChild(slot);
        cardEl.appendChild(h('span', {
          className: 'zs-pdf-cover-pill',
          textContent: att.pageCount ? `PDF · ${att.pageCount}p` : 'PDF',
        }));
      } else {
        const cached = att.mediaId ? (Z.db?.getCachedMediaThumbUrl?.(att.mediaId) || Z.db?.getCachedMediaUrl?.(att.mediaId)) : '';
        const imgEl = h('img', { alt: att.name, decoding: 'async' });
        if (cached) {
          imgEl.src = cached;
        } else if (att.mediaId) {
          (Z.db?.ensureMediaThumbUrl?.(att.mediaId) || Z.db?.ensureMediaUrl?.(att.mediaId))?.then((u) => { if (u && imgEl.isConnected) imgEl.src = u; });
        }
        cardEl.appendChild(imgEl);
      }

      const noun = isPdf ? 'PDF' : (isYt ? 'YouTube video' : (isVideo ? 'video' : (isAudio ? 'audio' : (isText ? 'file' : 'image'))));
      eyeBtn = h('button', {
        type: 'button',
        className: 'zs-att-mini-btn' + (att.hidden ? ' is-excluded' : ''),
        title: att.hidden
          ? `Include ${noun} in AI context`
          : `Exclude ${noun} from AI context`,
        onClick: toggleAttHidden,
      }, makeSvg(att.hidden ? ICONS.eyeOff : ICONS.eye, 12));
      const topBtns = [eyeBtn];
      if (canTrimText) {
        trimBtn = h('button', {
          type: 'button',
          className: 'zs-att-mini-btn' + (isTrimmedText ? ' is-trimmed' : ''),
          title: isTrimmedText
            ? 'Restore full file in AI context'
            : 'Trim middle from AI context (keep head & tail lines)',
          onClick: (e) => {
            e.stopPropagation();
            att.trimmed = !att.trimmed;
            const trimmedNow = Boolean(canTrimText && att.trimmed);
            const ti = Z.tokens?.getAttachmentTokenInfo?.(att, modelId) || { tokens: att.tokenCount || 0, exact: Boolean(att.tokenExact) };
            const pre = ti.exact ? '' : '~';
            const showTip = !att.hidden && trimmedNow && (ti.origTokens ?? ti.tokens) > ti.tokens;
            cardEl?.classList.toggle('is-txt-trimmed', trimmedNow && !att.hidden);
            trimBtn.classList.toggle('is-trimmed', trimmedNow);
            trimBtn.title = trimmedNow
              ? 'Restore full file in AI context'
              : 'Trim middle from AI context (keep head & tail lines)';
            if (cardEl) {
              cardEl.title = `Click to view / edit ${att.name} (${formatStorageBytes(att.size)})${att.hidden ? ' · Excluded from context' : (trimmedNow ? ' · Middle trimmed in context' : '')}`;
            }
            if (tokBadgeEl) {
              tokBadgeEl.textContent = ti.tokens > 0 ? `${pre}${fmtTok(ti.tokens)} tok` : '... tok';
              tokBadgeEl.title = showTip
                ? `Trimmed in AI context: ${pre}${ti.tokens.toLocaleString('en-US')} of ${ti.origTokens.toLocaleString('en-US')} tokens`
                : '';
            }
            if (txtPreviewEl) {
              const keepNow = trimmedNow && Z.tokens?.getOmittedLineBounds ? Z.tokens.getOmittedLineBounds(att.text).headKeep : 0;
              Z.dom.applyTextPreviewZones?.(txtPreviewEl, keepNow);
            }
            Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
            Z.tokens?.scheduleDraftTokenRefresh?.();
            Z.tokens?.scheduleTokenRefresh?.(true);
          },
        }, makeSvg(ICONS.trimCut || ICONS.eye, 12));
        topBtns.push(trimBtn);
      }
      if (isYt || isVideo) {
        topBtns.push(h('button', {
          type: 'button',
          className: 'zs-att-mini-btn' + (rangeStr ? ' is-trimmed' : ''),
          title: rangeStr ? `Timecodes / FPS: ${rangeStr} (click to edit)` : 'Set start/end timecodes & FPS (1–24)',
          onClick: (e) => {
            e.stopPropagation();
            const onSaved = async () => {
              await Z.db.setDraftAttachments?.(cid, Z.db.getDraftAttachments(cid), true);
              renderComposerAttachments();
              Z.tokens?.scheduleDraftTokenRefresh?.();
              Z.tokens?.scheduleTokenRefresh?.(true);
            };
            if (isYt) openYouTubeAttachModal(att, { onSave: onSaved });
            else openVideoTimecodeModal(att, { onSave: onSaved });
          },
        }, makeSvg(ICONS.timer || ICONS.tune, 12)));
      }
      if (isYt && (att.url || att.youtubeId)) {
        const href = att.url || `https://www.youtube.com/watch?v=${att.youtubeId}`;
        topBtns.push(h('a', {
          className: 'zs-att-mini-btn',
          href,
          target: '_blank',
          rel: 'noopener noreferrer',
          title: 'Open YouTube video in new tab',
          onClick: (e) => e.stopPropagation(),
        }, makeSvg(ICONS.openExt || ICONS.arrowRight, 12)));
      } else if (isText) {
        topBtns.push(h('button', {
          type: 'button',
          className: 'zs-att-mini-btn',
          title: 'Download file',
          onClick: (e) => { e.stopPropagation(); downloadAttachmentObj(att); },
        }, makeSvg(ICONS.download, 12)));
      } else if (isPdf || isVideo || isAudio) {
        topBtns.push(h('button', {
          type: 'button',
          className: 'zs-att-mini-btn',
          title: isPdf ? 'Download PDF' : (isAudio ? 'Download audio' : 'Download video'),
          onClick: (e) => { e.stopPropagation(); downloadAttachmentObj(att); },
        }, makeSvg(ICONS.download, 12)));
      } else {
        topBtns.push(h('button', {
          type: 'button',
          className: 'zs-att-mini-btn',
          title: 'Add to Themes BG & apply',
          onClick: (e) => { e.stopPropagation(); useAttachmentAsChatBg(att); },
        }, makeSvg(ICONS.image, 12)));
      }
      topBtns.push(h('button', {
        type: 'button',
        className: 'zs-att-mini-btn danger',
        title: 'Remove attachment',
        onClick: removeAtt,
      }, makeSvg(ICONS.close, 12)));

      cardEl.appendChild(srcCornerPill);
      tokBadgeEl = h('span', { className: 'zs-att-tok-badge', 'data-att-id': att.id, textContent: tokTxt, title: tokTitle });
      cardEl.appendChild(h('div', { className: 'zs-att-img-overlay' },
        h('span', { className: 'zs-att-img-name', textContent: !isText && att._uploading ? 'Uploading...' : att.name }),
        tokBadgeEl
      ));
      cardEl.appendChild(h('div', { className: 'zs-att-img-topbtns' }, ...topBtns));
      return cardEl;
    });
    const clearAllBtn = h('button', {
      type: 'button',
      className: 'zs-att-clear-all',
      title: `Clear all attachments (${list.length})`,
      'aria-label': 'Clear all attachments',
      onClick: async (e) => {
        e.stopPropagation();
        await Z.db.setDraftAttachments?.(cid, [], true);
        renderComposerAttachments();
        Z.tokens?.scheduleDraftTokenRefresh?.();
        Z.tokens?.scheduleTokenRefresh?.(true);
        Z.io?.showToast?.('Cleared all attachments');
      },
    }, makeSvg(ICONS.trash, 15));
    tray.replaceChildren(clearAllBtn, ...cards);
    tray.scrollLeft = prevScrollLeft;
  }

  function maybeHandleLargeComposerPaste(clipText) {
    if (typeof clipText !== 'string' || !clipText) return false;
    const ytInfo = Z.dom.parseYouTubeUrlInfo?.(clipText, false);
    if (ytInfo) {
      addYouTubeAttachment(ytInfo).then((att) => {
        if (att) {
          const r = Z.dom.formatMediaRangeLabel?.(att.startSec, att.endSec);
          Z.io?.showToast?.(`Attached YouTube: ${ytInfo.videoId}${r ? ` (${r})` : ''}`);
        }
      });
      return true;
    }
    if (Z.db?.store?.prefs?.autoFileLargePaste === false) return false;
    if (clipText.length <= 25000) return false;
    const cid = Z.db?.store?.prefs?.activeChatId || Z.db?.getActiveChat?.()?.id;
    const existing = new Set((cid ? (Z.db?.getDraftAttachments?.(cid) || []) : []).map(a => a?.name).filter(Boolean));
    let idx = 1;
    while (existing.has(`pasted_${idx}.txt`)) idx++;
    const fname = `pasted_${idx}.txt`;
    const f = new File([clipText], fname, { type: 'text/plain;charset=utf-8' });
    handleComposerFiles([f]);
    Z.io?.showToast?.(`Pasted ${(clipText.length / 1000).toFixed(1)}K chars as ${fname}`);
    return true;
  }

  let composerFilesQueue = Promise.resolve();

  function handleComposerFiles(fileList) {
    const arr = Array.from(fileList || []);
    if (!arr.length) return Promise.resolve(0);
    const queuedCid = Z.db?.store?.prefs?.activeChatId || '';

    const next = composerFilesQueue.catch(() => {}).then(async () => {
      await Z.db.initDb();
      const cid = queuedCid || Z.db.store.prefs.activeChatId;
      if (!cid) return 0;

      const toUploadDrive = Boolean(Z.db.store.prefs.uploadMediaToDrive);
      const drvCfg = toUploadDrive && Z.pdf?.getDriveSplitConfig ? Z.pdf.getDriveSplitConfig() : null;
      const splitMaxPages = drvCfg ? drvCfg.maxPages : (Z.pdf?.PDF_MAX_PAGES_PER_PART || 900);
      const splitMaxBytes = drvCfg ? drvCfg.maxBytes : (Z.pdf?.PDF_MAX_LOCAL_BYTES || (24 * 1024 * 1024));
      const appendedItems = [];

      const preparedQueue = [];
      for (const file of arr) {
        if (!file) continue;
        const mime = String(file.type || '').toLowerCase().split(';')[0].trim();
        const name = String(file.name || '').trim() || (
          mime.startsWith('image/') ? `image_${Date.now()}.png` : (
            mime.startsWith('video/') ? `video_${Date.now()}.mp4` : (
              mime.startsWith('audio/') ? `audio_${Date.now()}.mp3` : 'file.txt'
            )
          )
        );
        const isImg = mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(name);
        const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(name);
        const isVideo = !mime.startsWith('audio/') && (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv|ogv|3gp|mpeg|mpg|flv|wmv)$/i.test(name));
        const isAudio = !isVideo && (mime.startsWith('audio/') || /\.(mp3|flac|wav|ogg|oga|opus|m4a|aac|weba|aiff|aif|wma)$/i.test(name));

        if (isPdf && Z.pdf?.splitPdfFileIfNeedsSplit) {
          if (Number(file.size) > 8 * 1024 * 1024) {
            Z.io?.showToast?.(`Inspecting / splitting "${name}" (${formatStorageBytes(file.size)})...`, 3500);
          }
          try {
            const parts = await Z.pdf.splitPdfFileIfNeedsSplit(file, {
              maxPages: splitMaxPages,
              maxBytes: splitMaxBytes,
            });
            if (parts.some(p => p.wasSplit)) {
              const origP = parts[0]?.origTotalPages || '';
              Z.io?.showToast?.(`Split "${name}"${origP ? ` (${origP}p)` : ''} into ${parts.length} parts (<= ${splitMaxPages}p, <= ${(splitMaxBytes / 1048576).toFixed(0)}MB)`, 4000);
            }
            for (const p of parts) {
              preparedQueue.push({
                file: p.file,
                mime: 'application/pdf',
                name: p.file.name,
                isImg: false,
                isPdf: true,
                isVideo: false,
                isAudio: false,
                pageCount: p.pageCount || 0,
                coverUrl: p.coverUrl || '',
              });
            }
          } catch (err) {
            Z.io?.showToast?.(`Cannot attach "${name}": ${err?.message || 'unsupported PDF'}`, 5500);
          }
        } else {
          preparedQueue.push({ file, mime, name, isImg, isPdf, isVideo, isAudio, pageCount: 0, coverUrl: '' });
        }
      }

      for (const item of preparedQueue) {
        const { file, mime, name, isImg, isPdf, isVideo, isAudio, pageCount, coverUrl } = item;
        if (isImg || isPdf || isVideo || isAudio) {
          const kind = isImg ? 'image' : (isPdf ? 'pdf' : (isVideo ? 'video' : 'audio'));
          const finalMime = isAudio
            ? resolveAudioMimeType(name, mime)
            : (mime || (isImg ? 'image/png' : (isVideo ? 'video/mp4' : 'application/pdf')));
          const useDrive = Boolean(Z.rpc?.shouldUploadAttachmentToDrive
            ? Z.rpc.shouldUploadAttachmentToDrive({ kind })
            : (toUploadDrive && kind === 'pdf'));
          const sha256 = await Z.db.computeSha256Hex(file);
          const att = {
            id: uid('att'),
            kind,
            name,
            mimeType: finalMime,
            size: Number(file.size) || 0,
            sha256,
          };
          if (isPdf && pageCount > 0) att.pageCount = pageCount;
          if (isPdf && coverUrl) att.coverUrl = coverUrl;
          const existingDrive = useDrive ? Z.db.getDriveEntry?.(sha256) : null;
          if (useDrive && existingDrive?.driveId) {
            att.driveId = existingDrive.driveId;
          }
          if (!useDrive || !att.driveId) {
            const savedRec = await Z.db.saveMediaBlob({ sha256, blob: file, mimeType: finalMime, name, kind, pageCount, coverUrl });
            if (savedRec) att.mediaId = savedRec.id;
          }
          if (!useDrive && Number(file.size) > 25 * 1024 * 1024) {
            Z.io?.showToast?.(`"${name}" (${formatStorageBytes(file.size)}) exceeds Google's ~25 MB inline RPC limit — stored locally only.`, 4800);
          }
          if (useDrive && !att.driveId && Z.rpc?.uploadBlobToDrive) {
            att._uploading = true;
            att._uploadPromise = (async () => {
              try {
                const res = await Z.rpc.uploadBlobToDrive({ blob: file, name, mimeType: finalMime, sha256 });
                if (res?.driveId) att.driveId = res.driveId;
              } catch (err) {
                att._uploadErr = String(err?.message || err);
                if (!att.mediaId) {
                  const rec = await Z.db.saveMediaBlob({ sha256, blob: file, mimeType: finalMime, name, kind, pageCount, coverUrl });
                  if (rec) att.mediaId = rec.id;
                }
              } finally {
                delete att._uploading;
                delete att._uploadPromise;
                const liveDraft = Z.db.getDraftAttachments?.(cid) || [];
                if (liveDraft.includes(att)) {
                  await Z.db.setDraftAttachments?.(cid, liveDraft, true);
                }
                if (Z.db?.store?.prefs?.activeChatId === cid) {
                  renderComposerAttachments();
                  Z.tokens?.scheduleTokenRefresh?.(true);
                }
              }
            })();
          }
          appendedItems.push(att);
        } else if (isTextFileObj(file)) {
          const txt = await file.text();
          appendedItems.push({
            id: uid('att'),
            kind: 'text',
            name,
            mimeType: mime || 'text/plain',
            size: Number(file.size) || new Blob([txt]).size,
            text: txt,
          });
        } else {
          Z.io?.showToast?.(`Skipped unsupported file: ${name}`);
        }
      }

      if (appendedItems.length > 0) {
        const latest = [...(Z.db.getDraftAttachments?.(cid) || []), ...appendedItems];
        await Z.db.setDraftAttachments?.(cid, latest, true);
        if (Z.db?.store?.prefs?.activeChatId === cid) {
          renderComposerAttachments();
          Z.tokens?.scheduleTokenRefresh?.(true);
        }
      }
      return appendedItems.length;
    });

    composerFilesQueue = next.catch(() => 0);
    return next;
  }

  function appendMarkedInline(container, text, query) {
    const raw = String(text || '');
    const q = String(query || '').trim();
    if (!q) {
      container.textContent = raw;
      return;
    }
    const lower = raw.toLowerCase();
    const ql = q.toLowerCase();
    const frag = document.createDocumentFragment();
    let pos = 0;
    let idx = lower.indexOf(ql, pos);
    while (idx !== -1) {
      if (idx > pos) frag.appendChild(document.createTextNode(raw.slice(pos, idx)));
      frag.appendChild(h('mark', { textContent: raw.slice(idx, idx + q.length) }));
      pos = idx + q.length;
      idx = lower.indexOf(ql, pos);
    }
    if (pos < raw.length) frag.appendChild(document.createTextNode(raw.slice(pos)));
    container.replaceChildren(frag);
  }

  function findPromptMatch(p, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return { matched: true, titleMatched: true, bodyStart: -1, bodyLen: 0, rawText: '' };
    const title = String(p?.title || '');
    const titleMatched = title.toLowerCase().includes(q);
    const rawText = String(p?.text || '');
    const bodyStart = rawText.toLowerCase().indexOf(q);
    return {
      matched: titleMatched || bodyStart !== -1,
      titleMatched,
      bodyStart,
      bodyLen: bodyStart !== -1 ? q.length : 0,
      rawText,
    };
  }

  let prevRenderedPromptsFilterKey = '';
  function renderPromptsList() {
    if (!uiRefs) return;
    const store = Z.db.store;
    const activeChat = Z.db.getActiveChat?.();
    const activeSysId = Z.db.getChatSystemPromptId ? Z.db.getChatSystemPromptId(activeChat) : (store.prefs.activeSystemId ?? null);
    if (store.prefs.activeSystemId !== activeSysId) store.prefs.activeSystemId = activeSysId;
    const q = (Z.uiState.promptFilter || '').trim();
    const qLow = q.toLowerCase();
    const keepScroll = q === prevRenderedPromptsFilterKey;
    const prevScrollTop = keepScroll ? (uiRefs.promptsListBox?.scrollTop || 0) : 0;
    prevRenderedPromptsFilterKey = q;

    const applyPromptSelection = (nextId) => {
      Z.db.setChatSystemPrompt?.(nextId);
      renderPromptsList();
      renderStatus();
      Z.tokens?.scheduleTokenRefresh?.(true);
    };

    const showNone = !q || 'no system instruction'.includes(qLow);
    const noneRow = showNone ? h('label', {
      className: 'zs-prompt-item' + (!activeSysId ? ' active' : ''),
    },
      h('div', { className: 'zs-prompt-row' },
        h('input', {
          type: 'radio',
          name: '__zero_sys_prompt',
          checked: !activeSysId,
          onChange: () => applyPromptSelection(null),
        }),
        h('span', { style: 'font-size:12.5px;', textContent: '(No system instruction)' })
      )
    ) : null;

    const matchedPrompts = [];
    for (const p of store.prompts) {
      const m = findPromptMatch(p, q);
      if (m.matched) matchedPrompts.push({ p, m });
    }

    let folderRenameFocusTarget = null;

    const buildPromptItemNode = ({ p, m }) => {
      const isSys = activeSysId === p.id;
      const isConfirmDel = confirmingDeletePromptId === p.id;
      const firstLine = getFirstLinePreview(p.text);
      const nameEl = h('span', { className: 'zs-prompt-name' });
      appendMarkedInline(nameEl, p.title || 'Untitled', q);
      const firstEl = h('span', { className: 'zs-prompt-first' });
      if (q && m.bodyStart >= 0) {
        appendMarkedSnippet(firstEl, m.rawText, m.bodyStart, m.bodyLen, 22);
      } else {
        firstEl.textContent = firstLine || '(empty)';
      }

      const openEditPrompt = () => {
        confirmingDeletePromptId = null;
        confirmingDeleteChatId = null;
        confirmingDeleteFolderKey = null;
        openPromptEditorModal(p);
      };

      const row = h('div', {
        className: 'zs-prompt-item' + (isSys ? ' active' : '') + (isConfirmDel ? ' confirming-del' : ''),
        'data-prompt-id': p.id,
        onClick: () => {
          if (confirmingDeletePromptId === p.id) {
            confirmingDeletePromptId = null;
            renderPromptsList();
            return;
          }
          applyPromptSelection(p.id);
        },
        onPointerenter: (e) => {
          showSidePreview(e.currentTarget, 'left', () => {
            const bodyEl = h('div', { className: 'zs-side-preview-body' });
            appendMarkedMultiline(bodyEl, p.text || '', q);
            return [
              h('div', { className: 'zs-side-preview-title', textContent: p.title || 'Untitled' }),
              h('div', { className: 'zs-side-preview-label', textContent: isSys ? 'Active system instruction (this chat)' : 'System prompt' }),
              bodyEl,
            ];
          });
        },
        onPointerleave: scheduleHidePreview,
        onContextmenu: (e) => {
          e.preventDefault();
          e.stopPropagation();
          openTreeActionMenu({ kind: 'prompt', item: p, x: e.clientX, y: e.clientY, isContext: true, onEdit: openEditPrompt });
        },
      },
        h('div', { className: 'zs-prompt-row' },
          h('input', {
            type: 'radio',
            name: '__zero_sys_prompt',
            title: 'Bind to current chat as System Instruction',
            checked: isSys,
            onClick: (e) => e.stopPropagation(),
            onChange: () => applyPromptSelection(p.id),
          }),
          makeStarIndicatorBtn('prompt', p),
          h('div', { className: 'zs-prompt-main' }, nameEl, firstEl),
          h('div', { className: 'zs-nav-trail is-prompt' },
            isConfirmDel
              ? h('div', { className: 'zs-nav-actions is-confirming' },
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act confirm-del',
                    title: 'Confirm delete prompt',
                    onClick: async (e) => {
                      e.stopPropagation();
                      confirmingDeletePromptId = null;
                      await deletePromptInteractive(p, true);
                    },
                  }, makeSvg(ICONS.trash, 14)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act cancel-del',
                    title: 'Cancel',
                    onClick: (e) => {
                      e.stopPropagation();
                      confirmingDeletePromptId = null;
                      renderPromptsList();
                    },
                  }, makeSvg(ICONS.close, 14))
                )
              : h('div', { className: 'zs-nav-actions' },
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act' + (p.starred ? ' is-starred' : ''),
                    title: p.starred ? 'Remove from Favorites' : 'Add to Favorites (★)',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      Z.db?.toggleItemStar?.('prompt', p.id);
                    },
                  }, makeSvg(p.starred ? ICONS.star : ICONS.starOutline, 14)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Move to folder...',
                    onClick: (e) => {
                      e.stopPropagation();
                      openTreeActionMenu({ kind: 'prompt', item: p, anchorEl: e.currentTarget, onEdit: openEditPrompt });
                    },
                  }, makeSvg(ICONS.moveFolder, 14)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Duplicate prompt',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      Z.io?.duplicatePrompt?.(p.id);
                    },
                  }, makeSvg(ICONS.copy, 14)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Edit prompt',
                    onClick: (e) => {
                      e.stopPropagation();
                      openEditPrompt();
                    },
                  }, makeSvg(ICONS.edit, 14)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act',
                    title: 'Export prompt (.md)',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      Z.io?.exportPromptMarkdown?.(p.id);
                    },
                  }, makeSvg(ICONS.download, 14)),
                  h('button', {
                    type: 'button',
                    className: 'zs-nav-act danger',
                    title: 'Delete prompt',
                    onClick: (e) => {
                      e.stopPropagation();
                      hidePreviewNow();
                      confirmingDeletePromptId = p.id;
                      const hadCh = confirmingDeleteChatId !== null;
                      confirmingDeleteChatId = null;
                      confirmingDeleteFolderKey = null;
                      renderPromptsList();
                      if (hadCh) renderChatsList();
                    },
                  }, makeSvg(ICONS.trash, 14))
                )
          )
        )
      );
      setupTreeItemDrag(row, 'prompt', p, () => uiRefs?.promptsListBox);
      return row;
    };

    const buckets = buildFolderTreeBuckets('prompt', matchedPrompts, e => e.p);
    const renderFolderItem = (f) => {
      const fEntries = buckets.byFolder.get(f.id) || [];
      const titleHit = Boolean(qLow && String(f.title || '').toLowerCase().includes(qLow));
      if (q && fEntries.length === 0 && !titleHit) return null;
      const childNodes = fEntries.map(buildPromptItemNode);
      const allCount = store.prompts.filter(x => x && x.folderId === f.id).length;
      return buildFolderBlock({
        kind: 'prompt',
        folder: f,
        childNodes,
        totalCount: q ? fEntries.length : allCount,
        isForcedOpen: Boolean(q && fEntries.length > 0),
        queryText: q,
        exactSearch: false,
        caseSearch: false,
        onRenameFocus: (inp) => { folderRenameFocusTarget = inp; },
      });
    };

    const listNodes = [];
    if (noneRow) listNodes.push(noneRow);
    listNodes.push(makeRootDropStrip('prompt'));
    let hasTreeContent = false;
    for (const f of buckets.starredFolders) { const fn = renderFolderItem(f); if (fn) { listNodes.push(fn); hasTreeContent = true; } }
    for (const e of buckets.starredRoot) { listNodes.push(buildPromptItemNode(e)); hasTreeContent = true; }
    for (const f of buckets.normalFolders) { const fn = renderFolderItem(f); if (fn) { listNodes.push(fn); hasTreeContent = true; } }
    for (const e of buckets.normalRoot) { listNodes.push(buildPromptItemNode(e)); hasTreeContent = true; }

    if (!noneRow && !hasTreeContent) {
      uiRefs.promptsListBox.replaceChildren(
        h('div', { style: 'padding:12px 10px; font-size:12px; color:var(--ais-muted, #9aa0a6);', textContent: 'No prompts match search' })
      );
    } else {
      uiRefs.promptsListBox.replaceChildren(...listNodes);
      if (keepScroll && uiRefs.promptsListBox.scrollTop !== prevScrollTop) {
        uiRefs.promptsListBox.scrollTop = prevScrollTop;
      }
    }
    if (folderRenameFocusTarget) {
      requestAnimationFrame(() => {
        if (!folderRenameFocusTarget.isConnected) return;
        try { folderRenameFocusTarget.focus({ preventScroll: true }); } catch (_) { folderRenameFocusTarget.focus(); }
        folderRenameFocusTarget.select();
      });
    }
  }

  function renderChatMessages() {
    if (!uiRefs) return;
    Z.perf?.cancelHydration?.();
    if (!Z.db?.store?.ready) {
      uiRefs.titleInput.value = '';
      uiRefs.syncTopTitleUi?.();
      uiRefs.chatCol.replaceChildren(
        h('div', { className: 'zs-empty-state' },
          h('h2', { textContent: 'Loading studio...' }),
          h('p', { textContent: 'Opening local IndexedDB workspace.' })
        )
      );
      return;
    }
    const chat = Z.db.getActiveChat();
    if (!chat) {
      uiRefs.titleInput.value = '';
      uiRefs.syncTopTitleUi?.();
      uiRefs.chatCol.replaceChildren();
      renderChatsList();
      return;
    }
    uiRefs.titleInput.value = chat.title || '';
    uiRefs.syncTopTitleUi?.();
    if (!Z.db.store.bodies.has(chat.id)) {
      if ((chat.messageCount || 0) > 0) {
        uiRefs.chatCol.replaceChildren(
          h('div', { className: 'zs-empty-state' },
            h('h2', { textContent: chat.title || 'Loading chat...' }),
            h('p', { textContent: 'Loading chat messages...' })
          )
        );
      }
      if (!chat._zsLoadingBody) {
        chat._zsLoadingBody = true;
        Z.db.loadChatBody(chat.id).then(() => {
          chat._zsLoadingBody = false;
          if (chat.id === Z.db.store.prefs.activeChatId) renderChatMessages();
        }).catch(() => { chat._zsLoadingBody = false; });
      }
      return;
    }
    const messages = Z.db.getActiveMessages();

    if (!messages.length) {
      uiRefs.chatCol.replaceChildren(
        h('div', { className: 'zs-empty-state' },
          h('h2', { textContent: 'Remake for AI Studio by Alex(GoD) aka WyccStreams' }),
          h('div', { className: 'zs-empty-links' },
            h('a', {
              className: 'zs-empty-link is-gh',
              href: 'https://github.com/darthalex2014/Remake-For-Ai-Studio',
              target: '_blank',
              rel: 'noopener noreferrer',
              textContent: 'GitHub',
            }),
            h('span', { className: 'zs-empty-sep', textContent: '|' }),
            h('a', {
              className: 'zs-empty-link is-tg',
              href: 'https://t.me/WyccStreams',
              target: '_blank',
              rel: 'noopener noreferrer',
              textContent: 'Telegram',
            })
          ),
          h('p', { textContent: 'Type a message below — your chats and prompts are saved locally.' })
        )
      );
      renderChatsList();
      Z.emit('chat:rendered', { chatId: chat.id, count: 0 });
      Z.minimap?.scheduleUpdate?.();
      return;
    }

    const logicalEntries = [];
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (!m) continue;
      const next = (i + 1 < messages.length) ? messages[i + 1] : null;
      if (m.abGroupId && next && next.abGroupId === m.abGroupId) {
        logicalEntries.push({ type: 'pair', mA: m, mB: next, idxA: i });
        i++;
      } else {
        logicalEntries.push({ type: 'single', m, idx: i });
      }
    }

    const total = logicalEntries.length;
    const minVirtTurns = Z.perf?.TURN_VIRT_MIN_TURNS || 36;
    const keptSlots = Z.perf?.MAX_KEPT_SLOTS || 28;
    const useProgressive = total > minVirtTurns && Boolean(Z.turns?.buildPlaceholderTurnCard) && Boolean(Z.perf?.scheduleHydration);
    const immediateStart = useProgressive ? Math.max(0, total - keptSlots) : 0;

    const turnNodes = logicalEntries.map((entry, k) => {
      if (entry.type === 'pair') {
        const { mA, mB, idxA } = entry;
        const editingAny = Z.uiState.editingTurnId === mA.id || Z.uiState.editingTurnId === mB.id;
        if (useProgressive && k < immediateStart && !editingAny && !mA.isStreaming && !mB.isStreaming && Z.turns?.buildPlaceholderTurnPair) {
          return Z.turns.buildPlaceholderTurnPair(mA, mB);
        }
        if (Z.turns?.buildTurnPair) return Z.turns.buildTurnPair(mA, mB, idxA, chat, messages);
        return h('div', { className: 'zs-turn-pair', 'data-ab-group': mA.abGroupId || '', 'data-msg-id': mA.id, 'data-pair-b-id': mB.id },
          Z.turns?.buildTurnCard ? Z.turns.buildTurnCard(mA, idxA, chat, messages) : h('div', { className: 'zs-turn' }),
          Z.turns?.buildTurnCard ? Z.turns.buildTurnCard(mB, idxA + 1, chat, messages) : h('div', { className: 'zs-turn' })
        );
      }
      const { m, idx } = entry;
      if (useProgressive && k < immediateStart && Z.uiState.editingTurnId !== m.id && !m.isStreaming) {
        return Z.turns.buildPlaceholderTurnCard(m);
      }
      if (Z.turns?.buildTurnCard) return Z.turns.buildTurnCard(m, idx, chat, messages);
      return h('div', { className: `zs-turn role-${m.role}`, 'data-msg-id': m.id },
        h('div', { className: 'zs-author-row' }, h('span', { className: 'zs-author-name', textContent: m.role === 'user' ? 'User' : 'Model' })),
        h('div', { className: 'zs-md zs-turn-body', textContent: m.text || '' })
      );
    });

    uiRefs.chatCol.replaceChildren(...turnNodes);
    renderChatsList();
    updateComposerButtons();
    if (Z.uiState.activeFind?.chatId === chat.id && Z.uiState.activeFind?.query) {
      reapplyActiveFindOnNode(uiRefs.chatCol);
      syncFindBarUi();
    } else if (Z.uiState.activeFind?.chatId && Z.uiState.activeFind.chatId !== chat.id) {
      clearActiveFind(true);
    } else {
      syncFindBarUi();
    }
    Z.perf?.scheduleHydration?.(uiRefs.scroller, uiRefs.chatCol);
    Z.emit('chat:rendered', { chatId: chat.id, count: messages.length });
    syncJumpBottomBtn();
    requestAnimationFrame(() => {
      Z.minimap?.updateLayout?.(true);
      Z.turns?.syncPinnedSubheads?.();
      syncJumpBottomBtn();
    });
  }

  let ctxBackdropEl = null;
  let ctxSearchQuery = '';
  let ctxRoleFilter = 'all';
  let ctxCaseSensitive = false;
  let ctxRegexMode = false;
  let ctxSortMode = 'order'; // 'order' | 'tok_desc' | 'tok_asc'

  function closeContextManagerModal() {
    if (!ctxBackdropEl) return;
    const ref = ctxBackdropEl;
    ctxBackdropEl = null;
    ref._cleanup?.();
    ref.remove();
  }

  function refreshContextManagerIfOpen() {
    if (ctxBackdropEl && ctxBackdropEl.isConnected && typeof ctxBackdropEl._rerender === 'function') {
      ctxBackdropEl._rerender();
    }
  }

  function jumpToTurnById(msgId, expandThought = false) {
    const sc = uiRefs?.scroller;
    const col = uiRefs?.chatCol;
    if (!sc || !col || !msgId) return false;
    const findEl = () => col.querySelector(`.zs-turn[data-msg-id="${msgId}"]`)
      || col.querySelector(`.zs-turn-pair[data-msg-id="${msgId}"]`)
      || col.querySelector(`.zs-turn-pair[data-pair-b-id="${msgId}"]`);
    let target = findEl();
    if (!target) return false;
    const scrollTarget = target.closest('.zs-turn-pair') || target;
    sc.scrollTop = Math.max(0, scrollTarget.offsetTop - 18);
    Z.perf?.syncBidirectionalTurnWindow?.();
    target = findEl() || target;
    if (target.dataset?.zsPlaceholder === '1' && Z.turns?.hydrateTurnEl) {
      Z.turns.hydrateTurnEl(target);
      target = col.querySelector(`.zs-turn[data-msg-id="${msgId}"]`) || findEl() || target;
    }
    if (expandThought) {
      const thCard = target.querySelector('.zs-thought-card');
      if (thCard && !thCard.classList.contains('expanded')) {
        thCard.querySelector('.zs-thought-head')?.click?.();
      }
    }
    const finalHost = target.closest('.zs-turn-pair') || target;
    sc.scrollTop = Math.max(0, finalHost.offsetTop - 18);
    Z.perf?.syncBidirectionalTurnWindow?.();
    Z.minimap?.updateLayout?.(false);
    Z.turns?.syncPinnedSubheads?.();
    syncJumpBottomBtn();
    highlightTurnBrief(target);
    return true;
  }

  function notifyUndecidedDualPair(grpId) {
    const sc = uiRefs?.scroller;
    const col = uiRefs?.chatCol;
    if (!sc || !col || !grpId) return false;
    let pairEl = col.querySelector(`.zs-turn-pair[data-ab-group="${grpId}"]`);
    if (pairEl) {
      sc.scrollTop = Math.max(0, pairEl.offsetTop - 22);
      Z.perf?.syncBidirectionalTurnWindow?.();
      pairEl = col.querySelector(`.zs-turn-pair[data-ab-group="${grpId}"]`) || pairEl;
      if (pairEl.dataset?.zsPlaceholder === '1' && Z.turns?.hydrateTurnEl) {
        pairEl = Z.turns.hydrateTurnEl(pairEl) || pairEl;
      }
      sc.scrollTop = Math.max(0, pairEl.offsetTop - 22);
      Z.perf?.syncBidirectionalTurnWindow?.();
      Z.minimap?.updateLayout?.(false);
      Z.turns?.syncPinnedSubheads?.();
      syncJumpBottomBtn();
      highlightTurnBrief(pairEl);
    }
    Z.io?.showToast?.('Choose variant A or B before sending the next message');
    return Boolean(pairEl);
  }

  function openContextManagerModal(focusSearch = false) {
    if (ctxBackdropEl && ctxBackdropEl.isConnected) {
      if (focusSearch) ctxBackdropEl._focusSearch?.();
      else closeContextManagerModal();
      return;
    }
    const host = document.getElementById('__zero_root') || document.body;
    const chat = Z.db?.getActiveChat?.();
    if (!host || !chat) return;
    hidePreviewNow();

    let filterPopOpen = false;
    let deleteSelectMode = false;
    const selectedDeleteIds = new Set();
    let lastAnchorTurnId = null;
    let confirmDeleteStep = false;
    let visibleMsgOrder = [];
    const renderedCardRefs = new Map();

    const closeModal = () => closeContextManagerModal();
    const onKey = (e) => {
      if (document.querySelector('.zs-confirm-backdrop, .zs-prompt-modal-backdrop')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (filterPopOpen) {
          closeFilterPop();
          return;
        }
        if (confirmDeleteStep) {
          confirmDeleteStep = false;
          syncDelBar();
          return;
        }
        if (deleteSelectMode) {
          setDeleteMode(false);
          return;
        }
        closeModal();
      }
    };

    const backdrop = h('div', {
      className: 'zs-ctx-backdrop',
      onClick: (e) => { if (e.target === backdrop) closeModal(); },
    });
    const dialog = h('div', {
      className: 'zs-ctx-dialog',
      role: 'dialog',
      'aria-label': 'Context Manager & Smart Search',
      onClick: (e) => {
        e.stopPropagation();
        if (filterPopOpen && !filterWrap.contains(e.target)) closeFilterPop();
      },
    });

    const syncRecalcBtn = () => {
      const st = Z.tokens?.getRecalcState?.();
      if (st?.running) {
        recalcBtn.textContent = `Counting ${st.done}/${st.total}…`;
        recalcBtn.classList.add('is-active');
        recalcBtn.title = 'Click to stop API recalculation';
      } else {
        recalcBtn.textContent = 'Recalc API';
        recalcBtn.classList.remove('is-active');
        recalcBtn.title = 'Recalculate exact tokens for all messages via Google API';
      }
    };

    const recalcBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-pill-btn',
      title: 'Recalculate exact tokens for all messages via Google API',
      textContent: 'Recalc API',
      onClick: () => {
        recalcBtn.blur();
        const st = Z.tokens?.getRecalcState?.();
        if (st?.running) {
          Z.tokens?.cancelRecalcActiveChat?.();
        } else {
          Z.tokens?.recalcActiveChatExactTokens?.();
        }
        syncRecalcBtn();
      },
    });

    const resetBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-pill-btn',
      textContent: 'Reset filters',
      onClick: () => {
        resetBtn.blur();
        const msgs = Z.db.getActiveMessages?.() || [];
        let changed = false;
        let touchedAttOrCode = false;
        for (const m of msgs) {
          if (!m) continue;
          if (m.hidden || m.shielded || typeof m.thoughtHidden === 'boolean') changed = true;
          delete m.hidden;
          delete m.shielded;
          delete m.thoughtHidden;
          if (Array.isArray(m.omittedCodeBlocks) && m.omittedCodeBlocks.length) {
            delete m.omittedCodeBlocks;
            changed = true;
            touchedAttOrCode = true;
          }
          if (Array.isArray(m.attachments)) {
            for (const att of m.attachments) {
              if (att?.hidden || att?.trimmed) {
                if (att.hidden) att.hidden = false;
                if (att.trimmed) delete att.trimmed;
                changed = true;
                touchedAttOrCode = true;
              }
            }
          }
        }
        ctxSearchQuery = '';
        ctxRoleFilter = 'all';
        ctxCaseSensitive = false;
        ctxRegexMode = false;
        ctxSortMode = 'order';
        searchInp.value = '';
        if (changed) {
          Z.db.markChatDirty(chat.id);
          if (touchedAttOrCode) renderChatMessages();
          else Z.turns?.syncTurnContextStates?.();
          Z.tokens?.scheduleTokenRefresh?.(true);
        }
        renderList();
        Z.io?.showToast?.('Context filters reset');
      },
    });

    const delModeIcoSlot = h('span', { style: 'display:inline-flex;align-items:center;' }, makeSvg(ICONS.trash, 15));
    const delModeLbl = h('span', { textContent: 'Delete messages' });
    const delModeBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-pill-btn is-danger',
      title: 'Select specific messages to permanently delete from chat',
      onClick: () => {
        delModeBtn.blur();
        setDeleteMode(!deleteSelectMode);
      },
    }, delModeIcoSlot, delModeLbl);

    const closeBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-close',
      title: 'Close (Esc)',
      onClick: closeModal,
    }, makeSvg(ICONS.close, 18));

    const hdr = h('div', { className: 'zs-ctx-hdr' },
      h('div', { className: 'zs-ctx-hdr-actions' }, recalcBtn, resetBtn, delModeBtn),
      closeBtn
    );

    const barFill = h('div', { className: 'zs-ctx-bar-fill' });
    const statsRow = h('div', { className: 'zs-ctx-stats-row' });
    const budget = h('div', { className: 'zs-ctx-budget' },
      h('div', { className: 'zs-ctx-bar-track' }, barFill),
      statsRow
    );

    const searchInp = h('input', {
      type: 'text',
      className: 'zs-ctx-search-inp',
      placeholder: 'Search messages, files, thoughts...',
      value: ctxSearchQuery,
      onInput: () => {
        ctxSearchQuery = searchInp.value;
        renderList();
      },
    });
    const clearSearchBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-search-clear',
      title: 'Clear search',
      textContent: '×',
      onClick: () => {
        ctxSearchQuery = '';
        searchInp.value = '';
        renderList();
        searchInp.focus();
      },
    });
    const searchBox = h('div', { className: 'zs-ctx-search-box' },
      h('span', { className: 'zs-ctx-search-ico' }, makeSvg(ICONS.search, 16)),
      searchInp,
      clearSearchBtn
    );

    const filterDefs = [
      ['all', 'All'],
      ['user', '👤 User'],
      ['files', '📎 Files'],
      ['model', '🤖 Model'],
      ['thoughts', '✨ Thoughts'],
      ['code', '</> Code'],
      ['hidden', 'Hidden'],
      ['shielded', 'Shielded'],
    ];
    const filterBtns = {};
    const filterTabs = h('div', { className: 'zs-ctx-filter-tabs' });
    for (const [id, label] of filterDefs) {
      const b = h('button', {
        type: 'button',
        className: 'zs-ctx-pill-btn',
        textContent: label,
        onClick: () => {
          b.blur();
          ctxRoleFilter = id;
          renderList();
        },
      });
      filterBtns[id] = b;
      filterTabs.appendChild(b);
    }
    const caseBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-pill-btn',
      title: 'Case sensitive',
      textContent: 'Aa',
      onClick: () => { caseBtn.blur(); ctxCaseSensitive = !ctxCaseSensitive; renderList(); },
    });
    const regexBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-pill-btn',
      title: 'Regular expression',
      textContent: '.*',
      onClick: () => { regexBtn.blur(); ctxRegexMode = !ctxRegexMode; renderList(); },
    });
    const filterPop = h('div', { className: 'zs-ctx-filter-pop', hidden: true },
      filterTabs,
      h('div', { className: 'zs-ctx-filter-opt-row' }, caseBtn, regexBtn)
    );
    filterPop.hidden = true;

    const closeFilterPop = () => {
      if (!filterPopOpen) return;
      filterPopOpen = false;
      filterPop.hidden = true;
      filterToggleBtn.classList.remove('is-open');
    };
    const filterToggleBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-pill-btn',
      title: 'Filters & Search options',
      textContent: 'Filter ▾',
      onClick: (e) => {
        e.stopPropagation();
        filterToggleBtn.blur();
        filterPopOpen = !filterPopOpen;
        filterPop.hidden = !filterPopOpen;
        filterToggleBtn.classList.toggle('is-open', filterPopOpen);
      },
    });
    const filterWrap = h('div', { className: 'zs-ctx-filter-wrap' }, filterToggleBtn, filterPop);

    const sortLabels = { order: 'Sort: # 1→N', tok_desc: 'Sort: Tokens ↓', tok_asc: 'Sort: Tokens ↑' };
    const sortBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-pill-btn',
      title: 'Cycle sort order: Turn # (1→N) / Tokens descending / Tokens ascending',
      textContent: sortLabels[ctxSortMode] || 'Sort: # 1→N',
      onClick: () => {
        sortBtn.blur();
        ctxSortMode = ctxSortMode === 'order' ? 'tok_desc' : (ctxSortMode === 'tok_desc' ? 'tok_asc' : 'order');
        renderList();
      },
    });

    const searchBar = h('div', { className: 'zs-ctx-search-bar' }, searchBox, filterWrap, sortBtn);
    const listEl = h('div', { className: 'zs-ctx-list' });

    const delInfoEl = h('div', { className: 'zs-ctx-del-info' });
    const delActionsEl = h('div', { className: 'zs-ctx-del-actions' });
    const delBar = h('div', { className: 'zs-ctx-del-bar' }, delInfoEl, delActionsEl);

    const selAllBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-del-btn',
      textContent: 'Select all',
      onClick: () => {
        selAllBtn.blur();
        confirmDeleteStep = false;
        for (const id of visibleMsgOrder) selectedDeleteIds.add(id);
        if (visibleMsgOrder.length) lastAnchorTurnId = visibleMsgOrder[visibleMsgOrder.length - 1];
        syncDeleteSelectionUi();
      },
    });
    const clearSelBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-del-btn',
      textContent: 'Clear',
      onClick: () => {
        clearSelBtn.blur();
        confirmDeleteStep = false;
        selectedDeleteIds.clear();
        lastAnchorTurnId = null;
        syncDeleteSelectionUi();
      },
    });
    const execDelBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-del-btn is-exec',
      textContent: 'Delete (0)',
      onClick: () => {
        execDelBtn.blur();
        if (!selectedDeleteIds.size) return;
        confirmDeleteStep = true;
        syncDelBar();
      },
    });
    const backConfirmBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-del-btn',
      textContent: 'Back',
      onClick: () => {
        backConfirmBtn.blur();
        confirmDeleteStep = false;
        syncDelBar();
      },
    });
    const confirmDelBtn = h('button', {
      type: 'button',
      className: 'zs-ctx-del-btn is-confirm-yes',
      textContent: 'Confirm Delete',
      onClick: () => {
        confirmDelBtn.blur();
        if (Z.rpc?.isChatGenerating?.(chat.id)) {
          Z.io?.showToast?.('Stop generation before deleting messages');
          return;
        }
        const msgs = Z.db.getActiveMessages?.() || [];
        const before = msgs.length;
        const kept = msgs.filter(m => !selectedDeleteIds.has(m.id));
        const removed = before - kept.length;
        if (removed > 0) {
          msgs.length = 0;
          msgs.push(...kept);
          chat.messageCount = msgs.length;
          Z.db.markChatDirty(chat.id);
          renderChatMessages();
          renderChatsList();
          Z.tokens?.scheduleTokenRefresh?.(true);
          renderStatus();
          Z.io?.showToast?.(`Deleted ${removed} message${removed === 1 ? '' : 's'}`);
        }
        selectedDeleteIds.clear();
        lastAnchorTurnId = null;
        confirmDeleteStep = false;
        setDeleteMode(false);
      },
    });

    const syncDelBar = () => {
      delBar.classList.toggle('is-open', deleteSelectMode);
      if (!deleteSelectMode) return;
      const totalVis = visibleMsgOrder.length;
      const selCount = selectedDeleteIds.size;
      if (confirmDeleteStep && selCount > 0) {
        delInfoEl.replaceChildren(
          h('span', {
            className: 'zs-ctx-del-confirm-msg',
            textContent: `Delete ${selCount} selected message${selCount === 1 ? '' : 's'}?`,
          })
        );
        delActionsEl.replaceChildren(backConfirmBtn, confirmDelBtn);
      } else {
        confirmDeleteStep = false;
        delInfoEl.replaceChildren(
          h('span', { textContent: `${selCount} selected` }),
          h('span', { className: 'is-sub', textContent: `(${totalVis} shown · Shift+click range)` })
        );
        const allVisSelected = totalVis > 0 && visibleMsgOrder.every(id => selectedDeleteIds.has(id));
        selAllBtn.disabled = totalVis === 0 || allVisSelected;
        clearSelBtn.disabled = selCount === 0;
        execDelBtn.disabled = selCount === 0;
        execDelBtn.textContent = `Delete (${selCount})`;
        delActionsEl.replaceChildren(selAllBtn, clearSelBtn, execDelBtn);
      }
    };

    const syncDeleteSelectionUi = () => {
      for (const [tid, ref] of renderedCardRefs.entries()) {
        const checked = selectedDeleteIds.has(tid);
        ref.card.classList.toggle('is-del-selected', deleteSelectMode && checked);
        if (ref.chk) {
          ref.chk.classList.toggle('is-checked', checked);
          ref.chk.setAttribute('aria-checked', String(checked));
        }
      }
      syncDelBar();
    };

    const setDeleteMode = (on) => {
      const next = Boolean(on);
      if (deleteSelectMode === next) return;
      deleteSelectMode = next;
      confirmDeleteStep = false;
      if (!next) {
        selectedDeleteIds.clear();
        lastAnchorTurnId = null;
      }
      delModeBtn.classList.toggle('is-active', next);
      delModeIcoSlot.replaceChildren(makeSvg(next ? ICONS.close : ICONS.trash, 15));
      delModeLbl.textContent = next ? 'Cancel delete' : 'Delete messages';
      renderList();
    };

    const toggleSelectTurn = (msgId, shiftKey) => {
      if (!msgId) return;
      confirmDeleteStep = false;
      if (shiftKey && lastAnchorTurnId && lastAnchorTurnId !== msgId) {
        const a = visibleMsgOrder.indexOf(lastAnchorTurnId);
        const b = visibleMsgOrder.indexOf(msgId);
        if (a !== -1 && b !== -1) {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          const targetState = selectedDeleteIds.has(lastAnchorTurnId);
          for (let k = lo; k <= hi; k++) {
            if (targetState) selectedDeleteIds.add(visibleMsgOrder[k]);
            else selectedDeleteIds.delete(visibleMsgOrder[k]);
          }
          syncDeleteSelectionUi();
          return;
        }
      }
      if (selectedDeleteIds.has(msgId)) selectedDeleteIds.delete(msgId);
      else selectedDeleteIds.add(msgId);
      lastAnchorTurnId = msgId;
      syncDeleteSelectionUi();
    };

    const buildSearchMatcher = () => {
      const q = ctxSearchQuery.trim();
      if (!q) return null;
      if (ctxRegexMode) {
        try {
          return new RegExp(q, ctxCaseSensitive ? 'g' : 'gi');
        } catch (_) {
          return { invalid: true };
        }
      }
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(escaped, ctxCaseSensitive ? 'g' : 'gi');
    };

    const appendHighlightedText = (parent, textStr, re) => {
      if (!textStr) return;
      if (!re || re.invalid) {
        parent.textContent = textStr;
        return;
      }
      re.lastIndex = 0;
      let last = 0;
      let match;
      let count = 0;
      while ((match = re.exec(textStr)) !== null && count < 12) {
        if (!match[0]) { re.lastIndex++; continue; }
        if (match.index > last) parent.appendChild(document.createTextNode(textStr.slice(last, match.index)));
        const mk = document.createElement('mark');
        mk.textContent = match[0];
        parent.appendChild(mk);
        last = match.index + match[0].length;
        count++;
      }
      if (last < textStr.length) parent.appendChild(document.createTextNode(textStr.slice(last)));
    };

    const fmtSpaced = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const fmtTokCompact = Z.tokens?.formatTokCompact || ((n) => String(Math.round(Number(n) || 0)));

    const renderList = () => {
      const liveChat = Z.db?.getActiveChat?.();
      if (!liveChat || !backdrop.isConnected) return;
      const msgs = Z.db.getActiveMessages?.() || [];
      const prefs = Z.db.store?.prefs || {};
      const modelId = prefs.modelId || '';
      const hdrSum = Z.tokens?.computeHeaderSummary?.() || {
        totalSent: 0, limit: 1048576, pct: 0, sysTokens: 0, historySent: 0, draftTokens: 0, savedTokens: 0, exactAll: true,
      };

      const draftTxt = uiRefs?.composerTa ? (uiRefs.composerTa.value || '') : '';
      const draftTxtTok = draftTxt.trim() ? (Z.tokens?.getTextTokenInfo?.(draftTxt, 'user')?.tokens || 0) : 0;
      const draftAtts = Z.db?.getDraftAttachments?.(liveChat.id) || [];
      let draftFileTok = 0;
      for (const a of draftAtts) {
        if (!a || a.hidden) continue;
        draftFileTok += (Z.tokens?.getAttachmentTokenInfo?.(a, modelId)?.tokens || 0);
      }

      let userTokens = draftTxtTok;
      let fileTokens = draftFileTok;
      let modelTokens = 0;
      let thoughtTokens = 0;

      const rowModels = [];
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        if (!m) continue;
        const mi = Z.tokens?.getMessageTokenInfo?.(m) || {
          sent: 0, fullBodyTokens: 0, effBodyTokens: 0, exact: true, saved: 0, thoughtTok: 0, thoughtActive: 0, excluded: Boolean(m.hidden),
        };
        const atts = Array.isArray(m.attachments) ? m.attachments : [];
        let attActiveTok = 0;
        let attFullTok = 0;
        for (const a of atts) {
          if (!a) continue;
          const ai = Z.tokens?.getAttachmentTokenInfo?.(a, modelId)?.tokens || 0;
          attFullTok += ai;
          if (!a.hidden) attActiveTok += ai;
        }
        const textActiveTok = Math.max(0, mi.effBodyTokens - attActiveTok);
        if (!m.hidden && !mi.excluded) {
          if (m.role === 'user') userTokens += textActiveTok;
          else modelTokens += textActiveTok;
          fileTokens += attActiveTok;
        }
        thoughtTokens += Math.max(0, mi.thoughtActive || 0);

        rowModels.push({
          idx: i,
          num: i + 1,
          msg: m,
          isThought: false,
          info: mi,
          atts,
          attFullTok,
          attActiveTok,
          fences: m.text ? (Z.tokens?.findCodeFencesInText?.(m.text) || []) : [],
          sentTok: mi.sent,
          baseTok: mi.fullBodyTokens,
        });

        if (m.thought && m.thought.trim()) {
          const thExcl = Z.tokens?.isThoughtExcluded?.(m, prefs) ?? Boolean(m.hidden);
          rowModels.push({
            idx: i,
            num: i + 1,
            msg: m,
            isThought: true,
            info: mi,
            atts: [],
            attFullTok: 0,
            attActiveTok: 0,
            fences: [],
            thExcl,
            sentTok: thExcl ? 0 : mi.thoughtTok,
            baseTok: mi.thoughtTok,
          });
        }
      }

      const pct = Math.min(100, (hdrSum.totalSent / Math.max(1, hdrSum.limit)) * 100);
      barFill.style.width = `${pct.toFixed(1)}%`;
      barFill.classList.toggle('is-warn', pct >= 80 && pct < 95);
      barFill.classList.toggle('is-danger', pct >= 95);

      const totPrefix = hdrSum.exactAll ? '' : '~';
      const totChildren = [
        'Total: ',
        h('strong', { textContent: `${totPrefix}${hdrSum.totalSent.toLocaleString('en-US')} / ${hdrSum.limit.toLocaleString('en-US')} (${pct.toFixed(1)}%)` }),
      ];
      if (hdrSum.savedTokens > 0) {
        totChildren.push(' ');
        totChildren.push(h('span', { className: 'zs-hdr-tok-saved', textContent: `-${fmtTokCompact(hdrSum.savedTokens)}` }));
      }
      const totEl = h('div', null, ...totChildren);
      const makeCat = (ico, title, val) => h('span', { title }, `${ico} `, h('strong', { textContent: fmtSpaced(val) }));
      const sep = () => h('span', { className: 'zs-ctx-stat-sep', textContent: '|' });
      const breakdownEl = h('div', { className: 'zs-ctx-stats-breakdown' },
        makeCat('⚙️', 'System instructions', hdrSum.sysTokens),
        sep(),
        makeCat('👤', 'User messages & draft', userTokens),
        sep(),
        makeCat('📎', 'Files & attachments', fileTokens),
        sep(),
        makeCat('🤖', 'Model responses', modelTokens),
        sep(),
        makeCat('✨', 'Thoughts (active)', thoughtTokens)
      );
      statsRow.replaceChildren(totEl, breakdownEl);

      for (const [id] of filterDefs) filterBtns[id].classList.toggle('is-active', ctxRoleFilter === id);
      const hasAnyPopFilter = ctxRoleFilter !== 'all' || ctxCaseSensitive || ctxRegexMode;
      filterToggleBtn.classList.toggle('is-active', hasAnyPopFilter);
      const activeFilterLabel = ctxRoleFilter !== 'all' ? (filterDefs.find(([id]) => id === ctxRoleFilter)?.[1] || 'Filter') : 'Filter';
      filterToggleBtn.textContent = `${activeFilterLabel} ▾`;
      sortBtn.textContent = sortLabels[ctxSortMode] || 'Sort: # 1→N';
      sortBtn.classList.toggle('is-active', ctxSortMode !== 'order');
      caseBtn.classList.toggle('is-active', ctxCaseSensitive);
      regexBtn.classList.toggle('is-active', ctxRegexMode);
      clearSearchBtn.style.display = ctxSearchQuery ? '' : 'none';

      const matcher = buildSearchMatcher();
      if (matcher?.invalid) {
        listEl.replaceChildren(h('div', { className: 'zs-ctx-item', textContent: 'Invalid regular expression pattern.' }));
        return;
      }

      const items = [];
      for (const row of rowModels) {
        const m = row.msg;
        const hasFiles = !row.isThought && row.atts.length > 0;
        const hasCompressedCode = !row.isThought && Array.isArray(m.omittedCodeBlocks) && m.omittedCodeBlocks.length > 0;
        const hasHiddenAtt = !row.isThought && row.atts.some(a => a?.hidden);
        const isRowExcluded = row.isThought ? row.thExcl : Boolean(m.hidden || row.info.excluded);

        if (ctxRoleFilter === 'user' && (row.isThought || m.role !== 'user')) continue;
        if (ctxRoleFilter === 'files' && !hasFiles) continue;
        if (ctxRoleFilter === 'model' && (row.isThought || m.role !== 'model')) continue;
        if (ctxRoleFilter === 'thoughts' && !row.isThought) continue;
        if (ctxRoleFilter === 'code' && !row.fences.length) continue;
        if (ctxRoleFilter === 'hidden' && !isRowExcluded && !hasCompressedCode && !hasHiddenAtt) continue;
        if (ctxRoleFilter === 'shielded' && !m.shielded) continue;

        const rawBody = row.isThought ? String(m.thought || '') : String(m.text || '');
        const attNames = hasFiles ? row.atts.map(a => a?.name || a?.kind || 'file').join(', ') : '';
        const searchHay = hasFiles && attNames ? `${attNames}\n${rawBody}` : rawBody;
        let displayText = rawBody || (hasFiles ? `Attachments: ${attNames}` : '(Empty turn)');
        if (matcher) {
          matcher.lastIndex = 0;
          const mMain = matcher.exec(searchHay);
          if (!mMain) continue;
          const start = Math.max(0, mMain.index - 90);
          const slice = searchHay.slice(start, start + 420);
          displayText = (start > 0 ? '…' : '') + slice.replace(/\s+/g, ' ') + (start + 420 < searchHay.length ? '…' : '');
        } else {
          displayText = displayText.replace(/\s+/g, ' ').trim();
          if (displayText.length > 420) displayText = displayText.slice(0, 420) + '…';
        }
        items.push({ row, displayText, hasFiles, isRowExcluded, hasCompressedCode });
      }

      if (ctxSortMode !== 'order') {
        const dir = ctxSortMode === 'tok_desc' ? -1 : 1;
        const tokKey = (r) => (ctxRoleFilter === 'hidden' ? r.baseTok : r.sentTok);
        items.sort((a, b) => {
          const d = (tokKey(a.row) - tokKey(b.row)) * dir;
          if (d !== 0) return d;
          const db = (a.row.baseTok - b.row.baseTok) * dir;
          if (db !== 0) return db;
          return (a.row.num - b.row.num) || (a.row.isThought ? 1 : -1);
        });
      }

      renderedCardRefs.clear();
      const seenMsgIds = new Set();
      visibleMsgOrder = [];
      for (const it of items) {
        if (!it.row.isThought && !seenMsgIds.has(it.row.msg.id)) {
          seenMsgIds.add(it.row.msg.id);
          visibleMsgOrder.push(it.row.msg.id);
        }
      }
      const validIds = new Set(msgs.map(m => m.id));
      for (const sid of Array.from(selectedDeleteIds)) {
        if (!validIds.has(sid)) selectedDeleteIds.delete(sid);
      }

      const frag = document.createDocumentFragment();
      const maxRender = 250;
      for (let i = 0; i < Math.min(items.length, maxRender); i++) {
        const { row, displayText, hasFiles, isRowExcluded, hasCompressedCode } = items[i];
        const m = row.msg;
        const isDelSel = deleteSelectMode && !row.isThought && selectedDeleteIds.has(m.id);
        const pctShare = hdrSum.limit > 0 ? ((row.sentTok / hdrSum.limit) * 100).toFixed(1) : '0.0';

        const card = h('div', {
          className: `zs-ctx-item${isRowExcluded ? ' is-excluded' : ''}${m.shielded && !row.isThought ? ' is-protected' : ''}${isDelSel ? ' is-del-selected' : ''}`,
        });

        const roleCls = row.isThought ? 'thought' : (m.role === 'user' ? 'user' : 'model');
        const roleLabel = row.isThought
          ? `#${row.num} ✨ Thought`
          : (m.role === 'user' ? `#${row.num} 👤 User` : `#${row.num} 🤖 Model`);
        const fileTag = hasFiles
          ? h('span', {
              className: 'zs-ctx-role file',
              title: row.atts.map(a => a?.name || 'file').join(', '),
              textContent: row.atts.length === 1 ? `📎 ${row.atts[0]?.name || 'File'}` : `📎 ${row.atts.length} files`,
            })
          : null;

        const exactPre = (row.isThought ? row.info.thoughtExact : row.info.exact) ? '' : '~';
        const tokText = isRowExcluded
          ? `Hidden (${exactPre}${fmtTokCompact(row.baseTok)} tok)`
          : (row.sentTok < row.baseTok
            ? `${exactPre}${row.baseTok.toLocaleString('en-US')} → ${row.sentTok.toLocaleString('en-US')} tok (${pctShare}%)`
            : `${exactPre}${row.sentTok.toLocaleString('en-US')} tok (${pctShare}%)`);
        const tokPill = h('span', {
          className: `zs-ctx-tok-pill${isRowExcluded ? ' is-filtered' : (hasCompressedCode ? ' is-compressed' : '')}`,
          textContent: tokText,
        });
        const metaRow = h('div', { className: 'zs-ctx-item-meta' },
          h('span', { className: `zs-ctx-role ${roleCls}`, textContent: roleLabel }),
          fileTag,
          tokPill
        );

        let ctrls;
        let delChkBtn = null;
        if (deleteSelectMode && !row.isThought) {
          delChkBtn = h('button', {
            type: 'button',
            role: 'checkbox',
            'aria-checked': String(isDelSel),
            className: `zs-ctx-del-chk${isDelSel ? ' is-checked' : ''}`,
            title: 'Select message (Shift+click for range)',
            onMousedown: (e) => { if (e.shiftKey) e.preventDefault(); },
            onClick: (e) => {
              e.stopPropagation();
              delChkBtn.blur();
              toggleSelectTurn(m.id, e.shiftKey);
            },
          }, makeSvg(ICONS.check, 15));
          ctrls = h('div', { className: 'zs-ctx-item-ctrls' }, delChkBtn);
        } else if (row.isThought) {
          const thEyeB = h('button', {
            type: 'button',
            className: `zs-ctx-icon-btn is-eye${row.thExcl ? ' is-active' : ''}`,
            title: m.hidden
              ? 'Parent turn is hidden from AI context'
              : (row.thExcl ? 'Include thoughts in AI context' : 'Exclude thoughts from AI context'),
            onClick: (e) => {
              e.stopPropagation();
              thEyeB.blur();
              if (m.hidden) {
                Z.io?.showToast?.('Parent message is excluded — unhide the turn first');
                return;
              }
              m.thoughtHidden = !row.thExcl;
              Z.db.markChatDirty(liveChat.id);
              Z.turns?.syncTurnContextStates?.();
              renderList();
            },
          }, makeSvg(row.thExcl ? ICONS.eyeOff : ICONS.eye, 15));
          ctrls = h('div', { className: 'zs-ctx-item-ctrls' }, thEyeB);
        } else {
          const shieldB = h('button', {
            type: 'button',
            className: `zs-ctx-icon-btn is-shield${m.shielded ? ' is-active' : ''}`,
            title: m.shielded ? 'Remove Shield' : 'Protect with Shield',
            onClick: (e) => {
              e.stopPropagation();
              shieldB.blur();
              m.shielded = !m.shielded;
              if (m.shielded) m.hidden = false;
              Z.db.markChatDirty(liveChat.id);
              Z.turns?.syncTurnContextStates?.();
              renderList();
            },
          }, makeSvg(ICONS.shield, 15));

          const eyeB = h('button', {
            type: 'button',
            className: `zs-ctx-icon-btn is-eye${m.hidden ? ' is-active' : ''}`,
            title: m.shielded ? 'Protected by Shield' : (m.hidden ? 'Include in AI context' : 'Exclude from AI context'),
            onClick: (e) => {
              e.stopPropagation();
              eyeB.blur();
              if (m.shielded) {
                Z.io?.showToast?.('Message is protected by Shield — remove Shield first');
                return;
              }
              m.hidden = !m.hidden;
              Z.db.markChatDirty(liveChat.id);
              Z.turns?.syncTurnContextStates?.();
              renderList();
            },
          }, makeSvg(m.hidden ? ICONS.eyeOff : ICONS.eye, 15));

          const eyeUpB = h('button', {
            type: 'button',
            className: 'zs-ctx-icon-btn is-eyeup',
            title: 'Hide this turn & all above (respects Shield)',
            onClick: (e) => {
              e.stopPropagation();
              eyeUpB.blur();
              Z.turns?.hideAboveFrom?.(row.idx);
              renderList();
            },
          }, makeSvg(ICONS.eyeUp, 15));

          ctrls = h('div', { className: 'zs-ctx-item-ctrls' }, shieldB, eyeB, eyeUpB);
        }

        if (!row.isThought) {
          renderedCardRefs.set(m.id, { card, chk: delChkBtn });
        }

        const snipEl = h('div', { className: 'zs-ctx-snippet' });
        appendHighlightedText(snipEl, displayText, matcher);

        const mainArea = h('div', {
          className: 'zs-ctx-item-main',
          title: deleteSelectMode && !row.isThought ? 'Click to select (Shift+click for range)' : 'Click to jump to turn in chat',
          onMousedown: (e) => {
            if (deleteSelectMode && !row.isThought && e.shiftKey) e.preventDefault();
          },
          onClick: (e) => {
            if (deleteSelectMode && !row.isThought) {
              e.preventDefault();
              toggleSelectTurn(m.id, e.shiftKey);
              return;
            }
            closeModal();
            jumpToTurnById(m.id, row.isThought);
          },
        }, h('div', { className: 'zs-ctx-item-head' }, metaRow, ctrls), snipEl);

        card.appendChild(mainArea);

        if (hasFiles) {
          const attList = h('div', { className: 'zs-ctx-att-list' });
          for (const att of row.atts) {
            if (!att) continue;
            const ai = Z.tokens?.getAttachmentTokenInfo?.(att, modelId) || { tokens: 0, exact: true };
            const srcLbl = att.kind === 'text' ? 'Inline' : (att.kind === 'youtube' ? 'YouTube' : (att.driveId ? 'Drive' : 'Local'));
            const tcStr = (att.kind === 'youtube' || att.kind === 'video') ? (Z.dom.formatMediaMetaLabel?.(att.startSec, att.endSec, att.fps) || '') : '';
            const kindLbl = att.kind === 'pdf'
              ? `PDF${att.pageCount ? ` · ${att.pageCount}p` : ''}`
              : (att.kind === 'image'
                ? 'IMG'
                : (att.kind === 'youtube'
                  ? (tcStr ? `YT · ${tcStr}` : 'YT')
                  : (att.kind === 'video'
                    ? (tcStr ? `VID · ${tcStr}` : 'VID')
                    : (att.kind === 'audio' ? 'AUD' : 'TXT'))));
            const attPre = ai.exact ? '' : '~';
            const canTrimAtt = att.kind === 'text' && Boolean(
              Z.tokens?.isTextTrimmable
                ? Z.tokens.isTextTrimmable(att.text)
                : (String(att.text || '').replace(/\r\n?/g, '\n').split('\n').length >= 20)
            );
            const attTrimmed = Boolean(canTrimAtt && att.trimmed);
            const attEye = !deleteSelectMode ? h('button', {
              type: 'button',
              className: `zs-ctx-icon-btn is-eye${att.hidden ? ' is-active' : ''}`,
              title: att.hidden ? 'Include attachment in AI context' : 'Exclude attachment from AI context',
              onClick: (e) => {
                e.stopPropagation();
                attEye.blur();
                att.hidden = !att.hidden;
                Z.db.markChatDirty(liveChat.id);
                Z.turns?.patchTurnCard?.(m.id);
                Z.tokens?.scheduleTokenRefresh?.(true);
                renderList();
              },
            }, makeSvg(att.hidden ? ICONS.eyeOff : ICONS.eye, 13)) : null;
            const attTrimBtn = !deleteSelectMode && canTrimAtt ? h('button', {
              type: 'button',
              className: `zs-ctx-icon-btn is-trim${attTrimmed ? ' is-active' : ''}`,
              title: attTrimmed ? 'Restore full file in AI context' : 'Trim file middle in AI context (keep head & tail)',
              onClick: (e) => {
                e.stopPropagation();
                attTrimBtn.blur();
                att.trimmed = !att.trimmed;
                Z.db.markChatDirty(liveChat.id);
                Z.turns?.patchTurnCard?.(m.id);
                Z.tokens?.scheduleTokenRefresh?.(true);
                renderList();
              },
            }, makeSvg(ICONS.trimCut || ICONS.eye, 13)) : null;
            const origTok = ai.origTokens ?? ai.tokens;
            const showTrim = !att.hidden && attTrimmed && ai.trimmed && origTok > ai.tokens;
            attList.appendChild(h('div', { className: `zs-ctx-att-row${att.hidden ? ' is-excluded' : (attTrimmed ? ' is-compressed' : '')}` },
              h('div', { className: 'zs-ctx-cb-info' },
                h('strong', { textContent: kindLbl }),
                h('span', { className: 'zs-ctx-cb-prev', textContent: `${att.name || 'file'} (${srcLbl})`, title: att.name || '' }),
                h('span', {
                  className: `zs-ctx-tok-pill${att.hidden ? ' is-filtered' : (showTrim ? ' is-compressed' : '')}`,
                  textContent: att.hidden
                    ? `Hidden (${attPre}${fmtTokCompact(origTok)} tok)`
                    : (showTrim ? `${attPre}${fmtTokCompact(origTok)} → ${fmtTokCompact(ai.tokens)} tok` : `${attPre}${fmtTokCompact(ai.tokens)} tok`),
                })
              ),
              attTrimBtn,
              attEye
            ));
          }
          card.appendChild(attList);
        }

        if (!row.isThought && row.fences.length > 0) {
          const cbList = h('div', { className: 'zs-ctx-cb-list' });
          for (const sp of row.fences) {
            const cbTrimmable = Boolean(
              Z.tokens?.isTextTrimmable
                ? Z.tokens.isTextTrimmable(sp.content)
                : (String(sp.content || '').replace(/\r\n?/g, '\n').split('\n').length >= 20)
            );
            const isComp = Boolean(cbTrimmable && (Z.tokens?.isCodeBlockOmitted?.(m, sp.idx) || false));
            const st = Z.tokens?.getCodeBlockTokenInfo?.(sp.content, isComp) || { orig: 0, compressed: 0, exact: true, trimmed: false };
            const firstLine = String(sp.content || '').trim().split('\n')[0]?.replace(/\s+/g, ' ').slice(0, 180) || '';
            const cbTitle = sp.lang ? `#${sp.idx + 1} ${sp.lang}` : `#${sp.idx + 1}`;
            const cbPre = st.exact ? '' : '~';
            const cbEye = !deleteSelectMode && cbTrimmable ? h('button', {
              type: 'button',
              className: `zs-ctx-icon-btn is-trim${isComp ? ' is-active' : ''}`,
              title: isComp ? 'Send full code block to AI' : 'Trim code block for AI (keep head & tail lines)',
              onClick: (e) => {
                e.stopPropagation();
                cbEye.blur();
                Z.tokens?.toggleCodeBlockOmission?.(m.id, sp.idx);
                renderList();
              },
            }, makeSvg(ICONS.trimCut || ICONS.eye, 13)) : null;
            cbList.appendChild(h('div', { className: `zs-ctx-cb-row${isComp ? ' is-compressed' : ''}` },
              h('div', { className: 'zs-ctx-cb-info' },
                h('strong', { textContent: cbTitle }),
                h('span', { className: 'zs-ctx-cb-prev', textContent: firstLine }),
                h('span', {
                  className: `zs-ctx-tok-pill${st.trimmed ? ' is-compressed' : ''}`,
                  textContent: st.trimmed ? `${cbPre}${fmtTokCompact(st.orig)} → ${fmtTokCompact(st.compressed)} tok` : `${cbPre}${fmtTokCompact(st.orig)} tok`,
                })
              ),
              cbEye
            ));
          }
          card.appendChild(cbList);
        }

        frag.appendChild(card);
      }

      if (items.length > maxRender) {
        frag.appendChild(h('div', { className: 'zs-ctx-item', textContent: `Showing first ${maxRender} of ${items.length} items — refine search or filters to see more.` }));
      } else if (!items.length) {
        frag.appendChild(h('div', { className: 'zs-ctx-item', textContent: 'No matching context items found.' }));
      }

      listEl.replaceChildren(frag);
      syncDelBar();
      syncRecalcBtn();
    };

    const offRecalcProgress = Z.on?.('tokens:recalc-progress', (st) => {
      if (!backdrop.isConnected) return;
      syncRecalcBtn();
      if (!st?.running || st.done === st.total || st.done % 6 === 0) {
        renderList();
      }
    });

    dialog.append(hdr, budget, searchBar, delBar, listEl);
    backdrop.appendChild(dialog);
    backdrop._rerender = renderList;
    backdrop._focusSearch = () => { searchInp.focus(); searchInp.select(); };
    backdrop._cleanup = () => {
      document.removeEventListener('keydown', onKey, true);
      if (typeof offRecalcProgress === 'function') offRecalcProgress();
    };

    ctxBackdropEl = backdrop;
    document.addEventListener('keydown', onKey, true);
    host.appendChild(backdrop);
    renderList();
    Z.tokens?.scheduleTokenRefresh?.(false);

    if (focusSearch) {
      requestAnimationFrame(() => {
        if (searchInp.isConnected) { searchInp.focus(); searchInp.select(); }
      });
    }
  }

  const WIDTH_PRESETS = [
    [560, 'Narrow'],
    [760, 'Compact'],
    [1000, 'Standard'],
    [1320, 'Wide'],
    [1800, '100%'],
  ];

  function renderStudioPopover() {
    if (!uiRefs?.studioPop) return;
    const p = Z.db.store.prefs;
    if (!p.customThemes || typeof p.customThemes !== 'object') p.customThemes = {};
    if (!p.themeOverrides || typeof p.themeOverrides !== 'object') p.themeOverrides = {};
    if (Z.uiState.studioTab !== 'backgrounds') Z.uiState.studioTab = 'themes';
    const isBgTab = Z.uiState.studioTab === 'backgrounds';
    const allBgs = Z.db.listChatBgs?.() || [];

    const studioHead = h('div', { style: 'display:flex; align-items:center; justify-content:space-between;' },
      h('strong', { textContent: isBgTab ? 'Chat Background' : 'Themes, Layout & Code' }),
      h('button', {
        type: 'button',
        className: 'zs-icon-btn',
        onClick: () => { Z.uiState.studioOpen = false; uiRefs.studioPop.classList.remove('open', 'is-bg-drag-over'); },
      }, makeSvg(ICONS.close, 16))
    );

    const tabsRow = h('div', { className: 'zs-studio-tabs' },
      h('button', {
        type: 'button',
        className: 'zs-studio-tab' + (!isBgTab ? ' active' : ''),
        textContent: 'Themes & Layout',
        onClick: (e) => {
          e.stopPropagation();
          Z.uiState.studioTab = 'themes';
          uiRefs.studioPop.classList.remove('is-bg-drag-over');
          renderStudioPopover();
        },
      }),
      h('button', {
        type: 'button',
        className: 'zs-studio-tab' + (isBgTab ? ' active' : ''),
        textContent: allBgs.length ? `Backgrounds (${allBgs.length})` : 'Backgrounds',
        onClick: (e) => {
          e.stopPropagation();
          Z.uiState.studioTab = 'backgrounds';
          renderStudioPopover();
        },
      })
    );

    if (isBgTab) {
      const fileIn = h('input', {
        type: 'file',
        accept: 'image/*',
        multiple: true,
        style: 'display:none;',
        onChange: async (e) => {
          const picked = e.target.files;
          if (picked?.length) await importBgImages(picked);
          e.target.value = '';
        },
      });

      const dropZone = h('div', {
        className: 'zs-bg-dropzone',
        textContent: 'Click to upload from PC, drop image(s), or press Ctrl+V',
        onClick: (e) => { e.stopPropagation(); fileIn.click(); },
      });

      const scheduleFastThemePaint = () => {
        if (renderStudioPopover._paintRaf) return;
        renderStudioPopover._paintRaf = requestAnimationFrame(() => {
          renderStudioPopover._paintRaf = 0;
          Z.themes?.applyThemeAndLayout?.({ colorsOnly: true });
        });
      };

      const makeBgSlider = (label, key, min, max, step, unit, defVal, compact = false, legacyBoolKey = null) => {
        const fallback = legacyBoolKey && p[legacyBoolKey] ? 0 : defVal;
        const curVal = p[key] !== undefined && p[key] !== null ? Number(p[key]) : fallback;
        const valLbl = h('span', { style: 'text-align:right; color:var(--ais-muted); font-variant-numeric: tabular-nums;', textContent: `${curVal}${unit}` });
        return h('div', { className: 'zs-slider-row' + (compact ? ' is-compact' : '') },
          h('span', { textContent: label }),
          h('input', {
            type: 'range',
            min: String(min),
            max: String(max),
            step: String(step),
            value: String(curVal),
            'data-bg-pref': key,
            onInput: (e) => {
              p[key] = Number(e.target.value);
              if (legacyBoolKey) delete p[legacyBoolKey];
              valLbl.textContent = `${p[key]}${unit}`;
              scheduleFastThemePaint();
              Z.db.markPrefsDirty(false);
            },
            onChange: () => {
              Z.themes?.applyThemeAndLayout?.();
              Z.db.markPrefsDirty(true);
            },
          }),
          valLbl
        );
      };

      const remakePresetBtn = h('button', {
        type: 'button',
        className: 'zs-small-btn',
        textContent: 'Remake preset',
        title: 'Recommended values: Blur 0px · BG 80% · User 85% · Model 90% · Thoughts 70% · Code 100% · Input 90% · Sidebars 75% · Top bar 75%',
        onClick: (e) => {
          e.stopPropagation();
          p.chatBgBlurPx = 0;
          p.chatBgOpacity = 80;
          p.bgOpUser = 85;
          p.bgOpModel = 90;
          p.bgOpThoughts = 70;
          p.bgOpCode = 100;
          p.bgOpComposer = 90;
          p.bgOpSidebars = 75;
          p.bgOpTopbar = 75;
          delete p.bgTransUser; delete p.bgTransModel; delete p.bgTransThoughts; delete p.bgTransCode;
          Z.db.markPrefsDirty(true);
          Z.themes?.applyThemeAndLayout?.();
          renderStudioPopover();
        },
      });

      const resetOpBtn = h('button', {
        type: 'button',
        className: 'zs-small-btn',
        textContent: 'Reset 100%',
        title: 'Reset all UI elements opacity back to 100%',
        onClick: (e) => {
          e.stopPropagation();
          for (const k of ['bgOpUser', 'bgOpModel', 'bgOpThoughts', 'bgOpCode', 'bgOpComposer', 'bgOpSidebars', 'bgOpTopbar']) {
            p[k] = 100;
          }
          delete p.bgTransUser; delete p.bgTransModel; delete p.bgTransThoughts; delete p.bgTransCode;
          Z.db.markPrefsDirty(true);
          Z.themes?.applyThemeAndLayout?.();
          renderStudioPopover();
        },
      });

      const bgOpOpen = Boolean(Z.uiState.bgOpExpanded);
      const bgOpArrow = h('span', { style: 'font-size:10px; width:10px; text-align:center;', textContent: bgOpOpen ? '▾' : '▸' });
      const opSlidersList = h('div', { className: 'zs-bg-op-list' },
        makeBgSlider('User', 'bgOpUser', 0, 100, 1, '%', 85, true, 'bgTransUser'),
        makeBgSlider('AI model', 'bgOpModel', 0, 100, 1, '%', 90, true, 'bgTransModel'),
        makeBgSlider('Thoughts', 'bgOpThoughts', 0, 100, 1, '%', 70, true, 'bgTransThoughts'),
        makeBgSlider('Code', 'bgOpCode', 0, 100, 1, '%', 100, true, 'bgTransCode'),
        makeBgSlider('Input box', 'bgOpComposer', 0, 100, 1, '%', 90, true),
        makeBgSlider('Sidebars', 'bgOpSidebars', 0, 100, 1, '%', 75, true),
        makeBgSlider('Top bar', 'bgOpTopbar', 0, 100, 1, '%', 75, true)
      );
      const opSlidersBox = h('div', { className: 'zs-bg-op-box' + (bgOpOpen ? '' : ' collapsed') },
        h('div', {
          className: 'zs-bg-op-head is-toggle',
          title: 'Click to expand / collapse element opacity sliders',
          onClick: (e) => {
            e.stopPropagation();
            Z.uiState.bgOpExpanded = !Z.uiState.bgOpExpanded;
            opSlidersBox.classList.toggle('collapsed', !Z.uiState.bgOpExpanded);
            bgOpArrow.textContent = Z.uiState.bgOpExpanded ? '▾' : '▸';
          },
        },
          h('span', { className: 'zs-bg-op-title' }, bgOpArrow, 'Element opacity'),
          h('div', { className: 'zs-bg-op-acts' }, remakePresetBtn, resetOpBtn)
        ),
        opSlidersList
      );

      const effBgId = Z.db.getEffectiveChatBgId ? Z.db.getEffectiveChatBgId() : (p.chatBgId || '');
      const starBgId = p.chatBgId !== undefined ? p.chatBgId : (Z.builtinBgs?.DEFAULT_BG_ID || '');
      const makeBgStarBtn = (id) => h('button', {
        type: 'button',
        className: 'zs-bg-card-star' + (starBgId === id ? ' is-starred' : ''),
        title: starBgId === id
          ? 'Default wallpaper for new & unpinned chats'
          : 'Set as ★ default wallpaper for all new chats',
        onClick: async (e) => {
          e.stopPropagation();
          await Z.db.setDefaultStarChatBg?.(id);
          renderStudioPopover();
        },
      }, makeSvg(ICONS.star, 11));

      const bgCards = [
        h('div', {
          role: 'button',
          tabIndex: 0,
          className: 'zs-bg-card' + (!effBgId ? ' active' : ''),
          title: 'Disable wallpaper for this chat (★ = default no wallpaper)',
          onClick: async (e) => {
            e.stopPropagation();
            await Z.db.setChatBgForChat?.('');
            renderStudioPopover();
          },
          onKeydown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.currentTarget.click();
            }
          },
        }, makeBgStarBtn(''), h('span', { textContent: 'None' })),
      ];

      for (const bg of allBgs) {
        const cachedThumb = Z.db.getCachedChatBgThumbUrl?.(bg.id) || '';
        const thumbImg = cachedThumb || (!bg.builtin && Z.db.ensureChatBgThumbUrl)
          ? h('img', { className: 'zs-bg-thumb', ...(cachedThumb ? { src: cachedThumb } : {}), alt: '', decoding: 'async' })
          : null;
        if (thumbImg && !cachedThumb && Z.db.ensureChatBgThumbUrl) {
          Z.db.ensureChatBgThumbUrl(bg.id).then((u) => {
            if (u && thumbImg.isConnected) thumbImg.src = u;
          }).catch(() => {});
        }
        const cardBtn = h('div', {
          role: 'button',
          tabIndex: 0,
          className: 'zs-bg-card' + (effBgId === bg.id ? ' active' : ''),
          title: (bg.name || 'Saved background') + (bg.builtin ? ' (built-in · ★ default)' : ''),
          onClick: async (e) => {
            e.stopPropagation();
            await Z.db.setChatBgForChat?.(bg.id);
            renderStudioPopover();
          },
          onKeydown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              cardBtn.click();
            }
          },
        },
          thumbImg,
          h('span', { className: 'zs-bg-card-lbl', textContent: bg.name || 'Background' }),
          makeBgStarBtn(bg.id),
          bg.builtin
            ? h('span', { className: 'zs-bg-card-builtin', textContent: 'Built-in' })
            : h('button', {
                type: 'button',
                className: 'zs-bg-card-del',
                title: 'Delete background',
                onClick: async (e) => {
                  e.stopPropagation();
                  await Z.db.deleteChatBg?.(bg.id);
                  renderStudioPopover();
                },
              }, makeSvg(ICONS.close, 11))
        );
        bgCards.push(cardBtn);
      }

      uiRefs.studioPop.replaceChildren(
        studioHead,
        tabsRow,
        fileIn,
        dropZone,
        h('div', { style: 'font-size:10.5px; color:var(--ais-muted, #9aa0a6); padding: 0 2px;', textContent: 'Click = pin for this chat · ★ = default for new chats' }),
        makeBgSlider('Blur', 'chatBgBlurPx', 0, 40, 1, 'px', 0),
        makeBgSlider('BG opacity', 'chatBgOpacity', 5, 100, 1, '%', 80),
        opSlidersBox,
        h('div', { className: 'zs-bg-grid' }, ...bgCards)
      );
      return;
    }

    const allThemes = Z.themes?.getAllThemes?.() || Z.themes?.presets || {};
    const activeTheme = allThemes[p.themeId] || allThemes.default;
    const cardEls = new Map();

    const syncActiveStates = () => {
      uiRefs.studioPop.querySelectorAll('.zs-theme-card').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.themeId === p.themeId);
      });
      uiRefs.studioPop.querySelectorAll('.zs-width-chip').forEach((btn) => {
        const val = Number(btn.dataset.widthVal);
        const cur = Number(p.chatMaxWidthPx) || 1000;
        btn.classList.toggle('active', val === cur || (val >= 1800 && cur >= 1800));
      });
      if (uiRefs.studioWidthRange && uiRefs.studioWidthLabel) {
        const cur = Number(p.chatMaxWidthPx) || 1000;
        uiRefs.studioWidthRange.value = String(cur);
        uiRefs.studioWidthLabel.textContent = cur >= 1800 ? '100%' : `${cur}px`;
      }
      if (uiRefs.studioWrapCb) {
        uiRefs.studioWrapCb.checked = p.codeWrapLines !== false;
      }
    };

    const getWritableThemeStore = (themeId) => {
      if (p.customThemes[themeId]) return p.customThemes[themeId];
      if (!p.themeOverrides[themeId]) p.themeOverrides[themeId] = {};
      return p.themeOverrides[themeId];
    };

    const updateActiveCardVisual = () => {
      const cur = Z.themes?.getEffectiveTheme?.(p.themeId);
      const card = cardEls.get(p.themeId);
      if (!cur || !card) return;
      const nameSpan = card.querySelector('.zs-theme-card-name');
      const sw = card.querySelector('.zs-swatch');
      if (nameSpan) nameSpan.textContent = cur.name + (cur.isModified ? ' *' : '');
      if (sw) {
        sw.style.background = cur.bg;
        sw.style.boxShadow = `inset 0 0 0 4px ${cur.accent}`;
      }
    };

    const scheduleFastThemeColorPaint = () => {
      if (renderStudioPopover._paintRaf) return;
      renderStudioPopover._paintRaf = requestAnimationFrame(() => {
        renderStudioPopover._paintRaf = 0;
        Z.themes?.applyThemeAndLayout?.({ colorsOnly: true });
        updateActiveCardVisual();
      });
    };

    const themeCards = Object.entries(allThemes).map(([id, t]) => {
      const btn = h('button', {
        type: 'button',
        'data-theme-id': id,
        className: 'zs-theme-card' + (p.themeId === id ? ' active' : ''),
        onClick: (e) => {
          e.stopPropagation();
          p.themeId = id;
          Z.db.markPrefsDirty(true);
          Z.themes?.applyThemeAndLayout?.();
          if (Z.uiState.themeEditorOpen) renderStudioPopover();
          else syncActiveStates();
        },
      },
        h('span', { className: 'zs-theme-card-name', textContent: t.name + (t.isModified ? ' *' : '') }),
        h('span', { className: 'zs-swatch', style: `background:${t.bg}; box-shadow: inset 0 0 0 4px ${t.accent};` })
      );
      cardEls.set(id, btn);
      return btn;
    });

    const editToggleBtn = h('button', {
      type: 'button',
      className: 'zs-small-btn',
      textContent: Z.uiState.themeEditorOpen ? 'Hide theme editor' : 'Customize theme',
      onClick: (e) => {
        e.stopPropagation();
        Z.uiState.themeEditorOpen = !Z.uiState.themeEditorOpen;
        renderStudioPopover();
      },
    });

    const newThemeBtn = h('button', {
      type: 'button',
      className: 'zs-small-btn',
      textContent: '+ New theme',
      onClick: (e) => {
        e.stopPropagation();
        const cur = Z.themes?.getEffectiveTheme?.(p.themeId) || activeTheme;
        const customId = uid('theme');
        const customCount = Object.keys(p.customThemes).length + 1;
        p.customThemes[customId] = {
          name: `${cur.name.replace(/ \*$/, '')} Custom ${customCount}`,
          isDark: Boolean(cur.isDark),
          bg: cur.bg,
          surface: cur.surface,
          sidebar: cur.sidebar || cur.surface,
          userBubble: cur.userBubble,
          text: cur.text,
          muted: cur.muted,
          accent: cur.accent,
          border: cur.border,
          borderAlpha: (cur.borderAlpha !== undefined && cur.borderAlpha !== null && Number.isFinite(Number(cur.borderAlpha))) ? Number(cur.borderAlpha) : 75,
        };
        p.themeId = customId;
        Z.uiState.themeEditorOpen = true;
        Z.themes?.applyThemeAndLayout?.();
        Z.db.markPrefsDirty(true);
        renderStudioPopover();
      },
    });

    let editorDrawer = null;
    if (Z.uiState.themeEditorOpen && activeTheme) {
      const isCustom = Boolean(activeTheme.isCustom);
      const curId = p.themeId;

      const nameIn = h('input', {
        className: 'zs-te-name',
        value: activeTheme.name || '',
        disabled: !isCustom,
        placeholder: isCustom ? 'Theme name...' : 'Built-in preset',
        onClick: (e) => e.stopPropagation(),
        onInput: (e) => {
          if (!isCustom) return;
          getWritableThemeStore(curId).name = e.target.value || 'Custom Theme';
          updateActiveCardVisual();
          Z.db.markPrefsDirty(false);
        },
        onBlur: () => Z.db.markPrefsDirty(true),
      });

      const darkBtn = h('button', {
        type: 'button',
        className: activeTheme.isDark ? 'active' : '',
        textContent: 'Dark',
        onClick: (e) => {
          e.stopPropagation();
          getWritableThemeStore(curId).isDark = true;
          Z.themes?.applyThemeAndLayout?.();
          Z.db.markPrefsDirty(true);
          renderStudioPopover();
        },
      });
      const lightBtn = h('button', {
        type: 'button',
        className: !activeTheme.isDark ? 'active' : '',
        textContent: 'Light',
        onClick: (e) => {
          e.stopPropagation();
          getWritableThemeStore(curId).isDark = false;
          Z.themes?.applyThemeAndLayout?.();
          Z.db.markPrefsDirty(true);
          renderStudioPopover();
        },
      });

      const colorFields = [
        ['bg', 'Background'],
        ['surface', 'Surface'],
        ['sidebar', 'Sidebars'],
        ['userBubble', 'User bubble'],
        ['text', 'Text'],
        ['muted', 'Muted'],
        ['accent', 'Accent'],
        ['border', 'Border'],
      ];

      const colorSwatches = colorFields.map(([key, label]) => {
        const initColor = normalizeHexColor(activeTheme[key]) || '#888888';
        const picker = h('input', {
          type: 'color',
          className: 'zs-te-color-in',
          value: initColor,
          onClick: (e) => e.stopPropagation(),
        });
        const hexInput = h('input', {
          type: 'text',
          className: 'zs-te-hex-in',
          value: initColor,
          maxlength: '7',
          spellcheck: 'false',
          autocomplete: 'off',
          title: 'Copy or enter HEX color (e.g. #8ab4f8)',
          onClick: (e) => e.stopPropagation(),
        });
        const applyHex = (hex, immediateSave = false, fastPaint = false) => {
          getWritableThemeStore(curId)[key] = hex;
          if (picker.value !== hex) picker.value = hex;
          if (hexInput.value !== hex) hexInput.value = hex;
          hexInput.classList.remove('invalid');
          if (fastPaint) {
            scheduleFastThemeColorPaint();
          } else {
            Z.themes?.applyThemeAndLayout?.();
            updateActiveCardVisual();
          }
          Z.db.markPrefsDirty(immediateSave);
        };
        picker.addEventListener('input', (e) => applyHex(e.target.value, false, true));
        picker.addEventListener('change', () => {
          Z.themes?.applyThemeAndLayout?.();
          updateActiveCardVisual();
          Z.db.markPrefsDirty(true);
        });
        hexInput.addEventListener('input', (e) => {
          const norm = normalizeHexColor(e.target.value);
          if (norm) {
            getWritableThemeStore(curId)[key] = norm;
            picker.value = norm;
            hexInput.classList.remove('invalid');
            scheduleFastThemeColorPaint();
            Z.db.markPrefsDirty(false);
          } else {
            hexInput.classList.add('invalid');
          }
        });
        hexInput.addEventListener('blur', () => {
          const norm = normalizeHexColor(hexInput.value);
          if (norm) {
            applyHex(norm, true);
          } else {
            const fallback = normalizeHexColor(picker.value) || initColor;
            hexInput.value = fallback;
            hexInput.classList.remove('invalid');
          }
        });
        hexInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            hexInput.blur();
          }
        });
        return h('div', { className: 'zs-te-swatch', onClick: (e) => e.stopPropagation() },
          picker,
          h('div', { className: 'zs-te-meta' },
            h('span', { className: 'zs-te-lbl', textContent: label }),
            hexInput
          )
        );
      });

      const rawAlphaVal = activeTheme.borderAlpha !== undefined && activeTheme.borderAlpha !== null ? Number(activeTheme.borderAlpha) : 75;
      const alphaVal = Math.max(0, Math.min(100, Number.isFinite(rawAlphaVal) ? rawAlphaVal : 75));
      const alphaLabel = h('span', { style: 'text-align:right; font-variant-numeric:tabular-nums;', textContent: `${alphaVal}%` });
      const alphaRow = h('div', { className: 'zs-slider-row' },
        h('span', { textContent: 'Border alpha' }),
        h('input', {
          type: 'range',
          min: '0',
          max: '100',
          step: '1',
          value: String(alphaVal),
          onClick: (e) => e.stopPropagation(),
          onInput: (e) => {
            const v = Number(e.target.value);
            getWritableThemeStore(curId).borderAlpha = v;
            alphaLabel.textContent = `${v}%`;
            scheduleFastThemeColorPaint();
            Z.db.markPrefsDirty(false);
          },
          onChange: () => {
            Z.themes?.applyThemeAndLayout?.();
            updateActiveCardVisual();
            Z.db.markPrefsDirty(true);
          },
        }),
        alphaLabel
      );

      let resetOrDeleteBtn = null;
      if (isCustom) {
        resetOrDeleteBtn = h('button', {
          type: 'button',
          className: 'zs-small-btn danger',
          textContent: 'Delete theme',
          onClick: (e) => {
            e.stopPropagation();
            delete p.customThemes[curId];
            p.themeId = 'default';
            Z.themes?.applyThemeAndLayout?.();
            Z.db.markPrefsDirty(true);
            renderStudioPopover();
          },
        });
      } else if (activeTheme.isModified) {
        resetOrDeleteBtn = h('button', {
          type: 'button',
          className: 'zs-small-btn',
          textContent: 'Reset preset',
          onClick: (e) => {
            e.stopPropagation();
            delete p.themeOverrides[curId];
            Z.themes?.applyThemeAndLayout?.();
            Z.db.markPrefsDirty(true);
            renderStudioPopover();
          },
        });
      }

      editorDrawer = h('div', { className: 'zs-te-drawer', onClick: (e) => e.stopPropagation() },
        h('div', { className: 'zs-te-top' },
          nameIn,
          h('div', { className: 'zs-seg' }, darkBtn, lightBtn)
        ),
        h('div', { className: 'zs-te-grid' }, ...colorSwatches),
        alphaRow,
        resetOrDeleteBtn ? h('div', { style: 'display:flex; justify-content:flex-end;' }, resetOrDeleteBtn) : null
      );
    }

    const curW = Number(p.chatMaxWidthPx) || 1000;
    const widthValLabel = h('span', {
      style: 'text-align:right; font-variant-numeric:tabular-nums;',
      textContent: curW >= 1800 ? '100%' : `${curW}px`,
    });
    const widthRange = h('input', {
      type: 'range',
      min: '420',
      max: '1800',
      step: '20',
      value: String(curW),
      onInput: (e) => {
        p.chatMaxWidthPx = Number(e.target.value);
        Z.themes?.applyThemeAndLayout?.();
        Z.db.markPrefsDirty(false);
        syncActiveStates();
      },
    });
    uiRefs.studioWidthRange = widthRange;
    uiRefs.studioWidthLabel = widthValLabel;

    const widthChips = h('div', { className: 'zs-width-presets' },
      ...WIDTH_PRESETS.map(([val, label]) => h('button', {
        type: 'button',
        'data-width-val': String(val),
        className: 'zs-width-chip' + ((curW === val || (val >= 1800 && curW >= 1800)) ? ' active' : ''),
        textContent: label,
        onClick: (e) => {
          e.stopPropagation();
          p.chatMaxWidthPx = val;
          Z.themes?.applyThemeAndLayout?.();
          Z.db.markPrefsDirty(true);
          syncActiveStates();
        },
      }))
    );

    const makeSlider = (label, key, min, max, step, unit, fallback) => {
      const val = p[key] ?? fallback;
      const valLabel = h('span', {
        style: 'text-align:right; font-variant-numeric:tabular-nums;',
        textContent: `${val}${unit}`,
      });
      return h('div', { className: 'zs-slider-row' },
        h('span', { textContent: label }),
        h('input', {
          type: 'range',
          min: String(min),
          max: String(max),
          step: String(step),
          value: String(val),
          onInput: (e) => {
            p[key] = Number(e.target.value);
            valLabel.textContent = `${p[key]}${unit}`;
            Z.themes?.applyThemeAndLayout?.();
            Z.db.markPrefsDirty(false);
          },
        }),
        valLabel
      );
    };

    const wrapCb = h('input', {
      type: 'checkbox',
      checked: p.codeWrapLines !== false,
      style: 'accent-color: var(--ais-accent, #8ab4f8); cursor:pointer;',
      onClick: (e) => e.stopPropagation(),
      onChange: (e) => {
        p.codeWrapLines = e.target.checked;
        Z.themes?.applyThemeAndLayout?.();
        Z.db.markPrefsDirty(true);
        syncActiveStates();
      },
    });
    uiRefs.studioWrapCb = wrapCb;

    uiRefs.studioPop.replaceChildren(
      studioHead,
      tabsRow,
      h('div', { className: 'zs-studio-body' }, ...[
        h('div', { className: 'zs-theme-grid' }, ...themeCards),
        h('div', { className: 'zs-te-actions' }, editToggleBtn, newThemeBtn),
        editorDrawer,
        h('div', { style: 'display:flex; flex-direction:column; gap:6px; border-top:1px solid var(--ais-border-soft); padding-top:8px;' },
          h('div', { className: 'zs-slider-row' },
            h('span', { textContent: 'Chat width' }),
            widthRange,
            widthValLabel
          ),
          widthChips
        ),
        h('div', { className: 'zs-sec-head', style: 'border-top:1px solid var(--ais-border-soft); padding-top:8px;' },
          h('span', { textContent: 'Spacing & fonts' }),
          h('button', {
            type: 'button',
            className: 'zs-small-btn',
            textContent: 'Reset defaults',
            title: 'Reset message gap and all font sizes to defaults',
            onClick: (e) => {
              e.stopPropagation();
              p.turnGapPx = 6;
              p.userFontSizePx = 14;
              p.modelFontSizePx = 14;
              p.codeFontSizePx = 13;
              p.thoughtFontSizePx = 12.5;
              p.previewFontSizePx = 12;
              p.composerFontSizePx = 14;
              p.scrollbarWidthPx = 6;
              Z.db.markPrefsDirty(true);
              Z.themes?.applyThemeAndLayout?.();
              renderStudioPopover();
            },
          })
        ),
        makeSlider('Message gap', 'turnGapPx', 6, 48, 2, 'px', 6),
        makeSlider('User font', 'userFontSizePx', 11, 24, 0.5, 'px', 14),
        makeSlider('Model font', 'modelFontSizePx', 11, 24, 0.5, 'px', 14),
        makeSlider('Code font', 'codeFontSizePx', 10, 20, 0.5, 'px', 13),
        makeSlider('Thoughts font', 'thoughtFontSizePx', 10, 20, 0.5, 'px', 12.5),
        makeSlider('Preview font', 'previewFontSizePx', 10, 20, 0.5, 'px', 12),
        makeSlider('Input font', 'composerFontSizePx', 11, 24, 0.5, 'px', 14),
        makeSlider('Scrollbar width', 'scrollbarWidthPx', 4, 20, 1, 'px', 6),
        h('label', {
          style: 'display:flex; align-items:center; justify-content:space-between; font-size:12px; cursor:pointer; user-select:none;',
        },
          h('span', { textContent: 'Wrap code lines' }),
          wrapCb
        )
      ].filter(Boolean))
    );
  }

  function syncBottomToggles() {
    if (!uiRefs) return;
    const prefs = Z.db?.store?.prefs || {};
    if (uiRefs.collapseCodeBtn) {
      const col = Boolean(prefs.collapseAllCode);
      uiRefs.collapseCodeBtn.classList.toggle('is-active', col);
      uiRefs.collapseCodeBtn.classList.toggle('active', col);
      uiRefs.collapseCodeBtn.title = col ? 'Expand all code blocks in this chat' : 'Collapse all code blocks in this chat';
      const p = uiRefs.collapseCodeBtn.querySelector('path');
      if (p) p.setAttribute('d', col ? ICONS.codeExpand : ICONS.codeCollapse);
    }
    if (uiRefs.hideThoughtsBtn) {
      const hid = Boolean(prefs.hideThoughtsCtx);
      uiRefs.hideThoughtsBtn.classList.toggle('is-danger-active', hid);
      uiRefs.hideThoughtsBtn.title = hid
        ? 'Unprotected thoughts are excluded from context (click to include)'
        : 'Exclude all unprotected model thoughts from AI context';
      const p = uiRefs.hideThoughtsBtn.querySelector('path');
      if (p) p.setAttribute('d', hid ? ICONS.eyeOff : ICONS.eye);
    }
  }

  function saveActiveDraft(val, immediate = false) {
    if (!Z.db?.store?.ready) return;
    const cid = Z.db.store.prefs.activeChatId;
    if (!cid) return;
    Z.db.setChatDraft?.(cid, val, immediate);
  }

  function flushActiveDraft() {
    if (!uiRefs?.composerTa || !Z.db?.store?.ready) return;
    const cid = Z.db.store.prefs.activeChatId;
    if (cid) Z.db.setChatDraft?.(cid, uiRefs.composerTa.value || '', true);
  }

  function syncComposerDraftForActiveChat(forceRestore = false) {
    if (!uiRefs?.composerTa || !Z.db?.store?.ready) return;
    const cid = Z.db.store.prefs.activeChatId || null;
    if (!forceRestore && cid === loadedDraftChatId) return;
    loadedDraftChatId = cid;
    const saved = cid ? (Z.db.getChatDraft?.(cid) || '') : '';
    if (uiRefs.composerTa.value !== saved) {
      uiRefs.composerTa.value = saved;
      if (uiRefs.composerTa.dataset?.zsVcActive !== '1') {
        autoResize(uiRefs.composerTa, 18, 210);
      }
    }
    renderComposerAttachments();
    Z.tokens?.scheduleDraftTokenRefresh?.();
  }

  function syncJumpBottomBtn() {
    const btn = uiRefs?.jumpBottomBtn;
    const sc = uiRefs?.scroller;
    const col = uiRefs?.chatCol;
    if (!btn || !sc || !col) return;
    const hasTurns = col.children.length > 0;
    const dist = sc.scrollHeight - sc.clientHeight - sc.scrollTop;
    btn.classList.toggle('visible', hasTurns && dist > 80);
  }

  let jumpBottomRaf = 0;

  function stopJumpBottomAnim() {
    if (jumpBottomRaf) {
      cancelAnimationFrame(jumpBottomRaf);
      jumpBottomRaf = 0;
    }
  }

  function jumpToBottom(instant = false) {
    const sc = uiRefs?.scroller;
    if (!sc) return;
    stopJumpBottomAnim();

    const finishSnap = () => {
      sc.scrollTop = Math.max(0, sc.scrollHeight - sc.clientHeight);
      Z.perf?.syncBidirectionalTurnWindow?.();
      sc.scrollTop = Math.max(0, sc.scrollHeight - sc.clientHeight);
      Z.minimap?.updateLayout?.(false);
      Z.turns?.syncPinnedSubheads?.();
      syncJumpBottomBtn();
    };

    if (instant) {
      finishSnap();
      requestAnimationFrame(finishSnap);
      setTimeout(() => {
        if (!jumpBottomRaf && sc.isConnected) finishSnap();
      }, 60);
      return;
    }

    const startMax = Math.max(0, sc.scrollHeight - sc.clientHeight);
    if (startMax - sc.scrollTop > 2600) {
      sc.scrollTop = Math.max(0, startMax - 1400);
      Z.perf?.syncBidirectionalTurnWindow?.();
    }

    const animFrom = sc.scrollTop;
    const tStart = performance.now();
    const dur = 240;

    const tick = (now) => {
      jumpBottomRaf = 0;
      if (!sc.isConnected) return;
      const p = Math.min(1, (now - tStart) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const liveMax = Math.max(0, sc.scrollHeight - sc.clientHeight);
      sc.scrollTop = Math.round(animFrom + (liveMax - animFrom) * eased);
      Z.perf?.syncBidirectionalTurnWindow?.();
      Z.minimap?.updateLayout?.(false);
      Z.turns?.syncPinnedSubheads?.();
      syncJumpBottomBtn();
      if (p < 1) {
        jumpBottomRaf = requestAnimationFrame(tick);
      } else {
        finishSnap();
        setTimeout(() => {
          if (!jumpBottomRaf && sc.isConnected) finishSnap();
        }, 60);
      }
    };

    jumpBottomRaf = requestAnimationFrame(tick);
  }

  function highlightTurnBrief(el) {
    if (!el) return;
    document.querySelectorAll('#__zero_root .zs-turn.is-nav-highlight').forEach(n => n.classList.remove('is-nav-highlight'));
    el.classList.add('is-nav-highlight');
    if (navHighlightTimer) clearTimeout(navHighlightTimer);
    navHighlightTimer = setTimeout(() => {
      navHighlightTimer = 0;
      el.classList.remove('is-nav-highlight');
    }, 1200);
  }

  function stepTurnNavigation(dir) {
    const sc = uiRefs?.scroller;
    const col = uiRefs?.chatCol;
    if (!sc || !col || !col.children.length) return false;
    const kids = Array.from(col.children);
    const st = sc.scrollTop;
    const anchorY = st + 48;

    let curIdx = 0;
    for (let i = 0; i < kids.length; i++) {
      if (kids[i].offsetTop <= anchorY) curIdx = i;
      else break;
    }
    const curEl = kids[curIdx];
    let nextIdx;
    if (dir < 0) {
      nextIdx = (curEl && curEl.offsetTop < st - 28) ? curIdx : (curIdx - 1 + kids.length) % kids.length;
    } else {
      nextIdx = (curIdx + 1) % kids.length;
    }

    const target = kids[nextIdx];
    if (!target) return false;
    const msgId = target.dataset?.msgId;
    sc.scrollTop = Math.max(0, target.offsetTop - 16);
    Z.perf?.syncBidirectionalTurnWindow?.();
    const liveEl = (msgId && col.querySelector(`.zs-turn[data-msg-id="${msgId}"]`)) || target;
    const finalEl = (liveEl.dataset?.zsPlaceholder === '1' && Z.turns?.hydrateTurnEl)
      ? (Z.turns.hydrateTurnEl(liveEl) || liveEl)
      : liveEl;
    sc.scrollTop = Math.max(0, finalEl.offsetTop - 16);
    Z.perf?.syncBidirectionalTurnWindow?.();
    Z.minimap?.updateLayout?.(false);
    Z.turns?.syncPinnedSubheads?.();
    syncJumpBottomBtn();
    highlightTurnBrief(finalEl);
    return true;
  }

  function renderAll() {
    if (!uiRefs) return;
    const prefs = Z.db.store.prefs;
    const isMobRender = typeof window !== 'undefined' && window.innerWidth <= 768;
    if (isMobRender && !uiRefs._mobInitApplied) {
      if (Z.db?.store?.ready) uiRefs._mobInitApplied = true;
      prefs.leftCollapsed = true;
      prefs.rightCollapsed = true;
    }
    uiRefs.leftSide.classList.toggle('collapsed', Boolean(prefs.leftCollapsed));
    uiRefs.rightSide.classList.toggle('collapsed', Boolean(prefs.rightCollapsed));
    Z.themes?.syncBgFocusLayout?.();

    renderChatsList();
    renderChatMessages();
    if (Z.db?.store?.ready) syncComposerDraftForActiveChat();
    uiRefs.syncRunSettingsCollapsed?.();
    uiRefs.syncLargePasteBtn?.();
    renderPromptsList();
    renderModelSelect();
    renderStatus();
    renderStudioPopover();
    updateComposerButtons();
    syncBottomToggles();
    Z.themes?.applyThemeAndLayout?.();
  }

  function mountUi() {
    if (!document.body || document.getElementById('__zero_root')) return;
    Z.themes?.injectBaseStyles?.();

    const store = Z.db.store;

    const leftToggleBtn = h('button', {
      type: 'button',
      className: 'zs-icon-btn',
      title: 'Toggle chats panel',
      onClick: () => {
        store.prefs.leftCollapsed = !store.prefs.leftCollapsed;
        Z.db.markPrefsDirty(true);
        uiRefs.leftSide.classList.toggle('collapsed', store.prefs.leftCollapsed);
        Z.themes?.syncBgFocusLayout?.();
      },
    }, makeSvg(ICONS.menu, 18));

    let cancelTopEsc = false;
    let titleWrap = null;
    const syncTopTitleUi = () => {
      if (!titleWrap) return;
      const c = Z.db.getActiveChat();
      const dirty = Boolean(c && titleInput.value.trim() !== (c.title || ''));
      titleWrap.classList.toggle('is-dirty', dirty);
      titleInput.title = c?.title || titleInput.value || '';
    };
    const commitTopTitle = async (silent = false) => {
      const c = Z.db.getActiveChat();
      if (!c) return;
      const next = titleInput.value.trim() || c.title || 'Untitled';
      const changed = next !== c.title;
      titleInput.value = next;
      if (changed) {
        c.title = next;
        c.updatedAt = Date.now();
        await Z.db.markChatDirty(c.id, true);
        renderChatsList();
      }
      syncTopTitleUi();
      if (!silent) {
        titleInput.blur();
        Z.io?.showToast?.('Chat title saved');
      }
    };
    const titleInput = h('input', {
      className: 'zs-title-input',
      placeholder: 'Chat title...',
      onFocus: () => { cancelTopEsc = false; syncTopTitleUi(); },
      onInput: () => syncTopTitleUi(),
      onKeydown: async (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          await commitTopTitle(false);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelTopEsc = true;
          const c = Z.db.getActiveChat();
          titleInput.value = c?.title || '';
          syncTopTitleUi();
          titleInput.blur();
        }
      },
      onBlur: async () => {
        if (cancelTopEsc) { cancelTopEsc = false; syncTopTitleUi(); return; }
        await commitTopTitle(true);
      },
    });
    const titleSaveBtn = h('button', {
      type: 'button',
      className: 'zs-title-save',
      title: 'Save chat name',
      onMousedown: (e) => { e.preventDefault(); e.stopPropagation(); },
      onClick: async (e) => {
        e.stopPropagation();
        await commitTopTitle(false);
      },
    }, makeSvg(ICONS.check, 15));
    titleWrap = h('div', { className: 'zs-title-wrap' }, titleInput, titleSaveBtn);

    const hdrTokBtn = h('button', {
      type: 'button',
      className: 'zs-hdr-tok-pill',
      title: 'Exact context token count — click to open Context Manager',
      textContent: '... tok',
      onClick: () => openContextManagerModal(false),
    });

    const acctAvaSmall = h('span', { className: 'zs-acct-ava' }, 'A');
    const acctAvaLg = h('span', { className: 'zs-acct-ava' }, 'A');
    const acctBtnLbl = h('span', { className: 'zs-acct-lbl', textContent: 'Account' });
    const acctEmailEl = h('div', { className: 'zs-acct-email', textContent: 'Google Account' });
    const acctSlotEl = h('span', { className: 'zs-acct-slot-pill', textContent: '/u/0' });
    let acctOpen = false;
    let acctPop = null;
    const acctBtn = h('button', {
      type: 'button',
      className: 'zs-acct-btn',
      title: 'Google account & Switch account',
      onClick: (e) => {
        e.stopPropagation();
        acctOpen = !acctOpen;
        acctBtn.classList.toggle('open', acctOpen);
        if (acctOpen && acctPop) {
          syncAccountUi();
          if (Z.uiState.studioOpen && studioPop) {
            Z.uiState.studioOpen = false;
            studioPop.classList.remove('open', 'is-bg-drag-over');
          }
          const rect = acctBtn.getBoundingClientRect();
          const leftPx = Math.max(8, Math.min(window.innerWidth - 316, Math.round(rect.left)));
          acctPop.style.left = `${leftPx}px`;
          acctPop.classList.add('open');
        } else {
          acctPop?.classList.remove('open');
        }
      },
    },
      h('span', { className: 'zs-acct-ring' }, acctAvaSmall),
      acctBtnLbl,
      h('span', { className: 'zs-acct-caret', 'aria-hidden': 'true' }, makeSvg(ICONS.chevron, 12))
    );
    const runAccountSwitch = async (inNewTab = false) => {
      const url = Z.rpc?.buildSwitchAccountUrl?.()
        || `https://accounts.google.com/v3/signin/accountchooser?continue=${encodeURIComponent(`${location.origin}/prompts/new_chat`)}&faa=1&flowName=GlifWebSignIn&flowEntry=AccountChooser`;
      acctOpen = false;
      acctBtn.classList.remove('open');
      acctPop?.classList.remove('open');
      if (inNewTab) {
        window.open(url, '_blank', 'noopener');
        return;
      }
      try {
        flushActiveDraft();
        await Z.db?.flushPendingSaves?.();
        await Z.db?.releaseActiveChatLock?.();
      } catch (_) {}
      window.location.assign(url);
    };
    acctPop = h('div', { className: 'zs-acct-pop', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-acct-card' },
        h('span', { className: 'zs-acct-ring lg' }, acctAvaLg),
        h('div', { className: 'zs-acct-meta' },
          acctEmailEl,
          h('div', { className: 'zs-acct-sub' }, acctSlotEl, h('span', { textContent: 'AI Studio' }))
        )
      ),
      h('div', {
        className: 'zs-acct-note',
        textContent: 'Chats, prompts & local media are stored in IndexedDB and shared across accounts.',
      }),
      h('div', { className: 'zs-acct-actions' },
        h('button', {
          type: 'button',
          className: 'zs-pill-btn primary zs-acct-act-btn',
          onClick: () => runAccountSwitch(false),
        }, makeSvg(ICONS.openExt, 14), 'Switch account'),
        h('button', {
          type: 'button',
          className: 'zs-pill-btn zs-acct-act-btn',
          onClick: () => runAccountSwitch(true),
        }, makeSvg(ICONS.openExt, 14), 'Open chooser in new tab')
      )
    );
    const syncAccountUi = () => {
      const info = Z.rpc?.getAccountInfo?.() || {};
      const email = String(info.email || '').trim();
      const idx = String(info.uIndex ?? '0');
      const shortLbl = email ? email.split('@')[0] : `Account #${idx}`;
      const letter = (email || 'A').trim().charAt(0).toUpperCase() || 'A';
      acctBtnLbl.textContent = shortLbl;
      acctEmailEl.textContent = email || `Google Account (/u/${idx})`;
      acctEmailEl.title = email || '';
      acctSlotEl.textContent = `/u/${idx}`;
      acctBtn.title = email ? `${email} (/u/${idx}) — Switch account` : `Google Account (/u/${idx}) — Switch account`;
      const fillAva = (node) => {
        if (info.avatarUrl) {
          node.replaceChildren(h('img', { src: info.avatarUrl, alt: letter }));
        } else {
          node.textContent = letter;
        }
      };
      fillAva(acctAvaSmall);
      fillAva(acctAvaLg);
    };
    const acctWrap = h('div', { className: 'zs-acct-wrap' }, acctBtn);
    syncAccountUi();
    Z.on('account:updated', syncAccountUi);
    Z.on('rpc:status', syncAccountUi);

    let bmScope = 'all'; // 'all' | 'chat'
    let bmFilterQuery = '';
    const bmBadgeEl = h('span', { className: 'zs-bm-badge' });
    const bmIconEl = makeSvg(ICONS.bookmarkOutline, 18);
    let bookmarksPop = null;
    let bmSearchInput = null;
    let bmListBox = null;
    let bmScopeAllBtn = null;
    let bmScopeChatBtn = null;
    let bmHeadTitleEl = null;

    const syncBookmarkBadgeUi = () => {
      const cnt = (Z.db?.getBookmarks?.() || []).length;
      bmBadgeEl.textContent = cnt > 99 ? '99+' : String(cnt);
      bmBadgeEl.classList.toggle('visible', cnt > 0);
      const p = bmIconEl.querySelector('path');
      if (p) p.setAttribute('d', cnt > 0 ? ICONS.bookmark : ICONS.bookmarkOutline);
    };

    const closeBookmarksPop = () => {
      if (!Z.uiState.bookmarksOpen && !bookmarksPop?.classList?.contains('open')) return;
      Z.uiState.bookmarksOpen = false;
      bookmarksBtn.classList.remove('is-active');
      bookmarksPop?.classList?.remove('open');
    };

    const renderBookmarksPopover = () => {
      if (!bookmarksPop || !bmListBox) return;
      const all = Z.db?.getBookmarks?.() || [];
      const activeChatId = Z.db?.getActiveChat?.()?.id || '';
      const qRaw = bmFilterQuery.trim();
      const qLow = qRaw.toLowerCase();

      if (bmHeadTitleEl) bmHeadTitleEl.textContent = `Bookmarks (${all.length})`;
      if (bmScopeAllBtn) bmScopeAllBtn.classList.toggle('active', bmScope === 'all');
      if (bmScopeChatBtn) bmScopeChatBtn.classList.toggle('active', bmScope === 'chat');

      const filtered = all.filter((bm) => {
        if (bmScope === 'chat' && bm.chatId !== activeChatId) return false;
        if (!qLow) return true;
        const cTitle = store.chats.find(c => c.id === bm.chatId)?.title || bm.chatTitle || '';
        return cTitle.toLowerCase().includes(qLow)
          || String(bm.quote || '').toLowerCase().includes(qLow)
          || String(bm.snippet || '').toLowerCase().includes(qLow);
      });

      if (!filtered.length) {
        bmListBox.replaceChildren(h('div', {
          className: 'zs-bm-empty',
          textContent: all.length
            ? 'No bookmarks match the current filter.'
            : 'No bookmarks yet.\nSelect any text inside a message and click Bookmark, or click the bookmark icon on a message card.',
        }));
        return;
      }

      const cards = filtered.map((bm) => {
        const liveChat = store.chats.find(c => c.id === bm.chatId);
        const liveTitle = liveChat?.title || bm.chatTitle || 'Deleted chat';
        const roleLabel = bm.turnRole === 'user'
          ? 'User'
          : `Model${bm.abSide ? ' ' + bm.abSide : ''}`;
        const sideMeta = bm.inThought ? `${roleLabel} · Thoughts` : roleLabel;
        const quoteEl = h('div', { className: 'zs-bm-quote' });
        const displayTxt = bm.quote || bm.snippet || '(empty)';
        if (qRaw) appendMarkedRegex(quoteEl, displayTxt, qRaw, false, false);
        else quoteEl.textContent = displayTxt;

        return h('div', {
          className: 'zs-bm-card',
          title: 'Open chat & jump to bookmark',
          onClick: async () => {
            closeBookmarksPop();
            await jumpToBookmark(bm);
          },
        },
          h('div', { className: 'zs-bm-card-top' },
            h('span', { className: 'zs-bm-chat-tag', textContent: liveTitle, title: liveTitle }),
            h('span', { className: 'zs-bm-role', textContent: sideMeta }),
            bm.createdAt ? h('span', { className: 'zs-bm-time', textContent: fmtTime(bm.createdAt) }) : null,
            h('button', {
              type: 'button',
              className: 'zs-bm-del',
              title: 'Remove bookmark',
              textContent: '×',
              onClick: (e) => {
                e.stopPropagation();
                Z.db.removeBookmark(bm.id);
              },
            })
          ),
          quoteEl
        );
      });
      bmListBox.replaceChildren(...cards);
    };

    const bookmarksBtn = h('button', {
      type: 'button',
      className: 'zs-icon-btn zs-bm-btn',
      title: 'Bookmarks — saved quotes & messages',
      'aria-label': 'Bookmarks',
      onClick: (e) => {
        e.stopPropagation();
        hidePreviewNow();
        document.querySelector('.zs-mm-tip')?.classList.remove('visible');
        const nextOpen = !Z.uiState.bookmarksOpen;
        if (nextOpen) {
          Z.emit('popovers:closeOthers', 'bookmarks');
          if (Z.uiState.studioOpen && studioPop) {
            Z.uiState.studioOpen = false;
            studioPop.classList.remove('open', 'is-bg-drag-over');
          }
          if (acctOpen && acctPop) {
            acctOpen = false;
            acctBtn.classList.remove('open');
            acctPop.classList.remove('open');
          }
          Z.uiState.bookmarksOpen = true;
          bookmarksBtn.classList.add('is-active');
          renderBookmarksPopover();
          if (bookmarksPop) {
            const rect = bookmarksBtn.getBoundingClientRect();
            const rightPx = Math.max(12, Math.round(window.innerWidth - rect.right));
            bookmarksPop.style.right = `${rightPx}px`;
            bookmarksPop.classList.add('open');
            requestAnimationFrame(() => bmSearchInput?.focus?.());
          }
        } else {
          closeBookmarksPop();
        }
      },
    }, bmIconEl, bmBadgeEl);

    bmHeadTitleEl = h('span', { className: 'zs-bm-head-title' }, makeSvg(ICONS.bookmark, 15), 'Bookmarks (0)');
    bmScopeAllBtn = h('button', {
      type: 'button',
      className: 'zs-bm-scope-btn active',
      textContent: 'All chats',
      onClick: () => { bmScope = 'all'; renderBookmarksPopover(); },
    });
    bmScopeChatBtn = h('button', {
      type: 'button',
      className: 'zs-bm-scope-btn',
      textContent: 'This chat',
      onClick: () => { bmScope = 'chat'; renderBookmarksPopover(); },
    });
    bmSearchInput = h('input', {
      className: 'zs-input',
      placeholder: 'Search bookmarks...',
      onInput: (e) => {
        bmFilterQuery = e.target.value || '';
        renderBookmarksPopover();
      },
      onKeydown: (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          closeBookmarksPop();
        }
      },
    });
    bmListBox = h('div', { className: 'zs-bm-list' });
    bookmarksPop = h('div', { className: 'zs-bm-pop', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-bm-head' },
        bmHeadTitleEl,
        h('div', { className: 'zs-bm-scope-tabs' }, bmScopeAllBtn, bmScopeChatBtn)
      ),
      bmSearchInput,
      bmListBox
    );
    syncBookmarkBadgeUi();

    const studioBtn = h('button', {
      type: 'button',
      className: 'zs-icon-btn',
      title: 'Themes, width, fonts & code wrap (Right-click — next theme)',
      onClick: (e) => {
        e.stopPropagation();
        hidePreviewNow();
        closeBookmarksPop();
        document.querySelector('.zs-mm-tip')?.classList.remove('visible');
        Z.uiState.studioOpen = !Z.uiState.studioOpen;
        if (Z.uiState.studioOpen) renderStudioPopover();
        uiRefs.studioPop.classList.toggle('open', Z.uiState.studioOpen);
      },
      onContextmenu: (e) => {
        e.preventDefault();
        const keys = Object.keys(Z.themes?.getAllThemes?.() || Z.themes?.presets || { default: {} });
        const curIdx = Math.max(0, keys.indexOf(store.prefs.themeId));
        store.prefs.themeId = keys[(curIdx + 1) % keys.length];
        Z.db.markPrefsDirty(true);
        Z.themes?.applyThemeAndLayout?.();
        renderStudioPopover();
      },
    }, makeSvg(ICONS.palette, 18));

    const rightToggleBtn = h('button', {
      type: 'button',
      className: 'zs-icon-btn',
      title: 'Toggle settings & prompts panel',
      onClick: () => {
        store.prefs.rightCollapsed = !store.prefs.rightCollapsed;
        Z.db.markPrefsDirty(true);
        uiRefs.rightSide.classList.toggle('collapsed', store.prefs.rightCollapsed);
        Z.themes?.syncBgFocusLayout?.();
      },
    }, makeSvg(ICONS.tune, 18));

    const refreshActiveFindAfterOptChange = () => {
      const qCur = Z.uiState.chatFilter.trim();
      if (qCur.length < 2) {
        clearActiveFind(true);
        return;
      }
      const af = Z.uiState.activeFind;
      const activeId = store.prefs.activeChatId;
      if (af && activeId && af.chatId === activeId) {
        openSearchResult(activeId, af.flatHits?.[af.currentIdx]?.msgId || null, 0, Boolean(af.flatHits?.[af.currentIdx]?.inThought));
      }
    };

    const searchMinHint = h('span', { className: 'zs-search-min-hint', textContent: 'от 2 симв.' });
    const searchClearBtn = h('button', {
      type: 'button',
      className: 'zs-search-clear',
      title: 'Clear search & highlights',
      textContent: '×',
      onClick: () => {
        chatsSearch.value = '';
        Z.uiState.chatFilter = '';
        Z.uiState.chatSearchExpandedChats?.clear?.();
        searchClearBtn.classList.remove('visible');
        searchMinHint.classList.remove('visible');
        clearActiveFind(true);
        renderChatsList();
      },
    });
    const exactMatchCb = h('input', {
      type: 'checkbox',
      checked: store.prefs?.chatSearchExact !== false,
      onChange: (e) => {
        store.prefs.chatSearchExact = Boolean(e.target.checked);
        Z.db.markPrefsDirty(true);
        renderChatsList();
        refreshActiveFindAfterOptChange();
      },
    });
    const caseSearchBtn = h('button', {
      type: 'button',
      className: 'zs-search-case-btn' + (store.prefs?.chatSearchCase ? ' active' : ''),
      title: 'Case sensitive search',
      textContent: 'Aa',
      onClick: () => {
        store.prefs.chatSearchCase = !Boolean(store.prefs.chatSearchCase);
        caseSearchBtn.classList.toggle('active', Boolean(store.prefs.chatSearchCase));
        Z.db.markPrefsDirty(true);
        renderChatsList();
        refreshActiveFindAfterOptChange();
      },
    });
    const chatsSearch = h('input', {
      className: 'zs-input',
      placeholder: 'Search (2+ chars)...',
      onFocus: () => {
        if ((Z.uiState.chatFilter || '').trim().length >= 2) Z.db.warmAllChatBodies?.();
      },
      onInput: (e) => {
        const val = e.target.value;
        const qTrim = val.trim();
        Z.uiState.chatFilter = val;
        searchClearBtn.classList.toggle('visible', Boolean(val));
        searchMinHint.classList.toggle('visible', qTrim.length === 1);
        if (qTrim.length < 2) {
          clearActiveFind(true);
        } else {
          Z.db.warmAllChatBodies?.();
        }
        renderChatsList();
      },
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          const qCur = Z.uiState.chatFilter.trim();
          if (qCur.length < 2) return;
          e.preventDefault();
          const activeId = store.prefs.activeChatId;
          if (Z.uiState.activeFind?.chatId === activeId && Z.uiState.activeFind?.query === qCur && Z.uiState.activeFind.flatHits?.length) {
            stepToActiveFindHit(Z.uiState.activeFind.currentIdx + (e.shiftKey ? -1 : 1));
          } else if (activeId) {
            const activeChat = store.chats.find(c => c.id === activeId);
            const ex = store.prefs?.chatSearchExact !== false;
            const cs = Boolean(store.prefs?.chatSearchCase);
            const mActive = activeChat ? Z.db.findChatMatch(activeChat, qCur, { exact: ex, caseSensitive: cs }) : null;
            if (mActive?.hits?.length) {
              openSearchResult(activeId, mActive.hits[0].msgId, 0, Boolean(mActive.hits[0].inThought));
            } else {
              const firstMatched = store.chats.find(c => Z.db.findChatMatch(c, qCur, { exact: ex, caseSensitive: cs }).matched);
              if (firstMatched) openSearchResult(firstMatched.id, null, 0, false);
            }
          }
        } else if (e.key === 'Escape' && chatsSearch.value) {
          e.stopPropagation();
          searchClearBtn.click();
        }
      },
    });
    const searchWrapEl = h('div', { className: 'zs-search-wrap' },
      h('div', { className: 'zs-search-input-wrap' }, chatsSearch, searchClearBtn),
      h('div', { className: 'zs-search-opts' },
        h('label', { className: 'zs-search-exact-lbl', title: 'Match whole words / exact phrases instead of substrings' },
          exactMatchCb,
          h('span', { textContent: 'Точное совпадение' })
        ),
        searchMinHint,
        caseSearchBtn
      )
    );
    const chatsListBox = h('div', { className: 'zs-side-scroll' });
    chatsListBox.addEventListener('scroll', () => { hidePreviewNow(); closeMoveMenu(); }, { passive: true });
    bindListRootDropHandlers(chatsListBox, 'chat');
    const leftSide = h('aside', { className: 'zs-side zs-side-left' },
      h('div', { className: 'zs-side-head' },
        h('span', { className: 'zs-side-title', textContent: 'Chats' }),
        h('div', { className: 'zs-side-head-acts' },
          h('button', {
            type: 'button',
            className: 'zs-opdf-nav-btn',
            title: 'Optical PDF Compressor (Chat -> PDF)',
            onClick: () => openOpticalPdfModal(null),
          }, makeSvg(ICONS.pdf, 13), 'PDF'),
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Create new chat folder',
            onClick: async () => {
              await Z.db.initDb();
              const fld = Z.db.addFolder('chat');
              renamingFolderKey = `chat:${fld.id}`;
              confirmingDeleteFolderKey = null;
              renderChatsList();
            },
          }, makeSvg(ICONS.folderPlus, 14)),
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Import chat(s) (.md / .zip / .json / Google Drive)',
            onClick: () => (Z.io?.openChatImportModal ? Z.io.openChatImportModal() : Z.io?.pickChatImportFiles?.()),
          }, makeSvg(ICONS.upload, 14)),
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Export all local chats (.zip)',
            onClick: () => Z.io?.exportAllChatsZip?.(),
          }, makeSvg(ICONS.download, 14)),
          h('button', {
            type: 'button',
            className: 'zs-pill-btn',
            onClick: () => createNewChatHelper(null),
          }, makeSvg(ICONS.add, 15), 'New'),
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn zs-side-mob-close',
            title: 'Close chats panel',
            onClick: () => {
              store.prefs.leftCollapsed = true;
              Z.db.markPrefsDirty(true);
              uiRefs.leftSide.classList.add('collapsed');
              Z.themes?.syncBgFocusLayout?.();
            },
          }, makeSvg(ICONS.close, 15))
        )
      ),
      searchWrapEl,
      chatsListBox
    );

    const chatCol = h('div', { className: 'zs-chat-column' });
    const scroller = h('div', { className: 'zs-scroller' }, chatCol);
    const mmCanvas = h('canvas');
    const mmVisor = h('div', { className: 'zs-mm-visor' });
    const mmRoot = h('div', { className: 'zs-minimap' }, mmCanvas, mmVisor);
    const mmTip = h('div', { className: 'zs-mm-tip' });

    if (Z.minimap?.initEvents) {
      Z.minimap.initEvents(mmRoot, mmCanvas, mmVisor, mmTip);
      scroller.addEventListener('scroll', () => {
        Z.minimap.updateLayout(false);
        Z.turns?.schedulePinnedSubheads?.();
        syncJumpBottomBtn();
      }, { passive: true });
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => {
          Z.minimap.scheduleUpdate();
          Z.turns?.schedulePinnedSubheads?.();
          syncJumpBottomBtn();
          Z.dom?.refitAllMediaFootnames?.();
        }).observe(scroller);
      }
    } else {
      mmRoot.style.display = 'none';
      scroller.addEventListener('scroll', () => {
        Z.turns?.schedulePinnedSubheads?.();
        syncJumpBottomBtn();
      }, { passive: true });
    }
    scroller.addEventListener('wheel', stopJumpBottomAnim, { passive: true });
    scroller.addEventListener('touchstart', stopJumpBottomAnim, { passive: true });
    scroller.addEventListener('mousedown', stopJumpBottomAnim, { passive: true });

    const composerTa = h('textarea', {
      id: '__zero_composer_ta',
      className: 'zs-composer-ta',
      rows: 1,
      placeholder: 'Type a message (Enter — send, Shift+Enter — newline)...',
      onInput: (e) => {
        autoResize(e.target, 18, 210);
        saveActiveDraft(e.target.value, false);
        Z.tokens?.scheduleDraftTokenRefresh?.();
      },
      onKeydown: (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          Z.rpc?.runGeneration?.(null);
        }
      },
    });
    const sttBtn = h('button', {
      type: 'button',
      className: 'zs-stt-btn',
      title: 'Speech to text (click to record)',
      'aria-label': 'Speech to text',
    },
      h('span', { className: 'zs-stt-ic' }, makeSvg(ICONS.mic, 16)),
      h('canvas')
    );
    let savedComposerSel = null;
    const captureComposerSelection = () => {
      if (!composerTa) return;
      const curVal = String(composerTa.value || '');
      const s = typeof composerTa.selectionStart === 'number' ? composerTa.selectionStart : curVal.length;
      const en = typeof composerTa.selectionEnd === 'number' ? composerTa.selectionEnd : s;
      savedComposerSel = { start: s, end: en };
    };

    const insertSnippetIntoComposer = (sn) => {
      if (!sn || !composerTa) return false;
      const rawText = String(sn.text ?? '');
      if (!rawText) {
        Z.io?.showToast?.('Snippet is empty');
        return false;
      }
      const s = savedComposerSel ? savedComposerSel.start : null;
      const en = savedComposerSel ? savedComposerSel.end : null;
      const res = Z.perf?.insertTextareaText
        ? Z.perf.insertTextareaText(composerTa, rawText, s, en)
        : (() => {
            const cur = String(composerTa.value || '');
            const p0 = s !== null ? Math.max(0, Math.min(cur.length, s)) : cur.length;
            const p1 = en !== null ? Math.max(p0, Math.min(cur.length, en)) : p0;
            const nextVal = cur.slice(0, p0) + rawText + cur.slice(p1);
            const caret = p0 + rawText.length;
            composerTa.value = nextVal;
            try { composerTa.focus({ preventScroll: true }); } catch (_) {}
            try { composerTa.setSelectionRange(caret, caret); } catch (_) {}
            composerTa.dispatchEvent(new Event('input', { bubbles: true }));
            return { value: nextVal, caret };
          })();
      if (res && Number.isFinite(res.caret)) {
        savedComposerSel = { start: res.caret, end: res.caret };
      }
      if (composerTa.dataset?.zsVcActive !== '1') autoResize(composerTa, 18, 210);
      return true;
    };

    const snipBadgeEl = h('span', { className: 'zs-snip-badge' });
    let snippetsPop = null;
    let snipListBox = null;
    let snipSearchInput = null;
    let snipHeadTitleEl = null;

    const syncSnippetsBadgeUi = () => {
      const cnt = (Z.db?.getSnippets?.() || []).length;
      snipBadgeEl.textContent = cnt > 99 ? '99+' : String(cnt);
      snipBadgeEl.classList.toggle('visible', cnt > 0);
    };

    const closeSnippetsPop = (refocusComposer = false) => {
      const wasOpen = Boolean(Z.uiState.snippetsOpen || snippetsPop?.classList?.contains('open'));
      if (!wasOpen) return;
      Z.uiState.snippetsOpen = false;
      confirmingDeleteSnippetId = null;
      snippetsBtn.classList.remove('is-active');
      snippetsPop?.classList?.remove('open');
      if (refocusComposer) {
        try { composerTa?.focus?.({ preventScroll: true }); } catch (_) {}
      }
    };

    const renderSnippetsPopover = () => {
      if (!snippetsPop || !snipListBox) return;
      const all = Z.db?.getSnippets?.() || [];
      const q = (Z.uiState.snippetFilter || '').trim();
      const qLow = q.toLowerCase();
      if (snipHeadTitleEl) snipHeadTitleEl.textContent = `Quick snippets (${all.length})`;

      const matched = [];
      for (const sn of all) {
        const m = findPromptMatch(sn, q);
        if (m.matched) matched.push({ sn, m });
      }

      if (!matched.length) {
        snipListBox.replaceChildren(h('div', {
          className: 'zs-bm-empty',
          textContent: all.length
            ? 'No snippets match your search.'
            : 'No saved snippets yet.\nClick "+ New" to save a reusable idea or template for instant insertion.',
        }));
        return;
      }

      const cards = matched.map(({ sn, m }) => {
        const isConfirmDel = confirmingDeleteSnippetId === sn.id;
        const len = String(sn.text || '').length;
        const lenLabel = len >= 10000 ? `${(len / 1000).toFixed(1)}K ch` : `${len} ch`;
        const titleEl = h('span', { className: 'zs-snip-title' });
        appendMarkedInline(titleEl, sn.title || 'Untitled', q);

        const prevEl = h('div', { className: 'zs-snip-preview' });
        if (q && m.bodyStart >= 0) {
          appendMarkedSnippet(prevEl, m.rawText, m.bodyStart, m.bodyLen, 26);
        } else {
          const cleanPrev = String(sn.text || '').replace(/\s+/g, ' ').trim();
          prevEl.textContent = cleanPrev ? cleanPrev.slice(0, 220) : '(empty)';
        }

        return h('div', {
          className: 'zs-snip-card' + (isConfirmDel ? ' confirming-del' : ''),
          title: 'Click — insert at cursor · Shift+Click — insert and keep menu open',
          onMousedown: (e) => {
            if (!e.target?.closest?.('.zs-nav-act')) e.preventDefault();
          },
          onClick: (e) => {
            if (confirmingDeleteSnippetId === sn.id) {
              confirmingDeleteSnippetId = null;
              renderSnippetsPopover();
              return;
            }
            const keepOpen = e.shiftKey;
            insertSnippetIntoComposer(sn);
            if (!keepOpen) closeSnippetsPop(true);
          },
        },
          h('div', { className: 'zs-snip-card-top' },
            titleEl,
            h('div', { className: 'zs-snip-trail' },
              h('span', { className: 'zs-snip-len', textContent: lenLabel }),
              isConfirmDel
                ? h('div', { className: 'zs-nav-actions is-confirming' },
                    h('button', {
                      type: 'button',
                      className: 'zs-nav-act confirm-del',
                      title: 'Confirm delete snippet',
                      onClick: (e) => {
                        e.stopPropagation();
                        confirmingDeleteSnippetId = null;
                        Z.db?.deleteSnippet?.(sn.id);
                      },
                    }, makeSvg(ICONS.trash, 14)),
                    h('button', {
                      type: 'button',
                      className: 'zs-nav-act cancel-del',
                      title: 'Cancel',
                      onClick: (e) => {
                        e.stopPropagation();
                        confirmingDeleteSnippetId = null;
                        renderSnippetsPopover();
                      },
                    }, makeSvg(ICONS.close, 14))
                  )
                : h('div', { className: 'zs-nav-actions' },
                    h('button', {
                      type: 'button',
                      className: 'zs-nav-act',
                      title: 'Duplicate snippet',
                      onClick: (e) => {
                        e.stopPropagation();
                        Z.io?.duplicateSnippet?.(sn.id);
                      },
                    }, makeSvg(ICONS.copy, 14)),
                    h('button', {
                      type: 'button',
                      className: 'zs-nav-act',
                      title: 'Edit snippet',
                      onClick: (e) => {
                        e.stopPropagation();
                        confirmingDeleteSnippetId = null;
                        openSnippetEditorModal(sn, false);
                      },
                    }, makeSvg(ICONS.edit, 14)),
                    h('button', {
                      type: 'button',
                      className: 'zs-nav-act',
                      title: 'Export snippet (.md)',
                      onClick: (e) => {
                        e.stopPropagation();
                        Z.io?.exportSnippetMarkdown?.(sn.id);
                      },
                    }, makeSvg(ICONS.download, 14)),
                    h('button', {
                      type: 'button',
                      className: 'zs-nav-act danger',
                      title: 'Delete snippet',
                      onClick: (e) => {
                        e.stopPropagation();
                        confirmingDeleteSnippetId = sn.id;
                        renderSnippetsPopover();
                      },
                    }, makeSvg(ICONS.trash, 14))
                  )
            )
          ),
          prevEl
        );
      });
      snipListBox.replaceChildren(...cards);
    };

    const snippetsBtn = h('button', {
      type: 'button',
      className: 'zs-composer-circle-btn zs-snip-btn',
      title: 'Quick snippets & saved ideas — insert at cursor',
      'aria-label': 'Quick snippets',
      onMousedown: (e) => {
        e.preventDefault();
        captureComposerSelection();
      },
      onClick: (e) => {
        e.stopPropagation();
        hidePreviewNow();
        document.querySelector('.zs-mm-tip')?.classList.remove('visible');
        const nextOpen = !Z.uiState.snippetsOpen;
        if (nextOpen) {
          Z.emit('popovers:closeOthers', 'snippets');
          if (Z.uiState.studioOpen && studioPop) {
            Z.uiState.studioOpen = false;
            studioPop.classList.remove('open', 'is-bg-drag-over');
          }
          if (acctOpen && acctPop) {
            acctOpen = false;
            acctBtn.classList.remove('open');
            acctPop.classList.remove('open');
          }
          Z.uiState.snippetsOpen = true;
          snippetsBtn.classList.add('is-active');
          renderSnippetsPopover();
          if (snippetsPop) {
            const rect = snippetsBtn.getBoundingClientRect();
            const rightPx = Math.max(12, Math.round(window.innerWidth - rect.right));
            const bottomPx = Math.max(58, Math.round(window.innerHeight - rect.top + 8));
            snippetsPop.style.right = `${rightPx}px`;
            snippetsPop.style.bottom = `${bottomPx}px`;
            snippetsPop.classList.add('open');
            requestAnimationFrame(() => snipSearchInput?.focus?.());
          }
        } else {
          closeSnippetsPop(true);
        }
      },
    }, makeSvg(ICONS.bolt, 17), snipBadgeEl);

    snipHeadTitleEl = h('span', { className: 'zs-bm-head-title' }, makeSvg(ICONS.bolt, 15), 'Quick snippets (0)');
    snipSearchInput = h('input', {
      className: 'zs-input',
      placeholder: 'Search snippets & text...',
      value: Z.uiState.snippetFilter || '',
      onInput: (e) => {
        Z.uiState.snippetFilter = e.target.value || '';
        renderSnippetsPopover();
      },
      onKeydown: (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeSnippetsPop(true);
        }
      },
    });
    snipListBox = h('div', { className: 'zs-snip-list' });
    snippetsPop = h('div', { className: 'zs-snip-pop', onClick: (e) => e.stopPropagation() },
      h('div', { className: 'zs-snip-head' },
        snipHeadTitleEl,
        h('div', { className: 'zs-snip-head-acts' },
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Import snippets (.md / .txt / .zip / .json)',
            onClick: () => (Z.io?.openSnippetImportModal ? Z.io.openSnippetImportModal() : Z.io?.pickSnippetImportFiles?.()),
          }, makeSvg(ICONS.upload, 14)),
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Export all quick snippets (.zip)',
            onClick: () => Z.io?.exportAllSnippetsZip?.(),
          }, makeSvg(ICONS.download, 14)),
          h('button', {
            type: 'button',
            className: 'zs-pill-btn',
            onClick: async () => {
              await Z.db.initDb();
              openSnippetEditorModal(null, true);
            },
          }, makeSvg(ICONS.add, 14), 'New')
        )
      ),
      snipSearchInput,
      snipListBox,
      h('div', { className: 'zs-snip-foot' },
        h('span', { textContent: 'Click — insert at cursor (Undo: Ctrl+Z)' }),
        h('span', { textContent: 'Shift+Click — keep open' })
      )
    );
    syncSnippetsBadgeUi();

    const dualSendBtn = h('button', {
      type: 'button',
      className: 'zs-pill-btn zs-dual-run-btn',
      title: 'Generate 2 parallel responses side-by-side (A | B)',
      onClick: () => Z.rpc?.runDualGeneration?.(null),
    }, makeSvg(ICONS.split, 15), 'x2');
    const sendBtn = h('button', {
      type: 'button',
      className: 'zs-pill-btn primary',
      title: 'Run single response (Enter)',
      onClick: () => Z.rpc?.runGeneration?.(null),
    }, makeSvg(ICONS.send, 15), 'Run');
    const stopBtn = h('button', {
      type: 'button',
      className: 'zs-pill-btn',
      style: 'display:none; color:#f28b82; border-color:rgba(242,139,130,0.45);',
      onClick: () => Z.rpc?.stopGeneration?.(),
    }, makeSvg(ICONS.stop, 15), 'Stop');
    const errLine = h('span', { className: 'zs-err-line' });

    const collapseCodeBtn = h('button', {
      type: 'button',
      className: 'zs-composer-circle-btn zs-ccode-btn',
      title: 'Collapse or expand all code blocks in this chat',
      'aria-label': 'Toggle collapse all code blocks',
      onClick: () => Z.tokens?.applyCollapseAllCode?.(!store.prefs.collapseAllCode),
    }, makeSvg(ICONS.codeCollapse, 16));

    const hideThoughtsBtn = h('button', {
      type: 'button',
      className: 'zs-composer-circle-btn zs-hthoughts-btn',
      title: 'Exclude all unprotected model thoughts from AI context',
      'aria-label': 'Toggle exclude model thoughts from context',
      onClick: () => Z.tokens?.applyHideThoughtsToggle?.(!store.prefs.hideThoughtsCtx),
    }, makeSvg(ICONS.eye, 16));

    let addingTurnBusy = false;
    const addTurnHelper = async (role) => {
      if (addingTurnBusy) return;
      addingTurnBusy = true;
      try {
        await Z.db.initDb();
        const c = Z.db.getActiveChat();
        if (!c) return;
        const msgs = Z.db.getActiveMessages();
        const draftAtts = Z.db.getDraftAttachments?.(c.id) || [];
        const draftVal = composerTa ? composerTa.value : '';
        const hasPayload = Boolean(draftVal.trim() || draftAtts.length > 0);

        if (hasPayload) {
          if (draftAtts.some(a => a?._uploadPromise)) {
            Z.io?.showToast?.('Finishing Drive upload before adding turn...', 2500);
            for (const a of draftAtts) {
              if (a?._uploadPromise) {
                try { await a._uploadPromise; } catch (_) {}
              }
            }
          }
          const latestVal = composerTa ? composerTa.value : draftVal;
          const latestAtts = (Z.db.getDraftAttachments?.(c.id) || draftAtts).map(a => Z.db.serializeAttachment(a)).filter(Boolean);
          const nm = {
            id: uid('msg'),
            role,
            text: latestVal,
            timestamp: Date.now(),
          };
          if (latestAtts.length) nm.attachments = latestAtts;
          msgs.push(nm);
          c.messageCount = msgs.length;
          c.updatedAt = Date.now();
          Z.db.markChatDirty(c.id);

          if (composerTa) {
            composerTa.value = '';
            if (composerTa.dataset?.zsVcActive === '1' && Z.perf?.setTextareaValue) {
              Z.perf.setTextareaValue(composerTa, '');
            } else {
              Z.dom.autoResize(composerTa, 18, 210);
            }
          }
          Z.db.setChatDraft?.(c.id, '', false);
          Z.db.setDraftAttachments?.(c.id, [], true);
          renderComposerAttachments();
          Z.tokens?.scheduleDraftTokenRefresh?.();
          Z.tokens?.scheduleTokenRefresh?.(true);

          if (Z.turns?.appendTurnCard && uiRefs?.chatCol?.querySelector('.zs-turn')) {
            Z.turns.appendTurnCard(nm);
            renderChatsList();
          } else {
            renderChatMessages();
          }
          requestAnimationFrame(() => {
            if (uiRefs?.scroller) uiRefs.scroller.scrollTop = uiRefs.scroller.scrollHeight;
          });
          return;
        }

        const nm = { id: uid('msg'), role, text: '', timestamp: Date.now() };
        msgs.push(nm);
        c.messageCount = msgs.length;
        c.updatedAt = Date.now();
        Z.uiState.editingTurnId = nm.id;
        Z.db.markChatDirty(c.id);
        if (Z.turns?.appendTurnCard && uiRefs?.chatCol?.querySelector('.zs-turn')) {
          Z.turns.appendTurnCard(nm);
          renderChatsList();
        } else {
          renderChatMessages();
        }
      } finally {
        addingTurnBusy = false;
      }
    };

    const jumpBottomBtn = h('button', {
      type: 'button',
      className: 'zs-jump-bottom-btn',
      title: 'Jump to bottom (Ctrl+Down / Up between turns)',
      'aria-label': 'Jump to bottom',
      onMousedown: (e) => e.preventDefault(),
      onClick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        jumpToBottom();
      },
    }, makeSvg(ICONS.arrowDown, 18));

    const attTray = h('div', { className: 'zs-att-tray', style: 'display:none;' });
    const attachInput = h('input', {
      type: 'file',
      multiple: true,
      style: 'display:none;',
      onChange: async (e) => {
        const files = e.target.files;
        if (files?.length) await handleComposerFiles(files);
        e.target.value = '';
      },
    });
    const syncLargePasteBtn = () => {
      const on = store.prefs.autoFileLargePaste !== false;
      largePasteBtn.classList.toggle('is-active', on);
      largePasteBtn.title = on
        ? 'Large paste (>25K chars): auto-convert to local .txt file (click to paste as plain text)'
        : 'Large paste (>25K chars): paste as plain text (click to auto-convert to .txt file)';
    };
    const largePasteBtn = h('button', {
      type: 'button',
      className: 'zs-composer-circle-btn zs-paste-mode-btn',
      textContent: '>25K',
      'aria-label': 'Toggle auto-convert >25K paste to local text file',
      onClick: () => {
        const nextOn = !(store.prefs.autoFileLargePaste !== false);
        store.prefs.autoFileLargePaste = nextOn;
        syncLargePasteBtn();
        Z.db.markPrefsDirty(true);
        Z.io?.showToast?.(nextOn ? 'Paste >25K chars → local .txt file' : 'Paste >25K chars → plain text');
      },
    });
    syncLargePasteBtn();

    const attachBtn = h('button', {
      type: 'button',
      className: 'zs-composer-circle-btn',
      title: 'Attach text files, images, PDFs, audio (.mp3/.flac/.wav), or videos (or drag & drop)',
      'aria-label': 'Attach files',
      onClick: () => attachInput.click(),
    }, makeSvg(ICONS.add, 18));

    const composerBarEl = h('div', { className: 'zs-composer-bar' },
      h('div', { className: 'zs-role-add-stack' },
        h('button', { type: 'button', className: 'zs-small-btn', textContent: '+ User', onClick: () => addTurnHelper('user') }),
        h('button', { type: 'button', className: 'zs-small-btn', textContent: '+ Model', onClick: () => addTurnHelper('model') })
      ),
      errLine,
      h('span', { className: 'zs-grow' }),
      collapseCodeBtn,
      hideThoughtsBtn,
      largePasteBtn,
      attachBtn,
      sttBtn,
      snippetsBtn,
      dualSendBtn,
      sendBtn,
      stopBtn
    );

    const mountedComposerProviders = new Set();
    const mountComposerProvider = (provider) => {
      if (typeof provider !== 'function' || mountedComposerProviders.has(provider)) return;
      mountedComposerProviders.add(provider);
      try {
        const res = provider();
        const nodes = Array.isArray(res) ? res.filter(Boolean) : (res ? [res] : []);
        for (const n of nodes) composerBarEl.insertBefore(n, attachBtn);
      } catch (err) {
        console.error('[AISZero:composerAction]', err);
      }
    };
    for (const provider of Z.getComposerActionProviders?.() || []) mountComposerProvider(provider);
    Z.on('composerActions:added', mountComposerProvider);

    const composerBox = h('div', { className: 'zs-composer-box' },
      attTray,
      composerTa,
      attachInput,
      composerBarEl
    );

    let compDragDepth = 0;
    composerBox.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      compDragDepth++;
      composerBox.classList.add('is-file-drag-over');
    });
    composerBox.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      composerBox.classList.add('is-file-drag-over');
    });
    composerBox.addEventListener('dragleave', (e) => {
      compDragDepth = Math.max(0, compDragDepth - 1);
      if (compDragDepth === 0 || !composerBox.contains(e.relatedTarget)) {
        compDragDepth = 0;
        composerBox.classList.remove('is-file-drag-over');
      }
    });
    composerBox.addEventListener('drop', async (e) => {
      compDragDepth = 0;
      composerBox.classList.remove('is-file-drag-over');
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      e.preventDefault();
      e.stopPropagation();
      await handleComposerFiles(files);
    });
    composerTa.addEventListener('paste', async (e) => {
      if (Z.uiState.studioOpen && Z.uiState.studioTab === 'backgrounds') return;
      const dt = e.clipboardData;
      if (!dt) return;
      const files = [];
      for (const f of Array.from(dt.files || [])) {
        if (f) files.push(f);
      }
      if (!files.length && dt.items) {
        for (const it of Array.from(dt.items)) {
          if (it.kind === 'file') {
            const f = it.getAsFile?.();
            if (f) files.push(f);
          }
        }
      }
      if (files.length) {
        e.preventDefault();
        e.stopPropagation();
        await handleComposerFiles(files);
        return;
      }
      const clip = dt.getData('text/plain');
      if (typeof clip === 'string' && maybeHandleLargeComposerPaste(clip)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    const chatBgLayer = h('div', { className: 'zs-chat-bg-layer' },
      h('div', { className: 'zs-chat-bg-ambient' }),
      h('img', { className: 'zs-chat-bg-focus', alt: '', decoding: 'async' })
    );
    const findBarQueryEl = h('span', { className: 'zs-chat-find-q' });
    const findBarCntEl = h('span', { className: 'zs-chat-find-cnt' });
    const findBarPrevBtn = h('button', {
      type: 'button',
      className: 'zs-chat-find-btn',
      title: 'Previous match',
      textContent: '▲',
      onClick: () => {
        if (Z.uiState.activeFind) stepToActiveFindHit(Z.uiState.activeFind.currentIdx - 1);
      },
    });
    const findBarNextBtn = h('button', {
      type: 'button',
      className: 'zs-chat-find-btn',
      title: 'Next match',
      textContent: '▼',
      onClick: () => {
        if (Z.uiState.activeFind) stepToActiveFindHit(Z.uiState.activeFind.currentIdx + 1);
      },
    });
    const findBarCloseBtn = h('button', {
      type: 'button',
      className: 'zs-chat-find-btn',
      title: 'Close highlight bar',
      textContent: '×',
      onClick: () => clearActiveFind(true),
    });
    const findBarEl = h('div', { className: 'zs-chat-find-bar' },
      makeSvg(ICONS.search, 13),
      findBarQueryEl,
      findBarCntEl,
      findBarPrevBtn,
      findBarNextBtn,
      findBarCloseBtn
    );

    const composerWrap = h('div', { className: 'zs-composer-wrap' }, composerBox);
    const centerMain = h('main', { className: 'zs-main' },
      h('div', { className: 'zs-chat-stage' }, scroller, mmRoot, findBarEl, jumpBottomBtn),
      composerWrap
    );
    let lastComposerH = 0;
    const syncComposerHeightVar = () => {
      const hPx = Math.round(composerWrap.getBoundingClientRect().height || 0);
      if (hPx > 0 && hPx !== lastComposerH) {
        lastComposerH = hPx;
        centerMain.style.setProperty('--ais-composer-h', `${hPx}px`);
        return true;
      }
      return false;
    };
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        if (syncComposerHeightVar()) Z.minimap?.updateLayout?.(false);
      }).observe(composerWrap);
    }
    requestAnimationFrame(syncComposerHeightVar);

    const modelSelect = h('select', {
      className: 'zs-select',
      onChange: (e) => {
        store.prefs.modelId = e.target.value;
        Z.db.markPrefsDirty(true);
        renderThinkingLevelSelect();
        syncToolsUi();
        Z.tokens?.scheduleTokenRefresh?.(true);
      },
    });
    const thinkLevelSelect = h('select', {
      className: 'zs-select',
      onChange: (e) => {
        Z.rpc?.setThinkingLevelForModel?.(store.prefs.modelId, e.target.value);
      },
    });

    const wrapSelect = (sel) => h('div', { className: 'zs-select-wrap' },
      sel,
      h('span', { className: 'zs-select-arrow' }, makeSvg(ICONS.chevron, 15))
    );

    const makeToolToggle = ({ icon, name, sub, title, prefKey, extraBtn }) => {
      const input = h('input', {
        type: 'checkbox',
        checked: Boolean(store.prefs[prefKey]),
        onChange: (e) => {
          store.prefs[prefKey] = Boolean(e.target.checked);
          Z.db.markPrefsDirty(true);
          syncToolsUi();
        },
      });
      const subEl = h('span', { className: 'zs-tool-sub', textContent: sub });
      const switchWrap = h('label', {
        className: 'zs-switch',
        onClick: (e) => e.stopPropagation(),
      },
        input,
        h('span', { className: 'zs-switch-track' })
      );
      const rightSide = h('span', { style: 'display:inline-flex; align-items:center; gap:6px; flex-shrink:0;' });
      if (extraBtn) rightSide.appendChild(extraBtn);
      rightSide.appendChild(switchWrap);
      const row = h('div', {
        className: 'zs-tool-row',
        title,
        onClick: (e) => {
          if (extraBtn && (e.target === extraBtn || extraBtn.contains(e.target))) return;
          if (input.disabled) return;
          input.checked = !input.checked;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        },
      },
        h('span', { className: 'zs-tool-left' },
          h('span', { className: 'zs-tool-ic' }, makeSvg(icon, 16)),
          h('span', { className: 'zs-tool-meta' },
            h('span', { className: 'zs-tool-name', textContent: name }),
            subEl
          )
        ),
        rightSide
      );
      return { row, input, subEl };
    };

    const searchToolCtrl = makeToolToggle({
      icon: ICONS.globe,
      name: 'Google Search',
      sub: 'Web grounding & citations',
      title: 'Grounding with Google Search',
      prefKey: 'useGoogleSearch',
    });
    const urlToolCtrl = makeToolToggle({
      icon: ICONS.link,
      name: 'URL Context',
      sub: 'Fetch links pasted in chat',
      title: 'Allow model to read URLs mentioned in conversation',
      prefKey: 'useUrlContext',
    });
    const codeExecToolCtrl = makeToolToggle({
      icon: ICONS.codeExpand,
      name: 'Code Execution',
      sub: 'Run Python in Google sandbox',
      title: 'Allow Gemini to write and execute Python code',
      prefKey: 'useCodeExecution',
    });
    const driveGearBtn = h('button', {
      type: 'button',
      className: 'zs-tool-gear',
      title: 'Configure max part size / tokens / pages for Drive uploads',
      'aria-label': 'Configure Drive PDF split settings',
      onClick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        openDriveSplitSettingsModal();
      },
    }, makeSvg(ICONS.settings, 14));
    const driveToolCtrl = makeToolToggle({
      icon: ICONS.drive,
      name: 'Upload to Drive',
      sub: 'Off · local IndexedDB',
      title: 'Upload images & PDFs once to Google Drive (SHA-256 deduplicated) for fast multi-turn requests',
      prefKey: 'uploadMediaToDrive',
      extraBtn: driveGearBtn,
    });

    const promptsSearch = h('input', {
      className: 'zs-input',
      placeholder: 'Search prompts & body...',
      onInput: (e) => {
        Z.uiState.promptFilter = e.target.value;
        renderPromptsList();
      },
    });
    const promptsListBox = h('div', { className: 'zs-side-scroll' });
    promptsListBox.addEventListener('scroll', () => { hidePreviewNow(); closeMoveMenu(); }, { passive: true });
    bindListRootDropHandlers(promptsListBox, 'prompt');
    const runSettingsArrow = h('span', { className: 'zs-rs-arrow', textContent: '▸' });
    const runSettingsBadges = h('span', { className: 'zs-rs-badges' });
    const runSettingsCard = h('div', { className: 'zs-settings-card is-collapsed' },
      h('div', null,
        h('div', { className: 'zs-field-label zs-rs-model-lbl' }, h('span', { textContent: 'Model (Gemini)' })),
        wrapSelect(modelSelect)
      ),
      h('div', { className: 'zs-rs-extra' },
        h('div', null,
          h('div', { className: 'zs-field-label' }, h('span', { textContent: 'Thinking level' })),
          wrapSelect(thinkLevelSelect)
        ),
        h('div', { className: 'zs-settings-divider' }),
        h('div', null,
          h('div', { className: 'zs-field-label' }, h('span', { textContent: 'Tools' })),
          h('div', { className: 'zs-tool-list' }, searchToolCtrl.row, urlToolCtrl.row, codeExecToolCtrl.row, driveToolCtrl.row)
        )
      )
    );
    const syncRunSettingsCollapsed = () => {
      const col = store.prefs.runSettingsCollapsed !== false;
      runSettingsCard.classList.toggle('is-collapsed', col);
      runSettingsArrow.textContent = col ? '▸' : '▾';
      runSettingsHead.title = col ? 'Expand Thinking level & Tools' : 'Collapse Run settings (show Model selector only)';
      runSettingsBadges.style.display = col ? 'inline-flex' : 'none';
    };
    const runSettingsHead = h('div', {
      className: 'zs-side-head is-collapsible',
      role: 'button',
      tabIndex: 0,
      onClick: () => {
        store.prefs.runSettingsCollapsed = store.prefs.runSettingsCollapsed === false;
        syncRunSettingsCollapsed();
        Z.db.markPrefsDirty(true);
      },
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          runSettingsHead.click();
        }
      },
    },
      h('span', { className: 'zs-rs-title-row' },
        runSettingsArrow,
        h('span', { className: 'zs-side-title', textContent: 'Run settings' })
      ),
      runSettingsBadges,
      h('button', {
        type: 'button',
        className: 'zs-icon-sm-btn zs-side-mob-close',
        title: 'Close settings & prompts panel',
        onClick: (e) => {
          e.stopPropagation();
          store.prefs.rightCollapsed = true;
          Z.db.markPrefsDirty(true);
          uiRefs.rightSide.classList.add('collapsed');
          Z.themes?.syncBgFocusLayout?.();
        },
      }, makeSvg(ICONS.close, 15))
    );
    syncRunSettingsCollapsed();

    const rightSide = h('aside', { className: 'zs-side zs-side-right' },
      runSettingsHead,
      runSettingsCard,
      h('div', { className: 'zs-side-head', style: 'padding-top:4px;' },
        h('span', { className: 'zs-side-title', textContent: 'Local prompts' }),
        h('div', { className: 'zs-side-head-acts' },
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Create new prompt folder',
            onClick: async () => {
              await Z.db.initDb();
              const fld = Z.db.addFolder('prompt');
              renamingFolderKey = `prompt:${fld.id}`;
              confirmingDeleteFolderKey = null;
              renderPromptsList();
            },
          }, makeSvg(ICONS.folderPlus, 14)),
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Import prompt(s) (.md / .zip / .json / localStorage)',
            onClick: () => (Z.io?.openPromptImportModal ? Z.io.openPromptImportModal() : Z.io?.pickPromptImportFiles?.()),
          }, makeSvg(ICONS.upload, 14)),
          h('button', {
            type: 'button',
            className: 'zs-icon-sm-btn',
            title: 'Export all local prompts (.zip)',
            onClick: () => Z.io?.exportAllPromptsZip?.(),
          }, makeSvg(ICONS.download, 14)),
          h('button', {
            type: 'button',
            className: 'zs-pill-btn',
            onClick: () => createNewPromptHelper(null),
          }, makeSvg(ICONS.add, 15), 'New')
        )
      ),
      h('div', { className: 'zs-search-wrap' }, promptsSearch),
      promptsListBox
    );

    const studioPop = h('div', { className: 'zs-studio-pop' });
    studioPop.addEventListener('click', (e) => e.stopPropagation());
    const isBgDropOrPasteReady = () => Boolean(
      Z.uiState.studioOpen &&
      Z.uiState.studioTab === 'backgrounds' &&
      studioPop.classList.contains('open') &&
      !document.querySelector('.zs-prompt-modal-backdrop, .zs-confirm-backdrop')
    );
    let dragDepth = 0;
    studioPop.addEventListener('dragenter', (e) => {
      if (!isBgDropOrPasteReady()) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepth++;
      studioPop.classList.add('is-bg-drag-over');
    });
    studioPop.addEventListener('dragover', (e) => {
      if (!isBgDropOrPasteReady()) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      studioPop.classList.add('is-bg-drag-over');
    });
    studioPop.addEventListener('dragleave', (e) => {
      if (!isBgDropOrPasteReady()) return;
      e.stopPropagation();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 || !studioPop.contains(e.relatedTarget)) {
        dragDepth = 0;
        studioPop.classList.remove('is-bg-drag-over');
      }
    });
    studioPop.addEventListener('drop', async (e) => {
      dragDepth = 0;
      studioPop.classList.remove('is-bg-drag-over');
      if (!isBgDropOrPasteReady()) return;
      e.preventDefault();
      e.stopPropagation();
      const files = e.dataTransfer?.files;
      if (files?.length) await importBgImages(files);
    });
    if (!bgPasteBound) {
      bgPasteBound = true;
      window.addEventListener('paste', async (e) => {
        if (!Z.uiState.studioOpen || Z.uiState.studioTab !== 'backgrounds') return;
        if (!uiRefs?.studioPop?.classList?.contains('open')) return;
        if (document.querySelector('.zs-prompt-modal-backdrop, .zs-confirm-backdrop')) return;
        const dt = e.clipboardData;
        if (!dt) return;
        const imgs = [];
        for (const f of Array.from(dt.files || [])) {
          if (isBgImageFile(f)) imgs.push(f);
        }
        if (!imgs.length && dt.items) {
          for (const it of Array.from(dt.items)) {
            if (it.kind === 'file' && String(it.type || '').startsWith('image/')) {
              const f = it.getAsFile?.();
              if (f) imgs.push(f);
            }
          }
        }
        if (!imgs.length) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        await importBgImages(imgs);
      }, true);
    }
    let bmSelPopEl = null;
    const closeBmSelPop = () => {
      if (bmSelPopEl) {
        bmSelPopEl.remove();
        bmSelPopEl = null;
      }
    };
    let bmSelTimer = 0;
    document.addEventListener('mouseup', (e) => {
      if (e.target?.closest?.('.zs-bm-sel-pop, .zs-img-pop, .zs-tts-pop, .zs-bm-pop')) return;
      closeBmSelPop();
      clearTimeout(bmSelTimer);
      bmSelTimer = setTimeout(() => {
        if (!uiRefs?.chatCol?.isConnected) return;
        const meta = captureSelectionBookmarkMeta();
        if (!meta || !meta.quote || meta.quote.length < 2) return;
        // Если уже открыт объединённый тулбар 13_image_gen (в котором есть наша кнопка), дубль не нужен
        if (document.querySelector('.zs-img-pop')) return;
        const sel = window.getSelection?.();
        if (!sel || !sel.rangeCount) return;
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (!r || (!r.width && !r.height)) return;
        const btn = h('button', {
          type: 'button',
          className: 'zs-bm-sel-pop',
          title: 'Save selection to Bookmarks',
          onMousedown: (ev) => ev.preventDefault(),
          onClick: (ev) => {
            ev.stopPropagation();
            Z.db.addBookmark(meta);
            closeBmSelPop();
            Z.io?.showToast?.('Added to Bookmarks');
          },
        }, makeSvg(ICONS.bookmark, 13), 'Bookmark');
        const popW = 112;
        const left = Math.max(10, Math.min(window.innerWidth - popW - 10, Math.round(r.left)));
        const top = r.top > 48 ? Math.round(r.top - 36) : Math.round(r.bottom + 8);
        btn.style.left = `${left}px`;
        btn.style.top = `${top}px`;
        (document.getElementById('__zero_root') || document.body).appendChild(btn);
        bmSelPopEl = btn;
      }, 95);
    }, { passive: true });

    document.addEventListener('click', (e) => {
      if (e.target?.nodeType === 1 && !document.contains(e.target)) return;
      if (activeMoveMenuEl && !activeMoveMenuEl.contains(e.target) && (!moveMenuTriggerEl || !moveMenuTriggerEl.contains(e.target))) {
        closeMoveMenu();
      }
      if (bmSelPopEl && !bmSelPopEl.contains(e.target)) closeBmSelPop();
      if (Z.uiState.bookmarksOpen && bookmarksPop && !bookmarksPop.contains(e.target) && !bookmarksBtn.contains(e.target)) {
        closeBookmarksPop();
      }
      if (Z.uiState.snippetsOpen && snippetsPop && !snippetsPop.contains(e.target) && !snippetsBtn.contains(e.target) && !document.querySelector('.zs-prompt-modal-backdrop, .zs-confirm-backdrop')) {
        closeSnippetsPop();
      }
      if (Z.uiState.studioOpen && !studioPop.contains(e.target) && !studioBtn.contains(e.target)) {
        Z.uiState.studioOpen = false;
        studioPop.classList.remove('open', 'is-bg-drag-over');
      }
      if (acctOpen && acctPop && !acctPop.contains(e.target) && !acctBtn.contains(e.target)) {
        acctOpen = false;
        acctBtn.classList.remove('open');
        acctPop.classList.remove('open');
      }
      if ((confirmingDeleteChatId || confirmingDeletePromptId || confirmingDeleteFolderKey) && !e.target?.closest?.('.zs-nav-actions.is-confirming')) {
        const hadCh = confirmingDeleteChatId !== null || confirmingDeleteFolderKey?.startsWith('chat:');
        const hadPr = confirmingDeletePromptId !== null || confirmingDeleteFolderKey?.startsWith('prompt:');
        confirmingDeleteChatId = null;
        confirmingDeletePromptId = null;
        confirmingDeleteFolderKey = null;
        if (hadCh) renderChatsList();
        if (hadPr) renderPromptsList();
      }
      if (typeof window !== 'undefined' && window.innerWidth <= 768 && !document.querySelector('.zs-prompt-modal-backdrop, .zs-confirm-backdrop')) {
        if (!leftSide.classList.contains('collapsed') && !leftSide.contains(e.target) && !leftToggleBtn.contains(e.target)) {
          store.prefs.leftCollapsed = true;
          Z.db.markPrefsDirty(true);
          leftSide.classList.add('collapsed');
          Z.themes?.syncBgFocusLayout?.();
        }
        if (!rightSide.classList.contains('collapsed') && !rightSide.contains(e.target) && !rightToggleBtn.contains(e.target)) {
          store.prefs.rightCollapsed = true;
          Z.db.markPrefsDirty(true);
          rightSide.classList.add('collapsed');
          Z.themes?.syncBgFocusLayout?.();
        }
      }
    });

    const sidePreview = h('div', { className: 'zs-side-preview' });

    const bootSnap = Z.themes?.loadBootPrefsSync?.() || null;
    const isMobInit = typeof window !== 'undefined' && window.innerWidth <= 768;
    if (bootSnap) {
      leftSide.classList.toggle('collapsed', isMobInit ? true : Boolean(bootSnap.leftCollapsed));
      rightSide.classList.toggle('collapsed', isMobInit ? true : Boolean(bootSnap.rightCollapsed));
    } else if (isMobInit) {
      leftSide.classList.add('collapsed');
      rightSide.classList.add('collapsed');
    }

    const topbarEl = h('header', { className: 'zs-topbar' },
      leftToggleBtn,
      h('button', {
        type: 'button',
        className: 'zs-brand-btn',
        title: 'IndexedDB Storage & Media Manager',
        onClick: () => openStorageManagerModal(),
      }, h('span', { className: 'zs-brand' }, makeSvg(ICONS.spark, 17), h('span', { className: 'zs-brand-text', textContent: 'Remake for AI Studio' }))),
      acctWrap,
      titleWrap,
      hdrTokBtn,
      h('span', { className: 'zs-grow' }),
      bookmarksBtn,
      studioBtn,
      rightToggleBtn
    );

    const mountedTopbarProviders = new Set();
    const mountTopbarProvider = (provider) => {
      if (typeof provider !== 'function' || mountedTopbarProviders.has(provider)) return;
      mountedTopbarProviders.add(provider);
      try {
        const res = provider();
        const nodes = Array.isArray(res) ? res.filter(Boolean) : (res ? [res] : []);
        for (const n of nodes) topbarEl.insertBefore(n, bookmarksBtn);
      } catch (err) {
        console.error('[AISZero:topbarAction]', err);
      }
    };
    for (const provider of Z.getTopbarActionProviders?.() || []) mountTopbarProvider(provider);
    Z.on('topbarActions:added', mountTopbarProvider);

    const root = h('div', { id: '__zero_root', className: 'zs-boot-pending' },
      chatBgLayer,
      topbarEl,
      h('div', { className: 'zs-workspace' }, leftSide, centerMain, rightSide),
      acctPop,
      bookmarksPop,
      snippetsPop,
      studioPop,
      sidePreview,
      mmTip
    );

    document.body.appendChild(root);
    uiRefs = {
      leftSide, rightSide, titleInput, syncTopTitleUi, modelSelect, thinkLevelSelect,
      searchToolCtrl, urlToolCtrl, codeExecToolCtrl, driveToolCtrl, runSettingsCard, runSettingsBadges, syncRunSettingsCollapsed,
      composerBox, attTray, attachBtn, largePasteBtn, syncLargePasteBtn, attachInput,
      chatsListBox, promptsListBox, chatCol, scroller, chatBgLayer, jumpBottomBtn,
      composerTa, sttBtn, snippetsBtn, snippetsPop, syncSnippetsBadgeUi, renderSnippetsPopover, closeSnippetsPop, insertSnippetIntoComposer,
      dualSendBtn, sendBtn, stopBtn, errLine, hdrTokBtn, collapseCodeBtn, hideThoughtsBtn,
      bookmarksBtn, bookmarksPop, syncBookmarkBadgeUi, renderBookmarksPopover, closeBookmarksPop,
      exactMatchCb, caseSearchBtn, chatsSearch,
      findBarEl, findBarQueryEl, findBarCntEl, findBarPrevBtn, findBarNextBtn,
      studioPop, sidePreview,
      studioWidthRange: null, studioWidthLabel: null, studioWrapCb: null, studioMmBtn: null, studioClBtn: null,
    };
    Z.uiRefs = uiRefs;
    Z.stt?.mountSttButton?.(sttBtn);

    if (!navKeyBound) {
      navKeyBound = true;
      window.addEventListener('keydown', (e) => {
        if (!uiRefs?.scroller?.isConnected || !document.getElementById('__zero_root')) return;
        if (e.key === 'Escape') {
          closeMoveMenu();
          closeBookmarksPop();
          if (Z.uiState.snippetsOpen && !document.querySelector('.zs-prompt-modal-backdrop, .zs-confirm-backdrop')) {
            closeSnippetsPop(true);
          }
          if (confirmingDeleteChatId || confirmingDeletePromptId || confirmingDeleteSnippetId || confirmingDeleteFolderKey) {
            const hadCh = confirmingDeleteChatId !== null || confirmingDeleteFolderKey?.startsWith('chat:');
            const hadPr = confirmingDeletePromptId !== null || confirmingDeleteFolderKey?.startsWith('prompt:');
            const hadSn = confirmingDeleteSnippetId !== null;
            confirmingDeleteChatId = null;
            confirmingDeletePromptId = null;
            confirmingDeleteSnippetId = null;
            confirmingDeleteFolderKey = null;
            if (hadCh) renderChatsList();
            if (hadPr) renderPromptsList();
            if (hadSn && Z.uiState.snippetsOpen) renderSnippetsPopover();
          }
        }
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        if (document.querySelector('.zs-prompt-modal-backdrop, .zs-confirm-backdrop')) return;
        const active = document.activeElement;
        if (active) {
          if (active.tagName === 'INPUT' || active.isContentEditable) return;
          if (active.closest?.('.zs-turn-editor, .zs-vc-host.is-turn-ed, .zs-turn.is-editing')) return;
          if (active === uiRefs.composerTa || active.closest?.('.zs-composer-box')) {
            const val = uiRefs.composerTa?.value || '';
            if (val.includes('\n') || (active.tagName === 'TEXTAREA' && active.selectionStart !== active.selectionEnd)) return;
          } else if (active.tagName === 'TEXTAREA') {
            return;
          }
        }
        if (!uiRefs.chatCol?.children?.length) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        stepTurnNavigation(e.key === 'ArrowDown' ? 1 : -1);
      }, true);
    }

    Z.themes?.applyThemeAndLayout?.();
    renderAll();
    Z.emit('ui:mounted');

    const revealRoot = () => {
      if (!root.classList.contains('zs-boot-pending')) return;
      requestAnimationFrame(() => root.classList.remove('zs-boot-pending'));
    };
    const dbWait = Z.db?.initDb ? Promise.race([Z.db.initDb().catch(() => {}), new Promise(r => setTimeout(r, 250))]) : Promise.resolve();
    const fontWait = document.fonts?.load
      ? Promise.race([
          Promise.allSettled([
            document.fonts.load('400 14px Inter'),
            document.fonts.load('500 14px Inter'),
            document.fonts.load('600 14px Inter'),
          ]),
          new Promise(r => setTimeout(r, 450)),
        ])
      : Promise.resolve();
    Promise.all([dbWait, fontWait]).then(revealRoot, revealRoot);
    setTimeout(revealRoot, 480);
  }

  if (typeof Z.registerSelectionProvider === 'function') {
    Z.registerSelectionProvider(({ selectedText, chatId, turnId, closePopover }) => {
      if (!turnId || !chatId) return null;
      const snap = captureSelectionBookmarkMeta();
      const bmPayload = snap || {
        chatId,
        chatTitle: Z.db?.getActiveChat?.()?.title || 'Untitled',
        msgId: turnId,
        turnRole: (Z.db?.getActiveMessages?.() || []).find(x => x?.id === turnId)?.role || 'model',
        abSide: (Z.db?.getActiveMessages?.() || []).find(x => x?.id === turnId)?.abSide || '',
        inThought: false,
        quote: String(selectedText || '').trim(),
        occurrenceIdx: 0,
      };
      return h('div', { style: 'display:flex;align-items:center;gap:6px;margin-top:4px;padding-top:4px;border-top:1px solid var(--ais-border-soft, rgba(255,255,255,0.1));' },
        h('button', {
          type: 'button',
          className: 'zs-img-pop-btn',
          style: 'flex:1 1 auto;justify-content:center;',
          title: 'Save highlighted text to Bookmarks',
          onMousedown: (e) => e.preventDefault(),
          onClick: () => {
            Z.db?.addBookmark?.(bmPayload);
            closePopover?.();
            Z.io?.showToast?.('Added to Bookmarks');
          },
        }, makeSvg(ICONS.bookmark, 13), 'Bookmark')
      );
    });
  }

  Z.on('popovers:closeOthers', (who) => {
    if (who !== 'moveMenu') closeMoveMenu();
    if (who !== 'bookmarks') uiRefs?.closeBookmarksPop?.();
    if (who !== 'snippets') uiRefs?.closeSnippetsPop?.();
  });
  Z.on('folders:changed', ({ kind } = {}) => {
    if (!kind || kind === 'chat' || kind === 'all') renderChatsList();
    if (!kind || kind === 'prompt' || kind === 'all') renderPromptsList();
  });
  Z.on('bookmarks:changed', () => {
    uiRefs?.syncBookmarkBadgeUi?.();
    if (Z.uiState.bookmarksOpen) uiRefs?.renderBookmarksPopover?.();
  });
  Z.on('snippets:changed', () => {
    uiRefs?.syncSnippetsBadgeUi?.();
    if (Z.uiState.snippetsOpen) uiRefs?.renderSnippetsPopover?.();
  });
  Z.on('db:ready', () => {
    if (uiRefs?.exactMatchCb) uiRefs.exactMatchCb.checked = Z.db?.store?.prefs?.chatSearchExact !== false;
    if (uiRefs?.caseSearchBtn) uiRefs.caseSearchBtn.classList.toggle('active', Boolean(Z.db?.store?.prefs?.chatSearchCase));
    uiRefs?.syncBookmarkBadgeUi?.();
    uiRefs?.syncSnippetsBadgeUi?.();
    Z.themes?.applyThemeAndLayout?.();
    renderAll();
  });
  Z.on('chats:indexed', () => {
    renderChatsList();
  });
  Z.on('bgs:changed', () => {
    if (Z.uiState.studioOpen && Z.uiState.studioTab === 'backgrounds') renderStudioPopover();
  });
  Z.on('media:changed', () => renderComposerAttachments());
  Z.on('sync:chats', (msgId) => {
    renderChatsList();
    if (msgId && msgId === Z.db.store.prefs.activeChatId && !Z.rpc?.isChatGenerating?.(msgId) && !Z.uiState.editingTurnId) {
      Z.db.loadChatBody(msgId, true).then(() => {
        renderChatMessages();
        renderStatus();
      }).catch(() => {});
      return;
    }
    renderStatus();
  });
  Z.on('db:remote-claim', () => renderChatsList());
  Z.on('sync:prompts', () => { renderPromptsList(); renderStatus(); });
  Z.on('ui:renderAll', () => { closeContextManagerModal(); renderAll(); });
  Z.on('chat:render', () => { renderChatMessages(); updateComposerButtons(); });
  Z.on('models:loaded', () => { renderModelSelect(); renderStatus(); });
  Z.on('rpc:status', renderStatus);
  Z.on('rpc:generating', () => { updateComposerButtons(); renderChatsList(); });

  Z.ui = {
    mountUi,
    renderAll,
    renderStatus,
    renderChatsList,
    renderPromptsList,
    renderChatMessages,
    renderModelSelect,
    renderThinkingLevelSelect,
    renderStudioPopover,
    renderComposerAttachments,
    handleComposerFiles,
    maybeHandleLargeComposerPaste,
    openImageLightbox,
    addYouTubeAttachment,
    openYouTubeAttachModal,
    openVideoTimecodeModal,
    openTextAttachmentModal,
    openStorageManagerModal,
    openDriveSplitSettingsModal,
    openOpticalPdfModal,
    openContextManagerModal,
    closeContextManagerModal,
    refreshContextManagerIfOpen,
    downloadAttachmentObj,
    useAttachmentAsChatBg,
    formatStorageBytes,
    updateComposerButtons,
    notifyUndecidedDualPair,
    syncBottomToggles,
    saveActiveDraft,
    flushActiveDraft,
    syncComposerDraftForActiveChat,
    jumpToBottom,
    syncJumpBottomBtn,
    stepTurnNavigation,
    jumpToTurnById,
    jumpToBookmark,
    toggleTurnBookmark,
    openSearchResult,
    reapplyActiveFindOnNode,
    clearActiveFind,
  };

  if (document.body) {
    mountUi();
  } else {
    document.addEventListener('DOMContentLoaded', mountUi, { once: true });
    const bodyMo = new MutationObserver(() => {
      if (document.body) {
        mountUi();
        bodyMo.disconnect();
      }
    });
    bodyMo.observe(document.documentElement || document, { childList: true, subtree: true });
  }
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 07_workspace_ui.js <<<<<<<<<<<<<<<<<<<<


