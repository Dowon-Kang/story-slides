// STORY → SLIDES v27: 자료 + 형식 → (고스트 덱 합의) → AI 설계 → 다듬기(브랜드·검토·버전·리허설) → 발표·내보내기
import { slideHTML, play, mountPlayer, esc, LAYOUTS, autofit, measureFits, brandColors, THEME_BASE, today } from './deck-runtime.js';
import { readInputs, readOne, KIND_ICON, shrinkImage } from './ingest.js';
import * as AI from './ai.js';
import { exportHtml, exportPptx, exportScript, download, fname } from './export.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const THEMES = { clean: 'Clean', midnight: 'Midnight', paper: 'Paper' };
const LAYOUT_KO = { title: '표지', agenda: '목차', summary: '요약', section: '구분', bullets: '목록', 'two-col': '비교', cards: '카드', flow: '흐름도', metrics: '수치', stat: '큰 숫자', chart: '차트', matrix: '2×2', timeline: '일정', gantt: '간트', image: '그림', table: '표', team: '팀', quote: '인용', refs: '참고문헌', end: '마무리' };
const TYPE_GROUPS = [['학교', ['capstone_mid', 'capstone_final', 'thesis', 'paper', 'lab', 'class', 'portfolio']], ['회사', ['report', 'pitch']], ['', ['auto']]];
const EXAMPLE_REQ = '- 발표시간: 팀별 5분 발표 + 5분 질의응답\n- 발표내용: 주제선정 이유, 관련연구, 전체시스템 구성, 현재까지의 구현결과, 향후 캡디2 연계사항';

const state = { files: [], deck: null, cur: 0, theme: 'clean', type: 'auto', style: 'present', review: null, abort: null, undo: [], lastPreset: '', rehearsal: null, outline: null, queue: [], overflow: new Set(), styleTouched: false, outlineTouched: false, redo: [], lastAnswer: '', busy: false, deckRev: 0, snapArmed: false };
const settings = {
  get key() { return sessionStorage.getItem('ss.key') || localStorage.getItem('ss.key') || ''; },
  get model() { return localStorage.getItem('ss.model') || 'claude-sonnet-5-5'; },
  get mode() { return localStorage.getItem('ss.mode') || (this.key ? 'api' : 'chat'); },
  set mode(v) { localStorage.setItem('ss.mode', v); },
};
const minutes = () => Math.max(1, +$('#minutes').value || 5);
const fitCache = new Map(); // 장별 맞춤 결과 (글자·레이아웃이 같으면 다시 재지 않음)
const fitsAll = d => measureFits(d, { theme: state.theme, asset: assetFor }, fitCache);
const abortErr = () => Object.assign(new Error('취소했어요'), { name: 'AbortError' });

/* ---------- 공통 ---------- */
function toast(msg, ms = 2800) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), ms); }
function show(id) {
  $$('.view').forEach(v => (v.hidden = v.id !== id));
  $('#actionBar').hidden = id !== 'step1';
  const n = { step1: 1, step2: 2, stepOutline: 2, step3: 3, step4: 4 }[id];
  $$('.steps button').forEach(b => {
    const k = +b.dataset.step;
    b.className = k === n ? 'on' : k < n ? 'done' : '';
    b.disabled = !(k === 1 || (k === 2 && state.outline) || (k >= 3 && state.deck));
    if (k === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  if (id === 'step3') renderEditor();
  if (id === 'step4') renderPreflight();
  if (id === 'stepOutline') renderOutline();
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
const deckJSON = d => JSON.stringify({ ...d, assets: undefined });
function snapshot() {
  const j = deckJSON(state.deck);
  if (state.undo.at(-1) === j) return;
  state.undo.push(j); if (state.undo.length > 60) state.undo.shift(); state.redo = []; syncUndo();
}
const withAssets = j => { const d = JSON.parse(j); d.assets = state.deck.assets; return d; };
function syncUndo() { $('#undo').disabled = !state.undo.length; $('#redoBtn').disabled = !state.redo.length; }
function undo() {
  const v = state.undo.pop(); if (!v) return;
  state.redo.push(deckJSON(state.deck));
  state.deck = withAssets(v); state.cur = Math.min(state.cur, state.deck.slides.length - 1);
  save(); renderEditor(); toast('되돌렸어요');
}
function redo() {
  const v = state.redo.pop(); if (!v) return;
  state.undo.push(deckJSON(state.deck));
  state.deck = withAssets(v); state.cur = Math.min(state.cur, state.deck.slides.length - 1);
  save(); renderEditor(); toast('다시 실행했어요');
}
const idb = (() => {
  let dbp = null;
  const open = () => (dbp ||= new Promise((res, rej) => { const r = indexedDB.open('story-slides', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => rej(t.error || new Error('저장 실패')); }); };
  return { get: k => tx('readonly', st => st.get(k)), set: (k, v) => tx('readwrite', st => st.put(v, k)) };
})();
let saveT = null;
function save() { if (!state.deck) return; state.deckRev++; clearTimeout(saveT); saveT = setTimeout(saveNow, 400); }
async function saveNow() {
  if (!state.deck) return;
  const v = { deck: state.deck, theme: state.theme, type: state.type, minutes: minutes(), req: $('#req').value, team: $('#team').value, rehearsal: state.rehearsal, at: Date.now() };
  const el = $('#saved');
  try {
    await idb.set('autosave', v);
    if (el) { el.textContent = '✓ 자동 저장됨'; el.title = new Date().toLocaleTimeString('ko-KR'); el.classList.remove('bad'); }
  } catch {
    if (el) { el.textContent = '⚠ 저장 실패'; el.classList.add('bad'); }
    if (!state.saveWarned) { state.saveWarned = true; toast('브라우저에 저장하지 못했어요. 💾 프로젝트 파일(.json)로 저장해 두세요', 8000); }
  }
}
// 다른 덱을 열기 전에 지금 자동 저장된 덱을 버전으로 보관 (예시 덱을 열어도 작업이 사라지지 않게)
async function archiveAutosave() {
  try {
    const v = await idb.get('autosave');
    if (!v?.deck?.slides?.length || v.archived || v.deck.demo) return;
    await pushVersion({ name: `자동 보관 · ${String(v.deck.title || '덱').slice(0, 24)}`, at: v.at || Date.now(), n: v.deck.slides.length, deck: v.deck });
    await idb.set('autosave', { ...v, archived: true });
  } catch {}
}
function resetDeckState() { state.cur = 0; state.review = null; state.undo = []; state.redo = []; state.queue = []; }
// 마지막에 고른 형식·시간·팀·디자인을 기억
function savePrefs() { try { localStorage.setItem('ss.prefs', JSON.stringify({ type: state.type, style: state.style, minutes: $('#minutes').value, team: $('#team').value, theme: $('#theme').value, outlineFirst: $('#outlineFirst').checked, styleTouched: state.styleTouched, outlineTouched: state.outlineTouched })); } catch {} }
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem('ss.prefs')); if (!p) return;
    if (AI.TYPES[p.type]) state.type = p.type;
    state.style = p.style === 'report' ? 'report' : 'present'; $$('input[name=style]').forEach(r => (r.checked = r.value === state.style));
    if (p.minutes) $('#minutes').value = p.minutes; if (p.team) $('#team').value = p.team;
    if (THEMES[p.theme]) { $('#theme').value = p.theme; state.theme = p.theme; }
    $('#outlineFirst').checked = !!p.outlineFirst; state.styleTouched = !!p.styleTouched; state.outlineTouched = !!p.outlineTouched;
  } catch {}
}
function normalize(deck) {
  if (!deck || !Array.isArray(deck.slides)) throw new Error('slides가 없는 답이에요');
  const arr = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
  deck.slides = deck.slides.filter(s => s && typeof s === 'object').map(s => {
    const o = { notes: '', ...s, layout: LAYOUTS.includes(s.layout) ? s.layout : 'bullets', seconds: Math.max(5, Math.round(+s.seconds || 40)) };
    o.bullets = arr(s.bullets).map(String); o.sources = arr(s.sources).map(String);
    ['steps', 'metrics', 'timeline', 'cards', 'team'].forEach(k => { if (k in o) o[k] = arr(o[k]).filter(x => x && typeof x === 'object'); });
    ['left', 'right'].forEach(k => { if (o[k] && typeof o[k] === 'object') o[k].items = arr(o[k].items).map(String); });
    if (typeof o.notes !== 'string') o.notes = String(o.notes ?? '');
    o.id ||= 's' + Math.random().toString(36).slice(2, 9);
    return o;
  });
  if (!deck.slides.length) throw new Error('슬라이드가 비어 있어요');
  deck.requirements = Array.isArray(deck.requirements) ? deck.requirements : [];
  deck.gaps = Array.isArray(deck.gaps) ? deck.gaps.map(String) : [];
  deck.gapsDone = Array.isArray(deck.gapsDone) ? deck.gapsDone : [];
  deck.team ||= $('#team').value;
  return deck;
}
const defaultBrand = () => { try { return { nav: true, sources: true, ...(JSON.parse(localStorage.getItem('ss.brand')) || {}), date: today() }; } catch { return { nav: true, sources: true, date: today() }; } };

/* ---------- 1. 자료와 형식 ---------- */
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
const sources = () => AI.buildSources(state.files);
function renderFiles() {
  const f = state.files, used = f.filter(x => x.kind !== 'skip');
  const cnt = k => used.filter(x => x.kind === k).length;
  const src = sources();
  $('#fileSummary').hidden = !f.length;
  $('#fileSummary').innerHTML = `읽은 파일 <b>${used.length}</b>개 · 문서 ${cnt('doc')} · 데이터 ${cnt('data')} · 코드 ${cnt('code')} · 그림 ${cnt('image')}${used.some(x => x.from) ? ` (문서 속 그림 ${used.filter(x => x.from).length})` : ''}`
    + ` · 글자 ${src.total.toLocaleString()}자${src.summarized.length ? ` → AI에는 ${src.chars.toLocaleString()}자 (큰 파일 ${src.summarized.length}개는 앞부분과 구조 요약)` : ' 전부 AI에 전달'}`
    + (f.some(x => x.err) ? ` · <span style="color:var(--warn)">못 읽은 파일 ${f.filter(x => x.err).length}개 (눌러서 이유 확인)</span>` : '');
  $('#fileList').innerHTML = f.map((x, i) => `<button type="button" data-i="${i}" class="${x.kind === 'skip' ? 'skip' : ''} ${x.from ? 'sub' : ''}" title="${esc(x.err || '눌러서 읽은 내용 보기')}">${KIND_ICON[x.kind]} ${esc(x.path)}</button>`).join('')
    + (f.length ? ' <button type="button" id="clearFiles">✕ 모두 비우기</button>' : '');
  renderSummary();
}
function renderSummary() {
  const n = state.files.filter(x => x.kind !== 'skip').length, t = AI.TYPES[state.type];
  $('#actionSummary').innerHTML = (n || $('#req').value.trim())
    ? `<b>${n ? `자료 ${n}개` : '자료 없음'}</b> · ${esc(t?.name || '자동 판단')} · ${minutes()}분 · ${state.style === 'report' ? '보고서용' : '발표용'}${$('#outlineFirst').checked ? ' · 목차 먼저' : ''} · ${settings.mode === 'api' ? 'API 자동' : '내 AI 채팅'}`
    : '자료를 넣거나 공지를 붙여 넣으세요';
}
function preview(i) {
  const f = state.files[i]; if (!f) return;
  $('#pvTitle').textContent = `${KIND_ICON[f.kind]} ${f.path}`;
  const pre = $('#pvBody');
  if (f.kind === 'image') pre.innerHTML = `<img src="${esc(f.dataUrl)}" style="max-width:100%" alt="">`;
  else pre.textContent = f.err ? `⚠ ${f.err}` : `${(f.text || '').length.toLocaleString()}자 읽음\n\n${(f.text || '').slice(0, 6000)}${(f.text || '').length > 6000 ? '\n…' : ''}`;
  $('#preview').showModal();
}
function renderTypes() {
  $('#types').innerHTML = TYPE_GROUPS.map(([g, keys]) => `<div class="type-group"><span>${g}</span><div class="types">${keys.map(k => { const t = AI.TYPES[k]; return `<button type="button" data-t="${k}" aria-pressed="${k === state.type}"><b>${t.icon} ${t.name}</b><span>${t.desc || `${t.minutes}분 · ${t.flow.slice(0, 3).map(f => f[0]).join('·')}…`}</span></button>`; }).join('')}</div></div>`).join('');
}
function setStyle(v) { state.style = v; $$('input[name=style]').forEach(r => (r.checked = r.value === v)); }
function pickType(k) {
  state.type = k; renderTypes();
  const t = AI.TYPES[k], req = $('#req'), replace = !req.value.trim() || req.value === state.lastPreset;
  if (t.req && replace) { req.value = t.req; state.lastPreset = t.req; }
  if (t.minutes && replace) $('#minutes').value = t.minutes;
  if (!state.styleTouched) setStyle(k === 'report' ? 'report' : 'present');
  if (!state.outlineTouched) $('#outlineFirst').checked = state.style === 'report' || minutes() >= 10;
  renderSummary(); savePrefs();
}

/* ---------- AI 실행: API 또는 내 채팅(복사·붙여넣기). 결과는 항상 {data, repaired} ---------- */
async function runAI(o) {
  if (settings.mode === 'api') {
    if (!settings.key) { openSettings(); throw new Error('API 키를 먼저 넣어 주세요 (또는 "내 Claude·ChatGPT로" 선택)'); }
    state.abort = new AbortController();
    try {
      const text = await AI.callClaude({ key: settings.key, model: settings.model, system: o.system, content: o.content, maxTokens: o.maxTokens, onText: o.onText, signal: state.abort.signal });
      const data = AI.parseJson(text); o.validate?.(data);
      return { data, repaired: AI.parseJson.lastRepaired };
    } catch (e) {
      if (e.partial) { try { const data = AI.parseJson(e.partial); o.validate?.(data); return { data, repaired: true }; } catch {} }
      throw e;
    }
  }
  return relay(o);
}
function relay(o) {
  return new Promise((resolve, reject) => {
    const d = $('#relay'), text = AI.relayText(o.system, o.content, o.images || []), images = o.images || [];
    $('#relayTitle').textContent = o.title;
    $('#relaySize').textContent = `${text.length.toLocaleString()}자`;
    $('#relayImages').textContent = images.length ? `그림 ${images.length}장(${images.slice(0, 3).map(i => i.path.split(/[/#]/).pop()).join(', ')}${images.length > 3 ? ' …' : ''})을 채팅에 같이 첨부하면 슬라이드에 그림을 넣어 줘요.` : '';
    $('#relayZip').hidden = !images.length;
    $('#relayTip').textContent = o.chatTip || '';
    $('#relayPaste').value = ''; $('#relayErr').hidden = true;
    const copy = async () => { try { await navigator.clipboard.writeText(text); return true; } catch { toast('복사가 막혔어요. 파일로 받기를 써 주세요'); return false; } };
    $('#relayCopy').onclick = async () => { if (await copy()) toast('복사했어요. AI 채팅에 붙여 넣으세요'); };
    const openChat = async url => { const ok = await copy(); window.open(url, '_blank', 'noopener'); if (ok) toast('복사했어요. 열린 채팅에 붙여 넣고, 답을 복사해서 이 탭으로 돌아오세요', 6000); };
    $('#relayClaude').onclick = () => openChat('https://claude.ai/new');
    $('#relayGpt').onclick = () => openChat('https://chatgpt.com/');
    // 답을 복사하고 이 탭으로 돌아오면 클립보드에서 알아서 불러옴 (지시문 자체나 이미 불러온 답은 무시)
    const onFocus = async () => {
      if (!d.open || $('#relayPaste').value.trim()) return;
      let t = ''; try { t = await navigator.clipboard.readText(); } catch { return; }
      if (!t || t === text || t === state.lastAnswer || !t.includes('{') || looksLikePrompt(t)) return;
      try { const data = AI.parseJson(t); o.validate?.(data); $('#relayPaste').value = t; state.lastAnswer = t; toast('복사한 답을 찾아서 불러왔어요'); finish({ data, repaired: AI.parseJson.lastRepaired }); } catch {}
    };
    addEventListener('focus', onFocus);
    $('#relayFile').onclick = () => download(`${o.title.replace(/\s+/g, '_')}_지시문.md`, new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    $('#relayZip').onclick = async () => {
      const z = new JSZip();
      images.forEach((im, i) => z.file(`${String(i + 1).padStart(2, '0')}_${im.path.split(/[/#]/).pop().replace(/\.\w+$/, '')}.jpg`, im.dataUrl.split(',')[1], { base64: true }));
      download('첨부용_그림.zip', await z.generateAsync({ type: 'blob' })); toast('압축을 풀어 그림 파일을 채팅에 끌어다 놓으세요', 5000);
    };
    const fail = msg => { $('#relayErr').textContent = msg; $('#relayErr').hidden = false; };
    const finish = res => { removeEventListener('focus', onFocus); d.onclose = null; d.close(); res ? resolve(res) : reject(abortErr()); };
    $('#relayOk').onclick = async () => {
      let t = $('#relayPaste').value;
      if (!t.trim()) {
        try { t = await navigator.clipboard.readText(); $('#relayPaste').value = t; } catch { fail('클립보드 읽기가 막혔어요. 위 칸에 AI의 답을 붙여 넣어 주세요'); return; }
        if (!t.trim()) { fail('클립보드가 비어 있어요. 채팅에서 AI의 답을 복사해 주세요'); return; }
      }
      if (t === text || looksLikePrompt(t)) { fail('붙여 넣은 것은 AI에게 보낼 지시문이에요. 채팅에서 AI의 답을 복사해 주세요'); return; }
      try { const data = AI.parseJson(t); o.validate?.(data); state.lastAnswer = t; finish({ data, repaired: AI.parseJson.lastRepaired }); }
      catch (e) { fail(e.message); } // 실패해도 창과 붙여 넣은 답은 그대로
    };
    $('#relayCancel').onclick = () => finish(null);
    $('#relayX').onclick = () => finish(null);
    d.onclose = () => { removeEventListener('focus', onFocus); reject(abortErr()); };
    d.showModal();
  });
}
async function busy(btn, label, fn) {
  if (state.busy) { toast('앞의 AI 작업이 끝나면 다시 눌러 주세요'); return; }
  state.busy = true;
  const old = btn?.innerHTML; if (btn) { btn.disabled = true; btn.textContent = label; }
  try { return await fn(); }
  catch (e) { if (e.name !== 'AbortError') toast('실패: ' + e.message, 6000); }
  finally { state.busy = false; if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}
const looksLikePrompt = t => /"layout": "title \| agenda/.test(typeof t === 'string' ? t : JSON.stringify(t));
const needSlides = d => { if (looksLikePrompt(d)) throw new Error('붙여 넣은 것은 AI에게 보낼 지시문이에요. AI의 답을 복사해 주세요'); if (!Array.isArray(d?.slides) || !d.slides.length) throw new Error('슬라이드(slides)가 없는 답이에요. 덱 전체 JSON을 붙여 넣어 주세요'); };

/* ---------- 2. 생성: (고스트 덱) → 본문 ---------- */
function log(msg) { $('#progLog').insertAdjacentHTML('beforeend', `<li>${esc(msg)}</li>`); }
function genOpts(outline) { return { req: $('#req').value.trim(), minutes: minutes(), team: $('#team').value, typeKey: state.type, outline }; }
function startProgress(src, what) {
  if (settings.mode !== 'api') return () => {};
  show('step2'); $('#progLog').innerHTML = ''; $('#retry').hidden = true; $('.spinner').hidden = false; $('#progLive').textContent = '';
  $('#progTitle').textContent = 'AI가 자료를 읽는 중…';
  log(`${what}: 자료 ${state.files.filter(f => f.kind !== 'skip').length}개 · 글자 ${src.chars.toLocaleString()}자 · 그림 ${src.images.length}장을 ${settings.model}에 보냄`);
  const t0 = Date.now();
  return t => {
    const n = (t.match(/"layout"\s*:/g) || []).length, titles = [...t.matchAll(/"title"\s*:\s*"((?:[^"\\]|\\.){0,80})"/g)];
    $('#progTitle').textContent = n ? `${what === '목차' ? '목차' : '슬라이드'} ${n}장째 작성 중…` : t.includes('"requirements"') ? '요구사항과 목차를 맞추는 중…' : t.includes('"facts"') ? '자료에서 핵심 사실·수치를 뽑는 중…' : '자료를 읽는 중…';
    $('#progLive').textContent = `${Math.round((Date.now() - t0) / 1000)}초${titles.length ? ' · “' + titles.at(-1)[1] + '”' : ''}`;
  };
}
function progressFail(e, retry) {
  if (e.name === 'AbortError') { show('step1'); return; }
  if (settings.mode !== 'api') { toast('실패: ' + e.message, 6000); return; }
  $('.spinner').hidden = true; $('#progTitle').textContent = '실패했어요'; log('⚠ ' + e.message); $('#retry').hidden = false; $('#retry').onclick = retry;
}
async function generate() {
  if (!state.files.length && !$('#req').value.trim()) { toast('자료를 넣거나 과제 공지·보고 요청을 적어 주세요'); return; }
  if (settings.mode === 'api' && !settings.key) { openSettings(); toast('API 키를 넣거나 "내 Claude·ChatGPT로"를 고르세요'); return; }
  return $('#outlineFirst').checked ? makeOutline() : makeDeck(null);
}
async function makeOutline() {
  const src = sources(), onText = startProgress(src, '목차');
  try {
    const { data } = await runAI({ title: '목차·헤드라인 만들기', system: AI.outlineSystem(state.type, state.style), content: AI.genUser(src, genOpts()), images: src.images, maxTokens: 8000, onText,
      validate: d => { if (!Array.isArray(d?.outline) || !d.outline.length) throw new Error('목차(outline)가 없는 답이에요'); } });
    data.outline = data.outline.map(r => ({ kicker: '', title: '', layout: 'bullets', seconds: 40, points: [], ...r, layout: LAYOUTS.includes(r.layout) ? r.layout : 'bullets' }));
    state.outline = data; show('stepOutline');
  } catch (e) { progressFail(e, makeOutline); }
}
async function makeDeck(outline) {
  const src = sources(), onText = startProgress(src, '본문');
  try {
    const { data, repaired } = await runAI({ title: outline ? '본문 만들기 (승인한 목차대로)' : '발표자료 만들기', system: AI.genSystem(state.type, state.style), content: AI.genUser(src, genOpts(outline)), images: src.images, onText, validate: needSlides, chatTip: outline ? '목차를 만든 그 대화에 이어서 붙여 넣으면 더 정확해요.' : '' });
    const deck = normalize(data);
    if (repaired) deck.gaps.unshift('AI 답이 중간에 끊겨 뒤쪽 장이 빠졌을 수 있어요. 덱 전체에 "빠진 장을 이어서 채워 주세요"라고 요청하세요');
    if (!deck.requirements.length && state.outline?.requirements) deck.requirements = state.outline.requirements;
    deck.style = state.style; deck.brand = { ...defaultBrand(), ...(deck.brand || {}) };
    if (state.type === 'auto' && AI.TYPES[deck.type]) state.type = deck.type;
    await archiveAutosave();
    state.deck = deck; resetDeckState();
    syncAssets(); save(); show('step3');
    toast(`${deck.slides.length}장 완성. 왼쪽 체크리스트와 "채워야 할 것"부터 확인하세요`, 5000);
  } catch (e) { progressFail(e, () => makeDeck(outline)); }
}

/* ---------- 2.5 고스트 덱 편집 ---------- */
function renderOutline() {
  const o = state.outline; if (!o) return show('step1');
  const rows = o.outline, total = rows.reduce((a, r) => a + (+r.seconds || 0), 0);
  $('#olTime').textContent = `${rows.length}장 · ${Math.floor(total / 60)}분 ${total % 60}초 / 목표 ${minutes()}분`;
  $('#olReq').innerHTML = (o.requirements || []).length ? '요구사항: ' + o.requirements.map(r => `<span style="color:${r.covered === false ? 'var(--warn)' : 'var(--ok)'}">${r.covered === false ? '!' : '✓'} ${esc(r.item)}</span>`).join(' · ') : '';
  $('#olRows').innerHTML = rows.map((r, i) => `<li class="ol-row" data-i="${i}">
    <span class="no">${i + 1}</span>
    <input data-f="kicker" value="${esc(r.kicker || '')}" aria-label="${i + 1}장 섹션" placeholder="섹션">
    <input data-f="title" value="${esc(r.title || '')}" aria-label="${i + 1}장 헤드라인" placeholder="헤드라인(결론 문장)">
    <select data-f="layout" aria-label="${i + 1}장 레이아웃">${LAYOUTS.map(l => `<option value="${l}" ${l === r.layout ? 'selected' : ''}>${LAYOUT_KO[l]}</option>`).join('')}</select>
    <input data-f="seconds" type="number" min="5" value="${esc(r.seconds || 40)}" aria-label="${i + 1}장 시간(초)">
    <span class="ops"><button class="icon" data-o="up" aria-label="위로">↑</button><button class="icon" data-o="down" aria-label="아래로">↓</button><button class="icon" data-o="del" aria-label="삭제">✕</button></span>
    ${r.points?.length ? `<span class="pts">${r.points.map(esc).join(' · ')}</span>` : ''}</li>`).join('');
}

/* ---------- 3. 다듬기 ---------- */
function renderEditor() {
  const d = state.deck; if (!d) return show('step1');
  if (!$('#layoutSel').options.length) $('#layoutSel').innerHTML = LAYOUTS.map(l => `<option value="${l}">${LAYOUT_KO[l]}</option>`).join('');
  syncUndo();
  d.gapsDone ||= []; d.requirements ||= []; d.gaps ||= [];
  $('#theme2').innerHTML = Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${k === state.theme ? 'selected' : ''}>디자인: ${v}</option>`).join('');
  renderReqBox(); renderThumbs(); renderReview(); renderCurrent(); renderQueue();
}
function renderReqBox() {
  const d = state.deck, ok = d.requirements.filter(r => r.covered !== false).length, open = d.gaps.filter((_, i) => !d.gapsDone.includes(i)).length;
  const todo = d.slides.flatMap((s, i) => (JSON.stringify(s).includes('확인 필요') ? [i] : []));
  $('#reqSum').textContent = `요구사항 ${ok}/${d.requirements.length} 반영${open ? ` · 채울 것 ${open}` : ''}`;
  $('#reqCheck').innerHTML = d.requirements.map(r => `<li class="${r.covered === false ? 'miss' : ''}">${esc(r.item)} <small>${r.slides?.length ? '→ ' + esc(r.slides.join(', ')) + '장' : ''}${r.note ? ' · ' + esc(r.note) : ''}</small></li>`).join('') || '<li>요구사항 없음 (형식 구성 기준)</li>';
  $('#gaps').innerHTML = (d.gaps.length || todo.length) ? `<div class="gap-box"><b>채워야 할 것</b>${d.gaps.map((g, i) => `<label class="${d.gapsDone.includes(i) ? 'done' : ''}"><input type="checkbox" data-g="${i}" ${d.gapsDone.includes(i) ? 'checked' : ''}><span>${esc(g)}</span></label>`).join('')}${todo.length ? `<div class="todo-links">[확인 필요] 남은 장: ${todo.map(i => `<button data-go="${i}">${i + 1}장</button>`).join('')}</div>` : ''}</div>` : '';
}
function renderThumbs() {
  const d = state.deck, total = d.slides.reduce((a, s) => a + (+s.seconds || 0), 0), rh = rehearsalFor(d);
  $('#timeSum').textContent = `· ${d.slides.length}장 · ${Math.floor(total / 60)}분 ${total % 60}초 / 목표 ${minutes()}분${rh ? ` · 리허설 ${Math.floor(rh.total / 60)}분 ${rh.total % 60}초` : ''}`;
  const opt = { theme: state.theme, asset: assetFor };
  $('#thumbs').innerHTML = d.slides.map((s, i) => `<li class="${i === state.cur ? 'on' : ''}" data-i="${i}" draggable="true"><button type="button" aria-label="${i + 1}장 ${esc(LAYOUT_KO[s.layout] || s.layout)}: ${esc(s.title || '')}"><span class="th-no">${i + 1}</span><span class="th-img">${slideHTML(d, s, i, d.slides.length, opt)}</span><span class="th-meta"><span>${esc(s.title || (s.layout === 'title' ? d.title : LAYOUT_KO[s.layout] || ''))}</span><small${rh && rh.spent[i] - s.seconds > Math.max(8, s.seconds * 0.2) ? ' class="late"' : ''}>${rh ? `${rh.spent[i]}/` : ''}${esc(s.seconds)}s</small>${state.overflow.has(i) ? ' <em>넘침</em>' : ''}</span></button></li>`).join('');
  renderChips(); scheduleFits();
}
// 넘침 검사: 화면을 먼저 보여 주고, 장을 몇 장씩 나눠서 재며 표시를 갱신 (결과는 fitCache에 남음)
let fitJob = 0;
function scheduleFits() {
  const job = ++fitJob, d = state.deck, opt = { theme: state.theme, asset: assetFor };
  let i = 0;
  const step = () => {
    if (job !== fitJob || state.deck !== d) return;
    const idx = []; for (let k = 0; k < 4 && i < d.slides.length; k++, i++) idx.push(i);
    let res = []; try { res = measureFits(d, opt, fitCache, idx); } catch {}
    idx.forEach(j => {
      if (j === state.cur) return; // 현재 장은 renderCurrent가 직접 판단
      if (res[j]?.overflow) state.overflow.add(j); else state.overflow.delete(j);
      const meta = $(`#thumbs li[data-i="${j}"] .th-meta`);
      if (meta) { meta.querySelector('em')?.remove(); if (res[j]?.overflow) meta.insertAdjacentHTML('beforeend', ' <em>넘침</em>'); }
    });
    if (i < d.slides.length) setTimeout(step, 0); // 버튼 줄은 다시 그리지 않음(누르려던 버튼이 사라지지 않게)
  };
  setTimeout(step, 0);
}
function renderCurrent(animate = true) {
  const d = state.deck, s = d.slides[state.cur], wrap = $('#slideWrap');
  wrap.innerHTML = slideHTML(d, s, state.cur, d.slides.length, { theme: state.theme, editable: true, asset: assetFor });
  const el = wrap.firstElementChild; fit(wrap); const r = autofit(el);
  if (r.overflow) state.overflow.add(state.cur); else state.overflow.delete(state.cur);
  if (animate) play(el);
  $('#edTitle').textContent = `${state.cur + 1}장${s.sources?.length ? ' · 근거: ' + s.sources.join(', ') : ''}`;
  $('#layoutSel').value = s.layout;
  $('#notes').value = s.notes || ''; $('#seconds').value = s.seconds || 40; $('#build').checked = !!s.build;
  $('#imageTools').hidden = s.layout !== 'image'; $('#caption').value = s.caption || '';
  $('#chartTools').hidden = s.layout !== 'chart';
  if (s.layout === 'chart' && document.activeElement !== $('#chartCsv')) {
    const c = s.chart ||= { type: 'bar', labels: [], series: [] };
    $('#chartType').value = c.type === 'line' ? 'line' : 'bar'; $('#chartUnit').value = c.unit || ''; $('#chartHi').value = Number.isInteger(c.highlight) ? c.highlight + 1 : '';
    $('#chartCsv').value = [['항목', ...(c.series || []).map(x => x.name || '값')].join('\t'), ...(c.labels || []).map((l, j) => [l, ...(c.series || []).map(x => x.values?.[j] ?? '')].join('\t'))].join('\n');
  }
  $$('#thumbs li').forEach(li => li.classList.toggle('on', +li.dataset.i === state.cur));
  renderChips();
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
  ['시사점 추가', '이 장의 결론을 takeaway(시사점 한 문장)로 추가해 주세요'],
  ['그래프로', '자료의 실제 수치로 chart 레이아웃을 만들어 주세요. 수치가 없으면 이유를 notes에 적고 가장 가까운 시각화로'],
  ['표로', 'table 레이아웃으로 정리해 주세요'],
  ['비교로', 'two-col로 비교해 주세요 (기존 vs 우리, 문제 vs 해결 등 내용에 맞게)'],
  ['쉬운 말로', '비전공자도 이해하게 쉬운 말과 비유로 바꿔 주세요'],
  ['대본만 다듬기', '화면 내용은 그대로 두고 notes만 더 자연스럽고 설득력 있게, seconds 길이에 맞춰 다듬어 주세요'],
  ['장 나누기', '이 장의 내용이 한 화면에 넘칩니다. 내용을 빠짐없이 두 장으로 나눠 {"slides": [...]}로 주세요'],
  ['아이콘 카드로', '내용을 cards 레이아웃(아이콘 + 키워드 + 한 줄, 3~6개)으로 바꿔 주세요. icon은 정해진 키에서만'],
  ['큰 숫자로', '이 장의 핵심을 숫자 하나로 보여 주는 stat 레이아웃으로 바꿔 주세요 (자료에 있는 숫자만)'],
  ['2×2로', '기존 방법 대비 우리 위치를 두 기준의 matrix 레이아웃으로 보여 주세요'],
];
const DECK_CHIPS = () => [
  ['시간 맞추기', `seconds 합계를 정확히 ${minutes()}분(${minutes() * 60}초)에 맞게 장 수와 대본 길이를 조정해 주세요`],
  ['시각화 늘리기', '글자만 있는 장을 flow·chart·metrics·image·table 중 맞는 것으로 바꿔 주세요'],
  ['결과 먼저', '핵심 결과와 결론을 앞쪽으로 재배치해 주세요 (요구사항 순서가 정해진 경우 각 장 안에서 결론 먼저)'],
  ['요약·목차 넣기', '표지 다음에 agenda(목차)와 summary(핵심 요약 3개) 장을 넣어 주세요'],
  ['장 수 줄이기', '겹치는 장을 합쳐 2~3장 줄여 주세요'],
  ['더 쉽게', '전체를 비전공자 눈높이로 쉽게 바꿔 주세요'],
  ['더 전문적으로', '전문 용어·수치·근거를 강화해 심사위원 눈높이로 바꿔 주세요'],
  ['보고서형으로', '읽는 장표(보고서형)로 바꿔 주세요: 개조식 bullets, 모든 내용 장에 takeaway'],
  ['대본 전체 다듬기', '화면은 그대로, notes를 장 사이가 자연스럽게 이어지도록 다듬어 주세요'],
];
const scope = () => $('input[name=scope]:checked')?.value || 'slide';
function renderChips() {
  if (!state.deck) return;
  const more = state.chipsMore, of = state.overflow.has(state.cur);
  const sl = SLIDE_CHIPS.map(([l], i) => ({ l, i })).filter(c => c.l !== '장 나누기' || of);
  const slShow = more ? sl : sl.slice(0, 4);
  $('#slideChips').innerHTML = (of ? '<button class="chip warnc" data-c="9">⚠ 장 나누기</button>' : '') + slShow.filter(c => c.l !== '장 나누기').map(c => `<button class="chip" data-c="${c.i}">${c.l}</button>`).join('') + (sl.length > 4 ? `<button class="chip more" data-more="1">${more ? '접기' : `더보기 ${sl.length - 4}`}</button>` : '');
  const rh = rehearsalFor(state.deck), dk = DECK_CHIPS().map(([l], i) => ({ l, i })), dkShow = more ? dk : dk.slice(0, 4);
  $('#deckChips').innerHTML = (rh ? '<button class="chip warnc" data-c="rh">⏱ 리허설 시간 반영</button>' : '') + dkShow.map(c => `<button class="chip" data-c="${c.i}">${c.l}</button>`).join('') + `<button class="chip more" data-more="1">${more ? '접기' : `더보기 ${dk.length - 4}`}</button>`;
  const s = scope();
  $('#slideChips').hidden = s !== 'slide'; $('#slideAsk').hidden = s !== 'slide';
  $('#deckChips').hidden = s !== 'deck'; $('#deckAskRow').hidden = s !== 'deck';
}
// 채팅 모드: 버튼을 누를 때마다 왕복하지 않도록 요청을 모았다가 한 번에
function renderQueue() {
  const q = state.queue, bar = $('#queueBar');
  bar.hidden = !q.length;
  bar.innerHTML = q.length ? `요청 ${q.length}개 모음: ${q.map(x => `<span class="q">${esc(x.label)}</span>`).join('')} <button class="primary sm" id="qSend">모아서 한 번에 보내기</button><button class="ghost sm" id="qClear">비우기</button>` : '';
}
function chipRequest(scopeKind, ask, label, btn) {
  if (settings.mode === 'chat') {
    state.queue.push({ scope: scopeKind, idx: state.cur, ask, label: scopeKind === 'slide' ? `${state.cur + 1}장 ${label}` : `덱: ${label}` });
    renderQueue(); toast('요청을 모았어요. 다 고르면 "모아서 한 번에 보내기"를 누르세요'); return;
  }
  return scopeKind === 'slide' ? redoSlide(ask, btn) : reviseDeck(ask, btn);
}
const sameChatTip = '처음에 덱을 만든 그 대화에 이어서 붙여 넣으면 AI가 자료를 이미 알고 있어요.';
async function redoSlide(ask, btn = $('#redo')) {
  ask = (ask || '').trim() || '더 명확하고 시각적으로 다시 설계해 주세요';
  const idx = state.cur, api = settings.mode === 'api', sid = state.deck.slides[idx]?.id;
  await busy(btn, '고치는 중…', async () => {
    const { data } = await runAI({ title: `${idx + 1}장 고치기`, system: AI.slideSystem(state.deck.style), content: AI.slideUser(state.deck, idx, ask, api ? sources() : null), maxTokens: 8000, chatTip: sameChatTip,
      validate: d => { if (!d || (typeof d.layout !== 'string' && !Array.isArray(d.slides))) throw new Error('슬라이드 객체가 아닌 답이에요'); } });
    const at = state.deck.slides.findIndex(x => x.id === sid);
    if (at < 0) { toast('기다리는 동안 그 장이 지워져서 적용하지 않았어요'); return; }
    const old = state.deck.slides[at];
    const incoming = Array.isArray(data.slides) ? data.slides : [data];
    const fresh = normalize({ slides: incoming.map(x => ({ notes: incoming.length === 1 ? old.notes : '', seconds: incoming.length === 1 ? old.seconds : Math.round(old.seconds / incoming.length), ...x })) }).slides;
    snapshot();
    state.deck.slides.splice(at, 1, ...fresh);
    syncAssets(); save(); state.cur = at; renderThumbs(); renderCurrent();
    toast(fresh.length > 1 ? `${at + 1}장을 ${fresh.length}장으로 나눴어요 (↶로 되돌리기)` : `${at + 1}장을 고쳤어요 (↶로 되돌리기)`);
    $('#redoText').value = '';
  });
}
async function reviseDeck(ask, btn) {
  if (!ask?.trim()) return false;
  let ok = false;
  const rev0 = state.deckRev;
  await busy(btn, '고치는 중…', async () => {
    if (settings.mode === 'api') toast('덱 전체를 고치는 중… (30초~2분)', 120000);
    const { data, repaired } = await runAI({ title: '덱 전체 고치기', system: AI.reviseSystem(state.type, state.deck.style), content: AI.reviseUser(state.deck, ask, minutes()), chatTip: sameChatTip, validate: needSlides });
    const next = normalize(data), before = state.deck.slides.length;
    if ((repaired || next.slides.length < before - 1) && !confirm(`AI 답의 장 수가 ${before}장 → ${next.slides.length}장으로 줄었어요${repaired ? ' (답이 중간에 끊긴 것 같아요)' : ''}. 그래도 적용할까요?`)) { toast('적용하지 않았어요'); return; }
    if (state.deckRev !== rev0 && !confirm('AI를 기다리는 동안 직접 고친 내용이 있어요. AI 답으로 바꾸면 그 수정은 사라져요(↶로 되돌릴 수 있어요). 적용할까요?')) { toast('적용하지 않았어요'); return; }
    snapshot();
    next.assets = state.deck.assets; next.brand = state.deck.brand; next.style = next.style || state.deck.style;
    state.deck = next; state.cur = Math.min(state.cur, next.slides.length - 1);
    syncAssets(); save(); renderEditor();
    const ch = Array.isArray(data.changes) ? data.changes.map(c => parseInt(c?.slide, 10)).filter(n => n > 0) : [];
    toast(ch.length ? `반영했어요 · 바뀐 장: ${[...new Set(ch)].join(', ')} (↶로 되돌리기)` : '반영했어요 (↶로 되돌리기)', 5000);
    $('#deckAsk').value = ''; ok = true;
  });
  return ok;
}
async function review(btn) {
  await busy(btn, '심사 중…', async () => {
    const { data } = await runAI({ title: '심사위원 리뷰', system: AI.reviewSystem(state.type), content: AI.reviewUser(state.deck, $('#req').value.trim(), minutes()), maxTokens: 8000, chatTip: sameChatTip,
      validate: d => { if (!Array.isArray(d?.items)) throw new Error('리뷰(items)가 없는 답이에요'); } });
    state.review = data; state.review.questions ||= [];
    renderReview(); $('#reviewBox').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}
function renderReview() {
  const r = state.review, box = $('#reviewBox');
  box.hidden = !r; if (!r) return;
  const sev = { high: '중요', mid: '보통', low: '사소' };
  const bd = r.breakdown || {}, BD = [['requirements', '요구항목', 25], ['evidence', '증거', 25], ['story', '흐름', 20], ['sources', '근거', 15], ['time', '시간', 15]];
  box.innerHTML = `<h2 class="h3">🧑‍🏫 심사위원 리뷰</h2><div class="review-score">${esc(r.score ?? '–')}<small> / 100</small></div>${Object.keys(bd).length ? `<div class="breakdown">${BD.map(([k, l, m]) => `<span>${l} <b>${esc(bd[k] ?? '–')}</b>/${m}</span>`).join('')}</div>` : ''}<p class="fine">${esc(r.summary || '')}</p>`
    + r.items.map((it, j) => `<div class="review-item ${it.done ? 'done' : ''}"><b class="${esc(it.severity)}">${sev[it.severity] || '참고'}</b>${parseInt(it.slide, 10) > 0 ? `${esc(it.slide)}장 · ` : it.slide === 0 || it.slide === '0' ? '새 장 · ' : ''}${esc(it.issue)}${it.fix ? `<br><button class="ghost sm" data-fix="${j}">${it.done ? '✓ 적용함' : '↻ 이대로 고치기'}</button>` : ''}</div>`).join('')
    + (r.questions.length ? `<h2 class="h3" style="margin-top:12px">예상 질문</h2>${r.questions.map(q => `<div class="qa"><b>Q.</b> ${esc(q.q)}<p>A. ${esc(q.a)}</p></div>`).join('')}<button class="ghost sm" id="qaToNotes">마지막 장 대본에 넣기</button>` : '');
}

/* ---------- 브랜드·버전 ---------- */
const SWATCHES = ['#3b5bfd', '#0f62fe', '#00a651', '#e30613', '#7b3fe4', '#f39800', '#1a1a1a'];
function openBrand() {
  const b = state.deck.brand ||= defaultBrand();
  $('#bOrg').value = b.org || ''; $('#bDate').value = b.date || '';
  $('#bNav').checked = b.nav !== false; $('#bSources').checked = b.sources !== false;
  $('#bAccent').value = b.accent || THEME_BASE[state.theme].accent;
  $('#bSwatches').innerHTML = SWATCHES.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="강조색 ${c}"></button>`).join('');
  logoPreview(); accentNote();
  $('#brandDlg').showModal();
}
function logoPreview() { const l = state.deck.brand?.logo; $('#bLogoPrev').hidden = !l; $('#bLogoDel').hidden = !l; if (l) $('#bLogoPrev').src = l; }
function accentNote() {
  const b = state.deck.brand; if (!b.accent) { $('#bAccentNote').textContent = '테마 기본색을 쓰고 있어요.'; return; }
  const c = brandColors(state.theme, b.accent);
  $('#bAccentNote').textContent = c.accent !== b.accent.toLowerCase() ? `배경과 대비가 낮아서 글자용으로 조금 보정했어요 (${c.accent}). 차트·면에도 같은 색을 써요.` : '배경 대비 충분해요.';
}
function brandChanged() {
  const b = state.deck.brand;
  Object.assign(b, { org: $('#bOrg').value.trim(), date: $('#bDate').value.trim(), nav: $('#bNav').checked, sources: $('#bSources').checked });
  delete b.label;
  if ($('#bDefault').checked) { const { date, ...keep } = b; try { localStorage.setItem('ss.brand', JSON.stringify(keep)); } catch {} }
  save(); thumbsLater(); renderCurrent(false); accentNote();
}
async function logoData(file) {
  if (file.size < 250e3 && /image\/(png|svg\+xml|jpeg|webp)/.test(file.type)) return await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
  const bmp = await createImageBitmap(file), s = Math.min(1, 480 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
const versions = async () => { try { return (await idb.get('versions')) || []; } catch { return []; } };
async function pushVersion(item) { const v = await versions(); v.unshift(item); await idb.set('versions', v.slice(0, 20)); }
async function renderVersions() {
  const v = await versions();
  $('#verList').innerHTML = v.length ? v.map((x, i) => `<li><span><b>${esc(x.name)}</b><br><small>${esc(new Date(x.at).toLocaleString('ko-KR'))} · ${x.n}장</small></span><button class="ghost sm" data-vload="${i}">불러오기</button><button class="ghost sm" data-vdel="${i}">삭제</button></li>`).join('') : '<li>저장한 버전이 없어요</li>';
}
async function saveVersion() {
  const name = $('#verName').value.trim() || `버전 ${(await versions()).length + 1}`;
  try { await pushVersion({ name, at: Date.now(), n: state.deck.slides.length, deck: JSON.parse(JSON.stringify(state.deck)) }); }
  catch { toast('저장 공간이 부족해요. 프로젝트 파일(.json)로 저장해 주세요', 6000); return; }
  $('#verName').value = ''; await renderVersions(); toast(`"${name}" 저장`);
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
  const raw = $('#chartCsv').value, sep = raw.includes('\t') ? '\t' : ',';
  const s = state.deck.slides[state.cur], lines = raw.split(/\r?\n/).map(l => l.split(sep).map(x => x.trim())).filter(r => r.some(Boolean));
  if (!lines.length) return;
  const [head, ...rows] = lines;
  s.chart = { ...(s.chart || {}), type: $('#chartType').value, unit: $('#chartUnit').value.trim(),
    labels: rows.map(r => r[0]),
    series: head.slice(1).map((name, si) => ({ name, values: rows.map(r => parseFloat(String(r[si + 1] ?? '').replace(/[^\d.\-]/g, '')) || 0) })),
    highlight: $('#chartHi').value ? +$('#chartHi').value - 1 : undefined };
  if (state.snapArmed) { snapshot(); state.snapArmed = false; }
  save(); renderCurrent(false);
}

/* ---------- 4. 발표·내보내기 ---------- */
const clean = arr => (Array.isArray(arr) ? arr.filter(x => String(x ?? '').trim()) : arr);
const deckOut = () => ({ ...state.deck, theme: state.theme, slides: state.deck.slides.map(s => ({ ...s, bullets: clean(s.bullets), ...(s.left ? { left: { ...s.left, items: clean(s.left.items) } } : {}), ...(s.right ? { right: { ...s.right, items: clean(s.right.items) } } : {}) })) });
function renderPreflight() {
  const d = state.deck, items = [];
  const total = d.slides.reduce((a, s) => a + (+s.seconds || 0), 0), target = minutes() * 60, offT = Math.abs(total - target) > target * 0.12;
  items.push([!offT, `총 ${Math.floor(total / 60)}분 ${total % 60}초 (목표 ${minutes()}분)${offT ? ' → 다듬기에서 덱 전체 "시간 맞추기"' : ''}`]);
  const miss = d.requirements.filter(r => r.covered === false);
  items.push([!miss.length, miss.length ? `요구사항 미충족: ${miss.map(r => r.item).join(', ')}` : '요구사항 항목 모두 반영']);
  const open = d.gaps.filter((_, i) => !(d.gapsDone || []).includes(i)).length;
  items.push([!open, open ? `채워야 할 것 ${open}개 남음 (체크하면 사라져요)` : '채워야 할 것 모두 처리']);
  const todo = d.slides.flatMap((s, i) => (JSON.stringify(s).includes('확인 필요') ? [i + 1] : []));
  items.push([!todo.length, todo.length ? `[확인 필요] 남은 장: ${todo.join(', ')}` : '[확인 필요] 표시 없음']);
  let fits = []; try { fits = fitsAll(d); } catch {}
  const over = fits.flatMap((f, i) => (f.overflow ? [i + 1] : []));
  items.push([!over.length, over.length ? `글이 넘치는 장: ${over.join(', ')} → "장 나누기" 또는 "더 짧게"` : '모든 장이 화면 안에 들어감']);
  const numNoSrc = d.slides.flatMap((s, i) => (['metrics', 'chart', 'table'].includes(s.layout) && !s.sources?.length ? [i + 1] : []));
  items.push([!numNoSrc.length, numNoSrc.length ? `수치 장에 출처 없음: ${numNoSrc.join(', ')}` : '수치 장 출처 표기 완료']);
  const noImg = d.slides.flatMap((s, i) => (s.layout === 'image' && !assetFor(s.image) ? [i + 1] : []));
  items.push([!noImg.length, noImg.length ? `그림이 비어 있는 장: ${noImg.join(', ')} → 🖼로 그림 넣기` : '그림 자리 모두 채움']);
  const noNotes = d.slides.flatMap((s, i) => (!String(s.notes || '').trim() ? [i + 1] : []));
  items.push([!noNotes.length, noNotes.length ? `대본 없는 장: ${noNotes.join(', ')}` : '모든 장에 대본 있음']);
  const rh = rehearsalFor(d);
  items.push([!!rh && Math.abs(rh.total - target) <= target * 0.12, rh ? `리허설 ${Math.floor(rh.total / 60)}분 ${rh.total % 60}초 (목표 ${minutes()}분)${Math.abs(rh.total - target) > target * 0.12 ? ' → "⏱ 리허설 시간 반영"' : ''}` : '리허설 기록 없음 → 🎙 리허설로 한 번 소리 내어 연습해 보세요']);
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
const slideSig = d => d.slides.map(s => s.title || s.layout).join('|');
const rehearsalFor = d => (state.rehearsal && state.rehearsal.sig === slideSig(d) && state.rehearsal.spent.length === d.slides.length ? state.rehearsal : null);
const rehearsalAsk = () => { const rh = rehearsalFor(state.deck); return `실제 리허설에서 장별로 걸린 시간(초)입니다: ${state.deck.slides.map((s, i) => `${i + 1}장 계획 ${s.seconds} / 실제 ${rh.spent[i]}`).join(', ')}. 총 ${rh.total}초, 목표는 ${minutes() * 60}초입니다. 실제로 오래 걸린 장은 대본(notes)과 화면 글자를 줄이고, 필요하면 장을 합쳐 목표 시간에 맞춰 주세요. seconds는 실제 말하는 속도를 반영해 다시 정해 주세요.`; };
function renderPrint() {
  const d = deckOut(), opt = { theme: state.theme, asset: assetFor }, fits = measureFits(d, opt, fitCache);
  $('#print').innerHTML = d.slides.map((s, i) => slideHTML(d, s, i, d.slides.length, opt)).join('');
  [...$('#print').children].forEach((el, i) => { el.style.setProperty('--fit', fits[i].fit); el.style.setProperty('--tfit', fits[i].tfit); });
}
function exportPdf() { renderPrint(); setTimeout(() => window.print(), 400); }
async function loadDemo(url = 'demo.json') {
  await archiveAutosave();
  state.deck = normalize(await (await fetch(url)).json());
  state.deck.brand ||= defaultBrand(); state.deck.demo = true;
  state.type = state.deck.type || 'capstone_mid'; resetDeckState();
  show('step3');
}
function openSettings() { $('#apiKey').value = settings.key; $('#model').value = settings.model; $('#remember').checked = !!localStorage.getItem('ss.key'); $('#settings').showModal(); }
function syncMode() { $$('input[name=mode]').forEach(r => (r.checked = r.value === settings.mode)); $('#go').textContent = settings.mode === 'api' ? '✨ 발표자료 만들기' : '✨ 발표자료 만들기 (내 AI 채팅)'; renderSummary(); }

/* ---------- 이벤트: 1단계 ---------- */
loadPrefs(); renderTypes(); syncMode();
document.fonts?.ready.then(() => { fitCache.clear(); if (state.deck && !$('#step3').hidden) { renderCurrent(false); scheduleFits(); } });
$('#types').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (b) pickType(b.dataset.t); });
$$('input[name=style]').forEach(r => r.addEventListener('change', () => { state.style = r.value; state.styleTouched = true; if (!state.outlineTouched) $('#outlineFirst').checked = r.value === 'report' || minutes() >= 10; renderSummary(); savePrefs(); }));
$('#outlineFirst').addEventListener('change', () => { state.outlineTouched = true; renderSummary(); savePrefs(); });
['minutes', 'team', 'theme'].forEach(id => $('#' + id).addEventListener('change', savePrefs));
$('#req').addEventListener('input', () => { const m = $('#req').value.match(/(\d+)\s*분\s*(발표|이내|내외|간)?/); if (m && +m[1] <= 90) $('#minutes').value = m[1]; renderSummary(); });
$('#reqExample').addEventListener('click', () => { $('#req').value = EXAMPLE_REQ; $('#req').dispatchEvent(new Event('input')); });
$('#minutes').addEventListener('input', renderSummary);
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
$('#cancel').addEventListener('click', () => { state.abort?.abort(); show('step1'); });
$('#demo').addEventListener('click', () => loadDemo());
$('#openProject').addEventListener('click', () => $('#projectInput').click());
$('#projectInput').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const v = JSON.parse(await f.text()), deck = v.deck || v;
    const next = normalize(deck); await archiveAutosave(); delete next.demo;
    state.deck = next; state.theme = v.theme || deck.theme || 'clean'; state.type = v.type || deck.type || 'auto';
    if (v.minutes) $('#minutes').value = v.minutes; resetDeckState(); save(); show('step3');
  } catch (err) { toast('프로젝트 파일을 읽지 못했어요: ' + err.message, 5000); }
});
$$('[data-back]').forEach(b => b.addEventListener('click', () => show(b.dataset.back === '1' ? 'step1' : 'step3')));
$$('.steps button').forEach(b => b.addEventListener('click', () => { const k = +b.dataset.step; show(k === 1 ? 'step1' : k === 2 ? 'stepOutline' : k === 3 ? 'step3' : 'step4'); }));

/* ---------- 이벤트: 고스트 덱 ---------- */
$('#olRows').addEventListener('input', e => {
  const li = e.target.closest('li[data-i]'), f = e.target.dataset.f; if (!li || !f) return;
  const r = state.outline.outline[+li.dataset.i]; r[f] = f === 'seconds' ? Math.max(5, +e.target.value || 40) : e.target.value;
  if (f === 'seconds') { const total = state.outline.outline.reduce((a, x) => a + (+x.seconds || 0), 0); $('#olTime').textContent = `${state.outline.outline.length}장 · ${Math.floor(total / 60)}분 ${total % 60}초 / 목표 ${minutes()}분`; }
});
$('#olRows').addEventListener('click', e => {
  const b = e.target.closest('[data-o]'); if (!b) return;
  const rows = state.outline.outline, i = +b.closest('li').dataset.i;
  if (b.dataset.o === 'up' && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
  if (b.dataset.o === 'down' && i < rows.length - 1) [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]];
  if (b.dataset.o === 'del' && rows.length > 1) rows.splice(i, 1);
  renderOutline();
});
$('#olAdd').addEventListener('click', () => { state.outline.outline.push({ kicker: '', title: '새 장 헤드라인', layout: 'bullets', seconds: 40, points: [] }); renderOutline(); });
$('#olRedo').addEventListener('click', makeOutline);
$('#olGo').addEventListener('click', () => makeDeck(state.outline.outline.map(({ kicker, title, layout, seconds, points }) => ({ kicker, title, layout, seconds, points }))));

/* ---------- 이벤트: 다듬기 ---------- */
$('#thumbs').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) { state.cur = +li.dataset.i; renderCurrent(); } });
$('#gaps').addEventListener('change', e => {
  const i = e.target.dataset.g; if (i == null) return;
  const d = state.deck; d.gapsDone ||= []; const n = +i;
  d.gapsDone = e.target.checked ? [...new Set([...d.gapsDone, n])] : d.gapsDone.filter(x => x !== n);
  save(); renderReqBox();
});
$('#gaps').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) { state.cur = +b.dataset.go; renderCurrent(); } });
$('#theme2').addEventListener('change', e => { state.theme = e.target.value; save(); renderThumbs(); renderCurrent(); });
$('#replay').addEventListener('click', () => { play($('#slideWrap .slide')); $('.menu').open = false; });
$('#presentNow').addEventListener('click', () => present());
$('#rehearse').addEventListener('click', () => present(true));
$('#reviewBtn').addEventListener('click', e => { $('.menu').open = false; review(e.currentTarget); });
$('#commentsBtn').addEventListener('click', () => { $('.menu').open = false; $('#comments').value = ''; $('#commentsDlg').showModal(); });
$('#commentsGo').addEventListener('click', e => { const t = $('#comments').value.trim(); if (!t) return; $('#commentsDlg').close(); reviseDeck(`다음 검토 의견을 모두 반영해 주세요. 반영하지 못한 의견은 gaps에 이유와 함께 남기세요:\n${t}`, e.currentTarget); });
$('#versionsBtn').addEventListener('click', () => { $('.menu').open = false; renderVersions(); $('#versionsDlg').showModal(); });
$('#verSave').addEventListener('click', saveVersion);
$('#verList').addEventListener('click', async e => {
  const l = e.target.closest('[data-vload]'), dl = e.target.closest('[data-vdel]'); if (!l && !dl) return;
  const v = await versions();
  if (l) { const it = v[+l.dataset.vload]; if (!it) return; snapshot(); state.deck = normalize(structuredClone(it.deck)); state.cur = 0; $('#versionsDlg').close(); save(); renderEditor(); toast(`"${it.name}" 불러옴 (↶로 되돌리기)`); }
  if (dl) { v.splice(+dl.dataset.vdel, 1); try { await idb.set('versions', v); } catch {} renderVersions(); }
});
$('#brandBtn').addEventListener('click', openBrand);
['bOrg', 'bDate', 'bNav', 'bSources'].forEach(id => $('#' + id).addEventListener(id === 'bOrg' || id === 'bDate' ? 'input' : 'change', brandChanged));
$('#bAccent').addEventListener('input', e => { state.deck.brand.accent = e.target.value; brandChanged(); });
$('#bSwatches').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; state.deck.brand.accent = b.dataset.c; $('#bAccent').value = b.dataset.c; brandChanged(); });
$('#bAccentReset').addEventListener('click', () => { delete state.deck.brand.accent; $('#bAccent').value = THEME_BASE[state.theme].accent; brandChanged(); });
$('#bLogoBtn').addEventListener('click', () => $('#bLogoInput').click());
$('#bLogoInput').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; state.deck.brand.logo = await logoData(f); logoPreview(); brandChanged(); });
$('#bLogoDel').addEventListener('click', () => { delete state.deck.brand.logo; logoPreview(); brandChanged(); });
$('#undo').addEventListener('click', undo);
$('#redoBtn').addEventListener('click', redo);
$('#slideWrap').addEventListener('focusin', e => { if (e.target.dataset.k) state.snapArmed = true; });
$('#slideWrap').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  if (state.snapArmed) { snapshot(); state.snapArmed = false; }
  setPath(state.deck.slides[state.cur], k, e.target.innerText.trim()); save();
  if (k === 'title') { const sp = $(`#thumbs li[data-i="${state.cur}"] .th-meta span`); if (sp) sp.textContent = e.target.innerText.trim(); }
});
$$('input[name=scope]').forEach(r => r.addEventListener('change', renderChips));
$('#slideChips').addEventListener('click', e => {
  if (e.target.closest('[data-more]')) { state.chipsMore = !state.chipsMore; renderChips(); return; }
  const b = e.target.closest('[data-c]'); if (b) chipRequest('slide', SLIDE_CHIPS[+b.dataset.c][1], SLIDE_CHIPS[+b.dataset.c][0], b);
});
$('#deckChips').addEventListener('click', e => {
  if (e.target.closest('[data-more]')) { state.chipsMore = !state.chipsMore; renderChips(); return; }
  const b = e.target.closest('[data-c]'); if (!b) return;
  if (b.dataset.c === 'rh') chipRequest('deck', rehearsalAsk(), '리허설 시간 반영', b);
  else chipRequest('deck', DECK_CHIPS()[+b.dataset.c][1], DECK_CHIPS()[+b.dataset.c][0], b);
});
$('#queueBar').addEventListener('click', e => {
  if (e.target.id === 'qClear') { state.queue = []; renderQueue(); }
  if (e.target.id === 'qSend') {
    const ask = `다음 요청을 모두 반영해 주세요:\n${state.queue.map((x, i) => `${i + 1}) ${x.scope === 'slide' ? `${x.idx + 1}장: ` : '덱 전체: '}${x.ask}`).join('\n')}`;
    reviseDeck(ask, e.target).then(ok => { if (ok) { state.queue = []; renderQueue(); } });
  }
});
$('#deckGo').addEventListener('click', e => reviseDeck($('#deckAsk').value, e.currentTarget));
$('#deckAsk').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) reviseDeck($('#deckAsk').value, $('#deckGo')); });
$('#redo').addEventListener('click', () => redoSlide($('#redoText').value));
$('#redoText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) redoSlide($('#redoText').value); });
$('.ed-head').addEventListener('click', e => {
  if (e.target.closest('#imgBtn')) { openPicker(); return; }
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
$('#notes').addEventListener('focus', () => { state.snapArmed = true; });
$('#notes').addEventListener('input', e => { if (state.snapArmed) { snapshot(); state.snapArmed = false; } state.deck.slides[state.cur].notes = e.target.value; save(); });
let thumbsT = null; const thumbsLater = () => { clearTimeout(thumbsT); thumbsT = setTimeout(renderThumbs, 250); };
$('#seconds').addEventListener('input', e => { state.deck.slides[state.cur].seconds = Math.max(5, +e.target.value || 30); save(); thumbsLater(); });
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
$('#chartCsv').addEventListener('focus', () => { state.snapArmed = true; });
$('#reviewBox').addEventListener('click', e => {
  const b = e.target.closest('[data-fix]');
  if (b) {
    const it = state.review.items[+b.dataset.fix];
    const no = parseInt(String(it.slide), 10);
    if (!(no > 0)) { if (settings.mode === 'chat') { chipRequest('deck', it.fix, '리뷰 반영'); it.done = true; renderReview(); return; } reviseDeck(it.fix, b).then(ok => { if (ok) { it.done = true; renderReview(); } }); return; }
    state.cur = Math.min(state.deck.slides.length - 1, no - 1); renderCurrent();
    if (settings.mode === 'chat') { chipRequest('slide', it.fix, '리뷰 반영'); it.done = true; renderReview(); return; }
    redoSlide(it.fix, b).then(() => { it.done = true; renderReview(); });
  }
  if (e.target.id === 'qaToNotes') {
    snapshot(); const last = state.deck.slides.at(-1);
    last.notes = `${last.notes || ''}\n\n[예상 질문]\n${state.review.questions.map((q, i) => `${i + 1}. ${q.q}\n   → ${q.a}`).join('\n')}`.trim();
    save(); toast('마지막 장 대본에 넣었어요');
  }
});
$('#toExport').addEventListener('click', () => show('step4'));
document.addEventListener('click', e => { const m = $('.menu'); if (m?.open && !m.contains(e.target)) m.open = false; });

/* ---------- 이벤트: 내보내기·설정 ---------- */
$('#exHtml').addEventListener('click', e => busy(e.currentTarget, '만드는 중…', () => { syncAssets(); return exportHtml(deckOut(), state.theme); }));
$('#exPresent').addEventListener('click', () => present());
$('#exRehearse').addEventListener('click', () => present(true));
$('#exPptx').addEventListener('click', e => busy(e.currentTarget, '만드는 중…', async () => { await document.fonts?.ready; const d = deckOut(); return exportPptx(d, state.theme, assetFor, fitsAll(d)); }));
$('#exPdf').addEventListener('click', exportPdf);
$('#exScript').addEventListener('click', () => exportScript(state.deck));
$('#exJson').addEventListener('click', () => { syncAssets(); download(fname(state.deck, 'json'), new Blob([JSON.stringify({ deck: state.deck, theme: state.theme, type: state.type, minutes: minutes() }, null, 1)], { type: 'application/json' })); });
addEventListener('resize', () => fit($('#slideWrap')));
addEventListener('keydown', e => {
  if ($('#step3').hidden || document.querySelector('.player') || document.querySelector('dialog[open]')) return;
  if (e.target.closest('[contenteditable],input,textarea,select')) return;
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); state.cur = Math.min(state.cur + 1, state.deck.slides.length - 1); renderCurrent(); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); state.cur = Math.max(state.cur - 1, 0); renderCurrent(); }
});
$('#openSettings').addEventListener('click', openSettings);
$('#settings').addEventListener('close', () => {
  if ($('#settings').returnValue !== 'ok') return;
  const k = $('#apiKey').value.trim();
  sessionStorage.setItem('ss.key', k);
  if ($('#remember').checked) localStorage.setItem('ss.key', k); else localStorage.removeItem('ss.key');
  localStorage.setItem('ss.model', $('#model').value);
  syncMode();
});

/* ---------- 편의 기능 ---------- */
// AI 없이 레이아웃 바꾸기: 지금 장의 글을 모아 새 레이아웃의 칸에 옮김
function textsOf(s) {
  const out = [], push = x => { x = String(x ?? '').trim(); if (x) out.push(x); };
  (s.bullets || []).forEach(push);
  ['left', 'right'].forEach(c => (s[c]?.items || []).forEach(push));
  (s.steps || []).forEach(x => push([x.label, x.desc].filter(Boolean).join(': ')));
  (s.metrics || []).forEach(x => push([x.value, x.label].filter(Boolean).join(' ')));
  (s.timeline || []).forEach(x => push([x.when, x.what].filter(Boolean).join(': ')));
  (s.table?.rows || []).forEach(r => push((r || []).filter(Boolean).join(': ')));
  (s.chart?.labels || []).forEach((l, j) => push(`${l}: ${s.chart.series?.[0]?.values?.[j] ?? ''}${s.chart.unit || ''}`));
  (s.cards || []).forEach(c => push([c.title, c.desc].filter(Boolean).join(': ')));
  (s.team || []).forEach(m => push([m.name, m.role].filter(Boolean).join(': ')));
  (s.gantt?.tasks || []).forEach(x => push(`${x.task}: ${x.start}~${x.end}${s.gantt.unit || '주'}`));
  (s.matrix?.points || []).forEach(x => push(x.label));
  if (s.stat?.value) push(`${s.stat.value} ${s.stat.label || ''}`.trim());
  if (s.quote) push(s.quote);
  return [...new Set(out)];
}
const splitKV = t => { const m = String(t).match(/^(.{1,28}?)\s*[:：–—]\s*(.+)$/) || String(t).match(/^(.{1,28}?)\s+-\s+(.+)$/); return m ? [m[1].trim(), m[2].trim()] : [String(t), '']; };
function convertLayout(s, to) {
  const items = textsOf(s);
  const n = { kicker: s.kicker, title: s.title, notes: s.notes, seconds: s.seconds, sources: s.sources, takeaway: s.takeaway, build: s.build, image: s.image, caption: s.caption, layout: to };
  switch (to) {
    case 'two-col': { const h = Math.ceil(items.length / 2); n.left = { heading: s.left?.heading || '', items: items.slice(0, h) }; n.right = { heading: s.right?.heading || '', items: items.slice(h) }; break; }
    case 'flow': n.steps = items.slice(0, 6).map(t => { const [label, desc] = splitKV(t); return { label, desc }; }); break;
    case 'metrics': n.metrics = items.slice(0, 4).map(t => { const m = t.match(/[-+]?\d[\d,.]*\s*(%p|%|배|건|개|명|원|초|분|ms|fps|점)?/); return m ? { value: m[0].trim(), label: t.replace(m[0], '').replace(/^[\s:·,-]+|[\s:·,-]+$/g, '') || t } : { value: t.slice(0, 10), label: '' }; }); break;
    case 'timeline': n.timeline = items.slice(0, 6).map(t => { const [a, b] = splitKV(t); return b ? { when: a, what: b, done: false } : { when: '', what: a, done: false }; }); break;
    case 'table': n.table = { head: ['항목', '내용'], rows: items.map(t => splitKV(t)) }; break;
    case 'chart': {
      const pts = items.map(t => { const [a, b] = splitKV(t); return [a, parseFloat(String(b || '').replace(/[^\d.\-]/g, ''))]; }).filter(([, v]) => Number.isFinite(v));
      n.chart = { type: 'bar', labels: pts.map(x => x[0]), series: [{ name: s.title || '값', values: pts.map(x => x[1]) }] }; break;
    }
    case 'quote': n.quote = s.quote || items[0] || s.title || ''; n.bullets = items.slice(1, 2); break;
    case 'cards': n.cards = items.slice(0, 6).map(t => { const [title, desc] = splitKV(t); return { title, desc }; }); break;
    case 'team': n.team = items.slice(0, 8).map(t => { const [name, role] = splitKV(t); return { name, role }; }); break;
    case 'stat': { const t = items.find(x => /\d/.test(x)) || items[0] || ''; const m = t.match(/[-+]?\d[\d,.]*\s*(%p|%|배|건|개|명|원|초|분|ms|fps|점)?/); n.stat = { value: m ? m[0].trim() : t.slice(0, 8), label: m ? t.replace(m[0], '').replace(/^[\s:·,-]+/, '') : t }; break; }
    case 'gantt': n.gantt = { units: Math.max(4, items.length * 2), unit: '주', tasks: items.slice(0, 8).map((t, j) => ({ task: splitKV(t)[0], start: j * 2 + 1, end: j * 2 + 2 })) }; break;
    case 'matrix': n.matrix = { x: { label: '가로 기준', low: '낮음', high: '높음' }, y: { label: '세로 기준', low: '낮음', high: '높음' }, points: items.slice(0, 6).map((t, j, a) => ({ label: splitKV(t)[0], x: (j + 1) / (a.length + 1), y: 0.3 + 0.4 * (j % 2) })) }; break;
    case 'refs': n.bullets = items; break;
    case 'image': n.bullets = items.slice(0, 4); break;
    default: n.bullets = items;
  }
  return n;
}
$('#layoutSel').addEventListener('change', e => {
  const to = e.target.value, s = state.deck.slides[state.cur]; if (to === s.layout) return;
  snapshot(); state.deck.slides[state.cur] = convertLayout(s, to);
  save(); renderThumbs(); renderCurrent();
  toast(to === 'chart' && !state.deck.slides[state.cur].chart.labels.length ? '숫자를 찾지 못했어요. 아래 차트 데이터 칸에 직접 넣어 주세요' : `${LAYOUT_KO[to]}(으)로 바꿨어요 (↶로 되돌리기)`);
});

// 목록 편집: Enter로 항목 추가, 빈 항목에서 Backspace로 삭제, 제목에서 Enter는 줄바꿈 대신 완료
function getArr(s, path) { const ks = path.split('.'); let o = s; ks.forEach((k, j) => { if (j === ks.length - 1) { if (!Array.isArray(o[k])) o[k] = []; o = o[k]; } else { o[k] ??= {}; o = o[k]; } }); return o; }
function focusKey(k) {
  const el = $(`#slideWrap [data-k="${k}"]`); if (!el) return;
  el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
$('#slideWrap').addEventListener('keydown', e => {
  const el = e.target, k = el.dataset?.k; if (!k || e.isComposing) return;
  const m = k.match(/^(bullets|left\.items|right\.items)\.(\d+)$/), s = state.deck.slides[state.cur];
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!m) { el.blur(); return; }
    const arr = getArr(s, m[1]), i = +m[2];
    snapshot(); arr.splice(i + 1, 0, ''); save(); renderCurrent(false); focusKey(`${m[1]}.${i + 1}`);
  } else if (e.key === 'Backspace' && m && !el.innerText.trim()) {
    const arr = getArr(s, m[1]), i = +m[2]; if (arr.length <= 1) return;
    e.preventDefault(); snapshot(); arr.splice(i, 1); save(); renderCurrent(false); focusKey(`${m[1]}.${Math.max(0, i - 1)}`);
  } else if (e.key === 'Escape') el.blur();
});
// 붙여넣기: 글자는 서식 없이, 그림은 이 장의 그림으로
async function addImageFile(f) {
  let path = `올린 그림/${(f.name && f.name !== 'image.png') ? f.name : `붙여넣은그림_${Date.now()}.png`}`;
  if (state.files.some(x => x.path === path)) path = path.replace(/(\.\w+)?$/, `_${Date.now()}$1`);
  const rec = { path, kind: 'image', size: f.size, ...(await shrinkImage(f)) };
  state.files.push(rec); setImage(rec.path); toast('그림을 넣었어요 (↶로 되돌리기)');
}
$('#slideWrap').addEventListener('paste', e => {
  const img = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
  if (img) { e.preventDefault(); addImageFile(img); return; }
  if (e.target.closest?.('[contenteditable]')) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData?.getData('text/plain') || '').replace(/\s*\n\s*/g, ' ')); }
});
document.addEventListener('paste', e => {
  if ($('#step3').hidden || document.querySelector('dialog[open]') || e.target.closest?.('input,textarea,[contenteditable],#slideWrap')) return;
  const img = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
  if (img) { e.preventDefault(); addImageFile(img); }
});
// 파일 끌어다 놓기: 첫 화면은 어디에 놓아도 자료로, 편집 화면은 그림이면 이 장에
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); document.body.classList.add('dragging'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
document.addEventListener('drop', e => {
  document.body.classList.remove('dragging');
  if (!hasFiles(e) || e.target.closest?.('#drop')) return; // 자료 칸은 자체 처리
  e.preventDefault();
  const files = [...e.dataTransfer.files];
  if (!$('#step1').hidden) addFiles(files);
  else if (!$('#step3').hidden) { const img = files.find(f => f.type.startsWith('image/')); if (img) addImageFile(img); else toast('그림 파일만 슬라이드에 넣을 수 있어요'); }
});
// 슬라이드 목록 끌어서 순서 바꾸기
let dragFrom = null;
$('#thumbs').addEventListener('dragstart', e => { const li = e.target.closest('li[data-i]'); if (!li) return; dragFrom = +li.dataset.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom)); });
$('#thumbs').addEventListener('dragover', e => {
  const li = e.target.closest('li[data-i]'); if (dragFrom == null || !li) return;
  e.preventDefault(); const after = e.offsetY > li.offsetHeight / 2 || e.clientY - li.getBoundingClientRect().top > li.offsetHeight / 2;
  $$('#thumbs li').forEach(x => x.classList.remove('drop-before', 'drop-after')); li.classList.add(after ? 'drop-after' : 'drop-before');
});
$('#thumbs').addEventListener('drop', e => {
  const li = e.target.closest('li[data-i]'); if (dragFrom == null || !li) return;
  e.preventDefault(); e.stopPropagation();
  let to = +li.dataset.i + (li.classList.contains('drop-after') ? 1 : 0); const from = dragFrom; dragFrom = null;
  $$('#thumbs li').forEach(x => x.classList.remove('drop-before', 'drop-after'));
  if (to > from) to--; if (to === from) return;
  snapshot(); const S = state.deck.slides, [it] = S.splice(from, 1); S.splice(to, 0, it); state.cur = to;
  save(); renderThumbs(); renderCurrent(); toast(`${from + 1}장을 ${to + 1}번째로 옮겼어요`);
});
$('#thumbs').addEventListener('dragend', () => { dragFrom = null; $$('#thumbs li').forEach(x => x.classList.remove('drop-before', 'drop-after')); });
// 대본 듣기 (브라우저 음성)
const speakBtn = $('#speak');
if (!('speechSynthesis' in window)) speakBtn.hidden = true;
speakBtn.addEventListener('click', () => {
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); speakBtn.textContent = '🔊 듣기'; return; }
  const t = $('#notes').value.trim(); if (!t) { toast('대본이 비어 있어요'); return; }
  const u = new SpeechSynthesisUtterance(t); u.lang = 'ko-KR'; u.rate = 1.05;
  u.onend = u.onerror = () => { speakBtn.textContent = '🔊 듣기'; };
  speechSynthesis.speak(u); speakBtn.textContent = '⏹ 멈추기';
});

// 이어서 하기 / 테스트용 URL (?demo, ?demo=3, ?demo=export, ?demo=print, ?demo=present, ?selftest)
const qs = new URLSearchParams(location.search);
if (qs.has('debug')) addEventListener('error', e => (document.body.dataset.err = (document.body.dataset.err || '') + e.message + '|'));
if (qs.has('demo')) {
  if (qs.get('theme')) state.theme = qs.get('theme');
  const deckUrl = /^[\w\-/]+\.json$/.test(qs.get('deck') || '') ? qs.get('deck') : 'demo.json'; // 같은 사이트의 JSON만
  loadDemo(deckUrl).then(() => {
    const v = qs.get('demo');
    if (qs.get('style')) state.deck.style = qs.get('style');
    if (v === 'export') show('step4');
    else if (v === 'print') { renderPrint(); document.body.classList.add('printview'); }
    else if (v === 'present') mountPlayer(document.body, deckOut(), { theme: state.theme, start: +(qs.get('at') || 0), hash: false, asset: assetFor });
    else if (/^\d+$/.test(v)) { state.cur = +v; renderCurrent(); }
  });
} else if (qs.has('selftest')) {
  import('./test/selftest.js').then(m => m.run({ state, readInputs, AI, normalize, deckOut, assetFor, show }));
} else {
  (async () => {
    try {
      let v = await idb.get('autosave');
      const old = !v && JSON.parse(localStorage.getItem('ss.v26') || 'null');
      if (old?.deck?.slides?.length) { await idb.set('autosave', old); localStorage.removeItem('ss.v26'); v = old; }
      if (!v?.deck?.slides?.length) return;
      const b = document.createElement('button'); b.className = 'ghost'; b.textContent = `↩ 이어서: ${String(v.deck.title || '지난 덱').slice(0, 18)}`;
      b.onclick = async () => {
        const cur = (await idb.get('autosave')) || v; // 누를 때 최신본
        state.deck = normalize(cur.deck); state.theme = cur.theme || 'clean'; state.type = cur.type || 'auto';
        if (cur.minutes) $('#minutes').value = cur.minutes; if (cur.req) $('#req').value = cur.req; if (cur.team) $('#team').value = cur.team;
        state.rehearsal = cur.rehearsal || null; resetDeckState(); show('step3');
      };
      $('.ab-in').insertBefore(b, $('#demo'));
    } catch {}
  })();
}
