'use strict';
/** Which district a point is in (Census 2011 outlines, the same as the site's map).
 *  The point itself is never stored or logged: only the district and state are kept. */
const D = require('./districts.json');
for (const d of D) {
  let a = 999, b = 999, c = -999, e = -999;
  for (const poly of d.g) for (const [x, y] of poly[0]) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > e) e = y; }
  d.box = [a, b, c, e];
}
function inRing(x, y, r) {
  let on = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
}
const inside = (d, x, y) => d.g.some((p) => inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h)));
function toSegment(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
/** { district, state } or null when the point is outside India. */
function locate(lat, lng) {
  const y = Number(lat), x = Number(lng);
  if (lat == null || lng == null || !Number.isFinite(x) || !Number.isFinite(y) || y < 6 || y > 38 || x < 68 || x > 98) return null;
  for (const d of D) if (x >= d.box[0] && x <= d.box[2] && y >= d.box[1] && y <= d.box[3] && inside(d, x, y)) return { district: d.n, state: d.s };
  // Simplified outlines leave slivers at the coast: take the nearest within about 8 km.
  let best = null, dist = 0.07;
  for (const d of D) {
    if (x < d.box[0] - dist || x > d.box[2] + dist || y < d.box[1] - dist || y > d.box[3] + dist) continue;
    for (const p of d.g) for (let i = 1; i < p[0].length; i++) { const k = toSegment(x, y, p[0][i - 1], p[0][i]); if (k < dist) { dist = k; best = d; } }
  }
  return best ? { district: best.n, state: best.s } : null;
}

// ---- towns: every post names one. GeoNames (CC BY 4.0), districts from the outlines above. ----
const TOWNS = new Map();
for (const [n, s, d, lat, lng, k] of require('./cities.json')) TOWNS.set((n + ', ' + s).toLowerCase(), { city: n, state: s, district: d, lat, lng, k });
/** The town for "Udupi, Karnataka", or null. */
const town = (key) => TOWNS.get(String(key || '').trim().toLowerCase()) || null;
function km(a, b) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lng - a.lng) * r / 2);
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y)));
}
/** The town a point is in or closest to; a big city reaches further than a small one. */
function nearest(lat, lng) {
  if (!locate(lat, lng)) return null;
  const at = { lat: Number(lat), lng: Number(lng) }; let best = null, least = Infinity;
  for (const t of TOWNS.values()) if (t.k) { const d = km(at, t) - 0.25 * Math.sqrt(t.k); if (d < least) { least = d; best = t; } }
  return best;
}
module.exports = { locate, town, nearest, km };
