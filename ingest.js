// ingest.js: ZIP·문서·코드·이미지를 브라우저에서 읽어 텍스트와 그림으로 바꿈 (서버 전송 없음)
// 지원: zip, pdf(스캔본은 페이지 이미지), docx, pptx(+발표자 노트), xlsx, hwpx, hwp(5.0 바이너리), ipynb, 텍스트·코드, png/jpg/gif/webp/bmp
/* global JSZip, mammoth */

const TEXT_EXT = /\.(txt|md|markdown|rst|tex|bib|py|js|mjs|ts|tsx|jsx|java|kt|c|cc|cpp|h|hpp|cs|go|rs|rb|php|swift|m|r|sql|sh|bat|ps1|yaml|yml|toml|json|csv|tsv|html|htm|css|xml|ino|vhd|vhdl|v|sv|log|cfg|ini|gradle|cmake|dart|lua|scala|pde)$/i;
const DOC_TEXT = /\.(txt|md|markdown|rst|tex)$/i;
const SKIP = /(^|\/)\.(?!\/)[^/]*$|(^|\/)(LICENSE|COPYING)(\.(md|txt))?$|(^|\/)(__MACOSX|node_modules|\.git|\.svn|\.venv|venv|env|__pycache__|dist|build|out|target|\.idea|\.vscode|\.gradle|\.next|bin|obj)(\/|$)|(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$|\.(lock|min\.js|map|pyc|o|class|exe|dll|so|dylib|bin|pt|pth|onnx|h5|ckpt|weights|npy|npz|pkl|mp4|mov|avi|mp3|wav)$/i;
const IMG_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
const MEDIA_MIN = 12000, MEDIA_PER_DOC = 10;

export const KIND_ICON = { doc: '📄', code: '💻', data: '📊', image: '🖼', skip: '⛔' };

/* ---------- 이미지 ---------- */
export async function shrinkImage(blob, max = 1280) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return { dataUrl: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height };
}
const mimeOf = name => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }[name.split('.').pop().toLowerCase()] || 'application/octet-stream');
async function mediaImage(path, bytes, from) {
  try { return { path, kind: 'image', from, size: bytes.length, ...(await shrinkImage(new Blob([bytes], { type: mimeOf(path) }))) }; }
  catch { return null; }
}

/* ---------- PDF ---------- */
let pdfjs = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
  return pdfjs;
}
async function readPdf(path, buf) {
  const lib = await loadPdfjs();
  const doc = await lib.getDocument({ data: buf }).promise;
  const pages = Math.min(doc.numPages, 60), out = [];
  for (let i = 1; i <= pages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push(`[p.${i}] ` + tc.items.map(x => x.str + (x.hasEOL ? '\n' : '')).join(' ').replace(/[ \t]+/g, ' '));
  }
  let text = out.join('\n'), extra = [];
  const avg = text.replace(/\[p\.\d+\]|\s/g, '').length / Math.max(1, pages);
  if (avg < 80) { // 글자가 거의 없음 = 스캔본. 앞쪽 페이지를 이미지로 렌더해 AI가 직접 보게 함
    for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
      const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 });
      const sc = Math.min(2, 1100 / vp.width), v2 = page.getViewport({ scale: sc });
      const c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise;
      extra.push({ path: `${path}#p${i}`, kind: 'image', from: path, scan: true, dataUrl: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height });
    }
    text = (text.trim() ? text + '\n' : '') + `(스캔 문서로 보여 앞 ${extra.length}쪽을 이미지로 첨부함)`;
  }
  if (doc.numPages > pages) text += `\n…(총 ${doc.numPages}쪽 중 ${pages}쪽까지 읽음)`;
  return { text, extra };
}

/* ---------- OOXML / HWPX ---------- */
const xmlDoc = s => new DOMParser().parseFromString(s, 'application/xml');
const byNum = (a, b) => (+(a.match(/(\d+)\.xml$/) || [0, 0])[1]) - (+(b.match(/(\d+)\.xml$/) || [0, 0])[1]);
async function zipMedia(z, docPath, re) {
  const out = [];
  const names = Object.keys(z.files).filter(n => re.test(n) && IMG_EXT.test(n));
  for (const n of names) {
    if (out.length >= MEDIA_PER_DOC) break;
    const bytes = await z.file(n).async('uint8array');
    if (bytes.length < MEDIA_MIN) continue; // 아이콘·로고 같은 작은 그림은 제외
    const im = await mediaImage(`${docPath}#${n.split('/').pop()}`, bytes, docPath);
    if (im) out.push(im);
  }
  return out;
}
async function readDocx(path, buf) {
  const text = (await mammoth.extractRawText({ arrayBuffer: buf })).value;
  const z = await JSZip.loadAsync(buf);
  return { text, extra: await zipMedia(z, path, /^word\/media\//) };
}
async function readPptx(path, buf) {
  const z = await JSZip.loadAsync(buf);
  const texts = async re => {
    const names = Object.keys(z.files).filter(n => re.test(n)).sort(byNum), res = {};
    for (const n of names) {
      const d = xmlDoc(await z.file(n).async('string'));
      const paras = [...d.getElementsByTagNameNS('*', 'p')].map(p => [...p.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('')).filter(Boolean);
      res[+(n.match(/(\d+)\.xml$/) || [0, 0])[1]] = paras.join(' / ');
    }
    return res;
  };
  const slides = await texts(/^ppt\/slides\/slide\d+\.xml$/), notes = await texts(/^ppt\/notesSlides\/notesSlide\d+\.xml$/);
  const text = Object.keys(slides).map(k => `[슬라이드 ${k}] ${slides[k]}${notes[k] ? `\n  [노트] ${notes[k].replace(/\s*\/\s*\d+\s*$/, '')}` : ''}`).join('\n');
  return { text, extra: await zipMedia(z, path, /^ppt\/media\//) };
}
async function readXlsx(path, buf) {
  const z = await JSZip.loadAsync(buf);
  const ss = z.file('xl/sharedStrings.xml') ? [...xmlDoc(await z.file('xl/sharedStrings.xml').async('string')).getElementsByTagNameNS('*', 'si')].map(si => si.textContent) : [];
  const wb = z.file('xl/workbook.xml') ? [...xmlDoc(await z.file('xl/workbook.xml').async('string')).getElementsByTagNameNS('*', 'sheet')].map(s => s.getAttribute('name')) : [];
  const sheets = Object.keys(z.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(byNum);
  const out = [];
  for (const [si, n] of sheets.entries()) {
    const rows = [...xmlDoc(await z.file(n).async('string')).getElementsByTagNameNS('*', 'row')].slice(0, 300);
    const lines = rows.map(r => [...r.getElementsByTagNameNS('*', 'c')].map(c => {
      const t = c.getAttribute('t'), v = c.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
      return t === 's' ? ss[+v] ?? '' : t === 'inlineStr' ? c.textContent : v;
    }).join('\t')).filter(l => l.trim());
    out.push(`[시트: ${wb[si] || si + 1}]\n${lines.join('\n')}`);
  }
  return { text: out.join('\n\n'), extra: [] };
}
async function readHwpx(path, buf) {
  const z = await JSZip.loadAsync(buf);
  const names = Object.keys(z.files).filter(n => /^Contents\/section\d+\.xml$/i.test(n)).sort(byNum), out = [];
  for (const n of names) {
    const d = xmlDoc(await z.file(n).async('string'));
    out.push([...d.getElementsByTagNameNS('*', 'p')].map(p => [...p.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('')).filter(Boolean).join('\n'));
  }
  return { text: out.join('\n'), extra: await zipMedia(z, path, /^BinData\//i) };
}

/* ---------- HWP 5.0 (OLE 복합 문서) ---------- */
export function readCFB(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (dv.getUint32(0, true) !== 0xE011CFD0 || dv.getUint32(4, true) !== 0xE11AB1A1) throw new Error('OLE 형식이 아님');
  const ss = 1 << dv.getUint16(0x1E, true), mss = 1 << dv.getUint16(0x20, true);
  const nFat = dv.getUint32(0x2C, true), dirStart = dv.getUint32(0x30, true), cutoff = dv.getUint32(0x38, true);
  const miniFatStart = dv.getUint32(0x3C, true), nMiniFat = dv.getUint32(0x40, true);
  let difat = dv.getUint32(0x44, true);
  const off = s => (s + 1) * ss, END = 0xFFFFFFFA;
  const fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(0x4C + i * 4, true));
  for (let guard = 0; difat < END && fatSecs.length < nFat && guard < 1e5; guard++) {
    const o = off(difat), per = ss / 4 - 1;
    for (let i = 0; i < per && fatSecs.length < nFat; i++) fatSecs.push(dv.getUint32(o + i * 4, true));
    difat = dv.getUint32(o + per * 4, true);
  }
  const fat = new Uint32Array(fatSecs.length * ss / 4);
  fatSecs.forEach((s, j) => { for (let i = 0; i < ss / 4; i++) fat[j * ss / 4 + i] = dv.getUint32(off(s) + i * 4, true); });
  const chain = (start, table) => { const out = []; for (let s = start, g = 0; s < END && s < table.length && g < 1e6; g++) { out.push(s); s = table[s]; } return out; };
  const readBig = (start, size) => {
    const secs = chain(start, fat), out = new Uint8Array(secs.length * ss);
    secs.forEach((s, i) => out.set(u8.subarray(off(s), off(s) + ss), i * ss));
    return size == null ? out : out.subarray(0, size);
  };
  const dir = readBig(dirStart), ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), entries = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nlen = ddv.getUint16(o + 0x40, true); let name = '';
    for (let i = 0; i < Math.max(0, nlen / 2 - 1); i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
    entries.push({ name, type: dir[o + 0x42], left: ddv.getUint32(o + 0x44, true), right: ddv.getUint32(o + 0x48, true), child: ddv.getUint32(o + 0x4C, true), start: ddv.getUint32(o + 0x74, true), size: ddv.getUint32(o + 0x78, true) });
  }
  const root = entries[0];
  const miniStream = root.size ? readBig(root.start, root.size) : new Uint8Array(0);
  const mfb = nMiniFat ? readBig(miniFatStart) : new Uint8Array(0), mdv = new DataView(mfb.buffer, mfb.byteOffset, mfb.byteLength);
  const miniFat = new Uint32Array(mfb.length / 4); for (let i = 0; i < miniFat.length; i++) miniFat[i] = mdv.getUint32(i * 4, true);
  const readMini = (start, size) => {
    const secs = chain(start, miniFat), out = new Uint8Array(secs.length * mss);
    secs.forEach((s, i) => out.set(miniStream.subarray(s * mss, s * mss + mss), i * mss));
    return out.subarray(0, size);
  };
  const files = {}, seen = new Set();
  const walk = (id, prefix) => {
    if (id >= entries.length || seen.has(id)) return; seen.add(id);
    const e = entries[id];
    walk(e.left, prefix);
    if (e.type === 2) files[prefix + e.name] = e; else if (e.type === 1) walk(e.child, prefix + e.name + '/');
    walk(e.right, prefix);
  };
  walk(root.child, '');
  return { files, get: p => { const e = files[p]; return e ? (e.size < cutoff ? readMini(e.start, e.size) : readBig(e.start, e.size)) : null; } };
}
async function inflateRaw(u8) {
  for (const fmt of ['deflate-raw', 'deflate']) {
    try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer()); } catch {}
  }
  throw new Error('압축 해제 실패');
}
const CHAR_CTRL = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]);
export function hwpParaText(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = [];
  for (let o = 0; o + 4 <= u8.length;) {
    const h = dv.getUint32(o, true); o += 4;
    let size = (h >>> 20) & 0xFFF;
    if (size === 0xFFF) { size = dv.getUint32(o, true); o += 4; }
    if ((h & 0x3FF) === 67) { // HWPTAG_PARA_TEXT
      let s = '';
      for (let p = o, end = Math.min(o + size, u8.length); p + 2 <= end;) {
        const c = dv.getUint16(p, true);
        if (c >= 32) { s += String.fromCharCode(c); p += 2; }
        else if (CHAR_CTRL.has(c)) { if (c === 10 || c === 13) s += '\n'; else if (c >= 30) s += ' '; p += 2; }
        else { if (c === 9) s += '\t'; p += 16; } // 인라인·확장 컨트롤은 8글자(16바이트)
      }
      if (s.trim()) out.push(s.replace(/\n+$/, ''));
    }
    o += size;
  }
  return out.join('\n');
}
async function readHwp(path, buf) {
  const cfb = readCFB(buf), fh = cfb.get('FileHeader');
  if (!fh || !new TextDecoder().decode(fh.subarray(0, 17)).startsWith('HWP Document File')) throw new Error('HWP 파일이 아님');
  const props = new DataView(fh.buffer, fh.byteOffset, fh.byteLength).getUint32(36, true);
  const compressed = props & 1, locked = props & 6;
  let text = '';
  if (!locked) {
    const secs = Object.keys(cfb.files).filter(p => /^BodyText\/Section\d+$/.test(p)).sort((a, b) => +a.match(/\d+$/)[0] - +b.match(/\d+$/)[0]);
    for (const p of secs) { let d = cfb.get(p); if (compressed) d = await inflateRaw(d); text += hwpParaText(d) + '\n'; }
  }
  if (!text.trim()) { const pv = cfb.get('PrvText'); if (pv) text = new TextDecoder('utf-16le').decode(pv) + '\n(암호·배포용 문서라 미리보기 텍스트만 읽음)'; }
  const extra = [];
  for (const p of Object.keys(cfb.files).filter(p => /^BinData\/.+\.(png|jpe?g|gif|bmp)$/i.test(p))) {
    if (extra.length >= MEDIA_PER_DOC) break;
    let d = cfb.get(p); if (compressed) { try { d = await inflateRaw(d); } catch {} }
    if (d.length < MEDIA_MIN) continue;
    const im = await mediaImage(`${path}#${p.split('/').pop()}`, d, path); if (im) extra.push(im);
  }
  return { text, extra };
}

/* ---------- 기타 ---------- */
function ipynbText(s) {
  try {
    const nb = JSON.parse(s);
    return nb.cells.map(c => {
      const src = [].concat(c.source).join('');
      const outs = (c.outputs || []).map(o => [].concat(o.text || o.data?.['text/plain'] || '').join('')).join('\n').slice(0, 1200);
      return (c.cell_type === 'markdown' ? '[md] ' : '[code] ') + src + (outs ? '\n[out] ' + outs : '');
    }).join('\n\n');
  } catch { return s; }
}
function ipynbImages(path, s) {
  try {
    const out = [];
    JSON.parse(s).cells.forEach((c, ci) => (c.outputs || []).forEach(o => { const png = o.data?.['image/png']; if (png && out.length < 6) out.push({ ci, png: [].concat(png).join('').replace(/\s/g, '') }); }));
    return out;
  } catch { return []; }
}

export async function readOne(path, blob) {
  const f = { path, kind: 'skip', size: blob.size }, low = path.toLowerCase();
  let extra = [];
  try {
    if (IMG_EXT.test(low)) { if (blob.size < 20e6) Object.assign(f, { kind: 'image' }, await shrinkImage(blob)); }
    else if (low.endsWith('.pdf')) { f.kind = 'doc'; ({ text: f.text, extra } = await readPdf(path, await blob.arrayBuffer())); }
    else if (low.endsWith('.docx')) { f.kind = 'doc'; ({ text: f.text, extra } = await readDocx(path, await blob.arrayBuffer())); }
    else if (low.endsWith('.pptx')) { f.kind = 'doc'; ({ text: f.text, extra } = await readPptx(path, await blob.arrayBuffer())); }
    else if (low.endsWith('.xlsx')) { f.kind = 'data'; ({ text: f.text } = await readXlsx(path, await blob.arrayBuffer())); }
    else if (low.endsWith('.hwpx')) { f.kind = 'doc'; ({ text: f.text, extra } = await readHwpx(path, await blob.arrayBuffer())); }
    else if (low.endsWith('.hwp')) { f.kind = 'doc'; ({ text: f.text, extra } = await readHwp(path, await blob.arrayBuffer())); }
    else if (low.endsWith('.ipynb')) {
      const s = await blob.text(); f.kind = 'code'; f.text = ipynbText(s);
      for (const { ci, png } of ipynbImages(path, s)) {
        const bytes = Uint8Array.from(atob(png), ch => ch.charCodeAt(0));
        const im = await mediaImage(`${path}#cell${ci + 1}.png`, bytes, path); if (im) extra.push(im);
      }
    }
    else if (/\.(doc|ppt|xls)$/.test(low)) { f.err = '예전 Office 형식(.doc/.ppt/.xls)은 읽지 못해요. 새 형식(docx/pptx/xlsx)이나 PDF로 저장해서 넣어 주세요.'; }
    else if (TEXT_EXT.test(low) && blob.size < 3e6) {
      f.text = await blob.text();
      f.kind = DOC_TEXT.test(low) || /readme|보고서|report|요구|공지|안내|가이드/i.test(low) ? 'doc' : /\.(csv|tsv|json|log)$/.test(low) ? 'data' : 'code';
    }
    if (f.text && !f.text.trim() && f.kind !== 'image') { f.err = '글자를 찾지 못했어요'; }
  } catch (e) { console.warn(path, e); f.kind = 'skip'; f.err = String(e.message || e); }
  return [f, ...extra];
}

// 파일 목록(ZIP 포함)을 읽어 레코드 배열로. onProgress(현재 경로, 완료 수, 전체 수)
// 지원 형식만 풀고(큰 데이터셋·바이너리는 건너뜀), 파일·그림 수에 상한을 둠
const DOC_EXT = /\.(pdf|docx|pptx|xlsx|hwpx|hwp|ipynb|doc|ppt|xls)$/i;
const supported = n => IMG_EXT.test(n) || TEXT_EXT.test(n) || DOC_EXT.test(n);
export const LIMITS = { files: 800, images: 60 };
export async function readInputs(list, onProgress = () => {}) {
  const jobs = [];
  for (const file of list) {
    const path = file.webkitRelativePath || file.name;
    if (/\.zip$/i.test(file.name)) {
      const z = await JSZip.loadAsync(file, { decodeFileName });
      for (const [name, ent] of Object.entries(z.files)) {
        if (ent.dir || SKIP.test(name) || !supported(name)) continue;
        jobs.push([name, () => ent.async('blob')]);
      }
    } else if (!SKIP.test(path) && supported(path)) jobs.push([path, async () => file]);
  }
  // 문서·데이터를 먼저, 그림은 상한까지
  const rank = n => (DOC_EXT.test(n) || /readme|보고서|report|결과|result|plan|계획/i.test(n) ? 0 : IMG_EXT.test(n) ? 2 : 1);
  jobs.sort((a, b) => rank(a[0]) - rank(b[0]));
  let imgs = 0, skipped = 0;
  const pick = jobs.filter(([n]) => { if (IMG_EXT.test(n) && ++imgs > LIMITS.images) { skipped++; return false; } return true; });
  if (pick.length > LIMITS.files) { skipped += pick.length - LIMITS.files; pick.length = LIMITS.files; }
  const out = [];
  for (const [k, [path, get]] of pick.entries()) {
    onProgress(path, k, pick.length);
    out.push(...await readOne(path, await get()));
    if (k % 20 === 19) await new Promise(r => setTimeout(r, 0)); // 화면이 멈추지 않게
  }
  if (skipped) out.push({ path: `(파일이 많아 ${skipped}개는 건너뜀)`, kind: 'skip', err: `한 번에 파일 ${LIMITS.files}개, 그림 ${LIMITS.images}장까지 읽어요. 중요한 파일만 골라 다시 넣어 주세요.` });
  onProgress('', pick.length, pick.length);
  return out;
}
// 윈도우 탐색기로 만든 ZIP은 한글 파일명이 CP949. UTF-8로 안 읽히면 EUC-KR(=CP949)로 읽음
export function decodeFileName(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u); }
  catch { try { return new TextDecoder('euc-kr').decode(u); } catch { return new TextDecoder().decode(u); } }
}
