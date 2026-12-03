// 会計ソフトの紹介（アフィリエイト）。もしもアフィリエイトの承認後に links を埋める。
// 空のあいだは何も表示しない。表示するときは必ず「PR」を明記する（景品表示法のステマ規制）。
// 例：{ name: 'freee会計', text: '見積書から請求・帳簿までまとめて管理するなら', href: 'https://af.moshimo.com/af/c/click?...', pixel: 'https://i.moshimo.com/af/i/impression?...' }
export const AFFILIATE = {
  heading: '見積書を作ったら、次は請求と帳簿づけ',
  links: [
    { name: 'Misoca（弥生）', text: '見積書から請求書・納品書をワンクリックで作成できるクラウド請求書サービス', href: 'https://af.moshimo.com/af/c/click?a_id=5943585&p_id=914&pc_id=1138&pl_id=18404', pixel: 'https://i.moshimo.com/af/i/impression?a_id=5943585&p_id=914&pc_id=1138&pl_id=18404' },
    { name: 'やよいの青色申告 オンライン', text: 'フリーランス・個人事業主の帳簿づけと確定申告', href: 'https://af.moshimo.com/af/c/click?a_id=5943585&p_id=914&pc_id=1138&pl_id=12106', pixel: 'https://i.moshimo.com/af/i/impression?a_id=5943585&p_id=914&pc_id=1138&pl_id=12106' },
    { name: '弥生会計 Next', text: '法人の会計・帳簿づけをクラウドで', href: 'https://af.moshimo.com/af/c/click?a_id=5943585&p_id=914&pc_id=1138&pl_id=14185', pixel: 'https://i.moshimo.com/af/i/impression?a_id=5943585&p_id=914&pc_id=1138&pl_id=14185' },
  ],
};

// cards: true で、解説ページ用のカード型（1件ずつ全体がリンク）で出す
export function renderAffiliate(el, { cards = false } = {}) {
  if (!el || !AFFILIATE.links.length) { if (el) el.hidden = true; return; }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  el.hidden = false;
  const pixel = (l) => (l.pixel ? `<img src="${esc(l.pixel)}" width="1" height="1" alt="" loading="lazy">` : '');
  if (cards) {
    el.innerHTML = `<p class="pr-label">PR（広告）</p><h3 class="pr-h">${esc(AFFILIATE.heading)}</h3><ul class="pr-list">${AFFILIATE.links.map((l) =>
      `<li><a class="pr-item" href="${esc(l.href)}" rel="sponsored nofollow noopener" referrerpolicy="no-referrer-when-downgrade" target="_blank"><span class="pr-name">${esc(l.name)}</span><span class="pr-text">${esc(l.text)}</span></a>${pixel(l)}</li>`).join('')}</ul>`;
    return;
  }
  el.innerHTML = `<p class="pr-label">PR（広告）</p><h3>${esc(AFFILIATE.heading)}</h3><ul>${AFFILIATE.links.map((l) =>
    `<li><a href="${esc(l.href)}" rel="sponsored nofollow noopener" referrerpolicy="no-referrer-when-downgrade" target="_blank">${esc(l.name)}</a>：${esc(l.text)}${pixel(l)}</li>`).join('')}</ul>`;
}
