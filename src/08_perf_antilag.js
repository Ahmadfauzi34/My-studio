// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 08_perf_antilag.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 08: АНТИЛАГ ПОЛЕЙ ВВОДА (10M-100M СИМВОЛОВ) + ЛЕНИВАЯ ГИДРАЦИЯ ЧАТОВ (1000+ ХОДОВ) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('08_perf_antilag', { name: 'Input Anti-Lag (100M+) & Chat Hydration' })) return;

  const { h } = Z.dom;
  const nativeRAF = window.requestAnimationFrame.bind(window);
  const nativeCAF = window.cancelAnimationFrame.bind(window);

  const FAST_CSS_THRESHOLD = 4000;
  const VC_ENTER_LEN = 60000;
  const VC_EXIT_LEN = 24000;
  const VC_MAX_CSS_H = 2000000;
  const MAX_UNDO_STEPS = 120;
  const MAX_UNDO_TOTAL_CHARS = 260000000; // Допускает откат даже для буфера на 100M+ символов

  // Константы двунаправленной виртуализации ходов и внутреннего слайсинг-окнувания (>100K)
  const TURN_VIRT_MIN_TURNS = 36;
  const MAX_KEPT_SLOTS = 28;
  const TURN_MOUNT_OVERSCAN = 1100;
  const TURN_KEEP_OVERSCAN = 2400;
  const MD_WINDOW_MIN_CHARS = 65000;
  const MD_SLICE_CHARS = 4800;
  const CODE_WINDOW_MIN_CHARS = 24000;
  const CODE_SLICE_CHARS = 3200;
  const LONG_PARA_SPLIT_CHARS = 12000;

  const taValueDesc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  const taSelStartDesc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'selectionStart');
  const taSelEndDesc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'selectionEnd');
  const origSetSelRange = HTMLTextAreaElement.prototype.setSelectionRange;
  const origSelect = HTMLTextAreaElement.prototype.select;
  const origFocus = HTMLTextAreaElement.prototype.focus;

  const perfState = {
    attached: new WeakMap(),
    composerCtrl: null,
    hlObserver: null,
    hlTargets: new WeakMap(),
    hydObserver: null,
    hydQueue: [],
    hydRafId: 0,
    hydToken: 0,
    virtScroller: null,
    virtChatCol: null,
    virtScrollHandler: null,
    virtScrollRaf: 0,
    virtResizeObserver: null,
    virtBidirectional: false,
    measuredTurnHeights: new Map(), // `${chatId}:${msgId}` -> height px
    sliceRo: null,
    activeMdCtrls: new Set(),
    activeCodeCtrls: new Set(),
    charWidthCache: new Map(),
    fastScrollUntil: 0,
    lastScrollTop: 0,
  };

  function isFastScrolling() {
    return Boolean(Z.minimap?.state?.dragging || performance.now() < perfState.fastScrollUntil);
  }

  function measureCharWidth(el) {
    try {
      const cs = getComputedStyle(el);
      const key = `${cs.fontSize}|${cs.fontFamily}`;
      const hit = perfState.charWidthCache.get(key);
      if (hit > 0) return hit;
      if (document.body) {
        const sp = document.createElement('span');
        sp.style.cssText = 'position:fixed;left:-99999px;top:-99999px;visibility:hidden;pointer-events:none;white-space:pre;';
        sp.style.font = cs.font || `${cs.fontSize} ${cs.fontFamily}`;
        sp.textContent = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 _-./:;,';
        document.body.appendChild(sp);
        const w = sp.getBoundingClientRect().width;
        sp.remove();
        if (w > 120) {
          const avg = w / 70;
          perfState.charWidthCache.set(key, avg);
          return avg;
        }
      }
    } catch (_) {}
    return 7.6;
  }

  function applyFastTextareaStyle(ta, len, minH, maxH, fillContainer = false) {
    if (!ta || ta.dataset?.zsVcActive === '1') return;
    if (fillContainer) {
      if (ta.classList.contains('zs-fast-huge-ta') !== (len > FAST_CSS_THRESHOLD)) {
        ta.classList.toggle('zs-fast-huge-ta', len > FAST_CSS_THRESHOLD);
        ta.spellcheck = len <= FAST_CSS_THRESHOLD;
      }
      if (ta.style.height !== '100%') ta.style.height = '100%';
      if (ta.style.overflowY !== 'auto') ta.style.overflowY = 'auto';
      return;
    }
    if (ta.rows !== 1) ta.rows = 1;
    const oneLineH = Z.dom.getOneLineHeight(ta, minH || 18);
    const huge = len > FAST_CSS_THRESHOLD;
    if (ta.classList.contains('zs-fast-huge-ta') !== huge) {
      ta.classList.toggle('zs-fast-huge-ta', huge);
      ta.spellcheck = !huge;
    }
    if (huge) {
      const nextH = `${maxH}px`;
      if (ta.style.height !== nextH) ta.style.height = nextH;
      if (ta.style.overflowY !== 'auto') ta.style.overflowY = 'auto';
    } else if (len === 0) {
      const minStr = `${oneLineH}px`;
      if (ta.style.height !== minStr) ta.style.height = minStr;
      if (ta.style.overflowY !== 'hidden') ta.style.overflowY = 'hidden';
    } else {
      Z.dom.autoResize(ta, minH, maxH);
    }
  }

  function attachTextarea(ta, opts = {}) {
    if (!ta || ta.tagName !== 'TEXTAREA') return null;
    if (perfState.attached.has(ta)) return perfState.attached.get(ta);

    const minH = Number(opts.minHeight) || 24;
    const maxH = Number(opts.maxHeight) || 210;
    const getMaxH = typeof opts.getMaxHeight === 'function' ? opts.getMaxHeight : () => maxH;
    const onValueChange = typeof opts.onValueChange === 'function' ? opts.onValueChange : null;
    const onKeyAction = typeof opts.onKeyAction === 'function' ? opts.onKeyAction : null;
    const onLargePasteText = typeof opts.onLargePasteText === 'function' ? opts.onLargePasteText : null;
    const isTurnEditor = Boolean(opts.isTurnEditor);
    const fillContainer = Boolean(opts.fillContainer);
    const gutterEl = opts.gutterEl || null;
    const gutterInner = gutterEl
      ? (gutterEl.querySelector('.zs-ed-gutter-inner') || (() => { const d = h('div', { className: 'zs-ed-gutter-inner' }); gutterEl.appendChild(d); return d; })())
      : null;

    const syncGutterWidth = (totalLines) => {
      if (!gutterEl) return;
      const w = totalLines >= 100000 ? 74 : (totalLines >= 10000 ? 64 : (totalLines >= 1000 ? 54 : 46));
      const str = `${w}px`;
      if (gutterEl.style.width !== str) {
        gutterEl.style.width = str;
        gutterEl.style.minWidth = str;
      }
    };

    const makeGutterRow = (num, rowH, isActive) => {
      const r = document.createElement('div');
      r.className = 'zs-ed-gnum' + (isActive ? ' active' : '');
      r.style.height = `${rowH}px`;
      r.style.lineHeight = `${rowH}px`;
      if (num > 0) r.textContent = String(num);
      return r;
    };

    let plainMirror = null;
    let plainTimer = 0;
    let lastPlainSig = '';
    let plainData = null;

    const getPlainMirror = (cs, contentW) => {
      if (!plainMirror) {
        plainMirror = document.createElement('div');
        plainMirror.style.cssText = 'position:fixed;left:-99999px;top:-99999px;visibility:hidden;pointer-events:none;white-space:pre-wrap;overflow-wrap:break-word;word-break:break-word;box-sizing:border-box;';
      }
      plainMirror.style.font = cs.font || `${cs.fontSize} ${cs.fontFamily}`;
      plainMirror.style.lineHeight = cs.lineHeight || '21px';
      plainMirror.style.letterSpacing = cs.letterSpacing || 'normal';
      plainMirror.style.tabSize = cs.tabSize || '8';
      plainMirror.style.width = `${Math.max(80, contentW)}px`;
      if (!plainMirror.isConnected && document.body) document.body.appendChild(plainMirror);
      return plainMirror;
    };

    const computePlainActiveLine = (val, pos) => {
      let ln = 0, p = 0;
      while (p < pos) {
        const nl = val.indexOf('\n', p);
        if (nl === -1 || nl >= pos) break;
        ln++;
        p = nl + 1;
      }
      return ln;
    };

    const rebuildPlainGutterData = (force = false) => {
      if (!gutterInner || vc.active) return;
      const val = taValueDesc.get.call(ta) || '';
      const cs = getComputedStyle(ta);
      const padL = parseFloat(cs.paddingLeft) || 0;
      const padR = parseFloat(cs.paddingRight) || 0;
      const contentW = Math.max(80, (ta.clientWidth || 620) - padL - padR);
      const sig = `${val.length}|${Math.round(contentW)}|${val.slice(0, 48)}|${val.slice(-48)}`;
      if (!force && plainData && sig === lastPlainSig) return;
      lastPlainSig = sig;
      const lines = val.split('\n');
      const count = lines.length;
      const lineH = Math.max(16, Math.round(parseFloat(cs.lineHeight) || ((parseFloat(cs.fontSize) || 13.5) * 1.55)));
      const rowH = new Uint32Array(count);
      const pref = new Float64Array(count + 1);
      if (count <= 1800 && ta.isConnected && ta.clientWidth > 40) {
        const mir = getPlainMirror(cs, contentW);
        const frag = document.createDocumentFragment();
        for (let i = 0; i < count; i++) {
          const d = document.createElement('div');
          d.textContent = lines[i] || ' ';
          frag.appendChild(d);
        }
        mir.replaceChildren(frag);
        const ch = mir.children;
        let acc = 0;
        for (let i = 0; i < count; i++) {
          const hPx = Math.max(lineH, ch[i]?.offsetHeight || lineH);
          rowH[i] = hPx;
          pref[i] = acc;
          acc += hPx;
        }
        pref[count] = acc;
        mir.textContent = '';
      } else {
        const cw = measureCharWidth(ta);
        const cols = Math.max(16, Math.floor(contentW / cw));
        let acc = 0;
        for (let i = 0; i < count; i++) {
          const r = lines[i].length ? Math.max(1, Math.ceil(lines[i].length / cols)) : 1;
          const hPx = r * lineH;
          rowH[i] = hPx;
          pref[i] = acc;
          acc += hPx;
        }
        pref[count] = acc;
      }
      plainData = { count, rowH, pref, lineH, padTop: parseFloat(cs.paddingTop) || 12 };
      syncGutterWidth(count);
    };

    const renderPlainGutter = (rebuild = false) => {
      if (!gutterInner || vc.active) return;
      if (rebuild || !plainData) rebuildPlainGutterData(rebuild);
      if (!plainData) return;
      const { count, rowH, pref, lineH, padTop } = plainData;
      const top = ta.scrollTop || 0;
      const viewH = ta.clientHeight || 360;
      const val = taValueDesc.get.call(ta) || '';
      const pos = taSelStartDesc.get.call(ta) ?? 0;
      const activeIdx = computePlainActiveLine(val, pos);

      let lo = 0, hi = Math.max(0, count - 1);
      const targetY = Math.max(0, top - 40);
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pref[mid + 1] <= targetY) lo = mid + 1;
        else hi = mid;
      }
      const first = Math.max(0, lo);
      const yFirst = pref[first] || 0;
      gutterInner.style.paddingTop = `${Math.round(padTop)}px`;
      gutterInner.style.transform = `translate3d(0, ${Math.round(yFirst - top)}px, 0)`;

      const frag = document.createDocumentFragment();
      const limitY = top + viewH + 80;
      for (let i = first; i < count; i++) {
        const y = pref[i];
        if (y > limitY && frag.childNodes.length >= 4) break;
        const hPx = rowH[i] || lineH;
        const r = document.createElement('div');
        r.className = 'zs-ed-gnum' + (i === activeIdx ? ' active' : '');
        r.style.height = `${hPx}px`;
        r.style.lineHeight = `${lineH}px`;
        r.textContent = String(i + 1);
        frag.appendChild(r);
      }
      gutterInner.replaceChildren(frag);
    };

    const schedulePlainGutter = (rebuild = false) => {
      if (!gutterInner || vc.active) return;
      if (!rebuild) {
        renderPlainGutter(false);
        return;
      }
      if (plainTimer) clearTimeout(plainTimer);
      plainTimer = setTimeout(() => {
        plainTimer = 0;
        renderPlainGutter(true);
      }, 45);
    };

    const vc = {
      active: false,
      value: '',
      selStart: 0,
      selEnd: 0,
      dragAnchor: -1,
      hostEl: null,
      scrollEl: null,
      spacerEl: null,
      layerEl: null,
      linesEl: null,
      kbdEl: null,
      starts: null,
      ends: null,
      prefixY: null,
      count: 0,
      chunkLineNums: null,
      logicalLineCount: 1,
      rawTotalH: 0,
      vScale: 1,
      lastW: 0,
      lastCols: 80,
      lastLineH: 21,
      dirtyLayout: false,
      renderRaf: 0,
      pendingScroll: false,
      undoStack: [{ v: '', s: 0, e: 0 }],
      redoStack: [],
      suppressHistory: false,
      lastNativeSnap: { v: '', s: 0, e: 0 },
      lastBurstTs: 0,
      notifyTimer: 0,
    };

    const getRawVal = () => (vc.active ? vc.value : (taValueDesc.get.call(ta) || ''));
    const getRawSelS = () => (vc.active ? vc.selStart : taSelStartDesc.get.call(ta));
    const getRawSelE = () => (vc.active ? vc.selEnd : taSelEndDesc.get.call(ta));

    function performUndo() {
      if (vc.undoStack.length <= 1) return false;
      const cur = vc.undoStack.pop();
      if (cur) vc.redoStack.push(cur);
      const prev = vc.undoStack[vc.undoStack.length - 1];
      if (!prev) return false;
      vc.suppressHistory = true;
      try {
        setState(prev.v, prev.s, prev.e, { scrollToCaret: true, rebuild: true });
        vc.lastNativeSnap = { v: prev.v, s: prev.s, e: prev.e };
        notifyChange(prev.v);
      } finally {
        vc.suppressHistory = false;
      }
      return true;
    }

    function performRedo() {
      if (!vc.redoStack.length) return false;
      const nx = vc.redoStack.pop();
      if (!nx) return false;
      vc.suppressHistory = true;
      try {
        pushUndo(nx.v, nx.s, nx.e, false);
        setState(nx.v, nx.s, nx.e, { scrollToCaret: true, rebuild: true });
        vc.lastNativeSnap = { v: nx.v, s: nx.s, e: nx.e };
        notifyChange(nx.v);
      } finally {
        vc.suppressHistory = false;
      }
      return true;
    }

    function enforceUndoBudget() {
      let total = 0;
      for (let i = 0; i < vc.undoStack.length; i++) total += vc.undoStack[i].v.length;
      for (let i = 0; i < vc.redoStack.length; i++) total += vc.redoStack[i].v.length;
      while (total > MAX_UNDO_TOTAL_CHARS && vc.undoStack.length > 2) {
        total -= vc.undoStack.shift().v.length;
      }
      while (total > MAX_UNDO_TOTAL_CHARS && vc.redoStack.length > 0) {
        total -= vc.redoStack.pop().v.length;
      }
    }

    function pushUndo(v, s, e, coalesce = false) {
      const prev = vc.undoStack[vc.undoStack.length - 1];
      if (prev && prev.v.length === v.length && prev.v === v) {
        prev.s = s;
        prev.e = e;
        return;
      }
      const now = Date.now();
      if (coalesce && vc.undoStack.length > 1 && (now - vc.lastBurstTs) < 550) {
        vc.undoStack[vc.undoStack.length - 1] = { v, s, e };
        vc.lastBurstTs = now;
        enforceUndoBudget();
        return;
      }
      vc.lastBurstTs = now;
      vc.undoStack.push({ v, s, e });
      if (vc.undoStack.length > MAX_UNDO_STEPS) vc.undoStack.shift();
      enforceUndoBudget();
    }

    function notifyChange(val, immediate = false) {
      if (!onValueChange) return;
      if (vc.notifyTimer) {
        clearTimeout(vc.notifyTimer);
        vc.notifyTimer = 0;
      }
      if (immediate || val.length < FAST_CSS_THRESHOLD) {
        onValueChange(val);
      } else {
        vc.notifyTimer = setTimeout(() => {
          vc.notifyTimer = 0;
          onValueChange(getRawVal());
        }, 120);
      }
    }

    function findChunkAtY(rawY) {
      const pref = vc.prefixY;
      const n = vc.count;
      if (!pref || !n) return 0;
      let lo = 0, hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pref[mid + 1] <= rawY) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    function findChunkAtChar(charIdx) {
      const ends = vc.ends;
      const n = vc.count;
      if (!ends || !n) return 0;
      let lo = 0, hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (ends[mid] < charIdx) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    function rebuildLayout() {
      const val = vc.value;
      const len = val.length;
      const w = vc.scrollEl?.clientWidth || vc.lastW || ta.clientWidth || 720;
      vc.lastW = w;
      const cs = getComputedStyle(vc.hostEl || ta);
      const fs = parseFloat(cs.fontSize) || 14;
      const csLh = parseFloat(cs.lineHeight);
      const lineH = Math.max(16, Number.isFinite(csLh) && csLh > 0 ? Math.round(csLh) : Math.ceil(fs * 1.5));
      vc.lastLineH = lineH;
      const charW = measureCharWidth(vc.hostEl || ta);
      const cols = Math.max(24, Math.floor(Math.max(160, w - 22) / charW));
      vc.lastCols = cols;
      const maxChunkChars = Math.max(512, cols * 6);

      // Преаллокация под оценку числа строк исключает лишние реаллокации на 10M-100M текстах
      const estCap = Math.max(256, Math.min(4194304, Math.ceil(len / 44) + 64));
      let starts = new Int32Array(estCap);
      let ends = new Int32Array(estCap);
      let chunkLines = gutterInner ? new Int32Array(estCap) : null;
      let count = 0;
      let logicalLine = 0;

      let pos = 0;
      while (pos <= len) {
        logicalLine++;
        const nl = val.indexOf('\n', pos);
        const lineEnd = nl === -1 ? len : nl;
        if (lineEnd - pos <= maxChunkChars) {
          if (count >= starts.length) {
            const nc = starts.length * 2;
            const ns = new Int32Array(nc); ns.set(starts); starts = ns;
            const ne = new Int32Array(nc); ne.set(ends); ends = ne;
            if (chunkLines) { const nlA = new Int32Array(nc); nlA.set(chunkLines); chunkLines = nlA; }
          }
          starts[count] = pos;
          ends[count] = lineEnd;
          if (chunkLines) chunkLines[count] = logicalLine;
          count++;
        } else {
          let p = pos;
          let firstChunkOfLine = true;
          while (p < lineEnd) {
            const next = Math.min(lineEnd, p + maxChunkChars);
            if (count >= starts.length) {
              const nc = starts.length * 2;
              const ns = new Int32Array(nc); ns.set(starts); starts = ns;
              const ne = new Int32Array(nc); ne.set(ends); ends = ne;
              if (chunkLines) { const nlA = new Int32Array(nc); nlA.set(chunkLines); chunkLines = nlA; }
            }
            starts[count] = p;
            ends[count] = next;
            if (chunkLines) {
              chunkLines[count] = firstChunkOfLine ? logicalLine : 0;
              firstChunkOfLine = false;
            }
            count++;
            p = next;
          }
        }
        if (nl === -1) break;
        pos = nl + 1;
      }

      const pref = new Float64Array(count + 1);
      let accY = 0;
      for (let i = 0; i < count; i++) {
        const cLen = ends[i] - starts[i];
        const rows = cLen === 0 ? 1 : Math.ceil(cLen / cols);
        pref[i] = accY;
        accY += rows * lineH;
      }
      pref[count] = accY;

      vc.starts = starts;
      vc.ends = ends;
      vc.chunkLineNums = chunkLines;
      vc.logicalLineCount = logicalLine || 1;
      vc.prefixY = pref;
      vc.count = count;
      vc.rawTotalH = accY;
      vc.vScale = accY > VC_MAX_CSS_H ? (VC_MAX_CSS_H / accY) : 1;
      vc.dirtyLayout = false;
      if (gutterInner) syncGutterWidth(vc.logicalLineCount);

      if (vc.hostEl) {
        const curMaxH = getMaxH();
        vc.hostEl.style.setProperty('--ais-vc-lh', `${lineH}px`);
        if (!fillContainer) {
          vc.hostEl.style.height = `${Math.max(Math.min(curMaxH, 120), Math.min(curMaxH, accY + 6))}px`;
        }
      }
      if (vc.spacerEl) {
        vc.spacerEl.style.height = `${Math.max(36, Math.ceil(accY * vc.vScale))}px`;
      }
    }

    // Инкрементальная коррекция чанков при односимвольном наборе внутри 100M текста — O(N int32) ~1 мс без скана строки
    function patchChunkIncremental(charPos, delta) {
      if (vc.dirtyLayout || !vc.starts || !vc.count) return false;
      const ci = findChunkAtChar(charPos);
      if (ci < 0 || ci >= vc.count) return false;
      const oldLen = vc.ends[ci] - vc.starts[ci];
      const newLen = oldLen + delta;
      const maxChunkChars = Math.max(512, vc.lastCols * 6);
      if (newLen < 0 || newLen > maxChunkChars) return false;

      const oldRows = oldLen === 0 ? 1 : Math.ceil(oldLen / vc.lastCols);
      const newRows = newLen === 0 ? 1 : Math.ceil(newLen / vc.lastCols);
      const rowDeltaY = (newRows - oldRows) * vc.lastLineH;

      vc.ends[ci] += delta;
      for (let i = ci + 1; i < vc.count; i++) {
        vc.starts[i] += delta;
        vc.ends[i] += delta;
      }
      if (rowDeltaY !== 0) {
        for (let i = ci + 1; i <= vc.count; i++) {
          vc.prefixY[i] += rowDeltaY;
        }
        vc.rawTotalH = vc.prefixY[vc.count];
        vc.vScale = vc.rawTotalH > VC_MAX_CSS_H ? (VC_MAX_CSS_H / vc.rawTotalH) : 1;
        if (vc.spacerEl) {
          vc.spacerEl.style.height = `${Math.max(36, Math.ceil(vc.rawTotalH * vc.vScale))}px`;
        }
      }
      return true;
    }

    function renderVisible() {
      if (!vc.active || !vc.scrollEl) return;
      if (vc.dirtyLayout || !vc.prefixY) rebuildLayout();
      const linesEl = vc.linesEl;
      if (!linesEl || !vc.prefixY) return;

      const viewH = vc.scrollEl.clientHeight || getMaxH() || 210;
      const maxCssScroll = Math.max(0, (vc.scrollEl.scrollHeight || 0) - viewH);
      const maxRawScroll = Math.max(0, vc.rawTotalH - viewH);
      const rawY = (maxRawScroll > 0 && maxCssScroll > 0)
        ? Math.min(maxRawScroll, Math.max(0, (vc.scrollEl.scrollTop / maxCssScroll) * maxRawScroll))
        : 0;

      const first = Math.max(0, findChunkAtY(Math.max(0, rawY - 40)));
      const firstTopY = vc.prefixY[first] || 0;
      linesEl.style.transform = `translate3d(0, ${Math.round(firstTopY - rawY)}px, 0)`;

      const limitY = rawY + viewH + 80;
      const frag = document.createDocumentFragment();
      const gFrag = gutterInner ? document.createDocumentFragment() : null;
      const sS = vc.selStart;
      const sE = vc.selEnd;
      const hasRange = sE > sS;
      const hasFocus = document.activeElement === vc.kbdEl || vc.hostEl?.contains(document.activeElement);

      for (let i = first; i < vc.count; i++) {
        if (vc.prefixY[i] > limitY && frag.childNodes.length >= 6) break;
        if (frag.childNodes.length >= 52) break;
        const cs = vc.starts[i];
        const ce = vc.ends[i];
        const row = document.createElement('div');
        row.className = 'zs-vc-line';
        row.dataset.cstart = String(cs);
        row.dataset.cend = String(ce);
        const seg = vc.value.slice(cs, ce);

        if (hasRange && sE > cs && sS < ce) {
          const rs = Math.max(0, sS - cs);
          const re = Math.min(seg.length, sE - cs);
          if (rs > 0) row.appendChild(document.createTextNode(seg.slice(0, rs)));
          const selSpan = document.createElement('span');
          selSpan.className = 'zs-vc-sel';
          selSpan.textContent = seg.slice(rs, re) || ' ';
          row.appendChild(selSpan);
          if (re < seg.length) row.appendChild(document.createTextNode(seg.slice(re)));
        } else if (!hasRange && hasFocus && sS >= cs && sS <= ce) {
          const lp = sS - cs;
          if (lp > 0) row.appendChild(document.createTextNode(seg.slice(0, lp)));
          const caret = document.createElement('span');
          caret.className = 'zs-vc-caret';
          row.appendChild(caret);
          if (lp < seg.length) row.appendChild(document.createTextNode(seg.slice(lp)));
        } else {
          row.textContent = seg || '\u200B';
        }
        frag.appendChild(row);
        if (gFrag) {
          const cLen = ce - cs;
          const rows = cLen === 0 ? 1 : Math.ceil(cLen / vc.lastCols);
          const rowH = rows * vc.lastLineH;
          const num = vc.chunkLineNums ? vc.chunkLineNums[i] : (i + 1);
          const isCur = sS >= cs && sS <= ce;
          const gr = document.createElement('div');
          gr.className = 'zs-ed-gnum' + (isCur ? ' active' : '');
          gr.style.height = `${rowH}px`;
          gr.style.lineHeight = `${vc.lastLineH}px`;
          if (num > 0) gr.textContent = String(num);
          gFrag.appendChild(gr);
        }
      }
      linesEl.replaceChildren(frag);
      if (gutterInner && gFrag) {
        const hPadTop = parseFloat(getComputedStyle(vc.hostEl).paddingTop) || 12;
        gutterInner.style.paddingTop = `${Math.round(hPadTop)}px`;
        gutterInner.style.transform = `translate3d(0, ${Math.round(firstTopY - rawY)}px, 0)`;
        gutterInner.replaceChildren(gFrag);
      }
    }

    function scrollToCaret() {
      if (!vc.active || !vc.scrollEl) return;
      if (vc.dirtyLayout || !vc.prefixY) rebuildLayout();
      const viewH = vc.scrollEl.clientHeight || getMaxH() || 210;
      const maxCssScroll = Math.max(0, (vc.scrollEl.scrollHeight || 0) - viewH);
      const maxRawScroll = Math.max(0, vc.rawTotalH - viewH);
      if (vc.selEnd >= vc.value.length - 8) {
        vc.scrollEl.scrollTop = vc.scrollEl.scrollHeight;
        renderVisible();
        return;
      }
      const cIdx = findChunkAtChar(vc.selEnd);
      const yTop = vc.prefixY[cIdx] || 0;
      const yBot = vc.prefixY[cIdx + 1] || (yTop + vc.lastLineH);
      const curRawY = (maxRawScroll > 0 && maxCssScroll > 0) ? (vc.scrollEl.scrollTop / maxCssScroll) * maxRawScroll : 0;
      let nextRawY = curRawY;
      if (yTop < curRawY + 4) nextRawY = Math.max(0, yTop - 16);
      else if (yBot > curRawY + viewH - 4) nextRawY = Math.min(maxRawScroll, yBot - viewH + 24);
      if (Math.abs(nextRawY - curRawY) > 1 && maxRawScroll > 0) {
        vc.scrollEl.scrollTop = Math.round((nextRawY / maxRawScroll) * maxCssScroll);
      }
      renderVisible();
    }

    function schedulePaint(doScroll = false) {
      if (doScroll) vc.pendingScroll = true;
      if (vc.renderRaf) return;
      vc.renderRaf = nativeRAF(() => {
        vc.renderRaf = 0;
        if (!vc.active) return;
        if (vc.dirtyLayout) rebuildLayout();
        if (vc.pendingScroll) {
          vc.pendingScroll = false;
          scrollToCaret();
        } else {
          renderVisible();
        }
      });
    }

    function ensureVcEls() {
      if (vc.hostEl && vc.hostEl.parentElement === ta.parentElement) return vc;
      if (!ta.parentElement) return null;
      if (!vc.hostEl) {
        const host = h('div', {
          className: 'zs-vc-host' + (isTurnEditor ? ' is-turn-ed' : ''),
        });
        const spacer = h('div', { className: 'zs-vc-spacer' });
        const linesEl = h('div', { className: 'zs-vc-lines' });
        const layer = h('div', { className: 'zs-vc-layer' }, linesEl);
        const scroll = h('div', { className: 'zs-vc-scroll', tabIndex: -1 }, layer, spacer);
        const kbd = h('textarea', {
          className: 'zs-vc-kbd',
          spellcheck: false,
          'aria-label': 'Virtual input focus bridge',
        });

        scroll.addEventListener('scroll', () => {
          if (vc.active) renderVisible();
        }, { passive: true });

        const offsetFromPoint = (clientX, clientY) => {
          const rows = linesEl.children;
          if (!rows.length) return vc.value.length;
          let chosen = rows[rows.length - 1];
          for (let i = 0; i < rows.length; i++) {
            const r = rows[i].getBoundingClientRect();
            if (clientY >= r.top && clientY <= r.bottom) { chosen = rows[i]; break; }
            if (clientY < r.top) { chosen = rows[i]; break; }
          }
          const cs = Number(chosen.dataset.cstart || 0);
          const ce = Number(chosen.dataset.cend || cs);
          let range = null;
          try {
            if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(clientX, clientY);
            else if (document.caretPositionFromPoint) {
              const p = document.caretPositionFromPoint(clientX, clientY);
              if (p) range = { startContainer: p.offsetNode, startOffset: p.offset };
            }
          } catch (_) {}
          if (range && chosen.contains(range.startContainer)) {
            let acc = cs;
            const walk = document.createTreeWalker(chosen, NodeFilter.SHOW_TEXT);
            let nd;
            while ((nd = walk.nextNode())) {
              if (nd === range.startContainer) {
                return Math.max(cs, Math.min(ce, acc + range.startOffset));
              }
              acc += nd.textContent?.length || 0;
            }
          }
          const rect = chosen.getBoundingClientRect();
          return clientX <= rect.left + 8 ? cs : ce;
        };

        scroll.addEventListener('mousedown', (e) => {
          if (e.button !== 0 || !vc.active) return;
          e.preventDefault();
          const off = offsetFromPoint(e.clientX, e.clientY);
          vc.dragAnchor = off;
          vc.selStart = off;
          vc.selEnd = off;
          renderVisible();
          try { origFocus.call(kbd, { preventScroll: true }); } catch (_) {}

          const onMove = (me) => {
            if (vc.dragAnchor < 0 || !vc.active) return;
            const cur = offsetFromPoint(me.clientX, me.clientY);
            vc.selStart = Math.min(vc.dragAnchor, cur);
            vc.selEnd = Math.max(vc.dragAnchor, cur);
            renderVisible();
          };
          const onUp = () => {
            vc.dragAnchor = -1;
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });

        scroll.addEventListener('dblclick', (e) => {
          if (!vc.active) return;
          e.preventDefault();
          const off = offsetFromPoint(e.clientX, e.clientY);
          const v = vc.value;
          const isWord = (ch) => /[a-zA-Zа-яА-ЯёЁ0-9_]/.test(ch);
          let s = off, en = off;
          while (s > 0 && isWord(v[s - 1])) s--;
          while (en < v.length && isWord(v[en])) en++;
          vc.selStart = s;
          vc.selEnd = en;
          renderVisible();
        });

        if (typeof ResizeObserver === 'function') {
          new ResizeObserver(() => {
            if (!vc.active || !scroll.isConnected) return;
            const w = scroll.clientWidth || 0;
            if (w > 40 && Math.abs(w - vc.lastW) > 6) {
              vc.dirtyLayout = true;
              schedulePaint(false);
            }
          }).observe(scroll);
        }

        // Перехват событий буфера обмена и клавиатуры на мостике kbd
        kbd.addEventListener('paste', (e) => {
          if (!vc.active) return;
          const clip = e.clipboardData?.getData('text/plain');
          if (typeof clip !== 'string') return;
          e.preventDefault();
          e.stopImmediatePropagation();
          if (onLargePasteText && onLargePasteText(clip)) return;
          applyPasteText(clip);
        }, true);

        kbd.addEventListener('copy', (e) => {
          if (!vc.active || !e.clipboardData) return;
          if (vc.selEnd > vc.selStart) {
            e.preventDefault();
            e.stopImmediatePropagation();
            e.clipboardData.setData('text/plain', vc.value.slice(vc.selStart, vc.selEnd));
          }
        }, true);

        kbd.addEventListener('cut', (e) => {
          if (!vc.active || !e.clipboardData) return;
          if (vc.selEnd > vc.selStart) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const s = vc.selStart, en = vc.selEnd;
            e.clipboardData.setData('text/plain', vc.value.slice(s, en));
            pushUndo(vc.value, s, en, false);
            vc.redoStack.length = 0;
            const nextVal = vc.value.slice(0, s) + vc.value.slice(en);
            setState(nextVal, s, s, { scrollToCaret: true, rebuild: true });
            pushUndo(nextVal, s, s, false);
            notifyChange(nextVal);
          }
        }, true);

        kbd.addEventListener('beforeinput', (e) => {
          if (!vc.active) return;
          if (e.inputType === 'insertText' || e.inputType === 'insertCompositionText') {
            const ins = e.data || '';
            if (ins) {
              e.preventDefault();
              applyInsertText(ins);
            }
          } else if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') {
            e.preventDefault();
            applyInsertText('\n');
          }
        }, true);

        kbd.addEventListener('input', () => {
          if (!vc.active) return;
          const extra = taValueDesc.get.call(kbd);
          if (extra) {
            taValueDesc.set.call(kbd, '');
            applyInsertText(extra);
          }
        });

        kbd.addEventListener('focus', () => { if (vc.active) schedulePaint(false); });
        kbd.addEventListener('blur', () => { if (vc.active) schedulePaint(false); });

        kbd.addEventListener('keydown', (e) => {
          if (!vc.active) return;

          if (onKeyAction) {
            const handled = onKeyAction(e, vc.value);
            if (handled) return;
          }

          const k = (e.key || '').toLowerCase();
          if ((e.ctrlKey || e.metaKey) && !e.altKey) {
            if (k === 'a' || k === 'ф') {
              e.preventDefault();
              e.stopImmediatePropagation();
              vc.selStart = 0;
              vc.selEnd = vc.value.length;
              renderVisible();
              return;
            }
            if ((k === 'z' || k === 'я') && !e.shiftKey) {
              if (performUndo()) {
                e.preventDefault();
                e.stopImmediatePropagation();
              }
              return;
            }
            if (((k === 'y' || k === 'н') && !e.shiftKey) || ((k === 'z' || k === 'я') && e.shiftKey)) {
              if (performRedo()) {
                e.preventDefault();
                e.stopImmediatePropagation();
              }
              return;
            }
            if (e.key === 'Backspace' || e.key === 'Delete') {
              e.preventDefault();
              e.stopImmediatePropagation();
              applyDeleteKey(e.key === 'Backspace');
              return;
            }
          } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            if (e.key === 'Backspace' || e.key === 'Delete') {
              e.preventDefault();
              applyDeleteKey(e.key === 'Backspace');
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              applyInsertText('\n');
              return;
            }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Home' || e.key === 'End') {
              e.preventDefault();
              let nextPos = vc.selEnd;
              if (e.key === 'ArrowLeft') {
                nextPos = vc.selStart === vc.selEnd ? Math.max(0, vc.selStart - 1) : vc.selStart;
              } else if (e.key === 'ArrowRight') {
                nextPos = vc.selStart === vc.selEnd ? Math.min(vc.value.length, vc.selEnd + 1) : vc.selEnd;
              } else if (e.key === 'ArrowUp') {
                nextPos = Math.max(0, vc.selStart - Math.max(1, vc.lastCols));
              } else if (e.key === 'ArrowDown') {
                nextPos = Math.min(vc.value.length, vc.selEnd + Math.max(1, vc.lastCols));
              } else if (e.key === 'Home') {
                const nl = vc.value.lastIndexOf('\n', Math.max(0, vc.selStart - 1));
                nextPos = nl === -1 ? 0 : nl + 1;
              } else {
                const nl = vc.value.indexOf('\n', vc.selEnd);
                nextPos = nl === -1 ? vc.value.length : nl;
              }
              if (e.shiftKey) {
                if (nextPos < vc.selStart) vc.selStart = nextPos;
                else vc.selEnd = nextPos;
              } else {
                vc.selStart = nextPos;
                vc.selEnd = nextPos;
              }
              scrollToCaret();
            }
          }
        });

        host.append(scroll, kbd);
        vc.hostEl = host;
        vc.scrollEl = scroll;
        vc.spacerEl = spacer;
        vc.layerEl = layer;
        vc.linesEl = linesEl;
        vc.kbdEl = kbd;
      }

      ta.parentElement.insertBefore(vc.hostEl, ta);
      return vc;
    }

    function applyInsertText(ins) {
      const s = vc.selStart, en = vc.selEnd;
      const hadRange = en > s;
      pushUndo(vc.value, s, en, !hadRange && ins.length === 1 && ins !== '\n');
      vc.redoStack.length = 0;
      const nextVal = vc.value.slice(0, s) + ins + vc.value.slice(en);
      const caret = s + ins.length;
      const fastOk = !hadRange && !ins.includes('\n') && ins.length === 1 && patchChunkIncremental(s, 1);
      setState(nextVal, caret, caret, { scrollToCaret: true, rebuild: !fastOk });
      pushUndo(nextVal, caret, caret, !hadRange && ins.length === 1 && ins !== '\n');
      notifyChange(nextVal);
    }

    function applyDeleteKey(isBackspace) {
      const s = vc.selStart, en = vc.selEnd;
      if (en === s && ((isBackspace && s <= 0) || (!isBackspace && en >= vc.value.length))) return;
      const from = en > s ? s : (isBackspace ? s - 1 : s);
      const to = en > s ? en : (isBackspace ? s : en + 1);
      if (from === 0 && to === vc.value.length) {
        pushUndo(vc.value, s, en, false);
        vc.redoStack.length = 0;
        setState('', 0, 0, { scrollToCaret: false, rebuild: true });
        pushUndo('', 0, 0, false);
        notifyChange('', true);
        return;
      }
      const deleted = vc.value.slice(from, to);
      const delta = -(to - from);
      const fastOk = delta === -1 && !deleted.includes('\n') && patchChunkIncremental(to, -1);
      pushUndo(vc.value, s, en, false);
      vc.redoStack.length = 0;
      const nextVal = vc.value.slice(0, from) + vc.value.slice(to);
      setState(nextVal, from, from, { scrollToCaret: true, rebuild: !fastOk });
      pushUndo(nextVal, from, from, false);
      notifyChange(nextVal);
    }

    function insertTextAt(clip, overrideStart = null, overrideEnd = null) {
      const text = String(clip ?? '');
      const val = getRawVal();
      const maxLen = val.length;
      const s = overrideStart !== null && Number.isFinite(Number(overrideStart))
        ? Math.max(0, Math.min(maxLen, Number(overrideStart)))
        : getRawSelS();
      const en = overrideEnd !== null && Number.isFinite(Number(overrideEnd))
        ? Math.max(s, Math.min(maxLen, Number(overrideEnd)))
        : getRawSelE();
      pushUndo(val, s, en, false);
      vc.redoStack.length = 0;
      const nextVal = val.slice(0, s) + text + val.slice(en);
      const caret = s + text.length;
      setState(nextVal, caret, caret, { scrollToCaret: true, rebuild: true });
      pushUndo(nextVal, caret, caret, false);
      vc.lastNativeSnap = { v: nextVal, s: caret, e: caret };
      notifyChange(nextVal);
      if (vc.active && vc.kbdEl) {
        try { origFocus.call(vc.kbdEl, { preventScroll: true }); } catch (_) {}
      } else {
        try { origFocus.call(ta, { preventScroll: true }); } catch (_) {}
        try { origSetSelRange.call(ta, caret, caret); } catch (_) {}
      }
      return { value: nextVal, caret };
    }

    function applyPasteText(clip) {
      return insertTextAt(clip);
    }

    function exitVc(nextVal, s, e) {
      if (vc.renderRaf) {
        nativeCAF(vc.renderRaf);
        vc.renderRaf = 0;
      }
      const wasFocused = document.activeElement === vc.kbdEl || vc.hostEl?.contains(document.activeElement);
      vc.active = false;
      vc.value = '';
      vc.starts = null;
      vc.ends = null;
      vc.prefixY = null;
      vc.count = 0;
      ta.dataset.zsVcActive = '0';
      ta.classList.remove('zs-vc-hidden-ta');
      if (vc.hostEl) vc.hostEl.classList.remove('active');
      taValueDesc.set.call(ta, nextVal);
      applyFastTextareaStyle(ta, nextVal.length, minH, getMaxH(), fillContainer);
      if (wasFocused) {
        try { origFocus.call(ta, { preventScroll: true }); } catch (_) {}
      }
      try { origSetSelRange.call(ta, s, e); } catch (_) {}
      if (gutterInner) schedulePlainGutter(true);
    }

    function setState(nextVal, selStart, selEnd, opts = {}) {
      const val = String(nextVal ?? '');
      const s = Math.max(0, Math.min(val.length, selStart ?? val.length));
      const e = Math.max(s, Math.min(val.length, selEnd ?? s));
      const wantVc = vc.active ? val.length >= VC_EXIT_LEN : val.length >= VC_ENTER_LEN;

      if (!wantVc) {
        if (vc.active) exitVc(val, s, e);
        else {
          if (taValueDesc.get.call(ta) !== val) taValueDesc.set.call(ta, val);
          applyFastTextareaStyle(ta, val.length, minH, getMaxH(), fillContainer);
          if (document.activeElement === ta) {
            try { origSetSelRange.call(ta, s, e); } catch (_) {}
          }
          if (gutterInner) schedulePlainGutter(true);
        }
        return;
      }

      const els = ensureVcEls();
      if (!els) return;
      const wasActive = vc.active;
      const wasFocused = document.activeElement === ta || document.activeElement === els.kbdEl || els.hostEl.contains(document.activeElement);
      vc.active = true;
      vc.value = val;
      vc.selStart = s;
      vc.selEnd = e;
      if (opts.rebuild !== false) vc.dirtyLayout = true;

      ta.dataset.zsVcActive = '1';
      ta.classList.add('zs-vc-hidden-ta');
      if (taValueDesc.get.call(ta)) taValueDesc.set.call(ta, '');
      els.hostEl.classList.add('active');
      if (isTurnEditor && ta.closest?.('.zs-turn-editor-wrap')) {
        els.hostEl.style.fontSize = 'var(--ais-user-fs, 14px)';
      }

      if (opts.deferRender) {
        schedulePaint(opts.scrollToCaret !== false);
      } else {
        if (vc.dirtyLayout) rebuildLayout();
        if (opts.scrollToCaret !== false) scrollToCaret();
        else renderVisible();
      }
      if (!wasActive && wasFocused && els.kbdEl) {
        try { origFocus.call(els.kbdEl, { preventScroll: true }); } catch (_) {}
      }
    }

    // Прозрачно перехватываем свойство .value / selectionStart / select / focus на конкретном экземпляре textarea
    Object.defineProperty(ta, 'value', {
      configurable: true,
      get() { return vc.active ? vc.value : (taValueDesc.get.call(ta) || ''); },
      set(v) {
        const s = String(v ?? '');
        setState(s, s.length, s.length, { scrollToCaret: false, rebuild: true });
        if (!vc.suppressHistory) {
          if (s === '') {
            vc.undoStack = [{ v: '', s: 0, e: 0 }];
            vc.redoStack.length = 0;
          } else {
            pushUndo(s, s.length, s.length, false);
          }
          vc.lastNativeSnap = { v: s, s: s.length, e: s.length };
        }
      },
    });
    Object.defineProperty(ta, 'selectionStart', {
      configurable: true,
      get() { return vc.active ? vc.selStart : taSelStartDesc.get.call(ta); },
      set(p) {
        if (vc.active) { vc.selStart = Math.max(0, Math.min(vc.value.length, Number(p) || 0)); schedulePaint(false); }
        else taSelStartDesc.set.call(ta, p);
      },
    });
    Object.defineProperty(ta, 'selectionEnd', {
      configurable: true,
      get() { return vc.active ? vc.selEnd : taSelEndDesc.get.call(ta); },
      set(p) {
        if (vc.active) { vc.selEnd = Math.max(vc.selStart, Math.min(vc.value.length, Number(p) || 0)); schedulePaint(false); }
        else taSelEndDesc.set.call(ta, p);
      },
    });
    ta.setSelectionRange = function (s, e, dir) {
      if (vc.active) {
        vc.selStart = Math.max(0, Math.min(vc.value.length, Number(s) || 0));
        vc.selEnd = Math.max(vc.selStart, Math.min(vc.value.length, Number(e) || 0));
        renderVisible();
        return;
      }
      return origSetSelRange.call(ta, s, e, dir);
    };
    ta.select = function () {
      if (vc.active) {
        vc.selStart = 0;
        vc.selEnd = vc.value.length;
        renderVisible();
        return;
      }
      return origSelect.call(ta);
    };
    ta.focus = function (fOpts) {
      if (vc.active && vc.kbdEl) {
        try { origFocus.call(vc.kbdEl, fOpts || { preventScroll: true }); } catch (_) {}
        return;
      }
      return origFocus.call(ta, fOpts);
    };

    // Перехват огромных вставок на обычном textarea ещё до попадания в Blink layout
    ta.addEventListener('paste', (e) => {
      const clip = e.clipboardData?.getData('text/plain');
      if (typeof clip !== 'string') return;
      if (onLargePasteText && onLargePasteText(clip)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const curVal = getRawVal();
      if (vc.active || curVal.length + clip.length >= VC_ENTER_LEN) {
        e.preventDefault();
        e.stopImmediatePropagation();
        applyPasteText(clip);
        return;
      }
      if (curVal.length + clip.length > FAST_CSS_THRESHOLD) {
        applyFastTextareaStyle(ta, curVal.length + clip.length, minH, getMaxH(), fillContainer);
      }
    }, true);

    ta.addEventListener('beforeinput', () => {
      if (vc.active || vc.suppressHistory) return;
      const bVal = taValueDesc.get.call(ta) || '';
      const bS = taSelStartDesc.get.call(ta) ?? bVal.length;
      const bE = taSelEndDesc.get.call(ta) ?? bS;
      vc.lastNativeSnap = { v: bVal, s: bS, e: bE };
      pushUndo(bVal, bS, bE, false);
    });

    ta.addEventListener('input', () => {
      if (vc.active || vc.suppressHistory) return;
      const val = taValueDesc.get.call(ta) || '';
      const s = taSelStartDesc.get.call(ta) ?? val.length;
      const e = taSelEndDesc.get.call(ta) ?? s;
      // На обычном <textarea> сохраняем историю правок в единый стек, чтобы Ctrl+Z работал непрерывно даже после отката 10M+
      vc.redoStack.length = 0;
      const smallEdit = val.length < FAST_CSS_THRESHOLD && Math.abs(val.length - vc.lastNativeSnap.v.length) <= 1;
      pushUndo(val, s, e, !smallEdit && (Date.now() - vc.lastBurstTs) < 280);
      vc.lastNativeSnap = { v: val, s, e };
      if (val.length >= VC_ENTER_LEN) {
        setState(val, s, s, { scrollToCaret: true, rebuild: true });
        notifyChange(val);
        return;
      }
      applyFastTextareaStyle(ta, val.length, minH, getMaxH(), fillContainer);
      if (gutterInner) schedulePlainGutter(true);
    });

    if (gutterInner) {
      ta.addEventListener('scroll', () => { if (!vc.active) renderPlainGutter(false); }, { passive: true });
      ta.addEventListener('click', () => { if (!vc.active) renderPlainGutter(false); });
      ta.addEventListener('keyup', (e) => {
        if (!vc.active && (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page'))) {
          renderPlainGutter(false);
        }
      });
      if (typeof ResizeObserver === 'function') {
        let prevPlainW = 0;
        new ResizeObserver(() => {
          if (vc.active || !ta.isConnected) return;
          const w = ta.clientWidth || 0;
          if (w > 40 && Math.abs(w - prevPlainW) > 3) {
            prevPlainW = w;
            renderPlainGutter(true);
          }
        }).observe(ta);
      }
    }

    // Единый Ctrl+Z / Ctrl+Y даже после возврата из 10M-буфера в обычный textarea
    ta.addEventListener('keydown', (e) => {
      if (vc.active) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = (e.key || '').toLowerCase();
      if ((k === 'z' || k === 'я') && !e.shiftKey) {
        if (performUndo()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      } else if (((k === 'y' || k === 'н') && !e.shiftKey) || ((k === 'z' || k === 'я') && e.shiftKey)) {
        if (performRedo()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
    }, true);

    // Первичная инициализация если передан initialValue (минуя нативную запись 10M+ в Blink) или уже заполненный текст
    const initVal = typeof opts.initialValue === 'string' ? opts.initialValue : (taValueDesc.get.call(ta) || '');
    vc.undoStack = [{ v: initVal, s: initVal.length, e: initVal.length }];
    vc.lastNativeSnap = { v: initVal, s: initVal.length, e: initVal.length };
    if (initVal.length >= VC_ENTER_LEN) {
      setState(initVal, 0, 0, { scrollToCaret: false, rebuild: true });
    } else {
      if (taValueDesc.get.call(ta) !== initVal) taValueDesc.set.call(ta, initVal);
      applyFastTextareaStyle(ta, initVal.length, minH, getMaxH(), fillContainer);
      if (gutterInner) nativeRAF(() => { if (!vc.active && ta.isConnected) renderPlainGutter(true); });
    }

    const ctrl = {
      vc,
      setState,
      insertText: insertTextAt,
      getValue: getRawVal,
      refreshLayout: () => {
        if (vc.active) {
          vc.dirtyLayout = true;
          rebuildLayout();
          renderVisible();
        } else {
          applyFastTextareaStyle(ta, (taValueDesc.get.call(ta) || '').length, minH, getMaxH(), fillContainer);
          if (gutterInner) renderPlainGutter(true);
        }
      },
    };
    perfState.attached.set(ta, ctrl);
    if (ta.id === '__zero_composer_ta') perfState.composerCtrl = ctrl;
    return ctrl;
  }

  // === ЛЕНИВАЯ ПОДСВЕТКА КОД-БЛОКОВ ===
  function ensureHlObserver() {
    const sc = Z.uiRefs?.scroller;
    if (!sc || typeof IntersectionObserver !== 'function') return null;
    if (perfState.hlObserver && perfState.hlRoot === sc) return perfState.hlObserver;
    if (perfState.hlObserver) perfState.hlObserver.disconnect();
    perfState.hlRoot = sc;
    perfState.hlObserver = new IntersectionObserver((entries) => {
      for (const ent of entries) {
        if (!ent.isIntersecting) continue;
        const card = ent.target;
        const meta = perfState.hlTargets.get(card);
        if (!meta || card.classList.contains('collapsed') || !card._zsPendingHl) {
          if (meta && !card._zsPendingHl) {
            perfState.hlTargets.delete(card);
            perfState.hlObserver.unobserve(card);
          }
          continue;
        }
        perfState.hlTargets.delete(card);
        card._zsPendingHl = false;
        perfState.hlObserver.unobserve(card);
        if (card._zsIsCompressed && Z.md?.renderCodeCardBody) {
          Z.md.renderCodeCardBody(card, meta.rawText, true);
        } else {
          Z.md?.renderHighlightedCode?.(meta.codeEl, meta.rawText);
        }
        if (Z.uiState?.activeFind?.query) Z.ui?.reapplyActiveFindOnNode?.(card);
      }
    }, { root: sc, rootMargin: '900px 0px' });
    return perfState.hlObserver;
  }

  function observeCodeCard(card, codeEl, rawText) {
    if (!card || !codeEl) return;
    card._zsPendingHl = true;
    perfState.hlTargets.set(card, { codeEl, rawText });
    const io = ensureHlObserver();
    if (io) io.observe(card);
  }

  function unobserveCodeCard(card) {
    if (!card) return;
    card._zsPendingHl = false;
    perfState.hlTargets.delete(card);
    if (perfState.hlObserver) {
      try { perfState.hlObserver.unobserve(card); } catch (_) {}
    }
  }

  function shouldDeferCodeHighlight() {
    const msgs = Z.db?.getActiveMessages?.();
    return Array.isArray(msgs) && msgs.length > 35;
  }

  function getMeasuredTurnHeight(chatId, msgId) {
    if (!chatId || !msgId) return 0;
    return perfState.measuredTurnHeights.get(`${chatId}:${msgId}`) || 0;
  }

  function setMeasuredTurnHeight(chatId, msgId, hPx) {
    if (!chatId || !msgId || !Number.isFinite(hPx) || hPx <= 0) return;
    if (perfState.measuredTurnHeights.size > 6000) perfState.measuredTurnHeights.clear();
    perfState.measuredTurnHeights.set(`${chatId}:${msgId}`, Math.round(hPx));
  }

  function invalidateTurnHeight(chatId, msgId) {
    if (!chatId || !msgId) return;
    perfState.measuredTurnHeights.delete(`${chatId}:${msgId}`);
  }

  function invalidateAllTurnHeights() {
    perfState.measuredTurnHeights.clear();
  }

  // === ВНУТРЕННИЙ СЛАЙСИНГ И ОКОННЫЙ КОНТРОЛЛЕР (createWindowedSlicesCtrl) ===
  function ensureSliceRo() {
    if (perfState.sliceRo || typeof ResizeObserver !== 'function') return perfState.sliceRo;
    perfState.sliceRo = new ResizeObserver((entries) => {
      const scroller = perfState.virtScroller;
      const scRect = scroller?.isConnected ? scroller.getBoundingClientRect() : null;
      const touched = new Set();
      let anchorDelta = 0;
      for (let i = 0; i < entries.length; i++) {
        const el = entries[i].target;
        const ctrl = el?._zsWinCtrl;
        const idx = el?._zsSliceIdx;
        if (!ctrl || !ctrl.slices || idx === undefined || idx < 0 || idx >= ctrl.slices.length) continue;
        const sl = ctrl.slices[idx];
        const newH = Math.round(el.offsetHeight || 0);
        if (newH > 4 && Math.abs(newH - sl.h) > 1) {
          const dh = newH - sl.h;
          if (scRect && scroller.contains(el)) {
            const elRect = el.getBoundingClientRect();
            if (elRect.bottom <= scRect.top + 6) anchorDelta += dh;
          }
          sl.h = newH;
          sl.measured = true;
          touched.add(ctrl);
        }
      }
      if (touched.size) {
        const isDraggingMm = Boolean(Z.minimap?.state?.dragging);
        for (const c of touched) c.recomputeOffsets?.();
        if (!isDraggingMm && scroller && scroller.scrollTop > 0 && anchorDelta !== 0) {
          scroller.scrollTop = Math.max(0, scroller.scrollTop + anchorDelta);
        }
        scheduleSyncWindows();
        if (!isDraggingMm) Z.minimap?.scheduleUpdate?.();
        Z.turns?.schedulePinnedSubheads?.();
      }
    });
    return perfState.sliceRo;
  }

  function createWindowedSlicesCtrl(container, slices, opts = {}) {
    let totalH = 0;
    for (let i = 0; i < slices.length; i++) {
      slices[i].off = totalH;
      totalH += slices[i].h;
    }

    const topSpacer = h('div', { className: 'zs-win-spacer', style: 'height:0px;' });
    const bottomSpacer = h('div', { className: 'zs-win-spacer', style: `height:${totalH}px;` });
    container.replaceChildren(topSpacer, bottomSpacer);

    const ctrl = {
      container,
      slices,
      totalH,
      topSpacer,
      bottomSpacer,
      curStart: -1,
      curEnd: -1,
      clear() {
        if (this.curStart === -1 && this.curEnd === -1) return;
        const sro = perfState.sliceRo;
        if (sro) {
          for (let i = Math.max(0, this.curStart); i <= Math.min(this.slices.length - 1, this.curEnd); i++) {
            if (this.slices[i].el) sro.unobserve(this.slices[i].el);
          }
        }
        this.curStart = -1;
        this.curEnd = -1;
        this.topSpacer.style.height = '0px';
        this.bottomSpacer.style.height = `${this.totalH}px`;
        if (this.container.isConnected || this.container) {
          this.container.replaceChildren(this.topSpacer, this.bottomSpacer);
        }
      },
      recomputeOffsets() {
        let y = 0;
        for (let i = 0; i < this.slices.length; i++) {
          this.slices[i].off = y;
          y += this.slices[i].h;
        }
        this.totalH = y;
        if (this.curStart >= 0 && this.curEnd >= this.curStart && this.curEnd < this.slices.length) {
          this.topSpacer.style.height = `${this.slices[this.curStart].off}px`;
          const last = this.slices[this.curEnd];
          this.bottomSpacer.style.height = `${Math.max(0, y - (last.off + last.h))}px`;
        } else {
          this.topSpacer.style.height = '0px';
          this.bottomSpacer.style.height = `${y}px`;
        }
      },
      syncInsertedHeights(fromIdx, toIdx) {
        let updated = false;
        for (let i = Math.max(0, fromIdx); i <= Math.min(this.slices.length - 1, toIdx); i++) {
          const sl = this.slices[i];
          if (!sl?.el || !sl.el.isConnected) continue;
          const mh = Math.round(sl.el.offsetHeight || 0);
          if (mh > 4 && Math.abs(mh - sl.h) > 1) {
            sl.h = mh;
            updated = true;
          }
          sl.measured = true;
        }
        if (updated) this.recomputeOffsets();
      },
      syncWidth(force = false) {
        if (!this.container.isConnected) return false;
        const sro = ensureSliceRo();
        for (let i = 0; i < this.slices.length; i++) {
          const sl = this.slices[i];
          const mounted = this.curStart >= 0 && i >= this.curStart && i <= this.curEnd && sl.el?.isConnected;
          if (mounted) {
            const mh = Math.round(sl.el.offsetHeight || 0);
            if (mh > 4) { sl.h = mh; sl.measured = true; }
          } else if (force || !sl.measured) {
            sl.measured = false;
            if (typeof opts.reestimateSlice === 'function') {
              sl.h = Math.max(12, opts.reestimateSlice(sl));
            }
          }
        }
        if (force && sro && this.curStart >= 0) {
          for (let i = this.curStart; i <= this.curEnd; i++) {
            if (this.slices[i].el) sro.observe(this.slices[i].el);
          }
        }
        this.recomputeOffsets();
        return true;
      },
      update(scrollTop, viewportH, itemOffset) {
        if (!this.slices.length) return;
        const mountPad = opts.mountOverscan ?? 1200;
        const targetPad = opts.targetOverscan ?? 2200;
        const hystPad = opts.hystPad ?? 260;
        const localTop = scrollTop - itemOffset;
        const mountMin = Math.max(0, localTop - mountPad);
        const mountMax = localTop + viewportH + mountPad;

        if (mountMax < 0 || mountMin > this.totalH) {
          this.clear();
          return;
        }

        if (this.curStart >= 0 && this.curEnd >= this.curStart) {
          const curTopY = this.slices[this.curStart].off;
          const curBotY = this.slices[this.curEnd].off + this.slices[this.curEnd].h;
          const needMoreTop = this.curStart > 0 && curTopY > mountMin - hystPad;
          const needMoreBot = this.curEnd < this.slices.length - 1 && curBotY < mountMax + hystPad;
          if (!needMoreTop && !needMoreBot) return;
        }

        const targetMin = Math.max(0, localTop - targetPad);
        const targetMax = localTop + viewportH + targetPad;
        let lo = 0;
        let hi = this.slices.length - 1;
        let sIdx = 0;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const sl = this.slices[mid];
          if (sl.off + sl.h >= targetMin) { sIdx = mid; hi = mid - 1; }
          else lo = mid + 1;
        }
        let eIdx = sIdx;
        while (eIdx + 1 < this.slices.length && this.slices[eIdx + 1].off <= targetMax) eIdx++;
        if (sIdx === this.curStart && eIdx === this.curEnd) return;

        const sro = ensureSliceRo();
        const topH = this.slices[sIdx].off;
        const endY = this.slices[eIdx].off + this.slices[eIdx].h;
        const botH = Math.max(0, this.totalH - endY);
        const overlap = this.curStart >= 0 && this.curEnd >= this.curStart && !(eIdx < this.curStart || sIdx > this.curEnd);

        if (!overlap) {
          if (sro && this.curStart >= 0 && this.curEnd >= this.curStart) {
            for (let i = this.curStart; i <= this.curEnd; i++) {
              if (this.slices[i].el) sro.unobserve(this.slices[i].el);
            }
          }
          const frag = document.createDocumentFragment();
          if (topH > 0) {
            this.topSpacer.style.height = `${topH}px`;
            frag.appendChild(this.topSpacer);
          }
          for (let i = sIdx; i <= eIdx; i++) {
            const el = opts.materialize(this.slices[i], i, this);
            el._zsWinCtrl = this;
            el._zsSliceIdx = i;
            sro?.observe(el);
            frag.appendChild(el);
          }
          if (botH > 0) {
            this.bottomSpacer.style.height = `${botH}px`;
            frag.appendChild(this.bottomSpacer);
          }
          this.curStart = sIdx;
          this.curEnd = eIdx;
          this.container.replaceChildren(frag);
          this.syncInsertedHeights(sIdx, eIdx);
          return;
        }

        const oldStart = this.curStart;
        const oldEnd = this.curEnd;
        for (let i = oldStart; i < sIdx; i++) {
          const el = this.slices[i].el;
          if (el) {
            sro?.unobserve(el);
            if (el.parentNode === this.container) el.remove();
          }
        }
        for (let i = eIdx + 1; i <= oldEnd; i++) {
          const el = this.slices[i].el;
          if (el) {
            sro?.unobserve(el);
            if (el.parentNode === this.container) el.remove();
          }
        }

        if (topH > 0) {
          this.topSpacer.style.height = `${topH}px`;
          if (this.container.firstChild !== this.topSpacer) {
            this.container.insertBefore(this.topSpacer, this.container.firstChild);
          }
        } else if (this.topSpacer.parentNode === this.container) {
          this.topSpacer.remove();
        }

        if (botH > 0) {
          this.bottomSpacer.style.height = `${botH}px`;
          if (this.container.lastChild !== this.bottomSpacer) {
            this.container.appendChild(this.bottomSpacer);
          }
        } else if (this.bottomSpacer.parentNode === this.container) {
          this.bottomSpacer.remove();
        }

        if (sIdx < oldStart) {
          const headFrag = document.createDocumentFragment();
          for (let i = sIdx; i < oldStart; i++) {
            const el = opts.materialize(this.slices[i], i, this);
            el._zsWinCtrl = this;
            el._zsSliceIdx = i;
            sro?.observe(el);
            headFrag.appendChild(el);
          }
          const anchor = (topH > 0 && this.topSpacer.parentNode === this.container)
            ? this.topSpacer.nextSibling
            : this.container.firstChild;
          this.container.insertBefore(headFrag, anchor);
        }

        if (eIdx > oldEnd) {
          const tailFrag = document.createDocumentFragment();
          for (let i = oldEnd + 1; i <= eIdx; i++) {
            const el = opts.materialize(this.slices[i], i, this);
            el._zsWinCtrl = this;
            el._zsSliceIdx = i;
            sro?.observe(el);
            tailFrag.appendChild(el);
          }
          const botAnchor = (botH > 0 && this.bottomSpacer.parentNode === this.container) ? this.bottomSpacer : null;
          this.container.insertBefore(tailFrag, botAnchor);
        }

        this.curStart = sIdx;
        this.curEnd = eIdx;
        if (sIdx < oldStart) this.syncInsertedHeights(sIdx, oldStart - 1);
        if (eIdx > oldEnd) this.syncInsertedHeights(oldEnd + 1, eIdx);
      },
    };
    return ctrl;
  }

  function estimateSliceHeightPx(text, colsPerLine = 84, linePx = 20) {
    const s = String(text || '');
    if (!s) return linePx;
    let lines = 1;
    let col = 0;
    for (let i = 0; i < s.length; i++) {
      if (s.charCodeAt(i) === 10) {
        lines++;
        col = 0;
      } else if (++col >= colsPerLine) {
        lines++;
        col = 0;
      }
    }
    return Math.max(linePx, Math.round(lines * linePx));
  }

  function attachWindowedCode(card, codeEl, preEl, trimmed, isCompressed) {
    if (!card || !codeEl || !preEl || trimmed.length < CODE_WINDOW_MIN_CHARS) return null;
    const len = trimmed.length;
    const slices = [];
    let headCut = -1;
    let tailCut = -1;

    if (isCompressed && Z.tokens?.getOmittedLineBounds) {
      const bounds = Z.tokens.getOmittedLineBounds(trimmed);
      if (bounds.headKeep > 0 && bounds.tailKeep > 0 && bounds.totalLines > bounds.headKeep + bounds.tailKeep) {
        let ln = 0;
        const targetTailLn = bounds.totalLines - bounds.tailKeep;
        for (let i = 0; i < len; i++) {
          if (trimmed.charCodeAt(i) === 10) {
            ln++;
            if (ln === bounds.headKeep && headCut < 0) headCut = i + 1;
            if (ln === targetTailLn) { tailCut = i + 1; break; }
          }
        }
      }
    }

    if (headCut > 0 && tailCut > headCut) preEl.classList.add('zs-cb-zoned');
    else preEl.classList.remove('zs-cb-zoned');

    const codeFs = Number(Z.db?.store?.prefs?.codeFontSizePx) || 13;
    const lineH = Math.max(15, Math.round(codeFs * 1.5));
    const pushRange = (rStart, rEnd, zone) => {
      let pos = rStart;
      while (pos < rEnd) {
        let nextEnd = Math.min(rEnd, pos + CODE_SLICE_CHARS);
        if (nextEnd < rEnd) {
          const nl = trimmed.indexOf('\n', nextEnd);
          if (nl !== -1 && nl < rEnd && nl - pos < CODE_SLICE_CHARS + 1200) nextEnd = nl + 1;
        }
        const chunkStr = trimmed.slice(pos, nextEnd);
        slices.push({
          text: chunkStr,
          zone,
          h: estimateSliceHeightPx(chunkStr, 92, lineH),
          off: 0,
          measured: false,
          el: null,
        });
        pos = nextEnd;
      }
    };

    if (headCut > 0 && tailCut > headCut) {
      const headStr = trimmed.slice(0, headCut);
      slices.push({ text: headStr, zone: 'keep', h: estimateSliceHeightPx(headStr, 92, lineH), off: 0, measured: false, el: null });
      pushRange(headCut, tailCut, 'omit');
      const tailStr = trimmed.slice(tailCut);
      slices.push({ text: tailStr, zone: 'keep', h: estimateSliceHeightPx(tailStr, 92, lineH), off: 0, measured: false, el: null });
    } else {
      pushRange(0, len, '');
    }

    const innerCtrl = createWindowedSlicesCtrl(codeEl, slices, {
      mountOverscan: 1100,
      targetOverscan: 2100,
      hystPad: 240,
      reestimateSlice: (sl) => estimateSliceHeightPx(sl.text || '', 92, lineH),
      materialize(sl) {
        if (!sl.el) {
          const cls = 'zs-code-slice' + (sl.zone === 'keep' ? ' zs-cb-zone-keep' : (sl.zone === 'omit' ? ' zs-cb-zone-omit' : ''));
          const div = h('div', { className: cls });
          if (Z.md?.renderHighlightedCode) Z.md.renderHighlightedCode(div, sl.text);
          else div.textContent = sl.text;
          sl.el = div;
        }
        return sl.el;
      },
    });

    if (card._zsCodeCtrl) perfState.activeCodeCtrls.delete(card._zsCodeCtrl);
    const wrapCtrl = {
      type: 'code',
      card,
      preEl,
      codeEl,
      get totalH() { return innerCtrl.totalH; },
      clear() { innerCtrl.clear(); },
      syncWidth(force) { return innerCtrl.syncWidth(force); },
      update(scrollTop, viewportH, itemOffset) {
        if (card.classList.contains('collapsed')) {
          innerCtrl.clear();
          return;
        }
        innerCtrl.update(scrollTop, viewportH, itemOffset);
      },
    };
    card._zsCodeCtrl = wrapCtrl;
    perfState.activeCodeCtrls.add(wrapCtrl);
    return wrapCtrl;
  }

  function splitGiantParagraphsInFrag(frag) {
    const children = Array.from(frag.childNodes);
    for (let i = 0; i < children.length; i++) {
      const n = children[i];
      if (n.nodeType !== 1 || n.tagName !== 'P') continue;
      const totalLen = (n.textContent || '').length;
      const hasBrs = Boolean(n.querySelector('br'));
      if (!hasBrs && totalLen <= LONG_PARA_SPLIT_CHARS) continue;

      const parts = [];
      let curP = h('p');
      let curLen = 0;
      const flushPara = () => {
        if (!curP.childNodes.length) return;
        if (curP.textContent && curP.textContent.trim()) parts.push(curP);
        curP = h('p');
        curLen = 0;
      };
      const appendTextChunked = (rawTxt) => {
        const txt = String(rawTxt || '').replace(/\r/g, '');
        if (!txt) return;
        if (txt.length <= 4200 && curLen + txt.length <= 4200) {
          curP.appendChild(document.createTextNode(txt));
          curLen += txt.length;
          return;
        }
        let pos = 0;
        while (pos < txt.length) {
          const room = curLen > 0 ? Math.max(0, 4200 - curLen) : 4200;
          if (room < 400 && curLen > 0) { flushPara(); continue; }
          let end = Math.min(txt.length, pos + room);
          if (end < txt.length) {
            const sp = txt.lastIndexOf(' ', end);
            if (sp > pos + Math.min(200, Math.floor(room * 0.5))) end = sp + 1;
          }
          const chunk = txt.slice(pos, end);
          if (chunk) {
            curP.appendChild(document.createTextNode(chunk));
            curLen += chunk.length;
          }
          pos = end;
          if (pos < txt.length) flushPara();
        }
      };
      const appendInlineNode = (node) => {
        if (!node) return;
        if (node.nodeType === 1 && node.tagName === 'BR') {
          flushPara();
          return;
        }
        if (node.nodeType === 3) {
          appendTextChunked(node.nodeValue);
          return;
        }
        // Если <br> оказался внутри <strong>/<em>/<span>, бережно дробим обёртку на границах строк
        if (node.nodeType === 1 && node.querySelector?.('br')) {
          let wrap = node.cloneNode(false);
          const flushWrap = () => {
            if (!wrap.childNodes.length) return;
            curP.appendChild(wrap);
            curLen += (wrap.textContent || '').length;
            wrap = node.cloneNode(false);
          };
          const nested = Array.from(node.childNodes);
          for (let j = 0; j < nested.length; j++) {
            const ch = nested[j];
            if (ch.nodeType === 1 && ch.tagName === 'BR') {
              flushWrap();
              flushPara();
            } else if (ch.nodeType === 3) {
              const clean = String(ch.nodeValue || '').replace(/\r/g, '');
              if (clean) wrap.appendChild(document.createTextNode(clean));
            } else {
              wrap.appendChild(ch);
            }
          }
          flushWrap();
          return;
        }
        const nLen = (node.textContent || '').length;
        if (curLen > 0 && curLen + nLen > 4200) flushPara();
        curP.appendChild(node);
        curLen += nLen;
      };

      const origChildren = Array.from(n.childNodes);
      for (let j = 0; j < origChildren.length; j++) appendInlineNode(origChildren[j]);
      flushPara();

      if (!parts.length) continue;
      const subFrag = document.createDocumentFragment();
      for (const p of parts) subFrag.appendChild(p);
      frag.replaceChild(subFrag, n);
    }
  }

  function estimateDomGroupHeight(els) {
    let total = 0;
    const baseFs = Number(Z.db?.store?.prefs?.modelFontSizePx) || 14;
    const lineH = Math.max(18, Math.round(baseFs * 1.52));
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el._zsCodeCtrl && !el.classList?.contains('collapsed')) {
        total += Math.max(40, el._zsCodeCtrl.totalH + 34);
      } else if (el.classList?.contains('zs-code-card')) {
        total += el.classList.contains('collapsed') ? 32 : 160;
      } else {
        total += estimateSliceHeightPx(el.textContent || '', 88, lineH) + 10;
      }
    }
    return Math.max(32, total);
  }

  function collectCodeCardsInNodes(els) {
    const out = [];
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (!el) continue;
      if (el.classList?.contains('zs-code-card')) {
        el._zsManagedByMd = true;
        out.push(el);
      } else if (el.querySelectorAll) {
        const inner = el.querySelectorAll('.zs-code-card');
        for (let j = 0; j < inner.length; j++) {
          inner[j]._zsManagedByMd = true;
          out.push(inner[j]);
        }
      }
    }
    return out;
  }

  function maybeWindowMarkdown(mdContainer, rawText, ctx) {
    if (!mdContainer || ctx?.isStreaming) return null;
    const len = String(rawText || '').length;
    const nodes = Array.from(mdContainer.childNodes);
    const hasWindowedCode = nodes.some(n => Boolean(
      n?._zsCodeCtrl ||
      (n?.classList?.contains('zs-code-card') && ((n._zsRawCode || '').length >= CODE_WINDOW_MIN_CHARS || n._zsPendingHl)) ||
      n?.querySelector?.('.zs-code-card')
    ));
    if (len < MD_WINDOW_MIN_CHARS && !hasWindowedCode) return null;
    if (len >= MD_WINDOW_MIN_CHARS) {
      splitGiantParagraphsInFrag(mdContainer);
    }
    const finalNodes = Array.from(mdContainer.childNodes);
    if (finalNodes.length < 2 && !hasWindowedCode) return null;

    const slices = [];
    let curEls = [];
    let curChars = 0;
    const flush = () => {
      if (!curEls.length) return;
      const nestedCodeCards = collectCodeCardsInNodes(curEls);
      const grp = h('div', { className: 'zs-md-slice' });
      for (let i = 0; i < curEls.length; i++) grp.appendChild(curEls[i]);
      slices.push({
        els: curEls,
        h: estimateDomGroupHeight(curEls),
        off: 0,
        measured: false,
        nestedCodeCards: nestedCodeCards.length ? nestedCodeCards : null,
        el: grp,
      });
      curEls = [];
      curChars = 0;
    };

    for (let i = 0; i < finalNodes.length; i++) {
      const n = finalNodes[i];
      if (n._zsCodeCtrl || n.classList?.contains?.('zs-code-card')) {
        flush();
        curEls.push(n);
        flush();
        continue;
      }
      if (curEls.length >= 4 && /^H[1-6]$/.test(n.tagName || '') && curChars >= 1600) flush();
      curEls.push(n);
      curChars += (n.textContent || '').length;
      if (curChars >= MD_SLICE_CHARS || curEls.length >= 28) flush();
    }
    flush();

    if (slices.length < 2 && !hasWindowedCode) {
      const f = document.createDocumentFragment();
      for (const s of slices) for (const el of s.els) f.appendChild(el);
      mdContainer.replaceChildren(f);
      return null;
    }

    const mdCtrl = createWindowedSlicesCtrl(mdContainer, slices, {
      mountOverscan: 1800,
      targetOverscan: 3400,
      hystPad: 340,
      reestimateSlice: (sl) => estimateDomGroupHeight(sl.els || []),
      materialize: (sl) => sl.el,
    });

    const controller = {
      slices,
      mdCtrl,
      get totalH() { return mdCtrl.totalH; },
      clear() {
        for (let i = 0; i < slices.length; i++) {
          const nc = slices[i].nestedCodeCards;
          if (!nc) continue;
          for (let j = 0; j < nc.length; j++) nc[j]._zsCodeCtrl?.clear?.();
        }
        mdCtrl.clear();
      },
      syncWidth(force = false) {
        for (let i = 0; i < slices.length; i++) {
          const nc = slices[i].nestedCodeCards;
          if (!nc) continue;
          for (let j = 0; j < nc.length; j++) nc[j]._zsCodeCtrl?.syncWidth?.(force);
        }
        mdCtrl.syncWidth?.(force);
      },
      update(scrollTop, viewportH, mdOffset, scroller) {
        mdCtrl.update(scrollTop, viewportH, mdOffset);
        for (let i = 0; i < slices.length; i++) {
          const sl = slices[i];
          if (!sl.nestedCodeCards) continue;
          const mounted = i >= mdCtrl.curStart && i <= mdCtrl.curEnd;
          for (let j = 0; j < sl.nestedCodeCards.length; j++) {
            const card = sl.nestedCodeCards[j];
            if (mounted && !card.classList.contains('collapsed')) {
              const preOff = (scroller && card._zsPreEl?.isConnected)
                ? getOffsetInScroller(card._zsPreEl, scroller)
                : (mdOffset + sl.off + 28);
              card._zsCodeCtrl?.update(scrollTop, viewportH, preOff);
            } else {
              card._zsCodeCtrl?.clear?.();
            }
          }
        }
      },
    };
    mdContainer._zsMdCtrl = controller;
    perfState.activeMdCtrls.add(controller);
    return controller;
  }

  function getOffsetInScroller(el, scroller) {
    if (!el || !scroller) return 0;
    const scRect = scroller.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    return scroller.scrollTop + (elRect.top - scRect.top);
  }

  function updateAllVisibleMdWindows(scroller, chatCol, skipAnchor = false) {
    if (!scroller || !chatCol) return;
    const st = scroller.scrollTop;
    const vh = scroller.clientHeight || window.innerHeight;
    const scTopRect = scroller.getBoundingClientRect().top;

    // Фаза 1: batch read без interleaved layout thrashing
    const mdJobs = [];
    for (const c of Array.from(perfState.activeMdCtrls)) {
      const box = c.mdCtrl?.container;
      if (!box || !box.isConnected) {
        perfState.activeMdCtrls.delete(c);
        continue;
      }
      const turnEl = box.closest?.('.zs-turn');
      if (turnEl && turnEl.dataset?.zsPlaceholder === '1') continue;
      const off = st + (box.getBoundingClientRect().top - scTopRect);
      mdJobs.push({ c, off });
    }
    const codeJobs = [];
    for (const cc of Array.from(perfState.activeCodeCtrls)) {
      const card = cc.card;
      if (!card) {
        perfState.activeCodeCtrls.delete(cc);
        continue;
      }
      if (card._zsManagedByMd) continue;
      if (!card.isConnected) {
        perfState.activeCodeCtrls.delete(cc);
        continue;
      }
      const turnEl = card.closest?.('.zs-turn');
      if (turnEl && turnEl.dataset?.zsPlaceholder === '1') continue;
      if (card.classList.contains('collapsed') || !cc.preEl?.isConnected) {
        codeJobs.push({ cc, clearOnly: true, off: 0 });
      } else {
        codeJobs.push({ cc, clearOnly: false, off: st + (cc.preEl.getBoundingClientRect().top - scTopRect) });
      }
    }

    const mdAnchor = (!skipAnchor && (mdJobs.length || codeJobs.length))
      ? captureVisualAnchor(scroller, chatCol)
      : null;

    // Фаза 2: batch write
    for (let i = 0; i < mdJobs.length; i++) {
      mdJobs[i].c.update(st, vh, mdJobs[i].off, scroller);
    }
    for (let i = 0; i < codeJobs.length; i++) {
      const job = codeJobs[i];
      if (job.clearOnly) job.cc.clear?.();
      else job.cc.update(st, vh, job.off);
    }
    if (mdAnchor) applyVisualAnchor(scroller, chatCol, mdAnchor);
    if (Z.uiState?.activeFind?.query && chatCol) Z.ui?.reapplyActiveFindOnNode?.(chatCol);
  }

  // === ДВУНАПРАВЛЕННАЯ ВИРТУАЛИЗАЦИЯ ХОДОВ (MAX_KEPT_SLOTS = 28) ===
  function teardownVirtListeners() {
    if (perfState.virtScroller && perfState.virtScrollHandler) {
      perfState.virtScroller.removeEventListener('scroll', perfState.virtScrollHandler);
    }
    if (perfState.virtScrollRaf) {
      nativeCAF(perfState.virtScrollRaf);
      perfState.virtScrollRaf = 0;
    }
    if (perfState.virtScrollTimer) {
      clearTimeout(perfState.virtScrollTimer);
      perfState.virtScrollTimer = 0;
    }
    if (perfState.virtResizeObserver) {
      perfState.virtResizeObserver.disconnect();
      perfState.virtResizeObserver = null;
    }
    perfState.virtScroller = null;
    perfState.virtChatCol = null;
    perfState.virtScrollHandler = null;
    perfState.virtBidirectional = false;
  }

  function resetVirtRunners() {
    perfState.hydToken++;
    if (perfState.hydRafId) {
      nativeCAF(perfState.hydRafId);
      perfState.hydRafId = 0;
    }
    if (perfState.hydObserver) {
      perfState.hydObserver.disconnect();
      perfState.hydObserver = null;
    }
    perfState.hydQueue = [];
    teardownVirtListeners();
  }

  function cancelHydration() {
    resetVirtRunners();
    perfState.activeMdCtrls.clear();
    perfState.activeCodeCtrls.clear();
  }

  function captureVisualAnchor(scroller, chatCol, skipTurnIds = null) {
    if (!scroller || !chatCol || !chatCol.isConnected || Z.minimap?.state?.dragging) return null;
    if (scroller.scrollTop <= 1) return null;
    const scRect = scroller.getBoundingClientRect();
    const kids = chatCol.children;
    let partialTurn = null;
    for (let i = 0; i < kids.length; i++) {
      const turn = kids[i];
      const id = turn.dataset?.msgId;
      if (!id || (skipTurnIds && skipTurnIds.has(id))) continue;
      const r = turn.getBoundingClientRect();
      if (r.bottom <= scRect.top + 2) continue;
      if (r.top >= scRect.bottom - 2) break;
      if (r.top >= scRect.top - 2) {
        return { turnId: id, el: turn, edge: 'top', beforeY: r.top };
      }
      if (!partialTurn) partialTurn = { turn, id, rect: r };
    }
    if (partialTurn) {
      const t = partialTurn.turn;
      const bodies = t.classList?.contains('zs-turn-pair')
        ? Array.from(t.querySelectorAll(':scope > .zs-turn'))
        : [t];
      for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
        const sub = bodies[bIdx];
        const mdContainer = sub._zsMdCtrl?.container || sub.querySelector?.('.zs-turn-body');
        if (mdContainer?.isConnected) {
          const ch = mdContainer.children;
          for (let i = 0; i < ch.length; i++) {
            const node = ch[i];
            if (node.classList?.contains('zs-win-spacer')) continue;
            const r = node.getBoundingClientRect();
            if (r.bottom <= scRect.top + 2) continue;
            if (r.top >= scRect.bottom - 2) break;
            if (r.top >= scRect.top - 2) {
              return { el: node, edge: 'top', beforeY: r.top };
            }
          }
        }
      }
      return { turnId: partialTurn.id, el: t, edge: 'bottom', beforeY: partialTurn.rect.bottom };
    }
    return null;
  }

  function applyVisualAnchor(scroller, chatCol, anchor) {
    if (!scroller || !anchor || Z.minimap?.state?.dragging) return;
    let el = anchor.el;
    if ((!el || !el.isConnected) && anchor.turnId && chatCol?.isConnected) {
      el = chatCol.querySelector(`.zs-turn[data-msg-id="${anchor.turnId}"]`);
    }
    if (!el || !el.isConnected) return;
    const r = el.getBoundingClientRect();
    const afterY = anchor.edge === 'bottom' ? r.bottom : r.top;
    const dy = afterY - anchor.beforeY;
    if (Math.abs(dy) >= 1) {
      scroller.scrollTop = Math.max(0, scroller.scrollTop + dy);
    }
  }

  function hydrateTurnBatch(items, scroller, skipAnchor = false) {
    if (!items || !items.length) return false;
    const chatId = Z.db?.getActiveChat?.()?.id;
    const chatCol = perfState.virtChatCol;
    const scTop = scroller ? scroller.scrollTop : 0;
    let anchor = null;
    if (!skipAnchor && scroller && chatCol) {
      const batchIds = new Set();
      for (let i = 0; i < items.length; i++) {
        const mid = items[i]?.el?.dataset?.msgId;
        if (mid) batchIds.add(mid);
      }
      anchor = captureVisualAnchor(scroller, chatCol, batchIds);
    }
    const hydratedList = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const el = it.el;
      if (!el || !el.isConnected || el.dataset?.zsPlaceholder !== '1') continue;
      const msgId = el.dataset.msgId;
      const fresh = Z.turns?.hydrateTurnEl?.(el);
      if (fresh && fresh.isConnected) {
        hydratedList.push({ fresh, msgId, oldH: it.hPx, aboveView: Boolean(scroller && (it.top + it.hPx) <= scTop + 10) });
      }
    }
    if (!hydratedList.length) return false;
    // Одна общая фаза обновления внутренних слайсов + единственный замер высот в конце
    if (scroller && chatCol) updateAllVisibleMdWindows(scroller, chatCol, true);
    let totalAboveDh = 0;
    for (let i = 0; i < hydratedList.length; i++) {
      const { fresh, msgId, oldH, aboveView } = hydratedList[i];
      const newH = fresh.offsetHeight;
      if (chatId && msgId && newH > 0) setMeasuredTurnHeight(chatId, msgId, newH);
      if (!anchor && aboveView) totalAboveDh += (newH - oldH);
    }
    if (!skipAnchor && scroller) {
      if (anchor) applyVisualAnchor(scroller, chatCol, anchor);
      else if (totalAboveDh !== 0 && !Z.minimap?.state?.dragging) scroller.scrollTop = Math.max(0, scroller.scrollTop + totalAboveDh);
    }
    return true;
  }

  function hydrateTurnNodeAndKeepAnchor(el, scroller, skipAnchor = false) {
    if (!el || !el.isConnected || el.dataset?.zsPlaceholder !== '1') return null;
    const chatId = Z.db?.getActiveChat?.()?.id;
    const chatCol = perfState.virtChatCol;
    const msgId = el.dataset.msgId;
    const oldH = el.offsetHeight;
    const scTop = scroller ? scroller.scrollTop : 0;
    const anchor = (!skipAnchor && scroller && chatCol)
      ? captureVisualAnchor(scroller, chatCol, msgId ? new Set([msgId]) : null)
      : null;
    const aboveView = scroller && (el.offsetTop + oldH) <= scTop + 10;
    const hydrated = Z.turns?.hydrateTurnEl?.(el);
    if (hydrated && hydrated.isConnected) {
      if (hydrated._zsMdCtrl && scroller) {
        const mdBox = hydrated._zsMdCtrl.mdCtrl?.container;
        if (mdBox?.isConnected) {
          hydrated._zsMdCtrl.update(scroller.scrollTop, scroller.clientHeight || window.innerHeight, getOffsetInScroller(mdBox, scroller));
        }
      }
      const newH = hydrated.offsetHeight;
      if (chatId && msgId && newH > 0) setMeasuredTurnHeight(chatId, msgId, newH);
      if (!skipAnchor && scroller) {
        if (anchor) applyVisualAnchor(scroller, chatCol, anchor);
        else if (aboveView && !Z.minimap?.state?.dragging) {
          const dh = newH - oldH;
          if (dh !== 0) scroller.scrollTop = Math.max(0, scroller.scrollTop + dh);
        }
      }
    }
    return hydrated;
  }

  function dehydrateTurnEl(el, chat, msgMap, preMeasuredH = 0) {
    if (!el || !el.isConnected || el.dataset?.zsPlaceholder === '1') return null;
    const msgId = el.dataset?.msgId;
    const m = msgMap.get(msgId);
    const bId = el.dataset?.pairBId || '';
    const mB = bId ? msgMap.get(bId) : null;
    if (!m || Z.uiState.editingTurnId === msgId || m.isStreaming || (mB && (Z.uiState.editingTurnId === bId || mB.isStreaming))) return null;
    const hPx = preMeasuredH > 0 ? Math.max(48, Math.round(preMeasuredH)) : Math.max(48, Math.round(el.offsetHeight || 0));
    if (chat?.id && hPx > 0) setMeasuredTurnHeight(chat.id, msgId, hPx);
    const mdHosts = el.classList.contains('zs-turn-pair')
      ? Array.from(el.querySelectorAll(':scope > .zs-turn'))
      : [el];
    for (let k = 0; k < mdHosts.length; k++) {
      const sub = mdHosts[k];
      if (sub?._zsMdCtrl) {
        for (let i = 0; i < (sub._zsMdCtrl.slices?.length || 0); i++) {
          const nc = sub._zsMdCtrl.slices[i].nestedCodeCards;
          if (nc) for (let j = 0; j < nc.length; j++) perfState.activeCodeCtrls.delete(nc[j]._zsCodeCtrl);
        }
        sub._zsMdCtrl.clear?.();
        perfState.activeMdCtrls.delete(sub._zsMdCtrl);
      }
    }
    const ownCards = el.querySelectorAll?.('.zs-code-card');
    if (ownCards) {
      for (let i = 0; i < ownCards.length; i++) {
        if (ownCards[i]._zsCodeCtrl) {
          ownCards[i]._zsCodeCtrl.clear?.();
          perfState.activeCodeCtrls.delete(ownCards[i]._zsCodeCtrl);
        }
      }
    }
    const ph = (el.classList.contains('zs-turn-pair') && mB)
      ? Z.turns?.buildPlaceholderTurnPair?.(m, mB, hPx)
      : Z.turns?.buildPlaceholderTurnCard?.(m, hPx);
    if (!ph) return null;
    el.replaceWith(ph);
    return ph;
  }

  function syncBidirectionalTurnWindow() {
    if (perfState.virtScrollRaf) { nativeCAF(perfState.virtScrollRaf); perfState.virtScrollRaf = 0; }
    if (perfState.virtScrollTimer) { clearTimeout(perfState.virtScrollTimer); perfState.virtScrollTimer = 0; }
    const scroller = perfState.virtScroller;
    const chatCol = perfState.virtChatCol;
    if (!scroller || !chatCol || !chatCol.isConnected) return;

    const chat = Z.db?.getActiveChat?.();
    const msgs = Z.db?.getActiveMessages?.() || [];
    const msgMap = new Map();
    for (let i = 0; i < msgs.length; i++) msgMap.set(msgs[i].id, msgs[i]);

    const st = scroller.scrollTop;
    const vh = scroller.clientHeight || window.innerHeight;
    const midY = st + vh * 0.5;
    const viewMin = st - 260;
    const viewMax = st + vh + 260;
    const mountMin = st - TURN_MOUNT_OVERSCAN;
    const mountMax = st + vh + TURN_MOUNT_OVERSCAN;
    const keepMin = st - TURN_KEEP_OVERSCAN;
    const keepMax = st + vh + TURN_KEEP_OVERSCAN;

    if (perfState.virtBidirectional && chatCol.children.length > TURN_VIRT_MIN_TURNS) {
      const nodes = Array.from(chatCol.children);
      const metrics = new Array(nodes.length);
      let liveBeforeTrim = 0;
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        const top = el.offsetTop;
        const hPx = el.offsetHeight || 60;
        const isPh = el.dataset?.zsPlaceholder === '1';
        if (!isPh) liveBeforeTrim++;
        metrics[i] = { el, top, bot: top + hPx, hPx, isPh };
      }

      const neededIds = new Set();
      const keepIds = new Set();
      const toHydrateImmediate = [];
      const toHydrateLazy = [];
      const dehydrateFar = [];
      const extraMounted = [];

      for (let i = 0; i < metrics.length; i++) {
        const { el, top, bot, hPx, isPh } = metrics[i];
        const id = el.dataset?.msgId;
        if (!id) continue;
        const m = msgMap.get(id);
        const bId = el.dataset?.pairBId || '';
        const mB = bId ? msgMap.get(bId) : null;
        const pinned = Boolean(
          Z.uiState.editingTurnId === id
          || m?.isStreaming
          || (bId && (Z.uiState.editingTurnId === bId || mB?.isStreaming))
        );

        const inKeep = pinned || (bot >= keepMin && top <= keepMax);
        const inMount = pinned || (bot >= mountMin && top <= mountMax);
        const inView = pinned || (bot >= viewMin && top <= viewMax);
        if (inKeep) keepIds.add(id);
        if (inMount) neededIds.add(id);

        const dist = Math.abs((top + bot) * 0.5 - midY);
        const strictInView = Boolean(bot > st && top < st + vh);
        if (isPh) {
          if (inView) toHydrateImmediate.push({ el, top, bot, hPx, dist, strictInView });
          else if (inMount) toHydrateLazy.push({ el, dist });
        } else {
          if (!inKeep) {
            dehydrateFar.push({ el, hPx });
          } else if (!inMount) {
            extraMounted.push({ el, hPx, dist });
          }
        }
      }

      const skipIds = new Set();
      for (let i = 0; i < dehydrateFar.length; i++) {
        const mid = dehydrateFar[i]?.el?.dataset?.msgId;
        if (mid) skipIds.add(mid);
      }
      const liveNowCount = liveBeforeTrim - dehydrateFar.length;
      const maxLiveAllowed = Math.max(neededIds.size, MAX_KEPT_SLOTS);
      const excessCount = (liveNowCount > maxLiveAllowed && extraMounted.length > 0)
        ? Math.min(extraMounted.length, liveNowCount - maxLiveAllowed)
        : 0;
      if (excessCount > 0) {
        extraMounted.sort((a, b) => b.dist - a.dist);
        for (let i = 0; i < excessCount; i++) {
          const mid = extraMounted[i]?.el?.dataset?.msgId;
          if (mid) skipIds.add(mid);
        }
      }
      const draggingMm = Boolean(Z.minimap?.state?.dragging);
      let immHydList = toHydrateImmediate;
      if (draggingMm && toHydrateImmediate.length > 0) {
        toHydrateImmediate.sort((a, b) => {
          if (a.strictInView !== b.strictInView) return a.strictInView ? -1 : 1;
          return a.dist - b.dist;
        });
        const cap = Math.min(2, toHydrateImmediate.length);
        immHydList = toHydrateImmediate.slice(0, cap);
        for (let i = cap; i < toHydrateImmediate.length; i++) {
          toHydrateLazy.push({ el: toHydrateImmediate[i].el, dist: toHydrateImmediate[i].dist });
        }
      }
      for (let i = 0; i < immHydList.length; i++) {
        const mid = immHydList[i]?.el?.dataset?.msgId;
        if (mid) skipIds.add(mid);
      }

      const outerAnchor = captureVisualAnchor(scroller, chatCol, skipIds);
      let changed = false;
      for (let i = 0; i < dehydrateFar.length; i++) {
        if (dehydrateTurnEl(dehydrateFar[i].el, chat, msgMap, dehydrateFar[i].hPx)) changed = true;
      }
      for (let i = 0; i < excessCount; i++) {
        if (dehydrateTurnEl(extraMounted[i].el, chat, msgMap, extraMounted[i].hPx)) changed = true;
      }
      if (immHydList.length) {
        if (hydrateTurnBatch(immHydList, scroller, Boolean(outerAnchor))) changed = true;
      }
      // При быстром перетягивании ползунка, если сжатие плейсхолдеров втянуло в экран другие заглушки, догружаем до 2 реально видимых сейчас
      if (draggingMm) {
        const stNow = scroller.scrollTop;
        const vbNow = stNow + vh;
        const scRectNow = scroller.getBoundingClientRect();
        let liveVisCount = 0;
        const fillNow = [];
        const curKids = chatCol.children;
        for (let i = 0; i < curKids.length; i++) {
          const el = curKids[i];
          const r = el.getBoundingClientRect();
          if (r.bottom <= scRectNow.top + 2) continue;
          if (r.top >= scRectNow.bottom - 2) break;
          if (el.dataset?.zsPlaceholder !== '1') {
            liveVisCount++;
          } else if (fillNow.length < 2) {
            fillNow.push({ el, top: el.offsetTop, hPx: el.offsetHeight || 60 });
          }
        }
        if (liveVisCount < 2 && fillNow.length > 0 && stNow <= vbNow) {
          if (hydrateTurnBatch(fillNow.slice(0, 2 - liveVisCount), scroller, true)) changed = true;
        }
      }

      toHydrateLazy.sort((a, b) => a.dist - b.dist);
      perfState.hydQueue = toHydrateLazy.map(x => x.el);
      if (perfState.hydQueue.length && !perfState.hydRafId) {
        const myTok = perfState.hydToken;
        const pump = () => {
          perfState.hydRafId = 0;
          if (myTok !== perfState.hydToken || !chatCol.isConnected) return;
          const isDrag = Boolean(Z.minimap?.state?.dragging);
          const budgetMs = isDrag ? 10.5 : 5.5;
          const qSkip = new Set();
          for (let i = 0; i < perfState.hydQueue.length; i++) {
            const mid = perfState.hydQueue[i]?.dataset?.msgId;
            if (mid) qSkip.add(mid);
          }
          const pumpAnchor = !isDrag ? captureVisualAnchor(scroller, chatCol, qSkip) : null;
          const t0 = performance.now();
          let stepChanged = false;
          while (perfState.hydQueue.length > 0 && (performance.now() - t0) < budgetMs) {
            const el = perfState.hydQueue.shift();
            if (el?.isConnected && el.dataset?.zsPlaceholder === '1') {
              if (hydrateTurnNodeAndKeepAnchor(el, scroller, Boolean(pumpAnchor))) stepChanged = true;
            }
          }
          updateAllVisibleMdWindows(scroller, chatCol, true);
          if (pumpAnchor) applyVisualAnchor(scroller, chatCol, pumpAnchor);
          if (stepChanged) {
            Z.minimap?.scheduleUpdate?.();
            Z.turns?.schedulePinnedSubheads?.();
          }
          if (perfState.hydQueue.length > 0) perfState.hydRafId = nativeRAF(pump);
        };
        perfState.hydRafId = nativeRAF(pump);
      }

      updateAllVisibleMdWindows(scroller, chatCol, true);
      if (outerAnchor) applyVisualAnchor(scroller, chatCol, outerAnchor);
      if (changed) {
        Z.minimap?.scheduleUpdate?.();
        Z.turns?.schedulePinnedSubheads?.();
      }
      return;
    }

    updateAllVisibleMdWindows(scroller, chatCol);
  }

  function scheduleSyncWindows() {
    if (perfState.virtScrollRaf || perfState.virtScrollTimer) return;
    const flush = () => {
      if (perfState.virtScrollRaf) { nativeCAF(perfState.virtScrollRaf); perfState.virtScrollRaf = 0; }
      if (perfState.virtScrollTimer) { clearTimeout(perfState.virtScrollTimer); perfState.virtScrollTimer = 0; }
      syncBidirectionalTurnWindow();
    };
    perfState.virtScrollRaf = nativeRAF(flush);
    perfState.virtScrollTimer = setTimeout(flush, 32);
  }

  function scheduleHydration(scroller, chatCol) {
    resetVirtRunners();
    perfState.fastScrollUntil = 0;
    if (!scroller || !chatCol) return;
    perfState.virtScroller = scroller;
    perfState.virtChatCol = chatCol;
    perfState.virtBidirectional = chatCol.children.length > TURN_VIRT_MIN_TURNS;

    perfState.lastScrollTop = scroller.scrollTop;
    perfState.virtScrollHandler = () => {
      const curSt = scroller.scrollTop;
      const delta = Math.abs(curSt - perfState.lastScrollTop);
      perfState.lastScrollTop = curSt;
      if (delta > 320 && !Z.minimap?.state?.dragging) perfState.fastScrollUntil = performance.now() + 85;
      // При заметном рывке на длинном тексте обновляем слайсы немедленно в текущем кадре (без опоздания текста)
      if (perfState.activeMdCtrls.size > 0 && delta > 90 && !Z.minimap?.state?.dragging) {
        updateAllVisibleMdWindows(scroller, chatCol);
      }
      scheduleSyncWindows();
    };
    scroller.addEventListener('scroll', perfState.virtScrollHandler, { passive: true });
    if (typeof ResizeObserver === 'function') {
      perfState.virtResizeObserver = new ResizeObserver(() => scheduleSyncWindows());
      perfState.virtResizeObserver.observe(scroller);
    }
    syncBidirectionalTurnWindow();
  }

  function attachWorkspaceComposer() {
    const ta = Z.uiRefs?.composerTa;
    if (!ta) return;
    attachTextarea(ta, {
      minHeight: 18,
      maxHeight: 210,
      isTurnEditor: false,
      onLargePasteText: (clip) => Z.ui?.maybeHandleLargeComposerPaste?.(clip),
      onValueChange: (val) => {
        Z.ui?.saveActiveDraft?.(val);
        Z.tokens?.scheduleDraftTokenRefresh?.();
      },
      onKeyAction: (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          Z.rpc?.runGeneration?.(null);
          return true;
        }
        return false;
      },
    });
  }

  function getAllSliceCodeCards() {
    const out = new Set();
    for (const c of perfState.activeMdCtrls) {
      const slices = c.slices || [];
      for (let i = 0; i < slices.length; i++) {
        const sl = slices[i];
        if (sl.nestedCodeCards) {
          for (let j = 0; j < sl.nestedCodeCards.length; j++) out.add(sl.nestedCodeCards[j]);
        } else if (sl.els) {
          for (let j = 0; j < sl.els.length; j++) {
            const n = sl.els[j];
            if (n?.classList?.contains?.('zs-code-card')) out.add(n);
            else if (n?.querySelectorAll) {
              for (const inner of n.querySelectorAll('.zs-code-card')) out.add(inner);
            }
          }
        }
      }
    }
    return Array.from(out);
  }

  function syncAllMdWidths(force = false) {
    for (const cc of Array.from(perfState.activeCodeCtrls)) {
      if (!cc.card?.classList?.contains('collapsed')) cc.syncWidth?.(force);
    }
    for (const c of Array.from(perfState.activeMdCtrls)) {
      c.syncWidth?.(force);
    }
  }

  function insertTextareaText(ta, text, selStart = null, selEnd = null) {
    if (!ta) return null;
    const ctrl = perfState.attached.get(ta);
    if (ctrl?.insertText) return ctrl.insertText(text, selStart, selEnd);
    const ins = String(text ?? '');
    const cur = String(ta.value || '');
    const maxLen = cur.length;
    const s = selStart !== null && Number.isFinite(Number(selStart))
      ? Math.max(0, Math.min(maxLen, Number(selStart)))
      : (typeof ta.selectionStart === 'number' ? ta.selectionStart : maxLen);
    const en = selEnd !== null && Number.isFinite(Number(selEnd))
      ? Math.max(s, Math.min(maxLen, Number(selEnd)))
      : (typeof ta.selectionEnd === 'number' ? ta.selectionEnd : s);
    const nextVal = cur.slice(0, s) + ins + cur.slice(en);
    const caret = s + ins.length;
    ta.value = nextVal;
    try { ta.focus({ preventScroll: true }); } catch (_) {}
    try { ta.setSelectionRange(caret, caret); } catch (_) {}
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return { value: nextVal, caret };
  }

  Z.on('ui:mounted', attachWorkspaceComposer);
  Z.on('theme:changed', (ev) => {
    if (ev && ev._layoutChanged === false) return;
    perfState.charWidthCache.clear();
    invalidateAllTurnHeights();
    perfState.composerCtrl?.refreshLayout?.();
    const openEd = document.querySelector('#__zero_root .zs-turn-editor');
    if (openEd) perfState.attached.get(openEd)?.refreshLayout?.();
    syncAllMdWidths(true);
    scheduleSyncWindows();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleSyncWindows();
  });
  if (Z.uiRefs?.composerTa) attachWorkspaceComposer();

  Z.perf = {
    MAX_KEPT_SLOTS,
    TURN_VIRT_MIN_TURNS,
    MD_WINDOW_MIN_CHARS,
    CODE_WINDOW_MIN_CHARS,
    attachTextarea,
    applyFastTextareaStyle,
    observeCodeCard,
    unobserveCodeCard,
    shouldDeferCodeHighlight,
    scheduleHydration,
    cancelHydration,
    syncBidirectionalTurnWindow,
    scheduleSyncWindows,
    syncVisibleTurnsDuringDrag: () => {
      if (perfState.virtScroller && perfState.virtChatCol) syncBidirectionalTurnWindow();
    },
    clearFastScroll: () => { perfState.fastScrollUntil = 0; },
    syncVisibleMdQuick: () => updateAllVisibleMdWindows(perfState.virtScroller, perfState.virtChatCol),
    isFastScrolling,
    createWindowedSlicesCtrl,
    attachWindowedCode,
    maybeWindowMarkdown,
    getAllSliceCodeCards,
    syncAllMdWidths,
    getMeasuredTurnHeight,
    setMeasuredTurnHeight,
    invalidateTurnHeight,
    invalidateAllTurnHeights,
    insertTextareaText,
    getComposerValue: () => (Z.uiRefs?.composerTa ? Z.uiRefs.composerTa.value : ''),
  };
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 08_perf_antilag.js <<<<<<<<<<<<<<<<<<<<


