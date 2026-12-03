// 解説ページの図と OGP 画像を作る：node tools/gen_guide_images.mjs （要 playwright、Python の Pillow）
//   img/guide/<slug>.webp … 見積書メーカー・請求書ページ自体に記事の例を入れて撮ったもの（2倍解像度）
//   img/guide/<slug>-wide.svg / -narrow.svg … 本文の数字から描いた図（progress / silent-deficit）
//   img/og/<slug>.png      … 1200×630 の OGP 画像（タイトル＋サイト名）
//   img/guide/manifest.json … 図の大きさ（build_guides.mjs が width/height に使う）
// 図は記事の数字と同じになるように、入力値をここで固定している。
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { GUIDES, SITE } from './guides.data.mjs';
import { stateFromPreset } from '../js/presets.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIG = path.join(ROOT, 'img', 'guide');
const OG = path.join(ROOT, 'img', 'og');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'guide-img-'));
fs.mkdirSync(FIG, { recursive: true }); fs.mkdirSync(OG, { recursive: true });
const only = process.argv.slice(2);
const want = (k) => !only.length || only.includes(k);
const FONT = '"Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", "Yu Gothic UI", Meiryo, sans-serif';

// ---- 撮影用の入力値 ----
const base = { client: '株式会社サンプル', issuer: '山田デザイン', invoiceNo: '', date: '2026-12-05', validDays: 30, dayRate: 50000, hoursPerDay: 8, taxRate: 10, showHours: false };
const est = (preset, o = {}) => ({ ...stateFromPreset(preset, base), ...o });
const SHOTS = {
  buffer: { what: 'sum', state: { ...base, preset: 'corporate_wp', subject: '計算例', items: [{ name: '作業項目（直接費）', qty: 1, unit: '式', hours: 200 }], sepRate: 0, parRate: 15, bufRate: 10, preDays: 0 } },
  items: { what: 'sheet', state: est('corporate_wp', { subject: 'コーポレートサイトリニューアル', showHours: true }) },
  maintenance: { what: 'sheet', state: est('maintenance', { subject: 'コーポレートサイト保守', showHours: true }) },
  writing: { what: 'sheet', state: est('corporate_wp', { subject: 'コーポレートサイトリニューアル（WordPress・下層6ページ・お問い合わせフォーム）', invoiceNo: 'T1234567890123' }) },
  'payment-terms': { what: 'sheet-top', state: est('lp', { subject: '新サービス紹介LP制作（1ページ・PC/スマホ対応・デザイン支給）' }) },
  lp: { what: 'sheet', state: est('lp', { subject: '新サービス紹介LP制作（1ページ・PC/スマホ対応・デザイン支給）', dayRate: 40000, showHours: true }) },
  'invoice-number': {
    what: 'invoice', state: est('lp', { client: '株式会社○○', subject: '新サービス紹介LP制作', invoiceNo: 'T1234567890123' }),
    inv: { subject: '新サービス紹介LP制作', invDate: '2026-12-25', txDate: '2026-12-20', dueDate: '2027-01-31', bank: '〇〇銀行 〇〇支店 普通 1234567 ヤマダデザイン' },
  },
  'estimate-vs-invoice': {
    what: 'pair', state: est('lp', { subject: '新サービス紹介LP制作', invoiceNo: 'T1234567890123' }),
    inv: { subject: '新サービス紹介LP制作', invDate: '2026-12-25', txDate: '2026-12-20', dueDate: '2027-01-31', bank: '〇〇銀行 〇〇支店 普通 1234567 ヤマダデザイン' },
  },
};

// 撮影用の CSS（画面の部品を隠して、見積書だけを決まった幅で出す）
const SHOT_CSS = `:root{font-family:${FONT}} body{background:#fff}
header.site,footer.site,.inputs,.affiliate,.preview>h2,.actions,#warn{display:none!important}
.app{display:block!important;padding:0!important;max-width:none!important}
.panel.preview{border:0;padding:0;background:transparent}
.sheet{width:680px;max-width:none;margin:0;border:0}
.result{position:static!important;width:680px;border:0!important;border-radius:0!important}`;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;

const manifestPath = path.join(FIG, 'manifest.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) : {};

function toWebp(png, out) {
  const py = `import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGB')\nim.save(sys.argv[2],'WEBP',quality=84,method=6)\nprint(im.size[0],im.size[1])`;
  const [w, h] = execFileSync('python3', ['-c', py, png, out]).toString().trim().split(' ').map(Number);
  return { w, h };
}
function optimizePng(png) {
  const py = `import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert('RGB')\nim.quantize(colors=256,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE).save(sys.argv[1],optimize=True)`;
  execFileSync('python3', ['-c', py, png]);
}

const browser = await chromium.launch();
try {
  // ---- 1. ツールの画面から撮る ----
  for (const [slug, s] of Object.entries(SHOTS)) {
    if (!want(slug)) continue;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 1600 }, deviceScaleFactor: 2, colorScheme: 'light' });
    await ctx.addInitScript(([st, inv]) => {
      localStorage.setItem('web-estimate:v1', JSON.stringify(st));
      if (inv) localStorage.setItem('web-estimate:invoice:v1', JSON.stringify(inv));
    }, [s.state, s.inv || null]);
    const page = await ctx.newPage();
    const shoot = async (url, sel, file, clipTo) => {
      await page.goto(origin + url); await page.waitForLoadState('networkidle');
      await page.addStyleTag({ content: SHOT_CSS });
      await page.evaluate(() => document.fonts.ready);
      const el = await page.$(sel);
      if (!clipTo) return el.screenshot({ path: file });
      const box = await el.boundingBox();
      const bottom = await page.$eval(clipTo, (e) => e.getBoundingClientRect().bottom + scrollY);
      return page.screenshot({ path: file, clip: { x: box.x, y: box.y, width: box.width, height: bottom - box.y + 8 } });
    };
    const png = path.join(TMP, `${slug}.png`);
    if (s.what === 'sum') await shoot('/', '.result', png);
    else if (s.what === 'sheet') await shoot('/', '#sheet', png);
    else if (s.what === 'sheet-top') await shoot('/', '#sheet', png, '.grand');
    else if (s.what === 'invoice') await shoot('/invoice.html', '#sheet', png);
    else if (s.what === 'pair') {
      const a = path.join(TMP, 'pair-a.png'), b = path.join(TMP, 'pair-b.png');
      await shoot('/invoice.html', '#sheet', b, '.inv-dates');
      await shoot('/', '#sheet', a, '.grand');
      // 高さをそろえて左右に並べる（間に余白）
      const py = `import sys\nfrom PIL import Image\na,b=Image.open(sys.argv[1]).convert('RGB'),Image.open(sys.argv[2]).convert('RGB')\nh=max(a.height,b.height);g=48\nc=Image.new('RGB',(a.width+b.width+g,h),(255,255,255))\nc.paste(a,(0,0));c.paste(b,(a.width+g,0))\nimport PIL.ImageDraw as D\nd=D.Draw(c);x=a.width+g//2;d.line([(x,24),(x,h-24)],fill=(220,219,212),width=2)\nc.save(sys.argv[3])`;
      execFileSync('python3', ['-c', py, a, b, png]);
      // 狭い画面用：上下に並べる
      const pyv = `import sys\nfrom PIL import Image\na,b=Image.open(sys.argv[1]).convert('RGB'),Image.open(sys.argv[2]).convert('RGB')\ng=56;w=max(a.width,b.width)\nc=Image.new('RGB',(w,a.height+b.height+g),(255,255,255))\nc.paste(a,(0,0));c.paste(b,(0,a.height+g))\nimport PIL.ImageDraw as D\nd=D.Draw(c);y=a.height+g//2;d.line([(24,y),(w-24,y)],fill=(220,219,212),width=2)\nc.save(sys.argv[3])`;
      const pngN = path.join(TMP, `${slug}-narrow.png`);
      execFileSync('python3', ['-c', pyv, a, b, pngN]);
      const outN = path.join(FIG, `${slug}-narrow.webp`);
      const dn = toWebp(pngN, outN);
      s.narrow = { src: `/img/guide/${slug}-narrow.webp`, w: dn.w, h: dn.h };
    }
    const out = path.join(FIG, `${slug}.webp`);
    const { w, h } = toWebp(png, out);
    manifest[slug] = { src: `/img/guide/${slug}.webp`, w, h, ...(s.narrow ? { narrow: s.narrow } : {}) };
    console.log(`fig ${slug}: ${w}x${h} ${(fs.statSync(out).size / 1024).toFixed(0)}KB`);
    await ctx.close();
  }

  // ---- 2. 本文の数字から描く図（SVG。狭い画面用に縦並びも作る） ----
  const svgs = { progress: progressSvg, 'silent-deficit': deficitSvg };
  for (const [slug, fn] of Object.entries(svgs)) {
    if (!want(slug)) continue;
    const entry = { svg: true };
    for (const v of ['wide', 'narrow']) {
      const { svg, w, h } = fn(v === 'narrow');
      fs.writeFileSync(path.join(FIG, `${slug}-${v}.svg`), svg);
      entry[v] = { src: `/img/guide/${slug}-${v}.svg`, w, h };
    }
    manifest[slug] = entry;
    console.log(`svg ${slug}`);
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');

  // ---- 3. OGP 画像 ----
  const ogItems = Object.entries(GUIDES).map(([slug]) => [slug, h1Of(slug)]);
  ogItems.push(['guide-index', '解説一覧：Web制作の見積もりと、見積書・請求書の書き方']);
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const [slug, title] of ogItems) {
    if (!want(slug) && !want('og')) continue;
    const [main, sub] = title.split('：');
    await page.setContent(ogHtml(main, sub || ''));
    await page.evaluate(() => document.fonts.ready);
    const f = path.join(OG, `${slug}.png`);
    await page.screenshot({ path: f });
    optimizePng(f);
    console.log(`og ${slug}: ${(fs.statSync(f).size / 1024).toFixed(0)}KB`);
  }
  await ctx.close();
} finally { await browser.close(); server.close(); fs.rmSync(TMP, { recursive: true, force: true }); }

function h1Of(slug) {
  const t = fs.readFileSync(path.join(ROOT, 'guide', `${slug}.html`), 'utf-8');
  return t.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, '').trim();
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function ogHtml(main, sub) {
  const len = [...main].length;
  const size = len <= 14 ? 72 : len <= 20 ? 64 : 56;
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0}
  body{width:1200px;height:630px;background:#f6f6f4;font-family:${FONT};color:#141414;padding:40px}
  .card{position:relative;height:100%;background:#fff;border:1px solid #e1e0d9;border-radius:20px;padding:56px 64px 48px;display:flex;flex-direction:column}
  .card::before{content:"";position:absolute;left:0;top:56px;bottom:56px;width:8px;border-radius:0 4px 4px 0;background:#2a78d6}
  .brand{display:flex;align-items:center;gap:14px;font-size:26px;font-weight:700;color:#3c3b38}
  .mark{width:40px;height:40px;border-radius:10px;background:#2a78d6;position:relative}
  .mark::before{content:"";position:absolute;left:11px;top:8px;width:18px;height:24px;border-radius:3px;background:#fff}
  .mark::after{content:"";position:absolute;left:15px;top:15px;width:10px;height:2px;background:#2a78d6;box-shadow:0 5px 0 #2a78d6,0 10px 0 #2a78d6}
  .tag{margin-left:auto;font-size:22px;font-weight:700;color:#1d63bf;border:2px solid #c9dcf4;border-radius:999px;padding:4px 18px}
  .t{margin-top:auto;font-size:${size}px;line-height:1.3;font-weight:700;letter-spacing:.01em;word-break:auto-phrase}
  .s{margin-top:18px;font-size:32px;line-height:1.45;color:#52514e;font-weight:500;word-break:auto-phrase}
  .foot{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-size:22px;color:#6b6964}
  </style><body><div class="card">
  <div class="brand"><span class="mark"></span>${esc(SITE.name)}<span class="tag">解説</span></div>
  <p class="t">${esc(main)}</p>${sub ? `<p class="s">${esc(sub)}</p>` : ''}
  <div class="foot"><span>無料・登録不要の見積書／請求書作成ツール</span><span>${esc(SITE.origin.replace('https://', ''))}</span></div>
  </div></body></html>`;
}

// 消化率の3つの線（本文の表の文言をそのまま使う）
function progressSvg(narrow) {
  const cards = [
    { pct: '50%', fill: 0.5, head: '照合', lines: ['見積もりと実態を照合する。', 'ズレている項目を洗い出す'] },
    { pct: '80%', fill: 0.8, head: 'エスカレーション', lines: ['残作業を見積もり直し、', '追加見積もりの相談を始める'], key: true },
    { pct: '100%超', fill: 1, head: 'その項目は止める', lines: ['続けるかどうかを', '決めてから再開する'], over: true },
  ];
  const W = narrow ? 340 : 680, cw = narrow ? 340 : 212, ch = narrow ? 112 : 196, gap = narrow ? 12 : 22;
  const H = narrow ? ch * 3 + gap * 2 : ch;
  let g = '';
  cards.forEach((c, i) => {
    const x = narrow ? 0 : i * (cw + gap), y = narrow ? i * (ch + gap) : 0;
    const pad = 20, bw = narrow ? 112 : cw - pad * 2;
    g += `<g transform="translate(${x} ${y})">`;
    g += `<rect x="1" y="1" width="${cw - 2}" height="${ch - 2}" rx="10" fill="#fff" stroke="${c.key ? '#2a78d6' : '#dcdad3'}" stroke-width="${c.key ? 2 : 1}"/>`;
    if (narrow) {
      g += `<text x="${pad}" y="34" font-size="12" fill="#6b6964">消化率</text>`;
      g += `<text x="${pad}" y="66" font-size="28" font-weight="700" fill="#141414">${c.pct}</text>`;
      g += bar(pad, 82, bw, c);
      const tx = 152;
      g += `<text x="${tx}" y="36" font-size="15" font-weight="700" fill="${c.key ? '#1d63bf' : '#141414'}">${c.head}</text>`;
      c.lines.forEach((l, j) => { g += `<text x="${tx}" y="${62 + j * 20}" font-size="12.5" fill="#52514e">${l}</text>`; });
    } else {
      g += `<text x="${pad}" y="34" font-size="12" fill="#6b6964">消化率</text>`;
      g += `<text x="${pad}" y="72" font-size="32" font-weight="700" fill="#141414">${c.pct}</text>`;
      g += bar(pad, 88, bw, c);
      g += `<text x="${pad}" y="132" font-size="15" font-weight="700" fill="${c.key ? '#1d63bf' : '#141414'}">${c.head}</text>`;
      c.lines.forEach((l, j) => { g += `<text x="${pad}" y="${158 + j * 19}" font-size="12.5" fill="#52514e">${l}</text>`; });
    }
    g += '</g>';
  });
  function bar(x, y, w, c) {
    let s = `<rect x="${x}" y="${y}" width="${w}" height="10" rx="5" fill="#ecebe6"/>`;
    s += `<rect x="${x}" y="${y}" width="${(w * c.fill).toFixed(1)}" height="10" rx="5" fill="${c.over ? '#c4553b' : c.key ? '#2a78d6' : '#7fa9de'}"/>`;
    return s;
  }
  return { w: W, h: H, svg: svgWrap(W, H, g) };
}

// 見積192h・実績317h・キャパシティ448h（本文の数字）
function deficitSvg(narrow) {
  const W = narrow ? 340 : 680;
  const labelW = narrow ? 0 : 150, x0 = labelW, maxW = W - x0 - (narrow ? 70 : 90);
  const sc = (h) => (h / 448) * maxW;
  const rows = [
    { label: '見積もり', h: 192, v: '192時間' },
    { label: '実績', h: 317, v: '317時間', over: true },
    { label: 'チームのキャパシティ', h: 448, v: '448時間', cap: true },
  ];
  const rowH = narrow ? 64 : 56, top = 8, bh = 26;
  let g = '';
  rows.forEach((r, i) => {
    const y = top + i * rowH + (narrow ? 22 : 0);
    g += narrow
      ? `<text x="0" y="${y - 8}" font-size="13" font-weight="700" fill="#141414">${r.label}</text>`
      : `<text x="${labelW - 14}" y="${y + 18}" font-size="14" font-weight="700" fill="#141414" text-anchor="end">${r.label}</text>`;
    if (r.cap) g += `<rect x="${x0 + 0.75}" y="${y + 0.75}" width="${sc(r.h) - 1.5}" height="${bh - 1.5}" rx="4" fill="#f3f2ee" stroke="#b9b7b0" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    else if (r.over) {
      g += `<rect x="${x0}" y="${y}" width="${sc(192)}" height="${bh}" rx="4" fill="#7fa9de"/>`;
      g += `<rect x="${x0 + sc(192)}" y="${y}" width="${sc(125)}" height="${bh}" fill="#c4553b"/>`;
      g += `<rect x="${x0 + sc(192) + sc(125) - 6}" y="${y}" width="6" height="${bh}" rx="3" fill="#c4553b"/>`;
      g += `<text x="${x0 + sc(192) + sc(125) / 2}" y="${y + 17.5}" font-size="${narrow ? 11 : 12.5}" font-weight="700" fill="#fff" text-anchor="middle">超過125時間</text>`;
    } else g += `<rect x="${x0}" y="${y}" width="${sc(r.h)}" height="${bh}" rx="4" fill="#7fa9de"/>`;
    g += `<text x="${x0 + sc(r.h) + 8}" y="${y + 18}" font-size="13" fill="#3c3b38">${r.v}</text>`;
  });
  const ny = top + 3 * rowH + (narrow ? 22 : 6);
  const note1 = '超過した125時間は請求できていなかった（時間単価で約80万円）';
  g += narrow
    ? `<text x="0" y="${ny}" font-size="12" fill="#8a3a28">超過した125時間は請求できていなかった</text><text x="0" y="${ny + 18}" font-size="12" fill="#8a3a28">（時間単価で約80万円）</text>`
    : `<text x="${x0}" y="${ny}" font-size="12.5" fill="#8a3a28">${note1}</text>`;
  const H = ny + (narrow ? 28 : 12);
  return { w: W, h: H, svg: svgWrap(W, H, g) };
}

function svgWrap(w, h, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="${FONT.replace(/"/g, "'")}">${inner}</svg>\n`;
}
