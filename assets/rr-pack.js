/* Pack (rapid-response.in/pack). Talks only to /pack-api. Text from people is always
   escaped (esc) before it is drawn. */
(function () {
  'use strict';
  var A = window.PackAuth, API = '/pack-api/', $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var C = null, me = null, admin = false, posts = [], next = null, open = {}, asked = 0, places = [], fresh = 0, flagged = {};
  var S = { view: 'feed', tag: '', q: '', only: '', place: '', near: '', sort: 'latest', post: '' };
  var W = { city: '', photo: '', help: false, key: '' };
  var feed = $('#feed'), draft = $('#draft'), dialog = $('#dialog');
  var IC = {
    reply: '<path d="M4 4h16v12H10l-6 5z"/>', repost: '<path d="m16 3 4 4-4 4M20 7H5v5M8 21l-4-4 4-4M4 17h15v-5"/>', like: '<path d="M12 20.5 3.6 12a5.2 5.2 0 0 1 7.4-7.3l1 1 1-1A5.2 5.2 0 0 1 20.4 12z"/>',
    save: '<path d="M6 3h12v18l-6-4.5L6 21z"/>', share: '<path d="M12 15V3m-4.5 4L12 2.8 16.5 7M5 12v9h14v-9"/>', dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.5-7 8-7s8 2 8 7"/>'
  };
  var svg = function (n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; };
  var initials = function (n) { var w = String(n || '').trim().split(/\s+/); return esc((Array.from(w[0] || '')[0] || '') + (w.length > 1 ? Array.from(w[w.length - 1])[0] : '')); };
  var av = function (p) { return '<span class="pk-av ' + esc(p.color) + '" aria-hidden="true">' + initials(p.name) + '</span>'; };
  var badge = function (p) { return p.verified ? '<span class="pk-v">Verified</span>' : p.trusted ? '<span class="pk-v pk-t">Trusted</span>' : ''; };
  function ago(t) { var s = Math.max(0, (Date.now() - t) / 1000); if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + ' min'; if (s < 86400) return Math.floor(s / 3600) + ' h'; if (s < 604800) return Math.floor(s / 86400) + ' d'; return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
  var tt; function toast(m) { var t = $('#toast'); t.textContent = m; (dialog.open ? dialog : document.body).appendChild(t); void t.offsetWidth; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 3600); }

  // ---- What is Pack: the opening for someone new. The words come from the admin (Settings > What is Pack);
  // pack.html carries the same words, so they are there before this runs and if an older server lacks them. ----
  var intro = $('#intro'), later = '', passed = false, asked4 = false, exAt = 0, exT = 0, held = false;
  var calm = matchMedia('(prefers-reduced-motion:reduce)');
  var seenIntro = function () { try { return localStorage.getItem('pack-intro') === '1'; } catch (e) { return false; } };
  var bits = function (t) { return String(t || '').split('|').map(function (x) { return x.trim(); }); };
  var lines = function (t) { return String(t || '').split('\n').map(bits).filter(function (l) { return l[0] && l[1]; }); };
  var PIC = { feeder: 'A man with community dogs beside a road', cat: 'A kitten resting in someone\'s arms', friend: 'A woman petting a smiling community dog', hill: 'A woman and a dog on a green hill', porch: 'A black and tan dog resting on a doorstep' };
  var ICO = ['paw', 'help', 'home', 'camera', 'community', 'vet', 'alerts', 'location', 'legal', 'shop', 'phone', 'chats', 'gallery', 'inbox', 'report', 'search', 'profile', 'payment', 'lock', 'microphone'];
  function introWords() {
    if (C.introHook === undefined) return;
    var put = function (id, t) { var e = $('#' + id); if (e.textContent !== t) e.textContent = t; e.hidden = !t; };
    put('introHook', C.introHook); put('introText', C.introText); put('whatT', C.introHook);
    var a = bits(C.introPack), b = bits(C.introApp); put('packWhen', a[0] || ''); put('packWhat', a[1] || ''); put('appWhen', b[0] || ''); put('appWhat', b[1] || '');
    $('#introRows').innerHTML = lines(C.introRows).map(function (r) { return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>'; }).join(''); $('.pk-dif').hidden = !$('#introRows').innerHTML;
    var ex = [C.introEx1, C.introEx2, C.introEx3].map(bits).filter(function (e) { return e[1] && e[2]; });
    var t = ex.map(function (e, i) { return '<button type="button" data-ex="' + i + '" aria-pressed="' + (i === 0) + '">' + esc(e[1]) + '</button>'; }).join('');
    var h = ex.map(function (e, i) { var k = PIC[e[0]] ? e[0] : 'feeder'; return '<div class="pk-scene' + (i ? '' : ' on') + '"><div class="pk-pic"><img src="/assets/pack/scene-' + k + '.webp" alt="' + esc(PIC[k]) + '" width="720" height="900"></div><div class="pk-talk"><p class="pk-you"><b>You</b>' + esc(e[2]) + '</p>' + e.slice(3, 5).filter(Boolean).map(function (r) { var m = /^([^:]{1,24}):\s*(.+)$/.exec(r); return '<p><b>' + esc(m ? m[1] : 'Someone') + '</b>' + esc(m ? m[2] : r) + '</p>'; }).join('') + '</div></div>'; }).join('');
    var now = document.createElement('div'); now.innerHTML = t + h; // redraw only when the admin has changed them, so the scene never jumps
    if (now.textContent !== $('#showT').textContent + $('#scenes').textContent || $$('img', now).map(function (i) { return i.getAttribute('src'); }).join() !== $$('#scenes img').map(function (i) { return i.getAttribute('src'); }).join()) { $('#showT').innerHTML = t; $('#scenes').innerHTML = h; exAt = 0; }
    $('#show').hidden = !ex.length;
  }
  function scene(n) { exAt = n; $$('#showT button').forEach(function (b, i) { b.setAttribute('aria-pressed', String(i === n)); }); $$('#scenes .pk-scene').forEach(function (x, i) { x.classList.toggle('on', i === n); }); }
  // The examples move on by themselves; choosing one stops them there.
  function play() {
    clearTimeout(exT); $('#show').classList.toggle('held', held || calm.matches); if (held || calm.matches || intro.hidden) return;
    exT = setTimeout(function () { var n = $$('#scenes .pk-scene').length; if (n > 1 && !document.hidden) scene((exAt + 1) % n); play(); }, 7000);
  }
  function introShow() {
    var plain = S.view === 'feed' && !S.post && !S.tag && !S.q && !S.only && !S.place && !S.near;
    var on = plain && (!C || C.intro !== false) && (asked4 || (!me && !passed && !seenIntro() && !(C === null && A.known())));
    var was = !intro.hidden; intro.hidden = !on; $('#headName').hidden = on; $('#headFeed').hidden = !on; $('#what').hidden = on || !!me || S.view !== 'feed' || (C && C.intro === false); $('#head').classList.toggle('low', on || !$('#what').hidden);
    $$('.pk-small [data-what]').forEach(function (b) { b.hidden = !!(C && C.intro === false); });
    $$('[data-join]', intro).forEach(function (b) { b.hidden = !!me; }); if (on !== was || !exT) play();
  }
  function introAgain() { asked4 = true; held = false; if (dialog.open) dialog.close(); if (S.view !== 'feed' || S.post || S.tag || S.q || S.only || S.place || S.near) go({}); asked4 = true; introShow(); window.scrollTo(0, 0); }
  function introAway() { asked4 = false; passed = true; try { localStorage.setItem('pack-intro', '1'); } catch (e) { /* private mode */ } introShow(); window.scrollTo(0, 0); if (S.view === 'feed' && C && feed.getAttribute('aria-busy') === 'false') draw(); }
  // First-post ideas, while there is little to read. A tap opens the writer with the words in it.
  function starters() {
    var l = lines(C.starters); if (!l.length || C.posting === false) return '';
    return '<div class="pk-ideas">' + l.slice(0, 6).map(function (x) { return '<button type="button" class="pk-row" data-start="' + esc(x[1]) + '"><img class="pk-i" src="/assets/pack/' + (ICO.indexOf(x[0]) >= 0 ? x[0] : 'paw') + '.webp" alt="" width="72" height="72"><span><b>' + esc(x[1]) + '</b></span><em aria-hidden="true">+</em></button>'; }).join('') + '</div>';
  }
  function joined() { var l = later; later = ''; if (dialog.open) dialog.close(); asked4 = false; introShow(); window.scrollTo(0, 0); if (l) setTimeout(function () { writeOpen(l); }, 0); }

  // ---- the server --------------------------------------------------------------
  function call(method, path, data, signed) {
    return (signed || (C && C.membersOnly && me) ? A.token() : Promise.resolve(null)).then(function (tok) {
      var o = { method: method, headers: {} }, url = API + path;
      if (tok) o.headers.Authorization = 'Bearer ' + tok;
      if (method === 'GET') { var q = new URLSearchParams(); Object.keys(data || {}).forEach(function (k) { if (data[k]) q.set(k, data[k]); }); if (fresh > Date.now() - 60000) q.set('t', fresh); q = q.toString(); if (q) url += '?' + q; } else { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(data || {}); }
      return fetch(url, o);
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.ok) { if (method === 'POST' && path !== 'place') fresh = Date.now(); return b; }
        var e = new Error(b.message || 'Something went wrong. Please try again.'); e.code = b.error || ''; throw e;
      });
    }, function () { throw new Error('You seem to be offline. Check your connection and try again.'); });
  }
  function fail(e) { if (e.code === 'signin' || e.code === 'join') return join(); toast(e.message); }

  // ---- drawing -------------------------------------------------------------------
  function rich(t) {
    return esc(t).replace(/(@@?|#)([A-Za-z][A-Za-z0-9_]{1,23})/g, function (a, p, n) { return p === '#' ? '<button type="button" data-tag="' + n + '">' + a + '</button>' : '<button type="button" data-person="' + n + '">' + a + '</button>'; });
  }
  function by(p, extra) { return '<div class="pk-by">' + av(p) + '<div class="pk-by-t"><p><b>' + esc(p.name) + '</b>' + badge(p) + '</p><p class="pk-by-s">@' + esc(p.handle) + (p.role ? ' · ' + esc(p.role) : '') + (p.place ? ' · ' + esc(p.place) : '') + ' · ' + ago(p.at) + '</p></div>' + (extra || '') + '</div>'; }
  function act(p, k, label, n, on) { return '<button type="button" data-act="' + k + '"' + (on == null ? '' : ' aria-pressed="' + !!on + '"') + ' aria-label="' + label + (n ? ', ' + n : '') + '">' + svg(k) + (n ? '<span>' + n + '</span>' : '') + '</button>'; }
  var has = function (k, id) { return !!me && me[k].indexOf(id) >= 0; };
  function card(p) {
    var why = p.pinned && S.view === 'feed' && !S.post ? 'Pinned' : p.bumpedBy ? esc(p.bumpedBy) + ' reposted' : '';
    return '<article class="pk-post' + (p.cruel ? ' red' : '') + '" data-id="' + esc(p.id) + '">' + (why ? '<p class="pk-why">' + why + '</p>' : '') + by(p, '<button type="button" class="pk-dots" data-more aria-label="More about this post">' + svg('dots') + '</button>') +
      (p.cruel ? red(p) : '') + '<div class="pk-text">' + rich(p.body) + '</div>' + (p.photo ? '<img class="pk-photo" src="' + API + 'photo?id=' + esc(p.id) + '" alt="Photo from ' + esc(p.name) + '" loading="lazy">' : '') +
      (p.urgent ? (p.solved ? '<p class="pk-done">Sorted, thank you' + (p.helpers && p.helpers.length ? ' ' + p.helpers.map(function (h) { return '<button type="button" data-person="' + esc(h) + '">@' + esc(h) + '</button>'; }).join(' ') : '') + '</p>' : '<div class="pk-need"><p>Asking for help</p>' + (me && me.handle === p.handle ? '<button type="button" class="pk-btn" data-solve>Mark as sorted</button>' : '<button type="button" class="pk-btn" data-act="reply">I can help</button>') + '</div>') : '') +
      '<div class="pk-acts">' + act(p, 'reply', 'Replies', p.replies) + (p.cruel ? '' : act(p, 'repost', 'Repost', p.reposts, has('reposted', p.id)) + act(p, 'like', 'Like', p.likes, has('liked', p.id)) + act(p, 'save', 'Save', 0, has('saved', p.id)) + act(p, 'share', 'Share')) + '</div>' + thread(p) + '</article>';
  }
  function red(x, post) { return '<div class="pk-flag"><p>' + (me && me.handle === x.handle ? 'This reads as harm to an animal. Delete it, or it goes when 3 people flag it.' : 'This reads as harm to an animal.') + '</p>' + (me && me.handle === x.handle ? '' : '<button type="button" class="pk-btn pk-red" data-why="cruelty" data-quick data-id="' + esc(post || x.id) + '"' + (post ? ' data-reply="' + esc(x.id) + '"' : '') + (flagged[x.id] ? ' disabled>Flagged' : '>Flag') + '</button>') + '</div>'; }
  function reply(r, p) { return '<div class="pk-reply' + (r.cruel ? ' red' : '') + '" data-reply="' + esc(r.id) + '">' + by(r, '<button type="button" class="pk-dots" data-more aria-label="More about this reply">' + svg('dots') + '</button>') + (r.cruel ? red(r, p.id) : '') + '<div class="pk-text">' + rich(r.body) + '</div></div>'; }
  function thread(p) {
    var t = open[p.id]; if (!t) return '';
    if (!t.replies) return '<div class="pk-thread"><p class="pk-why">Loading replies</p></div>';
    var all = t.replies.filter(function (r) { return !hidden(r); }), kept = function (r) { return !r.folded || t.all || (me && me.handle === r.handle); }, rest = all.filter(function (r) { return !kept(r); }).length;
    return '<div class="pk-thread">' + all.filter(kept).map(function (r) { return reply(r, p); }).join('') + (rest ? '<button type="button" class="pk-unfold" data-unfold>Show ' + rest + (rest === 1 ? ' more reply' : ' more replies') + '</button>' : '') +
      (t.open === false ? '<p class="pk-why" style="margin:14px 0">Replies are closed on this post.</p>' : '<form class="pk-rf" data-rf><input maxlength="280" aria-label="Write a reply" placeholder="Write a reply" value="' + esc(t.text || '') + '"><button class="pk-btn">Reply</button></form>') + '</div>';
  }
  var hidden = function (p) { return !!me && (me.blocked || []).indexOf(p.handle) >= 0; };
  function redraw(p) {
    posts = posts.map(function (x) { return x.id === p.id ? Object.assign({}, x, p) : x; });
    var el = $('.pk-post[data-id="' + p.id + '"]'); if (!el) return;
    var at = document.activeElement, f = at && el.contains(at) ? (at.matches('[data-rf] input') ? '[data-rf] input' : at.dataset.act ? '.pk-acts [data-act=' + at.dataset.act + ']' : '') : '';
    el.outerHTML = card(posts.filter(function (x) { return x.id === p.id; })[0]);
    if (f) { var n = $('.pk-post[data-id="' + p.id + '"] ' + f); if (n) n.focus({ preventScroll: true }); }
  }
  function empty(h, t, btn) { return '<div class="pk-empty"><h2>' + h + '</h2><p>' + t + '</p>' + (btn || '') + '</div>'; }
  function draw() {
    var list = posts.filter(function (p) { return !hidden(p); }), note = '';
    var read = ''; try { read = localStorage.getItem('pack-note'); } catch (e) { /* private mode */ }
    if (S.view === 'feed' && !S.tag && !S.q && !S.only && !S.place && !S.near && !S.post && intro.hidden && C.welcome && read !== C.welcome) note = '<p class="pk-note">' + esc(C.welcome) + ' <button type="button" data-rules>House rules</button> <button type="button" data-gotit>Got it</button></p>';
    feed.innerHTML = note + (list.length ? list.map(card).join('') : S.view === 'saved' ? empty('Nothing saved yet', 'Tap the bookmark on a post to keep it here.') : S.q || S.tag || S.only || S.place || S.near ? empty('Nothing here yet', 'Be the first to post about this, or see everything.', '<button type="button" class="pk-btn pk-line" data-all>See all posts</button>') : empty('Say hello first', starters() ? 'Pick one and make it yours.' : 'This page is new. Your post can be the first one people see.', starters() ? '' : '<button type="button" class="pk-btn" data-write>Write a post</button>') + starters()) + (list.length && list.length < 4 && !next && S.view === 'feed' && !S.post && !S.tag && !S.q && !S.only && !S.place && !S.near && starters() ? '<h2 class="pk-h">Add yours</h2>' + starters() : '');
    $('#more').hidden = !next;
    feed.setAttribute('aria-busy', 'false');
  }
  function chrome() {
    introShow();
    var home = S.view === 'feed' && !S.post, t = '';
    if (S.view === 'saved') t = 'Saved'; else if (S.view === 'notices') t = 'Mentions'; else if (S.view === 'people') t = 'People'; else if (S.view === 'explore') t = 'Explore'; else if (S.post) t = 'Post'; else if (S.q) t = 'Results for ' + S.q; else if (S.tag) { var tp = C.topics.filter(function (x) { return x.tag.toLowerCase() === S.tag.toLowerCase(); })[0]; t = tp ? tp.label : '#' + S.tag; } else if (S.near) t = 'Near ' + S.near.split(',')[0]; else if (S.place) t = S.place;
    var bar = $('#title'); bar.hidden = !t; bar.innerHTML = t ? '<h2>' + esc(t) + '</h2>' + (S.view === 'feed' ? '<button type="button" data-all>All posts</button>' : '') : '';
    $('#bar').hidden = !home || !!S.q; $('#compose').hidden = !home; $('#topics').hidden = !home;
    $$('[data-view]').forEach(function (b) { if (b.dataset.view === S.view && !b.classList.contains('pk-ico')) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $$('#topics button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tag.toLowerCase() === S.tag.toLowerCase())); });
    $$('[data-only]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.only === (S.near ? 'near' : S.only))); });
    $('#sort').textContent = S.sort === 'top' ? 'Top' : 'Latest'; $('#region').textContent = S.place ? S.place.split(',')[0] : 'All India'; $('#filter').classList.toggle('on', S.sort === 'top' || !!S.place);
  }
  function load(more) {
    var n = ++asked, v = S.view; if (!more) { posts = []; next = null; $('#more').hidden = true; feed.setAttribute('aria-busy', 'true'); feed.innerHTML = '<div class="pk-load"></div><div class="pk-load"></div><div class="pk-load"></div>'; }
    chrome();
    var job;
    if (v === 'explore') return explore();
    if (v === 'people') job = call('GET', 'people').then(function (r) { if (n === asked) { feed.innerHTML = (r.people.length ? r.people.map(person).join('') : empty('No trusted people yet', 'Help someone and be the first.')) + (C.trust ? '<p class="pk-note"><button type="button" data-how>How trust works</button></p>' : ''); } });
    else if (v === 'notices') job = call('GET', 'notices', null, true).then(function (r) { if (n !== asked) return; if (me) { me.unread = 0; mine(); } feed.innerHTML = r.notices.length ? r.notices.map(function (x) { return '<button type="button" class="pk-row' + (x.fresh ? ' fresh' : '') + '" data-open="' + esc(x.postId) + '"><span><b>' + esc(x.by) + (x.kind === 'reply' ? ' replied to you' : x.kind === 'thanks' ? ' says you helped' : ' mentioned you') + '</b><small>' + esc(x.body) + '</small></span><em>' + ago(x.at) + '</em></button>'; }).join('') : empty('All quiet', 'Replies to you and posts that mention you show up here.'); });
    else if (v === 'saved') job = call('GET', 'saved', null, true).then(function (r) { if (n === asked) { posts = r.posts; draw(); } });
    else if (S.post) job = call('GET', 'post', { id: S.post }).then(function (r) { if (n === asked) { posts = [r.post]; open[r.post.id] = { replies: r.replies, open: r.open }; draw(); } });
    else job = call('GET', 'feed', { tag: S.tag, q: S.q, only: S.only, place: S.place, near: S.near, sort: S.sort === 'top' ? 'top' : '', after: more ? next : '' }).then(function (r) {
      if (n !== asked) return; var ids = posts.map(function (p) { return p.id; });
      posts = more ? posts.concat(r.posts.filter(function (p) { return ids.indexOf(p.id) < 0; })) : r.posts; next = r.next;
      if (!more) { places = r.places || []; counts(r.counts || {}); if (r.trending) { trends = r.trending; trendDraw(); } } draw();
    });
    return job.catch(function (e) {
      if (n !== asked) return; feed.setAttribute('aria-busy', 'false');
      if (more) { toast(e.message); return; }
      if (e.code === 'signin' || e.code === 'join') { feed.innerHTML = empty('Join to see this', 'It is free, and takes a minute.', '<button type="button" class="pk-btn" data-join>Join</button>'); return; }
      feed.innerHTML = empty(e.code === 'gone' ? 'This post is gone' : e.code === 'closed' ? 'Back soon' : 'That did not load', esc(e.message), e.code === 'gone' ? '<button type="button" class="pk-btn" data-all>See all posts</button>' : '<button type="button" class="pk-btn" data-retry>Try again</button>');
    });
  }
  var lastCounts = {};
  function counts(c) { lastCounts = c; $('#topicList').innerHTML = topicRows(); }
  // ---- Trending: one list, beside the feed on a computer, at the top of Explore on a phone ----
  var trends = [];
  function trendRows() {
    return trends.length ? trends.map(function (t, i) {
      var tp = t.kind === 'tag' && C.topics.filter(function (x) { return x.tag.toLowerCase() === t.tag; })[0];
      return '<button type="button" class="pk-row pk-tr" ' + (t.kind === 'tag' ? 'data-tag="' + esc(t.tag) + '"' : 'data-open="' + esc(t.id) + '"') + '><i aria-hidden="true">' + (i + 1) + '</i><span><b>' + (t.kind === 'tag' ? tp ? esc(tp.label) : '#' + esc(t.tag) : esc(t.text)) + '</b><small>' + (t.kind === 'tag' ? t.n + ' posts' : (t.place ? esc(t.place) + ' · ' : '') + t.n + ' responses') + '</small></span></button>';
    }).join('') : '<p class="pk-why pk-tr0">Nothing is trending yet. Posts people respond to show up here.</p>';
  }
  function trendDraw() { $('#trendPanel').hidden = !C.trending; $('#trendList').innerHTML = trendRows(); var x = $('#trendX'); if (x) x.innerHTML = trendRows(); }
  function topicRows() { return C.topics.map(function (t) { var n = lastCounts[t.tag.toLowerCase()] || 0; return '<button type="button" class="pk-row" data-tag="' + esc(t.tag) + '"><img class="pk-i" src="/assets/pack/' + esc(t.icon) + '.webp" alt="" width="72" height="72"><span><b>' + esc(t.label) + '</b><small>' + esc(t.note) + '</small></span>' + (n ? '<em>' + n + '</em>' : '') + '</button>'; }).join(''); }
  function person(p) { return '<button type="button" class="pk-row" data-person="' + esc(p.handle) + '">' + av(p) + '<span><b>' + esc(p.name) + '</b><small>@' + esc(p.handle) + (p.role ? ' · ' + esc(p.role) : '') + '</small></span>' + (p.verified || p.trusted ? '<em class="pk-v' + (p.verified ? '' : ' pk-t') + '">' + (p.verified ? 'Verified' : 'Trusted') + '</em>' : '') + '</button>'; }
  function explore() {
    var tags = Object.keys(lastCounts).filter(function (k) { return !C.topics.some(function (t) { return t.tag.toLowerCase() === k; }); }).sort(function (a, b) { return lastCounts[b] - lastCounts[a]; }).slice(0, 8);
    feed.innerHTML = '<form class="pk-search" role="search" data-search style="margin-top:20px"><input type="search" placeholder="Search posts and people" aria-label="Search posts and people" enterkeyhint="search" maxlength="60"><button aria-label="Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button></form>' + (C.trending ? '<h2 class="pk-h">Trending</h2><div id="trendX">' + trendRows() + '</div>' : '') + '<h2 class="pk-h">Topics</h2>' + topicRows() +
      tags.map(function (t) { return '<button type="button" class="pk-row" data-tag="' + esc(t) + '"><span><b>#' + esc(t) + '</b></span><em>' + lastCounts[t] + '</em></button>'; }).join('') + '<p class="pk-note"><button type="button" data-rules>House rules</button></p>';
    feed.setAttribute('aria-busy', 'false');
  }
  function mine() {
    introShow();
    $$('[data-my-av]').forEach(function (a) { a.className = 'pk-av ' + (me ? me.color : ''); a.innerHTML = me ? initials(me.name) : svg('user'); });
    $('[data-my-name]').textContent = me ? me.name : 'Join or sign in'; $('[data-my-handle]').textContent = me ? '@' + me.handle : 'To post and reply';
    $$('[data-unread]').forEach(function (b) { b.hidden = !(me && me.unread); b.textContent = me ? me.unread : ''; });
  }

  // ---- phones: the writer fits above the keyboard, sheets swipe away, the feed runs on ----
  var small = matchMedia('(max-width:860px)'), root = document.documentElement;
  var lock = function () { var on = (!$('#box').hidden && small.matches) || dialog.open; root.classList.toggle('pk-lock', on); };
  if (window.visualViewport) { var fit = function () { root.style.setProperty('--vh', visualViewport.height + 'px'); root.style.setProperty('--vt', visualViewport.offsetTop + 'px'); }; visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); fit(); }
  small.addEventListener('change', lock);
  (function () { var y0 = null, dy = 0, box = $('.pk-d-in');
    dialog.addEventListener('touchstart', function (e) { y0 = small.matches && dialog.scrollTop <= 0 && !e.target.closest('input,textarea') ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    dialog.addEventListener('touchmove', function (e) { if (y0 === null) return; dy = e.touches[0].clientY - y0; if (dy < 0) { dy = 0; } dialog.style.transition = 'none'; dialog.style.transform = dy ? 'translateY(' + dy + 'px)' : ''; }, { passive: true });
    var end = function () { if (y0 === null) return; y0 = null; dialog.style.transition = ''; dialog.style.transform = ''; if (dy > 90) dialog.close(); }; dialog.addEventListener('touchend', end); dialog.addEventListener('touchcancel', end); void box; })();
  if (window.IntersectionObserver) new IntersectionObserver(function (x) { var m = $('#more'); if (x[0].isIntersecting && !m.hidden && !m.disabled) m.click(); }, { rootMargin: '900px' }).observe($('#more'));
  var tick = function (n) { if (navigator.vibrate) try { navigator.vibrate(n || 8); } catch (e) { /* not allowed */ } };
  // Every 90 seconds, only while the page is in front: are there newer posts?
  setInterval(function () {
    if (document.hidden || !C || S.view !== 'feed' || S.post || S.q || S.only || S.near || S.sort === 'top' || !$('#new').hidden || !$('#box').hidden) return;
    var n = asked; call('GET', 'feed', { tag: S.tag, place: S.place }).then(function (r) { if (n !== asked) return; var have = posts.map(function (p) { return p.id; }), more = r.posts.filter(function (p) { return !p.pinned && !hidden(p) && have.indexOf(p.id) < 0; }).length; $('#new').hidden = !more; }).catch(function () {});
  }, 90000);
  history.scrollRestoration = 'manual';
  var snaps = {}, keyOf = function (s) { return [s.view, s.tag, s.q, s.only, s.place, s.near, s.post].join('|'); };

  // ---- moving around -----------------------------------------------------------------
  function go(o, push) {
    if (push !== false) { passed = true; asked4 = false; }
    if (push !== false && posts.length) snaps[keyOf(S)] = { posts: posts, next: next, y: window.scrollY, at: Date.now() };
    if (!$('#box').hidden && !draft.value.trim()) writeClose();
    S = Object.assign({ view: 'feed', tag: '', q: '', only: '', place: '', near: '', sort: S.sort, post: '' }, o);
    var url = S.post ? '/pack/' + S.post : '/pack' + (S.tag ? '?topic=' + encodeURIComponent(S.tag) : '');
    $('#new').hidden = true;
    if (push !== false) { history.pushState(S, '', url); window.scrollTo(0, 0); }
    var q = $('#q'); if (q) q.value = S.q;
    var k = snaps[keyOf(S)];
    if (push === false && k && Date.now() - k.at < 600000) { asked++; posts = k.posts; next = k.next; chrome(); draw(); window.scrollTo(0, k.y); return Promise.resolve(); } // back: exactly where they were
    return load();
  }
  window.addEventListener('popstate', function (e) { if (dialog.open) dialog.close(); if (e.state) go(e.state, false); else go(start(), false); });
  function start() { var m = /^\/pack\/([A-Za-z0-9_-]{8,40})$/.exec(location.pathname), t = new URLSearchParams(location.search).get('topic') || ''; return m ? { post: m[1] } : { tag: /^[A-Za-z][A-Za-z0-9]{1,23}$/.test(t) ? t : '' }; }

  // ---- dialogs ------------------------------------------------------------------------
  function show(title, html) { $('#dTitle').textContent = title; $('#dBody').innerHTML = html; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0; lock(); }
  dialog.addEventListener('click', function (e) { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); });
  dialog.addEventListener('close', function () { if (!me) later = ''; lock(); document.body.appendChild($('#toast')); });
  function rules() {
    show('House rules', '<ul><li><b>No cruelty, not even as talk.</b> Planning or encouraging harm to an animal turns a post red. When 3 people flag it, it is gone.</li><li><b>No abuse.</b> Abusive words show as ****. Threats are not posted at all.</li><li><b>Someone giving animals a hard time? Post it.</b> A housing society, a group, anyone. Say what happened and what help you need. See <a href="/know-the-laws" style="text-decoration:underline">what the law says</a>.</li><li><b>Say what happened, not who to hate.</b> You can name a society or a group. Leave out people\'s names, flat numbers and photos.</li><li><b>No phone numbers, links or payment requests.</b> Reply here.</li><li><b>No buying or selling animals.</b></li><li><b>No cruel or intimate images.</b></li><li><b>Not a vet.</b> Replies are from members. Ask a vet before giving medicine.</li></ul><p>' + C.name.replace(/[<&]/g, '') + ' hides a post on its own when several members report it. Repeated bad posts pause an account. SOS in the app always keeps working.</p><p><b>What we keep:</b> your name, handle, posts and the city you choose. Never your exact location. Your Google email is used only to sign you in. Delete everything any time from your profile.</p><p>Complaints: ' + (C.officer ? esc(C.officer) + ', Grievance Officer, ' : '') + '<a href="mailto:' + esc(C.contact) + '">' + esc(C.contact) + '</a></p>');
  }
  function how() {
    show('How trust works', '<ul><li><b>Trusted</b> is earned. Help people, post honestly, and stay a while.</li><li><b>Verified</b> is given by the Rapid Response team.</li><li><b>What counts most:</b> when a post is sorted, its writer says who helped.</li><li><b>Likes from new accounts</b> count for almost nothing.</li><li><b>Strikes, false flags and abuse</b> take trust away.</li></ul><p>Trusted people are seen more, can post more, and their flags count more. It cannot be bought.</p>');
  }
  function trustPart() {
    if (!me.trust) return '';
    if (me.verified || me.level === 'trusted') return '<p>Your posts are seen more and your flags count more. <button type="button" class="pk-u" data-how>How trust works</button></p>';
    return '<div class="pk-steps"><p><b>' + (me.level === 'low' ? 'Your posts are being shown to fewer people' : 'Your way to Trusted') + '</b></p>' + (me.level === 'low' ? '<p>This follows strikes, false flags or abusive words. Helping others and posting kindly wins it back.</p>' : '') + '<ul>' + me.trust.map(function (s) { return '<li class="' + (s.done ? 'done' : '') + '"><span class="sr">' + (s.done ? 'Done: ' : 'To do: ') + '</span>' + esc(s.text) + '</li>'; }).join('') + '</ul><button type="button" class="pk-u" data-how>How trust works</button></div>';
  }
  // The card behind a name.
  function about(h) {
    show('@' + h, '<div id="abt" class="pk-abt"></div><button type="button" class="pk-pick" data-from="' + esc(h) + '">See their posts</button><button type="button" class="pk-pick" data-mention="@' + esc(h) + '">Mention in a post</button>');
    call('GET', 'person', { h: h }).then(function (r) {
      var p = r.person, e = $('#abt'); if (!e || $('#dTitle').textContent !== '@' + h) return; $('#dTitle').textContent = p.name;
      e.innerHTML = '<p>@' + esc(p.handle) + badge(p) + '</p><p>' + (p.role ? esc(p.role) + ' · ' : '') + 'On ' + esc(C.name) + ' since ' + new Date(p.since).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) + (p.helped ? ' · Helped ' + p.helped + (p.helped === 1 ? ' person' : ' people') : '') + '</p>';
    }).catch(function () {});
  }
  // "Mark as sorted" asks who helped: that is what earns trust.
  function solve(p) {
    call('GET', 'post', { id: p.id }).then(function (r) {
      var seen = {}, list = r.replies.filter(function (x) { if (x.handle === me.handle || seen[x.handle]) return false; seen[x.handle] = 1; return true; });
      if (!list.length) return sorted(p.id, []);
      show('Who helped?', '<form id="helpForm" data-id="' + esc(p.id) + '"><p>They get your thanks, and it builds their trust.</p>' + list.map(function (x) { return '<label class="pk-check"><input type="checkbox" value="' + esc(x.handle) + '"><span><b>' + esc(x.name) + '</b> @' + esc(x.handle) + '</span></label>'; }).join('') + '<button class="pk-btn">Mark as sorted</button></form>');
    }).catch(fail);
  }
  function sorted(id, helped) { return call('POST', 'solved', { id: id, helped: helped }, true).then(function (r) { if (dialog.open) dialog.close(); redraw(r.post); toast(helped.length ? 'Sorted. Your thanks are on their way' : 'Glad it is sorted'); }).catch(function (e) { if (dialog.open) dialog.close(); fail(e); }); }

  // ---- the city list (loads only when someone opens it) ----
  var cities = null, cityDone = null;
  function pickCity(title, done, extra) {
    cityDone = done;
    show(title, '<label class="f">City or town<input id="cityQ" type="search" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Type a few letters" maxlength="40"></label><div id="cityL" aria-live="polite"></div>' + (navigator.geolocation ? '<button type="button" class="pk-pick" data-here>Use my location</button>' : '') + (extra || ''));
    if (!small.matches) $('#cityQ').focus();
    (cities ? Promise.resolve() : fetch('/assets/pack/cities.json').then(function (r) { if (!r.ok) throw new Error('list'); return r.json(); }).then(function (l) { cities = l; })).then(cityHits).catch(function () { var e = $('#cityL'); if (e) e.innerHTML = '<p class="pk-err">The list did not load. Check your connection and open this again.</p>'; });
  }
  function cityHits() {
    var i = $('#cityQ'), e = $('#cityL'); if (!i || !cities) return;
    var q = i.value.toLowerCase().replace(/[^a-z ,-]/g, '').trim(), a = [], b = [];
    if (q) cities.forEach(function (c) { var l = c.toLowerCase(); if (l.indexOf(q) === 0 || l.indexOf('|' + q) >= 0) a.push(c); else if (l.indexOf(' ' + q) >= 0) b.push(c); });
    e.innerHTML = a.concat(b).slice(0, 8).map(function (c) { c = c.split('|')[0]; return '<button type="button" class="pk-pick" data-city="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') || (q ? '<p>Not in the list. Pick the nearest town.</p>' : '');
  }
  function join() {
    if (A.insideApp()) return show('Open in your browser', '<p>Google does not allow signing in from inside another app. Open this page in Chrome or Safari, then join.</p><button type="button" class="pk-btn" data-copy="' + esc(location.href) + '">Copy the link</button>');
    show('Join ' + C.name, '<p>Free, and takes a minute. We use Google only to know you are a real person. Your email is never shown.</p><p class="pk-err" id="jErr" role="alert" hidden></p><button type="button" class="pk-btn" id="gBtn" disabled>Continue with Google</button>');
    var ok = function () { var b = $('#gBtn'); if (b) b.disabled = false; };
    A.ready().then(function (a) { if (a.currentUser) return who().then(function () { if (me) { load(); joined(); } else signup(); }); ok(); }).catch(function (e) { jerr(A.why(e)); ok(); });
  }
  function jerr(m) { var e = $('#jErr'); if (e) { e.hidden = !m; e.textContent = m || ''; } }
  var suggest = '';
  function who() { return call('GET', 'me', null, true).then(function (r) { me = r.me; admin = r.admin; suggest = r.suggest; mine(); if (posts.length) draw(); }); }
  function signup() {
    var h = suggest.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').replace(/^\d+/, '').slice(0, 20);
    show('What should we call you?', '<form id="joinForm" novalidate><label class="f">Your name<input name="name" maxlength="40" autocomplete="name" value="' + esc(suggest) + '"></label><label class="f">Handle<input name="handle" maxlength="20" autocapitalize="none" autocomplete="off" spellcheck="false" value="' + esc(h) + '"><small>People use this to mention you, like @' + esc(h || 'yourname') + '</small></label><label class="pk-check"><input type="checkbox" name="adult"><span>I am 18 or older.</span></label><label class="pk-check"><input type="checkbox" name="agree"><span>I will be kind, and I accept the <a href="/policy" target="_blank" rel="noopener" style="text-decoration:underline">terms and privacy policy</a>. My posts are public.</span></label><p class="pk-err" id="jErr" role="alert" hidden></p><button class="pk-btn">Join</button></form>');
  }
  function profile() {
    if (!me) return join();
    show(me.name, '<p>@' + esc(me.handle) + badge(me) + (me.role ? ' · ' + esc(me.role) : '') + '</p>' + (me.status === 'paused' ? '<p>Your posting is paused until ' + new Date(me.pausedUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }) + '. SOS in the app still works.</p>' : '') +
      trustPart() + (admin ? '<a class="pk-pick" href="https://rrt-new-backend.web.app/#/pack">Open admin</a>' : '') + '<button type="button" class="pk-pick" data-mine>My posts</button>' + (me.blocked.length ? '<button type="button" class="pk-pick" data-blocked>People I blocked</button>' : '') + '' + (C.intro === false ? '' : '<button type="button" class="pk-pick" data-what>What is ' + esc(C.name) + '?</button>') + '<button type="button" class="pk-pick" data-rules>House rules</button><button type="button" class="pk-pick" data-out>Sign out</button><button type="button" class="pk-pick bad" data-leave>Delete my account and posts</button>');
  }
  function moreMenu(el) {
    var post = el.closest('.pk-post'), rep = el.closest('.pk-reply'), p = posts.filter(function (x) { return x.id === post.dataset.id; })[0], x = rep ? open[p.id].replies.filter(function (r) { return r.id === rep.dataset.reply; })[0] : p, own = me && me.handle === x.handle, k = 'data-id="' + esc(p.id) + '"' + (rep ? ' data-reply="' + esc(x.id) + '"' : '');
    show(rep ? 'This reply' : 'This post', (own ? '<button type="button" class="pk-pick bad" data-del ' + k + '>Delete</button>' : '<button type="button" class="pk-pick" data-report ' + k + '>Report</button><button type="button" class="pk-pick" data-block="' + esc(x.handle) + '">Block @' + esc(x.handle) + '</button>') + (rep ? '' : '<button type="button" class="pk-pick" data-copy="' + esc(link(p)) + '">Copy link</button>'));
  }
  var WHY = [['cruelty', 'Plans or praises cruelty'], ['abuse', 'Abuse, threats or hate'], ['false', 'False claim about someone'], ['private', 'Shares private details'], ['intimate', 'Nude or intimate image'], ['spam', 'Advert or fraud'], ['other', 'Something else']];
  var link = function (p) { return location.origin + '/pack/' + p.id; };
  function share(p) {
    var t = p.body.length > 160 ? p.body.slice(0, 157) + '...' : p.body, u = link(p);
    if (navigator.share && matchMedia('(pointer:coarse)').matches) return void navigator.share({ title: C.name + ' on Rapid Response', text: t, url: u }).catch(function () {});
    show('Share', '<a class="pk-pick" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(t + '\n' + u) + '">WhatsApp</a><a class="pk-pick" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(u) + '">Facebook</a><button type="button" class="pk-pick" data-copy="' + esc(u) + '">Copy link</button>');
  }
  function copy(t) { var done = function () { if (dialog.open) dialog.close(); toast('Link copied'); }; if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function () { show('Copy this link', '<label class="f">Link<input readonly value="' + esc(t) + '"></label>'); }); else show('Copy this link', '<label class="f">Link<input readonly value="' + esc(t) + '"></label>'); }

  // ---- writing ---------------------------------------------------------------------------
  function writeOpen(add) {
    if (!me) return join();
    if (S.view !== 'feed' || S.post) go({});
    if (dialog.open) dialog.close();
    $('#box').hidden = false; $('.pk-open').hidden = true; if (add) draft.value = (draft.value ? draft.value.replace(/\s*$/, ' ') : '') + add + ' ';
    lock(); chips(); draft.focus({ preventScroll: true }); draft.setSelectionRange(draft.value.length, draft.value.length); sized(); if (!small.matches) $('#compose').scrollIntoView({ block: 'center' });
  }
  function writeClose() { draft.value = ''; W = { city: '', photo: '', help: false, key: '' }; $('#box').hidden = true; $('.pk-open').hidden = false; $('#err').hidden = true; $('#sugg').hidden = true; chips(); sized(); lock(); }
  function chips() {
    if (!W.city && me) W.city = me.city || '';
    $('#tPlace').textContent = W.city ? W.city.split(',')[0] : 'Choose your city'; $('#tPlace').classList.toggle('has', !!W.city); $('#tPlace').setAttribute('aria-label', W.city ? 'City: ' + W.city + '. Change' : 'Choose your city');
    $('#chips').innerHTML = (W.photo ? '<span class="on"><img src="' + W.photo + '" alt="Your photo"><button type="button" data-drop="photo" aria-label="Remove photo">×</button></span>' : '') +
      C.topics.filter(function (t) { return !new RegExp('#' + t.tag + '\\b', 'i').test(draft.value); }).slice(0, 4).map(function (t) { return '<button type="button" data-add="#' + esc(t.tag) + '">#' + esc(t.tag) + '</button>'; }).join('');
    $('#tHelp').setAttribute('aria-pressed', String(W.help)); $('#tPhoto').hidden = !C.photos || !!W.photo;
    $('#sos').hidden = !(W.help || /\b(accident|bleeding|injured|hit by|emergency|dying|urgent|poisoned|unconscious|khoon|ghayal)\b/i.test(draft.value));
  }
  function sized() { draft.style.height = 'auto'; draft.style.height = (small.matches ? draft.scrollHeight + 2 : Math.min(draft.scrollHeight + 2, 420)) + 'px'; var n = Array.from(draft.value).length, left = C.postMax - n; $('#count').textContent = n ? left : ''; $('#count').className = 'pk-count' + (left < 30 ? ' near' : ''); $$('[data-send]').forEach(function (b) { b.disabled = !draft.value.trim() || left < 0; }); }
  var st, sq = 0;
  function hints() {
    var m = /(?:^|\s)(@@?|#)([A-Za-z0-9_]*)$/.exec(draft.value.slice(0, draft.selectionStart)), box = $('#sugg'); clearTimeout(st); var n = ++sq;
    if (!m) { box.hidden = true; return; }
    var put = function (list) { if (n !== sq) return; box.innerHTML = list.map(function (x) { return '<button type="button" data-pick="' + esc(x[0]) + '"><b>' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></button>'; }).join(''); box.hidden = !list.length; };
    if (m[1] === '#') return put(C.topics.filter(function (t) { return t.tag.toLowerCase().indexOf(m[2].toLowerCase()) === 0; }).map(function (t) { return ['#' + t.tag, '#' + t.tag, t.label]; }));
    st = setTimeout(function () { call('GET', 'people', { q: m[2] }).then(function (r) { put(r.people.filter(function (p) { return m[1] === '@' || p.verified; }).slice(0, 6).map(function (p) { return [m[1] + p.handle, p.name, '@' + p.handle + (p.verified ? ' · Verified' : '')]; })); }, function () { box.hidden = true; }); }, 220);
  }
  draft.addEventListener('input', function () { sized(); chips(); hints(); $('#err').hidden = true; });
  draft.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('#sugg').hidden = true; if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !$('#send').disabled) $('#compose').requestSubmit(); });
  $('#compose').addEventListener('submit', function (e) {
    e.preventDefault(); if ($('#send').disabled) return; if (!W.city) return pickCity('Where is this?', function (c) { W.city = c; chips(); $('#compose').requestSubmit(); });
    $$('[data-send]').forEach(function (x) { x.disabled = true; x.textContent = 'Posting'; });
    if (!W.key) W.key = 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    call('POST', 'post', { body: draft.value, city: W.city, urgent: W.help, photo: W.photo || undefined, key: W.key }, true).then(function (r) {
      writeClose(); toast(r.post.cruel ? 'Marked red: it reads as harm to an animal' : r.post.body.indexOf('****') >= 0 ? 'Posted. Abusive words show as ****' : 'Posted'); S = Object.assign(S, { tag: '', q: '', only: '', place: '', near: '' }); if (me) me.city = r.post.place; chrome();
      if (posts.some(function (p) { return p.id === r.post.id; })) return; posts.unshift(r.post); draw();
    }).catch(function (x) { W.key = ''; if (x.code === 'signin' || x.code === 'join') return join(); $('#err').textContent = x.message; $('#err').hidden = false; }).then(function () { $$('[data-send]').forEach(function (x) { x.textContent = 'Post'; }); sized(); });
  });
  function whereAmI() {
    return new Promise(function (ok, bad) {
      if (!navigator.geolocation) return bad(new Error('This browser cannot share your location.'));
      navigator.geolocation.getCurrentPosition(function (p) { var at = { lat: p.coords.latitude, lng: p.coords.longitude }; call('POST', 'place', at).then(function (r) { ok(r.city); }, bad); },
        function (e) { bad(new Error(e.code === 1 ? 'Allow location for this site in your browser, then try again.' : 'We could not find your location. Please try again.')); }, { maximumAge: 600000, timeout: 12000 });
    });
  }
  $('#tPlace').addEventListener('click', function () { pickCity('Where is this?', function (c) { W.city = c; chips(); }); });
  $('#tHelp').addEventListener('click', function () { W.help = !W.help; chips(); });
  $('#tPhoto').addEventListener('click', function () { $('#file').click(); });
  $('#file').addEventListener('change', function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    var img = new Image(), u = URL.createObjectURL(f);
    img.onerror = function () { URL.revokeObjectURL(u); toast('That photo could not be opened. Try another.'); };
    img.onload = function () { // drawn again and made small: this also drops the place and phone details a camera adds
      var k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      var q = 0.82, d = c.toDataURL('image/jpeg', q); while (d.length > 480000 && q > 0.35) { q -= 0.12; d = c.toDataURL('image/jpeg', q); }
      if (d.length > 780000) return toast('That photo is too large. Try another.'); W.photo = d; chips();
    }; img.src = u;
  });

  // ---- taps ---------------------------------------------------------------------------------
  function doAct(p, k) {
    if (k === 'share') return share(p);
    if (k === 'reply') {
      if (S.post) { var i0 = $('[data-rf] input'); if (i0) i0.focus(); return; }
      if (open[p.id]) { delete open[p.id]; return redraw(p); }
      open[p.id] = {}; redraw(p);
      return call('GET', 'post', { id: p.id }).then(function (r) { open[p.id] = { replies: r.replies, open: r.open }; redraw(r.post); var i = $('.pk-post[data-id="' + p.id + '"] [data-rf] input'); if (i) i.focus({ preventScroll: true }); }).catch(function (e) { delete open[p.id]; redraw(p); toast(e.message); });
    }
    if (!me) return join();
    var list = { like: 'liked', save: 'saved', repost: 'reposted' }[k], num = { like: 'likes', repost: 'reposts' }[k], on = !has(list, p.id), was = me[list], n = p[num];
    if (k === 'repost' && p.handle === me.handle) return toast('You cannot repost your own post.');
    me[list] = on ? was.concat(p.id) : was.filter(function (x) { return x !== p.id; }); if (num) p[num] = Math.max(0, n + (on ? 1 : -1)); redraw(p); if (on) tick();
    call('POST', 'act', { id: p.id, kind: k, on: on }, true).then(function (r) { redraw({ id: p.id, likes: r.post.likes, reposts: r.post.reposts }); if (k === 'save') toast(on ? 'Saved' : 'Removed from saved'); if (k === 'repost' && on) toast('Reposted'); }).catch(function (e) { me[list] = was; if (num) p[num] = n; redraw(p); fail(e); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button,a'); if (!e.target.closest('#sugg') && e.target !== draft) $('#sugg').hidden = true;
    if (!b || !C) return; var d = b.dataset, id = d.id;
    if (d.start) { if (me) return writeOpen(d.start); later = d.start; return join(); }
    if (d.ex) { held = true; scene(+d.ex); return play(); }
    if ('what' in d) return introAgain(); if ('hideintro' in d) return introAway(); if ('seeposts' in d) return void window.scrollTo({ top: $('#head').getBoundingClientRect().top + window.scrollY - $('.header').offsetHeight - 12, behavior: calm.matches ? 'auto' : 'smooth' });
    if ('write' in d) return writeOpen(); if ('unwrite' in d) return writeClose(); if ('join' in d) return join(); if ('me' in d) return profile(); if ('rules' in d) return rules(); if ('how' in d) return how(); if ('retry' in d) return void load(); if ('gotit' in d) { try { localStorage.setItem('pack-note', C.welcome); } catch (x) { /* private mode */ } return b.closest('.pk-note').remove(); } if ('all' in d) return void go({});
    if (d.copy) return copy(d.copy); if (d.open) return void go({ post: d.open });
    if (d.view) { if (d.view === S.view && !S.post && !S.tag && !S.q) window.scrollTo(0, 0); return void go({ view: d.view }); }
    if (d.tag) { if (dialog.open) dialog.close(); return void go({ tag: S.tag.toLowerCase() === d.tag.toLowerCase() && b.closest('#topics') ? '' : d.tag }); }
    if (d.person) return about(d.person);
    if (d.city) { dialog.close(); $('#err').hidden = true; return cityDone(d.city); }
    if ('here' in d) { b.disabled = true; b.textContent = 'Finding you'; return void whereAmI().then(function (c) { dialog.close(); cityDone(c); }, function (x) { b.disabled = false; b.textContent = 'Use my location'; toast(x.message); }); }
    if (d.from || 'mine' in d) { dialog.close(); return void go({ q: '@' + (d.from || me.handle) }); }
    if (d.mention) return writeOpen(d.mention);
    if (d.add) { draft.value = draft.value.replace(/\s*$/, '') + (draft.value.trim() ? ' ' : '') + d.add + ' '; draft.focus(); sized(); return chips(); }
    if (d.pick) { var at = draft.selectionStart, L = draft.value.slice(0, at).replace(/(@@?|#)[A-Za-z0-9_]*$/, d.pick + ' '); draft.value = L + draft.value.slice(at); draft.focus(); draft.setSelectionRange(L.length, L.length); $('#sugg').hidden = true; sized(); return chips(); }
    if (d.drop) { W.photo = ''; return chips(); }
    if ('only' in d) { if (d.only !== 'near') return void go({ tag: S.tag, only: d.only }); b.textContent = 'Finding you'; return void whereAmI().then(function (c) { go({ tag: S.tag, near: c }); }, function () { pickCity('Which city?', function (c) { go({ tag: S.tag, near: c }); }); }).then(function () { b.textContent = 'Near me'; }); }
    if (b.id === 'new') { b.hidden = true; fresh = Date.now(); window.scrollTo(0, 0); return void load(); }
    if (b.id === 'filter') return show('Show', '<button type="button" class="pk-pick" id="sort">' + (S.sort === 'top' ? 'Latest first' : 'Top first') + '</button><button type="button" class="pk-pick" id="region">Choose a place' + (S.place ? ': ' + esc(S.place) : '') + '</button>');
    if (b.id === 'sort') { if (dialog.open) dialog.close(); S.sort = S.sort === 'top' ? 'latest' : 'top'; return void load(); }
    if (b.id === 'region') { var states = places.map(function (p) { return p.state; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(); return pickCity('Show posts from', function (c) { go({ tag: S.tag, place: c }); }, '<button type="button" class="pk-pick" data-place="">All India</button>' + states.map(function (x) { return '<button type="button" class="pk-pick" data-place="' + esc(x) + '">' + esc(x) + '</button>'; }).join('')); }
    if ('place' in d) { dialog.close(); return void go({ tag: S.tag, place: d.place }); }
    if (b.id === 'more') { b.disabled = true; b.textContent = 'Loading'; return void load(true).then(function () { b.disabled = false; b.textContent = 'Show more'; }); }
    if (b.id === 'gBtn') { b.disabled = true; jerr(''); return void A.signIn().then(who).then(function () { if (me) { load(); joined(); toast('Welcome back, ' + me.name.split(' ')[0]); } else signup(); }).catch(function (x) { jerr(x.code && !/^auth/.test(x.code) ? x.message : A.why(x)); b.disabled = false; }); }
    if ('out' in d) return void A.signOut().then(function () { me = null; admin = false; mine(); dialog.close(); writeClose(); go({}); toast('Signed out'); });
    if ('leave' in d) return show('Delete everything?', '<p>Your account, posts and replies here are deleted for good. This cannot be undone. Your RRT app account is not affected.</p><button type="button" class="pk-btn pk-red" data-leave2>Delete my account</button><button type="button" class="pk-btn pk-line" data-close>Keep it</button>');
    if ('leave2' in d) { b.disabled = true; return void call('POST', 'leave', { confirm: true }, true).then(function () { return A.signOut(); }).then(function () { me = null; mine(); dialog.close(); go({}); toast('Your account is deleted'); }).catch(function (x) { b.disabled = false; toast(x.message); }); }
    if ('blocked' in d) return show('People I blocked', me.blocked.map(function (h) { return '<button type="button" class="pk-pick" data-unblock="' + esc(h) + '">Unblock @' + esc(h) + '</button>'; }).join(''));
    if (d.block || d.unblock) { if (!me) return join(); return void call('POST', 'block', { handle: d.block || d.unblock, on: !!d.block }, true).then(function (r) { me.blocked = r.blocked; dialog.close(); draw(); toast(d.block ? 'Blocked. You will not see their posts.' : 'Unblocked'); }).catch(fail); }
    if ('report' in d) { if (!me) return join(); return show('What is wrong?', WHY.map(function (w) { return '<button type="button" class="pk-pick" data-why="' + w[0] + '" data-id="' + esc(id) + '"' + (d.reply ? ' data-reply="' + esc(d.reply) + '"' : '') + '>' + w[1] + '</button>'; }).join('')); }
    if (d.why && !me) return join();
    if (d.why) return void call('POST', 'report', { id: id, reply: d.reply, reason: d.why }, true).then(function () { flagged[d.reply || id] = 1; if ('quick' in d) { b.disabled = true; b.textContent = 'Flagged'; return toast('Flagged. It goes when 3 people flag it.'); } show('Thank you', '<p>' + (d.why === 'cruelty' ? 'We have your report. If an animal is in danger now, raise an SOS or call the police.' : 'We have your report. When several people report a post, it is hidden on its own.') + '</p>' + (d.why === 'cruelty' ? '<a class="pk-btn pk-red" href="/app">Raise an SOS</a>' : '<button type="button" class="pk-btn" data-close>Done</button>')); }).catch(function (x) { dialog.close(); fail(x); });
    if ('del' in d) return void show('Delete this?', '<p>It is removed for everyone. This cannot be undone.</p><button type="button" class="pk-btn pk-red" data-del2 data-id="' + esc(id) + '"' + (d.reply ? ' data-reply="' + esc(d.reply) + '"' : '') + '>Delete</button><button type="button" class="pk-btn pk-line" data-close>Keep it</button>');
    if ('del2' in d) { b.disabled = true; return void call('POST', 'remove', { id: id, reply: d.reply }, true).then(function () { dialog.close(); toast('Deleted'); if (d.reply) { open[id].replies = open[id].replies.filter(function (r) { return r.id !== d.reply; }); var p0 = posts.filter(function (x) { return x.id === id; })[0]; redraw(Object.assign(p0, { replies: Math.max(0, p0.replies - 1) })); } else if (S.post) go({}); else { posts = posts.filter(function (x) { return x.id !== id; }); draw(); } }).catch(function (x) { dialog.close(); fail(x); }); }
    var art = b.closest('.pk-post'); if (!art) return;
    var p = posts.filter(function (x) { return x.id === art.dataset.id; })[0]; if (!p) return;
    if ('more' in d) return moreMenu(b);
    if ('solve' in d) return solve(p); if ('unfold' in d) { open[p.id].all = true; return redraw(p); }
    if (d.act) return void doAct(p, d.act);
  });
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.hasAttribute('data-search')) { e.preventDefault(); var v = $('input', f).value.trim(); return void go(v ? { q: v } : {}); }
    if (f.hasAttribute('data-rf')) {
      e.preventDefault(); var i = $('input', f), id = f.closest('.pk-post').dataset.id, t = i.value.trim(), b = $('button', f); if (!t) return i.focus(); if (!me) { open[id].text = i.value; return join(); }
      b.disabled = true;
      return void call('POST', 'reply', { id: id, body: t }, true).then(function (r) { open[id].replies.push(r.reply); open[id].text = ''; if (r.reply.body.indexOf('****') >= 0) toast('Abusive words show as ****'); redraw({ id: id, replies: r.replies }); }).catch(function (x) { b.disabled = false; if (x.code === 'signin' || x.code === 'join') return join(); toast(x.message); });
    }
    if (f.id === 'helpForm') { e.preventDefault(); $('button', f).disabled = true; return void sorted(f.dataset.id, $$('input:checked', f).map(function (x) { return x.value; }).slice(0, 5)); }
    if (f.id === 'joinForm') {
      e.preventDefault(); var g = $('button.pk-btn', f); g.disabled = true; jerr('');
      call('POST', 'join', { name: f.elements.name.value, handle: f.elements.handle.value, adult: f.elements.adult.checked, agree: f.elements.agree.checked }, true).then(function (r) { me = r.me; mine(); joined(); toast('Welcome to ' + C.name); draw0(); }).catch(function (x) { g.disabled = false; jerr(x.message); });
    }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'cityQ') cityHits(); });
  function draw0() { if (S.view === 'feed') draw(); else load(); }

  // ---- begin ----------------------------------------------------------------------------------
  function begin() {
    call('GET', 'config').then(function (c) {
      C = c; $$('[data-name]').forEach(function (e) { e.textContent = c.name; }); $$('[data-what]').forEach(function (e) { e.textContent = 'What is ' + c.name + '?'; }); introWords(); $('[data-tagline]').textContent = c.tagline; $('[data-prompt]').textContent = draft.placeholder = c.prompt; document.title = c.name + ' - Rapid Response';
      $('#topics').innerHTML = c.topics.map(function (t) { return '<button type="button" data-tag="' + esc(t.tag) + '" aria-pressed="false"><img class="pk-i" src="/assets/pack/' + esc(t.icon) + '.webp" alt="" width="72" height="72"><span>' + esc(t.label) + '</span></button>'; }).join(''); $('#topics').classList.toggle('many', c.topics.length > 4);
      counts({}); chips(); mine();
      var first = A.known() ? who().catch(function () { me = null; mine(); }) : Promise.resolve();
      if (c.membersOnly) first.then(function () { go(start(), false); }); else go(start(), false);
      if (!c.membersOnly) call('GET', 'people').then(function (r) { $('#verPanel').hidden = !r.people.length; $('#verList').innerHTML = r.people.slice(0, 5).map(person).join(''); }).catch(function () {});
    }).catch(function (e) { feed.innerHTML = empty('That did not load', esc(e.message), '<button type="button" class="pk-btn" id="again">Try again</button>'); $('#again').onclick = begin; });
  }
  S = Object.assign(S, start()); introShow(); // someone back, signed in or on a shared post does not see the opening flash by
  begin();
})();
