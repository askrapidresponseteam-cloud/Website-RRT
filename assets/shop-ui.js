/**
 * RRT Shop - shared page chrome. The tile, the bag count and the toast, so
 * the hub, search results, saved shelf and "you may also like" strip can
 * never draw a product differently. Everything here reads through RRTShop
 * (assets/rrt-shop.js), which must be loaded first.
 */
(function (global) {
  'use strict';

  var S = global.RRTShop;
  var esc = S.esc;

  /* ------------------------------------------------------- the black box */
  /* Keeps, on this device only, the last 60 moments the shop went wrong: the page busy for
   * 200 ms or more (and which script did it), an error, a store request over 5 s, a first
   * picture over 4 s while the tab was in view. Nothing personal, nothing sent anywhere:
   * it is there so the next "it froze" can be read back exactly (localStorage rrt_diag;
   * RRTUI.diag() prints it). Added 6 Dec 2026 after freezes that did not happen here. */
  var DIAG_KEY = 'rrt_diag', DIAG_MAX = 60;
  function diag(kind, data) {
    try {
      var list = JSON.parse(global.localStorage.getItem(DIAG_KEY) || '[]');
      if (!Array.isArray(list)) list = [];
      data.k = kind; data.at = new Date().toISOString(); data.p = global.location.pathname;
      list.push(data);
      while (list.length > DIAG_MAX || JSON.stringify(list).length > 24000) list.shift();
      global.localStorage.setItem(DIAG_KEY, JSON.stringify(list));
    } catch (e) { /* storage full or blocked: never in the way */ }
  }
  (function blackBox() {
    var PO = global.PerformanceObserver;
    var types = PO && PO.supportedEntryTypes ? PO.supportedEntryTypes : [];
    var short = function (u) { return String(u || '').replace(global.location.origin, '').split('?')[0].slice(0, 80); };
    try {
      if (types.indexOf('long-animation-frame') !== -1) {
        new PO(function (l) {
          l.getEntries().forEach(function (e) {
            if (e.duration < 200) return;
            diag('busy', { ms: Math.round(e.duration), block: Math.round(e.blockingDuration || 0), vis: global.document.visibilityState,
              s: (e.scripts || []).slice(0, 3).map(function (x) { return short(x.sourceURL) + ' ' + (x.sourceFunctionName || x.invoker || '') + ' ' + Math.round(x.duration) + 'ms'; }) });
          });
        }).observe({ type: 'long-animation-frame', buffered: true });
      } else if (types.indexOf('longtask') !== -1) {
        new PO(function (l) { l.getEntries().forEach(function (e) { if (e.duration >= 200) diag('busy', { ms: Math.round(e.duration) }); }); }).observe({ type: 'longtask', buffered: true });
      }
      if (types.indexOf('resource') !== -1) {
        new PO(function (l) {
          l.getEntries().forEach(function (e) {
            // The live settings' channel (Firestore "Listen") is held open by design and
            // answers every minute or so: not slow, and it was filling the box.
            if (e.duration >= 5000 && /fetch|xmlhttprequest|other/.test(e.initiatorType) && !/firestore\.googleapis\.com/.test(e.name)) diag('slow-request', { ms: Math.round(e.duration), u: short(e.name) });
          });
        }).observe({ type: 'resource', buffered: true });
      }
      if (types.indexOf('paint') !== -1) {
        new PO(function (l) {
          l.getEntries().forEach(function (e) {
            var hiddenAtStart = performance.getEntriesByType && (performance.getEntriesByType('visibility-state')[0] || {}).name === 'hidden';
            if (e.name === 'first-contentful-paint' && e.startTime > 4000 && !hiddenAtStart) diag('slow-first-paint', { ms: Math.round(e.startTime) });
          });
        }).observe({ type: 'paint', buffered: true });
      }
    } catch (e) { /* an old browser: no black box */ }
    global.addEventListener('error', function (e) {
      diag('error', { m: String(e.message || '').slice(0, 160), f: short(e.filename) + ':' + (e.lineno || 0) });
    });
    global.addEventListener('unhandledrejection', function (e) {
      var r = e.reason; diag('rejection', { m: String((r && r.message) || r || '').slice(0, 160) });
    });
  })();

  /* A page that never closed: the page writes where it is and what it is doing every two
   * seconds (this tab only), and marks it closed when it is left. If the next shop page in
   * the tab finds it not closed, the page before was killed or hung ("Page Unresponsive",
   * then Exit or a reload) or the browser crashed: that is written in the black box with
   * what the page was doing, how many tiles it had and how many things were in the bag.
   * Added 8 Dec 2026 after a freeze on a search page that did not happen here. */
  var doing = 'opening';
  var ALIVE_KEY = 'rrt_alive';

  /* ---- the freeze beacon (owner, 15 Dec 2026: "page stops responding all
   * together. find a new way to solve this") --------------------------------
   * The black box above is read back AFTER someone returns; the beacon
   * reports a freeze WHILE it happens. A tiny Web Worker runs on its own
   * thread, so it keeps running when this page's main thread locks up: the
   * page pings it every two seconds with what it is doing, and when the
   * pings stop for nine seconds with the tab in view, the worker itself
   * tells the backend (POST /store/stall, shop_stalls.js) what the page was
   * doing, how many tiles it had and how many things were in the bag. The
   * page also reports when it recovers from such a stall (with how long it
   * sat) and when it finds that the page before it was killed ("Page
   * Unresponsive", a crash). Nothing personal is sent: the visit counter's
   * random browser id, never a name or the cart. */
  var STALL_API = 'https://asia-south1-rrt-new-backend.cloudfunctions.net/api/store/stall';
  function vidNow() { try { return global.localStorage.getItem('rrt_vid'); } catch (e) { return null; } }
  function stallBeacon(kind, extra) {
    try {
      var body = { kind: kind, page: global.location.pathname + global.location.search.slice(0, 60),
        doing: doing, bag: S.cart().count, tiles: global.document.querySelectorAll('[data-act]').length,
        heap_mb: global.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0,
        vid: vidNow(), trail: (trail || []).slice(-10) };
      for (var k in extra || {}) if (Object.prototype.hasOwnProperty.call(extra, k)) body[k] = extra[k];
      global.fetch(STALL_API, { method: 'POST', body: JSON.stringify(body), keepalive: true }).catch(function () { /* offline: the black box still has it */ });
    } catch (e) { /* never in the way */ }
  }
  var wd = null;
  (function startWatchdog() {
    if (!global.Worker || !global.Blob || !global.URL || !global.URL.createObjectURL) return;
    try {
      /* Inside the worker: no report while the tab is hidden (a background
       * tab's pings are throttled by design), and none right after the
       * computer slept (both threads were paused; nothing was stuck). */
      var src =
        'var last=Date.now(),state=null,hidden=false,sent=false,own=Date.now();' +
        'onmessage=function(e){var m=e.data||{};' +
        ' if(m.hidden!==undefined)hidden=m.hidden;' +
        ' if(m.state){state=m.state;sent=false;}' +
        ' last=Date.now();};' +
        'setInterval(function(){' +
        ' var n=Date.now(),slept=n-own>5000;own=n;' +
        ' if(slept){last=n;return;}' +
        ' if(!state||hidden||sent)return;' +
        ' if(n-last>9000){sent=true;state.kind="stuck";state.stalled_ms=n-last;' +
        '  fetch(' + JSON.stringify(STALL_API) + ',{method:"POST",body:JSON.stringify(state)}).catch(function(){});}' +
        '},1000);';
      wd = new global.Worker(global.URL.createObjectURL(new global.Blob([src], { type: 'text/javascript' })));
      global.document.addEventListener('visibilitychange', function () {
        try { wd.postMessage({ hidden: global.document.visibilityState !== 'visible' }); } catch (e) { wd = null; }
      });
      global.addEventListener('pagehide', function () {
        try { wd.postMessage({ hidden: true }); } catch (e) { wd = null; }
      });
    } catch (e) { wd = null; /* no workers: the black box still records */ }
  })();
  function wdPing(s) {
    if (!wd) return;
    try {
      wd.postMessage({ hidden: global.document.visibilityState !== 'visible',
        state: { page: s.p, doing: s.d, bag: s.b, tiles: s.n, heap_mb: s.m || 0, vid: vidNow(), trail: (trail || []).slice(-10) } });
    } catch (e) { wd = null; }
  }

  /** Whether this page should open gently: the shop page before this one,
   *  in this tab, was killed within the last ten minutes. A page in safe
   *  mode reads nothing ahead, draws in smaller slices and re-checks the
   *  bag a moment later instead of at once - so a freeze is not walked
   *  straight back into. */
  function safeMode() {
    try { return Date.now() < Number(global.sessionStorage.getItem('rrt_safe_until') || 0); } catch (e) { return false; }
  }

  (function lastSeen() {
    try {
      var prev = JSON.parse(global.sessionStorage.getItem(ALIVE_KEY) || 'null');
      if (prev && !prev.closed && Date.now() - prev.t < 30 * 60 * 1000) {
        var before = [];
        try { before = JSON.parse(global.sessionStorage.getItem('rrt_trail') || '[]'); } catch (e2) { /* none */ }
        before = (Array.isArray(before) ? before : []).slice(-10);
        diag('page-lost', { was: prev.p, ago_s: Math.round((Date.now() - prev.t) / 1000), doing: prev.d, tiles: prev.n, bag: prev.b, heap_mb: prev.m,
          trail: before });
        // Reported to the backend too, and the next ten minutes open gently.
        stallBeacon('killed', { page: prev.p, doing: prev.d, bag: prev.b, tiles: prev.n, heap_mb: prev.m, trail: before });
        global.sessionStorage.setItem('rrt_safe_until', String(Date.now() + 10 * 60 * 1000));
        diag('safe-mode', { until_s: 600 });
      }
    } catch (e) { /* storage blocked */ }
  })();
  function beat() {
    var state = null;
    try {
      var mem = global.performance && global.performance.memory ? Math.round(global.performance.memory.usedJSHeapSize / 1e6) : null;
      state = { p: global.location.pathname + global.location.search.slice(0, 60), t: Date.now(), d: doing,
        n: global.document.querySelectorAll('[data-act]').length, b: S.cart().count, m: mem };
      global.sessionStorage.setItem(ALIVE_KEY, JSON.stringify(state));
    } catch (e) { /* storage blocked */ }
    if (state) wdPing(state);
  }
  /* The trail: the last few things the shopper did and the page did, each with the time
   * (this tab only; no words typed, only where). A freeze then reads back as the exact
   * steps that led to it, in the "page-lost" and "stall" notes. */
  var TRAIL_KEY = 'rrt_trail', trail = [];
  try { trail = JSON.parse(global.sessionStorage.getItem(TRAIL_KEY) || '[]'); if (!Array.isArray(trail)) trail = []; } catch (e) { trail = []; }
  function mark(what) {
    var d = new Date();
    trail.push(('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2) + ' ' + String(what).slice(0, 70));
    if (trail.length > 14) trail = trail.slice(-14);
    try { global.sessionStorage.setItem(TRAIL_KEY, JSON.stringify(trail)); } catch (e) { /* storage blocked */ }
  }
  mark('open ' + global.location.pathname + global.location.search.slice(0, 40));
  function where(el) {
    var t = el && el.closest ? el.closest('[data-look],[data-add],[data-step],[data-heart],[data-act],a,button,select,input,textarea,summary,label,dialog') : null;
    if (!t) return el && el.tagName ? el.tagName.toLowerCase() : '?';
    var name = t.getAttribute('data-look') ? 'look' : t.getAttribute('data-add') ? '+' : t.getAttribute('data-step') ? 'step ' + t.getAttribute('data-step') :
      t.getAttribute('data-heart') ? 'heart' : (t.id || (typeof t.className === 'string' ? t.className.split(/\s+/)[0] : '') || '');
    var words = (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') ? '' : String(t.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return t.tagName.toLowerCase() + (name ? '.' + name : '') + (words ? ' "' + words + '"' : '');
  }
  global.addEventListener('click', function (e) { mark('click ' + where(e.target)); }, true);
  global.addEventListener('keydown', function (e) { if (/^(Enter|Escape|Tab)$/.test(e.key)) mark('key ' + e.key + ' on ' + where(e.target)); }, true);
  global.addEventListener('change', function (e) { mark('change ' + where(e.target)); }, true);
  global.addEventListener('submit', function (e) { mark('submit ' + where(e.target)); }, true);
  var typedAt = 0;
  global.addEventListener('input', function (e) { if (Date.now() - typedAt > 1500) { typedAt = Date.now(); mark('typing in ' + where(e.target)); } }, true);
  var scrolledAt = 0;
  global.addEventListener('scroll', function () { if (Date.now() - scrolledAt > 2000) { scrolledAt = Date.now(); mark('scroll to ' + Math.round(global.scrollY)); } }, { passive: true, capture: true });
  global.document.addEventListener('visibilitychange', function () { mark('tab ' + global.document.visibilityState); });

  function setDoing(what) { doing = String(what || '').slice(0, 60); mark('page: ' + doing); beat(); }
  beat();
  setInterval(beat, 2000);
  /* A stall that ends: the page could not run anything for over 2.5 s while in view (a
   * freeze the shopper sat through). Noted with what it was doing and the trail. */
  var tickAt = Date.now();
  setInterval(function () {
    var now = Date.now(), late = now - tickAt - 1000;
    tickAt = now;
    if (late > 2500 && global.document.visibilityState === 'visible') {
      diag('stall', { ms: late, doing: doing, trail: trail.slice(-8) });
      // A stall the watchdog will have reported as stuck: close the loop
      // with how long it really lasted, and ping it so it stands down.
      if (late > 9000) { stallBeacon('recovered', { stalled_ms: late }); beat(); }
    }
  }, 1000);
  global.document.addEventListener('visibilitychange', function () { tickAt = Date.now(); });
  global.addEventListener('pagehide', function () {
    try {
      var v = JSON.parse(global.sessionStorage.getItem(ALIVE_KEY) || '{}');
      v.closed = true;
      global.sessionStorage.setItem(ALIVE_KEY, JSON.stringify(v));
    } catch (e) { /* storage blocked */ }
  });
  global.addEventListener('pageshow', function (e) { if (e.persisted) beat(); });

  /* Rendered tiles keep their product objects here so the heart and ADD
   * buttons act on real models, not on data scraped back out of the DOM. */
  var registry = {};

  var PAW = '<svg viewBox="30 42 420 420" aria-hidden="true"><g fill="#434343"><circle cx="85" cy="193" r="45"/><circle cx="177" cy="107" r="45"/><circle cx="302" cy="107" r="45"/><circle cx="395" cy="193" r="45"/><path d="M378.5 348.1C381 351.2 384.7 354.5 386.7 357.8C388.7 361.1 389.5 364.5 390.7 368C391.9 371.5 393.3 375.2 394 378.9C394.6 382.5 394.6 386.1 394.5 389.7C394.5 393.3 394.5 397 393.9 400.5C393.2 404 391.9 407.4 390.6 410.7C389.2 414 387.6 417.2 385.7 420.2C383.8 423.2 381.5 426.1 378.9 428.6C376.4 431.2 373.6 433.6 370.5 435.6C367.3 437.6 364.1 439.6 360.1 440.7C356.1 441.7 350.8 441.6 346.3 441.8C341.8 441.9 337.5 442 333.2 441.8C328.9 441.6 324.5 440.9 320.6 440.6C316.7 440.3 313.2 440.1 309.8 439.8C306.4 439.4 303.2 439.2 300.1 438.8C296.9 438.3 293.7 437.4 290.8 436.9C287.9 436.4 285.2 436 282.6 435.6C280.1 435.2 277.6 434.8 275.3 434.5C273 434.2 270.7 434 268.6 433.8C266.5 433.7 264.5 433.8 262.4 433.6C260.4 433.5 258.3 433.1 256.4 433C254.4 432.8 252.6 432.9 250.7 432.9C248.8 432.9 246.9 433 245.1 432.9C243.2 432.9 241.4 432.6 239.5 432.6C237.7 432.6 235.8 432.9 234 432.9C232.1 433 230.2 432.9 228.4 432.9C226.5 432.9 224.6 432.8 222.6 433C220.7 433.1 218.6 433.5 216.6 433.6C214.6 433.8 212.6 433.7 210.4 433.8C208.3 434 206.1 434.2 203.7 434.5C201.4 434.8 199 435.2 196.4 435.6C193.8 436 191.2 436.4 188.3 436.9C185.4 437.4 182.1 438.3 179 438.8C175.8 439.2 172.6 439.4 169.2 439.8C165.8 440.1 162.3 440.3 158.4 440.6C154.5 440.9 150.1 441.6 145.8 441.8C141.5 442 137.2 442 132.7 441.8C128.3 441.5 123.4 441.4 119.3 440.4C115.3 439.3 111.8 437.6 108.6 435.6C105.3 433.7 102.6 431.2 100.1 428.6C97.5 426.1 95.3 423.2 93.3 420.2C91.4 417.2 89.8 414 88.5 410.7C87.1 407.4 85.8 404 85.2 400.5C84.5 397 84.5 393.3 84.5 389.7C84.5 386.1 84.4 382.5 85 378.9C85.7 375.2 87.1 371.5 88.3 368C89.5 364.5 90.4 361.1 92.3 357.8C94.3 354.5 97.5 351.2 100 348.1C102.5 345.1 105.1 342.2 107.3 339.5C109.5 336.7 110.9 334 113.1 331.5C115.3 329 118.1 326.7 120.3 324.4C122.6 322.1 124.5 320 126.5 317.8C128.4 315.7 130.2 313.6 132 311.6C133.9 309.6 135.7 307.8 137.4 305.8C139.1 303.9 140.7 302 142.2 300.1C143.7 298.2 145.1 296.3 146.4 294.4C147.7 292.4 148.7 290.2 150.1 288.4C151.6 286.6 153.6 285.1 155 283.3C156.4 281.4 157.3 279.1 158.7 277.2C160.1 275.4 162.1 274 163.5 272.1C164.9 270.2 166 267.9 167.3 265.8C168.6 263.7 169.9 261.3 171.3 259.3C172.8 257.2 174.5 255.3 176.2 253.3C177.8 251.3 179.6 249.4 181.3 247.2C183 245.1 184.6 242.6 186.4 240.5C188.3 238.4 190.4 236.7 192.4 234.5C194.5 232.3 196.3 229.5 198.5 227.4C200.7 225.3 203.2 223.8 205.7 222.1C208.2 220.4 210.8 218.5 213.5 217.2C216.2 215.9 219 215.1 221.9 214.3C224.7 213.5 227.7 212.8 230.6 212.4C233.6 212.1 236.5 212.1 239.5 212.1C242.5 212.1 245.5 212.1 248.4 212.4C251.3 212.8 254.3 213.5 257.1 214.3C260 215.1 262.9 215.9 265.6 217.2C268.2 218.5 270.8 220.4 273.3 222.1C275.8 223.8 278.3 225.3 280.5 227.4C282.7 229.5 284.6 232.3 286.6 234.5C288.6 236.7 290.6 238.5 292.6 240.5C294.5 242.5 296.6 244.2 298.3 246.4C300 248.5 301.3 251.2 302.8 253.3C304.4 255.5 306.2 257.3 307.7 259.3C309.2 261.3 310.6 263.4 312 265.4C313.5 267.4 314.8 269.4 316.2 271.4C317.6 273.4 319 275.3 320.3 277.2C321.6 279.2 322.6 281.4 324 283.3C325.4 285.1 327.5 286.6 328.9 288.4C330.3 290.2 331.3 292.4 332.6 294.4C333.9 296.3 335.3 298.2 336.8 300.1C338.3 302 340 303.9 341.6 305.8C343.2 307.8 344.7 309.8 346.5 311.8C348.3 313.8 350.5 315.7 352.5 317.8C354.6 319.9 356.4 322.1 358.7 324.4C360.9 326.7 363.7 329 365.9 331.5C368.1 334 369.6 336.7 371.7 339.5C373.8 342.2 376 345.1 378.5 348.1Z"/></g></svg>';

  function money(p) { return S.money(p); }
  /** A card's price: "From" when its sizes differ, the old price struck through only where it is honest. */
  function priceHtml(p) {
    var c = p.cheapestVariant;
    var was = c.compareAtPaise && c.compareAtPaise > c.pricePaise ? '<del>' + money(c.compareAtPaise) + '</del>' : '';
    return was + '<span>' + (p.priceVaries && p.available ? 'From ' : '') + money(c.pricePaise) + '</span>';
  }

  function icon(n) { return '<svg aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }

  /** One product card, as the "Rapid Response Shop" design draws it: the photo on a paper
   *  plate with the heart in its corner, the brand, the name, one line under it (the kind of
   *  product, "more sizes" when it comes in several, sold out), the price with the old price
   *  struck through only where it is honest, and the square + that adds it. The photo and
   *  the name open "A closer look" (a click with Ctrl, Cmd or the middle button still opens
   *  the product page in a new tab). */
  function tile(p, opts) {
    opts = opts || {};
    registry[p.id] = p;
    var cheapest = p.cheapestVariant;
    var href = '/shop/p/' + encodeURIComponent(p.handle);
    var img = p.imageUrl
      ? '<img src="' + esc(S.sizedImage(p.imageUrl, 480)) + '" alt="' + esc(p.title) + '" width="800" height="800" loading="lazy" decoding="async">'
      : '<span class="no-shot" aria-hidden="true"></span>';
    /* Only what changes the choice: sold out, prescription, veg. The store's own category
     * ("Dogs- Dry Food") and "more sizes" (the price already says "From") were clutter
     * (owner, 6 Dec 2026). */
    var line = [];
    if (!p.available) line.push('Sold out');
    else {
      if (p.isRx) line.push('Prescription');
      if (p.isVeg && !p.isRx) line.push('Veg');
    }
    var was = cheapest.compareAtPaise && cheapest.compareAtPaise > cheapest.pricePaise
      ? '<del>' + money(cheapest.compareAtPaise) + '</del>' : '';
    /* The shelves in the owner's reference (19 Dec 2026, a collection page: "ditto theme for
     * rrt shop - the shelves. 100% ditto. buttons, layout everything"): a bordered cell; the
     * name in condensed capitals with the brand and its notes under it and the heart in the
     * corner; the photo; then one full-width ADD TO BAG button with the price at its right.
     * Anywhere on the cell above the button opens "A closer look". */
    return '<article class="product" data-id="' + p.id + '">' +
      '<div class="pc-head"><h3><a class="product-open pc-link" href="' + href + '" data-look="' + p.id + '">' + esc(p.title) + '</a></h3>' +
      '<p class="pc-desc">' + (p.brand ? '<span class="product-brand">' + esc(p.brand) + '</span>' : '') +
      (line.length ? '<span class="variant">' + esc(line.join(' · ')) + '</span>' : '') + '</p>' +
      '<button type="button" class="save" data-heart="' + p.id + '" aria-pressed="' + (savedNow(p.id) ? 'true' : 'false') + '" ' +
      'aria-label="Save ' + esc(p.title) + '">' + icon('heart') + '</button></div>' +
      '<div class="product-picture"><a class="product-open" href="' + href + '" data-look="' + p.id + '" aria-label="View ' + esc(p.title) + '" tabindex="-1">' + img + '</a></div>' +
      (opts.noAdd ? '<p class="pc-price">' + priceHtml(p) + '</p>' :
        '<div class="product-bottom"><span class="p-act" data-act="' + p.id + '" data-sig="' + bagSig(p) + '">' + actionHtml(p) + '</span></div>') +
      '</article>';
  }

  /** The buy row: ADD, a stepper once the one variant is in the bag, or
   *  "In bag" when several of its variants are. */
  /* The bag and the saved list as they are right now, read from storage ONCE for everything
   * drawn in the same moment (a page of tiles, a repaint of every tile on a long listing)
   * instead of once per tile. Forgotten straight after, and whenever either changes. */
  var nowMemo = null;
  function bagNow() {
    if (nowMemo) return nowMemo;
    var by = {};
    S.cart().lines.forEach(function (l) { (by[l.productId] = by[l.productId] || []).push(l); });
    var memo = nowMemo = { by: by, saved: null };
    Promise.resolve().then(function () { if (nowMemo === memo) nowMemo = null; });
    return memo;
  }
  function forgetNow() { nowMemo = null; }
  function savedNow(id) {
    var n = bagNow();
    if (!n.saved) n.saved = S.savedIds ? S.savedIds() : null;
    return n.saved ? n.saved[id] === true : S.isSaved(id);
  }
  /** What the bag holds of [p], as one short string: a tile's buy row is redrawn only when
   *  this changes, so one ADD never rewrites every tile on a long page. */
  function bagSig(p) {
    var lines = bagNow().by[p.id] || [];
    return lines.map(function (l) { return l.variantId + ':' + l.qty; }).join(',') + (adding[p.id] ? '|adding' : '');
  }

  /* Products whose + is waiting for the store (product id -> true): their buy row shows a
   * spinner, and a second tap does nothing. */
  var adding = {};

  function actionHtml(p) {
    var lines = bagNow().by[p.id] || [];
    var n = lines.reduce(function (a, l) { return a + l.qty; }, 0);
    var price = '<span class="atc-p">' + priceHtml(p) + '</span>';
    // Nothing in the bag: ADD TO BAG with the price, as the reference draws it. It adds the
    // cheapest size straight away, no page in between (owner, 18 Dec 2026).
    var add = function (extra, label, text) {
      return '<button type="button" class="add atc" data-add="' + p.id + '"' + extra + ' aria-label="' + label + '">' +
        '<span class="atc-l">' + text + '</span>' + price + '</button>';
    };
    if (!p.available) return add(' disabled', esc(p.title) + ' is sold out', 'Sold out');
    if (adding[p.id] && !n) return add(' aria-busy="true"', 'Adding ' + esc(p.title), 'Adding');
    // In the bag: the same button, its left side the "- n +" that changes the count in place
    // (owner, 8 Dec 2026: "when something gets added to cart ... nothing changes"); in more than
    // one size, n is all of them and the buttons change the size added last; - down to 0 takes
    // it out (owner, 18 Dec 2026).
    if (n) {
      var last = lines[lines.length - 1];
      return '<div class="step tile-step atc in" data-vid="' + last.variantId + '" role="group" aria-label="' + esc(p.title) + ' in your bag"' + (adding[p.id] ? ' aria-busy="true"' : '') + '>' +
        '<span class="atc-l"><button type="button" data-step="-1" aria-label="One less">\u2212</button>' +
        '<span class="atc-n" aria-live="polite">' + n + '</span>' +
        '<button type="button" data-step="1" aria-label="One more">+</button></span>' + price + '</div>';
    }
    return add('', 'Add ' + esc(p.title) + ' to bag', 'Add <span class="atc-t">to bag</span>');
  }

  function repaintActions(root, changed) {
    forgetNow();
    var selector = '[data-act]';
    if (changed) {
      if (!changed.length) return;
      if (changed.length < 12) selector = changed.map(function (id) { return '[data-act="' + Number(id) + '"]'; }).join(',');
    }
    (root || document).querySelectorAll(selector).forEach(function (el) {
      var p = registry[parseInt(el.getAttribute('data-act'), 10)];
      if (!p) return;
      var sig = bagSig(p);
      if (el.getAttribute('data-sig') === sig) return;   // this product's part of the bag is as drawn
      el.setAttribute('data-sig', sig);
      el.innerHTML = actionHtml(p);
    });
  }

  /** Delegated tile actions on [container]: the heart saves, and ADD adds
   *  the live default variant - or, when there is a size or flavour to
   *  choose, opens the quick-add picker right over the grid. */
  function bindTiles(container, onChange) {
    // A finger on a + of a product with sizes: ask the store for it already, so by the time
    // the tap lands the size is often known and it goes straight in.
    container.addEventListener('pointerdown', function (e) {
      var a = e.target.closest ? e.target.closest('[data-add]') : null;
      var tp = a ? registry[parseInt(a.getAttribute('data-add'), 10)] : null;
      if (tp && !tp.oneVariant && tp.handle) S.product(tp.handle).catch(function () { /* the click asks again */ });
    }, { passive: true });
    container.addEventListener('click', function (e) {
      // The photo or the name: "A closer look" over the page. Ctrl, Cmd, Shift or the
      // middle button keep the link's own behaviour (the product page in a new tab).
      var look = e.target.closest ? e.target.closest('[data-look]') : null;
      if (look && !e.defaultPrevented && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        var lp = registry[parseInt(look.getAttribute('data-look'), 10)];
        if (lp && typeof global.HTMLDialogElement === 'function') {
          e.preventDefault();
          if (look.getAttribute('aria-busy') === 'true') return;
          // Open at once with what the card knows; the sizes fill in when the store answers.
          setDoing('closer look ' + lp.handle);
          if (!openLookLoading(lp, look)) { global.location.href = look.getAttribute('href'); return; }
          look.setAttribute('aria-busy', 'true');
          var asked = lp.handle;
          S.product(lp.handle).then(function (live) {
            look.removeAttribute('aria-busy');
            if (!qa || !qa.dlg.open || qa.loading !== asked) return;   // closed, or another product opened meanwhile
            if (!live) { lookFailed('The seller no longer lists this.'); return; }
            setDoing('closer look filled ' + live.handle);
            openQuickAdd(live, look, onChange);
          }).catch(function () {
            look.removeAttribute('aria-busy');
            if (qa && qa.dlg.open && qa.loading === asked) lookFailed('The store is slow to answer right now.');
          });
          return;
        }
      }
      var heart = e.target.closest ? e.target.closest('[data-heart]') : null;
      if (heart) {
        e.preventDefault();
        var hp = registry[parseInt(heart.getAttribute('data-heart'), 10)];
        if (!hp) return;
        var nowSaved = S.toggleSaved(hp);
        heart.setAttribute('aria-pressed', nowSaved ? 'true' : 'false');
        toast(nowSaved ? 'Saved for later' : 'Removed from saved');
        if (onChange) onChange('saved', hp, nowSaved);
        return;
      }
      var stepBtn = e.target.closest ? e.target.closest('.step [data-step]') : null;
      if (stepBtn) {
        e.preventDefault();
        var vid = parseInt(stepBtn.closest('[data-vid]').getAttribute('data-vid'), 10);
        var line = S.cart().lines.filter(function (l) { return l.variantId === vid; })[0];
        if (!line) return;
        var next = line.qty + parseInt(stepBtn.getAttribute('data-step'), 10);
        if (next > line.qty && next > S.qtyCap(line)) { toast('The seller allows max ' + S.qtyCap(line) + ' of this per order'); return; }
        S.setQuantity(vid, next);
        if (next <= 0) toast('Removed from bag');
        return;
      }
      var add = e.target.closest ? e.target.closest('[data-add]') : null;
      if (add) {
        e.preventDefault();
        if (add.getAttribute('aria-disabled') === 'true' || add.disabled) return;
        var tp = registry[parseInt(add.getAttribute('data-add'), 10)];
        if (!tp || adding[tp.id]) return;   // already on its way: a second tap adds nothing
        setDoing('add ' + tp.handle);
        // One size only, known from the tile: into the bag at once, then checked with the
        // store in the background (owner, 8 Dec 2026: "when something gets added to cart
        // ... nothing changes"). Before, every + waited for the whole product from the
        // store, one to three seconds with little to show, and people pressed again.
        // A tile read without its variant ids (the lean-tiles fallback)
        // must never instant-add: a line with variant id 0 would be written
        // and silently dropped on the next read - the + that "did nothing".
        var one = tp.oneVariant;
        if (one && one.id > 0 && one.available && !vegBlock(tp)) {
          S.add(tp, { id: one.id, title: one.title, pricePaise: one.pricePaise, compareAtPaise: one.compareAtPaise,
            available: true, imageUrl: tp.imageUrl, maxQty: null }, 1);
          toast(tp.title + ' added to your bag', viewBag());
          if (onChange) onChange('cart', tp, true);
          confirmAdded(tp, one.id);
          return;
        }
        // A size to choose, or a tile without its sizes: the whole product first, with the
        // + turning into a small spinner until it is here (kept through any redraw).
        adding[tp.id] = true;
        repaintActions(null, [tp.id]);
        var done = function () { delete adding[tp.id]; repaintActions(null, [tp.id]); };
        S.product(tp.handle).then(function (live) {
          done();
          // Something else was opened while the store answered (the bag, the menu, another
          // product): nothing pops up over it. The + can simply be pressed again.
          if (document.querySelector('dialog[open]')) return;
          if (!live) { toast('The seller no longer lists this'); return; }
          if (!live.available) { toast('Out of stock'); return; }
          var why = vegBlock(live);
          if (why) { toast(why); return; }
          // Sizes to choose from: + still puts it straight in the bag, in the size the card's
          // price is for ("From Rs X", the cheapest one for sale), and says which size went in.
          // Nothing opens (owner, 18 Dec 2026: "Don't make people unnecessarily open the page
          // just to add items to their cart"). Other sizes: the photo or the name.
          var pick = live.hasChoices ? (live.cheapestVariant && live.cheapestVariant.available ? live.cheapestVariant : live.defaultVariant) : live.defaultVariant;
          if (!pick || !pick.available) { toast('Out of stock'); return; }
          S.add(live, pick, 1);
          var size = live.hasChoices && pick.title && pick.title.trim().toLowerCase() !== 'default title' ? ' (' + pick.title + ')' : '';
          toast(live.title + size + ' added to your bag', viewBag());
          if (onChange) onChange('cart', live, true);
        }).catch(function (err) {
          done();
          toast(err && err.message ? err.message : 'Something went wrong. Try again.');
        });
      }
    });
  }

  /** After an instant add: the store's own word on the product. Gone, sold out, kept out by
   *  the veg-only switch, or that size no longer sold: the one just added comes out again,
   *  and the message says why. No answer (offline, slow store): it stays; the bag reads every
   *  line again before checkout anyway. */
  function confirmAdded(tp, variantId) {
    S.product(tp.handle).then(function (live) {
      var v = live && live.variantById ? live.variantById(variantId) : null;
      var why = !live ? 'The seller no longer lists this' :
        (!v || !v.available) ? 'Out of stock' : vegBlock(live);
      if (!why) return;
      var line = S.cart().lines.filter(function (l) { return l.variantId === variantId; })[0];
      if (line) S.setQuantity(variantId, line.qty - 1);
      toast(tp.title + ': ' + why + '. Taken out of your bag.');
    }).catch(function () { /* kept: checked again in the bag */ });
  }

  /** The "View bag" button for an "added" message: opens the bag (the drawer in the shop
   *  design, the bag page otherwise). None on the bag page itself. */
  function viewBag() {
    if (document.body.getAttribute('data-page') === 'cart') return null;
    return { label: 'View bag', run: function () {
      var bb = document.getElementById('bag-button');
      if (bb) bb.click(); else global.location.href = '/shop/cart';
    } };
  }

  /** Why the admin's veg-only switch keeps [p] out of the bag, or null. */
  function vegBlock(p) {
    return vegOnlyNow() && S.rules && S.rules.vegOnlyReason ? S.rules.vegOnlyReason(p) : null;
  }

  /* ---------------------------------------------------------- QUICK ADD */
  /* ADD on a product with choices opens this picker over the grid: photo,
   * name, live price, the option chips (sold-out ones struck through), and
   * one "Add to bag". A phone gets a bottom sheet, a wider screen a centred
   * panel. A size is never guessed: a choice with more than one sellable
   * value waits for the shopper (a wrong size is a return), while a choice
   * with only one sellable value is filled in. Built on <dialog>, so focus
   * stays inside, Esc and the backdrop close it, and focus goes back to the
   * tile afterwards. Returns false where <dialog> is missing (the caller then
   * opens the product page, as before). */
  var qa = null;

  function qaEls() {
    if (qa) return qa;
    if (typeof global.HTMLDialogElement !== 'function') return null;
    var dlg = document.createElement('dialog');
    dlg.className = 'product-dialog';
    dlg.setAttribute('aria-labelledby', 'qaTitle');
    dlg.innerHTML =
      '<div class="dialog-head"><span class="eyebrow">A closer look</span>' +
        '<button type="button" class="close qa-x" aria-label="Close product details">' + icon('close') + '</button></div>' +
      '<div class="detail">' +
        '<div class="detail-photo qa-shot"><img alt=""></div>' +
        '<div class="detail-copy">' +
          '<p class="eyebrow qa-brand"></p>' +
          '<h3 class="qa-title" id="qaTitle"></h3>' +
          '<p class="detail-price qa-price"></p>' +
          '<div class="qa-tags"></div>' +
          '<div class="qa-opts"></div>' +
          '<button type="button" class="primary qa-add" disabled>Add to bag</button>' +
          '<p class="qa-status" aria-live="polite"></p>' +
          '<p class="note">Sold and delivered by <span class="rr-store">' + esc(storeName()) + '</span>. ' +
            'The full product information and current availability are on the product page.</p>' +
          '<a class="seller-link qa-more" href="#">View full product details <svg aria-hidden="true" style="width:12px;height:12px;vertical-align:middle;margin-left:4px"><use href="#i-arrow"/></svg></a>' +
        '</div>' +
      '</div>';
    document.body.appendChild(dlg);
    qa = {
      dlg: dlg,
      img: dlg.querySelector('.qa-shot img'),
      brand: dlg.querySelector('.qa-brand'),
      title: dlg.querySelector('.qa-title'),
      price: dlg.querySelector('.qa-price'),
      tags: dlg.querySelector('.qa-tags'),
      opts: dlg.querySelector('.qa-opts'),
      status: dlg.querySelector('.qa-status'),
      add: dlg.querySelector('.qa-add'),
      more: dlg.querySelector('.qa-more'),
      product: null, sel: [], actId: null, onChange: null, opener: null
    };

    dlg.querySelector('.qa-x').addEventListener('click', function () { dlg.close(); });
    // A click on the backdrop lands on the <dialog> itself.
    dlg.addEventListener('click', function (e) { if (e.target === dlg && outside(dlg, e)) dlg.close(); });
    dlg.addEventListener('close', qaClosed);
    qa.opts.addEventListener('change', function (e) {
      var sel = e.target.closest ? e.target.closest('select[data-opt]') : null;
      if (!sel || !sel.value) return;
      qaChoose(parseInt(sel.getAttribute('data-opt'), 10), sel.value);
    });
    qa.add.addEventListener('click', qaAdd);
    return qa;
  }
  /** "A closer look" opened straight away from a card, before the store has sent the sizes. */
  function openLookLoading(p, opener) {
    var q = qaEls();
    if (!q || !q.dlg.showModal) return false;
    document.querySelectorAll('dialog[open]').forEach(function (x) { if (x !== q.dlg) x.close(); });
    q.product = null; q.loading = p.handle; q.opener = opener || null; q.actId = p.id;
    q.brand.textContent = p.brand || ''; q.brand.hidden = !p.brand;
    q.title.textContent = p.title;
    q.price.innerHTML = (p.priceVaries ? 'From ' : '') + esc(S.money(p.cheapestVariant.pricePaise));
    if (p.imageUrl) { q.img.src = S.sizedImage(p.imageUrl, 640); q.img.alt = p.title; q.img.hidden = false; } else q.img.hidden = true;
    q.tags.innerHTML = ''; q.tags.hidden = true;
    q.opts.innerHTML = '';
    q.status.className = 'qa-status'; q.status.textContent = '';
    q.add.disabled = true; q.add.textContent = 'Loading sizes\u2026';
    q.more.href = '/shop/p/' + encodeURIComponent(p.handle);
    document.documentElement.classList.add('qa-open');
    if (!q.dlg.open) q.dlg.showModal();
    q.dlg.querySelector('.qa-x').focus();
    return true;
  }
  function lookFailed(why) {
    qa.add.disabled = true; qa.add.textContent = 'Not available here';
    qa.status.className = 'qa-status bad';
    qa.status.textContent = why + ' The full product page has every detail.';
  }
  /** A click that landed on a modal's backdrop, not on the panel. */
  function outside(d, e) {
    var r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }
  function storeName() { return (S.vendor && S.vendor.displayName) || 'the partner store'; }

  /* Selection helpers. [sel] holds one value per option, null = not chosen. */
  /* (qa.loading: the handle "A closer look" is waiting for, while it waits.) */
  function qaFits(v, sel, skip) {
    for (var j = 0; j < sel.length; j++) {
      if (j === skip || sel[j] == null) continue;
      if (v.optionValues[j] !== sel[j]) return false;
    }
    return true;
  }
  /** Values of option [oi] that some in-stock variant has, given the rest. */
  function qaSellable(p, oi, sel) {
    var out = [];
    p.variants.forEach(function (v) {
      if (v.available && oi < v.optionValues.length && qaFits(v, sel, oi) &&
          out.indexOf(v.optionValues[oi]) === -1) out.push(v.optionValues[oi]);
    });
    return out;
  }
  /** Fill every unchosen option that has exactly one sellable value. */
  function qaAutofill(p, sel) {
    var changed = true;
    while (changed) {
      changed = false;
      for (var oi = 0; oi < sel.length; oi++) {
        if (sel[oi] != null) continue;
        var vals = qaSellable(p, oi, sel);
        if (vals.length === 1) { sel[oi] = vals[0]; changed = true; }
      }
    }
  }
  function qaVariant() {
    if (!qa || !qa.product) return null;
    for (var i = 0; i < qa.sel.length; i++) if (qa.sel[i] == null) return null;
    return qa.product.variantMatching(qa.sel);
  }
  function qaOptionName(oi) {
    var p = qa.product;
    return oi < p.options.length && p.options[oi].name ? p.options[oi].name : 'Option ' + (oi + 1);
  }
  function qaLine(v) {
    return v ? S.cart().lines.filter(function (l) { return l.variantId === v.id; })[0] || null : null;
  }

  function qaChoose(oi, value) {
    // A late change from a list on a picker that was just closed: nothing to do.
    if (!qa || !qa.product) return;
    var p = qa.product;
    qa.sel[oi] = value;
    // A combination the seller never made: keep this choice, clear the others.
    var any = p.variants.some(function (v) { return qaFits(v, qa.sel, -1); });
    if (!any) {
      for (var j = 0; j < qa.sel.length; j++) if (j !== oi) qa.sel[j] = null;
    }
    qaAutofill(p, qa.sel);
    qaPaint();
    // Keep focus on the list that was used (the lists are redrawn).
    var again = qa.opts.querySelector('select[data-opt="' + oi + '"]');
    if (again) again.focus();
  }

  function qaLabel(oi) {
    var n = qaOptionName(oi), p = qa.product;
    if (p.optionCount === 1 && /size|weight|pack|quantity|title|variant/i.test(n)) return 'Choose a size or pack';
    return 'Choose a ' + n.toLowerCase();
  }
  /** What one value of choice [oi] costs, given the other choices made (for the list). */
  function qaValuePrice(oi, val) {
    var p = qa.product, best = null;
    p.variants.forEach(function (v) {
      if (v.optionValues[oi] !== val || !qaFits(v, qa.sel, oi)) return;
      if (!best || (v.available && !best.available) || (v.available === best.available && v.pricePaise < best.pricePaise)) best = v;
    });
    return best;
  }
  function qaPaint() {
    if (!qa || !qa.product) return;
    var p = qa.product, v = qaVariant();
    var html = '';
    for (var oi = 0; oi < p.optionCount; oi++) {
      var sellable = qaSellable(p, oi, qa.sel);
      var id = 'qaOpt' + oi;
      html += '<label for="' + id + '">' + esc(qaLabel(oi)) + '</label>' +
        '<select id="' + id + '" class="variant-select" data-opt="' + oi + '">' +
        (qa.sel[oi] == null ? '<option value="" selected disabled>Select…</option>' : '') +
        p.valuesForOption(oi).map(function (val) {
          var gone = sellable.indexOf(val) === -1, pv = qaValuePrice(oi, val);
          return '<option value="' + esc(val) + '"' + (qa.sel[oi] === val ? ' selected' : '') + (gone ? ' disabled' : '') + '>' +
            esc(val) + (pv ? ' - ' + esc(S.money(pv.pricePaise)) : '') + (gone ? ' · Sold out' : '') + '</option>';
        }).join('') + '</select>';
    }
    qa.opts.innerHTML = html;

    // Price and photo follow the chosen variant.
    var shown = v || p.cheapestVariant;
    var off = shown.compareAtPaise && shown.compareAtPaise > shown.pricePaise
      ? Math.round(((shown.compareAtPaise - shown.pricePaise) * 100) / shown.compareAtPaise) : 0;
    qa.price.innerHTML = (!v && p.priceVaries ? 'From ' : '') + esc(S.money(shown.pricePaise)) +
      (shown.compareAtPaise && off > 0 ? ' <del>' + esc(S.money(shown.compareAtPaise)) + '</del>' : '');
    var img = (v && v.imageUrl) || p.imageUrl;
    if (img) { qa.img.src = S.sizedImage(img, 640); qa.img.alt = p.title; qa.img.hidden = false; } else { qa.img.hidden = true; }

    var btn = qa.add, st = qa.status;
    st.className = 'qa-status';
    if (!v) {
      var missing = [];
      for (var i = 0; i < qa.sel.length; i++) if (qa.sel[i] == null) missing.push(qaOptionName(i).toLowerCase());
      btn.disabled = true;
      btn.textContent = missing.length ? 'Choose a ' + missing.join(' and ') : 'Not available';
      st.textContent = missing.length ? '' : 'The seller does not make this combination.';
      return;
    }
    if (!v.available) {
      btn.disabled = true; btn.textContent = 'Out of stock';
      st.textContent = 'Out of stock in this ' + (p.optionCount === 1 ? qaOptionName(0).toLowerCase() : 'choice') + '. Pick another.';
      st.className = 'qa-status bad';
      return;
    }
    var line = qaLine(v), cap = v.maxQty || 99;
    if (line && line.qty >= cap) {
      btn.disabled = true; btn.textContent = 'Max in bag';
      st.textContent = 'The seller allows max ' + cap + ' of this per order, and all are in your bag.';
      return;
    }
    btn.disabled = false;
    btn.innerHTML = (line ? 'Add another' : 'Add to bag') + ' ' + icon('plus');
    st.textContent = line ? line.qty + ' already in your bag' :
      (v.maxQty ? 'In stock · max ' + v.maxQty + ' per order' : 'In stock');
  }

  function qaAdd() {
    var v = qaVariant(), p = qa.product;
    if (!p || !v || !v.available) return;
    var why = vegBlock(p);
    if (why) { toast(why); return; }
    var before = qaLine(v);
    S.add(p, v, 1);
    var after = qaLine(v);
    var label = v.title && v.title.trim().toLowerCase() !== 'default title' ? ' · ' + v.title : '';
    toast(p.title + label + (before ? ': one more added' : ' added to your bag') + (after && after.qty > 1 ? ' (' + after.qty + ' in bag)' : ''), viewBag());
    if (qa.onChange) qa.onChange('cart', p, true);
    qaPaint();
  }

  function qaClosed() {
    document.documentElement.classList.remove('qa-open');
    var id = qa.actId;
    qa.product = null; qa.onChange = null;
    // The tile's ADD may have become a stepper meanwhile: focus whatever
    // stands in its place, so keyboard users land where they left.
    var opener = qa.opener; qa.opener = null; qa.loading = null;
    var act = id != null ? document.querySelector('[data-act="' + id + '"]') : null;
    var target = opener && document.contains(opener) ? opener : act ? act.querySelector('button, a') : null;
    if (target) target.focus();
  }

  function openQuickAdd(p, opener, onChange) {
    var q = qaEls();
    if (!q || !q.dlg.showModal) return false;
    document.querySelectorAll('dialog[open]').forEach(function (x) { if (x !== q.dlg) x.close(); });
    q.product = p;
    q.loading = null;
    q.onChange = onChange || null;
    q.actId = p.id;
    q.opener = opener || null;
    q.sel = [];
    for (var i = 0; i < p.optionCount; i++) q.sel.push(null);
    qaAutofill(p, q.sel);

    q.brand.textContent = p.brand || '';
    q.brand.hidden = !p.brand;
    q.title.textContent = p.title;
    q.img.alt = '';
    var tags = '';
    if (p.isRx) tags += '<span class="tag">Prescription \u00b7 the seller runs the process</span>';
    if (p.isVeg) tags += '<span class="tag veg">Vegetarian</span>';
    q.tags.innerHTML = tags;
    q.tags.hidden = !tags;
    q.more.href = '/shop/p/' + encodeURIComponent(p.handle);
    qaPaint();

    document.documentElement.classList.add('qa-open');
    var already = q.dlg.open;
    if (!already) q.dlg.showModal();
    q.status.className = q.status.className.replace(' bad', '');
    // Start on the first choice still to make, else on Add to bag.
    var first = null;
    for (var oi = 0; oi < q.sel.length && !first; oi++) {
      if (q.sel[oi] == null) first = q.opts.querySelector('select[data-opt="' + oi + '"]');
    }
    // Opened from a card it already has focus (on its close button); keep it there unless a choice waits.
    if (!already || first) (first || (q.add.disabled ? q.dlg.querySelector('.qa-x') : q.add)).focus();
    return true;
  }

  /* ------------------------------------------------------------- chrome */

  /** The header back button: browser history when we own it, the shop
   *  (or the homepage, per data-fallback) when we arrived from outside. */
  function bindBack() {
    var btn = document.querySelector('.back');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var cameFromHere = document.referrer.indexOf(location.origin) === 0;
      if (cameFromHere && global.history.length > 1) {
        global.history.back();
      } else {
        location.href = btn.getAttribute('data-fallback') || '/shop';
      }
    });
  }

  /** The header search: the vendor's own suggestions as you type, the full
   *  results page on Enter. One implementation for every page. */
  function bindSearch() {
    var form = document.querySelector('.hsearch');
    if (!form) return;
    var input = form.querySelector('input');
    var suggEl = form.querySelector('.sugg');
    var debounce = null;
    var searchGeneration = 0, pendingTip;
    function stopTips() {
      clearTimeout(debounce);
      searchGeneration++;
      if (pendingTip) pendingTip.abort();
      pendingTip = null;
      suggEl.hidden = true;
    }
    form.addEventListener('rrt:stop-tips', stopTips);

    input.addEventListener('input', function () {
      var text = input.value.trim();
      stopTips();
      var mine = searchGeneration;
      if (text.length < 2) { suggEl.hidden = true; suggEl.innerHTML = ''; return; }
      debounce = setTimeout(function () {
        pendingTip = global.AbortController ? new AbortController() : null;
        S.suggest(text, pendingTip && pendingTip.signal).then(function (r) {
          if (mine !== searchGeneration || input.value.trim() !== text) return; // a newer keystroke owns the box
          // The admin's veg-only switch applies to suggestions too.
          if (vegOnlyNow()) {
            r = { query: r.query, collections: r.collections,
              products: r.products.filter(function (p) { return !S.rules.hideWhenVegOnly(p); }) };
          }
          // The simplified display: no sold-out products, and no store
          // collections to jump into (only the animal and category filters).
          if (simpleNow()) {
            r = { query: r.query, collections: [],
              products: r.products.filter(function (p) { return p.available !== false; }) };
          }
          // The store's own hidden listings never suggest themselves, in any
          // display: no near-Rs 0 items, no clinic or service items. The live
          // display also drops its clinic-flavoured sections.
          r = { query: r.query,
            collections: !liveNow() ? r.collections
              : r.collections.filter(function (c) { return !/\b(clinic|consult\w*|appointment\w*|diagnostic\w*|gift ?card|vet visit|home visit)\b/i.test(String(c.title || '') + ' ' + String(c.handle || '').replace(/-/g, ' ')); }),
            products: r.products.filter(function (p) { return !S.storeHidden(p) && !S.liveExcluded(p); }) };
          if (!r.products.length && !r.collections.length) { suggEl.hidden = true; return; }
          var out = '';
          r.collections.slice(0, 3).forEach(function (c) {
            out += '<a href="/shop?a=' + encodeURIComponent(c.handle) + '&t=' + encodeURIComponent(c.title) + '">' +
              '<span class="s-shelf">' + esc(c.title) + ' \u2192</span></a>';
          });
          r.products.forEach(function (p) {
            out += '<a href="/shop/p/' + encodeURIComponent(p.handle) + '">' +
              (p.imageUrl ? '<img src="' + esc(S.sizedImage(p.imageUrl, 96)) + '" alt="">' : '') +
              '<span>' + esc(p.title) + '</span>' +
              '<span class="s-price">' + (p.priceVaries ? 'From ' : '') + S.money(p.cheapestVariant.pricePaise) + '</span></a>';
          });
          out += '<a href="/shop?q=' + encodeURIComponent(text) + '"><span class="s-shelf">All results for \u201c' + esc(text) + '\u201d</span></a>';
          suggEl.innerHTML = out;
          suggEl.hidden = false;
        }).catch(function () { if (mine === searchGeneration) suggEl.hidden = true; });
      }, 250);
    });

    document.addEventListener('click', function (e) {
      if (!form.contains(e.target)) suggEl.hidden = true;
    });

    // Voice: the browser turns speech into text (on-device where it can,
    // see rr-voice.js); the words then run the normal search.
    if (global.RRVoice && global.RRVoice.supported()) {
      var micBtn = document.createElement('button');
      micBtn.type = 'button'; micBtn.className = 'mic'; micBtn.hidden = true;
      micBtn.setAttribute('aria-label', 'Search the shop by voice');
      micBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/>' +
        '<path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
      form.insertBefore(micBtn, form.querySelector('button[type=submit]'));
      var placeholder = input.placeholder;
      global.RRVoice.attach(micBtn, {
        lang: function () { return document.documentElement.lang === 'hi' ? 'hi-IN' : 'en-IN'; },
        pick: function (alts) {
          // Shop searches are product words: drop the spoken lead-in.
          return alts[0];
        },
        onStart: function (m) { input.value = ''; input.placeholder = m === 'local' ? 'Listening on this device\u2026' : 'Listening\u2026 say a product or brand'; },
        onInterim: function (t) { input.value = t; },
        onFinal: function (t) {
          input.value = t.replace(/^(?:(?:please|ok|okay)\s+)*(?:(?:show|find|get|give)(?: me)?|search(?: for)?|look(?:ing)? for|i (?:want|need)(?: to buy)?|buy|order)\s+/i, '').trim() || t;
        },
        onEnd: function (heard) {
          input.placeholder = placeholder;
          if (heard && input.value.trim()) form.dispatchEvent(new Event('submit', { cancelable: true }));
        },
        onError: function (code) {
          input.placeholder = placeholder;
          toast({ 'not-allowed': 'Microphone is blocked. Allow it for this site in your browser settings.',
                  'service-not-allowed': 'Microphone is blocked. Allow it for this site in your browser settings.',
                  'no-speech': 'Didn\u2019t catch that. Tap the mic and try again.',
                  'audio-capture': 'No microphone found on this device.',
                  'network': 'Voice search needs an internet connection.' }[code] || 'Voice search stopped. Tap the mic to try again.');
        },
        onNote: function () { toast('Your browser turns speech into text. Rapid Response never receives your audio.'); }
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = input.value.trim();
      stopTips();
      if (text && form.runSearch) return form.runSearch(text);
      if (text) location.href = '/shop?q=' + encodeURIComponent(text);
    });
  }

  function bindHeader() {
    var badge = document.getElementById('bagCount');
    var dark = document.body.classList.contains('rr-dark');
    var shown = null;
    function paint(state) {
      if (!badge) return;
      var n = state ? state.count : S.cart().count;
      badge.textContent = n > 99 ? '99+' : String(n);
      var bn = document.getElementById('bag-n'); if (bn) bn.textContent = n ? '[' + n + ']' : '';
      // The count in the top bar gives a small jump when something goes in.
      if (shown != null && n > shown) { badge.classList.add('bump'); }
      shown = n;
      // The design shows the count always, 0 included.
      badge.hidden = !dark && n === 0;
      var bb = document.getElementById('bag-button');
      if (bb) bb.setAttribute('aria-label', 'Open bag, ' + n + (n === 1 ? ' item' : ' items'));
    }
    paint();
    if (badge) badge.addEventListener('animationend', function () { badge.classList.remove('bump'); });
    if (dark) bindDark();
    // Persist each tap immediately. Coalesce expensive DOM work into one paint.
    var frame = 0, latest;
    function quantities(st) {
      var by = {};
      st.lines.forEach(function (line) {
        by[line.productId] = (by[line.productId] || '') + line.variantId + ':' + line.qty + ',';
      });
      return by;
    }
    var painted = quantities(S.cart());
    function redraw(st) {
      forgetNow();
      // The open drawer must reflect each tap before the next click or read.
      // Defer only the catalogue and header work, never queue an old drawer.
      paintBag(false, st);
      latest = st;
      if (frame) return;
      frame = global.requestAnimationFrame(function () {
        frame = 0;
        var next = quantities(latest);
        var changed = Object.keys(painted).filter(function (id) { return painted[id] !== next[id]; });
        Object.keys(next).forEach(function (id) { if (!painted[id]) changed.push(id); });
        painted = next;
        paint(latest); repaintActions(null, changed); paintBagBar(latest);
      });
    }
    global.addEventListener('rrt:cart', function (e) { redraw(e.detail); });
    global.addEventListener('rrt:saved', forgetNow);
    // Another tab changed the bag (or cleared the storage): show it here too. Anything else
    // the shop keeps (settings, coupons, visit times) is not a reason to redraw the page.
    global.addEventListener('storage', function (e) {
      if (e.key != null && e.key.indexOf('rrt_store_cart') !== 0 && e.key.indexOf('rrt_store_saved') !== 0) return;
      forgetNow();
      redraw(S.cart());
    });
    bindBagBar();
    warmFonts();
    // After a backend store switch the page reloads once; say why the bag is empty.
    try {
      if (global.sessionStorage.getItem('rrt_store_changed')) {
        global.sessionStorage.removeItem('rrt_store_changed');
        setTimeout(function () { toast('The shop now sells from a new partner store. Items from the previous store were removed from your bag.'); }, 400);
      }
    } catch (e) { /* storage blocked */ }
    bindBack();
    bindSearch();
  }

  /* The lettering that only shows later (the bag bar, a stepper, a toast: an arrow, a minus
   * sign, the rupee sign in other weights) is fetched as the page opens. A font file that
   * arrives late makes the browser lay the whole page out again, which is slow once a long
   * listing is on it; arriving early, it costs nothing. */
  function warmFonts() {
    try {
      if (!document.fonts || !document.fonts.load) return;
      var text = 'A\u2192\u2212\u20b9';
      var go = function () {
        var fam = global.getComputedStyle(document.body).fontFamily;
        ['500', '600', '700'].forEach(function (w) { document.fonts.load(w + ' 16px ' + fam, text).catch(function () { /* fallback font */ }); });
      };
      if (document.readyState === 'complete') setTimeout(go, 0); else global.addEventListener('load', function () { setTimeout(go, 0); });
    } catch (e) { /* no font loading API */ }
  }

  /** The quick-checkout bar: item count, subtotal and a straight line to
   *  the bag (where delivery is priced and the seller's checkout opens).
   *  Not shown on the bag page itself. */
  var bagbar = null;
  function bindBagBar() {
    // The shop design has no bottom bar: the Bag in the top bar opens the bag.
    if (bagbar || document.body.getAttribute('data-page') === 'cart' || document.body.classList.contains('rr-dark')) return;
    bagbar = document.createElement('div');
    bagbar.className = 'bagbar';
    bagbar.setAttribute('role', 'region');
    bagbar.setAttribute('aria-label', 'Your bag');
    bagbar.innerHTML = '<div class="bb-t" aria-live="polite"></div>' +
      '<a class="bb-view" href="/shop/cart">View bag</a>' +
      '<a class="bb-go" href="/shop/cart?go=1">Checkout \u2192</a>';
    document.body.appendChild(bagbar);
    paintBagBar();
  }
  function paintBagBar(state) {
    if (!bagbar) return;
    state = state || S.cart();
    var on = state.count > 0;
    bagbar.classList.toggle('on', on);
    document.body.classList.toggle('has-bagbar', on);
    if (on) {
      bagbar.querySelector('.bb-t').innerHTML = '<b>' + state.count + (state.count === 1 ? ' item' : ' items') +
        '</b> \u00b7 ' + money(state.subtotalPaise) + ' <span style="opacity:.7">+ delivery</span>';
    }
  }

  var toastTimer = null, toastGone = null;
  /** A short message at the foot of the screen. [action] {label, run} adds one button
   *  to it (after an ADD: "View bag"), and the message then stays a little longer. */
  function toast(message, action) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    if (action && action.label) {
      var go = document.createElement('button');
      go.type = 'button'; go.className = 'toast-act'; go.textContent = action.label;
      go.addEventListener('click', function () { el.classList.remove('visible'); el.hidden = true; action.run(); });
      el.appendChild(go);
    }
    clearTimeout(toastTimer); clearTimeout(toastGone);
    // An open dialog (the bag, "A closer look") sits above the page and blurs it: the
    // message goes inside it, so it shows on top; back on the page afterwards.
    var host = document.querySelector('dialog[open]') || document.body;
    if (el.parentNode !== host) host.appendChild(el);
    el.hidden = false;
    // In the shop design it fades and rises in, then out (assets/rr-shop-dark.css).
    // Without this read it is shown and moved in one step, and never fades in.
    void el.offsetWidth;
    el.classList.add('visible');
    toastTimer = setTimeout(function () {
      el.classList.remove('visible');
      toastGone = setTimeout(function () { el.hidden = true; }, 260);
    }, action ? 4200 : 2600);
  }

  /* ------------------------------------------------ the shop design's dialogs */
  /* The menu (from the left), the bag (from the right) and "A closer look" are <dialog>s,
   * as the "Rapid Response Shop" design has them: Esc and the backdrop close them, focus
   * stays inside, and the page behind does not scroll. The bag shows what is in it now,
   * lets you change amounts or remove a line, and its button goes on to the bag page,
   * where delivery details, the best coupon and the seller's secure checkout are. */
  var darkBound = false, bagDlg = null;
  function showDialog(d) {
    document.querySelectorAll('dialog[open]').forEach(function (x) { if (x !== d) x.close(); });
    if (!d.open) d.showModal();
    document.documentElement.classList.add('dlg-open');
  }
  function wireDialog(d) {
    d.addEventListener('click', function (e) {
      if (e.target === d && outside(d, e)) d.close();
      var c = e.target.closest ? e.target.closest('[data-close]') : null;
      if (c) d.close();
    });
    d.addEventListener('close', function () {
      if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove('dlg-open');
    });
  }
  function getAppHref() {
    var ua = global.navigator.userAgent || '';
    var ios = /iPhone|iPad|iPod/i.test(ua) || (global.navigator.platform === 'MacIntel' && global.navigator.maxTouchPoints > 1);
    return /Android/i.test(ua) ? 'https://play.google.com/store/apps/details?id=com.rrt.sos'
      : ios ? 'https://apps.apple.com/in/app/rapid-response/id6758672498' : '/#get-app';
  }
  function bindDark() {
    if (darkBound) return;
    darkBound = true;
    var page = document.body.getAttribute('data-page') || '';
    // The seller's name wherever the page says who sells (it follows the admin's store switch).
    var name = storeName();
    document.querySelectorAll('.rr-store').forEach(function (el) {
      el.textContent = /^[A-Z]/.test(el.textContent) ? name.charAt(0).toUpperCase() + name.slice(1) : name;
    });
    // The breadcrumb on a product page ends with the product's name, once it has loaded.
    var here = document.getElementById('crumbHere');
    if (here && page === 'product') {
      var t = document.querySelector('title');
      var put = function () { var n = document.title.split(' \u00b7 ')[0].trim(); if (n && !/^The RRT Shop/.test(n)) here.textContent = n; };
      put();
      if (t && global.MutationObserver) new global.MutationObserver(put).observe(t, { childList: true, characterData: true, subtree: true });
    }
    // Back to this page from the browser's memory (Back from a product page opened from
    // "A closer look"): the page as it was, without the panel still open over it.
    global.addEventListener('pageshow', function (e) {
      if (e.persisted) document.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); });
    });
    // A narrow phone: a shorter hint, so the search box never shows half a word.
    if (global.innerWidth < 360) document.querySelectorAll('.search.find input').forEach(function (i) { i.placeholder = 'Search food, brands\u2026'; });
    var sup = S.vendor && S.vendor.support;
    document.querySelectorAll('a.rr-support').forEach(function (a) {
      if (sup && sup.email) a.href = 'mailto:' + sup.email;
      else if (sup && sup.phone) a.href = 'tel:' + sup.phone;
    });

    var menu = document.createElement('dialog');
    menu.id = 'menu-dialog'; menu.className = 'menu-dialog'; menu.setAttribute('aria-labelledby', 'menu-title');
    menu.innerHTML = '<div class="dialog-head"><h2 id="menu-title">Rapid Response</h2>' +
      '<button type="button" class="close" data-close aria-label="Close navigation">' + icon('close') + '</button></div>' +
      '<nav class="menu-links" aria-label="Main navigation"><a href="/">Home</a>' +
      '<a href="/shop"' + (page === 'shop' ? ' aria-current="page"' : '') + ' id="menu-shop">The shop</a>' +
      '<a href="/talk-to-a-vet">Talk to a vet</a><a href="' + getAppHref() + '">Get the app</a></nav>' +
      '<p class="menu-note">Good humans. Greater together.</p>';
    document.body.appendChild(menu);
    wireDialog(menu);
    menu.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) menu.close(); });
    var mb = document.querySelector('.menu-button');
    if (mb) mb.addEventListener('click', function () { showDialog(menu); });

    bagDlg = document.createElement('dialog');
    bagDlg.id = 'bag-dialog'; bagDlg.className = 'bag-dialog'; bagDlg.setAttribute('aria-labelledby', 'bag-title');
    bagDlg.innerHTML = '<div class="dialog-head"><a class="bag-page" href="/shop/cart">Go to bag page</a>' +
      '<button type="button" class="close" data-close aria-label="Close bag">' + icon('close') + '</button>' +
      '<h2 id="bag-title">Bag<span class="bag-n" id="bag-n"></span></h2></div>' +
      '<div id="bag-items" class="bag-items"></div>' +
      '<div id="bag-footer" class="bag-footer" hidden><div class="subtotal"><span>Subtotal</span><strong id="subtotal"></strong></div>' +
      '<p>You\u2019ll complete your order with ' + esc(name) + '. Final prices, availability and delivery are confirmed there.</p>' +
      '<a id="checkout-go" class="primary" href="/shop/cart?go=1"><span>Checkout with ' + esc(name) + '</span> ' + icon('arrow') + '</a></div>';
    document.body.appendChild(bagDlg);
    wireDialog(bagDlg);
    bagDlg.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.hasAttribute('data-qty')) {
        var vid = parseInt(b.getAttribute('data-qty'), 10);
        var line = S.cart().lines.filter(function (l) { return l.variantId === vid; })[0];
        if (!line) return;
        var next = line.qty + parseInt(b.getAttribute('data-change'), 10);
        if (next > line.qty && next > S.qtyCap(line)) { toast('The seller allows max ' + S.qtyCap(line) + ' of this per order'); return; }
        S.setQuantity(vid, next);
      } else if (b.hasAttribute('data-remove')) {
        S.remove(parseInt(b.getAttribute('data-remove'), 10));
      } else if (b.hasAttribute('data-browse')) {
        bagDlg.close();
        if (page === 'shop') { var sh = document.getElementById('shelves'); if (sh) sh.scrollIntoView({ behavior: 'smooth' }); }
        else global.location.href = '/shop#shelves';
      }
    });
    var bb = document.getElementById('bag-button');
    if (bb && page !== 'cart') bb.addEventListener('click', function (e) {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      paintBag(true);
      showDialog(bagDlg);
    });
  }
  /* One line of the bag, boxed (owner, 18 Dec 2026): the photo on its sand tile on the
   * left; the name, the size and the out-of-stock note; along the bottom "Qty - n +" and
   * the line's total; a cross in the top corner takes it out. */
  function bagItemHtml(l) {
    var v = l.variantTitle && l.variantTitle.trim().toLowerCase() !== 'default title' ? l.variantTitle : '';
    var cap = S.qtyCap(l);
    return '<article class="bag-item" data-vid="' + l.variantId + '">' +
      '<span class="bag-shot">' + (l.imageUrl ? '<img src="' + esc(S.sizedImage(l.imageUrl, 320)) + '" alt="' + esc(l.title) + '">' : '<span class="no-shot" aria-hidden="true"></span>') + '</span>' +
      '<div class="bag-info"><h3>' + esc(l.title) + '</h3>' +
      '<p class="bag-var">' + (v ? esc(v) + ' \u00b7 ' : '') + esc(S.money(l.pricePaise)) + (l.qty > 1 ? ' each' : '') + '</p>' +
      (l.available ? '' : '<p class="oos">Out of stock with the seller, not sent to checkout</p>') +
      '<div class="bag-row"><div class="bag-qty"><span aria-hidden="true">Qty:</span><div class="quantity">' +
      '<button type="button" data-qty="' + l.variantId + '" data-change="-1" aria-label="Decrease ' + esc(l.title) + ' quantity">\u2212</button>' +
      '<span>' + l.qty + '</span>' +
      '<button type="button" data-qty="' + l.variantId + '" data-change="1" aria-label="Increase ' + esc(l.title) + ' quantity"' + (l.qty >= cap ? ' disabled' : '') + '>+</button></div></div>' +
      '<b class="bag-line-total">' + (l.available ? esc(S.money(l.pricePaise * l.qty)) : '-') + '</b></div></div>' +
      '<button type="button" class="remove" data-remove="' + l.variantId + '" aria-label="Remove ' + esc(l.title) + '">' + icon('close') + '</button></article>';
  }
  /* Only the line that changed is redrawn: a tap on + rewrites that one
   * row, the others - and their pictures - stay exactly as they are. With
   * many lines in the bag, rebuilding every row (and re-decoding every
   * photo) on each tap is work a slow phone feels. */
  var bagDrawn = {};
  function paintBag(force, snapshot) {
    if (!bagDlg || (!force && !bagDlg.open)) return;
    var st = snapshot || S.cart(), lines = st.lines;
    var items = bagDlg.querySelector('#bag-items');
    bagDlg.querySelector('#bag-footer').hidden = !lines.length;
    if (!lines.length) {
      bagDrawn = {};
      items.innerHTML = '<div class="bag-empty">' + icon('bag') + '<h3>A little care<br>starts here.</h3><p>Find something for the ones you look after.</p>' +
        '<button type="button" class="underlink" data-browse>Explore the shelves ' + icon('arrow') + '</button></div>';
    } else {
      // Reuse unchanged rows and their images, even on removal or insertion.
      var wanted = {}, nextDrawn = {};
      lines.forEach(function (l) { wanted[l.variantId] = true; });
      Array.prototype.slice.call(items.children).forEach(function (el) {
        if (!wanted[el.getAttribute('data-vid')]) items.removeChild(el);
      });
      lines.forEach(function (l, i) {
        var id = String(l.variantId), el = items.children[i];
        var sig = nextDrawn[id] = JSON.stringify(l);
        if (!el || el.getAttribute('data-vid') !== id) {
          var existing = items.querySelector('[data-vid="' + id + '"]');
          if (existing) items.insertBefore(existing, el || null);
          else {
            if (el) el.insertAdjacentHTML('beforebegin', bagItemHtml(l));
            else items.insertAdjacentHTML('beforeend', bagItemHtml(l));
            return;
          }
        }
        if (bagDrawn[id] === sig) return;
        el = items.children[i];
        var at = el.contains(document.activeElement) && document.activeElement.getAttribute('data-change');
        el.outerHTML = bagItemHtml(l);
        if (at) { var b = items.children[i].querySelector('[data-change="' + at + '"]'); if (b && !b.disabled) b.focus({ preventScroll: true }); }
      });
      bagDrawn = nextDrawn;
    }
    var sub = bagDlg.querySelector('#subtotal');
    var bagN = bagDlg.querySelector('#bag-n'), nNow = st.count;
    if (bagN) bagN.textContent = nNow ? '[' + nNow + ']' : '';
    if (sub) sub.textContent = S.money(st.subtotalPaise);
  }

  /* ========================================================== PUBLIC API */
  /** The admin store switches, honoured on every page. `flags.store` false
   *  closes the shop: an overlay explains it and buying is blocked. This
   *  reads RRTStoreConfig (assets/rrt-store-config.js), which live-subscribes
   *  to the same Firestore document the app reads, so an admin flip reaches
   *  open web pages within seconds. Absent config = open, per the app's
   *  defaults, so a config outage never takes the shop down. */
  function storeGate(opts) {
    opts = opts || {};
    var cfg = global.RRTStoreConfig;
    if (!cfg) { if (opts.onOpen) opts.onOpen(); return; }

    var overlay = null;
    function close(message) {
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'store-closed';
        overlay.innerHTML =
          '<div class="store-closed-card">' +
          '<div class="store-closed-mark">' + PAW + '</div>' +
          '<strong>The shop is closed right now</strong>' +
          '<span class="store-closed-msg"></span>' +
          '<a class="store-closed-home" href="/">Back to Rapid Response</a>' +
          '</div>';
        document.body.appendChild(overlay);
      }
      var msg = overlay.querySelector('.store-closed-msg');
      msg.textContent = message ||
        'We are between updates with our partner store. Please check back shortly.';
      overlay.hidden = false;
    }
    function open() {
      if (overlay) overlay.hidden = true;
    }

    cfg.subscribe(function (s) {
      if (!s.ready) return;              // stay as-is until the first read lands
      if (s.storeOpen) { open(); if (opts.onOpen) opts.onOpen(s); }
      else {
        // Closed by the admin (flags.store false): the shop is withdrawn from
        // the site, as its tab is from the app, so a visit here goes home
        // (replace: Back does not return to it). The card is only a fallback
        // for the moment the navigation takes.
        close(s.closedMessage);
        if (opts.onClosed) opts.onClosed(s);
        try { global.location.replace('/'); } catch (e) { /* stay on the card */ }
      }
    });
  }

  /** Whether the admin's veg-only switch is on (the live value, or as last
   *  read on this device until the live read lands). */
  function vegOnlyNow() {
    var cfg = global.RRTStoreConfig;
    return cfg ? cfg.get().vegOnly === true : S.vegOnly();
  }

  /** Whether the admin chose the simplified display (flags.store_simple):
   *  the live value, or as last read on this device until it lands. */
  function simpleNow() {
    var cfg = global.RRTStoreConfig;
    if (S.liveOn && S.liveOn()) return false;
    return cfg ? cfg.get().simple === true : (S.simpleOn() && !S.filtersOn());
  }

  /** Whether the admin chose the Filters display (flags.store_filters). */
  function filtersNow() {
    var cfg = global.RRTStoreConfig;
    if (S.liveOn && S.liveOn()) return false;
    return cfg ? cfg.get().filters === true : S.filtersOn();
  }

  /** Whether the Supertails display is showing (flags.store_live, and this store has its own
   *  menu): the store's own shelves, as on its own site. Read at page load, like the others. */
  function liveNow() { return !!(S.liveOn && S.liveOn()); }

  /** The shopper's "In stock only" switch (the current display's, beside the
   *  sort on /shop; remembered on this device). */
  function stockOnlyNow() {
    if (simpleNow() || filtersNow()) return false;
    try { return global.localStorage.getItem('rrt_shop_in_stock') === '1'; } catch (e) { return false; }
  }

  /** Whether checkout may proceed right now (shop open). Buttons call this at
   *  press time so a mid-session close is respected. */
  function storeOpenNow() {
    var cfg = global.RRTStoreConfig;
    if (!cfg) return true;
    return cfg.get().storeOpen !== false;
  }

  global.RRTUI = {
    /** What the page is doing now, for the black box's "page-lost" note. */
    doing: setDoing,
    tile: tile,
    repaintActions: repaintActions,
    bindTiles: bindTiles,
    openQuickAdd: openQuickAdd,
    bindHeader: bindHeader,
    toast: toast,
    storeGate: storeGate,
    storeOpenNow: storeOpenNow,
    safeMode: safeMode,
    vegOnlyNow: vegOnlyNow,
    simpleNow: simpleNow,
    filtersNow: filtersNow,
    liveNow: liveNow,
    stockOnlyNow: stockOnlyNow,
    registry: registry,
    diag: function () { try { return JSON.parse(global.localStorage.getItem(DIAG_KEY) || '[]'); } catch (e) { return []; } }
  };
  /* END PUBLIC API */
})(window);

/* The shop page's reference chrome (owner, 19 Dec 2026: "i need the whole acme range html theme
 * applied"): SEARCH opens the search bar under the top bar; FILTER opens the panel of columns
 * (shelf, aisle, brand, show, sort) with CLEAR and CLOSE; the pet guide's tabs and its
 * [ open ] / [ x ] toggle. Every control is the shop's own (ids unchanged); this only moves
 * them into the reference's places. */
(function () {
  'use strict';
  var root = document.documentElement;
  function ready(f) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', f); else f(); }
  ready(function () {
    var page = document.body && document.body.getAttribute('data-page');
    // SEARCH: on the shop page it opens the bar; elsewhere the link goes to /shop#search.
    var form = document.getElementById('search');
    document.querySelectorAll('.ac-search-link').forEach(function (a) {
      if (!form) return;
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var open = !root.classList.contains('ac-search-open');
        root.classList.toggle('ac-search-open', open);
        if (open) { var i = form.querySelector('input'); if (i) i.focus(); }
      });
    });
    if (form) {
      var q = '';
      try { q = new URLSearchParams(location.search).get('q') || ''; } catch (e) { q = ''; }
      if (location.hash === '#search' || q) root.classList.add('ac-search-open');
      if (q) { var inp = form.querySelector('input'); if (inp && !inp.value) inp.value = q; }
      if (location.hash === '#search') setTimeout(function () { var i = form.querySelector('input'); if (i) i.focus(); }, 0);
    }
    if (page === 'product') {
      // The bar at the foot, as the reference's: the name at the left, the price on the button.
      var ttl = document.getElementById('title'), bn = document.getElementById('acBarName'), pr = document.getElementById('priceRow'), addB = document.getElementById('add');
      var sync = function () {
        if (ttl && bn && bn.textContent !== ttl.textContent) bn.textContent = ttl.textContent;
        var price = pr && pr.firstChild && pr.firstChild.nodeType === 3 ? pr.firstChild.nodeValue.trim() : '';
        if (addB && addB.getAttribute('data-price') !== price) addB.setAttribute('data-price', price);
      };
      sync();
      if (typeof MutationObserver === 'function') [ttl, pr].forEach(function (el) { if (el) new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true }); });
    }
    if (page !== 'shop') return;

    // FILTER
    var btn = document.getElementById('acFilter'), close = document.getElementById('acClose'), clear = document.getElementById('acClear');
    var box = document.getElementById('acFilters');
    function setOpen(on) {
      root.classList.toggle('ac-fopen', on);
      if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    }
    if (btn) btn.addEventListener('click', function () { setOpen(!root.classList.contains('ac-fopen')); });
    if (close) close.addEventListener('click', function () { setOpen(false); if (btn) btn.focus(); });
    // The Filters dialog (the With filters display) takes over from the panel: close the panel under it.
    var fbtn = document.getElementById('filtersBtn');
    if (fbtn) fbtn.addEventListener('click', function () { setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (root.classList.contains('ac-fopen')) { setOpen(false); if (btn) btn.focus(); }
      else if (root.classList.contains('ac-search-open') && form && form.contains(document.activeElement)) root.classList.remove('ac-search-open');
    });
    document.addEventListener('click', function (e) {
      if (root.classList.contains('ac-fopen') && box && !box.contains(e.target) && !(e.target.closest && e.target.closest('dialog'))) setOpen(false);
    });
    if (clear) clear.addEventListener('click', function () {
      try { localStorage.removeItem('rrt_shop_in_stock'); } catch (e) { /* private */ }
    });
    // The column headings follow what each row holds (the simplified display lists animals, then categories).
    var NAMES = { 'Product categories': 'Shelf', 'Aisles': 'Aisle', 'Brands': 'Brand', 'Animals': 'Animal', 'Categories': 'Category' };
    function applied() {
      var n = 0, p;
      try { p = new URLSearchParams(location.search); } catch (e) { p = null; }
      if (p) ['shelf', 'a', 'brand', 'for', 'show'].forEach(function (k) { if (p.get(k)) n++; });
      var st = document.getElementById('stockOnly'), sb = document.getElementById('stockBtn');
      if (st && st.checked && sb && !sb.hidden) n++;
      var so = document.getElementById('sort');
      if (so && so.value && so.value !== 'featured') n++;
      var fb = document.getElementById('filtersN');
      if (fb && !fb.hidden) n += Number(fb.textContent) || 0;
      var out = document.getElementById('acApplied');
      // Only write what changed: the panel is watched for changes, and a write it did not need
      // would wake the watcher again, for ever.
      var txt = n ? '[' + n + ']' : '';
      if (out && out.textContent !== txt) out.textContent = txt;
      if (clear && clear.classList.contains('on') !== n > 0) clear.classList.toggle('on', n > 0);
      document.querySelectorAll('#acFilters .ac-gh[data-for]').forEach(function (h) {
        var bar = document.getElementById(h.getAttribute('data-for'));
        var label = bar && NAMES[bar.getAttribute('aria-label')];
        if (label && h.textContent !== '[ ' + label + ' ]') h.textContent = '[ ' + label + ' ]';
      });
    }
    applied();
    ['stockOnly', 'sort'].forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('change', applied); });
    if (global_MO()) new MutationObserver(applied).observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label', 'hidden'] });
    function global_MO() { return box && typeof MutationObserver === 'function'; }

    // PET GUIDE: open on a computer, a closed bar on a phone; the tabs switch the copy.
    var head = document.getElementById('acGuideHead'), guide = document.getElementById('acGuide');
    if (head && guide) {
      var phone = window.matchMedia && window.matchMedia('(max-width: 749px)').matches;
      var shut = false;
      try { shut = sessionStorage.getItem('rr_guide') === 'closed'; } catch (e) { shut = false; }
      head.setAttribute('aria-expanded', (phone || shut) ? 'false' : 'true');
      head.addEventListener('click', function () {
        var open = head.getAttribute('aria-expanded') !== 'true';
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        try { sessionStorage.setItem('rr_guide', open ? 'open' : 'closed'); } catch (e) { /* private */ }
      });
      // A pick shows that animal's things (owner, 19 Dec 2026: "that dog, cat guide isnt working":
      // it only changed the tip). It runs the seller's own search, so it works with every partner
      // store and every display; the tab stays chosen on the page it lands on.
      function pick(k) {
        guide.querySelectorAll('.ac-gtab').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-k') === k ? 'true' : 'false'); });
        guide.querySelectorAll('[data-k]:not(.ac-gtab)').forEach(function (el) { el.classList.toggle('on', el.getAttribute('data-k') === k); });
      }
      function syncAnimal() {
      var qNow = '';
      try { qNow = (new URLSearchParams(location.search).get('q') || '').toLowerCase(); } catch (e) { qNow = ''; }
      var chosen = '';
      ['kitten', 'puppy', 'cat', 'dog'].forEach(function (k) { if (!chosen && new RegExp('(^|\\s)' + k + '(\\s|$)').test(qNow)) chosen = k; });
      if (chosen) pick(chosen);
      }
      syncAnimal();
      window.addEventListener('rrt:search-change', syncAnimal);
      guide.addEventListener('click', function (e) {
        var t = e.target.closest && e.target.closest('.ac-gtab');
        if (!t) return;
        var k = t.getAttribute('data-k');
        pick(k);
        try { sessionStorage.setItem('rr_guide', 'open'); } catch (err) { /* private */ }
        if (form && form.runSearch) form.runSearch(k);
        else location.href = '/shop?q=' + encodeURIComponent(k);
      });
    }
  });
})();
