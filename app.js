// STORY → SLIDES v26: 자료(ZIP·문서) + 발표 유형 → AI 설계 → 다듬기(칩·리뷰) → 인터랙티브 HTML/PPTX
import { slideHTML, play, mountPlayer, esc, LAYOUTS, autofit, measureFits } from './deck-runtime.js';
import { readInputs, readOne, KIND_ICON, shrinkImage } from './ingest.js';
import * as AI from './ai.js';
import { exportHtml, exportPptx, exportScript, download, fname } from './export.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const THEMES = { clean: 'Clean', midnight: 'Midnight', paper: 'Paper' };
const LAYOUT_KO = { title: '표지', section: '구분', bullets: '목록', 'two-col': '비교', flow: '흐름도', metrics: '수치', chart: '차트', timeline: '일정', image: '그림', table: '표', quote: '인용', end: '마무리' };

const state = { files: [], deck: null, cur: 0, theme: 'clean', type: 'auto', review: null, abort: null, undo: [], lastPreset: '', rehearsal: null };
const settings = {
  get key() { return sessionStorage.getItem('ss.key') || localStorage.getItem('ss.key') || ''; },
  get model() { return localStorage.getItem('ss.model') || 'claude-sonnet-5-5'; },
  get mode() { return localStorage.getItem('ss.mode') || (this.key ? 'api' : 'chat'); },
  set mode(v) { localStorage.setItem('ss.mode', v); },
};
const minutes = () => Math.max(1, +$('#minutes').value || 5);

/* ---------- 공통 ---------- */
function toast(msg, ms = 2800) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), ms); }
function show(id) {
  $$('.view').forEach(v => (v.hidden = v.id !== id));
  const n = { step1: 1, step2: 2, step3: 3, step4: 4 }[id];
  $$('.steps span').forEach(s => { const k = +s.dataset.step; s.className = k === n ? 'on' : k < n ? 'done' : ''; });
  window.scrollTo(0, 0);
  if (id === 'step3') renderEditor();
  if (id === 'step4') renderPreflight();
}
function findFile(path) {
  if (!path) return null;
  return state.files.find(f => f.kind === 'image' && (f.path === path || f.path.endsWith('/' + path) || path.endsWith('/' + f.path) || f.path.split('/').pop() === path));
}
const assetFor = path => (path && (state.deck?.assets?.[path] || findFile(path)?.dataUrl)) || null;
function syncAssets() {
  const keep = {};
  state.deck.slides.forEach(s => { const u = s.image && assetFor(s.image); if (u) keep[s.image] = u; });
  state.deck.assets = keep;
}
function snapshot() { state.undo.push(JSON.stringify(state.deck)); if (state.undo.length > 30) state.undo.shift(); $('#undo').disabled = false; }
function undo() {
  const v = state.undo.pop(); if (!v) return;
  state.deck = JSON.parse(v); state.cur = Math.min(state.cur, state.deck.slides.length - 1);
  $('#undo').disabled = !state.undo.length; save(); renderEditor(); toast('되돌렸어요');
}
function save() {
  const v = { deck: state.deck, theme: state.theme, type: state.type, minutes: minutes(), req: $('#req').value, team: $('#team').value, rehearsal: state.rehearsal };
  try { localStorage.setItem('ss.v26', JSON.stringify(v)); }
  catch { try { localStorage.setItem('ss.v26', JSON.stringify({ ...v, deck: { ...state.deck, assets: {} } })); } catch {} }
}
function normalize(deck) {
  if (!deck || !Array.isArray(deck.slides)) throw new Error('slides가 없는 JSON이에요');
  deck.slides = deck.slides.map(s => ({ bullets: [], notes: '', sources: [], ...s, layout: LAYOUTS.includes(s.layout) ? s.layout : 'bullets', seconds: Math.round(+s.seconds || 40) }));
  deck.requirements = Array.isArray(deck.requirements) ? deck.requirements : [];
  deck.gaps = Array.isArray(deck.gaps) ? deck.gaps : [];
  deck.team ||= $('#team').value;
  return deck;
}

/* ---------- 1. 자료 ---------- */
async function addFiles(list) {
  if (!list.length) return;
  $('#readStatus').textContent = '읽는 중…';
  try {
    const recs = await readInputs(list, (p, k, n) => { $('#readStatus').textContent = p ? `읽는 중 ${k + 1}/${n} · ${p}` : ''; });
    state.files.push(...recs);
  } catch (e) { toast('읽기 실패: ' + e.message, 5000); }
  $('#readStatus').textContent = '';
  renderFiles();
}
function renderFiles() {
  const f = state.files, used = f.filter(x => x.kind !== 'skip');
  const cnt = k => used.filter(x => x.kind === k).length;
  const src = AI.buildSources(f);
  $('#fileSummary').hidden = !f.length;
  $('#fileSummary').innerHTML = `읽은 파일 <b>${used.length}</b>개 · 문서 ${cnt('doc')} · 데이터 ${cnt('data')} · 코드 ${cnt('code')} · 그림 ${cnt('image')}${used.some(x => x.from) ? ` (문서 속 그림 ${used.filter(x => x.from).length})` : ''}`
    + ` · 글자 ${src.total.toLocaleString()}자${src.total > src.chars ? ` → AI에는 중요한 순서로 ${src.chars.toLocaleString()}자` : ''}`
    + (f.length - used.length ? ` · <span style="color:var(--warn)">못 읽은 파일 ${f.length - used.length}</span>` : '');
  $('#fileList').innerHTML = f.map((x, i) => `<button type="button" data-i="${i}" class="${x.kind === 'skip' ? 'skip' : ''} ${x.from ? 'sub' : ''}" title="${esc(x.err || '눌러서 읽은 내용 보기')}">${KIND_ICON[x.kind]} ${esc(x.path)}</button>`).join('')
    + (f.length ? ' <button type="button" id="clearFiles">✕ 모두 비우기</button>' : '');
}
function preview(i) {
  const f = state.files[i]; if (!f) return;
  $('#pvTitle').textContent = `${KIND_ICON[f.kind]} ${f.path}`;
  const pre = $('#pvBody');
  if (f.kind === 'image') pre.innerHTML = `<img src="${esc(f.dataUrl)}" style="max-width:100%">`;
  else pre.textContent = f.err ? `⚠ ${f.err}` : `${(f.text || '').length.toLocaleString()}자 읽음\n\n${(f.text || '').slice(0, 6000)}${(f.text || '').length > 6000 ? '\n…' : ''}`;
  $('#preview').showModal();
}
function renderTypes() {
  $('#types').innerHTML = Object.entries(AI.TYPES).map(([k, t]) => `<button type="button" data-t="${k}" class="${k === state.type ? 'on' : ''}"><b>${t.icon} ${t.name}</b><span>${t.desc || `${t.minutes}분 · ${t.flow.slice(0, 3).map(f => f[0]).join('·')}…`}</span></button>`).join('');
}
function pickType(k) {
  state.type = k; renderTypes();
  const t = AI.TYPES[k], req = $('#req');
  const replace = !req.value.trim() || req.value === state.lastPreset;
  if (t.req && replace) { req.value = t.req; state.lastPreset = t.req; }
  if (t.minutes && replace) $('#minutes').value = t.minutes;
}

/* ---------- AI 실행: API 또는 내 채팅(복사·붙여넣기) ---------- */
async function runAI({ title, system, content, images = [], maxTokens, onText, chatTip }) {
  if (settings.mode === 'api') {
    if (!settings.key) { openSettings(); throw new Error('API 키를 먼저 넣어 주세요 (또는 ③에서 "내 Claude·ChatGPT로" 선택)'); }
    state.abort = new AbortController();
    return AI.callClaude({ key: settings.key, model: settings.model, system, content, maxTokens, onText, signal: state.abort.signal });
  }
  return relay(title, AI.relayText(system, content, images), images, chatTip);
}
function relay(title, text, images, tip) {
  return new Promise((resolve, reject) => {
    const d = $('#relay');
    $('#relayTitle').textContent = title;
    $('#relaySize').textContent = `${text.length.toLocaleString()}자`;
    $('#relayImages').textContent = images.length ? `그림 ${images.length}장(${images.slice(0, 3).map(i => i.path.split(/[/#]/).pop()).join(', ')}${images.length > 3 ? ' …' : ''})을 같이 첨부하면 슬라이드에 그림을 넣어 줘요.` : '';
    $('#relayTip').textContent = tip || '긴 글을 붙여 넣으면 Claude는 자동으로 첨부 파일이 돼요. ChatGPT는 "파일로 받기" 후 첨부가 편해요.';
    $('#relayPaste').value = '';
    $('#relayCopy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('복사했어요. AI 채팅에 붙여 넣으세요'); } catch { toast('복사가 막혔어요. 파일로 받기를 써 주세요'); } };
    $('#relayFile').onclick = () => download(`${title.replace(/\s+/g, '_')}_프롬프트.md`, new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const cancelErr = () => Object.assign(new Error('취소했어요'), { name: 'AbortError' });
    const finish = ok => { d.onclose = null; d.close(); ok ? resolve($('#relayPaste').value) : reject(cancelErr()); };
    $('#relayOk').onclick = () => { if (!$('#relayPaste').value.trim()) { toast('AI의 답을 붙여 넣어 주세요'); return; } finish(true); };
    $('#relayClip').onclick = async () => {
      try { const t = await navigator.clipboard.readText(); if (!/[{]/.test(t)) { toast('클립보드에 AI의 답(JSON)이 없어요. 채팅에서 답을 복사해 주세요'); return; } $('#relayPaste').value = t; finish(true); }
      catch { toast('클립보드 읽기가 막혔어요. 아래 칸에 직접 붙여 넣어 주세요'); }
    };
    $('#relayCancel').onclick = () => finish(false);
    d.onclose = () => reject(cancelErr());
    d.showModal();
  });
}
async function busy(btn, label, fn) {
  const old = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = label; }
  try { return await fn(); }
  catch (e) { if (e.name !== 'AbortError') toast('실패: ' + e.message, 6000); }
  finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
}

/* ---------- 2. 생성 ---------- */
function log(msg) { $('#progLog').insertAdjacentHTML('beforeend', `<li>${esc(msg)}</li>`); }
async function generate() {
  const req = $('#req').value.trim();
  if (!state.files.length && !req) { toast('자료를 넣거나 과제 요구사항을 적어 주세요'); return; }
  const src = AI.buildSources(state.files);
  const system = AI.genSystem(state.type), content = AI.genUser(src, { req, minutes: minutes(), team: $('#team').value, typeKey: state.type });
  const api = settings.mode === 'api';
  if (api) {
    if (!settings.key) { openSettings(); toast('API 키를 넣거나 "내 Claude·ChatGPT로"를 고르세요'); return; }
    show('step2'); $('#progLog').innerHTML = ''; $('#retry').hidden = true; $('.spinner').hidden = false; $('#progLive').textContent = '';
    $('#progTitle').textContent = 'AI가 자료를 읽는 중…';
    log(`자료 ${state.files.filter(f => f.kind !== 'skip').length}개 · 글자 ${src.chars.toLocaleString()}자 · 그림 ${src.images.length}장을 ${settings.model}에 보냄`);
  }
  const t0 = Date.now();
  try {
    const text = await runAI({
      title: '발표자료 만들기', system, content, images: src.images,
      onText: t => {
        const n = (t.match(/"layout"\s*:/g) || []).length, titles = [...t.matchAll(/"title"\s*:\s*"((?:[^"\\]|\\.){0,80})"/g)];
        $('#progTitle').textContent = n ? `슬라이드 ${n}장째 작성 중…` : t.includes('"requirements"') ? '요구사항과 목차를 맞추는 중…' : t.includes('"facts"') ? '자료에서 핵심 사실·수치를 뽑는 중…' : '자료를 읽는 중…';
        $('#progLive').textContent = `${Math.round((Date.now() - t0) / 1000)}초${titles.length ? ' · “' + titles.at(-1)[1] + '”' : ''}`;
      },
    });
    state.deck = normalize(AI.parseJson(text));
    if (AI.parseJson.lastRepaired) { state.deck.gaps.unshift('AI 답이 중간에 끊겨 마지막 부분이 빠졌을 수 있어요. 덱 전체에 "빠진 장을 이어서 채워 주세요"라고 요청하세요'); }
    if (state.type === 'auto' && AI.TYPES[state.deck.type]) state.type = state.deck.type;
    state.cur = 0; state.review = null; state.undo = [];
    syncAssets(); save(); show('step3');
    toast(`${state.deck.slides.length}장 완성. 왼쪽 체크리스트와 "채워야 할 것"부터 확인하세요`, 5000);
  } catch (e) {
    if (e.name === 'AbortError') { show('step1'); return; }
    if (e.partial) { // 길이 한도로 잘렸어도 앞부분으로 덱을 살림
      try {
        state.deck = normalize(AI.parseJson(e.partial));
        state.deck.gaps.unshift('AI 답이 길이 한도에서 끊겨 뒤쪽 장이 빠졌을 수 있어요. 덱 전체에 "빠진 장을 이어서 채워 주세요"라고 요청하세요');
        state.cur = 0; state.review = null; state.undo = []; syncAssets(); save(); show('step3');
        toast('답이 길어 끊겼지만 받은 부분으로 덱을 만들었어요', 6000); return;
      } catch {}
    }
    if (!api) { toast('실패: ' + e.message, 6000); return; }
    $('.spinner').hidden = true; $('#progTitle').textContent = '실패했어요'; log('⚠ ' + e.message); $('#retry').hidden = false;
  }
}

/* ---------- 3. 다듬기 ---------- */
function renderEditor() {
  const d = state.deck; if (!d) return show('step1');
  $('#theme2').innerHTML = Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${k === state.theme ? 'selected' : ''}>디자인: ${v}</option>`).join('');
  $('#reqCheck').innerHTML = d.requirements.map(r => `<li class="${r.covered === false ? 'miss' : ''}">${esc(r.item)} <small>${r.slides?.length ? '→ ' + esc(r.slides.join(', ')) + '장' : ''}${r.note ? ' · ' + esc(r.note) : ''}</small></li>`).join('') || '<li>요구사항 없음 (유형 구성 기준)</li>';
  $('#gaps').innerHTML = d.gaps.length ? `<div class="gap"><b>채워야 할 것</b><br>${d.gaps.map(esc).join('<br>')}</div>` : '';
  $('#undo').disabled = !state.undo.length;
  renderThumbs(); renderReview(); renderCurrent();
}
function renderThumbs() {
  const d = state.deck, total = d.slides.reduce((a, s) => a + (+s.seconds || 0), 0);
  const rh = rehearsalFor(d);
  $('#timeSum').textContent = `· ${d.slides.length}장 · ${Math.floor(total / 60)}분 ${total % 60}초 / 목표 ${minutes()}분${rh ? ` · 리허설 ${Math.floor(rh.total / 60)}분 ${rh.total % 60}초` : ''}`;
  $('#thumbs').innerHTML = d.slides.map((s, i) => `<li class="${i === state.cur ? 'on' : ''}" data-i="${i}"><i>${i + 1}</i><em>${LAYOUT_KO[s.layout] || esc(s.layout)}</em><span>${esc(s.title || (s.layout === 'title' ? d.title : ''))}</span><small${rh && rh.spent[i] - s.seconds > Math.max(8, s.seconds * 0.2) ? ' class="late"' : ''}>${rh ? `${rh.spent[i]}/` : ''}${esc(s.seconds)}s</small></li>`).join('');
  renderDeckChips();
}
function renderCurrent(animate = true) {
  const d = state.deck, s = d.slides[state.cur], wrap = $('#slideWrap');
  wrap.innerHTML = slideHTML(d, s, state.cur, d.slides.length, { theme: state.theme, editable: true, asset: assetFor });
  const el = wrap.firstElementChild; fit(wrap); autofit(el);
  if (animate) play(el);
  $('#edTitle').textContent = `${state.cur + 1}장 · ${LAYOUT_KO[s.layout] || s.layout}${s.sources?.length ? ' · 근거: ' + s.sources.join(', ') : ''}`;
  $('#notes').value = s.notes || ''; $('#seconds').value = s.seconds || 40; $('#build').checked = !!s.build;
  $('#imageTools').hidden = s.layout !== 'image'; $('#caption').value = s.caption || '';
  $('#chartTools').hidden = s.layout !== 'chart';
  if (s.layout === 'chart' && document.activeElement !== $('#chartCsv')) {
    const c = s.chart ||= { type: 'bar', labels: [], series: [] };
    $('#chartType').value = c.type === 'line' ? 'line' : 'bar'; $('#chartUnit').value = c.unit || ''; $('#chartHi').value = Number.isInteger(c.highlight) ? c.highlight + 1 : '';
    $('#chartCsv').value = [['항목', ...(c.series || []).map(x => x.name || '값')].join(','), ...(c.labels || []).map((l, j) => [l, ...(c.series || []).map(x => x.values?.[j] ?? '')].join(','))].join('\n');
  }
  $$('#thumbs li').forEach(li => li.classList.toggle('on', +li.dataset.i === state.cur));
}
function fit(wrap) { const el = wrap.querySelector('.slide'); if (el) el.style.transform = `scale(${wrap.clientWidth / 1280})`; }
function setPath(obj, path, val) {
  const ks = path.split('.'); let o = obj;
  ks.slice(0, -1).forEach((k, i) => { o[k] ??= /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; });
  o[ks.at(-1)] = val;
}

const SLIDE_CHIPS = [
  ['더 짧게', '글자 수를 절반으로 줄이고 핵심만 남겨 주세요'],
  ['숫자 강조', '자료의 핵심 수치를 metrics 또는 chart로 크게 보여 주세요 (자료에 있는 숫자만)'],
  ['흐름도로', '내용을 flow(단계 흐름도) 레이아웃으로 바꿔 주세요'],
  ['그래프로', '자료의 실제 수치로 chart 레이아웃을 만들어 주세요. 수치가 없으면 이유를 notes에 적고 가장 가까운 시각화로'],
  ['표로', 'table 레이아웃으로 정리해 주세요'],
  ['비교로', 'two-col로 비교해 주세요 (기존 vs 우리, 문제 vs 해결 등 내용에 맞게)'],
  ['쉬운 말로', '비전공자도 이해하게 쉬운 말과 비유로 바꿔 주세요'],
  ['대본만 다듬기', '화면 내용은 그대로 두고 notes만 더 자연스럽고 설득력 있게, seconds 길이에 맞춰 다듬어 주세요'],
];
const DECK_CHIPS = () => [
  ['시간 맞추기', `seconds 합계를 정확히 ${minutes()}분(${minutes() * 60}초)에 맞게 장 수와 대본 길이를 조정해 주세요`],
  ['장 수 줄이기', '겹치는 장을 합쳐 2~3장 줄여 주세요'],
  ['시각화 늘리기', '글자만 있는 장을 flow·chart·metrics·image·table 중 맞는 것으로 바꿔 주세요'],
  ['결과 먼저', '핵심 결과와 결론을 앞쪽으로 재배치해 주세요 (요구사항 순서가 정해진 경우 각 장 안에서 결론 먼저)'],
  ['더 쉽게', '전체를 비전공자 눈높이로 쉽게 바꿔 주세요'],
  ['더 전문적으로', '전문 용어·수치·근거를 강화해 심사위원 눈높이로 바꿔 주세요'],
  ['대본 전체 다듬기', '화면은 그대로, notes를 장 사이가 자연스럽게 이어지도록 다듬어 주세요'],
];
const sameChatTip = '처음에 덱을 만든 그 대화에 이어서 붙여 넣으면 AI가 자료를 이미 알고 있어요.';
async function redoSlide(ask, btn = $('#redo')) {
  ask = (ask || '').trim() || '더 명확하고 시각적으로 다시 설계해 주세요';
  const idx = state.cur, api = settings.mode === 'api';
  await busy(btn, '고치는 중…', async () => {
    const text = await runAI({ title: `${idx + 1}장 고치기`, system: AI.slideSystem(), content: AI.slideUser(state.deck, idx, ask, api ? AI.buildSources(state.files) : null), maxTokens: 6000, chatTip: sameChatTip });
    const s = AI.parseJson(text), old = state.deck.slides[idx];
    snapshot();
    state.deck.slides[idx] = normalize({ slides: [{ notes: old.notes, seconds: old.seconds, ...s }] }).slides[0];
    syncAssets(); save(); state.cur = idx; renderThumbs(); renderCurrent(); toast(`${idx + 1}장을 고쳤어요 (↶로 되돌리기)`);
    $('#redoText').value = '';
  });
}
async function reviseDeck(ask, btn) {
  if (!ask?.trim()) return;
  await busy(btn, '고치는 중…', async () => {
    if (settings.mode === 'api') toast('덱 전체를 고치는 중… (30초~2분)', 120000);
    const text = await runAI({ title: '덱 전체 고치기', system: AI.reviseSystem(state.type), content: AI.reviseUser(state.deck, ask, minutes()), chatTip: sameChatTip });
    const assets = state.deck.assets;
    const next = normalize(AI.parseJson(text));
    snapshot();
    state.deck = next; state.deck.assets = assets;
    state.cur = Math.min(state.cur, state.deck.slides.length - 1);
    syncAssets(); save(); renderEditor(); toast('반영했어요 (↶로 되돌리기)');
    $('#deckAsk').value = '';
  });
}
async function review(btn) {
  await busy(btn, '심사 중…', async () => {
    const text = await runAI({ title: '심사위원 리뷰', system: AI.reviewSystem(state.type), content: AI.reviewUser(state.deck, $('#req').value.trim(), minutes()), maxTokens: 6000, chatTip: sameChatTip });
    state.review = AI.parseJson(text); state.review.items ||= []; state.review.questions ||= [];
    renderReview(); $('#reviewBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}
function renderReview() {
  const r = state.review, box = $('#reviewBox');
  box.hidden = !r; if (!r) return;
  const sev = { high: '중요', mid: '보통', low: '사소' };
  box.innerHTML = `<h3>🧑‍🏫 심사위원 리뷰</h3><div class="review-score">${esc(r.score ?? '–')}<small> / 100</small></div><p class="fine">${esc(r.summary || '')}</p>`
    + r.items.map((it, j) => `<div class="review-item ${it.done ? 'done' : ''}"><b class="${esc(it.severity)}">${sev[it.severity] || '참고'}</b>${it.slide ? `${esc(it.slide)}장 · ` : ''}${esc(it.issue)}${it.fix && it.slide ? `<br><button class="ghost small" data-fix="${j}">${it.done ? '✓ 적용함' : '↻ 이대로 고치기'}</button>` : ''}</div>`).join('')
    + (r.questions.length ? `<h3 style="margin-top:12px">예상 질문</h3>${r.questions.map(q => `<div class="qa"><b>Q.</b> ${esc(q.q)}<p>A. ${esc(q.a)}</p></div>`).join('')}<button class="ghost small" id="qaToNotes">마지막 장 대본에 넣기</button>` : '');
}

/* ---------- 이미지·차트 도구 ---------- */
function openPicker() {
  const imgs = state.files.filter(f => f.kind === 'image');
  Object.keys(state.deck.assets || {}).forEach(p => { if (!imgs.some(f => f.path === p)) imgs.push({ path: p, dataUrl: state.deck.assets[p] }); });
  $('#pickGrid').innerHTML = imgs.length ? imgs.map(f => `<button type="button" data-p="${esc(f.path)}"><img src="${esc(f.dataUrl)}" alt=""><span title="${esc(f.path)}">${esc(f.path.split('/').pop())}</span></button>`).join('') : '<p class="fine">자료에 그림이 없어요. 새 그림을 올려 주세요.</p>';
  $('#picker').showModal();
}
function setImage(path) {
  snapshot(); const s = state.deck.slides[state.cur];
  s.image = path; if (s.layout !== 'image') s.layout = 'image';
  syncAssets(); save(); renderThumbs(); renderCurrent();
}
function applyCsv() {
  const s = state.deck.slides[state.cur], lines = $('#chartCsv').value.split(/\r?\n/).map(l => l.split(/\t|,/).map(x => x.trim())).filter(r => r.some(Boolean));
  if (!lines.length) return;
  const [head, ...rows] = lines;
  s.chart = { ...(s.chart || {}), type: $('#chartType').value, unit: $('#chartUnit').value.trim(),
    labels: rows.map(r => r[0]),
    series: head.slice(1).map((name, si) => ({ name, values: rows.map(r => parseFloat(String(r[si + 1] ?? '').replace(/[^\d.\-]/g, '')) || 0) })),
    highlight: $('#chartHi').value ? +$('#chartHi').value - 1 : undefined };
  save(); renderCurrent(false);
}

/* ---------- 4. 내보내기 ---------- */
const deckOut = () => ({ ...state.deck, theme: state.theme });
function renderPreflight() {
  const d = state.deck, items = [];
  const total = d.slides.reduce((a, s) => a + (+s.seconds || 0), 0), target = minutes() * 60, offT = Math.abs(total - target) > target * 0.12;
  items.push([!offT, `총 ${Math.floor(total / 60)}분 ${total % 60}초 (목표 ${minutes()}분)${offT ? ' → 다듬기에서 "시간 맞추기"' : ''}`]);
  const miss = d.requirements.filter(r => r.covered === false);
  items.push([!miss.length, miss.length ? `요구사항 미충족: ${miss.map(r => r.item).join(', ')}` : '요구사항 항목 모두 반영']);
  const todo = d.slides.flatMap((s, i) => (JSON.stringify(s).includes('확인 필요') ? [i + 1] : []));
  items.push([!todo.length, todo.length ? `[확인 필요] 남은 장: ${todo.join(', ')}` : '[확인 필요] 표시 없음']);
  const long = d.slides.flatMap((s, i) => ((s.bullets || []).some(b => String(b).length > 50) || (s.bullets || []).length > 5 ? [i + 1] : []));
  items.push([!long.length, long.length ? `글자가 많은 장: ${long.join(', ')} → "더 짧게"` : '장별 글자량 적정']);
  const visual = d.slides.filter(s => !['bullets', 'title', 'end', 'section', 'quote'].includes(s.layout)).length;
  items.push([visual >= Math.min(3, d.slides.length - 2), `시각화된 장 ${visual}개${visual < 3 ? ' → "시각화 늘리기"' : ''}`]);
  const noImg = d.slides.flatMap((s, i) => (s.layout === 'image' && !assetFor(s.image) ? [i + 1] : []));
  items.push([!noImg.length, noImg.length ? `그림이 비어 있는 장: ${noImg.join(', ')} → 다듬기에서 "그림 고르기"` : '그림 자리 모두 채움']);
  const noNotes = d.slides.flatMap((s, i) => (!String(s.notes || '').trim() ? [i + 1] : []));
  items.push([!noNotes.length, noNotes.length ? `대본 없는 장: ${noNotes.join(', ')}` : '모든 장에 대본 있음']);
  const rh = rehearsalFor(d);
  items.push([!!rh && Math.abs(rh.total - target) <= target * 0.12, rh ? `리허설 ${Math.floor(rh.total / 60)}분 ${rh.total % 60}초 (목표 ${minutes()}분)${Math.abs(rh.total - target) > target * 0.12 ? ' → 다듬기에서 "⏱ 리허설 시간 반영"' : ''}` : '리허설 기록 없음 → 🎙 리허설로 한 번 소리 내어 연습해 보세요']);
  $('#preflight').innerHTML = items.map(([ok, t]) => `<li class="${ok ? '' : 'miss'}">${esc(t)}</li>`).join('');
}
function present(rehearse = false) {
  document.documentElement.requestFullscreen?.().catch(() => {});
  const sig = slideSig(state.deck);
  mountPlayer(document.body, deckOut(), { theme: state.theme, start: rehearse ? 0 : state.cur, hash: false, asset: assetFor, rehearse, onClose: ({ spent } = {}) => {
    const total = (spent || []).reduce((a, b) => a + b, 0);
    if (!rehearse || total < 10) return;
    state.rehearsal = { sig, spent, total };
    const over = state.deck.slides.map((s, i) => [i + 1, spent[i] - s.seconds]).filter(([, d]) => d > 8).sort((a, b) => b[1] - a[1]);
    save(); if (!$('#step3').hidden) renderThumbs(); if (!$('#step4').hidden) renderPreflight();
    toast(`리허설 ${Math.floor(total / 60)}분 ${total % 60}초 (목표 ${minutes()}분)${over.length ? ' · 오래 걸린 장: ' + over.slice(0, 3).map(([i, d]) => `${i}장 +${d}초`).join(', ') : ''}`, 7000);
  } });
}
// 리허설 기록은 같은 덱(장 제목 목록)일 때만 유효
const slideSig = d => d.slides.map(s => s.title || s.layout).join('|');
const rehearsalFor = d => (state.rehearsal && state.rehearsal.sig === slideSig(d) && state.rehearsal.spent.length === d.slides.length ? state.rehearsal : null);
function renderDeckChips() {
  const rh = state.deck && rehearsalFor(state.deck);
  $('#deckChips').innerHTML = DECK_CHIPS().map(([l], i) => `<button class="chip" data-c="${i}">${l}</button>`).join('')
    + (rh ? '<button class="chip" data-c="rh" style="border-color:var(--warn);color:var(--warn)">⏱ 리허설 시간 반영</button>' : '');
}
const rehearsalAsk = () => { const rh = rehearsalFor(state.deck); return `실제 리허설에서 장별로 걸린 시간(초)입니다: ${state.deck.slides.map((s, i) => `${i + 1}장 계획 ${s.seconds} / 실제 ${rh.spent[i]}`).join(', ')}. 총 ${rh.total}초, 목표는 ${minutes() * 60}초입니다. 실제로 오래 걸린 장은 대본(notes)과 화면 글자를 줄이고, 필요하면 장을 합쳐 목표 시간에 맞춰 주세요. seconds는 실제 말하는 속도를 반영해 다시 정해 주세요.`; };
function renderPrint() {
  const d = state.deck, opt = { theme: state.theme, asset: assetFor }, fits = measureFits(d, opt);
  $('#print').innerHTML = d.slides.map((s, i) => slideHTML(d, s, i, d.slides.length, opt)).join('');
  [...$('#print').children].forEach((el, i) => { el.style.setProperty('--fit', fits[i].fit); el.style.setProperty('--tfit', fits[i].tfit); });
}
function exportPdf() { renderPrint(); setTimeout(() => window.print(), 400); }
async function loadDemo(url = 'demo.json') {
  state.deck = normalize(await (await fetch(url)).json());
  state.type = state.deck.type || 'capstone_mid'; state.cur = 0; state.review = null; state.undo = [];
  show('step3');
}
function openSettings() { $('#apiKey').value = settings.key; $('#model').value = settings.model; $('#remember').checked = !!localStorage.getItem('ss.key'); $('#settings').showModal(); }
function syncMode() { $$('input[name=mode]').forEach(r => (r.checked = r.value === settings.mode)); $('#go').textContent = settings.mode === 'api' ? '✨ 발표자료 만들기' : '✨ 발표자료 만들기 (내 AI 채팅으로)'; }

/* ---------- 이벤트 ---------- */
renderTypes(); syncMode();
document.fonts?.ready.then(() => { if (state.deck && !$('#step3').hidden) renderCurrent(false); });
$('#types').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (b) pickType(b.dataset.t); });
$('#req').addEventListener('input', () => { const m = $('#req').value.match(/(\d+)\s*분\s*(발표|이내|내외|간)?/); if (m && +m[1] <= 90) $('#minutes').value = m[1]; });
const drop = $('#drop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); });
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#fileInput').click(); } });
$('#fileInput').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
$('#pickFolder').addEventListener('click', () => $('#folderInput').click());
$('#folderInput').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
$('#fileList').addEventListener('click', e => {
  if (e.target.id === 'clearFiles') { state.files = []; renderFiles(); return; }
  const b = e.target.closest('button[data-i]'); if (b) preview(+b.dataset.i);
});
$('#noticeBtn').addEventListener('click', () => $('#noticeInput').click());
$('#noticeInput').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const [rec] = await readOne(f.name, f);
  if (!rec.text?.trim()) { toast('공지 파일에서 글자를 찾지 못했어요 ' + (rec.err || '')); return; }
  $('#req').value = rec.text.trim().slice(0, 5000); state.lastPreset = '';
  $('#req').dispatchEvent(new Event('input')); toast('공지 내용을 불러왔어요. 필요 없는 부분은 지워도 돼요');
});
$('#theme').addEventListener('change', e => (state.theme = e.target.value));
$$('input[name=mode]').forEach(r => r.addEventListener('change', () => { settings.mode = r.value; syncMode(); if (r.value === 'api' && !settings.key) openSettings(); }));
$('#go').addEventListener('click', generate);
$('#retry').addEventListener('click', generate);
$('#cancel').addEventListener('click', () => { state.abort?.abort(); show('step1'); });
$('#demo').addEventListener('click', () => loadDemo());
$('#openProject').addEventListener('click', () => $('#projectInput').click());
$('#projectInput').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const v = JSON.parse(await f.text()), deck = v.deck || v;
    state.deck = normalize(deck); state.theme = v.theme || deck.theme || 'clean'; state.type = v.type || deck.type || 'auto';
    if (v.minutes) $('#minutes').value = v.minutes; state.cur = 0; state.undo = []; show('step3');
  } catch (err) { toast('프로젝트 파일을 읽지 못했어요: ' + err.message, 5000); }
});
$$('[data-back]').forEach(b => b.addEventListener('click', () => show(b.dataset.back === '1' ? 'step1' : 'step3')));
$('#thumbs').addEventListener('click', e => { const li = e.target.closest('li'); if (li) { state.cur = +li.dataset.i; renderCurrent(); } });
$('#theme2').addEventListener('change', e => { state.theme = e.target.value; save(); renderCurrent(); });
$('#replay').addEventListener('click', () => play($('#slideWrap .slide')));
$('#presentNow').addEventListener('click', () => present());
$('#rehearse').addEventListener('click', () => present(true));
$('#reviewBtn').addEventListener('click', e => review(e.currentTarget));
$('#undo').addEventListener('click', undo);
$('#slideWrap').addEventListener('focusin', e => { if (e.target.dataset.k) snapshot(); });
$('#slideWrap').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  setPath(state.deck.slides[state.cur], k, e.target.innerText.trim()); save();
  if (k === 'title') { const sp = $(`#thumbs li[data-i="${state.cur}"] span`); if (sp) sp.textContent = e.target.innerText.trim(); }
});
$('#slideChips').innerHTML = SLIDE_CHIPS.map(([l], i) => `<button class="chip" data-c="${i}">${l}</button>`).join('');
$('#slideChips').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) redoSlide(SLIDE_CHIPS[+b.dataset.c][1], b); });
$('#deckChips').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; reviseDeck(b.dataset.c === 'rh' ? rehearsalAsk() : DECK_CHIPS()[+b.dataset.c][1], b); });
$('#deckGo').addEventListener('click', e => reviseDeck($('#deckAsk').value, e.currentTarget));
$('#deckAsk').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) reviseDeck($('#deckAsk').value, $('#deckGo')); });
$('#redo').addEventListener('click', () => redoSlide($('#redoText').value));
$('#redoText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) redoSlide($('#redoText').value); });
$('.ed-head').addEventListener('click', e => {
  const op = e.target.closest('[data-op]')?.dataset.op; if (!op) return;
  const S = state.deck.slides, i = state.cur;
  if (op === 'del' && S.length <= 1) return;
  if ((op === 'up' && i === 0) || (op === 'down' && i === S.length - 1)) return;
  snapshot();
  if (op === 'up') { [S[i - 1], S[i]] = [S[i], S[i - 1]]; state.cur--; }
  else if (op === 'down') { [S[i + 1], S[i]] = [S[i], S[i + 1]]; state.cur++; }
  else if (op === 'dup') { S.splice(i + 1, 0, structuredClone(S[i])); state.cur++; }
  else if (op === 'add') { S.splice(i + 1, 0, { layout: 'bullets', kicker: S[i].kicker || '', title: '새 슬라이드 제목', bullets: ['내용을 클릭해서 고치거나, 아래 "이 장" 버튼으로 AI에게 맡기세요'], notes: '', seconds: 30, sources: [] }); state.cur++; }
  else if (op === 'del') { S.splice(i, 1); state.cur = Math.min(i, S.length - 1); toast('삭제했어요 (↶로 되돌리기)'); }
  save(); renderThumbs(); renderCurrent();
});
$('#notes').addEventListener('focus', snapshot);
$('#notes').addEventListener('input', e => { state.deck.slides[state.cur].notes = e.target.value; save(); });
$('#seconds').addEventListener('input', e => { state.deck.slides[state.cur].seconds = Math.max(5, +e.target.value || 30); save(); renderThumbs(); });
$('#build').addEventListener('change', e => { state.deck.slides[state.cur].build = e.target.checked; save(); });
$('#pickImage').addEventListener('click', openPicker);
$('#clearImage').addEventListener('click', () => { snapshot(); state.deck.slides[state.cur].image = ''; syncAssets(); save(); renderCurrent(false); });
$('#caption').addEventListener('input', e => { state.deck.slides[state.cur].caption = e.target.value; save(); renderCurrent(false); });
$('#pickGrid').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { $('#picker').close(); setImage(b.dataset.p); } });
$('#pickUpload').addEventListener('click', () => $('#pickInput').click());
$('#pickInput').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const rec = { path: `올린 그림/${f.name}`, kind: 'image', size: f.size, ...(await shrinkImage(f)) };
  state.files.push(rec); $('#picker').close(); setImage(rec.path);
});
let csvT;
['chartCsv', 'chartUnit', 'chartHi'].forEach(id => $('#' + id).addEventListener('input', () => { clearTimeout(csvT); csvT = setTimeout(applyCsv, 350); }));
$('#chartType').addEventListener('change', () => { applyCsv(); play($('#slideWrap .slide')); });
$('#chartCsv').addEventListener('focus', snapshot);
$('#reviewBox').addEventListener('click', e => {
  const b = e.target.closest('[data-fix]');
  if (b) {
    const it = state.review.items[+b.dataset.fix];
    state.cur = Math.min(state.deck.slides.length - 1, Math.max(0, (+it.slide || 1) - 1)); renderCurrent();
    redoSlide(it.fix, b).then(() => { it.done = true; renderReview(); });
  }
  if (e.target.id === 'qaToNotes') {
    snapshot(); const last = state.deck.slides.at(-1);
    last.notes = `${last.notes || ''}\n\n[예상 질문]\n${state.review.questions.map((q, i) => `${i + 1}. ${q.q}\n   → ${q.a}`).join('\n')}`.trim();
    save(); toast('마지막 장 대본에 넣었어요');
  }
});
$('#toExport').addEventListener('click', () => show('step4'));
$('#exHtml').addEventListener('click', e => busy(e.currentTarget, '만드는 중…', () => { syncAssets(); return exportHtml(deckOut(), state.theme); }));
$('#exPresent').addEventListener('click', () => present());
$('#exRehearse').addEventListener('click', () => present(true));
$('#exPptx').addEventListener('click', e => busy(e.currentTarget, '만드는 중…', async () => { await document.fonts?.ready; return exportPptx(deckOut(), state.theme, assetFor, measureFits(deckOut(), { theme: state.theme, asset: assetFor })); }));
$('#exPdf').addEventListener('click', exportPdf);
$('#exScript').addEventListener('click', () => exportScript(state.deck));
$('#exJson').addEventListener('click', () => { syncAssets(); download(fname(state.deck, 'json'), new Blob([JSON.stringify({ deck: state.deck, theme: state.theme, type: state.type, minutes: minutes() }, null, 1)], { type: 'application/json' })); });
addEventListener('resize', () => fit($('#slideWrap')));
addEventListener('keydown', e => {
  if ($('#step3').hidden || document.querySelector('.player') || document.querySelector('dialog[open]')) return;
  if (e.target.closest('[contenteditable],input,textarea,select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { state.cur = Math.min(state.cur + 1, state.deck.slides.length - 1); renderCurrent(); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { state.cur = Math.max(state.cur - 1, 0); renderCurrent(); }
});
$('#openSettings').addEventListener('click', openSettings);
$('#settings').addEventListener('close', () => {
  const k = $('#apiKey').value.trim();
  sessionStorage.setItem('ss.key', k);
  if ($('#remember').checked) localStorage.setItem('ss.key', k); else localStorage.removeItem('ss.key');
  localStorage.setItem('ss.model', $('#model').value);
  syncMode();
});

// 이어서 하기 / 테스트용 URL (?demo, ?demo=3, ?demo=export, ?demo=print, ?demo=present, ?selftest)
const qs = new URLSearchParams(location.search);
if (qs.has('debug')) addEventListener('error', e => (document.body.dataset.err = (document.body.dataset.err || '') + e.message + '|'));
if (qs.has('demo')) {
  if (qs.get('theme')) state.theme = qs.get('theme');
  const deckUrl = /^[\w\-/]+\.json$/.test(qs.get('deck') || '') ? qs.get('deck') : 'demo.json'; // 같은 사이트의 JSON만
  loadDemo(deckUrl).then(() => {
    const v = qs.get('demo');
    if (v === 'export') show('step4');
    else if (v === 'print') { renderPrint(); document.body.classList.add('printview'); }
    else if (v === 'present') mountPlayer(document.body, deckOut(), { theme: state.theme, start: +(qs.get('at') || 0), hash: false, asset: assetFor });
    else if (/^\d+$/.test(v)) { state.cur = +v; renderCurrent(); }
  });
} else if (qs.has('selftest')) {
  import('./test/selftest.js').then(m => m.run({ state, readInputs, AI, normalize, deckOut, assetFor, show }));
} else {
  try {
    const v = JSON.parse(localStorage.getItem('ss.v26'));
    if (v?.deck?.slides?.length) {
      const b = document.createElement('button'); b.className = 'ghost'; b.textContent = `↩ 이어서 하기: ${v.deck.title || '지난 덱'}`;
      b.onclick = () => { state.deck = v.deck; state.theme = v.theme || 'clean'; state.type = v.type || 'auto'; if (v.minutes) $('#minutes').value = v.minutes; if (v.req) $('#req').value = v.req; if (v.team) $('#team').value = v.team; state.rehearsal = v.rehearsal || null; state.cur = 0; show('step3'); };
      $('.actions').prepend(b);
    }
  } catch {}
}
