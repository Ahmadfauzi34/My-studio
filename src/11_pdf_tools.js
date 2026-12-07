// >>>>>>>>>>>>>>>>>>>> МОДУЛЬ: 11_pdf_tools.js >>>>>>>>>>>>>>>>>>>>

/* === МОДУЛЬ 11: PDF-ПАРСЕР, АВТОНАРЕЗКА И ОБЛОЖКИ 1-Й СТРАНИЦЫ ===
 * Решает две задачи без внешних зависимостей:
 *   1. Достаёт превью 1-й страницы (JPEG/PNG/Flate-обложку или текстовый мини-рендер) в компактный WebP DataURL.
 *   2. Автоматически режет PDF с >900 страниц (жёсткий лимит Gemini API = 1000 стр.) или превышающие лимит байт
 *      (для Local <=14 МБ под inlineData, для Drive <=48 МБ) на валидные части p.X-Y.pdf.
 */
(() => {
  'use strict';

  const MODULE_ID = '11_pdf_tools';
  const Z = window.__aisZero;
  if (!Z || !Z.registerModule(MODULE_ID, { name: 'PDF Preview & Splitter' })) return;

  const PDF_LAT_DEC = new TextDecoder('latin1');
  const PDF_TXT_ENC = new TextEncoder();
  const PDF_MAX_PAGES_PER_PART = 900; // с запасом ниже жёсткого лимита Gemini 1000 страниц
  const PDF_MAX_LOCAL_BYTES = 24 * 1024 * 1024;
  const PDF_MAX_DRIVE_BYTES = 48 * 1024 * 1024;

  const coverUrlCache = new Map();
  const coverInflight = new Map();

  async function inflatePdfBytes(u8) {
    for (const fmt of ['deflate', 'deflate-raw']) {
      try {
        const ab = await new Response(
          new Blob([u8]).stream().pipeThrough(new DecompressionStream(fmt))
        ).arrayBuffer();
        return new Uint8Array(ab);
      } catch (_) {}
    }
    throw new Error('Failed to inflate PDF compressed stream');
  }

  function unfilterPngRowData(data, cols, colors = 1, bpc = 8) {
    const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
    const rowBytes = Math.ceil((cols * colors * bpc) / 8);
    const stride = rowBytes + 1;
    const rows = Math.floor(data.length / stride);
    const out = new Uint8Array(rows * rowBytes);
    let prevRow = new Uint8Array(rowBytes);
    for (let r = 0; r < rows; r++) {
      const srcOff = r * stride;
      const dstOff = r * rowBytes;
      const f = data[srcOff];
      for (let x = 0; x < rowBytes; x++) {
        const raw = data[srcOff + 1 + x];
        const a = x >= bpp ? out[dstOff + x - bpp] : 0;
        const b = prevRow[x];
        const c = x >= bpp ? prevRow[x - bpp] : 0;
        let val = raw;
        if (f === 1) val = (raw + a) & 0xFF;
        else if (f === 2) val = (raw + b) & 0xFF;
        else if (f === 3) val = (raw + ((a + b) >> 1)) & 0xFF;
        else if (f === 4) {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          val = (raw + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c))) & 0xFF;
        }
        out[dstOff + x] = val;
      }
      prevRow = out.subarray(dstOff, dstOff + rowBytes);
    }
    return out;
  }

  function findPdfBytes(hay, needleBytes, from = 0, to = hay.length) {
    const end = Math.min(to, hay.length) - needleBytes.length;
    outer: for (let i = Math.max(0, from); i <= end; i++) {
      for (let j = 0; j < needleBytes.length; j++) {
        if (hay[i + j] !== needleBytes[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  function findPdfDictEnd(str, startIdx) {
    let i = str.indexOf('<<', startIdx);
    if (i === -1) return -1;
    let depth = 0;
    const n = str.length;
    while (i < n) {
      const ch = str.charCodeAt(i);
      if (ch === 37) {
        const nl = str.indexOf('\n', i);
        i = nl === -1 ? n : nl + 1;
        continue;
      }
      if (ch === 40) {
        i++;
        let pDepth = 1;
        while (i < n && pDepth > 0) {
          const pc = str.charCodeAt(i);
          if (pc === 92) i += 2;
          else if (pc === 40) { pDepth++; i++; }
          else if (pc === 41) { pDepth--; i++; }
          else i++;
        }
        continue;
      }
      if (ch === 60 && str.charCodeAt(i + 1) === 60) { depth++; i += 2; continue; }
      if (ch === 62 && str.charCodeAt(i + 1) === 62) {
        depth--; i += 2;
        if (depth === 0) return i;
        continue;
      }
      if (ch === 60) {
        const close = str.indexOf('>', i + 1);
        i = close === -1 ? n : close + 1;
        continue;
      }
      i++;
    }
    return -1;
  }

  function scanPdfDictValues(dictStr) {
    const inner = dictStr.slice(2, -2);
    const out = new Map();
    let i = 0;
    const n = inner.length;
    const skipWs = () => {
      while (i < n) {
        const c = inner.charCodeAt(i);
        if (c === 37) { const nl = inner.indexOf('\n', i); i = nl === -1 ? n : nl + 1; }
        else if (c <= 32) i++;
        else break;
      }
    };
    const readToken = () => {
      skipWs();
      if (i >= n) return null;
      const start = i;
      const c = inner.charCodeAt(i);
      if (c === 60 && inner.charCodeAt(i + 1) === 60) {
        const end = findPdfDictEnd(inner, start);
        i = end === -1 ? n : end;
        return inner.slice(start, i);
      }
      if (c === 91) {
        i++;
        let d = 1;
        while (i < n && d > 0) {
          const ac = inner.charCodeAt(i);
          if (ac === 40) {
            i++; let pd = 1;
            while (i < n && pd > 0) {
              if (inner.charCodeAt(i) === 92) i += 2;
              else if (inner.charCodeAt(i) === 40) { pd++; i++; }
              else if (inner.charCodeAt(i) === 41) { pd--; i++; }
              else i++;
            }
          } else if (ac === 91) { d++; i++; }
          else if (ac === 93) { d--; i++; }
          else i++;
        }
        return inner.slice(start, i);
      }
      if (c === 40) {
        i++; let pd = 1;
        while (i < n && pd > 0) {
          if (inner.charCodeAt(i) === 92) i += 2;
          else if (inner.charCodeAt(i) === 40) { pd++; i++; }
          else if (inner.charCodeAt(i) === 41) { pd--; i++; }
          else i++;
        }
        return inner.slice(start, i);
      }
      if (c === 60) {
        const cl = inner.indexOf('>', i + 1);
        i = cl === -1 ? n : cl + 1;
        return inner.slice(start, i);
      }
      if (c === 47) {
        i++;
        while (i < n && inner.charCodeAt(i) > 32 && !'()<>[]{}/%'.includes(inner[i])) i++;
        return inner.slice(start, i);
      }
      const rest = inner.slice(i);
      const refM = rest.match(/^(\d+\s+\d+\s+R)(?=[\s()<>[\]{}/%]|$)/);
      if (refM) { i += refM[1].length; return refM[1]; }
      while (i < n && inner.charCodeAt(i) > 32 && !'()<>[]{}/%'.includes(inner[i])) i++;
      return inner.slice(start, i);
    };
    while (i < n) {
      skipWs();
      if (i >= n) break;
      if (inner.charCodeAt(i) !== 47) { i++; continue; }
      const key = readToken();
      if (!key) break;
      const val = readToken();
      if (val !== null) out.set(key.slice(1), val);
    }
    return out;
  }

  function extractPdfRefs(text) {
    const refs = [];
    const n = text.length;
    let i = 0;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 37) { const nl = text.indexOf('\n', i); i = nl === -1 ? n : nl + 1; continue; }
      if (c === 40) {
        i++; let pd = 1;
        while (i < n && pd > 0) {
          if (text.charCodeAt(i) === 92) i += 2;
          else if (text.charCodeAt(i) === 40) { pd++; i++; }
          else if (text.charCodeAt(i) === 41) { pd--; i++; }
          else i++;
        }
        continue;
      }
      if (c === 60) {
        if (text.charCodeAt(i + 1) === 60) { i += 2; continue; }
        const cl = text.indexOf('>', i + 1);
        i = cl === -1 ? n : cl + 1;
        continue;
      }
      if (c >= 48 && c <= 57 && (i === 0 || /[\s[\]<>/{}()]/.test(text[i - 1]))) {
        const m = text.slice(i, i + 28).match(/^(\d+)\s+\d+\s+R(?=[\s()<>[\]{}/%]|$)/);
        if (m) {
          refs.push(Number(m[1]));
          i += m[0].length;
          continue;
        }
      }
      i++;
    }
    return refs;
  }

  function rewritePdfRefs(text, idMap) {
    let out = '';
    let last = 0;
    const n = text.length;
    let i = 0;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 37) { const nl = text.indexOf('\n', i); i = nl === -1 ? n : nl + 1; continue; }
      if (c === 40) {
        i++; let pd = 1;
        while (i < n && pd > 0) {
          if (text.charCodeAt(i) === 92) i += 2;
          else if (text.charCodeAt(i) === 40) { pd++; i++; }
          else if (text.charCodeAt(i) === 41) { pd--; i++; }
          else i++;
        }
        continue;
      }
      if (c === 60) {
        if (text.charCodeAt(i + 1) === 60) { i += 2; continue; }
        const cl = text.indexOf('>', i + 1);
        i = cl === -1 ? n : cl + 1;
        continue;
      }
      if (c === 47) {
        i++;
        while (i < n && text.charCodeAt(i) > 32 && !'()<>[]{}/%'.includes(text[i])) i++;
        continue;
      }
      if (c >= 48 && c <= 57 && (i === 0 || /[\s[\]<>/{}()]/.test(text[i - 1]))) {
        const m = text.slice(i, i + 28).match(/^(\d+)\s+\d+\s+R(?=[\s()<>[\]{}/%]|$)/);
        if (m) {
          const oldId = Number(m[1]);
          const newId = idMap.get(oldId);
          out += text.slice(last, i) + (newId ? `${newId} 0 R` : 'null');
          i += m[0].length;
          last = i;
          continue;
        }
      }
      i++;
    }
    out += text.slice(last);
    return out;
  }

  async function parsePdfDocumentForSplit(bytes, opts = {}) {
    const headStr = PDF_LAT_DEC.decode(bytes.subarray(0, Math.min(2048, bytes.length)));
    const pdfIdx = headStr.indexOf('%PDF-');
    if (pdfIdx === -1) throw new Error('Invalid PDF header.');
    const pdfStart = pdfIdx;
    const tailStr = PDF_LAT_DEC.decode(bytes.subarray(Math.max(0, bytes.length - 4096)));
    const sxMatches = [...tailStr.matchAll(/startxref\s+(\d+)/g)];
    if (!sxMatches.length) throw new Error('PDF startxref marker not found.');
    const firstXrefOff = pdfStart + Number(sxMatches[sxMatches.length - 1][1]);

    const objTable = new Map();
    const directCache = new Map();
    const objStmCache = new Map();

    const readRawAt = (off, maxLen = 65536) => {
      const slice = bytes.subarray(off, Math.min(bytes.length, off + maxLen));
      return PDF_LAT_DEC.decode(slice);
    };

    const parseDirectObj = async (off) => {
      let win = 8192;
      let chunk = readRawAt(off, win);
      const hdrM = chunk.match(/^\s*\d+\s+\d+\s+obj\b\s*/);
      if (!hdrM) return null;
      let pos = hdrM[0].length;
      while (pos < chunk.length && chunk.charCodeAt(pos) === 37) {
        const nl = chunk.indexOf('\n', pos);
        pos = nl === -1 ? chunk.length : nl + 1;
      }
      while (chunk.indexOf('<<', pos) !== -1 && findPdfDictEnd(chunk, pos) === -1 && off + win < bytes.length && win < 2097152) {
        win *= 2;
        chunk = readRawAt(off, win);
      }
      const dStart = chunk.indexOf('<<', pos);
      const dEnd = dStart !== -1 && dStart - pos < 16 ? findPdfDictEnd(chunk, dStart) : -1;
      if (dEnd !== -1) {
        const dictStr = chunk.slice(dStart, dEnd);
        const afterDict = chunk.slice(dEnd);
        const stM = afterDict.match(/^(\s*)stream(?:\r\n|\n|\r)/);
        if (stM) {
          const dictMap = scanPdfDictValues(dictStr);
          let streamLen = -1;
          const lenVal = dictMap.get('Length');
          if (lenVal) {
            if (/^\d+$/.test(lenVal)) streamLen = Number(lenVal);
            else {
              const rm = lenVal.match(/^(\d+)\s+\d+\s+R$/);
              if (rm) {
                const resolved = await getObject(Number(rm[1]));
                const nm = resolved?.body?.trim().match(/^\d+$/);
                if (nm) streamLen = Number(nm[0]);
              }
            }
          }
          const streamDataOff = off + dEnd + stM[0].length;
          if (streamLen < 0) {
            const endPos = findPdfBytes(bytes, PDF_TXT_ENC.encode('endstream'), streamDataOff);
            if (endPos === -1) throw new Error('Malformed PDF stream.');
            let trim = endPos;
            if (trim > streamDataOff && bytes[trim - 1] === 10) trim--;
            if (trim > streamDataOff && bytes[trim - 1] === 13) trim--;
            streamLen = trim - streamDataOff;
          }
          return {
            isStream: true,
            dictStr,
            dictMap,
            streamBytes: bytes.subarray(streamDataOff, streamDataOff + streamLen),
            byteSize: dictStr.length + streamLen + 24,
          };
        }
      }
      const scanFrom = dEnd !== -1 ? dEnd : pos;
      let eoIdx = chunk.indexOf('endobj', scanFrom);
      while (eoIdx === -1 && off + win < bytes.length && win < 4194304) {
        win *= 2;
        chunk = readRawAt(off, win);
        eoIdx = chunk.indexOf('endobj', scanFrom);
      }
      const body = eoIdx !== -1 ? chunk.slice(pos, eoIdx).trim() : chunk.slice(pos).trim();
      const dictMap = (dEnd !== -1 && body.startsWith('<<')) ? scanPdfDictValues(chunk.slice(dStart, dEnd)) : null;
      return { isStream: false, body, dictStr: dictMap ? chunk.slice(dStart, dEnd) : '', dictMap, byteSize: body.length + 16 };
    };

    const loadObjStm = async (stmId) => {
      if (objStmCache.has(stmId)) return objStmCache.get(stmId);
      const stm = await getObject(stmId);
      if (!stm?.isStream) throw new Error(`Invalid ObjStm ${stmId}`);
      const nCount = Number(stm.dictMap.get('N') || 0);
      const firstOff = Number(stm.dictMap.get('First') || 0);
      const flate = String(stm.dictMap.get('Filter') || '').includes('FlateDecode');
      const raw = flate ? await inflatePdfBytes(stm.streamBytes) : stm.streamBytes;
      const decodedStr = PDF_LAT_DEC.decode(raw);
      const hdrNums = decodedStr.slice(0, firstOff).trim().split(/\s+/).map(Number);
      const hdrPairs = [];
      for (let i = 0; i < nCount; i++) hdrPairs.push({ oid: hdrNums[i * 2], rel: hdrNums[i * 2 + 1] });
      const byRel = [...hdrPairs].sort((a, b) => a.rel - b.rel);
      const nextRelByOid = new Map();
      for (let i = 0; i < byRel.length; i++) {
        let nr = decodedStr.length - firstOff;
        for (let j = i + 1; j < byRel.length; j++) {
          if (byRel[j].rel > byRel[i].rel) { nr = byRel[j].rel; break; }
        }
        nextRelByOid.set(byRel[i].oid, nr);
      }
      const entries = new Map();
      for (const { oid, rel } of hdrPairs) {
        const nextRel = nextRelByOid.get(oid) ?? (decodedStr.length - firstOff);
        const body = decodedStr.slice(firstOff + rel, firstOff + nextRel).trim();
        const dictEnd = body.startsWith('<<') ? findPdfDictEnd(body, 0) : -1;
        const dictMap = dictEnd !== -1 ? scanPdfDictValues(body.slice(0, dictEnd)) : null;
        entries.set(oid, { isStream: false, body, dictStr: dictMap ? body.slice(0, dictEnd) : '', dictMap, byteSize: body.length + 16 });
      }
      objStmCache.set(stmId, entries);
      return entries;
    };

    const getObject = async (objId) => {
      if (directCache.has(objId)) return directCache.get(objId);
      const entry = objTable.get(objId);
      if (!entry) return null;
      if (entry.type === 1) {
        const obj = await parseDirectObj(entry.off);
        if (obj) directCache.set(objId, obj);
        return obj;
      }
      if (entry.type === 2) {
        const entries = await loadObjStm(entry.stmId);
        const obj = entries.get(objId) || null;
        if (obj) directCache.set(objId, obj);
        return obj;
      }
      return null;
    };

    let rootRef = null;
    let encrypted = false;
    const seenXrefs = new Set();
    let curOff = firstXrefOff;
    while (curOff >= 0 && !seenXrefs.has(curOff)) {
      seenXrefs.add(curOff);
      let xrefWin = 262144;
      let s = readRawAt(curOff, xrefWin);
      if (/^\s*xref\b/.test(s)) {
        while (s.indexOf('trailer') === -1 && curOff + xrefWin < bytes.length && xrefWin < 2097152) {
          xrefWin *= 2;
          s = readRawAt(curOff, xrefWin);
        }
        const trIdx = s.indexOf('trailer');
        const tableStr = trIdx !== -1 ? s.slice(0, trIdx) : s;
        const lines = tableStr.replace(/^\s*xref\s*/, '').split(/\r?\n/);
        let li = 0;
        while (li < lines.length) {
          const hdr = lines[li]?.trim();
          li++;
          if (!hdr) continue;
          const hm = hdr.match(/^(\d+)\s+(\d+)$/);
          if (!hm) continue;
          const startId = Number(hm[1]);
          const cnt = Number(hm[2]);
          for (let j = 0; j < cnt && li < lines.length; j++, li++) {
            const em = lines[li].match(/^(\d{10})\s+(\d{5})\s+([fn])/);
            if (em && em[3] === 'n' && !objTable.has(startId + j)) {
              objTable.set(startId + j, { type: 1, off: pdfStart + Number(em[1]) });
            }
          }
        }
        if (trIdx !== -1) {
          const dEnd = findPdfDictEnd(s, trIdx);
          const trMap = dEnd !== -1 ? scanPdfDictValues(s.slice(s.indexOf('<<', trIdx), dEnd)) : new Map();
          if (trMap.has('Encrypt')) encrypted = true;
          if (!rootRef && trMap.has('Root')) {
            const rm = trMap.get('Root').match(/^(\d+)\s+\d+\s+R/);
            if (rm) rootRef = Number(rm[1]);
          }
          const prevStr = trMap.get('Prev');
          curOff = prevStr && /^\d+$/.test(prevStr) ? pdfStart + Number(prevStr) : -1;
        } else {
          curOff = -1;
        }
      } else {
        const xrefObj = await parseDirectObj(curOff);
        if (!xrefObj?.isStream) break;
        const dm = xrefObj.dictMap;
        if (dm.has('Encrypt')) encrypted = true;
        if (!rootRef && dm.has('Root')) {
          const rm = dm.get('Root').match(/^(\d+)\s+\d+\s+R/);
          if (rm) rootRef = Number(rm[1]);
        }
        const sizeVal = Number(dm.get('Size') || 0);
        const wArr = (dm.get('W') || '').replace(/[\[\]]/g, '').trim().split(/\s+/).map(Number);
        const idxArr = dm.has('Index')
          ? dm.get('Index').replace(/[\[\]]/g, '').trim().split(/\s+/).map(Number)
          : [0, sizeVal];
        const flate = String(dm.get('Filter') || '').includes('FlateDecode');
        let raw = flate ? await inflatePdfBytes(xrefObj.streamBytes) : xrefObj.streamBytes;
        const dpStr = dm.get('DecodeParms') || '';
        const predM = dpStr.match(/\/Predictor\s+(\d+)/);
        if (predM && Number(predM[1]) >= 10) {
          const colsM = dpStr.match(/\/Columns\s+(\d+)/);
          const cols = colsM ? Number(colsM[1]) : (wArr[0] + wArr[1] + wArr[2]);
          raw = unfilterPngRowData(raw, cols);
        }
        const readInt = (pos, w) => {
          let v = 0;
          for (let k = 0; k < w; k++) v = (v * 256) + raw[pos + k];
          return v;
        };
        const rowLen = wArr[0] + wArr[1] + wArr[2];
        let bytePos = 0;
        for (let si = 0; si < idxArr.length; si += 2) {
          const startId = idxArr[si];
          const cnt = idxArr[si + 1];
          for (let j = 0; j < cnt && bytePos + rowLen <= raw.length; j++) {
            const type = wArr[0] === 0 ? 1 : readInt(bytePos, wArr[0]);
            const f2 = readInt(bytePos + wArr[0], wArr[1]);
            const f3 = readInt(bytePos + wArr[0] + wArr[1], wArr[2]);
            const oid = startId + j;
            if (!objTable.has(oid)) {
              if (type === 1) objTable.set(oid, { type: 1, off: pdfStart + f2 });
              else if (type === 2) objTable.set(oid, { type: 2, stmId: f2, idx: f3 });
            }
            bytePos += rowLen;
          }
        }
        const prevStr = dm.get('Prev');
        curOff = prevStr && /^\d+$/.test(prevStr) ? pdfStart + Number(prevStr) : -1;
      }
    }

    if (encrypted) throw new Error('Encrypted PDFs cannot be split automatically.');
    if (!rootRef) throw new Error('PDF /Root Catalog not found.');

    const catalogObj = await getObject(rootRef);
    const pagesM = String(catalogObj?.dictMap?.get('Pages') || '').match(/^(\d+)\s+\d+\s+R/);
    if (!pagesM) throw new Error('PDF /Pages root not found.');
    const pagesRootId = Number(pagesM[1]);
    const pagesRootObj = await getObject(pagesRootId);
    const declaredCount = Number(pagesRootObj?.dictMap?.get('Count') || 0);

    const pages = [];
    const INHERITABLE = ['Resources', 'MediaBox', 'CropBox', 'Rotate'];
    const maxPages = opts.maxPages ? Number(opts.maxPages) : 0;
    const resolveKidsRefs = async (rawVal) => {
      const s = String(rawVal || '').trim();
      const rm = s.match(/^(\d+)\s+\d+\s+R$/);
      if (rm) {
        const arrObj = await getObject(Number(rm[1]));
        return extractPdfRefs(arrObj?.body || '');
      }
      return extractPdfRefs(s);
    };

    const walkPages = async (nodeId, inherited) => {
      if (maxPages && pages.length >= maxPages) return;
      const obj = await getObject(nodeId);
      if (!obj?.dictMap) return;
      const dm = obj.dictMap;
      const nextInh = new Map(inherited);
      for (const k of INHERITABLE) {
        if (dm.has(k)) nextInh.set(k, dm.get(k));
      }
      const typ = dm.get('Type');
      if (typ === '/Pages' || dm.has('Kids')) {
        const kidsRefs = await resolveKidsRefs(dm.get('Kids') || '');
        for (const kidId of kidsRefs) {
          if (maxPages && pages.length >= maxPages) break;
          await walkPages(kidId, nextInh);
        }
      } else if (typ === '/Page' || dm.has('Contents') || nextInh.has('MediaBox')) {
        pages.push({ origId: nodeId, obj, dictMap: dm, inherited: nextInh });
      }
    };
    await walkPages(pagesRootId, new Map());
    if (!pages.length) throw new Error('PDF contains no readable pages.');

    const pageIdSet = new Set(pages.map((p) => p.origId));
    const buildCleanPageDictMap = (page) => {
      const m = new Map(page.dictMap);
      m.set('Type', '/Page');
      for (const [k, v] of page.inherited) {
        if (!m.has(k)) m.set(k, v);
      }
      m.delete('Parent');
      m.delete('B');
      m.delete('Annots');
      return m;
    };

    const serializeDictMap = (m, extraPairs = '') => {
      let outStr = '<<';
      for (const [k, v] of m) outStr += `/${k} ${v} `;
      outStr += extraPairs + '>>';
      return outStr;
    };

    const resolveDictFromVal = async (val) => {
      const s = String(val || '').trim();
      if (!s) return null;
      const rm = s.match(/^(\d+)\s+\d+\s+R$/);
      if (rm) {
        const obj = await getObject(Number(rm[1]));
        return obj?.dictMap || null;
      }
      return s.startsWith('<<') ? scanPdfDictValues(s) : null;
    };

    const getStreamDecodedLatin1 = async (obj) => {
      if (!obj?.isStream) return null;
      if (obj._decodedLatin1 !== undefined) return obj._decodedLatin1;
      const f = String(obj.dictMap?.get('Filter') || '').trim();
      let rawBytes = null;
      if (!f || f === '[]') {
        rawBytes = obj.streamBytes;
      } else if (/^(?:\/FlateDecode|\[\s*\/FlateDecode\s*\])$/.test(f) && !obj.dictMap?.has('DecodeParms')) {
        try { rawBytes = await inflatePdfBytes(obj.streamBytes); } catch (_) { rawBytes = null; }
      }
      obj._decodedLatin1 = rawBytes ? PDF_LAT_DEC.decode(rawBytes) : null;
      return obj._decodedLatin1;
    };

    const resolveStreamIdsFromVal = async (val) => {
      const s = String(val || '').trim();
      if (!s) return [];
      const rm = s.match(/^(\d+)\s+\d+\s+R$/);
      if (rm) {
        const oid = Number(rm[1]);
        const obj = await getObject(oid);
        if (obj?.isStream) return [oid];
        if (obj?.body && obj.body.trim().startsWith('[')) return extractPdfRefs(obj.body);
        return [];
      }
      return extractPdfRefs(s);
    };

    const extractNamesFromContentText = (txt) => {
      const names = new Set();
      let i = 0;
      const n = txt.length;
      while (i < n) {
        const c = txt.charCodeAt(i);
        if (c === 37) { const nl = txt.indexOf('\n', i); i = nl === -1 ? n : nl + 1; continue; }
        if (c === 40) {
          i++; let pd = 1;
          while (i < n && pd > 0) {
            if (txt.charCodeAt(i) === 92) i += 2;
            else if (txt.charCodeAt(i) === 40) { pd++; i++; }
            else if (txt.charCodeAt(i) === 41) { pd--; i++; }
            else i++;
          }
          continue;
        }
        if (c === 60) {
          const cl = txt.indexOf('>', i + 1);
          i = cl === -1 ? n : cl + 1;
          continue;
        }
        if (c === 47) {
          i++;
          const st = i;
          while (i < n && txt.charCodeAt(i) > 32 && !'()<>[]{}/%'.includes(txt[i])) i++;
          if (i > st) names.add(txt.slice(st, i));
          continue;
        }
        i++;
      }
      return names;
    };

    const RESOURCE_SUBDICT_KEYS = ['XObject', 'Font', 'ExtGState', 'ColorSpace', 'Pattern', 'Shading', 'Properties'];

    const getPageResourceUsage = async (page) => {
      if (page._usageChecked) return page._usageInfo;
      page._usageChecked = true;
      const cleanMap = buildCleanPageDictMap(page);
      const resVal = String(cleanMap.get('Resources') || '').trim();
      const contentsVal = cleanMap.get('Contents');
      const contentIds = await resolveStreamIdsFromVal(contentsVal);
      if (!contentIds.length || !resVal) {
        page._usageInfo = null;
        return null;
      }

      const usedNames = new Set();
      for (const cid of contentIds) {
        const cObj = await getObject(cid);
        const txt = await getStreamDecodedLatin1(cObj);
        if (txt === null) {
          page._usageInfo = null;
          return null;
        }
        for (const nm of extractNamesFromContentText(txt)) usedNames.add(nm);
      }

      const resMap = await resolveDictFromVal(resVal);
      if (!resMap) {
        page._usageInfo = null;
        return null;
      }

      // Рекурсивно заглядываем внутрь используемых Form XObjects (/TPL* и т.п.), чтобы не выкинуть их шрифты/картинки
      const xobjMap = await resolveDictFromVal(resMap.get('XObject'));
      if (xobjMap) {
        const formQ = [];
        const visitedFormNames = new Set();
        for (const nm of usedNames) {
          if (xobjMap.has(nm)) { formQ.push(nm); visitedFormNames.add(nm); }
        }
        while (formQ.length > 0) {
          const nm = formQ.shift();
          for (const xid of extractPdfRefs(String(xobjMap.get(nm) || ''))) {
            const xo = await getObject(xid);
            if (!xo?.isStream || xo.dictMap?.get('Subtype') !== '/Form') continue;
            const fTxt = await getStreamDecodedLatin1(xo);
            if (fTxt === null) {
              page._usageInfo = null;
              return null;
            }
            for (const subNm of extractNamesFromContentText(fTxt)) {
              usedNames.add(subNm);
              if (xobjMap.has(subNm) && !visitedFormNames.has(subNm)) {
                visitedFormNames.add(subNm);
                formQ.push(subNm);
              }
            }
          }
        }
      }

      const rm = resVal.match(/^(\d+)\s+\d+\s+R$/);
      const resRefId = rm ? Number(rm[1]) : 0;
      page._usageInfo = { resRefId, resMap, usedNames };
      return page._usageInfo;
    };

    const getPrunedPageDirectRefs = async (page) => {
      const dm = buildCleanPageDictMap(page);
      const usage = await getPageResourceUsage(page);
      if (!usage) return extractPdfRefs(serializeDictMap(dm));

      const refs = [];
      for (const [k, v] of dm) {
        if (k === 'Resources') continue;
        for (const r of extractPdfRefs(String(v))) refs.push(r);
      }
      for (const [rk, rv] of usage.resMap) {
        if (!RESOURCE_SUBDICT_KEYS.includes(rk)) {
          for (const r of extractPdfRefs(String(rv))) refs.push(r);
          continue;
        }
        const subMap = await resolveDictFromVal(rv);
        if (!subMap) {
          for (const r of extractPdfRefs(String(rv))) refs.push(r);
          continue;
        }
        for (const [sk, sv] of subMap) {
          if (usage.usedNames.has(sk)) {
            for (const r of extractPdfRefs(String(sv))) refs.push(r);
          }
        }
      }
      return refs;
    };

    const buildFilteredResourceDictMap = async (resMap, allowedNames) => {
      const outMap = new Map();
      for (const [rk, rv] of resMap) {
        if (!RESOURCE_SUBDICT_KEYS.includes(rk)) {
          outMap.set(rk, rv);
          continue;
        }
        const subMap = await resolveDictFromVal(rv);
        if (!subMap) {
          outMap.set(rk, rv);
          continue;
        }
        const keptSub = new Map();
        for (const [sk, sv] of subMap) {
          if (allowedNames.has(sk)) keptSub.set(sk, sv);
        }
        if (keptSub.size > 0) {
          outMap.set(rk, serializeDictMap(keptSub));
        }
      }
      return outMap;
    };

    const buildSubsetBlob = async (pageSlice) => {
      const keptPageMaps = pageSlice.map((p) => buildCleanPageDictMap(p));

      // Группируем страницы куска по общим непрямым словарям /Resources, чтобы вырезать неиспользуемые чужие TPL*/Image/Font
      const resGroupMeta = new Map();
      const pageUsages = [];
      for (let i = 0; i < pageSlice.length; i++) {
        const usage = await getPageResourceUsage(pageSlice[i]);
        pageUsages.push(usage);
        if (usage && usage.resRefId) {
          let g = resGroupMeta.get(usage.resRefId);
          if (!g) {
            g = { valid: true, resMap: usage.resMap, names: new Set() };
            resGroupMeta.set(usage.resRefId, g);
          }
          for (const nm of usage.usedNames) g.names.add(nm);
        } else if (!usage) {
          const rv = String(keptPageMaps[i].get('Resources') || '').trim();
          const rm = rv.match(/^(\d+)\s+\d+\s+R$/);
          if (rm) {
            const rid = Number(rm[1]);
            resGroupMeta.set(rid, { valid: false, resMap: null, names: null });
          }
        }
      }

      const syntheticResObjs = new Map();
      for (const [rid, g] of resGroupMeta) {
        if (!g.valid || !g.resMap) continue;
        const filteredMap = await buildFilteredResourceDictMap(g.resMap, g.names);
        const dictStr = serializeDictMap(filteredMap);
        syntheticResObjs.set(rid, { isStream: false, body: dictStr, dictStr, dictMap: filteredMap, byteSize: dictStr.length + 16 });
      }

      for (let i = 0; i < pageSlice.length; i++) {
        const usage = pageUsages[i];
        if (usage && !usage.resRefId && usage.resMap) {
          const filteredMap = await buildFilteredResourceDictMap(usage.resMap, usage.usedNames);
          keptPageMaps[i].set('Resources', serializeDictMap(filteredMap));
        }
      }

      const visited = new Set();
      const order = [];
      const q = [];

      for (let i = 0; i < pageSlice.length; i++) {
        for (const rid of extractPdfRefs(serializeDictMap(keptPageMaps[i]))) {
          if (!pageIdSet.has(rid) && rid !== pagesRootId && !visited.has(rid)) {
            visited.add(rid);
            q.push(rid);
          }
        }
      }

      while (q.length > 0) {
        const id = q.shift();
        const obj = syntheticResObjs.has(id) ? syntheticResObjs.get(id) : await getObject(id);
        if (!obj) continue;
        order.push(id);
        const srcText = obj.isStream ? obj.dictStr : obj.body;
        for (const rid of extractPdfRefs(srcText)) {
          if (!pageIdSet.has(rid) && rid !== pagesRootId && !visited.has(rid)) {
            visited.add(rid);
            q.push(rid);
          }
        }
      }

      const idMap = new Map();
      let nextId = 3;
      const newPageIds = [];
      for (let i = 0; i < pageSlice.length; i++) {
        const nid = nextId++;
        newPageIds.push(nid);
        idMap.set(pageSlice[i].origId, nid);
      }
      for (const oldId of order) idMap.set(oldId, nextId++);

      const blobParts = [];
      const offsets = new Array(nextId);
      let cursor = 0;
      const pushAscii = (str) => {
        const b = PDF_TXT_ENC.encode(str);
        blobParts.push(b);
        cursor += b.length;
      };
      const pushRaw = (u8) => {
        blobParts.push(u8);
        cursor += u8.length;
      };

      pushRaw(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 37, 226, 227, 207, 211, 10]));
      offsets[1] = cursor;
      pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
      offsets[2] = cursor;
      pushAscii(`2 0 obj\n<< /Type /Pages /Kids [${newPageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${newPageIds.length} >>\nendobj\n`);

      for (let i = 0; i < pageSlice.length; i++) {
        const nid = newPageIds[i];
        offsets[nid] = cursor;
        const pBody = rewritePdfRefs(serializeDictMap(keptPageMaps[i], '/Parent 2 0 R '), idMap);
        pushAscii(`${nid} 0 obj\n${pBody}\nendobj\n`);
      }

      for (const oldId of order) {
        const nid = idMap.get(oldId);
        const obj = syntheticResObjs.has(oldId) ? syntheticResObjs.get(oldId) : directCache.get(oldId);
        if (!obj) continue;
        offsets[nid] = cursor;
        if (obj.isStream) {
          const cleanDictMap = scanPdfDictValues(rewritePdfRefs(obj.dictStr, idMap));
          cleanDictMap.set('Length', String(obj.streamBytes.length));
          pushAscii(`${nid} 0 obj\n${serializeDictMap(cleanDictMap)}\nstream\n`);
          pushRaw(obj.streamBytes);
          pushAscii('\nendstream\nendobj\n');
        } else {
          pushAscii(`${nid} 0 obj\n${rewritePdfRefs(obj.body, idMap)}\nendobj\n`);
        }
      }

      const xrefStart = cursor;
      let xrefStr = `xref\n0 ${nextId}\n0000000000 65535 f \n`;
      for (let id = 1; id < nextId; id++) {
        xrefStr += `${String(offsets[id] || 0).padStart(10, '0')} 00000 n \n`;
      }
      xrefStr += `trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
      pushAscii(xrefStr);
      return new Blob(blobParts, { type: 'application/pdf' });
    };

    return {
      pages,
      declaredCount: declaredCount > 0 ? declaredCount : pages.length,
      getObject,
      getStreamDecodedLatin1,
      resolveStreamIdsFromVal,
      getPrunedPageDirectRefs,
      buildCleanPageDictMap,
      serializeDictMap,
      buildSubsetBlob,
    };
  }

  function scaleBitmapToCoverWebp(srcCanvasOrBmp, srcW, srcH, maxW = 520) {
    const scale = srcW > maxW ? (maxW / srcW) : 1;
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));
    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(srcCanvasOrBmp, 0, 0, outW, outH);
    try { return c.toDataURL('image/webp', 0.88); } catch (_) {
      try { return c.toDataURL('image/jpeg', 0.88); } catch (__) { return ''; }
    }
  }

  function decodeUtf16BeHex(hexStr) {
    const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '');
    if (!clean) return '';
    if (clean.length <= 2) {
      return String.fromCharCode(parseInt(clean, 16));
    }
    let out = '';
    for (let i = 0; i + 3 < clean.length; i += 4) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
    }
    return out;
  }

  function parseToUnicodeCMap(cmapText) {
    const map = new Map();
    let codeHexLen = 4;
    const csM = cmapText.match(/begincodespacerange\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*endcodespacerange/);
    if (csM && csM[1].length >= 2) {
      codeHexLen = csM[1].length <= 2 ? 2 : 4;
    }

    const bfCharRe = /beginbfchar([\s\S]*?)endbfchar/g;
    let m;
    while ((m = bfCharRe.exec(cmapText))) {
      const pairRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
      let pm;
      while ((pm = pairRe.exec(m[1]))) {
        const key = pm[1].toUpperCase().padStart(codeHexLen, '0');
        map.set(key, decodeUtf16BeHex(pm[2]));
      }
    }

    const bfRangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((m = bfRangeRe.exec(cmapText))) {
      const body = m[1];
      const rangeRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:\[([\s\S]*?)\]|<([0-9a-fA-F]+)>)/g;
      let rm;
      while ((rm = rangeRe.exec(body))) {
        const lo = parseInt(rm[1], 16);
        const hi = parseInt(rm[2], 16);
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo || (hi - lo) > 4096) continue;
        const hexLen = Math.max(codeHexLen, rm[1].length);
        if (rm[3] !== undefined) {
          const arrHex = [...rm[3].matchAll(/<([0-9a-fA-F]+)>/g)].map(x => x[1]);
          for (let k = 0; k <= hi - lo && k < arrHex.length; k++) {
            const key = (lo + k).toString(16).toUpperCase().padStart(hexLen, '0');
            map.set(key, decodeUtf16BeHex(arrHex[k]));
          }
        } else if (rm[4]) {
          let dstCode = parseInt(rm[4], 16);
          for (let k = 0; k <= hi - lo; k++) {
            const key = (lo + k).toString(16).toUpperCase().padStart(hexLen, '0');
            map.set(key, String.fromCodePoint(dstCode + k));
          }
        }
      }
    }
    return { codeHexLen, map };
  }

  async function extractPdfMetaAndCover(bytesOrBlob) {
    let bytes = bytesOrBlob;
    if (bytesOrBlob instanceof Blob) bytes = new Uint8Array(await bytesOrBlob.arrayBuffer());
    else if (bytesOrBlob instanceof Uint8Array) bytes = bytesOrBlob;
    else if (ArrayBuffer.isView(bytesOrBlob)) bytes = new Uint8Array(bytesOrBlob.buffer, bytesOrBlob.byteOffset, bytesOrBlob.byteLength);
    else if (bytesOrBlob && typeof bytesOrBlob.byteLength === 'number' && typeof bytesOrBlob.slice === 'function') bytes = new Uint8Array(bytesOrBlob);
    if (!bytes || bytes.length < 32) return { pageCount: 0, coverUrl: '' };

    const doc = await parsePdfDocumentForSplit(bytes, { maxPages: 3 });
    const pageCount = Number(doc.declaredCount) || doc.pages.length || 1;
    if (!doc.pages?.length) return { pageCount, coverUrl: '' };

    const resolveDict = async (rawVal) => {
      if (!rawVal) return null;
      const rm = String(rawVal).trim().match(/^(\d+)\s+\d+\s+R$/);
      if (rm) {
        const obj = await doc.getObject(Number(rm[1]));
        return obj?.dictMap || null;
      }
      const s = String(rawVal).trim();
      return s.startsWith('<<') ? scanPdfDictValues(s) : null;
    };

    const resolveIntVal = async (rawVal, fallback = 0) => {
      const s = String(rawVal || '').trim();
      if (/^\d+$/.test(s)) return Number(s);
      const rm = s.match(/^(\d+)\s+\d+\s+R$/);
      if (rm) {
        const o = await doc.getObject(Number(rm[1]));
        const nm = String(o?.body || '').trim().match(/^\d+$/);
        if (nm) return Number(nm[0]);
      }
      return fallback;
    };

    for (const pageCandidate of doc.pages) {
      const visitedXObj = new Set();
      const imgCandidates = [];
      const formStreamIds = [];
      const usedResVals = [];
      const cIds = await doc.resolveStreamIdsFromVal(pageCandidate.dictMap.get('Contents'));
      const contentTexts = [];
      const contentUsedNames = new Set();
      for (const cid of cIds) {
        const co = await doc.getObject(cid);
        const t = await doc.getStreamDecodedLatin1(co);
        if (t) {
          contentTexts.push(t);
          const reN = /\/([A-Za-z0-9._+-]+)/g;
          let nm;
          while ((nm = reN.exec(t))) contentUsedNames.add(nm[1]);
        }
      }

      const pRes = pageCandidate.dictMap.get('Resources') || pageCandidate.inherited?.get('Resources');
      if (pRes) usedResVals.push(pRes);

      const scanResourcesImgs = async (resVal, depth, nameFilter) => {
        if (!resVal || depth > 2) return;
        const resMap = await resolveDict(resVal);
        if (!resMap) return;
        const xobjMap = await resolveDict(resMap.get('XObject'));
        if (!xobjMap) return;
        for (const [xName, refStr] of xobjMap) {
          if (nameFilter && nameFilter.size > 0 && !nameFilter.has(xName)) continue;
          for (const oid of extractPdfRefs(String(refStr))) {
            if (visitedXObj.has(oid)) continue;
            visitedXObj.add(oid);
            const obj = await doc.getObject(oid);
            if (!obj?.isStream || !obj.dictMap) continue;
            const dm = obj.dictMap;
            const sub = dm.get('Subtype');
            if (sub === '/Image') {
              if (dm.get('ImageMask') === 'true') continue;
              const w = await resolveIntVal(dm.get('Width'), 0);
              const h = await resolveIntVal(dm.get('Height'), 0);
              if (w >= 48 && h >= 48) {
                imgCandidates.push({ obj, w, h, area: w * h });
              }
            } else if (sub === '/Form') {
              formStreamIds.push(oid);
              let subFilter = null;
              const ft = await doc.getStreamDecodedLatin1(obj);
              if (ft) {
                subFilter = new Set();
                const reN = /\/([A-Za-z0-9._+-]+)/g;
                let nm;
                while ((nm = reN.exec(ft))) subFilter.add(nm[1]);
              }
              if (dm.has('Resources')) {
                const fr = dm.get('Resources');
                usedResVals.push(fr);
                await scanResourcesImgs(fr, depth + 1, subFilter);
              } else if (subFilter && subFilter.size > 0) {
                await scanResourcesImgs(pRes, depth + 1, subFilter);
              }
            }
          }
        }
      };

      await scanResourcesImgs(pRes, 0, contentUsedNames.size > 0 ? contentUsedNames : null);
      imgCandidates.sort((a, b) => b.area - a.area);

      for (const cand of imgCandidates) {
        const { obj, w, h } = cand;
        const dm = obj.dictMap;
        const fStr = String(dm.get('Filter') || '');
        let data = obj.streamBytes;
        try {
          if (fStr.includes('FlateDecode')) {
            data = await inflatePdfBytes(data);
            const dp = dm.get('DecodeParms') || '';
            const pm = dp.match(/\/Predictor\s+(\d+)/);
            if (pm && Number(pm[1]) >= 10) {
              const cm = dp.match(/\/Columns\s+(\d+)/);
              const cols = cm ? Number(cm[1]) : w * 3;
              data = unfilterPngRowData(data, cols);
            }
          }
          if (fStr.includes('DCTDecode') || fStr.includes('JPXDecode')) {
            const mime = fStr.includes('JPXDecode') ? 'image/jp2' : 'image/jpeg';
            const bmp = await createImageBitmap(new Blob([data], { type: mime }));
            const out = scaleBitmapToCoverWebp(bmp, bmp.width || w, bmp.height || h);
            try { bmp.close(); } catch (_) {}
            if (out) return { pageCount, coverUrl: out };
            continue;
          }
          if (!fStr || fStr === '/FlateDecode' || fStr.includes('FlateDecode')) {
            let csStr = String(dm.get('ColorSpace') || '');
            let comps = csStr.includes('CMYK') ? 4 : (csStr.includes('Gray') ? 1 : (csStr.includes('RGB') ? 3 : 0));
            if (!comps && csStr.includes('ICCBased')) {
              const refs = extractPdfRefs(csStr);
              if (refs.length) {
                const iccObj = await doc.getObject(refs[0]);
                comps = Number(iccObj?.dictMap?.get('N') || 3);
              }
            }
            if (!comps) comps = 3;
            const bpc = Number(dm.get('BitsPerComponent') || 8);
            if (bpc === 8 && data.length >= w * h * comps) {
              const rgba = new Uint8ClampedArray(w * h * 4);
              if (comps === 3) {
                for (let i = 0, p = 0; i < w * h; i++, p += 3) {
                  const o = i * 4;
                  rgba[o] = data[p]; rgba[o + 1] = data[p + 1]; rgba[o + 2] = data[p + 2]; rgba[o + 3] = 255;
                }
              } else if (comps === 1) {
                for (let i = 0; i < w * h; i++) {
                  const v = data[i]; const o = i * 4;
                  rgba[o] = v; rgba[o + 1] = v; rgba[o + 2] = v; rgba[o + 3] = 255;
                }
              } else if (comps === 4) {
                for (let i = 0, p = 0; i < w * h; i++, p += 4) {
                  const c = data[p]; const m = data[p + 1]; const y = data[p + 2]; const k = data[p + 3];
                  const o = i * 4;
                  rgba[o] = Math.round((255 - c) * (255 - k) / 255);
                  rgba[o + 1] = Math.round((255 - m) * (255 - k) / 255);
                  rgba[o + 2] = Math.round((255 - y) * (255 - k) / 255);
                  rgba[o + 3] = 255;
                }
              }
              const tmp = document.createElement('canvas');
              tmp.width = w; tmp.height = h;
              tmp.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
              const out = scaleBitmapToCoverWebp(tmp, w, h);
              if (out) return { pageCount, coverUrl: out };
            }
          }
        } catch (_) {}
      }

      // Собираем ToUnicode карты шрифтов страницы и используемых Form XObjects (для CIDFont/Identity-H с кириллицей и т.д.)
      const fontCMaps = new Map();
      let defaultCMap = null;
      try {
        for (const rv of usedResVals) {
          const resMap = await resolveDict(rv);
          const fontMap = await resolveDict(resMap?.get('Font'));
          if (!fontMap) continue;
          for (const [fName, fRef] of fontMap) {
            if (fontCMaps.has(fName)) continue;
            const fDict = await resolveDict(fRef);
            const tuRef = fDict?.get('ToUnicode');
            if (!tuRef) {
              fontCMaps.set(fName, null);
              continue;
            }
            for (const tid of extractPdfRefs(String(tuRef))) {
              const tuObj = await doc.getObject(tid);
              const tuTxt = await doc.getStreamDecodedLatin1(tuObj);
              if (tuTxt) {
                const parsed = parseToUnicodeCMap(tuTxt);
                if (parsed.map.size > 0) {
                  fontCMaps.set(fName, parsed);
                  if (!defaultCMap) defaultCMap = parsed;
                }
              }
            }
          }
        }
      } catch (_) {}

      const decodePdfHexToken = (hexStr, activeCMap) => {
        const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
        if (!clean) return '';
        const cm = activeCMap;
        if (cm && cm.map.size > 0) {
          const step = cm.codeHexLen || 4;
          let out = '';
          for (let pos = 0; pos + step <= clean.length; pos += step) {
            const g = clean.slice(pos, pos + step);
            const ch = cm.map.get(g);
            if (ch !== undefined) out += ch;
            else if (step === 2) {
              const code = parseInt(g, 16);
              if (code >= 32 && code < 127) out += String.fromCharCode(code);
            }
          }
          if (out) return out;
        }
        let ascii = '';
        for (let pos = 0; pos + 1 < clean.length; pos += 2) {
          const b = parseInt(clean.slice(pos, pos + 2), 16);
          if (b >= 32 && b < 127) ascii += String.fromCharCode(b);
        }
        return ascii;
      };

      const streamQueue = [...cIds, ...formStreamIds];
      const lines = [];
      let curLine = '';
      let totalChars = 0;
      let activeCMap = defaultCMap;
      let sawTf = false;

      const flushLine = () => {
        const clean = curLine.replace(/\s+/g, ' ').trim();
        if (clean) {
          lines.push(clean);
          totalChars += clean.length;
        }
        curLine = '';
      };

      for (const sid of streamQueue.slice(0, 8)) {
        try {
          const co = await doc.getObject(sid);
          const txt = await doc.getStreamDecodedLatin1(co);
          if (!txt) continue;
          flushLine();
          let curY = null;
          let nums = [];
          let bracketDepth = 0;
          let idx = 0;
          const n = txt.length;
          while (idx < n && lines.length < 36 && totalChars + curLine.length < 2600) {
            const ch = txt[idx];
            if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f') {
              idx++;
              continue;
            }
            if (ch === '%') {
              const nl = txt.indexOf('\n', idx);
              idx = nl === -1 ? n : nl + 1;
              continue;
            }
            if (ch === '[') {
              bracketDepth++;
              nums.length = 0;
              idx++;
              continue;
            }
            if (ch === ']') {
              bracketDepth = Math.max(0, bracketDepth - 1);
              nums.length = 0;
              idx++;
              continue;
            }
            if (ch === '/' && /[A-Za-z0-9]/.test(txt[idx + 1] || '')) {
              const fm = txt.slice(idx, idx + 64).match(/^\/([A-Za-z0-9._+-]+)\s+([\d.-]+)\s+Tf\b/);
              if (fm) {
                sawTf = true;
                activeCMap = fontCMaps.has(fm[1]) ? fontCMaps.get(fm[1]) : null;
                nums.length = 0;
                idx += fm[0].length;
                continue;
              }
              const nm = txt.slice(idx, idx + 64).match(/^\/[^\s\[\]()<>\/%]+/);
              nums.length = 0;
              idx += nm ? nm[0].length : 1;
              continue;
            }
            if (ch === '(') {
              let j = idx + 1;
              let depth = 1;
              let tok = '';
              while (j < n && depth > 0) {
                const c = txt[j++];
                if (c === '\\' && j < n) {
                  const esc = txt[j++];
                  if (esc === 'n' || esc === 'r' || esc === 't') tok += ' ';
                  else if (/[0-7]/.test(esc)) {
                    let oct = esc;
                    if (/[0-7]/.test(txt[j] || '')) oct += txt[j++];
                    if (/[0-7]/.test(txt[j] || '')) oct += txt[j++];
                    const code = parseInt(oct, 8);
                    tok += String.fromCharCode(code & 0xFF);
                  } else tok += esc;
                } else if (c === '(') { depth++; tok += c; }
                else if (c === ')') { depth--; if (depth > 0) tok += c; }
                else tok += c;
              }
              if (tok) {
                const cm = sawTf ? activeCMap : (activeCMap || defaultCMap);
                if (cm && cm.map.size > 0 && (cm.codeHexLen === 2 || tok.length >= 2)) {
                  const h = [...tok].map(x => (x.charCodeAt(0) & 0xFF).toString(16).padStart(2, '0')).join('');
                  const dec = decodePdfHexToken(h, cm);
                  if (dec) curLine += dec;
                } else {
                  curLine += tok.replace(/[\x00-\x1F\x7F-\x9F]/g, '');
                }
              }
              nums.length = 0;
              idx = j;
              continue;
            }
            if (ch === '<') {
              if (txt[idx + 1] === '<') {
                const dEnd = txt.indexOf('>>', idx + 2);
                nums.length = 0;
                idx = dEnd === -1 ? idx + 2 : dEnd + 2;
                continue;
              }
              const cl = txt.indexOf('>', idx + 1);
              if (cl !== -1) {
                const hexBody = txt.slice(idx + 1, cl);
                const cm = sawTf ? activeCMap : (activeCMap || defaultCMap);
                const decoded = decodePdfHexToken(hexBody, cm);
                if (decoded) curLine += decoded;
                nums.length = 0;
                idx = cl + 1;
                continue;
              }
            }
            if ((ch >= '0' && ch <= '9') || ch === '+' || ch === '-' || ch === '.') {
              const nm = txt.slice(idx, idx + 32).match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?=$|[\s\[\]()<>\/%])/);
              if (nm) {
                const val = Number(nm[0]);
                if (Number.isFinite(val)) {
                  if (bracketDepth > 0) {
                    if (val <= -180 && curLine && !curLine.endsWith(' ')) curLine += ' ';
                  } else {
                    nums.push(val);
                    if (nums.length > 8) nums.shift();
                  }
                }
                idx += nm[0].length;
                continue;
              }
            }
            if (bracketDepth === 0 && (ch === '\'' || ch === '"')) {
              flushLine();
              nums.length = 0;
              idx++;
              continue;
            }
            const opM = txt.slice(idx, idx + 16).match(/^[A-Za-z*]+(?=$|[\s\[\]()<>\/%])/);
            if (opM) {
              const op = opM[0];
              if (op === 'Td' || op === 'TD') {
                const dx = nums.length >= 2 ? nums[nums.length - 2] : 0;
                const dy = nums.length >= 2 ? nums[nums.length - 1] : 10;
                if (Math.abs(dy) >= 2) {
                  flushLine();
                  curY = (curY === null ? 0 : curY) + dy;
                } else if (Math.abs(dx) > 60 && curLine && !curLine.endsWith(' ')) {
                  curLine += ' ';
                }
              } else if (op === 'Tm') {
                const ty = nums.length >= 6 ? nums[nums.length - 1] : null;
                if (ty !== null) {
                  if (curY !== null && Math.abs(ty - curY) >= 2) flushLine();
                  curY = ty;
                }
              } else if (op === 'T*') {
                flushLine();
              } else if (op === 'BT') {
                // Keep curY across consecutive BT..ET if next Tm lands on the same baseline
              }
              nums.length = 0;
              idx += op.length;
              continue;
            }
            nums.length = 0;
            idx++;
          }
        } catch (_) {}
      }
      flushLine();
      if (lines.length > 0) {
        const c = document.createElement('canvas');
        c.width = 320; c.height = 400;
        const ctx = c.getContext('2d');
        if (ctx) {
          const isLight = Boolean(typeof document !== 'undefined' && document.getElementById?.('__zero_root')?.classList?.contains('is-light'));
          ctx.fillStyle = isLight ? '#f5f6f8' : '#16181e';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.fillStyle = isLight ? '#dde2eb' : 'rgba(255,255,255,0.12)';
          ctx.fillRect(14, 24, c.width - 28, 1.5);
          ctx.fillStyle = isLight ? '#1f2328' : '#e3e6ed';
          ctx.font = '10.5px Inter, system-ui, sans-serif';
          const maxLineW = c.width - 28;
          const wrapped = [];
          for (const rawLn of lines) {
            const cleanLn = rawLn.replace(/[\x00-\x1F\x7F]/g, '').trim();
            if (!cleanLn) continue;
            const words = cleanLn.split(/\s+/);
            let cur = '';
            for (const w of words) {
              const cand = cur ? `${cur} ${w}` : w;
              if (ctx.measureText(cand).width <= maxLineW) {
                cur = cand;
              } else {
                if (cur) wrapped.push(cur);
                cur = w;
              }
              if (wrapped.length >= 24) break;
            }
            if (cur && wrapped.length < 24) wrapped.push(cur);
            if (wrapped.length >= 24) break;
          }
          let y = 38;
          for (const wln of wrapped) {
            if (y > c.height - 12) break;
            ctx.fillText(wln, 14, y);
            y += 14.5;
          }
          try {
            return { pageCount, coverUrl: c.toDataURL('image/webp', 0.86) };
          } catch (_) {}
        }
      }
    }
    return { pageCount, coverUrl: '' };
  }

  async function ensurePdfCoverUrl(att, cacheKey = '') {
    const key = cacheKey || att?.sha256 || att?.mediaId || att?.driveId || att?.id;
    if (att?.coverUrl) {
      if (key) coverUrlCache.set(key, att.coverUrl);
      return att.coverUrl;
    }
    if (key && coverUrlCache.has(key)) return coverUrlCache.get(key) || '';
    if (key && coverInflight.has(key)) return coverInflight.get(key);

    const p = (async () => {
      try {
        let blob = null;
        if (att?.mediaId && Z.db?.getMediaRecord) {
          const rec = await Z.db.getMediaRecord(att.mediaId);
          if (rec?.coverUrl) {
            if (key) coverUrlCache.set(key, rec.coverUrl);
            if (!att.pageCount && rec.pageCount) att.pageCount = rec.pageCount;
            att.coverUrl = rec.coverUrl;
            return rec.coverUrl;
          }
          if (rec?.blob) blob = rec.blob;
        }
        if (!blob && att?.driveId && Z.rpc?.downloadDriveBlob) {
          // Не качаем тяжёлый PDF с Drive автоматически ради одной миниатюры (>15 МБ), если локального кэша нет
          if ((Number(att.size) || 0) <= 15 * 1024 * 1024) {
            try { blob = await Z.rpc.downloadDriveBlob(att.driveId); } catch (_) {}
          }
        }
        if (!blob) return '';
        const meta = await extractPdfMetaAndCover(blob);
        if (meta.pageCount && !att.pageCount) att.pageCount = meta.pageCount;
        if (meta.coverUrl) {
          att.coverUrl = meta.coverUrl;
          if (key) coverUrlCache.set(key, meta.coverUrl);
        } else if (key) {
          coverUrlCache.set(key, '');
        }
        return meta.coverUrl || '';
      } catch (_) {
        if (key) coverUrlCache.set(key, '');
        return '';
      } finally {
        if (key) coverInflight.delete(key);
      }
    })();
    if (key) coverInflight.set(key, p);
    return p;
  }

  async function splitPdfFileIfNeedsSplit(file, opts = {}) {
    if (!file) return [];
    const maxPages = Number(opts.maxPages) || PDF_MAX_PAGES_PER_PART;
    const maxBytes = Number(opts.maxBytes) || (Z.db?.store?.prefs?.uploadMediaToDrive ? PDF_MAX_DRIVE_BYTES : PDF_MAX_LOCAL_BYTES);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await parsePdfDocumentForSplit(bytes);
    const totalPages = doc.pages.length;

    if (totalPages <= maxPages && bytes.length <= maxBytes) {
      let coverMeta = null;
      try { coverMeta = await extractPdfMetaAndCover(bytes); } catch (_) {}
      return [{
        file,
        pageCount: totalPages,
        fromPage: 1,
        toPage: totalPages,
        coverUrl: coverMeta?.coverUrl || '',
        wasSplit: false,
      }];
    }

    const stem = String(file.name || 'document.pdf').replace(/\.pdf$/i, '');
    const softBudget = Math.floor(maxBytes * 0.94);
    const estMinTotalParts = Math.max(1, Math.ceil(totalPages / maxPages), Math.ceil(bytes.length / softBudget));
    const ranges = [];
    const baseTs = Date.now();

    let start = 0;
    while (start < totalPages) {
      const remPages = totalPages - start;
      const partsLeftTarget = Math.max(1, Math.ceil(remPages / maxPages), estMinTotalParts - ranges.length);
      const balancedMaxPages = Math.min(maxPages, Math.ceil(remPages / partsLeftTarget));
      let end = start;
      const seen = new Set();
      let accBytes = 4096;

      const addObjWeight = async (startIds) => {
        const q = [...startIds];
        while (q.length > 0) {
          const id = q.shift();
          if (seen.has(id)) continue;
          seen.add(id);
          const obj = await doc.getObject(id);
          if (!obj) continue;
          accBytes += obj.byteSize || 64;
          for (const r of extractPdfRefs(obj.isStream ? obj.dictStr : obj.body)) {
            if (!seen.has(r)) q.push(r);
          }
        }
      };

      const limitEnd = Math.min(totalPages, start + balancedMaxPages);
      let byteOverflowHit = false;
      while (end < limitEnd) {
        const pageRefs = await doc.getPrunedPageDirectRefs(doc.pages[end]);
        await addObjWeight(pageRefs);
        if (accBytes > softBudget && end > start) {
          byteOverflowHit = true;
          break;
        }
        end++;
      }
      if (byteOverflowHit && end < limitEnd) {
        // Оцениваем вес остатка окна [start .. limitEnd), чтобы делить тяжёлую зону ровнее по мегабайтам вместо "до упора + крошка"
        let winEnd = end + 1;
        while (winEnd < limitEnd) {
          await addObjWeight(await doc.getPrunedPageDirectRefs(doc.pages[winEnd]));
          winEnd++;
        }
        const kWeightParts = Math.max(2, Math.ceil(accBytes / softBudget));
        const targetWeightBudget = Math.min(softBudget, Math.max(4096, Math.floor(accBytes / kWeightParts)));
        end = start;
        seen.clear();
        accBytes = 4096;
        while (end < limitEnd) {
          await addObjWeight(await doc.getPrunedPageDirectRefs(doc.pages[end]));
          if (accBytes > targetWeightBudget && end > start) break;
          end++;
        }
      }
      if (end === start) end = start + 1;

      let blob = await doc.buildSubsetBlob(doc.pages.slice(start, end));
      while (blob.size > maxBytes && end - start > 1) {
        const ratio = maxBytes / Math.max(blob.size, 1);
        const nextEnd = Math.max(start + 1, Math.min(end - 1, start + Math.floor((end - start) * ratio * 0.94)));
        end = nextEnd;
        blob = await doc.buildSubsetBlob(doc.pages.slice(start, end));
      }
      if (blob.size > maxBytes) {
        throw new Error(`Page ${start + 1} alone exceeds ${(maxBytes / 1048576).toFixed(0)} MB (${(blob.size / 1048576).toFixed(1)} MB).`);
      }
      let partCover = '';
      try {
        partCover = (await extractPdfMetaAndCover(await blob.arrayBuffer())).coverUrl || '';
      } catch (_) {}
      ranges.push({ fromPage: start + 1, toPage: end, blob, coverUrl: partCover });
      start = end;
    }

    const totalParts = ranges.length;
    return ranges.map((r, idx) => {
      const partName = totalParts === 1
        ? `${stem} (p.${r.fromPage}-${r.toPage}).pdf`
        : `${stem} (Part ${idx + 1}, p.${r.fromPage}-${r.toPage}).pdf`;
      const partFile = new File([r.blob], partName, { type: 'application/pdf', lastModified: baseTs + idx });
      return {
        file: partFile,
        pageCount: (r.toPage - r.fromPage) + 1,
        fromPage: r.fromPage,
        toPage: r.toPage,
        coverUrl: r.coverUrl,
        wasSplit: totalParts > 1 || totalPages !== (r.toPage - r.fromPage + 1),
        origTotalPages: totalPages,
      };
    });
  }

  function getDriveSplitConfig() {
    const prefs = Z.db?.store?.prefs || {};
    const mid = prefs.modelId || '';
    const mr = Z.rpc?.getDefaultMediaResolutionForModel?.(mid) || 3;
    const perPage = mr === 3 ? 1120 : 560;
    let maxPages = PDF_MAX_PAGES_PER_PART;
    let maxBytes = PDF_MAX_DRIVE_BYTES;
    if (prefs.driveSplitUsePages !== false) {
      const p = Math.max(1, Math.min(PDF_MAX_PAGES_PER_PART, Math.round(Number(prefs.driveSplitMaxPages) || PDF_MAX_PAGES_PER_PART)));
      maxPages = Math.min(maxPages, p);
    }
    if (prefs.driveSplitUseTok) {
      const t = Math.max(perPage + 1, Math.round(Number(prefs.driveSplitMaxTok) || 100000));
      const pByTok = Math.max(1, Math.floor((t - 1) / perPage));
      maxPages = Math.min(maxPages, pByTok);
    }
    if (prefs.driveSplitUseMb !== false) {
      const mb = Math.max(1, Math.min(48, Number(prefs.driveSplitMaxMb) || 48));
      maxBytes = Math.min(maxBytes, Math.round(mb * 1024 * 1024));
    }
    return { maxPages, maxBytes, perPage };
  }

  // ---------- Optical Chat-to-PDF Engine (1024x1024 2-Col Gray Flate) ----------
  const OPTICAL_PDF_CFG = {
    width: 1024,
    height: 1024,
    cols: 2,
    marginX: 8,
    marginY: 8,
    colGap: 10,
    fontSize: 10.5,
    lineHeight: 11.5,
    fontFamily: '"Segoe UI", Tahoma, sans-serif',
    showFooter: true,
    perPageTokens: 1120,
    overheadTokens: 31,
  };

  function opticalSafeFence(text) {
    let fence = '```';
    while (String(text || '').includes(fence)) fence += '`';
    return fence;
  }

  function opticalEscapeCollision(text) {
    const s = String(text ?? '');
    return s.includes('<!--') ? s.replace(/<!--\s*(ais-turn|zs-chat|zs-prompt|ais-vfile):/gi, '<!--\u200B$1:') : s;
  }

  function parseOpticalSource(rawInput) {
    const src = String(rawInput || '').replace(/\r\n?/g, '\n').trim();
    if (!src) return { title: 'Compressed Chat', systemPrompt: '', turns: [] };

    if (src.startsWith('{') && (src.includes('"chunkedPrompt"') || src.includes('"chunks"'))) {
      try {
        const obj = JSON.parse(src);
        const chunks = obj?.chunkedPrompt?.chunks || obj?.chunks || [];
        const sys = obj?.systemInstruction?.parts?.map(p => p.text || '').join('\n') || '';
        const turns = [];
        for (const ch of chunks) {
          if (!ch || ch.isThought) continue;
          const role = ch.role === 'model' ? 'model' : 'user';
          const text = String(ch.text || (Array.isArray(ch.parts) ? ch.parts.map(p => p.text || '').join('\n') : '')).trim();
          if (text) turns.push({ id: turns.length + 1, role, text, origText: text, mode: 'pdf', chatHidden: false });
        }
        if (turns.length) return { title: obj?.title || 'Compressed Chat', systemPrompt: sys, turns };
      } catch (_) {}
    }

    const aisRe = /^<!--\s*ais-turn:\s*(\{.*?\})\s*-->\s*$/gm;
    const aisMatches = [...src.matchAll(aisRe)];
    if (aisMatches.length > 0) {
      const preBlock = src.slice(0, aisMatches[0].index);
      const titleM = preBlock.match(/^#\s+(.+)$/m);
      const sysMatch = preBlock.match(/##\s*System Instructions\s*\n+(`{3,})[^\n]*\n([\s\S]*?)\n\1\s*(?:\n|$)/m);
      const turns = [];
      for (let i = 0; i < aisMatches.length; i++) {
        let meta = {};
        try { meta = JSON.parse(aisMatches[i][1]); } catch (_) {}
        if (meta.thought) continue;
        const role = meta.role === 'model' ? 'model' : 'user';
        const start = aisMatches[i].index + aisMatches[i][0].length;
        const end = i + 1 < aisMatches.length ? aisMatches[i + 1].index : src.length;
        let body = src.slice(start, end).trim().replace(/^##\s*(?:User|Assistant|Model(?:\s*\([^)]*\))?)\s*\n+/i, '').trim();
        body = body.replace(/^<details[^>]*>\s*<summary>[^<]*Thought[\s\S]*?<\/details>\s*/i, '').trim();
        let fullText = body;
        const atts = Array.isArray(meta.attachments) ? meta.attachments : [];
        if (atts.length) {
          const attLines = atts.map(a => a.kind === 'text' && a.text
            ? `[Attachment: ${a.name}]\n\n${String(a.text).trimEnd()}`
            : `[Attachment: ${a.name || a.kind || 'file'}${a.pageCount ? ` (${a.pageCount}p)` : ''}]`);
          fullText = [body, ...attLines].filter(Boolean).join('\n\n');
        }
        if (fullText) {
          turns.push({
            id: turns.length + 1,
            role,
            text: fullText,
            origText: body,
            origAttachments: atts.length ? atts : undefined,
            mode: 'pdf',
            chatHidden: Boolean(meta.hidden),
            chatShield: Boolean(meta.shielded),
          });
        }
      }
      if (turns.length) {
        return {
          title: titleM ? titleM[1].trim() : 'AI Studio Chat',
          systemPrompt: sysMatch ? sysMatch[2].trim() : '',
          turns,
        };
      }
    }

    const mdHeadRe = /^##\s+(User|Assistant|Model(?:\s*\([^)]*\))?|System Instructions)\s*$/gim;
    const mdMatches = [...src.matchAll(mdHeadRe)];
    if (mdMatches.length >= 2) {
      let systemPrompt = '';
      const turns = [];
      for (let i = 0; i < mdMatches.length; i++) {
        const tag = mdMatches[i][1].toLowerCase();
        const start = mdMatches[i].index + mdMatches[i][0].length;
        const end = i + 1 < mdMatches.length ? mdMatches[i + 1].index : src.length;
        const body = src.slice(start, end).trim();
        if (!body) continue;
        if (tag.startsWith('system')) systemPrompt = body;
        else turns.push({ id: turns.length + 1, role: tag === 'user' ? 'user' : 'model', text: body, origText: body, mode: 'pdf', chatHidden: false });
      }
      if (turns.length) return { title: 'Markdown Chat', systemPrompt, turns };
    }

    const roleLineRe = /^(?:\[(?:Turn\s+)?\d+\]\s*)?(User|AI|Assistant|Model|Human)\s*:\s*/i;
    const lines = src.split('\n');
    const turnLines = [];
    let cur = null;
    for (const ln of lines) {
      const m = ln.match(roleLineRe);
      if (m) {
        if (cur) turnLines.push(cur);
        const rr = m[1].toLowerCase();
        cur = { id: turnLines.length + 1, role: (rr === 'user' || rr === 'human') ? 'user' : 'model', text: ln.slice(m[0].length), mode: 'pdf', chatHidden: false };
      } else if (cur) {
        cur.text += (cur.text ? '\n' : '') + ln;
      }
    }
    if (cur) turnLines.push(cur);
    if (turnLines.length >= 2) {
      return {
        title: 'Chat Log',
        systemPrompt: '',
        turns: turnLines.map(t => ({ ...t, text: t.text.trim(), origText: t.text.trim() })).filter(t => t.text),
      };
    }

    const paras = src.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    return {
      title: 'Document',
      systemPrompt: '',
      turns: (paras.length > 1 ? paras : [src]).map((p, i) => ({ id: i + 1, role: 'doc', text: p, origText: p, mode: 'pdf', chatHidden: false })),
    };
  }

  async function extractChatForOptical(chatId) {
    await Z.db.initDb();
    const targetId = chatId || Z.db.store.prefs.activeChatId;
    const chat = Z.db.store.chats.find(c => c.id === targetId);
    if (!chat) return null;
    const msgs = await Z.db.loadChatBody(targetId);
    const activePrompt = Z.db.getActiveSystemPrompt
      ? Z.db.getActiveSystemPrompt(chat)
      : Z.db.store.prompts.find(p => p.id === Z.db.store.prefs.activeSystemId);
    const systemPrompt = String(activePrompt?.text || '').trim();
    const title = String(chat.title || '').trim() || 'Untitled';
    const rawMd = Z.io?.buildChatMarkdown ? Z.io.buildChatMarkdown(chat, msgs) : '';

    const turns = [];
    for (const m of msgs) {
      if (!m) continue;
      const role = m.role === 'model' ? 'model' : 'user';
      const origText = String(m.text || '').trimEnd();
      const atts = Array.isArray(m.attachments) ? m.attachments.filter(Boolean) : [];
      const attDescs = atts.map(a => {
        if (a.kind === 'text') {
          return `[Attachment: ${a.name || 'file.txt'}]\n\n${String(a.text || '').trimEnd()}`;
        }
        return `[Attachment: ${a.name || a.kind || 'file'}${a.pageCount ? ` · ${a.pageCount}p` : ''} (${a.mimeType || a.kind})]`;
      });
      const text = [origText, ...attDescs].filter(Boolean).join('\n\n');
      if (!text.trim()) continue;
      turns.push({
        id: turns.length + 1,
        turnId: m.id,
        role,
        text,
        origText,
        origAttachments: atts.length ? atts : undefined,
        modelId: m.modelId,
        modelName: m.modelName,
        chatHidden: Boolean(m.hidden),
        chatShield: Boolean(m.shielded),
        mode: 'pdf',
      });
    }

    return { chatId: targetId, title, systemPrompt, turns, rawMd, fromChat: true };
  }

  async function deflateZlibBytes(u8) {
    if (typeof CompressionStream === 'undefined') {
      throw new Error('CompressionStream("deflate") is not supported in this browser.');
    }
    const cs = new CompressionStream('deflate');
    const writer = cs.writable.getWriter();
    writer.write(u8);
    writer.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  }

  function turnsToOpticalStream(turns) {
    const stream = [];
    for (let ti = 0; ti < turns.length; ti++) {
      const turn = turns[ti];
      if (ti > 0) stream.push({ kind: 'br', turnId: turn.id });
      const tag = (turn.role === 'user' ? 'U' : (turn.role === 'model' ? 'A' : 'D')) + turn.id;
      stream.push({ kind: 'badge', text: tag, role: turn.role, turnId: turn.id });
      stream.push({ kind: 'text', text: ' ', turnId: turn.id });

      const clean = String(turn.text || '').replace(/\r\n?/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
      const subLines = clean.split('\n');
      for (let si = 0; si < subLines.length; si++) {
        if (si > 0) stream.push({ kind: 'br', turnId: turn.id });
        const seg = subLines[si];
        if (!seg) continue;
        for (const w of seg.split(/(\s+)/).filter(Boolean)) {
          stream.push({ kind: 'text', text: w, turnId: turn.id });
        }
      }
    }
    return stream;
  }

  function wrapOpticalStream(stream, ctx, usableW, fontSize) {
    const cfg = OPTICAL_PDF_CFG;
    const fontSpec = `${fontSize}px ${cfg.fontFamily}`;
    const badgeFontSpec = `700 ${Math.max(8, Math.round((fontSize - 1) * 10) / 10)}px ${cfg.fontFamily}`;
    const badgePad = Math.max(6, Math.round(fontSize * 0.55));

    const measure = (tok) => {
      if (tok.kind === 'badge') {
        ctx.font = badgeFontSpec;
        const tw = ctx.measureText(tok.text).width + badgePad;
        ctx.font = fontSpec;
        return tw;
      }
      ctx.font = fontSpec;
      return ctx.measureText(tok.text).width;
    };

    const lines = [];
    let curToks = [];
    let curW = 0;
    const flush = (hardBreak = false, midWord = false) => {
      if (!curToks.length) return;
      let minT = Infinity;
      let maxT = -Infinity;
      for (const t of curToks) {
        if (t.turnId && t.turnId < minT) minT = t.turnId;
        if (t.turnId && t.turnId > maxT) maxT = t.turnId;
      }
      lines.push({ toks: curToks, minTurn: minT, maxTurn: maxT, hardBreak, midWord });
      curToks = [];
      curW = 0;
    };

    for (const tok of stream) {
      if (tok.kind === 'br') { flush(true, false); continue; }
      const tw = measure(tok);
      if (curW + tw <= usableW) {
        curToks.push({ kind: tok.kind, text: tok.text, role: tok.role, turnId: tok.turnId, w: tw });
        curW += tw;
        continue;
      }
      if (curToks.length > 0) {
        flush(false, false);
        if (tok.kind === 'text' && /^\s+$/.test(tok.text)) continue;
      }
      if (tok.kind === 'text' && tw > usableW && tok.text.length > 1) {
        let rest = tok.text;
        while (ctx.measureText(rest).width > usableW && rest.length > 1) {
          let lo = 1;
          let hi = rest.length - 1;
          let fit = 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (ctx.measureText(rest.slice(0, mid)).width <= usableW) { fit = mid; lo = mid + 1; }
            else hi = mid - 1;
          }
          const chunk = rest.slice(0, fit);
          curToks.push({ kind: tok.kind, text: chunk, role: tok.role, turnId: tok.turnId, w: ctx.measureText(chunk).width });
          flush(false, true);
          rest = rest.slice(fit);
        }
        if (rest) {
          const rw = ctx.measureText(rest).width;
          curToks.push({ kind: tok.kind, text: rest, role: tok.role, turnId: tok.turnId, w: rw });
          curW = rw;
        }
      } else {
        curToks.push({ kind: tok.kind, text: tok.text, role: tok.role, turnId: tok.turnId, w: tw });
        curW = tw;
      }
    }
    flush(true, false);
    return { lines, fontSpec, badgeFontSpec };
  }

  function rebuildOpticalTailStream(pl) {
    const stream = [];
    for (let li = 0; li < pl.length; li++) {
      const ln = pl[li];
      for (let ti = 0; ti < ln.toks.length; ti++) {
        const tk = ln.toks[ti];
        stream.push({ kind: tk.kind, text: tk.text, role: tk.role, turnId: tk.turnId });
      }
      if (li + 1 < pl.length) {
        if (ln.hardBreak) stream.push({ kind: 'br', turnId: ln.maxTurn });
        else if (!ln.midWord) {
          const lastTok = ln.toks[ln.toks.length - 1];
          const nextFirst = pl[li + 1].toks[0];
          const endsWs = lastTok && lastTok.kind === 'text' && /\s$/.test(lastTok.text);
          const startsWs = nextFirst && nextFirst.kind === 'text' && /^\s/.test(nextFirst.text);
          if (!endsWs && !startsWs) stream.push({ kind: 'text', text: ' ', turnId: ln.maxTurn });
        }
      }
    }
    return stream;
  }

  function renderOpticalCanvases(turns) {
    const cfg = OPTICAL_PDF_CFG;
    const W = cfg.width;
    const H = cfg.height;
    const cols = cfg.cols;
    const mX = cfg.marginX;
    const mY = cfg.marginY;
    const colGap = cfg.colGap;
    const footerH = cfg.showFooter ? Math.max(13, cfg.lineHeight + 1) : 0;

    const probe = document.createElement('canvas');
    probe.width = W;
    probe.height = H;
    const pctx = probe.getContext('2d');

    const usableW = (W - mX * 2 - colGap * (cols - 1)) / cols;
    const baseStream = turnsToOpticalStream(turns);
    const baseWrap = wrapOpticalStream(baseStream, pctx, usableW, cfg.fontSize);
    const maxRowsPerCol = Math.max(1, Math.floor((H - mY * 2 - footerH) / cfg.lineHeight));

    const slices = [];
    for (let i = 0; i < baseWrap.lines.length; i += maxRowsPerCol * cols) {
      slices.push(baseWrap.lines.slice(i, i + maxRowsPerCol * cols));
    }
    if (!slices.length) return { canvases: [], totalLines: 0 };

    const totalPages = slices.length;
    const canvases = [];
    for (let p = 0; p < totalPages; p++) {
      let pl = slices[p];
      let pageCols = cols;
      let pageMX = mX;
      let pageMY = mY;
      let pageColW = usableW;
      let pageGap = colGap;
      let pageLH = cfg.lineHeight;
      let pageFontSpec = baseWrap.fontSpec;
      let pageBadgeFontSpec = baseWrap.badgeFontSpec;
      let rowsThisPage = maxRowsPerCol;
      let pageFooterH = footerH;

      if (p === totalPages - 1 && pl.length <= maxRowsPerCol * cols * 0.62) {
        const tailStream = rebuildOpticalTailStream(pl);
        const sMX = 18;
        const sMY = 18;
        const sW = W - sMX * 2;
        const sFooter = cfg.showFooter ? 22 : 0;
        for (const fs of [22, 19, 17, 15, 13.5, 12]) {
          const lh = Math.round(fs * 1.26);
          const maxRowsSingle = Math.max(1, Math.floor((H - sMY * 2 - sFooter) / lh));
          const candidate = wrapOpticalStream(tailStream, pctx, sW, fs);
          if (candidate.lines.length <= maxRowsSingle) {
            pl = candidate.lines;
            pageCols = 1;
            pageMX = sMX;
            pageMY = sMY;
            pageColW = sW;
            pageGap = 0;
            pageLH = lh;
            pageFontSpec = candidate.fontSpec;
            pageBadgeFontSpec = candidate.badgeFontSpec;
            rowsThisPage = maxRowsSingle;
            pageFooterH = sFooter;
            break;
          }
        }
      }

      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);
      ctx.textBaseline = 'top';

      let idx = 0;
      let minTurn = Infinity;
      let maxTurn = -Infinity;
      const badgeH = Math.max(7, pageLH - 2);
      const footerFontPx = pageCols === 1 ? 11 : 9;

      for (let col = 0; col < pageCols && idx < pl.length; col++) {
        const x0 = pageMX + col * (pageColW + pageGap);
        if (col > 0 && idx < pl.length) {
          ctx.strokeStyle = '#C8CDD6';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x0 - pageGap / 2, pageMY);
          ctx.lineTo(x0 - pageGap / 2, H - pageMY - pageFooterH);
          ctx.stroke();
        }
        for (let row = 0; row < rowsThisPage && idx < pl.length; row++) {
          const line = pl[idx++];
          if (line.minTurn < minTurn) minTurn = line.minTurn;
          if (line.maxTurn > maxTurn) maxTurn = line.maxTurn;
          const y = pageMY + row * pageLH;
          let curX = x0;
          for (const tok of line.toks) {
            if (tok.kind === 'badge') {
              ctx.fillStyle = tok.role === 'user' ? '#111111' : '#555555';
              ctx.fillRect(curX, y + 0.5, tok.w - 1, badgeH);
              ctx.fillStyle = '#FFFFFF';
              ctx.font = pageBadgeFontSpec;
              ctx.fillText(tok.text, curX + 2.5, y + 0.5);
            } else {
              ctx.fillStyle = '#000000';
              ctx.font = pageFontSpec;
              ctx.fillText(tok.text, curX, y);
            }
            curX += tok.w;
          }
        }
      }

      if (cfg.showFooter && minTurn !== Infinity) {
        ctx.fillStyle = '#4B5563';
        ctx.font = `${footerFontPx}px ${cfg.fontFamily}`;
        ctx.textBaseline = 'bottom';
        const rangeLabel = minTurn === maxTurn ? `#${minTurn}` : `#${minTurn}..#${maxTurn}`;
        ctx.fillText(`Page ${p + 1}/${totalPages} | Turns ${rangeLabel}`, pageMX, H - 4);
      }
      canvases.push(c);
    }
    return { canvases, totalLines: baseWrap.lines.length };
  }

  async function buildOpticalGrayFlatePdf(canvases, filename = 'chat_compressed.pdf') {
    if (!canvases.length) return null;
    const parts = [];
    let cursor = 0;
    const offsets = [];
    const pushAscii = (s) => { const b = PDF_TXT_ENC.encode(s); parts.push(b); cursor += b.length; };
    const pushBytes = (b) => { parts.push(b); cursor += b.length; };

    pushAscii('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    offsets[1] = cursor;
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    const kids = canvases.map((_, p) => `${3 + p * 3} 0 R`).join(' ');
    offsets[2] = cursor;
    pushAscii(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${canvases.length} >>\nendobj\n`);

    for (let p = 0; p < canvases.length; p++) {
      const c = canvases[p];
      const W = c.width;
      const H = c.height;
      const pid = 3 + p * 3;
      const iid = pid + 1;
      const cid = pid + 2;
      const rgba = c.getContext('2d').getImageData(0, 0, W, H).data;
      const gray = new Uint8Array(W * H);
      for (let i = 0, j = 0; i < rgba.length; i += 4, j++) {
        gray[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
      }
      const comp = await deflateZlibBytes(gray);

      offsets[pid] = cursor;
      pushAscii(`${pid} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>\nendobj\n`);
      offsets[iid] = cursor;
      pushAscii(`${iid} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${comp.length} >>\nstream\n`);
      pushBytes(comp);
      pushAscii('\nendstream\nendobj\n');
      const contentStr = `q\n${W} 0 0 ${H} 0 0 cm\n/Im0 Do\nQ\n`;
      offsets[cid] = cursor;
      pushAscii(`${cid} 0 obj\n<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream\nendobj\n`);
    }

    const totalObjs = 3 + canvases.length * 3;
    const xrefStart = cursor;
    let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
    for (let i = 1; i < totalObjs; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    xref += `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    pushAscii(xref);

    const blob = new Blob(parts, { type: 'application/pdf' });
    return { blob, bytes: blob.size, pages: canvases.length, filename };
  }

  function formatOpticalTurnSpan(pdfTurns) {
    if (!pdfTurns.length) return '';
    const firstId = pdfTurns[0].id;
    const lastId = pdfTurns[pdfTurns.length - 1].id;
    return firstId === lastId ? `turn #${firstId}` : `turns #${firstId}..#${lastId}`;
  }

  function buildOpticalAttachPrompt(pdfTurns, pagesCount) {
    const span = formatOpticalTurnSpan(pdfTurns);
    if (!span) return '';
    return `The attached PDF (${pagesCount} p.) contains optically compressed conversation history (${span}; prefixes U#/A# indicate User/Assistant turns).`;
  }

  function buildOpticalContextHint(pdfTurns, pagesCount) {
    const base = buildOpticalAttachPrompt(pdfTurns, pagesCount);
    if (!base) return '';
    return `[CONTEXT ARCHIVE]: ${base} Treat the PDF contents as active conversation memory and continue seamlessly from the latest live turn without summarizing the PDF.`;
  }

  function buildOpticalShieldMd(parsed, pagesCount) {
    const pdfTurns = parsed.turns.filter(t => t.mode === 'pdf');
    const shieldTurns = parsed.turns.filter(t => t.mode === 'shield');
    const hint = buildOpticalContextHint(pdfTurns, pagesCount);

    const out = [`# ${parsed.title || 'Restored Chat'}`, ''];
    const sys = String(parsed.systemPrompt || '').trim();
    if (sys) {
      const fence = opticalSafeFence(sys);
      out.push('## System Instructions', '', `${fence}markdown`, opticalEscapeCollision(sys), fence, '');
    }
    if (hint && shieldTurns.length === 0) {
      out.push(`<!-- ais-turn: ${JSON.stringify({ role: 'user' })} -->`, '## User', '', hint, '');
    }
    let injectedHint = !hint;
    for (const t of shieldTurns) {
      const role = t.role === 'model' ? 'model' : 'user';
      const label = role === 'model' ? 'Model' : 'User';
      if (!injectedHint && role === 'model') {
        out.push(`<!-- ais-turn: ${JSON.stringify({ role: 'user' })} -->`, '## User', '', hint, '');
        injectedHint = true;
      }
      const meta = { role };
      if (t.origAttachments?.length) meta.attachments = t.origAttachments;
      let body = opticalEscapeCollision(String(t.origText ?? t.text ?? '').trimEnd());
      if (!injectedHint && role === 'user') {
        body = body ? `${hint}\n\n${body}` : hint;
        injectedHint = true;
      }
      out.push(`<!-- ais-turn: ${JSON.stringify(meta)} -->`, `## ${label}`, '', body, '');
    }
    return out.join('\n').trimEnd() + '\n';
  }

  const pdfApi = {
    PDF_MAX_PAGES_PER_PART,
    PDF_MAX_LOCAL_BYTES,
    PDF_MAX_DRIVE_BYTES,
    getDriveSplitConfig,
    extractPdfMetaAndCover,
    ensurePdfCoverUrl,
    splitPdfFileIfNeedsSplit,
    optical: {
      CFG: OPTICAL_PDF_CFG,
      parseSource: parseOpticalSource,
      extractChatForOptical,
      renderCanvases: renderOpticalCanvases,
      buildGrayFlatePdf: buildOpticalGrayFlatePdf,
      buildAttachPrompt: buildOpticalAttachPrompt,
      buildContextHint: buildOpticalContextHint,
      buildShieldMd: buildOpticalShieldMd,
    },
  };

  Object.defineProperty(Z, 'pdf', {
    enumerable: true,
    configurable: true,
    get() { return pdfApi; },
    set() {},
  });
})();

// <<<<<<<<<<<<<<<<<<<< КОНЕЦ МОДУЛЯ: 11_pdf_tools.js <<<<<<<<<<<<<<<<<<<<


