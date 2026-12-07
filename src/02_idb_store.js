// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 02_idb_store.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 02: INDEXEDDB ХРАНИЛИЩЕ (chats + chat_bodies + prompts + kv) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('02_idb_store', { name: 'IndexedDB Persistence & Sync' })) return;

  const { uid } = Z.dom;
  const LEGACY_CHATS_KEY = 'ais_zero_chats_v1';
  const LEGACY_PROMPTS_KEY = 'ais_zero_prompts_v1';
  const LEGACY_PREFS_KEY = 'ais_zero_prefs_v1';
  const IDB_NAME = 'ais_zero_db_v1';
  const IDB_VERSION = 2;
  const MEDIA_THUMB_KEY_PREFIX = 'mthumb_';

  const DEFAULT_PREFS = {
    modelId: 'models/gemini-3.5-flash-lite',
    thinkingLevel: null,
    thinkingLevelsByModel: {},
    useThinking: true,
    temperature: 1,
    topP: 0.95,
    maxOutputTokens: 65536,
    activeSystemId: 'pr_short',
    activeChatId: null,
    themeId: 'default',
    customThemes: {},
    themeOverrides: {},
    chatMaxWidthPx: 1000,
    userFontSizePx: 14,
    modelFontSizePx: 14,
    codeFontSizePx: 13,
    thoughtFontSizePx: 12.5,
    previewFontSizePx: 12,
    composerFontSizePx: 14,
    turnGapPx: 6,
    scrollbarWidthPx: 6,
    chatBgId: 'builtin_slowpoke_google',
    chatBgBlurPx: 0,
    chatBgOpacity: 80,
    bgOpUser: 85,
    bgOpModel: 90,
    bgOpThoughts: 70,
    bgOpCode: 100,
    bgOpComposer: 90,
    bgOpSidebars: 75,
    bgOpTopbar: 75,
    codeWrapLines: true,
    collapseAllCode: false,
    hideThoughtsCtx: false,
    leftCollapsed: false,
    rightCollapsed: false,
    runSettingsCollapsed: true,
    useGoogleSearch: false,
    useUrlContext: false,
    useCodeExecution: false,
    uploadMediaToDrive: false,
    driveUploadPdf: true,
    driveUploadVideo: false,
    driveUploadImage: false,
    driveUploadAudio: false,
    autoFileLargePaste: true,
    driveSplitUseTok: false,
    driveSplitMaxTok: 100000,
    driveSplitUsePages: true,
    driveSplitMaxPages: 900,
    driveSplitUseMb: true,
    driveSplitMaxMb: 48,
    exportIncludeImages: true,
    exportIncludePdfs: true,
    exportIncludeMedia: true,
    chatSearchExact: true,
    chatSearchCase: false,
    bookmarks: [],
  };

  function computeChatPreview(msgs) {
    if (!Array.isArray(msgs)) return { previewText: '', previewRole: '' };
    for (const m of msgs) {
      const txt = String(m?.text || '').replace(/\s+/g, ' ').trim();
      if (txt) {
        return { previewText: txt.slice(0, 260), previewRole: m.role || 'user' };
      }
    }
    return { previewText: '', previewRole: '' };
  }

  function loadLegacyJson(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return null;
  }

  function idbReq(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IDB request failed'));
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IDB tx error'));
      tx.onabort = () => reject(tx.error || new Error('IDB tx aborted'));
    });
  }

  const store = {
    db: null,
    initPromise: null,
    ready: false,
    bc: null,
    chats: [],
    bodies: new Map(),
    drafts: new Map(),
    prompts: [],
    snippets: [],
    folders: { chat: [], prompt: [] },
    prefs: { ...DEFAULT_PREFS },
    exactTokEntries: [],
    bgs: [],
    bgUrls: new Map(),
    bgThumbUrls: new Map(),
    styleRefs: [],
    styleRefUrls: new Map(),
    styleRefThumbUrls: new Map(),
    mediaUrls: new Map(),
    mediaThumbUrls: new Map(),
    existingMediaIds: new Set(),
    mediaKeysLoaded: false,
    draftAttachments: new Map(),
    driveMap: new Map(),
    dirtyChats: new Set(),
    dirtyDrafts: new Set(),
    dirtyDraftAtts: new Set(),
    dirtyPrompts: new Set(),
    dirtySnippets: false,
    dirtyFolders: false,
    dirtyPrefs: false,
    flushTimer: null,
  };
  const DRAFT_KEY_PREFIX = 'draft:';
  const DRAFT_ATT_KEY_PREFIX = 'draft_att:';
  const BG_KEY_PREFIX = 'bg_img:';
  const STYLE_REF_KEY_PREFIX = 'style_ref:';
  const TOKCACHE_KV_KEY = 'tokcache_v1';
  const DRIVE_MAP_KV_KEY = 'drive_map_v1';
  const SNIPPETS_KV_KEY = 'quick_snippets_v1';
  const FOLDERS_KV_KEY = 'folders_v1';

  function normalizeFolderList(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const f = raw[i];
      if (!f || typeof f !== 'object' || !f.id || seen.has(f.id)) continue;
      seen.add(f.id);
      out.push({
        id: String(f.id),
        title: String(f.title || '').trim() || 'Untitled folder',
        starred: Boolean(f.starred),
        collapsed: Boolean(f.collapsed),
        sortOrder: Number(f.sortOrder) || 0,
        updatedAt: Number(f.updatedAt) || 0,
      });
    }
    return sortDescOrder(out);
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('chats')) {
          const st = db.createObjectStore('chats', { keyPath: 'id' });
          st.createIndex('sortOrder', 'sortOrder', { unique: false });
        }
        if (!db.objectStoreNames.contains('chat_bodies')) db.createObjectStore('chat_bodies', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('prompts')) {
          const st = db.createObjectStore('prompts', { keyPath: 'id' });
          st.createIndex('sortOrder', 'sortOrder', { unique: false });
        }
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
  }

  function sortDescOrder(arr) {
    return arr.sort((a, b) => (b.sortOrder || b.updatedAt || 0) - (a.sortOrder || a.updatedAt || 0));
  }

  function loadChatBody(chatId, forceReload = false) {
    if (!store.db || !chatId) return Promise.resolve([]);
    if (!forceReload && store.bodies.has(chatId)) return Promise.resolve(store.bodies.get(chatId));
    return (async () => {
      const tx = store.db.transaction(['chat_bodies'], 'readonly');
      const rec = await idbReq(tx.objectStore('chat_bodies').get(chatId));
      await txDone(tx);
      const msgs = Array.isArray(rec?.messages) ? rec.messages : [];
      store.bodies.set(chatId, msgs);
      return msgs;
    })();
  }

  // ---------- Межвкладочная синхронизация и блокировка одного чата в 2 вкладках ----------
  const TAB_ID = uid('tab');
  const TAB_CHAT_SESSION_KEY = 'ais_zero_tab_chat';
  const LOCK_PREFIX = 'ais_zero_chat_';
  const remoteTabClaims = new Map(); // tabId -> chatId
  const liveLockChatIds = new Set(); // актуальные chatId из navigator.locks.query()
  let lockPollTimer = 0;
  let heldChatId = null;
  let pendingLockChatId = null;
  let lockReqSeq = 0;
  let selectChatSeq = 0;
  let releaseHeldLock = null;
  let heldLockDoneP = Promise.resolve();
  let lockQueue = Promise.resolve();

  try { window.__aisZeroReleaseChatLock?.(); } catch (_) {}
  window.__aisZeroReleaseChatLock = null;

  function notifySync(kind, id, extra = null) {
    try { store.bc?.postMessage(extra ? { kind, id, ...extra } : { kind, id }); } catch (_) {}
  }

  async function refreshRemoteLocks() {
    if (!navigator.locks?.query) return;
    try {
      const snap = await navigator.locks.query();
      const next = new Set();
      for (const l of snap?.held || []) {
        if (typeof l?.name === 'string' && l.name.startsWith(LOCK_PREFIX)) {
          const cid = l.name.slice(LOCK_PREFIX.length);
          if (cid && cid !== heldChatId && cid !== pendingLockChatId) next.add(cid);
        }
      }
      let changed = next.size !== liveLockChatIds.size;
      if (!changed) {
        for (const id of next) if (!liveLockChatIds.has(id)) { changed = true; break; }
      }
      if (changed) {
        liveLockChatIds.clear();
        for (const id of next) liveLockChatIds.add(id);
        for (const [tid, cid] of remoteTabClaims) {
          if (cid && cid !== heldChatId && cid !== pendingLockChatId && !liveLockChatIds.has(cid)) remoteTabClaims.delete(tid);
        }
        Z.emit('db:remote-claim', { refreshed: true });
      }
    } catch (_) {}
  }

  function hasRemoteClaimSync(chatId) {
    if (!chatId || chatId === heldChatId || chatId === pendingLockChatId) return false;
    if (liveLockChatIds.has(chatId)) return true;
    if (!navigator.locks?.query) {
      for (const [tid, cid] of remoteTabClaims) {
        if (tid !== TAB_ID && cid === chatId) return true;
      }
    }
    return false;
  }

  function releaseActiveChatLock(keepPending = false) {
    if (!keepPending) pendingLockChatId = null;
    heldChatId = null;
    const waitDone = heldLockDoneP;
    if (releaseHeldLock) {
      try { releaseHeldLock(); } catch (_) {}
      releaseHeldLock = null;
    }
    if (window.__aisZeroReleaseChatLock) {
      try { window.__aisZeroReleaseChatLock(); } catch (_) {}
      window.__aisZeroReleaseChatLock = null;
    }
    notifySync('tab-claim', TAB_ID, { chatId: null });
    return waitDone;
  }

  function acquireChatLock(chatId) {
    try { if (window.top !== window.self) return Promise.resolve(false); } catch (_) { return Promise.resolve(false); }
    const myLockSeq = ++lockReqSeq;
    if (!chatId) {
      pendingLockChatId = null;
      const runRel = lockQueue.then(() => releaseActiveChatLock()).then(() => true, () => true);
      lockQueue = runRel.then(() => undefined, () => undefined);
      return runRel;
    }
    if (heldChatId === chatId && releaseHeldLock) {
      pendingLockChatId = null;
      try { sessionStorage.setItem(TAB_CHAT_SESSION_KEY, chatId); } catch (_) {}
      notifySync('tab-claim', TAB_ID, { chatId });
      return Promise.resolve(true);
    }
    if (!navigator.locks?.request) {
      pendingLockChatId = null;
      releaseActiveChatLock();
      heldChatId = chatId;
      try { sessionStorage.setItem(TAB_CHAT_SESSION_KEY, chatId); } catch (_) {}
      notifySync('tab-claim', TAB_ID, { chatId });
      return Promise.resolve(true);
    }
    pendingLockChatId = chatId;
    const run = lockQueue.then(async () => {
      if (myLockSeq !== lockReqSeq) {
        if (pendingLockChatId === chatId) pendingLockChatId = null;
        return true;
      }
      await releaseActiveChatLock(true);
      if (myLockSeq !== lockReqSeq) {
        if (pendingLockChatId === chatId) pendingLockChatId = null;
        return true;
      }
      return new Promise((resolve) => {
        const reqP = navigator.locks.request(`ais_zero_chat_${chatId}`, { ifAvailable: true }, (lock) => {
          if (myLockSeq !== lockReqSeq) {
            if (pendingLockChatId === chatId) pendingLockChatId = null;
            resolve(true);
            return;
          }
          if (!lock) {
            if (pendingLockChatId === chatId) pendingLockChatId = null;
            resolve(false);
            return;
          }
          if (pendingLockChatId === chatId) pendingLockChatId = null;
          heldChatId = chatId;
          try { sessionStorage.setItem(TAB_CHAT_SESSION_KEY, chatId); } catch (_) {}
          notifySync('tab-claim', TAB_ID, { chatId });
          let relFn = null;
          const holdP = new Promise((r) => { relFn = r; });
          releaseHeldLock = relFn;
          window.__aisZeroReleaseChatLock = relFn;
          resolve(true);
          return holdP;
        });
        heldLockDoneP = reqP.catch(() => {});
        reqP.catch(() => {
          if (pendingLockChatId === chatId) pendingLockChatId = null;
          resolve(true);
        });
      });
    });
    lockQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function isChatOpenInOtherTab(chatId) {
    if (!chatId || chatId === heldChatId) return false;
    if (!navigator.locks?.request) {
      for (const [tid, cid] of remoteTabClaims) {
        if (tid !== TAB_ID && cid === chatId) return true;
      }
      return false;
    }
    try {
      return await navigator.locks.request(`ais_zero_chat_${chatId}`, { ifAvailable: true }, (lock) => !lock);
    } catch (_) {
      return false;
    }
  }

  async function onRemoteSync(msg) {
    if (!store.db || !msg) return;
    if (msg.kind === 'tab-claim') {
      const tid = msg.id;
      if (tid && tid !== TAB_ID) {
        if (msg.chatId) remoteTabClaims.set(tid, msg.chatId);
        else remoteTabClaims.delete(tid);
        await refreshRemoteLocks();
        Z.emit('db:remote-claim', { tabId: tid, chatId: msg.chatId || null });
      }
      return;
    }
    if (msg.kind === 'tab-who') {
      if (msg.id !== TAB_ID && heldChatId) {
        notifySync('tab-claim', TAB_ID, { chatId: heldChatId });
      }
      return;
    }
    if (msg.kind === 'chats') {
      const tx = store.db.transaction(['chats'], 'readonly');
      const chats = await idbReq(tx.objectStore('chats').getAll());
      await txDone(tx);
      store.chats = sortDescOrder(chats);
      if (msg.id && msg.id !== store.prefs.activeChatId && !Z.rpc?.isChatGenerating?.(msg.id)) {
        store.bodies.delete(msg.id);
      }
      Z.emit('sync:chats', msg.id);
    } else if (msg.kind === 'prompts') {
      const tx = store.db.transaction(['prompts'], 'readonly');
      const prompts = await idbReq(tx.objectStore('prompts').getAll());
      await txDone(tx);
      store.prompts = sortDescOrder(prompts);
      Z.emit('sync:prompts', msg.id);
    } else if (msg.kind === 'snippets') {
      const tx = store.db.transaction(['kv'], 'readonly');
      const rec = await idbReq(tx.objectStore('kv').get(SNIPPETS_KV_KEY));
      await txDone(tx);
      store.snippets = Array.isArray(rec?.value)
        ? sortDescOrder(rec.value.filter(s => s && typeof s === 'object' && s.id).map(s => ({ ...s })))
        : [];
      Z.emit('snippets:changed', { snippets: store.snippets });
    } else if (msg.kind === 'folders') {
      const tx = store.db.transaction(['kv'], 'readonly');
      const rec = await idbReq(tx.objectStore('kv').get(FOLDERS_KV_KEY));
      await txDone(tx);
      const val = rec?.value && typeof rec.value === 'object' ? rec.value : {};
      store.folders = {
        chat: normalizeFolderList(val.chat),
        prompt: normalizeFolderList(val.prompt),
      };
      Z.emit('folders:changed', { kind: 'all' });
    }
  }

  async function initDb() {
    if (store.initPromise) return store.initPromise;
    store.initPromise = (async () => {
      const db = await openDatabase();
      store.db = db;

      try {
        store.bc = new BroadcastChannel('ais_zero_sync');
        store.bc.onmessage = (ev) => onRemoteSync(ev.data);
      } catch (_) {}

      const hasMediaStore = db.objectStoreNames.contains('media');
      const tx = db.transaction(hasMediaStore ? ['chats', 'prompts', 'kv', 'media'] : ['chats', 'prompts', 'kv'], 'readonly');
      let [chats, prompts, kvAll, mediaKeys] = await Promise.all([
        idbReq(tx.objectStore('chats').getAll()),
        idbReq(tx.objectStore('prompts').getAll()),
        idbReq(tx.objectStore('kv').getAll()),
        hasMediaStore ? idbReq(tx.objectStore('media').getAllKeys()) : Promise.resolve([]),
      ]);
      await txDone(tx);
      store.existingMediaIds = new Set(Array.isArray(mediaKeys) ? mediaKeys : []);
      store.mediaKeysLoaded = true;
      const kvList = Array.isArray(kvAll) ? kvAll : [];
      const prefsRec = kvList.find(r => r?.key === 'prefs') || null;
      store.drafts.clear();
      store.draftAttachments.clear();
      store.driveMap.clear();
      store.bgs = [];
      store.styleRefs = [];
      store.exactTokEntries = [];
      store.snippets = [];
      store.folders = { chat: [], prompt: [] };
      for (let i = 0; i < kvList.length; i++) {
        const rec = kvList[i];
        if (typeof rec?.key !== 'string') continue;
        if (rec.key.startsWith(DRAFT_KEY_PREFIX)) {
          const cid = rec.key.slice(DRAFT_KEY_PREFIX.length);
          const val = String(rec.value ?? '');
          if (cid && val) store.drafts.set(cid, val);
        } else if (rec.key.startsWith(DRAFT_ATT_KEY_PREFIX)) {
          const cid = rec.key.slice(DRAFT_ATT_KEY_PREFIX.length);
          if (cid && Array.isArray(rec.value) && rec.value.length) {
            store.draftAttachments.set(cid, rec.value.map(serializeAttachment).filter(Boolean));
          }
        } else if (rec.key === TOKCACHE_KV_KEY) {
          if (Array.isArray(rec.value)) store.exactTokEntries = rec.value;
        } else if (rec.key === SNIPPETS_KV_KEY) {
          if (Array.isArray(rec.value)) {
            store.snippets = sortDescOrder(rec.value.filter(s => s && typeof s === 'object' && s.id).map(s => ({ ...s })));
          }
        } else if (rec.key === FOLDERS_KV_KEY) {
          if (rec.value && typeof rec.value === 'object') {
            store.folders = {
              chat: normalizeFolderList(rec.value.chat),
              prompt: normalizeFolderList(rec.value.prompt),
            };
          }
        } else if (rec.key === DRIVE_MAP_KV_KEY) {
          if (rec.value && typeof rec.value === 'object') {
            for (const [sha, entry] of Object.entries(rec.value)) {
              if (sha && entry?.driveId) store.driveMap.set(sha, entry);
            }
          }
        } else if (rec.key.startsWith(BG_KEY_PREFIX)) {
          const v = rec.value;
          if (v && v.id && v.blob) {
            store.bgs.push(v);
            if (v.coverUrl) store.bgThumbUrls.set(v.id, v.coverUrl);
          }
        } else if (rec.key.startsWith(STYLE_REF_KEY_PREFIX)) {
          const v = rec.value;
          if (v && v.id && v.blob) {
            store.styleRefs.push(v);
            if (v.coverUrl) store.styleRefThumbUrls.set(v.id, v.coverUrl);
          }
        } else if (rec.key.startsWith(MEDIA_THUMB_KEY_PREFIX)) {
          const mid = rec.key.slice(MEDIA_THUMB_KEY_PREFIX.length);
          if (mid && typeof rec.value === 'string' && rec.value) {
            store.mediaThumbUrls.set(mid, rec.value);
          }
        }
      }
      store.bgs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      store.styleRefs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setTimeout(() => { warmKvImageThumbs().catch(() => {}); }, 1200);

      if (!chats.length && !prompts.length && !prefsRec) {
        const legacyChats = loadLegacyJson(LEGACY_CHATS_KEY);
        const legacyPrompts = loadLegacyJson(LEGACY_PROMPTS_KEY);
        const legacyPrefs = loadLegacyJson(LEGACY_PREFS_KEY);
        const now = Date.now();
        const bodiesToWrite = [];

        if (legacyChats && Array.isArray(legacyChats.chats) && legacyChats.chats.length) {
          chats = legacyChats.chats.map((c, idx) => {
            const msgs = Array.isArray(c.messages) ? c.messages : [];
            bodiesToWrite.push({ id: c.id, messages: msgs });
            return { id: c.id, title: c.title || 'Untitled', sortOrder: now - idx, updatedAt: c.updatedAt || now, messageCount: msgs.length };
          });
          store.prefs.activeChatId = legacyChats.activeId || chats[0].id;
        } else {
          const firstId = uid('chat');
          chats = [{ id: firstId, title: 'New chat', sortOrder: now, updatedAt: now, messageCount: 0 }];
          bodiesToWrite.push({ id: firstId, messages: [] });
          store.prefs.activeChatId = firstId;
        }

        if (legacyPrompts && Array.isArray(legacyPrompts.prompts)) {
          prompts = legacyPrompts.prompts.map((p, idx) => ({
            id: p.id, title: p.title || '', text: p.text || '', sortOrder: now - idx, updatedAt: now,
          }));
          store.prefs.activeSystemId = legacyPrompts.activeSystemId ?? null;
        } else {
          prompts = [
            { id: 'pr_short', title: 'Concise assistant', text: 'Answer concisely, directly, and in the user’s language.', sortOrder: now + 1, updatedAt: now },
            { id: 'pr_coder', title: 'Senior developer', text: 'Write clean, working code with clear examples and no fluff.', sortOrder: now, updatedAt: now },
          ];
          store.prefs.activeSystemId = 'pr_short';
        }

        if (legacyPrefs) {
          if (typeof legacyPrefs.modelId === 'string') store.prefs.modelId = legacyPrefs.modelId;
          if (typeof legacyPrefs.useThinking === 'boolean') store.prefs.useThinking = legacyPrefs.useThinking;
        }

        const wtx = db.transaction(['chats', 'chat_bodies', 'prompts', 'kv'], 'readwrite');
        for (const c of chats) wtx.objectStore('chats').put(c);
        for (const b of bodiesToWrite) {
          store.bodies.set(b.id, b.messages);
          wtx.objectStore('chat_bodies').put(b);
        }
        for (const p of prompts) wtx.objectStore('prompts').put(p);
        wtx.objectStore('kv').put({ key: 'prefs', value: { ...store.prefs } });
        await txDone(wtx);

        try {
          localStorage.removeItem(LEGACY_CHATS_KEY);
          localStorage.removeItem(LEGACY_PROMPTS_KEY);
          localStorage.removeItem(LEGACY_PREFS_KEY);
        } catch (_) {}
      } else {
        if (prefsRec && prefsRec.value) Object.assign(store.prefs, prefsRec.value);
        if (!chats.length) {
          const now = Date.now();
          const firstId = uid('chat');
          chats = [{ id: firstId, title: 'New chat', sortOrder: now, updatedAt: now, messageCount: 0 }];
          store.bodies.set(firstId, []);
          store.prefs.activeChatId = firstId;
          const wtx = db.transaction(['chats', 'chat_bodies', 'kv'], 'readwrite');
          wtx.objectStore('chats').put(chats[0]);
          wtx.objectStore('chat_bodies').put({ id: firstId, messages: [] });
          wtx.objectStore('kv').put({ key: 'prefs', value: { ...store.prefs } });
          await txDone(wtx);
        }
      }

      store.chats = sortDescOrder(chats);
      store.prompts = sortDescOrder(prompts);

      let preferredId = null;
      try { preferredId = sessionStorage.getItem(TAB_CHAT_SESSION_KEY); } catch (_) {}
      if (preferredId && store.chats.some(c => c.id === preferredId)) {
        store.prefs.activeChatId = preferredId;
      }
      if (!store.prefs.activeChatId || !store.chats.some(c => c.id === store.prefs.activeChatId)) {
        store.prefs.activeChatId = store.chats[0]?.id || null;
      }

      // Не открываем один и тот же чат одновременно в двух вкладках (при быстром F5 даём локу прошлых миллисекунд освободиться)
      let chosenId = store.prefs.activeChatId;
      let lockedOk = chosenId ? await acquireChatLock(chosenId) : true;
      if (chosenId && !lockedOk && preferredId && preferredId === chosenId) {
        for (const waitMs of [80, 160]) {
          await new Promise(r => setTimeout(r, waitMs));
          lockedOk = await acquireChatLock(chosenId);
          if (lockedOk) break;
        }
      }
      if (chosenId && !lockedOk) {
        const failedInitId = chosenId;
        chosenId = null;
        for (const c of store.chats) {
          if (c.id === failedInitId) continue;
          if (await acquireChatLock(c.id)) {
            chosenId = c.id;
            break;
          }
        }
        if (!chosenId) {
          const now = Date.now();
          const newId = uid('chat');
          const emptyChat = { id: newId, title: 'New chat', sortOrder: now, updatedAt: now, messageCount: 0 };
          store.chats.unshift(emptyChat);
          store.bodies.set(newId, []);
          const wtx = db.transaction(['chats', 'chat_bodies'], 'readwrite');
          wtx.objectStore('chats').put(emptyChat);
          wtx.objectStore('chat_bodies').put({ id: newId, messages: [] });
          await txDone(wtx);
          await acquireChatLock(newId);
          notifySync('chats', newId);
          chosenId = newId;
        }
        store.prefs.activeChatId = chosenId;
      }

      if (store.prefs.activeChatId && !store.bodies.has(store.prefs.activeChatId)) {
        await loadChatBody(store.prefs.activeChatId);
      }

      if (!store.prefs.perChatPromptsV1) {
        const initChat = store.chats.find(c => c.id === store.prefs.activeChatId);
        if (initChat && initChat.systemPromptId === undefined && store.prefs.activeSystemId) {
          initChat.systemPromptId = store.prefs.activeSystemId;
          store.dirtyChats.add(initChat.id);
        }
        store.prefs.perChatPromptsV1 = true;
        store.dirtyPrefs = true;
        await flushPendingSaves();
      }
      if (!store.prefs.builtinBgV1) {
        store.prefs.builtinBgV1 = true;
        if (!store.prefs.chatBgId) {
          store.prefs.chatBgId = Z.builtinBgs?.DEFAULT_BG_ID || 'builtin_slowpoke_google';
        }
        store.dirtyPrefs = true;
        await flushPendingSaves();
      }
      if (!store.prefs.remakeOpacityV2) {
        store.prefs.remakeOpacityV2 = true;
        delete store.prefs.chatBgFitMode;
        const p = store.prefs;
        const untouched = p.chatBgOpacity === 100 && p.bgOpUser === 100 && p.bgOpModel === 100
          && p.bgOpThoughts === 100 && p.bgOpCode === 100 && p.bgOpComposer === 100
          && p.bgOpSidebars === 100 && p.bgOpTopbar === 100;
        if (untouched) {
          p.chatBgBlurPx = 0;
          p.chatBgOpacity = 80;
          p.bgOpUser = 85;
          p.bgOpModel = 90;
          p.bgOpThoughts = 70;
          p.bgOpCode = 100;
          p.bgOpComposer = 90;
          p.bgOpSidebars = 75;
          p.bgOpTopbar = 75;
        }
        store.dirtyPrefs = true;
        await flushPendingSaves();
      }
      syncActivePromptFromChat(store.chats.find(c => c.id === store.prefs.activeChatId));

      store.ready = true;
      notifySync('tab-who', TAB_ID);
      await refreshRemoteLocks();
      if (!lockPollTimer && navigator.locks?.query) {
        lockPollTimer = setInterval(refreshRemoteLocks, 1500);
      }
      Z.emit('db:ready', store);
      setTimeout(() => warmAllChatBodies(), 80);
    })().catch((err) => {
      Z.emit('rpc:error', 'IndexedDB: ' + String(err?.message || err));
    });
    return store.initPromise;
  }

  function serializeAttachment(att) {
    if (!att || typeof att !== 'object') return null;
    const kRaw = att.kind;
    const normKind = (kRaw === 'image' || kRaw === 'pdf' || kRaw === 'video' || kRaw === 'audio' || kRaw === 'youtube') ? kRaw : 'text';
    const out = {
      id: String(att.id || uid('att')),
      kind: normKind,
      name: String(att.name || (normKind === 'youtube' ? (`YouTube · ${att.youtubeId || 'video'}`) : 'file')),
      mimeType: String(att.mimeType || (normKind === 'youtube' ? 'video/youtube' : 'application/octet-stream')),
      size: normKind === 'youtube' ? 0 : Math.max(0, Number(att.size) || 0),
    };
    if (att.sha256) out.sha256 = String(att.sha256);
    if (att.mediaId) out.mediaId = String(att.mediaId);
    if (att.driveId) out.driveId = String(att.driveId);
    if (att.driveOwner) out.driveOwner = String(att.driveOwner);
    if (out.kind === 'youtube') {
      if (att.youtubeId) out.youtubeId = String(att.youtubeId);
      if (att.url) out.url = String(att.url);
    }
    if (out.kind === 'youtube' || out.kind === 'video' || out.kind === 'audio') {
      if (att.startSec != null && Number.isFinite(Number(att.startSec)) && Number(att.startSec) >= 0) {
        out.startSec = Math.round(Number(att.startSec));
      }
      if (att.endSec != null && Number.isFinite(Number(att.endSec)) && Number(att.endSec) > 0) {
        out.endSec = Math.round(Number(att.endSec));
      }
      if ((out.kind === 'youtube' || out.kind === 'video') && att.fps != null && Number.isFinite(Number(att.fps)) && Number(att.fps) >= 1 && Number(att.fps) <= 24) {
        out.fps = Math.round(Number(att.fps));
      }
      if (att.duration != null && Number.isFinite(Number(att.duration)) && Number(att.duration) > 0) {
        out.duration = Math.round(Number(att.duration) * 100) / 100;
      }
    }
    if (out.kind === 'pdf') {
      if (Number.isFinite(Number(att.pageCount)) && Number(att.pageCount) > 0) out.pageCount = Math.round(Number(att.pageCount));
      if (att.coverUrl && typeof att.coverUrl === 'string' && att.coverUrl.length <= 262144) out.coverUrl = att.coverUrl;
    }
    if (out.kind === 'text') out.text = String(att.text ?? '');
    if (Number(att.tokenCount) > 0 && Number.isFinite(Number(att.tokenCount))) out.tokenCount = Math.round(Number(att.tokenCount));
    if (att.tokenExact) out.tokenExact = true;
    if (att.tokenTcSig) out.tokenTcSig = String(att.tokenTcSig);
    if (att.mediaRes) out.mediaRes = Number(att.mediaRes);
    if (att.hidden) out.hidden = true;
    if (att.trimmed) out.trimmed = true;
    return out;
  }

  function serializeChatMessage(m) {
    const copy = { ...m };
    if (Array.isArray(m.attachments)) {
      const cleanAtts = m.attachments.map(serializeAttachment).filter(Boolean);
      if (cleanAtts.length) copy.attachments = cleanAtts;
      else delete copy.attachments;
    }
    return copy;
  }

  function flushPendingSaves() {
    if (store.flushTimer) {
      clearTimeout(store.flushTimer);
      store.flushTimer = null;
    }
    if (!store.db || !store.ready) return Promise.resolve();
    const chatIds = Array.from(store.dirtyChats);
    const promptIds = Array.from(store.dirtyPrompts);
    const draftIds = Array.from(store.dirtyDrafts);
    const draftAttIds = Array.from(store.dirtyDraftAtts);
    const needPrefs = store.dirtyPrefs;
    const needSnippets = store.dirtySnippets;
    const needFolders = store.dirtyFolders;
    if (!chatIds.length && !promptIds.length && !draftIds.length && !draftAttIds.length && !needPrefs && !needSnippets && !needFolders) return Promise.resolve();

    store.dirtyChats.clear();
    store.dirtyPrompts.clear();
    store.dirtyDrafts.clear();
    store.dirtyDraftAtts.clear();
    store.dirtyPrefs = false;
    store.dirtySnippets = false;
    store.dirtyFolders = false;

    const stores = [];
    if (chatIds.length) stores.push('chats', 'chat_bodies');
    if (promptIds.length) stores.push('prompts');
    if (needPrefs || needSnippets || needFolders || draftIds.length || draftAttIds.length) stores.push('kv');

    const wtx = store.db.transaction(stores, 'readwrite');
    for (const cid of chatIds) {
      const meta = store.chats.find(c => c.id === cid);
      const msgs = store.bodies.get(cid);
      if (meta) {
        if (Array.isArray(msgs)) {
          meta.messageCount = msgs.length;
          const pv = computeChatPreview(msgs);
          meta.previewText = pv.previewText;
          meta.previewRole = pv.previewRole;
        }
        wtx.objectStore('chats').put({ ...meta });
      }
      if (Array.isArray(msgs)) {
        wtx.objectStore('chat_bodies').put({ id: cid, messages: msgs.map(serializeChatMessage) });
      }
    }
    for (const pid of promptIds) {
      const p = store.prompts.find(x => x.id === pid);
      if (p) wtx.objectStore('prompts').put({ ...p });
    }
    for (const dcid of draftIds) {
      const kvKey = DRAFT_KEY_PREFIX + dcid;
      if (store.drafts.has(dcid)) {
        wtx.objectStore('kv').put({ key: kvKey, value: store.drafts.get(dcid) });
      } else {
        wtx.objectStore('kv').delete(kvKey);
      }
    }
    for (const dacid of draftAttIds) {
      const kvKey = DRAFT_ATT_KEY_PREFIX + dacid;
      const list = store.draftAttachments.get(dacid);
      if (Array.isArray(list) && list.length) {
        wtx.objectStore('kv').put({ key: kvKey, value: list.map(serializeAttachment).filter(Boolean) });
      } else {
        wtx.objectStore('kv').delete(kvKey);
      }
    }
    if (needPrefs) {
      wtx.objectStore('kv').put({ key: 'prefs', value: { ...store.prefs } });
    }
    if (needSnippets) {
      const cleanSnips = store.snippets
        .filter(s => s && s.id)
        .map(s => ({
          id: String(s.id),
          title: String(s.title || '').trim() || 'Untitled',
          text: String(s.text ?? ''),
          sortOrder: Number(s.sortOrder) || 0,
          updatedAt: Number(s.updatedAt) || 0,
        }));
      wtx.objectStore('kv').put({ key: SNIPPETS_KV_KEY, value: cleanSnips });
    }
    if (needFolders) {
      const cleanFolders = {
        chat: normalizeFolderList(store.folders?.chat),
        prompt: normalizeFolderList(store.folders?.prompt),
      };
      wtx.objectStore('kv').put({ key: FOLDERS_KV_KEY, value: cleanFolders });
    }
    return txDone(wtx).then(() => {
      if (chatIds.length) notifySync('chats', chatIds[0]);
      if (promptIds.length) notifySync('prompts', promptIds[0]);
      if (needSnippets) notifySync('snippets', '');
      if (needFolders) notifySync('folders', '');
    }).catch((err) => {
      Z.emit('rpc:error', 'IDB save: ' + String(err?.message || err));
    });
  }

  function scheduleFlush(delayMs = 250) {
    if (store.flushTimer) return;
    store.flushTimer = setTimeout(() => {
      store.flushTimer = null;
      flushPendingSaves();
    }, delayMs);
  }

  const markChatDirty = (chatId, immediate = false) => {
    if (!chatId) return Promise.resolve();
    const ch = store.chats.find(x => x.id === chatId);
    if (ch) {
      ch._zsTokVer = (ch._zsTokVer || 0) + 1;
      ch._zsTokCache = null;
    }
    store.dirtyChats.add(chatId);
    return immediate ? flushPendingSaves() : (scheduleFlush(250), Promise.resolve());
  };

  const markPromptDirty = (promptId, immediate = false) => {
    if (!promptId) return Promise.resolve();
    store.dirtyPrompts.add(promptId);
    return immediate ? flushPendingSaves() : (scheduleFlush(250), Promise.resolve());
  };

  const markPrefsDirty = (immediate = true) => {
    store.dirtyPrefs = true;
    return immediate ? flushPendingSaves() : (scheduleFlush(250), Promise.resolve());
  };

  const markSnippetsDirty = (immediate = true) => {
    store.dirtySnippets = true;
    return immediate ? flushPendingSaves() : (scheduleFlush(200), Promise.resolve());
  };

  function getSnippets() {
    if (!Array.isArray(store.snippets)) store.snippets = [];
    return store.snippets;
  }

  function addSnippet(payload = {}) {
    if (!Array.isArray(store.snippets)) store.snippets = [];
    const now = Date.now();
    const rec = {
      id: String(payload.id || uid('sn')),
      title: String(payload.title || '').trim() || `Snippet ${store.snippets.length + 1}`,
      text: String(payload.text ?? ''),
      sortOrder: Number(payload.sortOrder) || now,
      updatedAt: Number(payload.updatedAt) || now,
    };
    store.snippets.unshift(rec);
    sortDescOrder(store.snippets);
    markSnippetsDirty(true);
    Z.emit('snippets:changed', { snippets: store.snippets });
    return rec;
  }

  function updateSnippet(snippetId, patch = {}) {
    if (!snippetId || !Array.isArray(store.snippets)) return null;
    const rec = store.snippets.find(s => s && s.id === snippetId);
    if (!rec) return null;
    if (patch.title !== undefined) rec.title = String(patch.title || '').trim() || 'Untitled';
    if (patch.text !== undefined) rec.text = String(patch.text ?? '');
    rec.updatedAt = Date.now();
    markSnippetsDirty(true);
    Z.emit('snippets:changed', { snippets: store.snippets });
    return rec;
  }

  function deleteSnippet(snippetId) {
    if (!snippetId || !Array.isArray(store.snippets)) return false;
    const before = store.snippets.length;
    store.snippets = store.snippets.filter(s => s && s.id !== snippetId);
    if (store.snippets.length === before) return false;
    markSnippetsDirty(true);
    Z.emit('snippets:changed', { snippets: store.snippets });
    return true;
  }

  const markFoldersDirty = (immediate = true) => {
    store.dirtyFolders = true;
    return immediate ? flushPendingSaves() : (scheduleFlush(200), Promise.resolve());
  };

  function getFolders(kind = 'chat') {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    if (!store.folders || typeof store.folders !== 'object') store.folders = { chat: [], prompt: [] };
    if (!Array.isArray(store.folders[k])) store.folders[k] = [];
    return store.folders[k];
  }

  function addFolder(kind = 'chat', title = '', opts = {}) {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    const list = getFolders(k);
    const now = Date.now();
    const rec = {
      id: String(opts.id || uid('fld')),
      title: String(title || '').trim() || `Folder ${list.length + 1}`,
      starred: Boolean(opts.starred),
      collapsed: Boolean(opts.collapsed),
      sortOrder: Number(opts.sortOrder) || now,
      updatedAt: now,
    };
    list.unshift(rec);
    markFoldersDirty(true);
    Z.emit('folders:changed', { kind: k });
    return rec;
  }

  function renameFolder(kind = 'chat', folderId, nextTitle) {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    const f = getFolders(k).find(x => x && x.id === folderId);
    if (!f) return null;
    f.title = String(nextTitle || '').trim() || f.title || 'Untitled folder';
    f.updatedAt = Date.now();
    markFoldersDirty(true);
    Z.emit('folders:changed', { kind: k });
    return f;
  }

  function toggleFolderStar(kind = 'chat', folderId) {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    const f = getFolders(k).find(x => x && x.id === folderId);
    if (!f) return null;
    f.starred = !f.starred;
    f.updatedAt = Date.now();
    markFoldersDirty(true);
    Z.emit('folders:changed', { kind: k });
    return f;
  }

  function toggleFolderCollapsed(kind = 'chat', folderId, forceVal = null) {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    const f = getFolders(k).find(x => x && x.id === folderId);
    if (!f) return null;
    f.collapsed = forceVal === null ? !f.collapsed : Boolean(forceVal);
    markFoldersDirty(true);
    Z.emit('folders:changed', { kind: k });
    return f;
  }

  function deleteFolder(kind = 'chat', folderId) {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    const list = getFolders(k);
    const idx = list.findIndex(x => x && x.id === folderId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    const items = k === 'prompt' ? store.prompts : store.chats;
    for (const it of items) {
      if (it && it.folderId === folderId) {
        it.folderId = null;
        if (k === 'prompt') store.dirtyPrompts.add(it.id);
        else store.dirtyChats.add(it.id);
      }
    }
    store.dirtyFolders = true;
    flushPendingSaves();
    Z.emit('folders:changed', { kind: k });
    return true;
  }

  function toggleItemStar(kind = 'chat', itemId) {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    const items = k === 'prompt' ? store.prompts : store.chats;
    const it = items.find(x => x && x.id === itemId);
    if (!it) return null;
    it.starred = !it.starred;
    if (k === 'prompt') markPromptDirty(it.id, true);
    else markChatDirty(it.id, true);
    Z.emit('folders:changed', { kind: k });
    return it;
  }

  function moveItemToFolder(kind = 'chat', itemId, folderId = null) {
    const k = kind === 'prompt' ? 'prompt' : 'chat';
    const items = k === 'prompt' ? store.prompts : store.chats;
    const it = items.find(x => x && x.id === itemId);
    if (!it) return null;
    const nextFid = folderId || null;
    if (nextFid) {
      const targetFld = getFolders(k).find(f => f && f.id === nextFid);
      if (!targetFld) return null;
      if (targetFld.collapsed) {
        targetFld.collapsed = false;
        store.dirtyFolders = true;
      }
    }
    if ((it.folderId || null) !== nextFid) {
      it.folderId = nextFid;
      if (k === 'prompt') store.dirtyPrompts.add(it.id);
      else store.dirtyChats.add(it.id);
    }
    flushPendingSaves();
    Z.emit('folders:changed', { kind: k });
    return it;
  }

  function getChatDraft(chatId) {
    if (!chatId) return '';
    return store.drafts.get(chatId) || '';
  }

  function setChatDraft(chatId, text, immediate = false) {
    if (!chatId) return Promise.resolve();
    const val = String(text ?? '');
    const cur = store.drafts.get(chatId) || '';
    if (val === cur) return Promise.resolve();
    if (val) store.drafts.set(chatId, val);
    else store.drafts.delete(chatId);
    store.dirtyDrafts.add(chatId);
    return immediate ? flushPendingSaves() : (scheduleFlush(180), Promise.resolve());
  }

  function getDraftAttachments(chatId) {
    if (!chatId) return [];
    return store.draftAttachments.get(chatId) || [];
  }

  function setDraftAttachments(chatId, list, immediate = true) {
    if (!chatId) return Promise.resolve();
    const clean = Array.isArray(list) ? list.filter(Boolean) : [];
    if (clean.length) store.draftAttachments.set(chatId, clean);
    else store.draftAttachments.delete(chatId);
    store.dirtyDraftAtts.add(chatId);
    return immediate ? flushPendingSaves() : (scheduleFlush(120), Promise.resolve());
  }

  let warmPromise = null;
  async function warmAllChatBodies() {
    if (!store.db) return;
    if (store.bodies.size >= store.chats.length) return;
    if (warmPromise) return warmPromise;
    warmPromise = (async () => {
      try {
        const tx = store.db.transaction(['chat_bodies'], 'readonly');
        const all = await idbReq(tx.objectStore('chat_bodies').getAll());
        await txDone(tx);
        for (const rec of all || []) {
          if (rec?.id && !store.bodies.has(rec.id)) {
            const msgs = Array.isArray(rec.messages) ? rec.messages : [];
            store.bodies.set(rec.id, msgs);
            const meta = store.chats.find(c => c.id === rec.id);
            if (meta && !meta.previewText) {
              const pv = computeChatPreview(msgs);
              meta.previewText = pv.previewText;
              meta.previewRole = pv.previewRole;
            }
          }
        }
        Z.emit('chats:indexed');
      } catch (_) {} finally {
        warmPromise = null;
      }
    })();
    return warmPromise;
  }

  function getChatFirstPreview(chat) {
    if (!chat) return { previewText: '', previewRole: '' };
    const msgs = store.bodies.get(chat.id);
    if (Array.isArray(msgs)) return computeChatPreview(msgs);
    return {
      previewText: chat.previewText || '',
      previewRole: chat.previewRole || '',
    };
  }

  function buildSearchRegex(query, exact = true, caseSensitive = false) {
    const q = String(query || '').trim();
    if (!q) return null;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const flags = caseSensitive ? 'gu' : 'giu';
    if (exact) {
      let leftWord = false;
      let rightWord = false;
      try {
        leftWord = /^[\p{L}\p{N}_]/u.test(q);
        rightWord = /[\p{L}\p{N}_]$/u.test(q);
      } catch (_) {
        leftWord = /^[A-Za-z0-9_А-Яа-яЁё]/.test(q);
        rightWord = /[A-Za-z0-9_А-Яа-яЁё]$/.test(q);
      }
      try {
        const pre = leftWord ? '(?<![\\p{L}\\p{N}_])' : '';
        const post = rightWord ? '(?![\\p{L}\\p{N}_])' : '';
        return new RegExp(`${pre}${escaped}${post}`, flags);
      } catch (_) {
        const pre = leftWord ? '\\b' : '';
        const post = rightWord ? '\\b' : '';
        return new RegExp(`${pre}${escaped}${post}`, caseSensitive ? 'g' : 'gi');
      }
    }
    try {
      return new RegExp(escaped, flags);
    } catch (_) {
      return new RegExp(escaped, caseSensitive ? 'g' : 'gi');
    }
  }

  function collectRegexHitsInText(txt, rx) {
    if (!txt || !rx) return [];
    rx.lastIndex = 0;
    const hits = [];
    let m;
    while ((m = rx.exec(txt)) !== null) {
      const len = m[0].length;
      if (len <= 0) {
        rx.lastIndex++;
        continue;
      }
      hits.push({ start: m.index, len });
      if (hits.length >= 2500) break;
    }
    return hits;
  }

  function findChatMatch(chat, query, opts = {}) {
    const qRaw = String(query || '').trim();
    const emptyHit = {
      matched: true,
      inTitle: false,
      titleMatchStart: -1,
      titleMatchLen: 0,
      matchMsgIdx: -1,
      matchMsgId: null,
      matchRole: '',
      matchText: '',
      matchStart: -1,
      matchLen: 0,
      matchCount: 0,
      hits: [],
      tooShort: qRaw.length > 0 && qRaw.length < 2,
    };
    if (!qRaw || qRaw.length < 2) return emptyHit;

    const exact = opts.exact !== undefined ? Boolean(opts.exact) : (store.prefs?.chatSearchExact !== false);
    const caseSensitive = opts.caseSensitive !== undefined ? Boolean(opts.caseSensitive) : Boolean(store.prefs?.chatSearchCase);
    const rx = buildSearchRegex(qRaw, exact, caseSensitive);
    if (!rx) return emptyHit;

    const title = String(chat?.title || '');
    rx.lastIndex = 0;
    const titleRes = rx.exec(title);
    const inTitle = Boolean(titleRes);
    const titleMatchStart = titleRes ? titleRes.index : -1;
    const titleMatchLen = titleRes ? titleRes[0].length : 0;

    const msgs = store.bodies.get(chat.id) || [];
    let matchCount = 0;
    const hits = [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m) continue;
      const bodyTxt = String(m.text || '');
      if (bodyTxt) {
        const occs = collectRegexHitsInText(bodyTxt, rx);
        if (occs.length) {
          matchCount += occs.length;
          hits.push({
            msgIdx: i,
            msgId: m.id,
            role: m.role || 'user',
            abSide: m.abSide || '',
            inThought: false,
            text: bodyTxt,
            matchStart: occs[0].start,
            matchLen: occs[0].len,
            matchCountInMsg: occs.length,
            occPositions: occs,
          });
        }
      }
      const thTxt = String(m.thought || '');
      if (thTxt) {
        const thOccs = collectRegexHitsInText(thTxt, rx);
        if (thOccs.length) {
          matchCount += thOccs.length;
          hits.push({
            msgIdx: i,
            msgId: m.id,
            role: m.role || 'user',
            abSide: m.abSide || '',
            inThought: true,
            text: thTxt,
            matchStart: thOccs[0].start,
            matchLen: thOccs[0].len,
            matchCountInMsg: thOccs.length,
            occPositions: thOccs,
          });
        }
      }
    }

    if (!inTitle && !hits.length) {
      return {
        matched: false,
        inTitle: false,
        titleMatchStart: -1,
        titleMatchLen: 0,
        matchMsgIdx: -1,
        matchMsgId: null,
        matchRole: '',
        matchText: '',
        matchStart: -1,
        matchLen: 0,
        matchCount: 0,
        hits: [],
      };
    }
    const firstHit = hits[0] || null;
    return {
      matched: true,
      inTitle,
      titleMatchStart,
      titleMatchLen,
      matchMsgIdx: firstHit ? firstHit.msgIdx : -1,
      matchMsgId: firstHit ? firstHit.msgId : null,
      matchRole: firstHit ? firstHit.role : '',
      matchText: firstHit ? firstHit.text : '',
      matchStart: firstHit ? firstHit.matchStart : -1,
      matchLen: firstHit ? firstHit.matchLen : 0,
      matchCount,
      hits,
    };
  }

  function getBookmarks() {
    if (!Array.isArray(store.prefs?.bookmarks)) return [];
    return store.prefs.bookmarks.filter(b => b && b.id && b.chatId && b.msgId);
  }

  function addBookmark(payload = {}) {
    const chatId = String(payload.chatId || '').trim();
    const msgId = String(payload.msgId || '').trim();
    if (!chatId || !msgId) return null;
    if (!Array.isArray(store.prefs.bookmarks)) store.prefs.bookmarks = [];
    const quote = String(payload.quote || '').trim().slice(0, 1600);
    const occ = Math.max(0, Number(payload.occurrenceIdx) || 0);
    const inThought = Boolean(payload.inThought);

    const dupIdx = store.prefs.bookmarks.findIndex(b =>
      b && b.chatId === chatId && b.msgId === msgId
      && Boolean(b.inThought) === inThought
      && String(b.quote || '') === quote
      && (Number(b.occurrenceIdx) || 0) === occ
    );
    if (dupIdx >= 0) {
      const existing = store.prefs.bookmarks.splice(dupIdx, 1)[0];
      existing.createdAt = Date.now();
      if (payload.chatTitle) existing.chatTitle = String(payload.chatTitle);
      if (payload.snippet) existing.snippet = String(payload.snippet).slice(0, 240);
      store.prefs.bookmarks.unshift(existing);
      markPrefsDirty(true);
      Z.emit('bookmarks:changed', { bookmarks: store.prefs.bookmarks });
      return existing;
    }

    const rawSnippet = String(payload.snippet || quote || '').replace(/\s+/g, ' ').trim();
    const bm = {
      id: uid('bm'),
      chatId,
      chatTitle: String(payload.chatTitle || 'Untitled'),
      msgId,
      turnRole: payload.turnRole === 'user' ? 'user' : 'model',
      abSide: payload.abSide ? String(payload.abSide) : '',
      inThought,
      quote,
      snippet: rawSnippet.slice(0, 220),
      occurrenceIdx: occ,
      createdAt: Date.now(),
    };
    store.prefs.bookmarks.unshift(bm);
    if (store.prefs.bookmarks.length > 500) store.prefs.bookmarks.length = 500;
    markPrefsDirty(true);
    Z.emit('bookmarks:changed', { bookmarks: store.prefs.bookmarks });
    return bm;
  }

  function removeBookmark(bmId) {
    if (!bmId || !Array.isArray(store.prefs?.bookmarks)) return false;
    const before = store.prefs.bookmarks.length;
    store.prefs.bookmarks = store.prefs.bookmarks.filter(b => b && b.id !== bmId);
    if (store.prefs.bookmarks.length === before) return false;
    markPrefsDirty(true);
    Z.emit('bookmarks:changed', { bookmarks: store.prefs.bookmarks });
    return true;
  }

  function isMsgBookmarked(chatId, msgId) {
    if (!chatId || !msgId || !Array.isArray(store.prefs?.bookmarks)) return false;
    return store.prefs.bookmarks.some(b => b && b.chatId === chatId && b.msgId === msgId);
  }

  async function deleteChatRecord(chatId) {
    store.dirtyChats.delete(chatId);
    store.dirtyDrafts.delete(chatId);
    store.dirtyDraftAtts.delete(chatId);
    store.drafts.delete(chatId);
    store.draftAttachments.delete(chatId);
    store.bodies.delete(chatId);
    if (!store.db) return;
    const tx = store.db.transaction(['chats', 'chat_bodies', 'kv'], 'readwrite');
    tx.objectStore('chats').delete(chatId);
    tx.objectStore('chat_bodies').delete(chatId);
    tx.objectStore('kv').delete(DRAFT_KEY_PREFIX + chatId);
    tx.objectStore('kv').delete(DRAFT_ATT_KEY_PREFIX + chatId);
    await txDone(tx);
    notifySync('chats', chatId);
  }

  async function deletePromptRecord(promptId) {
    store.dirtyPrompts.delete(promptId);
    if (!store.db) return;
    const tx = store.db.transaction(['prompts'], 'readwrite');
    tx.objectStore('prompts').delete(promptId);
    await txDone(tx);
    notifySync('prompts', promptId);
  }

  async function selectChat(chatId, focusMsgId = null) {
    if (!chatId) return false;
    const prevCid = store.prefs.activeChatId;
    const mySeq = ++selectChatSeq;
    Z.ui?.flushActiveDraft?.();
    if (chatId !== prevCid && chatId !== heldChatId && hasRemoteClaimSync(chatId)) {
      Z.io?.showToast?.('This chat is already open in another tab');
      Z.emit('db:remote-claim', { chatId });
      return false;
    }
    if (store.dirtyChats.size || store.dirtyDrafts.size || store.dirtyDraftAtts.size || store.dirtyPrompts.size) {
      await flushPendingSaves();
      if (mySeq !== selectChatSeq) return false;
    }
    Z.uiState.editingTurnId = null;
    Z.uiState.editingPromptId = null;
    store.prefs.activeChatId = chatId;
    syncActivePromptFromChat(store.chats.find(c => c.id === chatId));
    Z.rpc?.clearUnreadReady?.(chatId);
    markPrefsDirty(false);
    if (heldChatId !== chatId || !releaseHeldLock) {
      acquireChatLock(chatId).then(async (ok) => {
        if (mySeq !== selectChatSeq || store.prefs.activeChatId !== chatId) return;
        if (!ok) {
          Z.io?.showToast?.('This chat is already open in another tab');
          Z.emit('db:remote-claim', { chatId });
          if (prevCid && prevCid !== chatId && store.chats.some(c => c.id === prevCid)) {
            store.prefs.activeChatId = prevCid;
            syncActivePromptFromChat(store.chats.find(c => c.id === prevCid));
            markPrefsDirty(false);
            if (!store.bodies.has(prevCid)) await loadChatBody(prevCid);
            if (mySeq === selectChatSeq && store.prefs.activeChatId === prevCid) {
              acquireChatLock(prevCid).catch(() => {});
              Z.emit('ui:renderAll');
            }
          }
        }
      }).catch(() => {});
    }
    if (!store.bodies.has(chatId)) {
      await loadChatBody(chatId);
      if (mySeq !== selectChatSeq || store.prefs.activeChatId !== chatId) return false;
    }
    Z.emit('ui:renderAll');
    if (focusMsgId) {
      requestAnimationFrame(() => {
        let target = Z.uiRefs?.chatCol?.querySelector(`.zs-turn[data-msg-id="${focusMsgId}"]`);
        if (target) {
          if (target.dataset?.zsPlaceholder === '1' && Z.turns?.hydrateTurnEl) {
            target = Z.turns.hydrateTurnEl(target) || target;
          }
          target.scrollIntoView({ block: 'center' });
          target.classList.add('is-nav-highlight');
          setTimeout(() => target.classList.remove('is-nav-highlight'), 1400);
        }
      });
    }
    return true;
  }

  window.addEventListener('pagehide', () => { Z.ui?.flushActiveDraft?.(); flushPendingSaves(); releaseActiveChatLock(); });
  window.addEventListener('beforeunload', () => { Z.ui?.flushActiveDraft?.(); flushPendingSaves(); releaseActiveChatLock(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      Z.ui?.flushActiveDraft?.();
      flushPendingSaves();
    }
  });

  function getActiveChat() {
    if (!store.ready) return null;
    let c = store.chats.find(x => x.id === store.prefs.activeChatId);
    if (!c) {
      c = store.chats[0];
      if (c) store.prefs.activeChatId = c.id;
    }
    return c || null;
  }

  function getActiveMessages() {
    const c = getActiveChat();
    if (!c) return [];
    const msgs = store.bodies.get(c.id);
    if (Array.isArray(msgs)) return msgs;
    if (store.ready && store.db && !c._zsLoadingBody) {
      c._zsLoadingBody = true;
      loadChatBody(c.id).then(() => {
        c._zsLoadingBody = false;
        if (c.id === store.prefs.activeChatId) Z.emit('chat:render');
      }).catch(() => { c._zsLoadingBody = false; });
    }
    return [];
  }

  function getChatSystemPromptId(chat = null) {
    const c = chat || getActiveChat();
    if (c && c.systemPromptId !== undefined) return c.systemPromptId || null;
    if (c && chat && c.id !== store.prefs.activeChatId) return null;
    return c?.systemPromptId ?? null;
  }

  function syncActivePromptFromChat(chat = null) {
    const c = chat || getActiveChat();
    if (!c) {
      store.prefs.activeSystemId = null;
      return null;
    }
    let sid = c.systemPromptId !== undefined ? (c.systemPromptId || null) : null;
    if (sid && !store.prompts.some(p => p.id === sid)) {
      sid = null;
      c.systemPromptId = null;
      markChatDirty(c.id);
    }
    store.prefs.activeSystemId = sid;
    return sid;
  }

  function setChatSystemPrompt(promptId, chatId = null) {
    const nextId = promptId || null;
    const target = chatId ? store.chats.find(c => c.id === chatId) : getActiveChat();
    if (target && target.systemPromptId !== nextId) {
      target.systemPromptId = nextId;
      markChatDirty(target.id);
    }
    if (!target || target.id === store.prefs.activeChatId) {
      if (store.prefs.activeSystemId !== nextId) {
        store.prefs.activeSystemId = nextId;
        markPrefsDirty(true);
      }
    }
    return nextId;
  }

  function getActiveSystemPrompt(chat = null) {
    const sid = getChatSystemPromptId(chat);
    if (!sid) return null;
    return store.prompts.find(p => p.id === sid) || null;
  }

  async function saveKvImmediate(key, value) {
    if (!store.db || !key) return;
    try {
      const tx = store.db.transaction(['kv'], 'readwrite');
      tx.objectStore('kv').put({ key, value });
      await txDone(tx);
    } catch (_) {}
  }

  function listChatBgs() {
    const builtins = Z.builtinBgs?.list || [];
    return builtins.length ? [...builtins, ...store.bgs] : store.bgs;
  }

  function getChatBgUrl(id) {
    if (!id) return '';
    const builtin = Z.builtinBgs?.get?.(id);
    if (builtin?.dataUrl) return builtin.dataUrl;
    if (store.bgUrls.has(id)) return store.bgUrls.get(id) || '';
    const rec = store.bgs.find(x => x.id === id);
    if (!rec || !rec.blob) return '';
    try {
      const url = URL.createObjectURL(rec.blob);
      store.bgUrls.set(id, url);
      return url;
    } catch (_) {
      return '';
    }
  }

  async function saveChatBg(fileOrBlob, nameOverride = '') {
    await initDb();
    if (!fileOrBlob || !store.db) return null;
    const id = 'bg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const mime = String(fileOrBlob.type || 'image/png');
    const ext = mime.includes('/') ? mime.split('/')[1].replace(/[^a-z0-9]/gi, '').slice(0, 8) : 'png';
    const name = String(nameOverride || fileOrBlob.name || `Background_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext || 'png'}`);
    const rec = {
      id,
      name,
      mime,
      size: Number(fileOrBlob.size) || 0,
      createdAt: Date.now(),
      blob: fileOrBlob,
    };
    const tx = store.db.transaction(['kv'], 'readwrite');
    tx.objectStore('kv').put({ key: BG_KEY_PREFIX + id, value: rec });
    await txDone(tx);
    store.bgs.unshift(rec);
    getChatBgUrl(id);
    ensureChatBgThumbUrl(id).catch(() => {});
    Z.emit('bgs:changed');
    return rec;
  }

  async function deleteChatBg(id) {
    await initDb();
    if (!id || !store.db || Z.builtinBgs?.get?.(id)) return;
    const oldUrl = store.bgUrls.get(id);
    if (oldUrl) {
      try { URL.revokeObjectURL(oldUrl); } catch (_) {}
      store.bgUrls.delete(id);
    }
    store.bgThumbUrls.delete(id);
    store.bgs = store.bgs.filter(x => x.id !== id);
    const tx = store.db.transaction(['kv'], 'readwrite');
    tx.objectStore('kv').delete(BG_KEY_PREFIX + id);
    await txDone(tx);
    let touchedChats = false;
    for (const c of store.chats) {
      if (c && c.chatBgId === id) {
        delete c.chatBgId;
        markChatDirty(c.id, false);
        touchedChats = true;
      }
    }
    if (store.prefs.chatBgId === id || touchedChats) {
      if (store.prefs.chatBgId === id) {
        store.prefs.chatBgId = Z.builtinBgs?.DEFAULT_BG_ID || '';
        markPrefsDirty(true);
      }
      if (Z.themes?.applyThemeAndLayout) Z.themes.applyThemeAndLayout();
      else Z.emit('theme:changed', store.prefs);
    }
    Z.emit('bgs:changed');
  }

  function getEffectiveChatBgId(chat = null) {
    const target = chat || getActiveChat();
    if (target && target.chatBgId !== undefined && target.chatBgId !== null) {
      return String(target.chatBgId);
    }
    return store.prefs.chatBgId !== undefined ? String(store.prefs.chatBgId) : (Z.builtinBgs?.DEFAULT_BG_ID || '');
  }

  async function setChatBgForChat(bgId, targetChat = null) {
    await initDb();
    const target = targetChat || getActiveChat();
    const nextVal = bgId ? String(bgId) : '';
    if (target) {
      target.chatBgId = nextVal;
      await markChatDirty(target.id, false);
    } else {
      store.prefs.chatBgId = nextVal;
      await markPrefsDirty(true);
    }
    if (!target || target.id === store.prefs.activeChatId) {
      if (Z.themes?.applyThemeAndLayout) Z.themes.applyThemeAndLayout();
      else Z.emit('theme:changed', store.prefs);
    }
    Z.emit('bgs:changed');
    return nextVal;
  }

  async function setDefaultStarChatBg(bgId) {
    await initDb();
    const nextVal = bgId ? String(bgId) : '';
    store.prefs.chatBgId = nextVal;
    await markPrefsDirty(true);
    if (Z.themes?.applyThemeAndLayout) Z.themes.applyThemeAndLayout();
    else Z.emit('theme:changed', store.prefs);
    Z.emit('bgs:changed');
    return nextVal;
  }

  function listStyleRefs() {
    return store.styleRefs;
  }

  function getStyleRefUrl(id) {
    if (!id) return '';
    if (store.styleRefUrls.has(id)) return store.styleRefUrls.get(id) || '';
    const rec = store.styleRefs.find(x => x.id === id);
    if (!rec || !rec.blob) return '';
    try {
      const url = URL.createObjectURL(rec.blob);
      store.styleRefUrls.set(id, url);
      return url;
    } catch (_) {
      return '';
    }
  }

  async function saveStyleRef(fileOrBlob, nameOverride = '') {
    await initDb();
    if (!fileOrBlob || !store.db) return null;
    const sha256 = await computeSha256Hex(fileOrBlob);
    const existing = store.styleRefs.find(x => x.sha256 === sha256);
    if (existing && existing.blob) {
      getStyleRefUrl(existing.id);
      return existing;
    }
    const id = 'sr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    const mime = String(fileOrBlob.type || 'image/png');
    const ext = mime.includes('/') ? mime.split('/')[1].replace(/[^a-z0-9]/gi, '').slice(0, 8) : 'png';
    const name = String(nameOverride || fileOrBlob.name || `Style_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext || 'png'}`);
    const rec = {
      id,
      sha256,
      name,
      mime,
      size: Number(fileOrBlob.size) || 0,
      createdAt: Date.now(),
      blob: fileOrBlob,
    };
    const tx = store.db.transaction(['kv'], 'readwrite');
    tx.objectStore('kv').put({ key: STYLE_REF_KEY_PREFIX + id, value: rec });
    await txDone(tx);
    store.styleRefs.unshift(rec);
    getStyleRefUrl(id);
    ensureStyleRefThumbUrl(id).catch(() => {});
    Z.emit('styleRefs:changed');
    return rec;
  }

  async function deleteStyleRef(id) {
    await initDb();
    if (!id || !store.db) return;
    const oldUrl = store.styleRefUrls.get(id);
    if (oldUrl) {
      try { URL.revokeObjectURL(oldUrl); } catch (_) {}
      store.styleRefUrls.delete(id);
    }
    store.styleRefThumbUrls.delete(id);
    store.styleRefs = store.styleRefs.filter(x => x.id !== id);
    const tx = store.db.transaction(['kv'], 'readwrite');
    tx.objectStore('kv').delete(STYLE_REF_KEY_PREFIX + id);
    await txDone(tx);
    Z.emit('styleRefs:changed');
  }

  async function computeSha256Hex(blobOrBuf) {
    const ab = blobOrBuf instanceof ArrayBuffer
      ? blobOrBuf
      : (ArrayBuffer.isView(blobOrBuf) ? blobOrBuf.buffer.slice(blobOrBuf.byteOffset, blobOrBuf.byteOffset + blobOrBuf.byteLength) : await blobOrBuf.arrayBuffer());
    if (crypto?.subtle?.digest) {
      const digest = await crypto.subtle.digest('SHA-256', ab);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }
    const u8 = new Uint8Array(ab);
    let h1 = 0x811c9dc5 ^ u8.length;
    for (let i = 0; i < u8.length; i += Math.max(1, Math.floor(u8.length / 4096))) {
      h1 ^= u8[i];
      h1 = Math.imul(h1, 0x01000193);
    }
    return `${u8.length}_${(h1 >>> 0).toString(16)}`;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      if (!blob) { resolve(''); return; }
      const r = new FileReader();
      r.onload = () => {
        const res = String(r.result || '');
        const comma = res.indexOf(',');
        resolve(comma >= 0 ? res.slice(comma + 1) : res);
      };
      r.onerror = () => reject(r.error || new Error('FileReader failed'));
      r.readAsDataURL(blob);
    });
  }

  const mediaUrlLoadPromises = new Map();
  const mediaThumbLoadPromises = new Map();
  const kvThumbLoadPromises = new Map();
  const thumbQueue = [];
  let thumbActiveCount = 0;

  function enqueueThumbTask(fn) {
    return new Promise((resolve) => {
      const runNext = () => {
        if (thumbActiveCount >= 2 || !thumbQueue.length) return;
        const job = thumbQueue.shift();
        thumbActiveCount++;
        Promise.resolve().then(job.fn).then(job.resolve, () => job.resolve('')).finally(() => {
          thumbActiveCount--;
          runNext();
        });
      };
      thumbQueue.push({ fn, resolve });
      runNext();
    });
  }

  async function generateImageThumbDataUrl(blob, mimeType = '', maxDim = 768, minBytes = 100 * 1024) {
    if (!blob || blob.size < minBytes) return '';
    const m = String(mimeType || blob.type || '').toLowerCase();
    if (m.includes('gif') || m.includes('svg')) return '';
    if (typeof createImageBitmap !== 'function') return '';
    let srcBmp = null;
    let scaledBmp = null;
    try {
      srcBmp = await createImageBitmap(blob);
      const maxSide = Math.max(srcBmp.width, srcBmp.height);
      if (!maxSide || maxSide <= maxDim) return '';
      const scale = maxDim / maxSide;
      const tw = Math.max(1, Math.round(srcBmp.width * scale));
      const th = Math.max(1, Math.round(srcBmp.height * scale));
      try {
        scaledBmp = await createImageBitmap(srcBmp, { resizeWidth: tw, resizeHeight: th, resizeQuality: 'medium' });
        srcBmp.close();
        srcBmp = null;
      } catch (_) {
        scaledBmp = srcBmp;
        srcBmp = null;
      }
      const cv = document.createElement('canvas');
      cv.width = tw;
      cv.height = th;
      const ctx = cv.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(scaledBmp, 0, 0, tw, th);
      scaledBmp.close();
      scaledBmp = null;
      let out = cv.toDataURL('image/webp', 0.84);
      if (!out.startsWith('data:image/webp')) out = cv.toDataURL('image/jpeg', 0.84);
      cv.width = 0;
      cv.height = 0;
      return out.length <= 262144 ? out : '';
    } catch (_) {
      return '';
    } finally {
      try { srcBmp?.close?.(); } catch (_) {}
      try { scaledBmp?.close?.(); } catch (_) {}
    }
  }

  function getCachedKvImageThumbUrl(id, { list, thumbMap, checkBuiltin = false }) {
    if (!id) return '';
    if (checkBuiltin) {
      const builtin = Z.builtinBgs?.get?.(id);
      if (builtin?.dataUrl) return builtin.dataUrl;
    }
    if (thumbMap.has(id)) return thumbMap.get(id) || '';
    const rec = list.find(x => x.id === id);
    if (rec?.coverUrl) {
      thumbMap.set(id, rec.coverUrl);
      return rec.coverUrl;
    }
    return '';
  }

  function ensureKvImageThumbUrl(kind, id, { list, thumbMap, kvPrefix, getFullUrl, checkBuiltin = false }) {
    if (!id) return Promise.resolve('');
    const cached = getCachedKvImageThumbUrl(id, { list, thumbMap, checkBuiltin });
    if (cached) return Promise.resolve(cached);
    const cacheKey = `${kind}:${id}`;
    if (kvThumbLoadPromises.has(cacheKey)) return kvThumbLoadPromises.get(cacheKey);
    const p = (async () => {
      const rec = list.find(x => x.id === id);
      if (!rec?.blob || rec.blob.size <= 0) return '';
      const thumbUrl = await enqueueThumbTask(() => generateImageThumbDataUrl(rec.blob, rec.mime || rec.blob.type, 256, 8 * 1024));
      if (thumbUrl) {
        thumbMap.set(id, thumbUrl);
        rec.coverUrl = thumbUrl;
        try {
          if (store.db) {
            const tx = store.db.transaction(['kv'], 'readwrite');
            tx.objectStore('kv').put({ key: kvPrefix + id, value: rec });
            await txDone(tx);
          }
        } catch (_) {}
        return thumbUrl;
      }
      const fullUrl = getFullUrl(id);
      if (fullUrl) thumbMap.set(id, fullUrl);
      return fullUrl;
    })().catch(() => getFullUrl(id) || '').finally(() => {
      kvThumbLoadPromises.delete(cacheKey);
    });
    kvThumbLoadPromises.set(cacheKey, p);
    return p;
  }

  function getCachedChatBgThumbUrl(id) {
    return getCachedKvImageThumbUrl(id, { list: store.bgs, thumbMap: store.bgThumbUrls, checkBuiltin: true });
  }

  function ensureChatBgThumbUrl(id) {
    return ensureKvImageThumbUrl('bg', id, {
      list: store.bgs,
      thumbMap: store.bgThumbUrls,
      kvPrefix: BG_KEY_PREFIX,
      getFullUrl: getChatBgUrl,
      checkBuiltin: true,
    });
  }

  function getCachedStyleRefThumbUrl(id) {
    return getCachedKvImageThumbUrl(id, { list: store.styleRefs, thumbMap: store.styleRefThumbUrls, checkBuiltin: false });
  }

  function ensureStyleRefThumbUrl(id) {
    return ensureKvImageThumbUrl('sr', id, {
      list: store.styleRefs,
      thumbMap: store.styleRefThumbUrls,
      kvPrefix: STYLE_REF_KEY_PREFIX,
      getFullUrl: getStyleRefUrl,
      checkBuiltin: false,
    });
  }

  async function warmKvImageThumbs() {
    for (const sr of store.styleRefs) {
      if (sr?.id && !sr.coverUrl && sr.blob) await ensureStyleRefThumbUrl(sr.id);
    }
    for (const bg of store.bgs) {
      if (bg?.id && !bg.coverUrl && bg.blob) await ensureChatBgThumbUrl(bg.id);
    }
  }

  function getCachedMediaUrl(mediaId) {
    return mediaId ? (store.mediaUrls.get(mediaId) || '') : '';
  }

  function getCachedMediaThumbUrl(mediaId) {
    return mediaId ? (store.mediaThumbUrls.get(mediaId) || '') : '';
  }

  function revokeMediaUrl(mediaId) {
    const old = store.mediaUrls.get(mediaId);
    if (old) {
      try { URL.revokeObjectURL(old); } catch (_) {}
      store.mediaUrls.delete(mediaId);
    }
    store.mediaThumbUrls.delete(mediaId);
  }

  async function saveMediaBlob({ sha256, blob, mimeType, name, kind, pageCount = 0, coverUrl = '' }) {
    await initDb();
    if (!store.db || !blob) return null;
    const hash = sha256 || await computeSha256Hex(blob);
    const id = `m_${hash}`;
    const existing = await getMediaRecord(id);
    if (existing && existing.blob) {
      if (!store.mediaUrls.has(id)) {
        try { store.mediaUrls.set(id, URL.createObjectURL(existing.blob)); } catch (_) {}
      }
      store.existingMediaIds.add(id);
      let patched = false;
      if (Number(pageCount) > 0 && !existing.pageCount) { existing.pageCount = Math.round(Number(pageCount)); patched = true; }
      if (coverUrl && !existing.coverUrl && coverUrl.length <= 262144) { existing.coverUrl = coverUrl; patched = true; }
      if (patched) {
        const txP = store.db.transaction(['media'], 'readwrite');
        txP.objectStore('media').put(existing);
        await txDone(txP);
      }
      return existing;
    }
    const normKind = (kind === 'image' || kind === 'pdf' || kind === 'video' || kind === 'audio')
      ? kind
      : (String(mimeType || blob.type || '').startsWith('image/')
        ? 'image'
        : (String(mimeType || blob.type || '').startsWith('audio/')
          ? 'audio'
          : (String(mimeType || blob.type || '').startsWith('video/') ? 'video' : 'pdf')));
    const rec = {
      id,
      sha256: hash,
      kind: normKind,
      name: String(name || 'file'),
      mimeType: String(mimeType || blob.type || 'application/octet-stream'),
      size: Number(blob.size) || 0,
      createdAt: Date.now(),
      blob,
    };
    if (Number(pageCount) > 0) rec.pageCount = Math.round(Number(pageCount));
    if (coverUrl && coverUrl.length <= 262144) rec.coverUrl = coverUrl;
    const tx = store.db.transaction(['media'], 'readwrite');
    tx.objectStore('media').put(rec);
    await txDone(tx);
    store.existingMediaIds.add(id);
    try { store.mediaUrls.set(id, URL.createObjectURL(blob)); } catch (_) {}
    if (rec.kind === 'image' && rec.coverUrl) {
      store.mediaThumbUrls.set(rec.id, rec.coverUrl);
    } else if (rec.kind === 'image' && !rec.coverUrl) {
      ensureMediaThumbUrl(id).catch(() => {});
    }
    Z.emit('media:changed');
    return rec;
  }

  async function getMediaRecord(mediaId) {
    await initDb();
    if (!store.db || !mediaId || !store.db.objectStoreNames.contains('media')) return null;
    const tx = store.db.transaction(['media'], 'readonly');
    const rec = await idbReq(tx.objectStore('media').get(mediaId));
    await txDone(tx);
    if (!rec?.blob && store.mediaKeysLoaded && store.existingMediaIds.has(mediaId)) {
      store.existingMediaIds.delete(mediaId);
      Z.emit('media:changed');
    }
    return rec || null;
  }

  function hasMediaBlobSync(mediaId) {
    return Boolean(mediaId && store.existingMediaIds.has(mediaId));
  }

  function isAttachmentCleared(att) {
    if (!att || (att.kind !== 'image' && att.kind !== 'pdf' && att.kind !== 'video' && att.kind !== 'audio')) return false;
    if (att.driveId) return false;
    if (!att.mediaId) return true;
    if (!store.mediaKeysLoaded) return false;
    return !store.existingMediaIds.has(att.mediaId);
  }

  function ensureMediaUrl(mediaId) {
    if (!mediaId) return Promise.resolve('');
    const cached = store.mediaUrls.get(mediaId);
    if (cached) return Promise.resolve(cached);
    if (mediaUrlLoadPromises.has(mediaId)) return mediaUrlLoadPromises.get(mediaId);
    const p = getMediaRecord(mediaId).then((rec) => {
      if (!rec?.blob) return '';
      if (store.mediaUrls.has(mediaId)) return store.mediaUrls.get(mediaId);
      try {
        const u = URL.createObjectURL(rec.blob);
        store.mediaUrls.set(mediaId, u);
        return u;
      } catch (_) {
        return '';
      }
    }).catch(() => '').finally(() => {
      mediaUrlLoadPromises.delete(mediaId);
    });
    mediaUrlLoadPromises.set(mediaId, p);
    return p;
  }

  function ensureMediaThumbUrl(mediaId) {
    if (!mediaId) return Promise.resolve('');
    const cachedThumb = store.mediaThumbUrls.get(mediaId);
    if (cachedThumb) return Promise.resolve(cachedThumb);
    if (mediaThumbLoadPromises.has(mediaId)) return mediaThumbLoadPromises.get(mediaId);

    const p = getMediaRecord(mediaId).then(async (rec) => {
      if (!rec?.blob) return '';
      if (rec.kind !== 'image' || String(rec.mimeType || rec.blob.type || '').toLowerCase().includes('gif')) {
        return ensureMediaUrl(mediaId);
      }
      if (rec.coverUrl) {
        store.mediaThumbUrls.set(mediaId, rec.coverUrl);
        return rec.coverUrl;
      }
      const thumbUrl = await enqueueThumbTask(() => generateImageThumbDataUrl(rec.blob, rec.mimeType, 768));
      if (thumbUrl) {
        store.mediaThumbUrls.set(mediaId, thumbUrl);
        // Пишем компактный DataURL в kv (без перезаписи многомегабайтного blob в 'media' и блокировки чтения)
        try {
          if (store.db) {
            const tx = store.db.transaction(['kv'], 'readwrite');
            tx.objectStore('kv').put({ key: MEDIA_THUMB_KEY_PREFIX + mediaId, value: thumbUrl });
            await txDone(tx);
          }
        } catch (_) {}
        return thumbUrl;
      }
      const fullUrl = await ensureMediaUrl(mediaId);
      if (fullUrl) store.mediaThumbUrls.set(mediaId, fullUrl);
      return fullUrl;
    }).catch(() => ensureMediaUrl(mediaId)).finally(() => {
      mediaThumbLoadPromises.delete(mediaId);
    });
    mediaThumbLoadPromises.set(mediaId, p);
    return p;
  }

  const mediaB64Cache = new Map();
  async function getMediaBase64(mediaId) {
    if (!mediaId) return '';
    if (mediaB64Cache.has(mediaId)) return mediaB64Cache.get(mediaId);
    const rec = await getMediaRecord(mediaId);
    if (!rec?.blob) return '';
    const b64 = await blobToBase64(rec.blob);
    if (b64 && b64.length <= 8 * 1024 * 1024) {
      while (mediaB64Cache.size >= 6) {
        const first = mediaB64Cache.keys().next().value;
        if (first === undefined) break;
        mediaB64Cache.delete(first);
      }
      mediaB64Cache.set(mediaId, b64);
    }
    return b64;
  }

  async function deleteMediaRecords(mediaIds) {
    await initDb();
    const ids = [...new Set((Array.isArray(mediaIds) ? mediaIds : [mediaIds]).filter(Boolean))];
    if (!store.db || !ids.length || !store.db.objectStoreNames.contains('media')) return 0;
    const tx = store.db.transaction(['media', 'kv'], 'readwrite');
    const st = tx.objectStore('media');
    const kvSt = tx.objectStore('kv');
    for (const id of ids) {
      st.delete(id);
      kvSt.delete(MEDIA_THUMB_KEY_PREFIX + id);
      store.existingMediaIds.delete(id);
      revokeMediaUrl(id);
      mediaB64Cache.delete(id);
    }
    await txDone(tx);
    Z.emit('media:changed');
    return ids.length;
  }

  function getDriveEntry(sha256) {
    return sha256 ? (store.driveMap.get(sha256) || null) : null;
  }

  async function setDriveEntry(sha256, entry) {
    if (!sha256) return;
    if (entry && entry.driveId) store.driveMap.set(sha256, entry);
    else store.driveMap.delete(sha256);
    await saveKvImmediate(DRIVE_MAP_KV_KEY, Object.fromEntries(store.driveMap));
  }

  async function clearTokenCache() {
    await initDb();
    store.exactTokEntries = [];
    if (store.db) {
      await saveKvImmediate(TOKCACHE_KV_KEY, []);
    }
    Z.emit('tokens:cleared');
    Z.emit('media:changed');
  }

  async function getStorageOverview() {
    await initDb();
    if (!store.db) return null;
    await warmAllChatBodies();
    const estimate = await (navigator.storage?.estimate?.().catch(() => null) || Promise.resolve(null));
    const txtEnc = new TextEncoder();
    const jsonByteLen = (val) => {
      try { return txtEnc.encode(JSON.stringify(val)).length; } catch (_) { return 0; }
    };

    const txRead = store.db.transaction(
      store.db.objectStoreNames.contains('media') ? ['media', 'kv'] : ['kv'],
      'readonly'
    );
    const mediaProm = store.db.objectStoreNames.contains('media')
      ? idbReq(txRead.objectStore('media').getAll())
      : Promise.resolve([]);
    const kvProm = idbReq(txRead.objectStore('kv').getAll());
    const [rawMedia, rawKv] = await Promise.all([mediaProm, kvProm]);
    await txDone(txRead);
    const mediaItems = Array.isArray(rawMedia) ? rawMedia : [];
    const kvItems = Array.isArray(rawKv) ? rawKv : [];

    const usageMap = new Map();
    const addUsage = (mediaId, chatId, title) => {
      if (!mediaId) return;
      let m = usageMap.get(mediaId);
      if (!m) { m = new Map(); usageMap.set(mediaId, m); }
      const cur = m.get(chatId) || { chatId, title: title || 'Untitled', count: 0 };
      cur.count++;
      m.set(chatId, cur);
    };

    let chatTextBytes = 0;
    const chatRows = [];
    for (const c of store.chats) {
      const msgs = store.bodies.get(c.id) || [];
      const draftTxt = store.drafts.get(c.id) || '';
      const dAtts = store.draftAttachments.get(c.id) || [];
      let attCount = 0;
      for (const msg of msgs) {
        if (Array.isArray(msg.attachments)) {
          for (const a of msg.attachments) {
            if (!a) continue;
            attCount++;
            if (a.mediaId) addUsage(a.mediaId, c.id, c.title);
          }
        }
      }
      for (const a of dAtts) {
        if (a?.mediaId) addUsage(a.mediaId, c.id, `${c.title || 'Chat'} (draft)`);
      }
      const chatTokVer = c._zsTokVer || 0;
      let msgsJsonBytes = 0;
      if (typeof c._zsBodyJsonBytes === 'number' && c._zsBodyJsonVer === chatTokVer) {
        msgsJsonBytes = c._zsBodyJsonBytes;
      } else {
        msgsJsonBytes = jsonByteLen(c) + jsonByteLen(msgs);
        c._zsBodyJsonBytes = msgsJsonBytes;
        c._zsBodyJsonVer = chatTokVer;
      }
      const chatJsonBytes = msgsJsonBytes + txtEnc.encode(draftTxt).length + jsonByteLen(dAtts);
      chatTextBytes += chatJsonBytes;
      chatRows.push({
        id: c.id,
        title: c.title || 'Untitled',
        size: chatJsonBytes,
        messageCount: msgs.length,
        attachmentCount: attCount,
        updatedAt: c.updatedAt || 0,
        active: c.id === store.prefs.activeChatId,
      });
    }
    chatRows.sort((a, b) => (b.size - a.size) || ((b.updatedAt || 0) - (a.updatedAt || 0)));

    let promptsBytes = 0;
    const promptRows = store.prompts.map((p) => {
      const sz = jsonByteLen(p);
      promptsBytes += sz;
      return {
        id: p.id,
        title: p.title || 'Untitled prompt',
        snippet: String(p.text || '').replace(/\s+/g, ' ').trim().slice(0, 110),
        charCount: String(p.text || '').length,
        size: sz,
        updatedAt: p.updatedAt || 0,
        active: p.id === store.prefs.activeSystemId,
      };
    }).sort((a, b) => (b.size - a.size) || ((b.updatedAt || 0) - (a.updatedAt || 0)));

    let bgBytes = 0;
    const effBgId = getEffectiveChatBgId();
    const builtinRows = (Z.builtinBgs?.list || []).map((b) => ({
      id: b.id,
      name: b.name || 'Default Wallpaper',
      mime: b.mime || 'image/webp',
      size: Number(b.size) || 0,
      createdAt: 0,
      thumbUrl: b.dataUrl || '',
      builtin: true,
      active: b.id === effBgId,
      isDefaultStar: b.id === store.prefs.chatBgId,
    }));
    const userBgRows = store.bgs.map((b) => {
      const sz = Number(b.size || b.blob?.size || 0);
      bgBytes += sz;
      return {
        id: b.id,
        name: b.name || 'Background',
        mime: b.mime || 'image/png',
        size: sz,
        createdAt: b.createdAt || 0,
        thumbUrl: getCachedChatBgThumbUrl(b.id) || '',
        builtin: false,
        active: b.id === effBgId,
        isDefaultStar: b.id === store.prefs.chatBgId,
      };
    }).sort((a, b) => (b.size - a.size) || ((b.createdAt || 0) - (a.createdAt || 0)));
    const bgRows = [...builtinRows, ...userBgRows];

    let tokCacheBytes = 0;
    let otherKvBytes = 0;
    for (const kv of kvItems) {
      const k = String(kv?.key || '');
      if (k.startsWith(BG_KEY_PREFIX) || k.startsWith(STYLE_REF_KEY_PREFIX) || k.startsWith(DRAFT_KEY_PREFIX) || k.startsWith(DRAFT_ATT_KEY_PREFIX)) continue;
      const sz = jsonByteLen(kv);
      if (k === TOKCACHE_KV_KEY) tokCacheBytes += sz;
      else otherKvBytes += sz;
    }

    let imagesBytes = 0;
    let pdfsBytes = 0;
    let videosBytes = 0;
    let audiosBytes = 0;
    let imagesCount = 0;
    let pdfsCount = 0;
    let videosCount = 0;
    let audiosCount = 0;
    const rows = mediaItems.map((rec) => {
      const sz = Number(rec.size || rec.blob?.size || 0);
      const mimeLow = String(rec.mimeType || '').toLowerCase();
      const recKind = rec.kind === 'image' || mimeLow.startsWith('image/')
        ? 'image'
        : (rec.kind === 'video' || mimeLow.startsWith('video/')
          ? 'video'
          : (rec.kind === 'audio' || mimeLow.startsWith('audio/') ? 'audio' : 'pdf'));
      if (recKind === 'image') { imagesBytes += sz; imagesCount++; }
      else if (recKind === 'video') { videosBytes += sz; videosCount++; }
      else if (recKind === 'audio') { audiosBytes += sz; audiosCount++; }
      else { pdfsBytes += sz; pdfsCount++; }
      if (rec.coverUrl) {
        if (recKind === 'image') store.mediaThumbUrls.set(rec.id, rec.coverUrl);
      }
      const thumbUrl = recKind === 'image'
        ? (rec.coverUrl || store.mediaThumbUrls.get(rec.id) || '')
        : (rec.coverUrl || '');
      const usedBy = usageMap.has(rec.id) ? Array.from(usageMap.get(rec.id).values()) : [];
      const inDrive = Boolean(rec.sha256 && store.driveMap.has(rec.sha256));
      const fallbackName = recKind === 'image' ? 'image' : (recKind === 'video' ? 'video.mp4' : (recKind === 'audio' ? 'audio.mp3' : 'document.pdf'));
      const fallbackMime = recKind === 'image' ? 'image/png' : (recKind === 'video' ? 'video/mp4' : (recKind === 'audio' ? 'audio/mpeg' : 'application/pdf'));
      return {
        id: rec.id,
        sha256: rec.sha256,
        kind: recKind,
        name: rec.name || fallbackName,
        mimeType: rec.mimeType || fallbackMime,
        size: sz,
        createdAt: rec.createdAt || 0,
        thumbUrl,
        objectUrl: rec.coverUrl || '',
        pageCount: Number(rec.pageCount) || 0,
        inDrive,
        usedBy,
      };
    }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const zeroTotalBytes = chatTextBytes + promptsBytes + bgBytes + imagesBytes + pdfsBytes + videosBytes + audiosBytes + tokCacheBytes + otherKvBytes;
    const browserUsageBytes = estimate?.usage || 0;
    const originOtherBytes = Math.max(0, browserUsageBytes - zeroTotalBytes);

    return {
      quotaBytes: estimate?.quota || 0,
      browserUsageBytes,
      zeroTotalBytes,
      originOtherBytes,
      tokCacheBytes,
      otherKvBytes,
      chatCount: store.chats.length,
      chatTextBytes,
      chatRows,
      promptsCount: store.prompts.length,
      promptsBytes,
      promptRows,
      bgCount: store.bgs.length,
      bgBytes,
      bgRows,
      imagesCount,
      imagesBytes,
      pdfsCount,
      pdfsBytes,
      videosCount,
      videosBytes,
      audiosCount,
      audiosBytes,
      rows,
    };
  }

  Z.db = {
    store,
    initDb,
    loadChatBody,
    warmAllChatBodies,
    getChatFirstPreview,
    buildSearchRegex,
    collectRegexHitsInText,
    findChatMatch,
    getBookmarks,
    addBookmark,
    removeBookmark,
    isMsgBookmarked,
    flushPendingSaves,
    markChatDirty,
    markPromptDirty,
    markPrefsDirty,
    markSnippetsDirty,
    getSnippets,
    addSnippet,
    updateSnippet,
    deleteSnippet,
    markFoldersDirty,
    getFolders,
    addFolder,
    renameFolder,
    toggleFolderStar,
    toggleFolderCollapsed,
    deleteFolder,
    toggleItemStar,
    moveItemToFolder,
    getChatDraft,
    setChatDraft,
    getDraftAttachments,
    setDraftAttachments,
    saveKvImmediate,
    listChatBgs,
    getChatBgUrl,
    getCachedChatBgThumbUrl,
    ensureChatBgThumbUrl,
    saveChatBg,
    deleteChatBg,
    getEffectiveChatBgId,
    setChatBgForChat,
    setDefaultStarChatBg,
    listStyleRefs,
    getStyleRefUrl,
    getCachedStyleRefThumbUrl,
    ensureStyleRefThumbUrl,
    saveStyleRef,
    deleteStyleRef,
    computeSha256Hex,
    blobToBase64,
    saveMediaBlob,
    getMediaRecord,
    hasMediaBlobSync,
    isAttachmentCleared,
    getCachedMediaUrl,
    getCachedMediaThumbUrl,
    ensureMediaUrl,
    ensureMediaThumbUrl,
    revokeMediaUrl,
    getMediaBase64,
    deleteMediaRecords,
    getDriveEntry,
    setDriveEntry,
    clearTokenCache,
    getStorageOverview,
    serializeAttachment,
    deleteChatRecord,
    deletePromptRecord,
    selectChat,
    acquireChatLock,
    isChatOpenInOtherTab,
    hasRemoteClaimSync,
    getActiveChat,
    getActiveMessages,
    getChatSystemPromptId,
    syncActivePromptFromChat,
    setChatSystemPrompt,
    getActiveSystemPrompt,
  };

  initDb();
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 02_idb_store.js <<<<<<<<<<<<<<<<<<<<


