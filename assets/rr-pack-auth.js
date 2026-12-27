/* Pack: signing in with Google, for /pack and /pack-admin. The Firebase files load
   only when someone signs in, or on a device where they already have. */
(function () {
  'use strict';
  var BASE = '/assets/vendor/firebase-10.14.1/', KEY = 'pack-in', loading = null;
  // Google's window says "to continue to rapid-response.in" (owner, 27 Dec 2026). The address must
  // also be on the Google web client: https://rapid-response.in/__/auth/handler. Anywhere else
  // (a preview address) keeps Firebase's own.
  var HOME = /^(www\.)?rapid-response\.in$/.test(location.hostname);
  var CONF = { apiKey: 'AIzaSyAJBTF9xCIgl27yaf72DPug9nLdG-KddGs', authDomain: HOME ? 'rapid-response.in' : 'rrt-new-backend.firebaseapp.com', projectId: 'rrt-new-backend', appId: '1:854343594593:web:ff6e8722fbd00607377020' };
  function script(src) { return new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { s.remove(); bad(new Error('load')); }; document.head.appendChild(s); }); }
  function mark(on) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  // Its own named app, so this never touches the anonymous sign-in other pages use.
  function ready() {
    if (window.PACK_TEST_TOKEN !== undefined) return Promise.resolve({ currentUser: window.PACK_TEST_TOKEN ? { getIdToken: function () { return Promise.resolve(window.PACK_TEST_TOKEN); } } : null });
    if (!loading) loading = script(BASE + 'firebase-app-compat.js').then(function () { return script(BASE + 'firebase-auth-compat.js'); }).then(function () {
      var a = window.firebase.initializeApp(CONF, 'pack').auth();
      return new Promise(function (ok) { var off = a.onAuthStateChanged(function () { off(); ok(a); }); });
    }).catch(function (e) { loading = null; throw e; });
    return loading;
  }
  window.PackAuth = {
    known: function () { try { return window.PACK_TEST_TOKEN !== undefined ? !!window.PACK_TEST_TOKEN : localStorage.getItem(KEY) === '1'; } catch (e) { return false; } },
    ready: ready,
    token: function () { return ready().then(function (a) { return a.currentUser ? a.currentUser.getIdToken() : null; }); },
    // Google refuses to sign people in inside other apps' built-in browsers.
    insideApp: function () { var u = navigator.userAgent || ''; return /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|Snapchat|LinkedInApp|; wv\)/.test(u); },
    // Call only after ready() has finished: a phone opens the Google window only straight from a tap.
    signIn: function () {
      if (window.PACK_TEST_SIGNIN) { window.PACK_TEST_TOKEN = window.PACK_TEST_SIGNIN; return Promise.resolve(); }
      var a = window.firebase.app('pack').auth(), g = new window.firebase.auth.GoogleAuthProvider();
      g.setCustomParameters({ prompt: 'select_account' });
      return a.signInWithPopup(g).then(function () { mark(true); });
    },
    signOut: function () { mark(false); if (window.PACK_TEST_TOKEN !== undefined) { window.PACK_TEST_TOKEN = null; return Promise.resolve(); } return ready().then(function (a) { return a.signOut(); }); },
    why: function (e) {
      var c = (e && e.code) || '';
      if (/popup-closed|cancelled-popup|user-cancelled/.test(c)) return '';
      if (/popup-blocked/.test(c)) return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
      if (/unauthorized-domain/.test(c)) return 'Sign-in is not switched on for this address yet. Please tell us at ask@rapid-response.in.';
      if (/network/.test(c) || (e && e.message === 'load')) return 'We could not reach Google. Check your connection and try again.';
      return 'Sign-in did not work. Please try again.';
    }
  };
})();
