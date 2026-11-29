// ai.js: 발표 유형별 구성(블루프린트), 프롬프트, Claude API 호출(스트리밍), JSON 해석

/* ---------- 발표 유형: 유형마다 목차·레이아웃·심사 관점이 다름 ---------- */
export const TYPES = {
  auto: { name: '자동 판단', icon: '✨', desc: '자료와 공지를 보고 AI가 고름' },
  capstone_mid: {
    name: '캡스톤 중간발표', icon: '🛠', minutes: 5, judge: '캡스톤디자인 심사 교수',
    req: '- 발표시간: 팀별 5분 발표 + 5분 질의응답\n- 발표내용: 주제선정 이유, 관련연구, 전체시스템 구성, 현재까지의 구현결과, 향후 계획(캡스톤2 연계사항)',
    flow: [['주제선정 이유', '문제의 크기와 필요성, 왜 이 주제인가', 'two-col, bullets'], ['관련연구', '기존 방법·제품과 한계, 우리 차별점', 'table, two-col'], ['전체시스템 구성', '구성요소와 데이터 흐름', 'flow, image'], ['현재까지의 구현결과', '된 것과 안 된 것, 실제 수치·화면', 'metrics, chart, image'], ['향후 계획', '다음 학기 주차별 계획과 리스크', 'timeline']],
    tips: ['심사위원은 "실제로 동작하는가"를 본다: 결과 화면·수치를 앞세움', '진행률은 정직하게: 완료/진행 중/예정 구분', '향후 계획은 주차·산출물 단위로 구체적으로'],
  },
  capstone_final: {
    name: '최종발표·졸업작품', icon: '🎓', minutes: 10, judge: '졸업작품 심사위원',
    req: '- 발표시간: 10분\n- 발표내용: 문제 정의와 동기, 관련연구, 제안 방법(시스템 구조), 구현, 실험 및 평가, 시연, 결론과 한계, 향후 과제',
    flow: [['문제와 동기', '누가 왜 겪는 문제인가', 'two-col, quote'], ['관련연구', '기존 접근과 한계', 'table'], ['제안 방법', '핵심 아이디어와 구조', 'flow, image'], ['구현', '기술 스택, 주요 모듈', 'bullets, image'], ['실험·평가', '기준선 대비 결과', 'chart, metrics, table'], ['시연', '실제 동작 장면', 'image'], ['결론·한계', '기여 3가지와 한계', 'bullets'], ['향후 과제', '확장 방향', 'timeline, bullets']],
    tips: ['결과는 반드시 비교 기준(기존 방법·목표치)과 함께', '기여(Contribution)를 3개 이내로 선명하게', '한계를 먼저 말하면 질문이 줄어든다'],
  },
  paper: {
    name: '논문·연구 세미나', icon: '📑', minutes: 15, judge: '학회 청중과 지도교수',
    req: '- 발표시간: 15분\n- 발표내용: 연구 배경, 연구 질문, 방법, 실험 설정, 주요 결과, 해석과 한계, 결론',
    flow: [['배경', '이 분야의 문제와 공백', 'bullets'], ['연구 질문', '이 연구가 답하려는 질문 한 문장', 'quote'], ['방법', '모델·절차', 'flow, image'], ['실험 설정', '데이터·지표·비교 대상', 'table'], ['결과', '한 장에 한 결과, 수치로', 'chart, metrics'], ['해석·한계', '왜 그런 결과인가, 무엇이 남는가', 'two-col'], ['결론', '핵심 메시지와 토의 질문', 'bullets']],
    tips: ['한 장 한 결과, 그래프 축과 지표를 말로 설명', '연구 질문을 초반에 한 문장으로 못 박기'],
  },
  lab: {
    name: '실험 보고', icon: '🧪', minutes: 7, judge: '실험 과목 담당 교수·조교',
    req: '- 발표시간: 7분\n- 발표내용: 실험 목적, 이론 배경, 실험 장치와 방법, 측정 결과(표·그래프), 오차 분석, 결론',
    flow: [['실험 목적', '무엇을 확인하려 했나', 'bullets'], ['이론', '핵심 식과 예상값', 'bullets'], ['장치·방법', '구성과 절차', 'flow, image'], ['결과', '측정값 vs 이론값', 'chart, table'], ['오차 분석', '오차 크기와 원인', 'table, bullets'], ['결론', '목적 달성 여부', 'bullets']],
    tips: ['이론값과 측정값을 같은 표/차트에서 비교', '오차율은 숫자로, 원인은 구체적으로'],
  },
  class: {
    name: '수업 발표·조사', icon: '🗣', minutes: 10, judge: '수업 담당 교수와 수강생',
    req: '- 발표시간: 10분\n- 발표내용: 주제 소개, 핵심 개념, 사례와 근거, 비교·쟁점, 정리, 토론 질문',
    flow: [['도입', '질문이나 사례로 시작', 'quote, image'], ['핵심 개념', '쉬운 말과 비유', 'bullets, flow'], ['사례·근거', '구체적 사례와 데이터', 'image, chart, metrics'], ['비교·쟁점', '관점 비교', 'two-col, table'], ['정리', '핵심 3줄', 'bullets'], ['토론 질문', '청중에게 던질 질문', 'quote']],
    tips: ['청중 참여 질문을 1개 이상', '전문용어는 처음 나올 때 한 줄로 풀어서'],
  },
  pitch: {
    name: '제안서·피칭', icon: '🚀', minutes: 5, judge: '투자자·공모전 심사위원',
    req: '- 발표시간: 5분\n- 발표내용: 문제와 고객, 해결책, 시장과 경쟁, 비즈니스 모델, 추진 일정, 팀, 요청 사항',
    flow: [['문제', '고객이 겪는 문제의 크기를 숫자로', 'metrics, quote'], ['해결책', '우리가 만드는 것', 'image, flow'], ['시장·경쟁', '시장 규모와 경쟁 우위', 'table, metrics'], ['비즈니스 모델', '어떻게 돈을 버나', 'flow'], ['견인 지표', '지금까지의 성과', 'chart, metrics'], ['로드맵', '단계별 일정', 'timeline'], ['팀', '왜 우리 팀인가', 'two-col'], ['요청', '구체적인 요청(금액·지원)', 'quote']],
    tips: ['첫 장에서 숫자로 관심 끌기', '마지막은 구체적 요청으로 끝내기'],
  },
  report: {
    name: '업무·진행 보고', icon: '📊', minutes: 5, judge: '팀장·의사결정자',
    req: '- 발표시간: 5분\n- 발표내용: 핵심 요약, 주요 지표, 진행 상황, 이슈와 리스크, 다음 계획, 요청 사항',
    flow: [['요약', '결론 먼저 한 장', 'metrics, bullets'], ['지표', '목표 대비 수치', 'chart, metrics'], ['진행 상황', '완료/진행/지연', 'table, timeline'], ['이슈·리스크', '영향과 대응', 'two-col'], ['다음 계획', '일정과 담당', 'timeline'], ['요청', '결정이 필요한 것', 'bullets']],
    tips: ['결론부터, 근거는 뒤에', '결정이 필요한 사항을 명시'],
  },
};

/* ---------- 자료 → 프롬프트 재료 ---------- */
export const BUDGET = 150000;
// 코드 구조 요약: 함수·클래스 선언, 바로 아래 설명(docstring), 주석, 상수
export function codeOutline(text) {
  const lines = text.split('\n'), out = [];
  const decl = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:def |class |function\*? |func |fn |struct |interface |enum |type |impl |public |private |protected |static |@\w+)/;
  const constant = /^\s*(?:export\s+)?(?:const |let |var )?[A-Z][A-Z0-9_]{2,}\s*[=:]/;
  const comment = /^\s*(#(?!!)|\/\/|\/\*\*|\* |--\s)/;
  const arrow = /^\s*(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\(?[\w\s,{}=]*\)?\s*=>/;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim() || l.length > 240) continue;
    if (decl.test(l) || arrow.test(l)) {
      out.push(l);
      const nx = (lines[i + 1] || '').trim();
      if (/^("""|'''|\/\*\*|#)/.test(nx)) out.push(lines[i + 1].replace(/("""|''')\s*$/, '').slice(0, 200));
    } else if (constant.test(l) || comment.test(l)) out.push(l.slice(0, 200));
  }
  return out.join('\n');
}
// HTML: 화면에 보이는 글자 + 스크립트 구조
function htmlDigest(text) {
  try {
    const d = new DOMParser().parseFromString(text, 'text/html');
    const scripts = [...d.querySelectorAll('script')].map(x => x.textContent).join('\n');
    d.querySelectorAll('script,style,svg,noscript').forEach(x => x.remove());
    const visible = (d.title ? `[제목] ${d.title}\n` : '') + (d.body?.textContent || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
    return `[화면 글자]\n${visible}\n\n[스크립트 구조]\n${codeOutline(scripts)}`;
  } catch { return text; }
}
// 파일 하나를 cap 글자 안으로: 문서·데이터는 앞에서부터, 코드는 앞부분 + 구조 요약
function fitText(f, cap) {
  const t = f.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  if (t.length <= cap) return { body: t, note: '' };
  if (f.kind === 'code') {
    const src = /\.html?$/i.test(f.path) ? htmlDigest(t) : null;
    if (src && src.length <= cap) return { body: src, note: '(HTML은 화면 글자와 스크립트 구조만)' };
    const outline = codeOutline(src || t), headLen = Math.min(2500, Math.floor(cap * 0.3));
    const body = (src || t).slice(0, headLen) + '\n…\n[구조 요약: 함수·클래스·주석]\n' + outline.slice(0, cap - headLen - 40);
    return { body, note: '(앞부분 + 구조 요약)' };
  }
  return { body: t.slice(0, cap), note: '(이하 생략)' };
}
// 개인정보 가리기: 이메일, 전화번호, 주민등록번호, 카드번호
export function maskPII(t) {
  return t.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[이메일]')
    .replace(/\b\d{6}\s?-\s?[1-4]\d{6}\b/g, '[주민번호]')
    .replace(/\b(?:\d{4}[- ]){3}\d{4}\b/g, '[카드번호]')
    .replace(/(?<!\d)(?:\+82[- ]?)?0\d{1,2}[- .]?\d{3,4}[- .]?\d{4}(?!\d)/g, '[전화번호]');
}
export function buildSources(files, opt = {}) {
  const used = files.filter(f => f.kind !== 'skip');
  const tree = used.map(f => `- ${f.path} (${f.kind}${f.from ? `, ${f.from} 안의 그림` : ''}${f.scan ? ', 스캔 페이지' : ''})`).join('\n');
  const order = { doc: 0, data: 1, code: 2 };
  const key = /readme|보고서|report|요구|공지|안내|가이드|interface|설계|design/i;
  const texts = used.filter(f => f.text?.trim()).sort((a, b) => order[a.kind] - order[b.kind] || (key.test(b.path) - key.test(a.path)) || a.text.length - b.text.length);
  // 1단계: 종류별 기본 몫  2단계: 남은 예산을 잘린 파일에 고르게 더 나눔 (문서 > 데이터 > 코드)
  const base = { doc: 40000, data: 12000, code: 8000 };
  const alloc = texts.map(f => Math.min(f.text.length, base[f.kind] || 8000));
  let rest = BUDGET - alloc.reduce((x, y) => x + y, 0);
  if (rest < 0) { // 기본 몫만으로도 넘치면 우선순위 낮은 것부터 줄임
    for (let i = texts.length - 1; i >= 0 && rest < 0; i--) { const cut = Math.min(alloc[i] - 600, -rest); if (cut > 0) { alloc[i] -= cut; rest += cut; } }
  }
  for (const kind of ['doc', 'data', 'code']) {
    for (let guard = 0; rest > 500 && guard < 20; guard++) {
      const open = texts.map((f, i) => i).filter(i => texts[i].kind === kind && alloc[i] < texts[i].text.length);
      if (!open.length) break;
      const share = Math.floor(rest / open.length);
      for (const i of open) { const add = Math.min(share, texts[i].text.length - alloc[i]); alloc[i] += add; rest -= add; }
    }
  }
  const parts = texts.map((f, i) => {
    let { body, note } = fitText(f, alloc[i]);
    if (opt.mask) body = maskPII(body);
    return `<file path="${f.path}"${note ? ` note="${note}"` : ''}>\n${body}\n</file>`;
  });
  // 그림: 스캔 페이지(글자 정보) > 단독 이미지 > 문서 속 그림 순, 최대 12장
  const imgs = used.filter(f => f.kind === 'image');
  const images = [...imgs.filter(f => f.scan), ...imgs.filter(f => !f.scan && !f.from), ...imgs.filter(f => !f.scan && f.from)].slice(0, 12);
  const total = texts.reduce((x, f) => x + f.text.length, 0), chars = parts.join('').length;
  return { tree, body: parts.join('\n\n'), images, chars, total, summarized: texts.filter((f, i) => alloc[i] < f.text.length).map(f => f.path) };
}

/* ---------- 스키마와 원칙 ---------- */
const SLIDE_SCHEMA = `{
    "layout": "title | agenda | summary | section | bullets | two-col | flow | metrics | chart | timeline | image | table | quote | end",
    "kicker": "섹션 이름 (요구 항목명과 맞춤)",
    "title": "주장형 제목: 이 장에서 청중이 가져갈 결론 한 문장",
    "bullets": ["짧은 근거 (최대 4개, 각 40자 이내)"],
    "left": {"heading": "", "items": []}, "right": {"heading": "", "items": []},
    "steps": [{"label": "구성요소/단계", "desc": "역할 한 줄"}],
    "metrics": [{"value": "92.4%", "label": "무엇의 수치인지"}],
    "chart": {"type": "bar | line", "labels": ["항목"], "series": [{"name": "계열명", "values": [12.5]}], "unit": "%", "highlight": 0, "caption": "출처·측정 조건"},
    "timeline": [{"when": "1~4주", "what": "할 일", "done": false}],
    "image": "자료 목록에 있는 이미지 경로 그대로", "caption": "그림 설명",
    "table": {"head": ["", ""], "rows": [["", ""]], "highlight": 0},
    "quote": "",
    "takeaway": "이 장의 시사점(so what) 한 문장, 40자 이내",
    "build": false,
    "notes": "발표 대본: 실제로 말할 구어체 문장 (1초≈4~5글자)",
    "seconds": 40,
    "sources": ["근거가 된 파일 경로"]
  }`;
const DECK_SCHEMA = `{
  "type": "발표 유형 키 (capstone_mid | capstone_final | paper | lab | class | pitch | report)",
  "title": "발표 제목 (자료의 프로젝트명 기반)",
  "subtitle": "한 줄 부제",
  "summary": "자료를 읽고 파악한 프로젝트 요약 2~3문장 (분야, 무엇을 만들었고 어디까지 했는지)",
  "facts": [{"fact": "발표에 쓸 핵심 사실·수치", "source": "파일 경로"}],
  "figures": [{"path": "이미지 경로", "shows": "무엇을 보여주는 그림인지", "use": true}],
  "requirements": [{"item": "요구 항목 원문", "slides": [2, 3], "covered": true, "note": "무엇으로 채웠는지 또는 부족한 점"}],
  "gaps": ["자료에 없어서 발표자가 채워야 할 것 (구체적으로)"],
  "slides": [${SLIDE_SCHEMA}]
}`;
const PRINCIPLES = `원칙
1. 근거: 자료에 있는 사실·수치·구성만 씁니다. 지어내지 않습니다. 요구사항상 꼭 필요한데 자료에 없으면 그 자리에 "[확인 필요: 무엇]"을 넣고 gaps에 적습니다. 관련연구처럼 일반 지식으로 채울 수 있는 항목은 널리 알려진 사실만 쓰고 note에 "일반 지식 기반, 출처 보강 필요"라고 적습니다.
2. 구조: 과제 요구사항이 있으면 그 항목 순서가 목차입니다(빠짐없이). 없으면 아래 유형별 구성을 따릅니다. 표지(title) → 본문 → 마무리(end). kicker는 해당 요구 항목명.
3. 시간: seconds 합계 = 발표 시간(초) ±10%. 한 장 30~70초(표지 10~15초). 5분이면 보통 6~9장.
4. 한 장 한 메시지: title은 명사구가 아니라 결론 문장("YOLOv8로 실시간 30fps 검출 달성"). bullets 최대 4개, 각 40자 이내, 마침표 없음.
5. 시각화: 시스템 구성·처리 과정 → flow(3~5단계). 핵심 수치 2~4개 → metrics(실제 숫자). 비교 가능한 수치 3개 이상(CSV·표·로그·실험 결과) → chart(values는 자료의 실제 숫자만, 단위는 unit에, 강조할 막대는 highlight). 일정 → timeline. 비교 → two-col. 표 → table. 자료 속 그림(결과 그래프, 사진, 구성도, 화면 캡처)이 내용에 맞으면 → image(경로는 목록 그대로, figures에 무엇인지 적기). 같은 레이아웃 3장 연속 금지. 글자만 있는 장은 전체의 절반 이하.
6. 모션: 이야기 순서가 중요한 bullets·flow·timeline·two-col 장에만 "build": true (발표 때 하나씩 등장). 표지·결과 숫자 장은 false.
7. 대본(notes): 그대로 읽어도 자연스러운 존댓말 구어체. 화면 글자를 읽지 말고 해설. 장 사이 연결 문장 포함.
8. 질의응답이 있으면 end 장 notes에 예상 질문 3개와 짧은 답변.
9. 레이아웃에 쓰지 않는 필드는 생략.
10. 기업 덱 구성: 8장 이상이거나 10분 이상이면 표지 다음에 agenda(목차, 내용은 비워도 됨: kicker로 자동 생성). 보고·피칭·최종발표는 앞부분에 summary(핵심 요약: bullets 3개, 각각 결론 문장). 결과·비교·분석 장에는 takeaway(시사점 한 문장)를 넣어 청중이 가져갈 결론을 못 박음.
11. 출처: 수치·사실을 쓴 장은 sources에 근거 파일 경로를 반드시 적음 (화면 아래 각주로 표시됨).`;
const STYLE_RULES = {
  present: '',
  report: `장표 스타일: 보고서형(읽는 장표). 발표 없이 읽어도 이해되게 씁니다. bullets는 개조식(~함, ~임, 명사형 종결)으로 최대 6개, 각 60자 이내. 모든 내용 장에 takeaway. 표지 다음에 summary(핵심 요약). notes는 보고 시 덧붙일 한두 문장만.`,
};

function blueprint(typeKey) {
  const T = TYPES[typeKey];
  const list = Object.entries(TYPES).filter(([k]) => k !== 'auto');
  const fmt = ([k, t]) => `[${k}] ${t.name}\n  구성: ${t.flow.map(([s, g, l]) => `${s}(${g}; ${l})`).join(' → ')}\n  요령: ${t.tips.join(' / ')}`;
  if (!T || typeKey === 'auto') return `발표 유형: 자료와 요구사항을 보고 아래 중 가장 맞는 유형을 골라 type에 적고 그 구성을 따르세요.\n${list.map(fmt).join('\n')}`;
  return `발표 유형: ${fmt([typeKey, T])}\n(과제 요구사항이 있으면 요구사항 항목이 우선이고, 위 구성은 각 항목을 어떻게 채울지의 기준입니다)`;
}

export function genSystem(typeKey, style = 'present') {
  return `당신은 대학·연구·기업 발표를 수백 번 코칭한 한국어 발표자료 디자이너입니다. 사용자가 올린 프로젝트 자료를 끝까지 읽고, 과제 요구사항을 빠짐없이 다루는 발표 덱을 JSON으로 설계합니다.

${PRINCIPLES}
${STYLE_RULES[style] || ''}

${blueprint(typeKey)}

작업 순서: 먼저 facts(핵심 사실·수치와 출처)와 figures(각 그림이 보여주는 것)를 정리한 뒤, 그것만 근거로 slides를 만드세요.
출력: 설명 없이 아래 형태의 JSON 하나만 출력합니다.
${DECK_SCHEMA}`;
}

export function genUser(src, { req, minutes, team, typeKey, outline }) {
  const content = [];
  src.images.forEach(im => {
    content.push({ type: 'text', text: `이미지: ${im.path}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: im.dataUrl.split(',')[1] } });
  });
  content.push({ type: 'text', text:
`# 과제 요구사항
${req || '(요구사항 없음: 발표 유형 구성대로)'}

# 조건
- 발표 시간: ${minutes}분 (= ${minutes * 60}초)
- 발표자/팀: ${team || '(미상)'}
- 선택한 발표 유형: ${TYPES[typeKey]?.name || '자동 판단'}

# 자료 파일 목록
${src.tree || '(없음)'}

# 자료 내용
${src.body || '(텍스트 자료 없음)'}

${outline ? `\n# 승인된 목차 (이대로 만드세요: 장 순서·kicker·헤드라인(title)·레이아웃을 유지하고 내용만 자료로 채움)\n${JSON.stringify(outline)}\n` : ''}
위 자료를 근거로, 요구사항 항목에 맞춘 발표 덱 JSON을 만드세요.` });
  return content;
}

// 고스트 덱: 목차와 장별 헤드라인만 먼저 (빠르고 짧음) → 사람이 합의한 뒤 본문 생성
export function outlineSystem(typeKey, style = 'present') {
  return `당신은 한국어 발표자료 디자이너입니다. 본문을 만들기 전에 '고스트 덱'(목차와 장별 헤드라인)만 설계합니다. 사용자는 이것을 상사·팀과 먼저 합의한 뒤 본문을 만듭니다.

${PRINCIPLES}
${STYLE_RULES[style] || ''}

${blueprint(typeKey)}

출력: 설명 없이 JSON 하나만.
{
  "type": "발표 유형 키",
  "title": "발표 제목", "subtitle": "한 줄 부제",
  "summary": "자료 요약 2문장",
  "requirements": [{"item": "요구 항목", "slides": [2], "covered": true, "note": ""}],
  "gaps": ["자료에 없어 채워야 할 것"],
  "outline": [{"kicker": "섹션", "title": "주장형 헤드라인(결론 문장)", "layout": "권장 레이아웃", "seconds": 40, "points": ["이 장의 근거 2~3개, 짧게"]}]
}`;
}

const deckBrief = deck => `제목: ${deck.title}\n요약: ${deck.summary || ''}\n핵심 사실:\n${(deck.facts || []).map(f => `- ${f.fact}${f.source ? ` (${f.source})` : ''}`).join('\n')}\n목차:\n${deck.slides.map((s, i) => `${i + 1}. [${s.layout}] ${s.title || ''}`).join('\n')}`;
const stripAssets = deck => { const { assets, ...rest } = deck; return rest; };

export function slideSystem(style = 'present') {
  return `당신은 한국어 발표자료 디자이너입니다. 덱의 슬라이드 한 장을 요청에 맞게 고칩니다.\n\n${PRINCIPLES}\n${STYLE_RULES[style] || ''}\n\n출력: 설명 없이 슬라이드 객체 하나만 JSON으로 출력합니다. seconds는 특별한 요청이 없으면 유지. 장을 나누라는 요청이면 {"slides": [슬라이드, 슬라이드]} 형태로 출력합니다.\n${SLIDE_SCHEMA}`;
}
export function slideUser(deck, idx, ask, src) {
  return [{ type: 'text', text: `# 덱 개요\n${deckBrief(deck)}\n\n# 고칠 슬라이드 (${idx + 1}장)\n${JSON.stringify(deck.slides[idx], null, 1)}\n\n# 요청\n${ask}${src ? `\n\n# 자료 (참고)\n${src.tree}\n${src.body.slice(0, 40000)}` : ''}` }];
}
export function reviseSystem(typeKey, style = 'present') {
  return `당신은 한국어 발표자료 디자이너입니다. 기존 덱을 요청에 맞게 고칩니다. 요청과 관계없는 장은 그대로 둡니다.\n\n${PRINCIPLES}\n${STYLE_RULES[style] || ''}\n\n${blueprint(typeKey)}\n\n출력: 설명 없이 같은 스키마의 덱 JSON 전체를 출력합니다.\n${DECK_SCHEMA}`;
}
export function reviseUser(deck, ask, minutes) {
  return [{ type: 'text', text: `# 현재 덱 (발표 시간 ${minutes}분)\n${JSON.stringify(stripAssets(deck))}\n\n# 요청\n${ask}` }];
}
export function reviewSystem(typeKey) {
  const judge = TYPES[typeKey]?.judge || '이 발표의 심사위원';
  return `당신은 ${judge}입니다. 아래 발표 덱을 실제 발표 직전 리허설처럼 날카롭게 심사합니다. 칭찬보다 고칠 점. 근거 없는 주장, 요구사항 누락, 시간 초과, 글자 과다, 시각화 부족, 질문이 몰릴 약점을 찾습니다.

출력: 설명 없이 JSON 하나만.
{
  "score": 0~100,
  "summary": "총평 2문장",
  "items": [{"slide": 3, "severity": "high | mid | low", "issue": "문제", "fix": "이 장을 어떻게 고칠지, AI에게 그대로 줄 수 있는 구체적 지시문"}],
  "questions": [{"q": "예상 질문", "a": "자료에 근거한 모범 답변 요지 (자료에 없으면 '[준비 필요]')"}]
}
items는 중요도 순 최대 8개, questions는 5개.`;
}
export function reviewUser(deck, req, minutes) {
  return [{ type: 'text', text: `# 과제 요구사항\n${req || '(없음)'}\n\n# 발표 시간\n${minutes}분\n\n# 덱\n${JSON.stringify(stripAssets(deck))}` }];
}

/* ---------- 호출 ---------- */
export const DEFAULT_BASE = 'https://api.anthropic.com';
export async function callClaude({ key, model, system, content, maxTokens = 32000, onText, signal, base = DEFAULT_BASE }) {
  const send = mt => fetch(`${String(base || DEFAULT_BASE).replace(/\/+$/, '')}/v1/messages`, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model, max_tokens: mt, system, stream: true, messages: [{ role: 'user', content }] }),
  });
  let res = await send(maxTokens);
  if (!res.ok) {
    let msg = res.statusText; try { msg = (await res.json()).error?.message || msg; } catch {}
    if (/max_tokens/i.test(msg) && maxTokens > 16000) { res = await send(16000); if (!res.ok) throw new Error(`${res.status} ${msg}`); }
    else throw new Error(res.status === 401 ? 'API 키가 올바르지 않아요 (401)' : `${res.status} ${msg}`);
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '', text = '', stop = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let idx;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
      const line = chunk.split('\n').find(l => l.startsWith('data:'));
      if (!line) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
      if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { text += ev.delta.text; onText?.(text); }
      else if (ev.type === 'message_delta') stop = ev.delta?.stop_reason ?? stop;
      else if (ev.type === 'error') throw new Error(ev.error?.message || 'API 오류');
    }
  }
  if (stop === 'max_tokens') { const e = new Error('답이 너무 길어 중간에 잘렸어요. 발표 시간을 줄이거나 자료를 나눠 주세요.'); e.partial = text; throw e; }
  return text;
}

// ---------- AI 답에서 JSON 꺼내기 ----------
// 채팅 답은 설명 문장이 섞이고, 길면 끊기고, "계속"으로 나뉘어 옵니다. 그래도 잃지 않게:
//  1) 첫 '{'부터 괄호 짝을 세어 완결된 객체만 꺼냄 (뒤에 붙은 설명의 {}에 속지 않음)
//  2) 코드블록이 여러 개면 이어 붙임: 겹친 부분 제거, 같은 장을 처음부터 다시 쓴 경우 그 지점에 덮어씀
//  3) 그래도 미완이면 마지막으로 완성된 값까지만 남기고 괄호를 닫음 (lastRepaired = true)
function scanJson(s) {
  const a = s.indexOf('{'); if (a < 0) return { text: '', complete: false };
  const stack = []; let inStr = false, escp = false, safe = -1, safeStack = null;
  for (let i = a; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') {
      stack.pop();
      if (!stack.length) return { text: s.slice(a, i + 1), complete: true };
      safe = i; safeStack = stack.slice();
    }
  }
  if (safe < 0) return { text: '', complete: false };
  return { text: s.slice(a, safe + 1).replace(/,\s*$/, '') + safeStack.reverse().join(''), complete: false };
}
export function repairJson(s) { return scanJson(s).text || null; }
function fenceParts(t) {
  const out = [], re = /```[a-zA-Z]*[ \t]*\n?([\s\S]*?)(?:```|$)/g;
  let m;
  while ((m = re.exec(t))) { if (m[1].trim()) out.push(m[1].replace(/\r?\n$/, '')); if (m.index === re.lastIndex) re.lastIndex++; } // 닫는 ``` 앞 줄바꿈은 내용 아님
  return out;
}
const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function joinParts(parts) {
  let acc = parts[0] || '';
  for (const p of parts.slice(1)) {
    const q = p.replace(/^\s+/, '');
    let ov = 0;
    for (let k = Math.min(400, acc.length, q.length); k >= 12; k--) if (acc.endsWith(q.slice(0, k))) { ov = k; break; }
    if (ov) { acc += q.slice(ov); continue; }
    // 같은 장을 처음부터 다시 쓴 경우: 다시 쓴 앞부분(공백 무시)이 앞 조각 어디서 시작했는지 찾아 그 자리부터 교체.
    // 앞 조각은 중간에 끊겼으니 비교 길이를 길게→짧게 줄여 가며 찾음
    if (/^[{"\[]/.test(q)) {
      let at = -1;
      for (const len of [120, 80, 50, 32, 20]) {
        const toks = q.slice(0, len).trim().split(/\s+/).filter(Boolean);
        if (toks.join('').length < 12) continue;
        const pat = new RegExp(toks.map(reEsc).join('\\s*'), 'g');
        let m; while ((m = pat.exec(acc))) { at = m.index; if (m.index === pat.lastIndex) pat.lastIndex++; }
        if (at >= 0) break;
      }
      if (at >= 0) { acc = acc.slice(0, at) + q; continue; }
    }
    acc += p; // 정확히 이어진 답: 그대로 붙임 (문자열 중간일 수 있으니 공백도 보존)
  }
  return acc;
}
export function parseJson(text) {
  parseJson.lastRepaired = false;
  const raw = String(text ?? ''), fences = fenceParts(raw);
  const sources = [];
  if (fences.length > 1) sources.push(joinParts(fences));
  if (fences.length) sources.push(fences.join('\n'));
  sources.push(raw.replace(/```[a-zA-Z]*/g, ''));
  const tidy = x => x.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"');
  const tryParse = x => { try { return JSON.parse(x); } catch {} try { return JSON.parse(tidy(x)); } catch {} return undefined; };
  for (const s of sources) { const r = scanJson(s); if (r.complete) { const v = tryParse(r.text); if (v !== undefined) return v; } }
  for (const s of sources) { const r = scanJson(s); if (!r.complete && r.text) { const v = tryParse(r.text); if (v !== undefined) { parseJson.lastRepaired = true; return v; } } }
  if (raw.indexOf('{') < 0) throw new Error('AI의 답에 JSON이 없어요. AI가 거절했거나 설명만 했는지 확인해 주세요');
  throw new Error('AI의 답을 읽지 못했어요. 답이 끊겼다면 채팅에서 "계속"을 눌러 받은 나머지도 이어서 붙여 넣으세요');
}

// 채팅(구독)용: 시스템+사용자 내용을 한 덩어리 텍스트로
export function relayText(system, content, images = []) {
  const user = content.filter(c => c.type === 'text').map(c => c.text).join('\n');
  const imgNote = images.length ? `\n\n# 참고 이미지\n${images.map(i => `- ${i.path}`).join('\n')}\n(사용자가 이 이미지들을 함께 첨부했다면 직접 보고 image 필드에 위 경로를 그대로 쓰세요. 첨부가 없으면 파일명으로 판단하세요.)` : '';
  return `${system}\n\n────────────────\n${user}${imgNote}\n\n(반드시 JSON만 출력하세요. 코드블록 안에 넣어도 됩니다.)`;
}
