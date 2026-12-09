// 解説ページを共通テンプレートで組み立てる：node tools/build_guides.mjs
// - 各 guide/<slug>.html の <title>・description・h1・リード・本文（<!-- body --> 〜 <!-- /body -->）が正。
//   それ以外（ヘッダー、パンくず、目次、図、CTA、関連記事、OGP）はここで毎回作り直す（何度実行しても同じ結果）。
// - 本文の中の <!-- fig --> の位置に図を入れる（無ければ「この記事でわかること」の下）。
// - note のリンク（<!-- note-links --> 〜）は tools/note_links.py が書き換えるので、そのまま引き継ぐ。
// - guide/index.html（解説一覧）もここで作る。
// - 参考書籍（<!-- books --> 〜）は guides.data.mjs の books / BOOKS から毎回作る。
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { GUIDES, GROUPS, SITE, BOOKS } from './guides.data.mjs';
import { PRESETS } from '../js/presets.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GDIR = path.join(ROOT, 'guide');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'img', 'guide', 'manifest.json'), 'utf-8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
const MID = ['<!-- mid-cta -->', '<!-- /mid-cta -->'];
const FIGM = ['<!-- fig:start -->', '<!-- fig:end -->'];

// ---- 読み込み ----
function parse(slug) {
  const t = fs.readFileSync(path.join(GDIR, `${slug}.html`), 'utf-8');
  const pick = (re) => { const m = t.match(re); if (!m) throw new Error(`${slug}: ${re} が見つからない`); return m[1].trim(); };
  const page = {
    slug,
    title: pick(/<title>([\s\S]*?)<\/title>/),
    description: pick(/<meta name="description" content="([^"]*)"/),
    h1: pick(/<h1[^>]*>([\s\S]*?)<\/h1>/),
    lead: pick(/<p class="(?:g-)?lead">([\s\S]*?)<\/p>/),
    noteLinks: (t.match(/<!-- note-links -->[\s\S]*?<!-- \/note-links -->/) || [''])[0],
  };
  let body;
  if (t.includes('<!-- body -->')) {
    body = pick(/<!-- body -->([\s\S]*?)<!-- \/body -->/);
    body = body.replace(new RegExp(`${MID[0]}[\\s\\S]*?${MID[1]}\\s*`, 'g'), '');
    body = body.replace(new RegExp(`${FIGM[0]}[\\s\\S]*?${FIGM[1]}`, 'g'), '<!-- fig -->');
  } else {
    // 旧形式（リードの後〜末尾のCTAの前）から本文を取り出す
    body = t.split(/<p class="lead">[\s\S]*?<\/p>/)[1].split('<a class="cta"')[0];
    body = body.replace(/<aside id="affiliate"[^>]*><\/aside>/, '').replace(/<h2>関連する解説<\/h2>\s*<ul>[\s\S]*?<\/ul>/, '');
  }
  page.body = normalizeBody(body.trim());
  page.date = gitDate(path.join(GDIR, `${slug}.html`));
  return page;
}

function normalizeBody(b) {
  let n = 0;
  b = b.replace(/<h2(?: id="[^"]*")?>/g, () => `<h2 id="s${++n}">`);
  // 表は横スクロールの枠に入れる。3列以上の表は狭い画面で潰さず、横にスクロールさせる
  b = b.replace(/<div class="table-wrap">\s*(<table[\s\S]*?<\/table>)\s*<\/div>/g, '$1');
  b = b.replace(/<table(?: class="[^"]*")?>([\s\S]*?)<\/table>/g, (_, inner) => {
    const firstRow = (inner.match(/<tr>([\s\S]*?)<\/tr>/) || ['', ''])[1];
    const cols = (firstRow.match(/<t[hd][ >]/g) || []).length;
    // 短いセル（数字・期間など）は折り返さない
    inner = inner.replace(/<(t[hd])(?: class="nw")?>([\s\S]*?)<\/\1>/g, (m, tag, c) => `<${tag}${strip(c).trim().length <= 8 && strip(c).trim() ? ' class="nw"' : ''}>${c}</${tag}>`);
    return `<div class="table-wrap"><table${cols >= 3 ? ' class="t-wide"' : ''}>${inner}</table></div>`;
  });
  return b;
}

function gitDate(file) {
  try { return execFileSync('git', ['log', '-1', '--format=%cs', '--', file], { cwd: ROOT }).toString().trim() || today(); } catch (_) { return today(); }
}
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const jpDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${y}年${m}月${d}日`; };
const readMin = (html) => Math.max(1, Math.ceil(strip(html).replace(/\s+/g, '').length / 500));
const mainTitle = (h1) => strip(h1).split('：')[0];
const toolHref = (g) => (g.preset ? `/?preset=${g.preset}` : '/');

// ---- 部品 ----
const mark = '<span class="g-mark" aria-hidden="true"></span>';
function siteHeader(g, current) {
  const nav = [['/', 'ツール'], ['/invoice', '請求書'], ['/guide/', '解説一覧']]
    .map(([h, l]) => `<a href="${h}"${current === h ? ' aria-current="page"' : ''}>${l}</a>`).join('');
  return `<a class="g-skip" href="#main">本文へ移動</a>
<header class="g-site">
  <div class="g-site-in">
    <a class="g-brand" href="/">${mark}<span><span class="g-brand-pre">Web制作の</span>見積書メーカー</span></a>
    <nav class="g-nav" aria-label="サイト内">${nav}</nav>
    <a class="g-btn g-btn-head" href="${toolHref(g)}">無料で見積書を作る</a>
  </div>
</header>`;
}

function siteFooter() {
  return `<footer class="g-foot">
  <div class="g-foot-in">
    <div class="g-foot-about">
      <a class="g-brand" href="/">${mark}<span>${esc(SITE.name)}</span></a>
      <p>Web制作の見積書を、無料・登録不要でブラウザだけで作成できます。入力内容はこのブラウザの中だけに保存され、外部には送信されません。</p>
    </div>
    <nav class="g-foot-nav" aria-label="フッター">
      <a href="/">見積書メーカー</a><a href="/invoice">請求書作成</a><a href="/guide/">解説一覧</a><a href="/policy">広告とプライバシー</a>
    </nav>
  </div>
  <p class="g-foot-note">このツールの計算結果は目安です。最終的な金額は、案件の条件に合わせてご判断ください。当サイトはアフィリエイトプログラム（もしもアフィリエイト経由の楽天アフィリエイトなど）に参加しており、広告を掲載しています。</p>
</footer>`;
}

function head({ title, description, canonical, og, type, ld, extra = '' }) {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f6f6f4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#141413" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:locale" content="ja_JP">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${og}">
${extra}<link rel="stylesheet" href="/css/guide.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-1KSQ2SWK8R"></script>
<script src="/js/ga.js"></script>
</head>`;
}

function figure(slug, g, eager) {
  const m = manifest[slug];
  if (!m) return '';
  const cap = `<figcaption>${esc(g.fig.caption)}</figcaption>`;
  const load = eager ? 'fetchpriority="high"' : 'loading="lazy"';
  if (m.svg) {
    return `<figure class="g-fig g-fig-svg"><picture><source media="(max-width: 600px)" srcset="${m.narrow.src}" width="${m.narrow.w}" height="${m.narrow.h}"><img src="${m.wide.src}" width="${m.wide.w}" height="${m.wide.h}" alt="${esc(g.fig.alt)}" ${load} decoding="async"></picture>${cap}</figure>`;
  }
  const half = (n) => Math.round(n / 2);
  const src = m.narrow
    ? `<source media="(max-width: 600px)" srcset="${m.narrow.src}" width="${half(m.narrow.w)}" height="${half(m.narrow.h)}">` : '';
  return `<figure class="g-fig"><a class="g-fig-a" href="${m.src}" title="画像を拡大して見る"><picture>${src}<img src="${m.src}" width="${half(m.w)}" height="${half(m.h)}" alt="${esc(g.fig.alt)}" ${load} decoding="async"></picture></a>${cap}</figure>`;
}

function midCta(g) {
  if (g.midInvoice) {
    return `<aside class="g-cta-mid" aria-label="請求書作成の案内">
<div class="g-cta-mid-text"><p class="g-cta-mid-h">請求書作成（無料・登録不要）</p><p>見積書メーカーの明細をそのまま請求書にして、印刷からPDFで保存できます。適格請求書（インボイス）の記載事項の不足も表示します。</p></div>
<a class="g-btn" href="/invoice">請求書を作る</a>
</aside>`;
  }
  const label = g.preset ? `ひな形「${PRESETS[g.preset].label}」で試す` : '見積書メーカーを開く';
  return `<aside class="g-cta-mid" aria-label="見積書メーカーの案内">
<div class="g-cta-mid-text"><p class="g-cta-mid-h">見積書メーカー（無料・登録不要）</p><p>作業項目と工数を入れると、見落としやすい「統合テスト・修正」「並列稼働の調整」「リスク対応」を自動で積み上げ、見積書をPDFで保存できます。</p></div>
<a class="g-btn" href="${toolHref(g)}">${esc(label)}</a>
</aside>`;
}

function endCta(g) {
  return `<section class="g-cta-end" aria-labelledby="cta-h">
<p class="g-eyebrow">無料・登録不要</p>
<h2 id="cta-h">${esc(g.cta)}</h2>
<p>作業項目と工数を入れると、見落としやすい工数を積み上げた見積書ができ、印刷からPDFで保存できます。入力内容はこのブラウザの中だけに保存され、外部には送信されません。</p>
${g.endNote ? `<p>${esc(g.endNote)}</p>\n` : ''}<div class="g-cta-btns"><a class="g-btn g-btn-lg" href="${toolHref(g)}">無料で見積書を作る</a>${g.invoice ? '<a class="g-btn g-btn-sub g-btn-lg" href="/invoice">請求書を作る</a>' : ''}</div>
</section>`;
}

// 参考書籍：テキストリンクのみ（外部 script・計測画像なし）。1冊ずつ「PR（広告）」を付ける
function books(g) {
  if (!g.books?.length) return '';
  const items = g.books.map((k) => {
    const b = BOOKS[k];
    if (!b) throw new Error(`BOOKS に ${k} がない`);
    return `<li><span class="pr">PR（広告）</span><a href="${esc(b.href)}" rel="sponsored nofollow noopener" referrerpolicy="no-referrer-when-downgrade" target="_blank">${esc(b.title)}</a><span class="book-author">（著者：${esc(b.author)}）</span></li>`;
  }).join('');
  return `<!-- books --><section class="books" aria-labelledby="books-h"><h2 id="books-h">参考書籍</h2><p class="note">楽天ブックスの商品ページへのリンクです（もしもアフィリエイト経由の広告リンク）。</p><ul>${items}</ul></section><!-- /books -->\n`;
}

function card(slug, pages) {
  const g = GUIDES[slug], p = pages[slug];
  const cat = GROUPS.find((x) => x.slugs.includes(slug)).title;
  return `<li><a class="g-card" href="/guide/${slug}"><span class="g-card-cat">${esc(cat)}</span><span class="g-card-t">${esc(mainTitle(p.h1))}</span><span class="g-card-d">${esc(g.desc)}</span><span class="g-card-m">約${p.minutes}分</span></a></li>`;
}

function crumb(items) {
  return `<nav class="g-crumb" aria-label="パンくずリスト"><ol>${items.map(([h, l], i) => i === items.length - 1
    ? `<li><span aria-current="page">${esc(l)}</span></li>` : `<li><a href="${h}">${esc(l)}</a></li>`).join('')}</ol></nav>`;
}

// ---- 記事ページ ----
function renderGuide(p, pages) {
  const g = GUIDES[p.slug];
  const url = `${SITE.origin}/guide/${p.slug}`;
  const og = `${SITE.origin}/img/og/${p.slug}.png`;
  const h2s = [...p.body.matchAll(/<h2 id="(s\d+)">([\s\S]*?)<\/h2>/g)].map((m) => [m[1], strip(m[2])]);
  const toc = `<ol>${h2s.map(([id, t]) => `<li><a href="#${id}">${esc(t)}</a></li>`).join('')}</ol>`;
  // 本文：図と中間CTAを差し込む
  let body = p.body;
  const hasFigMarker = body.includes('<!-- fig -->');
  if (hasFigMarker) body = body.replace('<!-- fig -->', `${FIGM[0]}\n${figure(p.slug, g, false)}\n${FIGM[1]}`);
  const midAt = g.midAt ?? Math.floor(h2s.length / 2);
  if (h2s[midAt]) body = body.replace(`<h2 id="${h2s[midAt][0]}">`, `${MID[0]}\n${midCta(g)}\n${MID[1]}\n<h2 id="${h2s[midAt][0]}">`);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', headline: strip(p.h1), description: p.description, dateModified: p.date, image: og, inLanguage: 'ja', mainEntityOfPage: url,
        publisher: { '@type': 'Organization', name: SITE.name, url: `${SITE.origin}/` } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'トップ', item: `${SITE.origin}/` },
        { '@type': 'ListItem', position: 2, name: '解説', item: `${SITE.origin}/guide/` },
        { '@type': 'ListItem', position: 3, name: g.short, item: url }] },
    ],
  };
  const extra = `<meta property="article:modified_time" content="${p.date}">\n`;
  return `${head({ title: p.title, description: p.description, canonical: url, og, type: 'article', ld, extra })}
<body class="gd">
${siteHeader(g, '')}
<main id="main" class="g-main">
<div class="g-hero">
${crumb([['/', 'トップ'], ['/guide/', '解説'], ['', g.short]])}
<h1>${p.h1}</h1>
<p class="g-lead">${p.lead}</p>
<p class="g-meta"><span>更新日 <time datetime="${p.date}">${jpDate(p.date)}</time></span><span>約${p.minutes}分で読めます</span></p>
</div>
<div class="g-layout">
<article class="g-article">
<section class="g-summary" aria-labelledby="sum-h">
<h2 id="sum-h">この記事でわかること</h2>
<ul>${g.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
</section>
${hasFigMarker ? '' : figure(p.slug, g, true) + '\n'}<nav class="g-toc g-toc-inline" aria-label="目次"><p class="g-toc-h">目次</p>${toc}</nav>
<div class="g-body">
<!-- body -->
${body}
<!-- /body -->
</div>
${endCta(g)}
${g.invoice ? '<aside id="affiliate" class="affiliate g-pr" hidden></aside>\n' : ''}${books(g)}${p.noteLinks}
</article>
<aside class="g-side" aria-label="目次とツールの案内">
<div class="g-side-in">
<nav class="g-toc" aria-label="目次"><p class="g-toc-h">目次</p>${toc}</nav>
<div class="g-side-cta"><p class="g-side-cta-h">${esc(SITE.name)}</p><p>無料・登録不要。入力内容は外部に送信されません。</p><a class="g-btn" href="${toolHref(g)}">無料で見積書を作る</a>${g.invoice ? '<a class="g-side-link" href="/invoice">請求書を作る</a>' : ''}</div>
</div>
</aside>
</div>
<section class="g-related" aria-labelledby="rel-h">
<h2 id="rel-h">関連する解説</h2>
<ul class="g-cards">${g.related.map((s) => card(s, pages)).join('')}</ul>
<p class="g-related-all"><a href="/guide/">解説一覧を見る</a></p>
</section>
</main>
${siteFooter()}
${g.invoice ? '<script type="module" src="/js/guide.js"></script>\n' : ''}</body>
</html>
`;
}

// ---- 解説一覧 ----
function renderIndex(pages) {
  const url = `${SITE.origin}/guide/`;
  const og = `${SITE.origin}/img/og/guide-index.png`;
  const title = '解説一覧｜Web制作の見積もりと、見積書・請求書の書き方';
  const description = 'Web制作の見積もりで赤字を出さないための考え方（バッファ、見積もり項目、保守、進捗管理）と、見積書・請求書の書き方（備考の例文、有効期限・支払条件、インボイス登録番号）の解説一覧。';
  const ld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '解説一覧', url, inLanguage: 'ja',
    hasPart: Object.keys(GUIDES).map((s) => ({ '@type': 'Article', headline: strip(pages[s].h1), url: `${SITE.origin}/guide/${s}` })) };
  const g = {};
  return `${head({ title, description, canonical: url, og, type: 'website', ld })}
<body class="gd">
${siteHeader(g, '/guide/')}
<main id="main" class="g-main">
<div class="g-hero">
${crumb([['/', 'トップ'], ['', '解説']])}
<h1>解説一覧</h1>
<p class="g-lead">Web制作の見積もりで赤字を出さないための考え方と、見積書・請求書の書き方をまとめています。</p>
</div>
${GROUPS.map((gr, i) => `<section class="g-group" aria-labelledby="grp${i}">
<h2 id="grp${i}">${esc(gr.title)}</h2>
<ul class="g-cards">${gr.slugs.map((s) => card(s, pages)).join('')}</ul>
</section>`).join('\n')}
<div class="g-index-cta">
${endCta({ cta: '見積書メーカーで試す', invoice: true })}
</div>
</main>
${siteFooter()}
</body>
</html>
`;
}

// ---- 実行 ----
const pages = {};
for (const slug of Object.keys(GUIDES)) {
  const p = parse(slug);
  p.minutes = readMin(p.h1 + p.lead + p.body);
  pages[slug] = p;
}
for (const p of Object.values(pages)) fs.writeFileSync(path.join(GDIR, `${p.slug}.html`), renderGuide(p, pages));
fs.writeFileSync(path.join(GDIR, 'index.html'), renderIndex(pages));
console.log(`guides: ${Object.keys(pages).length}ページと一覧を生成`);
