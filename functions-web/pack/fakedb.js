'use strict';
/** A small in-memory Firestore for the tests and the local preview: only what core.js uses.
 *  Transactions run one at a time, refuse a read after a write (as Firestore does) and
 *  apply nothing when they throw. Never deployed (see firebase.json "ignore"). */
module.exports = function fakeDb() {
  const data = new Map(); let lock = Promise.resolve(); const stats = { reads: 0, writes: 0 };
  const col = (n) => { if (!data.has(n)) data.set(n, new Map()); return data.get(n); };
  const copy = (x) => (x === undefined ? undefined : structuredClone(x));
  const solid = (x, at = '') => { for (const [k, v] of Object.entries(x)) if (v === undefined) throw new Error('undefined value at ' + at + k); };
  const snap = (ref) => { const v = col(ref.c).get(ref.id); stats.reads++; return { id: ref.id, ref, exists: v !== undefined, data: () => copy(v) }; };
  function doc(c, id) {
    if (!id || typeof id !== 'string' || id.includes('/')) throw new Error('bad doc id ' + id);
    const ref = { c, id,
      get: async () => snap(ref),
      set: async (v, o) => { solid(v); stats.writes++; col(c).set(id, copy(o && o.merge ? { ...(col(c).get(id) || {}), ...v } : v)); },
      update: async (v) => { solid(v); stats.writes++; if (!col(c).has(id)) throw new Error('no document ' + c + '/' + id); col(c).set(id, { ...col(c).get(id), ...copy(v) }); },
      delete: async () => { stats.writes++; col(c).delete(id); } };
    return ref;
  }
  function query(c, w = [], o = null, l = Infinity) {
    const ops = { '==': (a, b) => a === b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, 'array-contains': (a, b) => Array.isArray(a) && a.includes(b) };
    const fields = new Set([...w.map((x) => x[0]), ...(o ? [o[0]] : [])]);
    const run = () => {
      if (fields.size > 1) throw new Error('needs a composite index: ' + [...fields]);
      let r = [...col(c).keys()].filter((id) => w.every(([f, op, v]) => { const x = col(c).get(id)[f]; return x !== undefined && ops[op](x, v); }));
      if (o) r = r.filter((id) => col(c).get(id)[o[0]] !== undefined).sort((a, b) => { const x = col(c).get(a)[o[0]], y = col(c).get(b)[o[0]]; return (x < y ? -1 : x > y ? 1 : 0) * (o[1] === 'desc' ? -1 : 1); });
      const docs = r.slice(0, l).map((id) => snap(doc(c, id))); if (!docs.length) stats.reads++; return { docs, empty: !docs.length };
    };
    return { isQuery: true, run, where: (...x) => query(c, [...w, x], o, l), orderBy: (f, d) => query(c, w, [f, d], l), limit: (n) => query(c, w, o, n), get: async () => run(),
      count: () => ({ get: async () => { const n = run().docs.length; return { data: () => ({ count: n }) }; } }) };
  }
  return { data, stats,
    collection: (n) => ({ ...query(n), doc: (id) => doc(n, id) }),
    runTransaction: (fn) => { const p = lock.then(async () => {
      const w = [];
      const tx = { get: async (r) => { if (w.length) throw new Error('read after write in a transaction'); return r.isQuery ? r.run() : snap(r); },
        set: (r, v, o) => { solid(v); w.push(() => r.set(v, o)); }, update: (r, v) => { solid(v); w.push(() => r.update(v)); }, delete: (r) => w.push(() => r.delete()) };
      const out = await fn(tx); for (const f of w) await f(); return out; }); lock = p.catch(() => {}); return p; } };
};
