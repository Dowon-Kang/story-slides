// export.js: 인터랙티브 HTML(파일 하나), PPTX(슬라이드 마스터·제목 자리표시자·네이티브 차트), 대본
/* global PptxGenJS */
import { SERIES, brandColors, sectionsOf } from './deck-runtime.js';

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
  const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE'; p.title = deck.title || ''; p.company = brand.org || ''; p.author = deck.team || '';
  const W = 13.333, X = 0.83, CW = W - 2 * X, T = 2.0, FOOT_Y = 7.08;
  const logo = okImg(brand.logo) ? brand.logo : null, logoSz = logo ? await imgSize(logo) : null;
  const footText = [brand.org, brand.label, brand.date].filter(Boolean).join('  ·  ');
  // 슬라이드 마스터: 제목 자리표시자 + 꼬리말(로고·조직·보안등급·날짜) + 쪽 번호. PowerPoint에서 디자인을 바꿔도 제목 구조가 유지됨
  const footObjs = [{ line: { x: X, y: FOOT_Y - 0.08, w: CW, h: 0, line: { color: C.line, width: 0.75 } } }];
  let fx = X;
  if (logo && logoSz) { const h = 0.22, w = Math.min(1.3, h * logoSz.w / logoSz.h); footObjs.push({ image: { x: X, y: FOOT_Y, w, h, data: logo } }); fx += w + 0.12; }
  if (footText) footObjs.push({ text: { text: footText, options: { x: fx, y: FOOT_Y - 0.02, w: 7, h: 0.28, fontFace: F, fontSize: 10, color: C.muted, margin: 0, lang: L } } });
  p.defineSlideMaster({
    title: 'SS_CONTENT', background: { color: C.bg },
    objects: [...footObjs, { placeholder: { options: { name: 'title', type: 'title', x: X, y: 0.92, w: CW, h: 1.0, fontFace: F, fontSize: 28, bold: true, color: C.fg, valign: 'top', margin: 0 }, text: '' } }],
    slideNumber: { x: W - X - 1.2, y: FOOT_Y - 0.02, w: 1.2, h: 0.28, fontFace: F, fontSize: 10, color: C.muted, align: 'right' },
  });
  p.defineSlideMaster({ title: 'SS_PLAIN', background: { color: C.bg }, objects: [] });

  const secs = sectionsOf(deck);
  for (const [i, s] of deck.slides.entries()) {
    const f = fits[i]?.fit ?? 1, tf = fits[i]?.tfit ?? 1;
    const fs = n => Math.max(9, Math.round(n * f)), bs = n => Math.max(9, Math.round(n * f * dens)), ts = n => Math.max(14, Math.round(n * tf));
    const plain = ['title', 'section', 'end'].includes(s.layout);
    const sl = p.addSlide({ masterName: plain ? 'SS_PLAIN' : 'SS_CONTENT' });
    if (s.layout === 'section') sl.background = { color: C.accent };
    const txt = (t, o) => sl.addText(String(t ?? ''), { fontFace: F, color: C.fg, margin: 0, valign: 'top', lang: L, ...o });
    const bullets = (arr, o) => arr?.length && sl.addText(arr.map(b => ({ text: String(b), options: { bullet: { code: '25AA' }, paraSpaceAfter: 12 } })), { fontFace: F, color: C.fg, fontSize: bs(20), valign: 'top', margin: 0, lang: L, ...o });
    const kick = () => s.kicker && txt(s.kicker, { x: X, y: 0.6, w: CW * 0.55, h: 0.32, fontSize: 13, bold: true, color: s.layout === 'section' ? 'FFFFFF' : C.accent });
    const title = (fallback = '') => { kick(); sl.addText(String(s.title || fallback), { placeholder: 'title', fontFace: F, fontSize: ts(28), bold: true, color: C.fg, lang: L }); };
    // 본문 영역 아래쪽: 시사점·출처 자리를 뺀 높이
    const hasSrc = !plain && brand.sources !== false && s.sources?.length;
    const tkH = s.takeaway && !plain && !['quote', 'agenda', 'summary'].includes(s.layout) ? 0.62 : 0;
    const bottom = (hasSrc ? 6.55 : 6.82) - (tkH ? tkH + 0.18 : 0), H = bottom - T;
    if (!plain && brand.nav !== false && secs.length >= 3) {
      sl.addText(secs.map((x, j) => ({ text: x + (j < secs.length - 1 ? '    ' : ''), options: { bold: x === s.kicker, color: x === s.kicker ? C.fg : C.muted } })), { x: W - X - 7.5, y: 0.2, w: 7.5, h: 0.3, fontFace: F, fontSize: 9, align: 'right', margin: 0, lang: L });
    }
    switch (s.layout) {
      case 'title': {
        const pw = W * 0.36, px = W - pw;
        sl.addShape(p.ShapeType.rect, { x: px, y: 0, w: pw, h: 7.5, fill: { color: C.accent }, line: { color: C.accent } });
        sl.addShape(p.ShapeType.ellipse, { x: W - 2.9, y: 4.6, w: 4.4, h: 4.4, fill: { color: 'FFFFFF', transparency: 88 }, line: { color: 'FFFFFF', transparency: 100 } });
        if (logo && logoSz) { const h = 0.42, w = Math.min(1.9, h * logoSz.w / logoSz.h); sl.addShape(p.ShapeType.roundRect, { x: W - 0.5 - w - 0.3, y: 0.5, w: w + 0.3, h: h + 0.2, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF' }, rectRadius: 0.08 }); sl.addImage({ data: logo, x: W - 0.5 - w - 0.15, y: 0.6, w, h }); }
        sl.addShape(p.ShapeType.rect, { x: X, y: 0.67, w: 0.75, h: 0.08, fill: { color: C.accent }, line: { color: C.accent } });
        if (s.kicker) txt(s.kicker, { x: X, y: 1.6, w: px - X - 0.6, h: 0.35, fontSize: 14, bold: true, color: C.accent });
        txt(s.title || deck.title, { x: X, y: 1.95, w: px - X - 0.6, h: 2.5, fontSize: ts(38), bold: true, valign: 'bottom' });
        txt(s.subtitle ?? deck.subtitle, { x: X, y: 4.6, w: px - X - 0.6, h: 0.7, fontSize: 18, color: C.muted });
        txt([s.team ?? deck.team, brand.org, brand.date].filter(Boolean).join('  ·  '), { x: X, y: 5.6, w: px - X - 0.6, h: 0.4, fontSize: 13, color: C.muted });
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
        txt(s.title || '감사합니다', { x: X, y: 2.3, w: CW, h: 1.5, fontSize: ts(46), bold: true, valign: 'bottom' });
        if (s.bullets?.length) txt(s.bullets.join(' · '), { x: X, y: 3.95, w: CW, h: 0.8, fontSize: 18, color: C.muted });
        txt([s.team ?? deck.team, brand.org].filter(Boolean).join('  ·  '), { x: X, y: 5.3, w: CW, h: 0.4, fontSize: 13, color: C.muted });
        break;
      case 'quote':
        kick(); txt(`“${s.quote || s.title || ''}”`, { x: X, y: 2.0, w: CW, h: 3.0, fontSize: ts(34), bold: true, valign: 'middle' });
        if (s.bullets?.length) txt(s.bullets[0], { x: X, y: 5.1, w: CW, h: 0.5, fontSize: 16, color: C.muted });
        break;
      case 'agenda': {
        title('목차'); const items = s.bullets?.length ? s.bullets : secs, half = Math.max(1, Math.ceil(items.length / 2)), cw = (CW - 0.6) / 2, rh = Math.min(0.75, H / half);
        items.forEach((x, j) => {
          const cx = X + (j < half ? 0 : cw + 0.6), cy = T + 0.2 + (j % half) * rh;
          sl.addText([{ text: String(j + 1).padStart(2, '0') + '   ', options: { color: C.accent, bold: true } }, { text: String(x), options: { bold: true } }], { x: cx, y: cy, w: cw, h: rh - 0.1, fontFace: F, fontSize: fs(20), color: C.fg, valign: 'middle', margin: 0, lang: L });
          sl.addShape(p.ShapeType.line, { x: cx, y: cy + rh - 0.05, w: cw, h: 0, line: { color: C.line, width: 0.75 } });
        }); break;
      }
      case 'summary': {
        title('핵심 요약'); const b = s.bullets || [], n = Math.max(1, b.length), gap = 0.3, w = (CW - gap * (n - 1)) / n, h = Math.min(3.2, H);
        b.forEach((x, j) => {
          const cx = X + j * (w + gap), cy = T + (H - h) / 2;
          sl.addShape(p.ShapeType.roundRect, { x: cx, y: cy, w, h, fill: { color: C.panel }, line: { color: C.line, width: 0.75 }, rectRadius: 0.12 });
          sl.addShape(p.ShapeType.ellipse, { x: cx + 0.3, y: cy + 0.3, w: 0.46, h: 0.46, fill: { color: C.accent }, line: { color: C.accent } });
          txt(String(j + 1), { x: cx + 0.3, y: cy + 0.3, w: 0.46, h: 0.46, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
          txt(x, { x: cx + 0.3, y: cy + 0.95, w: w - 0.6, h: h - 1.2, fontSize: bs(18), bold: true });
        }); break;
      }
      case 'two-col':
        title(); ['left', 'right'].forEach((c, j) => {
          const x = X + j * (CW / 2 + 0.18), w = CW / 2 - 0.18;
          sl.addShape(p.ShapeType.roundRect, { x, y: T, w, h: H, fill: { color: j ? C.soft : C.panel }, rectRadius: 0.12, line: { color: j ? C.soft : C.line, width: 0.75 } });
          txt(s[c]?.heading, { x: x + 0.32, y: T + 0.28, w: w - 0.64, h: 0.5, fontSize: fs(20), bold: true, color: j ? C.accent : C.fg });
          bullets(s[c]?.items, { x: x + 0.32, y: T + 0.92, w: w - 0.64, h: H - 1.1, fontSize: bs(17) });
        }); break;
      case 'flow': {
        title(); const st = s.steps || [], n = st.length || 1, cols = n <= 4 ? n : Math.ceil(n / 2), rows = Math.ceil(n / cols), gap = 0.5;
        const w = (CW - gap * (cols - 1)) / cols, notesH = s.bullets?.length ? 1.1 : 0, h = Math.min(2.4, (H - notesH - 0.25 * (rows - 1)) / rows);
        st.forEach((x0, j) => {
          const r = Math.floor(j / cols), c = j % cols, x = X + c * (w + gap), y = T + r * (h + 0.25);
          sl.addShape(p.ShapeType.roundRect, { x, y, w, h, fill: { color: C.panel }, line: { color: C.line, width: 0.75 }, rectRadius: 0.12 });
          sl.addText([{ text: String(j + 1).padStart(2, '0'), options: { fontSize: 10, bold: true, color: C.accent, breakLine: true } }, { text: String(x0.label ?? ''), options: { bold: true, fontSize: fs(17), breakLine: true } }, { text: String(x0.desc || ''), options: { fontSize: fs(12), color: C.muted } }], { x: x + 0.1, y, w: w - 0.2, h, fontFace: F, color: C.fg, align: 'center', valign: 'middle', lang: L });
          if (c) sl.addShape(p.ShapeType.rightArrow, { x: x - gap + 0.12, y: y + h / 2 - 0.11, w: gap - 0.24, h: 0.22, fill: { color: C.mute }, line: { color: C.mute } });
        });
        bullets(s.bullets, { x: X, y: T + rows * h + 0.25 * (rows - 1) + 0.25, w: CW, h: notesH, fontSize: bs(16) }); break;
      }
      case 'metrics': {
        title(); const m = s.metrics || [], n = m.length || 1, w = CW / n, y0 = T + Math.max(0, (H - 2.4) / 2);
        m.forEach((it, j) => {
          const x = X + j * w;
          sl.addShape(p.ShapeType.rect, { x, y: y0, w: w - 0.4, h: j ? 0.02 : 0.07, fill: { color: j ? C.line : C.accent }, line: { color: j ? C.line : C.accent } });
          txt(it.value, { x, y: y0 + 0.25, w: w - 0.4, h: 1.2, fontSize: fs(46), bold: true });
          txt(it.label, { x, y: y0 + 1.5, w: w - 0.4, h: 0.9, fontSize: bs(15), color: C.muted });
        }); break;
      }
      case 'chart': {
        title(); const c = s.chart || {}, labels = (c.labels || []).map(String), capH = c.caption ? 0.4 : 0;
        const data = (c.series || []).slice(0, 4).map(se => ({ name: se.name || '', labels, values: (se.values || []).slice(0, labels.length).map(v => Number(v) || 0) }));
        if (data.length && labels.length) {
          const unit = c.unit ? `"${String(c.unit).replace(/"/g, '')}"` : '', few = labels.length * data.length <= 12;
          sl.addChart(c.type === 'line' ? p.ChartType.line : p.ChartType.bar, data, {
            x: X, y: T, w: CW, h: H - capH, barDir: 'col', barGapWidthPct: data.length > 1 ? 60 : 90,
            chartColors: [C.accent, ...(SERIES[th] || SERIES.clean).slice(1).map(h6)],
            showValue: few, dataLabelColor: C.fg, dataLabelFontSize: 13, dataLabelFormatCode: `#,##0.##${unit}`, dataLabelPosition: c.type === 'line' ? 't' : 'outEnd',
            catAxisLabelColor: C.muted, catAxisLabelFontSize: 13, catAxisLabelFontFace: F, catAxisLineShow: true,
            valAxisHidden: few, valAxisLabelColor: C.muted, valAxisLabelFontSize: 11, valGridLine: few ? { style: 'none' } : { color: C.line, size: 0.5 },
            showLegend: data.length > 1, legendPos: 't', legendColor: C.fg, legendFontSize: 13, legendFontFace: F,
            lineSize: 3, lineDataSymbolSize: 9, plotArea: { fill: { color: C.bg } },
          });
        }
        if (c.caption) txt(c.caption, { x: X, y: T + H - capH + 0.05, w: CW, h: 0.35, fontSize: fs(12), color: C.muted });
        break;
      }
      case 'timeline': {
        title(); const t = s.timeline || [], n = t.length || 1, w = CW / n, y = T + Math.max(0.3, (H - 2.4) / 2);
        sl.addShape(p.ShapeType.rect, { x: X + 0.15, y: y + 0.13, w: CW - w + 0.15, h: 0.04, fill: { color: C.line }, line: { color: C.line } });
        t.forEach((it, j) => {
          const x = X + j * w;
          sl.addShape(p.ShapeType.ellipse, { x, y, w: 0.3, h: 0.3, fill: { color: it.done ? C.accent : C.bg }, line: { color: C.accent, width: 2.5 } });
          txt(it.when, { x, y: y + 0.55, w: w - 0.25, h: 0.45, fontSize: fs(14), bold: true, color: C.accent });
          txt(it.what, { x, y: y + 1.0, w: w - 0.25, h: 1.6, fontSize: bs(16) });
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
        title(); const hd = s.table?.head || [], rws = s.table?.rows || [], hl = s.table?.highlight;
        const num = hd.map((_, ci) => { const cells = rws.map(r => String(r[ci] ?? '').trim()).filter(Boolean); return cells.length > 0 && cells.filter(x => /^[-+~±]?[\d.,]+\s*\S{0,4}$/.test(x)).length / cells.length >= 0.6; });
        const edge = color => [{ type: 'none' }, { type: 'none' }, { type: 'solid', color, pt: color === C.fg ? 1.5 : 0.75 }, { type: 'none' }];
        const rows = [hd.map((h, ci) => ({ text: String(h), options: { bold: true, color: C.fg, align: num[ci] ? 'right' : 'left', border: edge(C.fg) } })),
          ...rws.map((r, ri) => r.map((x, ci) => ({ text: String(x ?? ''), options: { align: num[ci] ? 'right' : 'left', border: edge(C.line), ...(ri === hl ? { bold: true, fill: { color: C.soft } } : {}) } })))];
        if (hd.length || rws.length) sl.addTable(rows, { x: X, y: T, w: CW, fontFace: F, fontSize: bs(15), color: C.fg, rowH: Math.min(0.55, H / Math.max(1, rows.length)), margin: [4, 8, 4, 8], lang: L });
        break;
      }
      default: title(); bullets(s.bullets, { x: X, y: T, w: Math.min(CW, 10.5), h: H, fontSize: bs(22) });
    }
    if (tkH) {
      const y = bottom + 0.18;
      sl.addShape(p.ShapeType.rect, { x: X, y, w: CW, h: tkH, fill: { color: C.soft }, line: { color: C.soft } });
      sl.addShape(p.ShapeType.rect, { x: X, y, w: 0.07, h: tkH, fill: { color: C.accent }, line: { color: C.accent } });
      sl.addText([{ text: '시사점   ', options: { color: C.accent, fontSize: 11, bold: true } }, { text: String(s.takeaway), options: { color: C.fg, fontSize: bs(16), bold: true } }], { x: X + 0.3, y, w: CW - 0.45, h: tkH, fontFace: F, valign: 'middle', margin: 0, lang: L });
    }
    if (hasSrc) txt('출처: ' + s.sources.join(', '), { x: X, y: 6.68, w: CW, h: 0.25, fontSize: 9, color: C.muted });
    if (s.notes) sl.addNotes(String(s.notes));
  }
  return p;
}
export async function exportPptx(deck, theme, assetFor, fits = []) {
  const p = await buildPptx(deck, theme, assetFor, fits);
  await p.writeFile({ fileName: fname(deck, 'pptx') });
}
