// 헤드리스 크롬을 DevTools Protocol로 실제 시간 동안 구동해 자체 테스트·스크린샷을 수행
// 사용: node test/run.mjs <base-url> [selftest | shot|<path>|<out.png>|<w>x<h>|<waitms> ...]
// 예:   node test/run.mjs http://127.0.0.1:8765 selftest "shot|/?demo=3|out.png|1400x1000"
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [base, ...tasks] = process.argv.slice(2);
const port = 9333 + Math.floor(Math.random() * 500);
const prof = mkdtempSync(join(tmpdir(), 'ss-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const pg = list.find(t => t.type === 'page'); if (pg) return pg.webSocketDebuggerUrl; } catch {}
    await sleep(200);
  }
  throw new Error('chrome not reachable');
}
const ws = new WebSocket(await connect());
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(), logs = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[console.${m.params.type}] ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('[exception] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('[log] ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');

async function open(url, w = 1400, h = 1000) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { if ((await evaluate('document.readyState')) === 'complete') break; await sleep(100); }
}
let failed = false;
for (const t of tasks) {
  if (t === 'selftest') {
    logs.length = 0;
    await open(`${base}/?selftest`);
    let r = null;
    for (let i = 0; i < 240 && !r; i++) { await sleep(500); r = await evaluate('document.body.dataset.selftest || null'); }
    if (!r) { console.log('TIMEOUT at', await evaluate('document.body.dataset.progress')); failed = true; }
    else {
      const res = JSON.parse(r);
      console.log(`selftest PASS ${res.pass.length} FAIL ${res.fail.length}`);
      res.fail.forEach(f => console.log('  ✗ ' + f));
      console.log('  info', JSON.stringify({ ...res.info, paths: undefined }));
      if (process.env.VERBOSE) res.pass.forEach(p => console.log('  ✓ ' + p));
      if (res.fail.length) failed = true;
    }
  } else if (t.startsWith('shot|')) {
    const [, path, out, size = '1400x1000', wait = '1500'] = t.split('|');
    const [w, h] = size.split('x').map(Number);
    logs.length = 0;
    await open(base + path, w, h); await sleep(+wait);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
    console.log('shot', out);
  } else if (t.startsWith('snap|')) { // 현재 페이지를 다시 불러오지 않고 촬영
    const [, out, wait = '600'] = t.split('|'); await sleep(+wait);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(out, Buffer.from(shot.result.data, 'base64')); console.log('snap', out);
  } else if (t.startsWith('evalfile|')) { // 평가 결과(base64)를 파일로 저장
    const [, out, ...rest] = t.split('|'); const v = await evaluate(rest.join('|'));
    if (typeof v !== 'string') { console.log('evalfile failed', v); } else { writeFileSync(out, Buffer.from(v, 'base64')); console.log('saved', out); }
  } else if (t.startsWith('eval:')) {
    console.log('eval', JSON.stringify(await evaluate(t.slice(5))));
  }
  const errs = logs.filter(l => /exception|error|\[log\]/i.test(l));
  if (errs.length) { console.log('  console errors:'); errs.forEach(l => console.log('   ' + l.slice(0, 300))); }
}
ws.close(); chrome.kill();
process.exit(failed ? 1 : 0);
