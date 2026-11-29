// deck-runtime.js: 슬라이드 렌더 + 모션 + 발표 플레이어.
// 편집기(app.js)가 import해서 쓰고, "인터랙티브 HTML" 내보내기에도 이 파일 내용이 그대로 들어갑니다.
// 외부 의존성 없음. (주의: 이 파일 안에 닫는 script 태그 문자열을 쓰지 말 것)

// 차트 색: 1번은 테마 강조색, 나머지는 검증된 범주형 순서 (dataviz validate_palette 통과)
export const SERIES = {
  clean: ['#3b5bfd', '#f47230', '#00b894', '#f2a600'],
  midnight: ['#4f86f0', '#e76624', '#00a888', '#d28e05'],
  paper: ['#b4532a', '#257de0', '#00b894', '#f2a600'],
};
export const LAYOUTS = ['title', 'section', 'bullets', 'two-col', 'flow', 'metrics', 'chart', 'timeline', 'image', 'table', 'quote', 'end'];

export function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, '')); return Number.isFinite(x) ? x : 0; };
const fmtNum = v => { const a = Math.abs(v); return (a >= 100 ? Math.round(v) : a >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100).toLocaleString('en-US'); };

/* ---------- 차트 (SVG, 값 직접 표시, 막대 높이·선 그리기 모션) ---------- */
export function chartSVG(c = {}, theme = 'clean') {
  const labels = (c.labels || []).map(String);
  const series = (c.series || []).filter(s => s && Array.isArray(s.values)).slice(0, 4);
  if (!labels.length || !series.length) return '<div class="ph">차트 데이터 없음</div>';
  const colors = SERIES[theme] || SERIES.clean, unit = c.unit || '';
  const W = 1120, H = series.length > 1 ? 380 : 410, L = 24, R = 24, T = 46, B = 58;
  const pw = W - L - R, ph = H - T - B, n = labels.length;
  const vals = series.flatMap(s => s.values.slice(0, n).map(num));
  const hi = Number.isInteger(c.highlight) ? c.highlight : -1;
  const lab = v => `${fmtNum(v)}${unit}`;
  const band = pw / n, maxLen = Math.max(...labels.map(s => s.length), 1);
  const fs = Math.max(14, Math.min(22, (band * 0.92) / maxLen));
  let marks = '', k = 0;
  const catLabels = labels.map((s, j) => `<text x="${L + band * (j + .5)}" y="${H - B + 34}" text-anchor="middle" class="c-cat" style="font-size:${fs}px">${esc(s)}</text>`).join('');

  if (c.type === 'line') {
    let lo = Math.min(...vals), hiV = Math.max(...vals);
    const padV = (hiV - lo) * 0.15 || Math.abs(hiV) * 0.1 || 1; lo -= padV; hiV += padV;
    const y = v => T + ph - ((v - lo) / (hiV - lo)) * ph, x = j => L + band * (j + .5);
    series.forEach((s, si) => {
      const pts = s.values.slice(0, n).map((v, j) => [x(j), y(num(v))]);
      let len = 0; pts.forEach((p, j) => { if (j) len += Math.hypot(p[0] - pts[j - 1][0], p[1] - pts[j - 1][1]); });
      const col = colors[si];
      marks += `<path class="line" d="M${pts.map(p => p.map(q => q.toFixed(1)).join(',')).join('L')}" fill="none" stroke="${col}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" style="--len:${Math.ceil(len) + 2}"/>`;
      pts.forEach((p, j) => {
        const v = num(s.values[j]), show = j === pts.length - 1 || j === hi;
        marks += `<g class="dot m" style="--i:${8 + j}"><circle cx="${p[0]}" cy="${p[1]}" r="8" fill="${col}" stroke="var(--s-bg)" stroke-width="3"><title>${esc(labels[j])} · ${esc(s.name || '')} ${lab(v)}</title></circle>`
          + (show ? `<text x="${p[0]}" y="${p[1] - 20}" text-anchor="middle" class="c-val">${lab(v)}</text>` : '') + '</g>';
      });
    });
    marks = `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="c-axis"/>` + marks;
  } else {
    const max = Math.max(0, ...vals), min = Math.min(0, ...vals), span = (max - min) || 1;
    const y = v => T + ph - ((v - min) / span) * ph, y0 = y(0);
    const groupW = band * 0.72, bw = Math.min(60, groupW / series.length - 6);
    const showAll = n * series.length <= 12;
    labels.forEach((_, j) => series.forEach((s, si) => {
      const v = num(s.values[j]), x = L + band * j + (band - (bw + 6) * series.length + 6) / 2 + si * (bw + 6);
      const top = Math.min(y(v), y0), h = Math.max(2, Math.abs(y(v) - y0)), r = Math.min(8, h / 2, bw / 2), neg = v < 0;
      const col = series.length > 1 ? colors[si] : (hi < 0 || hi === j ? colors[0] : 'var(--s-mute-mark)');
      const d = neg
        ? `M${x},${top}H${x + bw}V${top + h - r}Q${x + bw},${top + h} ${x + bw - r},${top + h}H${x + r}Q${x},${top + h} ${x},${top + h - r}Z`
        : `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${top + h}Z`;
      marks += `<path class="bar${neg ? ' neg' : ''}" d="${d}" fill="${col}" style="--i:${k++}"><title>${esc(labels[j])}${s.name ? ' · ' + esc(s.name) : ''} ${lab(v)}</title></path>`;
      if (showAll || j === hi) marks += `<text class="c-val m" style="--i:${6 + k}" x="${x + bw / 2}" y="${neg ? top + h + 30 : top - 12}" text-anchor="middle">${lab(v)}</text>`;
    }));
    marks = `<line x1="${L}" x2="${W - R}" y1="${y0}" y2="${y0}" class="c-axis"/>` + marks;
  }
  const legend = series.length > 1 ? `<div class="c-legend">${series.map((s, si) => `<span><i style="background:${colors[si]}"></i>${esc(s.name || `계열 ${si + 1}`)}</span>`).join('')}</div>` : '';
  return `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title || '차트')}">${marks}${catLabels}</svg>`;
}

/* ---------- 슬라이드 ---------- */
export function slideHTML(deck, s, i, n, opt = {}) {
  const E = !!opt.editable, theme = opt.theme || deck.theme || 'clean';
  let k = 0;
  const at = key => (E ? ` contenteditable="true" data-k="${key}"` : '');
  const ed = (key, v, tag = 'div', cls = '') => `<${tag} class="m ${cls}" style="--i:${k++}"${at(key)}>${esc(v)}</${tag}>`;
  const t = (key, v, tag = 'span', cls = '') => `<${tag} class="${cls}"${at(key)}>${esc(v)}</${tag}>`;
  const list = (key, arr) => (arr?.length ? `<ul>${arr.map((b, j) => ed(`${key}.${j}`, b, 'li', 'frag')).join('')}</ul>` : '');
  const head = () => `${s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : ''}${ed('title', s.title, 'h2')}`;
  let body = '';
  switch (s.layout) {
    case 'title':
      body = `${s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : ''}${ed('title', s.title || deck.title, 'h1')}${ed('subtitle', s.subtitle ?? deck.subtitle ?? '', 'div', 'sub')}${ed('team', s.team ?? deck.team ?? '', 'div', 'meta')}`; break;
    case 'section':
      body = `${s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : ''}${ed('title', s.title, 'h1')}`; break;
    case 'quote':
      body = `${s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : ''}${ed('quote', s.quote || s.title, 'blockquote')}${s.bullets?.length ? ed('bullets.0', s.bullets[0], 'div', 'sub') : ''}`; break;
    case 'end':
      body = `${ed('title', s.title || '감사합니다', 'h1')}${s.bullets?.length ? ed('bullets.0', s.bullets.join(' · '), 'div', 'sub') : ''}`; break;
    case 'two-col':
      body = `${head()}<div class="cols">${['left', 'right'].map(c => `<div class="col m frag" style="--i:${k++}">${t(`${c}.heading`, s[c]?.heading || '', 'h3')}<ul>${(s[c]?.items || []).map((b, j) => t(`${c}.items.${j}`, b, 'li')).join('')}</ul></div>`).join('')}</div>`; break;
    case 'flow': {
      const st = s.steps || [];
      body = `${head()}<div class="flow" style="grid-template-columns:repeat(${Math.max(1, st.length)},1fr)">${st.map((x, j) => `<div class="fstep m frag" style="--i:${k++}">${j ? '<div class="arrow">→</div>' : ''}<div class="node">${t(`steps.${j}.label`, x.label, 'b')}${t(`steps.${j}.desc`, x.desc || '', 'span')}</div></div>`).join('')}</div>${s.bullets?.length ? `<div class="flow-notes">${list('bullets', s.bullets)}</div>` : ''}`; break;
    }
    case 'metrics':
      body = `${head()}<div class="metrics">${(s.metrics || []).map((x, j) => `<div class="metric m frag" style="--i:${k++}">${t(`metrics.${j}.value`, x.value, 'b', 'count')}${t(`metrics.${j}.label`, x.label, 'span')}</div>`).join('')}</div>`; break;
    case 'chart':
      body = `${head()}<div class="chartbox m" style="--i:${k++}">${chartSVG(s.chart, theme)}</div>${s.chart?.caption ? ed('chart.caption', s.chart.caption, 'div', 'caption') : ''}`; break;
    case 'timeline':
      body = `${head()}<div class="timeline" style="grid-template-columns:repeat(${Math.max(1, (s.timeline || []).length)},1fr)">${(s.timeline || []).map((x, j) => `<div class="tl m frag ${x.done ? '' : 'todo'}" style="--i:${k++ + 2}">${t(`timeline.${j}.when`, x.when, 'b')}${t(`timeline.${j}.what`, x.what, 'p')}</div>`).join('')}</div>`; break;
    case 'image': {
      const src = opt.asset?.(s.image);
      body = `${head()}<div class="imgbox${s.bullets?.length ? '' : ' solo'}"><div class="imgcell m" style="--i:${k++}">${src ? `<img src="${src}" alt="${esc(s.caption || s.title || '')}">` : `<div class="ph">이미지 자리${s.image ? '<br><small>' + esc(s.image) + '</small>' : ''}</div>`}${s.caption ? t('caption', s.caption, 'div', 'imgcap') : ''}</div>${s.bullets?.length ? `<div>${list('bullets', s.bullets)}</div>` : ''}</div>`; break;
    }
    case 'table':
      body = `${head()}<table class="tbl m" style="--i:${k++}"><thead><tr>${(s.table?.head || []).map((h, j) => t(`table.head.${j}`, h, 'th')).join('')}</tr></thead><tbody>${(s.table?.rows || []).map((r, ri) => `<tr class="${s.table?.highlight === ri ? 'hl' : ''}">${r.map((c, ci) => t(`table.rows.${ri}.${ci}`, c, 'td')).join('')}</tr>`).join('')}</tbody></table>`; break;
    default:
      body = `${head()}${list('bullets', s.bullets)}`;
  }
  const foot = ['title', 'section', 'end'].includes(s.layout) ? '' : `<div class="foot">${i + 1} / ${n}</div>`;
  return `<div class="slide t-${theme} L-${esc(s.layout || 'bullets')}" data-i="${i}">${body}${foot}</div>`;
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
  const theme = opt.theme || deck.theme || 'clean', n = deck.slides.length;
  const asset = p => (p && deck.assets?.[p]) || opt.asset?.(p) || null;
  const planned = deck.slides.reduce((a, s) => (a.push(a.at(-1) + (num(s.seconds) || 0)), a), [0]);
  let i = Math.min(n - 1, Math.max(0, opt.start ?? ((parseInt((location.hash || '').slice(1), 10) || 1) - 1)));
  let frags = [], fi = 0, buildOn = opt.build ?? true, t0 = Date.now(), pw = null;
  const box = document.createElement('div');
  box.className = 'player';
  box.innerHTML = `<div class="pl-stage"></div><div class="pl-bar"><i></i></div>
  <div class="pl-hud" hidden></div><div class="pl-notes" hidden></div><div class="pl-grid" hidden></div>
  <div class="pl-help">→ / 클릭 다음 · ← 이전 · O 전체 보기 · P 발표자 화면 · N 노트 · T 타이머 · B 단계별 등장 · F 전체화면${opt.onClose ? ' · Esc 닫기' : ''}</div>`;
  root.append(box);
  const $ = s => box.querySelector(s), stage = $('.pl-stage');
  const fit = el => { const sc = Math.min(stage.clientWidth / 1280, stage.clientHeight / 720); el.style.transform = `translate(-50%,-50%) scale(${sc})`; };
  const mmss = sec => `${Math.floor(Math.abs(sec) / 60)}:${String(Math.floor(Math.abs(sec) % 60)).padStart(2, '0')}`;

  function draw(dir = 1) {
    stage.innerHTML = slideHTML(deck, deck.slides[i], i, n, { theme, asset });
    const el = stage.firstElementChild; fit(el);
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
    d.getElementById('cur').textContent = `${i + 1} / ${n} · ${s.title || ''}${frags.length ? ` · 등장 ${fi}/${frags.length}` : ''} · ${s.seconds || '?'}초`;
    d.getElementById('notes').textContent = s.notes || '(대본 없음)';
    d.getElementById('nxt').textContent = i < n - 1 ? `다음: ${deck.slides[i + 1].title || deck.slides[i + 1].layout}` : '마지막 장';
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
    g.innerHTML = deck.slides.map((s, j) => `<button class="pl-thumb${j === i ? ' on' : ''}" data-j="${j}"><div class="pl-thumb-in">${slideHTML(deck, s, j, n, { theme, asset })}</div><span>${j + 1}. ${esc(s.title || s.layout)}</span></button>`).join('');
    g.querySelectorAll('.pl-thumb-in').forEach(c => { c.firstElementChild.style.transform = `scale(${c.clientWidth / 1280})`; });
  }
  function onKey(e) {
    if (e.target?.closest?.('input,textarea,[contenteditable="true"]')) return;
    const k = e.key;
    if (!$('.pl-grid').hidden && k !== 'o' && k !== 'O' && k !== 'Escape') return;
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) next();
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) prev();
    else if (k === 'Home') go(0); else if (k === 'End') go(n - 1);
    else if (k === 'o' || k === 'O' || k === 'g') grid($('.pl-grid').hidden);
    else if (k === 'p' || k === 'P') openPresenter();
    else if (k === 'n' || k === 'N') $('.pl-notes').hidden = !$('.pl-notes').hidden;
    else if (k === 't' || k === 'T') { $('.pl-hud').hidden = !$('.pl-hud').hidden; hud(); }
    else if (k === 'b' || k === 'B') { buildOn = !buildOn; alertBox(buildOn ? '단계별 등장 켬' : '단계별 등장 끔'); draw(1); }
    else if (k === 'f' || k === 'F') { document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.().catch(() => {}); }
    else if (k === 'Escape') { if (!$('.pl-grid').hidden) grid(false); else if (opt.onClose) destroy(); else return; }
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
  function destroy() {
    removeEventListener('keydown', onKey); removeEventListener('resize', onResize); clearInterval(timer);
    if (pw && !pw.closed) pw.close();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    box.remove(); opt.onClose?.();
  }
  setTimeout(() => $('.pl-help').classList.add('fade'), 50);
  draw(1);
  return { destroy, go, next, prev };
}
