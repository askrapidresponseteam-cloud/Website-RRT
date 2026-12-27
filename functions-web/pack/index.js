'use strict';
/** packApi: serves rapid-response.in/pack-api/* (Firebase Hosting sends it here). */
const { onRequest } = require('firebase-functions/v2/https');
const CONSOLE = new Set(['https://rrt-new-backend.web.app', 'https://rrt-new-backend.firebaseapp.com']);
let handle = null;
function start() {
  const { initializeApp, getApps } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  const { getAuth } = require('firebase-admin/auth');
  const { getStorage } = require('firebase-admin/storage');
  if (!getApps().length) initializeApp();
  const file = (id) => getStorage().bucket(process.env.PACK_BUCKET || 'rrt-new-backend.firebasestorage.app').file('pack/' + id + '.jpg');
  return require('./core')({
    db: getFirestore(),
    verifyToken: (t, revoked) => getAuth().verifyIdToken(t, revoked),
    photos: {
      put: (id, buf) => file(id).save(buf, { contentType: 'image/jpeg', resumable: false }),
      get: async (id) => (await file(id).download())[0],
      del: (id) => file(id).delete({ ignoreNotFound: true }),
    },
  });
}
exports.packApi = onRequest({ region: 'asia-south1', memory: '256MiB', timeoutSeconds: 30, maxInstances: 3, concurrency: 80, invoker: 'public' }, async (req, res) => {
  res.set('X-Content-Type-Options', 'nosniff');
  // The Pack section of the RRT admin console calls from its own address, admin routes only.
  if (/^\/(pack-api\/)?admin\//.test(req.path)) {
    res.set('Vary', 'Origin');
    if (CONSOLE.has(req.headers.origin)) { res.set('Access-Control-Allow-Origin', req.headers.origin); res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.set('Access-Control-Allow-Methods', 'GET, POST'); res.set('Access-Control-Max-Age', '3600'); }
    if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
  }
  if (!['GET', 'POST'].includes(req.method)) { res.set('Cache-Control', 'no-store'); res.status(405).send(''); return; }
  if (req.method === 'POST' && (!req.is('application/json') || (req.rawBody && req.rawBody.length > 900000))) { res.set('Cache-Control', 'no-store'); res.status(415).send(''); return; }
  handle = handle || start();
  const out = await handle({ method: req.method, path: req.path, query: req.query, headers: req.headers, body: req.body });
  res.set('Cache-Control', out.cache); res.status(out.status);
  if (out.raw) { res.set('Content-Type', out.type); res.send(out.raw); } else res.json(out.body);
});
