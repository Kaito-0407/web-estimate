window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-1KSQ2SWK8R');

// Google Tag Manager（GTM-K5MG65XN）。GA4は上の gtag で直接送るので、GTM側にGA4タグを入れないこと（二重計測になる）
window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
(function () {
  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtm.js?id=GTM-K5MG65XN";
  document.head.appendChild(s);
})();
