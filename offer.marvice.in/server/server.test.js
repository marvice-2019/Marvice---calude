// End to end: the real server against a stand-in for Razorpay's order API.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'server.js');
const SECRET = 'test_key_secret', WH = 'test_webhook_secret';
const sign = (text, secret) => crypto.createHmac('sha256', secret).update(text).digest('hex');
const listen = srv => new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));

let gateway, phonepe, ppBase, app, base, dir, orders = [];
const pp = { orders: new Map(), signIns: 0 };       // the stand-in PhonePe: what we asked it to collect, and what it says happened
const PP_ENV = () => ({ PHONEPE_CLIENT_ID: 'pp_client', PHONEPE_CLIENT_SECRET: 'pp_secret', PHONEPE_API_BASE: ppBase, PHONEPE_WEBHOOK_USER: 'hookuser', PHONEPE_WEBHOOK_PASSWORD: 'hookpass', PUBLIC_URL: 'https://offer.test' });

async function start(extraEnv = {}) {
  const probe = http.createServer(), port = await listen(probe);          // ask the OS for a free port, then hand it over
  await new Promise(r => probe.close(r));
  const child = spawn(process.execPath, [SERVER], { env: { PATH: process.env.PATH, NODE_NO_WARNINGS: '1', PORT: String(port), DATA_DIR: dir, ...extraEnv }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { child.stdout.on('data', d => /offer site on/.test(d) && resolve()); child.on('exit', c => reject(new Error(`server exited ${c}`))); });
  return { child, base: `http://127.0.0.1:${port}` };
}
const call = async (method, url, body, headers = {}) => {
  const res = await fetch(base + url, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: typeof body === 'string' ? body : body !== undefined ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const person = n => ({ name: `Ravi Kumar${n ? ' ' + n : ''}`, business: `RK Traders ${n}`, phone: `98765${String(10000 + n)}`, email: `ravi${n}@example.com`, city: 'Chennai' });
async function book(n, extra = {}) {
  const created = await call('POST', '/api/bookings', { ...person(n), ...extra }, { 'X-Forwarded-For': `10.0.0.${n}` });   // each customer on their own connection
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.order.id, pay = `pay_${id}`;
  const verified = await call('POST', '/api/payments/verify', { razorpay_order_id: id, razorpay_payment_id: pay, razorpay_signature: sign(`${id}|${pay}`, SECRET) });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  return { order: created.body.order, ...verified.body };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offer-test-'));
  gateway = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
      const order = { id: `order_${orders.length + 1}`, ...JSON.parse(raw), auth: req.headers.authorization };
      orders.push(order);
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id: order.id, amount: order.amount, status: 'created' }));
    });
  });
  const gwPort = await listen(gateway);
  phonepe = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => {
      const reply = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.url === '/v1/oauth/token') { pp.signIns++; pp.form = raw; return reply(200, { access_token: 'tok', token_type: 'O-Bearer', expires_at: Math.floor(Date.now() / 1000) + 3600 }); }
      if (req.headers.authorization !== 'O-Bearer tok') return reply(401, {});
      if (req.url === '/checkout/v2/pay') { const o = JSON.parse(raw); pp.orders.set(o.merchantOrderId, { ...o, state: 'PENDING', paid: o.amount }); return reply(200, { orderId: 'OMO1', state: 'PENDING', redirectUrl: `https://phonepe.test/pay/${o.merchantOrderId}` }); }
      const o = pp.orders.get(/^\/checkout\/v2\/order\/([^/]+)\/status/.exec(req.url)?.[1]);
      return o ? reply(200, { orderId: 'OMO1', state: o.state, amount: o.paid, paymentDetails: [{ transactionId: 'T1', state: o.state }] }) : reply(404, {});
    });
  });
  ppBase = `http://127.0.0.1:${await listen(phonepe)}`;
  ({ child: app, base } = await start({ RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: WH, RAZORPAY_API_BASE: `http://127.0.0.1:${gwPort}`, ADMIN_PASSWORD: 'staffpw', OFFER_ENDS_AT: '2099-01-01T00:00:00Z', ...PP_ENV() }));
});
after(() => { app?.kill(); gateway?.close(); phonepe?.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a new offer shows batch 1 with 20 slots and nobody booked', async () => {
  const { status, body } = await call('GET', '/api/offer');
  assert.equal(status, 200);
  assert.equal(body.open, true); assert.equal(body.payments_on, true); assert.equal(body.booked, 0);
  assert.deepEqual(body.batch, { number: 1, size: 20, filled: 0, left: 20 });
  assert.deepEqual(body.price.booking, { base: 99900, gst: 17982, total: 117882 });
  assert.deepEqual(body.recent, []);
});

test('bad details are refused before any order is made', async () => {
  const before = orders.length, out = await call('POST', '/api/bookings', { name: 'R', phone: '12' });
  assert.equal(out.status, 422);
  assert.ok(out.body.errors.name && out.body.errors.phone && out.body.errors.business && out.body.errors.email);
  assert.equal(orders.length, before);
});

test('booking: the server sets the amount, and only a correctly signed payment books the slot', async () => {
  const created = await call('POST', '/api/bookings', { ...person(1), amount: 100 });
  assert.equal(created.status, 201);
  const sent = orders.at(-1);
  assert.equal(sent.amount, 117882); assert.equal(sent.currency, 'INR'); assert.equal(sent.notes.kind, 'booking');
  assert.equal(sent.auth, 'Basic ' + Buffer.from(`rzp_test_x:${SECRET}`).toString('base64'));
  assert.equal(created.body.order.amount, 117882); assert.equal(created.body.order.key_id, 'rzp_test_x');
  assert.equal(created.body.ref, undefined, 'no reference before payment');

  const id = created.body.order.id;
  const forged = await call('POST', '/api/payments/verify', { razorpay_order_id: id, razorpay_payment_id: 'pay_1', razorpay_signature: sign(`${id}|pay_1`, 'wrong') });
  assert.equal(forged.status, 400);
  assert.equal((await call('GET', '/api/offer')).body.booked, 0, 'a forged signature books nothing');

  const good = { razorpay_order_id: id, razorpay_payment_id: 'pay_1', razorpay_signature: sign(`${id}|pay_1`, SECRET) };
  const ok = await call('POST', '/api/payments/verify', good);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.slot_no, 1); assert.equal(ok.body.batch, 1); assert.equal(ok.body.first_name, 'Ravi'); assert.match(ok.body.ref, /^MV-/);

  // checkout confirms again, then Razorpay's webhook reports the same payment: still one booking
  assert.equal((await call('POST', '/api/payments/verify', good)).body.slot_no, 1);
  const evt = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: id, amount: 117882 } } } });
  assert.equal((await call('POST', '/api/razorpay/webhook', evt, { 'X-Razorpay-Signature': sign(evt, WH) })).status, 200);
  const offer = (await call('GET', '/api/offer')).body;
  assert.equal(offer.booked, 1);
  assert.deepEqual(offer.batch, { number: 1, size: 20, filled: 1, left: 19 });
  assert.equal(offer.recent.length, 1);
  assert.equal(offer.recent[0].name, 'Ravi 1.'); assert.equal(offer.recent[0].city, 'Chennai');
  assert.equal(JSON.stringify(offer).includes('98765'), false, 'no phone numbers in public data');
});

test('the same phone cannot book twice', async () => {
  const again = await call('POST', '/api/bookings', person(1));
  assert.equal(again.status, 409);
  assert.ok(again.body.errors.phone);
});

test('webhook alone books the slot when the visitor closes the page early, and rejects bad signatures and amounts', async () => {
  const created = await call('POST', '/api/bookings', { ...person(2), hide_name: true });
  const id = created.body.order.id;
  const evt = amount => JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: id, amount } } } });
  assert.equal((await call('POST', '/api/razorpay/webhook', evt(117882), { 'X-Razorpay-Signature': 'nope' })).status, 400);
  await call('POST', '/api/razorpay/webhook', evt(100), { 'X-Razorpay-Signature': sign(evt(100), WH) });
  assert.equal((await call('GET', '/api/offer')).body.booked, 1, 'a wrong amount books nothing');
  assert.equal((await call('POST', '/api/razorpay/webhook', evt(117882), { 'X-Razorpay-Signature': sign(evt(117882), WH) })).status, 200);
  const offer = (await call('GET', '/api/offer')).body;
  assert.equal(offer.booked, 2);
  assert.equal(offer.recent[0].name, '', 'a hidden name is never sent');
  assert.equal(offer.recent[0].city, '', 'nor is their city');
});

test('an abandoned attempt holds no slot and can be retried with the same phone', async () => {
  assert.equal((await call('POST', '/api/bookings', person(3))).status, 201);
  assert.equal((await call('GET', '/api/offer')).body.booked, 2);
  assert.equal((await book(3)).slot_no, 3);
});

test('balance: paid through the booking link, only once the slot is booked', async () => {
  const admin = { Authorization: 'Basic ' + Buffer.from('marvice:staffpw').toString('base64') };
  assert.equal((await call('GET', '/api/admin/bookings')).status, 401);
  const list = (await call('GET', '/api/admin/bookings', undefined, admin)).body;
  const mine = list.bookings.find(b => b.slot_no === 1);
  assert.equal(mine.payments.length, 1); assert.equal(mine.payments[0].amount_paise, 117882);

  assert.equal((await call('GET', '/api/bookings/MV-AAAAAAAA')).status, 404);
  const view = (await call('GET', `/api/bookings/${mine.ref}`)).body;
  assert.equal(view.due, true); assert.deepEqual(view.balance, { base: 300000, gst: 54000, total: 354000 });
  assert.equal(JSON.stringify(view).includes(mine.phone), false);

  assert.equal((await call('POST', `/api/admin/bookings/${mine.id}/status`, { status: 'delivered' }, admin)).status, 200);
  const created = await call('POST', `/api/bookings/${mine.ref}/balance`, {});
  assert.equal(created.status, 201); assert.equal(orders.at(-1).amount, 354000); assert.equal(orders.at(-1).notes.kind, 'balance');
  const id = created.body.order.id;
  const paid = await call('POST', '/api/payments/verify', { razorpay_order_id: id, razorpay_payment_id: 'pay_b', razorpay_signature: sign(`${id}|pay_b`, SECRET) });
  assert.equal(paid.body.kind, 'balance'); assert.equal(paid.body.status, 'completed');
  assert.equal((await call('POST', `/api/bookings/${mine.ref}/balance`, {})).status, 409, 'nothing more to pay');
  assert.equal((await call('GET', '/api/offer')).body.booked, 3, 'a completed booking still counts');
});

test('the 21st booking opens batch 2, and a refund frees the count', async () => {
  for (let n = 4; n <= 20; n++) await book(n);
  assert.deepEqual((await call('GET', '/api/offer')).body.batch, { number: 2, size: 20, filled: 0, left: 20 });
  const b21 = await book(21, { category: 'Clinic or health', has_domain: 'yes', link: 'rk.in', notes: 'Need booking form' });
  assert.equal(b21.slot_no, 21); assert.equal(b21.batch, 2);
  const offer = (await call('GET', '/api/offer')).body;
  assert.equal(offer.booked, 21); assert.deepEqual(offer.batch, { number: 2, size: 20, filled: 1, left: 19 });
  assert.equal(offer.recent.length, 12, 'the public list is capped');

  const admin = { Authorization: 'Basic ' + Buffer.from('marvice:staffpw').toString('base64') };
  const row = (await call('GET', '/api/admin/bookings', undefined, admin)).body.bookings.find(b => b.slot_no === 21);
  assert.deepEqual([row.category, row.has_domain, row.link, row.notes], ['Clinic or health', 'yes', 'rk.in', 'Need booking form'], 'the website details reach the staff page');
  await call('POST', `/api/admin/bookings/${row.id}/status`, { status: 'refunded' }, admin);
  assert.equal((await call('GET', '/api/offer')).body.booked, 20);
});

const ppOrder = redirect => redirect.split('/').pop();
const ppBook = n => call('POST', '/api/bookings', { ...person(n), gateway: 'phonepe' }, { 'X-Forwarded-For': `10.0.1.${n}` });

test('PhonePe: the server sets the amount, and only PhonePe saying COMPLETED for that amount books the slot, once', async () => {
  assert.deepEqual((await call('GET', '/api/offer')).body.gateways, ['razorpay', 'phonepe']);
  const before = (await call('GET', '/api/offer')).body.booked, rzp = orders.length;
  const created = await ppBook(101);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.order, undefined); assert.equal(orders.length, rzp, 'no Razorpay order is made');
  const id = ppOrder(created.body.redirect), sent = pp.orders.get(id);
  assert.match(id, /^MV-[A-Z0-9]{8}-B-[0-9a-f]{12}$/);
  assert.equal(sent.amount, 117882); assert.equal(sent.paymentFlow.type, 'PG_CHECKOUT');
  assert.equal(sent.paymentFlow.merchantUrls.redirectUrl, `https://offer.test/paid?o=${id}`);
  assert.match(pp.form, /client_id=pp_client&client_version=1&client_secret=pp_secret&grant_type=client_credentials/);

  const status = () => call('GET', `/api/payments/phonepe/${id}`);
  assert.equal((await status()).body.state, 'PENDING');
  sent.state = 'FAILED';
  const failed = (await status()).body; assert.equal(failed.state, 'FAILED'); assert.equal(failed.back, '/');
  sent.state = 'COMPLETED'; sent.paid = 100;                                   // PhonePe says paid, but for the wrong amount
  assert.equal((await status()).body.state, 'PENDING');
  assert.equal((await call('GET', '/api/offer')).body.booked, before);
  sent.paid = 117882;
  const done = (await status()).body;
  assert.equal(done.state, 'COMPLETED'); assert.equal(done.kind, 'booking'); assert.equal(done.first_name, 'Ravi'); assert.ok(done.slot_no > 0);
  assert.equal((await status()).body.slot_no, done.slot_no);
  assert.equal((await call('GET', '/api/offer')).body.booked, before + 1);
  assert.equal(pp.signIns, 1, 'the sign-in token is reused');
  assert.equal((await call('GET', '/api/payments/phonepe/MV-AAAAAAAA-B-000000000000')).status, 404);

  const bal = await call('POST', `/api/bookings/${done.ref}/balance`, { gateway: 'phonepe' });
  assert.equal(bal.status, 201); const bid = ppOrder(bal.body.redirect);
  assert.match(bid, /-F-/); assert.equal(pp.orders.get(bid).amount, 354000);
  assert.equal((await call('GET', `/api/payments/phonepe/${bid}`)).body.back, `/pay/${done.ref}`);
  pp.orders.get(bid).state = 'COMPLETED';
  const paid = (await call('GET', `/api/payments/phonepe/${bid}`)).body;
  assert.equal(paid.kind, 'balance'); assert.equal(paid.status, 'completed');
});

test('PhonePe webhook: needs the right credentials, and still checks with PhonePe before booking', async () => {
  const before = (await call('GET', '/api/offer')).body.booked;
  const id = ppOrder((await ppBook(102)).body.redirect);
  const evt = { event: 'checkout.order.completed', payload: { merchantOrderId: id, state: 'COMPLETED', amount: 117882 } };
  const good = crypto.createHash('sha256').update('hookuser:hookpass').digest('hex');
  assert.equal((await call('POST', '/api/phonepe/webhook', evt, { Authorization: 'nope' })).status, 401);
  assert.equal((await call('POST', '/api/phonepe/webhook', evt)).status, 401);
  assert.equal((await call('POST', '/api/phonepe/webhook', evt, { Authorization: good })).status, 200);
  assert.equal((await call('GET', '/api/offer')).body.booked, before, 'a message alone books nothing while PhonePe says pending');
  pp.orders.get(id).state = 'COMPLETED';
  assert.equal((await call('POST', '/api/phonepe/webhook', evt, { Authorization: `SHA256 ${good.toUpperCase()}` })).status, 200);
  assert.equal((await call('GET', '/api/offer')).body.booked, before + 1);
});

test('with only PhonePe keys, booking goes to PhonePe without being asked', async () => {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'offer-test-')), saved = { dir, base };
  try {
    dir = d2;
    const only = await start({ ...PP_ENV(), OFFER_ENDS_AT: '2099-01-01T00:00:00Z' });
    base = only.base;
    assert.deepEqual((await call('GET', '/api/offer')).body.gateways, ['phonepe']);
    const out = await call('POST', '/api/bookings', person(1));
    assert.equal(out.status, 201); assert.match(out.body.redirect, /^https:\/\/phonepe\.test\/pay\/MV-/);
    only.child.kill();
  } finally { ({ dir, base } = saved); fs.rmSync(d2, { recursive: true, force: true }); }
});

test('Meta Conversions API: one Purchase per paid booking, with the booking reference as its ID and hashed contact details', async () => {
  const sha = v => crypto.createHash('sha256').update(v).digest('hex'), got = [];
  const meta = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', () => { got.push({ url: req.url, body: JSON.parse(raw) }); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"events_received":1}'); });
  });
  const metaBase = `http://127.0.0.1:${await listen(meta)}`;
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'offer-test-')), saved = { dir, base };
  let child;
  try {
    dir = d2;
    ({ child, base } = await start({ ...PP_ENV(), OFFER_ENDS_AT: '2099-01-01T00:00:00Z', META_PIXEL_ID: '123456789', META_CAPI_TOKEN: 'tok_meta', META_API_BASE: metaBase, META_TEST_EVENT_CODE: 'TEST1' }));
    const created = await call('POST', '/api/bookings', person(1), { 'X-Forwarded-For': '203.0.113.7', 'User-Agent': 'TestBrowser/1', Cookie: '_ga=x; _fbp=fb.1.1700000000000.123; _fbc=fb.1.1700000000000.AbC-d_e' });
    const id = ppOrder(created.body.redirect);
    assert.equal(got.length, 0, 'nothing is sent before the money arrives');
    pp.orders.get(id).state = 'COMPLETED';
    const done = (await call('GET', `/api/payments/phonepe/${id}`)).body;
    await call('GET', `/api/payments/phonepe/${id}`);                          // asking again must not send a second event
    const bal = ppOrder((await call('POST', `/api/bookings/${done.ref}/balance`, { gateway: 'phonepe' })).body.redirect);
    pp.orders.get(bal).state = 'COMPLETED';
    assert.equal((await call('GET', `/api/payments/phonepe/${bal}`)).body.kind, 'balance');
    for (let i = 0; i < 40 && !got.length; i++) await new Promise(r => setTimeout(r, 50));
    await new Promise(r => setTimeout(r, 200));
    assert.equal(got.length, 1, 'the booking payment is the only Purchase');
    assert.equal(got[0].url, '/v26.0/123456789/events?access_token=tok_meta');
    assert.equal(got[0].body.test_event_code, 'TEST1');
    const [e] = got[0].body.data;
    assert.equal(e.event_name, 'Purchase'); assert.equal(e.event_id, done.ref); assert.equal(e.action_source, 'website');
    assert.equal(e.event_source_url, 'https://offer.test/');
    assert.ok(Math.abs(e.event_time - Date.now() / 1000) < 60);
    assert.deepEqual(e.custom_data, { currency: 'INR', value: 999, order_id: done.ref });
    assert.deepEqual(e.user_data, { em: [sha('ravi1@example.com')], ph: [sha('919876510001')], client_ip_address: '203.0.113.7', client_user_agent: 'TestBrowser/1',
      fbp: 'fb.1.1700000000000.123', fbc: 'fb.1.1700000000000.AbC-d_e' });
    assert.equal(JSON.stringify(got[0].body).includes('ravi1@example.com'), false, 'the email never leaves unhashed');
  } finally { child?.kill(); meta.close(); ({ dir, base } = saved); fs.rmSync(d2, { recursive: true, force: true }); }
});

test('one connection cannot flood the booking form', async () => {
  const from = { 'X-Forwarded-For': '10.9.9.9' }, codes = [];
  for (let i = 0; i < 22; i++) codes.push((await call('POST', '/api/bookings', { name: 'x' }, from)).status);
  assert.deepEqual([...new Set(codes.slice(0, 20))], [422]);
  assert.deepEqual(codes.slice(20), [429, 429]);
});

test('pages and files: public pages load, private paths do not', async () => {
  for (const p of ['/', '/terms', '/paid', '/pay/MV-ABCDEFGH', '/css/site.css', '/js/main.js', '/assets/mark.svg', '/healthz']) assert.equal((await fetch(base + p)).status, 200, p);
  for (const p of ['/server/server.js', '/package.json', '/assets/../../server/server.js', '/pay/nope', '/data/offer.db', '/css/..%2fadmin.html', '/css/..%2f..%2fpackage.json']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + '/admin')).status, 401);
  assert.equal((await fetch(base + '/')).headers.get('x-content-type-options'), 'nosniff');
});

test('without Razorpay keys the page still works and booking says so; after the deadline booking is closed', async () => {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'offer-test-'));
  const saved = { dir, base };
  try {
    dir = d2;
    const off = await start();
    base = off.base;
    assert.equal((await call('GET', '/api/offer')).body.payments_on, false);
    assert.equal((await call('POST', '/api/bookings', person(1))).status, 503);
    off.child.kill();

    const late = await start({ RAZORPAY_KEY_ID: 'k', RAZORPAY_KEY_SECRET: 's', OFFER_ENDS_AT: '2020-01-01T00:00:00Z' });
    base = late.base;
    assert.equal((await call('GET', '/api/offer')).body.open, false);
    assert.equal((await call('POST', '/api/bookings', person(1))).status, 410);
    late.child.kill();
  } finally { ({ dir, base } = saved); fs.rmSync(d2, { recursive: true, force: true }); }
});
