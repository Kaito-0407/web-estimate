// 公開前チェック：node tests/check.mjs （要 playwright）
// 1) 計算ロジック 2) 画面（PC・スマホのはみ出し、JSエラー、警告、保存） 3) 印刷（PDFが1〜2ページ）
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculate } from '../js/calc.js';
import { PRESETS, stateFromPreset } from '../js/presets.js';
import { invoiceMissing, invoiceWarnings } from '../js/invoice-core.js';
import { GUIDES, BOOKS } from '../tools/guides.data.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.CHECK_OUT || path.join(ROOT, 'tests', 'out');
fs.mkdirSync(OUT, { recursive: true });
const fails = [];
const GUIDE_SLUGS = ['buffer', 'items', 'maintenance', 'progress', 'silent-deficit', 'writing', 'payment-terms', 'invoice-number', 'lp', 'estimate-vs-invoice'];
const ok = (cond, msg) => { console.log((cond ? 'OK  ' : 'NG  ') + msg); if (!cond) fails.push(msg); };
const near = (a, b) => Math.abs(a - b) < 1e-6;

// ---- 1. 計算 ----
{
  const r = calculate({ items: [{ name: 'x', qty: 1, hours: 200 }], dayRate: 50000, hoursPerDay: 8, sepRate: 0, parRate: 15, bufRate: 10, preDays: 0, taxRate: 10 });
  ok(near(r.A, 200) && near(r.B, 30) && near(r.C, 23) && near(r.totalHours, 253), `計算例 A200/B30/C23/合計253（実際 ${r.A}/${r.B}/${r.C}/${r.totalHours}）`);
  ok(r.subtotal === r.lines.reduce((s, l) => s + l.amount, 0) && r.tax === Math.floor(r.subtotal * 0.1) && r.total === r.subtotal + r.tax, `金額の合計と税（小計${r.subtotal} 税${r.tax} 合計${r.total}）`);
  const w0 = calculate({ items: [{ name: 'x', qty: 1, hours: 10 }], dayRate: 40000, hoursPerDay: 8, sepRate: 20, parRate: 0, bufRate: 10, preDays: 1 });
  ok(w0.warnings.some((w) => w.includes('並列稼働の調整費が0%')), 'B=0%で警告が出る');
  for (const k of Object.keys(PRESETS)) {
    const s = { ...stateFromPreset(k), dayRate: 50000, hoursPerDay: 8, taxRate: 10 };
    const r2 = calculate(s);
    ok(r2.totalHours > r2.A && r2.total > 0 && r2.warnings.length === 0, `ひな形「${PRESETS[k].label}」：推奨範囲で警告なし（合計${r2.totalHours.toFixed(1)}h）`);
  }
  {
    const m = stateFromPreset('maintenance'); const h = (n) => m.items.find((it) => it.name.startsWith(n)).hours;
    ok(h('IP制限') >= 4 && h('IP制限') <= 8 && h('.htaccess') === 4 && h('不要ファイル') === 4 && h('パッチ') === 8, '保守ひな形：最低単位（IP0.5〜1人日・.htaccess0.5・削除0.5・パッチ1人日）と一致');
    ok(m.items.some((it) => it.name.includes('全画面の確認')) && PRESETS.maintenance.note.includes('入力例'), '保守ひな形：DB更新に全画面確認を含み、入力例と明記');
    const rm = calculate({ ...m, dayRate: 50000, hoursPerDay: 8, taxRate: 10 });
    ok(near(rm.A, 36) && rm.subtotal === rm.lines.reduce((s, l) => s + l.amount, 0), `保守ひな形の検算：A36h（実際${rm.A}）、小計${rm.subtotal}`);
  }
  const wp = stateFromPreset('corporate_wp'); wp.items[1].hours = 12;
  ok(calculate({ ...wp, dayRate: 1, hoursPerDay: 8 }).warnings.some((w) => w.includes('24〜40時間')), 'WPテンプレ量産が16h未満で警告が出る');
}

// ---- 1b. 請求書の記載事項（国税庁 No.6625） ----
{
  const est = { ...stateFromPreset('lp'), client: 'A社', issuer: '山田', invoiceNo: 'T1234567890123' };
  ok(invoiceMissing(est, { txDate: '2026-12-01' }).length === 0 && invoiceWarnings(est, { txDate: '2026-12-01' }).length === 0, '請求書：記載事項がそろえば警告なし');
  const w = invoiceWarnings({ ...est, invoiceNo: '' }, { txDate: '2026-12-01' });
  ok(w.length === 1 && w[0].includes('適格請求書（インボイス）の要件を満たしません'), '請求書：登録番号が空なら要件を満たさない旨');
  const m = invoiceMissing({ items: [{ name: '' }] }, {});
  ok(['発行者の氏名・名称', '登録番号', '取引年月日', '取引内容（明細）', '宛名（交付を受ける事業者の名称）'].every((x) => m.includes(x)), `請求書：未入力の記載事項を列挙（${m.length}件）`);
}

// ---- 2/3. 画面と印刷 ----
// 本番（Cloudflare Pages の _headers）と同じ CSP をかけて確かめる
const CSP = fs.readFileSync(path.join(ROOT, '_headers'), 'utf-8').match(/Content-Security-Policy:\s*(.+)/)[1].trim();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p);
  if (!path.extname(f) && fs.existsSync(f + '.html')) f += '.html';   // Cloudflare Pages と同じく /guide/buffer → buffer.html
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Content-Security-Policy': CSP }); fs.createReadStream(f).pipe(res);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  for (const [name, vp] of [['PC', { width: 1280, height: 900 }], ['スマホ', { width: 375, height: 800 }]]) {
    for (const page_ of ['/', '/invoice.html', '/guide/buffer.html', '/guide/items.html', '/guide/silent-deficit.html', '/guide/progress.html', '/guide/maintenance.html',
      '/guide/writing.html', '/guide/payment-terms.html', '/guide/invoice-number.html', '/guide/lp.html', '/guide/estimate-vs-invoice.html', '/guide/']) {
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
      await page.goto(base + page_); await page.waitForLoadState('networkidle');
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(over <= 0 && errs.length === 0, `${name} ${page_}：横はみ出し${over}px、JSエラー${errs.length}件 ${errs.join(' | ')}`);
      if (page_ === '/') await page.screenshot({ path: path.join(OUT, `${name === 'PC' ? 'pc' : 'sp'}.png`), fullPage: true });
      if (page_ === '/invoice.html') await page.screenshot({ path: path.join(OUT, `invoice-${name === 'PC' ? 'pc' : 'sp'}.png`), fullPage: true });
      await ctx.close();
    }
  }
  // 解説ページ（請求まわり）：PR枠が affiliate.js のデータで表示される。内部リンクの切れもない
  {
    const gctx = await browser.newContext({ viewport: { width: 375, height: 800 } });
    const gp = await gctx.newPage();
    for (const g of ['payment-terms', 'invoice-number', 'estimate-vs-invoice']) {
      await gp.goto(base + `/guide/${g}.html`); await gp.waitForLoadState('networkidle');
      ok(await gp.$eval('#affiliate', (e) => !e.hidden && e.textContent.includes('PR（広告）') && e.querySelectorAll('a[rel="sponsored nofollow noopener"]').length >= 1), `/guide/${g}：PR枠がPR表示つきで出る`);
    }
    const broken = [];
    for (const g of [...GUIDE_SLUGS, 'index']) {
      await gp.goto(base + `/guide/${g}.html`);
      const hrefs = await gp.$$eval('a[href], img[src], source[srcset]', (as) => as.map((a) => a.getAttribute('href') || a.getAttribute('src') || a.getAttribute('srcset')).filter((h) => !/^(https?:|#|mailto:)/.test(h)));
      for (const h of hrefs) {
        const clean = h.split('#')[0].split('?')[0];
        let f = clean.startsWith('/') ? path.join(ROOT, clean) : path.resolve(ROOT, 'guide', clean);
        if (f.endsWith(path.sep) || f === ROOT) f = path.join(f, 'index.html'); else if (!path.extname(f)) f += '.html';
        if (!fs.existsSync(f)) broken.push(`${g}→${h}`);
      }
    }
    // 参考書籍（楽天ブックス）：載せるページだけに出て、1冊ずつPR表記・rel=sponsored・もしも経由のリンク。外部 script は使わない
    const AFB = 'https://af.moshimo.com/af/c/click?a_id=5965520&p_id=54&pc_id=54&pl_id=27059&url=https%3A%2F%2Fitem.rakuten.co.jp%2Fbook%2F';
    for (const g of [...GUIDE_SLUGS, 'index']) {
      await gp.goto(base + `/guide/${g}.html`); await gp.waitForLoadState('networkidle');
      const want = (GUIDES[g]?.books || []).map((k) => BOOKS[k]);
      const got = await gp.$$eval('.books li', (lis) => lis.map((li) => ({ pr: li.querySelector('.pr')?.textContent, rel: li.querySelector('a')?.getAttribute('rel'), target: li.querySelector('a')?.target,
        href: li.querySelector('a')?.getAttribute('href'), title: li.querySelector('a')?.textContent, text: li.textContent })));
      const ext = await gp.$$eval('script[src]', (ss) => ss.map((s) => s.getAttribute('src')).filter((s) => /^(https?:)?\/\//.test(s) && !s.includes('cloudflareinsights') && !s.startsWith('https://www.googletagmanager.com/gtag/js')));
      ok(got.length === want.length && got.every((b, i) => b.pr === 'PR（広告）' && b.rel === 'sponsored nofollow noopener' && b.target === '_blank' && b.href === want[i].href && b.href.startsWith(AFB)
        && b.title === want[i].title && b.text.includes(`著者：${want[i].author}`)) && ext.length === 0,
        `/guide/${g}：参考書籍${got.length}冊（想定${want.length}冊）すべてPR表記・rel=sponsored・もしも経由、外部script${ext.length}件`);
      if (want.length) ok((await gp.textContent('.g-foot-note')).includes('楽天アフィリエイト'), `/guide/${g}：フッターに楽天アフィリエイト参加の表記`);
    }
    ok(['writing', 'payment-terms', 'invoice-number', 'estimate-vs-invoice'].every((g) => GUIDES[g].books?.includes('jimu'))
      && ['buffer', 'items', 'maintenance', 'progress', 'silent-deficit', 'lp'].every((g) => !GUIDES[g].books), '参考書籍：見積書・請求書・インボイス・支払条件の解説にだけ載せる');
    for (const f of ['index.html', 'invoice.html']) ok(/class="ad-note">[^<]*楽天アフィリエイト/.test(fs.readFileSync(path.join(ROOT, f), 'utf-8')), `${f}：フッターの広告表記に楽天アフィリエイト`);
    ok(fs.readFileSync(path.join(ROOT, 'policy.html'), 'utf-8').includes('楽天アフィリエイト'), 'policy：楽天アフィリエイト参加の記載');
    ok(broken.length === 0, `解説ページの内部リンク・画像の切れなし（${broken.join(', ') || 'なし'}）`);
    await gctx.close();
  }
  // 解説ページ（共通テンプレート）：幅390で JSエラーなし・横はみ出しなし、OGP画像・CTA・図・目次がある
  for (const scheme of ['light', 'dark']) {
    const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
    await tctx.route(/i\.moshimo\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAAAAACw=', 'base64') }));
    const tp = await tctx.newPage();
    for (const g of [...GUIDE_SLUGS, '']) {
      const errs = []; const onErr = (e) => errs.push(e.message || e); const onCon = (m) => m.type() === 'error' && errs.push(m.text());
      tp.on('pageerror', onErr); tp.on('console', onCon);
      await tp.goto(base + `/guide/${g}`); await tp.waitForLoadState('networkidle');
      // 遅延読み込みの画像も読み込ませる
      await tp.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 30)); } scrollTo({ top: 0, behavior: 'instant' }); });
      await tp.waitForLoadState('networkidle');
      const info = await tp.evaluate(() => ({
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        og: document.querySelector('meta[property="og:image"]')?.content || '',
        ogUrl: document.querySelector('meta[property="og:url"]')?.content || '',
        canonical: document.querySelector('link[rel="canonical"]')?.href || '',
        twitter: document.querySelector('meta[name="twitter:card"]')?.content || '',
        cta: [...document.querySelectorAll('.g-cta-end a.g-btn')].map((a) => a.getAttribute('href')),
        headCta: document.querySelector('.g-site .g-btn')?.textContent.trim() || '',
        imgs: [...document.querySelectorAll('main img')].filter((i) => !/moshimo/.test(i.src)).map((i) => [i.currentSrc || i.src, i.naturalWidth, i.alt.length]),
        toc: document.querySelectorAll('.g-toc-inline a').length,
        h2: document.querySelectorAll('.g-body h2').length,
        points: document.querySelectorAll('.g-summary li').length,
        crumb: document.querySelectorAll('.g-crumb li').length,
      }));
      const ogFile = path.join(ROOT, info.og.replace(/^https:\/\/estimate\.k-web-lab\.com\//, ''));
      const png = fs.existsSync(ogFile) ? fs.readFileSync(ogFile) : null;
      const ogOk = !!png && png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630;
      const name = g || 'index';
      ok(info.over <= 0 && errs.length === 0, `解説 ${name}（390px・${scheme}）：横はみ出し${info.over}px、JSエラー${errs.length}件 ${errs.join(' | ')}`);
      if (scheme === 'light') {
        ok(ogOk && info.ogUrl === info.canonical && info.canonical.startsWith('https://estimate.k-web-lab.com/guide/') && info.twitter === 'summary_large_image',
          `解説 ${name}：OGP画像 1200×630（${path.relative(ROOT, ogFile)}）、og:url=canonical、Twitterカード`);
        ok(info.cta.length >= 1 && info.cta.every((h) => /^\/(\?preset=[a-z_]+|invoice)?$/.test(h)) && info.headCta === '無料で見積書を作る', `解説 ${name}：ヘッダーと末尾にCTA（${info.cta.join(' ')}）`);
        ok(info.imgs.every(([, w, alt]) => w > 0 && alt > 0) && (g === '' || info.imgs.length >= 1), `解説 ${name}：図が読み込まれ alt がある（${info.imgs.length}枚）`);
        if (g) ok(info.toc === info.h2 && info.h2 >= 3 && info.points === 3 && info.crumb === 3, `解説 ${name}：目次${info.toc}/見出し${info.h2}、わかること${info.points}、パンくず${info.crumb}`);
      }
      tp.off('pageerror', onErr); tp.off('console', onCon);
    }
    await tctx.close();
  }
  {
    const ok2 = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf-8');
    ok(ok2.includes('/guide/</loc>') && GUIDE_SLUGS.every((g) => ok2.includes(`/guide/${g}</loc>`)), 'サイトマップに解説一覧と全解説がある');
  }
  // ?preset= でひな形を指定して開ける（初めての人はそのまま、入力済みなら確認して断れば変えない）
  {
    const pctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const pp = await pctx.newPage();
    await pp.goto(base + '/?preset=lp'); await pp.waitForLoadState('networkidle');
    ok((await pp.textContent('#sheet')).includes('コーディング（PC・SP）') && (await pp.inputValue('#f-preset')) === 'lp' && !pp.url().includes('preset='), '?preset=lp：初回はLPのひな形で開き、URLから外す');
    pp.once('dialog', (d) => d.dismiss());
    await pp.goto(base + '/?preset=maintenance'); await pp.waitForLoadState('networkidle');
    ok((await pp.inputValue('#f-preset')) === 'lp', '?preset=：入力済みのときは確認し、断れば置き換えない');
    await pctx.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(base + '/'); await page.waitForLoadState('networkidle');
  ok(/¥[\d,]+/.test(await page.textContent('#sum')) && (await page.textContent('#warn')).includes('推奨範囲'), '初期表示：金額が出て、警告なし');
  const barW = await page.$$eval('#sum .bar i', (els) => els.map((e) => e.getBoundingClientRect().width));
  ok(barW.length === 5 && barW.every((w) => w > 0), `工数の内訳バーが描画される（CSP下で${barW.length}本、幅 ${barW.map((w) => Math.round(w)).join('/')}）`);
  page.once('dialog', (d) => d.accept());
  await page.selectOption('#f-preset', 'maintenance');
  const mOver = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok((await page.textContent('#sheet')).includes('パッチ適用') && (await page.textContent('#preset-note')).includes('全画面の確認') && mOver <= 0, `保守ひな形を選ぶと見積書と注記に反映（はみ出し${mOver}px）`);
  await page.screenshot({ path: path.join(OUT, 'maintenance.png'), fullPage: true });
  page.once('dialog', (d) => d.accept());
  await page.selectOption('#f-preset', 'corporate_wp');
  ok(await page.$eval('#affiliate', (e) => !e.hidden && e.textContent.includes('PR（広告）') && e.querySelectorAll('a[rel~="sponsored"]').length >= 1), 'アフィリエイト枠：PR表示つきで表示');
  // 計算結果（追従する欄）が、どのスクロール位置でも入力欄・プレビューに重ならない
  let overlapAt = [];
  const maxY = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y <= maxY; y += 150) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    const hit = await page.evaluate(() => {
      const r = document.querySelector('.result').getBoundingClientRect();
      return ['.inputs', '.preview'].some((sel) => { const o = document.querySelector(sel).getBoundingClientRect();
        return Math.min(r.right, o.right) - Math.max(r.left, o.left) > 1 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 1; });
    });
    if (hit) overlapAt.push(y);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  ok(overlapAt.length === 0, `計算結果の欄が他の欄に重ならない（重なったスクロール位置：${overlapAt.join(',') || 'なし'}）`);
  await page.fill('#f-parRate', '0');
  ok((await page.textContent('#warn')).includes('並列稼働の調整費が0%'), 'B=0%にすると画面に警告');
  await page.fill('#f-client', '株式会社テスト');
  await page.reload(); await page.waitForLoadState('networkidle');
  ok((await page.inputValue('#f-client')) === '株式会社テスト' && (await page.inputValue('#f-parRate')) === '0', '再読み込み後も入力が残る（ブラウザ内保存）');
  ok((await page.textContent('#sheet')).includes('株式会社テスト 御中'), '見積書に宛名が反映');
  // 請求書：見積書の入力を引き継ぐ
  const ip = await ctx.newPage();
  const ierrs = []; ip.on('pageerror', (e) => ierrs.push(e.message));
  await ip.goto(base + '/invoice.html'); await ip.waitForLoadState('networkidle');
  const iSheet = await ip.textContent('#sheet');
  const estTotal = (await page.textContent('#sum .big')).trim();
  ok(iSheet.includes('株式会社テスト 御中') && iSheet.includes('請求書') && (await ip.textContent('#total')).trim() === estTotal, `請求書に見積書の宛名と金額（${estTotal}）を引き継ぐ`);
  ok((await ip.textContent('#warn')).includes('要件を満たしません'), '請求書：登録番号が空なら画面に表示');
  await ip.fill('#f-invoiceNo', 'T1234567890123'); await ip.fill('#f-issuer', '山田デザイン'); await ip.fill('#f-bank', '〇〇銀行 本店 普通 1234567');
  const iw = await ip.textContent('#warn');
  ok(iw.includes('そろっています') && (await ip.textContent('#sheet')).includes('登録番号：T1234567890123') && (await ip.textContent('#sheet')).includes('お振込先'), '請求書：必要事項を入れると警告が消え、登録番号・振込先が載る');
  await ip.emulateMedia({ media: 'print' });
  const ipdf = await ip.pdf({ format: 'A4', path: path.join(OUT, 'invoice.pdf'), preferCSSPageSize: true });
  const ipages = (ipdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  ok(ipages >= 1 && ipages <= 2 && ierrs.length === 0, `請求書の印刷用PDFが${ipages}ページ、JSエラー${ierrs.length}件`);
  await ip.screenshot({ path: path.join(OUT, 'invoice-print.png'), fullPage: true });
  await ip.close();
  await page.reload(); await page.waitForLoadState('networkidle');
  ok((await page.inputValue('#f-invoiceNo')) === 'T1234567890123', '請求書で入れた登録番号が見積書にも反映');
  // GA4：GTM（カスタムHTMLタグがCSPでブロックされる）を読み込まず、内部アクセスは計測を止める
  {
    const gp = await ctx.newPage();
    await gp.goto(base + '/?kwl_internal=1'); await gp.waitForLoadState('networkidle');
    const g = await gp.evaluate(() => ({ gtm: [...document.scripts].some((s) => (s.src || '').includes('gtm.js')), cookie: /kwl_internal=1/.test(document.cookie) || location.protocol === 'http:', off: window['ga-disable-G-1KSQ2SWK8R'] === true }));
    ok(!g.gtm && g.off, `GA4：GTMを読み込まない（${g.gtm ? 'あり' : 'なし'}）、?kwl_internal=1 で計測停止（${g.off}）`);
    await gp.close();
  }
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'A4', path: path.join(OUT, 'estimate.pdf'), preferCSSPageSize: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  ok(pages >= 1 && pages <= 2, `印刷用PDFが${pages}ページ`);
  ok(await page.evaluate(() => [...document.querySelectorAll('.affiliate')].every((el) => getComputedStyle(el).display === 'none')), '印刷時に広告欄（PR）が見積書に載らない');
  await page.screenshot({ path: path.join(OUT, 'print.png'), fullPage: true });
  await ctx.close();
} finally { await browser.close(); server.close(); }
console.log(fails.length ? `\nNG ${fails.length}件` : '\nすべてOK');
process.exit(fails.length ? 1 : 0);
