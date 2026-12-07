// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 03_rpc_engine.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 03: ZERO-SITE RPC ДВИЖОК (Ey + AA + WAA прогрев + снос Google DOM) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('03_rpc_engine', { name: 'Google AI Studio Direct RPC' })) return;

  const { uid } = Z.dom;

  const state = {
    ns: null,
    ey: null,
    aa: null,
    eyProp: 'F',
    urlProp: 'H',
    baseUrl: 'https://alkalimakersuite-pa.clients6.google.com',
    fyCls: null,
    reqCls: null,
    waaTokenFn: null,
    waaKey: '',
    zaFn: null,
    aaCls: null,
    listModelsFn: null,
    listModelsKey: '',
    lmReqCls: null,
    qmFn: null,
    modelProtoCls: null,
    modelProtos: new Map(),
    countTokensFn: null,
    ctClientProp: '',
    ctTypeKey: '',
    ctDriveKey: '',
    ctImgInlineKey: '',
    ctFileInlineKey: '',
    ctAudInlineKey: '',
    ctYtObjKey: '',
    ctYtStartKey: '',
    ctYtEndKey: '',
    ctBytesKey: '',
    ctDriveKeySet: false,
    ctYtMetaKeysSet: false,
    genAccessTokenFn: null,
    genAccessTokenReqFn: null,
    driveToken: '',
    driveTokenExpTs: 0,
    accountInfo: null,
    sttFn: null,
    sttKey: '',
    modelsFetched: false,
    liveFy: null,
    models: [],
    imageModels: [],
    waaReady: false,
    siteWiped: false,
    warmupTimer: null,
    warmupBaseLen: 0,
    activeStreams: new Map(), // chatId -> { stream, modelMsg, cancelled }
    unreadReadyChats: new Set(),
    isGenerating: false,
    statusText: 'Connecting RPC...',
    statusTone: 'wait',
    errorText: '',
    uxFyProp: '',
    uxAaProp: '',
    toolCls: null,
    codeExecToolIdx: null,
  };

  let hookScanTimer = null;
  let lastNsLen = 0;

  function unwrapVal(x) {
    if (Array.isArray(x)) return x;
    if (x && typeof x === 'object') return Object.values(x).find(Array.isArray) || null;
    return null;
  }

  function escRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function sliceSwitchCase(src, label) {
    const marker = `case "${label}":`;
    const idx = src.indexOf(marker);
    if (idx < 0) return '';
    const start = idx + marker.length;
    const rest = src.slice(start);
    const nextCase = rest.search(/\bcase\s+"|\bdefault\s*:/);
    return nextCase >= 0 ? rest.slice(0, nextCase) : rest;
  }

  function findFyRpcMethod(endpointSuffix) {
    const proto = state.fyCls?.prototype || (state.liveFy && Object.getPrototypeOf(state.liveFy));
    if (!proto) return null;
    const needle = `MakerSuiteService/${endpointSuffix}`;
    for (const pm of Object.getOwnPropertyNames(proto)) {
      if (pm === 'constructor') continue;
      try {
        const fn = proto[pm];
        const orig = (typeof fn === 'function' && (fn.__zeroOrig || fn.__aisZeroOrigFn || fn)) || null;
        if (typeof orig === 'function' && Function.prototype.toString.call(orig).includes(needle)) {
          return { name: pm, fn };
        }
      } catch (_) {}
    }
    return null;
  }

  function getAaReadyPromise(aa) {
    if (!aa) return null;
    if (aa.J && typeof aa.J.then === 'function') return aa.J;
    return Object.values(aa).find(v => v && typeof v.then === 'function') || null;
  }

  function findNsKey(ns, target) {
    if (!ns || !target) return '';
    const keys = Object.keys(ns);
    for (let i = 0; i < keys.length; i++) {
      if (ns[keys[i]] === target) return keys[i];
    }
    return '';
  }

  function extractDiProps(src, fyKey, aaKey) {
    const fyRe = new RegExp(`this\\.([\\w$]+)\\s*=\\s*(?:_\\.[\\w$]+)\\(_\\.${escRe(fyKey)}(?:\\s*,|\\))`);
    const aaRe = new RegExp(`this\\.([\\w$]+)\\s*=\\s*(?:_\\.[\\w$]+)\\(_\\.${escRe(aaKey)}(?:\\s*,|\\))`);
    const mf = src.match(fyRe);
    const ma = src.match(aaRe);
    if (!mf || !ma) return null;
    return { fyProp: mf[1], aaProp: ma[1] };
  }

  function resolveSttProps(ns, force = false) {
    if (!ns) return false;
    if (!force && state.uxFyProp && state.uxAaProp) return true;
    const fyCtor = state.fyCls || (state.liveFy && state.liveFy.constructor);
    const aaCtor = (state.aa && state.aa.constructor) || state.aaCls;
    const fyKey = findNsKey(ns, fyCtor);
    const aaKey = findNsKey(ns, aaCtor);
    if (!fyKey || !aaKey) return false;

    const fyNeedle = `_.${fyKey}`;
    const aaNeedle = `_.${aaKey}`;
    const keys = Object.keys(ns);

    // 1. Точный поиск через вызывающий класс STT-функции (например _.KX -> _.IFf(a.ia, b) -> this.ia = _.m(_.JX))
    let traced = null;
    if (state.sttKey) {
      const sttCallRe = new RegExp(`(?:_\\.)?${escRe(state.sttKey)}\\((?:this|[\\w$]+)\\.([\\w$]+)\\s*,`);
      for (let i = 0; i < keys.length && !traced; i++) {
        const k = keys[i];
        const fn = ns[k];
        if (typeof fn !== 'function') continue;
        let callerSrc = '';
        try { callerSrc = Function.prototype.toString.call(fn); } catch (_) { continue; }
        const cm = callerSrc.match(sttCallRe);
        if (!cm) continue;
        const holderProp = cm[1];
        const holderRe = new RegExp(`this\\.${escRe(holderProp)}\\s*=\\s*_\\.[\\w$]+\\(_\\.([\\w$]+)`);
        for (let j = 0; j < keys.length && !traced; j++) {
          const cf = ns[keys[j]];
          if (typeof cf !== 'function') continue;
          let cSrc = '';
          try { cSrc = Function.prototype.toString.call(cf); } catch (_) { continue; }
          if (!cSrc.includes(`this.${holderProp}=`)) continue;
          const hm = cSrc.match(holderRe);
          if (!hm || typeof ns[hm[1]] !== 'function') continue;
          let hSrc = '';
          try { hSrc = Function.prototype.toString.call(ns[hm[1]]); } catch (_) { continue; }
          if (hSrc.includes(fyNeedle) && hSrc.includes(aaNeedle)) {
            traced = extractDiProps(hSrc, fyKey, aaKey);
          }
        }
      }
    }

    // 2. Эвристический фоллбэк: минимальный DI-класс без привязки к имени _.m
    let best = traced ? { fyProp: traced.fyProp, aaProp: traced.aaProp, score: -1 } : null;
    if (!best) {
      for (let i = 0; i < keys.length; i++) {
        const fn = ns[keys[i]];
        if (typeof fn !== 'function') continue;
        let s = '';
        try { s = Function.prototype.toString.call(fn); } catch (_) { continue; }
        if (!s.includes(fyNeedle) || !s.includes(aaNeedle)) continue;
        if (s.includes('extends') || s.includes('_.N(')) continue;
        const props = extractDiProps(s, fyKey, aaKey);
        if (!props) continue;
        const injectCalls = (s.match(/_\.[\w$]+\(_\./g) || []).length;
        const isMinimal = injectCalls === 2 && !s.includes('new ');
        if (!isMinimal && s.length >= 220) continue;
        const score = (isMinimal ? 0 : 1000) + s.length;
        if (!best || score < best.score) {
          best = { score, fyProp: props.fyProp, aaProp: props.aaProp };
          if (isMinimal && s.length < 95) break;
        }
      }
    }

    if (!best) return false;
    state.uxFyProp = best.fyProp;
    state.uxAaProp = best.aaProp;
    const cache = window.__aisZeroRpcCache || (window.__aisZeroRpcCache = {});
    cache.uxFyProp = best.fyProp;
    cache.uxAaProp = best.aaProp;
    return true;
  }

  function scanNs(ns) {
    if (!ns || typeof ns !== 'object') return;
    state.ns = ns;
    const keys = Object.keys(ns);
    if (keys.length === lastNsLen && state.ey && state.aa && state.fyCls && state.reqCls &&
        state.waaTokenFn && state.zaFn && state.listModelsFn && state.lmReqCls &&
        state.countTokensFn && state.ctClientProp && state.ctTypeKey &&
        state.ctDriveKeySet && state.ctYtMetaKeysSet &&
        state.qmFn && state.modelProtoCls && state.sttFn &&
        state.uxFyProp && state.uxAaProp) {
      return;
    }
    lastNsLen = keys.length;

    const extractInlinePair = (seg) => {
      if (!seg) return [];
      const out = [];
      const re1 = /\([\w$]+\s*=\s*[\w$]+\.([\w$]+)\)\s*==\s*null\s*\?\s*[^:]+\s*:\s*[\w$]+\.([\w$]+)\)/g;
      const re2 = /\(([\w$]+)\s*=\s*[\w$]+\.([\w$]+)\)\s*!=\s*null\s*&&\s*\1\.([\w$]+)/g;
      for (const m of seg.matchAll(re1)) out.push([m[1], m[2]]);
      if (!out.length) {
        for (const m of seg.matchAll(re2)) out.push([m[2], m[3]]);
      }
      return out;
    };

    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const fn = ns[k];
      if (typeof fn !== 'function') continue;
      let s = '';
      try { s = Function.prototype.toString.call(fn); } catch (_) { continue; }

      if (!state.waaTokenFn && s.includes('.snapshot({') && s.length < 350) {
        state.waaTokenFn = fn;
        state.waaKey = k;
      }
      if (!state.listModelsFn && s.includes('MakerSuiteService/ListModels')) {
        state.listModelsFn = fn;
        state.listModelsKey = k;
      }
      if ((!state.countTokensFn || !state.ctClientProp || !state.ctTypeKey) && s.length < 900 && s.includes('.setModel(') && s.includes('"youtube"') && s.includes('thought')) {
        state.countTokensFn = fn;
        const mCli = s.match(/yield\s+[\w$]+\([\w$]+\.([\w$]+)\s*,/);
        if (mCli) state.ctClientProp = mCli[1];
        const mType = s.match(/\.has\([\w$]+\.([\w$]+)\)/);
        if (mType) state.ctTypeKey = mType[1];
      }
      if (!state.ctDriveKeySet && s.includes('case "image":') && s.includes('case "file":') && s.includes('.setText(')) {
        if (!state.ctTypeKey) {
          const mSwType = s.match(/switch\([\w$]+\.([\w$]+)\)\{case\s+"/);
          if (mSwType) state.ctTypeKey = mSwType[1];
        }
        const imgSeg = sliceSwitchCase(s, 'image');
        const fileSeg = sliceSwitchCase(s, 'file');
        const ytSeg = sliceSwitchCase(s, 'youtube');
        const audSeg = sliceSwitchCase(s, 'audio');

        let gotImgInline = false;
        for (const [objK, valK] of extractInlinePair(imgSeg)) {
          if (valK === 'id') {
            state.ctDriveKey = objK;
          } else if (!gotImgInline) {
            state.ctImgInlineKey = objK;
            state.ctBytesKey = valK;
            gotImgInline = true;
          }
        }
        for (const [objK, valK] of extractInlinePair(fileSeg)) {
          if (valK === 'id') {
            state.ctDriveKey = state.ctDriveKey || objK;
          } else if (objK !== state.ctDriveKey) {
            state.ctFileInlineKey = objK;
            if (!state.ctBytesKey) state.ctBytesKey = valK;
            break;
          }
        }
        const mYt = ytSeg.match(/\(([\w$]+)\s*=\s*[\w$]+\.([\w$]+)\)\s*==\s*null\s*\|\|\s*!\1\.videoId/)
          || ytSeg.match(/\(([\w$]+)\s*=\s*[\w$]+\.([\w$]+)\)\s*==\s*null\s*\?\s*[^:]+\s*:\s*\1\.videoId/)
          || ytSeg.match(/[\w$]+\.([\w$]+)\.videoId\b/);
        if (mYt) state.ctYtObjKey = mYt[2] || mYt[1];
        for (const [objK, valK] of extractInlinePair(audSeg)) {
          if (valK === 'id') {
            state.ctDriveKey = state.ctDriveKey || objK;
          } else if (objK !== state.ctDriveKey) {
            state.ctAudInlineKey = objK;
            if (!state.ctBytesKey) state.ctBytesKey = valK;
            break;
          }
        }
        if (state.ctDriveKey && state.ctImgInlineKey && state.ctFileInlineKey && state.ctBytesKey) {
          state.ctDriveKeySet = true;
        }
      }
      if (!state.ctYtMetaKeysSet && s.length < 4500 && s.includes('.videoId===') && s.includes('.fps')) {
        const vPos = s.indexOf('.videoId===');
        const tailSeg = vPos >= 0 ? s.slice(vPos, vPos + 280) : s;
        const colonPos = tailSeg.indexOf(':');
        const eqClause = colonPos >= 0 ? tailSeg.slice(0, colonPos) : tailSeg;
        const eqProps = [];
        const skipProps = new Set(['videoId', 'fps', 'mediaProcessing', 'displayName']);
        for (const mEq of eqClause.matchAll(/([\w$]+)\.([\w$]+)===(?!\1\b)[\w$]+\.\2\b/g)) {
          const prop = mEq[2];
          if (!skipProps.has(prop) && !eqProps.includes(prop)) eqProps.push(prop);
        }
        if (eqProps.length >= 2) {
          state.ctYtStartKey = eqProps[0];
          state.ctYtEndKey = eqProps[1];
          state.ctYtMetaKeysSet = true;
        }
      }
      if (!state.genAccessTokenFn && s.includes('MakerSuiteService/GenerateAccessToken')) {
        state.genAccessTokenFn = fn;
      }
      if (!state.genAccessTokenReqFn && s.length < 180 && s.includes('"users/me"')) {
        state.genAccessTokenReqFn = fn;
      }
      if (!state.sttFn && (s.includes('ERROR_NO_AUDIO') || s.includes('MakerSuiteService/GeminiSpeechToText'))) {
        state.sttFn = fn;
        state.sttKey = k;
      }
      if (state.listModelsKey && (!state.qmFn || !state.modelProtoCls) && s.includes(state.listModelsKey + '(') && fn.prototype) {
        for (const pm of Object.getOwnPropertyNames(fn.prototype)) {
          if (pm === 'constructor') continue;
          let ms = '';
          try { ms = typeof fn.prototype[pm] === 'function' ? Function.prototype.toString.call(fn.prototype[pm]) : ''; } catch (_) {}
          const mq = ms.match(/(?:_\.)?([\w$]+)\([^,]+,\s*(?:_\.)?([\w$]+),\s*1\)/);
          if (mq && typeof ns[mq[1]] === 'function' && typeof ns[mq[2]] === 'function') {
            state.qmFn = ns[mq[1]];
            state.modelProtoCls = ns[mq[2]];
            break;
          }
        }
      }
      if (!state.reqCls && fn.prototype && typeof fn.prototype.setModel === 'function' &&
          typeof fn.prototype.setApiKey === 'function' && typeof fn.prototype.getModel === 'function' &&
          typeof fn.prototype.setPrompt !== 'function') {
        state.reqCls = fn;
      }
      if (!state.toolCls && fn.prototype && (
        typeof fn.prototype.setGoogleSearch === 'function' ||
        typeof fn.prototype.setCodeExecution === 'function'
      )) {
        state.toolCls = fn;
        try {
          const extractFieldIdx = (mFn) => {
            if (typeof mFn !== 'function') return null;
            const m = Function.prototype.toString.call(mFn).match(/\(\s*this\s*,\s*(\d+)\s*[,)]/);
            return m ? Number(m[1]) : null;
          };
          const gIdx = extractFieldIdx(fn.prototype.setGoogleSearch);
          const uIdx = extractFieldIdx(fn.prototype.setUrlContext);
          const cIdx = extractFieldIdx(fn.prototype.setCodeExecution);
          const offset = Number.isFinite(gIdx) ? (gIdx - 3) : (Number.isFinite(uIdx) ? (uIdx - 7) : 1);
          if (Number.isFinite(cIdx) && cIdx - offset >= 0) {
            state.codeExecToolIdx = cIdx - offset;
          }
        } catch (_) {}
      }
      if (!state.fyCls && fn.prototype && typeof fn.prototype.generateContent === 'function' && typeof fn.prototype.getModel === 'function') {
        try {
          const rawGc = fn.prototype.generateContent.__zeroOrig || fn.prototype.generateContent;
          const gcSrc = String(rawGc);
          if (gcSrc.includes('/GenerateContent')) {
            state.fyCls = fn;
            const gmGc = gcSrc.match(/this\.([\w$]+)\.serverStreaming\(\s*this\.([\w$]+)\s*\+/);
            if (gmGc) {
              state.eyProp = gmGc[1];
              state.urlProp = gmGc[2];
            }
          }
        } catch (_) {}
      }
      if (fn.prototype && typeof fn.prototype.getModel === 'function' && typeof fn.prototype.generateContent === 'function') {
        let gm = '';
        try { gm = String(fn.prototype.getModel.__zeroOrig || fn.prototype.getModel); } catch (_) {}
        const m = gm.match(/return\s+(?:_\.)?([\w$]+)\(this\.([\w$]+),\s*this\.([\w$]+)\+/);
        if (m && typeof ns[m[1]] === 'function' && !ns[m[1]].__zeroDy) {
          const dyFn = ns[m[1]].__zeroOrig || ns[m[1]];
          ns[m[1]] = function (ey, url) {
            if (ey && typeof url === 'string' && url.includes('alkalimakersuite-pa') && !state.ey) {
              state.ey = ey;
              state.eyProp = m[2];
              state.urlProp = m[3];
              state.baseUrl = url.split('/$rpc/')[0];
              onTransportCaptured();
            }
            return dyFn.apply(this, arguments);
          };
          ns[m[1]].__zeroDy = true;
          ns[m[1]].__zeroOrig = dyFn;
        }
        if (typeof fn.prototype.generateContent === 'function' && !fn.prototype.generateContent.__zeroGcWrap) {
          const origGc = fn.prototype.generateContent.__zeroOrig || fn.prototype.generateContent;
          const wrappedGc = function () {
            const eyP = state.eyProp || 'F';
            const urlP = state.urlProp || 'H';
            if (this && this[eyP] && typeof this[urlP] === 'string' && this[urlP].includes('alkalimakersuite-pa') && !state.ey) {
              state.ey = this[eyP];
              state.eyProp = eyP;
              state.urlProp = urlP;
              state.baseUrl = this[urlP].split('/$rpc/')[0];
              onTransportCaptured();
            }
            return origGc.apply(this, arguments);
          };
          wrappedGc.__zeroGcWrap = true;
          wrappedGc.__zeroOrig = origGc;
          fn.prototype.generateContent = wrappedGc;
        }
      }
      if (fn.prototype && typeof fn.prototype.getMetadata === 'function' && typeof fn.prototype.initialize === 'function') {
        let ms = '';
        try { ms = String(fn.prototype.getMetadata.__zeroAaOrig || fn.prototype.getMetadata); } catch (_) {}
        if (ms.includes('X-Goog-Api-Key')) {
          if (!state.aaCls) state.aaCls = fn;
          if (!fn.prototype.initialize.__zeroAa) {
            const origInit = fn.prototype.initialize.__zeroAaOrig || fn.prototype.initialize;
            fn.prototype.initialize = function () {
              const first = !state.aa;
              state.aa = this;
              if (first) onTransportCaptured();
              return origInit.apply(this, arguments);
            };
            fn.prototype.initialize.__zeroAa = true;
            fn.prototype.initialize.__zeroAaOrig = origInit;
          }
          if (!fn.prototype.getMetadata.__zeroAaMeta) {
            const origMeta = fn.prototype.getMetadata.__zeroAaOrig || fn.prototype.getMetadata;
            fn.prototype.getMetadata = function () {
              if (!state.aa) {
                state.aa = this;
                onTransportCaptured();
              }
              return origMeta.apply(this, arguments);
            };
            fn.prototype.getMetadata.__zeroAaMeta = true;
            fn.prototype.getMetadata.__zeroAaOrig = origMeta;
          }
        }
      }
      if (!state.lmReqCls && fn.prototype) {
        for (const pm of Object.getOwnPropertyNames(fn.prototype)) {
          if (pm === 'constructor') continue;
          let ms = '';
          try { ms = typeof fn.prototype[pm] === 'function' ? Function.prototype.toString.call(fn.prototype[pm]) : ''; } catch (_) {}
          if ((state.listModelsKey && ms.includes(state.listModelsKey + '(')) || /\.resolve\(\)[\s\S]{0,80}\.entries\(\)/.test(ms)) {
            const matchLm = ms.match(/new\s+(?:_\.)?([\w$]+)/);
            if (matchLm && ns[matchLm[1]]) {
              state.lmReqCls = ns[matchLm[1]];
              break;
            }
          }
        }
      }
    }

    if (!state.lmReqCls && state.listModelsKey) {
      const callStr = state.listModelsKey + '(';
      for (let i = 0; i < keys.length; i++) {
        const fn = ns[keys[i]];
        if (typeof fn !== 'function') continue;
        const scan = (src) => {
          if (!src || !src.includes(callStr)) return false;
          const m = src.match(/new\s+(?:_\.)?([\w$]+)/);
          if (m && ns[m[1]]) { state.lmReqCls = ns[m[1]]; return true; }
          return false;
        };
        let s = '';
        try { s = Function.prototype.toString.call(fn); } catch (_) {}
        if (scan(s)) break;
        if (fn.prototype) {
          for (const pm of Object.getOwnPropertyNames(fn.prototype)) {
            if (pm === 'constructor') continue;
            let ms = '';
            try { ms = typeof fn.prototype[pm] === 'function' ? Function.prototype.toString.call(fn.prototype[pm]) : ''; } catch (_) {}
            if (scan(ms)) break;
          }
        }
        if (state.lmReqCls) break;
      }
    }

    if (!state.zaFn && state.waaKey) {
      const rx = new RegExp('yield\\s+(?:_\\.)?([\\w$]+)\\([^)]+\\)[^;]*;[\\s\\S]{0,40}yield\\s+(?:_\\.)?' + escRe(state.waaKey) + '\\(');
      for (let i = 0; i < keys.length; i++) {
        const fn = ns[keys[i]];
        if (typeof fn !== 'function') continue;
        const tryMatch = (src) => {
          if (!src || !src.includes('.generateContent(') || !src.includes(state.waaKey)) return false;
          const m = src.match(rx);
          if (m && typeof ns[m[1]] === 'function') { state.zaFn = ns[m[1]]; state.zaKey = m[1]; return true; }
          return false;
        };
        let s = '';
        try { s = Function.prototype.toString.call(fn); } catch (_) {}
        if (tryMatch(s)) break;
        if (fn.prototype) {
          for (const pm of Object.getOwnPropertyNames(fn.prototype)) {
            if (pm === 'constructor') continue;
            let ms = '';
            try { ms = typeof fn.prototype[pm] === 'function' ? Function.prototype.toString.call(fn.prototype[pm]) : ''; } catch (_) {}
            if (tryMatch(ms)) break;
          }
        }
        if (state.zaFn) break;
      }
    }
    if (!state.zaFn) {
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const fn = ns[k];
        if (typeof fn !== 'function') continue;
        let s = '';
        try { s = Function.prototype.toString.call(fn); } catch (_) { continue; }
        if (s.length < 2200 && s.includes('.join(') && s.includes('.flatMap(') && !s.includes('getInteraction(')) {
          state.zaFn = fn;
          state.zaKey = k;
          break;
        }
      }
    }
    if (!state.uxFyProp || !state.uxAaProp) resolveSttProps(ns);
    installFastChecksumWrappers(ns);
  }

  // ---------- Быстрый SHA-256 через WebCrypto (>256 KB, чанкование по 4M) ----------
  const FAST_HASH_THRESHOLD = 262144;
  const FAST_HASH_CHUNK = 4000000;
  let activeHashCap = null;
  let fastHashInstalled = false;

  async function computeFastSha256Hex(str) {
    if (!globalThis.crypto?.subtle?.digest) return null;
    const text = String(str ?? '');
    const len = text.length;
    let buf;
    if (len <= FAST_HASH_CHUNK) {
      buf = new TextEncoder().encode(text);
    } else {
      const parts = [];
      const encoder = new TextEncoder();
      let pos = 0;
      while (pos < len) {
        let end = Math.min(len, pos + FAST_HASH_CHUNK);
        if (end < len) {
          const code = text.charCodeAt(end - 1);
          if (code >= 0xD800 && code <= 0xDBFF) end++;
        }
        parts.push(encoder.encode(text.slice(pos, end)));
        pos = end;
        if (pos < len) {
          await new Promise((res) => {
            if (typeof MessageChannel === 'function') {
              const mc = new MessageChannel();
              mc.port1.onmessage = () => res();
              mc.port2.postMessage(null);
            } else {
              setTimeout(res, 0);
            }
          });
        }
      }
      buf = new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
    const u8 = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < u8.length; i++) hex += u8[i].toString(16).padStart(2, '0');
    return hex;
  }

  function installFastChecksumWrappers(ns) {
    if (!ns || typeof ns !== 'object') return false;
    if (fastHashInstalled && (!state.zaKey || ns[state.zaKey]?.__aisZeroFastHash)) return true;

    let jbKey = null;
    const targetKeys = [];
    for (const k of Object.keys(ns)) {
      let cur;
      try { cur = ns[k]; } catch (_) { continue; }
      if (typeof cur !== 'function') continue;
      const orig = cur.__aisZeroOrigFn || cur;
      let s = '';
      try { s = Function.prototype.toString.call(orig); } catch (_) { continue; }
      if (s.length > 2200) continue;
      const isVb = s.includes('.join(') && s.includes('.flatMap(') && /\.map\((?:_\.)?[\w$]+\)/.test(s);
      const isQvb = s.includes('.join(') && s.includes('getInteraction()') && s.includes('.flatMap(');
      if (isVb || isQvb) {
        const m = s.match(/return\s+(?:_\.)?([\w$]+)\([^)]*\.join\(/);
        if (m) {
          jbKey = m[1];
          targetKeys.push(k);
        }
      }
    }
    if (!jbKey || !targetKeys.length || typeof ns[jbKey] !== 'function') return false;

    const origJb = ns[jbKey].__aisZeroOrig || ns[jbKey];
    if (!ns[jbKey].__aisZeroFastHash) {
      const hookedJb = function (inputStr) {
        if (activeHashCap && typeof inputStr === 'string' && inputStr.length > FAST_HASH_THRESHOLD) {
          activeHashCap.str = inputStr;
          return '';
        }
        return origJb.apply(this, arguments);
      };
      hookedJb.__aisZeroFastHash = true;
      hookedJb.__aisZeroOrig = origJb;
      ns[jbKey] = hookedJb;
    }

    for (const tk of targetKeys) {
      const curFn = ns[tk];
      if (typeof curFn !== 'function') continue;
      const origFn = curFn.__aisZeroOrigFn || curFn;
      const wrapped = async function () {
        const cap = { str: null };
        const prev = activeHashCap;
        activeHashCap = cap;
        let p;
        try {
          p = origFn.apply(this, arguments);
        } finally {
          activeHashCap = prev;
        }
        if (cap.str !== null) {
          const s = cap.str;
          cap.str = null;
          try {
            const hex = await computeFastSha256Hex(s);
            if (hex) return hex;
          } catch (_) {}
          return origJb(s);
        }
        return await p;
      };
      wrapped.__aisZeroFastHash = true;
      wrapped.__aisZeroOrigFn = origFn;
      ns[tk] = wrapped;
      if (state.zaKey === tk || state.zaFn === curFn || state.zaFn === origFn) {
        state.zaKey = tk;
        state.zaFn = wrapped;
      }
    }
    fastHashInstalled = true;
    state.fastHashInfo = `${jbKey}:${targetKeys.join(',')}`;
    return true;
  }

  function installNsTrap() {
    const cache = window.__aisZeroRpcCache || (window.__aisZeroRpcCache = {});
    const tryRestoreCache = () => {
      if (cache.ey && !state.ey) {
        state.ey = cache.ey;
        state.eyProp = cache.eyProp || state.eyProp;
        state.urlProp = cache.urlProp || state.urlProp;
        state.baseUrl = cache.baseUrl || state.baseUrl;
      }
      if (cache.aa && !state.aa) state.aa = cache.aa;
      if (cache.uxFyProp && !state.uxFyProp) state.uxFyProp = cache.uxFyProp;
      if (cache.uxAaProp && !state.uxAaProp) state.uxAaProp = cache.uxAaProp;
      if (state.ey && state.aa) onTransportCaptured();
    };
    const existing = window.default_MakerSuite || window.__ais?.getNs?.();
    if (existing) scanNs(existing);
    tryRestoreCache();
    try {
      const desc = Object.getOwnPropertyDescriptor(window, 'default_MakerSuite');
      if (!desc || desc.configurable !== false) {
        let cur = existing || undefined;
        Object.defineProperty(window, 'default_MakerSuite', {
          configurable: true,
          enumerable: true,
          get() { if (cur) scanNs(cur); return cur; },
          set(v) { cur = v; if (cur) scanNs(cur); },
        });
      }
    } catch (_) {}

    hookScanTimer = setInterval(() => {
      const ns = window.default_MakerSuite || window.__ais?.getNs?.();
      if (ns) scanNs(ns);
      tryRestoreCache();
      recoverLiveInstancesFromAngular();
      if (state.liveFy && state.listModelsFn && state.lmReqCls && !state.modelsFetched) fetchModels();
      if (state.ey && state.aa && state.fyCls && state.reqCls && state.waaTokenFn && state.zaFn &&
          state.listModelsFn && state.lmReqCls && state.modelsFetched &&
          state.countTokensFn && state.ctClientProp && state.ctTypeKey &&
          state.ctDriveKeySet && state.ctYtMetaKeysSet &&
          state.qmFn && state.modelProtoCls && state.sttFn &&
          state.uxFyProp && state.uxAaProp) {
        clearInterval(hookScanTimer);
        hookScanTimer = null;
      }
    }, 50);
  }

  let lastNgRecoverTs = 0;
  function recoverLiveInstancesFromAngular() {
    if ((state.aa && state.ey) || state.siteWiped) return false;
    if (!state.aaCls && !state.fyCls) return false;
    const now = performance.now();
    if (now - lastNgRecoverTs < 200) return false;
    lastNgRecoverTs = now;

    const queue = [];
    try {
      if (typeof window.getAllAngularTestabilities === 'function') {
        const ts = window.getAllAngularTestabilities();
        if (Array.isArray(ts)) queue.push(...ts);
      }
    } catch (_) {}
    if (!queue.length) return false;

    const seen = new WeakSet();
    let head = 0;
    let visits = 0;
    let foundNew = false;
    while (head < queue.length && visits < 8000 && (!state.aa || !state.ey)) {
      const o = queue[head++];
      if (!o || typeof o !== 'object' || seen.has(o)) continue;
      seen.add(o);
      visits++;

      if (!state.aa && state.aaCls && (o instanceof state.aaCls)) {
        state.aa = o;
        foundNew = true;
      }
      if (!state.ey && state.fyCls && (o instanceof state.fyCls)) {
        const eyP = state.eyProp || 'F';
        const urlP = state.urlProp || 'H';
        if (o[eyP] && typeof o[urlP] === 'string' && o[urlP].includes('alkalimakersuite-pa')) {
          state.ey = o[eyP];
          state.eyProp = eyP;
          state.urlProp = urlP;
          state.baseUrl = o[urlP].split('/$rpc/')[0];
          foundNew = true;
        }
      }

      if (Array.isArray(o)) {
        for (let i = 0; i < o.length; i++) {
          const v = o[i];
          if (v && typeof v === 'object' && !(v instanceof Node) && !seen.has(v)) queue.push(v);
        }
        continue;
      }
      if (o instanceof Map || o instanceof Set) {
        for (const v of o.values()) {
          if (v && typeof v === 'object' && !(v instanceof Node) && !seen.has(v)) queue.push(v);
        }
        continue;
      }
      let keys;
      try { keys = Object.keys(o); } catch (_) { continue; }
      for (let i = 0; i < keys.length && i < 140; i++) {
        const k = keys[i];
        if (k === 'window' || k === 'self' || k === 'parent' || k === 'top' || k === 'document' || k === 'ownerDocument') continue;
        let v;
        try { v = o[k]; } catch (_) { continue; }
        if (v && typeof v === 'object' && !(v instanceof Node) && !seen.has(v)) queue.push(v);
      }
    }

    if (foundNew && state.ey && state.aa) {
      onTransportCaptured();
    }
    return foundNew;
  }

  function buildLiveFy() {
    if (state.liveFy) return state.liveFy;
    if (!state.fyCls || !state.ey) return null;
    const cache = window.__aisZeroRpcCache || (window.__aisZeroRpcCache = {});
    cache.ey = state.ey;
    cache.eyProp = state.eyProp;
    cache.urlProp = state.urlProp;
    cache.baseUrl = state.baseUrl;
    if (state.aa) cache.aa = state.aa;
    if (state.uxFyProp) cache.uxFyProp = state.uxFyProp;
    if (state.uxAaProp) cache.uxAaProp = state.uxAaProp;
    const fy = Object.create(state.fyCls.prototype);
    fy[state.eyProp] = state.ey;
    fy[state.urlProp] = state.baseUrl;
    state.liveFy = fy;
    return fy;
  }

  let transportTriggered = false;
  function onTransportCaptured() {
    if (transportTriggered || !state.ey || !state.aa) return;
    const ns = window.default_MakerSuite || window.__ais?.getNs?.();
    if (ns) scanNs(ns);
    if (!state.fyCls || !state.reqCls || !state.waaTokenFn || !state.zaFn) {
      setTimeout(onTransportCaptured, 80);
      return;
    }
    transportTriggered = true;
    buildLiveFy();
    fetchModels();
    startWaaWarmupMonitor();
  }

  const THINKING_LEVEL_LABELS = {
    6: 'None',
    4: 'Minimal',
    1: 'Low',
    2: 'Medium',
    3: 'High',
    5: 'Extra High',
  };

  function getModelMeta(modelId) {
    const id = modelId || Z.db?.store?.prefs?.modelId;
    return state.models.find(m => m.id === id) || null;
  }

  function getModelDisplayName(modelId) {
    const meta = getModelMeta(modelId);
    if (meta && meta.name) return meta.name;
    return String(modelId || 'Model').replace(/^models\//, '');
  }

  function getEffectiveThinkingLevel(modelId) {
    const prefs = Z.db?.store?.prefs;
    const meta = getModelMeta(modelId);
    const allowed = Array.isArray(meta?.thinkingLevels) ? meta.thinkingLevels : [];
    const byModel = prefs?.thinkingLevelsByModel;
    const saved = byModel && typeof byModel === 'object' ? byModel[modelId] : null;
    if (allowed.length) {
      if (saved && allowed.includes(saved)) return saved;
      if (prefs?.thinkingLevel && allowed.includes(prefs.thinkingLevel)) return prefs.thinkingLevel;
      if (meta.defaultThinkingLevel && allowed.includes(meta.defaultThinkingLevel)) return meta.defaultThinkingLevel;
      return allowed[0];
    }
    return saved ?? prefs?.thinkingLevel ?? null;
  }

  function setThinkingLevelForModel(modelId, level) {
    const prefs = Z.db?.store?.prefs;
    if (!prefs) return;
    const num = Number(level);
    if (!Number.isFinite(num)) return;
    if (!prefs.thinkingLevelsByModel || typeof prefs.thinkingLevelsByModel !== 'object') {
      prefs.thinkingLevelsByModel = {};
    }
    prefs.thinkingLevelsByModel[modelId] = num;
    prefs.thinkingLevel = num;
    Z.db.markPrefsDirty(true);
  }

  async function fetchModels() {
    if (state.modelsFetched || !state.liveFy || !state.listModelsFn || !state.lmReqCls) return;
    state.modelsFetched = true;
    try {
      const resp = await state.listModelsFn(state.liveFy, new state.lmReqCls());
      if (state.qmFn && state.modelProtoCls) {
        try {
          const protos = state.qmFn(resp, state.modelProtoCls, 1);
          if (Array.isArray(protos)) {
            state.modelProtos.clear();
            for (const p of protos) {
              const nm = typeof p?.getName === 'function' ? p.getName() : (unwrapVal(p)?.[0] || '');
              if (typeof nm === 'string' && nm) state.modelProtos.set(nm, p);
            }
          }
        } catch (_) {}
      }
      const parsed = JSON.parse(JSON.stringify(resp));
      const rootArr = unwrapVal(parsed) || [];
      const rawList = unwrapVal(rootArr[0]) || [];
      const out = [];
      const imgOut = [];
      const ttsOut = [];
      for (const item of rawList) {
        const a = unwrapVal(item);
        if (!Array.isArray(a) || typeof a[0] !== 'string') continue;
        const methods = Array.isArray(a[7]) ? a[7] : [];
        if (!methods.includes('generateContent')) continue;

        const cats = Array.isArray(a[74]) ? a[74] : [];
        const thSpec = Array.isArray(a[71]) ? a[71] : null;
        const rawLevels = Array.isArray(thSpec?.[6]) ? thSpec[6].filter(x => typeof x === 'number') : [];
        const defLevel = typeof thSpec?.[5] === 'number' ? thSpec[5] : (rawLevels[0] ?? null);
        if (defLevel && rawLevels.length && !rawLevels.includes(defLevel)) rawLevels.push(defLevel);

        if (/-tts\b/i.test(a[0]) && !/transcribe/i.test(a[0])) {
          ttsOut.push({
            id: a[0],
            name: a[3] || a[0].replace(/^models\//, ''),
          });
        }

        if (
          cats.includes(15)
          && !/robotics|tts|transcribe|live|decision|embedding/i.test(a[0])
        ) {
          imgOut.push({
            id: a[0],
            name: a[3] || a[0].replace(/^models\//, ''),
            defaultTemp: typeof a[8] === 'number' ? a[8] : 1,
            defaultTopP: typeof a[9] === 'number' ? a[9] : 0.95,
            thinkingLevels: rawLevels,
            defaultThinkingLevel: defLevel,
            thinkingSpec: thSpec,
            cats,
          });
        }

        // Текстовые Gemini- и Gemma-модели (категория 17 для Gemini и категория 3 для Gemma, без audio/image/music/live/agents/robotics)
        const isGeminiId = /^models\/gemini-/i.test(a[0]);
        const isGemmaId = /^models\/gemma-/i.test(a[0]);
        if (!isGeminiId && !isGemmaId) continue;
        if (!isGemmaId && !cats.includes(17)) continue;
        if (cats.some(c => c === 13 || c === 14 || c === 15 || c === 16 || c === 18 || c === 19)) continue;
        if (a[27] === 1) continue;
        if (/robotics|tts|transcribe|image|live|decision|embedding/i.test(a[0])) continue;

        out.push({
          id: a[0],
          name: a[3] || a[0].replace(/^models\//, ''),
          defaultTemp: typeof a[8] === 'number' ? a[8] : 1,
          defaultTopP: typeof a[9] === 'number' ? a[9] : 0.95,
          inputTokenLimit: (typeof a[5] === 'number' && a[5] > 0) ? a[5] : 1048576,
          maxOutTokens: typeof a[6] === 'number' ? a[6] : 65536,
          thinkingLevels: rawLevels,
          defaultThinkingLevel: defLevel,
          supportsMediaRes: modelProtoHasCap(state.modelProtos.get(a[0]), 43) || modelProtoHasCap(a, 43),
        });
      }
      if (imgOut.length) {
        state.imageModels = imgOut;
        Z.emit('imageModels:loaded', imgOut);
      }
      if (ttsOut.length) {
        state.ttsModels = ttsOut;
        Z.emit('ttsModels:loaded', ttsOut);
      }
      if (out.length) {
        state.models = out;
        const prefs = Z.db?.store?.prefs;
        if (prefs && !out.some(m => m.id === prefs.modelId)) {
          const fallback = out.find(m => m.id === 'models/gemini-3.5-flash-lite')
            || out.find(m => /flash-lite|flash/i.test(m.id))
            || out[0];
          prefs.modelId = fallback.id;
          Z.db.markPrefsDirty(true);
        }
        Z.emit('models:loaded', out);
        Z.emit('rpc:status');
      }
    } catch (e) {
      state.modelsFetched = false;
      state.errorText = 'ListModels: ' + String(e?.message || e);
      Z.emit('rpc:status');
    }
  }

  function readPageAccountInfo(scanDom = false) {
    const prev = state.accountInfo || {};
    let email = prev.email || '';
    let gaiaId = prev.gaiaId || '';
    let uIndex = prev.uIndex || '';
    let avatarUrl = prev.avatarUrl || '';

    const urlMatch = location.pathname.match(/^\/u\/(\d+)(?:\/|$)/);
    if (urlMatch) uIndex = urlMatch[1];

    if (!email || !uIndex || !gaiaId) {
      try {
        for (const s of document.scripts) {
          if (s.src) continue;
          const txt = s.textContent || '';
          if (!txt || (!txt.includes('"oPEP7c"') && !txt.includes('"CmfRSc"'))) continue;
          const parsed = JSON.parse(txt);
          if (parsed && typeof parsed === 'object') {
            if (!email && typeof parsed.oPEP7c === 'string' && parsed.oPEP7c.includes('@')) {
              email = parsed.oPEP7c.trim();
            }
            if (!uIndex && (typeof parsed.CmfRSc === 'string' || typeof parsed.HiPsbb === 'number')) {
              const rawU = String(parsed.CmfRSc ?? parsed.HiPsbb ?? '').trim();
              if (/^\d+$/.test(rawU)) uIndex = rawU;
            }
            if (!gaiaId && typeof parsed.S06Grb === 'string') {
              gaiaId = parsed.S06Grb.trim();
            }
            if (email) break;
          }
        }
      } catch (_) {}
    }

    if (scanDom && !avatarUrl) {
      try {
        const imgs = document.querySelectorAll('app-root img[src*="googleusercontent.com"], ms-app img[src*="googleusercontent.com"]');
        for (const img of imgs) {
          const src = img.getAttribute('src') || '';
          if (src && !src.includes('productlogos')) {
            avatarUrl = src;
            break;
          }
        }
      } catch (_) {}
    }

    state.accountInfo = {
      email,
      gaiaId,
      uIndex: uIndex || '0',
      avatarUrl,
    };
    return state.accountInfo;
  }

  function getAccountInfo() {
    if (!state.accountInfo || !state.accountInfo.email) return readPageAccountInfo(false);
    return state.accountInfo;
  }

  function buildSwitchAccountUrl() {
    const info = getAccountInfo();
    const idx = info?.uIndex || '0';
    const contUrl = `${location.origin}/u/${idx}/prompts/new_chat`;
    return `https://accounts.google.com/v3/signin/accountchooser?continue=${encodeURIComponent(contUrl)}&faa=1&flowName=GlifWebSignIn&flowEntry=AccountChooser`;
  }

  function wipeOriginalSite() {
    readPageAccountInfo(true);
    document.querySelectorAll(
      'app-root, ms-app, body > .cdk-overlay-container, style:not(#__zero_css), link[rel="stylesheet"]:not(#__zero_fonts_css):not([href*="fonts.googleapis.com"])'
    ).forEach(el => el.remove());
    state.siteWiped = true;
    Z.emit('account:updated', state.accountInfo);
    Z.emit('rpc:status');
  }

  async function startWaaWarmupMonitor() {
    state.statusTone = 'wait';
    state.statusText = 'Warming up WAA...';
    Z.emit('rpc:status');
    try {
      const aaReady = getAaReadyPromise(state.aa);
      if (aaReady) await aaReady;
    } catch (_) {}

    const dummyHash = '00'.repeat(32);
    const t0 = performance.now();
    const check = async () => {
      if (state.waaReady) return;
      try {
        const tok = await state.waaTokenFn(state.aa, dummyHash);
        const len = String(tok || '').length;
        if (!state.warmupBaseLen && len > 0) state.warmupBaseLen = len;
        const elapsed = performance.now() - t0;
        if ((state.warmupBaseLen > 0 && len >= state.warmupBaseLen + 45) || (elapsed > 6000 && len > 1530) || elapsed > 8500) {
          state.waaReady = true;
          state.errorText = '';
          wipeOriginalSite();
          state.statusTone = 'ok';
          state.statusText = `Ready · WAA ${len}b`;
          Z.emit('rpc:status');
          return;
        }
        state.statusText = `Warming up WAA ${Math.round(elapsed / 100) / 10}s (${len}b)`;
        Z.emit('rpc:status');
      } catch (_) {}
      state.warmupTimer = setTimeout(check, 350);
    };
    check();
  }

  const BLOCK_FINISH_REASONS = new Set([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  const BLOCK_REASON_LABELS = new Map([
    [0, 'UNSPECIFIED'],
    [3, 'SAFETY'],
    [4, 'RECITATION'],
    [5, 'OTHER (CONTENT_FILTER)'],
    [6, 'UNSUPPORTED_LANGUAGE'],
    [7, 'BLOCKLIST'],
    [8, 'PROHIBITED_CONTENT'],
    [9, 'SPII'],
    [10, 'MALFORMED_FUNCTION_CALL'],
    [11, 'IMAGE_SAFETY'],
    [12, 'UNEXPECTED_TOOL_CALL'],
    [13, 'TOOL_LIMIT_REACHED'],
    [14, 'IMAGE_PROHIBITED_CONTENT'],
    [15, 'MODEL_ARMOR'],
    [16, 'NO_IMAGE_GENERATED'],
    [17, 'IMAGE_RECITATION'],
    [18, 'MISSING_THOUGHT_SIGNATURE'],
    [19, 'MALFORMED_RESPONSE'],
  ]);
  const PROMPT_FEEDBACK_BLOCK_MAP = new Map([
    [1, 3],  // SAFETY
    [2, 5],  // OTHER
    [3, 7],  // BLOCKLIST
    [4, 8],  // PROHIBITED_CONTENT
    [5, 11], // IMAGE_SAFETY
    [6, 15], // MODEL_ARMOR
  ]);

  function isPolicyErrorMessage(msg) {
    return typeof msg === 'string' && /safety|prohibited|blocked|policy|sensitive|copyright|model[_ ]?armor|recitation|blocklist|spii|cannot be submitted|could not be submitted/i.test(msg);
  }

  function inferFinishReasonFromText(msg) {
    const s = String(msg || '');
    if (/model[_ ]?armor/i.test(s)) return 15;
    if (/prohibited/i.test(s)) return 8;
    if (/recitation|copyright/i.test(s)) return 4;
    if (/blocklist/i.test(s)) return 7;
    if (/spii/i.test(s)) return 9;
    if (/safety/i.test(s)) return 3;
    return 8;
  }

  function extractSafetyRatingsFromContainer(container) {
    const out = [];
    if (!container) return out;
    const scanArr = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const unwrapped = unwrapVal(item);
          if (unwrapped) {
            const cat = Number(item.category ?? item.harmCategory ?? unwrapped[2] ?? unwrapped[0] ?? 0);
            const prob = Number(item.probability ?? item.prob ?? unwrapped[3] ?? unwrapped[1] ?? 0);
            if (cat > 0 && prob >= 1 && prob <= 4) {
              out.push({ category: cat, probability: prob, blocked: Boolean(item.blocked || unwrapped[0] === true) });
            }
          } else {
            const cat = Number(item.category ?? item.harmCategory ?? 0);
            const prob = Number(item.probability ?? item.prob ?? 0);
            if (cat > 0 && prob >= 1 && prob <= 4) {
              out.push({ category: cat, probability: prob, blocked: Boolean(item.blocked) });
            }
          }
          continue;
        }
        if (Array.isArray(item)) {
          const cat3 = Number(item[2]);
          const prob4 = Number(item[3]);
          if (Number.isFinite(cat3) && cat3 >= 1 && cat3 <= 20 && Number.isFinite(prob4) && prob4 >= 1 && prob4 <= 4) {
            out.push({ category: cat3, probability: prob4, blocked: item[0] === true });
          } else if (item.length <= 4) {
            const cat1 = Number(item[0]);
            const prob2 = Number(item[1]);
            if (Number.isFinite(cat1) && cat1 >= 1 && cat1 <= 20 && Number.isFinite(prob2) && prob2 >= 1 && prob2 <= 4) {
              out.push({ category: cat1, probability: prob2, blocked: item[2] === true });
            }
          }
        }
      }
    };
    if (Array.isArray(container)) {
      scanArr(container);
    } else if (typeof container === 'object') {
      scanArr(container.safetyRatings || unwrapVal(container));
    }
    return out;
  }

  function mergeSafetyRatings(targetList, incoming) {
    if (!Array.isArray(incoming) || !incoming.length) return;
    for (const r of incoming) {
      if (!r || !r.category) continue;
      const existing = targetList.find(x => x.category === r.category);
      if (existing) {
        if (r.probability > existing.probability) existing.probability = r.probability;
        if (r.blocked) existing.blocked = true;
      } else {
        targetList.push({ category: r.category, probability: r.probability, blocked: Boolean(r.blocked) });
      }
    }
  }

  function readProtoValue(rawVal) {
    const v = unwrapVal(rawVal);
    if (!Array.isArray(v)) return null;
    if (typeof v[2] === 'string') return v[2];
    if (typeof v[1] === 'number') return v[1];
    if (typeof v[3] === 'boolean') return v[3];
    if (v[4] !== undefined && v[4] !== null) return readProtoStruct(v[4]);
    if (v[5] !== undefined && v[5] !== null) {
      const lv = unwrapVal(v[5]);
      const arr = Array.isArray(lv?.[0]) ? lv[0] : lv;
      return Array.isArray(arr) ? arr.map(readProtoValue) : [];
    }
    return null;
  }

  function readProtoStruct(rawStruct) {
    const s = unwrapVal(rawStruct);
    if (!Array.isArray(s)) return {};
    const fields = Array.isArray(s[0]) ? s[0] : s;
    const obj = {};
    for (const rawEntry of fields) {
      const entry = unwrapVal(rawEntry);
      if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
      obj[entry[0]] = readProtoValue(entry[1]);
    }
    return obj;
  }

  function decodeBasicEntities(s) {
    return String(s || '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, '\'')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d) || 0))
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 0));
  }

  function parseSearchSuggestionHtml(html) {
    const out = [];
    if (typeof html !== 'string' || !html.trim()) return out;
    const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const attrs = m[1] || '';
      const hrefM = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const href = decodeBasicEntities((hrefM?.[1] ?? hrefM?.[2] ?? '').trim());
      const query = decodeBasicEntities(String(m[2] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      if (href && query) out.push({ query, url: href });
    }
    return out;
  }

  function extractGroundingChunk(rawC) {
    if (!rawC) return null;
    if (typeof rawC === 'object' && !Array.isArray(rawC)) {
      const web = rawC.web || rawC.retrievedContext || rawC;
      if (typeof web?.uri === 'string') {
        return { uri: web.uri, title: String(web.title || web.domain || '').trim() };
      }
    }
    const c = unwrapVal(rawC);
    if (!Array.isArray(c)) return null;
    if (typeof c[0] === 'string' && /^https?:\/\//i.test(c[0])) {
      return { uri: c[0], title: String(c[1] || '').trim() };
    }
    for (const slotIdx of [0, 1]) {
      const sub = unwrapVal(c[slotIdx]);
      if (Array.isArray(sub) && typeof sub[0] === 'string') {
        return { uri: sub[0], title: String(sub[1] || sub[2] || '').trim() };
      }
    }
    return null;
  }

  function extractIncomingInline(parts, mimePrefix) {
    const found = [];
    if (!Array.isArray(parts)) return found;
    for (const rawPart of parts) {
      const p = unwrapVal(rawPart);
      if (!Array.isArray(p)) continue;
      const inline = unwrapVal(p[2]);
      if (Array.isArray(inline) && typeof inline[0] === 'string' && typeof inline[1] === 'string' && inline[0].startsWith(mimePrefix)) {
        found.push({ mimeType: inline[0], base64: inline[1] });
      }
    }
    return found;
  }

  function extractIncomingImages(parts) {
    return extractIncomingInline(parts, 'image/');
  }

  function parseChunkParts(resp) {
    const out = {
      text: '',
      thought: '',
      images: [],
      audios: [],
      usage: null,
      finishReason: 0,
      finishMessage: '',
      ratings: [],
      promptBlockReason: 0,
      toolCalls: [],
      urlContextMetadata: [],
      searchSuggestions: [],
      grounding: null,
    };
    const top = unwrapVal(resp);
    if (!top) return out;
    const cands = unwrapVal(top[0]);
    if (Array.isArray(cands)) {
      for (const c of cands) {
        const cand = unwrapVal(c);
        if (!cand) continue;
        const content = unwrapVal(cand[0]);
        const parts = content && unwrapVal(content[0]);
        if (Array.isArray(parts)) {
          out.images.push(...extractIncomingInline(parts, 'image/'));
          out.audios.push(...extractIncomingInline(parts, 'audio/'));
          for (const rawPart of parts) {
            const p = unwrapVal(rawPart);
            if (!Array.isArray(p)) continue;
            if (p[25] !== undefined && p[25] !== null) {
              const tc = unwrapVal(p[25]);
              if (Array.isArray(tc)) {
                const args = tc[2] ? readProtoStruct(tc[2]) : {};
                const queries = Array.isArray(args.queries) ? args.queries.filter(q => typeof q === 'string' && q.trim()) : [];
                const urls = Array.isArray(args.urls) ? args.urls.filter(u => typeof u === 'string' && u.trim()) : [];
                const code = typeof args.code === 'string' ? args.code : '';
                const language = typeof args.language === 'string' ? args.language : 'python';
                out.toolCalls.push({ toolType: Number(tc[0] || 0), queries, urls, code, language });
                if (code) {
                  const langTag = String(language || 'python').toLowerCase();
                  out.text += `\n\n\`\`\`${langTag}\n${code.replace(/\n$/, '')}\n\`\`\`\n`;
                }
              }
            }
            if (p[26] !== undefined && p[26] !== null) {
              const tr = unwrapVal(p[26]);
              if (Array.isArray(tr) && tr[2]) {
                const res = readProtoStruct(tr[2]);
                if (Array.isArray(res.url_metadata)) {
                  for (const item of res.url_metadata) {
                    const url = typeof item?.retrieved_url === 'string' ? item.retrieved_url.trim() : '';
                    const status = typeof item?.url_retrieval_status === 'string' ? item.url_retrieval_status.trim() : '';
                    if (url) out.urlContextMetadata.push({ url, status: status || 'URL_RETRIEVAL_STATUS_UNSPECIFIED' });
                  }
                }
                if (typeof res.search_suggestions === 'string') {
                  out.searchSuggestions.push(...parseSearchSuggestionHtml(res.search_suggestions));
                }
                if (typeof res.output === 'string' && res.output.trim()) {
                  out.text += `\n\`\`\`text\n${res.output.replace(/\n$/, '')}\n\`\`\`\n`;
                }
              }
            }
            if (p[8] !== undefined && p[8] !== null) {
              const ec = unwrapVal(p[8]);
              if (Array.isArray(ec)) {
                const ecLang = typeof ec[0] === 'string' ? ec[0].toLowerCase() : 'python';
                const ecCode = typeof ec[1] === 'string' ? ec[1] : '';
                if (ecCode) out.text += `\n\n\`\`\`${ecLang}\n${ecCode.replace(/\n$/, '')}\n\`\`\`\n`;
              }
            }
            if (p[9] !== undefined && p[9] !== null) {
              const cr = unwrapVal(p[9]);
              if (Array.isArray(cr)) {
                const crOut = typeof cr[1] === 'string' ? cr[1] : '';
                if (crOut.trim()) out.text += `\n\`\`\`text\n${crOut.replace(/\n$/, '')}\n\`\`\`\n`;
              }
            }
            if (p[0] !== null || typeof p[1] !== 'string') continue;
            if (p[12]) out.thought += p[1];
            else if (p[1]) out.text += p[1];
          }
        }
        const gm = unwrapVal(cand[7]);
        if (Array.isArray(gm)) {
          const gChunksRaw = unwrapVal(gm[1]);
          const chunks = Array.isArray(gChunksRaw) ? gChunksRaw.map(extractGroundingChunk) : [];
          const gSuppRaw = unwrapVal(gm[2]);
          const supports = [];
          if (Array.isArray(gSuppRaw)) {
            for (const rawS of gSuppRaw) {
              const s = unwrapVal(rawS);
              if (!Array.isArray(s)) continue;
              const seg = unwrapVal(s[0]);
              const idxs = unwrapVal(s[1]);
              const endByte = Number(seg?.[2]);
              const startByte = Number(seg?.[1] ?? 0);
              const segText = typeof seg?.[3] === 'string' ? seg[3] : '';
              if (Number.isFinite(endByte) && endByte > 0 && Array.isArray(idxs) && idxs.length) {
                supports.push({
                  startByte: Number.isFinite(startByte) ? startByte : 0,
                  endByte,
                  text: segText,
                  chunkIndices: idxs.map(n => Number(n)).filter(n => Number.isInteger(n) && n >= 0),
                });
              }
            }
          }
          const queries = [];
          for (const qIdx of [4, 5]) {
            const qList = unwrapVal(gm[qIdx]);
            if (Array.isArray(qList)) {
              for (const q of qList) if (typeof q === 'string' && q.trim()) queries.push(q.trim());
            }
          }
          const sep = unwrapVal(gm[0]);
          const sepHtml = typeof sep?.[0] === 'string' ? sep[0] : (typeof sep === 'string' ? sep : '');
          const sepSuggestions = sepHtml ? parseSearchSuggestionHtml(sepHtml) : [];
          if (chunks.some(Boolean) || supports.length || queries.length || sepSuggestions.length) {
            out.grounding = { chunks, supports, queries, searchSuggestions: sepSuggestions };
          }
        }
        const fr = Number(cand[1] ?? 0);
        if (Number.isFinite(fr) && fr > 0) out.finishReason = fr;
        if (typeof cand[3] === 'string' && cand[3].trim()) out.finishMessage = cand[3].trim();
        for (const srIdx of [4, 5, 6]) {
          const sr = unwrapVal(cand[srIdx]);
          if (Array.isArray(sr)) mergeSafetyRatings(out.ratings, extractSafetyRatingsFromContainer(sr));
        }
      }
    }
    const pf = unwrapVal(top[1]);
    if (Array.isArray(pf)) {
      const br = Number(pf[0] ?? 0);
      if (Number.isFinite(br) && br > 0) {
        out.promptBlockReason = br;
        if (!out.finishReason) out.finishReason = PROMPT_FEEDBACK_BLOCK_MAP.get(br) || 8;
      }
      const pfRatings = unwrapVal(pf[1]);
      if (Array.isArray(pfRatings)) mergeSafetyRatings(out.ratings, extractSafetyRatingsFromContainer(pfRatings));
      if (typeof pf[2] === 'string' && pf[2].trim() && !out.finishMessage) {
        out.finishMessage = pf[2].trim();
      }
    }
    const usageArr = unwrapVal(top[2]);
    if (Array.isArray(usageArr)) {
      const promptTok = Number(usageArr[0]);
      const candTok = Number(usageArr[1]);
      const totTok = Number(usageArr[2]);
      const thoughtTok = Number(usageArr[9]);
      out.usage = {
        promptTokens: Number.isFinite(promptTok) ? promptTok : null,
        candidatesTokens: Number.isFinite(candTok) ? candTok : null,
        totalTokens: Number.isFinite(totTok) ? totTok : null,
        thoughtTokens: Number.isFinite(thoughtTok) ? thoughtTok : null,
      };
    }
    return out;
  }

  // ---------- Keep-Alive (Web Lock + локальный WebRTC DataChannel) и фоновые уведомления ----------
  function installBackgroundKeepAlive() {
    if (window.__aisZeroKeepAlive) return window.__aisZeroKeepAliveStop || (() => {});
    window.__aisZeroKeepAlive = true;
    let releaseLock = null;
    try {
      navigator.locks?.request?.('ais_zero_keepalive_' + Math.random().toString(36).slice(2), () => new Promise((res) => { releaseLock = res; }));
    } catch (_) {}
    if (typeof RTCPeerConnection === 'function') {
      (async () => {
        let pc1 = null;
        let pc2 = null;
        let kaTimer = null;
        try {
          pc1 = new RTCPeerConnection({ iceServers: [] });
          pc2 = new RTCPeerConnection({ iceServers: [] });
          let markReady;
          const readyP = new Promise((r) => { markReady = r; });
          pc1.onicecandidate = (e) => e.candidate && readyP.then(() => pc2?.addIceCandidate(e.candidate)).catch(() => {});
          pc2.onicecandidate = (e) => e.candidate && readyP.then(() => pc1?.addIceCandidate(e.candidate)).catch(() => {});
          pc2.ondatachannel = (e) => { e.channel.onmessage = () => {}; };
          const dc = pc1.createDataChannel('ka');
          const offer = await pc1.createOffer();
          await pc1.setLocalDescription(offer);
          await pc2.setRemoteDescription(offer);
          const answer = await pc2.createAnswer();
          await pc2.setLocalDescription(answer);
          await pc1.setRemoteDescription(answer);
          markReady();
          kaTimer = setInterval(() => {
            if (dc.readyState === 'open') {
              try { dc.send('1'); } catch (_) {}
            }
          }, 25000);
          const cleanup = () => {
            clearInterval(kaTimer);
            try { pc1?.close(); pc2?.close(); } catch (_) {}
            try { releaseLock?.(); } catch (_) {}
            window.__aisZeroKeepAlive = false;
            window.__aisZeroKeepAliveStop = null;
          };
          window.__aisZeroKeepAliveStop = cleanup;
          window.addEventListener('pagehide', cleanup, { once: true });
        } catch (_) {
          if (kaTimer) clearInterval(kaTimer);
          try { pc1?.close(); pc2?.close(); } catch (_) {}
          try { releaseLock?.(); } catch (_) {}
          window.__aisZeroKeepAlive = false;
        }
      })();
    }
    return () => {
      if (typeof window.__aisZeroKeepAliveStop === 'function') window.__aisZeroKeepAliveStop();
      else {
        try { releaseLock?.(); } catch (_) {}
        window.__aisZeroKeepAlive = false;
      }
    };
  }
  let activeGenCount = 0;
  let stopActiveKeepAlive = null;
  Z.on('rpc:generating', (ev) => {
    if (ev?.generating) {
      activeGenCount++;
      if (!stopActiveKeepAlive) stopActiveKeepAlive = installBackgroundKeepAlive();
    } else {
      activeGenCount = Math.max(0, activeGenCount - 1);
      if (activeGenCount === 0 && typeof stopActiveKeepAlive === 'function') {
        stopActiveKeepAlive();
        stopActiveKeepAlive = null;
      }
    }
  });

  let bgActiveNotification = null;
  let bgLastNotifyAt = 0;
  function clearBgNotification() {
    if (!bgActiveNotification) return;
    try { bgActiveNotification.close(); } catch (_) {}
    bgActiveNotification = null;
  }
  if (typeof Notification === 'function') {
    if (Notification.permission === 'default') {
      window.addEventListener('pointerdown', () => {
        try { Notification.requestPermission().catch(() => {}); } catch (_) {}
      }, { once: true, capture: true });
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) clearBgNotification(); });
    window.addEventListener('focus', clearBgNotification);
  }
  function notifyBgGenerationDone(chat, isOk) {
    if (typeof Notification !== 'function') return;
    if ((!document.hidden && document.hasFocus()) || Notification.permission !== 'granted') return;
    const now = Date.now();
    if (now - bgLastNotifyAt < 1800) return;
    bgLastNotifyAt = now;

    const chatTitle = String(chat?.title || '').trim() || 'AI Studio';
    const title = isOk ? `Response ready · ${chatTitle}` : `Error · ${chatTitle}`;
    const body = isOk ? 'Click to return to this chat' : 'Generation stopped with an error';
    clearBgNotification();
    try {
      const n = new Notification(title, { body, tag: 'ais_zero_' + (chat?.id || 'chat') });
      n.onclick = () => {
        try { window.focus(); } catch (_) {}
        if (chat?.id && Z.db?.store?.prefs?.activeChatId !== chat.id) {
          Z.db.selectChat(chat.id);
        }
        try { n.close(); } catch (_) {}
      };
      n.onclose = () => { if (bgActiveNotification === n) bgActiveNotification = null; };
      bgActiveNotification = n;
    } catch (_) {}
  }

  function isChatGenerating(chatId) {
    const id = chatId || Z.db?.getActiveChat?.()?.id;
    return Boolean(id && state.activeStreams.has(id));
  }

  function isAnyGenerating() {
    return state.activeStreams.size > 0;
  }

  function hasUnreadReady(chatId) {
    return Boolean(chatId && state.unreadReadyChats.has(chatId));
  }

  function clearUnreadReady(chatId) {
    if (!chatId || !state.unreadReadyChats.has(chatId)) return false;
    state.unreadReadyChats.delete(chatId);
    return true;
  }

  function syncGlobalGeneratingFlag() {
    state.isGenerating = state.activeStreams.size > 0;
  }

  function base64ToBlob(b64, mimeType = 'image/png') {
    const bin = atob(String(b64 || ''));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mimeType });
  }

  function extractTokenString(val) {
    if (typeof val === 'string' && val.length > 20) return val;
    if (Array.isArray(val)) {
      for (const item of val) {
        const hit = extractTokenString(item);
        if (hit) return hit;
      }
    } else if (val && typeof val === 'object') {
      for (const item of Object.values(val)) {
        const hit = extractTokenString(item);
        if (hit) return hit;
      }
    }
    return '';
  }

  async function getDriveBearerToken(force = false) {
    const ns = state.ns || window.default_MakerSuite;
    if (ns && (!state.genAccessTokenFn || !state.genAccessTokenReqFn)) scanNs(ns);
    if (!state.liveFy || !state.genAccessTokenFn || !state.genAccessTokenReqFn) {
      throw new Error('Google Drive auth unavailable in current RPC state');
    }
    if (!force && state.driveToken && Date.now() < state.driveTokenExpTs) {
      return state.driveToken;
    }
    const res = await state.genAccessTokenFn(state.liveFy, state.genAccessTokenReqFn());
    const tok = extractTokenString(res);
    if (!tok) throw new Error('Empty Google Drive OAuth token');
    state.driveToken = tok;
    state.driveTokenExpTs = Date.now() + 45 * 60 * 1000;
    return tok;
  }

  async function checkDriveFileAlive(driveId, tok) {
    if (!driveId) return false;
    try {
      const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,trashed`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!resp.ok) return false;
      const meta = await resp.json();
      return Boolean(meta?.id && !meta?.trashed);
    } catch (_) {
      return false;
    }
  }

  const driveUploadInflight = new Map();
  async function uploadBlobToDrive(opts) {
    const blob = opts?.blob;
    if (!blob) throw new Error('Empty blob for Drive upload');
    const hash = opts.sha256 || await Z.db.computeSha256Hex(blob);
    if (driveUploadInflight.has(hash)) {
      const first = await driveUploadInflight.get(hash);
      return { ...first, reused: true };
    }
    const p = uploadBlobToDriveInner({ ...opts, blob, sha256: hash }).finally(() => {
      driveUploadInflight.delete(hash);
    });
    driveUploadInflight.set(hash, p);
    return p;
  }

  function isDriveForeignToAccount(att) {
    if (!att?.driveId || !att?.driveOwner) return false;
    const curEmail = String(getAccountInfo()?.email || '').trim().toLowerCase();
    if (!curEmail) return false;
    return String(att.driveOwner).trim().toLowerCase() !== curEmail;
  }

  async function uploadBlobToDriveInner({ blob, name, mimeType, sha256 }) {
    if (!blob) throw new Error('Empty blob for Drive upload');
    const hash = sha256 || await Z.db.computeSha256Hex(blob);
    let tok = await getDriveBearerToken(false);
    const curEmail = String(getAccountInfo()?.email || '').trim();

    const existing = Z.db.getDriveEntry(hash);
    const sameOwner = !existing?.owner || !curEmail || existing.owner.toLowerCase() === curEmail.toLowerCase();
    if (existing?.driveId && sameOwner) {
      let alive = await checkDriveFileAlive(existing.driveId, tok);
      if (!alive) {
        tok = await getDriveBearerToken(true);
        alive = await checkDriveFileAlive(existing.driveId, tok);
      }
      if (alive) {
        return { driveId: existing.driveId, driveOwner: curEmail || existing.owner || '', sha256: hash, reused: true };
      }
      await Z.db.setDriveEntry(hash, null);
    }

    const cleanMime = String(mimeType || blob.type || 'application/octet-stream');
    const cleanName = String(name || 'attachment');
    const doUpload = async (bearer) => {
      if (blob.size <= 4 * 1024 * 1024) {
        const crlf = '\r\n';
        const bnd = '===zero_drv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        const meta = JSON.stringify({ name: cleanName, mimeType: cleanMime });
        const head = `--${bnd}${crlf}Content-Type: application/json; charset=UTF-8${crlf}${crlf}${meta}${crlf}--${bnd}${crlf}Content-Type: ${cleanMime}${crlf}${crlf}`;
        const tail = `${crlf}--${bnd}--`;
        return fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${bearer}`,
            'Content-Type': `multipart/related; boundary="${bnd}"`,
          },
          body: new Blob([head, blob, tail]),
        });
      }
      const initResp = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': cleanMime,
          'X-Upload-Content-Length': String(blob.size),
        },
        body: JSON.stringify({ name: cleanName, mimeType: cleanMime }),
      });
      if (!initResp.ok) return initResp;
      const uploadUrl = initResp.headers.get('location');
      if (!uploadUrl) throw new Error('Missing Drive resumable upload Location');
      return fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': cleanMime },
        body: blob,
      });
    };

    let upResp = await doUpload(tok);
    if (upResp.status === 401) {
      tok = await getDriveBearerToken(true);
      upResp = await doUpload(tok);
    }
    if (!upResp.ok) {
      const errTxt = await upResp.text().catch(() => '');
      throw new Error(`Drive upload HTTP ${upResp.status}: ${errTxt.slice(0, 140)}`);
    }
    const json = await upResp.json();
    if (!json?.id) throw new Error('Drive upload returned no file ID');
    await Z.db.setDriveEntry(hash, {
      driveId: json.id,
      owner: curEmail,
      name: cleanName,
      mimeType: cleanMime,
      size: blob.size,
      updatedAt: Date.now(),
    });
    return { driveId: json.id, driveOwner: curEmail, sha256: hash, reused: false };
  }

  async function listDrivePromptFiles(maxItems = 500) {
    let tok = await getDriveBearerToken(false);
    const q = "trashed = false and mimeType = 'application/vnd.google-makersuite.prompt'";
    const out = [];
    let pageToken = '';
    while (out.length < maxItems) {
      const qs = new URLSearchParams({
        pageSize: String(Math.min(100, maxItems - out.length)),
        orderBy: 'modifiedTime desc',
        fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,createdTime)',
        q,
      });
      if (pageToken) qs.set('pageToken', pageToken);
      let resp = await fetch(`https://www.googleapis.com/drive/v3/files?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (resp.status === 401) {
        tok = await getDriveBearerToken(true);
        resp = await fetch(`https://www.googleapis.com/drive/v3/files?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${tok}` },
        });
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(`Drive list HTTP ${resp.status}: ${errTxt.slice(0, 140)}`);
      }
      const data = await resp.json();
      if (Array.isArray(data?.files)) out.push(...data.files);
      if (!data?.nextPageToken) break;
      pageToken = data.nextPageToken;
    }
    return out;
  }

  async function getDriveFileMeta(driveId) {
    if (!driveId) return null;
    let tok = await getDriveBearerToken(false);
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,name,mimeType,size,modifiedTime,trashed`;
    let resp = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
    if (resp.status === 401) {
      tok = await getDriveBearerToken(true);
      resp = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
    }
    if (!resp.ok) return null;
    return resp.json().catch(() => null);
  }

  async function downloadDriveBlob(driveId) {
    if (!driveId) throw new Error('Missing Drive ID');
    let tok = await getDriveBearerToken(false);
    let resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?alt=media`, {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (resp.status === 401) {
      tok = await getDriveBearerToken(true);
      resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?alt=media`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
    }
    if (!resp.ok) throw new Error(`Drive download HTTP ${resp.status}`);
    return await resp.blob();
  }

  async function deleteDriveFile(driveId) {
    if (!driveId) return false;
    try {
      const tok = await getDriveBearerToken(false);
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tok}` },
      });
      return r.ok;
    } catch (_) {
      return false;
    }
  }

  function formatTextAttachmentForModel(att, forceFull = false) {
    const nm = String(att?.name || 'file.txt').trim();
    let body = String(att?.text ?? '');
    if (!forceFull && att?.trimmed && Z.tokens?.formatOmittedBody && Z.tokens?.isTextTrimmable?.(body)) {
      body = Z.tokens.formatOmittedBody(body, 'text');
    }
    return body ? `Attachment: ${nm}\n\n${body}` : `Attachment: ${nm} (empty file)`;
  }

  function modelProtoHasCap(mProto, capId) {
    try {
      let found = false;
      const walk = (x) => {
        if (found || !Array.isArray(x)) return;
        if (x.includes(capId) && x.includes(1)) { found = true; return; }
        for (const item of x) if (Array.isArray(item)) walk(item);
      };
      const arr = unwrapVal(mProto);
      walk(arr || Object.values(mProto || {}));
      return found;
    } catch (_) {
      return false;
    }
  }

  function getDefaultMediaResolutionForModel(modelId) {
    const meta = getModelMeta(modelId);
    if (meta && typeof meta.supportsMediaRes === 'boolean') {
      return meta.supportsMediaRes ? 3 : null;
    }
    const mProto = state.modelProtos?.get?.(modelId);
    if (mProto) return modelProtoHasCap(mProto, 43) ? 3 : null;
    return null;
  }

  function buildGenerationConfig() {
    const prefs = Z.db.store.prefs;
    const meta = getModelMeta(prefs.modelId);
    const maxTok = meta?.maxOutTokens || Math.max(1, Math.min(65536, Number(prefs.maxOutputTokens) || 65536));
    const temp = meta?.defaultTemp ?? 1;
    const topP = meta?.defaultTopP ?? 0.95;
    const lvl = getEffectiveThinkingLevel(prefs.modelId);
    const mr = getDefaultMediaResolutionForModel(prefs.modelId);
    const cfg = [null, [], null, maxTok, temp, topP, 64];
    if (lvl && lvl !== 6) {
      while (cfg.length < 16) cfg.push(null);
      cfg[16] = [true, null, null, lvl];
    } else if (lvl === 6) {
      while (cfg.length < 16) cfg.push(null);
      cfg[16] = [false, null, null, 6];
    }
    if (mr) {
      while (cfg.length < 17) cfg.push(null);
      cfg[17] = mr;
    }
    return cfg;
  }

  function findFirstUndecidedAbGroup(messages) {
    if (!Array.isArray(messages)) return null;
    for (let i = 0; i < messages.length - 1; i++) {
      const a = messages[i];
      const b = messages[i + 1];
      if (a && b && a.abGroupId && b.abGroupId === a.abGroupId && !a.hidden && !b.hidden) {
        return a.abGroupId;
      }
    }
    return null;
  }

  async function runGeneration(sliceEndIdx = null, opts = null) {
    return runGenerationCore({
      sliceEndIdx,
      dual: false,
      allowWhenUndecided: Boolean(opts?.allowWhenUndecided),
    });
  }

  async function runDualGeneration(sliceEndIdx = null, opts = null) {
    return runGenerationCore({
      sliceEndIdx,
      dual: true,
      allowWhenUndecided: Boolean(opts?.allowWhenUndecided),
    });
  }

  async function runGenerationCore({ sliceEndIdx = null, dual = false, replaceMsgId = null, allowWhenUndecided = false } = {}) {
    if (!Z.db?.store?.ready) await Z.db.initDb();
    const chat = Z.db.getActiveChat();
    if (!chat) return;
    const targetChatId = chat.id;
    if (state.activeStreams.has(targetChatId)) return;

    if (!state.liveFy || !state.reqCls || !state.zaFn || !state.waaTokenFn || !state.aa) {
      state.errorText = 'RPC transport is still initializing (please wait a moment).';
      Z.emit('rpc:status');
      return;
    }

    // Ставим блокировку сразу до любых await (загрузка черновика/Drive), чтобы повторный клик не плодил дубли ответов
    const masterJob = { isDual: Boolean(dual), subJobs: [], stream: null, modelMsg: null, cancelled: false, chatId: targetChatId };
    state.activeStreams.set(targetChatId, masterJob);
    syncGlobalGeneratingFlag();
    state.errorText = '';
    state.statusTone = 'wait';
    state.statusText = dual ? 'Preparing dual request...' : 'Preparing request...';
    Z.emit('rpc:generating', { chatId: targetChatId, generating: true, dual: Boolean(dual) });
    Z.emit('rpc:status');

    let isDualEvent = Boolean(dual);
    let anyErr = false;
    let allErr = false;
    let abortEarlyUnlock = false;

    try {
      const messages = await Z.db.loadChatBody(targetChatId);
      if (masterJob.cancelled) return;

      if (!allowWhenUndecided) {
        const undecidedGrp = findFirstUndecidedAbGroup(messages);
        if (undecidedGrp) {
          abortEarlyUnlock = true;
          state.activeStreams.delete(targetChatId);
          syncGlobalGeneratingFlag();
          state.statusTone = 'ok';
          state.statusText = 'Pick variant A or B first';
          Z.emit('rpc:generating', { chatId: targetChatId, generating: false, cancelled: true, dual: isDualEvent });
          Z.emit('rpc:status');
          if (Z.db.store.prefs.activeChatId === targetChatId) {
            Z.ui?.notifyUndecidedDualPair?.(undecidedGrp);
          }
          return;
        }
      }

      const composerTa = Z.uiRefs?.composerTa;
      const draft = composerTa ? composerTa.value : '';
      const draftAtts = Z.db.getDraftAttachments?.(targetChatId) || [];
      let draftAppendedFast = false;
      if (sliceEndIdx === null && !replaceMsgId && (draft.trim() || draftAtts.length > 0)) {
        for (const a of draftAtts) {
          if (a?._uploadPromise) {
            state.statusText = `Uploading ${a.name || 'file'} to Drive...`;
            Z.emit('rpc:status');
            try { await a._uploadPromise; } catch (_) {}
            if (masterJob.cancelled) return;
          }
        }
        const finalAtts = draftAtts.map(a => Z.db.serializeAttachment(a)).filter(Boolean);
        const userMsg = {
          id: uid('msg'),
          role: 'user',
          text: draft,
          timestamp: Date.now(),
        };
        if (finalAtts.length) userMsg.attachments = finalAtts;
        messages.push(userMsg);
        chat.updatedAt = Date.now();
        chat.messageCount = messages.length;
        Z.db.markChatDirty(targetChatId);
        if (composerTa) {
          composerTa.value = '';
          if (composerTa.dataset?.zsVcActive === '1' && Z.perf?.setTextareaValue) {
            Z.perf.setTextareaValue(composerTa, '');
          } else {
            Z.dom.autoResize(composerTa, 18, 210);
          }
        }
        Z.db.setChatDraft?.(targetChatId, '', false);
        Z.db.setDraftAttachments?.(targetChatId, [], true);
        Z.ui?.renderComposerAttachments?.();
        Z.tokens?.scheduleDraftTokenRefresh?.();
        if (Z.turns?.appendTurnCard && Z.uiRefs?.chatCol?.querySelector('.zs-turn, .zs-turn-pair') && Z.db.store.prefs.activeChatId === targetChatId) {
          Z.turns.appendTurnCard(userMsg);
          draftAppendedFast = true;
        } else if (Z.db.store.prefs.activeChatId === targetChatId) {
          Z.emit('chat:render');
        }
      }

      let repMsg = null;
      let repIdx = -1;
      let rawSlice;
      if (replaceMsgId) {
        repIdx = messages.findIndex(m => m && m.id === replaceMsgId);
        if (repIdx < 0) return;
        repMsg = messages[repIdx];
        if (repMsg.abGroupId) isDualEvent = true;
        const skipGrp = repMsg.abGroupId || null;
        rawSlice = messages.slice(0, repIdx).filter(m => m && (!skipGrp || m.abGroupId !== skipGrp));
      } else {
        rawSlice = sliceEndIdx !== null ? messages.slice(0, sliceEndIdx + 1) : messages.slice();
      }

      const usedModelId = Z.db.store.prefs.modelId;
      const usedModelName = getModelDisplayName(usedModelId);
      const hasAnyActivePayload = rawSlice.some(m => !m.hidden && (
        (m.text || '').trim().length > 0
        || (Array.isArray(m.attachments) && m.attachments.some(a => a && !a.hidden))
      ));
      if (!hasAnyActivePayload) {
        if (draftAppendedFast && Z.db.store.prefs.activeChatId === targetChatId) Z.emit('chat:render');
        state.statusTone = 'err';
        state.errorText = 'No non-empty active messages or attachments to send.';
        state.statusText = 'Nothing to send';
        allErr = true;
        return;
      }

      // Сначала создаём целевые карточки моделей с индикатором ожидания
      Z.uiState.editingTurnId = null;
      state.unreadReadyChats.delete(targetChatId);

      const makeFreshModelMsg = (extra = null) => ({
        id: uid('msg'),
        role: 'model',
        text: '',
        thought: '',
        modelId: usedModelId,
        modelName: usedModelName,
        timestamp: Date.now(),
        isStreaming: true,
        ...(extra || {}),
      });

      const subJobs = [];
      if (repMsg) {
        repMsg.text = '';
        repMsg.thought = '';
        repMsg.modelId = usedModelId;
        repMsg.modelName = usedModelName;
        repMsg.timestamp = Date.now();
        repMsg.isStreaming = true;
        delete repMsg.attachments;
        delete repMsg.groundingData;
        delete repMsg.promptFeedback;
        delete repMsg.errorMessage;
        delete repMsg.durationMs;
        delete repMsg.thoughtTokenCount;
        delete repMsg.candidatesTokenCount;
        const sj = { stream: null, modelMsg: repMsg, sideLabel: repMsg.abSide || '', cancelled: false, incomingImgPromises: [], hadErr: false, done: false };
        subJobs.push(sj);
        masterJob.subJobs = subJobs;
        masterJob.modelMsg = repMsg;
        Z.db.markChatDirty(targetChatId);
        if (Z.db.store.prefs.activeChatId === targetChatId) {
          if (!Z.turns?.patchTurnCard?.(repMsg.id)) Z.emit('chat:render');
        }
      } else if (dual) {
        const abGroupId = uid('ab');
        const mA = makeFreshModelMsg({ abGroupId, abSide: 'A', isDualGen: true });
        const mB = makeFreshModelMsg({ abGroupId, abSide: 'B', isDualGen: true });
        subJobs.push(
          { stream: null, modelMsg: mA, sideLabel: 'A', cancelled: false, incomingImgPromises: [], hadErr: false, done: false },
          { stream: null, modelMsg: mB, sideLabel: 'B', cancelled: false, incomingImgPromises: [], hadErr: false, done: false }
        );
        masterJob.subJobs = subJobs;
        masterJob.modelMsg = mA;
        if (sliceEndIdx !== null) {
          messages.splice(sliceEndIdx + 1, 0, mA, mB);
          chat.updatedAt = Date.now();
          chat.messageCount = messages.length;
          Z.db.markChatDirty(targetChatId);
          if (Z.db.store.prefs.activeChatId === targetChatId) Z.emit('chat:render');
        } else {
          messages.push(mA, mB);
          chat.updatedAt = Date.now();
          chat.messageCount = messages.length;
          Z.db.markChatDirty(targetChatId);
          if (Z.turns?.appendTurnPair && Z.uiRefs?.chatCol?.querySelector('.zs-turn, .zs-turn-pair') && Z.db.store.prefs.activeChatId === targetChatId) {
            Z.turns.appendTurnPair(mA, mB);
          } else if (Z.db.store.prefs.activeChatId === targetChatId) {
            Z.emit('chat:render');
          }
        }
      } else {
        const modelMsg = makeFreshModelMsg();
        const sj = { stream: null, modelMsg, sideLabel: '', cancelled: false, incomingImgPromises: [], hadErr: false, done: false };
        subJobs.push(sj);
        masterJob.subJobs = subJobs;
        masterJob.modelMsg = modelMsg;
        if (sliceEndIdx !== null) {
          messages.splice(sliceEndIdx + 1, 0, modelMsg);
          chat.updatedAt = Date.now();
          chat.messageCount = messages.length;
          Z.db.markChatDirty(targetChatId);
          if (Z.db.store.prefs.activeChatId === targetChatId) Z.emit('chat:render');
        } else {
          messages.push(modelMsg);
          chat.updatedAt = Date.now();
          chat.messageCount = messages.length;
          Z.db.markChatDirty(targetChatId);
          if (Z.turns?.appendTurnCard && Z.uiRefs?.chatCol?.querySelector('.zs-turn, .zs-turn-pair') && Z.db.store.prefs.activeChatId === targetChatId) {
            Z.turns.appendTurnCard(modelMsg);
          } else if (Z.db.store.prefs.activeChatId === targetChatId) {
            Z.emit('chat:render');
          }
        }
      }

      const hideTh = Boolean(Z.db.store.prefs?.hideThoughtsCtx);
      const preparedContents = [];
      for (const m of rawSlice) {
        if (masterJob.cancelled) return;
        if (m.hidden) continue;
        const parts = [];
        if (Array.isArray(m.attachments) && m.attachments.length) {
          for (const a of m.attachments) {
            if (masterJob.cancelled) return;
            if (!a || a.hidden) continue;
            if (a.kind === 'text') {
              parts.push([null, formatTextAttachmentForModel(a)]);
            } else if (a.kind === 'youtube') {
              const ytUrl = a.url || (a.youtubeId ? `https://www.youtube.com/watch?v=${a.youtubeId}` : '');
              if (ytUrl) {
                const part = new Array(7).fill(null);
                part[6] = ['video/*', ytUrl];
                const vm = buildVideoMetadataPart(a);
                if (vm) {
                  while (part.length < 16) part.push(null);
                  part[15] = vm;
                }
                parts.push(part);
              }
            } else if (a.kind === 'image' || a.kind === 'pdf' || a.kind === 'video' || a.kind === 'audio') {
              const curAcctEmail = String(getAccountInfo()?.email || '').trim();
              const foreignDrive = isDriveForeignToAccount(a);
              let activeDriveId = foreignDrive ? '' : (a.driveId || '');
              const overInline = Number(a.size) > 25 * 1024 * 1024;
              if (!activeDriveId && a.mediaId && (shouldUploadAttachmentToDrive(a) || overInline)) {
                try {
                  const rec = await Z.db.getMediaRecord(a.mediaId);
                  if (rec?.blob) {
                    state.statusText = `Uploading ${a.name || 'media'} to Drive...`;
                    Z.emit('rpc:status');
                    const up = await uploadBlobToDrive({ blob: rec.blob, name: a.name, mimeType: a.mimeType, sha256: a.sha256 || rec.sha256 });
                    if (up?.driveId) {
                      a.driveId = up.driveId;
                      if (up.driveOwner || curAcctEmail) a.driveOwner = up.driveOwner || curAcctEmail;
                      activeDriveId = up.driveId;
                      Z.db.markChatDirty(targetChatId);
                    }
                  }
                } catch (errUp) {
                  if (overInline) throw new Error(`File "${a.name || 'file'}" (>25 MB) needs Google Drive upload on current account: ${errUp?.message || errUp}`);
                }
                if (masterJob.cancelled) return;
              } else if (activeDriveId && !a.driveOwner && curAcctEmail) {
                a.driveOwner = curAcctEmail;
              }
              if (!activeDriveId && !a.mediaId && foreignDrive) {
                throw new Error(`"${a.name || 'file'}" belongs to ${a.driveOwner} on Google Drive and has no local copy in IndexedDB.`);
              }
              const vm = (a.kind === 'video') ? buildVideoMetadataPart(a) : null;
              if (activeDriveId) {
                if (vm) {
                  const part = new Array(16).fill(null);
                  part[5] = [activeDriveId];
                  part[15] = vm;
                  parts.push(part);
                } else {
                  parts.push([null, null, null, null, null, [activeDriveId]]);
                }
              } else if (a.mediaId) {
                if (overInline) throw new Error(`File "${a.name || 'file'}" exceeds 25 MB inline limit and failed Drive upload.`);
                const b64 = await Z.db.getMediaBase64(a.mediaId);
                if (b64) {
                  if (vm) {
                    const part = new Array(16).fill(null);
                    part[2] = [a.mimeType || 'application/octet-stream', b64];
                    part[15] = vm;
                    parts.push(part);
                  } else {
                    parts.push([null, null, [a.mimeType || 'application/octet-stream', b64]]);
                  }
                }
                if (masterJob.cancelled) return;
              }
            }
          }
        }
        const thExcl = Z.tokens?.isThoughtExcluded
          ? Z.tokens.isThoughtExcluded(m)
          : (typeof m.thoughtHidden === 'boolean' ? m.thoughtHidden : Boolean(hideTh && !m.shielded));
        const skipText = Boolean(thExcl && m.thought && !(m.text || '').trim());
        const effText = skipText ? '' : (Z.tokens?.getEffectiveMessageText ? Z.tokens.getEffectiveMessageText(m) : (m.text || ''));
        if (effText.length) parts.push([null, effText]);
        if (parts.length) preparedContents.push([parts, m.role]);
      }
      if (!preparedContents.length) {
        for (const sj of subJobs) sj.modelMsg.errorMessage = 'No non-empty active messages or attachments to send.';
        allErr = true;
        return;
      }

      const prefs = Z.db.store.prefs;
      const safety = [[null, null, 7, 5], [null, null, 8, 5], [null, null, 9, 5], [null, null, 10, 5]];
      const genCfg = buildGenerationConfig();
      const sysPrompt = Z.db.getActiveSystemPrompt(chat);
      const sysPart = sysPrompt && sysPrompt.text.trim() ? [[[null, sysPrompt.text]], 'user'] : null;

      const isGemma = /^models\/gemma/i.test(String(usedModelId || ''));
      const runPrefs = Z.db.store.prefs;
      const codeExecIdx = Number.isInteger(state.codeExecToolIdx) ? state.codeExecToolIdx : 2;
      const hasSearchOrUrl = Boolean((!isGemma && runPrefs.useGoogleSearch) || runPrefs.useUrlContext);
      const buildToolsPayload = (withCodeExec) => {
        const list = [];
        if (withCodeExec) {
          const ceTool = new Array(codeExecIdx).fill(null);
          ceTool.push([]);
          list.push(ceTool);
        }
        if (!isGemma && runPrefs.useGoogleSearch) list.push([null, null, null, []]);
        if (runPrefs.useUrlContext) list.push([null, null, null, null, null, null, null, []]);
        return list;
      };
      let reqCtx = null;
      if (hasSearchOrUrl) {
        let tz = 'UTC';
        try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) {}
        reqCtx = [[null, null, tz], null, true];
      }

      state.statusText = dual ? 'Dual streaming (A + B)...' : 'Streaming...';
      Z.emit('rpc:status');

      const cloneContentsForSubJob = () => (
        subJobs.length > 1
          ? preparedContents.map(([ps, r]) => [ps.map(p => (Array.isArray(p) ? p.slice() : p)), r])
          : preparedContents
      );

      const syncDualProgressStatus = () => {
        if (!dual || masterJob.cancelled) return;
        const left = subJobs.filter(x => !x.done).map(x => x.sideLabel);
        if (left.length > 0) {
          state.statusTone = 'wait';
          state.statusText = left.length === 2 ? 'Dual streaming (A + B)...' : `Dual streaming (${left.join('+')} left)...`;
          Z.emit('rpc:status');
        }
      };

      const executeSubJob = async (sj) => {
        const modelMsg = sj.modelMsg;
        const jobContents = cloneContentsForSubJob();
        const streamFeedback = { finishReason: 0, finishMessage: '', ratings: [] };
        const tStart = performance.now();

        const ensureGroundingData = () => {
          if (!modelMsg.groundingData) {
            modelMsg.groundingData = { chunks: [], supports: [], queries: [], searchSuggestions: [], urls: [], liveStatus: '' };
          }
          return modelMsg.groundingData;
        };
        const mergeUniqueStrings = (target, items) => {
          for (const s of items || []) {
            if (typeof s === 'string' && s.trim() && !target.includes(s.trim())) target.push(s.trim());
          }
        };
        const upsertUrlStatus = (target, url, status) => {
          if (!url) return;
          const existing = target.find(x => x.url === url);
          if (existing) {
            if (status && (status !== 'PENDING' || !existing.status)) existing.status = status;
          } else {
            target.push({ url, status: status || 'PENDING' });
          }
        };
        const mergeSuggestions = (target, items) => {
          for (const it of items || []) {
            if (!it?.query || !it?.url) continue;
            if (!target.some(x => x.query === it.query && x.url === it.url)) target.push({ query: it.query, url: it.url });
          }
        };
        const mergeSupports = (target, items) => {
          for (const s of items || []) {
            if (!s || !Number.isFinite(s.endByte) || !s.chunkIndices?.length) continue;
            const key = `${s.endByte}:${s.chunkIndices.join(',')}`;
            if (!target.some(x => `${x.endByte}:${x.chunkIndices.join(',')}` === key)) {
              target.push({ startByte: s.startByte || 0, endByte: s.endByte, text: s.text || '', chunkIndices: s.chunkIndices.slice() });
            }
          }
        };

        const finalizeBlockedTurn = (reason, extraMessage = '') => {
          const hasAns = (modelMsg.text || '').trim().length > 0;
          const hasThought = (modelMsg.thought || '').trim().length > 0;
          let stage = 'zero';
          if (hasAns) {
            stage = 'answer';
            if (!modelMsg.text.trimEnd().endsWith('...')) {
              modelMsg.text = modelMsg.text.replace(/\s+$/, '') + '\n...';
            }
          } else if (hasThought) {
            stage = 'thought';
            modelMsg.text = '...';
          } else {
            stage = 'zero';
            modelMsg.text = '...';
          }
          const codeLabel = BLOCK_REASON_LABELS.get(reason) || `BLOCKED (${reason})`;
          modelMsg.promptFeedback = {
            finishReason: reason,
            codeLabel,
            rescueStage: stage,
            finishMessage: extraMessage || streamFeedback.finishMessage || '',
            ratings: streamFeedback.ratings.slice(),
            isLowRisk: !streamFeedback.ratings.some(r => r.probability >= 3),
            dismissed: false,
          };
          delete modelMsg.errorMessage;
          if (!dual) {
            state.errorText = '';
            state.statusTone = 'err';
            state.statusText = `Blocked · ${codeLabel}`;
          }
        };

        const attemptRpc = async (withCodeExec = false) => {
          const aaReady = getAaReadyPromise(state.aa);
          if (aaReady) await aaReady;
          const activeTools = buildToolsPayload(withCodeExec);
          const buildReq = (tok) => new state.reqCls(
            reqCtx
              ? [usedModelId, jobContents, safety, genCfg, tok, sysPart, activeTools, null, null, null, true, null, null, reqCtx]
              : [usedModelId, jobContents, safety, genCfg, tok, sysPart, activeTools, null, null, null, true]
          );
          const req1 = buildReq(null);
          const hash = await state.zaFn(req1);
          const tok = await state.waaTokenFn(state.aa, hash);
          const req2 = buildReq(tok);

          let lastSaveTs = performance.now();
          return new Promise((resolve, reject) => {
            if (masterJob.cancelled || sj.cancelled) { resolve(); return; }
            const st = state.liveFy.generateContent(req2, {});
            sj.stream = st;
            if (!dual) masterJob.stream = st;
            st.on('data', (resp) => {
              if (masterJob.cancelled || sj.cancelled) return;
              const piece = parseChunkParts(resp);
              if (piece.toolCalls?.length) {
                const gnd = ensureGroundingData();
                for (const tc of piece.toolCalls) {
                  if (tc.urls?.length) {
                    for (const u of tc.urls) upsertUrlStatus(gnd.urls, u, 'PENDING');
                    gnd.liveStatus = tc.urls.length > 1 ? 'Reading URLs...' : 'Reading URL...';
                  }
                  if (tc.queries?.length) {
                    mergeUniqueStrings(gnd.queries, tc.queries);
                    gnd.liveStatus = 'Searching Google...';
                  }
                  if (tc.code) {
                    gnd.liveStatus = 'Executing code...';
                  }
                }
              }
              if (piece.urlContextMetadata?.length) {
                const gnd = ensureGroundingData();
                for (const um of piece.urlContextMetadata) upsertUrlStatus(gnd.urls, um.url, um.status);
              }
              if (piece.searchSuggestions?.length) {
                const gnd = ensureGroundingData();
                mergeSuggestions(gnd.searchSuggestions, piece.searchSuggestions);
              }
              if (piece.grounding) {
                const gnd = ensureGroundingData();
                if (piece.grounding.chunks?.length) gnd.chunks = piece.grounding.chunks;
                if (piece.grounding.supports?.length) mergeSupports(gnd.supports, piece.grounding.supports);
                if (piece.grounding.queries?.length) mergeUniqueStrings(gnd.queries, piece.grounding.queries);
                if (piece.grounding.searchSuggestions?.length) mergeSuggestions(gnd.searchSuggestions, piece.grounding.searchSuggestions);
              }
              if (piece.thought) modelMsg.thought = (modelMsg.thought || '') + piece.thought;
              if (piece.images?.length) {
                for (const im of piece.images) {
                  const imgIdx = (modelMsg.attachments?.length || 0) + sj.incomingImgPromises.length + 1;
                  const pSave = (async () => {
                    try {
                      const blob = base64ToBlob(im.base64, im.mimeType);
                      const rec = await Z.db.saveMediaBlob({
                        blob,
                        mimeType: im.mimeType,
                        name: `generated_${imgIdx}.${(im.mimeType.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'png'}`,
                        kind: 'image',
                      });
                      if (rec) {
                        if (!Array.isArray(modelMsg.attachments)) modelMsg.attachments = [];
                        modelMsg.attachments.push({
                          id: uid('att'),
                          kind: 'image',
                          name: rec.name,
                          mimeType: rec.mimeType,
                          size: rec.size,
                          sha256: rec.sha256,
                          mediaId: rec.id,
                        });
                        if (Z.db.store.prefs.activeChatId === targetChatId) {
                          Z.emit('turn:stream', { chatId: targetChatId, msg: modelMsg });
                        }
                      }
                    } catch (_) {}
                  })();
                  sj.incomingImgPromises.push(pSave);
                }
              }
              if (piece.text) {
                modelMsg.text += piece.text;
                if (modelMsg.groundingData?.liveStatus) modelMsg.groundingData.liveStatus = '';
              }
              if (piece.finishReason > 0) streamFeedback.finishReason = piece.finishReason;
              if (piece.promptBlockReason > 0 && !streamFeedback.finishReason) {
                streamFeedback.finishReason = PROMPT_FEEDBACK_BLOCK_MAP.get(piece.promptBlockReason) || 8;
              }
              if (piece.finishMessage) streamFeedback.finishMessage = piece.finishMessage;
              if (piece.ratings?.length) mergeSafetyRatings(streamFeedback.ratings, piece.ratings);
              if (piece.usage) {
                if (Number.isFinite(piece.usage.thoughtTokens) && piece.usage.thoughtTokens > 0) {
                  modelMsg.thoughtTokenCount = piece.usage.thoughtTokens;
                }
                if (Number.isFinite(piece.usage.candidatesTokens) && piece.usage.candidatesTokens > 0) {
                  modelMsg.candidatesTokenCount = piece.usage.candidatesTokens;
                }
              }
              if (Z.db.store.prefs.activeChatId === targetChatId) {
                Z.emit('turn:stream', { chatId: targetChatId, msg: modelMsg });
              }
              const now = performance.now();
              if (now - lastSaveTs > 500) {
                Z.db.markChatDirty(targetChatId);
                lastSaveTs = now;
              }
            });
            st.on('error', reject);
            st.on('end', resolve);
          });
        };

        try {
          let tryCodeExec = Boolean(!isGemma && runPrefs.useCodeExecution);
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              await attemptRpc(tryCodeExec);
              break;
            } catch (err1) {
              if (masterJob.cancelled || sj.cancelled) break;
              const s1 = String(err1?.message || err1);
              const isPerm = s1.includes('403') || s1.includes('permission');
              const isCodeExec400 = tryCodeExec && (s1.includes('400') || err1?.status === 400 || err1?.code === 3);
              if (isCodeExec400 && attempt < 2) {
                tryCodeExec = false;
                state.statusTone = 'wait';
                state.statusText = 'Code Execution unavailable on model — retrying...';
                Z.emit('rpc:status');
                modelMsg.text = '';
                modelMsg.thought = '';
                delete modelMsg.attachments;
                delete modelMsg.groundingData;
                streamFeedback.finishReason = 0;
                streamFeedback.finishMessage = '';
                streamFeedback.ratings = [];
                delete modelMsg.thoughtTokenCount;
                continue;
              }
              if (isPerm && attempt < 2) {
                state.statusTone = 'wait';
                state.statusText = `Warming up WAA — retrying (${attempt + 1}/2)...`;
                Z.emit('rpc:status');
                await new Promise(r => setTimeout(r, attempt === 0 ? 1200 : 2200));
                if (masterJob.cancelled || sj.cancelled) break;
                modelMsg.text = '';
                modelMsg.thought = '';
                delete modelMsg.attachments;
                delete modelMsg.groundingData;
                streamFeedback.finishReason = 0;
                streamFeedback.finishMessage = '';
                streamFeedback.ratings = [];
                delete modelMsg.thoughtTokenCount;
              } else {
                throw err1;
              }
            }
          }
          if (!state.siteWiped) wipeOriginalSite();
          state.waaReady = true;
          modelMsg.durationMs = Math.round(performance.now() - tStart);
          if (!masterJob.cancelled && !sj.cancelled) {
            const fr = streamFeedback.finishReason;
            const isZeroBlock = fr === 0 && (
              isPolicyErrorMessage(streamFeedback.finishMessage)
              || streamFeedback.ratings.some(r => r.probability >= 2)
            );
            const isBlocked = BLOCK_FINISH_REASONS.has(fr) || isZeroBlock;
            if (isBlocked) {
              finalizeBlockedTurn(fr || (isZeroBlock ? inferFinishReasonFromText(streamFeedback.finishMessage) : 8));
            } else if (!dual) {
              state.statusTone = 'ok';
              state.statusText = `OK (${(modelMsg.durationMs / 1000).toFixed(2)}s)`;
            }
          }
        } catch (e) {
          if (!masterJob.cancelled && !sj.cancelled) {
            const errStr = String(e?.details || e?.message || e);
            const fr = streamFeedback.finishReason;
            modelMsg.durationMs = Math.round(performance.now() - tStart);
            if (BLOCK_FINISH_REASONS.has(fr) || isPolicyErrorMessage(errStr)) {
              const reason = BLOCK_FINISH_REASONS.has(fr) ? fr : inferFinishReasonFromText(errStr);
              finalizeBlockedTurn(reason, errStr);
            } else {
              sj.hadErr = true;
              anyErr = true;
              modelMsg.errorMessage = errStr;
              if (!dual) {
                state.errorText = errStr;
                state.statusTone = 'err';
                state.statusText = 'RPC error';
              }
            }
          }
        } finally {
          sj.done = true;
          if (sj.incomingImgPromises.length) {
            try { await Promise.all(sj.incomingImgPromises); } catch (_) {}
          }
          modelMsg.isStreaming = false;
          if (modelMsg.groundingData?.liveStatus) modelMsg.groundingData.liveStatus = '';
          if (dual) {
            if (Z.db.store.prefs.activeChatId === targetChatId) {
              Z.turns?.patchTurnCard?.(modelMsg.id);
            }
            syncDualProgressStatus();
          }
        }
      };

      await Promise.all(subJobs.map(sj => executeSubJob(sj)));
      allErr = subJobs.length > 0 && subJobs.every(x => x.hadErr);
      if (dual && !masterJob.cancelled) {
        if (allErr) {
          state.statusTone = 'err';
          state.statusText = 'Dual RPC error';
        } else {
          const durs = subJobs.map(s => `${((s.modelMsg.durationMs || 0) / 1000).toFixed(2)}s`).join(' / ');
          state.statusTone = 'ok';
          state.statusText = `Dual OK (${durs})`;
        }
      }
    } catch (e) {
      if (!masterJob.cancelled) {
        const errStr = String(e?.details || e?.message || e);
        anyErr = true;
        allErr = true;
        state.errorText = errStr;
        state.statusTone = 'err';
        state.statusText = 'RPC error';
      }
    } finally {
      if (abortEarlyUnlock) return;
      for (const sj of masterJob.subJobs) {
        if (sj.incomingImgPromises?.length) {
          try { await Promise.all(sj.incomingImgPromises); } catch (_) {}
        }
        if (sj.modelMsg) {
          sj.modelMsg.isStreaming = false;
          if (sj.modelMsg.groundingData?.liveStatus) sj.modelMsg.groundingData.liveStatus = '';
        }
      }
      const stillOwnsLock = state.activeStreams.get(targetChatId) === masterJob;
      if (stillOwnsLock) {
        state.activeStreams.delete(targetChatId);
        syncGlobalGeneratingFlag();
      }
      const chatStillExists = Z.db.store.chats.some(c => c.id === targetChatId);
      if (chatStillExists) {
        Z.db.markChatDirty(targetChatId, true);
        if (masterJob.subJobs.length && !masterJob.cancelled && (Z.db.store.prefs.activeChatId !== targetChatId || document.hidden)) {
          if (Z.db.store.prefs.activeChatId !== targetChatId) {
            state.unreadReadyChats.add(targetChatId);
          }
          notifyBgGenerationDone(chat, !allErr);
        }
        if (Z.db.store.prefs.activeChatId === targetChatId) {
          let allPatched = masterJob.subJobs.length > 0;
          for (const sj of masterJob.subJobs) {
            if (!sj.modelMsg || !Z.turns?.patchTurnCard?.(sj.modelMsg.id)) {
              allPatched = false;
            }
          }
          if (!allPatched) Z.emit('chat:render');
        }
      }
      if (stillOwnsLock || !state.activeStreams.has(targetChatId)) {
        Z.emit('rpc:generating', { chatId: targetChatId, generating: false, ok: !allErr && (!anyErr || dual), cancelled: masterJob.cancelled, dual: isDualEvent });
        Z.emit('rpc:status');
      }
    }
  }

  function stopGeneration(chatId = null) {
    const targetChatId = chatId || Z.db.getActiveChat()?.id;
    const job = targetChatId ? state.activeStreams.get(targetChatId) : null;
    if (!job) return;
    job.cancelled = true;
    const list = Array.isArray(job.subJobs) && job.subJobs.length ? job.subJobs : [job];
    for (const sj of list) {
      sj.cancelled = true;
      if (sj.stream && typeof sj.stream.cancel === 'function') {
        try { sj.stream.cancel(); } catch (_) {}
      }
      if (sj.modelMsg) sj.modelMsg.isStreaming = false;
    }
    state.activeStreams.delete(targetChatId);
    syncGlobalGeneratingFlag();
    Z.db.markChatDirty(targetChatId, true);
    Z.emit('rpc:generating', { chatId: targetChatId, generating: false, cancelled: true, dual: Boolean(job.isDual) });
    if (Z.db.store.prefs.activeChatId === targetChatId) {
      let ok = list.length > 0;
      for (const sj of list) {
        if (!sj.modelMsg?.id || !Z.turns?.patchTurnCard?.(sj.modelMsg.id)) ok = false;
      }
      if (!ok) Z.emit('chat:render');
    }
  }

  function findPairSpanAt(messages, idx) {
    const m = messages[idx];
    if (!m || !m.abGroupId) return { start: idx, count: 1, paired: false };
    if (idx > 0 && messages[idx - 1]?.abGroupId === m.abGroupId) {
      return { start: idx - 1, count: 2, paired: true };
    }
    if (idx + 1 < messages.length && messages[idx + 1]?.abGroupId === m.abGroupId) {
      return { start: idx, count: 2, paired: true };
    }
    return { start: idx, count: 1, paired: false };
  }

  function rerunTurn(idx) {
    const chat = Z.db.getActiveChat();
    const messages = Z.db.getActiveMessages();
    const m = messages[idx];
    if (!m || !chat || state.activeStreams.has(chat.id)) return;
    if (m.role === 'model') {
      const span = findPairSpanAt(messages, idx);
      if (span.paired) {
        runGenerationCore({ replaceMsgId: m.id, allowWhenUndecided: true });
      } else if (idx > 0) {
        messages.splice(idx, 1);
        Z.db.markChatDirty(chat.id);
        runGenerationCore({ sliceEndIdx: idx - 1, allowWhenUndecided: false });
      }
    } else {
      if (idx + 1 < messages.length && messages[idx + 1].role === 'model') {
        const span = findPairSpanAt(messages, idx + 1);
        messages.splice(idx + 1, span.count);
        Z.db.markChatDirty(chat.id);
      }
      runGenerationCore({ sliceEndIdx: idx });
    }
  }

  function rerunDualTurn(idx) {
    const chat = Z.db.getActiveChat();
    const messages = Z.db.getActiveMessages();
    const m = messages[idx];
    if (!m || !chat || state.activeStreams.has(chat.id)) return;
    if (m.role === 'model') {
      const span = findPairSpanAt(messages, idx);
      if (span.start <= 0) return;
      messages.splice(span.start, span.count);
      Z.db.markChatDirty(chat.id);
      runGenerationCore({ sliceEndIdx: span.start - 1, dual: true, allowWhenUndecided: true });
    } else {
      if (idx + 1 < messages.length && messages[idx + 1].role === 'model') {
        const span = findPairSpanAt(messages, idx + 1);
        messages.splice(idx + 1, span.count);
        Z.db.markChatDirty(chat.id);
      }
      runGenerationCore({ sliceEndIdx: idx, dual: true, allowWhenUndecided: true });
    }
  }

  function extractInlineMediaDeep(rootVal, mimePrefix = 'image/', minLen = 64, dedupe = true) {
    const found = [];
    const seen = dedupe ? new Set() : null;
    const walk = (node, depth = 0) => {
      if (!node || depth > 14 || typeof node !== 'object') return;
      const arr = unwrapVal(node);
      if (Array.isArray(arr)) {
        if (
          typeof arr[0] === 'string'
          && arr[0].startsWith(mimePrefix)
          && typeof arr[1] === 'string'
          && arr[1].length > minLen
        ) {
          if (seen) {
            const sig = arr[0] + ':' + arr[1].length + ':' + arr[1].slice(0, 48);
            if (!seen.has(sig)) {
              seen.add(sig);
              found.push({ mimeType: arr[0], base64: arr[1] });
            }
          } else {
            found.push({ mimeType: arr[0], base64: arr[1] });
          }
          return;
        }
        for (let i = 0; i < arr.length; i++) walk(arr[i], depth + 1);
      }
    };
    walk(rootVal, 0);
    return found;
  }

  async function streamRawGenerateContent({
    modelId,
    contents,
    safetySettings = null,
    generationConfig = null,
    sysPart = null,
    tools = null,
    signal = null,
    onChunk = null,
  } = {}) {
    if (!state.liveFy || !state.reqCls || !state.waaTokenFn || !state.zaFn || !state.aa) {
      throw new Error('RPC engine not ready');
    }
    if (!modelId) throw new Error('Model ID missing');
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    const safety = Array.isArray(safetySettings) ? safetySettings : [
      [null, null, 7, 5],
      [null, null, 8, 5],
      [null, null, 9, 5],
      [null, null, 10, 5],
    ];
    const genCfg = Array.isArray(generationConfig) ? generationConfig : [null, null, null, null, 1, 0.95, 64];
    const toolList = Array.isArray(tools) ? tools : [];

    const out = {
      text: '',
      thought: '',
      images: [],
      audios: [],
      finishReason: 0,
      finishMessage: '',
      ratings: [],
      promptBlockReason: 0,
      blockLabel: '',
    };
    const seenImgSigs = new Set();

    const attemptOnce = async () => {
      const aaReady = getAaReadyPromise(state.aa);
      if (aaReady) await aaReady;
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

      const buildReq = (tok) => new state.reqCls(
        toolList.length > 0
          ? [modelId, contents, safety, genCfg, tok, sysPart, toolList, null, null, null, true]
          : [modelId, contents, safety, genCfg, tok, sysPart, [], null, null, null, true]
      );
      const req1 = buildReq(null);
      const hash = await state.zaFn(req1);
      const tok = await state.waaTokenFn(state.aa, hash);
      const req2 = buildReq(tok);

      return new Promise((resolve, reject) => {
        if (signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const st = state.liveFy.generateContent(req2, {});
        const onAbort = () => {
          try { st?.cancel?.(); } catch (_) {}
          reject(new DOMException('Aborted', 'AbortError'));
        };
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
        const cleanup = () => {
          if (signal) signal.removeEventListener('abort', onAbort);
        };

        st.on('data', (resp) => {
          if (signal?.aborted) return;
          const piece = parseChunkParts(resp);
          if (piece.thought) out.thought += piece.thought;
          if (piece.text) out.text += piece.text;

          const imgs = piece.images?.length ? piece.images : extractInlineMediaDeep(resp, 'image/', 64, true);
          for (const im of imgs) {
            if (!im?.base64 || !im?.mimeType) continue;
            const sig = im.mimeType + ':' + im.base64.length + ':' + im.base64.slice(0, 48);
            if (!seenImgSigs.has(sig)) {
              seenImgSigs.add(sig);
              out.images.push(im);
            }
          }
          const auds = piece.audios?.length ? piece.audios : extractInlineMediaDeep(resp, 'audio/', 8, false);
          if (auds.length) out.audios.push(...auds);
          piece.newAudios = auds;
          if (piece.finishReason > 0) out.finishReason = piece.finishReason;
          if (piece.promptBlockReason > 0 && !out.finishReason) {
            out.promptBlockReason = piece.promptBlockReason;
            out.finishReason = PROMPT_FEEDBACK_BLOCK_MAP.get(piece.promptBlockReason) || 8;
          }
          if (piece.finishMessage) out.finishMessage = piece.finishMessage;
          if (piece.ratings?.length) mergeSafetyRatings(out.ratings, piece.ratings);
          if (typeof onChunk === 'function') {
            try { onChunk(piece, out); } catch (_) {}
          }
        });
        st.on('error', (err) => { cleanup(); reject(err); });
        st.on('end', () => { cleanup(); resolve(); });
      });
    };

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await attemptOnce();
        break;
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        const msg = String(err?.details || err?.message || err);
        const isPerm = msg.includes('403') || msg.includes('permission');
        const hasPartial = out.images.length > 0 || out.audios.length > 0 || out.text.length > 0;
        if (isPerm && !hasPartial && attempt < 2) {
          await new Promise(r => setTimeout(r, attempt === 0 ? 1200 : 2200));
          out.text = '';
          out.thought = '';
          out.images = [];
          out.audios = [];
          seenImgSigs.clear();
          out.finishReason = 0;
          out.finishMessage = '';
          out.ratings = [];
          out.promptBlockReason = 0;
          continue;
        }
        throw err;
      }
    }

    if (out.finishReason > 0 && BLOCK_FINISH_REASONS.has(out.finishReason)) {
      out.blockLabel = BLOCK_REASON_LABELS.get(out.finishReason) || `BLOCKED (${out.finishReason})`;
    } else if (out.finishReason === 0 && (isPolicyErrorMessage(out.finishMessage) || out.ratings.some(r => r.probability >= 2))) {
      const rsn = inferFinishReasonFromText(out.finishMessage);
      out.finishReason = rsn;
      out.blockLabel = BLOCK_REASON_LABELS.get(rsn) || 'BLOCKED';
    }
    return out;
  }

  function isRateLimitErr(err) {
    if (!err) return false;
    if (err.isRateLimit || err.status === 429 || err.code === 8) return true;
    const msg = String(err.details || err.message || err || '');
    return /\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit|too many/i.test(msg);
  }

  async function countTokensExact(text, role = 'user', modelId = null) {
    const ns = state.ns || window.default_MakerSuite;
    if (ns && (!state.countTokensFn || !state.qmFn || !state.modelProtoCls || !state.ctClientProp || !state.ctTypeKey)) scanNs(ns);
    if (!state.liveFy || !state.countTokensFn || !state.ctClientProp || !state.ctTypeKey) return null;
    const str = String(text ?? '');
    if (!str.trim()) return 0;
    const mid = modelId || Z.db?.store?.prefs?.modelId;
    let mProto = state.modelProtos.get(mid);
    if (!mProto && state.modelProtos.size > 0) mProto = state.modelProtos.values().next().value;
    if (!mProto) return null;

    const countChunk = async (chunkStr) => {
      const chunk = {
        id: 'ct_' + Math.random().toString(36).slice(2, 8),
        role: role === 'model' ? 'model' : 'user',
        text: chunkStr,
        thought: false,
        [state.ctTypeKey || 'Bb']: 'text',
      };
      const caller = { [state.ctClientProp || 'Ra']: state.liveFy };
      try {
        const val = await state.countTokensFn(caller, chunk, mProto, {});
        const num = Number(val);
        return (Number.isFinite(num) && num >= 0) ? Math.round(num) : null;
      } catch (err) {
        if (isRateLimitErr(err)) {
          const e = new Error('RATE_LIMIT_429');
          e.isRateLimit = true;
          throw e;
        }
        return null;
      }
    };

    const MAX_CT_CHUNK = 2900000;
    if (str.length <= MAX_CT_CHUNK) {
      return await countChunk(str);
    }
    let sum = 0;
    for (let pos = 0; pos < str.length; pos += MAX_CT_CHUNK) {
      const part = str.slice(pos, pos + MAX_CT_CHUNK);
      if (!part.trim()) continue;
      const c = await countChunk(part);
      if (c === null) return null;
      sum += c;
    }
    return sum;
  }

  function shouldUploadAttachmentToDrive(att) {
    const prefs = Z.db?.store?.prefs;
    if (!prefs?.uploadMediaToDrive || !att) return false;
    const k = String(att.kind || '');
    if (k === 'pdf') return prefs.driveUploadPdf !== false;
    if (k === 'video') return prefs.driveUploadVideo === true;
    if (k === 'image') return prefs.driveUploadImage === true;
    if (k === 'audio') return prefs.driveUploadAudio === true;
    return false;
  }

  function buildVideoMetadataPart(att) {
    if (!att) return null;
    const sRaw = att.startSec;
    const eRaw = att.endSec;
    const fRaw = att.fps;
    const sSec = (sRaw != null && Number.isFinite(Number(sRaw)) && Number(sRaw) >= 0) ? Math.round(Number(sRaw)) : null;
    const eSec = (eRaw != null && Number.isFinite(Number(eRaw)) && Number(eRaw) > 0) ? Math.round(Number(eRaw)) : null;
    const fps = (fRaw != null && Number.isFinite(Number(fRaw)) && Number(fRaw) >= 1 && Number(fRaw) <= 24) ? Math.round(Number(fRaw)) : null;
    if (eSec === null && (sSec === null || sSec <= 0) && fps === null) return null;
    const out = [sSec !== null && (sSec > 0 || eSec !== null) ? [sSec] : null, eSec !== null ? [eSec] : null];
    if (fps !== null) out.push(fps);
    return out;
  }

  async function countMediaTokensExact(att, modelId = null) {
    const ns = state.ns || window.default_MakerSuite;
    if (ns && (!state.countTokensFn || !state.qmFn || !state.modelProtoCls || !state.ctClientProp || !state.ctTypeKey || !state.ctDriveKeySet || !state.ctYtMetaKeysSet)) scanNs(ns);
    if (!state.liveFy || !state.countTokensFn || !state.ctClientProp || !state.ctTypeKey) return null;
    const k = String(att?.kind || '');
    if (!att || (k !== 'image' && k !== 'pdf' && k !== 'video' && k !== 'audio' && k !== 'youtube')) return null;
    const mid = modelId || Z.db?.store?.prefs?.modelId;
    let mProto = state.modelProtos.get(mid);
    if (!mProto && state.modelProtos.size > 0) mProto = state.modelProtos.values().next().value;
    if (!mProto) return null;

    const sSec = (att.startSec != null && Number.isFinite(Number(att.startSec)) && Number(att.startSec) >= 0) ? Math.round(Number(att.startSec)) : null;
    const eSec = (att.endSec != null && Number.isFinite(Number(att.endSec)) && Number(att.endSec) > 0) ? Math.round(Number(att.endSec)) : null;
    const fpsVal = (att.fps != null && Number.isFinite(Number(att.fps)) && Number(att.fps) >= 1 && Number(att.fps) <= 24) ? Math.round(Number(att.fps)) : null;

    const typeKey = state.ctTypeKey || 'Bb';
    const chunk = {
      id: 'ct_m_' + Math.random().toString(36).slice(2, 8),
      role: 'user',
    };
    let needsClientScale = false;
    if (k === 'youtube') {
      const ytId = att.youtubeId || Z.dom?.parseYouTubeUrlInfo?.(att.url || '', true)?.videoId || '';
      if (!ytId) return null;
      chunk[typeKey] = 'youtube';
      const ytObj = { videoId: ytId };
      if (eSec !== null || (sSec !== null && sSec > 0)) {
        if (sSec !== null) ytObj[state.ctYtStartKey || 'fk'] = sSec;
        if (eSec !== null) ytObj[state.ctYtEndKey || 'Vk'] = eSec;
      }
      if (fpsVal !== null) ytObj.fps = fpsVal;
      chunk[state.ctYtObjKey || 'od'] = ytObj;
    } else if (att.driveId && !isDriveForeignToAccount(att)) {
      chunk[typeKey] = k === 'image' ? 'image' : (k === 'video' ? 'video' : (k === 'audio' ? 'audio' : 'file'));
      chunk[state.ctDriveKey || 'xb'] = { id: att.driveId };
      if (k === 'video' && (eSec !== null || (sSec !== null && sSec > 0) || fpsVal !== null)) {
        const vmObj = {};
        if (eSec !== null || (sSec !== null && sSec > 0)) {
          if (sSec !== null) vmObj[state.ctYtStartKey || 'fk'] = sSec;
          if (eSec !== null) vmObj[state.ctYtEndKey || 'Vk'] = eSec;
        }
        if (fpsVal !== null) vmObj.fps = fpsVal;
        chunk[state.ctYtObjKey || 'od'] = vmObj;
      }
    } else {
      if (Number(att.size) > 25 * 1024 * 1024) {
        att._countErr = isDriveForeignToAccount(att)
          ? 'File >25 MB is linked to another account Drive; click Re-upload to current Drive'
          : 'File >25 MB inline limit; upload to Drive or enable in Drive Settings';
        return null;
      }
      const b64 = att.base64 || (att.mediaId ? await Z.db.getMediaBase64(att.mediaId) : '');
      if (!b64) return null;
      chunk[typeKey] = k === 'image' ? 'image' : (k === 'audio' ? 'audio' : 'file');
      const inlineKey = k === 'image'
        ? (state.ctImgInlineKey || 'Xe')
        : (k === 'audio' ? (state.ctAudInlineKey || 'Jk') : (state.ctFileInlineKey || 'Ed'));
      const defMime = k === 'image' ? 'image/png' : (k === 'video' ? 'video/mp4' : (k === 'audio' ? 'audio/mpeg' : 'application/pdf'));
      chunk[inlineKey] = { [state.ctBytesKey || 'rc']: b64, mimeType: att.mimeType || defMime };
      if (k === 'video' && (fpsVal !== null && fpsVal > 1 || eSec !== null || (sSec !== null && sSec > 0))) {
        needsClientScale = true;
      }
    }
    try {
      const caller = { [state.ctClientProp || 'Ra']: state.liveFy };
      const val = await state.countTokensFn(caller, chunk, mProto, { mediaResolution: () => 3 });
      let num = Number(val);
      delete att._countErr;
      if (!Number.isFinite(num) || num < 0) return null;
      if (needsClientScale) {
        const dur = Number(att.duration) > 0 ? Number(att.duration) : 0;
        let clipRatio = 1;
        if (dur > 0 && (eSec !== null || (sSec !== null && sSec > 0))) {
          const stSec = Math.min(dur, Math.max(0, sSec || 0));
          const enSec = eSec !== null ? Math.min(dur, Math.max(stSec + 0.5, eSec)) : dur;
          clipRatio = Math.max(0.05, Math.min(1, (enSec - stSec) / dur));
        }
        const fMul = fpsVal !== null ? fpsVal : 1;
        num = Math.max(1, num * clipRatio * fMul);
      }
      return Math.round(num);
    } catch (err) {
      if (isRateLimitErr(err)) {
        const e = new Error('RATE_LIMIT_429');
        e.isRateLimit = true;
        throw e;
      }
      const msg = String(err?.details || err?.message || err || '');
      if (msg) att._countErr = msg;
      return null;
    }
  }

  async function transcribeAudioBlob(blob) {
    const ns = state.ns || window.default_MakerSuite;
    if (ns && (!state.sttFn || !state.uxFyProp || !state.uxAaProp)) scanNs(ns);
    if (ns && (!state.uxFyProp || !state.uxAaProp)) resolveSttProps(ns);
    if (!state.liveFy || !state.aa || !state.sttFn) {
      throw new Error('Speech-to-Text RPC is unavailable right now');
    }
    if (!state.uxFyProp || !state.uxAaProp) {
      throw new Error('Speech-to-Text binding properties could not be resolved');
    }
    if (!blob || blob.size === 0) return '';
    try {
      const aaReady = getAaReadyPromise(state.aa);
      if (aaReady) await aaReady;
    } catch (_) {}
    const invokeStt = async () => {
      const caller = { [state.uxFyProp]: state.liveFy, [state.uxAaProp]: state.aa };
      return await state.sttFn(caller, blob);
    };
    let resp;
    let reResolvedProps = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        resp = await invokeStt();
        break;
      } catch (err) {
        const msg = String(err?.message || err);
        if (!reResolvedProps && err instanceof TypeError && ns) {
          reResolvedProps = true;
          if (resolveSttProps(ns, true)) continue;
        }
        if ((msg.includes('403') || msg.includes('permission')) && attempt < 2) {
          await new Promise(r => setTimeout(r, attempt === 0 ? 1200 : 2200));
        } else {
          throw err;
        }
      }
    }
    const arr = unwrapVal(resp) || [];
    const txt = typeof arr[0] === 'string' ? arr[0] : '';
    return txt === 'ERROR_NO_AUDIO' ? '' : txt;
  }

  function diagnoseGoogleDeps() {
    const requiredFns = [
      ['ns', state.ns],
      ['ey', state.ey],
      ['aa', state.aa],
      ['fyCls', state.fyCls],
      ['liveFy', state.liveFy],
      ['reqCls', state.reqCls],
      ['waaTokenFn', state.waaTokenFn],
      ['zaFn', state.zaFn],
      ['listModelsFn', state.listModelsFn],
      ['lmReqCls', state.lmReqCls],
      ['qmFn', state.qmFn],
      ['modelProtoCls', state.modelProtoCls],
      ['countTokensFn', state.countTokensFn],
      ['genAccessTokenFn', state.genAccessTokenFn],
      ['genAccessTokenReqFn', state.genAccessTokenReqFn],
      ['sttFn', state.sttFn],
    ];
    const requiredProps = [
      ['eyProp', state.eyProp],
      ['urlProp', state.urlProp],
      ['uxFyProp', state.uxFyProp],
      ['uxAaProp', state.uxAaProp],
      ['ctClientProp', state.ctClientProp],
      ['ctTypeKey', state.ctTypeKey],
      ['ctDriveKey', state.ctDriveKey],
      ['ctImgInlineKey', state.ctImgInlineKey],
      ['ctFileInlineKey', state.ctFileInlineKey],
      ['ctAudInlineKey', state.ctAudInlineKey],
      ['ctYtObjKey', state.ctYtObjKey],
      ['ctYtStartKey', state.ctYtStartKey],
      ['ctYtEndKey', state.ctYtEndKey],
      ['ctBytesKey', state.ctBytesKey],
    ];
    const missing = [];
    const resolved = {};
    for (const [k, v] of requiredFns) {
      resolved[k] = Boolean(v);
      if (!v) missing.push(k);
    }
    for (const [k, v] of requiredProps) {
      resolved[k] = v || null;
      if (!v) missing.push(k);
    }
    const rpcEndpoints = {};
    for (const ep of ['GenerateContent', 'GenerateImage', 'GenerateVideo', 'ListModels', 'CountTokens']) {
      const m = findFyRpcMethod(ep);
      rpcEndpoints[ep] = m ? m.name : null;
    }
    return {
      ok: missing.length === 0,
      missing,
      resolved,
      rpcEndpoints,
      modelsCount: state.models.length,
      modelProtosCount: state.modelProtos.size,
      fastHashInfo: state.fastHashInfo || null,
    };
  }

  Z.on('rpc:error', (msg) => {
    state.errorText = String(msg || '');
    Z.emit('rpc:status');
  });

  Z.rpc = {
    state,
    THINKING_LEVEL_LABELS,
    BLOCK_FINISH_REASONS,
    BLOCK_REASON_LABELS,
    parseChunkParts,
    getModelMeta,
    getModelDisplayName,
    getEffectiveThinkingLevel,
    setThinkingLevelForModel,
    getDefaultMediaResolutionForModel,
    buildGenerationConfig,
    isChatGenerating,
    isAnyGenerating,
    hasUnreadReady,
    clearUnreadReady,
    computeFastSha256Hex,
    installFastChecksumWrappers,
    countTokensExact,
    countMediaTokensExact,
    shouldUploadAttachmentToDrive,
    isDriveForeignToAccount,
    formatTextAttachmentForModel,
    getDriveBearerToken,
    uploadBlobToDrive,
    downloadDriveBlob,
    deleteDriveFile,
    listDrivePromptFiles,
    getDriveFileMeta,
    transcribeAudioBlob,
    runGeneration,
    runDualGeneration,
    stopGeneration,
    rerunTurn,
    rerunDualTurn,
    findFirstUndecidedAbGroup,
    streamRawGenerateContent,
    base64ToBlob,
    wipeOriginalSite,
    getAccountInfo,
    buildSwitchAccountUrl,
    fetchModels,
    findFyRpcMethod,
    diagnoseGoogleDeps,
  };
  installNsTrap();
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 03_rpc_engine.js <<<<<<<<<<<<<<<<<<<<


