// Google アナリティクス（GA4）。HTML側の gtag.js（googletagmanager.com/gtag/js）と組み合わせて使う。
// CSP（script-src にインラインを許可しない）に合わせ、GTM のカスタムHTMLタグは使わず、同じ処理をこのファイルで行う。
var GA_ID = 'G-1KSQ2SWK8R';

// 内部アクセスの除外：?kwl_internal=1 で Cookie を付け、?kwl_internal=0 で外す（2年）
(function () {
  var attrs = '; path=/; secure; samesite=lax';
  var m = location.search.match(/[?&]kwl_internal=(1|0)/);
  if (m) document.cookie = m[1] === '1' ? 'kwl_internal=1; max-age=63072000' + attrs : 'kwl_internal=; max-age=0' + attrs;
})();
// 内部アクセス・自動操作（ヘッドレスブラウザ等）・?kwl_internal= 付きの表示は計測しない
if (/(?:^|; )kwl_internal=1/.test(document.cookie) || /[?&]kwl_internal=/.test(location.search) || navigator.webdriver === true) {
  window['ga-disable-' + GA_ID] = true;
}

window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', GA_ID);
