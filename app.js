// STORY → SLIDES v25: 자료(ZIP/파일) + 요구사항 → AI가 덱 JSON 생성 → 검토·수정 → PPTX/PDF
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const PRESETS = {
  '캡스톤 중간발표': `- 발표시간: 팀별 5분 발표 + 5분 질의응답
- 발표내용: 주제선정 이유, 관련연구, 전체시스템 구성, 현재까지의 구현결과, 향후 계획(캡스톤2 연계사항)`,
  '최종 발표·졸업작품': `- 발표시간: 10분
- 발표내용: 문제 정의와 동기, 관련연구/기존 방법의 한계, 제안 방법(시스템 구조), 구현, 실험 및 결과, 시연, 결론과 한계, 향후 과제`,
  '연구실 세미나·논문 발표': `- 발표시간: 15분
- 발표내용: 연구 배경, 핵심 질문, 방법, 실험 설정, 주요 결과(수치), 해석과 한계, 다음 실험`,
  '실험 보고': `- 발표시간: 7분
- 발표내용: 실험 목적, 이론 배경, 실험 장치와 방법, 측정 결과(표·그래프), 오차 분석, 결론`,
  '제안서·사업계획': `- 발표시간: 7분
- 발표내용: 문제와 고객, 해결책, 시장과 경쟁, 비즈니스 모델, 추진 일정, 팀, 요청 사항`,
  '주간 업무 보고': `- 발표시간: 5분
- 발표내용: 지난주 한 일, 핵심 수치, 이슈와 리스크, 이번 주 계획, 도움 필요 사항`,
};

const THEMES = { clean: 'Clean', midnight: 'Midnight', paper: 'Paper' };
const THEME_PPT = {
  clean: { bg: 'FFFFFF', fg: '15181E', muted: '646B78', accent: '3B5BFD', soft: 'EEF1FF' },
  midnight: { bg: '0F1420', fg: 'EEF1F7', muted: '9AA3B5', accent: '7AA2FF', soft: '1B2335' },
  paper: { bg: 'FAF6EE', fg: '2A2420', muted: '7A6E62', accent: 'B4532A', soft: 'F1E7D6' },
};

const TEXT_EXT = /\.(txt|md|markdown|rst|tex|py|js|ts|tsx|jsx|java|kt|c|cc|cpp|h|hpp|cs|go|rs|rb|php|swift|m|r|sql|sh|yaml|yml|toml|json|csv|tsv|html|css|xml|ino|vhd|v|sv|m|mat\.txt|log|cfg|ini)$/i;
const DOC_EXT = /\.(txt|md|markdown|rst|tex|pdf|docx|pptx|hwpx)$/i;
const SKIP = /(^|\/)(__MACOSX|node_modules|\.git|\.venv|venv|__pycache__|dist|build|\.idea|\.vscode)(\/|$)|(^|\/)\.DS_Store$/;
const BUDGET = 160000, DOC_CAP = 30000, CODE_CAP = 5000, MAX_IMAGES = 10;

const state = {
  files: [],        // {path, kind:'doc'|'code'|'data'|'image'|'skip', text?, dataUrl?}
  deck: null,       // {title, subtitle, team, summary, requirements[], gaps[], slides[]}
  cur: 0,
  theme: 'clean',
  abort: null,
};

/* ---------- 공통 ---------- */
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, ms); }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function show(id) {
  $$('.view').forEach(v => v.hidden = v.id !== id);
  const n = { step1: 1, step2: 2, stepManual: 2, step3: 3, step4: 4 }[id];
  $$('.steps span').forEach(s => { const k = +s.dataset.step; s.className = k === n ? 'on' : k < n ? 'done' : ''; });
  window.scrollTo(0, 0);
  if (id === 'step3') renderEditor();
  if (id === 'step4') renderPreflight();
}
const settings = {
  get key() { return sessionStorage.getItem('ss.key') || localStorage.getItem('ss.key') || ''; },
  get model() { return localStorage.getItem('ss.model') || 'claude-sonnet-5-5'; },
};

/* ---------- 1. 파일 읽기 ---------- */
let pdfjs = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
  return pdfjs;
}
async function pdfText(buf) {
  const lib = await loadPdfjs();
  const doc = await lib.getDocument({ data: buf }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out.push(`[p.${i}] ` + tc.items.map(x => x.str).join(' '));
  }
  return out.join('\n');
}
async function officeXmlText(buf, re) {
  const z = await JSZip.loadAsync(buf);
  const names = Object.keys(z.files).filter(n => re.test(n)).sort((a, b) => (+(a.match(/\d+/g) || [0]).pop()) - (+(b.match(/\d+/g) || [0]).pop()));
  const out = [];
  for (const n of names) {
    const xml = await z.file(n).async('string');
    const t = [...xml.matchAll(/<(?:a|hp):t[^>]*>([^<]*)<\/(?:a|hp):t>/g)].map(m => m[1]).join(' ');
    if (t.trim()) out.push(`[${n.split('/').pop()}] ${t}`);
  }
  return out.join('\n');
}
function ipynbText(s) {
  try {
    const nb = JSON.parse(s);
    return nb.cells.map(c => {
      const src = [].concat(c.source).join('');
      const outs = (c.outputs || []).map(o => [].concat(o.text || o.data?.['text/plain'] || '').join('')).join('\n').slice(0, 800);
      return (c.cell_type === 'markdown' ? '[md] ' : '[code] ') + src + (outs ? '\n[out] ' + outs : '');
    }).join('\n\n');
  } catch { return s; }
}
async function shrinkImage(blob) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height };
}
async function readOne(path, blob) {
  const f = { path, kind: 'skip', size: blob.size };
  try {
    const low = path.toLowerCase();
    if (/\.(png|jpe?g|gif|webp|bmp)$/.test(low)) {
      if (blob.size < 15e6) Object.assign(f, { kind: 'image' }, await shrinkImage(blob));
    } else if (low.endsWith('.pdf')) { f.kind = 'doc'; f.text = await pdfText(await blob.arrayBuffer()); }
    else if (low.endsWith('.docx')) { f.kind = 'doc'; f.text = (await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() })).value; }
    else if (low.endsWith('.pptx')) { f.kind = 'doc'; f.text = await officeXmlText(await blob.arrayBuffer(), /^ppt\/slides\/slide\d+\.xml$/); }
    else if (low.endsWith('.hwpx')) { f.kind = 'doc'; f.text = await officeXmlText(await blob.arrayBuffer(), /^Contents\/section\d+\.xml$/); }
    else if (low.endsWith('.ipynb')) { f.kind = 'code'; f.text = ipynbText(await blob.text()); }
    else if (TEXT_EXT.test(low) && blob.size < 3e6) {
      f.text = await blob.text();
      f.kind = DOC_EXT.test(low) || /readme/i.test(low) ? 'doc' : /\.(csv|tsv|json|log)$/.test(low) ? 'data' : 'code';
    }
  } catch (e) { console.warn(path, e); f.kind = 'skip'; f.err = String(e); }
  return f;
}
async function addFiles(list) {
  $('#fileList').insertAdjacentHTML('beforeend', '<span id="reading">읽는 중…</span>');
  for (const file of list) {
    if (/\.zip$/i.test(file.name)) {
      const z = await JSZip.loadAsync(file);
      for (const [name, ent] of Object.entries(z.files)) {
        if (ent.dir || SKIP.test(name)) continue;
        state.files.push(await readOne(name, await ent.async('blob')));
      }
    } else state.files.push(await readOne(file.webkitRelativePath || file.name, file));
  }
  $('#reading')?.remove();
  renderFileList();
}
function renderFileList() {
  const icon = { doc: '📄', code: '💻', data: '📊', image: '🖼', skip: '' };
  $('#fileList').innerHTML = state.files.map(f => `<span class="${f.kind === 'skip' ? 'skip' : ''}" title="${esc(f.err || '')}">${icon[f.kind]} ${esc(f.path)}</span>`).join('')
    + (state.files.length ? ` <button class="ghost" id="clearFiles">비우기</button>` : '');
  $('#clearFiles')?.addEventListener('click', e => { e.preventDefault(); state.files = []; renderFileList(); });
}

/* ---------- 2. 프롬프트 ---------- */
function buildSources() {
  const used = state.files.filter(f => f.kind !== 'skip');
  const tree = used.map(f => `- ${f.path} (${f.kind})`).join('\n');
  const order = { doc: 0, data: 1, code: 2 };
  const texts = used.filter(f => f.text).sort((a, b) => order[a.kind] - order[b.kind] || (/readme/i.test(b.path) - /readme/i.test(a.path)));
  let budget = BUDGET, parts = [];
  for (const f of texts) {
    const cap = Math.min(f.kind === 'doc' ? DOC_CAP : CODE_CAP, budget);
    if (cap < 500) { parts.push(`<file path="${f.path}">(분량 초과로 생략)</file>`); continue; }
    const t = f.text.replace(/\s+\n/g, '\n').slice(0, cap);
    budget -= t.length;
    parts.push(`<file path="${f.path}">\n${t}${f.text.length > cap ? '\n…(이하 생략)' : ''}\n</file>`);
  }
  const images = used.filter(f => f.kind === 'image').slice(0, MAX_IMAGES);
  return { tree, body: parts.join('\n\n'), images };
}

const SCHEMA = `{
  "title": "발표 제목 (자료의 프로젝트명 기반)",
  "subtitle": "한 줄 부제",
  "summary": "자료를 읽고 파악한 프로젝트 요약 2~3문장 (분야, 무엇을 만들었고 어디까지 했는지)",
  "field": "분야 (예: 임베디드/IoT, 컴퓨터비전, 웹서비스, 기계설계, 화학실험 …)",
  "requirements": [{"item": "요구 항목 원문", "slides": [2,3], "covered": true, "note": "자료에서 무엇으로 채웠는지 또는 부족한 점"}],
  "gaps": ["자료에 없어서 발표자가 채워야 할 것 (구체적으로)"],
  "slides": [{
    "layout": "title | section | bullets | two-col | flow | metrics | timeline | image | table | quote | end",
    "kicker": "섹션 이름 (요구 항목명과 맞춤)",
    "title": "주장형 제목: 이 장에서 청중이 가져갈 결론 한 문장",
    "bullets": ["짧은 근거 (최대 4개, 각 40자 이내)"],
    "left": {"heading": "", "items": []}, "right": {"heading": "", "items": []},
    "steps": [{"label": "구성요소/단계", "desc": "역할 한 줄"}],
    "metrics": [{"value": "92.4%", "label": "무엇의 수치인지"}],
    "timeline": [{"when": "캡스톤2 1~4주", "what": "할 일", "done": false}],
    "image": "자료 목록에 있는 이미지 경로 그대로 (없으면 빈 문자열)",
    "table": {"head": ["", ""], "rows": [["", ""]]},
    "quote": "",
    "notes": "발표 대본: 실제로 말할 구어체 문장. seconds 길이에 맞게 (1초≈4~5글자)",
    "seconds": 40,
    "sources": ["근거가 된 파일 경로"]
  }]
}`;

function systemPrompt() {
  return `당신은 대학·연구·기업 발표를 수백 번 코칭한 한국어 발표자료 디자이너입니다. 사용자가 올린 프로젝트 자료를 끝까지 읽고, 과제 요구사항의 항목을 빠짐없이 다루는 발표 덱을 JSON으로 설계합니다.

원칙
1. 근거: 자료에 있는 사실·수치·구성만 씁니다. 지어내지 않습니다. 자료에 없지만 요구사항상 꼭 필요한 내용은 해당 자리에 "[확인 필요: 무엇]"을 넣고 gaps에 적습니다. 관련연구처럼 일반 지식으로 채울 수 있는 항목은 널리 알려진 사실만 쓰고 note에 "일반 지식 기반, 출처 보강 필요"라고 표시합니다.
2. 구조: 요구사항 항목 순서를 그대로 목차로 삼습니다. 표지(title) → 항목별 슬라이드 → 마무리(end). 항목이 하나도 빠지면 안 됩니다. 각 슬라이드 kicker는 해당 요구 항목명입니다.
3. 시간: seconds 합계 = 발표 시간(초) ±10%. 슬라이드 하나에 30~70초. 5분이면 보통 6~9장. 표지는 10~15초.
4. 한 장 한 메시지: title은 명사구가 아니라 결론 문장("YOLOv8로 실시간 30fps 검출 달성"). bullets는 최대 4개, 각 40자 이내, 문장 끝 마침표 없음.
5. 시각화 선택: 시스템 구성·처리 과정 → flow(3~5단계), 결과 수치 → metrics(2~4개, 자료의 실제 숫자), 일정·향후 계획 → timeline, 비교(기존 vs 우리, 문제 vs 해결) → two-col, 표 데이터 → table, 결과 그래프·사진·구성도 이미지가 자료에 있으면 → image(경로를 목록 그대로). 같은 레이아웃을 3장 연속 쓰지 않습니다.
6. 대본(notes): 발표자가 그대로 읽어도 자연스러운 존댓말 구어체. 화면 글자를 읽지 말고 해설하세요. 슬라이드 사이 연결 문장을 넣습니다.
7. 질의응답이 있으면 마지막 end 슬라이드 notes에 예상 질문 3개와 짧은 답변을 적습니다.
8. 레이아웃에 쓰지 않는 필드는 생략해도 됩니다.

출력: 설명 없이 아래 형태의 JSON 하나만 출력합니다.
${SCHEMA}`;
}

function userContent({ tree, body, images }, req, minutes, team) {
  const content = [];
  images.forEach(im => {
    content.push({ type: 'text', text: `이미지: ${im.path}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: im.dataUrl.split(',')[1] } });
  });
  content.push({ type: 'text', text:
`# 과제 요구사항
${req || '(요구사항 없음: 자료에 맞는 일반적인 프로젝트 발표 구성으로)'}

# 조건
- 발표 시간: ${minutes}분 (= ${minutes * 60}초)
- 발표자/팀: ${team || '(미상)'}

# 자료 파일 목록
${tree || '(없음)'}

# 자료 내용
${body || '(텍스트 자료 없음)'}

위 자료를 근거로, 요구사항 항목에 맞춘 발표 덱 JSON을 만드세요.` });
  return content;
}

/* ---------- 3. Claude 호출 ---------- */
async function callClaude(system, content, maxTokens = 16000) {
  const key = settings.key;
  if (!key) { $('#settings').showModal(); throw new Error('API 키가 필요합니다'); }
  state.abort = new AbortController();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: state.abort.signal,
    headers: {
      'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model: settings.model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || res.statusText);
  return data.content.map(c => c.text || '').join('');
}
function parseJson(text) {
  const t = text.replace(/```(?:json)?/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('JSON을 찾지 못했습니다');
  return JSON.parse(t.slice(a, b + 1));
}
function normalize(deck) {
  deck.slides = (deck.slides || []).map(s => ({ layout: 'bullets', bullets: [], notes: '', seconds: 40, sources: [], ...s }));
  deck.requirements ||= []; deck.gaps ||= [];
  deck.team ||= $('#team').value;
  return deck;
}

function log(msg) { $('#progLog').insertAdjacentHTML('beforeend', `<li>${esc(msg)}</li>`); }
async function generate() {
  if (!settings.key) { $('#settings').showModal(); toast('API 키를 넣거나, "API 키 없이"를 쓰세요'); return; }
  if (!state.files.length && !$('#req').value.trim()) { toast('자료나 요구사항을 넣어 주세요'); return; }
  show('step2'); $('#progLog').innerHTML = '';
  const src = buildSources();
  const used = state.files.filter(f => f.kind !== 'skip');
  log(`파일 ${used.length}개 읽음 (문서 ${used.filter(f => f.kind === 'doc').length}, 코드 ${used.filter(f => f.kind === 'code').length}, 이미지 ${src.images.length})`);
  log(`AI(${settings.model})가 자료를 분석하고 요구사항별로 덱을 설계하는 중… 보통 30초~2분`);
  $('#progTitle').textContent = 'AI가 덱을 짜는 중…';
  try {
    const text = await callClaude(systemPrompt(), userContent(src, $('#req').value.trim(), +$('#minutes').value || 5, $('#team').value));
    state.deck = normalize(parseJson(text));
    state.cur = 0; save();
    show('step3');
  } catch (e) {
    if (e.name === 'AbortError') { show('step1'); return; }
    log('⚠ ' + e.message); $('#progTitle').textContent = '실패했어요';
  }
}

/* ---------- 4. 렌더 ---------- */
const ed = (k, v, tag = 'span', cls = '') => `<${tag} class="${cls}" contenteditable data-k="${k}">${esc(v)}</${tag}>`;
const list = (k, arr) => `<ul>${(arr || []).map((b, i) => ed(`${k}.${i}`, b, 'li')).join('')}</ul>`;
function imgFor(path) { return state.files.find(f => f.kind === 'image' && (f.path === path || f.path.endsWith('/' + path) || path?.endsWith(f.path))); }

function slideHTML(s, i, n) {
  const d = state.deck, head = `${s.kicker ? ed('kicker', s.kicker, 'div', 'kicker') : ''}`;
  let body = '';
  switch (s.layout) {
    case 'title':
      body = `${head}${ed('title', s.title || d.title, 'h1')}${ed('subtitle', s.subtitle ?? d.subtitle ?? '', 'div', 'sub')}<div class="meta">${ed('team', s.team ?? d.team ?? '')}</div>`; break;
    case 'section': case 'quote': case 'end':
      body = s.layout === 'quote'
        ? `${head}<blockquote contenteditable data-k="quote">${esc(s.quote || s.title)}</blockquote>`
        : `${head}${ed('title', s.title, 'h1')}${s.bullets?.length ? `<div class="sub">${esc(s.bullets.join(' · '))}</div>` : ''}`; break;
    case 'two-col':
      body = `${head}${ed('title', s.title, 'h2')}<div class="cols">${['left', 'right'].map(c => `<div class="col">${ed(`${c}.heading`, s[c]?.heading || '', 'h3')}${list(`${c}.items`, s[c]?.items)}</div>`).join('')}</div>`; break;
    case 'flow':
      body = `${head}${ed('title', s.title, 'h2')}<div class="flow">${(s.steps || []).map((st, j) => `${j ? '<div class="arrow">→</div>' : ''}<div class="node">${ed(`steps.${j}.label`, st.label, 'b')}${ed(`steps.${j}.desc`, st.desc || '', 'span')}</div>`).join('')}</div>${s.bullets?.length ? `<div style="margin-top:26px">${list('bullets', s.bullets)}</div>` : ''}`; break;
    case 'metrics':
      body = `${head}${ed('title', s.title, 'h2')}<div class="metrics">${(s.metrics || []).map((m, j) => `<div class="metric">${ed(`metrics.${j}.value`, m.value, 'b')}${ed(`metrics.${j}.label`, m.label, 'span')}</div>`).join('')}</div>`; break;
    case 'timeline':
      body = `${head}${ed('title', s.title, 'h2')}<div class="timeline">${(s.timeline || []).map((t, j) => `<div class="tl ${t.done ? '' : 'todo'}">${ed(`timeline.${j}.when`, t.when, 'b')}${ed(`timeline.${j}.what`, t.what, 'p')}</div>`).join('')}</div>`; break;
    case 'image': {
      const im = imgFor(s.image);
      body = `${head}${ed('title', s.title, 'h2')}<div class="imgbox">${im ? `<img src="${im.dataUrl}" alt="">` : `<div class="ph">이미지 자리<br>${esc(s.image || '')}</div>`}<div>${list('bullets', s.bullets)}</div></div>`; break;
    }
    case 'table':
      body = `${head}${ed('title', s.title, 'h2')}<table class="tbl"><tr>${(s.table?.head || []).map((h, j) => `<th contenteditable data-k="table.head.${j}">${esc(h)}</th>`).join('')}</tr>${(s.table?.rows || []).map((r, ri) => `<tr>${r.map((c, ci) => `<td contenteditable data-k="table.rows.${ri}.${ci}">${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`; break;
    default:
      body = `${head}${ed('title', s.title, 'h2')}${list('bullets', s.bullets)}`;
  }
  const foot = s.layout === 'title' || s.layout === 'section' ? '' : `<div class="foot">${i + 1} / ${n}</div>`;
  return `<div class="slide t-${state.theme} L-${s.layout}" data-i="${i}">${body}${foot}</div>`;
}
function fit(wrap) {
  const el = wrap.querySelector('.slide'); if (!el) return;
  el.style.transform = `scale(${wrap.clientWidth / 1280})`;
}
function setPath(obj, path, val) {
  const ks = path.split('.'); let o = obj;
  ks.slice(0, -1).forEach((k, i) => { o[k] ??= /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; });
  o[ks.at(-1)] = val;
}

function renderEditor() {
  const d = state.deck; if (!d) return show('step1');
  $('#theme2').innerHTML = Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${k === state.theme ? 'selected' : ''}>디자인: ${v}</option>`).join('');
  const total = d.slides.reduce((a, s) => a + (+s.seconds || 0), 0);
  $('#timeSum').textContent = `· ${d.slides.length}장 · ${Math.floor(total / 60)}분 ${total % 60}초`;
  $('#reqCheck').innerHTML = d.requirements.map(r => `<li class="${r.covered === false ? 'miss' : ''}">${esc(r.item)} <small>${r.slides?.length ? '→ ' + r.slides.join(', ') + '장' : ''}${r.note ? ' · ' + esc(r.note) : ''}</small></li>`).join('') || '<li>요구사항 없음</li>';
  $('#gaps').innerHTML = d.gaps.length ? `<div class="gap"><b>채워야 할 것</b><br>${d.gaps.map(esc).join('<br>')}</div>` : '';
  $('#thumbs').innerHTML = d.slides.map((s, i) => `<li class="${i === state.cur ? 'on' : ''}" data-i="${i}"><i>${i + 1}</i><span>${esc(s.title || (s.layout === "title" ? d.title : s.layout))}</span><small>${s.seconds || ''}s</small></li>`).join('');
  renderCurrent();
}
function renderCurrent() {
  const d = state.deck, s = d.slides[state.cur];
  const wrap = $('#slideWrap');
  wrap.innerHTML = slideHTML(s, state.cur, d.slides.length);
  fit(wrap);
  $('#edTitle').textContent = `${state.cur + 1}장 · ${s.layout}${s.sources?.length ? ' · 근거: ' + s.sources.join(', ') : ''}`;
  $('#notes').value = s.notes || '';
  $$('#thumbs li').forEach(li => li.classList.toggle('on', +li.dataset.i === state.cur));
}

/* ---------- 5. 수정 ---------- */
function deckDigest() { return state.deck.slides.map((s, i) => `${i + 1}. [${s.layout}] ${s.title}`).join('\n'); }
async function redoSlide() {
  const ask = $('#redoText').value.trim() || '더 명확하고 시각적으로 다시 설계';
  const s = state.deck.slides[state.cur];
  $('#redo').disabled = true; $('#redo').textContent = '고치는 중…';
  try {
    const src = buildSources();
    const text = await callClaude(systemPrompt() + '\n\n지금은 슬라이드 한 장만 고칩니다. 슬라이드 객체 하나만 JSON으로 출력하세요.', [{ type: 'text', text:
`# 덱 전체 목차\n${deckDigest()}\n\n# 고칠 슬라이드 (${state.cur + 1}장)\n${JSON.stringify(s, null, 1)}\n\n# 요청\n${ask}\n\n# 자료 (참고)\n${src.tree}\n${src.body.slice(0, 60000)}` }], 4000);
    state.deck.slides[state.cur] = { ...s, ...parseJson(text) };
    $('#redoText').value = ''; save(); renderEditor(); toast('고쳤어요');
  } catch (e) { toast('실패: ' + e.message, 5000); }
  $('#redo').disabled = false; $('#redo').textContent = '↻ AI로 다시';
}
async function fixAll() {
  const ask = prompt('덱 전체에 무엇을 바꿀까요?\n예) 7분으로 늘려줘 / 관련연구를 2장으로 / 더 쉬운 말로 / 결과를 앞쪽으로');
  if (!ask) return;
  toast('덱 전체를 고치는 중… (30초~1분)', 60000);
  try {
    const text = await callClaude(systemPrompt() + '\n\n지금은 기존 덱을 요청에 맞게 고칩니다. 같은 스키마의 덱 JSON 전체를 출력하세요.', [{ type: 'text', text:
`# 현재 덱\n${JSON.stringify(state.deck)}\n\n# 요청\n${ask}` }]);
    state.deck = normalize(parseJson(text)); state.cur = Math.min(state.cur, state.deck.slides.length - 1);
    save(); renderEditor(); toast('반영했어요');
  } catch (e) { toast('실패: ' + e.message, 5000); }
}

/* ---------- 6. 내보내기 ---------- */
function renderPreflight() {
  const d = state.deck, items = [];
  const total = d.slides.reduce((a, s) => a + (+s.seconds || 0), 0), target = (+$('#minutes').value || 5) * 60;
  items.push([Math.abs(total - target) <= target * 0.15, `총 ${Math.floor(total / 60)}분 ${total % 60}초 (목표 ${target / 60}분)`]);
  const miss = d.requirements.filter(r => r.covered === false);
  items.push([!miss.length, miss.length ? `요구사항 미충족: ${miss.map(r => r.item).join(', ')}` : '요구사항 항목 모두 반영']);
  const todo = d.slides.flatMap((s, i) => JSON.stringify(s).includes('확인 필요') ? [i + 1] : []);
  items.push([!todo.length, todo.length ? `[확인 필요] 남은 슬라이드: ${todo.join(', ')}장` : '[확인 필요] 표시 없음']);
  const long = d.slides.flatMap((s, i) => (s.bullets || []).some(b => b.length > 50) || (s.bullets || []).length > 5 ? [i + 1] : []);
  items.push([!long.length, long.length ? `글자가 많은 슬라이드: ${long.join(', ')}장` : '슬라이드 글자량 적정']);
  const noImg = d.slides.flatMap((s, i) => s.layout === 'image' && !imgFor(s.image) ? [i + 1] : []);
  items.push([!noImg.length, noImg.length ? `이미지 비어 있음: ${noImg.join(', ')}장 (PPTX에서 직접 넣기)` : '이미지 자리 모두 채움']);
  $('#preflight').innerHTML = items.map(([ok, t]) => `<li class="${ok ? '' : 'miss'}">${esc(t)}</li>`).join('');
}
function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const fname = ext => `${(state.deck.title || 'slides').replace(/[\\/:*?"<>|]/g, '').slice(0, 40)}.${ext}`;

function exportPptx() {
  const d = state.deck, C = THEME_PPT[state.theme], F = 'Malgun Gothic';
  const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE'; p.title = d.title || '';
  const W = 13.333, X = 0.83, CW = W - 2 * X;
  const txt = (sl, t, o) => sl.addText(t ?? '', { fontFace: F, color: C.fg, margin: 0, valign: 'top', ...o });
  const bullets = (sl, arr, o) => arr?.length && sl.addText(arr.map(b => ({ text: b, options: { bullet: { code: '25A0' }, paraSpaceAfter: 14 } })), { fontFace: F, color: C.fg, fontSize: 22, valign: 'top', margin: 0, ...o });
  d.slides.forEach((s, i) => {
    const sl = p.addSlide(); sl.background = { color: s.layout === 'section' ? C.accent : C.bg };
    const kick = () => s.kicker && txt(sl, s.kicker, { x: X, y: 0.55, w: CW, h: 0.4, fontSize: 15, bold: true, color: C.accent });
    const h2 = () => { kick(); txt(sl, s.title, { x: X, y: 0.95, w: CW, h: 1.0, fontSize: 32, bold: true, valign: 'top' }); };
    const T = 2.15, H = 7.5 - T - 0.7;
    switch (s.layout) {
      case 'title':
        sl.addShape(p.ShapeType.rect, { x: X, y: 0.65, w: 0.95, h: 0.1, fill: { color: C.accent } });
        txt(sl, s.title || d.title, { x: X, y: 2.3, w: CW, h: 1.8, fontSize: 46, bold: true, valign: 'bottom' });
        txt(sl, s.subtitle ?? d.subtitle, { x: X, y: 4.25, w: CW, h: 0.7, fontSize: 22, color: C.muted });
        txt(sl, s.team ?? d.team, { x: X, y: 6.4, w: CW, h: 0.5, fontSize: 16, color: C.muted }); break;
      case 'section': case 'end': case 'quote':
        kick(); txt(sl, s.layout === 'quote' ? `“${s.quote || s.title}”` : s.title, { x: X, y: 2.4, w: CW, h: 2.2, fontSize: s.layout === 'end' ? 48 : 40, bold: true, valign: 'middle', align: s.layout === 'end' ? 'center' : 'left', color: s.layout === 'section' ? 'FFFFFF' : C.fg }); break;
      case 'two-col':
        h2(); ['left', 'right'].forEach((c, j) => {
          const x = X + j * (CW / 2 + 0.15), w = CW / 2 - 0.15;
          sl.addShape(p.ShapeType.roundRect, { x, y: T, w, h: H, fill: { color: C.soft }, rectRadius: 0.15, line: { color: C.soft } });
          txt(sl, s[c]?.heading, { x: x + 0.3, y: T + 0.25, w: w - 0.6, h: 0.5, fontSize: 22, bold: true, color: C.accent });
          bullets(sl, s[c]?.items, { x: x + 0.3, y: T + 0.9, w: w - 0.6, h: H - 1.1, fontSize: 18 });
        }); break;
      case 'flow': {
        h2(); const n = (s.steps || []).length || 1, gap = 0.45, w = (CW - gap * (n - 1)) / n, y = T + 0.2, h = s.bullets?.length ? 2.2 : 3;
        (s.steps || []).forEach((st, j) => {
          const x = X + j * (w + gap);
          sl.addShape(p.ShapeType.roundRect, { x, y, w, h, fill: { color: C.soft }, line: { color: C.accent, width: 1 }, rectRadius: 0.15 });
          sl.addText([{ text: st.label, options: { bold: true, fontSize: 18, breakLine: true } }, { text: st.desc || '', options: { fontSize: 13, color: C.muted } }], { x: x + 0.1, y, w: w - 0.2, h, fontFace: F, color: C.fg, align: 'center', valign: 'middle' });
          if (j) txt(sl, '→', { x: x - gap, y, w: gap, h, fontSize: 24, bold: true, color: C.accent, align: 'center', valign: 'middle' });
        });
        bullets(sl, s.bullets, { x: X, y: y + h + 0.35, w: CW, h: 7.5 - (y + h + 0.35) - 0.6, fontSize: 18 }); break;
      }
      case 'metrics': {
        h2(); const m = s.metrics || [], n = m.length || 1, w = CW / n;
        m.forEach((it, j) => {
          const x = X + j * w;
          sl.addShape(p.ShapeType.rect, { x, y: T + 0.6, w: w - 0.35, h: 0.07, fill: { color: C.accent } });
          txt(sl, it.value, { x, y: T + 0.85, w: w - 0.35, h: 1.3, fontSize: 48, bold: true });
          txt(sl, it.label, { x, y: T + 2.2, w: w - 0.35, h: 1, fontSize: 16, color: C.muted });
        }); break;
      }
      case 'timeline': {
        h2(); const t = s.timeline || [], n = t.length || 1, w = CW / n, y = T + 0.7;
        sl.addShape(p.ShapeType.rect, { x: X, y: y + 0.13, w: CW, h: 0.04, fill: { color: C.muted } });
        t.forEach((it, j) => {
          const x = X + j * w;
          sl.addShape(p.ShapeType.ellipse, { x, y, w: 0.3, h: 0.3, fill: { color: it.done ? C.accent : C.bg }, line: { color: C.accent, width: 2.5 } });
          txt(sl, it.when, { x, y: y + 0.55, w: w - 0.25, h: 0.5, fontSize: 15, bold: true, color: C.accent });
          txt(sl, it.what, { x, y: y + 1.05, w: w - 0.25, h: 1.8, fontSize: 16 });
        }); break;
      }
      case 'image': {
        h2(); const im = imgFor(s.image), iw = CW * 0.58;
        if (im) { const r = Math.min(iw / im.w, H / im.h); sl.addImage({ data: im.dataUrl, x: X + (iw - im.w * r) / 2, y: T + (H - im.h * r) / 2, w: im.w * r, h: im.h * r }); }
        else { sl.addShape(p.ShapeType.rect, { x: X, y: T, w: iw, h: H, fill: { color: C.soft }, line: { color: C.muted, dashType: 'dash' } }); txt(sl, '이미지 넣기: ' + (s.image || ''), { x: X, y: T, w: iw, h: H, fontSize: 14, color: C.muted, align: 'center', valign: 'middle' }); }
        bullets(sl, s.bullets, { x: X + iw + 0.4, y: T, w: CW - iw - 0.4, h: H, fontSize: 18 }); break;
      }
      case 'table': {
        h2(); const rows = [(s.table?.head || []).map(h => ({ text: h, options: { bold: true, color: C.accent } })), ...(s.table?.rows || [])];
        if (rows.length) sl.addTable(rows, { x: X, y: T, w: CW, fontFace: F, fontSize: 16, color: C.fg, border: { type: 'solid', color: C.soft, pt: 1 } }); break;
      }
      default: h2(); bullets(sl, s.bullets, { x: X, y: T, w: CW, h: H, fontSize: 24 });
    }
    if (!['title', 'section'].includes(s.layout)) txt(sl, `${i + 1} / ${d.slides.length}`, { x: W - X - 1.5, y: 7.0, w: 1.5, h: 0.3, fontSize: 11, color: C.muted, align: 'right' });
    if (s.notes) sl.addNotes(s.notes);
  });
  p.writeFile({ fileName: fname('pptx') });
}
function exportScript() {
  const d = state.deck; let t = 0;
  const lines = d.slides.map((s, i) => { const a = t; t += +s.seconds || 0; return `[${i + 1}] ${s.title}  (${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}~, ${s.seconds}초)\n${s.notes || ''}\n`; });
  download(fname('txt'), new Blob([`${d.title}\n\n${lines.join('\n')}`], { type: 'text/plain;charset=utf-8' }));
}
function exportPdf() {
  const d = state.deck;
  $('#print').innerHTML = d.slides.map((s, i) => slideHTML(s, i, d.slides.length)).join('');
  $$('#print [contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
  setTimeout(() => window.print(), 300);
}
function present() {
  const box = $('#present'); box.hidden = false; let i = state.cur;
  const draw = () => {
    box.innerHTML = slideHTML(state.deck.slides[i], i, state.deck.slides.length);
    box.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
    const el = box.firstElementChild; el.style.transform = `scale(${Math.min(innerWidth / 1280, innerHeight / 720)})`;
  };
  const key = e => {
    if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) i = Math.min(i + 1, state.deck.slides.length - 1);
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) i = Math.max(i - 1, 0);
    else if (e.key === 'Escape') { close(); return; } else return;
    e.preventDefault(); draw();
  };
  const close = () => { box.hidden = true; removeEventListener('keydown', key); document.fullscreenElement && document.exitFullscreen(); };
  addEventListener('keydown', key); box.onclick = () => { i = Math.min(i + 1, state.deck.slides.length - 1); draw(); };
  box.requestFullscreen?.().catch(() => {}); draw();
}

/* ---------- 저장 ---------- */
function save() { try { localStorage.setItem('ss.deck', JSON.stringify({ deck: state.deck, theme: state.theme })); } catch {} }
function restore() {
  try { const v = JSON.parse(localStorage.getItem('ss.deck')); if (v?.deck) { state.deck = v.deck; state.theme = v.theme || 'clean'; return true; } } catch {}
  return false;
}

/* ---------- 이벤트 ---------- */
$('#presets').innerHTML = Object.keys(PRESETS).map(k => `<button type="button">${k}</button>`).join('');
$('#presets').addEventListener('click', e => {
  const k = e.target.textContent; if (!PRESETS[k]) return;
  $('#req').value = PRESETS[k]; const m = PRESETS[k].match(/(\d+)분/); if (m) $('#minutes').value = m[1];
});
$('#req').addEventListener('input', () => { const m = $('#req').value.match(/(\d+)\s*분\s*(발표|이내|내외)?/); if (m) $('#minutes').value = m[1]; });
const drop = $('#drop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); });
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') $('#fileInput').click(); });
$('#fileInput').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
$('#theme').addEventListener('change', e => state.theme = e.target.value);
$('#go').addEventListener('click', generate);
$('#cancel').addEventListener('click', () => state.abort?.abort());
$('#manual').addEventListener('click', () => {
  show('stepManual');
  const src = buildSources();
  const full = `${systemPrompt()}\n\n${userContent({ ...src, images: [] }, $('#req').value.trim(), +$('#minutes').value || 5, $('#team').value).map(c => c.text).join('\n')}${src.images.length ? `\n\n(참고 이미지 파일: ${src.images.map(i => i.path).join(', ')}. 첨부했다면 함께 보고 image 필드에 이 경로를 쓰세요.)` : ''}`;
  $('#copyPrompt').onclick = async () => { await navigator.clipboard.writeText(full); toast('복사했어요. AI 채팅에 붙여 넣으세요'); };
  $('#promptSize').textContent = `${full.length.toLocaleString()}자`;
});
$('#loadJson').addEventListener('click', () => {
  try { state.deck = normalize(parseJson($('#pasteJson').value)); state.cur = 0; save(); show('step3'); }
  catch (e) { toast('JSON을 읽지 못했어요: ' + e.message, 5000); }
});
$$('[data-back]').forEach(b => b.addEventListener('click', () => show(b.dataset.back === '1' ? 'step1' : 'step3')));
$('#thumbs').addEventListener('click', e => { const li = e.target.closest('li'); if (li) { state.cur = +li.dataset.i; renderCurrent(); } });
$('#theme2').addEventListener('change', e => { state.theme = e.target.value; save(); renderCurrent(); });
$('#slideWrap').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return;
  setPath(state.deck.slides[state.cur], k, e.target.innerText.trim()); save();
  if (k === 'title') $(`#thumbs li[data-i="${state.cur}"] span`).textContent = e.target.innerText.trim();
});
$('#notes').addEventListener('input', e => { state.deck.slides[state.cur].notes = e.target.value; save(); });
$('#redo').addEventListener('click', redoSlide);
$('#redoText').addEventListener('keydown', e => { if (e.key === 'Enter') redoSlide(); });
$('#fixAll').addEventListener('click', fixAll);
$('#toExport').addEventListener('click', () => show('step4'));
$('#exPptx').addEventListener('click', exportPptx);
$('#exPdf').addEventListener('click', exportPdf);
$('#exScript').addEventListener('click', exportScript);
$('#exPresent').addEventListener('click', present);
$('#exJson').addEventListener('click', () => download(fname('json'), new Blob([JSON.stringify(state.deck, null, 1)], { type: 'application/json' })));
addEventListener('resize', () => fit($('#slideWrap')));
addEventListener('keydown', e => {
  if ($('#step3').hidden || e.target.closest('[contenteditable],input,textarea')) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { state.cur = Math.min(state.cur + 1, state.deck.slides.length - 1); renderCurrent(); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { state.cur = Math.max(state.cur - 1, 0); renderCurrent(); }
});

// 설정
$('#openSettings').addEventListener('click', () => { $('#apiKey').value = settings.key; $('#model').value = settings.model; $('#remember').checked = !!localStorage.getItem('ss.key'); $('#settings').showModal(); });
$('#settings').addEventListener('close', () => {
  const k = $('#apiKey').value.trim();
  sessionStorage.setItem('ss.key', k);
  if ($('#remember').checked) localStorage.setItem('ss.key', k); else localStorage.removeItem('ss.key');
  localStorage.setItem('ss.model', $('#model').value);
});

// 예시 덱
async function loadDemo() {
  state.deck = normalize(await (await fetch('demo.json')).json()); state.cur = 0; show('step3');
}
$('#demo').addEventListener('click', loadDemo);
const qs = new URLSearchParams(location.search);
if (qs.has('debug')) addEventListener('error', e => document.body.dataset.err = (document.body.dataset.err || '') + e.message + '|');
if (qs.has('demo')) loadDemo().then(() => {
  const v = qs.get('demo');
  if (v === 'export') show('step4');
  if (v === 'print') { $('#print').innerHTML = state.deck.slides.map((s, i) => slideHTML(s, i, state.deck.slides.length)).join(''); document.body.classList.add('printview'); }
  if (/^\d+$/.test(v)) { state.cur = +v; renderCurrent(); }
});
// 이어서 하기
else if (restore()) {
  const b = document.createElement('button'); b.className = 'ghost'; b.textContent = `↩ 이어서 하기: ${state.deck.title || '지난 덱'}`;
  b.onclick = () => show('step3'); $('.actions').append(b);
}

// 자체 테스트 훅 (?selftest): 브라우저에서 ZIP 해석·PPTX 생성을 확인
if (qs.has('selftest')) import('./test/selftest.js').then(m => m.run({ state, addFiles, buildSources, exportPptx, systemPrompt, userContent, normalize }));
