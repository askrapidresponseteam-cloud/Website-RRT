/* The admin panel's shop switch (flags.store in Firestore app_config/flags, the same switch the
 * app reads) on every page of rapid-response.in. When the shop is off:
 *   - every way into it is hidden: the header's Shop link, the phone menu, the bag, any link
 *     to /shop (the rule below is added by this file, so it works on every page whatever its
 *     stylesheets, the homepage included);
 *   - the shop pages themselves go away: a visit to /shop, a product, the bag, saved or track
 *     goes to the homepage (replace, so Back does not return to it).
 * Only an explicit "off" does this. No answer, an error or a missing field keeps the shop as
 * this device last knew it (open, if it never heard otherwise): an outage never closes it.
 * Loaded in each page's <head> (small and blocking on purpose, so the links are hidden before
 * the first paint). The answer is kept on this device and asked again at most every
 * 3 minutes, and on every visit to a shop page. The document is public to read (Firestore
 * rules), so no sign-in is needed, and nothing is sent. */
(function () {
  'use strict';
  var KEY = 'rrt_store_open', AT = 'rrt_store_open_at', FRESH = 3 * 60 * 1000;
  var DOC = 'https://firestore.googleapis.com/v1/projects/rrt-new-backend/databases/(default)/documents/app_config/flags';
  var html = document.documentElement;
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  var path = location.pathname;
  var shopPage = /^\/shop(\/|$)/.test(path) || /^\/(shop|product|cart|saved|track)(\.html)?$/.test(path);

  var style = document.createElement('style');
  style.setAttribute('data-rr', 'shop-switch');
  style.textContent = 'html.rr-shop-off a[href="/shop"],html.rr-shop-off a[href^="/shop/"],html.rr-shop-off a[href^="/shop?"],' +
    'html.rr-shop-off a[href^="/shop#"],html.rr-shop-off .rr-chrome .rr-bag,html.rr-shop-off .rr-chrome .rr-opt,' +
    'html.rr-shop-off [data-shop-only]{display:none!important}';
  (document.head || html).appendChild(style);

  function leave() { try { location.replace('/'); } catch (e) { /* stay */ } }
  function apply(open) {
    html.classList.toggle('rr-shop-off', !open);
    set(KEY, open ? 'true' : 'false');
    set(AT, String(Date.now()));
    try { window.dispatchEvent(new CustomEvent('rr-shop', { detail: { open: open } })); } catch (e) { /* old browser */ }
    if (!open && shopPage) leave();
  }

  window.RRShopSwitch = { apply: apply };   // for tests
  var last = get(KEY), stale = Date.now() - (Number(get(AT)) || 0) > FRESH;
  if (last === 'false') {
    html.classList.add('rr-shop-off');
    if (shopPage && !stale) { leave(); return; }
  }
  if (!window.fetch || !(stale || shopPage)) return;
  fetch(DOC, { credentials: 'omit', cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !d.fields) return;
      var f = d.fields['flags.store'];
      apply(!(f && f.booleanValue === false));
    })
    .catch(function () { /* offline: keep what this device last knew */ });
})();
