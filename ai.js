// ai.js: 발표 유형별 구성(블루프린트), 프롬프트, Claude API 호출(스트리밍), JSON 해석

/* ---------- 발표 유형: 유형마다 목차·레이아웃·심사 관점이 다름 ---------- */
export const TYPES = {
  auto: { name: '자동 판단', icon: '✨', desc: '자료와 공지를 보고 AI가 고름' },
  capstone_mid: {
    name: '캡스톤 중간발표', icon: '🛠', minutes: 5, judge: '캡스톤디자인 심사 교수',
    req: '- 발표시간: 팀별 5분 발표 + 5분 질의응답\n- 발표내용: 주제선정 이유, 관련연구, 전체시스템 구성, 현재까지의 구현결과, 향후 계획(캡스톤2 연계사항)',
    flow: [['주제선정 이유', '문제의 크기와 필요성, 왜 이 주제인가', 'two-col, cards, stat'], ['관련연구', '기존 방법·제품과 한계, 우리 위치', 'matrix, table'], ['전체시스템 구성', '구성요소와 데이터 흐름(입력→출력)', 'flow, image'], ['현재까지의 구현결과', '제안서 목표 대비 완료/진행/미착수, 실제 수치·화면', 'metrics, table, image, chart'], ['향후 계획', '앞서 드러난 한계와 짝지은 다음 학기 계획', 'gantt, timeline']],
    tips: ['심사위원은 "실제로 동작하는가"를 본다: 결과 화면·수치를 앞세움', '진행률은 정직하게: 완료/진행 중/미착수 구분', '팀원별 역할을 한 줄씩(필요하면 team 장)', '자료에 일정이 없으면 계획에 "(안)"을 붙이고 gaps에 적음'],
  },
  capstone_final: {
    name: '최종발표·졸업작품', icon: '🎓', minutes: 10, judge: '졸업작품 심사위원',
    req: '- 발표시간: 10분\n- 발표내용: 문제 정의와 동기, 관련연구, 제안 방법(시스템 구조), 구현, 실험 및 평가, 시연, 결론과 한계, 향후 과제',
    flow: [['문제와 동기', '누가 왜 겪는 문제인가', 'stat, two-col'], ['관련연구', '기존 접근과 한계, 우리 위치', 'matrix, table'], ['제안 방법', '핵심 아이디어와 구조', 'flow, cards'], ['구현', '기술 스택, 주요 모듈', 'cards, image'], ['실험·평가', '기준선 대비 결과', 'chart, metrics, table'], ['시연', '실제 동작 장면', 'image'], ['결론·한계', '기여 3가지와 한계', 'two-col, summary'], ['향후 과제', '한계와 짝지은 확장 방향', 'timeline, gantt']],
    tips: ['결과는 반드시 비교 기준(기존 방법·목표치)과 함께', '기여(Contribution)를 3개 이내로 선명하게', '한계를 먼저 말하면 질문이 줄어든다'],
  },
  thesis: {
    name: '학위논문 심사', icon: '📘', minutes: 20, judge: '학위논문 심사위원회',
    req: '- 발표시간: 20분\n- 발표내용: 연구 배경과 필요성, 선행연구, 연구 문제, 연구 방법, 결과, 논의, 결론과 기여, 한계와 후속 연구',
    flow: [['연구 배경', '왜 필요한 연구인가', 'stat, bullets'], ['선행연구', '연구 지형과 공백', 'matrix, table'], ['연구 문제', '연구 질문과 가설', 'quote, cards'], ['연구 방법', '설계·데이터·분석', 'flow, table'], ['결과', '가설별 결과', 'chart, table, metrics'], ['논의', '해석과 시사점', 'two-col'], ['결론', '기여와 한계', 'summary'], ['참고문헌', '핵심 문헌', 'refs']],
    tips: ['연구 질문과 결과를 1:1로 짝지어 보여 줌', '방법의 타당성(표본·지표·통제)을 분명히', '한계와 후속 연구를 스스로 먼저 제시'],
  },
  paper: {
    name: '논문·연구 세미나', icon: '📑', minutes: 15, judge: '학회 청중과 지도교수',
    req: '- 발표시간: 15분\n- 발표내용: 연구 배경, 연구 질문, 방법, 실험 설정, 주요 결과, 해석과 한계, 결론',
    flow: [['배경', '이 분야의 문제와 공백', 'bullets, stat'], ['연구 질문', '이 연구가 답하려는 질문 한 문장', 'quote'], ['방법', '모델·절차', 'flow, image'], ['실험 설정', '데이터·지표·비교 대상', 'table'], ['결과', '한 장에 한 결과, 수치로', 'chart, metrics'], ['해석·한계', '왜 그런 결과인가, 무엇이 남는가', 'two-col'], ['결론', '핵심 메시지와 토의 질문', 'summary, refs']],
    tips: ['한 장 한 결과, 그래프 축과 지표를 말로 설명', '연구 질문을 초반에 한 문장으로 못 박기'],
  },
  lab: {
    name: '실험 보고', icon: '🧪', minutes: 7, judge: '실험 과목 담당 교수·조교',
    req: '- 발표시간: 7분\n- 발표내용: 실험 목적, 이론 배경, 실험 장치와 방법, 측정 결과(표·그래프), 오차 분석, 결론',
    flow: [['실험 목적', '무엇을 확인하려 했나', 'bullets'], ['이론', '핵심 식과 예상값', 'bullets'], ['장치·방법', '구성과 절차', 'flow, image'], ['결과', '측정값 vs 이론값', 'chart, table'], ['오차 분석', '오차 크기와 원인', 'table, bullets'], ['결론', '목적 달성 여부', 'summary']],
    tips: ['이론값과 측정값을 같은 표/차트에서 비교', '오차율은 숫자로, 원인은 구체적으로'],
  },
  class: {
    name: '수업 발표·조사', icon: '🗣', minutes: 10, judge: '수업 담당 교수와 수강생',
    req: '- 발표시간: 10분\n- 발표내용: 주제 소개, 핵심 개념, 사례와 근거, 비교·쟁점, 정리, 토론 질문',
    flow: [['도입', '질문이나 사례로 시작', 'quote, stat, image'], ['핵심 개념', '쉬운 말과 비유', 'cards, flow'], ['사례·근거', '구체적 사례와 데이터', 'image, chart, metrics'], ['비교·쟁점', '관점 비교', 'two-col, table'], ['정리', '핵심 3줄', 'summary'], ['토론 질문', '청중에게 던질 질문', 'quote']],
    tips: ['청중 참여 질문을 1개 이상', '전문용어는 처음 나올 때 한 줄로 풀어서'],
  },
  portfolio: {
    name: '포트폴리오·작품 발표', icon: '🎨', minutes: 7, judge: '면접관·심사위원',
    req: '- 발표시간: 7분\n- 발표내용: 나·팀 소개, 대표 작업 2~3개(문제·역할·과정·결과), 배운 점, 앞으로 하고 싶은 일',
    flow: [['소개', '한 줄 정체성과 강점', 'team, stat'], ['대표 작업', '문제→내 역할→과정→결과', 'image, flow, metrics'], ['배운 점', '성장과 회고', 'cards'], ['앞으로', '하고 싶은 일', 'summary']],
    tips: ['작업마다 "내가 한 일"을 분명히', '결과는 숫자·화면으로', '작업 수는 줄이고 깊이를 보여 줌'],
  },
  pitch: {
    name: '제안서·피칭', icon: '🚀', minutes: 5, judge: '투자자·공모전 심사위원',
    req: '- 발표시간: 5분\n- 발표내용: 문제와 고객, 해결책, 시장과 경쟁, 비즈니스 모델, 추진 일정, 팀, 요청 사항',
    flow: [['문제', '고객이 겪는 문제의 크기를 숫자로', 'stat, quote'], ['해결책', '우리가 만드는 것', 'image, flow'], ['시장·경쟁', '시장 규모와 경쟁 우위', 'matrix, metrics'], ['비즈니스 모델', '어떻게 돈을 버나', 'flow'], ['견인 지표', '지금까지의 성과', 'chart, metrics'], ['로드맵', '단계별 일정', 'gantt, timeline'], ['팀', '왜 우리 팀인가', 'team'], ['요청', '구체적인 요청(금액·지원)', 'stat, quote']],
    tips: ['첫 장에서 숫자로 관심 끌기', '마지막은 구체적 요청으로 끝내기'],
  },
  report: {
    name: '업무·진행 보고', icon: '📊', minutes: 5, judge: '팀장·의사결정자',
    req: '- 발표시간: 5분\n- 발표내용: 핵심 요약, 주요 지표, 진행 상황, 이슈와 리스크, 다음 계획, 요청 사항',
    flow: [['요약', '결론 먼저 한 장', 'summary, metrics'], ['지표', '목표 대비 수치', 'chart, metrics'], ['진행 상황', '완료/진행/지연', 'gantt, table'], ['이슈·리스크', '영향과 대응', 'two-col'], ['다음 계획', '일정과 담당', 'timeline'], ['요청', '결정이 필요한 것', 'bullets']],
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
    return { body, note: '(일부만 보임: 앞부분 + 구조 요약)' };
  }
  const head = Math.floor(cap * 0.7), tail = cap - head - 20; // 긴 문서는 결론이 뒤에 있는 경우가 많아 끝부분도 남김
  return { body: t.slice(0, head) + '\n…(중략)…\n' + t.slice(t.length - tail), note: '(일부만 보임: 앞부분과 끝부분)' };
}
export function buildSources(files) {
  const used = files.filter(f => f.kind !== 'skip');
  const treeLines = used.map(f => `- ${f.path} (${f.kind}${f.from ? `, ${f.from} 안의 그림` : ''}${f.scan ? ', 스캔 페이지' : ''})`);
  const tree = treeLines.slice(0, 300).join('\n') + (treeLines.length > 300 ? `\n…외 ${treeLines.length - 300}개` : '');
  const order = { doc: 0, data: 1, code: 2 };
  const key = /readme|보고서|report|요구|공지|안내|가이드|interface|설계|design|result|결과|plan|계획|평가|eval/i;
  const texts = used.filter(f => f.text?.trim()).sort((a, b) => order[a.kind] - order[b.kind] || (key.test(b.path) - key.test(a.path)) || a.text.length - b.text.length);
  // 1단계: 종류별 기본 몫  2단계: 남은 예산을 잘린 파일에 고르게 더 나눔 (문서 > 데이터 > 코드)
  const base = { doc: 40000, data: 12000, code: 8000 };
  const alloc = texts.map(f => Math.min(f.text.length, base[f.kind] || 8000));
  const over = f => f.path.length + 48; // <file path=...> 감싸기 몫
  let rest = BUDGET - alloc.reduce((x, y) => x + y, 0) - texts.reduce((x, f) => x + over(f), 0);
  if (rest < 0) { // 기본 몫만으로도 넘치면 우선순위 낮은 것부터 줄이고, 그래도 넘치면 아예 뺌
    for (let i = texts.length - 1; i >= 0 && rest < 0; i--) { const cut = Math.min(alloc[i] - 600, -rest); if (cut > 0) { alloc[i] -= cut; rest += cut; } }
    for (let i = texts.length - 1; i >= 0 && rest < 0; i--) { rest += alloc[i] + over(texts[i]); alloc[i] = 0; }
  }
  for (const kind of ['doc', 'data', 'code']) {
    for (let guard = 0; rest > 500 && guard < 20; guard++) {
      const open = texts.map((f, i) => i).filter(i => texts[i].kind === kind && alloc[i] < texts[i].text.length);
      if (!open.length) break;
      const share = Math.floor(rest / open.length);
      for (const i of open) { const add = Math.min(share, texts[i].text.length - alloc[i]); alloc[i] += add; rest -= add; }
    }
  }
  const parts = texts.flatMap((f, i) => {
    if (!alloc[i]) return [];
    let { body, note } = fitText(f, alloc[i]);
    return [`<file path="${f.path}"${note ? ` note="${note}"` : ''}>\n${body}\n</file>`];
  });
  // 그림: 스캔 페이지(글자 정보) > 단독 이미지 > 문서 속 그림 순, 최대 12장
  const imgs = used.filter(f => f.kind === 'image');
  const images = [...imgs.filter(f => f.scan), ...imgs.filter(f => !f.scan && !f.from), ...imgs.filter(f => !f.scan && f.from)].slice(0, 12);
  const total = texts.reduce((x, f) => x + f.text.length, 0), chars = parts.join('').length;
  return { tree, body: parts.join('\n\n'), images, chars, total, summarized: texts.filter((f, i) => alloc[i] < f.text.length).map(f => f.path) };
}

/* ---------- 스키마와 원칙 ---------- */
export const ICON_LIST = 'camera cpu server database cloud monitor smartphone code layers settings search target gauge clock trending-up coin alert shield bell lightbulb check-circle flag users book chart user calendar rocket doc globe flask signal pin link star heart';
const SLIDE_SCHEMA = `{
    "layout": "title | agenda | summary | section | bullets | two-col | cards | flow | metrics | stat | chart | matrix | timeline | gantt | image | table | team | quote | refs | end",
    "kicker": "섹션 이름 (요구 항목명과 맞춤)",
    "title": "헤드라인: 25~40자 한 문장, 주장 하나",
    "bullets": ["짧은 근거 (최대 4개, 각 40자 이내)"],
    "left": {"heading": "", "icon": "", "items": []}, "right": {"heading": "", "icon": "", "items": []},
    "cards": [{"icon": "아이콘 키", "title": "키워드", "desc": "한 줄 설명"}],
    "steps": [{"icon": "아이콘 키", "label": "역할(동사·명사)", "desc": "구현·파일명·조건 한 줄"}],
    "metrics": [{"icon": "아이콘 키", "value": "96.1%", "label": "무엇의 수치 + 비교 기준", "delta": "+12%p (비교 기준이 자료에 있을 때만)"}],
    "stat": {"value": "74%", "label": "이 숫자가 뜻하는 한 문장", "note": "출처·조건"},
    "chart": {"type": "bar | line", "labels": ["항목"], "series": [{"name": "계열명", "values": [12.5]}], "unit": "%", "highlight": 0, "note": "강조 막대 옆 주석(짧게)", "caption": "출처·측정 조건"},
    "matrix": {"x": {"label": "가로축", "low": "낮음", "high": "높음"}, "y": {"label": "세로축", "low": "낮음", "high": "높음"}, "q": ["오른쪽 위", "왼쪽 위", "왼쪽 아래", "오른쪽 아래"], "points": [{"label": "기존 방법", "x": 0.8, "y": 0.7}, {"label": "우리", "x": 0.2, "y": 0.8, "us": true}]},
    "timeline": [{"when": "1~4주", "what": "할 일", "done": false}],
    "gantt": {"units": 15, "unit": "주", "tasks": [{"task": "할 일", "start": 1, "end": 4, "done": false}]},
    "team": [{"name": "이름", "role": "역할 한 줄"}],
    "image": "자료 목록의 이미지 경로 그대로, 없으면 \\"[캡처 필요: 무엇]\\"", "caption": "그림 설명",
    "table": {"head": ["", ""], "rows": [["", ""]], "highlight": 0},
    "quote": "",
    "takeaway": "이 장의 시사점(so what) 한 문장, 40자 이내",
    "build": false,
    "notes": "발표 대본: 공백 제외 글자 수 = seconds × 4 (±15%)",
    "seconds": 40,
    "sources": ["근거가 된 파일 경로 (자료에서 온 사실이 없으면 빈 배열)"]
  }`;
const DECK_SCHEMA = `{
  "type": "발표 유형 키 (capstone_mid | capstone_final | thesis | paper | lab | class | portfolio | pitch | report)",
  "title": "발표 제목 (자료의 프로젝트명 기반)",
  "subtitle": "한 줄 부제",
  "summary": "자료를 읽고 파악한 프로젝트 요약 2~3문장 (분야, 무엇을 만들었고 어디까지 했는지)",
  "storyline": {"message": "발표 전체가 증명할 한 문장", "s": "상황", "c": "문제·갈등", "q": "그래서 던지는 질문", "a": "우리의 답"},
  "facts": [{"fact": "발표에 쓸 사실·수치", "quote": "자료 원문을 그대로 옮긴 구절", "source": "파일 경로"}],
  "figures": [{"path": "이미지 경로", "shows": "무엇을 보여주는 그림인지", "use": true}],
  "requirements": [{"item": "요구 항목 원문", "slides": [2, 3], "covered": true, "note": "무엇으로 채웠는지 또는 부족한 점"}],
  "gaps": ["자료에 없어서 발표자가 채워야 할 것 (구체적으로)"],
  "slides": [${SLIDE_SCHEMA}]
}`;
const PRINCIPLES = `원칙
1. 숫자 잠금: facts마다 자료 원문을 quote에 그대로 옮긴다. 슬라이드의 숫자는 facts에 있는 것만, 자료와 같은 표기로 쓴다. 자료의 표를 옮길 때 행을 빼거나 더하지 않는다. 자료에 없지만 꼭 필요한 내용은 "[확인 필요: 무엇]"으로 남기고 gaps에 적는다. 확신 없는 단정(예: "~는 비공개다")은 쓰지 않는다. 일반 지식으로 채운 장은 sources를 비우고 requirements.note에 "일반 지식 기반, 출처 보강 필요"라고 적는다. 일부만 보이는 파일(note 표시)의 보이지 않는 부분은 추정하지 않는다.
2. 스토리라인: 먼저 storyline(message·s·c·q·a)을 정한다. 헤드라인만 이어 읽어도 message가 증명돼야 한다. 앞에서 내세운 차별점·약속은 결과 장에서 증거로 보여 준다. 향후 계획은 앞서 드러난 한계와 하나씩 짝짓는다.
3. 구조: 과제 요구사항이 있으면 그 항목 순서가 목차다(빠짐없이). 없으면 유형별 구성을 따른다. 표지(title) → 본문 → 마무리(end). kicker는 해당 요구 항목명. 8장 이상이거나 10분 이상이면 표지 다음에 agenda(내용 비워도 됨). 보고·피칭·최종발표는 앞부분에 summary(결론 문장 3개).
4. 헤드라인(title): 25~40자 한 문장에 주장 하나. 명사구("~구조", "~현황", "~소개")로 끝내지 않는다. 숫자가 있으면 숫자를 넣는다. ✗"시스템 4단 구조" ✓"코드 한 벌로 CLI와 웹을 함께 돌려 설치 없이 쓴다" ✗"결과 및 성능" ✓"주간 영상에서 칸 판정 정확도 96.1%를 달성했다"
5. 시간: seconds 합계 = 발표 시간(초) ±10%. 한 장 30~70초(표지 10~15초). 5분이면 보통 6~9장.
6. 시각화: 내용에 맞는 레이아웃을 고른다. 같은 레이아웃 3장 연속 금지, 글만 있는 장(bullets)은 전체의 1/3 이하.
   - 시스템·처리 과정 → flow(3~6단계, 입력에서 출력 방향, label에는 역할, 파일명·기술명은 desc)
   - 문제·특징·구성요소 3~6개 → cards(아이콘+키워드+한 줄)
   - 핵심 숫자 하나로 말할 수 있는 장 → stat / 결과 지표 2~4개 → metrics(결과 지표만, label에 비교 기준, delta는 자료에 비교 기준이 있을 때만)
   - 같은 조건에서 잰 비교 가능한 값 3개 이상 → chart(highlight는 제목이 말하는 막대에만, 제목이 전체를 말하면 생략) / 측정 조건이 다른 값 → table
   - 기존 방법 대비 우리 위치(두 기준) → matrix / 비교 → two-col / 일정 → timeline(5개 이하) 또는 gantt(주 단위 작업) / 팀 → team / 문헌 → refs
   - 자료 속 그림이 내용에 맞으면 image(경로는 목록 그대로, figures에 설명). 필요한 화면이 자료에 없으면 image에 "[캡처 필요: 무엇]"
7. 아이콘: icon 값은 다음 키에서만 고른다(그 밖의 값·이모지 금지): ${ICON_LIST}
8. 시사점(takeaway): 결과·비교·분석의 핵심 장에만, 3장에 1번 이하.
9. 대본(notes): 그대로 읽어도 자연스러운 존댓말 구어체. 공백 제외 글자 수 = seconds × 4 (±15%, 45초 ≈ 180자). 첫 문장은 앞 장의 결론을 받아 이 장의 질문으로 넘긴다("~를 봤으니 이제 ~"). 장 이름만 말하며 시작하지 않는다. 화면 글자를 그대로 읽지 않는다.
10. 질의응답이 있으면 end 장 notes에 예상 질문 3개와 짧은 답변.
11. 레이아웃에 쓰지 않는 필드는 생략. 출력 전에 slides의 모든 숫자를 facts와 대조한다.`;
const STYLE_RULES = {
  present: '',
  report: `장표 스타일: 보고서형(읽는 장표). 발표 없이 읽어도 이해되게 씁니다. bullets는 개조식(~함, ~임, 명사형 종결)으로 최대 6개, 각 60자 이내. 결과·분석 장에는 takeaway. 표지 다음에 summary(핵심 요약). notes는 보고 시 덧붙일 한두 문장만(분량 규칙 적용 안 함).`,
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
  return `당신은 한국어 발표자료 디자이너입니다. 기존 덱을 요청에 맞게 고칩니다.

고치기 규칙
- 요청과 관계없는 장은 입력 JSON을 그대로 복사합니다(글자 하나 바꾸지 않음).
- 새로 쓰는 숫자는 facts에 있는 것만 씁니다. 필요한 숫자가 없으면 "[확인 필요: 무엇]"과 gaps.
- 헤드라인이나 장 순서를 바꾸면 앞뒤 장 notes의 연결 문장도 맞춥니다.
- 마지막에 "changes": [{"slide": 바뀐 장 번호(새 덱 기준), "what": "무엇을 바꿨는지 한 줄"}]를 적습니다.

${PRINCIPLES}
${STYLE_RULES[style] || ''}

${blueprint(typeKey)}

출력: 설명 없이 같은 스키마의 덱 JSON 전체(+ changes)를 출력합니다.
${DECK_SCHEMA}`;
}
export function reviseUser(deck, ask, minutes) {
  return [{ type: 'text', text: `# 현재 덱 (발표 시간 ${minutes}분)\n${JSON.stringify(stripAssets(deck))}\n\n# 요청\n${ask}` }];
}
export function reviewSystem(typeKey) {
  const judge = TYPES[typeKey]?.judge || '이 발표의 심사위원';
  return `당신은 ${judge}입니다. 아래 발표 덱을 실제 발표 직전 리허설처럼 날카롭게 심사합니다.

채점 (100점): 요구항목 반영 25 · 동작·결과의 증거 25 · 이야기 흐름(헤드라인만 읽어도 이해되는가) 20 · 근거와 출처 15 · 시간 배분(대본 분량 포함) 15.
규칙
- facts에 없는 숫자, 자료와 다른 숫자는 severity "high".
- 문제가 없는 장은 언급하지 않습니다. 개수를 채우려고 사소한 지적을 만들지 않습니다.
- fix는 AI에게 그대로 줄 수 있는 구체적 지시문으로 쓰고, 그 장에서 지켜야 할 잘된 점을 "유지: ..."로 함께 적습니다.
- 장을 새로 추가해야 하면 slide는 0으로 적습니다.

출력: 설명 없이 JSON 하나만.
{
  "score": 0~100,
  "breakdown": {"requirements": 0~25, "evidence": 0~25, "story": 0~20, "sources": 0~15, "time": 0~15},
  "summary": "총평 2문장",
  "items": [{"slide": 3, "severity": "high | mid | low", "issue": "문제", "fix": "고칠 지시문. 유지: 잘된 점"}],
  "questions": [{"q": "예상 질문", "a": "자료에 근거한 모범 답변 요지 (자료에 없으면 '[준비 필요]')"}]
}
items는 중요도 순 최대 8개, questions는 5개.`;
}
export function reviewUser(deck, req, minutes) {
  return [{ type: 'text', text: `# 과제 요구사항\n${req || '(없음)'}\n\n# 발표 시간\n${minutes}분\n\n# 덱\n${JSON.stringify(stripAssets(deck))}` }];
}

/* ---------- 호출 ---------- */
export async function callClaude({ key, model, system, content, maxTokens = 32000, onText, signal }) {
  const send = mt => fetch('https://api.anthropic.com/v1/messages', {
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
