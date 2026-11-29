// export.js: 인터랙티브 HTML(파일 하나), PPTX(슬라이드 마스터·제목 자리표시자·네이티브 차트), 대본
/* global PptxGenJS */
import { SERIES, brandColors, sectionsOf, iconSVG, splitValue, num } from './deck-runtime.js';

export function download(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const fname = (deck, ext) => `${(deck.title || 'slides').replace(/[\\/:*?"<>|\n]/g, '').trim().slice(0, 40) || 'slides'}.${ext}`;

/* ---------- 인터랙티브 HTML ---------- */
export async function buildHtml(deck, theme) {
  const [css, rt] = await Promise.all([fetch('deck.css').then(r => r.text()), fetch('deck-runtime.js').then(r => r.text())]);
  const data = JSON.stringify({ ...deck, theme }).replace(/</g, '\\u003c');
  const safeRt = rt.replace(/<\/script/gi, '<\\/script');
  const title = String(deck.title || '발표').replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'));
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>html,body{margin:0;height:100%;background:#000}
${css}</style></head>
<body>
<script type="application/json" id="deck-data">${data}</script>
<script type="module">
${safeRt}
mountPlayer(document.body, JSON.parse(document.getElementById('deck-data').textContent), {});
</script>
</body></html>`;
}
export async function exportHtml(deck, theme) {
  download(fname(deck, 'html'), new Blob([await buildHtml(deck, theme)], { type: 'text/html;charset=utf-8' }));
}

/* ---------- 대본 ---------- */
export function exportScript(deck) {
  let t = 0;
  const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const lines = deck.slides.map((s, i) => { const a = t; t += +s.seconds || 0; return `[${i + 1}] ${s.title || deck.title}  (${mmss(a)} 시작 · ${s.seconds || '?'}초)\n${s.notes || ''}\n`; });
  download(fname(deck, 'txt'), new Blob([`${deck.title}\n총 ${mmss(t)}\n\n${lines.join('\n')}`], { type: 'text/plain;charset=utf-8' }));
}

/* ---------- PPTX ---------- */
// 글자 폭(em, 맑은 고딕 굵게 기준으로 넉넉히)과 단어 단위 줄바꿈 줄 수
const chW = ch => (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u4e00-\u9fff]/.test(ch) ? 1.08 : ch === ' ' ? 0.34 : /[A-Z0-9%]/.test(ch) ? 0.66 : 0.56);
const wrapLines = (text, maxEm) => {
  let lines = 1, cur = 0;
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const ww = [...w].reduce((a, ch) => a + chW(ch), 0);
    if (cur && cur + 0.34 + ww > maxEm) { lines++; cur = ww; } else cur += (cur ? 0.34 : 0) + ww;
    while (cur > maxEm) { lines++; cur -= maxEm; }
  }
  return lines;
};
const THEME_PPT = {
  clean: { fg: '15181E', muted: '5F6672', panel: 'F4F5F7', line: 'E3E6EC', mute: 'C3C8D2' },
  midnight: { fg: 'EEF1F7', muted: 'A3ACBE', panel: '171D2B', line: '2A3348', mute: '3A4560' },
  paper: { fg: '2A2420', muted: '6E6358', panel: 'FAF6EE', line: 'D9CAB3', mute: 'D6C8B2' },
};
const h6 = x => String(x).replace('#', '').toUpperCase();
const imgSizes = new Map();
function imgSize(src) {
  if (!imgSizes.has(src)) imgSizes.set(src, new Promise(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res(null); im.src = src; }));
  return imgSizes.get(src);
}
const okImg = s => /^data:image\//.test(s || '');

export async function buildPptx(deck, theme, assetFor, fits = []) {
  const th = SERIES[theme] ? theme : 'clean', brand = deck.brand || {}, bc = brandColors(th, brand.accent);
  const C = { ...THEME_PPT[th], bg: h6(bc.bg), accent: h6(bc.accent), soft: h6(bc.soft) };
  const F = 'Malgun Gothic', L = 'ko-KR', dens = deck.style === 'report' ? 0.8 : 1;
  const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE'; p.title = deck.title || ''; p.author = deck.team || '';
  const W = 13.333, X = 0.83, CW = W - 2 * X, FOOT_Y = 7.08;
  const logo = okImg(brand.logo) ? brand.logo : null, logoSz = logo ? await imgSize(logo) : null;
  const footText = [brand.org, brand.date].filter(Boolean).join('  ·  ');
  // 슬라이드 마스터: 제목 자리표시자 + 꼬리말(로고·조직·보안등급·날짜) + 쪽 번호. PowerPoint에서 디자인을 바꿔도 제목 구조가 유지됨
  const footObjs = [{ line: { x: X, y: FOOT_Y - 0.08, w: CW, h: 0, line: { color: C.line, width: 0.75 } } }];
  let fx = X;
  if (logo && logoSz) { const h = 0.22, w = Math.min(1.3, h * logoSz.w / logoSz.h); footObjs.push({ image: { x: X, y: FOOT_Y, w, h, data: logo } }); fx += w + 0.12; }
  if (footText) footObjs.push({ text: { text: footText, options: { x: fx, y: FOOT_Y - 0.02, w: 7, h: 0.28, fontFace: F, fontSize: 10, color: C.muted, margin: 0, lang: L } } });
  p.defineSlideMaster({
    title: 'SS_CONTENT', background: { color: C.bg },
    objects: [...footObjs, { placeholder: { options: { name: 'title', type: 'title', x: X, y: 0.88, w: CW, h: 1.2, fontFace: F, fontSize: 28, bold: true, color: C.fg, align: 'left', valign: 'top', margin: 0 }, text: '' } }],
    slideNumber: { x: W - X - 1.2, y: FOOT_Y - 0.02, w: 1.2, h: 0.28, fontFace: F, fontSize: 10, color: C.muted, align: 'right' },
  });
  p.defineSlideMaster({ title: 'SS_PLAIN', background: { color: C.bg }, objects: [] });

  const secs = sectionsOf(deck), tint = h6(bc.tint);
  const icoImg = (sl, name, x, y, size, color = C.accent) => { const svg = iconSVG(name, 96, '#' + color); if (!svg) return false; sl.addImage({ data: 'data:image/svg+xml;base64,' + btoa(svg.replace(' class="ico"', ' xmlns="http://www.w3.org/2000/svg"')), x, y, w: size, h: size }); return true; };
  for (const [i, s] of deck.slides.entries()) {
    const f = fits[i]?.fit ?? 1, tf = fits[i]?.tfit ?? 1;
    const fs = n => Math.max(9, Math.round(n * f)), bs = n => Math.max(9, Math.round(n * f * dens)), ts = n => Math.max(14, Math.round(n * tf));
    const plain = ['title', 'section', 'end'].includes(s.layout);
    const sl = p.addSlide({ masterName: plain ? 'SS_PLAIN' : 'SS_CONTENT' });
    if (s.layout === 'section') sl.background = { color: C.accent };
    const txt = (t, o) => sl.addText(String(t ?? ''), { fontFace: F, color: C.fg, margin: 0, valign: 'top', lang: L, ...o });
    const bullets = (arr, o) => arr?.length && sl.addText(arr.map(b => ({ text: String(b), options: { bullet: { code: '25AA' }, paraSpaceAfter: 12 } })), { fontFace: F, color: C.fg, fontSize: bs(20), valign: 'top', margin: 0, lang: L, ...o });
    const kick = () => s.kicker && txt(s.kicker, { x: X, y: 0.55, w: CW * 0.6, h: 0.32, fontSize: 13, bold: true, color: s.layout === 'section' ? 'FFFFFF' : C.accent });
    // 제목: 단어 단위로 줄바꿈해 보고(한글은 단어째 넘어감) 크기·줄 수를 정한 뒤 본문을 그 아래에서 시작
    // 28pt에 한 줄 → 25pt에 두 줄 이내 → 22pt 순으로 고름. 실제 PowerPoint 렌더와 비교해 줄 폭은 90%로 잡음
    const tStr = String(s.title || ''), tFit = z => wrapLines(tStr, (CW * 72 * 0.9) / z);
    const tSize = tFit(ts(28)) <= 1 ? ts(28) : tFit(ts(25)) <= 2 ? ts(25) : ts(22), tLines = tFit(tSize);
    const T = Math.max(2.0, 0.88 + (tLines * tSize * 1.22) / 72 + 0.32);
    const title = (fallback = '') => { kick(); sl.addText([{ text: String(s.title || fallback), options: { fontSize: tSize } }], { placeholder: 'title', fontFace: F, bold: true, color: C.fg, align: 'left', lang: L }); }; // 자리표시자는 마스터 옵션이 덮어쓰므로 글자 크기는 조각(run)에 지정
    const valRuns = (v, size, color = C.fg) => { const x = splitValue(v); return [{ text: x.pre + x.num, options: { fontSize: size, bold: true, color } }, { text: x.unit ? ' ' + x.unit : '', options: { fontSize: Math.round(size * 0.42), bold: true, color: C.muted } }]; };
    // 본문 영역 아래쪽: 시사점·출처 자리를 뺀 높이
    const srcs = (s.sources || []).filter(x => x && !/\.(py|js|mjs|ts|tsx|jsx|java|kt|c|cc|cpp|h|hpp|cs|go|rs|rb|php|swift|sh|ipynb|html?|css|json|ya?ml|toml)$/i.test(String(x).trim()));
    const hasSrc = !plain && brand.sources !== false && srcs.length;
    const tkH = s.takeaway && !plain && !['quote', 'agenda', 'summary', 'refs', 'team'].includes(s.layout) ? 0.6 : 0;
    const bottom = (hasSrc ? 6.55 : 6.82) - (tkH ? tkH + 0.16 : 0), H = bottom - T;
    if (!plain && brand.nav !== false && secs.length >= 2) { // 섹션 진행 막대
      const ci = secs.indexOf(String(s.kicker || '').trim()), gap = 0.06, w = (CW - gap * (secs.length - 1)) / secs.length;
      secs.forEach((_, j) => sl.addShape(p.ShapeType.rect, { x: X + j * (w + gap), y: 0.27, w, h: 0.04, fill: { color: j === ci ? C.accent : j < ci ? C.mute : C.line }, line: { color: j === ci ? C.accent : j < ci ? C.mute : C.line } }));
    }
    switch (s.layout) {
      case 'title': {
        const cover = assetFor(s.image), csz = okImg(cover) ? await imgSize(cover) : null, pw = csz ? W * 0.4 : 0, px = W - pw;
        if (csz) sl.addImage({ data: cover, x: px, y: 0, w: pw, h: 7.5, sizing: { type: 'cover', w: pw, h: 7.5 } });
        let ty = 1.9;
        if (logo && logoSz) { const h = 0.46, w = Math.min(2.2, h * logoSz.w / logoSz.h); sl.addImage({ data: logo, x: X, y: 1.05, w, h }); ty = 2.0; }
        sl.addShape(p.ShapeType.rect, { x: X, y: 0.67, w: 0.75, h: 0.08, fill: { color: C.accent }, line: { color: C.accent } });
        const tw = px - X - (csz ? 0.6 : 2.0);
        if (s.kicker) txt(s.kicker, { x: X, y: ty - 0.4, w: tw, h: 0.35, fontSize: 14, bold: true, color: C.accent });
        txt(s.title || deck.title, { x: X, y: ty, w: tw, h: 2.6, fontSize: ts(csz ? 40 : 48), bold: true, valign: 'bottom' });
        txt(s.subtitle ?? deck.subtitle, { x: X, y: ty + 2.75, w: tw, h: 0.7, fontSize: 20, color: C.muted });
        txt([s.team ?? deck.team, brand.org, brand.date].filter(Boolean).join('  ·  '), { x: X, y: ty + 3.65, w: tw, h: 0.4, fontSize: 13, color: C.muted });
        break;
      }
      case 'section': {
        const no = Math.max(1, secs.indexOf(String(s.kicker || s.title || '').trim()) + 1);
        txt(String(no).padStart(2, '0'), { x: X, y: 1.7, w: 4, h: 1.3, fontSize: 80, bold: true, color: 'FFFFFF', transparency: 70 });
        kick(); txt(s.title, { x: X, y: 3.0, w: CW, h: 2.0, fontSize: ts(40), bold: true, color: 'FFFFFF' });
        break;
      }
      case 'end':
        sl.addShape(p.ShapeType.rect, { x: X, y: 0.67, w: 0.75, h: 0.08, fill: { color: C.accent }, line: { color: C.accent } });
        txt(s.title || '감사합니다', { x: X, y: 1.9, w: CW, h: 1.5, fontSize: ts(44), bold: true, valign: 'bottom' });
        if (s.bullets?.length) sl.addText(s.bullets.slice(0, 3).map(b => ({ text: String(b), options: { bullet: { code: '2013' }, paraSpaceAfter: 8 } })), { x: X, y: 3.7, w: CW, h: 1.5, fontFace: F, fontSize: 17, color: C.fg, valign: 'top', margin: 0, lang: L });
        txt([s.team ?? deck.team, brand.org].filter(Boolean).join('  ·  '), { x: X, y: 5.5, w: CW, h: 0.4, fontSize: 13, color: C.muted });
        break;
      case 'quote':
        kick(); txt(`“${s.quote || s.title || ''}”`, { x: X, y: 2.0, w: CW, h: 3.0, fontSize: ts(32), bold: true, valign: 'middle' });
        if (s.bullets?.length) txt(s.bullets[0], { x: X, y: 5.1, w: CW, h: 0.5, fontSize: 16, color: C.muted });
        break;
      case 'agenda': {
        title('목차'); const items = s.bullets?.length ? s.bullets : secs, rh = Math.min(0.72, H / Math.max(1, items.length));
        items.forEach((x, j) => {
          const cy = T + j * rh;
          sl.addText([{ text: String(j + 1).padStart(2, '0') + '    ', options: { color: C.accent, bold: true, fontSize: fs(28) } }, { text: String(x), options: { bold: true, fontSize: fs(20) } }], { x: X, y: cy, w: 9.5, h: rh - 0.08, fontFace: F, color: C.fg, valign: 'middle', margin: 0, lang: L });
          sl.addShape(p.ShapeType.line, { x: X, y: cy + rh - 0.04, w: 9.5, h: 0, line: { color: C.line, width: 0.75 } });
        }); break;
      }
      case 'summary': {
        title('핵심 요약'); const b = s.bullets || [], n = Math.max(1, b.length), gap = 0.3, w = (CW - gap * (n - 1)) / n, h = Math.min(3.0, H);
        b.forEach((x, j) => {
          const cx = X + j * (w + gap), cy = T;
          sl.addShape(p.ShapeType.roundRect, { x: cx, y: cy, w, h, fill: { color: C.panel }, line: { color: C.line, width: 0.75 }, rectRadius: 0.12 });
          sl.addShape(p.ShapeType.ellipse, { x: cx + 0.3, y: cy + 0.3, w: 0.46, h: 0.46, fill: { color: C.accent }, line: { color: C.accent } });
          txt(String(j + 1), { x: cx + 0.3, y: cy + 0.3, w: 0.46, h: 0.46, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
          txt(x, { x: cx + 0.3, y: cy + 0.95, w: w - 0.6, h: h - 1.2, fontSize: bs(17), bold: true });
        }); break;
      }
      case 'two-col':
        title(); const nMax = Math.max(1, (s.left?.items || []).length, (s.right?.items || []).length); ['left', 'right'].forEach((c, j) => {
          const x = X + j * (CW / 2 + 0.17), w = CW / 2 - 0.17, hh = Math.min(H, 0.95 + 0.52 * nMax + 0.3);
          sl.addShape(p.ShapeType.roundRect, { x, y: T, w, h: hh, fill: { color: j ? C.soft : C.panel }, rectRadius: 0.12, line: { color: j ? C.soft : C.line, width: 0.75 } });
          const hasI = s[c]?.icon && icoImg(sl, s[c].icon, x + 0.32, T + 0.3, 0.3, j ? C.accent : C.muted);
          txt(s[c]?.heading, { x: x + 0.32 + (hasI ? 0.42 : 0), y: T + 0.28, w: w - 0.64, h: 0.4, fontSize: fs(17), bold: true, color: j ? C.accent : C.fg });
          bullets(s[c]?.items, { x: x + 0.32, y: T + 0.85, w: w - 0.64, h: hh - 1.0, fontSize: bs(16) });
        }); break;
      case 'cards': {
        title(); const cs = s.cards || (s.bullets || []).map(b => ({ title: b })), n = Math.max(1, cs.length), cols = n <= 4 ? n : 3, rows = Math.ceil(n / cols), gap = 0.25;
        const w = (CW - gap * (cols - 1)) / cols, h = Math.min(2.6, (H - gap * (rows - 1)) / rows);
        cs.forEach((c, j) => {
          const x = X + (j % cols) * (w + gap), y = T + Math.floor(j / cols) * (h + gap);
          sl.addShape(p.ShapeType.roundRect, { x, y, w, h, fill: { color: C.panel }, line: { color: C.line, width: 0.75 }, rectRadius: 0.12 });
          sl.addShape(p.ShapeType.ellipse, { x: x + 0.28, y: y + 0.28, w: 0.62, h: 0.62, fill: { color: C.soft }, line: { color: C.soft } });
          if (!(c.icon && icoImg(sl, c.icon, x + 0.4, y + 0.4, 0.38))) txt(String(j + 1), { x: x + 0.28, y: y + 0.28, w: 0.62, h: 0.62, fontSize: 16, bold: true, color: C.accent, align: 'center', valign: 'middle' });
          txt(c.title, { x: x + 0.28, y: y + 1.05, w: w - 0.56, h: 0.5, fontSize: fs(16), bold: true });
          txt(c.desc, { x: x + 0.28, y: y + 1.5, w: w - 0.56, h: h - 1.65, fontSize: bs(12), color: C.muted });
        }); break;
      }
      case 'flow': {
        title(); const st = s.steps || [], n = st.length || 1, cols = n <= 4 ? n : Math.ceil(n / 2), rows = Math.ceil(n / cols), gap = 0.5;
        const w = (CW - gap * (cols - 1)) / cols, notesH = s.bullets?.length ? 1.1 : 0, h = Math.min(2.2, (H - notesH - 0.25 * (rows - 1)) / rows);
        st.forEach((x0, j) => {
          const r = Math.floor(j / cols), c = j % cols, x = X + c * (w + gap), y = T + r * (h + 0.25);
          sl.addShape(p.ShapeType.roundRect, { x, y, w, h, fill: { color: C.panel }, line: { color: C.line, width: 0.75 }, rectRadius: 0.12 });
          const hasI = x0.icon && icoImg(sl, x0.icon, x + w / 2 - 0.2, y + 0.22, 0.4);
          sl.addText([...(hasI ? [] : [{ text: String(j + 1).padStart(2, '0'), options: { fontSize: 10, bold: true, color: C.accent, breakLine: true } }]), { text: String(x0.label ?? ''), options: { bold: true, fontSize: fs(16), breakLine: true } }, { text: String(x0.desc || ''), options: { fontSize: fs(12), color: C.muted } }], { x: x + 0.1, y: y + (hasI ? 0.62 : 0), w: w - 0.2, h: h - (hasI ? 0.62 : 0), fontFace: F, color: C.fg, align: 'center', valign: 'middle', lang: L });
          if (c) sl.addShape(p.ShapeType.rightArrow, { x: x - gap + 0.12, y: y + h / 2 - 0.11, w: gap - 0.24, h: 0.22, fill: { color: C.mute }, line: { color: C.mute } });
        });
        bullets(s.bullets, { x: X, y: T + rows * h + 0.25 * (rows - 1) + 0.25, w: CW, h: notesH, fontSize: bs(16) }); break;
      }
      case 'metrics': {
        title(); const m = s.metrics || [], n = m.length || 1, w = CW / n, size = n >= 4 ? 60 : 72;
        m.forEach((it, j) => {
          const x = X + j * w; let y = T + 0.1;
          sl.addShape(p.ShapeType.rect, { x, y, w: w - 0.4, h: j ? 0.02 : 0.07, fill: { color: j ? C.line : C.accent }, line: { color: j ? C.line : C.accent } });
          y += 0.25; if (it.icon && icoImg(sl, it.icon, x, y, 0.3)) y += 0.4;
          sl.addText(valRuns(it.value, fs(size)), { x, y, w: w - 0.4, h: 1.3, fontFace: F, valign: 'bottom', margin: 0, lang: L });
          y += 1.35; if (it.delta) { txt(it.delta, { x, y, w: 1.6, h: 0.32, fontSize: 12, bold: true, color: /^[-−▼]/.test(String(it.delta)) ? 'B0281B' : '17703E' }); y += 0.36; }
          txt(it.label, { x, y, w: w - 0.4, h: 0.9, fontSize: bs(15), color: C.muted });
        }); break;
      }
      case 'stat': {
        title(); const st = s.stat || { value: s.metrics?.[0]?.value || '', label: s.metrics?.[0]?.label || s.bullets?.[0] || '' };
        const sv = splitValue(st.value), vlen = (sv.pre + sv.num).length + (sv.unit ? sv.unit.length * 0.45 : 0);
        sl.addText(valRuns(st.value, fs(Math.min(130, Math.floor((6.2 * 72) / Math.max(1, vlen * 0.62)))), C.accent), { x: X, y: T, w: 6.2, h: Math.min(2.6, H), fontFace: F, valign: 'middle', margin: 0, lang: L, fit: 'shrink' });
        txt(st.label, { x: X + 6.5, y: T + 0.4, w: CW - 6.5, h: 1.6, fontSize: fs(22), bold: true, valign: 'middle' });
        if (st.note) txt(st.note, { x: X + 6.5, y: T + 2.05, w: CW - 6.5, h: 0.5, fontSize: 12, color: C.muted });
        break;
      }
      case 'matrix': {
        title(); const mx = s.matrix || {}, px = X + 0.1, py = T + 0.35, pw = Math.min(CW - 0.2, 10.4), ph = H - 0.75;
        txt(`↑ ${mx.y?.label || ''}   ${mx.y?.high || ''}`, { x: px, y: T, w: 6, h: 0.3, fontSize: 13, bold: true });
        sl.addShape(p.ShapeType.line, { x: px, y: py, w: 0, h: ph, line: { color: C.mute, width: 1.5 } });
        sl.addShape(p.ShapeType.line, { x: px, y: py + ph, w: pw, h: 0, line: { color: C.mute, width: 1.5 } });
        sl.addShape(p.ShapeType.line, { x: px + pw / 2, y: py, w: 0, h: ph, line: { color: C.line, width: 0.75 } });
        sl.addShape(p.ShapeType.line, { x: px, y: py + ph / 2, w: pw, h: 0, line: { color: C.line, width: 0.75 } });
        [[1, 0, 'right'], [0, 0, 'left'], [0, 1, 'left'], [1, 1, 'right']].forEach(([qx, qy, al], j) => mx.q?.[j] && txt(mx.q[j], { x: qx ? px + pw - 3.3 : px + 0.12, y: qy ? py + ph - 0.42 : py + 0.08, w: 3.2, h: 0.32, fontSize: 11, color: C.muted, align: al, valign: 'middle' }));
        (mx.points || []).forEach(pt => {
          const x = px + pw * (0.06 + 0.88 * Math.max(0, Math.min(1, +pt.x || 0))), y = py + ph * (1 - (0.08 + 0.84 * Math.max(0, Math.min(1, +pt.y || 0)))), r = pt.us ? 0.13 : 0.09, flip = (x - px) / pw > 0.62;
          sl.addShape(p.ShapeType.ellipse, { x: x - r, y: y - r, w: r * 2, h: r * 2, fill: { color: pt.us ? C.accent : C.mute }, line: { color: C.bg, width: 1.5 } });
          const lw = Math.min(3.2, 0.25 + [...String(pt.label || '')].length * (pt.us ? 0.2 : 0.16));
          txt(pt.label, { x: flip ? x - 0.2 - lw : x + 0.2, y: y - 0.18, w: lw, h: 0.36, fontSize: pt.us ? 15 : 12, bold: true, color: pt.us ? C.accent : C.fg, align: flip ? 'right' : 'left', valign: 'middle', fill: { color: C.bg } });
        });
        txt(mx.x?.low || '', { x: px, y: py + ph + 0.06, w: 1.5, h: 0.3, fontSize: 11, color: C.muted });
        txt(`${mx.x?.label || ''} →`, { x: px + pw / 2 - 2, y: py + ph + 0.06, w: 4, h: 0.3, fontSize: 13, bold: true, align: 'center' });
        txt(mx.x?.high || '', { x: px + pw - 1.5, y: py + ph + 0.06, w: 1.5, h: 0.3, fontSize: 11, color: C.muted, align: 'right' });
        break;
      }
      case 'gantt': {
        title(); const g = s.gantt || {}, tasks = g.tasks || [], units = Math.max(1, +g.units || Math.max(1, ...tasks.map(x => +x.end || 1)));
        const nameW = 2.6, tx = X + nameW + 0.2, tw = CW - nameW - 0.2, rh = Math.min(0.62, (H - 0.4) / Math.max(1, tasks.length));
        const step = units > 16 ? Math.ceil(units / 8) : units > 8 ? 2 : 1;
        for (let u = 1; u <= units; u += step) txt(`${u}${g.unit || '주'}`, { x: tx + tw * (u - 1) / units, y: T, w: 0.7, h: 0.28, fontSize: 10, color: C.muted });
        tasks.forEach((x0, j) => {
          const y = T + 0.4 + j * rh, a = Math.max(1, +x0.start || 1), b = Math.min(units, Math.max(a, +x0.end || a));
          txt(x0.task, { x: X, y, w: nameW, h: rh - 0.1, fontSize: fs(14), bold: true, valign: 'middle' });
          sl.addShape(p.ShapeType.roundRect, { x: tx, y: y + 0.06, w: tw, h: rh - 0.22, fill: { color: C.panel }, line: { color: C.panel }, rectRadius: 0.06 });
          sl.addShape(p.ShapeType.roundRect, { x: tx + tw * (a - 1) / units, y: y + 0.12, w: tw * (b - a + 1) / units, h: rh - 0.34, fill: { color: x0.done ? C.accent : tint }, line: { color: x0.done ? C.accent : tint }, rectRadius: 0.05 });
        }); break;
      }
      case 'team': {
        title('팀 소개'); const ms = s.team || [], n = Math.max(1, ms.length), cols = Math.min(5, n), w = (CW - 0.25 * (cols - 1)) / cols;
        ms.forEach((m, j) => {
          const x = X + (j % cols) * (w + 0.25), y = T + Math.floor(j / cols) * 2.3;
          sl.addShape(p.ShapeType.ellipse, { x: x + w / 2 - 0.42, y, w: 0.84, h: 0.84, fill: { color: C.soft }, line: { color: C.soft } });
          txt(String(m.name || '?').trim().slice(0, 1), { x: x + w / 2 - 0.42, y, w: 0.84, h: 0.84, fontSize: 22, bold: true, color: C.accent, align: 'center', valign: 'middle' });
          txt(m.name, { x, y: y + 0.95, w, h: 0.4, fontSize: 16, bold: true, align: 'center' });
          txt(m.role, { x, y: y + 1.35, w, h: 0.6, fontSize: 12, color: C.muted, align: 'center' });
        }); break;
      }
      case 'refs':
        title('참고 문헌'); s.bullets?.length && sl.addText(s.bullets.map(b => ({ text: String(b), options: { bullet: { type: 'number' }, paraSpaceAfter: 8 } })), { x: X, y: T, w: CW, h: H, fontFace: F, fontSize: fs(13), color: C.fg, valign: 'top', margin: 0, lang: L });
        break;
      case 'chart': {
        title(); const c = s.chart || {}, labels = (c.labels || []).map(String), capH = c.caption ? 0.4 : 0;
        const data = (c.series || []).slice(0, 4).map(se => ({ name: se.name || '', labels, values: (se.values || []).slice(0, labels.length).map(num) }));
        if (data.length && labels.length) {
          const ints = data.every(d => d.values.every(v => Number.isInteger(v)));
          const unit = c.unit ? `"${String(c.unit).replace(/"/g, '')}"` : '', few = labels.length * data.length <= 12, horiz = c.type !== 'line' && (c.type === 'hbar' || (labels.length >= 7 && data.length <= 2));
          sl.addChart(c.type === 'line' ? p.ChartType.line : p.ChartType.bar, data, {
            x: X, y: T, w: CW, h: H - capH, barDir: horiz ? 'bar' : 'col', barGapWidthPct: data.length > 1 ? 60 : 90,
            chartColors: data.length === 1 && c.type !== 'line' ? labels.map((_, j) => (!Number.isInteger(c.highlight) || c.highlight < 0 || c.highlight === j ? C.accent : C.mute)) : data.length === 2 ? [C.accent, tint] : [C.accent, ...(SERIES[th] || SERIES.clean).slice(1).map(h6)],
            showValue: few || horiz, dataLabelColor: C.fg, dataLabelFontSize: 12, dataLabelFormatCode: `${ints ? '#,##0' : '#,##0.0#'}${unit}`, dataLabelPosition: c.type === 'line' ? 't' : 'outEnd',
            catAxisLabelColor: C.muted, catAxisLabelFontSize: 13, catAxisLabelFontFace: F, catAxisLineShow: true, catAxisOrientation: horiz ? 'maxMin' : 'minMax',
            valAxisHidden: few || horiz, valAxisLabelColor: C.muted, valAxisLabelFontSize: 11, valGridLine: few || horiz ? { style: 'none' } : { color: C.line, size: 0.5 },
            showLegend: data.length > 1, legendPos: 't', legendColor: C.fg, legendFontSize: 13, legendFontFace: F,
            lineSize: 3, lineDataSymbolSize: 9, plotArea: { fill: { color: C.bg } },
          });
        }
        if (c.caption) txt(c.caption, { x: X, y: T + H - capH + 0.05, w: CW, h: 0.35, fontSize: fs(12), color: C.muted });
        break;
      }
      case 'timeline': {
        title(); const t = s.timeline || [], n = t.length || 1, w = CW / n, y = T + 0.3;
        sl.addShape(p.ShapeType.rect, { x: X + 0.17, y: y + 0.15, w: CW - w + 0.15, h: 0.03, fill: { color: C.line }, line: { color: C.line } });
        t.forEach((it, j) => {
          const x = X + j * w;
          sl.addShape(p.ShapeType.ellipse, { x, y, w: 0.34, h: 0.34, fill: { color: it.done ? C.accent : C.bg }, line: { color: C.accent, width: 2.5 } });
          txt(it.when, { x, y: y + 0.55, w: w - 0.25, h: 0.4, fontSize: fs(13), bold: true, color: C.accent });
          txt(it.what, { x, y: y + 0.95, w: w - 0.25, h: 1.6, fontSize: bs(16) });
        }); break;
      }
      case 'image': {
        title(); const src = assetFor(s.image), iw = s.bullets?.length ? CW * 0.58 : CW, ih = s.caption ? H - 0.42 : H;
        const im = okImg(src) ? await imgSize(src) : null;
        if (im) { const r = Math.min(iw / im.w, ih / im.h); sl.addImage({ data: src, x: X + (iw - im.w * r) / 2, y: T + (ih - im.h * r) / 2, w: im.w * r, h: im.h * r, altText: s.caption || s.title || '' }); }
        else { sl.addShape(p.ShapeType.rect, { x: X, y: T, w: iw, h: ih, fill: { color: C.panel }, line: { color: C.muted, dashType: 'dash' } }); txt('그림을 넣어 주세요' + (s.image ? `: ${s.image}` : ''), { x: X, y: T, w: iw, h: ih, fontSize: 14, color: C.muted, align: 'center', valign: 'middle' }); }
        if (s.caption) txt(s.caption, { x: X, y: T + ih + 0.06, w: iw, h: 0.34, fontSize: fs(12), color: C.muted });
        bullets(s.bullets, { x: X + iw + 0.4, y: T, w: CW - iw - 0.4, h: H, fontSize: bs(17) }); break;
      }
      case 'table': {
        title(); const hd = s.table?.head || [], rws = s.table?.rows || [], hl = s.table?.highlight, dense = hd.length >= 5 || rws.length >= 5;
        const num = hd.map((_, ci) => { const cells = rws.map(r => String(r[ci] ?? '').trim()).filter(Boolean); return cells.length > 0 && cells.filter(x => /^[-+~±]?[\d.,]+\s*\S{0,4}$/.test(x)).length / cells.length >= 0.6; });
        const edge = color => [{ type: 'none' }, { type: 'none' }, { type: 'solid', color, pt: color === C.fg ? 1.5 : 0.75 }, { type: 'none' }];
        const rows = [hd.map((h, ci) => ({ text: String(h), options: { bold: true, color: C.fg, align: num[ci] ? 'right' : 'left', border: edge(C.fg) } })),
          ...rws.map((r, ri) => r.map((x, ci) => ({ text: String(x ?? ''), options: { align: num[ci] ? 'right' : 'left', border: edge(C.line), ...(ri === hl ? { bold: true, fill: { color: C.soft } } : {}) } })))];
        if (hd.length || rws.length) sl.addTable(rows, { x: X, y: T, w: CW, fontFace: F, fontSize: bs(dense ? 12 : 15), color: C.fg, rowH: Math.min(dense ? 0.42 : 0.55, H / Math.max(1, rows.length)), margin: [4, 8, 4, 8], lang: L });
        break;
      }
      default: title(); bullets(s.bullets, { x: X, y: T, w: Math.min(CW, 10.5), h: H, fontSize: bs(22) });
    }
    if (tkH) {
      const y = bottom + 0.16;
      sl.addShape(p.ShapeType.roundRect, { x: X, y, w: CW, h: tkH, fill: { color: C.soft }, line: { color: C.soft }, rectRadius: 0.1 });
      const hasI = icoImg(sl, 'lightbulb', X + 0.22, y + tkH / 2 - 0.13, 0.26);
      sl.addText([{ text: '시사점   ', options: { color: C.accent, fontSize: 12, bold: true } }, { text: String(s.takeaway), options: { color: C.fg, fontSize: bs(16), bold: true } }], { x: X + (hasI ? 0.6 : 0.3), y, w: CW - 0.8, h: tkH, fontFace: F, valign: 'middle', margin: 0, lang: L });
    }
    if (hasSrc) txt('출처: ' + srcs.join(', '), { x: X, y: 6.68, w: CW, h: 0.25, fontSize: 9, color: C.muted });
    if (s.notes) sl.addNotes(String(s.notes));
  }
  return p;
}
export async function exportPptx(deck, theme, assetFor, fits = []) {
  const p = await buildPptx(deck, theme, assetFor, fits);
  await p.writeFile({ fileName: fname(deck, 'pptx') });
}
