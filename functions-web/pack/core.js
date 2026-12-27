'use strict';
/**
 * Pack: the community page at rapid-response.in/pack. One request handler,
 * given its database, sign-in check and photo store, so the tests run it whole.
 *
 * Firestore (only this function reads or writes these; browsers never do):
 *   pack_config/main     settings from /pack-admin
 *   pack_members/{uid}   name, handle, standing, day counts, own likes and saves
 *   pack_handles/{h}     handle -> uid, so a handle belongs to one person
 *   pack_posts/{id}      a post and its totals; status live | hidden | removed
 *   pack_replies/{id}    replies, by postId
 *   pack_reports/{id}    one per reporter and item
 *   pack_notices/{id}    mentions and replies, by uid
 *   pack_audit/{id}      what an admin did
 * Admins are the existing admins/{email} records of the RRT console.
 *
 * Cost: every running copy keeps the latest posts in memory and asks Firestore
 * only for what changed since it last looked, at most once every few seconds.
 */
const crypto = require('crypto');
const CFG = require('./config');
const { check, cruel, mask } = require('./filter');
const { town, nearest, km } = require('./place');
const T = require('./trust');

const WINDOW = 400, SYNC_MS = 6000, CFG_MS = 20000, PAGE = 20, KEEP = 800, DAY = 86400000;
const REASONS = ['abuse', 'false', 'private', 'cruelty', 'spam', 'intimate', 'other'];
const ID = /^[A-Za-z0-9_-]{8,40}$/, HANDLE = /^[A-Za-z][A-Za-z0-9_]{2,19}$/;
const isId = (x) => typeof x === 'string' && ID.test(x);
const RESERVED = /^((rrt|rapidresponse|admin|official|support|moderator|pfa|police).*|system|you|everyone|all|gone|govt)$/i;
const COLORS = ['', 'gold', 'blue', 'rose'];

class Refuse extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const no = (s, c, m) => { throw new Refuse(s, c, m); };

module.exports = function createPack({ db, verifyToken, photos, now = Date.now, newId = () => crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x'), log = console }) {
  const C = { cfg: db.collection('pack_config'), members: db.collection('pack_members'), handles: db.collection('pack_handles'), posts: db.collection('pack_posts'),
    replies: db.collection('pack_replies'), reports: db.collection('pack_reports'), notices: db.collection('pack_notices'), audit: db.collection('pack_audit'), admins: db.collection('admins') };
  const dayKey = () => new Date(now() + 19800000).toISOString().slice(0, 10); // the day in India

  // ---- settings and the posts kept in memory ------------------------------
  let cfg = null, cfgAt = 0;
  async function config(fresh) {
    if (!cfg || fresh || now() - cfgAt > CFG_MS) {
      const s = await C.cfg.doc('main').get();
      cfg = CFG.merge(s.exists ? s.data() : null); cfgAt = now();
    }
    return cfg;
  }
  const cache = new Map(); let syncedAt = 0, checkedAt = 0, syncing = null;
  function trim() {
    if (cache.size <= WINDOW + 100) return;
    [...cache.values()].sort((a, b) => b.bumpAt - a.bumpAt).slice(WINDOW).forEach((p) => { if (!p.pinned) cache.delete(p.id); });
  }
  const put = (p) => { const have = cache.get(p.id); if (!have || p.updatedAt >= have.updatedAt) cache.set(p.id, p); };
  async function sync(force) {
    if (!force && syncedAt && now() - checkedAt < SYNC_MS) return;
    if (syncing) return syncing;
    syncing = (async () => {
      const t = now();
      const q = syncedAt ? C.posts.where('updatedAt', '>', syncedAt - 5000).orderBy('updatedAt', 'desc').limit(WINDOW) : C.posts.orderBy('bumpAt', 'desc').limit(WINDOW);
      const s = await q.get();
      s.docs.forEach((d) => put({ id: d.id, ...d.data() }));
      if (!syncedAt) { const pins = await C.posts.where('pinned', '==', true).limit(5).get(); pins.docs.forEach((d) => put({ id: d.id, ...d.data() })); }
      syncedAt = t; checkedAt = now(); trim();
    })().finally(() => { syncing = null; });
    return syncing;
  }
  async function findPost(id) {
    if (!isId(id)) no(404, 'gone', 'This post is not here any more.');
    await sync();
    let p = cache.get(id);
    if (!p) { const d = await C.posts.doc(id).get(); if (d.exists) p = { id, ...d.data() }; }
    if (!p || p.status !== 'live') no(404, 'gone', 'This post is not here any more.');
    return p;
  }

  // ---- what leaves the server (never a uid, an email or a report count) ----
  const who = (m) => ({ name: m.name, handle: m.handle, color: m.color || '', verified: !!m.verified, trusted: !m.verified && m.level === 'trusted', role: m.role || '' });
  const showPost = (p) => ({ id: p.id, ...who(p), place: p.city ? p.city + ', ' + p.state : '', at: p.createdAt, bumpedBy: p.bumpedBy || '', body: p.body, photo: !!p.photo,
    urgent: !!p.urgent, solved: !!p.solved, likes: p.likes || 0, reposts: p.reposts || 0, replies: p.replies || 0, pinned: !!p.pinned, cruel: isRed(p), helpers: p.helpers || [] });
  const showReply = (r) => ({ id: r.id, ...who(r), at: r.createdAt, body: r.body, cruel: isRed(r), folded: !!r.folded });
  // Red: the words plan or encourage cruelty, or settled members have flagged it as cruelty (two of them are enough). Never once an admin has cleared it.
  const isRed = (x) => !x.cleared && (!!x.cruel || (x.cruelFlags || 0) >= 2);
  const showMe = (m) => ({ ...who(m), joinedAt: m.joinedAt, status: standing(m), pausedUntil: m.pausedUntil || 0, strikes: m.strikes || 0, unread: m.unread || 0,
    liked: m.liked || [], saved: m.saved || [], reposted: m.reposted || [], blocked: m.blocked || [], city: m.city || '' });
  // ---- trust (trust.js): kept on the member, copied to their handle and posts when it changes ----
  const mark = (uid) => crypto.createHash('sha1').update('fan|' + uid).digest('hex').slice(0, 12);
  /** Works a member's trust out again, after `change` to what it is built from. Never fails what called it. */
  async function settle(uid, change) {
    try {
      const c = await config(); let moved = null;
      await db.runTransaction(async (tx) => {
        moved = null;
        const ref = C.members.doc(uid), s = await tx.get(ref);
        if (!s.exists || s.data().left) return;
        const m = s.data(), was = JSON.stringify(m.t || {}), t = { made: 0, helped: [], fans: {}, masked: 0, shutBy: [], ...JSON.parse(was) };
        if (change) change(t);
        const next = { ...m, t }, lv = T.level(next, c, now()), sc = T.score(next, now());
        if (JSON.stringify(t) === was && lv === m.level && Math.abs(sc - (m.score || 0)) < 3) return;
        tx.update(ref, { t, level: lv, score: sc });
        if (lv !== m.level || Math.abs(sc - (m.score || 0)) >= 10) moved = { level: lv, score: sc, handle: m.handle, changed: lv !== m.level };
      });
      if (!moved) return;
      if (moved.changed) { await C.handles.doc(moved.handle.toLowerCase()).update({ level: moved.level, rank: T.rank(moved.level) }); people = null; }
      const s = await C.posts.where('uid', '==', uid).limit(100).get();
      for (const d of s.docs) if (d.data().status === 'live') { const x = { level: moved.level, score: moved.score, updatedAt: now() }; await d.ref.update(x); put({ id: d.id, ...d.data(), ...x }); }
    } catch (e) { log.warn('pack: trust not updated: ' + e.message); }
  }
  const standing = (m) => (m.status === 'removed' ? 'removed' : (m.pausedUntil || 0) > now() ? 'paused' : 'ok');
  const tagsOf = (s) => [...new Set([...s.matchAll(/#([A-Za-z][A-Za-z0-9]{1,23})/g)].map((m) => m[1].toLowerCase()))].slice(0, 8);

  // ---- who is asking ---------------------------------------------------------
  async function user(req, revoked) {
    const m = /^Bearer (\S+)$/.exec(String(req.headers.authorization || ''));
    if (!m) no(401, 'signin', 'Please sign in first.');
    let t; try { t = await verifyToken(m[1], !!revoked); } catch (e) { no(401, 'signin', 'Your sign-in has expired. Please sign in again.'); }
    const provider = t.firebase && t.firebase.sign_in_provider;
    if (provider === 'anonymous' || !t.email || t.email_verified !== true) no(401, 'signin', 'Please sign in with Google.');
    return t;
  }
  async function member(req) {
    const t = await user(req), s = await C.members.doc(t.uid).get();
    if (!s.exists) no(403, 'join', 'Choose a name first.');
    return { uid: t.uid, ...s.data() };
  }
  function mayWrite(m, c) {
    if (!c.enabled || !c.posting) no(403, 'readonly', c.name + ' is read only right now. Please come back a little later.');
    const st = standing(m);
    if (st === 'removed') no(403, 'removed', 'This account can no longer post here. Write to ' + c.contact + ' if this is a mistake. SOS in the app still works.');
    if (st === 'paused') no(403, 'paused', 'You can post again on ' + new Date(m.pausedUntil + 19800000).toUTCString().slice(5, 11) + '. SOS in the app still works.');
  }
  /** Counts today's use of one kind and refuses past the limit (inside a transaction). */
  function spend(m, kind, limit, message) {
    const today = dayKey(), day = m.day === today ? { ...(m.used || {}) } : {};
    if ((day[kind] || 0) >= limit) no(429, 'limit', message);
    day[kind] = (day[kind] || 0) + 1;
    return { day: today, used: day };
  }
  function text(raw, max, c) {
    const s = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/[\u2012-\u2015]/g, '-').replace(/\n{3,}/g, '\n\n').trim();
    if (!s) no(400, 'empty', 'Write something first.');
    if ([...s].length > max) no(400, 'long', 'Please keep it under ' + max + ' letters.');
    const shown = mask(s, { blocked: c.blockedWords });
    if (shown !== s && shown.replace(/\*\*\*\*|[^\p{L}]/gu, '').length < 3) no(422, 'abuse', 'That is only abuse. Tell us what happened instead.');
    const bad = check(shown, { links: c.links, blocked: c.blockedWords });
    if (bad) no(422, bad.code, bad.message);
    return shown;
  }
  async function mentions(body, from, postId, extra) {
    const list = [...new Set([...body.matchAll(/(@@?)([A-Za-z][A-Za-z0-9_]{2,19})/g)].map((m) => m[2].toLowerCase()))].slice(0, 5);
    const to = new Map();
    if (extra && extra !== from.uid) to.set(extra, 'reply');
    for (const h of list) { const s = await C.handles.doc(h).get(); if (s.exists && s.data().uid !== from.uid) to.set(s.data().uid, 'mention'); }
    for (const [uid, kind] of to) await tell(uid, kind, postId, from, body);
  }
  async function tell(uid, kind, postId, from, body) {
    try {
      await db.runTransaction(async (tx) => {
        const ref = C.members.doc(uid), s = await tx.get(ref);
        if (!s.exists || (s.data().blocked || []).includes(from.handle)) return;
        tx.set(C.notices.doc(newId()), { uid, kind, postId, by: from.name, handle: from.handle, body: body.slice(0, 140), at: now() });
        tx.update(ref, { unread: Math.min(99, (s.data().unread || 0) + 1) });
      });
    } catch (e) { log.warn('pack: notice not saved: ' + e.message); }
  }
  async function verifiedOnly(body) {
    for (const h of new Set([...body.matchAll(/@@([A-Za-z0-9_]+)/g)].map((m) => m[1].toLowerCase()))) {
      const s = HANDLE.test(h) ? await C.handles.doc(h).get() : null;
      if (!s || !s.exists || !s.data().verified) no(422, 'notverified', '@@ works only for verified members. Use a single @ for @' + h + '.');
    }
  }
  function strike(m, c) {
    const strikes = (m.strikes || 0) + 1, o = { strikes };
    if (strikes >= c.banAtStrikes) o.status = 'removed';
    else if (strikes >= c.muteAtStrikes) o.pausedUntil = now() + c.muteDays * DAY;
    return o;
  }
  function unstrike(m, c) {
    const strikes = Math.max(0, (m.strikes || 0) - 1), o = { strikes };
    if (strikes < c.banAtStrikes && m.status === 'removed' && !m.removedBy) o.status = 'ok';
    if (strikes < c.muteAtStrikes) o.pausedUntil = 0;
    return o;
  }

  // ---- reading ---------------------------------------------------------------
  const R = {};
  const PUB = 'public, max-age=0, s-maxage=8', MINE = 'private, no-store';
  async function reader(req, c) {
    if (!c.enabled) no(503, 'closed', c.name + ' is taking a short break. Please come back later.');
    if (!c.membersOnly) return PUB;
    await member(req); return MINE;
  }
  R['GET config'] = async () => { const c = await config(); return { cache: 'public, max-age=0, s-maxage=20', body: CFG.publicView(c) }; };
  R['GET feed'] = async (req) => {
    const c = await config(), cc = await reader(req, c), q = req.query;
    await sync();
    const S = (k) => String(q[k] || '').slice(0, 80).trim();
    const tag = S('tag').replace(/^#/, '').toLowerCase(), term = S('q').toLowerCase(), place = S('place').toLowerCase(), near = town(S('near')), only = S('only'), sort = S('sort') === 'top' ? 'top' : 'latest';
    const filtered = !!(tag || term || place || near || only || sort === 'top');
    let all = [...cache.values()].filter((p) => p.status === 'live' && (!tag || (p.tags || []).includes(tag)) && (!place || (p.city + ', ' + p.state).toLowerCase() === place || (p.state || '').toLowerCase() === place)
      && (!near || (town(p.city + ', ' + p.state) && km(near, town(p.city + ', ' + p.state)) <= c.nearKm))
      && (only !== 'trusted' || p.verified || p.level === 'trusted') && (only !== 'urgent' || (p.urgent && !p.solved)) && (!term || (p.body + ' ' + p.name + ' @' + p.handle + ' ' + (p.city || '') + ' ' + (p.state || '')).toLowerCase().includes(term)));
    // Top: what people respond to, newer first, lifted by how much the writer is trusted. Low trust stays out of it.
    const score = (p) => T.reach(p.level, p.score) * ((p.likes || 0) + 2 * (p.replies || 0) + 2 * (p.reposts || 0) + 1) / Math.pow((now() - p.createdAt) / 3600000 + 6, 0.9);
    all.sort((a, b) => (!filtered && (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)) || (sort === 'top' ? score(b) - score(a) : b.bumpAt - a.bumpAt) || (a.id < b.id ? 1 : -1));
    if (sort === 'top') all = all.filter((p) => p.level !== 'low');
    let from = 0;
    if (q.after) { const i = all.findIndex((p) => p.id === q.after); from = i < 0 ? all.length : i + 1; }
    let page = all.slice(from, from + PAGE), more = all.length > from + PAGE;
    if (!more && !filtered && cache.size >= WINDOW) { // past what is in memory: the plain feed carries on from the database
      const last = page.length ? page[page.length - 1] : (q.after && isId(q.after) ? await C.posts.doc(String(q.after)).get().then((d) => (d.exists ? { id: d.id, ...d.data() } : null)) : null);
      if (last && page.length < PAGE) {
        const s = await C.posts.where('bumpAt', '<', last.bumpAt).orderBy('bumpAt', 'desc').limit(PAGE).get();
        page = page.concat(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.status === 'live' && !p.pinned)); more = s.docs.length === PAGE;
      } else if (last) more = true;
    }
    const out = { posts: page.map(showPost), next: more && page.length ? page[page.length - 1].id : null };
    if (!q.after) {
      const live = [...cache.values()].filter((p) => p.status === 'live'), counts = {}, places = {};
      live.forEach((p) => { (p.tags || []).forEach((t) => { counts[t] = (counts[t] || 0) + 1; }); if (p.city) { const k = p.city + '|' + p.state; places[k] = (places[k] || 0) + 1; } });
      out.counts = counts;
      out.places = Object.entries(places).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => ({ city: k.split('|')[0], state: k.split('|')[1], n }));
    }
    if (!q.after && c.trending) out.trending = trending(c);
    return { cache: cc, body: out };
  };
  // The first words of a post, whole words only, without its hashtags.
  function brief(body) {
    const s = body.replace(/(^|\s)#\w+/g, ' ').replace(/@@/g, '@').replace(/\s+/g, ' ').trim() || body.trim();
    if (s.length <= 80) return s;
    const cut = s.slice(0, 78), at = cut.lastIndexOf(' ');
    return (at > 30 ? cut.slice(0, at) : cut).replace(/[\s.,:;!?-]+$/, '') + '...';
  }
  /** Trending: hashtags several people are using, and posts many are answering, over the last few days.
   *  Weighted by trust and freshness; red posts and low-trust accounts never trend. At most 5 rows. */
  function trending(c) {
    const span = c.trendDays * DAY, live = [...cache.values()].filter((p) => p.status === 'live' && !isRed(p) && p.level !== 'low' && now() - p.createdAt < span), tags = {}, rows = [];
    const heat = (p) => T.reach(p.level, p.score) * ((p.likes || 0) + 2 * (p.replies || 0) + 2 * (p.reposts || 0) + 1) * (1 - (now() - p.createdAt) / span / 1.25);
    for (const p of live) {
      for (const t of new Set(p.tags || [])) { const x = tags[t] = tags[t] || { heat: 0, n: 0, who: new Set() }; x.heat += Math.min(heat(p), 40); x.n++; x.who.add(p.uid); }
      if ((p.likes || 0) + (p.replies || 0) + (p.reposts || 0) >= 3) rows.push({ kind: 'post', id: p.id, text: brief(p.body), place: p.city ? p.city + ', ' + p.state : '', n: (p.likes || 0) + (p.replies || 0) + (p.reposts || 0), heat: heat(p) });
    }
    const top = (a) => a.sort((x, y) => y.heat - x.heat);
    const hot = top(Object.entries(tags).filter(([, x]) => x.who.size >= 2).map(([tag, x]) => ({ kind: 'tag', tag, n: x.n, heat: x.heat }))).slice(0, 3);
    return top(hot.concat(top(rows).slice(0, 5 - hot.length))).map(({ heat: _, ...r }) => r);
  }
  async function repliesOf(id) {
    const s = await C.replies.where('postId', '==', id).limit(300).get();
    return s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.status === 'live').sort((a, b) => a.createdAt - b.createdAt);
  }
  R['GET post'] = async (req) => {
    const c = await config(), cc = await reader(req, c), p = await findPost(req.query.id);
    return { cache: cc, body: { post: showPost(p), replies: (await repliesOf(p.id)).map(showReply), open: now() - p.createdAt < c.threadDays * DAY } };
  };
  let people = null, peopleAt = 0;
  R['GET people'] = async (req) => {
    const c = await config(), cc = await reader(req, c), q = String(req.query.q || '').replace(/^@+/, '').toLowerCase();
    if (q) {
      if (!/^[a-z0-9_]{1,20}$/.test(q)) return { cache: cc, body: { people: [] } };
      const s = await C.handles.where('h', '>=', q).where('h', '<', q + '\uf8ff').limit(8).get();
      return { cache: cc, body: { people: s.docs.map((d) => d.data()).filter((h) => !h.off).map(who) } };
    }
    if (!people || now() - peopleAt > 60000) {
      const s = await C.handles.where('rank', '>', 0).limit(200).get();
      people = s.docs.map((d) => d.data()).filter((h) => !h.off).sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name)).slice(0, 100).map(who); peopleAt = now();
    }
    return { cache: cc, body: { people } };
  };
  R['GET person'] = async (req) => { // the card behind a name: public facts only, never the score
    const c = await config(), cc = await reader(req, c), h = String(req.query.h || '').toLowerCase();
    const hs = HANDLE.test(h) ? await C.handles.doc(h).get() : null;
    if (!hs || !hs.exists || hs.data().off) no(404, 'gone', 'There is nobody with that handle.');
    const ms = await C.members.doc(hs.data().uid).get();
    if (!ms.exists) no(404, 'gone', 'There is nobody with that handle.');
    const f = T.facts(ms.data(), now());
    return { cache: cc, body: { person: { ...who(ms.data()), since: ms.data().joinedAt, helped: f.helped } } };
  };
  R['GET photo'] = async (req) => {
    const c = await config(), cc = await reader(req, c), p = await findPost(req.query.id);
    if (!p.photo || !photos) no(404, 'gone', 'No photo.');
    return { cache: c.membersOnly ? MINE : 'public, max-age=300, s-maxage=300', type: 'image/jpeg', raw: await photos.get(p.id), cc };
  };

  // ---- a member's own things ---------------------------------------------------
  R['GET me'] = async (req) => {
    const t = await user(req), s = await C.members.doc(t.uid).get();
    let mine = s.exists ? s.data() : null;
    if (mine) {
      const c = await config(), lv = T.level(mine, c, now());
      if (lv !== mine.level) { await settle(t.uid); mine = { ...mine, level: lv }; } // time alone can earn a level
      mine = { ...showMe(mine), level: lv, trust: c.trust ? T.steps(mine, c, now()) : null };
    }
    return { body: { me: mine, suggest: String(t.name || '').slice(0, 40), admin: !!(await adminOf(t)) } };
  };
  function personName(raw, c, team) {
    const s = String(raw || '').normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '').replace(/\s+/g, ' ').trim();
    if ([...s].length < 2 || [...s].length > 40) no(400, 'name', 'Your name needs 2 to 40 letters.');
    if (check(s, { blocked: c.blockedWords })) no(422, 'name', 'Please choose another name.');
    if (!team && /\b(rapid response|rrt|admin|official|moderator)\b/i.test(s)) no(422, 'name', 'That name is kept for the Rapid Response team.');
    return s;
  }
  R['POST join'] = async (req) => {
    const t = await user(req), c = await config(), b = req.body;
    if (!c.enabled || !c.joining) no(403, 'closed', 'Joining is paused right now. Please come back later.');
    if (b.agree !== true || b.adult !== true) no(400, 'agree', 'Please confirm both lines to join.');
    const team = await adminOf(t), name = personName(b.name, c, team), handle = String(b.handle || '').replace(/^@+/, '').trim(), h = handle.toLowerCase();
    if (!HANDLE.test(handle)) no(400, 'handle', 'A handle is 3 to 20 letters or numbers and starts with a letter.');
    if ((!team && RESERVED.test(handle)) || check(handle, { blocked: c.blockedWords })) no(422, 'handle', 'Please choose another handle.');
    const m = { name, handle, color: COLORS[crypto.createHash('md5').update(t.uid).digest()[0] % COLORS.length], verified: false, role: '', status: 'ok', strikes: 0, level: 'new', score: 20, joinedAt: now(), agreedAt: now(), unread: 0, liked: [], saved: [], reposted: [], blocked: [] };
    await db.runTransaction(async (tx) => {
      const mr = C.members.doc(t.uid), hr = C.handles.doc(h), ms = await tx.get(mr), hs = await tx.get(hr);
      if (ms.exists) no(409, 'joined', 'You have already joined.');
      if (hs.exists) no(409, 'taken', '@' + handle + ' is taken. Try another.');
      tx.set(mr, m); tx.set(hr, { h, uid: t.uid, ...who(m), level: 'new', rank: 0 });
    });
    return { body: { me: showMe(m) } };
  };
  R['POST post'] = async (req) => {
    const me = await member(req), c = await config(), b = req.body;
    mayWrite(me, c);
    const body = text(b.body, c.postMax, c);
    await verifiedOnly(body);
    const at = town(b.city);
    if (!at) no(422, 'city', 'Choose your city to post.');
    const key = isId(b.key) ? crypto.createHash('sha256').update(me.uid + '|' + b.key).digest('hex').slice(0, 16) : newId();
    let pic = null;
    if (b.photo) {
      if (!c.photos || !photos) no(422, 'photo', 'Photos are switched off right now.');
      pic = Buffer.from(String(b.photo).replace(/^data:image\/jpeg;base64,/, ''), 'base64');
      if (pic.length < 100 || pic.length > 600000 || pic[0] !== 0xFF || pic[1] !== 0xD8 || pic.subarray(0, 4096).includes('Exif')) no(422, 'photo', 'That photo could not be used. Please try another.');
    }
    const lv = T.level(me, c, now()), isNew = lv === 'new', limit = T.limits(lv, c).posts, t = now();
    let p = { uid: me.uid, ...who(me), body, tags: tagsOf(body), urgent: b.urgent === true || /#urgent\b/i.test(body), solved: false, photo: !!pic, city: at.city, district: at.district, state: at.state,
      status: 'live', likes: 0, reposts: 0, replies: 0, pinned: false, level: lv, score: T.score(me, t), cruel: cruel(body), createdAt: t, bumpAt: t, updatedAt: t };
    const sum = crypto.createHash('sha1').update(body.toLowerCase().replace(/\s+/g, ' ')).digest('hex').slice(0, 16);
    const have = await C.posts.doc(key).get();
    if (have.exists) return { body: { post: showPost({ id: key, ...have.data() }) } }; // the same tap sent twice
    if (pic) await photos.put(key, pic);
    await db.runTransaction(async (tx) => {
      const mr = C.members.doc(me.uid), m = (await tx.get(mr)).data();
      mayWrite(m, c);
      if (m.lastSum === sum && t - (m.lastPostAt || 0) < DAY) no(409, 'same', 'You have already posted this today.');
      if (t - (m.lastPostAt || 0) < 15000) no(429, 'fast', 'Give it a few seconds before the next post.');
      const use = spend(m, 'post', limit, isNew ? 'New members can post ' + limit + ' times a day. You can still reply.' : 'That is all your posts for today. You can still reply.');
      tx.set(C.posts.doc(key), p); tx.update(mr, { ...use, lastSum: sum, lastPostAt: t, city: at.city + ', ' + at.state });
    });
    p = { id: key, ...p }; put(p);
    await settle(me.uid, (x) => { x.made += 1; if (body.includes('****')) x.masked += 1; });
    await mentions(body, me, key);
    return { body: { post: showPost(p) } };
  };
  R['POST reply'] = async (req) => {
    const me = await member(req), c = await config();
    mayWrite(me, c);
    const p0 = await findPost(req.body.id), body = text(req.body.body, 280, c), id = newId();
    await verifiedOnly(body);
    if (now() - p0.createdAt > c.threadDays * DAY) no(403, 'old', 'Replies on this post are closed.');
    const author = await C.members.doc(p0.uid).get();
    if (author.exists && (author.data().blocked || []).includes(me.handle)) no(403, 'blocked', 'You cannot reply to this post.');
    const lv = T.level(me, c, now());
    const r = { postId: p0.id, uid: me.uid, ...who(me), level: lv, folded: p0.uid !== me.uid && (lv === 'low' || (lv === 'new' && body.includes('****'))), body, cruel: cruel(body), status: 'live', createdAt: now(), updatedAt: now() };
    let p;
    await db.runTransaction(async (tx) => {
      const mr = C.members.doc(me.uid), pr = C.posts.doc(p0.id), m = (await tx.get(mr)).data(), ps = await tx.get(pr);
      const mine = await tx.get(C.replies.where('postId', '==', p0.id));
      if (!ps.exists || ps.data().status !== 'live') no(404, 'gone', 'This post is not here any more.');
      if (mine.docs.filter((d) => d.data().uid === me.uid && d.data().status === 'live').length >= c.repliesPerThread && p0.uid !== me.uid) no(429, 'thread', 'You have replied ' + c.repliesPerThread + ' times here. Let others have a turn.');
      if (mine.docs.length >= 300) no(403, 'old', 'Replies on this post are closed.');
      const use = spend(m, 'reply', T.limits(lv, c).replies, 'That is all your replies for today.');
      p = { ...ps.data(), replies: (ps.data().replies || 0) + 1, updatedAt: now() };
      tx.set(C.replies.doc(id), r); tx.update(pr, { replies: p.replies, updatedAt: p.updatedAt }); tx.update(mr, use);
    });
    put({ id: p0.id, ...p });
    await settle(me.uid, (x) => { x.made += 1; if (body.includes('****')) x.masked += 1; });
    await mentions(body, me, p0.id, p0.uid);
    return { body: { reply: showReply({ id, ...r }), replies: p.replies } };
  };
  const ACTS = { like: ['liked', 'likes'], save: ['saved', null], repost: ['reposted', 'reposts'] };
  R['POST act'] = async (req) => {
    const me = await member(req), c = await config(), { id, kind, on } = req.body, a = Object.prototype.hasOwnProperty.call(ACTS, kind) ? ACTS[kind] : null;
    if (!a || typeof on !== 'boolean') no(400, 'bad', 'That did not work. Please try again.');
    if (kind !== 'save') mayWrite(me, c);
    await findPost(id);
    let p;
    await db.runTransaction(async (tx) => {
      const mr = C.members.doc(me.uid), pr = C.posts.doc(id), m = (await tx.get(mr)).data(), ps = await tx.get(pr), list = m[a[0]] || [], has = list.includes(id);
      if (!ps.exists || ps.data().status !== 'live') no(404, 'gone', 'This post is not here any more.');
      p = ps.data();
      if (has === on) return;
      if (kind === 'repost' && on && isRed(p)) no(403, 'cruel', 'This post cannot be reposted.');
      if (kind === 'repost' && on && p.uid === me.uid) no(403, 'own', 'You cannot repost your own post.');
      const use = spend(m, kind, kind === 'repost' ? 20 : 400, 'That is enough for today. Come back tomorrow.');
      tx.update(mr, { ...use, [a[0]]: on ? [...list, id].slice(-KEEP) : list.filter((x) => x !== id) });
      if (a[1]) {
        const ch = { [a[1]]: Math.max(0, (p[a[1]] || 0) + (on ? 1 : -1)), updatedAt: now() };
        // A repost brings the post back up, at most once in 6 hours.
        if (kind === 'repost' && on && p.level !== 'low' && now() - p.bumpAt > 21600000) { ch.bumpAt = now(); ch.bumpedBy = me.name; }
        tx.update(pr, ch); p = { ...p, ...ch };
      }
    });
    put({ id, ...p });
    // Each person counts once for a writer, more when they are trusted themselves.
    if (on && kind !== 'save' && p.uid !== me.uid) { const w = T.WEIGHT[T.level(me, c, now())], k = mark(me.uid); await settle(p.uid, (x) => { if ((x.fans[k] || 0) < w && (k in x.fans || Object.keys(x.fans).length < 200)) x.fans[k] = w; }); }
    return { body: { post: showPost({ id, ...(cache.get(id) || p) }) } };
  };
  R['GET saved'] = async (req) => {
    const m = await member(req); await sync();
    const ids = (m.saved || []).slice(-60).reverse(), out = [];
    for (const id of ids) { let p = cache.get(id); if (!p) { const d = await C.posts.doc(id).get(); p = d.exists ? { id, ...d.data() } : null; } if (p && p.status === 'live') out.push(showPost(p)); }
    return { body: { posts: out } };
  };
  R['GET notices'] = async (req) => {
    const m = await member(req), s = await C.notices.where('uid', '==', m.uid).limit(200).get();
    const list = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
    if (m.unread) await C.members.doc(m.uid).update({ unread: 0 });
    for (const old of list.slice(60)) C.notices.doc(old.id).delete().catch(() => {});
    return { body: { notices: list.slice(0, 40).map((n, i) => ({ kind: n.kind, postId: n.postId, by: n.by, handle: n.handle, body: n.body, at: n.at, fresh: i < (m.unread || 0) })) } };
  };
  R['POST place'] = async (req) => { // which town a point is in; nothing is kept
    const at = nearest(req.body.lat, req.body.lng);
    if (!at) no(422, 'place', 'Your location seems to be outside India. Choose your city instead.');
    return { body: { city: at.city + ', ' + at.state } };
  };
  R['POST solved'] = async (req) => {
    const me = await member(req), p = await findPost(req.body.id);
    if (p.uid !== me.uid) no(403, 'own', 'Only the person who posted can do this.');
    if (p.solved) return { body: { post: showPost(p) } };
    const said = new Set((Array.isArray(req.body.helped) ? req.body.helped : []).slice(0, 5).map((h) => String(h).toLowerCase())), helpers = new Map();
    if (said.size) for (const r of await repliesOf(p.id)) if (r.uid !== me.uid && said.has(r.handle.toLowerCase())) helpers.set(r.uid, r.handle); // only people who replied
    const ch = { solved: true, helpers: [...helpers.values()], updatedAt: now() };
    await C.posts.doc(p.id).update(ch); put({ ...p, ...ch });
    const vouch = T.level(me, await config(), now()) !== 'low';
    for (const uid of helpers.keys()) {
      if (vouch) await settle(uid, (x) => { if (!x.helped.includes(mark(me.uid)) && x.helped.length < 200) x.helped.push(mark(me.uid)); });
      await tell(uid, 'thanks', p.id, me, p.body);
    }
    return { body: { post: showPost({ ...p, ...ch }) } };
  };
  R['POST remove'] = async (req) => {
    const me = await member(req), { id, reply } = req.body;
    if (reply) {
      if (!isId(reply)) no(404, 'gone', 'Already gone.');
      await db.runTransaction(async (tx) => {
        const rr = C.replies.doc(reply), r = await tx.get(rr);
        if (!r.exists || r.data().status !== 'live') no(404, 'gone', 'Already gone.');
        if (r.data().uid !== me.uid) no(403, 'own', 'Only the person who wrote this can delete it.');
        const pr = C.posts.doc(r.data().postId), p = await tx.get(pr);
        tx.update(rr, { status: 'deleted', body: '', updatedAt: now() });
        if (p.exists) { const ch = { replies: Math.max(0, (p.data().replies || 0) - 1), updatedAt: now() }; tx.update(pr, ch); put({ id: p.id, ...p.data(), ...ch }); }
      });
      return { body: { ok: true } };
    }
    const p = await findPost(id);
    if (p.uid !== me.uid) no(403, 'own', 'Only the person who posted can delete this.');
    const ch = { status: 'deleted', body: '', photo: false, updatedAt: now() };
    await C.posts.doc(p.id).update(ch); put({ ...p, ...ch });
    if (p.photo && photos) await photos.del(p.id).catch((e) => log.warn('pack: photo not deleted: ' + e.message));
    return { body: { ok: true } };
  };
  R['POST block'] = async (req) => {
    const me = await member(req), h = String(req.body.handle || ''), on = req.body.on !== false;
    if (!HANDLE.test(h) || h === me.handle) no(400, 'bad', 'That did not work.');
    const blocked = on ? [...new Set([...(me.blocked || []), h])].slice(-200) : (me.blocked || []).filter((x) => x !== h);
    await C.members.doc(me.uid).update({ blocked });
    const them = await C.handles.doc(h.toLowerCase()).get(), k = mark(me.uid), lv = T.level(me, await config(), now());
    if (them.exists && !['new', 'low'].includes(lv)) await settle(them.data().uid, (x) => { x.shutBy = x.shutBy.filter((y) => y !== k).concat(on ? [k] : []).slice(-100); });
    return { body: { blocked } };
  };
  R['POST report'] = async (req) => {
    const me = await member(req), c = await config(), { id, reply, reason } = req.body;
    if (!REASONS.includes(reason)) no(400, 'reason', 'Choose what is wrong.');
    if (standing(me) === 'removed') no(403, 'removed', 'This account can no longer report.');
    const p = await findPost(id), type = reply ? 'reply' : 'post', target = reply ? String(reply) : p.id;
    if (!ID.test(target)) no(404, 'gone', 'Already gone.');
    const counts = (me.falseReports || 0) < 3 && now() - me.joinedAt >= c.reporterMinHours * 3600000;
    let hid = null;
    await db.runTransaction(async (tx) => {
      const ref = (reply ? C.replies : C.posts).doc(target), s = await tx.get(ref), mr = C.members.doc(me.uid), m = (await tx.get(mr)).data();
      const rr = C.reports.doc(crypto.createHash('sha1').update(me.uid + '|' + target).digest('hex')), had = await tx.get(rr);
      if (!s.exists || s.data().status !== 'live') no(404, 'gone', 'Already gone.');
      if (s.data().uid === me.uid) no(403, 'own', 'You can delete your own post instead.');
      if (had.exists) return;
      const ar = C.members.doc(s.data().uid), as = await tx.get(ar), pr = reply ? C.posts.doc(p.id) : null, ps = pr ? await tx.get(pr) : null;
      const use = spend(m, 'report', 15, 'You have reported a lot today. Write to ' + c.contact + ' if something is serious.');
      const lv = T.level(m, c, now()), full = !counts ? 0 : c.trust ? T.flagWeight(lv, m.joinedAt, s.data().createdAt, m.falseReports || 0) : 1;
      const late = full === 0.25, w = late && (s.data().late || 0) >= 4 ? 0 : full; // all the late joiners together count as one person
      const n = (s.data().reports || 0) + (counts ? 1 : 0), ch = { reports: n, flagged: (s.data().flagged || 0) + w, reportedAt: now(), updatedAt: now() };
      if (late) ch.late = (s.data().late || 0) + 1;
      if (reason === 'cruelty' && counts) ch.cruelFlags = (s.data().cruelFlags || 0) + w;
      // Intimate images go at the first report (the law gives very little time); a red post when the set number of people flag it, whoever they are;
      // anything else needs that many people AND enough weight, so a crowd of fresh accounts cannot bury a true post. What an admin has cleared stays up.
      const enough = n >= c.hideAfterReports && (isRed({ ...s.data(), ...ch }) || ch.flagged >= c.hideAfterReports * T.hold(s.data().level));
      const hide = counts && !s.data().cleared && (enough || (reason === 'intimate' && !!s.data().photo));
      // One report alone never costs the writer a strike: that takes the set number, or an admin.
      if (hide) { ch.status = 'hidden'; ch.hiddenBy = 'reports'; ch.struck = enough; }
      tx.set(rr, { type, target, postId: p.id, by: me.uid, reason, counts, at: now() });
      tx.update(mr, use); tx.update(ref, ch);
      if (hide && enough && as.exists) tx.update(ar, strike(as.data(), c));
      if (hide && ps && ps.exists) { const pc = { replies: Math.max(0, (ps.data().replies || 0) - 1), updatedAt: now() }; tx.update(pr, pc); hid = { id: p.id, ...ps.data(), ...pc }; }
      if (!reply) hid = { id: target, ...s.data(), ...ch };
    });
    if (hid) { put(hid); if (hid.status === 'hidden' || reply) await settle(reply ? (await C.replies.doc(target).get()).data().uid : hid.uid); }
    return { body: { ok: true } };
  };
  R['POST leave'] = async (req) => {
    const me = await member(req), t = now();
    if (req.body.confirm !== true) no(400, 'confirm', 'Please confirm first.');
    for (const [col, extra] of [[C.posts, { photo: false }], [C.replies, {}]]) {
      const s = await col.where('uid', '==', me.uid).get();
      for (const d of s.docs) {
        const x = d.data();
        if (x.photo && photos) await photos.del(d.id).catch((e) => log.warn('pack: photo not deleted: ' + e.message));
        const ch = { ...extra, status: 'deleted', body: '', name: 'Former member', handle: 'gone', updatedAt: t };
        await d.ref.update(ch);
        if (col === C.posts) put({ id: d.id, ...x, ...ch });
        else if (x.status === 'live') await db.runTransaction(async (tx) => { const pr = C.posts.doc(x.postId), p = await tx.get(pr); if (p.exists) { const pc = { replies: Math.max(0, (p.data().replies || 0) - 1), updatedAt: now() }; tx.update(pr, pc); put({ id: p.id, ...p.data(), ...pc }); } });
      }
    }
    const named = await C.posts.where('helpers', 'array-contains', me.handle).get();
    for (const d of named.docs) { const x = { helpers: d.data().helpers.filter((h) => h !== me.handle), updatedAt: t }; await d.ref.update(x); put({ id: d.id, ...d.data(), ...x }); }
    const ns = await C.notices.where('uid', '==', me.uid).get(); for (const d of ns.docs) await d.ref.delete();
    // Someone removed for bad behaviour keeps only that mark, so leaving and joining again does not clear it.
    if (standing(me) !== 'ok' || me.strikes) {
      await C.members.doc(me.uid).set({ name: 'Former member', handle: me.handle, color: '', verified: false, role: '', status: me.status, strikes: me.strikes || 0, pausedUntil: me.pausedUntil || 0, joinedAt: me.joinedAt, left: true });
      await C.handles.doc(me.handle.toLowerCase()).update({ off: true, rank: 0, name: 'Former member' });
    } else { await C.members.doc(me.uid).delete(); await C.handles.doc(me.handle.toLowerCase()).delete(); }
    return { body: { ok: true } };
  };

  // ---- the admin page -------------------------------------------------------------
  async function adminOf(t) {
    if (!t.email || t.email_verified !== true) return null;
    for (const id of new Set([t.email, t.email.toLowerCase()])) {
      const s = await C.admins.doc(id).get();
      if (s.exists) { const d = s.data(); return d.active === false || d.status === 'suspended' || d.status === 'revoked' ? null : { email: t.email.toLowerCase(), super: /^super[-_ ]?admin$/i.test(String(d.role || '')) }; }
    }
    return null;
  }
  async function admin(req, needSuper) {
    const a = await adminOf(await user(req, true));
    if (!a) no(403, 'notadmin', 'This account is not an RRT admin.');
    if (needSuper && !a.super) no(403, 'super', 'Only a super admin can do this.');
    return a;
  }
  const note = (a, what, target, detail) => C.audit.doc(newId()).set({ by: a.email, what, target: target || '', detail: detail || '', at: now() });
  const adminItem = (type, d) => { const x = d.data(); return { type, id: d.id, postId: x.postId || d.id, ...who(x), body: x.body, photo: !!x.photo, cruel: isRed(x), status: x.status, reports: x.reports || 0, at: x.createdAt, pinned: !!x.pinned }; };
  R['GET admin/state'] = async (req) => {
    const a = await admin(req), c = await config(true);
    const lists = await Promise.all([C.posts, C.replies].map((col) => col.where('reports', '>', 0).orderBy('reports', 'desc').limit(100).get()));
    const queue = lists.flatMap((s, i) => s.docs.map((d) => ({ i, d }))).filter(({ d }) => ['live', 'hidden'].includes(d.data().status) && !d.data().cleared).map(({ i, d }) => adminItem(i ? 'reply' : 'post', d));
    for (const it of queue.slice(0, 50)) { const r = await C.reports.where('target', '==', it.id).limit(20).get(); it.reasons = r.docs.map((d) => d.data().reason).reduce((o, x) => { o[x] = (o[x] || 0) + 1; return o; }, {}); }
    const [mem, act] = await Promise.all([C.members.orderBy('joinedAt', 'desc').limit(30).get(), C.audit.orderBy('at', 'desc').limit(20).get()]);
    let total = mem.docs.length, posts = 0;
    try { total = (await C.members.count().get()).data().count; posts = (await C.posts.where('status', '==', 'live').count().get()).data().count; } catch (e) { log.warn('pack: count failed: ' + e.message); }
    return { body: { admin: a, config: Object.fromEntries([...Object.keys(CFG.FIELDS), 'topics'].map((k) => [k, c[k]])), fields: CFG.FIELDS, queue, members: mem.docs.map((d) => adminMember(d.data())), total, posts, audit: act.docs.map((d) => d.data()) } };
  };
  const adminMember = (m) => ({ ...who(m), joinedAt: m.joinedAt, strikes: m.strikes || 0, status: standing(m), pausedUntil: m.pausedUntil || 0, level: T.level(m, cfg, now()), score: T.score(m, now()), facts: T.facts(m, now()) });
  R['GET admin/member'] = async (req) => {
    await admin(req);
    const q = String(req.query.q || '').replace(/^@+/, '').toLowerCase();
    if (!/^[a-z0-9_]{1,20}$/.test(q)) return { body: { members: [] } };
    const s = await C.handles.where('h', '>=', q).where('h', '<', q + '\uf8ff').limit(20).get(), out = [];
    for (const d of s.docs) { const m = await C.members.doc(d.data().uid).get(); if (m.exists) out.push(adminMember(m.data())); }
    return { body: { members: out } };
  };
  R['POST admin/config'] = async (req) => {
    const a = await admin(req, true), v = CFG.clean(req.body.set);
    if (v.error) no(400, 'setting', v.error);
    await C.cfg.doc('main').set(v.value, { merge: true });
    await note(a, 'settings', Object.keys(v.value).join(' '), JSON.stringify(v.value).slice(0, 500));
    await config(true);
    return { body: { ok: true } };
  };
  R['POST admin/moderate'] = async (req) => {
    const a = await admin(req), c = await config(), { type, id, action } = req.body;
    if (!['post', 'reply'].includes(type) || !['keep', 'remove', 'pin', 'unpin'].includes(action) || !isId(id)) no(400, 'bad', 'That did not work.');
    if (/pin/.test(action) && type !== 'post') no(400, 'bad', 'Only posts can be pinned.');
    let post = null, photoGone = false, writer = null;
    await db.runTransaction(async (tx) => {
      const ref = (type === 'post' ? C.posts : C.replies).doc(id), s = await tx.get(ref);
      if (!s.exists) no(404, 'gone', 'Already gone.');
      const x = s.data();
      if (!['live', 'hidden'].includes(x.status)) no(404, 'gone', 'Already gone.');
      writer = x.uid;
      const ar = C.members.doc(x.uid), as = await tx.get(ar), pr = type === 'reply' ? C.posts.doc(x.postId) : null, ps = pr ? await tx.get(pr) : null;
      let ch = { updatedAt: now() }, back = 0;
      if (action === 'pin' || action === 'unpin') ch.pinned = action === 'pin';
      if (action === 'keep') { ch = { ...ch, status: 'live', cleared: true, reports: 0, flagged: 0, struck: false }; if (x.status === 'hidden') { back = 1; if (x.struck && as.exists) tx.update(ar, unstrike(as.data(), c)); } }
      if (action === 'remove') { ch = { ...ch, status: 'removed', pinned: false, reports: 0 }; photoGone = !!x.photo; if (x.status === 'live') back = -1; if (!x.struck) { ch.struck = true; if (as.exists) tx.update(ar, strike(as.data(), c)); } }
      tx.update(ref, ch);
      if (ps && ps.exists && back) { const pc = { replies: Math.max(0, (ps.data().replies || 0) + back), updatedAt: now() }; tx.update(pr, pc); post = { id: x.postId, ...ps.data(), ...pc }; }
      if (type === 'post') post = { id, ...x, ...ch };
    });
    if (post) put(post);
    if (photoGone && photos) await photos.del(id).catch((e) => log.warn('pack: photo not deleted: ' + e.message));
    if (action === 'keep') { // whoever reported something that was fine
      const rs = await C.reports.where('target', '==', id).get();
      for (const d of rs.docs) if (!d.data().judged) { await d.ref.update({ judged: 'fine' }); await db.runTransaction(async (tx) => { const mr = C.members.doc(d.data().by), m = await tx.get(mr); if (m.exists) tx.update(mr, { falseReports: (m.data().falseReports || 0) + 1 }); }); await settle(d.data().by); }
    }
    if (writer) await settle(writer);
    await note(a, action + ' ' + type, id);
    return { body: { ok: true } };
  };
  R['POST admin/member'] = async (req) => {
    const b = req.body, a = await admin(req, 'verified' in b || 'role' in b), h = String(b.handle || '').toLowerCase();
    if (!HANDLE.test(h)) no(400, 'bad', 'No such member.');
    const hs = await C.handles.doc(h).get(); if (!hs.exists) no(404, 'gone', 'No such member.');
    const uid = hs.data().uid, ch = {};
    if (typeof b.verified === 'boolean') ch.verified = b.verified;
    if (typeof b.role === 'string') ch.role = b.role.replace(/[\u2012-\u2015]/g, '-').trim().slice(0, 40);
    if (b.status === 'ok') Object.assign(ch, { status: 'ok', pausedUntil: 0, strikes: 0, removedBy: '' });
    if (b.status === 'paused') { const c = await config(); ch.pausedUntil = now() + c.muteDays * DAY; }
    if (b.status === 'removed') Object.assign(ch, { status: 'removed', removedBy: a.email });
    if (!Object.keys(ch).length) no(400, 'bad', 'Nothing to change.');
    await C.members.doc(uid).update(ch); await settle(uid);
    if ('verified' in ch || 'role' in ch) {
      const pub = {}; for (const k of ['verified', 'role']) if (k in ch) pub[k] = ch[k];
      await C.handles.doc(h).update(pub); people = null;
      const s = await C.posts.where('uid', '==', uid).limit(200).get();
      for (const d of s.docs) { const x = { ...pub, updatedAt: now() }; await d.ref.update(x); put({ id: d.id, ...d.data(), ...x }); }
    }
    await note(a, 'member', '@' + h, JSON.stringify(b).slice(0, 200));
    return { body: { ok: true } };
  };

  // ---- the one door ---------------------------------------------------------------------
  return async function handle(req) {
    // req: { method, path, query, headers, body } -> { status, cache, type, body | raw }
    const name = req.method + ' ' + String(req.path).replace(/^\/(pack-api\/)?/, '').replace(/\/$/, '');
    const fn = Object.prototype.hasOwnProperty.call(R, name) ? R[name] : null;
    if (!fn) return { status: 404, cache: MINE, body: { error: 'nothere', message: 'Not found.' } };
    try {
      if (req.method === 'POST' && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) no(400, 'bad', 'That did not work. Please try again.');
      const out = await fn(req);
      return { status: 200, cache: MINE, ...out };
    } catch (e) {
      if (e instanceof Refuse) return { status: e.status, cache: MINE, body: { error: e.code, message: e.message } };
      log.error('pack: ' + name + ' failed: ' + (e && e.stack ? e.stack : e));
      return { status: 500, cache: MINE, body: { error: 'server', message: 'Something went wrong on our side. Please try again.' } };
    }
  };
};
module.exports.REASONS = REASONS;
