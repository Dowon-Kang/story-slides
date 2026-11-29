// export.js: 인터랙티브 HTML(파일 하나), PPTX(편집 가능·네이티브 차트), 대본
/* global PptxGenJS */
import { SERIES } from './deck-runtime.js';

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
  clean: { bg: 'FFFFFF', fg: '15181E', muted: '5F6672', accent: '3B5BFD', soft: 'EEF1FF', line: 'E3E6EC', mute: 'C3C8D2' },
  midnight: { bg: '0F1420', fg: 'EEF1F7', muted: '9AA3B5', accent: '7AA2FF', soft: '1B2335', line: '2A3348', mute: '3A4560' },
  paper: { bg: 'FAF6EE', fg: '2A2420', muted: '71665B', accent: 'B4532A', soft: 'F1E7D6', line: 'E4D8C4', mute: 'D6C8B2' },
};
export async function buildPptx(deck, theme, assetFor, fits = []) {
  const C = THEME_PPT[theme] || THEME_PPT.clean, F = 'Malgun Gothic';
  const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE'; p.title = deck.title || '';
  const W = 13.333, X = 0.83, CW = W - 2 * X, T = 2.15, H = 7.5 - T - 0.7;
  const txt = (sl, t, o) => sl.addText(String(t ?? ''), { fontFace: F, color: C.fg, margin: 0, valign: 'top', ...o });
  const bullets = (sl, arr, o) => arr?.length && sl.addText(arr.map(b => ({ text: String(b), options: { bullet: { code: '25A0' }, paraSpaceAfter: 14 } })), { fontFace: F, color: C.fg, fontSize: 22, valign: 'top', margin: 0, ...o });
  for (const [i, s] of deck.slides.entries()) {
    const f = fits[i]?.fit ?? 1, tf = fits[i]?.tfit ?? 1;
    const fs = n => Math.max(9, Math.round(n * f)), ts = n => Math.max(14, Math.round(n * tf));
    const sl = p.addSlide(); sl.background = { color: s.layout === 'section' ? C.accent : C.bg };
    const kick = () => s.kicker && txt(sl, s.kicker, { x: X, y: 0.55, w: CW, h: 0.4, fontSize: fs(15), bold: true, color: s.layout === 'section' ? 'FFFFFF' : C.accent });
    const h2 = () => { kick(); txt(sl, s.title, { x: X, y: 0.95, w: CW, h: 1.0, fontSize: ts(30), bold: true }); };
    switch (s.layout) {
      case 'title':
        sl.addShape(p.ShapeType.rect, { x: X, y: 0.65, w: 0.95, h: 0.1, fill: { color: C.accent }, line: { color: C.accent } });
        txt(sl, s.title || deck.title, { x: X, y: 2.0, w: CW, h: 2.1, fontSize: ts(44), bold: true, valign: 'bottom' });
        txt(sl, s.subtitle ?? deck.subtitle, { x: X, y: 4.3, w: CW, h: 0.7, fontSize: fs(22), color: C.muted });
        txt(sl, s.team ?? deck.team, { x: X, y: 6.4, w: CW, h: 0.5, fontSize: fs(16), color: C.muted }); break;
      case 'section': case 'end': case 'quote':
        kick();
        txt(sl, s.layout === 'quote' ? `“${s.quote || s.title}”` : (s.title || (s.layout === 'end' ? '감사합니다' : '')), { x: X, y: 2.3, w: CW, h: 2.4, fontSize: ts(s.layout === 'end' ? 48 : 40), bold: true, valign: 'middle', align: s.layout === 'end' ? 'center' : 'left', color: s.layout === 'section' ? 'FFFFFF' : C.fg });
        if (s.bullets?.length && s.layout !== 'section') txt(sl, s.bullets.join(' · '), { x: X, y: 4.8, w: CW, h: 0.8, fontSize: fs(20), color: C.muted, align: s.layout === 'end' ? 'center' : 'left' });
        break;
      case 'two-col':
        h2(); ['left', 'right'].forEach((c, j) => {
          const x = X + j * (CW / 2 + 0.15), w = CW / 2 - 0.15;
          sl.addShape(p.ShapeType.roundRect, { x, y: T, w, h: H, fill: { color: C.soft }, rectRadius: 0.15, line: { color: C.soft } });
          txt(sl, s[c]?.heading, { x: x + 0.3, y: T + 0.25, w: w - 0.6, h: 0.5, fontSize: fs(22), bold: true, color: C.accent });
          bullets(sl, s[c]?.items, { x: x + 0.3, y: T + 0.9, w: w - 0.6, h: H - 1.1, fontSize: fs(18) });
        }); break;
      case 'flow': {
        h2(); const st = s.steps || [], n = st.length || 1, gap = 0.45, w = (CW - gap * (n - 1)) / n, y = T + 0.1, h = s.bullets?.length ? 2.2 : 3;
        st.forEach((x0, j) => {
          const x = X + j * (w + gap);
          sl.addShape(p.ShapeType.roundRect, { x, y, w, h, fill: { color: C.soft }, line: { color: C.line, width: 1.5 }, rectRadius: 0.15 });
          sl.addText([{ text: String(x0.label ?? ''), options: { bold: true, fontSize: fs(18), breakLine: true } }, { text: String(x0.desc || ''), options: { fontSize: fs(13), color: C.muted } }], { x: x + 0.1, y, w: w - 0.2, h, fontFace: F, color: C.fg, align: 'center', valign: 'middle' });
          if (j) txt(sl, '→', { x: x - gap, y, w: gap, h, fontSize: fs(24), bold: true, color: C.accent, align: 'center', valign: 'middle' });
        });
        bullets(sl, s.bullets, { x: X, y: y + h + 0.35, w: CW, h: 7.5 - (y + h + 0.35) - 0.6, fontSize: fs(18) }); break;
      }
      case 'metrics': {
        h2(); const m = s.metrics || [], n = m.length || 1, w = CW / n;
        m.forEach((it, j) => {
          const x = X + j * w;
          sl.addShape(p.ShapeType.rect, { x, y: T + 0.6, w: w - 0.35, h: 0.07, fill: { color: C.accent }, line: { color: C.accent } });
          txt(sl, it.value, { x, y: T + 0.85, w: w - 0.35, h: 1.3, fontSize: fs(48), bold: true });
          txt(sl, it.label, { x, y: T + 2.2, w: w - 0.35, h: 1, fontSize: fs(16), color: C.muted });
        }); break;
      }
      case 'chart': {
        h2(); const c = s.chart || {}, labels = (c.labels || []).map(String);
        const data = (c.series || []).slice(0, 4).map(se => ({ name: se.name || '', labels, values: (se.values || []).slice(0, labels.length).map(v => Number(v) || 0) }));
        if (data.length && labels.length) {
          const unit = c.unit ? `"${String(c.unit).replace(/"/g, '')}"` : '';
          sl.addChart(c.type === 'line' ? p.ChartType.line : p.ChartType.bar, data, {
            x: X, y: T, w: CW, h: c.caption ? H - 0.5 : H, barDir: 'col', barGapWidthPct: 60,
            chartColors: (SERIES[theme] || SERIES.clean).map(h => h.slice(1).toUpperCase()),
            showValue: true, dataLabelColor: C.fg, dataLabelFontSize: 14, dataLabelFormatCode: `#,##0.##${unit}`, dataLabelPosition: c.type === 'line' ? 't' : 'outEnd',
            catAxisLabelColor: C.muted, catAxisLabelFontSize: 14, catAxisLabelFontFace: F, catAxisLineShow: true,
            valAxisHidden: true, valGridLine: { style: 'none' },
            showLegend: data.length > 1, legendPos: 't', legendColor: C.fg, legendFontSize: 14, legendFontFace: F,
            lineSize: 3, lineDataSymbolSize: 9, plotArea: { fill: { color: C.bg } },
          });
        }
        if (c.caption) txt(sl, c.caption, { x: X, y: T + H - 0.4, w: CW, h: 0.4, fontSize: fs(14), color: C.muted });
        break;
      }
      case 'timeline': {
        h2(); const t = s.timeline || [], n = t.length || 1, w = CW / n, y = T + 0.7;
        sl.addShape(p.ShapeType.rect, { x: X + 0.15, y: y + 0.13, w: CW - w + 0.15, h: 0.04, fill: { color: C.line }, line: { color: C.line } });
        t.forEach((it, j) => {
          const x = X + j * w;
          sl.addShape(p.ShapeType.ellipse, { x, y, w: 0.3, h: 0.3, fill: { color: it.done ? C.accent : C.bg }, line: { color: C.accent, width: 2.5 } });
          txt(sl, it.when, { x, y: y + 0.55, w: w - 0.25, h: 0.5, fontSize: fs(15), bold: true, color: C.accent });
          txt(sl, it.what, { x, y: y + 1.05, w: w - 0.25, h: 1.8, fontSize: fs(16) });
        }); break;
      }
      case 'image': {
        h2(); const src = assetFor(s.image), iw = s.bullets?.length ? CW * 0.58 : CW, ih = s.caption ? H - 0.45 : H;
        const im = src ? await imgSize(src) : null;
        if (im) { const r = Math.min(iw / im.w, ih / im.h); sl.addImage({ data: src, x: X + (iw - im.w * r) / 2, y: T + (ih - im.h * r) / 2, w: im.w * r, h: im.h * r }); }
        else { sl.addShape(p.ShapeType.rect, { x: X, y: T, w: iw, h: ih, fill: { color: C.soft }, line: { color: C.muted, dashType: 'dash' } }); txt(sl, '그림 넣기: ' + (s.image || ''), { x: X, y: T, w: iw, h: ih, fontSize: fs(14), color: C.muted, align: 'center', valign: 'middle' }); }
        if (s.caption) txt(sl, s.caption, { x: X, y: T + ih + 0.08, w: iw, h: 0.35, fontSize: fs(13), color: C.muted });
        bullets(sl, s.bullets, { x: X + iw + 0.4, y: T, w: CW - iw - 0.4, h: H, fontSize: fs(18) }); break;
      }
      case 'table': {
        h2(); const hl = s.table?.highlight;
        const rows = [(s.table?.head || []).map(h => ({ text: String(h), options: { bold: true, color: C.accent } })),
          ...(s.table?.rows || []).map((r, ri) => r.map(c => ({ text: String(c ?? ''), options: ri === hl ? { bold: true, fill: { color: C.soft } } : {} })))];
        if (rows.length > 1 || rows[0].length) sl.addTable(rows, { x: X, y: T, w: CW, fontFace: F, fontSize: fs(16), color: C.fg, border: { type: 'solid', color: C.line, pt: 1 }, rowH: 0.5 }); break;
      }
      default: h2(); bullets(sl, s.bullets, { x: X, y: T, w: CW, h: H, fontSize: fs(24) });
    }
    if (!['title', 'section', 'end'].includes(s.layout)) txt(sl, `${i + 1} / ${deck.slides.length}`, { x: W - X - 1.5, y: 7.0, w: 1.5, h: 0.3, fontSize: 11, color: C.muted, align: 'right' });
    if (s.notes) sl.addNotes(String(s.notes));
  }
  return p;
}
// 이미지 원본 크기 (비율 유지 배치용), 캐시
const sizeCache = new Map();
function imgSize(src) {
  if (sizeCache.has(src)) return sizeCache.get(src);
  const pr = new Promise(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => res(null); im.src = src; });
  sizeCache.set(src, pr); return pr;
}
export async function exportPptx(deck, theme, assetFor, fits = []) {
  await Promise.all(deck.slides.filter(s => s.layout === 'image' && assetFor(s.image)).map(s => imgSize(assetFor(s.image))));
  const p = await buildPptx(deck, theme, assetFor, fits);
  await p.writeFile({ fileName: fname(deck, 'pptx') });
}
