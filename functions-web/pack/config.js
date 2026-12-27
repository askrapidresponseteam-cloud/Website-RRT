'use strict';
/**
 * Pack settings. Everything here can be changed from /pack-admin without a deploy
 * (saved in Firestore: pack_config/main). These are the values used until then.
 */
const TOPICS = [
  { tag: 'Rescue', label: 'Rescue', icon: 'help', note: 'Ask and offer help' },
  { tag: 'CommunityCompanions', label: 'Community companions', icon: 'paw', note: 'Feeding, care, neighbours' },
  { tag: 'Wildlife', label: 'Wildlife', icon: 'camera', note: 'Birds, snakes, monkeys' },
  { tag: 'Adoption', label: 'Adoption', icon: 'home', note: 'Homes, fostering', hidden: true },
];

// key: [default, kind, min or max length, max, label for the admin page, group]
const FIELDS = {
  enabled: [true, 'bool', 0, 0, 'Open to everyone', 'Switches'],
  posting: [true, 'bool', 0, 0, 'New posts and replies allowed (off = read only)', 'Switches'],
  joining: [true, 'bool', 0, 0, 'New people can join', 'Switches'],
  membersOnly: [false, 'bool', 0, 0, 'Only signed-in members can read', 'Switches'],
  photos: [false, 'bool', 0, 0, 'Photos in posts', 'Switches'],
  links: [false, 'bool', 0, 0, 'Web links in posts', 'Switches'],
  name: ['Pack', 'text', 24, 0, 'Name shown on the page', 'Words'],
  tagline: ['Animal people, across India.', 'text', 80, 0, 'Line under the name', 'Words'],
  prompt: ['Ask, offer or share something', 'text', 60, 0, 'Write box hint', 'Words'],
  welcome: ['Someone giving animals a hard time? A society, a group, anyone. Tell your pack and get help. Leave phone numbers out.', 'text', 240, 0, 'Welcome note (empty = hidden)', 'Words'],
  contact: ['ask@rapid-response.in', 'text', 80, 0, 'Email for complaints', 'Words'],
  officer: ['', 'text', 80, 0, 'Grievance officer name (shown in the rules)', 'Words'],
  postMax: [500, 'int', 100, 1000, 'Longest post (letters)', 'Limits'],
  postsPerDay: [10, 'int', 1, 100, 'Posts a day, per member', 'Limits'],
  newMemberDays: [7, 'int', 0, 60, 'Days someone counts as new', 'Limits'],
  newMemberPostsPerDay: [3, 'int', 0, 50, 'Posts a day while new', 'Limits'],
  repliesPerDay: [40, 'int', 1, 500, 'Replies a day, per member', 'Limits'],
  repliesPerThread: [5, 'int', 1, 100, 'Replies by one member on one post', 'Limits'],
  threadDays: [14, 'int', 1, 365, 'Days a post stays open to replies', 'Limits'],
  hideAfterReports: [3, 'int', 2, 50, 'Different people flagging before a post or reply hides itself', 'Safety'],
  reporterMinHours: [0, 'int', 0, 720, 'Hours after joining before reports count', 'Safety'],
  trust: [true, 'bool', 0, 0, 'Trust scores and Trusted badges (off = everyone the same)', 'Trust'],
  trustDays: [14, 'int', 0, 365, 'Days on Pack before someone can be Trusted', 'Trust'],
  trustScore: [60, 'int', 30, 95, 'Score needed for Trusted (0 to 100)', 'Trust'],
  trending: [true, 'bool', 0, 0, 'Show Trending', 'Trending and places'],
  trendDays: [7, 'int', 1, 30, 'Days Trending looks back', 'Trending and places'],
  nearKm: [60, 'int', 5, 500, 'How far Near me reaches (km)', 'Trending and places'],
  muteAtStrikes: [2, 'int', 1, 20, 'Strikes before a pause', 'Safety'],
  muteDays: [7, 'int', 1, 90, 'Days a pause lasts', 'Safety'],
  banAtStrikes: [3, 'int', 2, 20, 'Strikes before removal', 'Safety'],
  blockedWords: ['', 'text', 4000, 0, 'Extra words to hide as **** (separate with commas)', 'Safety'],
};

const DEFAULTS = { topics: TOPICS };
for (const [k, f] of Object.entries(FIELDS)) DEFAULTS[k] = f[0];
const ICONS = new Set(['paw', 'help', 'home', 'camera', 'community', 'vet', 'alerts', 'location', 'legal', 'shop', 'phone', 'chats', 'gallery', 'inbox', 'report', 'search', 'profile', 'payment', 'lock', 'microphone']);

/** Returns { value } or { error } for a partial change from the admin page. */
function clean(input) {
  const out = {};
  for (const [k, v] of Object.entries(input || {})) {
    if (k === 'topics') {
      if (!Array.isArray(v) || v.length < 1 || v.length > 8) return { error: 'Keep between 1 and 8 topics.' };
      const list = [];
      for (const t of v) {
        const tag = String((t && t.tag) || '').replace(/^#/, '').trim();
        const label = String((t && t.label) || '').trim().slice(0, 28);
        if (!/^[A-Za-z][A-Za-z0-9]{1,23}$/.test(tag) || !label) return { error: 'Each topic needs a tag (letters and numbers) and a label.' };
        list.push({ tag, label, icon: ICONS.has(t.icon) ? t.icon : 'paw', note: String((t && t.note) || '').trim().slice(0, 40), hidden: t.hidden === true });
      }
      if (new Set(list.map((t) => t.tag.toLowerCase())).size !== list.length) return { error: 'Two topics have the same tag.' };
      if (list.every((t) => t.hidden)) return { error: 'Show at least one topic.' };
      out.topics = list;
      continue;
    }
    const f = Object.prototype.hasOwnProperty.call(FIELDS, k) ? FIELDS[k] : null;
    if (!f) return { error: 'Unknown setting: ' + String(k).slice(0, 40) };
    if (f[1] === 'bool') { if (typeof v !== 'boolean') return { error: f[4] + ': choose on or off.' }; out[k] = v; }
    if (f[1] === 'int') {
      const n = Number(v);
      if (v === '' || v === null || !Number.isInteger(n) || n < f[2] || n > f[3]) return { error: `${f[4]}: a whole number from ${f[2]} to ${f[3]}.` };
      out[k] = n;
    }
    if (f[1] === 'text') {
      const s = String(v == null ? '' : v).replace(/[\u2012-\u2015]/g, '-').trim();
      if (s.length > f[2]) return { error: `${f[4]}: at most ${f[2]} letters.` };
      if (k === 'name' && !s) return { error: 'The name cannot be empty.' };
      out[k] = s;
    }
  }
  return { value: out };
}
const merge = (saved) => ({ ...DEFAULTS, ...(saved || {}) });
/** What a visitor's browser is told (never the blocked words or safety numbers). */
function publicView(c) {
  const o = {};
  for (const k of ['enabled', 'posting', 'joining', 'membersOnly', 'photos', 'links', 'name', 'tagline', 'prompt', 'welcome', 'contact', 'officer', 'postMax', 'threadDays', 'trust', 'trending', 'topics']) o[k] = c[k];
  o.topics = c.topics.filter((t) => !t.hidden).map(({ hidden, ...t }) => t);
  return o;
}
module.exports = { FIELDS, DEFAULTS, clean, merge, publicView };
