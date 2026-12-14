// Offer rules shared by the server and its tests: prices, batches, form checks, Razorpay signatures.
import crypto from 'node:crypto';

export const GST_RATE = 0.18;
export const PRICE = { booking: 99900, balance: 300000 };   // paise, before GST
export const BATCH_SIZE = 20;

export const gstOn = paise => Math.round(paise * GST_RATE);
export const withGst = paise => paise + gstOn(paise);

// Slots are sold in batches of 20. A full batch opens the next one, so the count shown is always the real one.
export function batchOf(booked) {
  const filled = booked % BATCH_SIZE;
  return { number: Math.floor(booked / BATCH_SIZE) + 1, size: BATCH_SIZE, filled, left: BATCH_SIZE - filled };
}

// "ravi kumar" -> "Ravi K." for the public bookings list. Never the full name.
export function publicName(name, hide) {
  if (hide) return '';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  return parts.length > 1 ? `${cap(parts[0])} ${parts.at(-1).charAt(0).toUpperCase()}.` : cap(parts[0]);
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function normalizePhone(raw) {
  const d = String(raw ?? '').replace(/[\s\-().]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export const CATEGORIES = ['Shop or retail', 'Restaurant or food', 'Clinic or health', 'Salon or beauty', 'Professional services', 'Education or coaching', 'Real estate or construction', 'Manufacturing or trading', 'Something else'];

export function validateBooking(input) {
  const errors = {}, b = input && typeof input === 'object' ? input : {};
  if (clean(b.website, 200)) return { ok: false, bot: true, errors: { form: 'Rejected.' } };   // honeypot

  const name = clean(b.name, 80);
  if (name.length < 2) errors.name = 'Please enter your name.';

  const business = clean(b.business, 100);
  if (business.length < 2) errors.business = 'Please enter your business name.';

  const phone = normalizePhone(b.phone);
  if (!phone) errors.phone = 'Enter a 10-digit Indian mobile number.';

  const email = clean(b.email, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Enter a valid email address.';

  const city = clean(b.city, 60);

  const gstin = clean(b.gstin, 15).toUpperCase();
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin)) errors.gstin = 'That GSTIN does not look right. Leave it blank if unsure.';

  // Details that help us start the website sooner. All optional: a missing one never blocks a booking.
  const category = CATEGORIES.includes(b.category) ? b.category : '';
  const has_domain = ['yes', 'no', 'unsure'].includes(b.has_domain) ? b.has_domain : '';
  const link = clean(b.link, 200), notes = clean(b.notes, 500);

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, business, phone, email, city, gstin, category, has_domain, link, notes, hide_name: b.hide_name === true ? 1 : 0 } };
}

const hmac = (text, secret) => crypto.createHmac('sha256', secret).update(text).digest('hex');
const sameHex = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Checkout hands back a signature of "order_id|payment_id" made with the API key secret.
export const paymentSignatureOk = (orderId, paymentId, signature, secret) =>
  !!secret && !!orderId && !!paymentId && sameHex(hmac(`${orderId}|${paymentId}`, secret), signature);

// Webhooks sign the raw request body with the webhook secret.
export const webhookSignatureOk = (rawBody, signature, secret) => !!secret && sameHex(hmac(rawBody, secret), signature);

export const newRef = () => 'MV-' + Array.from(crypto.randomBytes(8), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
