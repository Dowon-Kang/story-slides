// ?selftest: 브라우저에서 읽기·프롬프트·렌더·플레이어·HTML/PPTX 내보내기·화면 흐름을 확인하고
// 결과를 document.body.dataset.selftest 에 JSON으로 남김 (fail 목록이 비어야 통과)
import { slideHTML, mountPlayer, play, autofit, measureFits, brandColors, contrast } from '../deck-runtime.js';
import { buildHtml, buildPptx } from '../export.js';

export async function run(h) {
  const res = { pass: [], fail: [], info: {} };
  const check = (name, ok, detail = '') => { (ok ? res.pass : res.fail).push(detail && !ok ? `${name}: ${detail}` : name); document.body.dataset.progress = name; };
  const $ = s => document.querySelector(s);
  const until = async (fn, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (fn()) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
  const toStep1 = () => { [...document.querySelectorAll('.view')].forEach(v => (v.hidden = v.id !== 'step1')); };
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

    /* 2. 프롬프트·해석 */
    const src = h.AI.buildSources(files);
    check('자료 묶음에 README', src.body.includes('정확도 96.1%'));
    check('그림 순서: 스캔 먼저', src.images[0]?.scan === true, src.images.map(i => i.path).join(','));
    const outline = h.AI.codeOutline('import os\n# 탐색 깊이\nDEPTH = 3\ndef search(board):\n    """알파베타 탐색"""\n    return 0\nclass Engine:\n    pass');
    check('코드 구조 요약', /def search/.test(outline) && /알파베타/.test(outline) && /class Engine/.test(outline) && /DEPTH = 3/.test(outline) && !/import os/.test(outline));
    const types = Object.keys(h.AI.TYPES);
    check('유형별 시스템 프롬프트', types.every(k => h.AI.genSystem(k).includes('"slides"')));
    check('유형 구성·보고서형 규칙', h.AI.genSystem('pitch').includes('요청') && h.AI.genSystem('auto').includes('[capstone_mid]') && h.AI.genSystem('report', 'report').includes('개조식'));
    check('고스트 덱 프롬프트', h.AI.outlineSystem('capstone_mid').includes('"outline"'));
    const content = h.AI.genUser(src, { req: '- 발표내용: A, B', minutes: 5, team: '팀', typeKey: 'capstone_mid' });
    check('사용자 내용 블록(그림 포함)', content.filter(c => c.type === 'image').length === src.images.length && content.at(-1).type === 'text');
    check('승인한 목차를 본문 요청에 포함', h.AI.genUser(src, { req: '', minutes: 5, typeKey: 'auto', outline: [{ title: '헤드라인X' }] }).at(-1).text.includes('헤드라인X'));
    check('채팅용 텍스트', h.AI.relayText(h.AI.genSystem('lab'), content, src.images).includes('반드시 JSON'));
    check('JSON 해석(코드블록·끝 쉼표)', h.AI.parseJson('설명\n```json\n{"a":[1,2,],}\n```').a.length === 2);
    res.info.promptChars = h.AI.relayText(h.AI.genSystem('auto'), content).length;
    // 채팅 답이 "계속"으로 나뉜 경우
    const fullJ = JSON.stringify({ title: 'T', slides: [{ layout: 'title', title: 'A' }, { layout: 'table', title: 'B', notes: '관련 연구는 크게 두 갈래입니다' }, { layout: 'end', title: 'C' }] }, null, 1);
    const cutI = fullJ.indexOf('두 갈래') + 4, rs = fullJ.lastIndexOf('{', fullJ.indexOf('"table"')), p1 = '```json\n' + fullJ.slice(0, cutI) + '\n```';
    const cont = h.AI.parseJson(p1 + '\n계속합니다\n```json\n' + fullJ.slice(cutI) + '\n```');
    check('끊긴 답 + 이어진 답 합치기', cont.slides.length === 3 && h.AI.parseJson.lastRepaired === false && cont.slides[1].notes.endsWith('갈래입니다'));
    const restart = h.AI.parseJson(p1 + '\n```json\n' + fullJ.slice(rs).replace(/\n /g, '\n    ') + '\n```\n끝');
    check('같은 장을 다시 쓴 답 합치기', restart.slides.length === 3 && h.AI.parseJson.lastRepaired === false);
    const tail = h.AI.parseJson('결과\n```json\n' + fullJ + '\n```\n참고: {출처} 보강');
    check('뒤에 붙은 설명의 {}에 속지 않음', tail.slides.length === 3 && h.AI.parseJson.lastRepaired === false);

    /* 3. 렌더·디자인 시스템 */
    const deck = h.normalize(await (await fetch('demo.json')).json());
    const N = deck.slides.length, idx = l => deck.slides.findIndex(s => s.layout === l);
    h.state.deck = deck;
    const chartIdx = idx('chart');
    const html = slideHTML(deck, deck.slides[chartIdx], chartIdx, N, { theme: 'clean' });
    check('차트 막대 SVG', (html.match(/class="bar/g) || []).length === 3 && html.includes('14건'));
    const lineHtml = slideHTML(deck, { layout: 'chart', title: 't', chart: { type: 'line', labels: ['1', '2', '3'], series: [{ name: 'a', values: [1, 3, 2] }, { name: 'b', values: [2, 2, 4] }] } }, 0, 1, { theme: 'midnight' });
    check('선 차트 + 범례', lineHtml.includes('class="line"') && lineHtml.includes('c-legend'));
    check('모든 레이아웃 렌더', ['title', 'agenda', 'summary', 'section', 'bullets', 'two-col', 'cards', 'flow', 'metrics', 'stat', 'chart', 'matrix', 'timeline', 'gantt', 'image', 'table', 'team', 'quote', 'refs', 'end'].every(l => slideHTML(deck, { layout: l, title: 'x', bullets: ['a'] }, 0, 1, {}).includes('class="slide')));
    const ag = slideHTML(deck, deck.slides[idx('agenda')], idx('agenda'), N, {});
    check('목차 장: 섹션 자동 나열', (ag.match(/class="ag-n"/g) || []).length === 5);
    const tc = idx('two-col'), twoHtml = slideHTML(deck, deck.slides[tc], tc, N, {});
    const mi = idx('matrix'), mxHtml = slideHTML(deck, deck.slides[mi], mi, N, {});
    check('마스터: 진행 막대·꼬리말·출처', twoHtml.includes('mst-prog') && /class="on" title="주제선정 이유"/.test(twoHtml) && twoHtml.includes('예시대학교') && twoHtml.includes('출처: README.md'));
    check('출처: 코드 파일명은 각주에서 뺌', !slideHTML(deck, deck.slides[idx('flow')], idx('flow'), N, {}).includes('출처: main.py'));
    check('시사점 띠(아이콘)', mxHtml.includes('class="takeaway') && /takeaway[^>]*><svg class="ico"/.test(mxHtml));
    const cov = slideHTML(deck, deck.slides[0], 0, N, {});
    check('표지: 그림 없으면 크게, 메타', cov.includes('noart') && !cov.includes('cover-art') && cov.includes('2026.11.30'));
    check('2×2: 점·우리 강조·축', (mxHtml.match(/class="mx-pt/g) || []).length === 3 && mxHtml.includes('mx-pt us') && mxHtml.includes('칸 단위 정확도'));
    const gi = idx('gantt'), gHtml = slideHTML(deck, deck.slides[gi], gi, N, {});
    check('간트: 작업 막대·주 눈금', (gHtml.match(/class="g-bar/g) || []).length === 4 && gHtml.includes('15주'));
    const flHtml = slideHTML(deck, deck.slides[idx('flow')], idx('flow'), N, {});
    check('흐름도 아이콘', (flHtml.match(/class="n-ico"/g) || []).length === 4);
    const mtHtml = slideHTML(deck, deck.slides[idx('metrics')], idx('metrics'), N, {});
    check('수치: 숫자·단위 분리 + 아이콘', mtHtml.includes('<span class="count">96.1</span><span class="unit">%</span>') && (mtHtml.match(/class="m-ico"/g) || []).length === 3);
    const cardHtml = slideHTML(deck, { layout: 'cards', title: 't', cards: [{ icon: 'alert', title: 'a', desc: 'b' }, { icon: 'nope', title: 'c' }, { title: 'd' }] }, 0, 1, {});
    check('카드: 정해진 아이콘만(없는 키는 번호)', (cardHtml.match(/class="c-ico"/g) || []).length === 1 && (cardHtml.match(/class="c-no"/g) || []).length === 2);
    const statHtml = slideHTML(deck, { layout: 'stat', title: 't', stat: { value: '74%', label: '오판의 대부분' } }, 0, 1, {});
    check('큰 숫자', statHtml.includes('<span class="count">74</span>'));
    const bd = { ...deck, brand: { ...deck.brand, accent: '#ffd400', logo: 'data:image/png;base64,iVBORw0KGgo=' } };
    const bc = brandColors('clean', '#ffd400'), bh = slideHTML(bd, deck.slides[tc], tc, N, {});
    check('브랜드: 강조색 대비 보정·로고', contrast(bc.accent, '#ffffff') >= 3.2 && bh.includes(`--s-accent:${bc.accent}`) && bh.includes('mst-logo'));
    const tbl = slideHTML(deck, { layout: 'table', title: 't', table: { head: ['항목', '값'], rows: [['a', '12%'], ['b', '3,400건']] } }, 0, 1, {});
    check('표: 숫자 열 오른쪽 정렬', (tbl.match(/class="num"/g) || []).length === 3);
    const host = document.createElement('div'); host.innerHTML = slideHTML(deck, deck.slides[tc], tc, N, { theme: 'clean' }); document.body.append(host);
    const frags = play(host.firstElementChild, true);
    check('단계별 등장 조각', frags.length === 2 && frags.every(f => f.classList.contains('hold')));
    host.remove();

    /* 4. 플레이어 */
    const fi = idx('flow');
    const box = document.createElement('div'); document.body.append(box);
    const pl = mountPlayer(box, deck, { theme: 'clean', start: fi, hash: false });
    const key = k => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    const cur = () => box.querySelector('.pl-stage .slide');
    check('플레이어 시작 장', cur()?.dataset.i === String(fi));
    const holds = () => box.querySelectorAll('.pl-stage .hold').length;
    const h0 = holds(); key('ArrowRight');
    check('→: 흐름도 조각 하나씩', h0 === 6 && holds() === 5 && cur()?.dataset.i === String(fi), `${h0}->${holds()}`);
    for (let j = 1; j < h0; j++) key('ArrowRight');
    check('조각 모두 공개 후에도 같은 장', holds() === 0 && cur()?.dataset.i === String(fi));
    key('ArrowRight');
    check('조각 다 나오면 다음 장', cur()?.dataset.i === String(fi + 1));
    key('o'); check('O: 전체 보기', !box.querySelector('.pl-grid').hidden && box.querySelectorAll('.pl-thumb').length === N);
    key('o'); key('End'); check('End: 마지막 장', cur()?.dataset.i === String(N - 1));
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
    check('PPTX 장 수', names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length === N);
    check('PPTX 네이티브 차트', names.some(n => /^ppt\/charts\/chart\d+\.xml$/.test(n)));
    check('PPTX 발표자 노트', names.filter(n => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n)).length >= N - 1);
    const s3 = await z.file('ppt/slides/slide3.xml').async('string');
    check('PPTX 한글 텍스트·한국어 설정', s3.includes('주차장 한 바퀴') && s3.includes('lang="ko-KR"'));
    check('PPTX 제목 자리표시자', /<p:ph[^>]*type="title"/.test(s3));
    const layouts = names.filter(n => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n));
    const layoutXml = (await Promise.all(layouts.map(n => z.file(n).async('string')))).join('');
    check('PPTX 슬라이드 마스터·꼬리말', layouts.length >= 2 && layoutXml.includes('예시대학교'));
    const s4 = await z.file('ppt/slides/slide4.xml').async('string'), s8 = await z.file(`ppt/slides/slide${gi + 1}.xml`).async('string');
    check('PPTX 출처·시사점', s3.includes('출처: README.md') && s4.includes('시사점'));
    check('PPTX 2×2·간트 그려짐', s4.includes('우리: 검출') && (s4.match(/<p:sp>/g) || []).length > 10 && s8.includes('야간·가림 보정') && (s8.match(/<p:sp>/g) || []).length > 8);
    const chartXml = (await Promise.all(names.filter(n => /^ppt\/charts\/chart\d+\.xml$/.test(n)).map(n => z.file(n).async('string')))).join('');
    check('PPTX 차트 숫자 서식(정수는 #,##0)', chartXml.includes('#,##0&quot;건&quot;') || chartXml.includes('#,##0"건"'), chartXml.match(/formatCode="[^"]*"/g)?.slice(0, 3).join(' '));
    check('PPTX 아이콘(SVG)', names.some(n => /^ppt\/media\/.*\.svg$/.test(n)));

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
      if (!String(url).includes('/v1/messages')) return realFetch(url, opt);
      captured = { url: String(url), body: JSON.parse(opt.body), headers: opt.headers };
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

      /* 8. 화면 흐름: API 모드 버튼 → 편집기 */
      localStorage.setItem('ss.mode', 'api'); sessionStorage.setItem('ss.key', 'sk-test');
      h.state.files = files; $('#req').value = '- 발표내용: 주제선정 이유, 관련연구'; $('#outlineFirst').checked = false; toStep1(); $('#go').click();
      const ok1 = await until(() => !$('#step3').hidden);
      check('API 모드: 만들기 → 편집기', ok1 && $('#thumbs').children.length === N, $('#progLog')?.textContent);
      check('편집기 요구사항 체크', $('#reqCheck').children.length === 5 && /채워야 할 것/.test($('#gaps').textContent) && /요구사항 5\/5/.test($('#reqSum').textContent));
      check('생성 요청에 유형 구성 포함', /발표 유형/.test(captured.body.system) && captured.body.messages[0].content.at(-1).text.includes('주제선정 이유'));
      check('목록에 미리보기 그림', !!$('#thumbs li .th-img .slide'));
      const g0 = $('#gaps input[data-g="0"]'); g0.checked = true; g0.dispatchEvent(new Event('change', { bubbles: true }));
      check('채워야 할 것 체크', h.state.deck.gapsDone.includes(0) && /채울 것 1/.test($('#reqSum').textContent));

      /* 9. 채팅 모드: 프롬프트 창 → 실패해도 내용 유지 → 붙여넣기 → 편집기 */
      localStorage.setItem('ss.mode', 'chat'); toStep1(); $('#go').click();
      const dlgOpen = await until(() => $('#relay').open, 3000);
      check('채팅 모드: 프롬프트 창·채팅 열기 버튼', dlgOpen && /\d/.test($('#relaySize').textContent) && !$('#relayZip').hidden && !!$('#relayClaude') && !!$('#relayGpt'));
      $('#relayPaste').value = '죄송하지만 만들 수 없어요'; $('#relayOk').click();
      await until(() => !$('#relayErr').hidden, 2000);
      check('잘못된 답: 창과 내용 유지 + 안내', $('#relay').open && $('#relayPaste').value.includes('죄송') && /JSON/.test($('#relayErr').textContent));
      $('#relayPaste').value = h.AI.relayText(h.AI.genSystem('capstone_mid'), [{ type: 'text', text: 'x' }]); $('#relayErr').hidden = true; $('#relayOk').click();
      await until(() => !$('#relayErr').hidden, 2000);
      check('지시문을 답으로 넣으면 거부', $('#relay').open && /지시문/.test($('#relayErr').textContent), $('#relayErr').textContent);
      $('#relayPaste').value = demoText; $('#relayOk').click();
      const ok2 = await until(() => !$('#step3').hidden && !$('#relay').open);
      check('채팅 모드: 붙여넣기 → 편집기', ok2 && $('#thumbs').children.length === N);

      /* 9-2. 채팅 모드 요청 모으기 → 한 번에 보내기 */
      $('#thumbs li[data-i="2"]').click();
      $('#slideChips [data-c="0"]').click();
      document.querySelector('input[name=scope][value=deck]').click();
      $('#deckChips [data-c="0"]').click();
      check('요청 모으기', h.state.queue.length === 2 && !$('#queueBar').hidden && /3장 더 짧게/.test($('#queueBar').textContent));
      $('#qSend').click();
      await until(() => $('#relay').open, 3000);
      check('모은 요청을 한 번에', $('#relay').open);
      $('#relayPaste').value = demoText; $('#relayOk').click();
      await until(() => !$('#relay').open && !h.state.queue.length);
      check('보낸 뒤 요청 비움', !h.state.queue.length && $('#queueBar').hidden);
      document.querySelector('input[name=scope][value=slide]').click();

      /* 10. 칩으로 한 장 고치기(API) + 장 나누기 + 되돌리기 */
      localStorage.setItem('ss.mode', 'api');
      window.fetch = mockApi(JSON.stringify({ layout: 'metrics', kicker: '현재까지의 구현결과', title: '바뀐 제목', metrics: [{ value: '99%', label: 'x' }], notes: 'n', seconds: 30 }));
      $('#thumbs li[data-i="2"]').click();
      $('#slideChips [data-c="1"]').click();
      const ok3 = await until(() => /바뀐 제목/.test($('#slideWrap').textContent));
      check('칩으로 한 장 고치기', ok3 && h.state.deck.slides[2].layout === 'metrics' && /숫자/.test(captured.body.messages[0].content[0].text));
      $('#undo').click();
      check('되돌리기', h.state.deck.slides[2].layout === 'two-col');
      window.fetch = mockApi(JSON.stringify({ slides: [{ layout: 'bullets', title: '나눈 앞장', bullets: ['a'] }, { layout: 'bullets', title: '나눈 뒷장', bullets: ['b'] }] }));
      $('#redoText').value = '장 나누기'; $('#redo').click();
      const ok3b = await until(() => h.state.deck.slides.length === N + 1);
      check('장 나누기', ok3b && h.state.deck.slides[2].title === '나눈 앞장' && h.state.deck.slides[3].title === '나눈 뒷장');
      $('#undo').click();

      /* 11. 심사위원 리뷰 → 예상 질문 */
      window.fetch = mockApi(JSON.stringify({ score: 72, summary: '좋음', items: [{ slide: 5, severity: 'high', issue: '수치 근거', fix: '출처를 caption에' }], questions: [{ q: '야간은?', a: '[준비 필요]' }] }));
      $('#reviewBtn').click();
      const ok4 = await until(() => !$('#reviewBox').hidden && /72/.test($('#reviewBox').textContent));
      check('심사위원 리뷰 표시', ok4 && !!$('#reviewBox [data-fix="0"]') && /야간은/.test($('#reviewBox').textContent));
      $('#qaToNotes').click();
      check('예상 질문 → 마지막 장 대본', /\[예상 질문\][\s\S]*야간은/.test(h.state.deck.slides.at(-1).notes));

      /* 11-2. 검토 의견 반영 · 버전 · 브랜드 */
      window.fetch = mockApi(JSON.stringify(await (await fetch('demo.json')).json()));
      $('#commentsBtn').click(); $('#comments').value = '3장 표가 복잡함. 전체 7분으로.'; $('#commentsGo').click();
      await until(() => captured?.body?.messages?.[0]?.content?.[0]?.text?.includes('검토 의견'));
      check('검토 의견을 AI에 전달', /3장 표가 복잡함/.test(captured.body.messages[0].content[0].text));
      await until(() => !$('#commentsGo').disabled);
      $('#versionsBtn').click(); $('#verName').value = '팀장 검토 전'; $('#verSave').click();
      check('버전 저장', await until(() => /팀장 검토 전/.test($('#verList').textContent), 3000));
      $('#versionsDlg').close();
      check('자동 저장(IndexedDB)', await until(() => /자동 저장됨/.test($('#saved').textContent), 3000), $('#saved').textContent);
      $('#brandBtn').click(); $('#bOrg').value = '테스트대학교 3조'; $('#bOrg').dispatchEvent(new Event('input'));
      $('#brandDlg').close();
      $('#thumbs li[data-i="2"]').click();
      check('브랜드 적용', /테스트대학교 3조/.test($('#slideWrap').textContent));

      /* 11-2b. 편의 기능: 레이아웃 바꾸기(AI 없이)·목록 편집·그림 끌어놓기/붙여넣기·순서 바꾸기·다시 실행 */
      const S = () => h.state.deck.slides;
      $('#thumbs li[data-i="2"]').click();                         // 비교(two-col) 장
      const before2 = JSON.stringify([...S()[2].left.items, ...S()[2].right.items]);
      const ls = $('#layoutSel'); ls.value = 'flow'; ls.dispatchEvent(new Event('change'));
      check('레이아웃 바꾸기: 비교 → 흐름도 (글 유지)', S()[2].layout === 'flow' && S()[2].steps.length === 6 && S()[2].steps.some(x => x.label.includes('빈칸')));
      ls.value = 'two-col'; ls.dispatchEvent(new Event('change'));
      check('레이아웃 바꾸기: 다시 비교로', S()[2].layout === 'two-col' && S()[2].left.items.length + S()[2].right.items.length === 6);
      ls.value = 'metrics'; ls.dispatchEvent(new Event('change'));
      check('레이아웃 바꾸기: 수치로 (숫자 뽑기)', S()[2].layout === 'metrics' && S()[2].metrics.length === 4 && S()[2].metrics.some(m => /^\d/.test(m.value)));
      $('#undo').click(); $('#undo').click(); $('#undo').click();
      check('되돌리기 3번 → 원래 비교 장', S()[2].layout === 'two-col' && JSON.stringify([...S()[2].left.items, ...S()[2].right.items]) === before2);
      $('#redoBtn').click();
      check('다시 실행', S()[2].layout === 'flow');
      $('#undo').click();
      const fiE = S().findIndex(x => x.layout === 'flow' && x.bullets?.length);
      $(`#thumbs li[data-i="${fiE}"]`).click();
      const nb = S()[fiE].bullets.length, li0 = $('#slideWrap [data-k="bullets.0"]');
      li0.focus(); li0.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      check('목록: Enter로 항목 추가', S()[fiE].bullets.length === nb + 1 && S()[fiE].bullets[1] === '' && document.activeElement?.dataset.k === 'bullets.1');
      check('내보낼 때 빈 항목 정리', h.deckOut().slides[fiE].bullets.length === nb);
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
      check('목록: 빈 항목에서 Backspace로 삭제', S()[fiE].bullets.length === nb);
      const cv = document.createElement('canvas'); cv.width = 40; cv.height = 24; const g2 = cv.getContext('2d'); g2.fillStyle = '#3b5bfd'; g2.fillRect(0, 0, 40, 24);
      const pngB = await new Promise(r => cv.toBlob(r, 'image/png'));
      const dtI = new DataTransfer(); dtI.items.add(new File([pngB], 'drop.png', { type: 'image/png' }));
      $('#thumbs li[data-i="1"]').click();
      $('#slideWrap').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dtI }));
      await until(() => S()[1].layout === 'image', 3000);
      check('그림 끌어다 놓기 → 이 장 그림', S()[1].layout === 'image' && !!h.assetFor(S()[1].image) && !!$('#slideWrap img'));
      const dtP = new DataTransfer(); dtP.items.add(new File([pngB], 'image.png', { type: 'image/png' }));
      $('#thumbs li[data-i="3"]').click();
      document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dtP }));
      await until(() => S()[3].layout === 'image', 3000);
      check('Ctrl+V 그림 붙여넣기', S()[3].layout === 'image' && /붙여넣은그림/.test(S()[3].image));
      const t1 = S()[1].title, liA = $('#thumbs li[data-i="1"]'), liB = $('#thumbs li[data-i="4"]'), dtM = new DataTransfer();
      liA.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dtM }));
      const rB = liB.getBoundingClientRect();
      liB.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dtM, clientY: rB.bottom - 2, clientX: rB.left + 5 }));
      liB.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dtM, clientY: rB.bottom - 2, clientX: rB.left + 5 }));
      check('목록 끌어서 순서 바꾸기', S()[4].title === t1 && h.state.cur === 4, `${S().map(x => x.title).join('|').slice(0, 120)}`);

      /* 11-3. 리허설: 가짜 시계로 장별 시간 기록 → 목록 표시 → AI로 반영 */
      const sec2 = h.state.deck.slides[1].seconds;
      const realNow = Date.now; let fake = realNow(); Date.now = () => fake;
      try {
        $('#rehearse').click();
        const pkey = k => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
        check('리허설: 타이머 표시', !!document.querySelector('.player') && !document.querySelector('.pl-hud').hidden);
        fake += 15000; pkey('ArrowRight');           // 1장 15초
        fake += 70000;                               // 2장 70초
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
      $('#deckChips [data-c="rh"]')?.click();
      await until(() => captured?.body?.messages?.[0]?.content?.[0]?.text?.includes('실제 리허설'));
      check('리허설 시간을 AI에 전달', new RegExp(`2장 계획 ${sec2} / 실제 70`).test(captured.body.messages[0].content[0].text), captured.body.messages[0].content[0].text.slice(-260));
      await until(() => !$('#deckGo').disabled && !document.querySelector('#deckChips button:disabled'));

      /* 11-4. 예시 덱을 열어도 작업 중이던 덱은 버전으로 자동 보관 */
      await new Promise(r => setTimeout(r, 600));
      $('#demo').click();
      await until(() => h.state.deck?.demo === true, 4000);
      $('#versionsBtn').click();
      check('예시 덱을 열면 이전 작업 자동 보관', await until(() => /자동 보관/.test($('#verList').textContent), 3000), $('#verList').textContent.slice(0, 80));
      $('#versionsDlg').close();

      /* 11-5. 데이터 형식 정리·장 id */
      const nd = h.normalize({ slides: [{ layout: 'bullets', title: 't', bullets: '하나뿐인 문자열', sources: 'README.md', steps: 'x' }] });
      check('형식 정리: 문자열→배열, 장 id', Array.isArray(nd.slides[0].bullets) && nd.slides[0].bullets[0] === '하나뿐인 문자열' && nd.slides[0].sources[0] === 'README.md' && /^s\w+/.test(nd.slides[0].id));

      /* 12. 고스트 덱: 목차 먼저 → 편집 → 본문 */
      window.fetch = mockApi(JSON.stringify({ type: 'capstone_mid', title: 'T', requirements: [{ item: '주제선정 이유', covered: true }], outline: [{ kicker: '주제선정 이유', title: '헤드라인 하나', layout: 'two-col', seconds: 40 }, { kicker: '관련연구', title: '헤드라인 둘', layout: 'table', seconds: 40 }] }));
      check('마지막 설정 기억', (() => { $('[data-t=report]').click(); const pr = JSON.parse(localStorage.getItem('ss.prefs') || '{}'); $('[data-t=capstone_mid]').click(); $('#outlineFirst').checked = true; return pr.type === 'report' && pr.style === 'report'; })());
      $('#outlineFirst').checked = true; toStep1(); $('#go').click();
      const ok6 = await until(() => !$('#stepOutline').hidden);
      check('고스트 덱 화면', ok6 && $('#olRows').children.length === 2);
      const t0in = $('#olRows input[data-f="title"]'); t0in.value = '고친 헤드라인'; t0in.dispatchEvent(new Event('input', { bubbles: true }));
      window.fetch = mockApi(demoText);
      $('#olGo').click();
      const ok7 = await until(() => !$('#step3').hidden);
      check('승인한 목차로 본문 생성', ok7 && captured.body.messages[0].content.at(-1).text.includes('고친 헤드라인'));
      $('#outlineFirst').checked = false;

      /* 13. 길이 한도로 잘린 응답 → 받은 부분으로 덱 */
      const cutAt = Math.floor(demoText.length * 0.8);
      window.fetch = async (url, opt) => {
        if (!String(url).includes('/v1/messages')) return realFetch(url, opt);
        mockMode = 'cut'; return new Response(sse(demoText.slice(0, cutAt)), { status: 200 });
      };
      toStep1(); $('#go').click();
      const ok5 = await until(() => !$('#step3').hidden && h.state.deck.gaps[0]?.includes('끊겨'));
      check('잘린 응답 → 앞부분으로 덱 + 안내', ok5 && h.state.deck.slides.length >= 5 && h.state.deck.slides.length < N, `${h.state.deck?.slides?.length}`);
      mockMode = 'ok';
    } finally { window.fetch = realFetch; }

    /* 14. 잘린 JSON 복구 */
    const full = JSON.stringify(await (await fetch('demo.json')).json());
    const cut = h.AI.parseJson('여기 있어요:\n```json\n' + full.slice(0, Math.floor(full.length * 0.6)));
    check('잘린 JSON 복구', h.AI.parseJson.lastRepaired === true && Array.isArray(cut.slides) && cut.slides.length >= 3 && cut.title);
    h.AI.parseJson(full);
    check('정상 JSON은 복구 표시 없음', h.AI.parseJson.lastRepaired === false);
    let bad = null; try { h.AI.parseJson('죄송하지만 만들 수 없어요'); } catch (e) { bad = e; }
    check('JSON 없는 답 안내', !!bad && /JSON/.test(bad.message));

    /* 15. 넘치는 덱: 줄여서 맞추고, 그래도 넘치면 경고 표시 */
    const stress = h.normalize(await (await fetch('test/stress.json')).json());
    const fits = measureFits(stress, { theme: 'clean' });
    const host2 = document.createElement('div'); host2.style.cssText = 'position:fixed;left:-30000px;top:0'; document.body.append(host2);
    const silent = [], warned = [];
    stress.slides.forEach((s, i) => {
      host2.innerHTML = slideHTML(stress, s, i, stress.slides.length, { theme: 'clean' });
      const el = host2.firstElementChild, r = autofit(el);
      const over = el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2 || [...el.querySelectorAll('.metric b, .node b')].some(b => b.scrollWidth > b.clientWidth + 1);
      if (over && !r.overflow) silent.push(i + 1); if (r.overflow) warned.push(i + 1);
    });
    host2.remove();
    res.info.stressWarned = warned;
    check('넘침은 줄이거나 경고 (몰래 잘리지 않음)', !silent.length, `경고 없이 넘침: ${silent.join(',')}`);
    const longDeck = { slides: [{ layout: 'bullets', title: '넘치는 장', bullets: Array.from({ length: 14 }, (_, j) => `${j + 1}번째 근거 문장이 꽤 길게 이어져서 한 줄을 넘기는 경우를 가정합니다`) }] };
    const lf = measureFits(longDeck, { theme: 'clean' })[0];
    check('맞춤 비율: 줄이되 본문 하한 0.75, 그래도 넘치면 표시', fits.length === stress.slides.length && fits.every(f => f.fit >= 0.749) && lf.fit < 1 && lf.fit >= 0.749 && lf.overflow === true, JSON.stringify(lf));
    const chartMany = slideHTML(stress, stress.slides[5], 5, 11, {});
    check('항목 많은 차트는 가로 막대', chartMany.includes('class="hbar"') && !chartMany.includes('class="bar"'));
    const chartTicks = slideHTML(stress, { layout: 'chart', title: 't', chart: { labels: ['a', 'b', 'c', 'd', 'e'], series: [{ name: 'x', values: [1, 2, 3, 4, 5] }, { name: 'y', values: [2, 3, 4, 5, 6] }, { name: 'z', values: [3, 4, 5, 6, 7] }] } }, 0, 1, {});
    check('값을 다 못 쓰는 차트는 눈금', chartTicks.includes('class="c-tick"'));
    const pptFit = await buildPptx(stress, 'clean', () => null, fits);
    const pfb = await pptFit.write({ outputType: 'blob' });
    check('PPTX 맞춤 비율 적용', pfb.size > 1000);
    // 긴 제목: 글자를 줄이고 본문은 제목 아래에서 시작 (pptxgenjs가 자리표시자 크기를 마스터 값으로 덮어쓰지 않게)
    const pz = await JSZip.loadAsync(pfb), px2 = await pz.file('ppt/slides/slide2.xml').async('string'), px6 = await pz.file('ppt/slides/slide6.xml').async('string');
    const phSz = x => +((x.match(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*type="title"(?:(?!<\/p:sp>)[\s\S])*?sz="(\d+)"/) || [])[1] || 0);
    const bodyY = +((px2.match(/<a:off x="\d+" y="(\d+)"\/>(?:(?!<\/p:sp>)[\s\S])*?2025년/) || [])[1] || 0) / 914400;
    const tl = h.normalize(await (await fetch('demo.json')).json()), tlz = await JSZip.loadAsync(await (await buildPptx(tl, 'clean', () => null)).write({ outputType: 'blob' }));
    const shortSz = phSz(await tlz.file('ppt/slides/slide3.xml').async('string'));
    check('PPTX 긴 제목은 작게, 본문은 그 아래', phSz(px2) > 0 && phSz(px2) < 2800 && shortSz === 2800 && phSz(px6) <= 2500 && bodyY >= 1.95, JSON.stringify({ long: phSz(px2), short: shortSz, s6: phSz(px6), bodyY }));

    /* 16. 악성 문자열이 HTML로 실행되지 않음 (AI 응답·남의 프로젝트 파일 대비) */
    const X = '<img src=x onerror="window.__xss=1">';
    const evil = h.normalize({ title: X, theme: '"><img src=x onerror="window.__xss=1">', requirements: [{ item: X, slides: [X], covered: false, note: X }], gaps: [X],
      brand: { org: X, date: X, logo: '" onerror="window.__xss=1', accent: '"><img src=x onerror=1>' },
      assets: { 'a.png': '" onerror="window.__xss=1' },
      slides: [{ layout: 'image', kicker: X, title: X, image: 'a.png', bullets: [X], seconds: X, notes: X, sources: [X], takeaway: X },
        { layout: 'chart', kicker: X, title: X, chart: { labels: [X], series: [{ name: X, values: [1] }], unit: X, caption: X } },
        { layout: 'table', kicker: 'k3', title: X, table: { head: [X], rows: [[X]] } }, { layout: X, title: X }, { layout: 'agenda', bullets: [X] }, { layout: 'title', title: X, team: X },
        { layout: 'cards', title: X, cards: [{ icon: X, title: X, desc: X }] }, { layout: 'matrix', title: X, matrix: { x: { label: X, low: X, high: X }, y: { label: X }, q: [X], points: [{ label: X, x: X, y: 0.5, us: true }] } },
        { layout: 'gantt', title: X, gantt: { unit: X, units: 4, tasks: [{ task: X, start: 1, end: 2 }] } }, { layout: 'team', title: X, team: [{ name: X, role: X, icon: X }] }, { layout: 'stat', title: X, stat: { value: X, label: X, note: X } },
        { layout: 'metrics', title: X, metrics: [{ value: X, label: X, delta: X, icon: X }] }, { layout: 'flow', title: X, steps: [{ icon: X, label: X, desc: X }] }] });
    const box2 = document.createElement('div'); document.body.append(box2);
    box2.innerHTML = evil.slides.map((s, i) => slideHTML(evil, s, i, evil.slides.length, { asset: p => evil.assets[p] })).join('');
    h.state.deck = evil; h.state.cur = 0; h.show('step3'); // 편집기 전체(체크리스트·목록·현재 장)도 그려 봄
    document.querySelector('#thumbs li[data-i="3"]')?.click();
    const before = document.querySelectorAll('[onerror]').length;
    box2.remove();
    await new Promise(r => setTimeout(r, 300));
    check('악성 문자열 차단', before === 0 && !window.__xss, `onerror 요소 ${before}`);
  } catch (e) { res.fail.push('예외: ' + (e.stack || e)); }
  document.body.dataset.selftest = JSON.stringify(res);
}
