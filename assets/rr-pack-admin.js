/* Pack admin: reports, people and every setting. The server checks the RRT admin record on each call.
   One file, two homes: rapid-response.in/pack-admin, and the Pack page of the RRT admin console, which
   sets window.PACK_CONSOLE (its own sign-in and look) and has a copy of this file (scripts/sync-shared.js). */
(function () {
  'use strict';
  var H = window.PACK_CONSOLE || null, A = H || window.PackAuth, API = H ? H.api : '/pack-api/admin/', $ = function (s, r) { return (r || (H && document.getElementById('s-pack')) || document).querySelector(s); }, out = H ? null : $('#out'), D = null, tt;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // The console's own buttons and fields.
  function skin(h) { return !H ? h : h.replace(/pk-btn pk-line/g, 'btn').replace(/pk-btn/g, 'btn acc').replace(/class="pk-s"/g, 'class="pks"').replace(/<(input(?![^>]*checkbox)|textarea|select) /g, '<$1 class="search" '); }
  function toast(m) { if (H) return H.toast(m); var t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 3500); }
  function call(m, p, d) { return A.token().then(function (t) { var q = m === 'GET' && d ? '?' + new URLSearchParams(d) : ''; return fetch(API + p + q, { method: m, headers: Object.assign({ Authorization: 'Bearer ' + t }, m === 'POST' ? { 'Content-Type': 'application/json' } : {}), body: m === 'POST' ? JSON.stringify(d) : undefined }); }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { if (r.ok) return b; throw new Error(b.message || 'That did not work. Please try again.'); }); }); }
  var when = function (t) { return new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
  var WHY = { abuse: 'abuse', false: 'false claim', private: 'private details', cruelty: 'cruelty', intimate: 'intimate image', spam: 'advert or fraud', other: 'other' };
  function item(x) { return '<div class="pka-item" data-type="' + x.type + '" data-id="' + esc(x.id) + '"><b>' + esc(x.name) + '</b> <span class="pk-s">@' + esc(x.handle) + ' · ' + when(x.at) + ' · ' + (x.status === 'hidden' ? 'Hidden' : 'Showing') + (x.cruel ? ' in red' : '') + ' · ' + x.reports + (x.reports === 1 ? ' report' : ' reports') + (x.reasons ? ': ' + Object.keys(x.reasons).map(function (k) { return WHY[k] + ' ' + x.reasons[k]; }).join(', ') : '') + '</span><p>' + esc(x.body) + '</p>' + (x.photo ? '<p class="pk-s">Has a photo</p>' : '') + '<div class="pka-b"><button type="button" class="pk-btn pk-line" data-do="keep">It is fine, keep it</button><button type="button" class="pk-btn pk-red" data-do="remove">Remove, add a strike</button></div></div>'; }
  function mem(m) { var sup = D.admin.super; return '<div class="pka-item" data-h="' + esc(m.handle) + '"><b>' + esc(m.name) + '</b> <span class="pk-s">@' + esc(m.handle) + ' · joined ' + when(m.joinedAt) + ' · ' + { ok: 'can post', paused: 'paused until ' + when(m.pausedUntil), removed: 'removed' }[m.status] + ' · strikes ' + m.strikes + (m.role ? ' · ' + esc(m.role) : '') + '</span><p class="pk-s">Trust ' + m.score + ' of 100: ' + { low: 'low, shown to fewer people', new: 'new here', member: 'member', trusted: 'Trusted', verified: 'Verified' }[m.level] + ' · helped ' + m.facts.helped + ' · liked by ' + m.facts.fans + ' · ' + m.facts.made + ' posts and replies' + (m.facts.wrong ? ' · ' + m.facts.wrong + ' false flags' : '') + (m.facts.masked ? ' · ' + m.facts.masked + ' with abuse' : '') + '</p><div class="pka-b">' + (sup ? '<button type="button" class="pk-btn pk-line" data-m="' + (m.verified ? 'unverify' : 'verify') + '">' + (m.verified ? 'Take off verified' : 'Verify') + '</button>' : '') + (m.status === 'ok' ? '<button type="button" class="pk-btn pk-line" data-m="paused">Pause</button><button type="button" class="pk-btn pk-line" data-m="removed">Remove from Pack</button>' : '<button type="button" class="pk-btn" data-m="ok">Let them back</button>') + '</div></div>'; }
  function setting(k, f, v) {
    var id = 's_' + k;
    if (f[1] === 'bool') return '<div class="pka-set"><label for="' + id + '">' + esc(f[4]) + '</label><input type="checkbox" id="' + id + '" data-k="' + k + '"' + (v ? ' checked' : '') + '></div>';
    if (f[1] === 'int') return '<div class="pka-set"><label for="' + id + '">' + esc(f[4]) + '</label><input type="number" inputmode="numeric" min="' + f[2] + '" max="' + f[3] + '" id="' + id + '" data-k="' + k + '" value="' + esc(v) + '"></div>';
    return '<div class="pka-set w"><label for="' + id + '">' + esc(f[4]) + '</label><textarea rows="' + (f[2] > 100 ? 4 : 1) + '" maxlength="' + f[2] + '" id="' + id + '" data-k="' + k + '">' + esc(v) + '</textarea></div>';
  }
  var ICONS = ['paw', 'help', 'home', 'camera', 'community', 'vet', 'alerts', 'location', 'legal', 'shop', 'phone', 'chats', 'gallery', 'inbox', 'report', 'search', 'profile', 'payment', 'lock', 'microphone'];
  function topic(t) { return '<div class="pka-top" data-topic><select aria-label="Icon">' + ICONS.map(function (i) { return '<option' + (i === t.icon ? ' selected' : '') + '>' + i + '</option>'; }).join('') + '</select><input aria-label="Label" placeholder="Label" maxlength="28" value="' + esc(t.label) + '"><input aria-label="Tag" placeholder="Tag, no spaces" maxlength="24" value="' + esc(t.tag) + '"><input aria-label="Short note" placeholder="Note" maxlength="40" value="' + esc(t.note) + '"><label><input type="checkbox"' + (t.hidden ? '' : ' checked') + '><span>Show</span></label></div>'; }
  function draw() {
    if (!H) $('#who').textContent = D.admin.email; var groups = {}, c = D.config;
    Object.keys(D.fields).forEach(function (k) { (groups[D.fields[k][5]] = groups[D.fields[k][5]] || []).push(setting(k, D.fields[k], c[k])); });
    var parts = {}; parts.top = '<div class="pka-n"><span><b>' + D.total + '</b>members</span><span><b>' + D.posts + '</b>posts</span><span><b>' + D.queue.length + '</b>to check</span></div><div class="pka-b" style="margin-top:22px"><a class="pk-btn pk-line" href="' + (H ? H.page + '" target="_blank" rel="noopener' : '/pack') + '">Open the page</a><button type="button" class="pk-btn pk-line" id="reload">Refresh</button>' + (H ? '' : '<button type="button" class="pk-btn pk-line" id="bye">Sign out</button>') + '</div>';
    parts.reports = '<h2>Reported</h2>' + (D.queue.length ? D.queue.map(item).join('') : '<p class="pk-s" style="padding:18px 0">Nothing to check.</p>');
    parts.people = '<h2>People</h2><form class="pk-search" id="find" style="margin:18px 0 0"><input type="search" placeholder="Find by handle" aria-label="Find by handle"><button aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button></form><div id="people">' + (D.members.map(mem).join('') || '<p class="pk-s" style="padding:18px 0">Nobody has joined yet.</p>') + '</div>';
    parts.pin = '<h2>Pin a post</h2><form id="pin" class="pka-b"><input aria-label="Post link" placeholder="Paste the post link" style="flex:1;min-width:200px"><button class="pk-btn" value="pin">Pin</button><button class="pk-btn pk-line" value="unpin">Unpin</button></form>';
    parts.settings = (D.admin.super ? '<h2>Settings</h2><form id="set">' + Object.keys(groups).map(function (g) { return '<details><summary>' + g + '</summary>' + groups[g].join('') + '</details>'; }).join('') + '<details><summary>Topics</summary><div id="tops">' + c.topics.map(topic).join('') + '</div><p class="pk-s">Clear the label to remove a topic.</p><button type="button" class="pk-btn pk-line" id="addTop">Add a topic</button></details><button class="pk-btn" style="margin-top:22px">Save settings</button></form>' : H ? '<p class="pk-s">Only super admins can change settings.</p>' : '');
    parts.history = '<h2>Recent changes</h2>' + D.audit.map(function (a) { return '<p class="pk-s" style="padding:10px 0;margin:0;overflow-wrap:anywhere">' + when(a.at) + ' · ' + esc(a.by) + ' · ' + esc(a.what) + ' ' + esc(a.target) + '</p>'; }).join('');
    if (!H) { out.innerHTML = parts.top + parts.reports + parts.people + parts.pin + parts.settings + parts.history; return; }
    Object.keys(parts).forEach(function (k) { var e = $('#pack-' + k); if (e) e.innerHTML = skin(parts[k]); });
  }
  function load() { return call('GET', 'state').then(function (d) { D = d; draw(); }); }
  function err(m) { var e = $('#err'); if (e) { e.hidden = !m; e.textContent = m; } }
  if (H) H.load = function () { return load().catch(function (e) { $('#pack-reports').innerHTML = '<p class="pks">' + esc(e.message) + '</p>'; }); };
  function enter() { return load().catch(function (e) { out.innerHTML = '<button type="button" class="pk-btn" id="in">Use another account</button><p class="pk-err" id="err" role="alert"></p>'; err(e.message); }); }
  if (!H) A.ready().then(function (a) { if (a.currentUser) enter(); else $('#in').disabled = false; }).catch(function (e) { err(A.why(e)); });
  function run(p) { return p.then(function () { toast('Saved'); return load(); }).catch(function (e) { toast(e.message); }); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || (H && !b.closest('#s-pack'))) return;
    if (b.id === 'in') { b.disabled = true; err(''); return void A.signIn().then(enter).catch(function (x) { b.disabled = false; err(A.why(x)); }); }
    if (b.id === 'bye') return void A.signOut().then(function () { location.reload(); }); if (b.id === 'reload') return void load().then(function () { toast('Up to date'); }, function (x) { toast(x.message); });
    if (b.id === 'addTop') { $('#tops').insertAdjacentHTML('beforeend', skin(topic({ icon: 'paw', label: '', tag: '', note: '' }))); return; }
    if (b.dataset.do) { var i = b.closest('.pka-item'); b.disabled = true; return void run(call('POST', 'moderate', { type: i.dataset.type, id: i.dataset.id, action: b.dataset.do })); }
    if (b.dataset.m) {
      var h = b.closest('.pka-item').dataset.h, m = b.dataset.m, d = { handle: h };
      if (m === 'verify') { var row = b.closest('.pka-b'); row.innerHTML = skin('<input aria-label="Role" maxlength="40" placeholder="Role, for example Rescue coordinator" style="flex:1;min-width:200px"><button type="button" class="pk-btn" data-m="verify2">Verify</button>'); return void $('input', row).focus(); }
      if (m === 'verify2') { d.verified = true; d.role = $('input', b.closest('.pka-b')).value; } else if (m === 'unverify') { d.verified = false; d.role = ''; } else d.status = m;
      b.disabled = true; return void run(call('POST', 'member', d));
    }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target; if (H && !f.closest('#s-pack')) return; e.preventDefault();
    if (f.id === 'find') return void call('GET', 'member', { q: $('input', f).value }).then(function (r) { $('#people').innerHTML = skin(r.members.map(mem).join('') || '<p class="pk-s" style="padding:18px 0">Nobody with that handle.</p>'); }, function (x) { toast(x.message); });
    if (f.id === 'pin') { var m = /([A-Za-z0-9_-]{8,40})\/?$/.exec($('input', f).value.trim()); if (!m) return toast('Paste the link of a post.'); return void run(call('POST', 'moderate', { type: 'post', id: m[1], action: e.submitter ? e.submitter.value : 'pin' })); }
    if (f.id === 'set') {
      var set = {}; f.querySelectorAll('[data-k]').forEach(function (i) { var v = i.type === 'checkbox' ? i.checked : i.type === 'number' ? (i.value === '' ? '' : Number(i.value)) : i.value.trim(); if (v !== D.config[i.dataset.k]) set[i.dataset.k] = v; });
      var tops = Array.prototype.map.call(f.querySelectorAll('[data-topic]'), function (r) { var q = r.children; return { icon: q[0].value, label: q[1].value.trim(), tag: q[2].value.trim(), note: q[3].value.trim(), hidden: !q[4].firstElementChild.checked }; }).filter(function (t) { return t.label; });
      if (JSON.stringify(tops.map(function (t) { return [t.icon, t.label, t.tag, t.note, t.hidden]; })) !== JSON.stringify(D.config.topics.map(function (t) { return [t.icon, t.label, t.tag, t.note, !!t.hidden]; }))) set.topics = tops;
      if (!Object.keys(set).length) return toast('Nothing has changed.'); return void run(call('POST', 'config', { set: set }));
    }
  });
})();
