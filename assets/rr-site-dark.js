/* Content pages in the homepage's look (assets/rr-site-dark.css): the menu button opens the
   homepage's full menu (Esc, a link or the button again closes it; focus stays inside), and on
   a phone "Get the app" goes straight to that phone's store, as on the homepage. */
(function () {
  'use strict';
  var burger = document.querySelector('body.rr-darksite .burger'), menu = document.getElementById('navigation');
  if (burger && menu) {
    var toggle = function (open) {
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      menu.classList.toggle('open', open);
      menu.inert = !open;
      document.body.classList.toggle('locked', open);
      if (open) { var a = menu.querySelector('a'); if (a) a.focus(); } else burger.focus();
    };
    burger.addEventListener('click', function () { toggle(burger.getAttribute('aria-expanded') !== 'true'); });
    menu.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { toggle(false); }); });
    document.addEventListener('keydown', function (e) {
      if (burger.getAttribute('aria-expanded') !== 'true') return;
      if (e.key === 'Escape') toggle(false);
      if (e.key === 'Tab') {
        var list = [burger].concat(Array.prototype.slice.call(menu.querySelectorAll('a')));
        var first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var href = /Android/i.test(ua) ? 'https://play.google.com/store/apps/details?id=com.rrt.sos' : ios ? 'https://apps.apple.com/in/app/rapid-response/id6758672498' : null;
  if (href) document.querySelectorAll('body.rr-darksite a.get-app').forEach(function (a) { a.setAttribute('href', href); });
})();
