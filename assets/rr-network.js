/* rapid-response.in/network: the whole network on one page, in the homepage atlas's look.
 * Figures: GET /public/network (backend public_network.js), district totals only. Map: the
 * Census 2011 districts (assets/network/india-districts.json). Lights are placed at random
 * inside each district (the same place on every visit), never where anyone is. Nothing is
 * sent from this page: one GET for the figures, one for the map.
 *   Hero: live totals, the next milestone for all of India, today's line (rr-join.js), Join.
 *   Atlas: every district coloured by its people; tap or search a district or a state: the map
 *     zooms there and the card thanks it, shows its rank and its next milestone, or asks the
 *     first person to join; invite on WhatsApp or copy a link (?district= or ?state=).
 *   Leaderboards: top districts (podium), top states, most connected states, and the districts
 *     still waiting for their first member.
 * English and Hindi (the header's EN | हिंदी switch calls window.setLang). */
(function () {
  'use strict';
  var root = document.getElementById('nw');
  if (!root) return;
  var API = 'https://asia-south1-rrt-new-backend.cloudfunctions.net/api/public/network';
  var MAP_DATA = '/assets/network/india-districts.json';
  var PLAY = 'https://play.google.com/store/apps/details?id=com.rrt.sos';
  var IOS = 'https://apps.apple.com/in/app/rapid-response/id6758672498';
  var SITE = 'https://rapid-response.in';
  var NS = 'http://www.w3.org/2000/svg';
  var FULL = [40, 40, 760, 800];
  var COLORS = { early: '#e8bd79', growing: '#83a4ff', strong: '#79e4bf' };
  var TONE = { early: 'var(--nx-amber)', growing: 'var(--nx-blue)', strong: 'var(--nx-mint)' };
  var STEPS = [1, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
  var ua = navigator.userAgent || '', isAndroid = /Android/i.test(ua), isIOS = /iPhone|iPad|iPod/i.test(ua);
  var reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  var $ = function (id) { return document.getElementById(id); };
  var q = function (s) { return root.querySelector(s); };
  var qa = function (s) { return Array.prototype.slice.call(root.querySelectorAll(s)); };
  var data = null, failed = false, geo = null, places = [], byId = {}, states = [], stateBy = {}, feats = [];
  var picked = '', pickedState = '', board = 'districts', shown = 10, band = 'all', waitState = '';
  var joinLine = null, animated = !reduced, view = FULL.slice(), zoomAnim = 0, counted = false;
  var rankIn = {}, rankState = {}, inflight = false;

  function lang() { return document.documentElement.lang === 'hi' ? 'hi' : 'en'; }
  function T(en, hi) { return lang() === 'hi' ? hi : en; }
  /* Numbers are written plain, with no commas (11900+, not 11,900+), as everywhere on the site. */
  function num(n, approx) { return String(Math.round(Number(n) || 0)) + (approx ? '+' : ''); }
  function people(n, approx) { return num(n, approx) + ' ' + (n === 1 && !approx ? T('person', 'व्यक्ति') : T('people', 'लोग')); }
  function h(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function s(tag, attrs, parent) { var n = document.createElementNS(NS, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; }
  function band3(n) { return n >= 100 ? 'strong' : n > 0 ? 'growing' : 'early'; }
  function when(ms) {
    var d = new Date(ms), now = new Date();
    var t = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return t;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + t;
  }

  /* ---- levels and milestones ---------------------------------------------- */
  var LEVELS = [
    [1000, 'Lighthouse', 'प्रकाश-स्तंभ'], [500, 'Beacon', 'मशाल'], [100, 'Strong', 'मज़बूत'],
    [25, 'Growing circle', 'बढ़ता घेरा'], [10, 'Spark', 'चिंगारी'], [1, 'First light', 'पहली रोशनी']];
  function level(n) { for (var i = 0; i < LEVELS.length; i++) if (n >= LEVELS[i][0]) return LEVELS[i]; return null; }
  function nextStep(n) { for (var i = 0; i < STEPS.length; i++) if (STEPS[i] > n) return STEPS[i]; return (Math.floor(n / 5000) + 1) * 5000; }
  function prevStep(n) { var p = 0; for (var i = 0; i < STEPS.length; i++) if (STEPS[i] <= n) p = STEPS[i]; return p; }
  /* All of India: the next round number (11900 -> 12000). */
  function indiaGoal(n) { var step = n < 1000 ? 100 : n < 10000 ? 500 : 1000; return { next: (Math.floor(n / step) + 1) * step, prev: Math.floor(n / step) * step }; }
  function ring(el, frac) {
    var on = el.querySelector('.on');
    on.setAttribute('stroke-dasharray', Math.max(0, Math.min(100, frac * 100)).toFixed(1) + ' 100');
  }
  function ringSvg(frac, cls) {
    var svg = s('svg', { viewBox: '0 0 64 64', class: 'nwx-ring' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' });
    s('circle', { cx: 32, cy: 32, r: 27 }, svg);
    s('circle', { class: 'on', cx: 32, cy: 32, r: 27, pathLength: 100, 'stroke-dasharray': '0 100' }, svg);
    ring(svg, frac);
    return svg;
  }

  /* ---- the figures ----------------------------------------------------------- */
  function clean(d) {
    if (!d || d.ok !== true || !Number.isSafeInteger(d.people) || d.people < 0 || !Array.isArray(d.list)) return null;
    var list = d.list.filter(function (r) {
      return r && typeof r.key === 'string' && typeof r.name === 'string' && r.name && Number.isSafeInteger(r.people) && r.people > 0;
    }).map(function (r) { return { key: r.key, name: r.name, state: typeof r.state === 'string' ? r.state : '', people: r.people, approx: r.approx === true, m: typeof r.m === 'string' ? r.m : r.key }; });
    return { people: d.people, approx: d.approx === true, districts: list.length, states: Number(d.states) || 0, list: list, updated_at: Number(d.updated_at) || Date.now() };
  }

  /* Places: one per map district (with the people of every listed district drawn in it), plus
     each listed district made after 2011, drawn in the district it came from. Where a name is in
     two states (West: Delhi and Sikkim), a district goes to its own state's shape. */
  function rebuild() {
    places = []; byId = {}; states = []; stateBy = {}; rankIn = {}; rankState = {};
    var rows = data ? data.list : [];
    feats.forEach(function (f) { f.rows = []; f.people = 0; f.approx = false; });
    var byKey = {};
    feats.forEach(function (f) { (byKey[f.k] = byKey[f.k] || []).push(f); });
    rows.forEach(function (r) {
      var fs = byKey[r.m] || [], same = fs.filter(function (f) { return f.s === r.state; });
      var f = (same.length ? same : fs)[0] || null;
      r.f = f;
      if (f) { f.rows.push(r); f.people += r.people; f.approx = f.approx || r.approx; }
    });
    feats.forEach(function (f) {
      var own = f.rows.filter(function (r) { return r.key === f.k; })[0];
      if (!own && f.rows.length) return;          // lit only by a newer district drawn inside it
      add({ id: f.s + '|' + f.k, key: f.k, name: own ? own.name : f.n, state: own ? own.state || f.s : f.s, people: own ? own.people : 0, approx: own ? own.approx : false, f: f });
    });
    rows.forEach(function (r) {
      var id = r.state + '|' + r.key;
      if (!byId[id]) add({ id: id, key: r.key, name: r.name, state: r.state, people: r.people, approx: r.approx, f: r.f, newer: !!r.f && r.f.k !== r.key });
    });
    // states: every state on the map, with its people and how many of its districts are lit
    feats.forEach(function (f) {
      var st = stateBy[f.s] || (stateBy[f.s] = { name: f.s, people: 0, approx: false, total: 0, lit: 0, feats: [] });
      st.total++; st.feats.push(f); if (f.people > 0) st.lit++;
    });
    rows.forEach(function (r) {
      if (!r.state) return;
      var st = stateBy[r.state] || (stateBy[r.state] = { name: r.state, people: 0, approx: false, total: 0, lit: 0, feats: [] });
      st.people += r.people; st.approx = st.approx || r.approx;
    });
    states = Object.keys(stateBy).map(function (k) { return stateBy[k]; }).filter(function (st) { return st.name; });
    // ranks: in India, and in each state
    var lit = places.filter(function (p) { return p.people > 0; }).sort(byPeople);
    lit.forEach(function (p, i) { rankIn[p.id] = i + 1; });
    var seen = {};
    lit.forEach(function (p) { seen[p.state] = (seen[p.state] || 0) + 1; rankState[p.id] = seen[p.state]; });
    states.slice().sort(function (a, b) { return b.people - a.people || a.name.localeCompare(b.name); })
      .forEach(function (st, i) { st.rank = st.people ? i + 1 : 0; });
  }
  function add(p) { places.push(p); byId[p.id] = p; }
  function byPeople(a, b) { return b.people - a.people || a.name.localeCompare(b.name); }
  function placeOf(id) { return byId[id] || null; }

  /* ---- the map ----------------------------------------------------------------- */
  function project(pt) { return [74 + (pt[0] - 68) * 23.3, 70 + (37 - pt[1]) * 24.7]; }
  function polys(g) { return g.type === 'Polygon' ? [g.coordinates] : g.coordinates; }
  function pathOf(g, box) {
    return polys(g).map(function (p) {
      return p.map(function (r) {
        return r.map(function (v, i) {
          var xy = project(v);
          if (box) { box[0] = Math.min(box[0], xy[0]); box[1] = Math.min(box[1], xy[1]); box[2] = Math.max(box[2], xy[0]); box[3] = Math.max(box[3], xy[1]); }
          return (i ? 'L' : 'M') + xy[0].toFixed(1) + ',' + xy[1].toFixed(1);
        }).join('') + 'Z';
      }).join('');
    }).join('');
  }
  function centroid(f) {
    var r = polys(f.g).sort(function (a, b) { return b[0].length - a[0].length; })[0][0], x = 0, y = 0;
    r.forEach(function (p) { x += p[0]; y += p[1]; });
    return project([x / r.length, y / r.length]);
  }
  function inside(pt, ring) {
    var c = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var a = ring[i], b = ring[j];
      if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function seeded(key) {
    var n = 2166136261;
    for (var i = 0; i < key.length; i++) n = Math.imul(n ^ key.charCodeAt(i), 16777619);
    return function () { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
  }
  function buildMap() {
    var g = q('.nwx-geo'), st = q('.nwx-states');
    feats = geo.districts.features.map(function (f, i) {
      var box = [Infinity, Infinity, -Infinity, -Infinity];
      var d = pathOf(f.geometry, box), p = f.properties;
      var node = s('path', { d: d, class: 'nwx-d', 'data-k': p.k, 'data-s': p.s }, g);
      var feat = { i: i, k: p.k, n: p.n, s: p.s, g: f.geometry, box: box, node: node, rows: [], people: 0, approx: false };
      node.addEventListener('click', function () { pickFeature(feat); });
      node.addEventListener('pointermove', function (e) { tip(feat, e); });
      node.addEventListener('pointerleave', function () { q('.nwx-tip').hidden = true; });
      return feat;
    });
    (geo.states && geo.states.features || []).forEach(function (f) { s('path', { d: pathOf(f.geometry), class: 'nwx-st' }, st); });
  }
  function pickFeature(f) {
    var own = byId[f.s + '|' + f.k] || (f.rows[0] && byId[f.rows[0].state + '|' + f.rows[0].key]);
    if (own) pick(own.id === picked ? '' : own.id, true);
  }
  function paintMap() {
    if (!geo) return;
    var stars = q('.nwx-stars');
    stars.replaceChildren();
    feats.forEach(function (f) {
      var b = data ? band3(f.people) : 'growing';
      f.band = b;
      f.node.setAttribute('data-band', data ? b : 'none');
      f.node.style.setProperty('--c', TONE[b]);
      f.node.setAttribute('fill-opacity', !data ? '.06' : b === 'strong' ? '.32' : b === 'growing' ? '.14' : '.05');
      if (!data) return;
      // lights: more for more people (never one per person: these are not where anyone is)
      var n = f.people ? Math.min(110, Math.max(2, Math.ceil(f.people / 4))) : 1;
      var rnd = seeded(f.s + '|' + f.k), poly = polys(f.g).sort(function (a, c) { return c[0].length - a[0].length; })[0], r0 = poly[0];
      var xs = r0.map(function (p) { return p[0]; }), ys = r0.map(function (p) { return p[1]; });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      for (var k = 0, tries = 0; k < n && tries < n * 45; tries++) {
        var pt = [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)];
        if (!inside(pt, r0) || poly.slice(1).some(function (hole) { return inside(pt, hole); })) continue;
        var xy = project(pt);
        s('circle', { cx: xy[0].toFixed(1), cy: xy[1].toFixed(1), r: b === 'strong' ? 1.15 : b === 'early' ? 1.25 : 0.85, class: 'nwx-star', 'data-band': b, 'data-r': b === 'strong' ? 1.15 : b === 'early' ? 1.25 : 0.85, style: '--c:' + TONE[b] + ';animation-delay:-' + (rnd() * 5).toFixed(2) + 's' }, stars);
        k++;
      }
    });
    q('#nwMap').setAttribute('data-lights', String(stars.childNodes.length));
    beacons();
    applyBand();
    highlight();
    sizeStars();
  }
  /* The brightest districts get a beacon and a name: picked from the live totals, spread so no
     two sit on top of each other, each label placed where it covers no other. */
  function beacons() {
    var bg = q('.nwx-beacons'), lb = q('.nwx-labels');
    bg.replaceChildren(); lb.replaceChildren();
    if (!data) return;
    var lit = feats.filter(function (f) { return f.people > 0; }).sort(function (a, b) { return b.people - a.people; });
    var featured = [], boxes = [], bright = lit.filter(function (f) { return f.people >= 100; }).map(centroid);
    for (var i = 0; i < lit.length && featured.length < 6; i++) {
      var c = centroid(lit[i]);
      if (featured.every(function (o) { return Math.hypot(o.c[0] - c[0], o.c[1] - c[1]) > 90; })) featured.push({ f: lit[i], c: c });
    }
    featured.forEach(function (o) {
      var f = o.f, x = o.c[0], y = o.c[1], b = band3(f.people), col = COLORS[b], v = '--c:' + TONE[b];
      var own = f.rows.filter(function (r) { return r.key === f.k; })[0], name = own ? own.name : f.n;
      var count = people(f.people, f.approx), w = Math.max(name.length * 7, count.length * 6) + 6;
      var order = x < 420 ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : [[1, -1], [1, 1], [-1, -1], [-1, 1]];
      var tries = order.map(function (d) { var tx = x + d[0] * 50, ly = y + d[1] * 14; return { sx: d[0], sy: d[1], tx: tx, ly: ly, box: [d[0] > 0 ? tx : tx - w, ly - 15, d[0] > 0 ? tx + w : tx, ly + 14] }; });
      var hit = function (bx) {
        return bx[0] < FULL[0] + 4 || bx[2] > FULL[0] + FULL[2] - 4 || boxes.some(function (z) { return bx[0] < z[2] && bx[2] > z[0] && bx[1] < z[3] && bx[3] > z[1]; }) ||
          bright.some(function (p) { return p[0] > bx[0] - 6 && p[0] < bx[2] + 6 && p[1] > bx[1] - 6 && p[1] < bx[3] + 6; });
      };
      var t = tries.filter(function (t) { return !hit(t.box); })[0] || tries[0];
      boxes.push(t.box);
      s('circle', { cx: x, cy: y, r: 5, fill: col, opacity: '.4', filter: 'url(#nwx-glow)', class: 'nwx-bg', style: v }, bg);
      s('circle', { cx: x, cy: y, r: 5, fill: 'none', stroke: col, 'stroke-width': '.8', class: 'nwx-pulse', style: v }, bg);
      s('circle', { cx: x, cy: y, r: 2.6, fill: col, class: 'nwx-bd', style: v }, bg);
      s('path', { d: 'M' + (x + t.sx * 6) + ',' + y + 'l' + t.sx * 20 + ',' + t.sy * 14 + 'h' + t.sx * 22, fill: 'none', stroke: col, 'stroke-opacity': '.6', 'stroke-width': '.6', class: 'nwx-bl', style: v }, lb);
      var anchor = t.sx > 0 ? 'start' : 'end';
      s('text', { x: t.tx, y: t.ly - 3, 'text-anchor': anchor }, lb).textContent = name;
      s('text', { x: t.tx, y: t.ly + 11, class: 'nwx-count-t', 'text-anchor': anchor }, lb).textContent = count;
    });
  }
  function applyBand() {
    feats.forEach(function (f) { f.node.classList.toggle('muted', band !== 'all' && f.band !== band); });
    q('.nwx-stars').classList.toggle('only', band !== 'all');
    q('.nwx-stars').setAttribute('data-only', band);
  }
  function tip(f, e) {
    var t = q('.nwx-tip'), own = f.rows.filter(function (r) { return r.key === f.k; })[0];
    t.replaceChildren(h('b', '', own ? own.name : f.n));
    var lines = f.rows.length ? f.rows.map(function (r) { return (r.key === f.k ? '' : r.name + ': ') + people(r.people, r.approx); }) : [data ? T('Nobody yet. Be the first.', 'अभी कोई नहीं। पहले आप बनिए।') : T('Counting...', 'गिनती जारी...')];
    lines.unshift(f.s);
    lines.forEach(function (l) { t.appendChild(h('small', '', l)); });
    var box = q('.nwx-universe').getBoundingClientRect();
    t.hidden = false;
    t.style.left = Math.max(0, Math.min(e.clientX - box.left + 14, box.width - t.offsetWidth)) + 'px';
    t.style.top = Math.max(0, Math.min(e.clientY - box.top - t.offsetHeight - 12, box.height - t.offsetHeight)) + 'px';
  }
  function highlight() {
    if (!geo) return;
    var p = picked && placeOf(picked), f = p && p.f;
    feats.forEach(function (x) {
      x.node.classList.toggle('picked', x === f);
      x.node.classList.toggle('in-state', !!pickedState && x.s === pickedState);
    });
    q('.nwx-geo').classList.toggle('focus', !!pickedState);
    if (f) q('.nwx-geo').appendChild(f.node);   // on top, so its outline shows whole
    q('#nwMap').setAttribute('data-picked', p ? p.id : pickedState ? 'state:' + pickedState : '');
  }

  /* Zoom: the map's viewBox glides to the district or state picked, and back. */
  function zoomTo(box) {
    var target = FULL.slice();
    if (box) {
      var w = box[2] - box[0], hh = box[3] - box[1], side = Math.max(w * 1.5, hh * 1.5, 110);
      var cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
      var asp = FULL[2] / FULL[3];
      target = [cx - side * asp / 2, cy - side / 2, side * asp, side];
    }
    cancelAnimationFrame(zoomAnim);
    var from = view.slice(), t0 = performance.now(), dur = reduced ? 0 : 650, svg = q('#nwMap');
    svg.classList.toggle('zoomed', !!box);
    $('nwZoomOut').hidden = !box;
    view = target;
    sizeStars();
    (function step(t) {
      var k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
      var vb = from.map(function (v, i) { return v + (target[i] - v) * e; });
      svg.setAttribute('viewBox', vb.map(function (v) { return v.toFixed(2); }).join(' '));
      if (k < 1) zoomAnim = requestAnimationFrame(step);
    })(t0);
  }
  function boxOf(fs) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    fs.forEach(function (f) { b[0] = Math.min(b[0], f.box[0]); b[1] = Math.min(b[1], f.box[1]); b[2] = Math.max(b[2], f.box[2]); b[3] = Math.max(b[3], f.box[3]); });
    return isFinite(b[0]) ? b : null;
  }
  /* Lights keep their size on screen as the map zooms. */
  function sizeStars() {
    var k = view[2] / FULL[2];
    var stars = q('.nwx-stars').childNodes;
    for (var i = 0; i < stars.length; i++) stars[i].setAttribute('r', (Number(stars[i].getAttribute('data-r')) * Math.max(k, 0.08) * (k < 1 ? 1.6 : 1)).toFixed(2));
  }

  /* ---- picking --------------------------------------------------------------- */
  function pick(id, fromMap) {
    picked = id || '';
    pickedState = '';
    var p = placeOf(picked);
    if (picked && !p) picked = '';
    keepInAddress();
    highlight();
    card();
    if (geo) zoomTo(p && p.f ? p.f.box : null);
    if (!fromMap && p) scrollToMap();
  }
  function pickState(name, quiet) {
    var st = stateBy[name];
    if (!st) return;
    picked = ''; pickedState = name;
    keepInAddress();
    highlight();
    card();
    if (geo) zoomTo(boxOf(st.feats));
    if (!quiet) scrollToMap();
  }
  function scrollToMap() {
    var m = $('map');
    if (!m) return;
    var r = m.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight * 0.4) m.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
  function keepInAddress() {
    try {
      var url = new URL(location.href);
      url.searchParams.delete('district'); url.searchParams.delete('state');
      if (picked) url.searchParams.set('district', picked);
      if (pickedState) url.searchParams.set('state', pickedState);
      history.replaceState(null, '', url);
    } catch (e) { /* old browser */ }
  }
  function shareUrl() {
    var url = new URL('/network', SITE);
    if (picked) url.searchParams.set('district', picked);
    if (pickedState) url.searchParams.set('state', pickedState);
    return url.href;
  }
  function inviteText() {
    var p = placeOf(picked), st = pickedState && stateBy[pickedState];
    if (p && !p.people) return T('Nobody in ' + p.name + ' has joined Rapid Response yet. Be the first with me? It is free: offer one kind of help for animals when you can.',
      p.name + ' में अभी तक कोई रैपिड रिस्पॉन्स से नहीं जुड़ा। मेरे साथ पहले बनेंगे? यह मुफ़्त है: जब हो सके, जानवरों के लिए एक तरह की मदद दीजिए।');
    if (p) return T(p.name + ' has ' + people(p.people, p.approx) + ' helping animals on Rapid Response. Join us and make it ' + nextStep(p.people) + '. It is free.',
      p.name + ' में ' + people(p.people, p.approx) + ' रैपिड रिस्पॉन्स पर जानवरों की मदद कर रहे हैं। जुड़िए और इसे ' + nextStep(p.people) + ' कीजिए। यह मुफ़्त है।');
    if (st) return T(st.lit + ' of ' + st.total + ' districts in ' + st.name + ' are lit up on Rapid Response. Help light the rest. It is free.',
      st.name + ' के ' + st.total + ' में से ' + st.lit + ' ज़िले रैपिड रिस्पॉन्स पर रोशन हैं। बाकी को रोशन करने में मदद कीजिए। यह मुफ़्त है।');
    return T((data ? num(data.people, data.approx) + ' people across India are helping animals, district by district. ' : 'People across India are helping animals, district by district. ') + 'Is your district on the map? Join Rapid Response, free.',
      (data ? 'पूरे भारत में ' + num(data.people, data.approx) + ' लोग ज़िला दर ज़िला जानवरों की मदद कर रहे हैं। ' : 'पूरे भारत में लोग ज़िला दर ज़िला जानवरों की मदद कर रहे हैं। ') + 'क्या आपका ज़िला नक्शे पर है? रैपिड रिस्पॉन्स से मुफ़्त जुड़िए।');
  }
  function whatsapp() { return 'https://wa.me/?text=' + encodeURIComponent(inviteText() + ' ' + shareUrl()); }

  /* ---- the card beside the map ------------------------------------------------- */
  function joinHref() { return isIOS ? IOS : PLAY; }
  function actions(card, joinLabel) {
    var go = h('div', 'nwx-card-go');
    var a = h('a', 'nwx-btn', joinLabel); a.href = joinHref(); a.rel = 'noopener';
    go.appendChild(a);
    if (!isAndroid && !isIOS) { var b = h('a', 'nwx-btn alt', T('iPhone', 'आईफ़ोन')); b.href = IOS; b.rel = 'noopener'; go.appendChild(b); }
    card.appendChild(go);
    var share = h('div', 'nwx-share');
    var wa = h('a', 'nwx-wa', T('Invite on WhatsApp', 'व्हाट्सऐप पर बुलाइए')); wa.href = whatsapp(); wa.target = '_blank'; wa.rel = 'noopener';
    var cp = h('button', 'nwx-copy', T('Copy link', 'लिंक कॉपी करें')); cp.type = 'button';
    var said = h('span', 'nwx-said'); said.setAttribute('role', 'status');
    cp.onclick = function () {
      var text = inviteText() + ' ' + shareUrl();
      var done = function () { said.textContent = T('Link copied. Send it to one friend.', 'लिंक कॉपी हो गया। एक दोस्त को भेजिए।'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { said.textContent = shareUrl(); });
      else said.textContent = shareUrl();
    };
    share.append(wa, cp, said);
    card.appendChild(share);
  }
  function back(card) {
    var b = h('button', 'nwx-back', T('All of India', 'पूरा भारत')); b.type = 'button';
    b.onclick = function () { pick(''); };
    card.appendChild(b);
  }
  function card() {
    var c = $('nwCard');
    c.replaceChildren();
    c.removeAttribute('data-band');
    var p = placeOf(picked), st = pickedState && stateBy[pickedState];
    if (p) return districtCard(c, p);
    if (st) return stateCard(c, st);
    // all of India
    c.appendChild(h('p', 'nwx-card-k', T('All of India', 'पूरा भारत')));
    var big = h('p', 'nwx-card-n'); big.id = 'nwNum';
    if (data) { big.appendChild(h('strong', '', num(data.people, data.approx))); big.appendChild(h('span', '', T('people', 'लोग'))); }
    c.appendChild(big);
    c.appendChild(h('p', 'nwx-card-sub', !data ? (failed ? T('The numbers could not be loaded.', 'आँकड़े लोड नहीं हो सके।') : T('Counting the network...', 'नेटवर्क गिना जा रहा है...'))
      : data.list.length ? T('in ' + num(data.districts) + (data.districts === 1 ? ' district' : ' districts') + (data.states ? ' across ' + num(data.states) + (data.states === 1 ? ' state' : ' states') : '') + '. Tap any district on the map, or find yours above.',
        (data.states ? num(data.states) + ' राज्यों के ' : '') + num(data.districts) + ' ज़िलों में। नक्शे पर कोई भी ज़िला छुइए, या ऊपर अपना ज़िला खोजिए।')
      : T('Counting starts as people join. Be the first in your district.', 'लोगों के जुड़ने के साथ गिनती शुरू होती है। अपने ज़िले में पहले बनिए।')));
    if (data && data.list.length) {
      var top = places.filter(function (x) { return x.people > 0; }).sort(byPeople).slice(0, 3);
      var mini = h('div', 'nwx-mini');
      mini.appendChild(h('p', 'nwx-mini-k', T('Leading the way', 'सबसे आगे')));
      top.forEach(function (x, i) {
        var b = h('button', 'nwx-mini-row'); b.type = 'button';
        b.append(h('span', 'nwx-medal m' + (i + 1), String(i + 1)), h('b', '', x.name), h('span', 'nwx-mini-n', num(x.people, x.approx)));
        b.onclick = function () { pick(x.id); };
        mini.appendChild(b);
      });
      c.appendChild(mini);
    }
    actions(c, isAndroid || isIOS ? T('Join today', 'आज ही जुड़िए') : T('Join on Android', 'एंड्रॉयड पर जुड़िए'));
  }
  function districtCard(c, p) {
    var b = band3(p.people);
    c.setAttribute('data-band', b);
    c.style.setProperty('--c', TONE[b]);
    c.appendChild(h('p', 'nwx-card-k', b === 'strong' ? T('A district to celebrate', 'जश्न मनाने लायक ज़िला') : b === 'growing' ? T('Growing something good', 'कुछ अच्छा बढ़ रहा है') : T('Waiting for its first light', 'पहली रोशनी का इंतज़ार')));
    var title = h('h2', 'nwx-card-t'); title.id = 'nwPlace';
    title.textContent = p.name;
    c.appendChild(title);
    c.appendChild(h('p', 'nwx-card-st', p.state + (p.newer && p.f ? T(' · drawn inside ' + p.f.n + ' on the map', ' · नक्शे पर ' + p.f.n + ' के अंदर') : '')));
    if (p.people) {
      var big = h('p', 'nwx-card-n'); big.id = 'nwNum';
      big.append(h('strong', '', num(p.people, p.approx)), h('span', '', p.people === 1 && !p.approx ? T('person', 'व्यक्ति') : T('people', 'लोग')));
      c.appendChild(big);
      var lv = level(p.people), r = rankIn[p.id], rs = rankState[p.id];
      var badges = h('div', 'nwx-badges');
      if (lv) badges.appendChild(h('span', 'nwx-badge', T(lv[1], lv[2])));
      if (r) badges.appendChild(h('span', 'nwx-badge rank' + (r <= 3 ? ' m' + r : ''), T('#' + r + ' in India', 'भारत में #' + r)));
      if (rs) badges.appendChild(h('span', 'nwx-badge', T('#' + rs + ' in ' + p.state, p.state + ' में #' + rs)));
      c.appendChild(badges);
      c.appendChild(h('p', 'nwx-card-sub', b === 'strong' ? T('Thank you, ' + p.name + '. What a community. Add your kindness to it.', 'धन्यवाद, ' + p.name + '। क्या समुदाय है। इसमें अपनी दया जोड़िए।')
        : T(p.name + ' is coming together. One more person makes a real difference here.', p.name + ' जुड़ रहा है। यहाँ एक और इंसान से सच में फ़र्क़ पड़ता है।')));
      var nx = nextStep(p.people), pv = prevStep(p.people), nl = level(nx);
      var goal = h('div', 'nwx-goal in-card');
      goal.appendChild(ringSvg((p.people - pv) / Math.max(1, nx - pv)));
      var gt = h('div');
      gt.append(h('p', 'nwx-goal-k', T('Next milestone: ' + nx, 'अगला पड़ाव: ' + nx)),
        h('p', 'nwx-goal-t', T((nx - p.people) + ' more ' + (nx - p.people === 1 ? 'person' : 'people') + ' to ' + (nl && nl[0] === nx ? 'become ' + nl[1] : 'reach ' + nx) + '.', (nx - p.people) + ' और लोग, ' + (nl && nl[0] === nx ? nl[2] + ' बनने के लिए' : nx + ' तक पहुँचने के लिए') + '।')));
      goal.appendChild(gt);
      c.appendChild(goal);
      actions(c, T('Join ' + p.name, p.name + ' से जुड़िए'));
    } else {
      var none = h('p', 'nwx-card-n zero'); none.id = 'nwNum';
      none.append(h('strong', '', '0'), h('span', '', T('people', 'लोग')));
      c.appendChild(none);
      c.appendChild(h('p', 'nwx-card-sub', T('Nobody here yet. Be the first. The first person to join lights ' + p.name + ' up on this map.', 'यहाँ अभी कोई नहीं। पहले आप बनिए। जुड़ने वाला पहला इंसान ' + p.name + ' को इस नक्शे पर रोशन करेगा।')));
      var st = stateBy[p.state];
      if (st && st.lit) c.appendChild(h('p', 'nwx-card-hint', T(st.lit + ' of ' + st.total + ' districts in ' + p.state + ' are already lit.', p.state + ' के ' + st.total + ' में से ' + st.lit + ' ज़िले पहले से रोशन हैं।')));
      actions(c, T('Be the first in ' + p.name, p.name + ' में पहले बनिए'));
    }
    back(c);
  }
  function stateCard(c, st) {
    var frac = st.total ? st.lit / st.total : 0, b = band3(st.people);
    c.setAttribute('data-band', b);
    c.style.setProperty('--c', TONE[b]);
    c.appendChild(h('p', 'nwx-card-k', st.lit === st.total && st.total ? T('Every district lit', 'हर ज़िला रोशन') : T('Light up your state', 'अपना राज्य रोशन कीजिए')));
    var title = h('h2', 'nwx-card-t'); title.id = 'nwPlace'; title.textContent = st.name;
    c.appendChild(title);
    var big = h('p', 'nwx-card-n'); big.id = 'nwNum';
    big.append(h('strong', '', num(st.people, st.approx)), h('span', '', T('people', 'लोग')));
    c.appendChild(big);
    var badges = h('div', 'nwx-badges');
    if (st.rank) badges.appendChild(h('span', 'nwx-badge rank' + (st.rank <= 3 ? ' m' + st.rank : ''), T('#' + st.rank + ' state in India', 'भारत में #' + st.rank + ' राज्य')));
    c.appendChild(badges);
    var goal = h('div', 'nwx-goal in-card');
    goal.appendChild(ringSvg(frac));
    var gt = h('div');
    gt.append(h('p', 'nwx-goal-k', T(st.lit + ' of ' + st.total + ' districts lit', st.total + ' में से ' + st.lit + ' ज़िले रोशन')),
      h('p', 'nwx-goal-t', st.lit === st.total ? T('All of them. Thank you, ' + st.name + '.', 'सभी। धन्यवाद, ' + st.name + '।') : T((st.total - st.lit) + ' still waiting for their first member.', (st.total - st.lit) + ' अभी अपने पहले सदस्य के इंतज़ार में।')));
    goal.appendChild(gt);
    c.appendChild(goal);
    var waiting = st.feats.filter(function (f) { return !f.people; }).map(function (f) { return byId[f.s + '|' + f.k]; }).filter(Boolean)
      .sort(function (a, z) { return a.name.localeCompare(z.name); });
    if (waiting.length) {
      c.appendChild(h('p', 'nwx-mini-k', T('Be the first in', 'यहाँ पहले बनिए')));
      var chips = h('div', 'nwx-chips');
      waiting.slice(0, 8).forEach(function (p) { var b2 = h('button', 'nwx-chip', p.name); b2.type = 'button'; b2.onclick = function () { pick(p.id); }; chips.appendChild(b2); });
      if (waiting.length > 8) chips.appendChild(h('span', 'nwx-chip-more', T('and ' + (waiting.length - 8) + ' more', 'और ' + (waiting.length - 8))));
      c.appendChild(chips);
    }
    actions(c, T('Join in ' + st.name, st.name + ' में जुड़िए'));
    back(c);
  }

  /* ---- search: districts and states, as you type ------------------------------ */
  function search() {
    var box = $('nwResults'), v = $('nwSearch').value.trim().toLowerCase();
    box.replaceChildren();
    if (!v) { box.hidden = true; return; }
    var pre = function (name) { return name.toLowerCase().indexOf(v) === 0 ? 0 : 1; };
    var st = states.filter(function (x) { return x.name.toLowerCase().indexOf(v) >= 0; }).map(function (x) { return { st: x, score: pre(x.name), k: 0 }; }).slice(0, 2);
    var ds = places.filter(function (p) { return (p.name + ' ' + p.state).toLowerCase().indexOf(v) >= 0; })
      .map(function (p) { return { p: p, score: pre(p.name), k: 1 }; });
    // names that start with what was typed come first; among those, a state before its districts
    st.concat(ds).sort(function (a, b) { return a.score - b.score || a.k - b.k || (a.p && b.p ? byPeople(a.p, b.p) : 0); }).slice(0, 7).forEach(function (r) {
      var b = h('button', 'nwx-res'); b.type = 'button';
      if (r.st) {
        var x = r.st;
        b.append(h('b', '', x.name), h('small', '', T('State', 'राज्य') + ' · ' + T(x.lit + ' of ' + x.total + ' districts lit', x.total + ' में से ' + x.lit + ' रोशन')));
        b.onclick = function () { $('nwSearch').value = ''; box.hidden = true; pickState(x.name); };
      } else {
        var p = r.p;
        b.append(h('b', '', p.name), h('small', '', p.state + ' · ' + (p.people ? people(p.people, p.approx) : T('be the first', 'पहले बनिए'))));
        b.setAttribute('data-band', band3(p.people));
        b.onclick = function () { $('nwSearch').value = ''; box.hidden = true; pick(p.id); };
      }
      box.appendChild(b);
    });
    if (!st.length && !ds.length) box.appendChild(h('p', 'nwx-empty', places.length ? T('No district matches that.', 'ऐसा कोई ज़िला नहीं मिला।') : T('The districts are still loading.', 'ज़िले अभी लोड हो रहे हैं।')));
    box.hidden = false;
  }

  /* ---- the leaderboards ------------------------------------------------------------ */
  function boards() {
    var el = $('nwBoard'), note = $('nwBoardNote'), more = $('nwMore');
    el.replaceChildren(); more.hidden = true;
    el.setAttribute('data-board', board);
    qa('[data-board]').forEach(function (b) { if (b.tagName === 'BUTTON') b.setAttribute('aria-selected', String(b.getAttribute('data-board') === board)); });
    if (!data) { note.textContent = ''; el.appendChild(h('p', 'nwx-empty', failed ? T('The leaderboard appears once the numbers load.', 'आँकड़े आते ही लीडरबोर्ड दिखेगा।') : T('Counting the network...', 'नेटवर्क गिना जा रहा है...'))); return; }
    if (board === 'districts') {
      var lit = places.filter(function (p) { return p.people > 0; }).sort(byPeople);
      note.textContent = T('The districts with the most people ready to help. Thank you, all of you.', 'सबसे ज़्यादा मदद को तैयार लोगों वाले ज़िले। आप सबका धन्यवाद।');
      if (!lit.length) { el.appendChild(h('p', 'nwx-empty', T('No districts yet. Be the first in yours.', 'अभी कोई ज़िला नहीं। अपने ज़िले में पहले बनिए।'))); return; }
      podium(el, lit.slice(0, 3).map(function (p) { return { name: p.name, sub: p.state, n: num(p.people, p.approx), go: function () { pick(p.id); } }; }));
      var rest = lit.slice(3, shown);
      list(el, rest.map(function (p, i) {
        var lv = level(p.people);
        return { rank: i + 4, name: p.name, sub: p.state + (lv ? ' · ' + T(lv[1], lv[2]) : ''), n: num(p.people, p.approx), band: band3(p.people), go: function () { pick(p.id); } };
      }));
      moreBtn(lit.length);
    } else if (board === 'states') {
      var ss = states.filter(function (x) { return x.people > 0; }).sort(function (a, b) { return b.people - a.people || a.name.localeCompare(b.name); });
      note.textContent = T('Every person in a state, added up. Tap a state to see its districts.', 'राज्य के सभी लोग, जोड़कर। किसी राज्य को छूकर उसके ज़िले देखिए।');
      podium(el, ss.slice(0, 3).map(function (x) { return { name: x.name, sub: T(x.lit + ' districts lit', x.lit + ' ज़िले रोशन'), n: num(x.people, x.approx), go: function () { pickState(x.name); } }; }));
      list(el, ss.slice(3, shown).map(function (x, i) { return { rank: i + 4, name: x.name, sub: T(x.lit + ' of ' + x.total + ' districts lit', x.total + ' में से ' + x.lit + ' ज़िले रोशन'), n: num(x.people, x.approx), band: band3(x.people), go: function () { pickState(x.name); } }; }));
      moreBtn(ss.length);
    } else if (board === 'reach') {
      var rr = states.filter(function (x) { return x.total > 0 && x.lit > 0; }).sort(function (a, b) { return b.lit / b.total - a.lit / a.total || b.lit - a.lit || a.name.localeCompare(b.name); });
      var full = rr.filter(function (x) { return x.lit === x.total; }), race = rr.filter(function (x) { return x.lit < x.total; });
      note.textContent = T('The share of a state\'s districts with at least one member. The race to light every district.', 'राज्य के कितने ज़िलों में कम से कम एक सदस्य है। हर ज़िले को रोशन करने की दौड़।');
      if (full.length) {
        // the hall of fame: every district lit
        var fame = h('div', 'nwx-fame');
        fame.appendChild(h('p', 'nwx-fame-k', T('Every district lit. Thank you, ' + full.length + (full.length === 1 ? ' state and union territory.' : ' states and union territories.'), 'हर ज़िला रोशन। धन्यवाद, ' + full.length + ' राज्य और केंद्र शासित प्रदेश।')));
        var chips = h('div', 'nwx-fame-chips');
        full.forEach(function (x) { var b = h('button', 'nwx-fame-chip', x.name); b.type = 'button'; b.onclick = function () { pickState(x.name); }; chips.appendChild(b); });
        fame.appendChild(chips);
        el.appendChild(fame);
      }
      if (race.length) el.appendChild(h('p', 'nwx-race-k', T('In the race', 'दौड़ में')));
      list(el, race.slice(0, shown).map(function (x, i) {
        var pct = Math.round(x.lit / x.total * 100);
        return { rank: i + 1, name: x.name, sub: T(x.lit + ' of ' + x.total + ' lit · ' + (x.total - x.lit) + ' waiting for their first member', x.total + ' में से ' + x.lit + ' रोशन · ' + (x.total - x.lit) + ' पहले सदस्य के इंतज़ार में'), n: pct + '%', ring: x.lit / x.total, band: 'growing', go: function () { pickState(x.name); } };
      }), true);
      moreBtn(race.length);
    } else {
      var wait = places.filter(function (p) { return !p.people && p.f; });
      var inState = waitState ? wait.filter(function (p) { return p.state === waitState; }) : wait;
      note.textContent = T(wait.length + ' districts have nobody yet. The first person to join lights one up. Is one of them yours?', wait.length + ' ज़िलों में अभी कोई नहीं। जुड़ने वाला पहला इंसान एक को रोशन करता है। क्या इनमें आपका है?');
      var pickBox = h('label', 'nwx-wait-pick');
      pickBox.appendChild(h('span', '', T('State', 'राज्य')));
      var sel = document.createElement('select');
      sel.appendChild(new Option(T('All states', 'सभी राज्य') + ' (' + wait.length + ')', ''));
      states.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (x) {
        var n = wait.filter(function (p) { return p.state === x.name; }).length;
        if (n) sel.appendChild(new Option(x.name + ' (' + n + ')', x.name));
      });
      sel.value = waitState;
      sel.onchange = function () { waitState = sel.value; shown = 10; boards(); };
      pickBox.appendChild(sel);
      el.appendChild(pickBox);
      inState.sort(function (a, b) { return a.state.localeCompare(b.state) || a.name.localeCompare(b.name); });
      var grid = h('div', 'nwx-wait');
      inState.slice(0, shown * 2).forEach(function (p) {
        var b = h('button', 'nwx-wait-d'); b.type = 'button';
        b.append(h('i', '', ''), h('b', '', p.name), h('small', '', p.state), h('span', '', T('Be the first', 'पहले बनिए')));
        b.onclick = function () { pick(p.id); };
        grid.appendChild(b);
      });
      if (!inState.length) grid.appendChild(h('p', 'nwx-empty', T('Every district here is lit. Thank you!', 'यहाँ हर ज़िला रोशन है। धन्यवाद!')));
      el.appendChild(grid);
      if (inState.length > shown * 2) { more.hidden = false; more.textContent = T('+ Show more', '+ और दिखाइए'); }
    }
  }
  function moreBtn(total) {
    var more = $('nwMore');
    if (total > shown) { more.hidden = false; more.textContent = T('+ Show more', '+ और दिखाइए'); }
  }
  function podium(el, top) {
    if (!top.length) return;
    var pod = h('div', 'nwx-podium');
    [1, 0, 2].forEach(function (i) {
      var x = top[i];
      if (!x) return;
      var b = h('button', 'nwx-pod p' + (i + 1)); b.type = 'button';
      b.append(h('span', 'nwx-medal m' + (i + 1), String(i + 1)), h('b', '', x.name), h('small', '', x.sub), h('strong', '', x.n));
      b.onclick = x.go;
      pod.appendChild(b);
    });
    el.appendChild(pod);
  }
  function list(el, rows, rings) {
    if (!rows.length) return;
    var ol = h('div', 'nwx-rows');
    rows.forEach(function (r) {
      var b = h('button', 'nwx-row'); b.type = 'button';
      b.setAttribute('data-band', r.band);
      b.style.setProperty('--c', TONE[r.band]);
      b.appendChild(h('span', 'nwx-rank' + (rings && r.rank <= 3 ? ' nwx-medal m' + r.rank : ''), String(r.rank)));
      var nm = h('span', 'nwx-row-name'); nm.append(h('b', '', r.name), h('small', '', r.sub));
      b.appendChild(nm);
      if (r.ring !== undefined) b.appendChild(ringSvg(r.ring, 'small'));
      b.appendChild(h('strong', 'nwx-row-n', r.n));
      b.onclick = r.go;
      ol.appendChild(b);
    });
    el.appendChild(ol);
  }

  /* ---- the hero ------------------------------------------------------------------- */
  function counts(animate) {
    // lit: the districts in the list (newer ones included); waiting: map districts with nobody yet
    var lit = data ? data.districts : 0;
    var waiting = feats.length ? feats.filter(function (f) { return !f.people; }).length : 0;
    var vals = { people: data ? data.people : 0, lit: data ? lit : 0, waiting: data && feats.length ? waiting : 0, states: data ? data.states : 0 };
    qa('[data-n]').forEach(function (el) {
      var k = el.getAttribute('data-n'), v = vals[k], approx = k === 'people' && data && data.approx;
      if (!data || (k === 'waiting' && !feats.length)) { el.textContent = '...'; return; }
      if (!animate || reduced) { el.textContent = num(v, approx); return; }
      var t0 = performance.now();
      (function tick(t) {
        var p = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - p, 3);
        el.textContent = num(Math.round(v * e), approx && p === 1);
        if (p < 1) requestAnimationFrame(tick);
      })(t0);
    });
    var g = $('nwGoal');
    if (!data || !data.people) { g.hidden = true; return; }
    var goal = indiaGoal(data.people);
    g.hidden = false;
    ring(g.querySelector('svg'), (data.people - goal.prev) / (goal.next - goal.prev));
    $('nwGoalK').textContent = T('Next milestone for India: ' + goal.next, 'भारत का अगला पड़ाव: ' + goal.next);
    $('nwGoalT').textContent = T((goal.next - data.people) + ' more people. Bring one friend.', (goal.next - data.people) + ' और लोग। एक दोस्त को साथ लाइए।');
  }
  /* Today's line: picked once per visit (rr-join.js), redrawn in the other language when it is
     switched. The button goes to this phone's store. */
  function renderJoin() {
    var a = $('nwJoinA'), b = $('nwJoinB'), ca = $('nwCallA'), cb = $('nwCallB'), cs = $('nwCallShare');
    [a, ca].forEach(function (x) { x.href = joinHref(); x.textContent = isAndroid || isIOS ? T('Join today', 'आज ही जुड़िए') : T('Join on Android', 'एंड्रॉयड पर जुड़िए'); });
    [b, cb].forEach(function (x) { x.hidden = isAndroid || isIOS; x.textContent = T('iPhone', 'आईफ़ोन'); });
    cs.textContent = T('Invite a friend on WhatsApp', 'व्हाट्सऐप पर दोस्त को बुलाइए');
    cs.href = 'https://wa.me/?text=' + encodeURIComponent(T('Is your district on the map? People across India are helping animals, district by district. Join Rapid Response, free.', 'क्या आपका ज़िला नक्शे पर है? पूरे भारत में लोग ज़िला दर ज़िला जानवरों की मदद कर रहे हैं। रैपिड रिस्पॉन्स से मुफ़्त जुड़िए।') + ' ' + SITE + '/network');
    if (!joinLine) return;
    $('nwJoinK').textContent = T('Today', 'आज');
    $('nwJoinLine').textContent = lang() === 'hi' ? joinLine.hi : joinLine.en;
    $('nwJoinSmall').textContent = T('Free. Join if you can offer at least one kind of help.', 'मुफ़्त। जुड़िए, अगर आप कम से कम एक तरह की मदद दे सकते हैं।');
    $('nwJoin').hidden = false;
  }
  function chooseJoin(d) {
    if (joinLine || !window.RRTJoin) return;
    joinLine = window.RRTJoin.pick('long', d);
    $('nwJoin').setAttribute('data-line', joinLine ? String(joinLine.i) : '');
    renderJoin();
  }
  function status(text, live, retry) {
    var el = $('nwStatus');
    el.classList.toggle('live', !!live);
    el.querySelector('span').textContent = text;
    var b = el.querySelector('button');
    if (retry && !b) { b = document.createElement('button'); b.type = 'button'; b.onclick = load; el.appendChild(b); }
    if (b) { b.hidden = !retry; b.textContent = T('Try again', 'फिर कोशिश करें'); }
  }

  /* ---- drawing everything in the current language ------------------------------ */
  function paint() {
    $('nwSearch').placeholder = T('Find your district or state', 'अपना ज़िला या राज्य खोजिए');
    $('nwSearch').setAttribute('aria-label', T('Find your district or state', 'अपना ज़िला या राज्य खोजिए'));
    q('#nwMap').setAttribute('aria-label', T("Map of India's districts, coloured by how many people have joined", 'भारत के ज़िलों का नक्शा, रंग बताता है कितने लोग जुड़े हैं'));
    $('nwZoomOut').textContent = T('Show all of India', 'पूरा भारत दिखाइए');
    var m = q('.nwx-motion');
    m.textContent = animated ? T('Pause motion', 'हलचल रोकिए') : T('Play motion', 'हलचल चलाइए');
    m.setAttribute('aria-pressed', String(animated));
    q('#nwMap').classList.toggle('paused', !animated);
    $('nwMapErr').textContent = T('The map could not be loaded. The numbers, the search and the leaderboards still work.', 'नक्शा लोड नहीं हो सका। आँकड़े, खोज और लीडरबोर्ड फिर भी चलते हैं।');
    counts(false);
    card();
    boards();
    renderJoin();
    if (data) status(T('Updated at ', '') + when(data.updated_at) + T('', ' पर अपडेट'), true);
    else if (failed) status(navigator.onLine === false ? T('You are offline.', 'आप ऑफ़लाइन हैं।') : T('The numbers could not be loaded.', 'आँकड़े लोड नहीं हो सके।'), false, true);
    else status(T('Loading the latest numbers', 'ताज़ा आँकड़े आ रहे हैं'), false);
  }
  function refreshAll(animate) {
    rebuild();
    if (picked && !placeOf(picked)) picked = '';
    paintMap();
    paint();
    if (animate && !counted) { counted = true; counts(true); }
  }

  /* ---- loading --------------------------------------------------------------------- */
  function load() {
    if (inflight) return;
    inflight = true;
    failed = false;
    if (!data) paint();
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 12000);
    fetch(API, { signal: ctl ? ctl.signal : undefined, credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) {
        clearTimeout(timer); inflight = false;
        var c = clean(d);
        if (!c) throw new Error('bad data');
        data = c;
        chooseJoin(data);
        refreshAll(true);
        fromAddress();
      })
      .catch(function () { clearTimeout(timer); inflight = false; if (!data) failed = true; paint(); chooseJoin(null); });
  }
  function loadMap() {
    fetch(MAP_DATA, { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (g) {
        if (!g || !g.districts || !g.districts.features || !g.districts.features.length) throw new Error('bad map');
        geo = g;
        buildMap();
        refreshAll(!!data);
        fromAddress();
      })
      .catch(function () { $('nwMapErr').hidden = false; q('.nwx-universe').classList.add('broken'); });
  }
  /* A shared link opens on its district or state, once both the map and the figures are in. */
  var fromLink = (function () { try { var u = new URL(location.href); return { d: u.searchParams.get('district'), s: u.searchParams.get('state') }; } catch (e) { return {}; } })();
  function fromAddress() {
    if (!data || !geo || (!fromLink.d && !fromLink.s)) return;
    var d = fromLink.d, st = fromLink.s;
    fromLink = {};
    if (d && placeOf(d)) pick(d, true);
    else if (st && stateBy[st]) pickState(st, true);
  }

  /* ---- wiring ------------------------------------------------------------------------ */
  $('nwSearch').addEventListener('input', search);
  $('nwSearch').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { var first = $('nwResults').querySelector('button'); if (first) first.click(); }
    if (e.key === 'Escape') { $('nwSearch').value = ''; search(); }
  });
  $('nwZoomOut').onclick = function () { pick(''); };
  qa('.nwx-legend button').forEach(function (b) {
    b.onclick = function () {
      band = b.getAttribute('data-band');
      qa('.nwx-legend button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      applyBand();
    };
  });
  q('.nwx-motion').onclick = function () { animated = !animated; paint(); };
  qa('.nwx-tabs button').forEach(function (b) {
    b.onclick = function () { board = b.getAttribute('data-board'); shown = 10; boards(); };
  });
  $('nwMore').onclick = function () { shown += 10; boards(); };
  window.addEventListener('offline', function () { if (data) status(T('Offline. The numbers may be out of date.', 'ऑफ़लाइन। आँकड़े पुराने हो सकते हैं।'), false); });
  window.addEventListener('online', function () { if (failed) load(); else paint(); });
  /* The figures are cached by the backend; fresh ones every 5 minutes while the page is open. */
  setInterval(function () { if (!document.hidden && data) load(); }, 300000);

  /* The shared header's EN | हिंदी switch (assets/rr-site.js) calls this. */
  window.setLang = function (l) { document.documentElement.lang = l === 'hi' ? 'hi' : 'en'; if (geo) beacons(); paint(); };
  try { var l0 = localStorage.getItem('lang') || localStorage.getItem('rr-lang'); if (l0 === 'hi') document.documentElement.lang = 'hi'; } catch (e) { /* private mode */ }
  if (/[?&]lang=hi\b/.test(location.search)) document.documentElement.lang = 'hi';
  window.__nw = { pick: pick, pickState: pickState, view: function () { return view.slice(); } };   // for scripts/test-network.js
  loadMap();
  load();
})();
