/* The site's two themes: dark (the new look) and white (assets/rr-light.css).
   The choice is kept on this device (localStorage rr-look) and set before the first
   paint by the line in each page's head (chrome.py LOOK_EARLY). Any button with
   data-look-switch turns it; pages that draw their own colours (the network map)
   hear the "rr-look" event. */
(function () {
  var root = document.documentElement;
  function light() { return root.getAttribute('data-look') === 'light'; }
  function label() {
    var hi = (root.lang || '').indexOf('hi') === 0;
    var on = light();
    document.querySelectorAll('[data-look-switch]').forEach(function (b) {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      var t = on ? (hi ? 'डार्क थीम पर जाएँ' : 'Switch to the dark theme') : (hi ? 'सफ़ेद थीम पर जाएँ' : 'Switch to the white theme');
      b.setAttribute('aria-label', t); b.title = t;
    });
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', on ? '#ffffff' : '#050a0e');
  }
  function set(on) {
    if (on) root.setAttribute('data-look', 'light'); else root.removeAttribute('data-look');
    try { localStorage.setItem('rr-look', on ? 'light' : 'dark'); } catch (e) {}
    label();
    try { window.dispatchEvent(new CustomEvent('rr-look', { detail: { light: on } })); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-look-switch]');
    if (!b) return;
    e.preventDefault();
    set(!light());
  });
  window.RRLook = { light: light, set: set };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', label); else label();
})();
