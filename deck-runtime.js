// deck-runtime.js: 슬라이드 렌더 + 모션 + 발표 플레이어.
// 편집기(app.js)가 import해서 쓰고, "인터랙티브 HTML" 내보내기에도 이 파일 내용이 그대로 들어갑니다.
// 외부 의존성 없음. (주의: 이 파일 안에 닫는 script 태그 문자열을 쓰지 말 것)

// 차트 색: 1번은 테마 강조색, 나머지는 검증된 범주형 순서 (dataviz validate_palette 통과)
export const SERIES = {
  clean: ['#3b5bfd', '#f47230', '#00b894', '#f2a600'],
  midnight: ['#4f86f0', '#e76624', '#00a888', '#d28e05'], // 1번은 테마 강조색과 같음
  paper: ['#b4532a', '#257de0', '#00b894', '#f2a600'],
};
export const LAYOUTS = ['title', 'agenda', 'summary', 'section', 'bullets', 'two-col', 'cards', 'flow', 'metrics', 'stat', 'chart', 'matrix', 'timeline', 'gantt', 'image', 'table', 'team', 'quote', 'refs', 'end'];

export function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
export const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, '')); return Number.isFinite(x) ? x : 0; };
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
  if (!labels.length || !series.length) return '<div class="ph">차트 데이터 없음<br><small>아래 차트 데이터 칸에 넣어 주세요</small></div>';
  const base = SERIES[theme] || SERIES.clean, c0 = accent || base[0], bg = (THEME_BASE[theme] || THEME_BASE.clean).bg;
  // 두 계열은 같은 색의 진하기 차이(강조 vs 비교 기준), 셋 이상은 검증된 범주형 순서
  const colors = series.length === 2 ? [c0, mix(c0, bg, 0.55)] : [c0, ...base.slice(1)];
  const unit = esc(c.unit || ''), n = labels.length;
  const vals = series.flatMap(x => x.values.slice(0, n).map(num));
  const hi = Number.isInteger(c.highlight) && c.highlight >= 0 && c.highlight < n ? c.highlight : -1;
  const isLine = c.type === 'line', horiz = !isLine && (c.type === 'hbar' || (n >= 7 && series.length <= 2));
  const lab = v => `${fmtNum(v)}${unit}`;
  const W = 1120, H = 380, R = 24, T = 44;
  const legend = series.length > 1 ? `<div class="c-legend">${series.map((se, si) => `<span><i style="background:${colors[si]}"></i>${esc(se.name || `계열 ${si + 1}`)}</span>`).join('')}</div>` : '';
  const svg = inner => `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(c.caption || '차트')}">${inner}</svg>`;
  const barColor = (j, si) => (series.length > 1 ? colors[si] : (hi < 0 || hi === j ? colors[0] : 'var(--s-mute-mark)'));
  let k = 0;

  if (horiz) { // 항목이 많으면 가로 막대: 항목 이름을 왼쪽에 충분히
    const maxU = Math.max(...labels.map(units), 1), T2 = 8, B2 = 8, rowH = (H - T2 - B2) / n;
    const fsH = Math.max(16, Math.min(22, rowH * 0.5)), LW = Math.min(340, Math.max(140, maxU * fsH + 8)), L2 = LW + 18, pw2 = W - L2 - 110;
    const max = Math.max(...vals, 0) || 1, gap = 4, bh = Math.min(30, (rowH * (series.length > 1 ? 0.78 : 0.62)) / series.length);
    const fitLab = s0 => { let s1 = s0; while (units(s1) * fsH > LW && s1.length > 2) s1 = s1.slice(0, -1); return s1 === s0 ? s0 : s1.slice(0, -1) + '…'; };
    let m = '';
    labels.forEach((name, j) => {
      const cy = T2 + rowH * (j + 0.5);
      m += `<text x="${LW}" y="${(cy + fsH * 0.35).toFixed(1)}" text-anchor="end" class="c-cat${hi === j ? ' hi' : ''}" style="font-size:${fsH.toFixed(1)}px"><title>${esc(name)}</title>${esc(fitLab(name))}</text>`;
      series.forEach((se, si) => {
        const v = Math.max(0, num(se.values[j])), w = Math.max(2, (v / max) * pw2), y = cy - (bh * series.length + gap * (series.length - 1)) / 2 + si * (bh + gap), r = Math.min(6, bh / 2, w / 2);
        m += `<path class="hbar" d="M${L2},${y.toFixed(1)}H${(L2 + w - r).toFixed(1)}Q${(L2 + w).toFixed(1)},${y.toFixed(1)} ${(L2 + w).toFixed(1)},${(y + r).toFixed(1)}V${(y + bh - r).toFixed(1)}Q${(L2 + w).toFixed(1)},${(y + bh).toFixed(1)} ${(L2 + w - r).toFixed(1)},${(y + bh).toFixed(1)}H${L2}Z" fill="${barColor(j, si)}" style="--i:${k++}"><title>${esc(name)}${se.name ? ' · ' + esc(se.name) : ''} ${lab(v)}</title></path>`;
        m += `<text class="c-val m" style="--i:${6 + k};font-size:${Math.min(22, fsH)}px" x="${(L2 + w + 10).toFixed(1)}" y="${(y + bh / 2 + 7).toFixed(1)}">${lab(v)}</text>`;
        if (j === hi && si === 0 && c.note) m += `<text class="c-note m" style="--i:${8 + k}" x="${(L2 + w + 10).toFixed(1)}" y="${(y - 6).toFixed(1)}">${esc(c.note)}</text>`;
      });
    });
    return svg(`<line x1="${L2}" x2="${L2}" y1="${T2}" y2="${H - B2}" class="c-axis"/>${m}`);
  }

  const showAll = !isLine && n * series.length <= 12, L = showAll ? 24 : 76;
  const pw = W - L - R, band = pw / n;
  const maxLen = Math.max(...labels.map(units), 1), oneLine = (band * 0.9) / maxLen >= 18;
  const lines = labels.map(x => (oneLine ? [x] : wrap2(x, maxLen / 2)));
  const perLine = Math.max(...lines.flat().map(units), 1);
  const fs = Math.max(16, Math.min(24, (band * 0.92) / perLine)), nl = Math.max(...lines.map(l => l.length));
  const B = 22 + nl * fs * 1.2, ph = H - T - B;
  const cx = j => (L + band * (j + 0.5)).toFixed(1);
  const catLabels = lines.map((ls, j) => `<text x="${cx(j)}" y="${(H - B + 14 + fs).toFixed(1)}" text-anchor="middle" class="c-cat${hi === j ? ' hi' : ''}" style="font-size:${fs.toFixed(1)}px">${ls.map((tx, q) => `<tspan x="${cx(j)}" dy="${q ? '1.2em' : 0}">${esc(tx)}</tspan>`).join('')}</text>`).join('');
  let lo, top;
  if (isLine) { lo = Math.min(...vals); top = Math.max(...vals); const pad = (top - lo) * 0.12 || Math.abs(top) * 0.1 || 1; lo -= pad; top += pad; }
  else { lo = Math.min(0, ...vals); top = Math.max(0, ...vals); }
  const ticks = showAll ? [] : niceTicks(lo, top);
  if (ticks.length) { lo = Math.min(lo, ticks[0]); top = Math.max(top, ticks.at(-1)); }
  const y = v => T + ph - ((v - lo) / ((top - lo) || 1)) * ph;
  let marks = ticks.map(tk => `<line x1="${L}" x2="${W - R}" y1="${y(tk).toFixed(1)}" y2="${y(tk).toFixed(1)}" class="c-grid"/><text x="${L - 12}" y="${(y(tk) + 6).toFixed(1)}" text-anchor="end" class="c-tick">${fmtNum(tk)}${unit}</text>`).join('');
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
          + (show ? `<text x="${p[0].toFixed(1)}" y="${(p[1] - 20).toFixed(1)}" text-anchor="middle" class="c-val">${lab(v)}</text>` : '')
          + (j === hi && si === 0 && c.note ? `<text x="${(p[0] + 16).toFixed(1)}" y="${(p[1] + 30).toFixed(1)}" class="c-note">${esc(c.note)}</text>` : '') + '</g>';
      });
    });
    marks = `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="c-axis"/>` + marks;
  } else {
    const y0 = y(0), gap = series.length > 1 ? 4 : 0;
    const bw = Math.max(6, Math.min(series.length > 1 ? 72 : 140, (band * (series.length > 1 ? 0.72 : 0.5)) / series.length - gap));
    labels.forEach((_, j) => series.forEach((se, si) => {
      const v = num(se.values[j]), x = L + band * j + (band - (bw + gap) * series.length + gap) / 2 + si * (bw + gap);
      const top0 = Math.min(y(v), y0), h = Math.max(2, Math.abs(y(v) - y0)), r = Math.min(8, h / 2, bw / 2), neg = v < 0;
      const d = neg
        ? `M${x},${top0}H${x + bw}V${top0 + h - r}Q${x + bw},${top0 + h} ${x + bw - r},${top0 + h}H${x + r}Q${x},${top0 + h} ${x},${top0 + h - r}Z`
        : `M${x},${top0 + h}V${top0 + r}Q${x},${top0} ${x + r},${top0}H${x + bw - r}Q${x + bw},${top0} ${x + bw},${top0 + r}V${top0 + h}Z`;
      marks += `<path class="bar${neg ? ' neg' : ''}" d="${d}" fill="${barColor(j, si)}" style="--i:${k++}"><title>${esc(labels[j])}${se.name ? ' · ' + esc(se.name) : ''} ${lab(v)}</title></path>`;
      if (showAll || j === hi) marks += `<text class="c-val m" style="--i:${6 + k}" x="${(x + bw / 2).toFixed(1)}" y="${(neg ? top0 + h + 30 : top0 - 12).toFixed(1)}" text-anchor="middle">${lab(v)}</text>`;
      if (j === hi && si === 0 && c.note && !neg) marks += `<g class="m" style="--i:${8 + k}"><line x1="${(x + bw + 8).toFixed(1)}" x2="${(x + bw + 26).toFixed(1)}" y1="${(top0 + 14).toFixed(1)}" y2="${(top0 + 14).toFixed(1)}" class="c-note-line"/><text class="c-note" x="${(x + bw + 32).toFixed(1)}" y="${(top0 + 20).toFixed(1)}">${esc(c.note)}</text></g>`;
    }));
    marks += `<line x1="${L}" x2="${W - R}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" class="c-axis"/>`;
  }
  return svg(marks + catLabels);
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
    || [...el.querySelectorAll('.metric .val, .stat .val, .node b, .card-i b')].some(b => b.scrollWidth > b.clientWidth + 1);
  while (fit > 0.75 && over()) { fit = +(fit - 0.05).toFixed(2); el.style.setProperty('--fit', fit); }
  const overflow = over();
  el.classList.toggle('overflow', overflow);
  return { fit, tfit, overflow };
}
// 화면 밖에서 슬라이드별 맞춤 비율을 잼 (PDF·PPTX·넘침 표시용).
// cache(Map)를 주면 글자·레이아웃이 같은 장은 다시 재지 않음. only(배열)를 주면 그 장만 잼
export const fitKey = (deck, s, opt = {}) => { const { notes, seconds, sources, build, ...vis } = s || {}; return JSON.stringify([opt.theme || deck.theme, deck.style, vis]); };
export function measureFits(deck, opt = {}, cache = null, only = null) {
  let host = null;
  const n = deck.slides.length, out = new Array(n);
  deck.slides.forEach((s, i) => {
    if (only && !only.includes(i)) return;
    const key = cache && fitKey(deck, s, opt);
    if (cache?.has(key)) { out[i] = cache.get(key); return; }
    if (!host) { host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-30000px;top:0;visibility:hidden;pointer-events:none'; document.body.append(host); }
    host.innerHTML = slideHTML(deck, s, i, n, opt);
    out[i] = autofit(host.firstElementChild);
    cache?.set(key, out[i]);
  });
  host?.remove();
  return out;
}

/* ---------- 아이콘: 24px 격자 선 아이콘 (외부 파일 없음). AI는 이 키에서만 고름 ---------- */
export const ICONS = {
  camera: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  cloud: '<path d="M7 19h10a4.5 4.5 0 0 0 .6-9A6 6 0 0 0 6.2 9.6 4.7 4.7 0 0 0 7 19z"/>',
  monitor: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  smartphone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4-6"/><circle cx="12" cy="18" r="1.3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  'trending-up': '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M8.5 9.5l1.6 5 1.9-4 1.9 4 1.6-5M8 12h8"/>',
  alert: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.3" r=".6" fill="currentColor"/>',
  shield: '<path d="M12 3l8 3v6c0 4.8-3.4 8-8 9-4.6-1-8-4.2-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  lightbulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.9 10.6c.7.6.9 1.3.9 2.4h6c0-1.1.2-1.8.9-2.4A6 6 0 0 0 12 3z"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14H17a4 4 0 0 1 4 4v1"/>',
  book: '<path d="M3 5h6a3 3 0 0 1 3 3v12a2.5 2.5 0 0 0-2.5-2.5H3z"/><path d="M21 5h-6a3 3 0 0 0-3 3v12a2.5 2.5 0 0 1 2.5-2.5H21z"/>',
  chart: '<path d="M3 20h18M6 20v-7M11 20V5M16 20v-9"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  rocket: '<path d="M12 15l-3-3c1.2-4.5 4.5-8 10-9-1 5.5-4.5 8.8-9 10z"/><path d="M9 12l-4 .5L3 16l4 .8M12 15l-.5 4L15 21l.8-4"/><circle cx="15" cy="9" r="1.4"/>',
  doc: '<path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5M9 13h6M9 17h6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18"/>',
  flask: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.8 1.8 0 0 0 6 21h12a1.8 1.8 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  signal: '<path d="M2 9a15 15 0 0 1 20 0M5.2 12.5a10.5 10.5 0 0 1 13.6 0M8.5 16a5.5 5.5 0 0 1 7 0"/><circle cx="12" cy="19.5" r=".8" fill="currentColor"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/>',
  heart: '<path d="M12 20s-7.5-4.6-9.2-9.3C1.6 7.4 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.6 3.4 4.4 6.7C19.5 15.4 12 20 12 20z"/>',
};
const ICON_ALIAS = { trend: 'trending-up', phone: 'smartphone', gear: 'settings', idea: 'lightbulb', check: 'check-circle', money: 'coin', team: 'users', speed: 'gauge', time: 'clock', warning: 'alert', data: 'database', app: 'smartphone', screen: 'monitor', goal: 'target', milestone: 'flag' };
export const ICON_KEYS = Object.keys(ICONS);
export const iconName = n => (ICONS[n] ? n : ICON_ALIAS[n] && ICONS[ICON_ALIAS[n]] ? ICON_ALIAS[n] : null);
export const hasIcon = n => !!iconName(n);
export const iconSVG = (n, size = 28, color = 'currentColor') => { const k = iconName(n); return k ? `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k].replaceAll('currentColor', color)}</svg>` : ''; };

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
export const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => v * (1 - t) + B[i] * t)); };
// 강조색은 제목 위 작은 글자(kicker)에도 쓰이므로 배경 대비 3.2:1 이상이 될 때까지 글자색 쪽으로 당김
export function brandColors(theme, accent) {
  const T = THEME_BASE[theme] || THEME_BASE.clean;
  let a = hex2rgb(accent) ? String(accent).trim().toLowerCase() : T.accent;
  for (let k = 0; k < 20 && contrast(a, T.bg) < 3.2; k++) a = mix(a, T.fg, 0.12);
  return { accent: a, soft: mix(a, T.bg, 0.9), line: mix(a, T.bg, 0.72), tint: mix(a, T.bg, 0.55), bg: T.bg, fg: T.fg };
}
export function sectionsOf(deck) {
  const out = [];
  deck.slides.forEach(s => { if (['title', 'agenda', 'summary', 'end', 'refs'].includes(s.layout)) return; const k = String(s.kicker || '').trim(); if (k && !out.includes(k)) out.push(k); });
  return out;
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const NUMERIC = /^[-+~±]?[\d.,]+\s*(%|%p|배|건|개|명|원|만|억|초|분|ms|s|fps|px|x|점|위|kg|g|m|cm|mm|km|lux|°C)?(\s*\/\s*\S+)?$/i;
const CODE_FILE = /\.(py|js|mjs|ts|tsx|jsx|java|kt|c|cc|cpp|h|hpp|cs|go|rs|rb|php|swift|sh|ipynb|html?|css|json|ya?ml|toml)$/i;
// "96.1%" → 숫자 "96.1"과 단위 "%"로 (단위는 작게)
export function splitValue(v) { const m = String(v ?? '').match(/^([^\d-]*)(-?[\d.,]+)(.*)$/); return m ? { pre: m[1], num: m[2], unit: m[3] } : { pre: '', num: String(v ?? ''), unit: '' }; }

/* ---------- 슬라이드 ---------- */
export function slideHTML(deck, s, i, n, opt = {}) {
  const E = !!opt.editable, theme = SERIES[opt.theme] ? opt.theme : SERIES[deck.theme] ? deck.theme : 'clean';
  const brand = deck.brand || {}, col = brandColors(theme, brand.accent);
  let k = 0;
  const at = key => (E ? ` contenteditable="true" data-k="${key}"` : '');
  const ed = (key, v, tag = 'div', cls = '') => `<${tag} class="m ${cls}" style="--i:${k++}"${at(key)}>${esc(v)}</${tag}>`;
  const t = (key, v, tag = 'span', cls = '') => `<${tag} class="${cls}"${at(key)}>${esc(v)}</${tag}>`;
  const list = (key, arr) => (arr?.length ? `<ul class="${arr.length <= 3 ? 'few' : ''}">${arr.map((b, j) => ed(`${key}.${j}`, b, 'li', 'frag')).join('')}</ul>` : '');
  const head = (fallback = '') => `${s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : ''}${ed('title', s.title || fallback, 'h2')}`;
  const kick = () => (s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : '');
  const ico = (name, size) => iconSVG(name, size);
  const img = p => { const raw = opt.asset?.(p); return /^(data:image\/|blob:)/.test(raw || '') ? raw : null; }; // 내부 그림만 (외부 주소로 새 나가지 않게)
  const val = (key, v) => { const x = splitValue(v); return `<b class="val"${at(key)}>${esc(x.pre)}<span class="count">${esc(x.num)}</span><span class="unit">${esc(x.unit)}</span></b>`; };
  let body = '', layout = LAYOUTS.includes(s.layout) ? s.layout : 'bullets', extra = '';
  switch (layout) {
    case 'title': {
      const cover = img(s.image);
      const logo = /^(data:image\/|blob:)/.test(brand.logo || '') ? `<div class="tl-logo"><img src="${esc(brand.logo)}" alt=""></div>` : '';
      const meta = [s.team ?? deck.team, brand.org, brand.date || ''].filter(Boolean).map(esc).join('<i>·</i>');
      if (!cover) extra = ' noart';
      body = `<div class="cover">${logo}${kick()}${ed('title', s.title || deck.title, 'h1')}${ed('subtitle', s.subtitle ?? deck.subtitle ?? '', 'div', 'sub')}<div class="meta m" style="--i:${k++}">${meta}</div></div>${cover ? `<div class="cover-art"><img src="${esc(cover)}" alt=""></div>` : ''}`; break;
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
      body = `${ed('title', s.title || '감사합니다', 'h1')}${s.bullets?.length ? `<ul class="end-pts">${s.bullets.slice(0, 3).map((b, j) => ed(`bullets.${j}`, b, 'li')).join('')}</ul>` : ''}<div class="meta m" style="--i:${k++}">${[s.team ?? deck.team, brand.org].filter(Boolean).map(esc).join('<i>·</i>')}</div>`; break;
    case 'two-col':
      body = `${head()}<div class="body"><div class="cols">${['left', 'right'].map((c, ci) => `<div class="col ${ci ? 'col-b' : 'col-a'} m frag" style="--i:${k++}"><h3>${s[c]?.icon ? ico(s[c].icon, 28) : ''}${t(`${c}.heading`, s[c]?.heading || '')}</h3><ul>${(s[c]?.items || []).map((b, j) => t(`${c}.items.${j}`, b, 'li')).join('')}</ul></div>`).join('')}</div></div>`; break;
    case 'flow': {
      const st = s.steps || [], cols = st.length <= 4 ? Math.max(1, st.length) : Math.ceil(st.length / 2);
      body = `${head()}<div class="body"><div class="flow${st.length > 4 ? ' wrap' : ''}" style="grid-template-columns:repeat(${cols},1fr)">${st.map((x, j) => `<div class="fstep m frag" style="--i:${k++}">${j % cols ? '<div class="arrow">→</div>' : ''}<div class="node">${hasIcon(x.icon) ? `<span class="n-ico">${ico(x.icon, 36)}</span>` : `<em>${String(j + 1).padStart(2, '0')}</em>`}${t(`steps.${j}.label`, x.label, 'b')}${t(`steps.${j}.desc`, x.desc || '', 'span')}</div></div>`).join('')}</div>${s.bullets?.length ? `<div class="flow-notes">${list('bullets', s.bullets)}</div>` : ''}</div>`; break;
    }
    case 'metrics': {
      const ms = s.metrics || [];
      body = `${head()}<div class="body"><div class="metrics${ms.length >= 4 ? ' four' : ''}">${ms.map((x, j) => `<div class="metric m frag" style="--i:${k++}">${hasIcon(x.icon) ? `<span class="m-ico">${ico(x.icon, 24)}</span>` : ''}${val(`metrics.${j}.value`, x.value)}${x.delta ? t(`metrics.${j}.delta`, x.delta, 'span', `delta ${/^[-−▼]/.test(String(x.delta)) ? 'down' : 'up'}`) : ''}${t(`metrics.${j}.label`, x.label, 'span', 'm-label')}</div>`).join('')}</div></div>`; break;
    }
    case 'stat': {
      const st = s.stat || { value: s.metrics?.[0]?.value || '', label: s.metrics?.[0]?.label || s.bullets?.[0] || '' };
      body = `${head()}<div class="body"><div class="stat m" style="--i:${k++}">${val('stat.value', st.value)}<div class="stat-side">${t('stat.label', st.label || '', 'p')}${st.note ? t('stat.note', st.note, 'small') : ''}</div></div></div>`; break;
    }
    case 'cards': {
      const cs = s.cards || (s.bullets || []).map(b => ({ title: b, desc: '' }));
      body = `${head()}<div class="body"><div class="cards c${Math.min(6, Math.max(1, cs.length))}">${cs.map((c, j) => `<div class="card-i m frag" style="--i:${k++}">${hasIcon(c.icon) ? `<span class="c-ico">${ico(c.icon, 40)}</span>` : `<span class="c-no">${j + 1}</span>`}${t(`cards.${j}.title`, c.title || '', 'b')}${t(`cards.${j}.desc`, c.desc || '', 'p')}</div>`).join('')}</div></div>`; break;
    }
    case 'matrix': {
      const mx = s.matrix || {}, pts = mx.points || [];
      const q = (cls, j) => (mx.q?.[j] ? `<span class="mx-q ${cls}">${esc(mx.q[j])}</span>` : '');
      body = `${head()}<div class="body"><div class="matrix m" style="--i:${k++}"><div class="mx-ytitle">↑ ${esc(mx.y?.label || '')}<small>${esc(mx.y?.high || '')}</small></div><div class="mx-plot">${q('q1', 0)}${q('q2', 1)}${q('q3', 2)}${q('q4', 3)}${pts.map((p, j) => { const x = 0.06 + 0.88 * Math.max(0, Math.min(1, +p.x || 0)), y = 0.08 + 0.84 * Math.max(0, Math.min(1, +p.y || 0)); return `<span class="mx-pt${p.us ? ' us' : ''}${x > 0.62 ? ' flip' : ''} m" style="--i:${k++};left:${(x * 100).toFixed(1)}%;top:${((1 - y) * 100).toFixed(1)}%"><i></i>${t(`matrix.points.${j}.label`, p.label || '', 'b')}</span>`; }).join('')}</div><div class="mx-x"><span>${esc(mx.x?.low || '')}</span><b>${esc(mx.x?.label || '')} →</b><span>${esc(mx.x?.high || '')}</span></div></div></div>`; break;
    }
    case 'gantt': {
      const g = s.gantt || {}, units = Math.max(1, +g.units || Math.max(1, ...(g.tasks || []).map(x => +x.end || 1))), ticks = [];
      const step = units > 16 ? Math.ceil(units / 8) : units > 8 ? 2 : 1;
      for (let u = 1; u <= units; u += step) ticks.push(u);
      body = `${head()}<div class="body"><div class="gantt m" style="--i:${k++}"><div class="g-axis"><span></span><div>${ticks.map(u => `<i style="left:${(((u - 1) / units) * 100).toFixed(2)}%">${u}${esc(g.unit || '주')}</i>`).join('')}</div></div>${(g.tasks || []).map((x, j) => { const a = Math.max(1, +x.start || 1), b = Math.min(units, Math.max(a, +x.end || a)); return `<div class="g-row">${t(`gantt.tasks.${j}.task`, x.task || '', 'span', 'g-name')}<div class="g-track"><b class="g-bar${x.done ? ' done' : ''}" style="left:${(((a - 1) / units) * 100).toFixed(2)}%;width:${(((b - a + 1) / units) * 100).toFixed(2)}%"></b></div></div>`; }).join('')}</div></div>`; break;
    }
    case 'team':
      body = `${head('팀 소개')}<div class="body"><div class="team">${(s.team || []).map((m, j) => `<div class="member m frag" style="--i:${k++}"><span class="avatar">${hasIcon(m.icon) ? ico(m.icon, 32) : esc(String(m.name || '?').trim().slice(0, 1))}</span>${t(`team.${j}.name`, m.name || '', 'b')}${t(`team.${j}.role`, m.role || '', 'span')}</div>`).join('')}</div></div>`; break;
    case 'refs':
      body = `${head('참고 문헌')}<div class="body"><ol class="refs">${(s.bullets || []).map((b, j) => ed(`bullets.${j}`, b, 'li')).join('')}</ol></div>`; break;
    case 'chart':
      body = `${head()}<div class="body grow"><div class="chartbox m" style="--i:${k++}">${chartSVG(s.chart, theme, brand.accent ? col.accent : null)}</div>${s.chart?.caption ? ed('chart.caption', s.chart.caption, 'div', 'caption') : ''}</div>`; break;
    case 'timeline': {
      const tl = s.timeline || [];
      body = `${head()}<div class="body"><div class="timeline" style="grid-template-columns:repeat(${Math.max(1, tl.length)},1fr)">${tl.map((x, j) => `<div class="tl m frag ${x.done ? 'done' : 'todo'}" style="--i:${k++ + 2}"><span class="tl-dot">${x.done ? ico('check', 20) : j === tl.length - 1 ? ico('flag', 18) : ''}</span>${t(`timeline.${j}.when`, x.when, 'b')}${t(`timeline.${j}.what`, x.what, 'p')}</div>`).join('')}</div></div>`; break;
    }
    case 'image': {
      const src = img(s.image);
      body = `${head()}<div class="body grow"><div class="imgbox${s.bullets?.length ? '' : ' solo'}"><div class="imgcell m" style="--i:${k++}">${src ? `<img src="${esc(src)}" alt="${esc(s.caption || s.title || '')}">` : `<div class="ph">그림을 넣어 주세요<br><small>끌어다 놓거나 Ctrl+V</small>${s.image ? '<br><small>' + esc(s.image) + '</small>' : ''}</div>`}${s.caption ? t('caption', s.caption, 'div', 'imgcap') : ''}</div>${s.bullets?.length ? `<div>${list('bullets', s.bullets)}</div>` : ''}</div></div>`; break;
    }
    case 'table': {
      const rows = s.table?.rows || [], hd = s.table?.head || [], dense = hd.length >= 5 || rows.length >= 5;
      const numCol = hd.map((_, ci) => { const cells = rows.map(r => String(r[ci] ?? '').trim()).filter(Boolean); return cells.length > 0 && cells.filter(c => NUMERIC.test(c)).length / cells.length >= 0.6; });
      body = `${head()}<div class="body"><table class="tbl m${dense ? ' dense' : ''}" style="--i:${k++}"><thead><tr>${hd.map((h, j) => t(`table.head.${j}`, h, 'th', numCol[j] ? 'num' : '')).join('')}</tr></thead><tbody>${rows.map((r, ri) => `<tr class="${s.table?.highlight === ri ? 'hl' : ''}">${r.map((c, ci) => t(`table.rows.${ri}.${ci}`, c, 'td', numCol[ci] ? 'num' : '')).join('')}</tr>`).join('')}</tbody></table></div>`; break;
    }
    default:
      body = `${head()}<div class="body">${list('bullets', s.bullets)}</div>`;
  }
  // 시사점 띠: 결과·비교·분석 장의 결론 한 문장
  if (s.takeaway && !['title', 'section', 'end', 'quote', 'agenda', 'summary', 'refs', 'team'].includes(layout)) body += `<div class="takeaway m" style="--i:${k++}">${ico('lightbulb', 22)}<b>시사점</b>${t('takeaway', s.takeaway)}</div>`;
  // 마스터: 섹션 진행 막대, 꼬리말(로고·이름·날짜), 출처(문서·데이터만, 코드 파일명은 생략), 쪽 번호
  let chrome = '';
  if (!['title', 'section', 'end'].includes(layout)) {
    const secs = sectionsOf(deck), cur = String(s.kicker || '').trim(), ci = secs.indexOf(cur);
    if (brand.nav !== false && secs.length >= 2) chrome += `<div class="mst-prog" aria-hidden="true">${secs.map((x, j) => `<i class="${j === ci ? 'on' : j < ci ? 'past' : ''}" title="${esc(x)}"></i>`).join('')}</div>`;
    const logo = /^(data:image\/|blob:)/.test(brand.logo || '') ? `<img class="mst-logo" src="${esc(brand.logo)}" alt="">` : '';
    const left = [brand.org, brand.date].filter(Boolean).map(esc).join('<i>·</i>');
    const srcs = (s.sources || []).filter(x => x && !CODE_FILE.test(String(x).trim()));
    const src = brand.sources !== false && srcs.length ? `<div class="mst-src">출처: ${srcs.map(esc).join(', ')}</div>` : '';
    chrome += `${src}<div class="mst-foot"><span class="mst-left">${logo}${left}</span><span class="foot">${i + 1} / ${n}</span></div>`;
  }
  const vars = brand.accent ? ` style="--s-accent:${col.accent};--s-soft:${col.soft};--s-line-a:${col.line};--s-tint:${col.tint}"` : '';
  const style = deck.style === 'report' ? ' S-report' : '';
  return `<div class="slide t-${theme} L-${layout}${extra}${style}${s.takeaway ? ' has-tk' : ''}" data-i="${i}"${vars}>${body}${chrome}</div>`;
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
