// offer.marvice.in: landing page, slot bookings, Razorpay payments, staff page. No dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { PRICE, gstOn, withGst, batchOf, publicName, validateBooking, paymentSignatureOk, webhookSignatureOk, newRef } from './offer.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const env = process.env;
const PORT = +(env.PORT || 80);
const DATA_DIR = env.DATA_DIR || path.join(ROOT, 'data');
const ADMIN_USER = env.ADMIN_USER || 'marvice';
const ADMIN_PASSWORD = env.ADMIN_PASSWORD || '';                    // staff page stays closed until this is set
const KEY_ID = env.RAZORPAY_KEY_ID || '', KEY_SECRET = env.RAZORPAY_KEY_SECRET || '';
const WEBHOOK_SECRET = env.RAZORPAY_WEBHOOK_SECRET || '';
const RZP_API = env.RAZORPAY_API_BASE || 'https://api.razorpay.com';
const NOTIFY_WEBHOOK_URL = env.NOTIFY_WEBHOOK_URL || '';            // optional: n8n alert on each paid booking
const ENDS_AT = new Date(env.OFFER_ENDS_AT || '2027-01-05T23:59:59+05:30');
const PP_ID = env.PHONEPE_CLIENT_ID || '', PP_SECRET = env.PHONEPE_CLIENT_SECRET || '', PP_VERSION = env.PHONEPE_CLIENT_VERSION || '1';
const PP_HOOK_USER = env.PHONEPE_WEBHOOK_USER || '', PP_HOOK_PASSWORD = env.PHONEPE_WEBHOOK_PASSWORD || '';
const PP_SANDBOX = 'https://api-preprod.phonepe.com/apis/pg-sandbox';
const PP = env.PHONEPE_API_BASE ? { auth: `${env.PHONEPE_API_BASE}/v1/oauth/token`, pg: env.PHONEPE_API_BASE }      // tests point this at a stand-in
  : env.PHONEPE_ENV === 'sandbox' ? { auth: `${PP_SANDBOX}/v1/oauth/token`, pg: PP_SANDBOX }
  : { auth: 'https://api.phonepe.com/apis/identity-manager/v1/oauth/token', pg: 'https://api.phonepe.com/apis/pg' };
const PUBLIC_URL = (env.PUBLIC_URL || 'https://offer.marvice.in').replace(/\/$/, '');
const META_PIXEL = /^\d{5,20}$/.test(env.META_PIXEL_ID || '') ? env.META_PIXEL_ID : '';
const META_TOKEN = env.META_CAPI_TOKEN || '';                       // optional: also report each paid booking to Meta from the server
const META_API = env.META_API_BASE || 'https://graph.facebook.com';
const GATEWAYS = [...(KEY_ID && KEY_SECRET ? ['razorpay'] : []), ...(PP_ID && PP_SECRET ? ['phonepe'] : [])];
const PAY_ON = GATEWAYS.length > 0;
if (Number.isNaN(ENDS_AT.getTime())) throw new Error('OFFER_ENDS_AT is not a valid date');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'offer.db'));
const NOW = "strftime('%Y-%m-%dT%H:%M:%SZ','now')";
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (${NOW}),
    name TEXT NOT NULL, business TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, email TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT '', gstin TEXT NOT NULL DEFAULT '', hide_name INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','booked','delivered','completed','refunded')),
    slot_no INTEGER UNIQUE, booked_at TEXT
  );
  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL REFERENCES bookings(id),
    kind TEXT NOT NULL CHECK (kind IN ('booking','balance')),
    order_id TEXT NOT NULL UNIQUE, payment_id TEXT, amount_paise INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid')),
    created_at TEXT NOT NULL DEFAULT (${NOW}), paid_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_pay_booking ON payments (booking_id);
  CREATE INDEX IF NOT EXISTS idx_book_status ON bookings (status, booked_at);
`);
for (const col of ['category', 'has_domain', 'link', 'notes', 'fbp', 'fbc', 'client_ip', 'client_ua'])               // added after launch: bring an older database up to date
  if (!db.prepare('PRAGMA table_info(bookings)').all().some(c => c.name === col)) db.exec(`ALTER TABLE bookings ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
const HELD = "('booked','delivered','completed')";                   // statuses that hold a slot
const q = {
  byPhone: db.prepare('SELECT * FROM bookings WHERE phone=?'),
  byRef: db.prepare('SELECT * FROM bookings WHERE ref=?'),
  byId: db.prepare('SELECT * FROM bookings WHERE id=?'),
  insert: db.prepare('INSERT INTO bookings (ref, name, business, phone, email, city, gstin, category, has_domain, link, notes, hide_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'),
  update: db.prepare('UPDATE bookings SET name=?, business=?, email=?, city=?, gstin=?, category=?, has_domain=?, link=?, notes=?, hide_name=MAX(hide_name, ?) WHERE id=?'),
  confirm: db.prepare(`UPDATE bookings SET status='booked', booked_at=${NOW}, slot_no=(SELECT COALESCE(MAX(slot_no),0)+1 FROM bookings) WHERE id=? AND status='pending'`),
  complete: db.prepare("UPDATE bookings SET status='completed' WHERE id=? AND status IN ('booked','delivered')"),
  setStatus: db.prepare("UPDATE bookings SET status=? WHERE id=? AND status<>'pending'"),
  seen: db.prepare('UPDATE bookings SET fbp=?, fbc=?, client_ip=?, client_ua=? WHERE id=?'),
  count: db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE status IN ${HELD}`),
  recent: db.prepare(`SELECT name, city, hide_name, booked_at FROM bookings WHERE status IN ${HELD} ORDER BY slot_no DESC LIMIT 12`),
  all: db.prepare('SELECT * FROM bookings ORDER BY id DESC LIMIT 2000'),
  payInsert: db.prepare('INSERT INTO payments (booking_id, kind, order_id, amount_paise) VALUES (?,?,?,?)'),
  payByOrder: db.prepare('SELECT * FROM payments WHERE order_id=?'),
  payPaid: db.prepare(`UPDATE payments SET status='paid', payment_id=?, paid_at=${NOW} WHERE id=? AND status='created'`),
  paysPaid: db.prepare("SELECT booking_id, kind, order_id, payment_id, amount_paise, paid_at FROM payments WHERE status='paid' ORDER BY id"),
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const PUBLIC = ['/css/', '/js/', '/assets/'];                         // only these folders are ever served
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN' };

const send = (res, code, body, headers = {}) => { res.writeHead(code, { ...HEADERS, ...headers }); res.end(body); };
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
const fail = (code, message) => Object.assign(new Error(message), { code });

function sendFile(req, res, file, cache) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache, 'Content-Length': st.size });
    req.method === 'HEAD' ? res.end() : fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

// Ad tracking is switched on by env, so no tag ships until the IDs are real.
function tracking() {
  const pixel = META_PIXEL, ga = /^G-[A-Z0-9]{4,16}$/.test(env.GA4_ID || '') ? env.GA4_ID : '';
  const gtm = /^GTM-[A-Z0-9]{4,12}$/.test(env.GTM_ID || '') ? env.GTM_ID : '';
  let out = '';
  if (gtm) out += `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtm}');</script>`;
  if (ga) out += `<script async src="https://www.googletagmanager.com/gtag/js?id=${ga}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${ga}');</script>`;
  if (pixel) out += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixel}');fbq('track','PageView');</script>`;
  return out;
}
const page = name => fs.readFileSync(path.join(PUB, name), 'utf8').replace('<!--tracking-->', tracking());
const PAGES = { '/': page('index.html'), '/terms': page('terms.html'), '/paid': page('paid.html'), pay: page('pay.html') };
const sendPage = (res, html) => send(res, 200, html, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' });

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) reject(fail(413, 'Too large')); else chunks.push(c); });   // keep draining so the 413 reaches the client
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req, limit = 4096) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw fail(415, 'JSON only');
  try { return JSON.parse(await readRaw(req, limit)); } catch (e) { throw e.code ? e : fail(400, 'Bad JSON'); }
}

// Per-visitor limits, one bucket per kind of request, over a 10 minute window.
const hits = new Map(), WINDOW = 10 * 60000;
const clientIp = req => (req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;   // the last entry is the one our own proxy wrote
function limited(req, bucket, max) {
  const key = `${bucket}:${clientIp(req)}`, now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < WINDOW);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.every(t => now - t >= WINDOW)) hits.delete(k); }, WINDOW).unref();
const BUSY = { ok: false, errors: { form: 'Too many attempts. Please try again in a few minutes.' } };

const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());
function staff(req, res) {
  if (!ADMIN_PASSWORD) { send(res, 503, 'Staff page is not configured. Set ADMIN_PASSWORD.', { 'Content-Type': 'text/plain' }); return false; }
  const [, b64 = ''] = /^Basic (.+)$/.exec(req.headers.authorization || '') || [];
  const [u = '', ...p] = Buffer.from(b64, 'base64').toString('utf8').split(':');
  if (same(u, ADMIN_USER) & same(p.join(':'), ADMIN_PASSWORD)) return true;
  send(res, 401, 'Sign in required', { 'WWW-Authenticate': 'Basic realm="Marvice offer staff", charset="UTF-8"', 'Content-Type': 'text/plain' });
  return false;
}

function notify(row) {
  if (!NOTIFY_WEBHOOK_URL) return;
  fetch(NOTIFY_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row), signal: AbortSignal.timeout(8000) })
    .then(r => { if (!r.ok) console.error(`notify webhook answered ${r.status} for ${row.ref}`); })
    .catch(e => console.error(`notify webhook failed for ${row.ref}: ${e.message}`));
}

// Meta Conversions API: the same Purchase the browser reports, sent from here so ad blockers and closed tabs do not lose it.
// The booking reference is the event ID on both sides, which is how Meta counts the pair as one sale.
const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');
const fbCookie = (req, name) => /^fb\.[\w.-]{1,300}$/.exec(new RegExp(`(?:^|; )${name}=([^;]*)`).exec(req.headers.cookie || '')?.[1] || '')?.[0] || '';
function reportPurchase(booking) {
  if (!META_PIXEL || !META_TOKEN) return;
  const user = { em: [sha256(booking.email.trim().toLowerCase())], ph: [sha256(`91${booking.phone}`)], client_ip_address: booking.client_ip,
    client_user_agent: booking.client_ua, fbp: booking.fbp, fbc: booking.fbc };
  for (const k of Object.keys(user)) if (!user[k]) delete user[k];
  const event = { event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000), event_id: booking.ref, action_source: 'website', event_source_url: `${PUBLIC_URL}/`,
    user_data: user, custom_data: { currency: 'INR', value: PRICE.booking / 100, order_id: booking.ref } };
  fetch(`${META_API}/v26.0/${META_PIXEL}/events?access_token=${encodeURIComponent(META_TOKEN)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ data: [event], ...(env.META_TEST_EVENT_CODE ? { test_event_code: env.META_TEST_EVENT_CODE } : {}) }) })
    .then(async r => { if (!r.ok) console.error(`meta purchase event refused for ${booking.ref}: ${r.status} ${(await r.text()).slice(0, 300)}`); else console.log(JSON.stringify({ event: 'meta_purchase_sent', ref: booking.ref })); })
    .catch(e => console.error(`meta purchase event failed for ${booking.ref}: ${e.name}`));      // never the message: it can carry the request address, which holds the token
}

const amounts = kind => ({ base: PRICE[kind], gst: gstOn(PRICE[kind]), total: withGst(PRICE[kind]) });

function offerState() {
  const booked = q.count.get().n;
  return {
    open: Date.now() < ENDS_AT.getTime(), ends_at: ENDS_AT.toISOString(), payments_on: PAY_ON, gateways: GATEWAYS,
    price: { booking: amounts('booking'), balance: amounts('balance') },
    booked, batch: batchOf(booked),
    recent: q.recent.all().map(r => ({ name: publicName(r.name, r.hide_name), city: r.hide_name ? '' : r.city, at: r.booked_at })),
  };
}

// The amount is fixed here, on the server. The browser never sends a price.
async function createOrder(booking, kind, gateway) {
  if (gateway === 'phonepe' ? GATEWAYS.includes('phonepe') : !GATEWAYS.includes('razorpay')) return phonepeOrder(booking, kind);
  const amount = withGst(PRICE[kind]);
  const r = await fetch(`${RZP_API}/v1/orders`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64') },
    body: JSON.stringify({ amount, currency: 'INR', receipt: `${booking.ref}-${kind}`, notes: { ref: booking.ref, kind, business: booking.business } }),
  }).catch(e => { console.error(`razorpay order request failed for ${booking.ref}: ${e.message}`); throw fail(502, 'We could not reach the payment gateway. Please try again.'); });
  if (!r.ok) { console.error(`razorpay order refused for ${booking.ref}: ${r.status} ${(await r.text()).slice(0, 300)}`); throw fail(502, 'The payment gateway did not accept the request. Please try again.'); }
  const order = await r.json();
  q.payInsert.run(booking.id, kind, order.id, amount);
  return {
    order: { id: order.id, amount, currency: 'INR', key_id: KEY_ID },
    prefill: { name: booking.name, email: booking.email, contact: `+91${booking.phone}` },
  };
}

// Marks an order paid. Safe to call twice: checkout and the webhook both report the same payment.
function settle(orderId, paymentId, paidPaise) {
  const pay = q.payByOrder.get(orderId);
  if (!pay) return null;
  if (paidPaise !== undefined && paidPaise !== pay.amount_paise) { console.error(`amount mismatch on ${orderId}: got ${paidPaise}, expected ${pay.amount_paise}`); return null; }
  let fresh = false;
  db.exec('BEGIN IMMEDIATE');
  try {
    fresh = q.payPaid.run(paymentId, pay.id).changes === 1;
    if (fresh) (pay.kind === 'booking' ? q.confirm : q.complete).run(pay.booking_id);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  const booking = q.byId.get(pay.booking_id);
  if (fresh) {
    console.log(JSON.stringify({ event: `${pay.kind}_paid`, ref: booking.ref, slot_no: booking.slot_no, order_id: orderId, payment_id: paymentId, amount_paise: pay.amount_paise }));
    notify({ event: `${pay.kind}_paid`, ref: booking.ref, slot_no: booking.slot_no, name: booking.name, business: booking.business, phone: booking.phone,
      email: booking.email, city: booking.city, gstin: booking.gstin, category: booking.category, has_domain: booking.has_domain, link: booking.link, notes: booking.notes, amount_paise: pay.amount_paise, payment_id: paymentId });
    if (pay.kind === 'booking') reportPurchase(booking);
  }
  return { booking, kind: pay.kind };
}

const str = v => (typeof v === 'string' ? v.slice(0, 200) : '');

// What the customer is shown once a payment is confirmed, whichever gateway took it.
const receipt = ({ booking, kind }) => ({ ok: true, kind, ref: booking.ref, status: booking.status, slot_no: booking.slot_no,
  batch: batchOf(booking.slot_no - 1).number, first_name: booking.name.split(' ')[0] });

// PhonePe: a short-lived token, an order that sends the customer to PhonePe's page, and a status check that is the only thing we trust.
let ppToken = { value: '', until: 0 };
async function phonepe(pathname, init = {}) {
  if (Date.now() > ppToken.until) {
    const r = await fetch(PP.auth, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: PP_ID, client_version: PP_VERSION, client_secret: PP_SECRET, grant_type: 'client_credentials' }) });
    if (!r.ok) throw new Error(`phonepe sign-in refused: ${r.status} ${(await r.text()).slice(0, 200)}`);
    const t = await r.json();
    ppToken = { value: t.access_token, until: Math.min((t.expires_at || 0) * 1000, Date.now() + 3600000) - 60000 };
  }
  const r = await fetch(PP.pg + pathname, { ...init, signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json', Authorization: `O-Bearer ${ppToken.value}` } });
  if (r.status === 401) ppToken.until = 0;                                     // sign in afresh next time
  if (!r.ok) throw new Error(`phonepe ${pathname} answered ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
async function phonepeOrder(booking, kind) {
  const amount = withGst(PRICE[kind]), id = `${booking.ref}-${kind === 'booking' ? 'B' : 'F'}-${crypto.randomBytes(6).toString('hex')}`;
  const made = await phonepe('/checkout/v2/pay', { method: 'POST', body: JSON.stringify({ merchantOrderId: id, amount, expireAfter: 1800, metaInfo: { udf1: booking.ref, udf2: kind },
    paymentFlow: { type: 'PG_CHECKOUT', message: kind === 'booking' ? 'Marvice website offer: slot booking' : 'Marvice website offer: balance', merchantUrls: { redirectUrl: `${PUBLIC_URL}/paid?o=${id}` } } }) })
    .catch(e => { console.error(`phonepe order failed for ${booking.ref}: ${e.message}`); throw fail(502, 'PhonePe did not accept the request. Please try again, or choose the other payment option.'); });
  if (!made.redirectUrl) { console.error(`phonepe gave no payment page for ${booking.ref}`); throw fail(502, 'PhonePe did not accept the request. Please try again.'); }
  q.payInsert.run(booking.id, kind, id, amount);
  return { redirect: made.redirectUrl };
}
// Asks PhonePe what happened to one of our orders and books it if the money arrived.
async function phonepeCheck(pay) {
  const st = await phonepe(`/checkout/v2/order/${pay.order_id}/status?details=false`);
  if (st.state !== 'COMPLETED') return { state: st.state === 'FAILED' ? 'FAILED' : 'PENDING' };
  const out = settle(pay.order_id, str(st.paymentDetails?.at(-1)?.transactionId) || str(st.orderId) || 'phonepe', Number(st.amount));
  return out ? { state: 'COMPLETED', out } : { state: 'PENDING' };
}
const sameOrigin = req => !req.headers.origin || new URL(req.headers.origin).host === req.headers.host;

async function route(req, res) {
  const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);

  if (p === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });
  if (p === '/api/offer' && req.method === 'GET') return json(res, 200, offerState());

  if (p === '/api/bookings' && req.method === 'POST') {
    if (Date.now() >= ENDS_AT.getTime()) return json(res, 410, { ok: false, errors: { form: 'This offer has closed.' } });
    if (!PAY_ON) return json(res, 503, { ok: false, errors: { form: 'Online payment is not switched on yet. Please book on WhatsApp.' } });
    if (limited(req, 'book', 20)) return json(res, 429, BUSY);
    const input = await readJson(req), v = validateBooking(input);
    if (v.bot) return json(res, 200, { ok: true });                             // tell bots nothing
    if (!v.ok) return json(res, 422, { ok: false, errors: v.errors });
    const b = v.value, existing = q.byPhone.get(b.phone);
    if (existing && existing.status !== 'pending')
      return json(res, 409, { ok: false, errors: { phone: 'This number already has a booking. Message us on WhatsApp if you need help.' } });
    if (existing) q.update.run(b.name, b.business, b.email, b.city, b.gstin, b.category, b.has_domain, b.link, b.notes, b.hide_name, existing.id);
    else q.insert.run(newRef(), b.name, b.business, b.phone, b.email, b.city, b.gstin, b.category, b.has_domain, b.link, b.notes, b.hide_name);
    const booking = q.byPhone.get(b.phone);
    if (META_TOKEN) q.seen.run(fbCookie(req, '_fbp'), fbCookie(req, '_fbc'), clientIp(req) || '', str(req.headers['user-agent']), booking.id);   // what Meta matches the sale to an ad click with
    return json(res, 201, { ok: true, ...(await createOrder(booking, 'booking', input.gateway)) });
  }

  if (p === '/api/payments/verify' && req.method === 'POST') {
    if (limited(req, 'verify', 30)) return json(res, 429, BUSY);
    const body = await readJson(req), orderId = str(body.razorpay_order_id), paymentId = str(body.razorpay_payment_id);
    if (!paymentSignatureOk(orderId, paymentId, str(body.razorpay_signature), KEY_SECRET))
      return json(res, 400, { ok: false, errors: { form: 'We could not confirm this payment. If money left your account, message us on WhatsApp.' } });
    const out = settle(orderId, paymentId);
    if (!out) return json(res, 404, { ok: false, errors: { form: 'We could not find this order.' } });
    return json(res, 200, receipt(out));
  }

  // The page PhonePe sends the customer back to asks here whether the payment went through.
  const pm = /^\/api\/payments\/phonepe\/(MV-[A-Za-z0-9-]{12,60})$/.exec(p);
  if (pm && req.method === 'GET') {
    if (limited(req, 'ppstatus', 60)) return json(res, 429, BUSY);
    const pay = q.payByOrder.get(pm[1]);
    if (!pay) return json(res, 404, { ok: false, errors: { form: 'We could not find this payment.' } });
    const booking = q.byId.get(pay.booking_id), back = pay.kind === 'balance' ? `/pay/${booking.ref}` : '/';
    if (pay.status === 'paid') return json(res, 200, { state: 'COMPLETED', ...receipt({ booking, kind: pay.kind }) });
    const got = await phonepeCheck(pay).catch(e => { console.error(`phonepe status failed for ${pay.order_id}: ${e.message}`); return { state: 'PENDING' }; });
    return json(res, 200, got.out ? { state: 'COMPLETED', ...receipt(got.out) } : { ok: true, state: got.state, kind: pay.kind, back });
  }

  if (p === '/api/phonepe/webhook' && req.method === 'POST') {
    if (!PP_HOOK_USER || !PP_HOOK_PASSWORD) return json(res, 503, { ok: false });
    const want = crypto.createHash('sha256').update(`${PP_HOOK_USER}:${PP_HOOK_PASSWORD}`).digest('hex');
    if (!same(str(req.headers.authorization).replace(/^SHA256\s+/i, '').toLowerCase(), want)) return json(res, 401, { ok: false });
    let evt; try { evt = JSON.parse(await readRaw(req, 256 * 1024)); } catch { return json(res, 400, { ok: false }); }
    const pay = evt?.event === 'checkout.order.completed' ? q.payByOrder.get(str(evt?.payload?.merchantOrderId)) : null;
    if (pay && pay.status !== 'paid') await phonepeCheck(pay).catch(e => console.error(`phonepe webhook check failed for ${pay.order_id}: ${e.message}`));   // the message is a hint; PhonePe's own status is the proof
    return json(res, 200, { ok: true });
  }

  if (p === '/api/razorpay/webhook' && req.method === 'POST') {
    if (!WEBHOOK_SECRET) { console.error('razorpay webhook refused: RAZORPAY_WEBHOOK_SECRET is not set'); return json(res, 503, { ok: false }); }
    const raw = await readRaw(req, 256 * 1024), sig = str(req.headers['x-razorpay-signature']);
    if (!webhookSignatureOk(raw, sig, WEBHOOK_SECRET)) {      // name the cause, never the secret: a mismatch means Razorpay's webhook secret differs from RAZORPAY_WEBHOOK_SECRET
      console.error(`razorpay webhook refused: ${sig ? 'signature does not match RAZORPAY_WEBHOOK_SECRET' : 'no X-Razorpay-Signature header'} (event id ${str(req.headers['x-razorpay-event-id']) || 'none'})`);
      return json(res, 400, { ok: false });
    }
    let evt; try { evt = JSON.parse(raw); } catch { return json(res, 400, { ok: false }); }
    const pay = evt?.payload?.payment?.entity;
    if ((evt.event === 'payment.captured' || evt.event === 'order.paid') && pay?.order_id && pay?.id) settle(str(pay.order_id), str(pay.id), pay.amount);
    return json(res, 200, { ok: true });
  }

  // Balance payment, reached from the link the team sends once the site is live.
  const bm = /^\/api\/bookings\/(MV-[A-Z2-9]{8})(\/balance)?$/.exec(p);
  if (bm) {
    if (limited(req, 'ref', 40)) return json(res, 429, BUSY);
    const booking = q.byRef.get(bm[1]);
    if (!booking || booking.status === 'pending') return json(res, 404, { ok: false, errors: { form: 'We could not find this booking.' } });
    const due = booking.status === 'booked' || booking.status === 'delivered';
    if (!bm[2] && req.method === 'GET')
      return json(res, 200, { ok: true, ref: booking.ref, first_name: booking.name.split(' ')[0], business: booking.business, status: booking.status,
        slot_no: booking.slot_no, due, payments_on: PAY_ON, gateways: GATEWAYS, balance: amounts('balance') });
    if (bm[2] && req.method === 'POST') {
      if (!sameOrigin(req)) return json(res, 403, { ok: false });
      if (!PAY_ON) return json(res, 503, { ok: false, errors: { form: 'Online payment is not switched on yet. Please message us on WhatsApp.' } });
      if (!due) return json(res, 409, { ok: false, errors: { form: booking.status === 'completed' ? 'This booking is already paid in full.' : 'There is nothing to pay on this booking.' } });
      return json(res, 201, { ok: true, ...(await createOrder(booking, 'balance', (await readJson(req)).gateway)) });
    }
    return json(res, 405, { ok: false });
  }

  if (p === '/admin' || p.startsWith('/api/admin/')) {
    if (!staff(req, res)) return;
    if (p === '/admin') return sendFile(req, res, path.join(PUB, 'admin.html'), 'no-store');
    if (p === '/api/admin/bookings' && req.method === 'GET') {
      const paid = Object.groupBy(q.paysPaid.all(), x => x.booking_id);
      return json(res, 200, { offer: offerState(), bookings: q.all.all().map(b => ({ ...b, payments: paid[b.id] || [] })) });
    }
    const m = /^\/api\/admin\/bookings\/(\d+)\/status$/.exec(p);
    if (m && req.method === 'POST') {
      if (!sameOrigin(req)) return json(res, 403, { ok: false });                // block cross-site form posts
      const { status } = await readJson(req, 256);
      if (!['booked', 'delivered', 'completed', 'refunded'].includes(status)) return json(res, 422, { ok: false });
      return json(res, q.setStatus.run(status, +m[1]).changes ? 200 : 404, { ok: true });
    }
    return json(res, 404, { ok: false });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain' });
  if (PAGES[p]) return sendPage(res, PAGES[p]);
  if (/^\/pay\/MV-[A-Z2-9]{8}$/.test(p)) return sendPage(res, PAGES.pay);
  const clean = path.posix.normalize(p);                                       // folders are checked after ".." is resolved
  if (!clean.includes('\\') && PUBLIC.some(dir => clean.startsWith(dir))) {
    const file = path.join(PUB, clean);
    if (file.startsWith(PUB + path.sep)) return sendFile(req, res, file, p.startsWith('/assets/') ? 'public, max-age=2592000' : 'no-cache');
  }
  send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
}

http.createServer((req, res) => {
  route(req, res).catch(e => {
    const ours = Number.isInteger(e.code) && e.code >= 400 && e.code < 600;       // only errors made by fail() carry a message for the visitor
    if (!ours || e.code >= 500) console.error(e);
    if (!res.headersSent) json(res, ours ? e.code : 500, { ok: false, errors: { form: ours ? e.message : 'Something went wrong. Please try again.' } });
  });
}).listen(PORT, () => console.log(`offer site on :${PORT}, data in ${DATA_DIR}, payments ${PAY_ON ? GATEWAYS.join(' + ') : 'OFF (no gateway keys)'}, razorpay webhook ${WEBHOOK_SECRET ? 'ON' : 'OFF'}, phonepe webhook ${PP_HOOK_USER && PP_HOOK_PASSWORD ? 'ON' : 'OFF'}, staff page ${ADMIN_PASSWORD ? 'enabled' : 'DISABLED (no ADMIN_PASSWORD)'}, offer ends ${ENDS_AT.toISOString()}`));
