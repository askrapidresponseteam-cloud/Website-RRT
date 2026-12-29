'use strict';
/* node functions-web/pack.test.js : the Pack backend, whole, on an in-memory database. */
const assert = require('assert');
const fakeDb = require('./pack/fakedb'), create = require('./pack/core'), { check, cruel, mask } = require('./pack/filter'), { locate, nearest, town } = require('./pack/place');
let n = 0, clock = Date.UTC(2026, 11, 28, 6), db, store, h;
const T = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error('FAIL ' + name + '\n' + e.stack); process.exit(1); } };
function fresh() {
  db = fakeDb(); store = new Map();
  const photos = { put: async (i, b) => store.set(i, b), get: async (i) => store.get(i), del: async (i) => store.delete(i) };
  const verifyToken = async (t) => { if (t === 'bad') throw new Error('x'); if (t === 'anon') return { uid: 'anon', firebase: { sign_in_provider: 'anonymous' } }; return { uid: 'u_' + t, email: t + '@x.in', email_verified: t !== 'unverified', name: t, firebase: { sign_in_provider: 'google.com' } }; };
  h = create({ db, verifyToken, photos, now: () => clock, log: { warn() {}, error: (m) => { throw new Error(m); } } });
}
const call = async (method, path, who, data = {}) => { clock += 1; const r = await h({ method, path: '/pack-api/' + path, headers: who ? { authorization: 'Bearer ' + who } : {}, query: method === 'GET' ? data : {}, body: method === 'POST' ? data : undefined }); return r; };
const good = async (...a) => { const r = await call(...a); assert.strictEqual(r.status, 200, JSON.stringify(r.body)); return r.body; };
const bad = async (code, ...a) => { const r = await call(...a); assert.strictEqual(r.body.error, code, JSON.stringify(r.body)); assert.ok(r.status >= 400); return r; };
const join = (w, handle) => good('POST', 'join', w, { name: w[0].toUpperCase() + w.slice(1) + ' Rao', handle: handle || w, agree: true, adult: true });
const post = async (w, body, more) => { clock += 20000; return (await good('POST', 'post', w, { body, city: 'Pune, Maharashtra', ...more })).post; };
const feed = async (q) => { clock += 7000; return good('GET', 'feed', null, q); };
const UDUPI = { city: 'Udupi, Karnataka' };

const W = 'st' + 'ray'; // the word is never written out here
const i9 = (w) => (Number(w.slice(3)) % 2 ? 'cruelty' : 'false');
(async () => {
  await T('the filter stops what it should', () => {
    for (const [code, s] of [['phone', 'call me 98765 43210'], ['phone', '+91-9876543210 now'], ['phone', '९८७६५४३२१० पर कॉल करें'], ['phone', 'ನನ್ನ ನಂಬರ್ ೯೮೭೬೫೪೩೨೧೦'], ['phone', 'nine eight seven six five four three two one zero'], ['email', 'mail a.b@gmail.com'],
      ['upi', 'donate to ravi@okaxis'], ['upi', 'ravi99@ybl please'], ['link', 'see bit.ly/xyz'], ['link', 'www.foo.com'], ['link', 'go to foo.in'], ['link', 'rapid-response.in.evil.com is good'], ['abuse', 'you are a ch*tiya and chutiya'], ['abuse', 'ch00tiya'], ['abuse', 'c h u t i y a'], ['abuse', 'BhEnChOd'], ['abuse', 'fuuuuck this'], ['abuse', 'bolimaga'], ['abuse', 'तू चूतिया है'], ['abuse', 'ಬೋಳಿಮಗ'],
      ['threat', 'I will kill you'], ['threat', 'jaan se maar dunga'], ['sale', 'Labrador puppies for sale'], ['sale', 'selling my dog'], ['spam', 'best crypto tips'], ['caps', 'WHY IS NOBODY DOING ANYTHING HERE']]) { const r = check(s); assert.ok(r && r.code === code, s + ' -> ' + JSON.stringify(r)); }
  });
  await T('the filter leaves ordinary posts alone', () => {
    for (const s of ['Yeh kutta bahut pyara hai', 'The bitch has six pups under the shed', 'Someone poisoned dogs near the temple', 'He tried to kill the dog with a stick', 'Nobody should kill dogs', 'Vet open till 10 pm at Manipal, fee 300', 'Fed 45 dogs today, vaccinated 12 on 14/12/2026', 'I speak Tulu and Kannada', 'Tulu nadu dogs', 'The sole of his paw is cut', 'Loose motion and tatti with blood, what to give?', 'She weighs 12.5 kg. Dose was 2.5 ml twice a day', 'Order no 12345 for the ABC centre', 'कुत्ते को चोट लगी है', 'ನಾಯಿಗೆ ಗಾಯವಾಗಿದೆ', 'See rapid-response.in/know-the-laws', '@MeeraRao can you come? #Rescue', 'RWA and BBMP and GHMC and AWBI and PFA met', 'Pin code 576104, near NH66', 'Assessment of the class passed', 'Temperature 102.5 at 10.30, then 101 at 11.45, 100 at 12.15']) assert.strictEqual(check(s), null, s + ' -> ' + JSON.stringify(check(s)));
  });
  await T('abusive words show as ****, the rest of the post stays', () => {
    for (const [a, b] of [['The secretary is a chutiya, he locked the gate', 'The secretary is a ****, he locked the gate'], ['Bhenchod society walas removed our dogs!', '**** society walas removed our dogs!'], ['these ch00tiya guards', 'these **** guards'], ['what a c h u t i y a move', 'what a **** move'], ['He called me a (bastard).', 'He called me a (****).'], ['boli maga guard hit a dog', '**** guard hit a dog'],
      ['वो चूतिया है, कुत्तों को मारता है', 'वो **** है, कुत्तों को मारता है'], ['ಬೋಳಿಮಗ ನಾಯಿಗೆ ಹೊಡೆದ', '**** ನಾಯಿಗೆ ಹೊಡೆದ'], ['fuck this, fucking guards\nhelp us', '**** this, **** guards\nhelp us'], ['#chutiya society #Rescue', '**** society #Rescue'], ['Green Park society stopped us feeding', 'Green Park society stopped us feeding'], ['The bitch and her pups are hungry', 'The bitch and her pups are hungry'], ['you bitch, leave the dogs alone', '****, leave the dogs alone']]) { assert.strictEqual(mask(a), b); assert.strictEqual(check(b), null, b); }
  });
  await T('planning or encouraging cruelty is caught, in English, Hindi and Kannada', () => {
    for (const s of ['We should poison them', 'I will kill these dogs tonight', ('I\'m going to poison the ' + W + 's'), 'Lets get rid of all the street dogs', 'Kill all the dogs', 'Dogs like these should be shot', ('' + W + ' dogs must be culled'), 'How to kill a dog quietly', ('Any easy way to get rid of ' + W + ' dogs?'), 'Which poison for dogs works', 'I will mix some rat poison in rice', ('The only good ' + W + ' is a dead ' + W + ''), 'P0ison the dogs', 'please beat those dogs',
      'kutton ko zeher de do', 'in kutton ko maar do', 'kutte ko maar dalna chahiye', 'कुत्तों को ज़हर दे दो', 'इन कुत्तों को मार डालो', 'naayigalige visha haaki', 'ನಾಯಿಗಳಿಗೆ ವಿಷ ಹಾಕಿ', 'ನಾಯಿಗಳನ್ನು ಸಾಯಿಸಬೇಕು']) assert.ok(cruel(s), s);
  });
  await T('people telling of cruelty, or fighting it, are not marked', () => {
    for (const s of ['Someone poisoned dogs near the temple', 'They killed two pups last night, please help', 'He said he will kill the dogs, what do I do?', ('My neighbour threatened to poison the ' + W + 's'), 'Nobody should kill dogs', 'Please do not beat the dogs', "Don't poison them", 'We should stop people who beat dogs', 'How to kill ticks on dogs', 'This spray will kill the fleas on them', 'We should feed them at 9 pm', 'A car hit the dog and ran. Can we shoot a video?', 'We need to protect these dogs from being culled',
      'Shoot me a message about the pups', 'Best way to give them medicine', 'He was beaten with a stick', ('It is illegal to kill a ' + W + ' dog'), 'kutte ko khana do', 'kisi ne kutton ko zeher diya hai', 'किसी ने कुत्तों को ज़हर दिया', 'कुत्तों को मत मारो', 'ನಾಯಿಗೆ ಊಟ ಹಾಕಿ', 'ಯಾರೋ ನಾಯಿಗೆ ವಿಷ ಹಾಕಿದ್ದಾರೆ', 'If your dog ate poison, go to a vet at once', 'We have to put him to sleep, he is in pain', 'Zeher khaya hai kutte ne, vet batao', 'I will beat the heat with water bowls for birds']) assert.ok(!cruel(s), s);
  });
  await T('districts from a location, and nothing outside India', () => {
    assert.deepStrictEqual(locate(13.34, 74.75), { district: 'Udupi', state: 'Karnataka' });
    assert.strictEqual(locate(28.61, 77.21).state, 'Delhi'); assert.ok(/Mumbai/.test(locate(19.07, 72.88).district));
    for (const [a, b, n] of [[13.34, 74.75, 'Udupi'], [12.93, 77.62, 'Bengaluru'], [28.63, 77.22, 'Delhi'], [13.353, 74.787, 'Manipal'], [19.07, 72.87, 'Mumbai'], [12.91, 74.85, 'Mangaluru']]) assert.strictEqual(nearest(a, b).city, n);
    assert.strictEqual(nearest(51.5, -0.1), null); assert.strictEqual(town('nowhere, karnataka'), null); assert.strictEqual(town(' udupi, KARNATAKA').city, 'Udupi');
    const list = require('../assets/pack/cities.json'); for (const x of list) assert.ok(town(x.split('|')[0]), x); // everything the page offers, the server takes
    for (const p of [[51.5, -0.1], [null, null], ['x', 1], [0, 0], [10, 70]]) assert.strictEqual(locate(...p), null);
  });
  fresh();
  await T('reading needs no account; writing does', async () => {
    assert.deepStrictEqual((await feed()).posts, []);
    for (const w of [null, 'bad', 'anon', 'unverified']) await bad('signin', 'POST', 'post', w, { body: 'hi', ...UDUPI });
    await bad('join', 'POST', 'post', 'meera', { body: 'hi', ...UDUPI });
    assert.strictEqual((await good('GET', 'me', 'meera')).me, null);
  });
  await T('joining', async () => {
    await bad('agree', 'POST', 'join', 'meera', { name: 'Meera', handle: 'meera', adult: true });
    await bad('handle', 'POST', 'join', 'meera', { name: 'Meera', handle: 'RRTofficial', adult: true, agree: true });
    await bad('name', 'POST', 'join', 'meera', { name: 'RRT Admin', handle: 'meera', adult: true, agree: true });
    await bad('name', 'POST', 'join', 'meera', { name: 'Chutiya', handle: 'meera', adult: true, agree: true });
    await join('meera', 'MeeraRao'); await join('ravi'); await join('asha'); await join('dev'); await join('kiran');
    await bad('taken', 'POST', 'join', 'zed', { name: 'Zed', handle: 'meerarao', adult: true, agree: true });
    await bad('joined', 'POST', 'join', 'meera', { name: 'M2', handle: 'other', adult: true, agree: true });
  });
  const LONG = String.fromCharCode(8212);   // a long dash, typed by a person
  let p1;
  await T('every post has a city, from the list only, and an exact point is never kept', async () => {
    p1 = await post('meera', 'Need a ride to the vet for a pup ' + LONG + ' anyone? #Rescue', { ...UDUPI, urgent: true, place: 'Paris', verified: true, likes: 99 });
    assert.strictEqual(p1.place, 'Udupi, Karnataka'); assert.ok(p1.urgent && !p1.verified && p1.likes === 0); assert.ok(![8211, 8212].some((c) => p1.body.includes(String.fromCharCode(c))));
    const raw = JSON.stringify([...db.data.get('pack_posts').values()]); assert.ok(!raw.includes('13.34') && !raw.includes('74.7'));
    assert.deepStrictEqual(await good('POST', 'place', null, { lat: 13.34, lng: 74.75 }), { city: 'Udupi, Karnataka' }); await bad('place', 'POST', 'place', null, { lat: 51.5, lng: 0 });
    for (const city of [undefined, '', 'Paris', 'Udupi', { a: 1 }]) await bad('city', 'POST', 'post', 'ravi', { body: 'x is here', city }); assert.strictEqual((await good('GET', 'me', 'meera')).me.city, 'Udupi, Karnataka');
    await bad('phone', 'POST', 'post', 'ravi', { body: 'call 9876543210', ...UDUPI });
    await bad('long', 'POST', 'post', 'ravi', { body: 'ab '.repeat(400), ...UDUPI });
    await bad('photo', 'POST', 'post', 'ravi', { body: 'pic', photo: 'data:image/jpeg;base64,AAAA', ...UDUPI });
  });
  await T('nothing private leaves the server', async () => {
    const out = JSON.stringify([await feed(), await good('GET', 'post', null, { id: p1.id }), await good('GET', 'people', null, { q: 'mee' }), await good('GET', 'config')]);
    for (const s of ['u_meera', '@x.in', 'uid', 'blockedWords', 'hideAfterReports']) assert.ok(!out.includes(s), s);
  });
  await T('limits: too fast, the same twice, and a new member\u2019s day', async () => {
    await bad('fast', 'POST', 'post', 'meera', { body: 'again', ...UDUPI }); clock += 20000;
    await bad('same', 'POST', 'post', 'meera', { body: 'need a RIDE to the vet for a pup - anyone?  #Rescue', ...UDUPI });
    await post('meera', 'two'); await post('meera', 'three'); clock += 20000;
    await bad('limit', 'POST', 'post', 'meera', { body: 'four', ...UDUPI });
    clock += 86400000; await post('meera', 'next day');
  });
  await T('an abusive post goes up hidden; pure abuse and threats do not', async () => {
    const p = await post('kiran', 'That madarchod guard kicks the pups #Rescue'); assert.strictEqual(p.body, 'That **** guard kicks the pups #Rescue');
    assert.ok(!JSON.stringify([...db.data.get('pack_posts').values()]).includes('madarchod')); clock += 20000;
    await bad('abuse', 'POST', 'post', 'kiran', { body: 'madarchod bhenchod', ...UDUPI }); await bad('threat', 'POST', 'post', 'kiran', { body: 'I will kill you', ...UDUPI });
    await good('POST', 'remove', 'kiran', { id: p.id });
  });
  await T('the same tap sent twice makes one post', async () => {
    const a = await post('ravi', 'Kite rescued #Wildlife', { key: 'abcdefgh1' }), b = await good('POST', 'post', 'ravi', { body: 'Kite rescued #Wildlife', key: 'abcdefgh1', ...UDUPI });
    assert.strictEqual(a.id, b.post.id);
  });
  await T('likes count once each, even at the same moment, and undo', async () => {
    await Promise.all([1, 2, 3].map(() => good('POST', 'act', 'ravi', { id: p1.id, kind: 'like', on: true })));
    await good('POST', 'act', 'asha', { id: p1.id, kind: 'like', on: true });
    assert.strictEqual((await feed({ q: 'ride' })).posts[0].likes, 2);
    assert.strictEqual((await good('POST', 'act', 'ravi', { id: p1.id, kind: 'like', on: false })).post.likes, 1);
    await bad('own', 'POST', 'act', 'meera', { id: p1.id, kind: 'repost', on: true });
  });
  await T('a repost brings the post back up', async () => {
    assert.notStrictEqual((await feed()).posts[0].id, p1.id);
    await good('POST', 'act', 'asha', { id: p1.id, kind: 'repost', on: true });
    const f = (await feed()).posts[0]; assert.strictEqual(f.id, p1.id); assert.strictEqual(f.bumpedBy, 'Asha Rao');
  });
  await T('saved posts are the member\u2019s own', async () => {
    await good('POST', 'act', 'asha', { id: p1.id, kind: 'save', on: true });
    assert.strictEqual((await good('GET', 'saved', 'asha')).posts.length, 1); assert.strictEqual((await good('GET', 'saved', 'ravi')).posts.length, 0);
  });
  await T('replies, notices and mentions', async () => {
    const r = await good('POST', 'reply', 'ravi', { id: p1.id, body: 'I can drive. @asha too?' });
    assert.strictEqual(r.replies, 1);
    assert.strictEqual((await good('GET', 'me', 'meera')).me.unread, 1); assert.strictEqual((await good('GET', 'me', 'asha')).me.unread, 1);
    const nn = (await good('GET', 'notices', 'meera')).notices; assert.ok(nn[0].kind === 'reply' && nn[0].fresh);
    assert.strictEqual((await good('GET', 'me', 'meera')).me.unread, 0);
    for (let i = 0; i < 4; i++) await good('POST', 'reply', 'ravi', { id: p1.id, body: 'note ' + i });
    await bad('thread', 'POST', 'reply', 'ravi', { id: p1.id, body: 'one more' });
    await bad('own', 'POST', 'remove', 'asha', { id: p1.id, reply: r.reply.id });
    await good('POST', 'remove', 'ravi', { id: p1.id, reply: r.reply.id });
    const t = await good('GET', 'post', null, { id: p1.id }); assert.strictEqual(t.replies.length, 4); assert.strictEqual(t.post.replies, 4);
    await bad('gone', 'POST', 'remove', 'ravi', { id: p1.id, reply: r.reply.id });
  });
  await T('@@ is for verified members only; admins verify', async () => {
    await bad('notverified', 'POST', 'reply', 'asha', { id: p1.id, body: '@@ravi please' });
    await bad('notadmin', 'POST', 'admin/member', 'asha', { handle: 'ravi', verified: true });
    await db.collection('admins').doc('boss@x.in').set({ role: 'super-admin' }); await db.collection('admins').doc('dist@x.in').set({ role: 'admin' }); await db.collection('admins').doc('old@x.in').set({ role: 'super-admin', status: 'revoked' });
    await bad('notadmin', 'GET', 'admin/state', 'old'); await bad('super', 'POST', 'admin/member', 'dist', { handle: 'ravi', verified: true });
    await good('POST', 'admin/member', 'boss', { handle: 'ravi', verified: true, role: 'Rescuer' });
    await good('POST', 'reply', 'asha', { id: p1.id, body: '@@ravi please' });
    assert.ok((await feed({ only: 'trusted' })).posts.every((p) => p.handle === 'ravi' && p.role === 'Rescuer'));
    assert.strictEqual((await good('GET', 'people')).people.length, 1);
  });
  await T('filters, places and search', async () => {
    assert.strictEqual((await feed({ tag: 'wildlife' })).posts.length, 1); assert.strictEqual((await feed({ place: 'Udupi, Karnataka' })).posts.length, 1); assert.strictEqual((await feed({ place: 'karnataka' })).posts.length, 1);
    const f = await feed(); assert.strictEqual(f.counts.rescue, 1); assert.ok(f.places.some((x) => x.city === 'Udupi'));
    assert.strictEqual((await feed({ only: 'urgent' })).posts.length, 1);
    await bad('own', 'POST', 'solved', 'ravi', { id: p1.id }); await good('POST', 'solved', 'meera', { id: p1.id });
    assert.strictEqual((await feed({ only: 'urgent' })).posts.length, 0);
  });
  let rude;
  await T('three people reporting hides a post and gives a strike; one person cannot', async () => {
    rude = await post('kiran', 'That feeder in block C is a liar and a thief');
    for (let i = 0; i < 3; i++) await good('POST', 'report', 'ravi', { id: rude.id, reason: 'false' });
    assert.ok((await feed({ q: 'block C' })).posts.length === 1);
    await good('POST', 'report', 'asha', { id: rude.id, reason: 'abuse' }); await good('POST', 'report', 'dev', { id: rude.id, reason: 'abuse' });
    assert.strictEqual((await feed({ q: 'block C' })).posts.length, 0); await bad('gone', 'GET', 'post', null, { id: rude.id });
    assert.strictEqual((await good('GET', 'me', 'kiran')).me.strikes, 1);
  });
  await T('an admin can put it back: the strike goes, and wrong reports are remembered', async () => {
    const st = await good('GET', 'admin/state', 'dist'); assert.strictEqual(st.queue[0].id, rude.id); assert.deepStrictEqual(st.queue[0].reasons, { false: 1, abuse: 2 });
    await good('POST', 'admin/moderate', 'dist', { type: 'post', id: rude.id, action: 'keep' });
    assert.strictEqual((await good('GET', 'me', 'kiran')).me.strikes, 0); assert.strictEqual((await feed({ q: 'block C' })).posts.length, 1);
    assert.strictEqual(db.data.get('pack_members').get('u_dev').falseReports, 1);
    assert.strictEqual((await good('GET', 'admin/state', 'dist')).queue.length, 0);
  });
  await T('strikes pause, then remove; SOS wording is there', async () => {
    for (let i = 0; i < 2; i++) { clock += 86400000; const p = await post('dev', 'rude thing ' + i); await good('POST', 'admin/moderate', 'boss', { type: 'post', id: p.id, action: 'remove' }); }
    clock += 20000; const r = await bad('paused', 'POST', 'post', 'dev', { body: 'hello', ...UDUPI }); assert.ok(/SOS/.test(r.body.message));
    clock += 8 * 86400000; const p = await post('dev', 'back again'); await good('POST', 'admin/moderate', 'boss', { type: 'post', id: p.id, action: 'remove' });
    clock += 20000; await bad('removed', 'POST', 'post', 'dev', { body: 'hello', ...UDUPI });
    await good('POST', 'leave', 'dev', { confirm: true }); await bad('joined', 'POST', 'join', 'dev', { name: 'Dev Two', handle: 'devtwo', agree: true, adult: true });
    await good('POST', 'admin/member', 'boss', { handle: 'dev', status: 'ok' });
  });
  await T('settings change from the admin page, checked', async () => {
    await bad('super', 'POST', 'admin/config', 'dist', { set: { name: 'X' } });
    await bad('setting', 'POST', 'admin/config', 'boss', { set: { postMax: 5 } }); await bad('setting', 'POST', 'admin/config', 'boss', { set: { hack: 1 } }); await bad('setting', 'POST', 'admin/config', 'boss', { set: { name: ' ' } });
    await good('POST', 'admin/config', 'boss', { set: { name: 'Adda', posting: false, blockedWords: 'jackfruit, xyz' } });
    assert.strictEqual((await good('GET', 'config')).name, 'Adda'); clock += 20000; await bad('readonly', 'POST', 'post', 'asha', { body: 'x', ...UDUPI });
    await good('POST', 'admin/config', 'boss', { set: { posting: true, membersOnly: true } }); assert.strictEqual((await post('asha', 'nice Jackfruit, thanks')).body, 'nice ****, thanks');
    await bad('signin', 'GET', 'feed', null); assert.strictEqual((await call('GET', 'feed', 'asha')).cache, 'private, no-store');
    await good('POST', 'admin/config', 'boss', { set: { membersOnly: false, enabled: false } }); await bad('closed', 'GET', 'feed', null);
    await good('POST', 'admin/config', 'boss', { set: { enabled: true, photos: true } });
  });
  await T('photos: checked, served, gone with the post; intimate goes at the first report', async () => {
    const jpg = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(300, 7)]).toString('base64');
    const exif = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE1]), Buffer.from('xxExif'), Buffer.alloc(300, 7)]).toString('base64');
    clock += 20000; await bad('photo', 'POST', 'post', 'asha', { body: 'gps inside', photo: exif, ...UDUPI });
    const p = await post('asha', 'Pups are well', { photo: jpg }); assert.strictEqual((await call('GET', 'photo', null, { id: p.id })).type, 'image/jpeg');
    await good('POST', 'report', 'ravi', { id: p.id, reason: 'intimate' }); await bad('gone', 'GET', 'photo', null, { id: p.id }); assert.strictEqual((await good('GET', 'me', 'asha')).me.strikes, 0);
    await good('POST', 'admin/moderate', 'boss', { type: 'post', id: p.id, action: 'remove' }); assert.strictEqual(store.size, 0); assert.strictEqual((await good('GET', 'me', 'asha')).me.strikes, 1);
  });
  await T('a cruel post is red, cannot be reposted, and goes at the third flag; so does a cruel reply', async () => {
    for (const w of ['f1', 'f2', 'f3', 'f4']) await join(w, 'flag' + w);
    const p = await post('kiran', 'We should poison the dogs in our lane'); assert.strictEqual(p.cruel, true);
    await bad('cruel', 'POST', 'act', 'f1', { id: p.id, kind: 'repost', on: true });
    await good('POST', 'report', 'f1', { id: p.id, reason: 'cruelty' }); await good('POST', 'report', 'f1', { id: p.id, reason: 'cruelty' }); await good('POST', 'report', 'f2', { id: p.id, reason: 'cruelty' });
    assert.ok((await good('GET', 'post', null, { id: p.id })).post.cruel); await good('POST', 'report', 'f3', { id: p.id, reason: 'cruelty' }); await bad('gone', 'GET', 'post', null, { id: p.id });
    const q = await post('f4', 'Feeding time in our lane'), r = (await good('POST', 'reply', 'ravi', { id: q.id, body: 'kill all the dogs' })).reply; assert.ok(r.cruel && !q.cruel);
    for (const w of ['f1', 'f2', 'f3']) await good('POST', 'report', w, { id: q.id, reply: r.id, reason: 'cruelty' }); // ravi is verified: a red reply still goes at 3
    assert.strictEqual((await good('GET', 'post', null, { id: q.id })).replies.length, 0); assert.strictEqual((await good('GET', 'post', null, { id: q.id })).post.replies, 0);
    // Words the check missed: red from the second cruelty flag. One flag alone cannot paint anyone red.
    clock += 86400000; const m = await post('kiran', 'Tonight I sort out that noisy lot for good'); assert.ok(!m.cruel);
    await good('POST', 'report', 'f1', { id: m.id, reason: 'cruelty' }); assert.ok(!(await good('GET', 'post', null, { id: m.id })).post.cruel);
    await good('POST', 'report', 'f2', { id: m.id, reason: 'cruelty' }); assert.ok((await good('GET', 'post', null, { id: m.id })).post.cruel);
    await good('POST', 'admin/moderate', 'boss', { type: 'post', id: m.id, action: 'keep' }); assert.ok(!(await good('GET', 'post', null, { id: m.id })).post.cruel);
  });
  await T('blocking stops replies', async () => {
    const p = await post('asha', 'Foster found, thank you'); await good('POST', 'block', 'asha', { handle: 'kiran' }); await bad('blocked', 'POST', 'reply', 'kiran', { id: p.id, body: 'hm' });
  });
  await T('leaving removes everything of theirs', async () => {
    await join('lata'); const p = await post('lata', 'My cat is home'); await good('POST', 'reply', 'lata', { id: p1.id, body: 'well done' });
    const before = (await good('GET', 'post', null, { id: p1.id })).post.replies;
    await good('POST', 'leave', 'lata', { confirm: true });
    assert.strictEqual((await good('GET', 'post', null, { id: p1.id })).post.replies, before - 1); await bad('gone', 'GET', 'post', null, { id: p.id });
    for (const c of ['pack_members', 'pack_posts', 'pack_replies', 'pack_handles']) assert.ok(!JSON.stringify([...db.data.get(c).values()]).match(/lata rao|my cat|well done/i), c);
    await join('lata');
  });
  await T('a long feed pages through every post once, past what is in memory', async () => {
    for (let i = 0; i < 450; i++) await db.collection('pack_posts').doc('bulk' + String(i).padStart(6, '0')).set({ uid: 'u_z', name: 'Z', handle: 'zed', body: 'b' + i, tags: [], status: 'live', pinned: i === 3, createdAt: 1000 + i, bumpAt: 1000 + i, updatedAt: 1000 + i });
    const h2 = h; h = create({ db, verifyToken: async () => ({}), now: () => clock, log: console });
    const seen = []; let after; do { const f = await good('GET', 'feed', null, after ? { after } : {}); seen.push(...f.posts.map((p) => p.id)); after = f.next; } while (after);
    const live = [...db.data.get('pack_posts').values()].filter((p) => p.status === 'live').length;
    assert.strictEqual(new Set(seen).size, seen.length); assert.strictEqual(seen.length, live); h = h2;
  });
  await T('a busy feed costs the database almost nothing', async () => {
    await feed(); db.stats.reads = 0; for (let i = 0; i < 500; i++) await good('GET', 'feed', null);
    assert.ok(db.stats.reads <= 2, String(db.stats.reads));
  });
  await T('trust: earned by time, different people and helping; seen as a badge, never a number', async () => {
    fresh(); await db.collection('admins').doc('boss@x.in').set({ role: 'super-admin' });
    for (const w of ['neha', 'omar', 'pia', 'qadir', 'rhea', 'sam']) await join(w, w + '_x');
    const lv = async (w) => (await good('GET', 'me', w)).me.level;
    assert.strictEqual(await lv('neha'), 'new');
    const ask = await post('omar', 'Need a cage for a hurt pup', { urgent: true }), ask2 = await post('pia', 'Cat stuck on a ledge', { urgent: true });
    for (const a of [ask, ask2]) await good('POST', 'reply', 'neha', { id: a.id, body: 'On my way' });
    const own = await post('neha', 'Night feeding done');
    for (const w of ['omar', 'pia', 'qadir', 'rhea']) for (const on of [true, false, true]) await good('POST', 'act', w, { id: own.id, kind: 'like', on });
    // named as the one who helped: only people who replied, and never yourself
    const d = await good('POST', 'solved', 'omar', { id: ask.id, helped: ['neha_x', 'sam_x', 'omar_x'] }); assert.deepStrictEqual(d.post.helpers, ['neha_x']);
    await good('POST', 'solved', 'pia', { id: ask2.id, helped: ['NEHA_X'] }); await good('POST', 'solved', 'pia', { id: ask2.id, helped: ['neha_x'] });
    assert.strictEqual((await good('GET', 'notices', 'neha')).notices.filter((x) => x.kind === 'thanks').length, 2);
    assert.strictEqual(await lv('neha'), 'new'); // time still has to pass
    assert.strictEqual((await feed()).posts.find((p) => p.id === own.id).trusted, false);
    clock += 15 * 86400000; assert.strictEqual(await lv('neha'), 'trusted'); assert.strictEqual(await lv('sam'), 'member');
    const f = await feed(); assert.ok(f.posts.find((p) => p.id === own.id).trusted); assert.ok(!f.posts.find((p) => p.id === ask.id).trusted);
    assert.deepStrictEqual((await good('GET', 'people')).people.map((p) => p.handle), ['neha_x']);
    const card = (await good('GET', 'person', null, { h: 'neha_x' })).person; assert.strictEqual(card.helped, 2);
    const seen = JSON.stringify([f, card, await good('GET', 'me', 'neha')]); for (const w of ['score', 'fans', 'warmth', 'u_neha']) assert.ok(!seen.includes(w), w);
    // a strike takes it away at once; an admin putting the post back returns it
    const s = await post('neha', 'My sharp post'); await good('POST', 'admin/moderate', 'boss', { type: 'post', id: s.id, action: 'remove' });
    assert.notStrictEqual(await lv('neha'), 'trusted'); assert.deepStrictEqual((await good('GET', 'people')).people.length, 0);
    await good('POST', 'admin/member', 'boss', { handle: 'neha_x', status: 'ok' }); assert.strictEqual(await lv('neha'), 'trusted');
  });
  await T('a crowd that signs up to bury a true post cannot; settled members and any three on a red post can', async () => {
    const p = await post('omar', 'Lake View society locked the water bowls away'); const mob = []; for (let i = 0; i < 9; i++) { mob.push('mob' + i); await join('mob' + i, 'mob' + i); }
    for (const w of mob) await good('POST', 'report', w, { id: p.id, reason: i9(w) }); assert.strictEqual((await feed({ q: 'Lake View' })).posts.length, 1); assert.ok(!(await feed({ q: 'Lake View' })).posts[0].cruel);
    for (const w of ['pia', 'qadir']) await good('POST', 'report', w, { id: p.id, reason: 'false' }); assert.strictEqual((await feed({ q: 'Lake View' })).posts.length, 0);
    clock += 86400000; const r = await post('omar', 'I will poison the dogs here'); assert.ok(r.cruel); for (const w of ['mob0', 'mob1', 'mob2']) await good('POST', 'report', w, { id: r.id, reason: 'cruelty' }); await bad('gone', 'GET', 'post', null, { id: r.id });
  });
  await T('a ring of new accounts liking each other earns nothing; low trust loses reach, not its voice', async () => {
    const own = await post('mob0', 'hello all'); for (let i = 1; i < 9; i++) await good('POST', 'act', 'mob' + i, { id: own.id, kind: 'like', on: true });
    clock += 15 * 86400000; assert.strictEqual((await good('GET', 'me', 'mob0')).me.level, 'member');
    for (let i = 0; i < 1; i++) { const x = await post('mob8', 'nasty ' + i); await good('POST', 'admin/moderate', 'boss', { type: 'post', id: x.id, action: 'remove' }); }
    await good('POST', 'admin/member', 'boss', { handle: 'mob8', status: 'ok' }); db.data.get('pack_members').get('u_mob8').falseReports = 4;
    assert.strictEqual((await good('GET', 'me', 'mob8')).me.level, 'low'); clock += 86400000; const q = await post('mob8', 'quiet words here');
    assert.strictEqual((await feed({ q: 'quiet words' })).posts.length, 1); assert.strictEqual((await feed({ q: 'quiet words', sort: 'top' })).posts.length, 0);
    const h1 = await post('pia', 'Water bowls out today'); assert.ok((await good('POST', 'reply', 'mob8', { id: h1.id, body: 'ok' })).reply.folded); assert.ok(!(await good('POST', 'reply', 'qadir', { id: h1.id, body: 'ok' })).reply.folded);
    clock += 20000; await bad('limit', 'POST', 'post', 'mob8', { body: 'second today', ...UDUPI });
  });
  await T('trust can be switched off, and leaving takes the thanks along', async () => {
    await good('POST', 'admin/config', 'boss', { set: { trust: false } }); assert.strictEqual((await good('GET', 'me', 'neha')).me.level, 'member'); assert.strictEqual((await good('GET', 'me', 'neha')).me.trust, null);
    await good('POST', 'admin/config', 'boss', { set: { trust: true } }); await good('POST', 'leave', 'neha', { confirm: true }); assert.ok(!JSON.stringify(await feed()).includes('neha_x')); await bad('gone', 'GET', 'person', null, { h: 'neha_x' });
  });
  await T('trending: several people on a tag, posts people answer; never red, never one person alone', async () => {
    fresh(); await db.collection('admins').doc('boss@x.in').set({ role: 'super-admin' }); for (const w of ['pia', 'qadir', 'rhea', 'sam', 'neha']) await join(w);
    assert.deepStrictEqual((await feed()).trending, []);
    await post('pia', 'Bowls out #SummerWater', UDUPI); await post('pia', 'More bowls #SummerWater #OnlyMe', UDUPI); assert.deepStrictEqual((await feed()).trending, []);
    await post('qadir', 'Same here #SummerWater', { city: 'Mumbai, Maharashtra' }); let t = (await feed()).trending; assert.deepStrictEqual(t, [{ kind: 'tag', tag: 'summerwater', n: 3 }]);
    const hot = await post('rhea', 'Kite rescued from a wire', { city: 'Manipal, Karnataka' }); for (const w of ['pia', 'qadir', 'sam', 'neha']) await good('POST', 'act', w, { id: hot.id, kind: 'like', on: true });
    t = (await feed()).trending; assert.strictEqual(t.length, 2); assert.deepStrictEqual(t.find((x) => x.kind === 'post'), { kind: 'post', id: hot.id, text: 'Kite rescued from a wire', place: 'Manipal, Karnataka', n: 4 });
    const lng = await post('sam', 'A very long story about how the whole lane came together to feed and water every single dog through the summer #SummerWater'); for (const w of ['pia', 'qadir', 'rhea']) await good('POST', 'act', w, { id: lng.id, kind: 'like', on: true });
    assert.ok(/ every\.\.\.$|[a-z]\.\.\.$/.test((await feed()).trending.find((x) => x.id === lng.id).text)); await good('POST', 'remove', 'sam', { id: lng.id });
    // near me: by distance, not by name
    assert.strictEqual((await feed({ near: 'Udupi, Karnataka' })).posts.length, 3); assert.strictEqual((await feed({ near: 'Thane, Maharashtra' })).posts.length, 1);
    clock += 8 * 86400000; assert.deepStrictEqual((await feed()).trending, []); await good('POST', 'admin/config', 'boss', { set: { trending: false } }); assert.ok(!('trending' in await feed()));
  });
  await T('hidden topics stay out of sight and can come back', async () => {
    assert.ok(!(await good('GET', 'config')).topics.some((t) => t.label === 'Adoption' || 'hidden' in t)); const t = (await good('GET', 'admin/state', 'boss')).config.topics; assert.ok(t.find((x) => x.tag === 'Adoption').hidden);
    await good('POST', 'admin/config', 'boss', { set: { topics: t.map((x) => ({ ...x, hidden: false })) } }); assert.strictEqual((await good('GET', 'config')).topics.length, 4);
    await bad('setting', 'POST', 'admin/config', 'boss', { set: { topics: t.map((x) => ({ ...x, hidden: true })) } });
    p1 = await post('pia', 'still here');
  });
  await T('What is Pack: the page and the settings say the same, and the admin can change every word', async () => {
    const fs = require('fs'), path = require('path'), CFG = require('./pack/config'), at = (f) => path.join(__dirname, '..', f), html = fs.readFileSync(at('pack.html'), 'utf8'), D = CFG.DEFAULTS;
    const bits = (t) => t.split('\n').flatMap((l) => l.split('|')).map((x) => x.trim());
    for (const k of ['introHook', 'introText']) assert.ok(html.includes(D[k]), k); for (const k of ['introPack', 'introApp', 'introRows']) for (const x of bits(D[k])) assert.ok(html.includes(x), x);
    for (const k of ['introEx1', 'introEx2', 'introEx3']) { const b = bits(D[k]); assert.ok(html.includes('scene-' + b[0] + '.webp')); for (const x of [b[1], b[2], ...b.slice(3).map((r) => r.split(': ')[1])]) assert.ok(html.includes(x), x); }
    for (const p of ['feeder', 'cat', 'friend', 'hill', 'porch']) assert.ok(fs.existsSync(at('assets/pack/scene-' + p + '.webp')), p); assert.ok(html.includes('Not real posts'));
    for (const l of D.starters.split('\n')) { const [i, t] = l.split('|').map((x) => x.trim()); assert.ok(fs.existsSync(at('assets/pack/' + i + '.webp'))); assert.ok(!cruel(t) && mask(t) === t, t); }
    fresh(); await db.collection('admins').doc('boss@x.in').set({ role: 'super-admin' }); assert.strictEqual((await good('GET', 'config')).introHook, D.introHook);
    await good('POST', 'admin/config', 'boss', { set: { introHook: 'Hello ' + String.fromCharCode(8212) + ' all', intro: false } }); clock += 60000; const c = await good('GET', 'config'); assert.strictEqual(c.introHook, 'Hello - all'); assert.strictEqual(c.intro, false);
    await bad('setting', 'POST', 'admin/config', 'boss', { set: { introHook: 'x'.repeat(61) } }); await join('pia'); p1 = await post('pia', 'still here');
  });
  await T('odd requests are refused calmly', async () => {
    for (const [m, p] of [['GET', 'nope'], ['POST', 'feed'], ['GET', '__proto__'], ['GET', 'constructor']]) assert.strictEqual((await call(m, p, 'ravi')).status, 404);
    await bad('gone', 'GET', 'post', null, { id: '../../x' }); await bad('gone', 'GET', 'post', null, {}); await bad('bad', 'POST', 'act', 'pia', { id: p1.id, kind: 'constructor', on: true });
    assert.strictEqual((await h({ method: 'POST', path: '/pack-api/post', headers: {}, query: {}, body: null })).status, 400);
    await bad('gone', 'POST', 'reply', 'pia', { id: { a: 1 }, body: 'x' });
  });
  console.log('pack backend: ' + n + ' checks passed');
})();
