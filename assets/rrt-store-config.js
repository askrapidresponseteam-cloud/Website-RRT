/* ============================================================================
 * RRT STORE CONFIG  -  the web half of the app's store switches
 * ----------------------------------------------------------------------------
 * The RRT mobile app reads two admin-controlled switches from Firestore
 * (project rrt-new-backend, document app_config/flags):
 *
 *     flags.store            true  = the shop is open
 *                            false = the shop is withdrawn (app hides the tab)
 *     flags.store_veg_only   true  = hide products naming an animal ingredient
 *     flags.store_simple     true  = the simplified display: browse by animal
 *                                    and category only, sold out hidden, no
 *                                    price sort (false = as before)
 *     flags.store_filters    true  = the Filters display: as before, plus a
 *                                    panel of the store's own filters (wins
 *                                    over store_simple)
 *     flags.store_live       true  = the Supertails display: the store's own
 *                                    menu and order, as on its own site (wins
 *                                    over both; app_config/store_live holds
 *                                    the menu the backend read from the site)
 *
 * This file makes rapid-response.in read the SAME document, so one flip in the
 * admin panel governs the app and the website together. It is deliberately
 * tiny and dependency-light: the Firebase compat SDK (already a CDN script),
 * one document read, one live subscription.
 *
 * SECURITY: the config below is the project's PUBLIC web config (an apiKey
 * here is not a secret - it identifies the project, it does not grant access).
 * Real protection is Firestore rules, which the app relies on too: clients may
 * READ app_config/flags and app_config/text, and may WRITE nothing. The admin
 * panel writes flags behind Firebase Auth. This file only ever reads.
 *
 * FAIL-SAFE: if Firebase is unreachable, the document is missing, or the field
 * is absent, the shop stays OPEN with the vendor's full range - exactly the
 * app's compiled defaults (flags.store default true, store_veg_only false).
 * A config outage must never take the shop down or silently filter it.
 * ==========================================================================*/
(function (global) {
  'use strict';

  var PROJECT = 'rrt-new-backend';
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyAJBTF9xCIgl27yaf72DPug9nLdG-KddGs',
    authDomain: 'rrt-new-backend.firebaseapp.com',
    projectId: 'rrt-new-backend',
    storageBucket: 'rrt-new-backend.firebasestorage.app',
    messagingSenderId: '854343594593',
    appId: '1:854343594593:web:ff6e8722fbd00607377020'
  };

  // The app's compiled defaults (backend/functions/config/schema.js). Used
  // verbatim whenever Firestore has nothing to say.
  var DEFAULTS = { storeOpen: true, vegOnly: false, simple: false, filters: false, live: false, closedMessage: '' };

  /* The veg-only switch as last read on this device (the key rrt-shop.js
   * reads too), so a shop page opens already filtered instead of showing the
   * full range for the moment the live read takes. `ready` stays false until
   * Firestore has answered. */
  var VEG_KEY = 'rrt_store_veg_only';
  function lastVegOnly() {
    try { return global.localStorage.getItem(VEG_KEY) === 'true'; } catch (e) { return DEFAULTS.vegOnly; }
  }
  function rememberVegOnly(v) {
    try { global.localStorage.setItem(VEG_KEY, v ? 'true' : 'false'); } catch (e) { /* private mode */ }
  }

  /* The display style as last read on this device (the key rrt-shop.js reads
   * too), so a shop page opens in the right style. */
  var SIMPLE_KEY = 'rrt_store_simple';
  function lastSimple() {
    try { return global.localStorage.getItem(SIMPLE_KEY) === 'true'; } catch (e) { return DEFAULTS.simple; }
  }
  function rememberSimple(v) {
    try { global.localStorage.setItem(SIMPLE_KEY, v ? 'true' : 'false'); } catch (e) { /* private mode */ }
  }
  var FILTERS_KEY = 'rrt_store_filters';
  function lastFilters() {
    try { return global.localStorage.getItem(FILTERS_KEY) === 'true'; } catch (e) { return DEFAULTS.filters; }
  }
  function rememberFilters(v) {
    try { global.localStorage.setItem(FILTERS_KEY, v ? 'true' : 'false'); } catch (e) { /* private mode */ }
  }

  var LIVE_KEY = 'rrt_store_live';
  function lastLive() {
    try { return global.localStorage.getItem(LIVE_KEY) === 'true'; } catch (e) { return DEFAULTS.live; }
  }
  function rememberLive(v) {
    try { global.localStorage.setItem(LIVE_KEY, v ? 'true' : 'false'); } catch (e) { /* private mode */ }
  }

  /** Keeps [v]; true when it is not what was kept before (a first read of the default is no change). */
  function remember(key, v) {
    try {
      var was = global.localStorage.getItem(key);
      global.localStorage.setItem(key, v);
      return was !== v && !(was === null && (v === 'retail' || v === ''));
    } catch (e) { return false; }
  }

  var state = {
    live: lastLive(),
    ready: false,
    storeOpen: DEFAULTS.storeOpen,
    vegOnly: lastVegOnly(),
    simple: lastSimple(),
    filters: lastFilters(),
    closedMessage: DEFAULTS.closedMessage
  };
  var listeners = [];

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](snapshot()); } catch (e) { /* a bad listener must not break the rest */ }
    }
  }

  function snapshot() {
    return {
      ready: state.ready,
      storeOpen: state.storeOpen,
      vegOnly: state.vegOnly,
      simple: state.simple && !state.filters && !state.live,
      filters: state.filters && !state.live,
      live: state.live,
      closedMessage: state.closedMessage
    };
  }

  /** Read the two flags out of an app_config/flags document. The backend
   *  stores each flag VERBATIM as a top-level field whose name contains a
   *  dot ("flags.store"); that is the one shape the app reads, so it is the
   *  only shape honoured here. A nested {flags:{store}} map is deliberately
   *  ignored: it can only come from a mis-shaped client write, and honouring
   *  it once closed the website while the app stayed open. */
  function applyDoc(data) {
    data = data || {};
    function field(flat, fallback) {
      return typeof data[flat] === 'boolean' ? data[flat] : fallback;
    }
    state.storeOpen = field('flags.store', DEFAULTS.storeOpen);
    state.vegOnly = field('flags.store_veg_only', DEFAULTS.vegOnly);
    rememberVegOnly(state.vegOnly);
    state.simple = field('flags.store_simple', DEFAULTS.simple);
    rememberSimple(state.simple);
    // Filters wins when both are on (the console sets one at a time).
    state.filters = field('flags.store_filters', DEFAULTS.filters);
    rememberFilters(state.filters);
    // The Supertails display wins over both (the console sets one style at a time).
    state.live = field('flags.store_live', DEFAULTS.live);
    rememberLive(state.live);
    // Which feed records the shop lists, and the order it opens in (admin, Store page). Read by
    // rrt-shop.js and the shop page; a change of records redraws an open shop page.
    var records = field('flags.store_records_all', false) ? 'all' : field('flags.store_records_excluded', false) ? 'excluded' : 'retail';
    var sort = field('flags.store_sort_low', false) ? 'priceLow' : field('flags.store_sort_high', false) ? 'priceHigh' : '';
    var moved = remember('rrt_store_records', records);
    moved = remember('rrt_store_sort', sort) || moved;
    if (moved && state.ready) { try { global.dispatchEvent(new global.Event('rrt:records')); } catch (e) { /* old browser */ } }
    // Optional human message shown when the shop is closed. Text lives in
    // app_config/text in the app's scheme; we accept it here too if present.
    var msg = data['text.store_closed'];
    if (data.text && typeof data.text.store_closed === 'string') msg = data.text.store_closed;
    state.closedMessage = typeof msg === 'string' ? msg : DEFAULTS.closedMessage;
    state.ready = true;
    emit();
  }

  function begin() {
    if (!global.firebase || !global.firebase.firestore) {
      // SDK absent: run on defaults, mark ready so pages don't wait forever.
      state.ready = true;
      emit();
      return;
    }
    var app;
    try {
      app = global.firebase.apps && global.firebase.apps.length
        ? global.firebase.app()
        : global.firebase.initializeApp(FIREBASE_CONFIG);
      // If an unrelated app was already initialised (e.g. the report system),
      // stand up our own named app so we read the right project.
      if (app.options && app.options.projectId !== PROJECT) {
        app = global.firebase.initializeApp(FIREBASE_CONFIG, 'rrtStore');
      }
    } catch (e) {
      try { app = global.firebase.initializeApp(FIREBASE_CONFIG, 'rrtStore'); }
      catch (e2) { state.ready = true; emit(); return; }
    }

    var db;
    try { db = global.firebase.firestore(app); }
    catch (e) { state.ready = true; emit(); return; }

    // The partner store the backend has published (store_config.js). Kept in
    // localStorage for rrt-shop.js, which reads it synchronously at load. When
    // it differs from the store this page is running on, reload once so the
    // page, the app and every other tab use the same store.
    db.collection('app_config').doc('store').onSnapshot(function (snap) {
      var d = snap && snap.exists ? snap.data() : null;
      if (!d || d.schemaVersion !== 1 || !d.active || typeof d.active.id !== 'string') return;
      try {
        global.localStorage.setItem('rrt_store_active_v1', JSON.stringify({
          configVersion: d.configVersion, active: d.active, at: Date.now()
        }));
      } catch (e) { /* private mode: the bundle default keeps working */ }
      var using = global.RRTShop && global.RRTShop.vendor && global.RRTShop.vendor.key;
      var guard = 'rrt_store_reload_v' + d.configVersion;
      if (using && using !== d.active.id) {
        try {
          if (global.sessionStorage.getItem(guard)) return;  // never loop
          global.sessionStorage.setItem(guard, '1');
          global.sessionStorage.setItem('rrt_store_changed', '1');
        } catch (e) { return; }
        global.location.reload();
      }
    }, function () { /* offline or blocked: keep the stored or bundled store */ });

    // The partner store's own menu, as the backend last read it from the store's site
    // (store_live.js). Kept for rrt-shop.js, which reads it at load; the Supertails display
    // uses it (else the saved copy in rrt-store-live.js).
    db.collection('app_config').doc('store_live').onSnapshot(function (snap) {
      var d = snap && snap.exists ? snap.data() : null;
      if (!d || d.schemaVersion !== 1 || typeof d.store !== 'string' || !Array.isArray(d.shelves) || !d.shelves.length) return;
      try {
        global.localStorage.setItem('rrt_store_live_menu', JSON.stringify({ store: d.store, source: d.source, read_at: d.read_at || null, shelves: d.shelves }));
      } catch (e) { /* private mode: the saved copy keeps working */ }
    }, function () { /* offline or blocked: keep the stored or saved menu */ });

    // Partner-store coupon codes, each confirmed with the store's own Shopify within the last
    // hour (store_coupons.js). rrt-shop.js tries them on the buyer's own bag and shows a code
    // only if the store applies it there; it ignores this copy once it is 3 hours old.
    db.collection('app_config').doc('store_coupons').onSnapshot(function (snap) {
      // Offline, the SDK answers "no such document" from its empty cache: that is not news.
      if (snap && !snap.exists && snap.metadata && snap.metadata.fromCache) return;
      var d = snap && snap.exists ? snap.data() : null;
      try {
        if (!d || d.schemaVersion !== 1 || typeof d.checked_at !== 'number' || !d.stores) global.localStorage.removeItem('rrt_store_coupons');
        else global.localStorage.setItem('rrt_store_coupons', JSON.stringify({ schemaVersion: 1, checked_at: d.checked_at, stale_after_ms: d.stale_after_ms || null, stores: d.stores }));
      } catch (e) { /* private mode: no coupons shown */ }
      try { global.dispatchEvent(new global.Event('rrt:coupons')); } catch (e) { /* old browser */ }
    }, function () { /* offline or blocked: the stored copy ages out on its own */ });

    var ref = db.collection('app_config').doc('flags');
    // Live subscription: an admin flip reaches open web pages within seconds,
    // exactly as it reaches the app.
    ref.onSnapshot(function (snap) {
      // Offline or slow, the SDK first answers "no such document" from its empty
      // cache: that is not the admin's settings. Keep the last good state (veg-only,
      // the display) instead of resetting it to defaults.
      if (snap && !snap.exists && snap.metadata && snap.metadata.fromCache) { state.ready = true; emit(); return; }
      applyDoc(snap && snap.exists ? snap.data() : {});
    }, function () {
      // Permission or network error: hold the last good state, or defaults.
      state.ready = true; emit();
    });
  }

  var api = {
    /** Latest known store state (see snapshot()). Safe to read any time; the
     *  `ready` flag says whether it reflects Firestore yet or still defaults. */
    get: snapshot,
    /** Subscribe to changes. Fires immediately with the current state, then on
     *  every update. Returns an unsubscribe function. */
    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      fn(snapshot());
      return function () {
        var i = listeners.indexOf(fn);
        if (i !== -1) listeners.splice(i, 1);
      };
    },
    /** Resolves once the first Firestore read (or its failure) has landed, so a
     *  page can decide open/closed without a flash. Resolves to a snapshot. */
    whenReady: function () {
      return new Promise(function (resolve) {
        if (state.ready) return resolve(snapshot());
        var off = api.subscribe(function (s) {
          if (s.ready) { off(); resolve(s); }
        });
      });
    }
  };

  global.RRTStoreConfig = api;
  // The Firebase SDK (about 370 KB of script) is fetched after the page has been drawn,
  // not in the page's <head>, where it kept the whole page blank until it had arrived and
  // run (4 to 5 seconds on a slow phone connection). Until it answers, the page runs on the
  // settings last read (kept on this device), exactly as it does offline; an admin's
  // change still reaches an open page, a moment after it has drawn.
  var SDK = '/assets/vendor/firebase-10.14.1/';
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var el = global.document.createElement('script');
      el.src = src; el.async = false;
      el.onload = resolve; el.onerror = reject;
      global.document.head.appendChild(el);
    });
  }
  function start() {
    if (global.firebase && global.firebase.firestore) return begin();   // already on the page
    if (!global.document || !global.document.head) return begin();
    var go = function () {
      loadScript(SDK + 'firebase-app-compat.js')
        .then(function () { return loadScript(SDK + 'firebase-firestore-compat.js'); })
        .then(begin, function () { state.ready = true; emit(); });
    };
    if (global.document.readyState === 'complete') global.setTimeout(go, 0);
    else global.addEventListener('load', function () { global.setTimeout(go, 0); });
  }
  start();
})(typeof window !== 'undefined' ? window : this);
