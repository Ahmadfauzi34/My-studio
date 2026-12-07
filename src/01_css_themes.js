// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 01_css_themes.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 01: СТИЛИ И СТУДИЯ ТЕМ (Zero-Site + AI Studio palette) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('01_css_themes', { name: 'Base CSS & Theme Presets' })) return;

  const { hexToRgb, hexToRgba } = Z.dom;

  const TM_PRESETS = {
    default: {
      name: 'Google AI Studio Dark',
      isDark: true,
      bg: '#131314',
      surface: '#1e1f20',
      sidebar: '#18191b',
      userBubble: '#282a2c',
      text: '#e3e3e3',
      muted: '#9aa0a6',
      accent: '#8ab4f8',
      border: '#3c4043',
      borderAlpha: 72,
      builtin: true,
    },
    light: {
      name: 'Google AI Studio Light',
      isDark: false,
      bg: '#ffffff',
      surface: '#f0f4f9',
      sidebar: '#f8fafd',
      userBubble: '#e9eef6',
      text: '#1f1f1f',
      muted: '#5f6368',
      accent: '#1a73e8',
      border: '#dadce0',
      borderAlpha: 85,
      builtin: true,
    },
    amoled: {
      name: 'AMOLED Pure',
      isDark: true,
      bg: '#000000',
      surface: '#0a0a0c',
      sidebar: '#060608',
      userBubble: '#19191f',
      text: '#ffffff',
      muted: '#9c9ea6',
      accent: '#8ab4f8',
      border: '#27272e',
      borderAlpha: 72,
      builtin: true,
    },
    catppuccin: {
      name: 'Catppuccin Mocha',
      isDark: true,
      bg: '#1e1e2e',
      surface: '#181825',
      sidebar: '#11111b',
      userBubble: '#2a2b3d',
      text: '#cdd6f4',
      muted: '#a6adc8',
      accent: '#cba6f7',
      border: '#313244',
      borderAlpha: 78,
      builtin: true,
    },
    gruvbox: {
      name: 'Gruvbox Dark',
      isDark: true,
      bg: '#1d2021',
      surface: '#282828',
      sidebar: '#1b1d1e',
      userBubble: '#32302f',
      text: '#ebdbb2',
      muted: '#a89984',
      accent: '#fabd2f',
      border: '#504945',
      borderAlpha: 78,
      builtin: true,
    },
    nord: {
      name: 'Nord Frost',
      isDark: true,
      bg: '#2e3440',
      surface: '#242933',
      sidebar: '#1f242d',
      userBubble: '#3b4252',
      text: '#eceff4',
      muted: '#aeb8cc',
      accent: '#88c0d0',
      border: '#434c5e',
      borderAlpha: 75,
      builtin: true,
    },
    matrix: {
      name: 'Matrix OLED',
      isDark: true,
      bg: '#000000',
      surface: '#030804',
      sidebar: '#020503',
      userBubble: '#071a0b',
      text: '#00ff41',
      muted: '#17b544',
      accent: '#37bc20',
      border: '#179734',
      borderAlpha: 85,
      builtin: true,
    },
    paper: {
      name: 'Paper Warm',
      isDark: false,
      bg: '#faf8f5',
      surface: '#ffffff',
      sidebar: '#f2efe9',
      userBubble: '#eae6de',
      text: '#1f1e1b',
      muted: '#6b675f',
      accent: '#1a62d8',
      border: '#d6d1c7',
      borderAlpha: 80,
      builtin: true,
    },
  };

  const BOOT_PREFS_KEY = '__ais_zero_boot_v1';

  function loadBootPrefsSync() {
    try {
      const raw = localStorage.getItem(BOOT_PREFS_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch (_) {
      return null;
    }
  }

  function saveBootPrefsSync(prefs) {
    if (!prefs) return;
    try {
      const snap = {
        themeId: prefs.themeId || 'default',
        chatMaxWidthPx: prefs.chatMaxWidthPx,
        userFontSizePx: prefs.userFontSizePx,
        modelFontSizePx: prefs.modelFontSizePx,
        codeFontSizePx: prefs.codeFontSizePx,
        thoughtFontSizePx: prefs.thoughtFontSizePx,
        previewFontSizePx: prefs.previewFontSizePx,
        composerFontSizePx: prefs.composerFontSizePx,
        turnGapPx: prefs.turnGapPx,
        scrollbarWidthPx: prefs.scrollbarWidthPx,
        codeWrapLines: prefs.codeWrapLines !== false,
        leftCollapsed: Boolean(prefs.leftCollapsed),
        rightCollapsed: Boolean(prefs.rightCollapsed),
      };
      localStorage.setItem(BOOT_PREFS_KEY, JSON.stringify(snap));
    } catch (_) {}
  }

  function ensureZeroFontPreloadLinks(headRoot) {
    if (!headRoot) return;
    try {
      if (!document.getElementById('__zero_fonts_pre1')) {
        const l1 = document.createElement('link');
        l1.id = '__zero_fonts_pre1';
        l1.rel = 'preconnect';
        l1.href = 'https://fonts.gstatic.com';
        l1.crossOrigin = 'anonymous';
        headRoot.appendChild(l1);
      }
      if (!document.getElementById('__zero_fonts_css')) {
        const lf = document.createElement('link');
        lf.id = '__zero_fonts_css';
        lf.rel = 'stylesheet';
        lf.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
        headRoot.appendChild(lf);
      }
    } catch (_) {}
  }

  function injectBaseStyles() {
    if (document.getElementById('__zero_css')) return true;
    const root = document.head || document.documentElement;
    if (!root) return false;
    ensureZeroFontPreloadLinks(root);
    const bootSnap = loadBootPrefsSync();
    const bootTheme = getEffectiveTheme(bootSnap?.themeId || 'default');
    const st = document.createElement('style');
    st.id = '__zero_css';
    st.textContent = `
      app-root, ms-app, body > .cdk-overlay-container {
        opacity: 0 !important;
        pointer-events: none !important;
        position: fixed !important;
        inset: 0 !important;
        z-index: -9999 !important;
        display: none !important;
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        overflow: hidden !important;
        background: var(--ais-bg, ${bootTheme.bg}) !important;
        color: var(--ais-text, ${bootTheme.text}) !important;
        font-family: Inter, "Google Sans", system-ui, -apple-system, Segoe UI, Roboto, sans-serif !important;
      }
      #__zero_root {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        display: flex;
        flex-direction: column;
        background: var(--ais-bg, ${bootTheme.bg});
        color: var(--ais-text, ${bootTheme.text});
        color-scheme: var(--ais-scheme, ${bootTheme.isDark ? 'dark' : 'light'});
        scrollbar-color: auto;
        scrollbar-width: auto;
        font-size: 14px;
        --ais-user-fs: ${Number(bootSnap?.userFontSizePx) || 14}px;
        --ais-model-fs: ${Number(bootSnap?.modelFontSizePx) || 14}px;
        --ais-code-fs: ${Number(bootSnap?.codeFontSizePx) || 13}px;
        --ais-thought-fs: ${Number(bootSnap?.thoughtFontSizePx) || 12.5}px;
        --ais-preview-fs: ${Number(bootSnap?.previewFontSizePx) || 12}px;
        --ais-composer-fs: ${Number(bootSnap?.composerFontSizePx) || 14}px;
        --ais-turn-gap: ${Math.max(6, Number(bootSnap?.turnGapPx) || 6)}px;
        --ais-scroll-w: ${Math.max(4, Math.min(24, Number(bootSnap?.scrollbarWidthPx) || 6))}px;
        --ais-scroll-ed-w: ${Math.max(5, Math.min(25, (Number(bootSnap?.scrollbarWidthPx) || 6) + 1))}px;
        --ais-chat-max-w: ${(Number(bootSnap?.chatMaxWidthPx) || 1000) >= 1800 ? '100%' : `${Number(bootSnap?.chatMaxWidthPx) || 1000}px`};
      }
      #__zero_root.zs-boot-pending > * { opacity: 0 !important; pointer-events: none !important; }
      #__zero_root *, #__zero_root *::before, #__zero_root *::after { box-sizing: border-box; }
      .zs-topbar {
        position: relative;
        z-index: 20;
        height: 50px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 12px;
        background: color-mix(in srgb, var(--ais-sidebar, #18191b) var(--ais-op-topbar, 100%), transparent);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.09));
      }
      .zs-icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 999px;
        background: transparent;
        color: var(--ais-muted, #9aa0a6);
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 0.14s, color 0.14s, border-color 0.14s;
      }
      .zs-icon-btn:hover:not(:disabled) { background: var(--ais-hover, rgba(255,255,255,0.08)); color: var(--ais-text, #e3e3e3); }
      .zs-icon-btn.is-active { background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-accent, #8ab4f8); border-color: var(--ais-accent-border, rgba(138,180,248,0.4)); }
      .zs-icon-btn:disabled { opacity: 0.35; cursor: not-allowed; }
      .zs-brand { font-size: 14px; font-weight: 600; letter-spacing: -0.01em; color: var(--ais-text, #e3e3e3); white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; }
      .zs-brand-badge { font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 999px; background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-accent, #8ab4f8); }
      .zs-title-wrap { flex: 0 0 184px; width: 184px; min-width: 184px; max-width: 184px; display: flex; align-items: center; gap: 4px; border: 1px solid transparent; border-radius: 8px; padding: 2px 4px 2px 0; transition: background-color 0.12s, border-color 0.12s; }
      .zs-title-wrap:hover { background: var(--ais-hover, rgba(255,255,255,0.05)); }
      .zs-title-wrap:focus-within { background: var(--ais-surface, #1e1f20); border-color: var(--ais-accent, #8ab4f8); }
      .zs-title-input { flex: 1 1 auto; min-width: 0; background: transparent; border: none; border-radius: 6px; padding: 3px 6px; color: var(--ais-text, #e3e3e3); font: inherit; font-size: 13.5px; font-weight: 500; outline: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-acct-wrap { position: relative; display: inline-flex; align-items: center; flex-shrink: 0; }
      .zs-acct-btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 8px 0 5px; border-radius: 999px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; max-width: 162px; white-space: nowrap; transition: background-color 0.14s, border-color 0.14s; }
      .zs-acct-btn:hover, .zs-acct-btn.open { background: var(--ais-hover, rgba(255,255,255,0.09)); border-color: var(--ais-muted, #9aa0a6); }
      .zs-acct-ring { width: 20px; height: 20px; border-radius: 999px; padding: 2px; background: conic-gradient(#ea4335 0 90deg, #fbbc04 90deg 180deg, #34a853 180deg 270deg, #4285f4 270deg 360deg); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .zs-acct-ava { width: 100%; height: 100%; border-radius: 999px; background: #e86c1c; color: #fff; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; overflow: hidden; line-height: 1; }
      .zs-acct-ava img { width: 100%; height: 100%; object-fit: cover; display: block; border-radius: 999px; }
      .zs-acct-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; color: var(--ais-text, #e3e3e3); }
      .zs-acct-caret { color: var(--ais-muted, #9aa0a6); flex-shrink: 0; transform: rotate(90deg); opacity: 0.85; }
      .zs-acct-pop { position: fixed; top: 52px; left: 16px; width: min(304px, calc(100vw - 24px)); z-index: 2147483647; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; box-shadow: 0 16px 40px rgba(0,0,0,0.52); padding: 12px; display: none; flex-direction: column; gap: 10px; }
      .zs-acct-pop.open { display: flex; }
      .zs-acct-card { display: flex; align-items: center; gap: 10px; padding: 4px 2px; }
      .zs-acct-ring.lg { width: 38px; height: 38px; padding: 2.5px; }
      .zs-acct-ring.lg .zs-acct-ava { font-size: 16px; }
      .zs-acct-meta { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 3px; }
      .zs-acct-email { font-size: 12.5px; font-weight: 600; color: var(--ais-text, #e3e3e3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-acct-sub { font-size: 11px; color: var(--ais-muted, #9aa0a6); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .zs-acct-slot-pill { font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--ais-accent-border, rgba(138,180,248,0.38)); background: var(--ais-accent-dim, rgba(138,180,248,0.14)); color: var(--ais-accent, #8ab4f8); }
      .zs-acct-note { font-size: 11px; line-height: 1.35; color: var(--ais-muted, #9aa0a6); padding: 7px 10px; border-radius: 10px; background: color-mix(in srgb, var(--ais-bg, #131314) 55%, transparent); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-acct-actions { display: flex; flex-direction: column; gap: 6px; }
      .zs-acct-act-btn { width: 100%; justify-content: center; height: 34px; }
      .zs-title-save { display: none; width: 24px; height: 24px; border-radius: 6px; border: none; background: transparent; color: var(--ais-muted, #9aa0a6); cursor: pointer; align-items: center; justify-content: center; flex-shrink: 0; transition: background-color 0.12s, color 0.12s; }
      .zs-title-wrap.is-dirty .zs-title-save, .zs-title-wrap:focus-within .zs-title-save { display: inline-flex; }
      .zs-title-wrap.is-dirty .zs-title-save { color: #81c995; background: rgba(129,201,149,0.14); }
      .zs-title-save:hover { background: rgba(129,201,149,0.24) !important; color: #81c995 !important; }
      .zs-status-pill { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; padding: 4px 10px; border-radius: 999px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.09)); color: var(--ais-muted, #9aa0a6); white-space: nowrap; max-width: 340px; overflow: hidden; text-overflow: ellipsis; }
      .zs-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: #fdd663; }
      .zs-status-pill.ok .zs-dot { background: #81c995; }
      .zs-status-pill.err .zs-dot { background: #f28b82; }
      .zs-status-pill.ok { color: var(--ais-text, #e3e3e3); }
      .zs-status-pill.err { color: #f28b82; border-color: rgba(242,139,130,0.4); }
      .zs-grow { flex: 1 1 auto; min-width: 0; }
      .zs-workspace { position: relative; z-index: 1; flex: 1 1 auto; width: 100%; min-width: 0; min-height: 0; display: flex; flex-direction: row; overflow: hidden; background: transparent; }
      .zs-side { position: relative; z-index: 25; flex-shrink: 0; display: flex; flex-direction: column; min-height: 0; background: color-mix(in srgb, var(--ais-sidebar, #18191b) var(--ais-op-sidebars, 100%), transparent); overflow: hidden; }
      .zs-side .zs-settings-card, .zs-side .zs-input, .zs-side .zs-select, .zs-side .zs-icon-sm-btn, .zs-side .zs-pill-btn { background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-sidebars, 100%), transparent); }
      .zs-side .zs-pill-btn.primary { background: var(--ais-accent, #8ab4f8); }
      .zs-side-left { width: 276px; border-right: 1px solid var(--ais-border-soft, rgba(255,255,255,0.09)); }
      .zs-side-right { width: 310px; border-left: 1px solid var(--ais-border-soft, rgba(255,255,255,0.09)); }
      .zs-side.collapsed { display: none; }
      .zs-side-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 12px 10px 8px 12px; flex-shrink: 0; }
      .zs-side-left .zs-side-head { padding: 10px 9px 8px 10px; gap: 4px; }
      .zs-side-title { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--ais-muted, #9aa0a6); white-space: nowrap; }
      .zs-side-left .zs-side-title { font-size: 11px; letter-spacing: 0.02em; }
      .zs-side-head-acts { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
      .zs-side-left .zs-side-head-acts { gap: 3px; }
      .zs-icon-sm-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border-radius: 999px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-surface, #1e1f20); color: var(--ais-muted, #9aa0a6); cursor: pointer; flex-shrink: 0; transition: background-color 0.14s, color 0.14s, border-color 0.14s; }
      .zs-side-left .zs-icon-sm-btn { width: 25px; height: 25px; }
      .zs-side-left .zs-pill-btn { padding: 4px 9px; font-size: 12px; gap: 3px; }
      .zs-icon-sm-btn:hover:not(:disabled) { background: var(--ais-hover, rgba(255,255,255,0.08)); border-color: var(--ais-muted, #9aa0a6); color: var(--ais-text, #e3e3e3); }
      .zs-icon-sm-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .zs-pill-btn { display: inline-flex; align-items: center; gap: 5px; padding: 5px 11px; border-radius: 999px; border: 1px solid var(--ais-border, #3c4043); background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; transition: background-color 0.14s, border-color 0.14s; }
      .zs-pill-btn:hover:not(:disabled) { background: var(--ais-hover, rgba(255,255,255,0.08)); border-color: var(--ais-muted, #9aa0a6); }
      .zs-pill-btn.primary { background: var(--ais-accent, #8ab4f8); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-ink, #111318); font-weight: 600; }
      .zs-pill-btn.primary:hover:not(:disabled) { filter: brightness(1.07); }
      .zs-pill-btn.danger-solid { background: #e05d53; border-color: #e05d53; color: #fff; font-weight: 600; }
      .zs-pill-btn.danger-solid:hover:not(:disabled) { filter: brightness(1.08); }
      .zs-pill-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .zs-search-wrap { padding: 0 10px 8px; flex-shrink: 0; }
      .zs-input, .zs-select { width: 100%; background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); border-radius: 10px; padding: 7px 10px; font: inherit; font-size: 13px; outline: none; }
      .zs-select-wrap { position: relative; display: block; width: 100%; }
      .zs-select { appearance: none; -webkit-appearance: none; padding-right: 36px; cursor: pointer; }
      .zs-select-arrow { position: absolute; right: 14px; top: 50%; transform: translateY(-50%) rotate(90deg); display: inline-flex; align-items: center; justify-content: center; color: var(--ais-muted, #9aa0a6); pointer-events: none; transition: color 0.14s; }
      .zs-select-wrap:hover .zs-select-arrow, .zs-select-wrap:focus-within .zs-select-arrow { color: var(--ais-text, #e3e3e3); }
      .zs-input:focus, .zs-select:focus { border-color: var(--ais-accent, #8ab4f8); }
      .zs-side-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 4px; scrollbar-width: auto; }
      .zs-side-scroll::-webkit-scrollbar { width: var(--ais-scroll-w, 6px); }
      .zs-side-scroll::-webkit-scrollbar-track { background: rgba(128,128,128,0.08); border-radius: 999px; }
      .zs-side-scroll::-webkit-scrollbar-thumb { background: rgba(155,160,170,0.36); border-radius: 999px; }
      .zs-side-scroll::-webkit-scrollbar-thumb:hover { background: rgba(155,160,170,0.62); }
      .zs-side-scroll::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
      .zs-chat-nav-item { flex-shrink: 0; display: flex; align-items: center; gap: 6px; padding: 7px 7px 7px 9px; border-radius: 10px; cursor: pointer; border: 1px solid transparent; color: var(--ais-text, #e3e3e3); transition: background-color 0.12s, border-color 0.12s; }
      .zs-chat-nav-item:hover { background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-chat-nav-item.active { background: var(--ais-accent-dim, rgba(138,180,248,0.15)); border-color: var(--ais-accent-border, rgba(138,180,248,0.32)); }
      .zs-chat-nav-main { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .zs-chat-nav-title-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .zs-chat-nav-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; flex: 1 1 auto; min-width: 0; }
      .zs-chat-state-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; display: inline-block; }
      .zs-chat-state-dot.is-gen { background: var(--ais-accent, #8ab4f8); box-shadow: 0 0 0 2px var(--ais-accent-dim, rgba(138,180,248,0.28)); animation: zsDotPulse 1.1s ease-in-out infinite; }
      .zs-chat-state-dot.is-ready { background: #81c995; box-shadow: 0 0 6px rgba(129,201,149,0.55); }
      .zs-chat-state-dot.is-locked { background: #fdd663; opacity: 0.85; }
      @keyframes zsDotPulse { 0%,100% { transform: scale(0.85); opacity: 0.55; } 50% { transform: scale(1.2); opacity: 1; } }
      .zs-chat-state-tag { font-size: 10px; font-weight: 600; padding: 1px 5px; border-radius: 999px; white-space: nowrap; }
      .zs-chat-state-tag.is-gen { background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-accent, #8ab4f8); }
      .zs-chat-state-tag.is-ready { background: rgba(129,201,149,0.16); color: #81c995; }
      .zs-chat-state-tag.is-locked { background: rgba(253,214,99,0.14); color: #fdd663; }
      .zs-chat-nav-item.is-other-tab { opacity: 0.65; }
      .zs-chat-nav-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: var(--ais-muted, #9aa0a6); }
      .zs-chat-nav-sub mark { background: rgba(250, 189, 47, 0.34); color: inherit; border-radius: 3px; padding: 0 2px; }
      .zs-nav-trail { width: auto; min-height: 28px; height: auto; flex-shrink: 0; display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
      .zs-nav-trail.is-prompt { width: auto; min-height: 28px; height: auto; }
      .zs-chat-nav-item.editing .zs-nav-trail { width: auto; height: auto; }
      .zs-chat-nav-cnt { display: inline-grid; grid-template-columns: 25px 7px 41px; align-items: center; font-size: 11px; line-height: 24px; color: var(--ais-muted, #9aa0a6); white-space: nowrap; font-variant-numeric: tabular-nums; }
      .zs-cnt-msgs { text-align: right; overflow: hidden; text-overflow: ellipsis; }
      .zs-cnt-sep { text-align: center; opacity: 0.7; }
      .zs-cnt-toks { text-align: left; overflow: hidden; text-overflow: ellipsis; }
      .zs-nav-actions { display: none; align-items: center; justify-content: flex-end; gap: 4px; width: auto; height: auto; }
      .zs-chat-nav-item:hover .zs-nav-actions, .zs-chat-nav-item:focus-within .zs-nav-actions, .zs-chat-nav-item.confirming-del .zs-nav-actions { display: flex; }
      .zs-chat-nav-item:hover .zs-chat-nav-cnt, .zs-chat-nav-item:focus-within .zs-chat-nav-cnt, .zs-chat-nav-item.editing .zs-chat-nav-cnt, .zs-chat-nav-item.confirming-del .zs-chat-nav-cnt { display: none; }
      .zs-prompt-item:hover .zs-nav-trail.is-prompt .zs-nav-actions, .zs-prompt-item:focus-within .zs-nav-trail.is-prompt .zs-nav-actions, .zs-prompt-item.editing .zs-nav-trail.is-prompt .zs-nav-actions, .zs-prompt-item.confirming-del .zs-nav-trail.is-prompt .zs-nav-actions { display: flex; }
      .zs-chat-rename-in { width: 100%; background: var(--ais-bg, #131314); border: 1px solid var(--ais-accent, #8ab4f8); border-radius: 6px; padding: 2px 6px; color: var(--ais-text, #e3e3e3); font: inherit; font-size: 13px; font-weight: 500; outline: none; }
      .zs-nav-act { width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: color-mix(in srgb, var(--ais-bg, #131314) 48%, transparent); color: var(--ais-muted, #9aa0a6); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; padding: 0; transition: background-color 0.12s, border-color 0.12s, color 0.12s; }
      .zs-nav-act:hover { background: var(--ais-hover, rgba(255,255,255,0.12)); border-color: var(--ais-muted, #9aa0a6); color: var(--ais-text, #e3e3e3); }
      .zs-nav-act.save { width: 30px; height: 30px; color: #81c995; border-color: rgba(129,201,149,0.4); background: rgba(129,201,149,0.14); }
      .zs-nav-act.save:hover { background: rgba(129,201,149,0.24); border-color: #81c995; color: #81c995; }
      .zs-nav-act.danger:hover { background: rgba(242,139,130,0.18); border-color: rgba(242,139,130,0.52); color: #f28b82; }
      .zs-nav-act.confirm-del { color: #ffffff; background: #d93025; border-color: #f28b82; box-shadow: 0 2px 8px rgba(217,48,37,0.38); }
      .zs-nav-act.confirm-del:hover { background: #ea4335; border-color: #ffffff; color: #ffffff; }
      .zs-nav-act.cancel-del { color: var(--ais-text, #e3e3e3); border-color: var(--ais-border, rgba(255,255,255,0.22)); }
      .zs-nav-act.cancel-del:hover { background: var(--ais-hover, rgba(255,255,255,0.16)); }
      .zs-toast { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%) translateY(10px); z-index: 2147483647; padding: 8px 14px; border-radius: 999px; background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); border: 1px solid var(--ais-border, #3c4043); box-shadow: 0 10px 28px rgba(0,0,0,0.45); font-size: 12.5px; font-weight: 500; opacity: 0; pointer-events: none; transition: opacity 0.16s, transform 0.16s; max-width: min(520px, calc(100vw - 32px)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-toast.visible { opacity: 1; transform: translateX(-50%) translateY(0); }
      .zs-settings-card { margin: 0 8px 10px; padding: 10px; border-radius: 12px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); display: flex; flex-direction: column; gap: 9px; flex-shrink: 0; }
      .zs-settings-card.is-collapsed { padding: 7px 8px; margin-bottom: 6px; gap: 0; }
      .zs-settings-card.is-collapsed .zs-rs-model-lbl,
      .zs-settings-card.is-collapsed .zs-rs-extra { display: none; }
      .zs-rs-extra { display: flex; flex-direction: column; gap: 9px; }
      .zs-side-head.is-collapsible { cursor: pointer; user-select: none; border-radius: 8px; transition: background-color 0.12s; }
      .zs-side-head.is-collapsible:hover { background: var(--ais-hover, rgba(255,255,255,0.05)); }
      .zs-rs-title-row { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
      .zs-rs-arrow { font-size: 10px; width: 10px; text-align: center; color: var(--ais-muted, #9aa0a6); flex-shrink: 0; }
      .zs-rs-badges { display: inline-flex; align-items: center; gap: 4px; flex-wrap: nowrap; justify-content: flex-end; min-width: 0; overflow: hidden; }
      .zs-rs-badge { font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 999px; background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-accent, #8ab4f8); border: 1px solid var(--ais-accent-border, rgba(138,180,248,0.34)); line-height: 1.35; white-space: nowrap; }
      .zs-field-label { font-size: 11.5px; font-weight: 500; color: var(--ais-muted, #9aa0a6); display: flex; align-items: center; justify-content: space-between; margin-bottom: 3px; }
      .zs-prompt-item { flex-shrink: 0; border-radius: 10px; border: 1px solid transparent; padding: 7px 9px; display: flex; flex-direction: column; gap: 6px; cursor: pointer; transition: background-color 0.12s, border-color 0.12s; }
      .zs-prompt-item:hover { background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-prompt-item.active { background: var(--ais-accent-dim, rgba(138,180,248,0.15)); border-color: var(--ais-accent-border, rgba(138,180,248,0.36)); }
      .zs-prompt-item.editing { background: var(--ais-surface, #1e1f20); border-color: var(--ais-accent, #8ab4f8); cursor: default; }
      .zs-prompt-row { display: flex; align-items: center; gap: 7px; min-width: 0; }
      .zs-prompt-row input[type="radio"] { flex-shrink: 0; accent-color: var(--ais-accent, #8ab4f8); cursor: pointer; }
      .zs-prompt-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
      .zs-prompt-name { font-size: 12.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ais-text, #e3e3e3); }
      .zs-prompt-first { font-size: 11.5px; color: var(--ais-muted, #9aa0a6); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-prompt-name mark, .zs-prompt-first mark { background: rgba(250, 189, 47, 0.34); color: inherit; border-radius: 3px; padding: 0 2px; }
      .zs-prompt-title { width: 100%; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); border-radius: 7px; padding: 4px 8px; color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12.5px; font-weight: 600; outline: none; }
      .zs-prompt-title:focus { border-color: var(--ais-accent, #8ab4f8); }
      .zs-prompt-ta { width: 100%; min-height: 96px; max-height: 260px; resize: vertical; background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); border-radius: 8px; padding: 7px 9px; font: inherit; font-size: 12px; line-height: 1.45; outline: none; }
      .zs-prompt-ta:focus { border-color: var(--ais-accent, #8ab4f8); }
      .zs-prompt-modal-backdrop { position: fixed; inset: 0; z-index: 2147483640; background: rgba(0,0,0,0.62); backdrop-filter: blur(3px); display: flex; align-items: center; justify-content: center; padding: 24px; }
      .zs-prompt-modal { width: min(1100px, calc(100vw - 48px)); height: min(88vh, calc(100vh - 48px)); background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; box-shadow: 0 24px 60px rgba(0,0,0,0.6); padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }
      .zs-prompt-modal-head { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
      .zs-prompt-modal-title { flex: 1 1 auto; min-width: 0; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); border-radius: 10px; padding: 8px 12px; color: var(--ais-text, #e3e3e3); font: inherit; font-size: 15px; font-weight: 600; outline: none; }
      .zs-prompt-modal-title:focus { border-color: var(--ais-accent, #8ab4f8); }
      #__zero_root .zs-prompt-modal-ta { flex: 1 1 auto; min-height: 160px; width: 100%; resize: none; background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); border-radius: 12px; padding: 12px 14px; font: inherit; font-size: 13.5px !important; line-height: 1.55 !important; outline: none; }
      .zs-prompt-modal-ta:focus { border-color: var(--ais-accent, #8ab4f8); }
      .zs-prompt-modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; font-size: 11.5px; color: var(--ais-muted, #9aa0a6); }
      .zs-small-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: transparent; color: var(--ais-text, #e3e3e3); border-radius: 6px; padding: 3px 8px; font: inherit; font-size: 11px; line-height: 1.2; cursor: pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s; }
      .zs-role-add-stack { display: inline-flex; flex-direction: column; align-items: stretch; gap: 3px; flex-shrink: 0; }
      .zs-role-add-stack .zs-small-btn { width: 100%; padding: 2px 7px; font-size: 10.5px; line-height: 1.15; min-height: 16px; border-radius: 5px; }
      .zs-small-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-small-btn.active { background: var(--ais-accent-dim, rgba(138,180,248,0.16)); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-small-btn.is-danger-active { background: rgba(242,139,130,0.16); border-color: rgba(242,139,130,0.52); color: #f28b82; }
      .zs-small-btn.danger:hover { color: #f28b82; border-color: rgba(242,139,130,0.4); }
      .zs-hdr-tok-pill { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-surface, #1e1f20); color: var(--ais-muted, #9aa0a6); font: inherit; font-size: 11.5px; cursor: pointer; flex-shrink: 0; white-space: nowrap; transition: background-color 0.12s, border-color 0.12s; }
      .zs-hdr-tok-pill:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); border-color: var(--ais-muted, #9aa0a6); }
      .zs-hdr-tok-cur { font-weight: 600; color: var(--ais-text, #e3e3e3); }
      .zs-hdr-tok-pill.is-warn .zs-hdr-tok-cur { color: #fdd663; }
      .zs-hdr-tok-pill.is-danger .zs-hdr-tok-cur { color: #f28b82; }
      .zs-hdr-tok-saved { font-size: 10.5px; font-weight: 600; padding: 0 5px; border-radius: 999px; background: rgba(129,201,149,0.15); color: #81c995; }
      .zs-turn-tok-badge { font-weight: 500; font-size: 11px; padding: 1px 6px; border-radius: 999px; background: var(--ais-hover, rgba(128,128,128,0.12)); color: var(--ais-muted, #9aa0a6); }
      .zs-turn-tok-badge.is-compressed { background: rgba(138,180,248,0.14); color: var(--ais-accent, #8ab4f8); border: 1px solid rgba(138,180,248,0.34); }
      .zs-turn-tok-badge.is-excluded { opacity: 0.68; }
      .zs-stt-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border-radius: 999px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-surface, #1e1f20); color: var(--ais-muted, #9aa0a6); cursor: pointer; flex-shrink: 0; transition: background-color 0.14s, border-color 0.14s, color 0.14s, box-shadow 0.14s; }
      .zs-stt-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); color: var(--ais-text, #e3e3e3); border-color: var(--ais-muted, #9aa0a6); }
      .zs-stt-btn.is-recording { border-color: rgba(255, 77, 77, 0.7); background: rgba(255, 77, 77, 0.12); box-shadow: 0 0 0 2px rgba(255, 77, 77, 0.18); }
      .zs-stt-btn.is-transcribing { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); }
      .zs-stt-btn.is-error { color: #f28b82; border-color: rgba(242,139,130,0.5); }
      .zs-stt-ic { display: inline-flex; align-items: center; justify-content: center; }
      .zs-stt-btn canvas { width: 28px; height: 28px; display: none; pointer-events: none; }
      .zs-composer-circle-btn { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border-radius: 999px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-surface, #1e1f20); color: var(--ais-muted, #9aa0a6); cursor: pointer; flex-shrink: 0; font: inherit; transition: background-color 0.14s, border-color 0.14s, color 0.14s, box-shadow 0.14s; }
      .zs-composer-circle-btn:hover:not(:disabled) { background: var(--ais-hover, rgba(255,255,255,0.08)); color: var(--ais-text, #e3e3e3); border-color: var(--ais-muted, #9aa0a6); }
      .zs-composer-circle-btn.is-active { background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-accent, #8ab4f8); border-color: var(--ais-accent-border, rgba(138,180,248,0.45)); }
      .zs-composer-circle-btn.is-danger-active { background: rgba(242,139,130,0.16); color: #f28b82; border-color: rgba(242,139,130,0.52); }
      .zs-composer-circle-btn.zs-yt-btn:hover:not(:disabled) { color: #ff8a80; border-color: rgba(255,82,82,0.55); background: rgba(255,82,82,0.12); }
      .zs-paste-mode-btn { font-size: 9px; font-weight: 700; letter-spacing: -0.04em; line-height: 1; }
      .zs-code-col-btn { width: 62px; flex-shrink: 0; }
      .zs-main { flex: 1 1 auto; min-width: 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; position: relative; z-index: 1; background: var(--ais-bg, #131314); }
      #__zero_root.zs-has-chat-bg .zs-main { background: transparent; }
      .zs-chat-stage { flex: 1 1 auto; width: 100%; min-width: 0; min-height: 0; overflow: hidden; position: relative; display: flex; justify-content: center; }
      .zs-chat-bg-layer { position: absolute; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; display: none; align-items: center; justify-content: center; opacity: var(--ais-chat-bg-opacity, 1); transition: opacity 0.12s; }
      .zs-chat-bg-layer.active { display: flex; }
      .zs-chat-bg-ambient { position: absolute; inset: -72px; background-position: center center; background-size: cover; background-repeat: no-repeat; filter: blur(64px) saturate(1.15) brightness(var(--ais-bg-ambient-bright, 0.92)); transform: scale(1.18); }
      .zs-chat-bg-focus { position: relative; z-index: 1; display: block; pointer-events: none; user-select: none; transform: translateX(var(--ais-bg-offset-x, 0px)); filter: blur(var(--ais-chat-bg-blur, 0px)); transition: transform 0.16s ease; }
      .zs-chat-bg-focus.is-pillarbox { height: 100%; width: auto; max-width: none; object-fit: contain; -webkit-mask-image: linear-gradient(to right, transparent 0%, rgba(0,0,0,0.28) 7%, rgba(0,0,0,0.72) 15%, #000 23%, #000 77%, rgba(0,0,0,0.72) 85%, rgba(0,0,0,0.28) 93%, transparent 100%); mask-image: linear-gradient(to right, transparent 0%, rgba(0,0,0,0.28) 7%, rgba(0,0,0,0.72) 15%, #000 23%, #000 77%, rgba(0,0,0,0.72) 85%, rgba(0,0,0,0.28) 93%, transparent 100%); }
      .zs-chat-bg-focus.is-letterbox { width: 100%; height: auto; max-height: none; object-fit: contain; -webkit-mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.28) 7%, rgba(0,0,0,0.72) 15%, #000 23%, #000 77%, rgba(0,0,0,0.72) 85%, rgba(0,0,0,0.28) 93%, transparent 100%); mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.28) 7%, rgba(0,0,0,0.72) 15%, #000 23%, #000 77%, rgba(0,0,0,0.72) 85%, rgba(0,0,0,0.28) 93%, transparent 100%); }
      .zs-scroller {
        flex: 1 1 auto; width: 100%; max-width: 100%; min-width: 0; min-height: 0; position: relative; z-index: 1;
        overflow-y: auto; overflow-x: clip;
        padding: 20px 38px 0 20px;
        display: flex; flex-direction: column; align-items: center;
        scrollbar-width: none; -ms-overflow-style: none; overflow-anchor: none;
        --ais-scroll-mask: linear-gradient(to bottom, #000 0px, #000 calc(100% - var(--ais-composer-h, 112px) - 22px), transparent calc(100% - var(--ais-composer-h, 112px) + 4px));
        -webkit-mask-image: var(--ais-scroll-mask);
        mask-image: var(--ais-scroll-mask);
      }
      .zs-scroller::-webkit-scrollbar { display: none; }
      .zs-chat-column { flex: 0 0 auto; width: 100%; min-width: 0; max-width: min(var(--ais-chat-max-w, 1000px), 100%); display: flex; flex-direction: column; gap: var(--ais-turn-gap, 6px); padding-bottom: calc(var(--ais-composer-h, 112px) + 18px); }
      .zs-empty-state { margin: 60px auto; text-align: center; max-width: 620px; padding: 0 16px; color: #f1f3f4; }
      .zs-empty-state h2 { margin: 0 0 10px; font-size: 23px; font-weight: 700; letter-spacing: 0.01em; color: #c084fc; -webkit-text-stroke: 3px #000; paint-order: stroke fill; text-shadow: 0 2px 10px rgba(0,0,0,0.88); }
      .zs-empty-links { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; margin: 0 0 12px; font-size: 14px; font-weight: 600; }
      .zs-empty-sep { color: #f1f3f4; -webkit-text-stroke: 2px #000; paint-order: stroke fill; text-shadow: 0 1px 4px rgba(0,0,0,0.9); user-select: none; }
      .zs-empty-link { text-decoration: none; color: #7dd3fc; -webkit-text-stroke: 2px #000; paint-order: stroke fill; text-shadow: 0 1px 6px rgba(0,0,0,0.9); transition: color 0.14s, transform 0.14s, text-decoration-color 0.14s; }
      .zs-empty-link.is-gh { color: #a5b4fc; }
      .zs-empty-link.is-tg { color: #38bdf8; }
      .zs-empty-link:hover { text-decoration: underline; text-underline-offset: 3px; color: #e0f2fe; transform: translateY(-1px); }
      .zs-empty-state p { margin: 0; font-size: 13.5px; font-weight: 500; color: #f1f3f4; -webkit-text-stroke: 2px #000; paint-order: stroke fill; text-shadow: 0 1px 6px rgba(0,0,0,0.9); }
      .zs-turn { position: relative; width: 100%; min-width: 0; max-width: 100%; border-radius: 14px; border: 1px solid transparent; padding: 10px 14px 18px 14px; contain: style; transition: border-color 0.12s, background-color 0.12s, box-shadow 0.12s, opacity 0.15s; }
      .zs-turn.role-user { background: color-mix(in srgb, var(--ais-user-bubble, #282a2c) var(--ais-op-user, 100%), transparent); border-color: var(--ais-border-soft, rgba(255,255,255,0.06)); }
      #__zero_root.zs-has-chat-bg .zs-turn.role-model { background: color-mix(in srgb, var(--ais-bg, #131314) var(--ais-op-model, 100%), transparent); border-color: var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-turn.role-model:hover, .zs-turn.is-editing { border-color: var(--ais-border-soft, rgba(255,255,255,0.12)); }
      .zs-turn.is-shielded { border-color: rgba(129, 201, 149, 0.58) !important; box-shadow: inset 3px 0 0 #81c995, 0 0 0 1px rgba(129, 201, 149, 0.16); background: color-mix(in srgb, color-mix(in srgb, var(--ais-bg, #131314) 93%, #81c995 7%) var(--ais-op-model, 100%), transparent); }
      .zs-turn.role-user.is-shielded { background: color-mix(in srgb, color-mix(in srgb, var(--ais-user-bubble, #282a2c) 91%, #81c995 9%) var(--ais-op-user, 100%), transparent); }
      .zs-turn.is-editing { border-color: var(--ais-accent, #8ab4f8) !important; background: var(--ais-surface, #1e1f20); box-shadow: none; }
      .zs-turn.is-hidden-ctx { opacity: 0.42; }
      .zs-turn.is-placeholder { opacity: 0.72; color: var(--ais-muted, #9aa0a6); font-size: 12px; }
      .zs-turn.is-nav-highlight { outline: 2px solid var(--ais-accent, #8ab4f8); outline-offset: -2px; box-shadow: 0 0 14px rgba(138,180,248,0.28); }
      .zs-turn-pair { position: relative; width: 100%; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; align-items: stretch; contain: style; }
      .zs-turn-pair.is-placeholder { min-height: 76px; }
      .zs-turn-pair.is-undecided { padding: 5px; border-radius: 16px; border: 1px dashed rgba(129, 201, 149, 0.55); background: rgba(129, 201, 149, 0.035); }
      .zs-turn-pair.is-nav-highlight { outline: 2px solid #81c995; outline-offset: 2px; box-shadow: 0 0 18px rgba(129, 201, 149, 0.34); border-radius: 16px; }
      .zs-turn-pair > .zs-turn { height: 100%; margin: 0; border-color: var(--ais-border-soft, rgba(255,255,255,0.1)); background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-model, 100%), transparent); }
      .zs-turn-pair > .zs-turn.is-ab-winner { border-color: rgba(129, 201, 149, 0.58) !important; box-shadow: inset 0 2px 0 rgba(129, 201, 149, 0.68); }
      .zs-turn-pair > .zs-turn > .zs-author-row { padding-right: 40px; }
      .zs-ab-pill { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: rgba(138, 180, 248, 0.14); color: var(--ais-accent, #8ab4f8); border: 1px solid rgba(138, 180, 248, 0.32); }
      .zs-ab-pill.is-b { background: rgba(197, 138, 249, 0.14); color: #dfb3ff; border-color: rgba(197, 138, 249, 0.34); }
      .zs-ab-pick-btn { display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 11px; font-weight: 600; padding: 1px 9px; border-radius: 999px; border: 1px solid rgba(129, 201, 149, 0.52); background: rgba(129, 201, 149, 0.14); color: #9de2b0; cursor: pointer; transition: background 0.13s, border-color 0.13s, color 0.13s; }
      .zs-ab-pick-btn:hover:not(:disabled) { background: rgba(129, 201, 149, 0.28); border-color: rgba(129, 201, 149, 0.85); color: #e6faec; }
      .zs-ab-pick-btn.is-chosen { background: rgba(129, 201, 149, 0.24); border-color: #81c995; color: #bdf4cb; }
      .zs-ab-pick-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .zs-dual-run-btn { border-color: rgba(129, 201, 149, 0.52) !important; background: rgba(129, 201, 149, 0.16) !important; color: #a8e6b8 !important; font-weight: 600; }
      .zs-dual-run-btn:hover:not(:disabled) { background: rgba(129, 201, 149, 0.28) !important; border-color: rgba(129, 201, 149, 0.78) !important; color: #d6f7df !important; }
      .zs-pill-btn.is-ab-locked, .zs-dual-run-btn.is-ab-locked { opacity: 0.52 !important; border-color: rgba(253, 214, 99, 0.58) !important; color: #fdd663 !important; cursor: not-allowed !important; }
      @media (max-width: 960px) { .zs-turn-pair { grid-template-columns: minmax(0, 1fr); } }
      .zs-author-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; min-height: 22px; margin: 0 0 5px 0; padding-right: 215px; font-size: 12px; font-weight: 600; color: var(--ais-muted, #9aa0a6); user-select: none; }
      .zs-turn.role-model .zs-author-name { color: var(--ais-accent, #8ab4f8); }
      .zs-turn.role-user .zs-author-name { color: var(--ais-text, #e3e3e3); }
      .zs-author-name { cursor: pointer; border-radius: 5px; padding: 1px 4px; margin-left: -4px; }
      .zs-author-name:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-turn-model-tag { font-weight: 500; font-size: 11.5px; color: var(--ais-muted, #9aa0a6); opacity: 0.9; }
      .zs-turn-time { font-weight: 400; font-size: 11px; opacity: 0.78; }
      .zs-ctx-badge { font-size: 10.5px; padding: 1px 7px; border-radius: 999px; background: var(--ais-hover, rgba(128,128,128,0.12)); color: var(--ais-muted, #9aa0a6); display: inline-flex; align-items: center; gap: 4px; }
      .zs-ctx-badge.is-shield { background: rgba(129, 201, 149, 0.16); color: #81c995; border: 1px solid rgba(129, 201, 149, 0.35); }
      .zs-turn-actions-sticky { position: sticky; top: 6px; z-index: 20; height: 0; overflow: visible; display: flex; justify-content: flex-end; pointer-events: none; transition: top 0.12s ease; }
      .zs-turn.has-pinned-subhead > .zs-turn-actions-sticky { top: 15px; }
      .zs-turn-actions { position: relative; top: -4px; right: -4px; height: 33px; display: inline-flex; align-items: center; gap: 2px; padding: 2px 4px; border-radius: 14px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); box-shadow: 0 4px 14px rgba(0,0,0,0.38); opacity: 0; pointer-events: none; transition: opacity 0.1s; }
      .zs-turn:hover .zs-turn-actions, .zs-turn.is-editing .zs-turn-actions, .zs-turn:focus-within .zs-turn-actions { opacity: 1; pointer-events: auto; }
      .zs-act-btn { display: inline-flex; align-items: center; justify-content: center; width: 27px; height: 27px; padding: 0; border: none; border-radius: 999px; background: transparent; color: var(--ais-muted, #9aa0a6); cursor: pointer; }
      .zs-act-btn:hover:not(:disabled) { background: var(--ais-hover, rgba(255,255,255,0.1)); color: var(--ais-text, #e3e3e3); }
      .zs-act-btn.active { color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); }
      .zs-act-btn.shield-active { color: #81c995; background: rgba(129, 201, 149, 0.18); }
      .zs-act-btn.danger:hover:not(:disabled) { color: #f28b82; background: rgba(242,139,130,0.14); }
      .zs-act-btn:disabled { opacity: 0.35; cursor: not-allowed; }
      .zs-turn-footer { position: absolute; left: 14px; bottom: -9px; height: 19px; padding: 0 8px; border-radius: 999px; display: inline-flex; align-items: center; gap: 6px; font-size: 11px; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); color: var(--ais-muted, #9aa0a6); opacity: 0; pointer-events: none; z-index: 3; }
      .zs-turn:hover .zs-turn-footer, .zs-turn.is-editing .zs-turn-footer { opacity: 1; }
      .zs-turn.is-editing .zs-turn-footer { color: var(--ais-accent, #8ab4f8); border-color: var(--ais-accent, #8ab4f8); }
      #__zero_root .zs-md { --ais-md-fs: var(--ais-model-fs, 14px); width: 100%; min-width: 0; max-width: 100%; font-size: var(--ais-md-fs); line-height: calc(var(--ais-md-fs) * 1.52); color: var(--ais-text, #e3e3e3); word-break: break-word; overflow-wrap: anywhere; user-select: text; }
      #__zero_root .zs-md.is-user { --ais-md-fs: var(--ais-user-fs, 14px); }
      #__zero_root .zs-md > *:first-child { margin-top: 0 !important; }
      #__zero_root .zs-md > *:last-child { margin-bottom: 0 !important; }
      #__zero_root .zs-md p { margin: 0 0 calc(var(--ais-md-fs) * 0.72); font-size: inherit; line-height: inherit; }
      #__zero_root .zs-md h1 { font-size: calc(var(--ais-md-fs) * 1.45); line-height: 1.3; margin: 14px 0 8px; }
      #__zero_root .zs-md h2 { font-size: calc(var(--ais-md-fs) * 1.28); line-height: 1.35; margin: 12px 0 7px; }
      #__zero_root .zs-md h3 { font-size: calc(var(--ais-md-fs) * 1.14); line-height: 1.4; margin: 10px 0 6px; }
      #__zero_root .zs-md h4 { font-size: var(--ais-md-fs); font-weight: 700; line-height: 1.4; margin: 8px 0 5px; }
      #__zero_root .zs-md ul, #__zero_root .zs-md ol { margin: 6px 0 10px; padding-left: 24px; font-size: inherit; line-height: inherit; }
      #__zero_root .zs-md li { margin: 3px 0; font-size: inherit; line-height: inherit; }
      .zs-md blockquote { margin: 8px 0; padding: 8px 12px; border-left: 3px solid var(--ais-accent, #8ab4f8); background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-model, 100%), transparent); border-radius: 0 8px 8px 0; }
      .zs-turn.role-user .zs-md blockquote { background: color-mix(in srgb, var(--ais-bg, #131314) var(--ais-op-user, 100%), transparent); }
      .zs-turn.role-user .zs-code-card { background: color-mix(in srgb, var(--ais-bg, #131314) var(--ais-op-code, 100%), transparent); }
      .zs-turn.role-user .zs-code-head { background: color-mix(in srgb, var(--ais-bg, #131314) var(--ais-op-code, 100%), transparent); }
      .zs-md hr { border: none; border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); margin: 14px 0; }
      .zs-md a { color: var(--ais-accent, #8ab4f8); text-decoration: none; }
      .zs-md a:hover { text-decoration: underline; }
      .zs-md .inline-code { font-family: "Google Sans Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; padding: 1px 5px; border-radius: 5px; background: var(--ais-hover, rgba(255,255,255,0.09)); }
      .zs-md math { font-family: "Cambria Math", "Latin Modern Math", "STIX Two Math", "Segoe UI Symbol", math, serif; font-size: 1.08em; line-height: 1.32; color: var(--ais-text, #e3e3e3); }
      .zs-math-inline { display: inline; max-width: 100%; }
      .zs-math-block { display: block; margin: 10px 0; padding: 10px 14px; border-radius: 10px; background: color-mix(in srgb, var(--ais-surface, #1e1f20) 58%, transparent); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); overflow-x: auto; overflow-y: hidden; text-align: center; scrollbar-width: thin; }
      .zs-math-block math { font-size: 1.18em; }
      .zs-math-boxed { border: 1px solid currentColor; padding: 2px 6px; border-radius: 4px; }
      .zs-math-overline { border-top: 1.2px solid currentColor; padding-top: 1px; }
      .zs-math-underline { border-bottom: 1.2px solid currentColor; padding-bottom: 1px; }
      .zs-math-bf, .zs-math-bf * { font-weight: 700 !important; font-style: normal !important; }
      .zs-math-bm, .zs-math-bm * { font-weight: 700 !important; }
      .zs-math-rm, .zs-math-rm * { font-style: normal !important; }
      .zs-math-sf, .zs-math-sf * { font-family: "Segoe UI", system-ui, sans-serif !important; font-style: normal !important; }
      .zs-math-tt, .zs-math-tt * { font-family: "Google Sans Mono", Consolas, monospace !important; font-style: normal !important; }
      .zs-turn.role-user .zs-math-block { background: color-mix(in srgb, var(--ais-bg, #131314) 55%, transparent); }
      .zs-md mark { background: rgba(250, 189, 47, 0.25); color: inherit; padding: 0 3px; border-radius: 3px; }
      .zs-md-table-wrap { overflow-x: auto; margin: 10px 0; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); border-radius: 8px; }
      .zs-md table { width: 100%; border-collapse: collapse; font-size: 0.94em; }
      .zs-md tr.is-head td { font-weight: 600; background: var(--ais-surface, #1e1f20); }
      .zs-md td { padding: 6px 10px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); border-right: 1px solid var(--ais-border-soft, rgba(255,255,255,0.06)); }
      .zs-md tr:last-child td { border-bottom: none; }
      .zs-md td:last-child { border-right: none; }
      .zs-alert { margin: 10px 0; padding: 10px 12px; border-radius: 10px; border-left: 3px solid var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.12)); }
      .zs-alert.tip { border-left-color: #81c995; background: rgba(129,201,149,0.11); }
      .zs-alert.warning { border-left-color: #fdd663; background: rgba(253,214,99,0.11); }
      .zs-alert.caution { border-left-color: #f28b82; background: rgba(242,139,130,0.11); }
      .zs-alert-title { font-weight: 700; font-size: 12px; text-transform: uppercase; margin-bottom: 4px; }
      .zs-code-card { margin: 8px 0; width: 100%; min-width: 0; max-width: 100%; border-radius: 12px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-code, 100%), transparent); overflow: clip; }
      .zs-code-head { position: sticky; top: -20px; z-index: 15; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 4px 10px; min-height: 27px; cursor: pointer; user-select: none; background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-code, 100%), transparent); border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); border-radius: 12px 12px 0 0; line-height: 1.3; color: var(--ais-muted, #9aa0a6); }
      #__zero_root.zs-code-translucent .zs-code-head, #__zero_root.zs-code-translucent .zs-turn.role-user .zs-code-head { background: transparent; }
      .zs-code-head:hover { background: color-mix(in srgb, var(--ais-surface, #1e1f20) 92%, var(--ais-text, #e3e3e3) 8%); }
      #__zero_root.zs-code-translucent .zs-code-head:hover, #__zero_root.zs-code-translucent .zs-turn.role-user .zs-code-head:hover { background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-code-meta { display: flex; align-items: baseline; gap: 6px; flex: 1 1 auto; min-width: 0; overflow: hidden; font-size: calc(var(--ais-code-fs, 13px) * 0.88); line-height: 1.35; }
      .zs-code-lang { font-weight: 600; color: var(--ais-text, #e3e3e3); flex-shrink: 0; letter-spacing: 0.01em; }
      .zs-code-sep { color: var(--ais-muted, #9aa0a6); opacity: 0.6; flex-shrink: 0; }
      .zs-code-preview { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: "Google Sans Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--ais-muted, #9aa0a6); }
      .zs-code-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
      .zs-cb-tok-badge { font-size: 10.5px; padding: 1px 6px; border-radius: 999px; background: var(--ais-hover, rgba(128,128,128,0.14)); color: var(--ais-muted, #9aa0a6); white-space: nowrap; }
      .zs-code-card.zs-cb-compressed .zs-cb-tok-badge { background: rgba(138,180,248,0.14); color: var(--ais-accent, #8ab4f8); border: 1px solid rgba(138,180,248,0.4); }
      .zs-cb-eye-btn { width: 22px; height: 20px; border-radius: 5px; border: 1px solid transparent; background: transparent; color: var(--ais-muted, #9aa0a6); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 0; transition: background-color 0.12s, color 0.12s; }
      .zs-cb-eye-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.1)); color: var(--ais-text, #e3e3e3); }
      .zs-code-card.zs-cb-compressed .zs-cb-eye-btn { color: #f2b8b5; background: rgba(242,139,130,0.18); border-color: rgba(242,139,130,0.4); }
      .zs-code-card.zs-cb-compressed .zs-code-pre:not(.zs-cb-zoned) { opacity: 0.44; box-shadow: inset 3px 0 0 rgba(242,139,130,0.65); background: rgba(242,139,130,0.05); }
      .zs-cb-zone-keep, .zs-cb-zone-omit { display: block; }
      .zs-code-card.zs-cb-compressed .zs-cb-zone-keep,
      .zs-code-card.zs-cb-compressed .zs-code-slice.zs-cb-zone-keep { opacity: 1; box-shadow: inset 3px 0 0 rgba(129,201,149,0.85); background: rgba(129,201,149,0.05); padding-left: 14px; margin-left: -14px; padding-right: 14px; margin-right: -14px; }
      .zs-code-card.zs-cb-compressed .zs-cb-zone-omit,
      .zs-code-card.zs-cb-compressed .zs-code-slice.zs-cb-zone-omit { opacity: 0.4; box-shadow: inset 3px 0 0 rgba(242,139,130,0.68); background: rgba(242,139,130,0.055); padding-left: 14px; margin-left: -14px; padding-right: 14px; margin-right: -14px; }
      .zs-win-spacer { display: block; width: 100%; pointer-events: none; contain: strict; }
      .zs-md-slice { display: flow-root; width: 100%; min-width: 0; }
      .zs-md-slice > *:first-child { margin-top: 0 !important; }
      .zs-md-slice > *:last-child { margin-bottom: 0 !important; }
      .zs-code-slice { display: block; width: 100%; white-space: inherit; }
      .zs-code-head .zs-small-btn { height: 20px; padding: 0 8px; border-radius: 5px; font-size: 11px; }
      .zs-code-card.collapsed .zs-code-head { border-bottom: none; border-radius: 12px; }
      .zs-code-card.collapsed .zs-code-pre,
      .zs-code-card.collapsed .zs-code-runner { display: none; }
      .zs-small-btn.zs-run-btn { border-color: var(--ais-accent-border, rgba(138,180,248,0.42)); color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.12)); font-weight: 600; }
      .zs-small-btn.zs-run-btn:hover { background: var(--ais-accent-dim, rgba(138,180,248,0.24)); }
      .zs-code-runner { border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: color-mix(in srgb, var(--ais-bg, #131314) 88%, transparent); display: flex; flex-direction: column; }
      .zs-runner-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 12px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); font-size: 11px; color: var(--ais-muted, #9aa0a6); }
      .zs-runner-title { font-weight: 600; color: var(--ais-text, #e3e3e3); display: inline-flex; align-items: center; gap: 6px; }
      .zs-runner-acts { display: inline-flex; align-items: center; gap: 6px; }
      .zs-runner-frame { width: 100%; height: 280px; border: none; background: #ffffff; display: block; resize: vertical; }
      .zs-runner-console { margin: 0; padding: 8px 12px; max-height: 220px; overflow: auto; font-family: "Google Sans Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.45; color: var(--ais-text, #e3e3e3); display: flex; flex-direction: column; gap: 3px; }
      .zs-runner-console:empty { display: none; }
      .zs-runner-line { white-space: pre-wrap; word-break: break-word; padding: 2px 6px; border-radius: 4px; }
      .zs-runner-line.is-warn { color: #fdd663; background: rgba(253,214,99,0.08); }
      .zs-runner-line.is-error { color: #f28b82; background: rgba(242,139,130,0.1); }
      .zs-runner-line.is-muted { color: var(--ais-muted, #9aa0a6); font-style: italic; }
      .zs-code-pre { margin: 0; padding: 10px 14px; width: 100%; max-width: 100%; overflow-x: auto; font-family: "Google Sans Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: var(--ais-code-fs, 13px); line-height: 1.5; color: var(--ais-text, #e3e3e3); tab-size: 2; white-space: pre; }
      #__zero_root.zs-code-wrap .zs-code-pre { white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; overflow-x: hidden; }
      .tok-kw { color: #c586c0; }
      .tok-str { color: #ce9178; }
      .tok-num { color: #b5cea8; }
      .tok-com { color: #6a9955; font-style: italic; }
      #__zero_root.is-light .tok-kw { color: #7c3aed; }
      #__zero_root.is-light .tok-str { color: #b45309; }
      #__zero_root.is-light .tok-num { color: #047857; }
      #__zero_root.is-light .tok-com { color: #64748b; }
      .zs-thought-card { margin: 4px 0 10px; width: 100%; min-width: 0; max-width: 100%; border-radius: 12px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.11)); background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-thoughts, 100%), transparent); overflow: clip; transition: opacity 0.14s, border-color 0.14s; }
      .zs-thought-card.is-ctx-excluded { opacity: 0.45; border-color: rgba(242,139,130,0.38); }
      .zs-thought-head { position: sticky; top: -20px; z-index: 16; display: flex; align-items: center; gap: 8px; padding: 7px 14px; cursor: pointer; user-select: none; font-size: 12.5px; line-height: 1.3; font-weight: 500; color: var(--ais-text, #e3e3e3); background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-thoughts, 100%), transparent); border-radius: 12px; }
      #__zero_root.zs-th-translucent .zs-thought-head { background: transparent; }
      .zs-th-tok-badge { margin-left: auto; font-size: 10.5px; font-weight: 500; padding: 1px 7px; border-radius: 999px; background: var(--ais-hover, rgba(128,128,128,0.12)); color: var(--ais-muted, #9aa0a6); white-space: nowrap; }
      .zs-th-tok-badge.is-excluded { opacity: 0.68; }
      .zs-th-eye-btn { border: 1px solid transparent; background: transparent; color: var(--ais-muted, #9aa0a6); border-radius: 6px; padding: 2px 5px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; line-height: 1; }
      .zs-th-eye-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.12)); color: var(--ais-text, #e3e3e3); }
      .zs-th-eye-btn.is-excluded { color: #f28b82; border-color: rgba(242,139,130,0.45); background: rgba(242,139,130,0.12); }
      .zs-thought-card.expanded .zs-thought-head { border-radius: 12px 12px 0 0; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-thought-head:hover { background: color-mix(in srgb, var(--ais-surface, #1e1f20) 92%, var(--ais-text, #e3e3e3) 8%); }
      #__zero_root.zs-th-translucent .zs-thought-head:hover { background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-thought-spark { color: var(--ais-accent, #8ab4f8); display: inline-flex; flex-shrink: 0; }
      .zs-thought-spark.spinning { animation: zsSpin 2.6s linear infinite; }
      @keyframes zsSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      .zs-thought-body { display: none; --ais-md-fs: var(--ais-thought-fs, 12.5px); width: 100%; min-width: 0; max-width: 100%; padding: 8px 14px 12px 14px; font-size: var(--ais-md-fs); line-height: calc(var(--ais-md-fs) * 1.48); color: var(--ais-text, #e3e3e3); }
      .zs-thought-body p { margin: 0 0 calc(var(--ais-md-fs) * 0.65); }
      .zs-thought-card.expanded .zs-thought-body { display: block; }
      .zs-thinking-shimmer { display: inline-block; font-size: 13.5px; color: var(--ais-accent, #8ab4f8); animation: zsPulse 1.4s ease-in-out infinite; }
      @keyframes zsPulse { 0%,100% { opacity: 0.45; } 50% { opacity: 1; } }
      .zs-block-notice { display: flex; align-items: flex-start; gap: 10px; margin: 10px 0 2px; padding: 10px 12px; border-radius: 12px; background: rgba(242, 139, 130, 0.09); border: 1px solid rgba(242, 139, 130, 0.36); color: var(--ais-text, #e3e3e3); font-size: 12.5px; line-height: 1.45; user-select: text; }
      #__zero_root.is-light .zs-block-notice { background: rgba(179, 38, 30, 0.06); border-color: rgba(179, 38, 30, 0.32); }
      .zs-block-notice-icon { flex-shrink: 0; font-size: 15px; line-height: 1.3; }
      .zs-block-notice-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
      .zs-block-notice-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .zs-block-notice-title { font-weight: 600; color: #f2b8b5; word-break: break-word; }
      #__zero_root.is-light .zs-block-notice-title { color: #b3261e; }
      .zs-block-notice-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; padding: 1px 6px; border-radius: 999px; background: rgba(242, 139, 130, 0.16); color: #f2b8b5; border: 1px solid rgba(242, 139, 130, 0.32); }
      #__zero_root.is-light .zs-block-notice-code { background: rgba(179, 38, 30, 0.10); color: #b3261e; border-color: rgba(179, 38, 30, 0.25); }
      .zs-block-notice-ratings { display: flex; flex-wrap: wrap; gap: 4px; }
      .zs-safety-chip { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: var(--ais-hover, rgba(255,255,255,0.07)); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); color: var(--ais-muted, #9aa0a6); white-space: nowrap; }
      .zs-safety-chip.is-med { color: #fdd663; border-color: rgba(253, 214, 99, 0.42); background: rgba(253, 214, 99, 0.10); }
      .zs-safety-chip.is-high { color: #f28b82; border-color: rgba(242, 139, 130, 0.45); background: rgba(242, 139, 130, 0.14); font-weight: 600; }
      .zs-block-notice-sub { font-size: 12px; color: var(--ais-text, #e3e3e3); opacity: 0.88; word-break: break-word; }
      .zs-block-notice-close { flex-shrink: 0; border: none; background: transparent; color: var(--ais-muted, #9aa0a6); font-size: 16px; line-height: 1; cursor: pointer; padding: 2px 5px; border-radius: 6px; }
      .zs-block-notice-close:hover { background: rgba(242, 139, 130, 0.16); color: var(--ais-text, #e3e3e3); }
      .zs-turn-editor { width: 100%; min-height: 52px; border: none; outline: none; resize: none; background: transparent; color: var(--ais-text, #e3e3e3); font: inherit; font-size: var(--ais-user-fs, 14px) !important; line-height: calc(var(--ais-user-fs, 14px) * 1.5) !important; padding: 4px 0; overflow-y: auto; }
      #__zero_root .zs-turn.role-model .zs-turn-editor { font-size: var(--ais-model-fs, 14px) !important; line-height: calc(var(--ais-model-fs, 14px) * 1.5) !important; }
      .zs-edit-hint-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px; flex-wrap: wrap; }
      .zs-edit-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .zs-turn-modal-ta-wrap { flex: 1 1 auto; min-height: 160px; display: flex; flex-direction: row; align-items: stretch; position: relative; min-width: 0; overflow: hidden; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); border-radius: 12px; }
      .zs-turn-modal-ta-wrap:focus-within { border-color: var(--ais-accent, #8ab4f8); }
      .zs-ed-gutter { position: relative; width: 54px; min-width: 54px; flex-shrink: 0; overflow: hidden; background: color-mix(in srgb, var(--ais-surface, #1e1f20) 42%, var(--ais-bg, #131314)); border-right: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; line-height: 21px; font-variant-numeric: tabular-nums; color: var(--ais-muted, #9aa0a6); user-select: none; pointer-events: none; box-sizing: border-box; }
      .zs-ed-gutter-inner { position: absolute; top: 0; left: 0; right: 0; padding: 12px 0 28px 0; will-change: transform; }
      .zs-ed-gnum { padding: 0 8px 0 6px; text-align: right; line-height: 21px; font-variant-numeric: tabular-nums; box-sizing: border-box; opacity: 0.78; white-space: nowrap; }
      .zs-ed-gnum.active { color: var(--ais-accent, #8ab4f8); background: rgba(138,180,248,0.10); font-weight: 600; opacity: 1; }
      .zs-turn-modal-ed-pane { flex: 1 1 auto; min-width: 0; height: 100%; display: flex; flex-direction: column; position: relative; }
      #__zero_root .zs-turn-modal-ta-wrap .zs-prompt-modal-ta { flex: 1 1 auto; min-height: 100% !important; height: 100% !important; overflow-y: auto !important; border: none !important; border-radius: 0 !important; padding: 12px 14px !important; line-height: 21px !important; }
      #__zero_root .zs-turn-modal-ta-wrap .zs-vc-host { flex: 1 1 auto; min-height: 100% !important; height: 100% !important; background: transparent; border: none !important; border-radius: 0 !important; padding: 12px 14px !important; font-size: 13.5px !important; line-height: 21px !important; --ais-vc-lh: 21px; }
      .zs-edit-hint { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 11px; color: var(--ais-muted, #9aa0a6); }
      .zs-minimap { position: absolute; top: 6px; bottom: calc(var(--ais-composer-h, 112px) + 4px); right: 8px; width: 22px; z-index: 25; display: flex; justify-content: center; border-radius: 10px; user-select: none; touch-action: none; cursor: pointer; transition: background-color 0.14s; }
      .zs-minimap:hover, .zs-minimap.dragging { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-minimap canvas { width: 14px; height: 100%; display: block; pointer-events: none; border-radius: 6px; }
      .zs-mm-visor { position: absolute; top: 0; left: 2px; right: 2px; height: 28px; border-radius: 6px; border: 1.5px solid var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); pointer-events: none; will-change: transform, height; }
      .zs-mm-tip { position: fixed; z-index: 2147483647; pointer-events: none; max-width: 320px; padding: 7px 10px; border-radius: 10px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); box-shadow: 0 8px 24px rgba(0,0,0,0.45); color: var(--ais-text, #e3e3e3); font-size: var(--ais-preview-fs, 12px); line-height: 1.38; display: none; }
      .zs-mm-tip.visible { display: block; }
      .zs-mm-tip-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-weight: 600; font-size: calc(var(--ais-preview-fs, 12px) * 0.92); margin-bottom: 3px; color: var(--ais-accent, #8ab4f8); }
      .zs-mm-tip-body { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow-wrap: anywhere; word-break: break-word; }
      .zs-mm-tip-files { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 2px 0 4px; font-size: 11px; }
      .zs-mm-tip-fbadge { display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border-radius: 999px; background: rgba(251,188,4,0.14); border: 1px solid rgba(251,188,4,0.42); color: #fbbc04; font-weight: 600; flex-shrink: 0; }
      .zs-mm-tip-fnames { color: var(--ais-muted, #9aa0a6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 200px; }
      .zs-mm-lens { display: flex; align-items: stretch; gap: 2px; height: 14px; margin: 4px 0 6px; padding: 2px 3px; border-radius: 6px; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-mm-lens-bar { flex: 1 1 0; min-width: 3px; border-radius: 2px; opacity: 0.48; align-self: center; height: 55%; }
      .zs-mm-lens-bar.is-model { background: var(--ais-accent, #8ab4f8); }
      .zs-mm-lens-bar.is-user { background: var(--ais-text, #e3e3e3); }
      .zs-mm-lens-bar.is-hidden { opacity: 0.16; }
      .zs-mm-lens-bar.is-shield { box-shadow: inset 0 -2px 0 #81c995; }
      .zs-mm-lens-bar.is-files { box-shadow: inset 0 2px 0 #fbbc04; }
      .zs-mm-lens-bar.is-shield.is-files { box-shadow: inset 0 -2px 0 #81c995, inset 0 2px 0 #fbbc04; }
      .zs-mm-lens-bar.is-cur { opacity: 1; height: 100%; box-shadow: 0 0 0 1px var(--ais-accent, #8ab4f8); }
      .zs-side-preview { position: fixed; z-index: 2147483500; pointer-events: none; width: min(380px, 42vw); max-width: calc(100vw - 24px); max-height: calc(100vh - 68px); overflow: hidden; padding: 10px 12px; border-radius: 12px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); box-shadow: 0 12px 32px rgba(0,0,0,0.52); color: var(--ais-text, #e3e3e3); font-size: var(--ais-preview-fs, 12px); line-height: 1.45; display: none; flex-direction: column; gap: 7px; }
      .zs-side-preview.is-chat-full { width: min(440px, 46vw); }
      .zs-side-preview.visible { display: flex; }
      .zs-side-preview-title { font-weight: 600; font-size: calc(var(--ais-preview-fs, 12px) * 1.08); color: var(--ais-text, #e3e3e3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex-shrink: 0; }
      .zs-side-preview-label { font-size: calc(var(--ais-preview-fs, 12px) * 0.92); font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; color: var(--ais-accent, #8ab4f8); flex-shrink: 0; }
      .zs-side-preview-list { display: flex; flex-direction: column; gap: 7px; overflow: hidden; flex: 1 1 auto; min-height: 0; }
      .zs-sp-msg { display: flex; flex-direction: column; gap: 2px; border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); padding-top: 6px; }
      .zs-sp-msg:first-child { border-top: none; padding-top: 0; }
      .zs-sp-msg-role { font-size: calc(var(--ais-preview-fs, 12px) * 0.92); font-weight: 600; color: var(--ais-muted, #9aa0a6); }
      .zs-sp-msg-role.is-model { color: var(--ais-accent, #8ab4f8); }
      .zs-sp-msg-role.is-user { color: var(--ais-text, #e3e3e3); }
      .zs-sp-msg-body { font-size: var(--ais-preview-fs, 12px); line-height: calc(var(--ais-preview-fs, 12px) * 1.4); color: var(--ais-muted, #9aa0a6); white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
      .zs-sp-msg-body mark, .zs-side-preview-body mark { background: rgba(250, 189, 47, 0.34); color: var(--ais-text, #e3e3e3); border-radius: 3px; padding: 0 2px; }
      .zs-side-preview-body { font-size: var(--ais-preview-fs, 12px); line-height: calc(var(--ais-preview-fs, 12px) * 1.45); color: var(--ais-text, #e3e3e3); white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 18; -webkit-box-orient: vertical; }
      .zs-side-preview-match { border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); padding-top: 6px; display: flex; flex-direction: column; gap: 3px; }
      .zs-composer-wrap { position: absolute; left: 0; right: 0; bottom: 0; z-index: 20; width: 100%; min-width: 0; padding: 6px 38px 14px 20px; display: flex; justify-content: center; background: transparent; pointer-events: none; }
      .zs-jump-bottom-btn { position: absolute; left: 50%; bottom: calc(var(--ais-composer-h, 112px) + 8px); z-index: 30; width: 34px; height: 34px; border-radius: 999px; border: 1px solid var(--ais-border, #3c4043); background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); box-shadow: 0 6px 18px rgba(0,0,0,0.42); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0; pointer-events: none; transform: translateX(-50%) translateY(8px); transition: opacity 0.16s, transform 0.16s, background-color 0.14s, border-color 0.14s; }
      .zs-jump-bottom-btn.visible { opacity: 0.94; pointer-events: auto; transform: translateX(-50%) translateY(0); }
      .zs-jump-bottom-btn:hover { opacity: 1; background: var(--ais-hover, rgba(255,255,255,0.12)); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-composer-box { position: relative; width: 100%; min-width: 0; max-width: min(var(--ais-chat-max-w, 1000px), 100%); border-radius: 22px; background: color-mix(in srgb, var(--ais-surface, #1e1f20) var(--ais-op-composer, 100%), transparent); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); pointer-events: auto; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); padding: 10px 14px 8px; display: flex; flex-direction: column; gap: 6px; transition: border-color 0.14s; }
      .zs-composer-box:focus-within { border-color: var(--ais-accent, #8ab4f8); }
      #__zero_root .zs-composer-ta { width: 100%; min-height: calc(var(--ais-composer-fs, 14px) * 1.5 + 2px); height: calc(var(--ais-composer-fs, 14px) * 1.5 + 2px); max-height: 210px; padding: 0; resize: none; border: none; outline: none; overflow-y: hidden; background: transparent; color: var(--ais-text, #e3e3e3); font: inherit; font-size: var(--ais-composer-fs, 14px) !important; line-height: 1.5 !important; scrollbar-width: auto !important; scrollbar-color: auto !important; }
      #__zero_root .zs-turn-editor, #__zero_root .zs-vc-scroll, #__zero_root .zs-prompt-modal-ta { scrollbar-width: auto !important; scrollbar-color: auto !important; }
      #__zero_root .zs-composer-ta::-webkit-scrollbar, #__zero_root .zs-turn-editor::-webkit-scrollbar, #__zero_root .zs-vc-scroll::-webkit-scrollbar, #__zero_root .zs-prompt-modal-ta::-webkit-scrollbar { width: var(--ais-scroll-ed-w, 7px); }
      #__zero_root .zs-composer-ta::-webkit-scrollbar-track, #__zero_root .zs-turn-editor::-webkit-scrollbar-track, #__zero_root .zs-vc-scroll::-webkit-scrollbar-track, #__zero_root .zs-prompt-modal-ta::-webkit-scrollbar-track { background: rgba(128,128,128,0.10); border-radius: 999px; }
      #__zero_root .zs-composer-ta::-webkit-scrollbar-thumb, #__zero_root .zs-turn-editor::-webkit-scrollbar-thumb, #__zero_root .zs-vc-scroll::-webkit-scrollbar-thumb, #__zero_root .zs-prompt-modal-ta::-webkit-scrollbar-thumb { background: rgba(155,160,170,0.55); border-radius: 999px; }
      #__zero_root .zs-composer-ta::-webkit-scrollbar-thumb:hover, #__zero_root .zs-turn-editor::-webkit-scrollbar-thumb:hover, #__zero_root .zs-vc-scroll::-webkit-scrollbar-thumb:hover, #__zero_root .zs-prompt-modal-ta::-webkit-scrollbar-thumb:hover { background: rgba(155,160,170,0.78); }
      #__zero_root .zs-composer-ta::-webkit-scrollbar-button, #__zero_root .zs-turn-editor::-webkit-scrollbar-button, #__zero_root .zs-vc-scroll::-webkit-scrollbar-button, #__zero_root .zs-prompt-modal-ta::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
      .zs-composer-ta::placeholder { color: var(--ais-muted, #9aa0a6); }
      .zs-fast-huge-ta { font-kerning: none !important; font-variant-ligatures: none !important; text-rendering: optimizeSpeed !important; overflow-wrap: anywhere !important; word-break: normal !important; }
      .zs-vc-hidden-ta { position: absolute !important; width: 1px !important; height: 1px !important; min-height: 1px !important; max-height: 1px !important; opacity: 0 !important; pointer-events: none !important; overflow: hidden !important; }
      #__zero_root .zs-vc-host { display: none; position: relative; width: 100%; font: inherit; font-size: var(--ais-composer-fs, 14px) !important; line-height: 1.5 !important; color: var(--ais-text, #e3e3e3); cursor: text; }
      #__zero_root .zs-vc-host.is-turn-ed { font-size: var(--ais-user-fs, 14px) !important; }
      #__zero_root .zs-turn.role-model .zs-vc-host.is-turn-ed { font-size: var(--ais-model-fs, 14px) !important; }
      #__zero_root .zs-vc-host.active { display: block; }
      .zs-vc-scroll { width: 100%; height: 100%; overflow-y: auto; overflow-x: hidden; position: relative; outline: none; }
      .zs-vc-spacer { width: 1px; opacity: 0; pointer-events: none; }
      .zs-vc-layer { position: sticky; top: 0; left: 0; width: 100%; height: 0; overflow: visible; }
      .zs-vc-lines { will-change: transform; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-all; font: inherit; line-height: var(--ais-vc-lh, calc(var(--ais-composer-fs, 14px) * 1.5)); }
      .zs-vc-line { min-height: var(--ais-vc-lh, calc(var(--ais-composer-fs, 14px) * 1.5)); }
      .zs-vc-sel { background: var(--ais-accent-dim, rgba(138,180,248,0.28)); color: inherit; border-radius: 2px; }
      .zs-vc-caret { display: inline-block; width: 1.5px; height: 1.12em; vertical-align: text-bottom; background: var(--ais-accent, #8ab4f8); margin-right: -1.5px; animation: zsCaretBlink 1.05s steps(1) infinite; }
      @keyframes zsCaretBlink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
      .zs-vc-kbd { position: fixed; left: -9999px; top: 0; width: 1px; height: 1px; opacity: 0; pointer-events: none; border: 0; padding: 0; }
      .zs-turn-editor-wrap { position: relative; width: 100%; min-width: 0; }
      .zs-composer-bar { display: flex; align-items: center; gap: 8px; }
      .zs-err-line { font-size: 12px; color: #f28b82; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-studio-pop { position: fixed; top: 52px; right: 14px; width: min(410px, calc(100vw - 24px)); max-height: calc(100vh - 58px); overflow: hidden; z-index: 2147483647; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; box-shadow: 0 16px 40px rgba(0,0,0,0.52); padding: 12px; display: none; flex-direction: column; gap: 9px; transition: border-color 0.14s, box-shadow 0.14s; }
      .zs-studio-pop.open { display: flex; }
      .zs-studio-pop.is-bg-drag-over { border-color: var(--ais-accent, #8ab4f8); box-shadow: 0 0 0 2px var(--ais-accent-dim, rgba(138,180,248,0.28)), 0 16px 40px rgba(0,0,0,0.56); }
      .zs-studio-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; margin-right: -8px; padding-right: 10px; scrollbar-width: auto; }
      .zs-studio-body::-webkit-scrollbar, .zs-bg-grid::-webkit-scrollbar, #__zero_root .zs-prompt-ta::-webkit-scrollbar, .zs-dbm-list::-webkit-scrollbar, .zs-ctx-list::-webkit-scrollbar, .zs-opdf-picker-list::-webkit-scrollbar, .zs-opdf-list::-webkit-scrollbar, .zs-opdf-canvas-wrap::-webkit-scrollbar { width: var(--ais-scroll-w, 6px); height: var(--ais-scroll-w, 6px); }
      .zs-studio-body::-webkit-scrollbar-track, .zs-bg-grid::-webkit-scrollbar-track, #__zero_root .zs-prompt-ta::-webkit-scrollbar-track, .zs-dbm-list::-webkit-scrollbar-track, .zs-ctx-list::-webkit-scrollbar-track, .zs-opdf-picker-list::-webkit-scrollbar-track, .zs-opdf-list::-webkit-scrollbar-track, .zs-opdf-canvas-wrap::-webkit-scrollbar-track { background: rgba(128,128,128,0.08); border-radius: 999px; }
      .zs-studio-body::-webkit-scrollbar-thumb, .zs-bg-grid::-webkit-scrollbar-thumb, #__zero_root .zs-prompt-ta::-webkit-scrollbar-thumb, .zs-dbm-list::-webkit-scrollbar-thumb, .zs-ctx-list::-webkit-scrollbar-thumb, .zs-opdf-picker-list::-webkit-scrollbar-thumb, .zs-opdf-list::-webkit-scrollbar-thumb, .zs-opdf-canvas-wrap::-webkit-scrollbar-thumb { background: rgba(155,160,170,0.40); border-radius: 999px; }
      .zs-studio-body::-webkit-scrollbar-thumb:hover, .zs-bg-grid::-webkit-scrollbar-thumb:hover, #__zero_root .zs-prompt-ta::-webkit-scrollbar-thumb:hover, .zs-dbm-list::-webkit-scrollbar-thumb:hover, .zs-ctx-list::-webkit-scrollbar-thumb:hover, .zs-opdf-picker-list::-webkit-scrollbar-thumb:hover, .zs-opdf-list::-webkit-scrollbar-thumb:hover, .zs-opdf-canvas-wrap::-webkit-scrollbar-thumb:hover { background: rgba(155,160,170,0.68); }
      .zs-studio-body::-webkit-scrollbar-button, .zs-bg-grid::-webkit-scrollbar-button, #__zero_root .zs-prompt-ta::-webkit-scrollbar-button, .zs-dbm-list::-webkit-scrollbar-button, .zs-ctx-list::-webkit-scrollbar-button, .zs-opdf-picker-list::-webkit-scrollbar-button, .zs-opdf-list::-webkit-scrollbar-button, .zs-opdf-canvas-wrap::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
      .zs-studio-tabs { flex-shrink: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 3px; border-radius: 10px; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-studio-tab { border: none; border-radius: 7px; padding: 5px 8px; background: transparent; color: var(--ais-muted, #9aa0a6); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; transition: background-color 0.12s, color 0.12s; }
      .zs-studio-tab:hover { color: var(--ais-text, #e3e3e3); background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-studio-tab.active { background: var(--ais-accent-dim, rgba(138,180,248,0.18)); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-bg-toolbar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .zs-bg-dropzone { flex-shrink: 0; border: 1.5px dashed var(--ais-border-soft, rgba(255,255,255,0.18)); border-radius: 12px; padding: 10px; text-align: center; background: var(--ais-bg, #131314); color: var(--ais-muted, #9aa0a6); font-size: 11.5px; line-height: 1.35; transition: border-color 0.14s, background-color 0.14s, color 0.14s; cursor: pointer; }
      .zs-studio-pop.is-bg-drag-over .zs-bg-dropzone, .zs-bg-dropzone:hover { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.12)); color: var(--ais-text, #e3e3e3); }
      .zs-bg-grid { flex: 1 1 auto; min-height: 110px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-content: start; gap: 7px; overflow-y: auto; margin-right: -8px; padding-right: 10px; scrollbar-width: auto; }
      .zs-bg-card { position: relative; height: 74px; border-radius: 10px; border: 1.5px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-bg, #131314); overflow: hidden; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; color: var(--ais-muted, #9aa0a6); font: inherit; font-size: 11.5px; }
      .zs-bg-card:hover { border-color: var(--ais-muted, #9aa0a6); color: var(--ais-text, #e3e3e3); }
      .zs-bg-card.active { border-color: var(--ais-accent, #8ab4f8); box-shadow: 0 0 0 1px var(--ais-accent, #8ab4f8); color: var(--ais-text, #e3e3e3); }
      .zs-bg-thumb { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
      .zs-bg-card-del { position: absolute; top: 3px; right: 3px; width: 18px; height: 18px; border-radius: 999px; border: none; background: rgba(0,0,0,0.68); color: #f28b82; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0; transition: opacity 0.12s, background-color 0.12s; padding: 0; }
      .zs-bg-card:hover .zs-bg-card-del { opacity: 1; }
      .zs-bg-card-del:hover { background: rgba(242,139,130,0.28); }
      .zs-bg-card-star { position: absolute; top: 3px; left: 3px; width: 19px; height: 19px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.18); background: rgba(0,0,0,0.66); color: #9aa0a6; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0; transition: opacity 0.12s, background-color 0.12s, color 0.12s; padding: 0; z-index: 2; }
      .zs-bg-card:hover .zs-bg-card-star, .zs-bg-card-star.is-starred { opacity: 1; }
      .zs-bg-card-star:hover { color: #fdd663; border-color: rgba(253,214,99,0.55); background: rgba(0,0,0,0.84); }
      .zs-bg-card-star.is-starred { color: #fdd663; border-color: rgba(253,214,99,0.65); background: rgba(24,20,12,0.86); }
      .zs-bg-card-lbl { position: absolute; left: 0; right: 0; bottom: 0; padding: 2px 5px; background: linear-gradient(transparent, rgba(0,0,0,0.72)); color: #fff; font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; pointer-events: none; }
      .zs-bg-card-builtin { position: absolute; top: 3px; right: 3px; padding: 1px 5px; border-radius: 999px; background: rgba(18,19,22,0.82); border: 1px solid rgba(255,255,255,0.22); color: #e8eaed; font-size: 9px; font-weight: 600; pointer-events: none; line-height: 1.35; }
      .zs-bg-op-box { flex-shrink: 0; display: flex; flex-direction: column; gap: 5px; padding: 7px 10px; border-radius: 10px; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-bg-op-head, .zs-sec-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11px; font-weight: 600; color: var(--ais-muted, #9aa0a6); margin-bottom: 1px; }
      .zs-bg-op-head.is-toggle { cursor: pointer; user-select: none; margin-bottom: 0; }
      .zs-bg-op-head.is-toggle:hover .zs-bg-op-title { color: var(--ais-text, #e3e3e3); }
      .zs-bg-op-title { display: inline-flex; align-items: center; gap: 5px; }
      .zs-bg-op-list { display: flex; flex-direction: column; gap: 5px; padding-top: 4px; border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-bg-op-box.collapsed .zs-bg-op-list { display: none; }
      .zs-bg-op-acts { display: inline-flex; align-items: center; gap: 5px; }
      .zs-slider-row.is-compact { grid-template-columns: 76px 1fr 38px; gap: 7px; font-size: 11.5px; }
      .zs-theme-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
      .zs-theme-card { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 7px 9px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); cursor: pointer; font: inherit; font-size: 12px; font-weight: 500; text-align: left; min-width: 0; }
      .zs-theme-card-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; min-width: 0; }
      .zs-theme-card.active { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.15)); }
      .zs-swatch { width: 14px; height: 14px; border-radius: 50%; border: 1px solid rgba(128,128,128,0.45); flex-shrink: 0; }
      .zs-te-actions { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
      .zs-te-drawer { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 12px; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); }
      .zs-te-top { display: flex; align-items: center; gap: 6px; }
      .zs-te-name { flex: 1 1 auto; min-width: 0; background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); border-radius: 8px; padding: 5px 8px; font: inherit; font-size: 12px; outline: none; }
      .zs-te-name:focus { border-color: var(--ais-accent, #8ab4f8); }
      .zs-te-name:disabled { opacity: 0.72; cursor: default; }
      .zs-te-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
      .zs-te-swatch { display: flex; align-items: center; gap: 6px; padding: 4px 7px; border-radius: 8px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: var(--ais-surface, #1e1f20); font-size: 11px; color: var(--ais-text, #e3e3e3); }
      .zs-te-color-in { width: 22px; height: 22px; padding: 0; border: 1px solid rgba(128,128,128,0.45); border-radius: 6px; background: transparent; cursor: pointer; flex-shrink: 0; }
      .zs-te-color-in::-webkit-color-swatch-wrapper { padding: 0; }
      .zs-te-color-in::-webkit-color-swatch { border: none; border-radius: 5px; }
      .zs-te-meta { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; line-height: 1.18; }
      .zs-te-lbl { font-size: 10.5px; color: var(--ais-muted, #9aa0a6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-te-hex { font-family: ui-monospace, monospace; font-size: 10.5px; opacity: 0.9; }
      .zs-te-hex-in { width: 100%; min-width: 0; border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--ais-text, #e3e3e3); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.25; padding: 1px 3px; margin-left: -3px; outline: none; opacity: 0.92; text-transform: lowercase; }
      .zs-te-hex-in:hover { background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-te-hex-in:focus { opacity: 1; background: var(--ais-bg, #131314); border-color: var(--ais-accent, #8ab4f8); }
      .zs-te-hex-in.invalid { border-color: #f28b82; color: #f28b82; }
      .zs-width-presets { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; }
      .zs-width-chip { border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-bg, #131314); color: var(--ais-muted, #9aa0a6); border-radius: 8px; padding: 3px 8px; font: inherit; font-size: 11px; cursor: pointer; }
      .zs-width-chip:hover { color: var(--ais-text, #e3e3e3); }
      .zs-width-chip.active { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-slider-row { display: grid; grid-template-columns: 104px 1fr 48px; align-items: center; gap: 8px; font-size: 12px; }
      .zs-slider-row input[type="range"] { width: 100%; accent-color: var(--ais-accent, #8ab4f8); }
      .zs-seg { display: inline-flex; border: 1px solid var(--ais-border, #3c4043); border-radius: 8px; overflow: hidden; }
      .zs-seg button { border: none; background: transparent; color: var(--ais-muted, #9aa0a6); padding: 4px 10px; font: inherit; font-size: 11.5px; cursor: pointer; }
      .zs-seg button.active { background: var(--ais-accent-dim, rgba(138,180,248,0.18)); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-confirm-backdrop { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,0.56); backdrop-filter: blur(2px); display: flex; align-items: center; justify-content: center; padding: 16px; }
      .zs-confirm-box { width: min(390px, 100%); background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; padding: 16px 18px; box-shadow: 0 20px 48px rgba(0,0,0,0.58); display: flex; flex-direction: column; gap: 10px; }
      .zs-confirm-title { font-size: 15px; font-weight: 600; color: var(--ais-text, #e3e3e3); }
      .zs-confirm-msg { font-size: 13px; line-height: 1.45; color: var(--ais-muted, #9aa0a6); white-space: pre-wrap; }
      .zs-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
      .zs-settings-divider { height: 1px; background: var(--ais-border-soft, rgba(255,255,255,0.1)); margin: 2px 0; }
      .zs-tool-list { display: flex; flex-direction: column; gap: 6px; }
      .zs-tool-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: color-mix(in srgb, var(--ais-bg, #131314) 55%, transparent); cursor: pointer; user-select: none; transition: border-color 0.14s, background-color 0.14s, opacity 0.14s; }
      .zs-tool-row:not(.is-disabled):hover { border-color: var(--ais-border, rgba(255,255,255,0.22)); background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-tool-row.is-on:not(.is-disabled) { border-color: var(--ais-accent-border, rgba(138,180,248,0.4)); background: var(--ais-accent-dim, rgba(138,180,248,0.12)); }
      .zs-tool-row.is-disabled { opacity: 0.48; cursor: not-allowed; }
      .zs-tool-left { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto; }
      .zs-tool-ic { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; color: var(--ais-muted, #9aa0a6); flex-shrink: 0; }
      .zs-tool-row.is-on:not(.is-disabled) .zs-tool-ic { color: var(--ais-accent, #8ab4f8); }
      .zs-tool-meta { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
      .zs-tool-name { font-size: 12.5px; font-weight: 500; color: var(--ais-text, #e3e3e3); line-height: 1.25; }
      .zs-tool-sub { font-size: 10.5px; color: var(--ais-muted, #9aa0a6); line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-tool-gear { width: 24px; height: 24px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--ais-muted, #9aa0a6); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; padding: 0; transition: background-color 0.14s, color 0.14s, border-color 0.14s; }
      .zs-tool-gear:hover { background: var(--ais-hover, rgba(255,255,255,0.1)); color: var(--ais-text, #e3e3e3); border-color: var(--ais-border-soft, rgba(255,255,255,0.16)); }
      .zs-dsplit-list { display: flex; flex-direction: column; gap: 8px; margin: 2px 0; }
      .zs-dsplit-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131314); }
      .zs-dsplit-chk { display: flex; align-items: flex-start; gap: 8px; cursor: pointer; min-width: 0; flex: 1 1 auto; }
      .zs-dsplit-chk input { margin-top: 2px; width: 15px; height: 15px; accent-color: var(--ais-accent, #8ab4f8); flex-shrink: 0; cursor: pointer; }
      .zs-dsplit-inp { width: 96px; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--ais-border, #3c4043); background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12.5px; text-align: right; outline: none; flex-shrink: 0; }
      .zs-dsplit-inp:focus { border-color: var(--ais-accent, #8ab4f8); }
      .zs-dsplit-inp:disabled { opacity: 0.42; }
      .zs-dsplit-eff { padding: 7px 10px; border-radius: 8px; background: var(--ais-accent-dim, rgba(138,180,248,0.12)); border: 1px solid var(--ais-accent-border, rgba(138,180,248,0.32)); color: var(--ais-text, #e3e3e3); font-size: 11.5px; }
      .zs-switch { position: relative; display: inline-flex; align-items: center; width: 34px; height: 19px; flex-shrink: 0; }
      .zs-switch input { position: absolute; opacity: 0; width: 0; height: 0; pointer-events: none; }
      .zs-switch-track { width: 100%; height: 100%; border-radius: 999px; background: var(--ais-border, rgba(255,255,255,0.22)); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); transition: background-color 0.16s, border-color 0.16s; position: relative; }
      .zs-switch-track::after { content: ''; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--ais-text, #e3e3e3); transition: transform 0.16s, background-color 0.16s; box-shadow: 0 1px 2px rgba(0,0,0,0.35); }
      .zs-switch input:checked + .zs-switch-track { background: var(--ais-accent, #8ab4f8); border-color: var(--ais-accent, #8ab4f8); }
      .zs-switch input:checked + .zs-switch-track::after { transform: translateX(15px); background: var(--ais-ink, #111318); }
      #__zero_root .zs-md a.zs-cite-badge { display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; margin: -1px 1px 0 3px; min-width: 17px; height: 17px; padding: 0 5px; border-radius: 999px; font-size: 10.5px; font-weight: 600; line-height: 1; text-decoration: none !important; color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); border: 1px solid var(--ais-accent-border, rgba(138,180,248,0.34)); transition: background-color 0.12s, color 0.12s, border-color 0.12s; }
      #__zero_root .zs-md a.zs-cite-badge:hover { background: var(--ais-accent, #8ab4f8); color: var(--ais-ink, #111318); border-color: var(--ais-accent, #8ab4f8); }
      .zs-gnd-wrap { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); display: flex; flex-direction: column; gap: 6px; }
      .zs-gnd-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .zs-gnd-label { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; color: var(--ais-muted, #9aa0a6); white-space: nowrap; flex-shrink: 0; margin-right: 2px; }
      .zs-gnd-info { display: inline-flex; align-items: center; color: var(--ais-muted, #9aa0a6); opacity: 0.72; cursor: help; }
      .zs-gnd-info:hover { opacity: 1; color: var(--ais-text, #e3e3e3); }
      .zs-gnd-chip { display: inline-flex; align-items: center; gap: 5px; max-width: 240px; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 500; line-height: 1.35; text-decoration: none !important; color: var(--ais-text, #e3e3e3); background: color-mix(in srgb, var(--ais-surface, #1e1f20) 76%, transparent); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); backdrop-filter: blur(4px); transition: border-color 0.14s, background-color 0.14s, color 0.14s; }
      a.zs-gnd-chip:hover { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-text, #e3e3e3); }
      .zs-gnd-chip-idx { display: inline-flex; align-items: center; justify-content: center; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 999px; font-size: 10px; font-weight: 700; color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.18)); flex-shrink: 0; }
      .zs-gnd-chip-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-gnd-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--ais-muted, #9aa0a6); }
      .zs-gnd-chip.is-url-ok { border-color: rgba(129,201,149,0.4); }
      .zs-gnd-chip.is-url-ok .zs-gnd-dot { background: #81c995; }
      .zs-gnd-chip.is-url-err { border-color: rgba(242,139,130,0.48); color: #f28b82; }
      .zs-gnd-chip.is-url-err .zs-gnd-dot { background: #f28b82; }
      .zs-gnd-chip.is-url-pending { border-color: rgba(253,214,99,0.42); }
      .zs-gnd-chip.is-url-pending .zs-gnd-dot { background: #fdd663; }
      .zs-gnd-chip.is-search-pill { border-color: var(--ais-border, rgba(255,255,255,0.18)); }

      .zs-brand-btn { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; margin-left: -4px; border-radius: 9px; border: 1px solid transparent; background: transparent; color: inherit; font: inherit; cursor: pointer; transition: background-color 0.14s, border-color 0.14s; }
      .zs-brand-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); border-color: var(--ais-border-soft, rgba(255,255,255,0.12)); }

      .zs-composer-box.is-file-drag-over { border-color: var(--ais-accent, #8ab4f8); box-shadow: 0 0 0 2px var(--ais-accent-dim, rgba(138,180,248,0.28)); }
      .zs-att-tray { display: flex; flex-direction: row; flex-wrap: nowrap; align-items: stretch; gap: 8px; overflow-x: auto; overflow-y: hidden; padding: 2px 2px 4px; scrollbar-width: auto; contain: layout style; }
      .zs-att-tray::-webkit-scrollbar, .zs-media-strip::-webkit-scrollbar, .zs-file-strip::-webkit-scrollbar { height: var(--ais-scroll-w, 6px); }
      .zs-att-tray::-webkit-scrollbar-thumb, .zs-media-strip::-webkit-scrollbar-thumb, .zs-file-strip::-webkit-scrollbar-thumb { background: rgba(155,160,170,0.40); border-radius: 999px; }
      .zs-att-clear-all { position: sticky; left: 0; z-index: 4; flex: 0 0 auto; width: 32px; height: 32px; align-self: center; border-radius: 9px; border: 1px solid rgba(242,139,130,0.34); background: color-mix(in srgb, var(--ais-surface, #1e1f20) 94%, transparent); color: #f28b82; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; box-shadow: 6px 0 12px rgba(0,0,0,0.30); transition: background-color 0.14s, border-color 0.14s; }
      .zs-att-clear-all:hover { background: rgba(242,139,130,0.20); border-color: #f28b82; }
      .zs-att-img-card { position: relative; flex: 0 0 auto; width: 176px; height: 102px; border-radius: 12px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.16)); background: var(--ais-bg, #131314); overflow: hidden; display: flex; align-items: center; justify-content: center; cursor: pointer; }
      .zs-att-img-card img, .zs-att-img-card video.zs-att-vid-preview { width: 100%; height: 100%; object-fit: cover; display: block; background: #0b0c0e; }
      .zs-att-yt-play { position: absolute; inset: 0; margin: auto; width: 36px; height: 26px; border-radius: 7px; background: rgba(18,19,22,0.82); border: 1px solid rgba(255,255,255,0.22); color: #ffffff; display: inline-flex; align-items: center; justify-content: center; pointer-events: none; z-index: 2; box-shadow: 0 2px 10px rgba(0,0,0,0.45); }
      .zs-att-img-card.is-yt-card .zs-att-yt-play { background: rgba(217,48,37,0.9); border-color: rgba(255,255,255,0.28); }
      .zs-att-img-overlay { position: absolute; inset: auto 0 0 0; display: flex; align-items: center; justify-content: space-between; gap: 5px; padding: 5px 6px; background: linear-gradient(transparent, rgba(0,0,0,0.45)); color: #fff; font-size: 10px; pointer-events: none; z-index: 2; }
      .zs-att-img-card.is-txt-card .zs-att-img-overlay { padding: 3px 5px; height: 24px; background: none; }
      .zs-att-img-card.is-txt-card .zs-pdf-cover-pill, .zs-att-img-card.is-txt-card .zs-src-pill-corner { top: 4px; }
      .zs-att-img-card.is-txt-card .zs-att-img-topbtns { top: 3px; right: 4px; }
      .zs-att-img-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; min-width: 0; padding: 1px 7px; border-radius: 999px; background: rgba(18,19,22,0.88); border: 1px solid rgba(255,255,255,0.24); color: #f1f3f4; font-weight: 500; }
      .zs-att-img-card .zs-att-tok-badge { white-space: nowrap; flex-shrink: 0; padding: 1px 6px; border-radius: 999px; background: rgba(18,19,22,0.88); border: 1px solid rgba(255,255,255,0.22); color: #e8eaed; font-weight: 600; }
      .zs-att-img-card.is-txt-trimmed .zs-att-tok-badge { color: var(--ais-accent, #8ab4f8); border-color: rgba(138,180,248,0.48); background: rgba(16,24,38,0.92); }
      .zs-media-card-bar .zs-att-tok-badge { white-space: nowrap; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .zs-att-img-topbtns { position: absolute; top: 4px; right: 4px; display: inline-flex; gap: 3px; opacity: 0; transition: opacity 0.14s; z-index: 3; }
      .zs-att-img-card:hover .zs-att-img-topbtns { opacity: 1; }
      .zs-att-img-card:hover .zs-src-pill-corner, .zs-att-img-card.is-ctx-excluded .zs-src-pill-corner { opacity: 0; }
      .zs-att-mini-btn { width: 22px; height: 22px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.18); background: rgba(14,15,18,0.78); color: #e3e3e3; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; font-size: 12px; padding: 0; }
      .zs-att-mini-btn:hover { background: var(--ais-accent, #8ab4f8); color: var(--ais-ink, #111318); border-color: transparent; }
      .zs-att-mini-btn.danger:hover { background: #f28b82; color: #111318; }
      .zs-att-mini-btn.is-excluded, .zs-att-mini-btn.is-trimmed { background: rgba(68,20,20,0.88); color: #f2b8b5; border-color: rgba(242,139,130,0.58); }
      .zs-att-img-card.is-ctx-excluded { border-color: rgba(242,139,130,0.62); }
      .zs-att-img-card.is-txt-trimmed { border-color: rgba(138,180,248,0.52); }
      .zs-att-img-card.is-ctx-excluded img, .zs-att-img-card.is-ctx-excluded .zs-att-pdf-fallback, .zs-att-img-card.is-ctx-excluded .zs-att-txt-preview { opacity: 0.36; filter: saturate(0.4); }
      .zs-att-txt-preview { width: 100%; height: 100%; background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); padding: 26px 6px 25px 0; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; justify-content: center; position: relative; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 8.5px; line-height: 14px; }
      .zs-att-txt-preview::before { content: ''; position: absolute; left: 6px; right: 6px; top: 25px; height: 1px; background: var(--ais-border-soft, rgba(255,255,255,0.12)); pointer-events: none; z-index: 1; }
      .zs-att-txt-preview::after { content: ''; position: absolute; left: 6px; right: 6px; bottom: 24px; height: 1px; background: var(--ais-border-soft, rgba(255,255,255,0.12)); pointer-events: none; z-index: 1; }
      .zs-att-txt-pre { margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 8.5px; line-height: 14px; color: var(--ais-text, #e3e3e3); white-space: pre; overflow: hidden; user-select: none; padding-left: 7px; }
      .zs-txt-lines { display: flex; flex-direction: column; width: 100%; min-width: 0; overflow: hidden; user-select: none; }
      .zs-txt-line { display: flex; align-items: baseline; min-width: 0; }
      .zs-att-txt-preview .zs-txt-line { height: 14px; line-height: 14px; align-items: center; overflow: hidden; }
      .zs-txt-lnum { width: 28px; min-width: 28px; padding: 0 6px 0 4px; text-align: right; font-variant-numeric: tabular-nums; color: var(--ais-muted, #9aa0a6); opacity: 0.56; background: color-mix(in srgb, var(--ais-surface, #1e1f20) 38%, var(--ais-bg, #131314)); border-right: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); flex-shrink: 0; box-sizing: border-box; }
      .zs-att-txt-preview .zs-txt-lnum { width: 20px; min-width: 20px; height: 14px; line-height: 14px; padding: 0 4px 0 2px; font-size: 7.5px; }
      .zs-txt-ltxt { padding: 0 6px; min-width: 0; flex: 1 1 auto; white-space: pre-wrap; word-break: break-word; overflow-wrap: anywhere; }
      .zs-att-txt-preview .zs-txt-ltxt { padding: 0 5px; font-size: 8.5px; line-height: 14px; white-space: pre; word-break: normal; overflow-wrap: normal; overflow: hidden; text-overflow: ellipsis; }
      .zs-txt-line.is-zone-keep { box-shadow: inset 3px 0 0 rgba(129,201,149,0.88); background: rgba(129,201,149,0.055); }
      .zs-txt-line.is-zone-omit { opacity: 0.44; box-shadow: inset 3px 0 0 rgba(242,139,130,0.68); background: rgba(242,139,130,0.055); }
      .zs-txt-empty { padding: 14px 10px; color: var(--ais-muted, #9aa0a6); font-style: italic; font-size: 11px; }
      .zs-att-img-card.is-ctx-excluded .zs-att-img-topbtns { opacity: 1; }
      .zs-att-file-chip { flex: 0 0 auto; display: flex; flex-direction: row; align-items: center; height: 52px; min-width: 175px; max-width: 265px; gap: 8px; padding: 6px 8px 6px 10px; border-radius: 12px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.15)); background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); cursor: pointer; transition: border-color 0.14s, background-color 0.14s; }
      .zs-att-file-chip:hover { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-att-file-chip.is-ctx-excluded { opacity: 0.56; border-color: rgba(242,139,130,0.52); }
      .zs-att-file-chip.is-uploading { border-color: rgba(253,214,99,0.55); }
      .zs-att-file-chip.is-err { border-color: rgba(242,139,130,0.6); }
      .zs-att-chip-ic { width: 34px; height: 34px; border-radius: 9px; background: var(--ais-accent-dim, rgba(138,180,248,0.15)); color: var(--ais-accent, #8ab4f8); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .zs-att-chip-ic.is-pdf { background: rgba(242,139,130,0.16); color: #f28b82; }
      .zs-att-chip-meta { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; gap: 1px; }
      .zs-att-chip-name { font-size: 12.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-att-chip-sub { font-size: 11px; color: var(--ais-muted, #9aa0a6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-att-chip-rm { width: 24px; height: 24px; border: none; border-radius: 7px; background: transparent; color: var(--ais-muted, #9aa0a6); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
      .zs-att-chip-rm:hover { background: rgba(242,139,130,0.18); color: #f28b82; }
      .zs-att-chip-rm.is-excluded { color: #f28b82; background: rgba(242,139,130,0.16); }

      .zs-media-strip { display: flex; flex-direction: row; flex-wrap: nowrap; align-items: stretch; gap: 10px; width: 100%; overflow-x: auto; overscroll-behavior-x: contain; overflow-anchor: none; padding: 2px 0 4px; margin-bottom: 6px; scrollbar-width: auto; }
      .zs-media-card { position: relative; flex: 1 1 220px; min-width: 196px; max-width: 350px; border-radius: 12px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: color-mix(in srgb, var(--ais-bg, #131314) 72%, transparent); overflow: hidden; display: flex; flex-direction: column; contain: layout paint style; }
      .zs-media-card.is-aud-card { flex: 1 1 260px; min-width: 230px; max-width: 360px; }
      .zs-media-card.is-single-card.is-aud-card { flex: 0 1 360px; max-width: 380px; }
      .zs-media-card.is-aud-card .zs-media-card-body { min-height: 82px; padding: 14px 10px 10px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: color-mix(in srgb, var(--ais-surface, #1e1f20) 55%, var(--ais-bg, #131314)); }
      .zs-att-aud-stage { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; color: #78d9ec; background: radial-gradient(circle at 50% 42%, rgba(120,217,236,0.16), transparent 70%); }
      .zs-media-audio { width: 100%; height: 36px; display: block; outline: none; }
      .zs-lightbox-audio { width: min(92vw, 520px); outline: none; }
      .zs-media-card.is-yt-card, .zs-media-card.is-vid-card { flex: 1 1 285px; min-width: 240px; max-width: 410px; }
      .zs-media-card.is-single-card { flex: 0 1 380px; max-width: 380px; }
      .zs-media-card.is-single-card.is-yt-card, .zs-media-card.is-single-card.is-vid-card { flex: 0 1 430px; min-width: 270px; max-width: 450px; }
      .zs-media-card.is-single-card.is-pdf-card, .zs-media-card.is-single-card.is-txt-card { flex: 0 1 258px; min-width: 230px; max-width: 268px; }
      .zs-media-card.is-ctx-excluded { border-color: rgba(242,139,130,0.58); }
      .zs-media-card.is-txt-trimmed { border-color: rgba(138,180,248,0.52); }
      .zs-media-card.is-txt-trimmed .zs-media-card-bar .zs-att-tok-badge { color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-media-card.is-ctx-excluded img, .zs-media-card.is-ctx-excluded video, .zs-media-card.is-ctx-excluded iframe, .zs-media-card.is-ctx-excluded .zs-txt-page-sheet { opacity: 0.35; filter: saturate(0.4); transition: opacity 0.15s, filter 0.15s; }
      .zs-txt-page-sheet { position: relative; width: 100%; height: 225px; background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); padding: 34px 6px 8px 0; box-sizing: border-box; overflow: hidden; cursor: pointer; display: flex; flex-direction: column; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 9.5px; line-height: 1.44; }
      .zs-txt-page-sheet::before { content: ''; position: absolute; left: 8px; right: 8px; top: 29px; height: 1px; background: var(--ais-border-soft, rgba(255,255,255,0.1)); pointer-events: none; z-index: 1; }
      .zs-media-card.is-txt-card .zs-media-card-body > .zs-pdf-cover-pill,
      .zs-media-card.is-txt-card .zs-media-card-body > .zs-src-pill-corner { top: 5px; }
      .zs-media-card.is-single-card .zs-txt-page-sheet { height: 310px; }
      .zs-txt-page-pre { margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 9.5px; line-height: 1.42; color: var(--ais-text, #e3e3e3); white-space: pre-wrap; word-break: break-word; overflow: hidden; flex: 1 1 auto; user-select: none; padding-left: 10px; }
      .zs-media-card-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: nowrap; white-space: nowrap; gap: 4px; padding: 4px 6px; font-size: 11px; font-weight: 500; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: rgba(128,128,128,0.12); color: var(--ais-text, #e3e3e3); }
      .zs-media-card-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; min-width: 0; }
      .zs-media-card-tools { display: inline-flex; align-items: center; gap: 1px; flex-shrink: 0; }
      .zs-media-card-btn { border: 1px solid transparent; background: transparent; color: var(--ais-muted, #9aa0a6); border-radius: 6px; padding: 2px 3.5px; font-size: 11px; cursor: pointer; display: inline-flex; align-items: center; gap: 3px; line-height: 1.2; }
      .zs-media-card-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.12)); color: var(--ais-text, #e3e3e3); }
      .zs-media-card-btn.is-excluded, .zs-media-card-btn.is-trimmed { color: #f2b8b5; border-color: rgba(242,139,130,0.45); background: rgba(242,139,130,0.14); }
      .zs-media-card-btn.is-active-tc { color: var(--ais-accent, #8ab4f8); border-color: rgba(138,180,248,0.42); background: rgba(138,180,248,0.12); }
      .zs-media-card-btn.is-warn { color: #fdd663; border-color: rgba(253,214,99,0.45); background: rgba(253,214,99,0.14); }
      .zs-media-card-btn.is-warn:hover { background: rgba(253,214,99,0.24); color: #ffe58f; }
      .zs-media-card-body { position: relative; flex: 1 1 auto; min-height: 170px; display: flex; align-items: stretch; justify-content: center; width: 100%; overflow: hidden; background: rgba(0,0,0,0.16); }
      .zs-media-card:not(.is-aud-card):not(.is-yt-card):not(.is-vid-card):not(.is-single-card) .zs-media-card-body { min-height: 225px; }
      .zs-media-card.is-yt-card .zs-media-card-body, .zs-media-card.is-vid-card .zs-media-card-body { min-height: 0; background: #000; }
      .zs-media-card img.zs-media-img { width: 100%; height: 225px; object-fit: cover; object-position: top center; display: block; cursor: zoom-in; background: transparent; }
      .zs-media-yt-iframe, video.zs-media-video, .zs-yt-facade { width: 100%; aspect-ratio: 16 / 9; height: auto; max-height: 280px; border: 0; display: block; background: #000; }
      .zs-yt-facade { position: relative; padding: 0; margin: 0; cursor: pointer; overflow: hidden; appearance: none; background: radial-gradient(circle at 50% 45%, rgba(255,0,0,0.14), #0c0c0f 72%); }
      .zs-yt-thumb { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.22s ease, opacity 0.18s ease; }
      .zs-yt-facade:hover .zs-yt-thumb { transform: scale(1.03); }
      .zs-yt-play-btn { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 54px; height: 38px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; background: rgba(20, 20, 24, 0.84); color: #fff; border: 1px solid rgba(255,255,255,0.22); box-shadow: 0 6px 20px rgba(0,0,0,0.48); backdrop-filter: blur(4px); transition: background 0.16s ease, transform 0.16s ease, border-color 0.16s ease; pointer-events: none; }
      .zs-yt-facade:hover .zs-yt-play-btn { background: rgba(235, 32, 32, 0.94); border-color: rgba(255,255,255,0.42); transform: translate(-50%, -50%) scale(1.07); }
      .zs-yt-play-btn svg { margin-left: 2px; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.45)); }
      .zs-media-card.is-single-card .zs-media-card-body { min-height: 0; height: auto; }
      .zs-media-card.is-single-card img.zs-media-img { height: auto; max-height: 360px; object-fit: contain; }
      .zs-media-card.is-yt-card:hover .zs-src-pill-corner, .zs-media-card.is-vid-card:hover .zs-src-pill-corner { opacity: 0; }
      .zs-lightbox-yt { width: min(92vw, 960px); aspect-ratio: 16 / 9; max-height: calc(100vh - 120px); border: 0; border-radius: 12px; background: #000; box-shadow: 0 18px 48px rgba(0,0,0,0.65); }
      .zs-media-card-foot { padding: 5px 8px; border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: rgba(128,128,128,0.1); color: var(--ais-text, #e3e3e3); }
      .zs-media-foot-txt { display: block; font-size: 11px; font-weight: 500; line-height: 14px; max-height: 28px; overflow: hidden; word-break: break-word; overflow-wrap: anywhere; }
      .zs-media-cleared { min-height: 96px; padding: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; color: var(--ais-muted, #9aa0a6); font-size: 11.5px; }

      .zs-file-strip { display: flex; flex-direction: row; flex-wrap: nowrap; align-items: stretch; gap: 8px; width: 100%; overflow-x: auto; padding: 2px 0 4px; margin-bottom: 6px; scrollbar-width: auto; }
      .zs-file-card { flex: 0 0 auto; min-width: 210px; max-width: 320px; display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 11px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: color-mix(in srgb, var(--ais-bg, #131314) 70%, transparent); color: var(--ais-text, #e3e3e3); }
      .zs-file-card.is-ctx-excluded { opacity: 0.56; border-color: rgba(242,139,130,0.52); }
      .zs-file-card-main { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto; cursor: pointer; }
      .zs-file-card-tools { display: inline-flex; align-items: center; gap: 2px; flex-shrink: 0; }

      .zs-lightbox-backdrop { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,0.82); backdrop-filter: blur(4px); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px; gap: 10px; }
      .zs-lightbox-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: min(92vw, 1100px); color: #e8eaed; font-size: 13px; }
      .zs-lightbox-img { max-width: 92vw; max-height: calc(100vh - 110px); border-radius: 10px; object-fit: contain; box-shadow: 0 18px 48px rgba(0,0,0,0.65); }

      .zs-dbm-modal { width: min(1040px, calc(100vw - 24px)); height: calc(100dvh - 24px); max-height: calc(100dvh - 24px); background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; box-shadow: 0 22px 54px rgba(0,0,0,0.62); display: flex; flex-direction: column; overflow: hidden; color: var(--ais-text, #e3e3e3); }
      .zs-dbm-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 13px 16px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-dbm-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); background: color-mix(in srgb, var(--ais-bg, #131314) 52%, transparent); }
      .zs-dbm-stat { padding: 7px 10px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: var(--ais-surface, #1e1f20); display: flex; flex-direction: column; gap: 2px; }
      .zs-dbm-stat-val { font-size: 15px; font-weight: 600; color: var(--ais-text, #e3e3e3); }
      .zs-dbm-stat-lbl { font-size: 11px; color: var(--ais-muted, #9aa0a6); }
      .zs-dbm-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 10px 16px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-dbm-list { flex: 1 1 auto; min-height: 160px; overflow-y: auto; padding: 10px 16px 14px; display: flex; flex-direction: column; gap: 7px; contain: strict; }
      .zs-dbm-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 11px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: var(--ais-bg, #131314); content-visibility: auto; contain-intrinsic-size: 0 64px; contain: layout style; }
      .zs-dbm-thumb { width: 46px; height: 46px; border-radius: 8px; object-fit: cover; flex-shrink: 0; background: var(--ais-surface, #1e1f20); display: flex; align-items: center; justify-content: center; overflow: hidden; }
      .zs-dbm-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .zs-dbm-meta { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .zs-dbm-name { font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-dbm-sub { font-size: 11.5px; color: var(--ais-muted, #9aa0a6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-dbm-row-acts { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; }
      .zs-zip-checks { display: flex; flex-direction: column; gap: 8px; margin: 4px 0 6px; }
      .zs-zip-chk-row { display: flex; align-items: center; gap: 9px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131314); cursor: pointer; font-size: 13px; }
      .zs-zip-chk-row input { width: 15px; height: 15px; accent-color: var(--ais-accent, #8ab4f8); cursor: pointer; }

      .zs-src-badge { display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 600; letter-spacing: 0.02em; flex-shrink: 0; line-height: 1.45; border: 1px solid transparent; }
      .zs-src-badge.is-drive { color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); border-color: color-mix(in srgb, var(--ais-accent, #8ab4f8) 38%, transparent); }
      .zs-src-badge.is-local { color: var(--ais-muted, #9aa0a6); background: rgba(128,128,128,0.16); border-color: var(--ais-border-soft, rgba(255,255,255,0.14)); }
      .zs-src-badge.is-cleared { color: #f28b82; background: rgba(242,139,130,0.12); border-color: rgba(242,139,130,0.34); }
      .zs-att-img-card .zs-src-badge { font-size: 9.5px; padding: 0 5px; }
      .zs-pdf-cover-pill { position: absolute; top: 5px; left: 5px; padding: 1px 6px; border-radius: 6px; font-size: 10px; font-weight: 700; line-height: 1.45; background: rgba(18,19,22,0.88); color: #f28b82; border: 1px solid rgba(242,139,130,0.48); pointer-events: none; z-index: 2; }
      .zs-pdf-cover-pill.is-txt-pill { color: #81c995; border-color: rgba(129,201,149,0.52); }
      .zs-pdf-cover-pill.is-yt-pill { color: #ff8a80; border-color: rgba(255,82,82,0.58); }
      .zs-pdf-cover-pill.is-vid-pill { color: #a8c7fa; border-color: rgba(138,180,248,0.56); }
      .zs-pdf-cover-pill.is-aud-pill { color: #78d9ec; border-color: rgba(120,217,236,0.56); }
      .zs-src-pill-corner { position: absolute; top: 5px; right: 5px; padding: 1px 6px; border-radius: 6px; font-size: 10px; font-weight: 700; line-height: 1.45; background: rgba(18,19,22,0.88); pointer-events: none; z-index: 2; letter-spacing: 0.02em; transition: opacity 0.14s; }
      .zs-src-pill-corner.is-local { color: #e2e5e9; background: rgba(18,19,22,0.88); border: 1px solid rgba(196,199,197,0.52); }
      .zs-src-pill-corner.is-drive { color: #8ab4f8; background: rgba(14,22,36,0.9); border: 1px solid rgba(138,180,248,0.58); }
      .zs-src-pill-corner.is-yt { color: #ff8a80; background: rgba(36,12,14,0.9); border: 1px solid rgba(255,82,82,0.58); }
      .zs-src-pill-corner.is-cleared { color: #f28b82; background: rgba(28,16,16,0.9); border: 1px solid rgba(242,139,130,0.55); }
      .zs-src-pill-corner.is-uploading { color: #fdd663; background: rgba(28,24,14,0.9); border: 1px solid rgba(253,214,99,0.58); }
      .zs-src-pill-corner.is-warn { color: #fdd663; background: rgba(34,26,10,0.92); border: 1px solid rgba(253,214,99,0.68); }
      .zs-confirm-box.is-wide { width: min(560px, 100%); max-height: calc(100vh - 36px); overflow: hidden; }
      .zs-imp-drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; padding: 14px 12px; border-radius: 12px; border: 1.5px dashed var(--ais-border, rgba(255,255,255,0.24)); background: var(--ais-bg, #131314); color: var(--ais-muted, #9aa0a6); cursor: pointer; text-align: center; font-size: 12.5px; transition: border-color 0.14s, background-color 0.14s, color 0.14s; }
      .zs-imp-drop:hover, .zs-imp-drop.is-drag-over { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.12)); color: var(--ais-text, #e3e3e3); }
      .zs-imp-drop strong { color: var(--ais-text, #e3e3e3); font-size: 13px; }
      .zs-imp-sep { display: flex; align-items: center; gap: 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ais-muted, #9aa0a6); margin: 2px 0; }
      .zs-imp-sep::before, .zs-imp-sep::after { content: ''; flex: 1 1 auto; height: 1px; background: var(--ais-border-soft, rgba(255,255,255,0.12)); }
      .zs-imp-drv-panel { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: color-mix(in srgb, var(--ais-bg, #131314) 72%, transparent); }
      .zs-imp-drv-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .zs-imp-drv-list { max-height: 210px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding-right: 2px; }
      .zs-imp-drv-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; border: 1px solid transparent; background: color-mix(in srgb, var(--ais-surface, #1e1f20) 68%, transparent); cursor: pointer; font-size: 12.5px; }
      .zs-imp-drv-row:hover { border-color: var(--ais-border, rgba(255,255,255,0.2)); }
      .zs-imp-drv-row input { width: 15px; height: 15px; accent-color: var(--ais-accent, #8ab4f8); flex-shrink: 0; }
      .zs-imp-drv-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ais-text, #e3e3e3); }
      .zs-imp-drv-meta { flex-shrink: 0; font-size: 11px; color: var(--ais-muted, #9aa0a6); }
      .zs-imp-drv-tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .zs-imp-status { font-size: 11.5px; color: var(--ais-accent, #8ab4f8); min-height: 16px; }
      .zs-dsplit-subhead { font-size: 11.5px; font-weight: 600; color: var(--ais-text, #e3e3e3); margin-top: 4px; }
      .zs-dsplit-types-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
      .zs-dsplit-type-chk { display: flex; align-items: center; gap: 7px; padding: 6px 9px; border-radius: 9px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131314); font-size: 12px; color: var(--ais-text, #e3e3e3); cursor: pointer; }
      .zs-dsplit-type-chk input { width: 14px; height: 14px; accent-color: var(--ais-accent, #8ab4f8); cursor: pointer; flex-shrink: 0; }
      .zs-yt-modal-prev { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131314); min-height: 66px; }
      .zs-yt-modal-thumb { width: 108px; height: 61px; border-radius: 7px; object-fit: cover; flex-shrink: 0; background: #000; }
      .zs-yt-tc-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .zs-fps-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .zs-fps-presets { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
      .zs-fps-chip { padding: 3px 8px; border-radius: 999px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-bg, #131314); color: var(--ais-muted, #9aa0a6); font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; transition: background-color 0.12s, border-color 0.12s, color 0.12s; }
      .zs-fps-chip:hover { border-color: var(--ais-accent, #8ab4f8); color: var(--ais-text, #e3e3e3); }
      .zs-fps-chip.is-active { background: var(--ais-accent-dim, rgba(138,180,248,0.16)); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-yt-tc-err { font-size: 11.5px; color: #f28b82; min-height: 16px; }
      .zs-att-pdf-fallback { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 8px; color: var(--ais-muted, #9aa0a6); background: color-mix(in srgb, var(--ais-surface, #1e1f20) 80%, transparent); text-align: center; font-size: 11px; }

      .zs-dbm-tabs { display: flex; flex-wrap: wrap; gap: 4px; background: var(--ais-bg, #131314); padding: 3px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-dbm-tabs .zs-studio-tab { padding: 5px 9px; font-size: 11.5px; white-space: nowrap; }
      .zs-dbm-quota-wrap { padding: 10px 16px 12px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); background: color-mix(in srgb, var(--ais-bg, #131314) 40%, transparent); display: flex; flex-direction: column; gap: 7px; }
      .zs-dbm-quota-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 12px; }
      .zs-dbm-bar { width: 100%; height: 10px; border-radius: 999px; background: rgba(128,128,128,0.18); overflow: hidden; display: flex; }
      .zs-dbm-seg { height: 100%; min-width: 2px; transition: width 0.2s ease; }
      .zs-dbm-legend { display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 11px; color: var(--ais-muted, #9aa0a6); }
      .zs-dbm-leg-item { display: inline-flex; align-items: center; gap: 5px; }
      .zs-dbm-leg-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
      .zs-dbm-sort-grp { display: inline-flex; align-items: center; gap: 4px; }
      .zs-dbm-sort-btn { font-weight: 500; }
      @media (max-width: 640px) { .zs-dbm-modal { width: calc(100vw - 12px); height: calc(100dvh - 12px); max-height: calc(100dvh - 12px); border-radius: 12px; } }

      .zs-opdf-nav-btn { display: inline-flex; align-items: center; gap: 3px; height: 25px; padding: 0 6px; border-radius: 999px; border: 1px solid rgba(242,139,130,0.42); background: rgba(242,139,130,0.12); color: #f28b82; font: inherit; font-size: 10.5px; font-weight: 700; cursor: pointer; letter-spacing: 0.02em; flex-shrink: 0; transition: background-color 0.14s, border-color 0.14s, transform 0.1s; }
      .zs-opdf-nav-btn:hover { background: rgba(242,139,130,0.22); border-color: #f28b82; }
      #__zero_root.is-light .zs-opdf-nav-btn { color: #b3261e; border-color: rgba(179,38,30,0.38); background: rgba(179,38,30,0.08); }
      .zs-opdf-backdrop { position: fixed; inset: 0; z-index: 2147483647; background: rgba(7,9,14,0.78); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 12px; }
      .zs-opdf-modal { width: min(1180px, 97vw); height: min(93dvh, 900px); display: flex; flex-direction: column; gap: 9px; padding: 12px; border-radius: 16px; background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); border: 1px solid var(--ais-border, #3c4043); box-shadow: 0 24px 64px rgba(0,0,0,0.65); overflow: hidden; }
      .zs-opdf-topbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ais-bg, #131314) 72%, var(--ais-surface, #1e1f20)); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); flex-shrink: 0; }
      .zs-opdf-title-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto; }
      .zs-opdf-title { font-weight: 700; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-opdf-acts { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex-shrink: 0; }
      .zs-opdf-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(300px, 0.88fr); gap: 10px; }
      @media (max-width: 900px) { .zs-opdf-body { grid-template-columns: 1fr; } .zs-opdf-preview-pane { display: none; } }
      .zs-opdf-pane { min-height: 0; display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 12px; background: color-mix(in srgb, var(--ais-bg, #131314) 68%, var(--ais-surface, #1e1f20)); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-opdf-picker-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding-right: 2px; }
      .zs-opdf-chat-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; padding: 10px 13px; border-radius: 11px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); text-align: left; cursor: pointer; font: inherit; transition: border-color 0.14s, background-color 0.14s; }
      .zs-opdf-chat-card:hover { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-opdf-chat-card.is-active { border-color: var(--ais-accent-border, rgba(138,180,248,0.48)); background: var(--ais-accent-dim, rgba(138,180,248,0.12)); }
      .zs-opdf-chat-meta { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 3px; }
      .zs-opdf-chat-name { font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-opdf-chat-prev { font-size: 11.5px; color: var(--ais-muted, #9aa0a6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-opdf-chat-stats { font-size: 11px; font-weight: 600; color: var(--ais-accent, #8ab4f8); white-space: nowrap; flex-shrink: 0; display: flex; align-items: center; gap: 6px; }
      .zs-opdf-toolbar { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .zs-opdf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--ais-border, rgba(255,255,255,0.16)); background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: border-color 0.12s, background-color 0.12s; }
      .zs-opdf-btn:hover:not(:disabled) { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-opdf-btn:disabled { opacity: 0.44; cursor: not-allowed; }
      .zs-opdf-btn.is-sm { padding: 4px 9px; font-size: 11.5px; }
      .zs-opdf-btn.is-active { background: var(--ais-accent-dim, rgba(138,180,248,0.18)); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-opdf-btn.is-primary { background: var(--ais-accent, #8ab4f8); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-ink, #111318); font-weight: 700; }
      .zs-opdf-btn.is-primary:hover:not(:disabled) { filter: brightness(1.07); }
      .zs-opdf-btn.is-good { background: rgba(129,201,149,0.14); border-color: rgba(129,201,149,0.45); color: #81c995; }
      .zs-opdf-hk { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; font-size: 11.5px; color: var(--ais-muted, #9aa0a6); }
      .zs-opdf-hk label { display: inline-flex; align-items: center; gap: 4px; }
      .zs-opdf-hk input { width: 42px; padding: 3px 4px; border-radius: 6px; border: 1px solid var(--ais-border, #3c4043); background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 11.5px; text-align: center; outline: none; }
      .zs-opdf-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 5px; padding-right: 2px; }
      .zs-opdf-row { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; padding: 6px 9px; border-radius: 9px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-opdf-row.state-shield { border-color: rgba(129,201,149,0.45); background: rgba(129,201,149,0.08); }
      .zs-opdf-row.state-skip { opacity: 0.45; }
      .zs-opdf-role { font-size: 10.5px; font-weight: 700; padding: 2px 6px; border-radius: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; }
      .zs-opdf-role.is-user { background: var(--ais-accent-dim, rgba(138,180,248,0.18)); color: var(--ais-accent, #8ab4f8); }
      .zs-opdf-role.is-model { background: rgba(148,163,184,0.16); color: var(--ais-text, #e3e3e3); }
      .zs-opdf-role.is-doc { background: rgba(251,188,4,0.16); color: #fbbc04; }
      .zs-opdf-snip { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12px; color: var(--ais-text, #e3e3e3); }
      .zs-opdf-snip small { margin-left: 5px; color: var(--ais-muted, #9aa0a6); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; }
      .zs-opdf-modes { display: inline-flex; gap: 3px; }
      .zs-opdf-mode-btn { border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131314); color: var(--ais-muted, #9aa0a6); border-radius: 6px; padding: 3px 7px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; }
      .zs-opdf-mode-btn.m-pdf.active { background: var(--ais-accent-dim, rgba(138,180,248,0.2)); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-opdf-mode-btn.m-shield.active { background: rgba(129,201,149,0.2); border-color: #81c995; color: #81c995; }
      .zs-opdf-mode-btn.m-skip.active { background: rgba(242,139,130,0.18); border-color: #f28b82; color: #f28b82; }
      .zs-opdf-preview-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--ais-muted, #9aa0a6); flex-shrink: 0; }
      .zs-opdf-canvas-wrap { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 8px; border-radius: 10px; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); overflow: auto; }
      .zs-opdf-canvas-wrap img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,0.45); display: block; }
      .zs-opdf-footer { display: flex; flex-direction: column; gap: 8px; padding: 9px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ais-bg, #131314) 72%, var(--ais-surface, #1e1f20)); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); flex-shrink: 0; }
      .zs-opdf-stats { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--ais-muted, #9aa0a6); }
      .zs-opdf-stats b { color: var(--ais-text, #e3e3e3); }
      .zs-opdf-stats .hl-accent { color: var(--ais-accent, #8ab4f8); }
      .zs-opdf-stats .hl-good { color: #81c995; }
      .zs-opdf-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .zs-opdf-spacer { flex: 1 1 auto; min-width: 4px; }

      .zs-ctx-backdrop { position: fixed; inset: 0; z-index: 2147483645; background: rgba(0,0,0,0.68); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 14px; }
      .zs-ctx-dialog { width: min(960px, calc(100vw - 24px)); height: min(88dvh, 880px); display: flex; flex-direction: column; background: var(--ais-surface, #1e1f20); color: var(--ais-text, #e3e3e3); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; box-shadow: 0 22px 64px rgba(0,0,0,0.62); overflow: hidden; }
      .zs-ctx-hdr { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); flex-shrink: 0; }
      .zs-ctx-hdr-actions { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; flex-wrap: wrap; }
      .zs-ctx-pill-btn { height: 31px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--ais-border, #444746); background: color-mix(in srgb, var(--ais-bg, #131314) 55%, var(--ais-surface, #1e1f20)); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; white-space: nowrap; transition: background-color 0.12s, border-color 0.12s, color 0.12s; }
      .zs-ctx-pill-btn:hover { border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-ctx-pill-btn.is-active { background: var(--ais-accent-dim, rgba(138,180,248,0.16)); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-ctx-pill-btn.is-danger { color: #f28b82; border-color: rgba(242,139,130,0.35); }
      .zs-ctx-pill-btn.is-danger:hover { background: rgba(242,139,130,0.12); border-color: rgba(242,139,130,0.62); color: #f28b82; }
      .zs-ctx-pill-btn.is-danger.is-active { background: rgba(242,139,130,0.2); border-color: #f28b82; color: #fce8e6; }
      .zs-ctx-close { width: 34px; height: 34px; flex-shrink: 0; border-radius: 50%; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
      .zs-ctx-close:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-ctx-budget { padding: 10px 14px; background: color-mix(in srgb, var(--ais-bg, #131314) 78%, transparent); border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); flex-shrink: 0; }
      .zs-ctx-bar-track { height: 8px; border-radius: 999px; background: rgba(128,128,128,0.18); overflow: hidden; margin-bottom: 8px; }
      .zs-ctx-bar-fill { height: 100%; border-radius: 999px; background: var(--ais-accent, #8ab4f8); transition: width 0.2s ease, background-color 0.2s ease; }
      .zs-ctx-bar-fill.is-warn { background: #fdd663; }
      .zs-ctx-bar-fill.is-danger { background: #f28b82; }
      .zs-ctx-stats-row { display: flex; flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 12px; font-size: 12px; color: var(--ais-muted, #9aa0a6); }
      .zs-ctx-stats-row strong { color: var(--ais-text, #e3e3e3); font-weight: 600; }
      .zs-ctx-stats-breakdown { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 12px; }
      .zs-ctx-stat-sep { opacity: 0.35; }
      .zs-ctx-search-bar { position: relative; display: flex; flex-wrap: nowrap; align-items: center; gap: 6px; padding: 8px 14px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); flex-shrink: 0; }
      .zs-ctx-search-box { flex: 1 1 0; min-width: 0; position: relative; display: flex; align-items: center; }
      .zs-ctx-search-ico { position: absolute; left: 10px; color: var(--ais-muted, #9aa0a6); pointer-events: none; display: inline-flex; align-items: center; }
      .zs-ctx-search-inp { width: 100%; height: 34px; padding: 0 28px 0 32px; border-radius: 10px; border: 1px solid var(--ais-border, #444746); background: var(--ais-bg, #131314); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 13px; outline: none; }
      .zs-ctx-search-inp:focus { border-color: var(--ais-accent, #8ab4f8); }
      .zs-ctx-search-clear { position: absolute; right: 6px; border: 0; background: transparent; color: var(--ais-muted, #9aa0a6); font-size: 16px; cursor: pointer; padding: 2px 5px; line-height: 1; }
      .zs-ctx-filter-wrap { position: relative; flex-shrink: 0; }
      .zs-ctx-filter-pop { position: absolute; top: calc(100% + 6px); right: 0; z-index: 20; width: min(320px, calc(100vw - 44px)); padding: 10px; border-radius: 12px; border: 1px solid var(--ais-border, #444746); background: var(--ais-surface, #28292a); box-shadow: 0 12px 32px rgba(0,0,0,0.55); display: flex; flex-direction: column; gap: 8px; }
      .zs-ctx-filter-pop[hidden] { display: none !important; }
      .zs-ctx-filter-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .zs-ctx-filter-opt-row { display: flex; align-items: center; gap: 6px; padding-top: 6px; border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); }
      .zs-ctx-del-bar { display: none; align-items: center; justify-content: space-between; gap: 8px 10px; flex-wrap: wrap; padding: 8px 14px; background: rgba(242,139,130,0.08); border-bottom: 1px solid rgba(242,139,130,0.28); flex-shrink: 0; }
      .zs-ctx-del-bar.is-open { display: flex; }
      .zs-ctx-del-info { font-size: 12px; font-weight: 500; color: var(--ais-text, #e8eaed); display: inline-flex; align-items: center; gap: 6px; }
      .zs-ctx-del-info .is-sub { font-size: 11px; font-weight: 400; color: var(--ais-muted, #9aa0a6); }
      .zs-ctx-del-confirm-msg { color: #f6aea9; font-weight: 600; }
      .zs-ctx-del-actions { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-left: auto; }
      .zs-ctx-del-btn { height: 28px; padding: 0 11px; border-radius: 999px; border: 1px solid var(--ais-border, #4a4d52); background: var(--ais-bg, #26272b); color: var(--ais-text, #e8eaed); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
      .zs-ctx-del-btn:hover:not(:disabled) { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-ctx-del-btn:disabled { opacity: 0.42; cursor: not-allowed; }
      .zs-ctx-del-btn.is-exec { background: rgba(234,67,53,0.16); border-color: rgba(242,139,130,0.58); color: #f6aea9; font-weight: 600; }
      .zs-ctx-del-btn.is-confirm-yes { background: #d93025; border-color: #d93025; color: #ffffff; font-weight: 600; }
      .zs-ctx-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 10px 14px 14px; display: flex; flex-direction: column; gap: 7px; }
      .zs-ctx-item { border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); border-radius: 12px; background: var(--ais-bg, #161718); padding: 8px 10px; display: flex; flex-direction: column; gap: 5px; }
      .zs-ctx-item.is-excluded { opacity: 0.62; border-color: rgba(242,139,130,0.45); }
      .zs-ctx-item.is-protected { border-color: rgba(129,201,149,0.48); }
      .zs-ctx-item.is-del-selected { border-color: rgba(242,139,130,0.72) !important; background: rgba(242,139,130,0.11) !important; }
      .zs-ctx-item-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; width: 100%; cursor: pointer; }
      .zs-ctx-item-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; width: 100%; }
      .zs-ctx-item-meta { display: flex; flex-wrap: nowrap; align-items: center; gap: 6px; min-width: 0; flex: 1 1 auto; overflow: hidden; }
      .zs-ctx-role { font-weight: 600; padding: 2px 7px; border-radius: 6px; font-size: 11.5px; line-height: 1.25; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; flex-shrink: 0; }
      .zs-ctx-role.user { background: rgba(138,180,248,0.16); color: var(--ais-accent, #8ab4f8); }
      .zs-ctx-role.model { background: rgba(129,201,149,0.15); color: #81c995; }
      .zs-ctx-role.thought { background: rgba(197,138,249,0.16); color: #c58af9; }
      .zs-ctx-role.file { background: rgba(253,214,99,0.18); color: #fdd663; border: 1px solid rgba(253,214,99,0.35); max-width: min(190px, 44vw); overflow: hidden; text-overflow: ellipsis; }
      .zs-ctx-tok-pill { font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: var(--ais-hover, rgba(255,255,255,0.08)); color: var(--ais-muted, #9aa0a6); white-space: nowrap; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; }
      .zs-ctx-tok-pill.is-filtered { color: #f28b82; background: rgba(242,139,130,0.14); }
      .zs-ctx-tok-pill.is-compressed { color: var(--ais-accent, #8ab4f8); background: rgba(138,180,248,0.14); }
      .zs-ctx-snippet { font-size: 12.5px; line-height: 1.45; color: var(--ais-text, #d8dbdf); word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .zs-ctx-snippet mark { background: rgba(253,214,99,0.34); color: inherit; border-radius: 3px; padding: 0 2px; }
      .zs-ctx-item-ctrls { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
      .zs-ctx-icon-btn { width: 28px; height: 28px; padding: 0; border-radius: 8px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-surface, #1e1f20); color: var(--ais-muted, #9aa0a6); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
      .zs-ctx-icon-btn:hover { border-color: var(--ais-accent, #8ab4f8); color: var(--ais-text, #e3e3e3); }
      .zs-ctx-icon-btn.is-shield.is-active { border-color: rgba(129,201,149,0.65); background: rgba(129,201,149,0.16); color: #81c995; }
      .zs-ctx-icon-btn.is-eye.is-active, .zs-ctx-icon-btn.is-eyeup.is-active, .zs-ctx-icon-btn.is-trim.is-active { border-color: rgba(242,139,130,0.6); background: rgba(242,139,130,0.16); color: #f2b8b5; }
      .zs-ctx-del-chk { width: 26px; height: 26px; padding: 0; border-radius: 8px; border: 1.5px solid var(--ais-border, #5f6368); background: rgba(255,255,255,0.03); color: transparent; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
      .zs-ctx-del-chk.is-checked { background: #d93025; border-color: #d93025; color: #ffffff; }
      .zs-ctx-att-list, .zs-ctx-cb-list { display: flex; flex-direction: column; gap: 3px; margin-top: 1px; padding-left: 8px; border-left: 2px solid var(--ais-border-soft, rgba(255,255,255,0.12)); }
      .zs-ctx-att-row, .zs-ctx-cb-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 3px 6px; min-height: 26px; border-radius: 7px; background: rgba(255,255,255,0.03); font-size: 12px; }
      .zs-ctx-att-row.is-excluded { opacity: 0.62; border: 1px solid rgba(242,139,130,0.34); }
      .zs-ctx-att-row.is-compressed, .zs-ctx-cb-row.is-compressed { border: 1px solid rgba(138,180,248,0.35); background: rgba(138,180,248,0.07); }
      .zs-ctx-cb-row .zs-ctx-icon-btn, .zs-ctx-att-row .zs-ctx-icon-btn { width: 22px; height: 22px; min-width: 22px; border-radius: 6px; }
      .zs-ctx-cb-info { display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1 1 auto; overflow: hidden; }
      .zs-ctx-cb-info > strong { flex-shrink: 0; white-space: nowrap; }
      .zs-ctx-cb-prev { flex: 1 1 auto; min-width: 0; color: var(--ais-muted, #9aa0a6); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      @media (max-width: 640px) { .zs-ctx-backdrop { padding: 8px; } .zs-ctx-dialog { width: calc(100vw - 12px); height: calc(100dvh - 12px); border-radius: 12px; } .zs-ctx-filter-wrap { position: static; } .zs-ctx-filter-pop { left: 10px; right: 10px; width: auto; } }

      /* === 13_image_gen: Image Studio, Turn/Selection Popovers & Status === */
      .zs-img-topbtn { position: relative; }
      .zs-img-topbtn.is-auto-on { color: #81c995 !important; border-color: rgba(129,201,149,0.5) !important; background: rgba(129,201,149,0.12) !important; }
      .zs-img-topbtn.is-busy { color: var(--ais-accent, #8ab4f8) !important; border-color: rgba(138,180,248,0.6) !important; }
      .zs-img-topbtn .zs-img-dot { position: absolute; top: 4px; right: 4px; width: 6px; height: 6px; border-radius: 50%; background: currentColor; pointer-events: none; display: none; }
      .zs-img-topbtn.is-auto-on .zs-img-dot, .zs-img-topbtn.is-busy .zs-img-dot { display: block; }
      @keyframes zsImgSpin { to { transform: rotate(360deg); } }
      .zs-img-spin { animation: zsImgSpin 1.1s linear infinite; }

      .zs-img-status-pill { position: fixed; top: 58px; left: 50%; transform: translateX(-50%); z-index: 2147483120; display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: var(--ais-panel, #222326); color: var(--ais-text, #e8eaed); border: 1px solid var(--ais-accent, #8ab4f8); box-shadow: 0 10px 28px rgba(0,0,0,0.45); font-size: 12px; font-weight: 500; pointer-events: auto; max-width: calc(100vw - 24px); }
      .zs-img-status-pill.is-error { border-color: rgba(242,139,130,0.72); color: #f6aea9; }
      .zs-img-status-pill .zs-img-st-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 60vw; }
      .zs-img-status-pill button { border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.16)); background: transparent; color: inherit; border-radius: 999px; padding: 2px 8px; font: inherit; font-size: 11px; cursor: pointer; }
      .zs-img-status-pill button:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); }

      .zs-img-pop { position: fixed; z-index: 2147483140; display: flex; flex-direction: column; gap: 7px; padding: 8px 10px; border-radius: 13px; background: var(--ais-panel, #222326); color: var(--ais-text, #e8eaed); border: 1px solid var(--ais-border, rgba(255,255,255,0.14)); box-shadow: 0 14px 36px rgba(0,0,0,0.52); font-size: 12px; max-width: min(390px, calc(100vw - 16px)); max-height: calc(100dvh - 20px); overflow-y: auto; }
      .zs-img-pop-launcher { width: min(372px, calc(100vw - 16px)); }
      .zs-img-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 5px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-img-pop-title { font-size: 11.5px; font-weight: 600; color: var(--ais-muted, #9aa0a6); display: inline-flex; align-items: center; gap: 5px; }
      .zs-img-pop-x { border: none; background: transparent; color: var(--ais-muted, #9aa0a6); cursor: pointer; font-size: 15px; line-height: 1; padding: 2px 5px; border-radius: 6px; }
      .zs-img-pop-x:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); color: var(--ais-text, #e8eaed); }
      .zs-img-pop-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .zs-img-pop-col { display: flex; flex-direction: column; gap: 5px; }
      .zs-img-pop-btn { box-sizing: border-box; min-height: 28px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-surface, #1b1c1f); color: var(--ais-text, #e8eaed); font: inherit; font-size: 11.5px; font-weight: 500; cursor: pointer; white-space: nowrap; transition: border-color 0.12s, background 0.12s; }
      .zs-img-pop-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); border-color: var(--ais-accent, #8ab4f8); }
      .zs-img-pop-btn.is-primary { background: rgba(138,180,248,0.16); border-color: rgba(138,180,248,0.5); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-img-pop-btn.is-ai { background: rgba(197,138,249,0.15); border-color: rgba(197,138,249,0.45); color: #d7aefb; font-weight: 600; }
      .zs-img-pop-btn.is-bg { background: rgba(129,201,149,0.15); border-color: rgba(129,201,149,0.45); color: #81c995; font-weight: 600; }
      .zs-img-pop-btn.is-active { background: rgba(138,180,248,0.18); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-img-pop-btn.is-danger { color: #f28b82; border-color: rgba(242,139,130,0.4); }
      .zs-img-pop-caret { padding: 5px 7px; min-width: 24px; }
      .zs-img-pop-menu { display: flex; flex-direction: column; gap: 2px; max-height: 170px; overflow-y: auto; padding: 4px; border-radius: 9px; background: var(--ais-bg, #151618); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-img-pop-dropbubble { position: fixed; z-index: 2147483146; width: min(300px, calc(100vw - 16px)); max-height: 240px; box-sizing: border-box; background: var(--ais-panel, #202124); border: 1px solid var(--ais-border, rgba(255,255,255,0.22)); box-shadow: 0 12px 32px rgba(0,0,0,0.62); }
      .zs-img-pop-menu-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; text-align: left; border: none; background: transparent; color: var(--ais-text, #e8eaed); padding: 6px 8px; border-radius: 6px; font: inherit; font-size: 11.5px; cursor: pointer; }
      .zs-img-pop-menu-item:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-img-pop-menu-item.is-selected { background: rgba(138,180,248,0.14); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-img-pop-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; padding-top: 5px; border-top: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); }
      .zs-img-ctx-strip { display: inline-flex; align-items: center; gap: 3px; }
      .zs-img-ctx-strip .zs-img-lbl { font-size: 10.5px; color: var(--ais-muted, #9aa0a6); margin-right: 2px; }
      .zs-img-pill { padding: 3px 7px; border-radius: 6px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: transparent; color: var(--ais-muted, #9aa0a6); font: inherit; font-size: 10.5px; cursor: pointer; }
      .zs-img-pill:hover { color: var(--ais-text, #e8eaed); border-color: var(--ais-border, rgba(255,255,255,0.28)); }
      .zs-img-pill.is-active { background: rgba(138,180,248,0.18); border-color: rgba(138,180,248,0.55); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-img-pill.is-green.is-active { background: rgba(129,201,149,0.16); border-color: rgba(129,201,149,0.55); color: #81c995; }

      .zs-img-studio-backdrop { position: fixed; inset: 0; z-index: 2147483150; background: rgba(0,0,0,0.68); display: flex; align-items: center; justify-content: center; padding: 14px; }
      .zs-img-studio-modal { width: min(1040px, calc(100vw - 24px)); height: min(860px, calc(100dvh - 24px)); background: var(--ais-panel, #202124); color: var(--ais-text, #e8eaed); border: 1px solid var(--ais-border, rgba(255,255,255,0.15)); border-radius: 16px; box-shadow: 0 24px 64px rgba(0,0,0,0.62); display: flex; flex-direction: column; overflow: hidden; font-size: 13px; }
      .zs-img-st-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); flex-shrink: 0; }
      .zs-img-st-title { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; }
      .zs-img-st-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(290px, 1fr) minmax(360px, 1.35fr); gap: 14px; padding: 14px 16px; overflow-y: auto; }
      @media (max-width: 820px) { .zs-img-st-body { grid-template-columns: 1fr; } }
      .zs-img-st-col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
      .zs-img-card { background: var(--ais-surface, #18191c); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); border-radius: 12px; padding: 11px 12px; display: flex; flex-direction: column; gap: 8px; }
      .zs-img-sec-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 600; color: var(--ais-text, #e8eaed); }
      .zs-img-sec-sub { font-size: 11px; color: var(--ais-muted, #9aa0a6); font-weight: 400; }
      .zs-img-model-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
      .zs-img-mcard { text-align: left; padding: 8px 9px; border-radius: 9px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: var(--ais-bg, #131416); color: var(--ais-text, #e8eaed); cursor: pointer; display: flex; flex-direction: column; gap: 3px; font: inherit; }
      .zs-img-mcard:hover { border-color: var(--ais-accent, #8ab4f8); }
      .zs-img-mcard.is-active { border-color: var(--ais-accent, #8ab4f8); background: rgba(138,180,248,0.13); }
      .zs-img-mcard-name { font-size: 12px; font-weight: 600; line-height: 1.25; }
      .zs-img-mcard-tag { font-size: 10.5px; color: var(--ais-muted, #9aa0a6); }
      .zs-img-chip-row { display: flex; flex-wrap: wrap; gap: 5px; }
      .zs-img-chip { padding: 4px 9px; border-radius: 7px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.12)); background: var(--ais-bg, #131416); color: var(--ais-text, #d8dbdf); font: inherit; font-size: 11.5px; cursor: pointer; }
      .zs-img-chip:hover { border-color: var(--ais-accent, #8ab4f8); }
      .zs-img-chip.is-active { background: rgba(138,180,248,0.18); border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); font-weight: 600; }
      .zs-img-list { display: flex; flex-direction: column; gap: 4px; max-height: 155px; overflow-y: auto; }
      .zs-img-list-row { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.08)); background: var(--ais-bg, #131416); cursor: pointer; }
      .zs-img-list-row.is-active { border-color: var(--ais-accent, #8ab4f8); background: rgba(138,180,248,0.12); }
      .zs-img-list-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 500; }
      .zs-img-ta { width: 100%; box-sizing: border-box; min-height: 76px; resize: vertical; border-radius: 9px; border: 1px solid var(--ais-border, rgba(255,255,255,0.14)); background: var(--ais-bg, #131416); color: var(--ais-text, #e8eaed); padding: 8px 10px; font: inherit; font-size: 12.5px; line-height: 1.45; }
      .zs-img-ta:focus, .zs-img-inp:focus, .zs-img-sel:focus { outline: none; border-color: var(--ais-accent, #8ab4f8); }
      .zs-img-inp, .zs-img-sel { border-radius: 8px; border: 1px solid var(--ais-border, rgba(255,255,255,0.14)); background: var(--ais-bg, #131416); color: var(--ais-text, #e8eaed); padding: 6px 9px; font: inherit; font-size: 12px; }
      .zs-img-preview-box { min-height: 190px; max-height: 360px; border-radius: 10px; border: 1px dashed var(--ais-border, rgba(255,255,255,0.18)); background: var(--ais-bg, #121315); display: flex; align-items: center; justify-content: center; overflow: hidden; position: relative; padding: 8px; }
      .zs-img-preview-box img { max-width: 100%; max-height: 340px; border-radius: 8px; object-fit: contain; cursor: zoom-in; }
      .zs-img-preview-empty { text-align: center; color: var(--ais-muted, #9aa0a6); font-size: 12px; padding: 18px; line-height: 1.5; }
      .zs-img-slider-row { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--ais-muted, #9aa0a6); }
      .zs-img-slider-row input[type="range"] { flex: 1 1 auto; accent-color: var(--ais-accent, #8ab4f8); }

      /* Style Reference Library & Active Badge */
      .zs-img-ref-active { display: flex; align-items: center; gap: 9px; padding: 7px 9px; border-radius: 9px; border: 1px solid rgba(197,138,249,0.45); background: rgba(197,138,249,0.09); }
      .zs-img-ref-active.is-empty { border-color: var(--ais-border-soft, rgba(255,255,255,0.1)); background: var(--ais-bg, #131416); }
      .zs-img-ref-active-thumb { width: 42px; height: 42px; border-radius: 7px; object-fit: cover; flex-shrink: 0; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); cursor: zoom-in; }
      .zs-img-ref-active-meta { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .zs-img-ref-active-name { font-size: 12px; font-weight: 600; color: var(--ais-text, #e8eaed); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-img-ref-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(74px, 1fr)); gap: 6px; max-height: 170px; overflow-y: auto; padding: 6px; border-radius: 9px; border: 1px dashed var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-bg, #131416); align-items: start; align-content: start; }
      .zs-img-ref-grid.is-bubble { max-height: none; overflow: visible; padding: 0; border: 0; background: transparent; grid-template-columns: repeat(auto-fill, minmax(58px, 1fr)); gap: 5px; }
      .zs-img-ref-grid.is-drag { border-color: var(--ais-accent, #8ab4f8); background: rgba(138,180,248,0.09); }
      .zs-img-ref-tile { position: relative; display: block; width: 100%; height: 0; padding: 0 0 100% 0; box-sizing: border-box; border-radius: 8px; overflow: hidden; border: 2px solid transparent; cursor: pointer; background: var(--ais-surface, #1b1c1f); transition: border-color 0.12s ease, transform 0.12s ease; }
      .zs-img-ref-tile:hover { border-color: var(--ais-accent, #8ab4f8); }
      .zs-img-ref-tile.is-active { border-color: #d7aefb; box-shadow: 0 0 0 1px rgba(215,174,251,0.55); }
      .zs-img-ref-tile.is-none { border: 1.5px dashed rgba(255,255,255,0.22); color: var(--ais-muted, #9aa0a6); font: inherit; font-size: 10.5px; font-weight: 600; background: rgba(255,255,255,0.03); }
      .zs-img-ref-none-in { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; pointer-events: none; }
      .zs-img-ref-tile.is-none:hover { border-color: var(--ais-accent, #8ab4f8); color: var(--ais-text, #e8eaed); background: rgba(138,180,248,0.08); }
      .zs-img-ref-tile.is-none.is-active { border-style: solid; border-color: #d7aefb; color: #ecd7fd; background: rgba(197,138,249,0.14); box-shadow: 0 0 0 1px rgba(215,174,251,0.45); }
      .zs-img-ref-tile img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
      .zs-img-ref-bubble { position: fixed; z-index: 2147483145; width: min(336px, calc(100vw - 16px)); overflow-y: auto; padding: 7px; border-radius: 12px; background: var(--ais-panel, #222326); color: var(--ais-text, #e8eaed); border: 1px solid rgba(197,138,249,0.48); box-shadow: 0 -10px 30px rgba(0,0,0,0.58), 0 12px 30px rgba(0,0,0,0.48); box-sizing: border-box; }
      .zs-img-ref-tile-cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 2px 4px; font-size: 9.5px; line-height: 1.2; background: rgba(0,0,0,0.68); color: #f1f3f4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
      .zs-img-ref-del { position: absolute; top: 3px; right: 3px; width: 18px; height: 18px; border-radius: 50%; border: none; background: rgba(0,0,0,0.72); color: #fff; font-size: 12px; line-height: 1; display: flex; align-items: center; justify-content: center; cursor: pointer; opacity: 0; padding: 0; transition: opacity 0.14s ease, background 0.14s ease; }
      .zs-img-ref-tile:hover .zs-img-ref-del, .zs-img-ref-del:focus-visible { opacity: 0.92; }
      .zs-img-ref-del:hover { background: #d93025; opacity: 1; }
      .zs-img-ref-chip { display: flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 8px; border: 1px solid rgba(197,138,249,0.42); background: rgba(197,138,249,0.1); font-size: 11px; color: #e2c6fd; }
      .zs-img-ref-chip img { width: 20px; height: 20px; border-radius: 4px; object-fit: cover; flex-shrink: 0; }
      .zs-img-ref-chip span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-img-launcher-btn { position: relative; }
      .zs-img-launcher-btn.is-auto-on { border-color: rgba(129,201,149,0.55) !important; color: #81c995 !important; }
      .zs-img-launcher-btn.is-busy { border-color: rgba(138,180,248,0.65) !important; color: #8ab4f8 !important; }
      .zs-img-launcher-btn .zs-img-dot { position: absolute; top: 3px; right: 3px; width: 7px; height: 7px; border-radius: 50%; display: none; pointer-events: none; box-shadow: 0 0 0 2px #131314; }
      .zs-img-launcher-btn .zs-img-dot.is-auto { display: block; background: #81c995; }
      .zs-img-launcher-btn .zs-img-dot.is-busy { display: block; background: #8ab4f8; animation: zsImgPulse 1s ease-in-out infinite; }
      .zs-img-launcher-btn .zs-img-dot.is-err { display: block; background: #f28b82; }
      @keyframes zsImgSpin { to { transform: rotate(360deg); } }
      @keyframes zsImgPulse { 0%, 100% { opacity: 0.45; transform: scale(0.9); } 50% { opacity: 1; transform: scale(1.15); } }
      .zs-img-spin { animation: zsImgSpin 1s linear infinite; }
      .zs-img-split { box-sizing: border-box; min-height: 28px; display: inline-flex; align-items: stretch; border-radius: 999px; overflow: hidden; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.05); }
      .zs-img-split.is-primary { border-color: rgba(138,180,248,0.45); background: rgba(138,180,248,0.14); }
      .zs-img-split.is-drawbg { border-color: rgba(138,180,248,0.42); background: rgba(255,255,255,0.04); }
      .zs-img-split.is-ai { border-color: rgba(197,138,249,0.45); background: rgba(197,138,249,0.15); }
      .zs-img-split-main, .zs-img-split-mid, .zs-img-split-caret { border: 0; background: transparent; color: #e8eaed; font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; transition: background 0.14s ease, color 0.14s ease; }
      .zs-img-split-main { padding: 4px 9px; }
      .zs-img-split-mid { padding: 4px 8px; border-left: 1px solid rgba(255,255,255,0.14); }
      .zs-img-split-caret { padding: 4px 7px; border-left: 1px solid rgba(255,255,255,0.16); font-size: 10px; opacity: 0.9; }
      .zs-img-split-main.is-draw { color: #a8c7fa; background: rgba(138,180,248,0.13); }
      .zs-img-split-main.is-draw:hover { background: rgba(138,180,248,0.26); color: #d2e3fc; }
      .zs-img-split-mid.is-bg { color: #81c995; background: rgba(129,201,149,0.13); }
      .zs-img-split-mid.is-bg:hover { background: rgba(129,201,149,0.26); color: #b7ebd0; }
      .zs-img-split-mid.is-dir { color: #ecd7fd; background: rgba(197,138,249,0.15); }
      .zs-img-split-mid.is-dir:hover { background: rgba(197,138,249,0.28); color: #f6ecff; }
      .zs-img-split-gear { border: 0; border-left: 1px solid rgba(197,138,249,0.28); background: rgba(197,138,249,0.12); color: #e2c6fd; font: inherit; font-size: 11.5px; line-height: 1; padding: 0 7px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.14s ease, color 0.14s ease; }
      .zs-img-split-gear:hover, .zs-img-split-gear.is-open { background: rgba(197,138,249,0.28); color: #f6ecff; }
      .zs-img-ref-sel { flex: 1.05 1 0; min-width: 112px; max-width: 176px; height: 28px; padding: 3px 7px; font-size: 11px; border-radius: 9px; box-sizing: border-box; }
      .zs-img-pop-grid .zs-img-ref-split { flex: none; min-width: 0; width: 100%; height: 28px; box-sizing: border-box; }
      .zs-img-split.is-primary .zs-img-split-main, .zs-img-split.is-primary .zs-img-split-caret { color: #d2e3fc; }
      .zs-img-split.is-ai .zs-img-split-main, .zs-img-split.is-ai .zs-img-split-caret { color: #ecd7fd; }
      .zs-img-split-main:hover, .zs-img-split-caret:hover { background: rgba(255,255,255,0.12); }
      .zs-img-split-caret.is-open { background: rgba(138,180,248,0.22); color: #e8eaed; }
      .zs-img-pop-subrow { display: flex; align-items: stretch; gap: 6px; flex-wrap: nowrap; }
      .zs-img-pop-pill { flex: 1 1 0; min-width: 112px; max-width: 176px; min-height: 28px; padding: 4px 8px; justify-content: space-between; overflow: hidden; }
      .zs-img-pop-pill.is-tmpl { flex: 1 1 auto; min-width: 64px; max-width: 120px; border-radius: 9px; border-color: rgba(197,138,249,0.34); background: rgba(197,138,249,0.08); color: #e2c6fd; }
      .zs-img-pop-pill.is-tmpl:hover, .zs-img-pop-pill.is-tmpl.is-ai { border-color: rgba(197,138,249,0.62); background: rgba(197,138,249,0.18); color: #f6ecff; }
      .zs-img-pop-pill-lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-img-ref-split { flex: 1.35 1 0; min-width: 145px; min-height: 28px; display: inline-flex; align-items: stretch; border-radius: 9px; overflow: hidden; border: 1px solid rgba(197,138,249,0.46); background: rgba(197,138,249,0.11); }
      .zs-img-ref-split.is-empty { border-color: var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-surface, #1b1c1f); }
      .zs-img-ref-split-main { flex: 1 1 auto; min-width: 0; border: 0; background: transparent; color: #ecd7fd; padding: 4px 8px; font: inherit; font-size: 11px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; text-align: left; }
      .zs-img-ref-split.is-empty .zs-img-ref-split-main { color: var(--ais-muted, #9aa0a6); }
      .zs-img-ref-split-thumb { width: 18px; height: 18px; border-radius: 4px; object-fit: cover; flex-shrink: 0; border: 1px solid rgba(255,255,255,0.18); }
      .zs-img-ref-split-lbl { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-img-ref-split-x, .zs-img-ref-split-caret { border: 0; border-left: 1px solid rgba(255,255,255,0.14); background: transparent; color: #e2c6fd; font: inherit; font-size: 11px; padding: 0 7px; cursor: pointer; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; transition: background 0.14s ease, color 0.14s ease; }
      .zs-img-ref-split.is-empty .zs-img-ref-split-caret { color: var(--ais-muted, #9aa0a6); }
      .zs-img-ref-split-main:hover, .zs-img-ref-split-caret:hover { background: rgba(255,255,255,0.1); }
      .zs-img-ref-split-x:hover { background: rgba(242,139,130,0.22); color: #f6aea9; }
      .zs-img-ref-split-caret.is-open { background: rgba(197,138,249,0.24); }
      .zs-img-pop-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
      .zs-img-pop-field { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
      .zs-img-pop-field-lbl { font-size: 10px; font-weight: 700; color: #9aa0a6; letter-spacing: 0.2px; }
      .zs-img-pop-grid .zs-img-sel { width: 100%; font-size: 11px; padding: 5px 7px; }
      .zs-img-help { display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 15px; border-radius: 50%; border: 1px solid rgba(138,180,248,0.38); background: rgba(138,180,248,0.1); color: #8ab4f8; font-size: 10px; font-weight: 800; line-height: 1; cursor: help; flex-shrink: 0; user-select: none; padding: 0; margin-left: 5px; }
      .zs-img-help:hover, .zs-img-help:focus-visible { background: rgba(138,180,248,0.24); border-color: rgba(138,180,248,0.75); outline: none; }
      .zs-img-tip-bubble { position: fixed; z-index: 2147483647; max-width: 295px; padding: 8px 11px; border-radius: 9px; background: rgba(16,18,22,0.98); border: 1px solid rgba(138,180,248,0.34); box-shadow: 0 12px 30px rgba(0,0,0,0.68); color: #e8eaed; font-size: 11.5px; line-height: 1.45; pointer-events: none; white-space: pre-wrap; }

      .zs-img-showcase { position: fixed; inset: 0; z-index: 2147483645; display: flex; align-items: center; justify-content: center; pointer-events: none; padding: 28px; }
      .zs-img-showcase-vignette { position: absolute; inset: 0; background: radial-gradient(circle at center, rgba(6,8,14,0.58) 0%, rgba(6,8,14,0.22) 60%, transparent 100%); opacity: 0; transition: opacity 0.6s cubic-bezier(0.22, 1, 0.36, 1); pointer-events: none; }
      .zs-img-showcase.is-visible .zs-img-showcase-vignette { opacity: 1; }
      .zs-img-showcase.is-leaving .zs-img-showcase-vignette { opacity: 0; transition: opacity 1.15s cubic-bezier(0.4, 0, 0.2, 1); }
      .zs-img-showcase-stage { position: relative; z-index: 1; display: flex; align-items: center; justify-content: center; max-width: 100%; max-height: 100%; pointer-events: none; }
      .zs-img-showcase-frame { position: relative; border-radius: 18px; overflow: hidden; pointer-events: auto; cursor: zoom-in; background: rgba(12,13,18,0.82); border: 1px solid rgba(255,255,255,0.16); box-shadow: 0 28px 92px rgba(0,0,0,0.78), 0 0 64px rgba(138,180,248,0.12); opacity: 0; transform: translateY(14px) scale(0.94); filter: blur(6px); transition: opacity 0.6s cubic-bezier(0.22, 1, 0.36, 1), transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), filter 0.55s ease; will-change: opacity, transform, filter; }
      .zs-img-showcase.is-visible .zs-img-showcase-frame { opacity: 1; transform: translateY(0) scale(1); filter: blur(0px); }
      .zs-img-showcase.is-leaving .zs-img-showcase-frame { opacity: 0; transform: translateY(-8px) scale(1.025); filter: blur(5px); pointer-events: none; transition: opacity 1.15s cubic-bezier(0.4, 0, 0.2, 1), transform 1.15s cubic-bezier(0.4, 0, 0.2, 1), filter 1.05s ease; }
      .zs-img-showcase.is-leaving-fast .zs-img-showcase-vignette, .zs-img-showcase.is-leaving-fast .zs-img-showcase-frame { transition-duration: 0.22s !important; }
      .zs-img-showcase-img { display: block; max-width: min(76vw, 780px); max-height: 76vh; width: auto; height: auto; object-fit: contain; user-select: none; }
      .zs-img-showcase-acts { position: absolute; top: 10px; right: 10px; display: inline-flex; gap: 6px; opacity: 0; transform: translateY(-3px); transition: opacity 0.18s ease, transform 0.18s ease; }
      .zs-img-showcase-frame:hover .zs-img-showcase-acts, .zs-img-showcase-frame:focus-within .zs-img-showcase-acts { opacity: 1; transform: translateY(0); }
      .zs-img-showcase-btn { width: 30px; height: 30px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.22); background: rgba(14,16,22,0.74); backdrop-filter: blur(8px); color: #e8eaed; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: background 0.15s, border-color 0.15s, transform 0.15s; }
      .zs-img-showcase-btn:hover { background: rgba(138,180,248,0.26); border-color: rgba(138,180,248,0.68); transform: scale(1.06); color: #fff; }

      /* Speech Studio, Script Director & Streaming Players */
      .zs-img-pop-sep { height: 1px; background: var(--ais-border-soft, rgba(255,255,255,0.09)); margin: 1px 0; }
      .zs-tts-launcher-btn { position: relative; }
      .zs-tts-launcher-btn .zs-tts-dot { position: absolute; top: 3px; right: 3px; width: 7px; height: 7px; border-radius: 50%; display: none; pointer-events: none; box-shadow: 0 0 0 2px #131314; }
      .zs-tts-launcher-btn .zs-tts-dot.is-classic { display: block; background: #8ab4f8; }
      .zs-tts-launcher-btn .zs-tts-dot.is-director { display: block; background: #34d399; }
      .zs-tts-launcher-btn .zs-tts-dot.is-busy { display: block; background: #c58af9; animation: zsImgPulse 1s ease-in-out infinite; }
      .zs-tts-launcher-btn .zs-tts-dot.is-err { display: block; background: #f28b82; }
      .zs-tts-fav-wrap { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 4px 2px; }
      .zs-tts-fav-pill { border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.16)); background: rgba(255,255,255,0.04); color: var(--ais-text, #e8eaed); border-radius: 999px; padding: 3px 8px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; }
      .zs-tts-fav-pill.is-male { border-color: rgba(138,180,248,0.45); color: #8ab4f8; background: rgba(66,133,244,0.13); }
      .zs-tts-fav-pill.is-female { border-color: rgba(244,143,177,0.45); color: #f48fb1; background: rgba(236,72,153,0.13); }
      .zs-tts-fav-pill:hover { filter: brightness(1.16); }

      .zs-tts-dock-pill { position: fixed; left: 50%; transform: translateX(-50%); z-index: 2147483130; display: none; align-items: center; gap: 5px; max-width: min(240px, calc(100vw - 24px)); padding: 4px 8px 5px; border-radius: 12px; background: var(--ais-panel, #222326); color: var(--ais-text, #e8eaed); border: 1px solid var(--ais-border, rgba(255,255,255,0.16)); box-shadow: 0 8px 24px rgba(0,0,0,0.48); font-size: 12px; overflow: hidden; }
      .zs-tts-dock-pill.is-visible { display: inline-flex; }
      .zs-tts-dock-btn { border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: var(--ais-surface, #1b1c1f); color: var(--ais-text, #e8eaed); border-radius: 7px; height: 22px; padding: 0 6px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box; }
      .zs-tts-dock-btn:hover { border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-tts-dock-btn.is-play { background: rgba(138,180,248,0.18); border-color: rgba(138,180,248,0.48); color: #8ab4f8; width: 24px; min-width: 24px; max-width: 24px; padding: 0; line-height: 0; }
      .zs-tts-dock-time { font-size: 11px; color: var(--ais-muted, #9aa0a6); font-variant-numeric: tabular-nums; white-space: nowrap; cursor: pointer; padding: 0 2px; }
      .zs-tts-dock-time:hover { color: var(--ais-accent, #8ab4f8); }
      .zs-tts-dock-prog { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: rgba(255,255,255,0.08); }
      .zs-tts-dock-prog-fill { height: 100%; width: 0%; background: linear-gradient(90deg, #8ab4f8, #c58af9); transition: width 0.2s linear; }

      .zs-tts-player { position: fixed; left: 50%; transform: translateX(-50%); bottom: 92px; z-index: 2147483135; box-sizing: border-box; width: min(356px, calc(100vw - 16px)); background: var(--ais-panel, #202227); color: var(--ais-text, #e8eaed); border: 1px solid var(--ais-border, rgba(255,255,255,0.16)); border-radius: 13px; padding: 7px 10px; box-shadow: 0 12px 34px rgba(0,0,0,0.5); display: flex; flex-direction: column; gap: 3px; font-size: 12px; }
      .zs-tts-player-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .zs-tts-player-meta { flex: 1 1 auto; min-width: 0; font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-tts-player-time { font-size: 11px; font-variant-numeric: tabular-nums; color: var(--ais-muted, #9aa0a6); white-space: nowrap; min-width: 30px; text-align: center; }
      .zs-tts-player-seek { flex: 1 1 auto; accent-color: var(--ais-accent, #8ab4f8); cursor: grab; height: 22px; margin: 0; touch-action: none; }
      .zs-tts-player-seek:active { cursor: grabbing; }

      .zs-tts-backdrop, .zs-tts-dir-backdrop, .zs-tts-style-pop-backdrop {
        --tts-bg: var(--ais-bg, #131316);
        --tts-panel: var(--ais-panel, #1b1c20);
        --tts-card: var(--ais-surface, #22242a);
        --tts-border: var(--ais-border-soft, rgba(255,255,255,0.13));
        --tts-text: var(--ais-text, #e8eaed);
        --tts-muted: var(--ais-muted, #9aa0a6);
        --tts-accent: var(--ais-accent, #8ab4f8);
        --tts-male-bg: rgba(66,133,244,0.15);
        --tts-male-bd: rgba(138,180,248,0.42);
        --tts-male-fg: #8ab4f8;
        --tts-female-bg: rgba(236,72,153,0.15);
        --tts-female-bd: rgba(244,143,177,0.42);
        --tts-female-fg: #f48fb1;
        --tts-fav: #f28b82;
      }
      #__zero_root.ais-light .zs-tts-backdrop,
      #__zero_root.ais-light .zs-tts-dir-backdrop,
      #__zero_root.ais-light .zs-tts-style-pop-backdrop {
        --tts-male-bg: rgba(26,115,232,0.11);
        --tts-male-bd: rgba(26,115,232,0.36);
        --tts-male-fg: #1557b0;
        --tts-female-bg: rgba(219,39,119,0.1);
        --tts-female-bd: rgba(219,39,119,0.35);
        --tts-female-fg: #be185d;
        --tts-fav: #d93025;
      }
      .zs-tts-backdrop, .zs-tts-dir-backdrop { position: fixed; inset: 0; z-index: 2147483150; background: var(--tts-bg); color: var(--tts-text); display: flex; flex-direction: column; overflow: hidden; font-size: 13px; }
      .zs-tts-style-pop-backdrop { position: fixed; inset: 0; z-index: 2147483160; background: rgba(0,0,0,0.68); display: flex; align-items: center; justify-content: center; padding: 14px; }
      .zs-tts-style-pop { width: min(620px, calc(100vw - 24px)); max-height: min(760px, calc(100dvh - 28px)); background: var(--tts-panel); color: var(--tts-text); border: 1px solid var(--tts-border); border-radius: 14px; box-shadow: 0 22px 58px rgba(0,0,0,0.62); display: flex; flex-direction: column; overflow: hidden; }
      .zs-tts-style-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 12px 14px 18px; display: flex; flex-direction: column; gap: 8px; }
      .zs-tts-style-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--tts-border); background: var(--tts-card); cursor: pointer; }
      .zs-tts-style-row:hover { border-color: var(--tts-accent); }
      .zs-tts-style-row.selected { border-color: var(--tts-accent); background: rgba(138,180,248,0.14); }
      .zs-tts-topbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 16px; background: var(--tts-panel); border-bottom: 1px solid var(--tts-border); flex-shrink: 0; flex-wrap: wrap; }
      .zs-tts-top-title { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; }
      .zs-tts-top-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .zs-tts-model-switch { display: inline-flex; padding: 3px; border-radius: 10px; background: var(--tts-card); border: 1px solid var(--tts-border); gap: 3px; }
      .zs-tts-model-btn { border: 0; background: transparent; color: var(--tts-muted); padding: 4px 10px; border-radius: 7px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; transition: background 0.12s, color 0.12s; }
      .zs-tts-model-btn:hover { color: var(--tts-text); }
      .zs-tts-model-btn.active { background: var(--tts-accent); color: #111317; }
      .zs-tts-mob-tabs { display: none; background: var(--tts-panel); border-bottom: 1px solid var(--tts-border); }
      .zs-tts-mob-tab { flex: 1 1 0; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--tts-muted); font: inherit; font-size: 12.5px; font-weight: 600; padding: 9px 10px; cursor: pointer; }
      .zs-tts-mob-tab.active { color: var(--tts-accent); border-bottom-color: var(--tts-accent); }
      .zs-tts-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(330px, 0.95fr); overflow: hidden; }
      .zs-tts-col-voices { display: flex; flex-direction: column; min-height: 0; min-width: 0; border-right: 1px solid var(--tts-border); overflow: hidden; }
      .zs-tts-col-presets { display: flex; flex-direction: column; min-height: 0; min-width: 0; background: var(--tts-panel); overflow-y: auto; padding: 14px 16px 24px; gap: 14px; }
      .zs-tts-filters-bar { padding: 12px 16px; background: var(--tts-panel); border-bottom: 1px solid var(--tts-border); display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
      .zs-tts-search-row { display: flex; align-items: center; gap: 8px; }
      .zs-tts-input { width: 100%; box-sizing: border-box; padding: 7px 10px; border-radius: 9px; border: 1px solid var(--tts-border); background: var(--tts-bg); color: var(--tts-text); font: inherit; font-size: 12.5px; outline: none; }
      .zs-tts-input:focus { border-color: var(--tts-accent); }
      .zs-tts-chips-row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
      .zs-tts-chip { border: 1px solid var(--tts-border); background: var(--tts-card); color: var(--tts-muted); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; transition: all 0.12s; }
      .zs-tts-chip:hover { color: var(--tts-text); border-color: var(--tts-accent); }
      .zs-tts-chip.active { background: rgba(138,180,248,0.18); border-color: var(--tts-accent); color: var(--tts-accent); }
      .zs-tts-chip.is-male.active { background: var(--tts-male-bg); border-color: var(--tts-male-bd); color: var(--tts-male-fg); }
      .zs-tts-chip.is-female.active { background: var(--tts-female-bg); border-color: var(--tts-female-bd); color: var(--tts-female-fg); }
      .zs-tts-voices-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 12px 16px 24px; display: flex; flex-direction: column; gap: 16px; }
      .zs-tts-gender-sec { display: flex; flex-direction: column; gap: 10px; }
      .zs-tts-gender-head { position: sticky; top: -12px; z-index: 3; padding: 7px 10px; border-radius: 9px; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; justify-content: space-between; backdrop-filter: blur(8px); }
      .zs-tts-gender-head.is-male { background: var(--tts-male-bg); border: 1px solid var(--tts-male-bd); color: var(--tts-male-fg); }
      .zs-tts-gender-head.is-female { background: var(--tts-female-bg); border: 1px solid var(--tts-female-bd); color: var(--tts-female-fg); }
      .zs-tts-pitch-group { display: flex; flex-direction: column; gap: 6px; }
      .zs-tts-pitch-lbl { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--tts-muted); padding-left: 3px; }
      .zs-tts-voice-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px; }
      .zs-tts-vcard { display: flex; flex-direction: column; gap: 5px; padding: 9px 11px; border-radius: 11px; border: 1px solid var(--tts-border); background: var(--tts-panel); cursor: pointer; transition: border-color 0.12s, background 0.12s, box-shadow 0.12s; }
      .zs-tts-vcard:hover { border-color: var(--tts-accent); }
      .zs-tts-vcard.selected.is-male { border-color: var(--tts-male-fg); background: var(--tts-male-bg); box-shadow: 0 0 0 1px var(--tts-male-bd); }
      .zs-tts-vcard.selected.is-female { border-color: var(--tts-female-fg); background: var(--tts-female-bg); box-shadow: 0 0 0 1px var(--tts-female-bd); }
      .zs-tts-vcard-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .zs-tts-vname-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .zs-tts-vname { font-size: 13.5px; font-weight: 700; color: var(--tts-text); }
      .zs-tts-vacts { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; }
      .zs-tts-vdesc { font-size: 11.5px; color: var(--tts-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-tts-vbadges { display: flex; flex-wrap: wrap; gap: 4px; }
      .zs-tts-badge { display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border-radius: 6px; font-size: 10.5px; font-weight: 600; border: 1px solid var(--tts-border); background: var(--tts-card); color: var(--tts-muted); }
      .zs-tts-badge.is-male { background: var(--tts-male-bg); border-color: var(--tts-male-bd); color: var(--tts-male-fg); }
      .zs-tts-badge.is-female { background: var(--tts-female-bg); border-color: var(--tts-female-bd); color: var(--tts-female-fg); }
      .zs-tts-ico-btn { border: 1px solid var(--tts-border); background: var(--tts-card); color: var(--tts-muted); border-radius: 7px; width: 26px; min-width: 26px; max-width: 26px; height: 26px; padding: 0; font: inherit; font-size: 12px; line-height: 0; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; }
      .zs-tts-ico-btn:hover { color: var(--tts-text); border-color: var(--tts-accent); }
      .zs-tts-ico-btn.is-fav { color: var(--tts-fav); border-color: rgba(242,139,130,0.45); }
      .zs-tts-ico-btn.is-playing { background: rgba(138,180,248,0.2); border-color: var(--tts-accent); color: var(--tts-accent); }
      .zs-tts-sbtn { border: 1px solid var(--tts-border); background: var(--tts-card); color: var(--tts-text); border-radius: 8px; padding: 6px 11px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; white-space: nowrap; }
      .zs-tts-sbtn:hover { border-color: var(--tts-accent); color: var(--tts-accent); }
      .zs-tts-sbtn.is-sm { padding: 4px 8px; font-size: 11px; }
      .zs-tts-sbtn.is-primary { background: rgba(138,180,248,0.18); border-color: rgba(138,180,248,0.52); color: #8ab4f8; }
      .zs-tts-sbtn.is-danger { color: #f28b82; border-color: rgba(242,139,130,0.4); }
      .zs-tts-box { background: var(--tts-bg); border: 1px solid var(--tts-border); border-radius: 12px; padding: 11px 12px; display: flex; flex-direction: column; gap: 9px; flex-shrink: 0; }
      .zs-tts-box-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; font-weight: 700; color: var(--tts-text); }
      .zs-tts-check-row { display: flex; align-items: flex-start; gap: 8px; padding: 7px 9px; border-radius: 9px; border: 1px solid var(--tts-border); background: var(--tts-card); cursor: pointer; font-size: 12px; }
      .zs-tts-check-sub { font-size: 11px; color: var(--tts-muted); margin-top: 2px; line-height: 1.35; }
      .zs-tts-preset-list { display: flex; flex-direction: column; gap: 6px; }
      .zs-tts-pcard { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--tts-border); background: var(--tts-card); }
      .zs-tts-pcard.is-default { border-color: var(--tts-accent); background: rgba(138,180,248,0.12); }
      .zs-tts-pcard-info { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; }
      .zs-tts-pcard-name { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; flex-wrap: wrap; }
      .zs-tts-pcard-meta { font-size: 11px; color: var(--tts-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-tts-dir-body { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(300px, 0.95fr) minmax(0, 1.35fr); overflow: hidden; }
      .zs-tts-dir-left, .zs-tts-dir-right { display: flex; flex-direction: column; min-height: 0; min-width: 0; overflow-y: auto; padding: 14px 16px 24px; gap: 12px; }
      .zs-tts-dir-left { background: var(--tts-panel); border-right: 1px solid var(--tts-border); }
      .zs-tts-dir-preset-pills { display: flex; flex-wrap: wrap; gap: 5px; }
      .zs-tts-dir-pill { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border-radius: 8px; font-size: 11px; font-weight: 600; border: 1px solid var(--tts-border); background: var(--tts-card); }
      .zs-tts-dir-pill.is-male { border-color: var(--tts-male-bd); color: var(--tts-male-fg); background: var(--tts-male-bg); }
      .zs-tts-dir-pill.is-female { border-color: var(--tts-female-bd); color: var(--tts-female-fg); background: var(--tts-female-bg); }
      .zs-tts-dir-prompt-ta { min-height: 200px; resize: vertical; line-height: 1.42; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
      .zs-tts-dir-preview-ta { min-height: 160px; resize: vertical; line-height: 1.45; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
      .zs-tts-censor-toggle { display: inline-flex; align-items: center; gap: 7px; padding: 6px 10px; border-radius: 9px; border: 1px solid var(--tts-border); background: var(--tts-card); font-size: 12px; font-weight: 600; cursor: pointer; }
      .zs-tts-censor-toggle.is-on { border-color: rgba(129,201,149,0.55); background: rgba(129,201,149,0.14); color: #81c995; }
      /* Bookmarks & Enhanced Chat Search */
      .zs-search-input-wrap { position: relative; display: flex; align-items: center; }
      .zs-search-input-wrap .zs-input { padding-right: 26px; }
      .zs-search-clear { position: absolute; right: 6px; width: 18px; height: 18px; border-radius: 999px; border: none; background: transparent; color: var(--ais-muted, #9aa0a6); cursor: pointer; display: none; align-items: center; justify-content: center; padding: 0; font-size: 14px; line-height: 1; }
      .zs-search-clear.visible { display: inline-flex; }
      .zs-search-clear:hover { background: var(--ais-hover, rgba(255,255,255,0.1)); color: var(--ais-text, #e3e3e3); }
      .zs-search-opts { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 5px; padding: 0 2px; font-size: 11px; color: var(--ais-muted, #9aa0a6); user-select: none; }
      .zs-search-exact-lbl { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; min-width: 0; }
      .zs-search-exact-lbl input { margin: 0; accent-color: var(--ais-accent, #8ab4f8); cursor: pointer; }
      .zs-search-exact-lbl span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .zs-search-case-btn { border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: transparent; color: var(--ais-muted, #9aa0a6); border-radius: 6px; padding: 1px 6px; font: inherit; font-size: 10.5px; font-weight: 700; cursor: pointer; line-height: 1.35; flex-shrink: 0; }
      .zs-search-case-btn:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); color: var(--ais-text, #e3e3e3); }
      .zs-search-case-btn.active { border-color: var(--ais-accent-border, rgba(138,180,248,0.5)); background: var(--ais-accent-dim, rgba(138,180,248,0.18)); color: var(--ais-accent, #8ab4f8); }
      .zs-search-min-hint { font-size: 10.5px; color: #fdd663; opacity: 0.9; white-space: nowrap; display: none; }
      .zs-search-min-hint.visible { display: inline; }
      .zs-chat-nav-item.has-search-sub { flex-direction: column; align-items: stretch; gap: 3px; }
      .zs-chat-nav-top { display: flex; align-items: center; gap: 6px; min-width: 0; width: 100%; }
      .zs-chat-nav-item.has-search-sub .zs-chat-nav-title-row { flex: 1 1 0; min-width: 0; }
      .zs-chat-nav-sub-row { display: flex; align-items: center; gap: 6px; min-width: 0; width: 100%; }
      .zs-chat-nav-sub-row .zs-chat-nav-sub { flex: 1 1 auto; min-width: 0; }
      .zs-chat-hits-btn { flex-shrink: 0; border: 1px solid var(--ais-accent-border, rgba(138,180,248,0.34)); background: var(--ais-accent-dim, rgba(138,180,248,0.14)); color: var(--ais-accent, #8ab4f8); border-radius: 999px; padding: 0 6px; font: inherit; font-size: 10px; font-weight: 600; line-height: 16px; cursor: pointer; white-space: nowrap; }
      .zs-chat-hits-btn:hover { filter: brightness(1.12); }
      .zs-chat-hits-list { flex-shrink: 0; display: flex; flex-direction: column; gap: 2px; margin: 2px 2px 4px 10px; padding: 4px 5px; border-left: 2px solid var(--ais-accent-border, rgba(138,180,248,0.45)); background: color-mix(in srgb, var(--ais-bg, #131314) 55%, transparent); border-radius: 0 8px 8px 0; max-height: 210px; overflow-y: auto; scrollbar-width: thin; }
      .zs-chat-hit-item { flex-shrink: 0; display: flex; align-items: baseline; gap: 5px; width: 100%; text-align: left; border: none; background: transparent; color: var(--ais-text, #e3e3e3); border-radius: 6px; padding: 3px 5px; font: inherit; font-size: 11px; cursor: pointer; min-width: 0; }
      .zs-chat-hit-item:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-chat-hit-role { flex-shrink: 0; font-size: 10px; font-weight: 700; color: var(--ais-accent, #8ab4f8); }
      .zs-chat-hit-role.is-user { color: #81c995; }
      .zs-chat-hit-txt { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ais-muted, #9aa0a6); }
      .zs-chat-hit-txt mark, .zs-chat-nav-title mark, .zs-bm-quote mark { background: rgba(250, 189, 47, 0.34); color: inherit; border-radius: 3px; padding: 0 2px; }
      .zs-chat-hit-cnt { flex-shrink: 0; font-size: 9.5px; color: var(--ais-muted, #9aa0a6); opacity: 0.8; }
      .zs-chat-find-bar { position: absolute; top: 10px; right: 24px; z-index: 35; display: none; align-items: center; gap: 6px; padding: 5px 8px 5px 10px; border-radius: 999px; background: color-mix(in srgb, var(--ais-surface, #1e1f20) 94%, transparent); border: 1px solid var(--ais-border, #3c4043); box-shadow: 0 8px 24px rgba(0,0,0,0.42); backdrop-filter: blur(8px); font-size: 12px; color: var(--ais-text, #e3e3e3); max-width: calc(100% - 48px); }
      .zs-chat-find-bar.visible { display: inline-flex; }
      .zs-chat-find-q { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: var(--ais-accent, #8ab4f8); }
      .zs-chat-find-cnt { font-size: 11px; color: var(--ais-muted, #9aa0a6); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .zs-chat-find-btn { width: 22px; height: 22px; border-radius: 999px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.14)); background: transparent; color: var(--ais-text, #e3e3e3); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 0; font-size: 11px; line-height: 1; }
      .zs-chat-find-btn:hover:not(:disabled) { background: var(--ais-hover, rgba(255,255,255,0.1)); border-color: var(--ais-accent, #8ab4f8); }
      .zs-chat-find-btn:disabled { opacity: 0.35; cursor: not-allowed; }
      mark.zs-find-mark { background: rgba(250, 189, 47, 0.36); color: inherit; border-radius: 3px; padding: 0 1px; box-shadow: 0 0 0 1px rgba(250, 189, 47, 0.32); }
      mark.zs-find-mark.is-current { background: rgba(255, 167, 38, 0.85); color: #111318; box-shadow: 0 0 0 2px rgba(255, 204, 102, 0.95); font-weight: 600; }
      mark.zs-bm-mark { background: rgba(129, 201, 149, 0.42); color: inherit; border-radius: 4px; padding: 0 2px; box-shadow: 0 0 0 2px rgba(129, 201, 149, 0.78); animation: zsBmFlash 1.4s ease-out; }
      @keyframes zsBmFlash { 0% { background: rgba(129, 201, 149, 0.88); color: #111318; } 100% { background: rgba(129, 201, 149, 0.42); color: inherit; } }
      .zs-bm-btn { position: relative; }
      .zs-bm-badge { position: absolute; top: 2px; right: 1px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 999px; background: var(--ais-accent, #8ab4f8); color: #111318; font-size: 9px; font-weight: 800; line-height: 14px; text-align: center; pointer-events: none; display: none; }
      .zs-bm-badge.visible { display: inline-block; }
      .zs-bm-pop { position: fixed; top: 52px; right: 54px; width: min(392px, calc(100vw - 24px)); max-height: calc(100vh - 68px); overflow: hidden; z-index: 2147483647; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; box-shadow: 0 16px 40px rgba(0,0,0,0.52); padding: 12px; display: none; flex-direction: column; gap: 8px; }
      .zs-bm-pop.open { display: flex; }
      .zs-bm-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .zs-bm-head-title { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: var(--ais-text, #e3e3e3); }
      .zs-bm-scope-tabs { display: inline-flex; gap: 3px; padding: 2px; border-radius: 8px; background: var(--ais-bg, #131314); border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); }
      .zs-bm-scope-btn { border: none; background: transparent; color: var(--ais-muted, #9aa0a6); border-radius: 6px; padding: 3px 8px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; }
      .zs-bm-scope-btn.active { background: var(--ais-accent-dim, rgba(138,180,248,0.18)); color: var(--ais-accent, #8ab4f8); }
      .zs-bm-list { flex: 1 1 auto; min-height: 0; max-height: calc(100vh - 190px); overflow-y: auto; display: flex; flex-direction: column; gap: 6px; margin-right: -6px; padding-right: 6px; scrollbar-width: thin; }
      .zs-bm-empty { padding: 18px 10px; text-align: center; font-size: 12px; line-height: 1.45; color: var(--ais-muted, #9aa0a6); }
      .zs-bm-card { position: relative; display: flex; flex-direction: column; gap: 5px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: color-mix(in srgb, var(--ais-bg, #131314) 58%, transparent); cursor: pointer; transition: border-color 0.12s, background-color 0.12s; text-align: left; }
      .zs-bm-card:hover { border-color: var(--ais-accent-border, rgba(138,180,248,0.45)); background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-bm-card-top { display: flex; align-items: center; gap: 5px; min-width: 0; }
      .zs-bm-chat-tag { font-size: 10.5px; font-weight: 600; color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.14)); border: 1px solid var(--ais-accent-border, rgba(138,180,248,0.28)); border-radius: 999px; padding: 1px 7px; max-width: 175px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-bm-role { font-size: 10.5px; font-weight: 600; color: var(--ais-muted, #9aa0a6); flex-shrink: 0; }
      .zs-bm-time { font-size: 10px; color: var(--ais-muted, #9aa0a6); opacity: 0.75; margin-left: auto; flex-shrink: 0; }
      .zs-bm-del { width: 20px; height: 20px; border-radius: 999px; border: none; background: transparent; color: var(--ais-muted, #9aa0a6); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 0; font-size: 14px; line-height: 1; flex-shrink: 0; }
      .zs-bm-del:hover { background: rgba(242,139,130,0.18); color: #f28b82; }
      .zs-bm-quote { font-size: 12px; line-height: 1.4; color: var(--ais-text, #e3e3e3); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
      .zs-bm-sel-pop { position: fixed; z-index: 2147483647; display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); box-shadow: 0 10px 28px rgba(0,0,0,0.48); color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
      .zs-bm-sel-pop:hover { border-color: var(--ais-accent, #8ab4f8); color: var(--ais-accent, #8ab4f8); }
      .zs-act-btn.bm-active { color: #fdd663; background: rgba(253,214,99,0.14); }
      /* Quick Snippets / Composer Inserts */
      .zs-snip-badge { position: absolute; top: -3px; right: -3px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 999px; background: var(--ais-accent, #8ab4f8); color: #111318; font-size: 9px; font-weight: 800; line-height: 14px; text-align: center; pointer-events: none; display: none; box-shadow: 0 1px 4px rgba(0,0,0,0.45); }
      .zs-snip-badge.visible { display: inline-block; }
      .zs-snip-pop { position: fixed; z-index: 2147483647; width: min(404px, calc(100vw - 24px)); max-height: min(470px, calc(100vh - 110px)); overflow: hidden; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); border-radius: 16px; box-shadow: 0 16px 40px rgba(0,0,0,0.56); padding: 12px; display: none; flex-direction: column; gap: 8px; }
      .zs-snip-pop.open { display: flex; }
      .zs-snip-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-shrink: 0; }
      .zs-snip-head-acts { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; }
      .zs-snip-list { flex: 1 1 auto; min-height: 0; max-height: min(320px, calc(100vh - 230px)); overflow-y: auto; display: flex; flex-direction: column; gap: 5px; margin-right: -6px; padding-right: 6px; scrollbar-width: thin; }
      .zs-snip-card { flex-shrink: 0; position: relative; display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--ais-border-soft, rgba(255,255,255,0.1)); background: color-mix(in srgb, var(--ais-bg, #131314) 58%, transparent); cursor: pointer; transition: border-color 0.12s, background-color 0.12s; text-align: left; }
      .zs-snip-card:hover { border-color: var(--ais-accent-border, rgba(138,180,248,0.45)); background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-snip-card-top { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 22px; }
      .zs-snip-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 600; color: var(--ais-text, #e3e3e3); }
      .zs-snip-title mark, .zs-snip-preview mark { background: rgba(250, 189, 47, 0.34); color: inherit; border-radius: 3px; padding: 0 2px; }
      .zs-snip-trail { flex-shrink: 0; display: inline-flex; align-items: center; gap: 4px; }
      .zs-snip-len { font-size: 10px; color: var(--ais-muted, #9aa0a6); opacity: 0.85; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .zs-snip-len.is-huge { color: #fdd663; font-weight: 600; }
      .zs-snip-card .zs-nav-actions { display: none; }
      .zs-snip-card:hover .zs-nav-actions, .zs-snip-card:focus-within .zs-nav-actions, .zs-snip-card.confirming-del .zs-nav-actions { display: flex; }
      .zs-snip-card:hover .zs-snip-len, .zs-snip-card:focus-within .zs-snip-len, .zs-snip-card.confirming-del .zs-snip-len { display: none; }
      .zs-snip-card .zs-nav-act { width: 24px; height: 24px; border-radius: 6px; }
      .zs-snip-preview { font-size: 11.5px; line-height: 1.38; color: var(--ais-muted, #9aa0a6); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
      .zs-snip-foot { font-size: 10.5px; color: var(--ais-muted, #9aa0a6); opacity: 0.78; flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      /* Folders, Stars, Drag&Drop & Move Menu */
      .zs-side-left .zs-side-title { overflow: hidden; text-overflow: ellipsis; }
      .zs-side-left .zs-nav-actions { gap: 2px; }
      .zs-side-left .zs-nav-act { width: 22px; height: 24px; border-radius: 6px; }
      .zs-side-right .zs-nav-actions { gap: 3px; }
      .zs-side-right .zs-nav-act { width: 25px; height: 26px; border-radius: 6px; }
      .zs-folder-wrap { flex-shrink: 0; display: flex; flex-direction: column; gap: 2px; border-radius: 10px; padding: 1px 0; transition: background-color 0.12s, box-shadow 0.12s; }
      .zs-folder-wrap.is-drop-target { background: var(--ais-accent-dim, rgba(138,180,248,0.16)); box-shadow: inset 0 0 0 1.5px var(--ais-accent, #8ab4f8); }
      .zs-folder-head { flex-shrink: 0; display: flex; align-items: center; gap: 5px; padding: 5px 6px 5px 7px; border-radius: 9px; cursor: pointer; border: 1px solid transparent; color: var(--ais-text, #e3e3e3); user-select: none; min-width: 0; transition: background-color 0.12s, border-color 0.12s; }
      .zs-folder-head:hover { background: var(--ais-hover, rgba(255,255,255,0.06)); }
      .zs-folder-head.is-starred { border-color: rgba(253,214,99,0.25); background: rgba(253,214,99,0.06); }
      .zs-folder-arrow { width: 11px; font-size: 10px; color: var(--ais-muted, #9aa0a6); flex-shrink: 0; text-align: center; }
      .zs-folder-ic { display: inline-flex; align-items: center; color: var(--ais-muted, #9aa0a6); flex-shrink: 0; }
      .zs-folder-head.is-starred .zs-folder-ic { color: #fdd663; }
      .zs-folder-name { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; color: var(--ais-text, #e3e3e3); }
      .zs-folder-name mark { background: rgba(250, 189, 47, 0.34); color: inherit; border-radius: 3px; padding: 0 2px; }
      .zs-folder-cnt { font-size: 10.5px; color: var(--ais-muted, #9aa0a6); padding: 0 6px; border-radius: 999px; background: color-mix(in srgb, var(--ais-bg, #131314) 55%, transparent); flex-shrink: 0; font-variant-numeric: tabular-nums; line-height: 18px; }
      .zs-folder-trail { flex-shrink: 0; display: inline-flex; align-items: center; gap: 3px; }
      .zs-folder-head .zs-nav-actions { display: none; }
      .zs-folder-head:hover .zs-nav-actions, .zs-folder-head:focus-within .zs-nav-actions, .zs-folder-head.confirming-del .zs-nav-actions { display: flex; }
      .zs-folder-head:hover .zs-folder-cnt, .zs-folder-head:focus-within .zs-folder-cnt, .zs-folder-head.editing .zs-folder-cnt, .zs-folder-head.confirming-del .zs-folder-cnt { display: none; }
      .zs-folder-body { flex-shrink: 0; display: flex; flex-direction: column; gap: 3px; margin-left: 9px; padding-left: 5px; border-left: 1.5px solid var(--ais-border-soft, rgba(255,255,255,0.12)); }
      .zs-folder-empty { font-size: 11px; color: var(--ais-muted, #9aa0a6); opacity: 0.72; padding: 5px 8px; font-style: italic; }
      .zs-item-star-mark { flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 15px; padding: 0; border: none; background: transparent; color: #fdd663; cursor: pointer; opacity: 0.94; transition: transform 0.12s; }
      .zs-item-star-mark:hover { transform: scale(1.16); }
      .zs-nav-act.is-starred { color: #fdd663 !important; border-color: rgba(253,214,99,0.45) !important; background: rgba(253,214,99,0.14) !important; }
      .zs-chat-nav-item.is-dragging, .zs-prompt-item.is-dragging { opacity: 0.44; }
      .zs-root-drop-zone { flex-shrink: 0; display: none; align-items: center; justify-content: center; gap: 5px; padding: 6px 8px; margin-bottom: 2px; border-radius: 9px; border: 1.5px dashed var(--ais-border-soft, rgba(255,255,255,0.22)); background: color-mix(in srgb, var(--ais-bg, #131314) 62%, transparent); color: var(--ais-muted, #9aa0a6); font-size: 11px; font-weight: 600; text-align: center; transition: border-color 0.12s, background-color 0.12s, color 0.12s; }
      .zs-side-scroll.is-dnd-active.has-source-folder .zs-root-drop-zone { display: flex; }
      .zs-root-drop-zone.is-drop-target { border-color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.16)); color: var(--ais-accent, #8ab4f8); }
      .zs-side-scroll.is-root-drop-target { box-shadow: inset 0 0 0 1.5px var(--ais-accent-border, rgba(138,180,248,0.5)); border-radius: 8px; }
      .zs-move-menu { position: fixed; z-index: 2147483647; min-width: 216px; max-width: 276px; max-height: min(360px, calc(100vh - 20px)); overflow-y: auto; display: flex; flex-direction: column; gap: 2px; padding: 6px; border-radius: 12px; background: var(--ais-surface, #1e1f20); border: 1px solid var(--ais-border, #3c4043); box-shadow: 0 14px 36px rgba(0,0,0,0.58); scrollbar-width: thin; }
      .zs-move-lbl { font-size: 10px; font-weight: 700; color: var(--ais-muted, #9aa0a6); padding: 3px 8px 2px; text-transform: uppercase; letter-spacing: 0.04em; }
      .zs-move-sep { height: 1px; background: var(--ais-border-soft, rgba(255,255,255,0.1)); margin: 3px 4px; flex-shrink: 0; }
      .zs-move-item { display: flex; align-items: center; gap: 7px; width: 100%; text-align: left; padding: 6px 8px; border: none; border-radius: 8px; background: transparent; color: var(--ais-text, #e3e3e3); font: inherit; font-size: 12px; cursor: pointer; min-width: 0; }
      .zs-move-item:hover { background: var(--ais-hover, rgba(255,255,255,0.08)); }
      .zs-move-item.is-current { color: var(--ais-accent, #8ab4f8); background: var(--ais-accent-dim, rgba(138,180,248,0.13)); font-weight: 600; }
      .zs-move-item-txt { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .zs-move-inline-new { display: flex; align-items: center; gap: 4px; padding: 4px 2px 2px; }
      .zs-move-inline-new .zs-chat-rename-in { font-size: 12px; padding: 4px 7px; }
      @media (max-width: 860px) {
        .zs-tts-mob-tabs { display: flex; }
        .zs-tts-body, .zs-tts-dir-body { grid-template-columns: 1fr; }
        .zs-tts-body[data-mob-tab="voices"] .zs-tts-col-presets { display: none; }
        .zs-tts-body[data-mob-tab="presets"] .zs-tts-col-voices { display: none; }
        .zs-tts-dir-body[data-mob-tab="prompts"] .zs-tts-dir-right { display: none; }
        .zs-tts-dir-body[data-mob-tab="editor"] .zs-tts-dir-left { display: none; }
      }

      .zs-side-mob-close { display: none; margin-left: 2px; flex-shrink: 0; }
      @media (max-width: 768px) {
        #__zero_root { height: 100dvh; }
        .zs-side-mob-close { display: inline-flex; }
        .zs-topbar {
          gap: 5px;
          padding: 6px 8px;
          overflow-x: auto;
          scrollbar-width: none;
        }
        .zs-topbar::-webkit-scrollbar { display: none; }
        .zs-brand-text { display: none; }
        .zs-acct-btn { max-width: 112px; padding: 0 6px 0 4px; gap: 4px; }
        .zs-acct-lbl { max-width: 58px; }
        .zs-title-wrap {
          flex: 1 1 56px;
          width: auto;
          min-width: 56px;
          max-width: none;
        }
        .zs-brand-badge,
        .zs-status-pill { display: none; }
        .zs-side-left,
        .zs-side-right {
          position: fixed;
          top: 48px;
          bottom: 0;
          z-index: 60;
          width: min(86vw, 320px);
          max-width: 86vw;
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.55);
        }
        .zs-side-left { left: 0; }
        .zs-side-right { right: 0; }
        .zs-chat-column { padding-left: 8px; padding-right: 8px; }
        .zs-composer-wrap { padding: 6px 8px calc(8px + env(safe-area-inset-bottom, 0px)); }
        .zs-turn { padding: 10px 12px; border-radius: 12px; }
        .zs-icon-btn,
        .zs-stt-btn,
        .zs-composer-circle-btn {
          min-width: 36px;
          min-height: 36px;
        }
        .zs-img-pop,
        .zs-move-menu { max-width: calc(100vw - 16px); }
        .zs-prompt-modal {
          width: calc(100vw - 12px);
          height: calc(100dvh - 12px);
          padding: 12px;
        }
      }
      @media (max-width: 640px) {
        .zs-minimap { display: none !important; }
      }
    `;
    root.appendChild(st);
    return true;
  }

  if (!injectBaseStyles()) {
    const cssMo = new MutationObserver(() => {
      if (injectBaseStyles()) cssMo.disconnect();
    });
    cssMo.observe(document, { childList: true, subtree: true });
  }

  function getAllThemes() {
    const prefs = Z.db?.store?.prefs;
    const custom = (prefs && prefs.customThemes && typeof prefs.customThemes === 'object') ? prefs.customThemes : {};
    const overrides = (prefs && prefs.themeOverrides && typeof prefs.themeOverrides === 'object') ? prefs.themeOverrides : {};
    const result = {};
    for (const [id, base] of Object.entries(TM_PRESETS)) {
      const ov = overrides[id];
      result[id] = ov && typeof ov === 'object'
        ? { ...base, ...ov, builtin: true, isModified: true }
        : { ...base, builtin: true, isModified: false };
    }
    for (const [id, ct] of Object.entries(custom)) {
      if (!ct || typeof ct !== 'object') continue;
      result[id] = {
        ...TM_PRESETS.default,
        ...ct,
        builtin: false,
        isCustom: true,
        isModified: false,
      };
    }
    return result;
  }

  function getEffectiveTheme(themeId) {
    const all = getAllThemes();
    return all[themeId] || all.default || TM_PRESETS.default;
  }

  let lastLayoutSig = '';

  function applyThemeAndLayout(opts = {}) {
    const rootEl = document.getElementById('__zero_root');
    const prefs = Z.db?.store?.prefs;
    if (!rootEl || !prefs) return;
    const colorsOnly = Boolean(opts && opts.colorsOnly);

    const st = !colorsOnly ? document.getElementById('__zero_css') : null;
    if (st && document.documentElement && st.parentNode !== document.documentElement && document.body) {
      document.documentElement.appendChild(st);
    }
    const t = getEffectiveTheme(prefs.themeId);
    const rawAlpha = t.borderAlpha !== undefined && t.borderAlpha !== null ? Number(t.borderAlpha) : 75;
    const ba = Math.max(0, Math.min(100, Number.isFinite(rawAlpha) ? rawAlpha : 75)) / 100;
    const ink = t.isDark ? '#111318' : '#ffffff';
    const [r, g, b] = hexToRgb(t.text);

    rootEl.classList.toggle('is-light', !t.isDark);
    rootEl.style.setProperty('--ais-scheme', t.isDark ? 'dark' : 'light');
    rootEl.style.setProperty('--ais-bg', t.bg);
    rootEl.style.setProperty('--ais-surface', t.surface);
    rootEl.style.setProperty('--ais-sidebar', t.sidebar || t.surface);
    rootEl.style.setProperty('--ais-user-bubble', t.userBubble);
    rootEl.style.setProperty('--ais-text', t.text);
    rootEl.style.setProperty('--ais-muted', t.muted);
    rootEl.style.setProperty('--ais-accent', t.accent);
    rootEl.style.setProperty('--ais-ink', ink);
    rootEl.style.setProperty('--ais-accent-dim', hexToRgba(t.accent, 0.16));
    rootEl.style.setProperty('--ais-accent-border', hexToRgba(t.accent, 0.38));
    rootEl.style.setProperty('--ais-border', hexToRgba(t.border, ba));
    rootEl.style.setProperty('--ais-border-soft', hexToRgba(t.border, ba * 0.55));
    rootEl.style.setProperty('--ais-hover', `rgba(${r}, ${g}, ${b}, ${t.isDark ? 0.08 : 0.06})`);

    const clampOp = (v, def = 100) => {
      if (v === undefined || v === null || v === '') return def;
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : def;
    };
    const opUser = prefs.bgOpUser !== undefined ? clampOp(prefs.bgOpUser, 85) : (prefs.bgTransUser ? 0 : 85);
    const opModel = prefs.bgOpModel !== undefined ? clampOp(prefs.bgOpModel, 90) : (prefs.bgTransModel ? 0 : 90);
    const opThoughts = prefs.bgOpThoughts !== undefined ? clampOp(prefs.bgOpThoughts, 70) : (prefs.bgTransThoughts ? 0 : 70);
    const opCode = prefs.bgOpCode !== undefined ? clampOp(prefs.bgOpCode, 100) : (prefs.bgTransCode ? 0 : 100);
    const opComposer = clampOp(prefs.bgOpComposer, 90);
    const opSidebars = clampOp(prefs.bgOpSidebars, 75);
    const opTopbar = clampOp(prefs.bgOpTopbar, 75);

    const bgLayer = Z.uiRefs?.chatBgLayer || rootEl.querySelector('.zs-chat-bg-layer');
    rootEl.style.setProperty('--ais-op-user', `${opUser}%`);
    rootEl.style.setProperty('--ais-op-model', `${opModel}%`);
    rootEl.style.setProperty('--ais-op-thoughts', `${opThoughts}%`);
    rootEl.style.setProperty('--ais-op-code', `${opCode}%`);
    rootEl.style.setProperty('--ais-op-composer', `${opComposer}%`);
    rootEl.style.setProperty('--ais-op-sidebars', `${opSidebars}%`);
    rootEl.style.setProperty('--ais-op-topbar', `${opTopbar}%`);
    rootEl.style.setProperty('--ais-bg-ambient-bright', t.isDark ? '0.92' : '0.98');
    rootEl.classList.toggle('zs-th-translucent', opThoughts < 100);
    rootEl.classList.toggle('zs-code-translucent', opCode < 100);

    if (colorsOnly) {
      if (bgLayer && bgLayer.classList.contains('active')) {
        const blurPx = Math.max(0, Math.min(40, Number(prefs.chatBgBlurPx) || 0));
        const opacityPct = Math.max(5, Math.min(100, prefs.chatBgOpacity !== undefined ? Number(prefs.chatBgOpacity) : 80));
        bgLayer.style.setProperty('--ais-chat-bg-blur', `${blurPx}px`);
        bgLayer.style.setProperty('--ais-bg-blur-scale', blurPx > 0 ? Math.min(0.16, blurPx / 260).toFixed(4) : '0');
        bgLayer.style.setProperty('--ais-chat-bg-opacity', (opacityPct / 100).toFixed(2));
      }
      return;
    }

    const maxW = Number(prefs.chatMaxWidthPx) || 1000;
    const uFs = Number(prefs.userFontSizePx) || 14;
    const mFs = Number(prefs.modelFontSizePx) || 14;
    const cFs = Number(prefs.codeFontSizePx) || 13;
    const tFs = Number(prefs.thoughtFontSizePx) || 12.5;
    const pFs = Number(prefs.previewFontSizePx) || 12;
    const compFs = Number(prefs.composerFontSizePx) || 14;
    const tGap = Math.max(6, Number(prefs.turnGapPx) || 6);
    const scrollW = Math.max(4, Math.min(24, Number(prefs.scrollbarWidthPx) || 6));
    const wrapLines = prefs.codeWrapLines !== false;

    rootEl.style.setProperty('--ais-chat-max-w', maxW >= 1800 ? '100%' : `${maxW}px`);
    rootEl.style.setProperty('--ais-user-fs', `${uFs}px`);
    rootEl.style.setProperty('--ais-model-fs', `${mFs}px`);
    rootEl.style.setProperty('--ais-code-fs', `${cFs}px`);
    rootEl.style.setProperty('--ais-thought-fs', `${tFs}px`);
    rootEl.style.setProperty('--ais-preview-fs', `${pFs}px`);
    rootEl.style.setProperty('--ais-composer-fs', `${compFs}px`);
    rootEl.style.setProperty('--ais-turn-gap', `${tGap}px`);
    rootEl.style.setProperty('--ais-scroll-w', `${scrollW}px`);
    rootEl.style.setProperty('--ais-scroll-ed-w', `${scrollW + 1}px`);
    rootEl.classList.toggle('zs-code-wrap', wrapLines);

    const ta = document.getElementById('__zero_composer_ta');
    if (ta) Z.dom.autoResize?.(ta, 18, 210);

    const bgIdToUse = Z.db?.getEffectiveChatBgId
      ? Z.db.getEffectiveChatBgId()
      : (prefs.chatBgId !== undefined ? prefs.chatBgId : (Z.builtinBgs?.DEFAULT_BG_ID || ''));
    const bgUrl = bgIdToUse ? (Z.db?.getChatBgUrl?.(bgIdToUse) || '') : '';
    rootEl.classList.toggle('zs-has-chat-bg', Boolean(bgUrl));
    rootEl.classList.remove('zs-bg-mode-cover');

    if (bgLayer) {
      const blurPx = Math.max(0, Math.min(40, Number(prefs.chatBgBlurPx) || 0));
      const opacityPct = Math.max(5, Math.min(100, prefs.chatBgOpacity !== undefined ? Number(prefs.chatBgOpacity) : 80));
      const ambientEl = bgLayer.querySelector('.zs-chat-bg-ambient') || bgLayer;
      const focusImg = bgLayer.querySelector('.zs-chat-bg-focus');
      if (bgUrl) {
        const safeBgUrl = /^(https?:|data:image\/|blob:)/i.test(bgUrl) ? bgUrl.replace(/[\\"\n\r]/g, (m) => `\\${m}`) : "";
        const cssUrl = safeBgUrl ? `url("${safeBgUrl}")` : "none";
        if (ambientEl.style.backgroundImage !== cssUrl) ambientEl.style.backgroundImage = cssUrl;
        if (focusImg) {
          if (focusImg.getAttribute('src') !== bgUrl) {
            const bMeta = Z.builtinBgs?.get?.(bgIdToUse);
            if (bMeta?.width && bMeta?.height) {
              focusImg.dataset.natW = String(bMeta.width);
              focusImg.dataset.natH = String(bMeta.height);
            } else {
              delete focusImg.dataset.natW;
              delete focusImg.dataset.natH;
            }
            if (!focusImg.__zsLoadHooked) {
              focusImg.__zsLoadHooked = true;
              focusImg.addEventListener('load', syncBgFocusLayout);
            }
            focusImg.src = bgUrl;
          }
        }
        bgLayer.style.setProperty('--ais-chat-bg-blur', `${blurPx}px`);
        bgLayer.style.setProperty('--ais-bg-blur-scale', blurPx > 0 ? Math.min(0.16, blurPx / 260).toFixed(4) : '0');
        bgLayer.style.setProperty('--ais-chat-bg-opacity', (opacityPct / 100).toFixed(2));
        bgLayer.classList.add('active');
        ensureBgResizeWatch(rootEl);
        syncBgFocusLayout();
      } else {
        bgLayer.classList.remove('active');
        ambientEl.style.backgroundImage = '';
        if (focusImg && focusImg.hasAttribute('src')) focusImg.removeAttribute('src');
      }
    }

    const nextLayoutSig = `${maxW}|${uFs}|${mFs}|${cFs}|${tFs}|${pFs}|${compFs}|${tGap}|${scrollW}|${wrapLines ? 1 : 0}`;
    const layoutChanged = !lastLayoutSig || lastLayoutSig !== nextLayoutSig;
    lastLayoutSig = nextLayoutSig;
    if (Z.db?.store?.ready) saveBootPrefsSync(prefs);
    Z.emit('theme:changed', { ...prefs, _layoutChanged: layoutChanged });
  }

  let bgResizeObs = null;
  function syncBgFocusLayout() {
    const rootEl = document.getElementById('__zero_root');
    const bgLayer = Z.uiRefs?.chatBgLayer || rootEl?.querySelector('.zs-chat-bg-layer');
    if (!rootEl || !bgLayer || !bgLayer.classList.contains('active')) return;
    const focusImg = bgLayer.querySelector('.zs-chat-bg-focus');
    if (!focusImg) return;
    const rRect = rootEl.getBoundingClientRect();
    const mainEl = Z.uiRefs?.chatCol?.closest('.zs-main') || rootEl.querySelector('.zs-main');
    const mRect = mainEl ? mainEl.getBoundingClientRect() : rRect;
    const offsetX = mRect.width > 0 ? Math.round((mRect.left + mRect.width / 2) - (rRect.left + rRect.width / 2)) : 0;
    bgLayer.style.setProperty('--ais-bg-offset-x', `${offsetX}px`);

    const natW = focusImg.naturalWidth || Number(focusImg.dataset.natW) || 0;
    const natH = focusImg.naturalHeight || Number(focusImg.dataset.natH) || 0;
    if (natW > 0 && natH > 0 && rRect.height > 0 && rRect.width > 0) {
      const imgAspect = natW / natH;
      const boxAspect = rRect.width / rRect.height;
      const isPillar = boxAspect >= imgAspect;
      focusImg.classList.toggle('is-pillarbox', isPillar);
      focusImg.classList.toggle('is-letterbox', !isPillar);
    } else {
      focusImg.classList.add('is-pillarbox');
      focusImg.classList.remove('is-letterbox');
    }
  }

  function ensureBgResizeWatch(rootEl) {
    if (!rootEl || rootEl.__zsBgWatch) return;
    rootEl.__zsBgWatch = true;
    if (typeof ResizeObserver === 'function') {
      bgResizeObs = new ResizeObserver(() => syncBgFocusLayout());
      bgResizeObs.observe(rootEl);
      const mainEl = rootEl.querySelector('.zs-main');
      if (mainEl) bgResizeObs.observe(mainEl);
    } else {
      window.addEventListener('resize', syncBgFocusLayout, { passive: true });
    }
  }

  Z.themes = { presets: TM_PRESETS, getAllThemes, getEffectiveTheme, injectBaseStyles, applyThemeAndLayout, syncBgFocusLayout, loadBootPrefsSync, saveBootPrefsSync };
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 01_css_themes.js <<<<<<<<<<<<<<<<<<<<


