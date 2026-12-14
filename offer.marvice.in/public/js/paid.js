// Where PhonePe sends the customer back. Asks our server what happened to the payment and shows the result.
import { wa } from './pay.js';

const $ = id => document.getElementById(id);
const order = new URLSearchParams(location.search).get('o') || '';
const ref = order.split('-').slice(0, 2).join('-');
$('help').href = wa(`Hi Marvice, I need help with my payment. My booking reference is ${ref}.`);
const say = (title, intro) => { $('title').textContent = title; $('intro').textContent = intro; };

function paid(p) {
  const booking = p.kind === 'booking';
  $('hostLine').hidden = !booking;                         // a balance payer already has a live site
  say(booking ? 'Your slot is booked.' : 'Paid in full. Thank you.', '');
  $('doneLine').textContent = booking ? `Thank you, ${p.first_name}.` : `Thank you, ${p.first_name}. Your website is yours.`;
  $('doneDetail').textContent = booking
    ? `You hold slot ${p.slot_no}, in batch ${p.batch}. Send us your logo, photos and text on WhatsApp and the 24 hours begin.`
    : 'Your website and all its logins are yours. We will send the handover details on WhatsApp.';
  $('doneRef').textContent = p.ref;
  $('doneWa').href = wa(booking ? `Hi Marvice, I have booked a slot in the Website + SEO offer. My booking reference is ${p.ref}. Here is my content:` : `Hi Marvice, I have paid my balance. My booking reference is ${p.ref}.`);
  $('doneWa').textContent = booking ? 'Send your content on WhatsApp' : 'Message us on WhatsApp';
  $('done').hidden = false; $('done').focus();
  if (booking && !sessionStorage.getItem(order)) {         // count the sale once, even if the page is reloaded
    sessionStorage.setItem(order, '1');
    window.fbq?.('track', 'Purchase', { value: 999, currency: 'INR' }, { eventID: p.ref });   // same ID as the server's report, so Meta counts one sale
    window.gtag?.('event', 'purchase', { value: 999, currency: 'INR', transaction_id: p.ref });
  }
}

async function check() {
  let back = '/';
  for (let i = 0; i < 10; i++) {                           // PhonePe can take a little while to settle a UPI payment
    try {
      const res = await fetch(`/api/payments/phonepe/${encodeURIComponent(order)}`, { cache: 'no-store' }), p = await res.json();
      if (res.status === 404) return say('We could not find this payment.', 'If money left your account, message us on WhatsApp and we will sort it out.');
      if (p.state === 'COMPLETED') return paid(p);
      back = p.back || back;
      if (p.state === 'FAILED') { $('back').href = back; $('again').hidden = false; return say('Payment was not completed.', 'Nothing was charged for this attempt. Your details are saved, so you can try again.'); }
    } catch { /* network blip: ask again */ }
    await new Promise(r => setTimeout(r, 3000));
  }
  $('back').href = back; $('back').textContent = 'Back to the offer'; $('again').hidden = false;
  say('We are still waiting for PhonePe.', 'If money left your account, your payment is safe and we will confirm it on WhatsApp as soon as PhonePe tells us. You do not need to pay again.');
}

check();
