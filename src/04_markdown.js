// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 04_markdown.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 04: MARKDOWN, КОД-БЛОКИ С ПОДСВЕТКОЙ И МЫСЛИ (TrustedHTML-safe DOM) === */
(() => {
  'use strict';

  const Z = window.__aisZero;
  if (!Z || !Z.registerModule('04_markdown', { name: 'Markdown, Code Blocks & Thoughts' })) return;

  const { h, makeSvg, ICONS } = Z.dom;

  function parseMarkdownBlocks(rawMd) {
    const blocks = [];
    const md = String(rawMd || '').replace(/\r\n?/g, '\n');
    if (!md) return blocks;
    const fenceRe = /^(`{3,}|~{3,})([^\n`]*)\n([\s\S]*?)^\1[ \t]*$/gm;
    let lastIdx = 0;
    let match;
    while ((match = fenceRe.exec(md)) !== null) {
      if (match.index > lastIdx) blocks.push({ type: 'prose', content: md.slice(lastIdx, match.index) });
      blocks.push({ type: 'code', lang: (match[2] || '').trim(), content: match[3] || '' });
      lastIdx = fenceRe.lastIndex;
    }
    const tail = md.slice(lastIdx);
    if (tail) {
      const openFence = tail.match(/(?:^|\n)(`{3,}|~{3,})([^\n`]*)\n([\s\S]*)$/);
      if (openFence && openFence.index !== undefined) {
        const fenceOffset = tail.indexOf(openFence[1], openFence.index);
        if (fenceOffset > 0) blocks.push({ type: 'prose', content: tail.slice(0, fenceOffset) });
        blocks.push({ type: 'code', lang: (openFence[2] || '').trim(), content: openFence[3] || '' });
      } else {
        blocks.push({ type: 'prose', content: tail });
      }
    }
    return blocks;
  }

  const MATH_NS = 'http://www.w3.org/1998/Math/MathML';
  const mEl = (tag, attrs = null, ...children) => {
    const node = document.createElementNS(MATH_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined && v !== false) node.setAttribute(k, String(v));
      }
    }
    for (const c of children) {
      if (c === null || c === undefined || c === false) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  };

  const TEX_GREEK_LOWER = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε',
    zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
    varkappa: 'ϰ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο',
    pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς',
    tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  };
  const TEX_GREEK_UPPER = {
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ',
    Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  };
  const TEX_MISC_MI = {
    infty: '∞', partial: '∂', nabla: '∇', hbar: 'ℏ', hslash: 'ℏ', ell: 'ℓ',
    Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', beth: 'ℶ', wp: '℘',
    emptyset: '∅', varnothing: '∅', angle: '∠', measuredangle: '∡',
    triangle: '△', square: '□', Blacksquare: '■', lozenge: '◊',
    imath: 'ı', jmath: 'ȷ',
    dots: '…', ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
    prime: '′', backprime: '‵',
  };
  const TEX_OPS = {
    pm: '±', mp: '∓', times: '×', div: '÷', cdot: '⋅', ast: '∗', star: '⋆',
    circ: '∘', bullet: '•', oplus: '⊕', ominus: '⊖', otimes: '⊗', oslash: '⊘', odot: '⊙',
    cap: '∩', cup: '∪', uplus: '⊎', sqcap: '⊓', sqcup: '⊔', setminus: '∖', smallsetminus: '∖',
    wedge: '∧', land: '∧', vee: '∨', lor: '∨', lnot: '¬', neg: '¬',
    le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
    approx: '≈', equiv: '≡', cong: '≅', sim: '∼', simeq: '≃', asymp: '≍', propto: '∝',
    ll: '≪', gg: '≫', prec: '≺', succ: '≻', preceq: '⪯', succeq: '⪰',
    subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', nsubset: '⊄',
    in: '∈', notin: '∉', ni: '∋', owns: '∋',
    forall: '∀', exists: '∃', nexists: '∄', bot: '⊥', top: '⊤',
    vdash: '⊢', dashv: '⊣', models: '⊨', perp: '⊥', parallel: '∥', mid: '∣', nmid: '∤',
    to: '→', rightarrow: '→', gets: '←', leftarrow: '←', leftrightarrow: '↔',
    Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⟺', implies: '⟹', impliedby: '⟸',
    longrightarrow: '⟶', longleftarrow: '⟵', longleftrightarrow: '⟷',
    mapsto: '↦', longmapsto: '⟼', hookrightarrow: '↪', hookleftarrow: '↩',
    uparrow: '↑', downarrow: '↓', updownarrow: '↕', nearrow: '↗', searrow: '↘', swarrow: '↙', nwarrow: '↖',
    therefore: '∴', because: '∵', colon: ':',
    langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
    vert: '|', Vert: '‖', lbrace: '{', rbrace: '}',
  };
  const TEX_BIG_OPS = {
    sum: '∑', prod: '∏', coprod: '∐',
    int: '∫', iint: '∬', iiint: '∭', oint: '∮',
    bigcup: '⋃', bigcap: '⋂', bigvee: '⋁', bigwedge: '⋀',
    bigoplus: '⨁', bigotimes: '⨂', bigsqcup: '⨆', bigodot: '⨀',
  };
  const TEX_INTEGRAL_SET = new Set(['int', 'iint', 'iiint', 'oint']);
  const TEX_LIMIT_WORDS = new Set(['lim', 'limsup', 'liminf', 'sup', 'inf', 'max', 'min', 'argmax', 'argmin', 'det', 'Pr', 'gcd']);
  const TEX_FUNC_WORDS = new Set([
    'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan',
    'sinh', 'cosh', 'tanh', 'coth', 'log', 'ln', 'lg', 'exp',
    'dim', 'ker', 'hom', 'deg', 'mod', 'bmod', 'tr', 'rank', 'sgn', 'arg', 'lcm',
  ]);
  const TEX_SPACES = {
    ',': '0.167em', ':': '0.222em', '>': '0.222em', ';': '0.278em', '!': '-0.167em',
    ' ': '0.28em', thinspace: '0.167em', medspace: '0.222em', thickspace: '0.278em',
    enspace: '0.5em', quad: '1em', qquad: '2em',
  };
  const TEX_ACCENTS = {
    hat: '^', widehat: '^', tilde: '~', widetilde: '~', bar: '‾',
    vec: '→', overrightarrow: '→', overleftarrow: '←', dot: '˙', ddot: '¨', breve: '˘', check: 'ˇ',
  };
  const TEX_BB_MAP = {
    A: '𝔸', B: '𝔹', C: 'ℂ', D: '𝔻', E: '𝔼', F: '𝔽', G: '𝔾', H: 'ℍ', I: '𝕀', J: '𝕁',
    K: '𝕂', L: '𝕃', M: '𝕄', N: 'ℕ', O: '𝕆', P: 'ℙ', Q: 'ℚ', R: 'ℝ', S: '𝕊', T: '𝕋',
    U: '𝕌', V: '𝕍', W: '𝕎', X: '𝕏', Y: '𝕐', Z: 'ℤ',
  };
  const TEX_CAL_MAP = {
    A: '𝒜', B: 'ℬ', C: '𝒞', D: '𝒟', E: 'ℰ', F: 'ℱ', G: '𝒢', H: 'ℋ', I: 'ℐ', J: '𝒥',
    K: '𝒦', L: 'ℒ', M: 'ℳ', N: '𝒩', O: '𝒪', P: '𝒫', Q: '𝒬', R: 'ℛ', S: '𝒮', T: '𝒯',
    U: '𝒰', V: '𝒱', W: '𝒲', X: '𝒳', Y: '𝒴', Z: '𝒵',
  };
  const TEX_FRAK_MAP = {
    A: '𝔄', B: '𝔅', C: 'ℭ', D: '𝔇', E: '𝔈', F: '𝔉', G: '𝔊', H: 'ℌ', I: 'ℑ', J: '𝔍',
    K: '𝔎', L: '𝔏', M: '𝔐', N: '𝔑', O: '𝔒', P: '𝔓', Q: '𝔔', R: 'ℜ', S: '𝔖', T: '𝔗',
    U: '𝔘', V: '𝔙', W: '𝔚', X: '𝔛', Y: '𝔜', Z: 'ℨ',
  };
  const TEX_STYLE_CLS = {
    mathbf: 'zs-math-bf', boldsymbol: 'zs-math-bm', bm: 'zs-math-bm',
    mathrm: 'zs-math-rm', mathsf: 'zs-math-sf', mathtt: 'zs-math-tt',
  };
  const TEX_ENV_DELIMS = {
    matrix: ['', ''], smallmatrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'],
    Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''],
  };
  const TEX_STYLES = {
    mathbb: 'double-struck', mathcal: 'script', mathscr: 'script',
    mathbf: 'bold', boldsymbol: 'bold', bm: 'bold',
    mathrm: 'normal', mathit: 'italic', mathsf: 'sans-serif', mathtt: 'monospace', mathfrak: 'fraktur',
  };

  function renderTeXToMathML(texRaw, displayMode = false) {
    const src = String(texRaw || '').trim();
    const fallbackEl = () => h('span', { className: 'zs-math-fallback', textContent: src });
    if (!src) return h('span', { textContent: '' });

    try {
      // Чистый, самодостаточный рекурсивный компилятор без глобального состояния src/i:
      let curSrc = src;
      let curLen = src.length;
      let curPos = 0;

      function compileTokens(chunkSrc, ctx) {
        const prevSrc = curSrc;
        const prevLen = curLen;
        const prevPos = curPos;
        curSrc = chunkSrc;
        curLen = chunkSrc.length;
        curPos = 0;
        const items = [];
        let overSplitIdx = -1;

        while (true) {
          while (curPos < curLen && /\s/.test(curSrc[curPos])) curPos++;
          if (curPos >= curLen) break;

          if (curSrc.startsWith('\\over', curPos) && !/[A-Za-z]/.test(curSrc[curPos + 5] || '')) {
            curPos += 5;
            overSplitIdx = items.length;
            continue;
          }

          let base = parseOneAtom(ctx);
          if (!base) continue;

          // Приклеиваем штрихи, ^, _, \limits, \nolimits к base
          let forceLimits = ctx.isDisplay ? 'auto' : 'off';
          let subNode = null;
          let supNode = null;
          let primes = '';

          while (true) {
            while (curPos < curLen && /\s/.test(curSrc[curPos])) curPos++;
            if (curPos >= curLen) break;
            if (curSrc[curPos] === "'") {
              primes += '′';
              curPos++;
              continue;
            }
            if (curSrc.startsWith('\\limits', curPos) && !/[A-Za-z]/.test(curSrc[curPos + 7] || '')) {
              forceLimits = 'on';
              curPos += 7;
              continue;
            }
            if (curSrc.startsWith('\\nolimits', curPos) && !/[A-Za-z]/.test(curSrc[curPos + 9] || '')) {
              forceLimits = 'off';
              curPos += 9;
              continue;
            }
            if (curSrc[curPos] === '_' && !subNode) {
              curPos++;
              subNode = parseScriptArg(ctx);
              continue;
            }
            if (curSrc[curPos] === '^' && !supNode) {
              curPos++;
              supNode = parseScriptArg(ctx);
              continue;
            }
            break;
          }

          if (primes) {
            const pMo = mEl('mo', null, primes);
            supNode = supNode ? mEl('mrow', null, pMo, supNode) : pMo;
          }

          if (subNode || supNode) {
            const useUnderOver = Boolean(base._zsLimitCapable) && (forceLimits === 'on' || (forceLimits === 'auto' && ctx.isDisplay));
            if (subNode && supNode) {
              base = mEl(useUnderOver ? 'munderover' : 'msubsup', null, base, subNode, supNode);
            } else if (subNode) {
              base = mEl(useUnderOver ? 'munder' : 'msub', null, base, subNode);
            } else {
              base = mEl(useUnderOver ? 'mover' : 'msup', null, base, supNode);
            }
          }
          items.push(base);
        }

        curSrc = prevSrc;
        curLen = prevLen;
        curPos = prevPos;

        if (overSplitIdx >= 0) {
          const left = items.slice(0, overSplitIdx);
          const right = items.slice(overSplitIdx);
          return [mEl('mfrac', null,
            left.length === 1 ? left[0] : mEl('mrow', null, ...left),
            right.length === 1 ? right[0] : mEl('mrow', null, ...right)
          )];
        }
        return items;
      }

      const skipW = () => { while (curPos < curLen && /\s/.test(curSrc[curPos])) curPos++; };
      const readGrp = (allowSingle = true) => {
        skipW();
        if (curPos >= curLen) return '';
        if (curSrc[curPos] !== '{') {
          if (!allowSingle) return '';
          if (curSrc[curPos] === '\\') {
            const m = curSrc.slice(curPos).match(/^\\([A-Za-z]+|[^A-Za-z])/);
            if (m) { curPos += m[0].length; return m[0]; }
          }
          return curSrc[curPos++];
        }
        curPos++;
        let depth = 1;
        const st = curPos;
        while (curPos < curLen && depth > 0) {
          const ch = curSrc[curPos];
          if (ch === '\\' && curPos + 1 < curLen) { curPos += 2; continue; }
          if (ch === '{') depth++;
          else if (ch === '}') depth--;
          if (depth > 0) curPos++;
        }
        const res = curSrc.slice(st, curPos);
        if (curPos < curLen && curSrc[curPos] === '}') curPos++;
        return res;
      };
      const readDelim = () => {
        skipW();
        if (curPos >= curLen) return '';
        if (curSrc[curPos] === '\\') {
          curPos++;
          if (curPos >= curLen) return '';
          if (/[A-Za-z]/.test(curSrc[curPos])) {
            const st = curPos;
            while (curPos < curLen && /[A-Za-z]/.test(curSrc[curPos])) curPos++;
            const cmd = curSrc.slice(st, curPos);
            return TEX_OPS[cmd] || cmd;
          }
          return curSrc[curPos++];
        }
        const ch = curSrc[curPos++];
        return ch === '.' ? '' : ch;
      };
      const readCmd = () => {
        if (curPos >= curLen) return '';
        if (/[A-Za-z]/.test(curSrc[curPos])) {
          const st = curPos;
          while (curPos < curLen && /[A-Za-z]/.test(curSrc[curPos])) curPos++;
          if (curPos < curLen && curSrc[curPos] === '*') curPos++;
          return curSrc.slice(st, curPos);
        }
        return curSrc[curPos++];
      };

      const parseScriptArg = (ctx) => {
        skipW();
        if (curPos >= curLen) return mEl('mi', null, '');
        if (curSrc[curPos] === '{') {
          const kids = compileTokens(readGrp(false), ctx);
          return kids.length === 1 ? kids[0] : mEl('mrow', null, ...kids);
        }
        const atom = parseOneAtom(ctx);
        return atom || mEl('mi', null, '');
      };

      const parseOneAtom = (ctx) => {
        skipW();
        if (curPos >= curLen) return null;
        const ch = curSrc[curPos];

        if (ch === '{') {
          const kids = compileTokens(readGrp(false), ctx);
          return kids.length === 1 ? kids[0] : mEl('mrow', null, ...kids);
        }

        if (ch === '\\') {
          curPos++;
          const cmd = readCmd();
          if (!cmd) return null;

          if (cmd === 'left') {
            const openD = readDelim();
            let depth = 1;
            const st = curPos;
            let endPos = curLen;
            while (curPos < curLen && depth > 0) {
              if (curSrc[curPos] === '\\') {
                const cmdPos = curPos;
                curPos++;
                const innerCmd = readCmd();
                if (innerCmd === 'left') depth++;
                else if (innerCmd === 'right') {
                  depth--;
                  if (depth === 0) { endPos = cmdPos; break; }
                }
                continue;
              }
              curPos++;
            }
            const innerSrc = curSrc.slice(st, endPos);
            const closeD = depth === 0 ? readDelim() : '';
            const kids = compileTokens(innerSrc, ctx);
            const row = mEl('mrow');
            if (openD) row.appendChild(mEl('mo', { stretchy: 'true' }, openD));
            for (const k of kids) row.appendChild(k);
            if (closeD) row.appendChild(mEl('mo', { stretchy: 'true' }, closeD));
            return row;
          }

          if (cmd === 'right' || cmd === 'limits' || cmd === 'nolimits' || cmd === 'displaystyle' || cmd === 'textstyle' || cmd === 'scriptstyle') {
            return null;
          }

          if (cmd === 'bigl' || cmd === 'bigr' || cmd === 'Bigl' || cmd === 'Bigr' || cmd === 'biggl' || cmd === 'biggr' || cmd === 'big' || cmd === 'Big' || cmd === 'bigg' || cmd === 'Bigg') {
            const d = readDelim();
            return d ? mEl('mo', { stretchy: 'false' }, d) : null;
          }

          if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac' || cmd === 'cfrac') {
            const subCtx = { ...ctx, isDisplay: cmd === 'dfrac' ? true : (cmd === 'tfrac' ? false : ctx.isDisplay) };
            const num = compileTokens(readGrp(true), subCtx);
            const den = compileTokens(readGrp(true), subCtx);
            return mEl('mfrac', null,
              num.length === 1 ? num[0] : mEl('mrow', null, ...num),
              den.length === 1 ? den[0] : mEl('mrow', null, ...den)
            );
          }

          if (cmd === 'binom' || cmd === 'dbinom' || cmd === 'tbinom') {
            const top = compileTokens(readGrp(true), ctx);
            const bot = compileTokens(readGrp(true), ctx);
            return mEl('mrow', null,
              mEl('mo', { stretchy: 'true' }, '('),
              mEl('mfrac', { linethickness: '0' },
                top.length === 1 ? top[0] : mEl('mrow', null, ...top),
                bot.length === 1 ? bot[0] : mEl('mrow', null, ...bot)
              ),
              mEl('mo', { stretchy: 'true' }, ')')
            );
          }

          if (cmd === 'sqrt') {
            skipW();
            let idxNodes = null;
            if (curPos < curLen && curSrc[curPos] === '[') {
              curPos++;
              const st = curPos;
              let br = 1;
              while (curPos < curLen && br > 0) {
                if (curSrc[curPos] === '\\' && curPos + 1 < curLen) { curPos += 2; continue; }
                if (curSrc[curPos] === '[') br++;
                else if (curSrc[curPos] === ']') br--;
                if (br > 0) curPos++;
              }
              const degSrc = curSrc.slice(st, curPos);
              if (curPos < curLen && curSrc[curPos] === ']') curPos++;
              idxNodes = compileTokens(degSrc, ctx);
            }
            const bodyKids = compileTokens(readGrp(true), ctx);
            const baseNode = bodyKids.length === 1 ? bodyKids[0] : mEl('mrow', null, ...bodyKids);
            if (idxNodes) {
              const idxNode = idxNodes.length === 1 ? idxNodes[0] : mEl('mrow', null, ...idxNodes);
              return mEl('mroot', null, baseNode, idxNode);
            }
            return mEl('msqrt', null, baseNode);
          }

          if (cmd === 'text' || cmd === 'textrm' || cmd === 'textbf' || cmd === 'textit' || cmd === 'textsf' || cmd === 'texttt' || cmd === 'mbox' || cmd === 'hbox') {
            const rawTxt = readGrp(true);
            const attrs = cmd === 'textbf' ? { fontweight: 'bold' } : (cmd === 'textit' ? { fontstyle: 'italic' } : null);
            return mEl('mtext', attrs, rawTxt);
          }

          if (cmd === 'operatorname' || cmd === 'operatorname*') {
            const rawOp = readGrp(true);
            const node = mEl('mi', { mathvariant: 'normal' }, rawOp);
            if (cmd === 'operatorname*') node._zsLimitCapable = true;
            return node;
          }

          if (TEX_STYLES[cmd]) {
            const rawArg = readGrp(true);
            const uniMap = cmd === 'mathbb' ? TEX_BB_MAP : (cmd === 'mathcal' || cmd === 'mathscr' ? TEX_CAL_MAP : (cmd === 'mathfrak' ? TEX_FRAK_MAP : null));
            if (uniMap) {
              const mapped = rawArg.replace(/[A-Z]/g, ch2 => uniMap[ch2] || ch2);
              if (mapped !== rawArg && /^[A-Z\u{1D400}-\u{1D7FF}\u2100-\u214F\s]+$/u.test(mapped)) {
                return mEl('mi', { mathvariant: 'normal' }, mapped.trim());
              }
            }
            const kids = compileTokens(rawArg, { ...ctx, variant: TEX_STYLES[cmd] });
            const cls = TEX_STYLE_CLS[cmd];
            if (cls) return mEl('mrow', { class: cls }, ...kids);
            return kids.length === 1 ? kids[0] : mEl('mrow', null, ...kids);
          }

          if (cmd === 'overline') {
            return mEl('mrow', { class: 'zs-math-overline' }, ...compileTokens(readGrp(true), ctx));
          }

          if (TEX_ACCENTS[cmd]) {
            const kids = compileTokens(readGrp(true), ctx);
            const baseNode = kids.length === 1 ? kids[0] : mEl('mrow', null, ...kids);
            const acc = TEX_ACCENTS[cmd];
            return mEl('mover', { accent: 'true' }, baseNode, mEl('mo', { stretchy: cmd === 'bar' || cmd.startsWith('wide') || cmd.startsWith('over') ? 'true' : 'false' }, acc));
          }

          if (cmd === 'underline') {
            return mEl('mrow', { class: 'zs-math-underline' }, ...compileTokens(readGrp(true), ctx));
          }

          if (cmd === 'overset' || cmd === 'stackrel') {
            const topKids = compileTokens(readGrp(true), ctx);
            const baseKids = compileTokens(readGrp(true), ctx);
            return mEl('mover', null,
              baseKids.length === 1 ? baseKids[0] : mEl('mrow', null, ...baseKids),
              topKids.length === 1 ? topKids[0] : mEl('mrow', null, ...topKids)
            );
          }

          if (cmd === 'underset') {
            const botKids = compileTokens(readGrp(true), ctx);
            const baseKids = compileTokens(readGrp(true), ctx);
            return mEl('munder', null,
              baseKids.length === 1 ? baseKids[0] : mEl('mrow', null, ...baseKids),
              botKids.length === 1 ? botKids[0] : mEl('mrow', null, ...botKids)
            );
          }

          if (cmd === 'boxed' || cmd === 'fbox') {
            return mEl('mrow', { class: 'zs-math-boxed' }, ...compileTokens(readGrp(true), ctx));
          }

          if (cmd === 'color' || cmd === 'textcolor') {
            const cRaw = readGrp(true).trim();
            const kids = compileTokens(readGrp(true), ctx);
            const safeColor = /^[#a-zA-Z0-9(),.\s%-]{1,32}$/.test(cRaw) ? cRaw : '';
            return mEl('mrow', safeColor ? { style: `color:${safeColor}` } : null, ...kids);
          }

          if (cmd === 'cancel' || cmd === 'bcancel') {
            return mEl('mrow', { style: 'text-decoration:line-through' }, ...compileTokens(readGrp(true), ctx));
          }

          if (cmd === 'not') {
            skipW();
            if (curSrc[curPos] === '=') { curPos++; return mEl('mo', null, '≠'); }
            if (curSrc.startsWith('\\in', curPos)) { curPos += 3; return mEl('mo', null, '∉'); }
            return mEl('mo', null, '̸');
          }

          if (cmd === 'begin') {
            const env = readGrp(true).trim();
            const colSpec = env === 'array' ? readGrp(true).trim() : '';
            const endTag = `\\end{${env}}`;
            let depth = 1;
            const st = curPos;
            let bodyEnd = curLen;
            while (curPos < curLen && depth > 0) {
              if (curSrc.startsWith(`\\begin{${env}}`, curPos)) {
                depth++;
                curPos += `\\begin{${env}}`.length;
                continue;
              }
              if (curSrc.startsWith(endTag, curPos)) {
                depth--;
                if (depth === 0) {
                  bodyEnd = curPos;
                  curPos += endTag.length;
                  break;
                }
                curPos += endTag.length;
                continue;
              }
              curPos++;
            }
            const envBody = curSrc.slice(st, bodyEnd);
            const rows = [];
            let curRow = [];
            let cellStart = 0;
            let bDepth = 0;
            for (let p = 0; p < envBody.length; p++) {
              const c2 = envBody[p];
              if (c2 === '\\') {
                if (bDepth === 0 && envBody[p + 1] === '\\') {
                  curRow.push(envBody.slice(cellStart, p));
                  rows.push(curRow);
                  curRow = [];
                  p++;
                  cellStart = p + 1;
                  continue;
                }
                if (envBody.startsWith('\\begin{', p)) bDepth++;
                else if (envBody.startsWith('\\end{', p) && bDepth > 0) bDepth--;
                else p++;
                continue;
              }
              if (c2 === '{') bDepth++;
              else if (c2 === '}' && bDepth > 0) bDepth--;
              else if (c2 === '&' && bDepth === 0) {
                curRow.push(envBody.slice(cellStart, p));
                cellStart = p + 1;
              }
            }
            const lastCell = envBody.slice(cellStart);
            if (curRow.length > 0 || lastCell.trim()) {
              curRow.push(lastCell);
              rows.push(curRow);
            }
            const isAlignEnv = env === 'align' || env === 'align*' || env === 'aligned';
            const tbl = mEl('mtable', isAlignEnv ? { style: 'row-gap:0.28em' } : null);
            if (env === 'cases') tbl.setAttribute('columnalign', 'left');
            for (const rCells of rows) {
              const mtr = mEl('mtr');
              for (let ci = 0; ci < rCells.length; ci++) {
                const cellKids = compileTokens(rCells[ci], { ...ctx, isDisplay: env !== 'smallmatrix' });
                const tdAttrs = {};
                if (env === 'cases') {
                  tdAttrs.columnalign = 'left';
                  tdAttrs.style = 'text-align:left';
                } else if (isAlignEnv) {
                  const isRightCol = (ci % 2) === 0;
                  tdAttrs.columnalign = isRightCol ? 'right' : 'left';
                  tdAttrs.style = isRightCol ? 'text-align:right;padding-right:0.14em' : 'text-align:left;padding-left:0.14em';
                } else if (colSpec && colSpec[ci]) {
                  if (colSpec[ci] === 'l') { tdAttrs.columnalign = 'left'; tdAttrs.style = 'text-align:left'; }
                  else if (colSpec[ci] === 'r') { tdAttrs.columnalign = 'right'; tdAttrs.style = 'text-align:right'; }
                }
                mtr.appendChild(mEl('mtd', tdAttrs, ...(cellKids.length ? cellKids : [mEl('mspace', { width: '0.2em' })])));
              }
              tbl.appendChild(mtr);
            }
            const delims = TEX_ENV_DELIMS[env];
            if (delims) {
              const wrap = mEl('mrow');
              if (delims[0]) wrap.appendChild(mEl('mo', { stretchy: 'true' }, delims[0]));
              wrap.appendChild(tbl);
              if (delims[1]) wrap.appendChild(mEl('mo', { stretchy: 'true' }, delims[1]));
              return wrap;
            }
            return tbl;
          }

          if (cmd === 'pmod') {
            const kids = compileTokens(readGrp(true), ctx);
            return mEl('mrow', null,
              mEl('mspace', { width: '0.45em' }),
              mEl('mo', null, '('),
              mEl('mi', { mathvariant: 'normal' }, 'mod'),
              mEl('mspace', { width: '0.3em' }),
              ...kids,
              mEl('mo', null, ')')
            );
          }

          if (TEX_BIG_OPS[cmd]) {
            const opNode = mEl('mo', { largeop: 'true', movablelimits: TEX_INTEGRAL_SET.has(cmd) ? 'false' : 'true' }, TEX_BIG_OPS[cmd]);
            opNode._zsLimitCapable = !TEX_INTEGRAL_SET.has(cmd);
            return opNode;
          }
          if (TEX_LIMIT_WORDS.has(cmd)) {
            const opNode = mEl('mi', { mathvariant: 'normal' }, cmd);
            opNode._zsLimitCapable = true;
            return opNode;
          }
          if (TEX_FUNC_WORDS.has(cmd)) return mEl('mi', { mathvariant: 'normal' }, cmd);
          if (TEX_GREEK_LOWER[cmd]) return mEl('mi', ctx.variant ? { mathvariant: ctx.variant } : null, TEX_GREEK_LOWER[cmd]);
          if (TEX_GREEK_UPPER[cmd]) return mEl('mi', { mathvariant: ctx.variant || 'normal' }, TEX_GREEK_UPPER[cmd]);
          if (TEX_MISC_MI[cmd]) return mEl('mi', { mathvariant: 'normal' }, TEX_MISC_MI[cmd]);
          if (TEX_OPS[cmd]) return mEl('mo', null, TEX_OPS[cmd]);
          if (TEX_SPACES[cmd]) return mEl('mspace', { width: TEX_SPACES[cmd] });
          if (cmd === '\\') return mEl('mspace', { linebreak: 'newline' });
          if (/^[\{%}$#&_]$/.test(cmd)) return mEl('mo', null, cmd);
          return mEl('mi', { mathvariant: 'normal' }, cmd);
        }

        if (ch >= '0' && ch <= '9') {
          const st = curPos;
          while (curPos < curLen && ((curSrc[curPos] >= '0' && curSrc[curPos] <= '9') || (curSrc[curPos] === '.' && curPos + 1 < curLen && curSrc[curPos + 1] >= '0' && curSrc[curPos + 1] <= '9'))) {
            curPos++;
          }
          return mEl('mn', ctx.variant ? { mathvariant: ctx.variant } : null, curSrc.slice(st, curPos));
        }

        if (/[A-Za-z]/.test(ch)) {
          curPos++;
          return mEl('mi', ctx.variant ? { mathvariant: ctx.variant } : null, ch);
        }

        curPos++;
        if (ch === '+') return mEl('mo', null, '+');
        if (ch === '-') return mEl('mo', null, '−');
        if (ch === '*') return mEl('mo', null, '∗');
        return mEl('mo', null, ch);
      };

      const topNodes = compileTokens(src, { isDisplay: Boolean(displayMode), variant: '' });
      const mathEl = mEl('math', {
        display: displayMode ? 'block' : 'inline',
        title: src,
      }, ...(topNodes.length === 1 ? topNodes : [mEl('mrow', null, ...topNodes)]));
      return mathEl;
    } catch (_) {
      return fallbackEl();
    }
  }

  function buildMathBlockEl(tex) {
    return h('div', { className: 'zs-math-block', 'data-zs-tex': String(tex || '').trim() }, renderTeXToMathML(tex, true));
  }

  function buildMathInlineEl(tex) {
    return h('span', { className: 'zs-math-inline', 'data-zs-tex': String(tex || '').trim() }, renderTeXToMathML(tex, false));
  }

  function findInlineMathSpan(text, startIdx) {
    const len = text.length;
    if (text.startsWith('\\(', startIdx)) {
      let j = startIdx + 2;
      while (j < len - 1) {
        if (text[j] === '\\' && text[j + 1] === ')') {
          const inner = text.slice(startIdx + 2, j);
          if (inner.trim()) return { end: j + 2, tex: inner };
          return null;
        }
        if (text[j] === '\\' && j + 1 < len) { j += 2; continue; }
        j++;
      }
      return null;
    }
    if (text[startIdx] === '$') {
      if (startIdx > 0 && (text[startIdx - 1] === '\\' || /\d/.test(text[startIdx - 1]))) return null;
      if (text[startIdx + 1] === '$' || startIdx + 1 >= len) return null;
      if (/\s/.test(text[startIdx + 1])) return null;
      let j = startIdx + 1;
      while (j < len) {
        const ch = text[j];
        if (ch === '\n' || ch === '`') return null;
        if (ch === '\\' && j + 1 < len) { j += 2; continue; }
        if (ch === '$') {
          if (text[j + 1] === '$') return null;
          if (/\s/.test(text[j - 1])) return null;
          const after = text[j + 1] || '';
          if (/\d/.test(after)) return null;
          const inner = text.slice(startIdx + 1, j);
          if (!inner) return null;
          const stripped = inner.replace(/\\(?:text|textrm|textbf|textit|textsf|texttt|mbox|hbox|operatorname\*?)\s*\{[^}]*\}/g, ' ').trim();
          if (/[а-яА-ЯёЁ]/.test(stripped)) return null;
          if (/\d+(?:[.,]\d+)?$/.test(stripped)) {
            const head = stripped.replace(/\s*\d+(?:[.,]\d+)?$/, '').trim();
            if (head && (/[\)\]$]$/.test(head) || /(?:^|[^\\A-Za-z])[A-Za-z]{2,}$/.test(head) || /[,;]$/.test(head))) {
              return null;
            }
          }
          return { end: j + 1, tex: inner };
        }
        j++;
      }
    }
    return null;
  }

  function findNextInlineToken(text, pos) {
    const specialRe = /[`*~=\[\\$]/g;
    specialRe.lastIndex = pos;
    let m;
    while ((m = specialRe.exec(text)) !== null) {
      const idx = m.index;
      const ch = text[idx];
      if (ch === '`') {
        const end = text.indexOf('`', idx + 1);
        if (end !== -1 && !text.slice(idx + 1, end).includes('\n')) {
          return { start: idx, end: end + 1, kind: 'code', value: text.slice(idx + 1, end) };
        }
      } else if (ch === '\\') {
        if (text[idx + 1] === '(') {
          const math = findInlineMathSpan(text, idx);
          if (math) return { start: idx, end: math.end, kind: 'math', value: math.tex };
        } else if (text[idx + 1] === '$') {
          return { start: idx, end: idx + 2, kind: 'text', value: '$' };
        }
      } else if (ch === '$') {
        const math = findInlineMathSpan(text, idx);
        if (math) return { start: idx, end: math.end, kind: 'math', value: math.tex };
      } else if (ch === '*' && text[idx + 1] === '*') {
        const sub = text.slice(idx).match(/^\*\*([^*\n]+?)\*\*/);
        if (sub) return { start: idx, end: idx + sub[0].length, kind: 'strong', value: sub[1] };
      } else if (ch === '*') {
        const sub = text.slice(idx).match(/^\*([^*\n]+?)\*/);
        if (sub) return { start: idx, end: idx + sub[0].length, kind: 'em', value: sub[1] };
      } else if (ch === '~' && text[idx + 1] === '~') {
        const sub = text.slice(idx).match(/^~~([^~\n]+?)~~/);
        if (sub) return { start: idx, end: idx + sub[0].length, kind: 's', value: sub[1] };
      } else if (ch === '=' && text[idx + 1] === '=') {
        const sub = text.slice(idx).match(/^==([^=\n]+?)==/);
        if (sub) return { start: idx, end: idx + sub[0].length, kind: 'mark', value: sub[1] };
      } else if (ch === '[') {
        const sub = text.slice(idx).match(/^\[([^\]]+)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)/);
        if (sub) return { start: idx, end: idx + sub[0].length, kind: 'link', label: sub[1], href: sub[2] };
      }
    }
    return null;
  }

  function appendInlineNodes(parent, text) {
    if (!text) return;
    let last = 0;
    let tok;
    while ((tok = findNextInlineToken(text, last)) !== null) {
      if (tok.start > last) parent.appendChild(document.createTextNode(text.slice(last, tok.start)));
      if (tok.kind === 'code') {
        parent.appendChild(h('span', { className: 'inline-code', textContent: tok.value }));
      } else if (tok.kind === 'math') {
        parent.appendChild(buildMathInlineEl(tok.value));
      } else if (tok.kind === 'text') {
        parent.appendChild(document.createTextNode(tok.value));
      } else if (tok.kind === 'strong' || tok.kind === 'em' || tok.kind === 's' || tok.kind === 'mark') {
        const el = h(tok.kind);
        appendInlineNodes(el, tok.value);
        parent.appendChild(el);
      } else if (tok.kind === 'link') {
        if (tok.label.startsWith('\u2063')) {
          const citeTitle = activeCiteMap?.get?.(tok.href) || '';
          parent.appendChild(h('a', {
            className: 'zs-cite-badge',
            href: tok.href,
            target: '_blank',
            rel: 'noopener noreferrer',
            title: citeTitle ? `${citeTitle}\n${tok.href}` : tok.href,
            textContent: tok.label.slice(1),
          }));
        } else {
          parent.appendChild(h('a', {
            href: tok.href,
            target: '_blank',
            rel: 'noopener noreferrer',
            textContent: tok.label,
          }));
        }
      }
      last = tok.end;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function splitLineDisplayMath(line) {
    // Разбирает однострочные $$...$$ и \[...\] внутри строки прозы (без ложного срабатывания на \`code\` и \$)
    const parts = [];
    let pos = 0;
    const n = line.length;
    while (pos < n) {
      let hitIdx = -1;
      let hitKind = '';
      for (let k = pos; k < n; k++) {
        if (line[k] === '`') {
          const cEnd = line.indexOf('`', k + 1);
          if (cEnd !== -1) { k = cEnd; continue; }
        }
        if (line[k] === '\\' && line[k + 1] === '$') { k++; continue; }
        if (line[k] === '$' && line[k + 1] === '$') { hitIdx = k; hitKind = '$$'; break; }
        if (line[k] === '\\' && line[k + 1] === '[') { hitIdx = k; hitKind = '\\['; break; }
      }
      if (hitIdx < 0) {
        parts.push({ type: 'text', value: line.slice(pos) });
        break;
      }
      let closeIdx = -1;
      for (let k = hitIdx + 2; k < n - 1; k++) {
        if (hitKind === '\\[' && line[k] === '\\' && line[k + 1] === ']') { closeIdx = k; break; }
        if (line[k] === '\\' && k + 1 < n) { k++; continue; }
        if (hitKind === '$$' && line[k] === '$' && line[k + 1] === '$') { closeIdx = k; break; }
      }
      if (closeIdx < 0) {
        parts.push({ type: 'text', value: line.slice(pos) });
        break;
      }
      if (hitIdx > pos) parts.push({ type: 'text', value: line.slice(pos, hitIdx) });
      parts.push({ type: 'math', value: line.slice(hitIdx + 2, closeIdx) });
      pos = closeIdx + 2;
    }
    return parts;
  }

  function renderProseInto(container, rawProse) {
    if (!rawProse) return;
    const prose = String(rawProse).replace(/\r\n?/g, '\n');
    const lines = prose.split('\n');
    let paraBuf = [];
    let listEl = null;
    let listType = '';
    let tableRows = [];
    let quoteLines = [];

    const flushPara = () => {
      if (!paraBuf.length) return;
      const p = h('p');
      for (let i = 0; i < paraBuf.length; i++) {
        if (i > 0) p.appendChild(h('br'));
        appendInlineNodes(p, paraBuf[i]);
      }
      container.appendChild(p);
      paraBuf = [];
    };
    const flushList = () => {
      if (!listEl) return;
      container.appendChild(listEl);
      listEl = null;
      listType = '';
    };
    const flushQuote = () => {
      if (!quoteLines.length) return;
      const firstAlert = quoteLines[0].match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
      if (firstAlert) {
        const type = firstAlert[1].toLowerCase();
        const alertBox = h('div', { className: `zs-alert ${type}` },
          h('div', { className: 'zs-alert-title', textContent: firstAlert[1].toUpperCase() })
        );
        const rest = [firstAlert[2], ...quoteLines.slice(1)].filter(Boolean).join('\n');
        if (rest) renderProseInto(alertBox, rest);
        container.appendChild(alertBox);
      } else {
        const bq = h('blockquote');
        renderProseInto(bq, quoteLines.join('\n'));
        container.appendChild(bq);
      }
      quoteLines = [];
    };
    const flushTable = () => {
      if (!tableRows.length) return;
      const tbl = h('table');
      let headerDone = false;
      for (let r = 0; r < tableRows.length; r++) {
        const rawRow = tableRows[r].trim().replace(/^\||\|$/g, '');
        if (/^[\s|:-]+$/.test(rawRow)) continue;
        const cells = rawRow.split('|').map(c => c.trim());
        const tr = h('tr', { className: !headerDone ? 'is-head' : '' });
        headerDone = true;
        for (const cellTxt of cells) {
          const td = h('td');
          appendInlineNodes(td, cellTxt);
          tr.appendChild(td);
        }
        tbl.appendChild(tr);
      }
      container.appendChild(h('div', { className: 'zs-md-table-wrap' }, tbl));
      tableRows = [];
    };

    const findCloseInLine = (str, startAt, closeSeq) => {
      for (let p = startAt; p < str.length - 1; p++) {
        if (closeSeq === '\\]' && str[p] === '\\' && str[p + 1] === ']') return p;
        if (str[p] === '\\' && p + 1 < str.length) { p++; continue; }
        if (closeSeq === '$$' && str[p] === '$' && str[p + 1] === '$') return p;
      }
      return -1;
    };

    const emitLineOrDisplayMath = (rawLine) => {
      if (/\$\$|\\\[/.test(rawLine)) {
        const parts = splitLineDisplayMath(rawLine);
        if (parts.some(p => p.type === 'math')) {
          for (const part of parts) {
            if (part.type === 'text') {
              if (part.value.trim()) paraBuf.push(part.value);
            } else {
              flushPara();
              flushList();
              container.appendChild(buildMathBlockEl(part.value));
            }
          }
          return true;
        }
      }
      return false;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) { flushPara(); flushList(); flushTable(); flushQuote(); continue; }
      if (trimmed.startsWith('>')) {
        flushPara(); flushList(); flushTable();
        quoteLines.push(trimmed.replace(/^>\s?/, ''));
        continue;
      } else if (quoteLines.length) flushQuote();

      if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
        flushPara(); flushList();
        tableRows.push(trimmed);
        continue;
      } else if (tableRows.length) flushTable();

      // 1) Однострочные $$...$$ / \[...\] на строке вида "$$ x^2 $$" или с текстом
      if ((trimmed.startsWith('$$') || trimmed.startsWith('\\[')) && emitLineOrDisplayMath(line)) {
        continue;
      }

      // 2) Многострочные блоки $$ ... $$ или \[ ... \]
      if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
        const openKind = trimmed.startsWith('$$') ? '$$' : '\\]';
        const openOffset = line.indexOf(trimmed.startsWith('$$') ? '$$' : '\\[');
        const firstRest = line.slice(openOffset + 2);
        let foundLine = -1;
        let closeCol = -1;
        for (let k = i + 1; k < lines.length; k++) {
          const col = findCloseInLine(lines[k], 0, openKind);
          if (col !== -1) { foundLine = k; closeCol = col; break; }
        }
        if (foundLine !== -1) {
          flushPara(); flushList();
          const bodyParts = [];
          if (firstRest.trim()) bodyParts.push(firstRest);
          for (let k = i + 1; k < foundLine; k++) bodyParts.push(lines[k]);
          const endHead = lines[foundLine].slice(0, closeCol);
          if (endHead.trim()) bodyParts.push(endHead);
          container.appendChild(buildMathBlockEl(bodyParts.join('\n')));
          const tailAfter = lines[foundLine].slice(closeCol + 2);
          if (tailAfter.trim() && !emitLineOrDisplayMath(tailAfter)) {
            paraBuf.push(tailAfter.trimStart());
          }
          i = foundLine;
          continue;
        }
      }

      // 3) Самостоятельные LaTeX-окружения без $$ / \[: \begin{align*}...\end{align*} и т.п.
      const envMatch = trimmed.match(/^\\begin\{(equation\*?|align\*?|aligned|gather\*?|multline\*?|cases|[bpvV]?matrix)\}/);
      if (envMatch) {
        const envName = envMatch[1];
        const openTag = `\\begin{${envName}}`;
        const closeTag = `\\end{${envName}}`;
        let depth = 0;
        let endLineIdx = -1;
        let endCol = -1;
        const startCol = line.indexOf(openTag);
        for (let k = i; k < lines.length; k++) {
          let scanPos = k === i ? startCol : 0;
          const curLine = lines[k];
          while (scanPos < curLine.length) {
            const nextOpen = curLine.indexOf(openTag, scanPos);
            const nextClose = curLine.indexOf(closeTag, scanPos);
            if (nextClose === -1 && nextOpen === -1) break;
            if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
              depth++;
              scanPos = nextOpen + openTag.length;
            } else {
              depth--;
              if (depth <= 0) {
                endLineIdx = k;
                endCol = nextClose + closeTag.length;
                break;
              }
              scanPos = nextClose + closeTag.length;
            }
          }
          if (endLineIdx !== -1) break;
        }
        if (endLineIdx !== -1) {
          flushPara(); flushList();
          const chunk = endLineIdx === i
            ? line.slice(startCol, endCol)
            : [line.slice(startCol), ...lines.slice(i + 1, endLineIdx), lines[endLineIdx].slice(0, endCol)].join('\n');
          container.appendChild(buildMathBlockEl(chunk));
          const tailAfter = lines[endLineIdx].slice(endCol);
          if (tailAfter.trim() && !emitLineOrDisplayMath(tailAfter)) {
            paraBuf.push(tailAfter.trimStart());
          }
          i = endLineIdx;
          continue;
        }
      }

      if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
        flushPara(); flushList();
        container.appendChild(h('hr'));
        continue;
      }
      const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
      if (hMatch) {
        flushPara(); flushList();
        const headEl = h('h' + hMatch[1].length);
        appendInlineNodes(headEl, hMatch[2]);
        container.appendChild(headEl);
        continue;
      }
      const ulMatch = line.match(/^\s*[-*•]\s+(.*)$/);
      if (ulMatch) {
        flushPara();
        if (listType !== 'ul') { flushList(); listEl = h('ul'); listType = 'ul'; }
        const li = h('li');
        appendInlineNodes(li, ulMatch[1]);
        listEl.appendChild(li);
        continue;
      }
      const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
      if (olMatch) {
        flushPara();
        if (listType !== 'ol') { flushList(); listEl = h('ol'); listType = 'ol'; }
        const li = h('li');
        appendInlineNodes(li, olMatch[1]);
        listEl.appendChild(li);
        continue;
      }
      if (emitLineOrDisplayMath(line)) {
        continue;
      }
      flushList();
      paraBuf.push(line);
    }
    flushPara(); flushList(); flushTable(); flushQuote();
  }

  const CODE_TOK_RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|extends|new|try|catch|finally|throw|async|await|import|export|from|default|true|false|null|undefined|def|elif|pass|yield|lambda|with|as|in|not|and|or|struct|void|int|float|double|bool|auto|typename|template|public|private|static)\b|\b(\d+(?:\.\d+)?)\b/g;

  function renderHighlightedCode(codeEl, rawText) {
    if (!rawText || rawText.length > 45000) {
      codeEl.textContent = rawText;
      return;
    }
    const frag = document.createDocumentFragment();
    let last = 0;
    let m;
    CODE_TOK_RE.lastIndex = 0;
    while ((m = CODE_TOK_RE.exec(rawText)) !== null) {
      if (m.index > last) frag.appendChild(document.createTextNode(rawText.slice(last, m.index)));
      const cls = m[1] ? 'tok-com' : (m[2] ? 'tok-str' : (m[3] ? 'tok-kw' : 'tok-num'));
      frag.appendChild(h('span', { className: cls, textContent: m[0] }));
      last = CODE_TOK_RE.lastIndex;
    }
    if (last < rawText.length) frag.appendChild(document.createTextNode(rawText.slice(last)));
    codeEl.replaceChildren(frag);
  }

  const SMART_DL_LANG_MAP = {
    javascript: ['.js', 'text/javascript'], js: ['.js', 'text/javascript'],
    mjs: ['.mjs', 'text/javascript'], cjs: ['.cjs', 'text/javascript'], jsx: ['.jsx', 'text/javascript'],
    typescript: ['.ts', 'text/typescript'], ts: ['.ts', 'text/typescript'], tsx: ['.tsx', 'text/typescript'],
    html: ['.html', 'text/html'], htm: ['.html', 'text/html'], xhtml: ['.xhtml', 'application/xhtml+xml'],
    css: ['.css', 'text/css'], scss: ['.scss', 'text/x-scss'], sass: ['.sass', 'text/x-sass'], less: ['.less', 'text/x-less'],
    svg: ['.svg', 'image/svg+xml'], xml: ['.xml', 'application/xml'],
    vue: ['.vue', 'text/plain'], svelte: ['.svelte', 'text/plain'], astro: ['.astro', 'text/plain'],
    powershell: ['.ps1', 'text/plain'], pwsh: ['.ps1', 'text/plain'], ps1: ['.ps1', 'text/plain'], ps: ['.ps1', 'text/plain'],
    psm1: ['.psm1', 'text/plain'], psd1: ['.psd1', 'text/plain'],
    batch: ['.bat', 'text/plain'], bat: ['.bat', 'text/plain'], dos: ['.bat', 'text/plain'], dosbatch: ['.bat', 'text/plain'], cmd: ['.cmd', 'text/plain'],
    reg: ['.reg', 'text/plain'], registry: ['.reg', 'text/plain'],
    vbs: ['.vbs', 'text/plain'], vbscript: ['.vbs', 'text/plain'],
    ahk: ['.ahk', 'text/plain'], autohotkey: ['.ahk', 'text/plain'],
    vb: ['.vb', 'text/plain'], vbnet: ['.vb', 'text/plain'], 'visual basic': ['.vb', 'text/plain'], vba: ['.vba', 'text/plain'],
    bash: ['.sh', 'text/x-shellscript'], sh: ['.sh', 'text/x-shellscript'], shell: ['.sh', 'text/x-shellscript'],
    shellsession: ['.sh', 'text/x-shellscript'], zsh: ['.zsh', 'text/x-shellscript'], fish: ['.fish', 'text/plain'],
    dockerfile: ['', 'application/octet-stream'], docker: ['', 'application/octet-stream'],
    makefile: ['', 'application/octet-stream'], make: ['', 'application/octet-stream'],
    cmake: ['.cmake', 'text/plain'], nginx: ['.conf', 'text/plain'], apache: ['.conf', 'text/plain'],
    htaccess: ['.htaccess', 'text/plain'], nix: ['.nix', 'text/plain'], terraform: ['.tf', 'text/plain'], tf: ['.tf', 'text/plain'], hcl: ['.hcl', 'text/plain'],
    python: ['.py', 'text/x-python'], py: ['.py', 'text/x-python'], python3: ['.py', 'text/x-python'], py3: ['.py', 'text/x-python'],
    c: ['.c', 'text/x-c'], h: ['.h', 'text/x-c'],
    cpp: ['.cpp', 'text/x-c++'], 'c++': ['.cpp', 'text/x-c++'], cxx: ['.cpp', 'text/x-c++'], cc: ['.cpp', 'text/x-c++'], hpp: ['.hpp', 'text/x-c++'], hxx: ['.hpp', 'text/x-c++'],
    csharp: ['.cs', 'text/x-csharp'], 'c#': ['.cs', 'text/x-csharp'], cs: ['.cs', 'text/x-csharp'],
    java: ['.java', 'text/x-java'], kotlin: ['.kt', 'text/x-kotlin'], kt: ['.kt', 'text/x-kotlin'], kts: ['.kts', 'text/x-kotlin'],
    go: ['.go', 'text/x-go'], golang: ['.go', 'text/x-go'],
    rust: ['.rs', 'text/x-rust'], rs: ['.rs', 'text/x-rust'], swift: ['.swift', 'text/x-swift'],
    'objective-c': ['.m', 'text/x-objectivec'], objc: ['.m', 'text/x-objectivec'],
    php: ['.php', 'application/x-httpd-php'], ruby: ['.rb', 'text/x-ruby'], rb: ['.rb', 'text/x-ruby'],
    lua: ['.lua', 'text/x-lua'], perl: ['.pl', 'text/x-perl'], pl: ['.pl', 'text/x-perl'], r: ['.r', 'text/x-r'],
    dart: ['.dart', 'application/dart'], scala: ['.scala', 'text/x-scala'], groovy: ['.groovy', 'text/x-groovy'], gradle: ['.gradle', 'text/plain'],
    haskell: ['.hs', 'text/x-haskell'], hs: ['.hs', 'text/x-haskell'],
    elixir: ['.ex', 'text/plain'], ex: ['.ex', 'text/plain'], exs: ['.exs', 'text/plain'],
    erlang: ['.erl', 'text/plain'], clojure: ['.clj', 'text/plain'], clj: ['.clj', 'text/plain'],
    fsharp: ['.fs', 'text/plain'], 'f#': ['.fs', 'text/plain'], zig: ['.zig', 'text/plain'], nim: ['.nim', 'text/plain'],
    solidity: ['.sol', 'text/plain'], sol: ['.sol', 'text/plain'], pascal: ['.pas', 'text/plain'], delphi: ['.pas', 'text/plain'],
    fortran: ['.f90', 'text/plain'], cobol: ['.cob', 'text/plain'], asm: ['.asm', 'text/plain'], assembly: ['.asm', 'text/plain'], nasm: ['.asm', 'text/plain'],
    wasm: ['.wat', 'text/plain'], wat: ['.wat', 'text/plain'], glsl: ['.glsl', 'text/plain'], hlsl: ['.hlsl', 'text/plain'], wgsl: ['.wgsl', 'text/plain'],
    verilog: ['.v', 'text/plain'], vhdl: ['.vhd', 'text/plain'], matlab: ['.m', 'text/plain'], octave: ['.m', 'text/plain'],
    json: ['.json', 'application/json'], jsonc: ['.jsonc', 'application/json'], json5: ['.json5', 'application/json'],
    yaml: ['.yaml', 'text/yaml'], yml: ['.yml', 'text/yaml'], toml: ['.toml', 'text/toml'],
    ini: ['.ini', 'text/plain'], cfg: ['.cfg', 'text/plain'], conf: ['.conf', 'text/plain'], env: ['.env', 'text/plain'], dotenv: ['.env', 'text/plain'], properties: ['.properties', 'text/plain'],
    csv: ['.csv', 'text/csv'], tsv: ['.tsv', 'text/tab-separated-values'],
    sql: ['.sql', 'application/sql'], mysql: ['.sql', 'application/sql'], postgresql: ['.sql', 'application/sql'], postgres: ['.sql', 'application/sql'],
    pgsql: ['.sql', 'application/sql'], sqlite: ['.sql', 'application/sql'], tsql: ['.sql', 'application/sql'], plsql: ['.sql', 'application/sql'],
    graphql: ['.graphql', 'application/graphql'], gql: ['.gql', 'application/graphql'],
    proto: ['.proto', 'text/plain'], protobuf: ['.proto', 'text/plain'],
    markdown: ['.md', 'text/markdown'], md: ['.md', 'text/markdown'], mdx: ['.mdx', 'text/markdown'],
    latex: ['.tex', 'application/x-tex'], tex: ['.tex', 'application/x-tex'],
    diff: ['.diff', 'text/x-diff'], patch: ['.patch', 'text/x-diff'],
    log: ['.log', 'text/plain'], txt: ['.txt', 'text/plain'], text: ['.txt', 'text/plain'], plaintext: ['.txt', 'text/plain'], none: ['.txt', 'text/plain'],
  };

  const SMART_KNOWN_EXTS = new Set(Object.values(SMART_DL_LANG_MAP).map(([ext]) => ext).filter(Boolean));
  SMART_KNOWN_EXTS.add('.user.js');
  const SMART_UTF8_BOM_CRLF_EXTS = new Set(['.ps1', '.psm1', '.psd1', '.csv', '.ahk', '.vb', '.vba', '.cpp', '.c', '.h', '.hpp', '.cs', '.txt']);
  const SMART_UTF16_LE_EXTS = new Set(['.reg', '.vbs']);
  const SMART_BATCH_EXTS = new Set(['.bat', '.cmd']);

  function detectLangFromCode(code) {
    const head = code.slice(0, 600).trimStart();
    if (/^\/\/\s*==UserScript==/m.test(head)) return 'javascript';
    if (/^Windows Registry Editor Version\s+\d/i.test(head)) return 'reg';
    if (/^@echo\s+(off|on)\b/im.test(head) || /^setlocal\b/im.test(head)) return 'bat';
    if (/^#!\/.*\b(bash|sh|zsh)\b/.test(head)) return 'bash';
    if (/^#!\/.*\bpython/i.test(head)) return 'python';
    if (/^(<!doctype\s+html|<html[\s>])/i.test(head)) return 'html';
    if (/^(<\?xml[^>]*\?>\s*)?<svg[\s>]/i.test(head)) return 'svg';
    if (/^<\?xml[\s>]/i.test(head)) return 'xml';
    if (/^[\[{]/.test(head) && code.length <= 50000) {
      try { JSON.parse(code); return 'json'; } catch (_) {}
    }
    if (/^\s*(param\s*\(|Write-Host\b|Get-ChildItem\b|\$PSVersionTable\b)/im.test(head)) return 'powershell';
    return '';
  }

  function sanitizeSmartDlName(name) {
    return String(name || '')
      .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80);
  }

  function extractSuggestedFileName(code) {
    if (/^\s*\/\/\s*==UserScript==/m.test(code.slice(0, 400))) {
      const mName = code.match(/^\s*\/\/\s*@name\s+(.+)$/m);
      const base = mName ? sanitizeSmartDlName(mName[1].trim()) : 'userscript';
      return `${base || 'userscript'}.user.js`;
    }
    const firstLine = code.split(/\r?\n/, 1)[0]?.trim() || '';
    if (firstLine && !firstLine.includes('http://') && !firstLine.includes('https://')) {
      const stripped = firstLine
        .replace(/^(?:\/\/+|\/\*+|#+|--|;|'|::|REM\s+|<!--)\s*/i, '')
        .replace(/\s*(?:\*\/|-->)$/, '')
        .replace(/^(?:file|filename|файл)\s*:\s*/i, '')
        .trim();
      const baseToken = stripped.split(/[\\/]/).pop()?.trim() || '';
      if (/^[A-Za-z0-9._-]{2,64}$/.test(baseToken)) {
        if (baseToken === 'Dockerfile' || baseToken === 'Makefile') return baseToken;
        const dotIdx = baseToken.lastIndexOf('.');
        if (dotIdx > 0 && SMART_KNOWN_EXTS.has(baseToken.slice(dotIdx).toLowerCase())) return baseToken;
      }
    }
    return null;
  }

  function encodeUtf16LeBom(str) {
    const buf = new Uint8Array(2 + str.length * 2);
    buf[0] = 0xFF;
    buf[1] = 0xFE;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      buf[2 + i * 2] = c & 0xFF;
      buf[3 + i * 2] = c >>> 8;
    }
    return buf;
  }

  function prepareBatchContent(clean) {
    const hasNonAscii = /[^\x00-\x7F]/.test(clean);
    let out = clean;
    if (hasNonAscii && !/\bchcp\s+\d+/i.test(out)) {
      if (/^\s*@echo\s+off\b/i.test(out)) {
        out = out.replace(/^(\s*@echo\s+off[^\n]*\n?)/i, '$1chcp 65001 >nul\n');
      } else {
        out = '@chcp 65001 >nul\n' + out;
      }
    }
    return out.replace(/\r?\n/g, '\r\n');
  }

  function resolveDownloadMeta(rawCode, rawLang) {
    const clean = String(rawCode ?? '').replace(/^\uFEFF/, '');
    let lang = (rawLang || '').trim().toLowerCase();
    if (!lang || lang === 'none' || lang === 'plaintext' || lang === 'text' || lang === 'txt') {
      const guessed = detectLangFromCode(clean);
      if (guessed) lang = guessed;
    }
    const mapped = SMART_DL_LANG_MAP[lang] || ['.txt', 'text/plain'];
    const ext = mapped[0];
    let mime = mapped[1];

    let fileName = extractSuggestedFileName(clean);
    if (!fileName) {
      if (lang === 'dockerfile' || lang === 'docker') fileName = 'Dockerfile';
      else if (lang === 'makefile' || lang === 'make') fileName = 'Makefile';
      else fileName = `ai_studio_code${ext || '.txt'}`;
    }
    return { clean, fileName, mime };
  }

  function smartDownloadCode(rawCode, rawLang) {
    const { clean, fileName, mime: baseMime } = resolveDownloadMeta(rawCode, rawLang);
    const finalExt = fileName.endsWith('.user.js')
      ? '.user.js'
      : (fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.')).toLowerCase() : '');
    const mime = finalExt ? baseMime : 'application/octet-stream';

    const hasNonAscii = /[^\x00-\x7F]/.test(clean);
    let blob;
    if (SMART_BATCH_EXTS.has(finalExt)) {
      blob = new Blob([prepareBatchContent(clean)], { type: `${mime};charset=utf-8` });
    } else if (SMART_UTF16_LE_EXTS.has(finalExt) && hasNonAscii) {
      blob = new Blob([encodeUtf16LeBom(clean.replace(/\r?\n/g, '\r\n'))], { type: `${mime};charset=utf-16le` });
    } else if (SMART_UTF8_BOM_CRLF_EXTS.has(finalExt)) {
      blob = new Blob(['\uFEFF', clean.replace(/\r?\n/g, '\r\n')], { type: `${mime};charset=utf-8` });
    } else {
      blob = new Blob([clean.replace(/\r\n/g, '\n').replace(/\r/g, '\n')], { type: finalExt ? `${mime};charset=utf-8` : mime });
    }
    Z.dom.triggerBlobDownload(blob, fileName);
  }

  function buildCodeHeaderMeta(lang, code) {
    const raw = (lang || '').trim().toLowerCase();
    const label = raw || detectLangFromCode(code) || 'code';
    const snippet = code.slice(0, 320).replace(/\s+/g, ' ').trim();
    const parts = [h('span', { className: 'zs-code-lang', textContent: label })];
    if (snippet) {
      parts.push(
        h('span', { className: 'zs-code-sep', textContent: '|' }),
        h('span', { className: 'zs-code-preview', textContent: snippet })
      );
    }
    return h('div', { className: 'zs-code-meta' }, ...parts);
  }

  function renderCodeCardBody(card, trimmed, isCompressed) {
    const codeEl = card?._zsCodeEl;
    const pre = card?._zsPreEl;
    if (!codeEl || !pre) return;
    Z.perf?.unobserveCodeCard?.(card);
    if (!card.classList.contains('collapsed') && trimmed.length >= (Z.perf?.CODE_WINDOW_MIN_CHARS || 24000) && Z.perf?.attachWindowedCode) {
      Z.perf.attachWindowedCode(card, codeEl, pre, trimmed, Boolean(isCompressed));
      Z.perf.scheduleSyncWindows?.();
      return;
    }
    card._zsCodeCtrl = null;
    if (!isCompressed || !Z.tokens?.sliceCodeZones) {
      pre.classList.remove('zs-cb-zoned');
      renderHighlightedCode(codeEl, trimmed);
      return;
    }
    const z = Z.tokens.sliceCodeZones(trimmed);
    if (!z.zoned) {
      pre.classList.remove('zs-cb-zoned');
      renderHighlightedCode(codeEl, trimmed);
      return;
    }
    pre.classList.add('zs-cb-zoned');
    const keepTop = h('div', { className: 'zs-cb-zone-keep' });
    const omitMid = h('div', { className: 'zs-cb-zone-omit' });
    const keepBot = h('div', { className: 'zs-cb-zone-keep' });
    renderHighlightedCode(keepTop, z.head);
    renderHighlightedCode(omitMid, z.mid);
    renderHighlightedCode(keepBot, z.tail);
    codeEl.replaceChildren(keepTop, omitMid, keepBot);
  }

  function buildCodeBlockCard(lang, content, stateKey = null, ctx = null) {
    const trimmed = String(content || '').replace(/\n$/, '');
    const globalCollapse = Boolean(Z.db?.store?.prefs?.collapseAllCode);
    const manualCollapsed = Boolean(stateKey && Z.uiState?.collapsedCodeBlocks?.has(stateKey));
    const manualExpanded = Boolean(stateKey && Z.uiState?.expandedCodeBlocks?.has(stateKey));
    const initCollapsed = globalCollapse ? !manualExpanded : manualCollapsed;

    const hasBodyCtx = Boolean(ctx?.msg?.id && ctx?.isBody && Number.isInteger(ctx?.cbIdx));
    const trimmable = Z.tokens?.isTextTrimmable
      ? Z.tokens.isTextTrimmable(trimmed)
      : (trimmed.replace(/\r\n?/g, '\n').split('\n').length >= 20);
    const isCompressed = Boolean(hasBodyCtx && trimmable && Z.tokens?.isCodeBlockOmitted?.(ctx.msg, ctx.cbIdx));

    const card = h('div', {
      className: 'zs-code-card' + (initCollapsed ? ' collapsed' : '') + (isCompressed ? ' zs-cb-compressed' : ''),
    });
    if (stateKey) card.dataset.stateKey = stateKey;
    if (hasBodyCtx) card.dataset.cbIdx = String(ctx.cbIdx);
    card._zsIsCompressed = isCompressed;

    const suggested = resolveDownloadMeta(trimmed, lang).fileName;
    const actions = [];

    if (hasBodyCtx) {
      const tokBadge = h('span', { className: 'zs-cb-tok-badge' });
      const trimBtn = trimmable ? h('button', {
        type: 'button',
        className: 'zs-cb-eye-btn',
        onClick: (e) => {
          e.stopPropagation();
          Z.tokens?.toggleCodeBlockOmission?.(ctx.msg.id, ctx.cbIdx);
        },
      }) : null;
      const syncEyeUi = (compressedNow) => {
        const activeComp = Boolean(trimmable && compressedNow);
        card._zsIsCompressed = activeComp;
        card.classList.toggle('zs-cb-compressed', activeComp);
        const cbTok = Z.tokens?.getCodeBlockTokenInfo?.(trimmed, activeComp);
        if (cbTok) {
          const pre = cbTok.exact ? '' : '~';
          tokBadge.textContent = cbTok.trimmed
            ? `${pre}${Z.tokens.formatTokCompact(cbTok.compressed)} / ${Z.tokens.formatTokCompact(cbTok.orig)} tok`
            : `${pre}${Z.tokens.formatTokCompact(cbTok.orig)} tok`;
        }
        if (trimBtn) {
          trimBtn.title = activeComp
            ? 'Restore full code block in AI context'
            : 'Trim middle from AI context (keep head & tail lines)';
          trimBtn.replaceChildren(makeSvg(ICONS.trimCut || ICONS.eye, 14));
        }
      };
      syncEyeUi(isCompressed);
      card._zsSetCompressed = (compressedNow) => {
        syncEyeUi(compressedNow);
        if (!card.classList.contains('collapsed') && card._zsCodeEl) {
          card._zsPendingHl = false;
          renderCodeCardBody(card, card._zsRawCode || trimmed, Boolean(trimmable && compressedNow));
        }
        const mdBody = card.closest?.('.zs-turn-body');
        mdBody?._zsMdCtrl?.syncWidth?.(false);
        Z.perf?.syncBidirectionalTurnWindow?.();
      };
      actions.push(tokBadge);
      if (trimBtn) actions.push(trimBtn);
    }

    const detectRunnableKind = (rawLang, rawCode) => {
      const l = String(rawLang || '').trim().toLowerCase();
      if (l === 'html' || l === 'htm' || l === 'xhtml' || l === 'svg') return 'html';
      if (l === 'css') return 'css';
      if (l === 'js' || l === 'javascript' || l === 'mjs') return 'js';
      const st = String(rawCode || '').trimStart();
      if (!l && (/^<!doctype\s+html/i.test(st) || /^<(html|svg)\b/i.test(st))) return 'html';
      return '';
    };

    const runnableKind = detectRunnableKind(lang, trimmed);
    let runnerWrap = null;
    let activeRunnerCleanup = null;

    const closeRunner = () => {
      if (activeRunnerCleanup) {
        activeRunnerCleanup();
        activeRunnerCleanup = null;
      }
      if (runnerWrap) {
        runnerWrap.remove();
        runnerWrap = null;
      }
      if (runBtn) runBtn.textContent = 'Run';
      const mdBody = card.closest?.('.zs-turn-body');
      mdBody?._zsMdCtrl?.syncWidth?.(false);
      Z.minimap?.scheduleUpdate?.();
    };

    const launchRunner = () => {
      if (!runnableKind) return;
      if (activeRunnerCleanup) {
        activeRunnerCleanup();
        activeRunnerCleanup = null;
      }
      if (card.classList.contains('collapsed')) {
        card.classList.remove('collapsed');
      }
      if (runnerWrap) runnerWrap.remove();

      const runId = `zs_run_${Math.random().toString(36).slice(2)}_${Date.now()}`;
      const consoleBox = h('div', { className: 'zs-runner-console' });
      const appendConsole = (level, text) => {
        if (consoleBox.children.length >= 200) return;
        const cls = level === 'error'
          ? 'zs-runner-line is-error'
          : (level === 'warn' ? 'zs-runner-line is-warn' : (level === 'muted' ? 'zs-runner-line is-muted' : 'zs-runner-line'));
        consoleBox.appendChild(h('div', { className: cls, textContent: String(text ?? '') }));
        consoleBox.scrollTop = consoleBox.scrollHeight;
      };

      const isVisual = runnableKind === 'html' || runnableKind === 'css';
      const iframe = h('iframe', {
        className: 'zs-runner-frame',
        sandbox: 'allow-scripts',
        style: isVisual ? '' : 'display:none;',
      });

      const bridgeScript = [
        '<script>',
        '(function(){',
        '  var RID = ' + JSON.stringify(runId) + ';',
        '  function fmt(a){',
        '    if (typeof a === "string") return a;',
        '    if (a instanceof Error) return a.stack || a.message || String(a);',
        '    try { return JSON.stringify(a, null, 2); } catch(_) { return String(a); }',
        '  }',
        '  function send(level, args){',
        '    try {',
        '      var msg = Array.prototype.slice.call(args).map(fmt).join(" ");',
        '      window.parent.postMessage({ __aisRunnerId: RID, type: "log", level: level, text: msg }, "*");',
        '    } catch(_){}',
        '  }',
        '  ["log","info","warn","error","dir"].forEach(function(k){',
        '    var orig = console[k] ? console[k].bind(console) : function(){};',
        '    console[k] = function(){ send(k === "error" ? "error" : (k === "warn" ? "warn" : "log"), arguments); return orig.apply(console, arguments); };',
        '  });',
        '  window.addEventListener("error", function(ev){ send("error", [ev.message || (ev.error && ev.error.message) || "Script error"]); });',
        '  window.addEventListener("unhandledrejection", function(ev){ send("error", ["Unhandled promise rejection:", ev.reason]); });',
        '})();',
        '<\/script>',
      ].join('\n');

      const codeText = String(card._zsRawCode ?? trimmed).replace(/<\/script>/gi, '<\\/script>');
      let docHtml = '';
      if (runnableKind === 'html') {
        const rawHtml = String(card._zsRawCode ?? trimmed);
        if (/<head[\s>]/i.test(rawHtml)) {
          docHtml = rawHtml.replace(/<head([^>]*)>/i, `<head$1>${bridgeScript}`);
        } else if (/<html[\s>]/i.test(rawHtml)) {
          docHtml = rawHtml.replace(/<html([^>]*)>/i, `<html$1><head>${bridgeScript}</head>`);
        } else {
          docHtml = `<!doctype html><html><head><meta charset="utf-8">${bridgeScript}</head><body>${rawHtml}</body></html>`;
        }
      } else if (runnableKind === 'css') {
        docHtml = `<!doctype html><html><head><meta charset="utf-8">${bridgeScript}<style>${String(card._zsRawCode ?? trimmed)}</style></head><body><div class="preview-box">CSS Preview Loaded</div></body></html>`;
      } else {
        docHtml = [
          '<!doctype html><html><head><meta charset="utf-8">',
          bridgeScript,
          '</head><body><script>',
          '(async function(){',
          '  try {',
          codeText,
          '    window.parent.postMessage({ __aisRunnerId: ' + JSON.stringify(runId) + ', type: "done" }, "*");',
          '  } catch (err) {',
          '    console.error(err);',
          '    window.parent.postMessage({ __aisRunnerId: ' + JSON.stringify(runId) + ', type: "done" }, "*");',
          '  }',
          '})();',
          '<\/script></body></html>',
        ].join('\n');
      }

      const blobUrl = URL.createObjectURL(new Blob([docHtml], { type: 'text/html;charset=utf-8' }));
      let revoked = false;
      const revokeBlob = () => {
        if (!revoked) {
          revoked = true;
          try { URL.revokeObjectURL(blobUrl); } catch (_) {}
        }
      };

      const onMsg = (ev) => {
        if (!runnerWrap?.isConnected) {
          closeRunner();
          return;
        }
        const d = ev.data;
        if (!d || d.__aisRunnerId !== runId) return;
        if (d.type === 'log') {
          appendConsole(d.level, d.text);
        } else if (d.type === 'done' && !isVisual && consoleBox.children.length === 0) {
          appendConsole('muted', '✓ Executed (no console output)');
        }
      };
      window.addEventListener('message', onMsg);
      iframe.addEventListener('load', () => {
        setTimeout(revokeBlob, 250);
      }, { once: true });
      iframe.src = blobUrl;

      activeRunnerCleanup = () => {
        window.removeEventListener('message', onMsg);
        revokeBlob();
      };

      runnerWrap = h('div', { className: 'zs-code-runner' },
        h('div', { className: 'zs-runner-head' },
          h('span', { className: 'zs-runner-title', textContent: isVisual ? 'Live Preview' : 'JS Console Output' }),
          h('div', { className: 'zs-runner-acts' },
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              textContent: 'Re-run',
              onClick: (e) => { e.stopPropagation(); launchRunner(); },
            }),
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              textContent: 'Clear',
              onClick: (e) => { e.stopPropagation(); consoleBox.replaceChildren(); },
            }),
            h('button', {
              type: 'button',
              className: 'zs-small-btn',
              textContent: 'Close',
              onClick: (e) => { e.stopPropagation(); closeRunner(); },
            })
          )
        ),
        iframe,
        consoleBox
      );
      card.appendChild(runnerWrap);
      if (runBtn) runBtn.textContent = 'Re-run';
      const mdBody = card.closest?.('.zs-turn-body');
      mdBody?._zsMdCtrl?.syncWidth?.(true);
      Z.minimap?.scheduleUpdate?.();
    };

    const runBtn = runnableKind ? h('button', {
      type: 'button',
      className: 'zs-small-btn zs-run-btn',
      textContent: 'Run',
      title: runnableKind === 'js' ? 'Run JavaScript in isolated sandbox' : 'Run live HTML/SVG/CSS preview in sandbox',
      onClick: (e) => {
        e.stopPropagation();
        launchRunner();
      },
    }) : null;

    const dlBtn = h('button', {
      type: 'button',
      className: 'zs-small-btn',
      textContent: 'Download',
      title: `Download ${suggested}`,
      onClick: (e) => {
        e.stopPropagation();
        smartDownloadCode(trimmed, lang);
      },
    });
    const copyBtn = h('button', {
      type: 'button',
      className: 'zs-small-btn',
      textContent: 'Copy',
      onClick: (e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(trimmed).catch(() => {});
        copyBtn.textContent = 'Copied';
        setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = 'Copy'; }, 1200);
      },
    });
    if (runBtn) actions.push(runBtn);
    actions.push(dlBtn, copyBtn);

    const head = h('div', {
      className: 'zs-code-head',
      title: 'Click header to collapse / expand',
      onClick: () => {
        const next = !card.classList.contains('collapsed');
        card.classList.toggle('collapsed', next);
        if (next) {
          card._zsCodeCtrl?.clear?.();
        } else if (card._zsPendingHl && card._zsCodeEl) {
          card._zsPendingHl = false;
          renderCodeCardBody(card, card._zsRawCode || '', card._zsIsCompressed);
        }
        if (stateKey) {
          if (next) {
            Z.uiState?.collapsedCodeBlocks?.add(stateKey);
            Z.uiState?.expandedCodeBlocks?.delete(stateKey);
          } else {
            Z.uiState?.collapsedCodeBlocks?.delete(stateKey);
            Z.uiState?.expandedCodeBlocks?.add(stateKey);
          }
        }
        if (next && Z.uiRefs?.scroller) {
          const scRect = Z.uiRefs.scroller.getBoundingClientRect();
          if (card.getBoundingClientRect().top < scRect.top) card.scrollIntoView({ block: 'start' });
        }
        if (ctx?.msg?.id) Z.perf?.invalidateTurnHeight?.(Z.db?.getActiveChat?.()?.id, ctx.msg.id);
        const mdBody = card.closest?.('.zs-turn-body');
        if (card._zsCodeCtrl && !next) card._zsCodeCtrl.syncWidth?.(false);
        mdBody?._zsMdCtrl?.syncWidth?.(true);
        Z.perf?.syncBidirectionalTurnWindow?.();
        Z.minimap?.scheduleUpdate?.();
        Z.turns?.syncPinnedSubheads?.();
      },
    },
      buildCodeHeaderMeta(lang, trimmed),
      h('div', { className: 'zs-code-actions' }, ...actions)
    );
    const codeEl = h('code');
    const pre = h('pre', { className: 'zs-code-pre' }, codeEl);
    card._zsCodeEl = codeEl;
    card._zsPreEl = pre;
    card._zsRawCode = trimmed;
    const isWindowedLen = trimmed.length >= (Z.perf?.CODE_WINDOW_MIN_CHARS || 24000);
    const deferHl = Boolean(
      Z.perf?.observeCodeCard && !isWindowedLen && (initCollapsed || (!isCompressed && trimmed.length > 1800) || Z.perf?.shouldDeferCodeHighlight?.())
    );
    if (initCollapsed && isWindowedLen) {
      card._zsPendingHl = true;
    } else if (deferHl) {
      codeEl.textContent = trimmed;
      Z.perf.observeCodeCard(card, codeEl, trimmed);
    } else {
      renderCodeCardBody(card, trimmed, isCompressed);
    }
    card.append(head, pre);
    return card;
  }

  let activeCiteMap = null;

  function renderMarkdownInto(container, mdText, keyPrefix = '', ctx = null) {
    const frag = document.createDocumentFragment();
    const blocks = parseMarkdownBlocks(mdText);
    const prevCiteMap = activeCiteMap;
    activeCiteMap = ctx?.citeMap || null;
    let codeIdx = 0;
    try {
      for (const b of blocks) {
        if (b.type === 'code') {
          const curIdx = codeIdx++;
          const stateKey = keyPrefix ? `${keyPrefix}:${curIdx}` : null;
          const cardCtx = ctx ? { ...ctx, cbIdx: curIdx } : null;
          frag.appendChild(buildCodeBlockCard(b.lang, b.content, stateKey, cardCtx));
        } else {
          renderProseInto(frag, b.content);
        }
      }
    } finally {
      activeCiteMap = prevCiteMap;
    }
    container.replaceChildren(frag);
    if (!ctx?.isStreaming && Z.perf?.maybeWindowMarkdown) {
      Z.perf.maybeWindowMarkdown(container, mdText, ctx);
    } else {
      container._zsMdCtrl = null;
    }
  }

  Z.md = {
    parseMarkdownBlocks,
    renderTeXToMathML,
    appendInlineNodes,
    renderProseInto,
    renderHighlightedCode,
    renderCodeCardBody,
    buildCodeBlockCard,
    renderMarkdownInto,
    smartDownloadCode,
  };
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 04_markdown.js <<<<<<<<<<<<<<<<<<<<


