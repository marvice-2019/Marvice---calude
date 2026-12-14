import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PRICE, gstOn, withGst, batchOf, publicName, normalizePhone, validateBooking, paymentSignatureOk, webhookSignatureOk, newRef } from './offer.js';

test('prices: 999 + 3000 = 3999, GST 18% shown separately', () => {
  assert.equal(PRICE.booking + PRICE.balance, 399900);
  assert.equal(gstOn(PRICE.booking), 17982);
  assert.equal(withGst(PRICE.booking), 117882);     // Rs 1,178.82
  assert.equal(withGst(PRICE.balance), 354000);     // Rs 3,540.00
  assert.equal(withGst(PRICE.booking) + withGst(PRICE.balance), 471882);
});

test('batches of 20: a full batch opens the next, never "sold out"', () => {
  assert.deepEqual(batchOf(0), { number: 1, size: 20, filled: 0, left: 20 });
  assert.deepEqual(batchOf(4), { number: 1, size: 20, filled: 4, left: 16 });
  assert.deepEqual(batchOf(19), { number: 1, size: 20, filled: 19, left: 1 });
  assert.deepEqual(batchOf(20), { number: 2, size: 20, filled: 0, left: 20 });
  assert.deepEqual(batchOf(127), { number: 7, size: 20, filled: 7, left: 13 });
});

test('public name is first name and last initial only', () => {
  assert.equal(publicName('ravi kumar'), 'Ravi K.');
  assert.equal(publicName('  PRIYA   devi  nair '), 'Priya N.');
  assert.equal(publicName('Arun'), 'Arun');
  assert.equal(publicName('Ravi Kumar', 1), '');
});

test('phone accepts Indian mobiles in common formats', () => {
  for (const p of ['9876543210', '+91 98765 43210', '09876543210', '91-9876543210']) assert.equal(normalizePhone(p), '9876543210');
  for (const p of ['12345', '1234567890', '98765432101', '', null]) assert.equal(normalizePhone(p), null);
});

test('booking form: good input passes, bad input names each field', () => {
  const good = validateBooking({ name: ' Ravi Kumar ', business: 'RK Traders', phone: '+91 98765 43210', email: 'Ravi@Example.com', city: 'Chennai', gstin: '33abcde1234f1z5', hide_name: true });
  assert.deepEqual(good, { ok: true, value: { name: 'Ravi Kumar', business: 'RK Traders', phone: '9876543210', email: 'ravi@example.com', city: 'Chennai', gstin: '33ABCDE1234F1Z5', category: '', has_domain: '', link: '', notes: '', hide_name: 1 } });

  const bad = validateBooking({ name: 'R', business: '', phone: '123', email: 'nope', gstin: 'XYZ' });
  assert.equal(bad.ok, false);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['business', 'email', 'gstin', 'name', 'phone']);

  assert.equal(validateBooking({ name: 'Ravi', business: 'RK', phone: '9876543210', email: 'a@b.co' }).value.hide_name, 0);
  assert.equal(validateBooking({ website: 'http://spam' }).bot, true);
  assert.equal(validateBooking(null).ok, false);
  const more = validateBooking({ name: 'Ravi', business: 'RK', phone: '9876543210', email: 'a@b.co', category: 'Restaurant or food', has_domain: 'no', link: ' instagram.com/rk ', notes: 'Menu\n and  map' }).value;
  assert.deepEqual([more.category, more.has_domain, more.link, more.notes], ['Restaurant or food', 'no', 'instagram.com/rk', 'Menu and map']);
  const odd = validateBooking({ name: 'Ravi', business: 'RK', phone: '9876543210', email: 'a@b.co', category: '<script>', has_domain: 'maybe', notes: 'x'.repeat(900) }).value;
  assert.deepEqual([odd.category, odd.has_domain, odd.link, odd.notes.length], ['', '', '', 500]);
});

test('payment signature: only the right secret, order and payment pass', () => {
  const sig = crypto.createHmac('sha256', 'secret').update('order_1|pay_1').digest('hex');
  assert.equal(paymentSignatureOk('order_1', 'pay_1', sig, 'secret'), true);
  assert.equal(paymentSignatureOk('order_2', 'pay_1', sig, 'secret'), false);
  assert.equal(paymentSignatureOk('order_1', 'pay_1', sig, 'other'), false);
  assert.equal(paymentSignatureOk('order_1', 'pay_1', '', 'secret'), false);
  assert.equal(paymentSignatureOk('order_1', 'pay_1', sig, ''), false);
});

test('webhook signature is over the raw body', () => {
  const body = '{"event":"payment.captured"}', sig = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
  assert.equal(webhookSignatureOk(body, sig, 'whsec'), true);
  assert.equal(webhookSignatureOk(body + ' ', sig, 'whsec'), false);
  assert.equal(webhookSignatureOk(body, sig, ''), false);
});

test('refs are unguessable and well formed', () => {
  const a = newRef(), b = newRef();
  assert.match(a, /^MV-[A-HJ-NP-Z2-9]{8}$/);
  assert.notEqual(a, b);
});
