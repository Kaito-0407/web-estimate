// 本番URLの確認：node tests/live.cjs （JSエラー・はみ出し・計算表示・リンク）
const { chromium } = require('playwright');
// 既知の例外：Cloudflare の Google tag gateway がゾーン全体で差し込む GTM のインラインスクリプト（2件）はCSPで止まる。
// ゲートウェイは計測に使うため残す方針（2026-12-17）。CSPは変えず、このスクリプトによる違反だけを数えない。
// ハッシュ値は直書きせず、そのページに差し込まれた該当スクリプトの中身から計算して照合する。
const GATEWAY = /google_tags_first_party|GTM-K5MG65XN|developer_id\.dYzg1YT[\s\S]*gtm\.start/;
async function gatewayHashes(p) {
  return p.evaluate(async (src) => { const re = new RegExp(src); const out = [];
    for (const s of document.querySelectorAll('script:not([src])')) { if (!re.test(s.textContent)) continue;
      const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.textContent));
      out.push('sha256-' + btoa(String.fromCharCode(...new Uint8Array(d)))); }
    return out; }, GATEWAY.source);
}
const isGatewayViolation = (msg, hashes) => /Executing inline script violates the following Content Security Policy/.test(msg) && hashes.some((h) => msg.includes(h));
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['PC', { width: 1470, height: 840 }], ['PC1024', { width: 1024, height: 768 }], ['SP', { width: 375, height: 800 }]]) {
    const p = await (await b.newContext({ viewport: vp })).newPage();
    const raw = []; p.on('pageerror', e => raw.push(e.message)); p.on('console', m => m.type() === 'error' && raw.push(m.text()));
    let known = [], skipped = 0;
    const settle = async () => { known = [...new Set([...known, ...(await gatewayHashes(p))])];
      for (let i = raw.length - 1; i >= 0; i--) if (isGatewayViolation(raw[i], known)) { raw.splice(i, 1); skipped++; } };
    const errs = raw;
    await p.goto('https://estimate.k-web-lab.com/', { waitUntil: 'networkidle' }); await settle();
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const total = await p.textContent('#sum .big');
    const bars = await p.$$eval('#sum .bar i', els => els.map(e => Math.round(e.getBoundingClientRect().width)));
    // 計算結果の欄が、どのスクロール位置でも入力欄・プレビューに重ならない
    const maxY = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight); const hits = [];
    for (let y = 0; y <= maxY; y += 100) { await p.evaluate(v => scrollTo(0, v), y);
      if (await p.evaluate(() => { const r = document.querySelector('.result').getBoundingClientRect();
        return ['.inputs', '.preview'].some(sel => { const o = document.querySelector(sel).getBoundingClientRect();
          return Math.min(r.right, o.right) - Math.max(r.left, o.left) > 1 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 1; }); })) hits.push(y); }
    if (hits.length) { errs.push('重なり ' + hits.join(',')); }
    await p.evaluate(() => scrollTo(0, 0));
    await p.click('a[href="guide/buffer"]'); await p.waitForLoadState('networkidle'); await settle();
    if (errs.length || over > 0 || !total) process.exitCode = 1;
    console.log(name, 'errors', errs.length, errs.join('|'), 'gateway-skipped', skipped, 'overflow', over, 'total', total, 'bars', bars.join('/'), 'guide', p.url(), await p.title());
  }
  await b.close();
})();
