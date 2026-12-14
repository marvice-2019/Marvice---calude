// Balance page: shows what is due on one booking and takes the payment.
import { wa, inr, post, checkout, showGateways, chosenGateway, UNCONFIRMED } from './pay.js';

const $ = id => document.getElementById(id);
const ref = location.pathname.split('/').pop();
$('help').href = wa(`Hi Marvice, I need help with my balance payment. My booking reference is ${ref}.`);

const paidView = () => { $('due').hidden = true; $('done').hidden = false; $('intro').textContent = ''; $('done').focus(); };

async function load() {
  let b;
  try { b = await (await fetch(`/api/bookings/${ref}`, { cache: 'no-store' })).json(); } catch { b = { ok: false, errors: { form: 'We could not reach the server. Check your connection and reload.' } }; }
  if (!b.ok) return void ($('intro').textContent = b.errors?.form || 'We could not find this booking.');
  $('title').textContent = b.status === 'booked' ? `${b.first_name}, your balance payment` : `${b.first_name}, your website is live.`;
  if (b.status === 'completed') return paidView();
  if (!b.due) return void ($('intro').textContent = 'There is nothing to pay on this booking.');
  $('intro').textContent = `Booking ${b.ref} for ${b.business}. This is the second and final payment.`;
  $('base').textContent = inr(b.balance.base); $('gst').textContent = inr(b.balance.gst); $('total').textContent = inr(b.balance.total);
  $('go').textContent = `Pay ${inr(b.balance.total)} securely`;
  showGateways(b.gateways);
  $('due').hidden = false;
}

$('go').addEventListener('click', async () => {
  const go = $('go'), label = go.textContent, msg = $('msg'); let leaving = false;
  go.disabled = true; go.textContent = 'Opening secure payment…'; msg.textContent = '';
  try {
    const out = await post(`/api/bookings/${ref}/balance`, { gateway: chosenGateway() });
    if (!out.ok) return void (msg.textContent = out.errors?.form || 'Something went wrong. Please try again.');
    if (out.redirect) { leaving = true; go.textContent = 'Taking you to PhonePe…'; return void (location.href = out.redirect); }
    const paid = await checkout(out, 'Website + SEO offer: balance payment');
    if (!paid.paid) return void (msg.textContent = 'Payment was not completed. You can try again.');
    if (!paid.ok) return void (msg.textContent = paid.errors?.form || UNCONFIRMED);
    paidView();
  } catch { msg.textContent = 'We could not reach the server. Check your connection and try again.'; }
  finally { if (!leaving) { go.disabled = false; go.textContent = label; } }
});

load();
