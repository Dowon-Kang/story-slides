// ?selftest: 브라우저에서 읽기·프롬프트·렌더·플레이어·HTML/PPTX 내보내기를 확인하고
// 결과를 document.body.dataset.selftest 에 JSON으로 남김 (fail 목록이 비어야 통과)
import { slideHTML, mountPlayer, play, autofit, measureFits } from '../deck-runtime.js';
import { buildHtml, buildPptx } from '../export.js';

export async function run(h) {
  const res = { pass: [], fail: [], info: {} };
  const check = (name, ok, detail = '') => { (ok ? res.pass : res.fail).push(detail && !ok ? `${name}: ${detail}` : name); document.body.dataset.progress = name; };
  try {
    /* 1. 자료 읽기 */
    document.body.dataset.progress = 'start';
    const blob = await (await fetch('test/fixtures.zip')).blob();
    const files = await h.readInputs([new File([blob], 'fixtures.zip')], (p, k, n) => { document.body.dataset.progress = `read ${k}/${n} ${p}`; });
    h.state.files = files;
    const by = p => files.find(f => f.path.endsWith(p));
    res.info.paths = files.map(f => `${f.path}:${f.kind}${f.err ? '!' + f.err : ''}`);
    check('제외 폴더·모델 파일 건너뜀', !files.some(f => /node_modules|__MACOSX|model\.pt/.test(f.path)));
    check('CP949 한글 파일명', !!by('보고서.txt') && /한글 파일명/.test(by('보고서.txt').text), files.map(f => f.path).join(','));
    const hwp = by('notice.hwp');
    check('HWP 본문(압축·미니스트림)', /캡스톤 중간발표 안내/.test(hwp?.text || ''), (hwp?.err || hwp?.text || '').slice(0, 80));
    check('HWP 탭 컨트롤 처리', /안내\t발표시간 5분/.test(hwp?.text || ''));
    check('HWP 확장 컨트롤 건너뜀', /표 안의 글자셀 끝/.test(hwp?.text || ''));
    check('HWP 큰 섹션(일반 섹터·확장 크기)', /관련연구 /.test(hwp?.text || '') && /끝문장/.test(hwp?.text || ''));
    check('HWP 제어문자 없음', !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(hwp?.text || ''));
    check('HWP 속 그림', !!by('notice.hwp#BIN0001.png')?.dataUrl);
    check('HWPX 본문', /한글 HWPX 본문/.test(by('plan.hwpx')?.text || ''));
    check('DOCX 본문', /정확도 96\.1%/.test(by('report.docx')?.text || ''));
    check('DOCX 속 그림(작은 아이콘 제외)', !!by('report.docx#image1.png') && !by('report.docx#icon.png'));
    const pp = by('old.pptx')?.text || '';
    check('PPTX 슬라이드 글자', /기존 발표 슬라이드 텍스트/.test(pp), pp.slice(0, 80));
    check('PPTX 발표자 노트', /\[노트\] 발표자 노트 내용/.test(pp) && !/노트 내용 \/ 1/.test(pp), pp);
    check('PPTX 속 그림', !!by('old.pptx#image1.png'));
    const xl = by('data.xlsx')?.text || '';
    check('XLSX 시트·값', /\[시트: 결과\]/.test(xl) && /주간\t0\.961/.test(xl), xl);
    check('PDF 글자', /accuracy 96\.1/.test(by('paper.pdf')?.text || ''), by('paper.pdf')?.err);
    check('스캔 PDF → 페이지 그림', !!by('scan.pdf#p1')?.scan, (by('scan.pdf')?.text || by('scan.pdf')?.err || '').slice(0, 80));
    check('노트북 출력 그래프', !!by('exp.ipynb#cell2.png'));

    /* 2. 프롬프트 */
    const src = h.AI.buildSources(files);
    check('자료 묶음에 README', src.body.includes('정확도 96.1%'));
    check('그림 순서: 스캔 먼저', src.images[0]?.scan === true, src.images.map(i => i.path).join(','));
    const types = Object.keys(h.AI.TYPES);
    check('유형별 시스템 프롬프트', types.every(k => h.AI.genSystem(k).includes('"slides"')));
    check('유형 구성 반영', h.AI.genSystem('pitch').includes('요청') && h.AI.genSystem('auto').includes('[capstone_mid]'));
    const content = h.AI.genUser(src, { req: '- 발표내용: A, B', minutes: 5, team: '팀', typeKey: 'capstone_mid' });
    check('사용자 내용 블록(그림 포함)', content.filter(c => c.type === 'image').length === src.images.length && content.at(-1).type === 'text');
    check('채팅용 텍스트', h.AI.relayText(h.AI.genSystem('lab'), content, src.images).includes('반드시 JSON'));
    check('JSON 해석(코드블록·끝 쉼표)', h.AI.parseJson('설명\n```json\n{"a":[1,2,],}\n```').a.length === 2);
    res.info.promptChars = h.AI.relayText(h.AI.genSystem('auto'), content).length;

    /* 3. 렌더·모션 */
    const deck = h.normalize(await (await fetch('demo.json')).json());
    h.state.deck = deck;
    const chartIdx = deck.slides.findIndex(s => s.layout === 'chart');
    const html = slideHTML(deck, deck.slides[chartIdx], chartIdx, deck.slides.length, { theme: 'clean' });
    check('차트 막대 SVG', (html.match(/class="bar/g) || []).length === 3 && html.includes('14건'));
    const lineHtml = slideHTML(deck, { layout: 'chart', title: 't', chart: { type: 'line', labels: ['1', '2', '3'], series: [{ name: 'a', values: [1, 3, 2] }, { name: 'b', values: [2, 2, 4] }] } }, 0, 1, { theme: 'midnight' });
    check('선 차트 + 범례', lineHtml.includes('class="line"') && lineHtml.includes('c-legend'));
    check('모든 레이아웃 렌더', ['title', 'section', 'bullets', 'two-col', 'flow', 'metrics', 'chart', 'timeline', 'image', 'table', 'quote', 'end'].every(l => slideHTML(deck, { layout: l, title: 'x' }, 0, 1, {}).includes('class="slide')));
    const host = document.createElement('div'); host.innerHTML = slideHTML(deck, deck.slides[1], 1, 8, { theme: 'clean' }); document.body.append(host);
    const frags = play(host.firstElementChild, true);
    check('단계별 등장 조각', frags.length === 2 && frags.every(f => f.classList.contains('hold')));
    host.remove();

    /* 4. 플레이어 */
    const box = document.createElement('div'); document.body.append(box);
    const pl = mountPlayer(box, { ...deck, slides: deck.slides }, { theme: 'clean', start: 3, hash: false });
    const key = k => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    const cur = () => box.querySelector('.pl-stage .slide');
    check('플레이어 시작 장', cur()?.dataset.i === '3');
    const holds = () => box.querySelectorAll('.pl-stage .hold').length;
    const h0 = holds(); key('ArrowRight');
    check('→: 흐름도 조각 하나씩', h0 === 6 && holds() === 5 && cur()?.dataset.i === '3', `${h0}->${holds()}`);
    for (let j = 1; j < h0; j++) key('ArrowRight');
    check('조각 모두 공개 후에도 같은 장', holds() === 0 && cur()?.dataset.i === '3');
    key('ArrowRight');
    check('조각 다 나오면 다음 장', cur()?.dataset.i === '4');
    key('o'); check('O: 전체 보기', !box.querySelector('.pl-grid').hidden && box.querySelectorAll('.pl-thumb').length === deck.slides.length);
    key('o'); key('End'); check('End: 마지막 장', cur()?.dataset.i === String(deck.slides.length - 1));
    key('n'); check('N: 노트', !box.querySelector('.pl-notes').hidden && box.querySelector('.pl-notes').textContent.length > 10);
    pl.destroy(); box.remove();
    check('플레이어 정리', !document.querySelector('.player'));

    /* 5. 인터랙티브 HTML */
    const out = await buildHtml(deck, 'paper');
    const scripts = (out.match(/<script/g) || []).length, closes = (out.match(/<\/script>/g) || []).length;
    check('HTML 스크립트 태그 균형', scripts === 2 && closes === 2, `${scripts}/${closes}`);
    res.info.htmlKB = Math.round(out.length / 1024);
    const frame = document.createElement('iframe'); frame.style.cssText = 'width:960px;height:540px;position:fixed;left:-2000px';
    document.body.append(frame);
    await new Promise(r => { frame.onload = r; frame.src = URL.createObjectURL(new Blob([out], { type: 'text/html' })); });
    await new Promise(r => setTimeout(r, 600));
    const fd = frame.contentDocument;
    check('내보낸 HTML이 혼자 재생됨', !!fd.querySelector('.player .slide.t-paper.play'), fd.body?.innerHTML.slice(0, 120));
    frame.contentWindow.dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown', { key: 'ArrowRight' }));
    check('내보낸 HTML 키보드 이동', fd.querySelector('.pl-stage .slide')?.dataset.i === '1');
    frame.remove();

    /* 6. PPTX */
    const p = await buildPptx(deck, 'clean', () => null);
    const pb = await p.write({ outputType: 'blob' });
    const z = await JSZip.loadAsync(pb);
    const names = Object.keys(z.files);
    res.info.pptxKB = Math.round(pb.size / 1024);
    check('PPTX 장 수', names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length === deck.slides.length);
    check('PPTX 네이티브 차트', names.some(n => /^ppt\/charts\/chart\d+\.xml$/.test(n)));
    check('PPTX 발표자 노트', names.filter(n => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).length >= deck.slides.length - 1);
    const s1 = await z.file('ppt/slides/slide2.xml').async('string');
    check('PPTX 한글 텍스트', s1.includes('주차장 한 바퀴'));

    /* 7. Claude API 스트리밍 (가짜 서버) */
    const demoText = '```json\n' + JSON.stringify(await (await fetch('demo.json')).json()) + '\n```';
    const realFetch = window.fetch;
    let captured = null, mockMode = 'ok';
    const sse = text => {
      const ev = (type, obj) => `event: ${type}\ndata: ${JSON.stringify({ type, ...obj })}\n\n`;
      let s = ev('message_start', { message: { id: 'm' } }) + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      for (let i = 0; i < text.length; i += 97) s += ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 97) } });
      s += ev('content_block_stop', { index: 0 }) + ev('message_delta', { delta: { stop_reason: mockMode === 'cut' ? 'max_tokens' : 'end_turn' } }) + ev('message_stop', {});
      const bytes = new TextEncoder().encode(s);
      // 333바이트씩 끊어 보냄: 한글(3바이트) 중간에서도 끊기는지 확인
      return new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 333) c.enqueue(bytes.slice(i, i + 333)); c.close(); } });
    };
    const mockApi = bodyText => async (url, opt) => {
      if (!String(url).includes('api.anthropic.com')) return realFetch(url, opt);
      captured = { body: JSON.parse(opt.body), headers: opt.headers };
      if (mockMode === '401') return new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401 });
      return new Response(sse(bodyText), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    window.fetch = mockApi(demoText);
    try {
      let seen = 0;
      const txt = await h.AI.callClaude({ key: 'sk-test', model: 'claude-sonnet-5-5', system: 'S', content, onText: () => seen++ });
      check('스트리밍 조립(한글 바이트 경계)', txt === demoText && seen > 10, `${txt.length}/${demoText.length}`);
      check('요청 형식', captured.body.stream === true && captured.body.model === 'claude-sonnet-5-5' && captured.body.messages[0].content.some(c => c.type === 'image') && captured.headers['anthropic-dangerous-direct-browser-access'] === 'true');
      mockMode = 'cut';
      let cutErr = null; try { await h.AI.callClaude({ key: 'k', model: 'm', system: 'S', content }); } catch (e) { cutErr = e; }
      check('잘린 응답 감지', !!cutErr && /잘렸/.test(cutErr.message) && cutErr.partial?.length > 0);
      mockMode = '401';
      let authErr = null; try { await h.AI.callClaude({ key: 'k', model: 'm', system: 'S', content }); } catch (e) { authErr = e; }
      check('잘못된 키 안내', !!authErr && /API 키/.test(authErr.message), authErr?.message);
      mockMode = 'ok';

      /* 8. 화면 흐름: API 모드 버튼 → 진행 화면 → 편집기 */
      const $ = s => document.querySelector(s);
      const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (fn()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
      const toStep1 = () => [...document.querySelectorAll('.view')].forEach(v => (v.hidden = v.id !== 'step1'));
      localStorage.setItem('ss.mode', 'api'); sessionStorage.setItem('ss.key', 'sk-test');
      h.state.files = files; $('#req').value = '- 발표내용: 주제선정 이유, 관련연구'; toStep1(); $('#go').click();
      const ok1 = await until(() => !$('#step3').hidden);
      check('API 모드: 만들기 → 편집기', ok1 && $('#thumbs').children.length === 8, $('#progLog')?.textContent);
      check('편집기 요구사항 체크', $('#reqCheck').children.length === 5 && /채워야 할 것/.test($('#gaps').textContent));
      check('생성 요청에 유형 구성 포함', /발표 유형/.test(captured.body.system) && captured.body.messages[0].content.at(-1).text.includes('주제선정 이유'));

      /* 9. 채팅 모드: 프롬프트 창 → 붙여넣기 → 편집기 */
      localStorage.setItem('ss.mode', 'chat'); toStep1(); $('#go').click();
      const dlgOpen = await until(() => $('#relay').open, 3000);
      check('채팅 모드: 프롬프트 창', dlgOpen && /\d/.test($('#relaySize').textContent));
      $('#relayPaste').value = demoText; $('#relayOk').click();
      const ok2 = await until(() => !$('#step3').hidden && !$('#relay').open);
      check('채팅 모드: 붙여넣기 → 편집기', ok2 && $('#thumbs').children.length === 8);

      /* 10. 칩으로 한 장 고치기(API) + 되돌리기 */
      localStorage.setItem('ss.mode', 'api');
      window.fetch = mockApi(JSON.stringify({ layout: 'metrics', kicker: '현재까지의 구현결과', title: '바뀐 제목', metrics: [{ value: '99%', label: 'x' }], notes: 'n', seconds: 30 }));
      $('#thumbs li[data-i="2"]').click();
      $('#slideChips [data-c="1"]').click();
      const ok3 = await until(() => /바뀐 제목/.test($('#slideWrap').textContent));
      check('칩으로 한 장 고치기', ok3 && h.state.deck.slides[2].layout === 'metrics' && /숫자/.test(captured.body.messages[0].content[0].text));
      $('#undo').click();
      check('되돌리기', h.state.deck.slides[2].layout === 'table');

      /* 11. 심사위원 리뷰 → 이대로 고치기 */
      window.fetch = mockApi(JSON.stringify({ score: 72, summary: '좋음', items: [{ slide: 5, severity: 'high', issue: '수치 근거', fix: '출처를 caption에' }], questions: [{ q: '야간은?', a: '[준비 필요]' }] }));
      $('#reviewBtn').click();
      const ok4 = await until(() => !$('#reviewBox').hidden && /72/.test($('#reviewBox').textContent));
      check('심사위원 리뷰 표시', ok4 && !!$('#reviewBox [data-fix="0"]') && /야간은/.test($('#reviewBox').textContent));
      $('#qaToNotes').click();
      check('예상 질문 → 마지막 장 대본', /\[예상 질문\][\s\S]*야간은/.test(h.state.deck.slides.at(-1).notes));

      /* 11-2. 리허설: 가짜 시계로 장별 시간 기록 → 목록 표시 → AI로 반영 */
      const realNow = Date.now; let fake = realNow(); Date.now = () => fake;
      try {
        $('#rehearse').click();
        const pkey = k => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
        check('리허설: 타이머 표시', !!document.querySelector('.player') && !document.querySelector('.pl-hud').hidden);
        fake += 15000; pkey('ArrowRight');           // 1장 15초
        fake += 70000;                               // 2장 70초 (계획 45초)
        pkey('r');
        const rows = document.querySelectorAll('.pl-report tr').length;
        check('R: 리허설 결과 표', rows === h.state.deck.slides.length + 1 && document.querySelector('.pl-report tr.late'), `${rows}`);
        pkey('Escape'); pkey('Escape');
        check('리허설 종료', !document.querySelector('.player'));
      } finally { Date.now = realNow; }
      const rhOk = await until(() => /15\/12s/.test($('#thumbs').textContent));
      check('리허설 시간이 목록에 표시', rhOk && !!$('#thumbs small.late') && /리허설/.test($('#timeSum').textContent), $('#thumbs').textContent.slice(0, 80));
      const rhChip = $('#deckChips [data-c="rh"]');
      check('리허설 반영 버튼', !!rhChip);
      window.fetch = mockApi(JSON.stringify(await (await fetch('demo.json')).json()));
      rhChip?.click();
      await until(() => captured?.body?.messages?.[0]?.content?.[0]?.text?.includes('실제 리허설'));
      check('리허설 시간을 AI에 전달', /2장 계획 45 \/ 실제 70/.test(captured.body.messages[0].content[0].text));
      await until(() => !$('#deckGo').disabled && !document.querySelector('#deckChips button:disabled'));

      /* 12. 길이 한도로 잘린 응답 → 받은 부분으로 덱 */
      const cutAt = Math.floor(demoText.length * 0.8);
      window.fetch = async (url, opt) => {
        if (!String(url).includes('api.anthropic.com')) return realFetch(url, opt);
        mockMode = 'cut'; const r = new Response(sse(demoText.slice(0, cutAt)), { status: 200 }); return r;
      };
      toStep1(); $('#go').click();
      const ok5 = await until(() => !$('#step3').hidden && h.state.deck.gaps[0]?.includes('끊겨'));
      check('잘린 응답 → 앞부분으로 덱 + 안내', ok5 && h.state.deck.slides.length >= 5 && h.state.deck.slides.length < 8, `${h.state.deck?.slides?.length}`);
      mockMode = 'ok';
    } finally { window.fetch = realFetch; }

    /* 13. 잘린 JSON 복구 */
    const full = JSON.stringify(await (await fetch('demo.json')).json());
    const cut = h.AI.parseJson('여기 있어요:\n```json\n' + full.slice(0, Math.floor(full.length * 0.6)));
    check('잘린 JSON 복구', h.AI.parseJson.lastRepaired === true && Array.isArray(cut.slides) && cut.slides.length >= 3 && cut.title);
    h.AI.parseJson(full);
    check('정상 JSON은 복구 표시 없음', h.AI.parseJson.lastRepaired === false);
    let bad = null; try { h.AI.parseJson('죄송하지만 만들 수 없어요'); } catch (e) { bad = e; }
    check('JSON 없는 답 안내', !!bad && /JSON/.test(bad.message));

    /* 14. 넘치는 덱: 자동 맞춤 후 모든 장이 슬라이드 안에 들어감 */
    const stress = h.normalize(await (await fetch('test/stress.json')).json());
    const fits = measureFits(stress, { theme: 'clean' });
    const host2 = document.createElement('div'); host2.style.cssText = 'position:fixed;left:-30000px;top:0'; document.body.append(host2);
    const overflowing = stress.slides.flatMap((s, i) => {
      host2.innerHTML = slideHTML(stress, s, i, stress.slides.length, { theme: 'clean' });
      const el = host2.firstElementChild; autofit(el);
      const bad = el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2 || [...el.querySelectorAll('.metric b')].some(b => b.scrollWidth > b.clientWidth + 1);
      return bad ? [i + 1] : [];
    });
    host2.remove();
    check('넘치는 덱 자동 맞춤', !overflowing.length, `넘침: ${overflowing.join(',')}`);
    check('맞춤 비율 계산', fits.length === stress.slides.length && fits.some(f => f.fit < 1) && fits.every(f => f.fit >= 0.6));
    const chartMany = slideHTML(stress, stress.slides[5], 5, 11, {});
    check('막대 많은 차트는 눈금 표시', chartMany.includes('class="c-tick"') && chartMany.includes('<tspan'));
    const pptFit = await buildPptx(stress, 'clean', () => null, fits);
    check('PPTX 맞춤 비율 적용', (await pptFit.write({ outputType: 'blob' })).size > 1000);

    /* 15. 악성 문자열이 HTML로 실행되지 않음 (AI 응답·남의 프로젝트 파일 대비) */
    const X = '<img src=x onerror="window.__xss=1">';
    const evil = h.normalize({ title: X, theme: '"><img src=x onerror="window.__xss=1">', requirements: [{ item: X, slides: [X], covered: false, note: X }], gaps: [X],
      assets: { 'a.png': '" onerror="window.__xss=1' },
      slides: [{ layout: 'image', title: X, image: 'a.png', bullets: [X], seconds: X, notes: X },
        { layout: 'chart', title: X, chart: { labels: [X], series: [{ name: X, values: [1] }], unit: X, caption: X } },
        { layout: 'table', title: X, table: { head: [X], rows: [[X]] } }, { layout: X, title: X }] });
    const box2 = document.createElement('div'); document.body.append(box2);
    box2.innerHTML = evil.slides.map((s, i) => slideHTML(evil, s, i, 4, { asset: p => evil.assets[p] })).join('');
    h.state.deck = evil; h.state.cur = 0; h.show('step3'); // 편집기 전체(체크리스트·목록·현재 장)도 그려 봄
    h.state.cur = 3; document.querySelector('#thumbs li[data-i="3"]')?.click();
    const before = document.querySelectorAll('[onerror]').length;
    box2.remove();
    await new Promise(r => setTimeout(r, 300));
    check('악성 문자열 차단', before === 0 && !window.__xss, `onerror 요소 ${before}`);
  } catch (e) { res.fail.push('예외: ' + (e.stack || e)); }
  document.body.dataset.selftest = JSON.stringify(res);
}
