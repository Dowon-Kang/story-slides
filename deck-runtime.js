// deck-runtime.js: 슬라이드 렌더 + 모션 + 발표 플레이어.
// 편집기(app.js)가 import해서 쓰고, "인터랙티브 HTML" 내보내기에도 이 파일 내용이 그대로 들어갑니다.
// 외부 의존성 없음. (주의: 이 파일 안에 닫는 script 태그 문자열을 쓰지 말 것)

// 차트 색: 1번은 테마 강조색, 나머지는 검증된 범주형 순서 (dataviz validate_palette 통과)
export const SERIES = {
  clean: ['#3b5bfd', '#f47230', '#00b894', '#f2a600'],
  midnight: ['#4f86f0', '#e76624', '#00a888', '#d28e05'], // 1번은 테마 강조색과 같음
  paper: ['#b4532a', '#257de0', '#00b894', '#f2a600'],
};
export const LAYOUTS = ['title', 'agenda', 'summary', 'section', 'bullets', 'two-col', 'flow', 'metrics', 'chart', 'timeline', 'image', 'table', 'quote', 'end'];

export function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, '')); return Number.isFinite(x) ? x : 0; };
const fmtNum = v => { const a = Math.abs(v); return (a >= 100 ? Math.round(v) : a >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100).toLocaleString('en-US'); };

/* ---------- 차트 (SVG, 값 직접 표시, 막대 높이·선 그리기 모션) ---------- */
function niceTicks(lo, hi, count = 4) {
  const span = hi - lo || Math.abs(hi) || 1, raw = span / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw) || raw;
  const out = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999 && out.length < 12; v += step) out.push(+v.toFixed(10));
  return out;
}
// 글자 폭 추정: 한글·한자 1, 영문·숫자 0.6, 공백 0.35 (em 단위)
const units = s => [...s].reduce((a, ch) => a + (/[ᄀ-ᇿ㄰-㆏가-힯一-鿿]/.test(ch) ? 1 : ch === ' ' ? 0.35 : 0.6), 0);
function wrap2(s, max) {
  if (units(s) <= max) return [s];
  const mid = s.length / 2; let best = -1;
  for (let i = 1; i < s.length - 1; i++) if (s[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best > 0 ? [s.slice(0, best), s.slice(best + 1)] : [s.slice(0, Math.ceil(mid)), s.slice(Math.ceil(mid))];
}
export function chartSVG(c = {}, theme = 'clean', accent = null) {
  const labels = (c.labels || []).map(x => String(x ?? ''));
  const series = (c.series || []).filter(x => x && Array.isArray(x.values)).slice(0, 4);
  if (!labels.length || !series.length) return '<div class="ph">차트 데이터 없음</div>';
  const base = SERIES[theme] || SERIES.clean, colors = accent ? [accent, ...base.slice(1)] : base, unit = esc(c.unit || ''), n = labels.length;
  const vals = series.flatMap(x => x.values.slice(0, n).map(num));
  const hi = Number.isInteger(c.highlight) && c.highlight >= 0 && c.highlight < n ? c.highlight : -1;
  const isLine = c.type === 'line', showAll = !isLine && n * series.length <= 12;
  const lab = v => `${fmtNum(v)}${unit}`;
  const W = 1120, H = 380, R = 24, T = 44, L = showAll ? 24 : 76;
  const pw = W - L - R, band = pw / n;
  // 항목 이름: 길면 두 줄, 글자 크기는 칸 너비에 맞춤
  const maxLen = Math.max(...labels.map(units), 1), oneLine = (band * 0.9) / maxLen >= 16;
  const lines = labels.map(x => (oneLine ? [x] : wrap2(x, maxLen / 2)));
  const perLine = Math.max(...lines.flat().map(units), 1);
  const fs = Math.max(14, Math.min(24, (band * 0.92) / perLine)), nl = Math.max(...lines.map(l => l.length));
  const B = 22 + nl * fs * 1.2, ph = H - T - B;
  const cx = j => (L + band * (j + 0.5)).toFixed(1);
  const catLabels = lines.map((ls, j) => `<text x="${cx(j)}" y="${(H - B + 14 + fs).toFixed(1)}" text-anchor="middle" class="c-cat" style="font-size:${fs.toFixed(1)}px">${ls.map((t, q) => `<tspan x="${cx(j)}" dy="${q ? '1.2em' : 0}">${esc(t)}</tspan>`).join('')}</text>`).join('');
  let lo, top;
  if (isLine) { lo = Math.min(...vals); top = Math.max(...vals); const pad = (top - lo) * 0.12 || Math.abs(top) * 0.1 || 1; lo -= pad; top += pad; }
  else { lo = Math.min(0, ...vals); top = Math.max(0, ...vals); }
  const ticks = showAll ? [] : niceTicks(lo, top);
  if (ticks.length) { lo = Math.min(lo, ticks[0]); top = Math.max(top, ticks.at(-1)); }
  const y = v => T + ph - ((v - lo) / ((top - lo) || 1)) * ph;
  let marks = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="c-grid"/><text x="${L - 12}" y="${(y(t) + 6).toFixed(1)}" text-anchor="end" class="c-tick">${fmtNum(t)}${unit}</text>`).join('');
  let k = 0;
  if (isLine) {
    const x = j => L + band * (j + 0.5);
    series.forEach((se, si) => {
      const pts = se.values.slice(0, n).map((v, j) => [x(j), y(num(v))]);
      let len = 0; pts.forEach((p, j) => { if (j) len += Math.hypot(p[0] - pts[j - 1][0], p[1] - pts[j - 1][1]); });
      const col = colors[si];
      marks += `<path class="line" d="M${pts.map(p => p.map(q => q.toFixed(1)).join(',')).join('L')}" fill="none" stroke="${col}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" style="--len:${Math.ceil(len) + 2}"/>`;
      pts.forEach((p, j) => {
        const v = num(se.values[j]), show = j === pts.length - 1 || j === hi;
        marks += `<g class="dot m" style="--i:${8 + j}"><circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="8" fill="${col}" stroke="var(--s-bg)" stroke-width="3"><title>${esc(labels[j])} · ${esc(se.name || '')} ${lab(v)}</title></circle>`
          + (show ? `<text x="${p[0].toFixed(1)}" y="${(p[1] - 20).toFixed(1)}" text-anchor="middle" class="c-val">${lab(v)}</text>` : '') + '</g>';
      });
    });
    marks = `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="c-axis"/>` + marks;
  } else {
    const y0 = y(0), gap = series.length > 1 ? 4 : 0;
    const bw = Math.max(6, Math.min(series.length > 1 ? 72 : 140, (band * (series.length > 1 ? 0.72 : 0.5)) / series.length - gap));
    labels.forEach((_, j) => series.forEach((se, si) => {
      const v = num(se.values[j]), x = L + band * j + (band - (bw + gap) * series.length + gap) / 2 + si * (bw + gap);
      const top0 = Math.min(y(v), y0), h = Math.max(2, Math.abs(y(v) - y0)), r = Math.min(8, h / 2, bw / 2), neg = v < 0;
      const col = series.length > 1 ? colors[si] : (hi < 0 || hi === j ? colors[0] : 'var(--s-mute-mark)');
      const d = neg
        ? `M${x},${top0}H${x + bw}V${top0 + h - r}Q${x + bw},${top0 + h} ${x + bw - r},${top0 + h}H${x + r}Q${x},${top0 + h} ${x},${top0 + h - r}Z`
        : `M${x},${top0 + h}V${top0 + r}Q${x},${top0} ${x + r},${top0}H${x + bw - r}Q${x + bw},${top0} ${x + bw},${top0 + r}V${top0 + h}Z`;
      marks += `<path class="bar${neg ? ' neg' : ''}" d="${d}" fill="${col}" style="--i:${k++}"><title>${esc(labels[j])}${se.name ? ' · ' + esc(se.name) : ''} ${lab(v)}</title></path>`;
      if (showAll || j === hi) marks += `<text class="c-val m" style="--i:${6 + k}" x="${(x + bw / 2).toFixed(1)}" y="${(neg ? top0 + h + 30 : top0 - 12).toFixed(1)}" text-anchor="middle">${lab(v)}</text>`;
    }));
    marks += `<line x1="${L}" x2="${W - R}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" class="c-axis"/>`;
  }
  const legend = series.length > 1 ? `<div class="c-legend">${series.map((se, si) => `<span><i style="background:${colors[si]}"></i>${esc(se.name || `계열 ${si + 1}`)}</span>`).join('')}</div>` : '';
  return `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(c.caption || '차트')}">${marks}${catLabels}</svg>`;
}

/* ---------- 넘치면 글자 줄이기: 제목은 2줄(표지·인용 3줄)까지, 본문은 슬라이드 안에 ---------- */
export function autofit(el) {
  if (!el || !el.isConnected) return { fit: 1, tfit: 1 };
  el.style.removeProperty('--fit'); el.style.removeProperty('--tfit');
  let fit = 1, tfit = 1;
  const head = el.querySelector('h2, h1, blockquote');
  if (head) {
    const max = head.tagName === 'H2' ? 2 : 3;
    const lines = () => Math.round(head.offsetHeight / (parseFloat(getComputedStyle(head).lineHeight) || 1));
    while (tfit > 0.7 && lines() > max) { tfit = +(tfit - 0.06).toFixed(2); el.style.setProperty('--tfit', tfit); }
  }
  const over = () => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2
    || [...el.querySelectorAll('.metric b, .node b')].some(b => b.scrollWidth > b.clientWidth + 1);
  while (fit > 0.75 && over()) { fit = +(fit - 0.05).toFixed(2); el.style.setProperty('--fit', fit); }
  const overflow = over();
  el.classList.toggle('overflow', overflow);
  return { fit, tfit, overflow };
}
// 화면 밖에서 슬라이드별 맞춤 비율을 잼 (PDF·PPTX용)
export function measureFits(deck, opt = {}) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-30000px;top:0;visibility:hidden;pointer-events:none';
  document.body.append(host);
  const n = deck.slides.length;
  const out = deck.slides.map((s, i) => { host.innerHTML = slideHTML(deck, s, i, n, opt); return autofit(host.firstElementChild); });
  host.remove();
  return out;
}

/* ---------- 색: 브랜드 강조색을 테마 배경에 맞게 보정 ---------- */
export const THEME_BASE = {
  clean: { bg: '#ffffff', fg: '#15181e', accent: '#3b5bfd' },
  midnight: { bg: '#0f1420', fg: '#eef1f7', accent: '#4f86f0' },
  paper: { bg: '#faf6ee', fg: '#2a2420', accent: '#b4532a' },
};
const hex2rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); if (!m) return null; const v = parseInt(m[1], 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
const rgb2hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const [r, g, b] = c.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(hex2rgb(a)), y = lum(hex2rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => v * (1 - t) + B[i] * t)); };
// 강조색은 제목 위 작은 글자(kicker)에도 쓰이므로 배경 대비 3.2:1 이상이 될 때까지 글자색 쪽으로 당김
export function brandColors(theme, accent) {
  const T = THEME_BASE[theme] || THEME_BASE.clean;
  let a = hex2rgb(accent) ? String(accent).trim().toLowerCase() : T.accent;
  for (let k = 0; k < 20 && contrast(a, T.bg) < 3.2; k++) a = mix(a, T.fg, 0.12);
  return { accent: a, soft: mix(a, T.bg, 0.9), line: mix(a, T.bg, 0.72), bg: T.bg, fg: T.fg };
}
export function sectionsOf(deck) {
  const out = [];
  deck.slides.forEach(s => { if (['title', 'agenda', 'summary', 'end'].includes(s.layout)) return; const k = String(s.kicker || '').trim(); if (k && !out.includes(k)) out.push(k); });
  return out;
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const NUMERIC = /^[-+~±]?[\d.,]+\s*(%|%p|배|건|개|명|원|만|억|초|분|ms|s|fps|px|x|점|위|kg|g|m|cm|mm|km|lux|°C)?(\s*\/\s*\S+)?$/i;

/* ---------- 슬라이드 ---------- */
export function slideHTML(deck, s, i, n, opt = {}) {
  const E = !!opt.editable, theme = SERIES[opt.theme] ? opt.theme : SERIES[deck.theme] ? deck.theme : 'clean';
  const brand = deck.brand || {}, col = brandColors(theme, brand.accent);
  let k = 0;
  const at = key => (E ? ` contenteditable="true" data-k="${key}"` : '');
  const ed = (key, v, tag = 'div', cls = '') => `<${tag} class="m ${cls}" style="--i:${k++}"${at(key)}>${esc(v)}</${tag}>`;
  const t = (key, v, tag = 'span', cls = '') => `<${tag} class="${cls}"${at(key)}>${esc(v)}</${tag}>`;
  const list = (key, arr) => (arr?.length ? `<ul>${arr.map((b, j) => ed(`${key}.${j}`, b, 'li', 'frag')).join('')}</ul>` : '');
  const head = (fallback = '') => `${s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : ''}${ed('title', s.title || fallback, 'h2')}`;
  const kick = () => (s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : '');
  let body = '', layout = LAYOUTS.includes(s.layout) ? s.layout : 'bullets';
  switch (layout) {
    case 'title': {
      const logo = /^(data:image\/|blob:)/.test(brand.logo || '') ? `<div class="tl-logo"><img src="${esc(brand.logo)}" alt=""></div>` : '';
      const meta = [s.team ?? deck.team, brand.org, brand.date || ''].filter(Boolean).map(esc).join('<i>·</i>');
      body = `<div class="cover">${kick()}${ed('title', s.title || deck.title, 'h1')}${ed('subtitle', s.subtitle ?? deck.subtitle ?? '', 'div', 'sub')}<div class="meta m" style="--i:${k++}">${meta}</div></div><div class="cover-art" aria-hidden="true">${logo}</div>`; break;
    }
    case 'section':
      body = `<div class="sec-no m" style="--i:${k++}">${String(Math.max(1, sectionsOf(deck).indexOf(String(s.kicker || s.title || '').trim()) + 1)).padStart(2, '0')}</div>${kick()}${ed('title', s.title, 'h1')}`; break;
    case 'agenda': {
      const secs = s.bullets?.length ? s.bullets : sectionsOf(deck);
      body = `${head('목차')}<div class="body"><ol class="agenda">${secs.map((x, j) => `<li class="m" style="--i:${k++}"><span class="ag-n">${String(j + 1).padStart(2, '0')}</span>${s.bullets?.length ? t(`bullets.${j}`, x) : `<span>${esc(x)}</span>`}</li>`).join('')}</ol></div>`; break;
    }
    case 'summary':
      body = `${head('핵심 요약')}<div class="body"><div class="sum">${(s.bullets || []).map((x, j) => `<div class="sum-card m frag" style="--i:${k++}"><span class="sum-n">${j + 1}</span>${t(`bullets.${j}`, x, 'p')}</div>`).join('')}</div></div>`; break;
    case 'quote':
      body = `${kick()}${ed('quote', s.quote || s.title, 'blockquote')}${s.bullets?.length ? ed('bullets.0', s.bullets[0], 'div', 'sub') : ''}`; break;
    case 'end':
      body = `${ed('title', s.title || '감사합니다', 'h1')}${s.bullets?.length ? ed('bullets.0', s.bullets.join(' · '), 'div', 'sub') : ''}<div class="meta m" style="--i:${k++}">${[s.team ?? deck.team, brand.org].filter(Boolean).map(esc).join('<i>·</i>')}</div>`; break;
    case 'two-col':
      body = `${head()}<div class="body"><div class="cols">${['left', 'right'].map((c, ci) => `<div class="col ${ci ? 'col-b' : 'col-a'} m frag" style="--i:${k++}">${t(`${c}.heading`, s[c]?.heading || '', 'h3')}<ul>${(s[c]?.items || []).map((b, j) => t(`${c}.items.${j}`, b, 'li')).join('')}</ul></div>`).join('')}</div></div>`; break;
    case 'flow': {
      const st = s.steps || [], cols = st.length <= 4 ? Math.max(1, st.length) : Math.ceil(st.length / 2);
      body = `${head()}<div class="body"><div class="flow${st.length > 4 ? ' wrap' : ''}" style="grid-template-columns:repeat(${cols},1fr)">${st.map((x, j) => `<div class="fstep m frag" style="--i:${k++}">${j % cols ? '<div class="arrow">→</div>' : ''}<div class="node"><em>${String(j + 1).padStart(2, '0')}</em>${t(`steps.${j}.label`, x.label, 'b')}${t(`steps.${j}.desc`, x.desc || '', 'span')}</div></div>`).join('')}</div>${s.bullets?.length ? `<div class="flow-notes">${list('bullets', s.bullets)}</div>` : ''}</div>`; break;
    }
    case 'metrics':
      body = `${head()}<div class="body"><div class="metrics">${(s.metrics || []).map((x, j) => `<div class="metric m frag" style="--i:${k++}">${t(`metrics.${j}.value`, x.value, 'b', 'count')}${t(`metrics.${j}.label`, x.label, 'span')}</div>`).join('')}</div></div>`; break;
    case 'chart':
      body = `${head()}<div class="body"><div class="chartbox m" style="--i:${k++}">${chartSVG(s.chart, theme, brand.accent ? col.accent : null)}</div>${s.chart?.caption ? ed('chart.caption', s.chart.caption, 'div', 'caption') : ''}</div>`; break;
    case 'timeline':
      body = `${head()}<div class="body"><div class="timeline" style="grid-template-columns:repeat(${Math.max(1, (s.timeline || []).length)},1fr)">${(s.timeline || []).map((x, j) => `<div class="tl m frag ${x.done ? '' : 'todo'}" style="--i:${k++ + 2}">${t(`timeline.${j}.when`, x.when, 'b')}${t(`timeline.${j}.what`, x.what, 'p')}</div>`).join('')}</div></div>`; break;
    case 'image': {
      const raw = opt.asset?.(s.image), src = /^(data:image\/|blob:)/.test(raw || '') ? raw : null; // 내부 그림만 (외부 주소로 새 나가지 않게)
      body = `${head()}<div class="body"><div class="imgbox${s.bullets?.length ? '' : ' solo'}"><div class="imgcell m" style="--i:${k++}">${src ? `<img src="${esc(src)}" alt="${esc(s.caption || s.title || '')}">` : `<div class="ph">그림을 넣어 주세요${s.image ? '<br><small>' + esc(s.image) + '</small>' : ''}</div>`}${s.caption ? t('caption', s.caption, 'div', 'imgcap') : ''}</div>${s.bullets?.length ? `<div>${list('bullets', s.bullets)}</div>` : ''}</div></div>`; break;
    }
    case 'table': {
      const rows = s.table?.rows || [], hd = s.table?.head || [];
      const numCol = hd.map((_, ci) => { const cells = rows.map(r => String(r[ci] ?? '').trim()).filter(Boolean); return cells.length > 0 && cells.filter(c => NUMERIC.test(c)).length / cells.length >= 0.6; });
      body = `${head()}<div class="body"><table class="tbl m" style="--i:${k++}"><thead><tr>${hd.map((h, j) => t(`table.head.${j}`, h, 'th', numCol[j] ? 'num' : '')).join('')}</tr></thead><tbody>${rows.map((r, ri) => `<tr class="${s.table?.highlight === ri ? 'hl' : ''}">${r.map((c, ci) => t(`table.rows.${ri}.${ci}`, c, 'td', numCol[ci] ? 'num' : '')).join('')}</tr>`).join('')}</tbody></table></div>`; break;
    }
    default:
      body = `${head()}<div class="body">${list('bullets', s.bullets)}</div>`;
  }
  // 시사점 띠: 결과·비교·분석 장의 결론 한 문장
  if (s.takeaway && !['title', 'section', 'end', 'quote', 'agenda', 'summary'].includes(layout)) body += `<div class="takeaway m" style="--i:${k++}"><b>시사점</b>${t('takeaway', s.takeaway)}</div>`;
  // 마스터: 섹션 진행 표시, 꼬리말(로고·조직·보안등급·날짜), 출처, 쪽 번호
  let chrome = '';
  if (!['title', 'section', 'end'].includes(layout)) {
    const secs = sectionsOf(deck), cur = String(s.kicker || '').trim();
    if (brand.nav !== false && secs.length >= 3) chrome += `<nav class="mst-nav" aria-hidden="true">${secs.map(x => `<span class="${x === cur ? 'on' : ''}">${esc(x)}</span>`).join('')}</nav>`;
    const logo = /^(data:image\/|blob:)/.test(brand.logo || '') ? `<img class="mst-logo" src="${esc(brand.logo)}" alt="">` : '';
    const left = [brand.org, brand.label ? `<b>${esc(brand.label)}</b>` : '', brand.date].filter(Boolean).map(x => (x.startsWith?.('<b>') ? x : esc(x))).join('<i>·</i>');
    const src = brand.sources !== false && s.sources?.length ? `<div class="mst-src">출처: ${s.sources.map(esc).join(', ')}</div>` : '';
    chrome += `${src}<div class="mst-foot"><span class="mst-left">${logo}${left}</span><span class="foot">${i + 1} / ${n}</span></div>`;
  }
  const vars = brand.accent ? ` style="--s-accent:${col.accent};--s-soft:${col.soft};--s-line-a:${col.line}"` : '';
  const style = deck.style === 'report' ? ' S-report' : '';
  return `<div class="slide t-${theme} L-${layout}${style}${s.takeaway ? ' has-tk' : ''}" data-i="${i}"${vars}>${body}${chrome}</div>`;
}

/* ---------- 모션 ---------- */
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function countUp(el, ms = 1100) {
  const raw = el.dataset.v ?? el.textContent;
  const mt = raw.match(/^([^\d-]*)(-?\d[\d,]*(?:\.\d+)?)([\s\S]*)$/);
  if (!mt || reduced()) return;
  const [, pre, numStr, suf] = mt, target = parseFloat(numStr.replace(/,/g, ''));
  if (!Number.isFinite(target)) return;
  el.dataset.v = raw;
  const dec = (numStr.split('.')[1] || '').length, comma = numStr.includes(','), t0 = performance.now(), delay = 250;
  const f = v => pre + (comma ? v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec)) + suf;
  el.textContent = f(0);
  const step = now => {
    const p = Math.min(1, Math.max(0, (now - t0 - delay) / ms));
    if (p < 1) { el.textContent = f(target * (1 - Math.pow(1 - p, 3))); requestAnimationFrame(step); }
    else { el.textContent = raw; delete el.dataset.v; }
  };
  requestAnimationFrame(step);
}
// 동기 호출: innerHTML 직후 같은 작업 안에서 부르면 첫 프레임 깜빡임이 없음
export function play(el, holdFrags = false) {
  el.classList.remove('play'); void el.offsetWidth; el.classList.add('play');
  const frags = holdFrags ? [...el.querySelectorAll('.frag')] : [];
  frags.forEach(f => f.classList.add('hold'));
  el.querySelectorAll('.count').forEach(c => { if (!c.closest('.hold')) countUp(c); });
  return frags;
}
export function reveal(f) {
  f.style.setProperty('--i', 0); f.classList.remove('hold');
  f.querySelectorAll('.count').forEach(c => countUp(c));
  if (f.classList.contains('count')) countUp(f);
}

/* ---------- 발표 플레이어 ---------- */
export function mountPlayer(root, deck, opt = {}) {
  const theme = SERIES[opt.theme] ? opt.theme : SERIES[deck.theme] ? deck.theme : 'clean', n = deck.slides.length;
  const asset = p => (p && deck.assets?.[p]) || opt.asset?.(p) || null;
  const planned = deck.slides.reduce((a, s) => (a.push(a.at(-1) + (num(s.seconds) || 0)), a), [0]);
  let i = Math.min(n - 1, Math.max(0, opt.start ?? ((parseInt((location.hash || '').slice(1), 10) || 1) - 1)));
  let frags = [], fi = 0, buildOn = opt.build ?? true, t0 = Date.now(), pw = null;
  const spent = new Array(n).fill(0); let enteredAt = Date.now(), shown = i;
  const account = () => { const now = Date.now(); spent[shown] += (now - enteredAt) / 1000; enteredAt = now; };
  const box = document.createElement('div');
  box.className = 'player';
  box.innerHTML = `<div class="pl-stage"></div><div class="pl-bar"><i></i></div>
  <div class="pl-hud" hidden></div><div class="pl-notes" hidden></div><div class="pl-grid" hidden></div><div class="pl-report" hidden></div>
  <div class="pl-help">→ / 클릭 다음 · ← 이전 · O 전체 보기 · P 발표자 화면 · N 노트 · T 타이머 · B 단계별 등장 · R 리허설 결과 · F 전체화면${opt.onClose ? ' · Esc 닫기' : ''}</div>`;
  root.append(box);
  const $ = s => box.querySelector(s), stage = $('.pl-stage');
  const nameOf = s => s.title || (s.layout === 'title' ? deck.title : '') || s.quote || s.layout;
  const fit = el => { const sc = Math.min(stage.clientWidth / 1280, stage.clientHeight / 720); el.style.transform = `translate(-50%,-50%) scale(${sc})`; };
  const mmss = sec => `${Math.floor(Math.abs(sec) / 60)}:${String(Math.floor(Math.abs(sec) % 60)).padStart(2, '0')}`;

  function draw(dir = 1) {
    account(); shown = i;
    stage.innerHTML = slideHTML(deck, deck.slides[i], i, n, { theme, asset });
    const el = stage.firstElementChild; fit(el); autofit(el);
    frags = play(el, buildOn && !!deck.slides[i].build && dir >= 0); fi = 0;
    $('.pl-bar i').style.width = `${((i + 1) / n) * 100}%`;
    if (opt.hash !== false) try { history.replaceState(null, '', '#' + (i + 1)); } catch {}
    $('.pl-notes').textContent = deck.slides[i].notes || '(대본 없음)';
    hud(); presenter();
  }
  const next = () => { if (fi < frags.length) { reveal(frags[fi++]); presenter(); } else if (i < n - 1) { i++; draw(1); } };
  const prev = () => { if (i > 0) { i--; draw(-1); } };
  const go = j => { i = Math.min(n - 1, Math.max(0, j)); draw(1); };
  function hud() {
    const el = $('.pl-hud'); if (el.hidden) return;
    const sec = (Date.now() - t0) / 1000, diff = sec - planned[i];
    el.innerHTML = `<b>${mmss(sec)}</b> / ${mmss(planned[n])} · 이 장 계획 ${mmss(planned[i])}~ <span class="${diff > 15 ? 'late' : ''}">${diff >= 0 ? '+' : '-'}${mmss(diff)}</span>`;
  }
  function presenter() {
    if (!pw || pw.closed) return;
    const d = pw.document, sec = (Date.now() - t0) / 1000, diff = sec - planned[i], s = deck.slides[i];
    d.getElementById('clock').textContent = mmss(sec);
    d.getElementById('pace').textContent = `이 장 계획 시작 ${mmss(planned[i])} · ${diff >= 0 ? '+' : '-'}${mmss(diff)} ${diff > 15 ? '(늦음)' : diff < -15 ? '(여유)' : ''}`;
    d.getElementById('pace').className = diff > 15 ? 'late' : '';
    d.getElementById('cur').textContent = `${i + 1} / ${n} · ${nameOf(s)}${frags.length ? ` · 등장 ${fi}/${frags.length}` : ''} · ${s.seconds || '?'}초`;
    d.getElementById('notes').textContent = s.notes || '(대본 없음)';
    d.getElementById('nxt').textContent = i < n - 1 ? `다음: ${nameOf(deck.slides[i + 1])}` : '마지막 장';
  }
  function openPresenter() {
    pw = window.open('', 'ss-presenter', 'width=980,height=640');
    if (!pw) { alertBox('팝업이 막혀 있어요. 주소창의 팝업 허용 후 다시 P를 누르세요.'); return; }
    pw.document.open();
    pw.document.write(`<!doctype html><meta charset="utf-8"><title>발표자 화면</title><style>
      body{margin:0;font-family:"Pretendard Variable",Pretendard,system-ui,sans-serif;background:#111;color:#eee;display:grid;grid-template-rows:auto auto 1fr auto;height:100vh}
      header{display:flex;gap:20px;align-items:baseline;padding:16px 24px;border-bottom:1px solid #333}
      #clock{font-size:44px;font-weight:800;font-variant-numeric:tabular-nums}#pace{color:#aaa}#pace.late{color:#ff8a65}
      #cur{padding:12px 24px;color:#9fb4ff;font-weight:700}
      #notes{margin:0;padding:8px 24px 20px;font-size:26px;line-height:1.6;white-space:pre-wrap;overflow:auto}
      #nxt{padding:12px 24px;border-top:1px solid #333;color:#aaa}</style>
      <header><span id="clock">0:00</span><span id="pace"></span></header><div id="cur"></div><pre id="notes"></pre><div id="nxt"></div>`);
    pw.document.close();
    pw.document.addEventListener('keydown', onKey);
    presenter();
  }
  function alertBox(msg) { const h = $('.pl-help'); h.textContent = msg; h.classList.remove('fade'); void h.offsetWidth; h.classList.add('fade'); }
  function grid(show) {
    const g = $('.pl-grid'); g.hidden = !show; if (!show) return;
    g.innerHTML = deck.slides.map((s, j) => `<button class="pl-thumb${j === i ? ' on' : ''}" data-j="${j}"><div class="pl-thumb-in">${slideHTML(deck, s, j, n, { theme, asset })}</div><span>${j + 1}. ${esc(nameOf(s))}</span></button>`).join('');
    g.querySelectorAll('.pl-thumb-in').forEach(c => { autofit(c.firstElementChild); c.firstElementChild.style.transform = `scale(${c.clientWidth / 1280})`; });
  }
  function onKey(e) {
    if (e.target?.closest?.('input,textarea,[contenteditable="true"]')) return;
    const k = e.key;
    if ((!$('.pl-grid').hidden || !$('.pl-report').hidden) && !['o', 'O', 'r', 'R', 'Escape'].includes(k)) return;
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) next();
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) prev();
    else if (k === 'Home') go(0); else if (k === 'End') go(n - 1);
    else if (k === 'o' || k === 'O' || k === 'g') grid($('.pl-grid').hidden);
    else if (k === 'p' || k === 'P') openPresenter();
    else if (k === 'n' || k === 'N') $('.pl-notes').hidden = !$('.pl-notes').hidden;
    else if (k === 't' || k === 'T') { $('.pl-hud').hidden = !$('.pl-hud').hidden; hud(); }
    else if (k === 'r' || k === 'R') report($('.pl-report').hidden);
    else if (k === 'b' || k === 'B') { buildOn = !buildOn; alertBox(buildOn ? '단계별 등장 켬' : '단계별 등장 끔'); draw(1); }
    else if (k === 'f' || k === 'F') { document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.().catch(() => {}); }
    else if (k === 'Escape') { if (!$('.pl-report').hidden) report(false); else if (!$('.pl-grid').hidden) grid(false); else if (opt.onClose) destroy(); else return; }
    else if (/^\d$/.test(k)) go(+k - 1);
    else return;
    e.preventDefault();
  }
  stage.addEventListener('click', e => { if (!e.target.closest('a')) next(); });
  $('.pl-grid').addEventListener('click', e => { const b = e.target.closest('.pl-thumb'); if (b) { grid(false); go(+b.dataset.j); } });
  let tx = null;
  stage.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', e => { if (tx == null) return; const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 40) (dx < 0 ? next : prev)(); tx = null; });
  const onResize = () => { const el = stage.firstElementChild; if (el) fit(el); };
  addEventListener('keydown', onKey); addEventListener('resize', onResize);
  const timer = setInterval(() => { hud(); presenter(); }, 1000);
  // 리허설 결과: 장별 계획 vs 실제
  function timings() { account(); return spent.map(x => Math.round(x)); }
  function report(show) {
    const r = $('.pl-report'); r.hidden = !show; if (!show) return;
    const sp = timings(), tot = sp.reduce((a, b) => a + b, 0);
    r.innerHTML = `<h3>리허설 결과 <small>총 ${mmss(tot)} / 계획 ${mmss(planned[n])} · R 또는 Esc로 닫기</small></h3><table><tr><th>장</th><th>제목</th><th>계획</th><th>실제</th><th>차이</th></tr>${deck.slides.map((s, j) => { const pl = num(s.seconds) || 0, d = sp[j] - pl; return `<tr class="${d > Math.max(8, pl * 0.2) ? 'late' : ''}"><td>${j + 1}</td><td>${esc(nameOf(s))}</td><td>${pl}초</td><td>${sp[j]}초</td><td>${d > 0 ? '+' : ''}${d}초</td></tr>`; }).join('')}</table>`;
  }
  function destroy() {
    const sp = timings();
    removeEventListener('keydown', onKey); removeEventListener('resize', onResize); clearInterval(timer);
    if (pw && !pw.closed) pw.close();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    box.remove(); opt.onClose?.({ spent: sp });
  }
  if (opt.rehearse) $('.pl-hud').hidden = false;
  setTimeout(() => $('.pl-help').classList.add('fade'), 50);
  draw(1);
  document.fonts?.ready.then(() => { const el = stage.firstElementChild; if (el) autofit(el); });
  return { destroy, go, next, prev, timings };
}
