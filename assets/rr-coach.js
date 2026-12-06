/* Rapid Response - coach marks for the website, the same guide the app has
 * (lib/widgets/app_tour.dart): the real page, one part lit up at a time, with a
 * card saying what it is for. Back, Next (Done on the last), Skip guide. While it is
 * up nothing under it can be pressed; Esc closes it. A part that is not on the page
 * (hidden, or not built yet) is skipped, so the guide is always about what is there.
 *
 *   RRCoach.run(steps, opts) -> false when nothing could be shown (or one is up)
 *     steps: [{ el: Element | selector, title, body }]
 *     opts:  { kicker, next, back, last, skip, onEnd(end) }   end: 'done' | 'skipped' | 'closed' | 'nothing'
 *   RRCoach.running()
 *
 * Built for vet.html (6 Dec 2026, "a proper, simple guide for vets ... with
 * coachmarks, both on app and website"). Plain script, no dependencies. */
(function () {
  'use strict';
  var up = null;

  function css() {
    if (document.getElementById('rrc-style')) return;
    var st = document.createElement('style');
    st.id = 'rrc-style';
    st.textContent =
      '.rrc{position:fixed;inset:0;z-index:10000;touch-action:none}' +
      '.rrc-hole{position:fixed;border-radius:2px;box-shadow:0 0 0 9999px rgba(13,13,15,.72);outline:2px solid #fff;outline-offset:3px;transition:top .2s,left .2s,width .2s,height .2s;pointer-events:none}' +
      '.rrc-card{position:fixed;box-sizing:border-box;width:min(360px,calc(100vw - 24px));background:#0D0D0F;color:#fff;padding:18px 18px 14px;' +
      'font:15px/1.5 Manrope,Arial,Helvetica,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.35)}' +
      '.rrc-k{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#b9bec7;margin:0 0 8px}' +
      '.rrc-t{font:800 19px/1.25 Archivo,Arial,Helvetica,sans-serif;margin:0 0 6px;letter-spacing:-.01em}' +
      '.rrc-b{margin:0;color:#e4e6ea;font-size:14.5px;overflow-wrap:anywhere}' +
      '.rrc-row{display:flex;align-items:center;gap:10px;margin-top:16px;flex-wrap:wrap}' +
      '.rrc-row .sp{flex:1}' +
      '.rrc button{font:700 13px/1 Archivo,Arial,Helvetica,sans-serif;letter-spacing:.06em;text-transform:uppercase;cursor:pointer;border:0;min-height:40px;padding:0 16px}' +
      '.rrc .rrc-next{background:#fff;color:#0D0D0F}' +
      '.rrc .rrc-back{background:transparent;color:#fff;box-shadow:inset 0 0 0 1px #ffffff66}' +
      '.rrc .rrc-skip{background:transparent;color:#b9bec7;text-transform:none;letter-spacing:0;font-weight:600;padding:0 4px;text-decoration:underline;text-underline-offset:3px}' +
      '.rrc button:focus-visible{outline:2px solid #fff;outline-offset:3px}' +
      // The page's own heading and text styles never reach the card (a site theme colours h2s).
      'html body .rrc .rrc-card .rrc-t{color:#fff!important;font:800 19px/1.25 Archivo,Arial,Helvetica,sans-serif!important;letter-spacing:-.01em!important;text-transform:none!important;margin:0 0 6px!important}' +
      'html body .rrc .rrc-card .rrc-b{color:#e4e6ea!important}html body .rrc .rrc-card .rrc-k{color:#b9bec7!important}' +
      '@media (prefers-reduced-motion:reduce){.rrc-hole{transition:none}}';
    document.head.appendChild(st);
  }

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      var cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || n.hidden) return false;
    }
    return true;
  }
  function resolve(x) { return typeof x === 'string' ? document.querySelector(x) : x; }

  function run(steps, opts) {
    opts = opts || {};
    if (up) return false;
    var list = (steps || []).filter(function (s) { return visible(resolve(s.el)); });
    if (!list.length) { if (opts.onEnd) opts.onEnd('nothing'); return false; }
    css();
    var root = document.createElement('div');
    root.className = 'rrc';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.innerHTML = '<div class="rrc-hole"></div><div class="rrc-card" aria-live="polite"><p class="rrc-k"></p><h2 class="rrc-t"></h2><p class="rrc-b"></p>' +
      '<div class="rrc-row"><button type="button" class="rrc-skip"></button><span class="sp"></span><button type="button" class="rrc-back"></button><button type="button" class="rrc-next"></button></div></div>';
    document.body.appendChild(root);
    var hole = root.querySelector('.rrc-hole'), card = root.querySelector('.rrc-card');
    var kEl = root.querySelector('.rrc-k'), tEl = root.querySelector('.rrc-t'), bEl = root.querySelector('.rrc-b');
    var next = root.querySelector('.rrc-next'), back = root.querySelector('.rrc-back'), skip = root.querySelector('.rrc-skip');
    skip.textContent = opts.skip || 'Skip guide';
    root.setAttribute('aria-labelledby', 'rrc-title'); tEl.id = 'rrc-title';
    var i = 0, ended = false, timer = null;
    up = root;

    function place() {
      var el = resolve(list[i].el);
      if (!visible(el)) return;
      var r = el.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, pad = 6;
      hole.style.top = (r.top - pad) + 'px'; hole.style.left = (r.left - pad) + 'px';
      hole.style.width = (r.width + pad * 2) + 'px'; hole.style.height = (r.height + pad * 2) + 'px';
      var cw = card.offsetWidth, ch = card.offsetHeight, gap = 16;
      var top = r.bottom + pad + gap;
      if (top + ch > vh - 12) top = r.top - pad - gap - ch;          // no room below: above
      if (top < 12) top = Math.max(12, Math.min(vh - ch - 12, r.top + 12));  // tall part: over it
      var left = Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), vw - cw - 12);
      card.style.top = top + 'px'; card.style.left = left + 'px';
    }
    function show() {
      var s = list[i], el = resolve(s.el);
      kEl.textContent = opts.kicker ? opts.kicker : '';
      kEl.hidden = !opts.kicker;
      tEl.textContent = s.title; bEl.textContent = s.body;
      back.textContent = opts.back || 'Back'; back.hidden = i === 0;
      next.textContent = i === list.length - 1 ? (opts.last || 'Done') : (opts.next || 'Next');
      var r = el.getBoundingClientRect();
      var inView = r.top >= 70 && r.bottom <= window.innerHeight - 40;
      if (!inView) {
        el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        clearTimeout(timer); timer = setTimeout(place, 420);
      }
      place();
      next.focus({ preventScroll: true });
    }
    function end(how) {
      if (ended) return; ended = true;
      clearTimeout(timer);
      window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true);
      document.removeEventListener('keydown', onKey, true);
      root.remove(); up = null;
      if (opts.onEnd) opts.onEnd(how);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); end('closed'); return; }
      if (e.key === 'Tab') {   // focus stays on the card
        var f = [skip, back, next].filter(function (b) { return !b.hidden; });
        var at = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    }
    next.addEventListener('click', function () { if (i < list.length - 1) { i++; show(); } else end('done'); });
    back.addEventListener('click', function () { if (i > 0) { i--; show(); } });
    skip.addEventListener('click', function () { end('skipped'); });
    // Every touch goes to the guide: nothing under it can be pressed.
    root.addEventListener('click', function (e) { if (!card.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } });
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    document.addEventListener('keydown', onKey, true);
    show();
    return true;
  }

  window.RRCoach = { run: run, running: function () { return !!up; } };
})();
