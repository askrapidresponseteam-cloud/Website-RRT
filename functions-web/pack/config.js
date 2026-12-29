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
  intro: [true, 'bool', 0, 0, 'Show "What is Pack" to new visitors', 'What is Pack'],
  introHook: ['Ask animal people across India.', 'text', 60, 0, 'Big line', 'What is Pack'],
  introText: ['Society says stop feeding? Dog scared of crackers? Post it here. Feeders, pet parents and rescuers can share what worked for them.', 'text', 180, 0, 'What Pack is, in a sentence or two', 'What is Pack'],
  introPack: ['You have a question | Ask here. Animal people across India can share what worked.', 'text', 140, 0, 'Pack is for: when | what happens', 'What is Pack'],
  introApp: ['An animal is hurt right now | Raise an SOS. People in your district get the alert.', 'text', 140, 0, 'The RRT app is for: when | what happens', 'What is Pack'],
  introRows: ['Use it for | Questions anyone in India can answer | Emergencies, and help near you\nWho sees it | Animal people across India | People in your district\nHow long | Stays up for others to read | An SOS closes in 60 minutes\nWhere | This page, nothing to download | The app on your phone', 'text', 600, 0, 'Pack and the app side by side, one line each: point | Pack | app', 'What is Pack'],
  introEx1: ['feeder | Feeding | Our society says stop feeding the dogs downstairs. What did you do? | A feeder: We asked them to put it in writing. They never did. | A neighbour: Show the committee what the law says. It helped us.', 'text', 500, 0, 'Example 1: photo | tab | question | who: reply | who: reply. Photos: feeder, cat, friend, hill, porch', 'What is Pack'],
  introEx2: ['porch | Crackers | Crackers all night. How do you keep your dog calm? | A dog person: Curtains shut, fan on, and we sit with her. | A pet parent: A long walk before sunset. Then he sleeps through some of it.', 'text', 500, 0, 'Example 2 (empty = hidden)', 'What is Pack'],
  introEx3: ['cat | At home | Mummy says no cats. How did you convince yours? | A cat parent: I asked for one week. Now he sleeps on her bed. | A student: I did all the cleaning for a month.', 'text', 500, 0, 'Example 3 (empty = hidden)', 'What is Pack'],
  starters: ['legal | Our society says stop feeding. What did you do?\nhome | How do you keep your dog calm during crackers?\ncommunity | My family says no pets. How did you convince yours?\ncamera | This one waits for me every evening.', 'text', 500, 0, 'First-post ideas, one line each: icon | words (shown while the feed is short)', 'What is Pack'],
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
  for (const k of ['enabled', 'posting', 'joining', 'membersOnly', 'photos', 'links', 'name', 'tagline', 'prompt', 'welcome', 'intro', 'introHook', 'introText', 'introPack', 'introApp', 'introRows', 'introEx1', 'introEx2', 'introEx3', 'starters', 'contact', 'officer', 'postMax', 'threadDays', 'trust', 'trending', 'topics']) o[k] = c[k];
  o.topics = c.topics.filter((t) => !t.hidden).map(({ hidden, ...t }) => t);
  return o;
}
module.exports = { FIELDS, DEFAULTS, clean, merge, publicView };
