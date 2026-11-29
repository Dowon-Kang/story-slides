// ?selftest 로 열면 결과를 document.body.dataset.selftest 에 JSON으로 남김
export async function run(h) {
  const out = {}, ok = (k, v) => out[k] = v;
  try {
    const blob = await (await fetch('test/sample.zip')).blob();
    await h.addFiles([new File([blob], 'sample.zip')]);
    const f = h.state.files;
    ok('paths', f.map(x => `${x.path}:${x.kind}`));
    ok('skipsJunk', !f.some(x => /node_modules|__MACOSX/.test(x.path)));
    ok('readme', f.find(x => x.path.endsWith('README.md'))?.kind === 'doc');
    ok('pptxText', /기존 발표/.test(f.find(x => x.path.endsWith('.pptx'))?.text || ''));
    ok('image', !!f.find(x => x.kind === 'image')?.dataUrl);
    const src = h.buildSources();
    ok('sourceHasReadme', src.body.includes('정확도 96.1%'));
    const content = h.userContent(src, '- 발표내용: A, B', 5, '팀');
    ok('contentBlocks', content.map(c => c.type).join(','));
    ok('promptLen', h.systemPrompt().length);
    // PPTX
    h.state.deck = h.normalize(await (await fetch('demo.json')).json());
    h.state.deck.slides[5].image = 'figs/architecture.png';
    let size = 0;
    const orig = PptxGenJS.prototype.writeFile;
    PptxGenJS.prototype.writeFile = async function () { const b = await this.write({ outputType: 'blob' }); size = b.size; };
    await h.exportPptx();
    await new Promise(r => setTimeout(r, 1500));
    PptxGenJS.prototype.writeFile = orig;
    ok('pptxBytes', size);
  } catch (e) { ok('error', String(e.stack || e)); }
  document.body.dataset.selftest = JSON.stringify(out);
}
