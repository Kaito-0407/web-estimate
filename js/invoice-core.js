// 請求書の記載事項チェック（画面から独立。テストもこれを直接呼ぶ）
// 根拠：国税庁 No.6625 適格請求書等の記載事項
//   ① 発行事業者の氏名又は名称と登録番号 ② 取引年月日 ③ 取引内容
//   ④ 税率ごとに区分した対価の額（税抜又は税込）と適用税率 ⑤ 税率ごとに区分した消費税額等
//   ⑥ 書類の交付を受ける事業者の氏名又は名称
// ④⑤は計算から自動で載せるので、ここでは利用者の入力が要る項目だけを見る。
export function invoiceMissing(est, inv) {
  const m = [];
  if (!String(est.issuer || '').trim()) m.push('発行者の氏名・名称');
  if (!String(est.invoiceNo || '').trim()) m.push('登録番号');
  if (!inv.txDate) m.push('取引年月日');
  if (!(est.items || []).some((it) => String(it.name || '').trim())) m.push('取引内容（明細）');
  if (!String(est.client || '').trim()) m.push('宛名（交付を受ける事業者の名称）');
  return m;
}

export function invoiceWarnings(est, inv) {
  const w = [];
  if (!String(est.invoiceNo || '').trim()) w.push('登録番号が未入力のため、この請求書は適格請求書（インボイス）の要件を満たしません。');
  const others = invoiceMissing(est, inv).filter((x) => x !== '登録番号');
  if (others.length) w.push(`適格請求書の記載事項のうち、次が未入力です：${others.join('、')}`);
  return w;
}
