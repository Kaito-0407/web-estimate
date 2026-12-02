import { calculate, yen } from './calc.js';
import { KEY, INVOICE_KEY, today, loadEstimate, readJSON, writeJSON } from './store.js';
import { invoiceWarnings } from './invoice-core.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 明細・宛名・発行者・登録番号は見積書メーカーと共通。請求書だけの項目は別に保存する。
let est = loadEstimate();
let inv = { subject: est.subject || '', invDate: today(), txDate: today(), dueDate: '', bank: '', ...(readJSON(INVOICE_KEY) || {}) };
const saveEst = () => writeJSON(KEY, est);
const saveInv = () => writeJSON(INVOICE_KEY, inv);

const shared = ['client', 'issuer', 'invoiceNo'];
const own = ['subject', 'invDate', 'txDate', 'dueDate', 'bank'];

function bind() {
  for (const f of shared) {
    const el = $(`#f-${f}`); el.value = est[f] ?? '';
    el.addEventListener('input', () => { est = { ...loadEstimate(), [f]: el.value }; saveEst(); render(); });
  }
  for (const f of own) {
    const el = $(`#f-${f}`); el.value = inv[f] ?? '';
    el.addEventListener('input', () => { inv[f] = el.value; saveInv(); render(); });
  }
  $('#print').addEventListener('click', () => window.print());
}

const jp = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return iso && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : '';
};

function render() {
  const r = calculate(est);
  const w = invoiceWarnings(est, inv);
  $('#total').textContent = yen(r.total);
  $('#warn').innerHTML = w.length
    ? `<ul>${w.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
    : '<p class="ok">適格請求書の記載事項がそろっています。</p>';
  $('#lines-src').textContent = `明細 ${r.lines.length}行（見積書メーカーの入力から）`;
  $('#sheet').innerHTML = `
    <header class="sheet-head">
      <h2>請求書</h2>
      <div class="meta"><div>請求日：${esc(jp(inv.invDate))}</div></div>
    </header>
    <div class="parties">
      <div class="client"><p class="to">${esc(est.client || '（宛名）')} 御中</p><p>件名：${esc(inv.subject)}</p><p>下記のとおりご請求申し上げます。</p></div>
      <div class="issuer"><p>${esc(est.issuer || '（発行者）')}</p>${est.invoiceNo ? `<p>登録番号：${esc(est.invoiceNo)}</p>` : ''}</div>
    </div>
    <p class="grand">ご請求金額（税込）<b>${yen(r.total)}</b></p>
    <dl class="inv-dates">
      <div><dt>取引年月日</dt><dd>${esc(jp(inv.txDate) || '（未入力）')}</dd></div>
      <div><dt>お支払期限</dt><dd>${esc(jp(inv.dueDate) || '（未入力）')}</dd></div>
    </dl>
    <table class="lines">
      <thead><tr><th>項目</th><th class="num">数量</th><th class="num">金額（税抜）</th></tr></thead>
      <tbody>${r.lines.map((l) => `<tr><td>${esc(l.label || '（未入力）')}</td><td class="num">${l.kind === 'item' ? `${esc(l.qty)}${esc(l.unit)}` : '1式'}</td><td class="num">${yen(l.amount)}</td></tr>`).join('')}</tbody>
      <tfoot>
        <tr><td colspan="2">${r.taxRate}%対象（税抜）</td><td class="num">${yen(r.subtotal)}</td></tr>
        <tr><td colspan="2">消費税（${r.taxRate}%）</td><td class="num">${yen(r.tax)}</td></tr>
        <tr class="total"><td colspan="2">合計（税込）</td><td class="num">${yen(r.total)}</td></tr>
      </tfoot>
    </table>
    ${inv.bank ? `<div class="bank"><p class="bank-h">お振込先</p><p>${esc(inv.bank).replace(/\n/g, '<br>')}</p></div>` : ''}`;
}

bind();
render();
