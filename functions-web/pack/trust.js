'use strict';
/**
 * Who to trust on Pack, worked out by itself (owner, 27 Dec 2026: "trust logic like X").
 * Each member has a score from 0 to 100 that nobody but an admin sees. Everyone sees only
 * the badge it leads to: Trusted (earned) or Verified (given by the Rapid Response team).
 *
 * What raises it: time on Pack, posting without trouble, DIFFERENT people liking or
 * reposting (each person counts once, more when they are trusted themselves, so a ring of
 * new accounts adds almost nothing), and above all being named as the one who helped.
 * What lowers it: strikes, false flags, abusive words, being blocked by settled members.
 *
 * What it changes: posts and replies a day, how much a flag counts, the place in Top,
 * and whether a reply is folded under "Show more replies".
 */
const DAY = 86400000;
const WEIGHT = { low: 0.2, new: 0.2, member: 1, trusted: 2, verified: 3 };
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);

function facts(m, now) {
  const t = m.t || {};
  return { days: Math.max(0, (now - (m.joinedAt || now)) / DAY), made: t.made || 0, fans: Object.keys(t.fans || {}).length, warmth: sum(t.fans), helped: (t.helped || []).length,
    strikes: m.strikes || 0, wrong: m.falseReports || 0, masked: t.masked || 0, shut: (t.shutBy || []).length };
}
function score(m, now) {
  const f = facts(m, now);
  const up = 20 + Math.min(20, f.days * 2 / 3) + Math.min(10, f.made) + Math.min(25, 5 * Math.sqrt(f.warmth)) + Math.min(25, 12 * f.helped);
  const down = 25 * f.strikes + 8 * f.wrong + 2 * Math.min(10, f.masked) + 4 * Math.min(5, f.shut);
  return Math.round(Math.max(0, Math.min(100, up - down)));
}
/** What earning Trusted takes, for the member's own page. */
function steps(m, c, now) {
  const f = facts(m, now);
  return [
    { done: f.days >= c.trustDays, text: c.trustDays + ' days on ' + c.name },
    { done: f.warmth >= 3 || f.helped >= 2, text: '2 people said you helped, or 3 settled members liked your posts' },
    { done: f.strikes === 0 && f.wrong < 3, text: 'No strikes or false flags' },
    { done: score(m, now) >= c.trustScore, text: 'Keep posting, replying and helping' },
  ];
}
function level(m, c, now) {
  if (m.verified) return 'verified';
  if (!c.trust) return 'member';
  if (score(m, now) < 10 || m.status === 'removed') return 'low';
  if (steps(m, c, now).every((s) => s.done)) return 'trusted';
  return now - (m.joinedAt || now) < c.newMemberDays * DAY ? 'new' : 'member';
}
function limits(lv, c) {
  if (lv === 'low') return { posts: 1, replies: Math.min(5, c.repliesPerDay) };
  if (lv === 'new') return { posts: Math.min(c.newMemberPostsPerDay, c.postsPerDay), replies: c.repliesPerDay };
  return lv === 'member' ? { posts: c.postsPerDay, replies: c.repliesPerDay } : { posts: c.postsPerDay * 2, replies: c.repliesPerDay * 2 };
}
/** How much one flag counts. Someone who joined only after the post went up counts a quarter:
 *  that is what a crowd signing up to bury a true post looks like. */
function flagWeight(lv, joinedAt, madeAt, wrong) {
  if (wrong >= 3) return 0;
  if (lv === 'verified') return 2;
  if (lv === 'trusted') return 1.5;
  if (joinedAt > madeAt) return 0.25;
  return lv === 'low' ? 0.5 : 1;
}
const hold = (lv) => (lv === 'verified' ? 2 : lv === 'trusted' ? 1.5 : 1); // how much more it takes to hide what they wrote
const reach = (lv, s) => (lv === 'low' ? 0 : 0.5 + (lv === 'verified' ? 100 : s || 40) / 100);
const rank = (lv) => (lv === 'verified' ? 2 : lv === 'trusted' ? 1 : 0);
module.exports = { score, level, steps, facts, limits, flagWeight, hold, reach, rank, WEIGHT };
