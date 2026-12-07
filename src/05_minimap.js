// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 05_minimap.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 05: МИНИМАП-СКРОЛЛБАР (Canvas навигатор + GPU-визор + тултип ходов) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z) return;

  const { h } = Z.dom;

  const minimap = {
    root: null,
    canvas: null,
    visor: null,
    tip: null,
    segs: [],
    scrollH: 1,
    clientH: 1,
    trackH: 0,
    visorTop: 4,
    visorH: 24,
    dragging: false,
    grabOffset: 0,
    downY: 0,
    moved: false,
    hoverIdx: -1,
    lastTipIdx: -1,
    rafId: 0,
    dragRafId: 0,
    pendingDragY: 0,
    dragRectTop: null,
    builtScrollH: 0,
    lastVisStart: -1,
    lastVisEnd: -1,
  };

  if (!Z.registerModule('05_minimap', {
    name: 'Canvas Minimap Scrollbar',
    setEnabled(on) {
      if (minimap.root) minimap.root.style.display = on ? '' : 'none';
      if (on) scheduleMinimapUpdate();
    },
  })) {
    return;
  }

  function scheduleMinimapUpdate() {
    if (minimap.rafId) return;
    minimap.rafId = requestAnimationFrame(() => {
      minimap.rafId = 0;
      updateMinimapLayout(true);
    });
  }

  function getChatColLogicalNodes(chatCol) {
    if (!chatCol) return [];
    const out = [];
    const ch = chatCol.children;
    for (let i = 0; i < ch.length; i++) {
      if (ch[i]?.dataset?.msgId) out.push(ch[i]);
    }
    return out;
  }

  function buildMinimapSegments(trackH) {
    const uiRefs = Z.uiRefs;
    const scroller = uiRefs?.scroller;
    const msgs = Z.db.getActiveMessages();
    if (!scroller || !msgs.length || trackH <= 16) return [];

    const padY = 6;
    const usable = Math.max(4, trackH - padY * 2);
    const items = [];
    const nodes = getChatColLogicalNodes(uiRefs.chatCol);
    const nodeByMsgId = new Map();
    for (let i = 0; i < nodes.length; i++) {
      const id = nodes[i]?.dataset?.msgId;
      if (id) nodeByMsgId.set(id, nodes[i]);
    }

    let nodeIdx = 0;
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m) continue;
      const next = i + 1 < msgs.length ? msgs[i + 1] : null;
      const isPair = Boolean(m.abGroupId && next && next.abGroupId === m.abGroupId);
      const el = nodeByMsgId.get(m.id) || nodes[nodeIdx] || null;
      nodeIdx++;

      if (isPair) {
        const mA = m;
        const mB = next;
        i++;
        const lenA = (mA.text || '').length;
        const lenB = (mB.text || '').length;
        const primary = (mA.hidden && !mB.hidden) ? mB : ((mB.hidden && !mA.hidden) ? mA : (lenB > lenA ? mB : mA));
        const maxEst = Math.max(40, Math.max(lenA, lenB) * 0.6);
        const rStart = el ? el.offsetTop : (items.length ? items[items.length - 1].rEnd + 6 : 0);
        const rSpan = el ? Math.max(40, el.offsetHeight) : maxEst;
        const attsA = Array.isArray(mA.attachments) ? mA.attachments.filter(Boolean) : [];
        const attsB = Array.isArray(mB.attachments) ? mB.attachments.filter(Boolean) : [];
        const atts = (attsA.length || attsB.length) ? [...attsA, ...attsB] : [];
        items.push({
          id: mA.id,
          role: 'model',
          text: primary.text || '',
          hidden: Boolean(mA.hidden && mB.hidden),
          shielded: Boolean((mA.shielded && !mA.hidden) || (mB.shielded && !mB.hidden)),
          hasFiles: atts.length > 0,
          atts,
          isDual: true,
          undecided: Boolean(!mA.hidden && !mB.hidden),
          winnerSide: (mB.hidden && !mA.hidden) ? 'A' : ((mA.hidden && !mB.hidden) ? 'B' : ''),
          rStart,
          rEnd: rStart + rSpan,
          span: rSpan,
        });
        continue;
      }

      const rStart = el ? el.offsetTop : (items.length ? items[items.length - 1].rEnd + 6 : 0);
      const rSpan = el ? Math.max(40, el.offsetHeight) : Math.max(40, (m.text || '').length * 0.6);
      const atts = Array.isArray(m.attachments) ? m.attachments.filter(Boolean) : [];
      items.push({
        id: m.id,
        role: m.role,
        text: m.text || '',
        hidden: Boolean(m.hidden),
        shielded: Boolean(m.shielded),
        hasFiles: atts.length > 0,
        atts,
        rStart,
        rEnd: rStart + rSpan,
        span: rSpan,
      });
    }

    const n = items.length;
    const hasScrollOverflow = (scroller.scrollHeight || 0) > (scroller.clientHeight || 0) + 4;
    // Заполняем весь экран чата всегда при наличии скролла или >= 3 ходов; при 1-2 коротких ходах без скролла оставляем сбалансированную высоту
    const effectiveSpan = (hasScrollOverflow || n >= 3)
      ? usable
      : Math.min(usable, Math.max(n * 42, usable * 0.45));
    const gap = (n * 3.5 <= effectiveSpan) ? (n > 70 ? 1 : 2) : 0;
    const avail = Math.max(4, effectiveSpan - (n - 1) * gap);
    const weights = items.map(it => Math.pow(Math.max(60, it.span), 0.45));
    const minH = Math.min(6, (avail * 0.72) / n);
    const heights = new Array(n).fill(0);
    let rem = avail;
    let frozen = true;
    while (frozen) {
      frozen = false;
      let flexW = 0;
      for (let i = 0; i < n; i++) if (!heights[i]) flexW += weights[i];
      if (flexW <= 0) break;
      for (let i = 0; i < n; i++) {
        if (heights[i]) continue;
        const share = (weights[i] / flexW) * rem;
        if (share < minH) { heights[i] = minH; rem -= minH; frozen = true; }
      }
    }
    let flexW = 0;
    for (let i = 0; i < n; i++) if (!heights[i]) flexW += weights[i];
    for (let i = 0; i < n; i++) if (!heights[i]) heights[i] = flexW > 0 ? (weights[i] / flexW) * rem : rem / n;

    let sumH = 0;
    for (let i = 0; i < n; i++) sumH += Math.max(0.05, heights[i]);
    const scaleFix = sumH > 0 ? (avail / sumH) : 1;

    let y = padY;
    return items.map((it, i) => {
      const hPx = Math.max(0.05, heights[i] * scaleFix);
      const seg = { ...it, y0: y, y1: y + hPx, h: hPx };
      y += hPx + gap;
      return seg;
    });
  }

  function getSegCurveAlpha(s) {
    if (minimap.segs.length <= 2) return 1;
    const trackUsable = Math.max(200, (minimap.trackH || 400) - 12);
    if (s.h >= trackUsable * 0.55) return 1;
    const avgSpeed = s.span / Math.max(1, s.h);
    if (avgSpeed <= 20) return 1;
    // Защита от резкого скачка скорости на стыке мелких и огромных сообщений (~10px экрана на 1px минимапа на входе/выходе)
    return Math.max(0.03, Math.min(1, 10 / avgSpeed));
  }

  function warpSegFrac(u, s) {
    const c = Math.max(0, Math.min(1, u));
    const a = getSegCurveAlpha(s);
    if (a >= 0.999) return c;
    return a * c + (1 - a) * (c * c * (3 - 2 * c));
  }

  function unwarpSegFrac(t, s) {
    const target = Math.max(0, Math.min(1, t));
    const a = getSegCurveAlpha(s);
    if (a >= 0.999) return target;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) * 0.5;
      const val = a * mid + (1 - a) * (mid * mid * (3 - 2 * mid));
      if (val < target) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  }

  function mapDocYToMiniY(docY, segs, trackH) {
    if (!segs.length) return 6;
    if (docY <= segs[0].rStart) return segs[0].y0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (docY <= s.rEnd) {
        const f = Math.max(0, Math.min(1, (docY - s.rStart) / Math.max(1, s.rEnd - s.rStart)));
        return s.y0 + unwarpSegFrac(f, s) * s.h;
      }
      if (i + 1 < segs.length && docY < segs[i + 1].rStart) {
        const f = (docY - s.rEnd) / Math.max(1, segs[i + 1].rStart - s.rEnd);
        return s.y1 + f * (segs[i + 1].y0 - s.y1);
      }
    }
    return Math.min(trackH - 6, segs[segs.length - 1].y1);
  }

  function drawMinimapCanvas(visStart = -1, visEnd = -1) {
    const cv = minimap.canvas;
    const zeroRoot = document.getElementById('__zero_root');
    if (!cv || !minimap.root || !zeroRoot) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const wCss = cv.clientWidth || 14;
    const hCss = Math.max(10, Math.round(minimap.root.clientHeight || 200));
    const tw = Math.round(wCss * dpr);
    const th = Math.round(hCss * dpr);
    if (cv.width !== tw || cv.height !== th) { cv.width = tw; cv.height = th; }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, wCss, hCss);

    const cs = getComputedStyle(zeroRoot);
    const accent = cs.getPropertyValue('--ais-accent').trim() || '#8ab4f8';
    const textCol = cs.getPropertyValue('--ais-text').trim() || '#e3e3e3';
    const mutedCol = cs.getPropertyValue('--ais-muted').trim() || '#9aa0a6';

    const n = minimap.segs.length;
    const usable = Math.max(10, hCss - 12);
    const isDense = n > 0 && (usable / n) < 2.8;

    if (!isDense) {
      for (let i = 0; i < n; i++) {
        const s = minimap.segs[i];
        const active = i >= visStart && i <= visEnd;
        const hovered = i === minimap.hoverIdx;
        const isModel = s.role !== 'user';
        // Модель соответствует акцентному цвету заголовков в чате, пользователь — нейтральному цвету текста
        ctx.globalAlpha = s.hidden ? 0.2 : (hovered ? 0.96 : (active ? 0.88 : (isModel ? 0.64 : 0.42)));
        ctx.fillStyle = isModel ? accent : textCol;
        const drawY = Math.round(s.y0);
        const drawH = Math.max(2, Math.round(s.h));
        const barW = isModel ? Math.max(4, wCss - 6) : wCss - 3;
        const x = (wCss - barW) * 0.5;
        ctx.fillRect(x, drawY, barW, drawH);
        if (s.shielded && !s.hidden) {
          ctx.globalAlpha = 0.92;
          ctx.fillStyle = '#81c995';
          ctx.fillRect(0, drawY, 2, drawH);
        }
        if (s.hasFiles && !s.hidden) {
          ctx.globalAlpha = 0.94;
          ctx.fillStyle = '#fbbc04';
          ctx.fillRect(Math.max(0, wCss - 2.5), drawY, 2.5, drawH);
        }
      }
    } else {
      // На длинных чатах (300..1000+ ходов) рисуем деления 10% и читаемые агрегированные слоты по 3.5px без каши субпикселей
      ctx.fillStyle = mutedCol;
      ctx.globalAlpha = 0.34;
      for (let t = 1; t < 10; t++) {
        const ty = Math.round(6 + usable * (t / 10));
        ctx.fillRect(0, ty, 2.5, 1);
      }

      const stepPx = 3.5;
      const barH = 2.2;
      let segIdx = 0;
      for (let slotY = 6; slotY < 6 + usable; slotY += stepPx) {
        const slotEnd = slotY + stepPx;
        let hasAny = false;
        let anyActive = false;
        let hoveredSeg = null;
        let anyShield = false;
        let anyFiles = false;
        let allHidden = true;
        let modelSpan = 0;
        let userSpan = 0;
        let totalSpan = 0;

        while (segIdx < n) {
          const s = minimap.segs[segIdx];
          const mid = (s.y0 + s.y1) * 0.5;
          if (mid >= slotEnd) break;
          if (mid >= slotY || segIdx === 0) {
            hasAny = true;
            if (segIdx >= visStart && segIdx <= visEnd) anyActive = true;
            if (segIdx === minimap.hoverIdx) hoveredSeg = s;
            if (s.shielded && !s.hidden) anyShield = true;
            if (s.hasFiles && !s.hidden) anyFiles = true;
            if (!s.hidden) allHidden = false;
            if (s.role !== 'user') modelSpan += s.span;
            else userSpan += s.span;
            totalSpan += s.span;
          }
          segIdx++;
        }
        if (!hasAny) continue;

        const isModel = hoveredSeg ? (hoveredSeg.role !== 'user') : (modelSpan >= userSpan);
        ctx.fillStyle = isModel ? accent : textCol;
        ctx.globalAlpha = hoveredSeg ? 0.98 : (allHidden ? 0.18 : (anyActive ? 0.9 : (isModel ? 0.62 : 0.42)));
        const widthRatio = Math.min(1, 0.55 + Math.log10(Math.max(10, totalSpan / 120)) * 0.22);
        const maxBarW = isModel ? Math.max(5, wCss - 6) : Math.max(6, wCss - 3);
        const barW = Math.max(4, Math.round(maxBarW * widthRatio));
        const x = (wCss - barW) * 0.5;
        ctx.fillRect(x, slotY, barW, barH);
        if (anyShield) {
          ctx.globalAlpha = 0.94;
          ctx.fillStyle = '#81c995';
          ctx.fillRect(0, slotY, 2, barH);
        }
        if (anyFiles) {
          ctx.globalAlpha = 0.94;
          ctx.fillStyle = '#fbbc04';
          ctx.fillRect(Math.max(0, wCss - 2.5), slotY, 2.5, barH);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function syncSegBoundsFromDom(uiRefs) {
    const segs = minimap.segs;
    if (!segs.length || segs.length > 60 || !uiRefs?.chatCol) return;
    const nodes = getChatColLogicalNodes(uiRefs.chatCol);
    if (nodes.length !== segs.length) return;
    for (let i = 0; i < segs.length; i++) {
      const el = nodes[i];
      const s = segs[i];
      s.rStart = el.offsetTop;
      s.span = Math.max(40, el.offsetHeight);
      s.rEnd = s.rStart + s.span;
    }
    minimap.builtScrollH = minimap.scrollH;
  }

  function updateMinimapLayout(rebuild = false) {
    const uiRefs = Z.uiRefs;
    if (!minimap.root || !uiRefs?.scroller) return;
    const sc = uiRefs.scroller;
    const trackH = (minimap.dragging && minimap.trackH > 0) ? minimap.trackH : (minimap.root.clientHeight || 0);
    minimap.trackH = trackH;
    minimap.clientH = (minimap.dragging && minimap.clientH > 1) ? minimap.clientH : (sc.clientHeight || 1);
    minimap.scrollH = Math.max(minimap.clientH, sc.scrollHeight || 1);
    if (rebuild || !minimap.segs.length) {
      minimap.segs = buildMinimapSegments(trackH);
      minimap.builtScrollH = minimap.scrollH;
    } else if (!minimap.dragging && Math.abs(minimap.scrollH - (minimap.builtScrollH || 0)) > 4) {
      syncSegBoundsFromDom(uiRefs);
    }

    const st = sc.scrollTop;
    const vb = st + minimap.clientH;
    let visS = -1, visE = -1;
    for (let i = 0; i < minimap.segs.length; i++) {
      const s = minimap.segs[i];
      if (s.rEnd >= st && s.rStart <= vb) {
        if (visS === -1) visS = i;
        visE = i;
      }
    }
    if (visS !== minimap.lastVisStart || visE !== minimap.lastVisEnd || rebuild) {
      minimap.lastVisStart = visS;
      minimap.lastVisEnd = visE;
      drawMinimapCanvas(visS, visE);
    }

    if (minimap.visor && trackH > 0 && (!minimap.dragging || rebuild)) {
      const hasOverflow = minimap.scrollH > minimap.clientH + 4 && minimap.segs.length > 0;
      minimap.visor.style.opacity = hasOverflow ? '1' : '0';
      if (hasOverflow) {
        const usable = Math.max(4, trackH - 12);
        const maxSc = Math.max(1, minimap.scrollH - minimap.clientH);
        let vh;
        let clampedTop;
        if (minimap.segs.length === 1) {
          vh = Math.max(18, Math.min(usable, (minimap.clientH / minimap.scrollH) * usable));
          const ratio = Math.max(0, Math.min(1, st / maxSc));
          clampedTop = 6 + ratio * Math.max(0, usable - vh);
        } else {
          const yTop = mapDocYToMiniY(st, minimap.segs, trackH);
          const yBot = mapDocYToMiniY(vb, minimap.segs, trackH);
          vh = Math.max(18, Math.min(usable, yBot - yTop));
          clampedTop = st >= maxSc - 1
            ? Math.max(6, trackH - vh - 6)
            : Math.max(6, Math.min(trackH - vh - 6, yTop));
        }
        minimap.visorTop = clampedTop;
        minimap.visorH = vh;
        minimap.visor.style.height = `${Math.round(vh)}px`;
        minimap.visor.style.transform = `translate3d(0, ${Math.round(clampedTop)}px, 0)`;
      } else {
        minimap.visorTop = 6;
        minimap.visorH = 24;
      }
    }
  }

  function invertMiniYToDocY(miniY, segs) {
    if (!segs.length) return 0;
    if (miniY <= segs[0].y0) return 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (miniY <= s.y1) {
        const u = Math.max(0, Math.min(1, (miniY - s.y0) / Math.max(0.5, s.h)));
        return s.rStart + warpSegFrac(u, s) * (s.rEnd - s.rStart);
      }
      if (i + 1 < segs.length && miniY < segs[i + 1].y0) {
        const f = (miniY - s.y1) / Math.max(0.1, segs[i + 1].y0 - s.y1);
        return s.rEnd + f * (segs[i + 1].rStart - s.rEnd);
      }
    }
    return segs[segs.length - 1].rEnd;
  }

  function mapMiniTopToScrollTop(targetVisorTop) {
    const sc = Z.uiRefs?.scroller;
    const segs = minimap.segs;
    const trackH = minimap.trackH;
    if (!sc || !segs.length || trackH <= 0) return 0;
    const maxSc = Math.max(0, sc.scrollHeight - sc.clientHeight);
    if (maxSc <= 0) return 0;

    if (segs.length === 1) {
      const usable = Math.max(4, trackH - 12);
      const vh = Math.max(18, Math.min(usable, (sc.clientHeight / Math.max(sc.clientHeight, sc.scrollHeight)) * usable));
      const minTop = 6;
      const maxTop = Math.max(minTop, trackH - vh - 6);
      if (maxTop <= minTop) return 0;
      const ratio = Math.max(0, Math.min(1, (targetVisorTop - minTop) / (maxTop - minTop)));
      return Math.round(ratio * maxSc);
    }

    const minTop = segs[0].y0;
    const yTopMax = mapDocYToMiniY(maxSc, segs, trackH);
    const yBotMax = mapDocYToMiniY(sc.scrollHeight, segs, trackH);
    const vhMax = Math.max(18, Math.min(trackH - 12, yBotMax - yTopMax));
    const maxVisTop = Math.max(minTop, Math.min(trackH - vhMax - 6, yTopMax));
    if (maxVisTop <= minTop) return 0;

    const clamped = Math.max(minTop, Math.min(maxVisTop, targetVisorTop));
    if (clamped <= minTop + 0.25) return 0;
    if (clamped >= maxVisTop - 0.25) return maxSc;

    // Если минимальная высота визора (18px) сдвигает его верх при дне чата выше yTopMax,
    // мягко сглаживаем лишь последний хвост трека, сохраняя 1:1 отображение по всем переходам между ходами
    let miniY = clamped;
    if (yTopMax > maxVisTop + 0.5) {
      const tailW = Math.min(28, (maxVisTop - minTop) * 0.35);
      const tailStart = maxVisTop - tailW;
      if (clamped > tailStart) {
        const f = (clamped - tailStart) / Math.max(1, maxVisTop - tailStart);
        miniY = tailStart + f * (yTopMax - tailStart);
      }
    }

    return Math.max(0, Math.min(maxSc, Math.round(invertMiniYToDocY(miniY, segs))));
  }

  function initMinimapEvents(root, canvas, visor, tip) {
    minimap.root = root;
    minimap.canvas = canvas;
    minimap.visor = visor;
    minimap.tip = tip;

    const findIdxAtClientY = (clientY) => {
      const rect = root.getBoundingClientRect();
      const y = clientY - rect.top;
      const segs = minimap.segs;
      if (!segs.length) return -1;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (y >= s.y0 && y <= s.y1) return i;
      }
      let best = -1, bestDist = Infinity;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const d = Math.abs(y - (s.y0 + s.y1) * 0.5);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      return best;
    };

    const showTip = (idx, clientY) => {
      const s = minimap.segs[idx];
      if (!s || !tip) { minimap.lastTipIdx = -1; tip?.classList.remove('visible'); return; }
      const rect = root.getBoundingClientRect();
      if (minimap.dragging && idx === minimap.lastTipIdx && tip.classList.contains('visible')) {
        const tipH = tip.offsetHeight || 72;
        tip.style.top = `${Math.max(56, Math.min(window.innerHeight - tipH - 12, clientY - 16))}px`;
        return;
      }
      minimap.lastTipIdx = idx;
      const total = minimap.segs.length;
      const atts = Array.isArray(s.atts) ? s.atts : [];
      const hasFiles = atts.length > 0;
      const headSample = s.text.slice(0, 800);
      const rawClean = headSample.replace(/\s+/g, ' ').trim();
      const attNamesShort = atts.map(a => a.name || (a.kind === 'pdf' ? 'PDF' : 'file')).slice(0, 3).join(', ') + (atts.length > 3 ? ` (+${atts.length - 3})` : '');
      const snippet = rawClean ? rawClean.slice(0, 180) : (hasFiles ? attNamesShort : '(empty)');

      const hasText = Boolean(rawClean);
      const curModelId = Z.db?.store?.prefs?.modelId || '';
      const cacheKey = `${s.text.length}|${atts.length}|${curModelId}`;
      let tokCount = 0;
      let isExact = true;
      if (s._tipTokCache && s._tipTokCache.key === cacheKey) {
        tokCount = s._tipTokCache.tokens;
        isExact = s._tipTokCache.exact;
      } else {
        const tokInfo = hasText ? Z.tokens?.getTextTokenInfo?.(s.text, s.role) : null;
        tokCount = hasText ? (tokInfo ? tokInfo.tokens : Math.max(1, Math.ceil(s.text.length / 3.6))) : 0;
        isExact = hasText ? Boolean(tokInfo?.exact) : true;
        for (const a of atts) {
          if (!a || a.hidden) continue;
          const ai = Z.tokens?.getAttachmentTokenInfo?.(a);
          if (ai && !ai.cleared && ai.tokens > 0) {
            tokCount += ai.tokens;
            if (!ai.exact) isExact = false;
          }
        }
        s._tipTokCache = { key: cacheKey, tokens: tokCount, exact: isExact };
      }
      const tokPre = tokCount > 0 && !isExact ? '~' : '';
      const pct = total > 1 ? Math.round((idx / (total - 1)) * 100) : 100;
      const roleBase = s.isDual
        ? (s.winnerSide ? `Model A|B (${s.winnerSide}✓)` : 'Model A|B (Pick)')
        : (s.role === 'user' ? 'User' : 'Model');
      const headLbl = total > 120
        ? `${roleBase} #${idx + 1} / ${total} · ${pct}%`
        : `${roleBase} #${idx + 1}`;

      let filesNode = null;
      if (hasFiles) {
        const pdfCnt = atts.filter(a => a.kind === 'pdf').length;
        const imgCnt = atts.filter(a => a.kind === 'image').length;
        const txtCnt = atts.length - pdfCnt - imgCnt;
        const kindParts = [];
        if (pdfCnt) kindParts.push(`${pdfCnt} PDF`);
        if (imgCnt) kindParts.push(`${imgCnt} IMG`);
        if (txtCnt) kindParts.push(`${txtCnt} TXT`);
        const activeCnt = atts.filter(a => !a.hidden && !Z.db?.isAttachmentCleared?.(a)).length;
        const fileMeta = `${kindParts.join(' · ')}${activeCnt === 0 ? ' (excluded)' : ''}`;
        filesNode = h('div', { className: 'zs-mm-tip-files' },
          h('span', { className: 'zs-mm-tip-fbadge', textContent: `📎 ${fileMeta}` }),
          rawClean ? h('span', { className: 'zs-mm-tip-fnames', textContent: attNamesShort }) : null
        );
      }

      let lensNode = null;
      if (total > 120) {
        const winRadius = 7;
        let from = Math.max(0, idx - winRadius);
        const to = Math.min(total - 1, from + winRadius * 2);
        from = Math.max(0, to - winRadius * 2);
        const bars = [];
        for (let k = from; k <= to; k++) {
          const item = minimap.segs[k];
          const cls = 'zs-mm-lens-bar' +
            (item.role === 'user' ? ' is-user' : ' is-model') +
            (item.hidden ? ' is-hidden' : '') +
            (item.shielded && !item.hidden ? ' is-shield' : '') +
            (item.hasFiles && !item.hidden ? ' is-files' : '') +
            (k === idx ? ' is-cur' : '');
          bars.push(h('span', { className: cls }));
        }
        lensNode = h('div', { className: 'zs-mm-lens' }, ...bars);
      }

      const tipChildren = [
        h('div', { className: 'zs-mm-tip-head' },
          h('span', { textContent: headLbl }),
          h('span', { style: 'opacity:0.75; font-weight:400;', textContent: `${tokPre}${tokCount.toLocaleString('en-US')} tok` })
        ),
      ];
      if (lensNode) tipChildren.push(lensNode);
      if (filesNode) tipChildren.push(filesNode);
      tipChildren.push(h('div', { className: 'zs-mm-tip-body', textContent: snippet }));

      tip.replaceChildren(...tipChildren);
      tip.classList.add('visible');
      const tipH = tip.offsetHeight || 72;
      const tipW = tip.offsetWidth || 260;
      tip.style.top = `${Math.max(56, Math.min(window.innerHeight - tipH - 12, clientY - 16))}px`;
      tip.style.right = `${Math.max(36, Math.min(window.innerWidth - tipW - 12, Math.round(window.innerWidth - rect.left + 10)))}px`;
    };

    const applyDragY = (clientY, hydrateVisible = false) => {
      const sc = Z.uiRefs?.scroller;
      if (!sc || !minimap.trackH) return;
      const rrTop = minimap.dragRectTop !== null ? minimap.dragRectTop : root.getBoundingClientRect().top;
      const relY = clientY - rrTop;
      const targetVisorTop = relY - minimap.grabOffset;
      const targetSc = mapMiniTopToScrollTop(targetVisorTop);
      sc.scrollTop = targetSc;
      if (hydrateVisible) Z.perf?.syncVisibleTurnsDuringDrag?.();
      else Z.perf?.syncVisibleMdQuick?.();
      if (minimap.visor && minimap.trackH > 0) {
        const vH = minimap.visorH || 18;
        const clampedTop = Math.max(6, Math.min(minimap.trackH - vH - 6, targetVisorTop));
        minimap.visorTop = clampedTop;
        minimap.visor.style.transform = `translate3d(0, ${Math.round(clampedTop)}px, 0)`;
      }
      updateMinimapLayout(false);
    };

    const scheduleDragY = (clientY) => {
      minimap.pendingDragY = clientY;
      if (minimap.dragRafId) return;
      minimap.dragRafId = requestAnimationFrame(() => {
        minimap.dragRafId = 0;
        if (minimap.dragging) applyDragY(minimap.pendingDragY, true);
      });
    };

    root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch (_) {}
      updateMinimapLayout(false);
      minimap.dragging = true;
      minimap.downY = e.clientY;
      minimap.moved = false;
      const rect = root.getBoundingClientRect();
      minimap.dragRectTop = rect.top;
      const relY = e.clientY - rect.top;
      const vTop = minimap.visorTop;
      const vH = minimap.visorH || 24;
      const inVisor = relY >= vTop - 4 && relY <= vTop + vH + 4;
      minimap.grabOffset = inVisor ? (relY - vTop) : (vH * 0.5);
      root.classList.add('dragging');
      // При захвате за сам визор не сдвигаем экран до реального движения мыши!
      if (!inVisor) applyDragY(e.clientY, true);
    });

    root.addEventListener('pointermove', (e) => {
      const idx = findIdxAtClientY(e.clientY);
      if (idx !== minimap.hoverIdx) {
        minimap.hoverIdx = idx;
        drawMinimapCanvas(minimap.lastVisStart, minimap.lastVisEnd);
      }
      if (idx >= 0) showTip(idx, e.clientY);
      if (!minimap.dragging) return;
      if (Math.abs(e.clientY - minimap.downY) >= 2) minimap.moved = true;
      if (minimap.moved) scheduleDragY(e.clientY);
    });

    const finishDrag = (e) => {
      if (!minimap.dragging) return;
      if (minimap.dragRafId) {
        cancelAnimationFrame(minimap.dragRafId);
        minimap.dragRafId = 0;
        if (minimap.moved && e) applyDragY(e.clientY, true);
      }
      minimap.dragging = false;
      minimap.dragRectTop = null;
      minimap.lastTipIdx = -1;
      root.classList.remove('dragging');
      Z.perf?.clearFastScroll?.();
      Z.perf?.scheduleSyncWindows?.();
      Z.turns?.flushSettledMedia?.();
      if (!minimap.moved && e) {
        const idx = findIdxAtClientY(e.clientY);
        const s = idx >= 0 ? minimap.segs[idx] : null;
        const sc = Z.uiRefs?.scroller;
        const hasOverflow = Boolean(sc && sc.scrollHeight > sc.clientHeight + 4);
        const rect = root.getBoundingClientRect();
        const relY = e.clientY - rect.top;
        const headZone = s ? Math.max(18, Math.min(36, s.h * 0.15)) : 0;
        const inLongStart = Boolean(s && relY <= s.y0 + headZone);
        if (s && hasOverflow && s.h >= 60 && !inLongStart) {
          const vH = minimap.visorH || 24;
          sc.scrollTop = mapMiniTopToScrollTop(relY - vH * 0.5);
          Z.perf?.syncBidirectionalTurnWindow?.();
          updateMinimapLayout(false);
          return;
        }
        const turnNodes = getChatColLogicalNodes(Z.uiRefs?.chatCol);
        let target = idx >= 0 && turnNodes?.[idx];
        if (target) {
          if (target.dataset?.zsPlaceholder === '1' && Z.turns?.hydrateTurnEl) {
            target = Z.turns.hydrateTurnEl(target) || target;
          }
          if (idx === 0 && sc) sc.scrollTop = 0;
          else target.scrollIntoView({ block: 'start' });
          Z.perf?.syncBidirectionalTurnWindow?.();
          updateMinimapLayout(false);
          target.classList.add('is-nav-highlight');
          setTimeout(() => target.classList.remove('is-nav-highlight'), 950);
        }
      } else {
        updateMinimapLayout(false);
      }
    };
    root.addEventListener('pointerup', finishDrag);
    root.addEventListener('pointercancel', finishDrag);

    root.addEventListener('wheel', (e) => {
      const sc = Z.uiRefs?.scroller;
      if (!sc) return;
      e.preventDefault();
      sc.scrollTop += e.deltaY;
    }, { passive: false });

    root.addEventListener('pointerleave', () => {
      minimap.hoverIdx = -1;
      tip.classList.remove('visible');
      drawMinimapCanvas(minimap.lastVisStart, minimap.lastVisEnd);
    });
  }

  Z.on('theme:changed', scheduleMinimapUpdate);
  Z.on('chat:rendered', () => requestAnimationFrame(() => updateMinimapLayout(true)));
  Z.on('minimap:schedule', scheduleMinimapUpdate);

  Z.minimap = {
    state: minimap,
    scheduleUpdate: scheduleMinimapUpdate,
    updateLayout: updateMinimapLayout,
    initEvents: initMinimapEvents,
  };
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 05_minimap.js <<<<<<<<<<<<<<<<<<<<


