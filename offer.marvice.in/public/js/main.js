// Offer page: live slot count and bookings list, countdown, booking form and payment.
import { wa, post, checkout, loadCheckout, showGateways, UNCONFIRMED } from './pay.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sheet = $('#book'), form = $('#bookForm'), done = $('#bookDone'), msg = $('#bookMsg'), go = $('#bookGo');
let offer = null;

const track = (fb, ga, data = {}) => { window.fbq?.('track', fb, data); window.gtag?.('event', ga, data); };

function ago(iso) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} hr ago`;
  const days = Math.round(mins / 1440);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

function render() {
  const { batch, booked, recent } = offer;
  showGateways(offer.gateways);
  $$('[data-booked]').forEach(e => e.textContent = booked);
  $$('[data-batch-no]').forEach(e => e.textContent = batch.number);
  $$('[data-batch-left]').forEach(e => e.textContent = batch.left);
  $$('[data-meter]').forEach(m => {
    m.replaceChildren(...Array.from({ length: batch.size }, (_, i) => Object.assign(document.createElement('i'), { className: i < batch.filled ? 'on' : '' })));
    m.setAttribute('aria-label', `${batch.filled} of ${batch.size} slots booked in batch ${batch.number}`);
  });
  if (!offer.open) $$('[data-book]').forEach(b => { b.disabled = true; b.textContent = 'Offer closed'; });
  $('#wallEmpty').hidden = recent.length > 0;
  const key = JSON.stringify(recent), wall = $('#wall');
  if (wall.dataset.key === key) return $$('time', wall).forEach(t => t.textContent = ago(t.dateTime));   // nobody new: only the ages move
  wall.dataset.key = key;
  wall.replaceChildren(...recent.map(r => {
    const li = document.createElement('li'), who = r.name || 'A business owner';
    const av = Object.assign(document.createElement('span'), { className: 'av', textContent: r.name ? r.name[0] : '★' });
    const text = document.createElement('p');
    text.append(Object.assign(document.createElement('b'), { textContent: who }));
    if (r.city) text.append(document.createElement('br'), Object.assign(document.createElement('span'), { textContent: r.city }));
    li.append(av, text, Object.assign(document.createElement('time'), { dateTime: r.at, textContent: ago(r.at) }));
    return li;
  }));
}

function tick() {
  if (!offer) return;
  const left = new Date(offer.ends_at).getTime() - Date.now();
  let text = 'Offer closed';
  if (left > 0) {
    const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60, s = Math.floor(left / 1000) % 60, p = n => String(n).padStart(2, '0');
    text = d > 0 ? `${d}d ${p(h)}h ${p(m)}m ${p(s)}s` : `${p(h)}h ${p(m)}m ${p(s)}s`;
  } else if (offer.open) { offer.open = false; render(); }
  $$('[data-countdown]').forEach(e => e.textContent = text);
}

async function refresh() {
  try { offer = await (await fetch('/api/offer', { cache: 'no-store' })).json(); render(); tick(); } catch { /* keep what is on screen */ }
}

function showErrors(errors = {}) {
  $$('[data-err]', form).forEach(e => { const t = errors[e.dataset.err] || ''; e.textContent = t; e.closest('.field').classList.toggle('is-bad', !!t); });
  msg.textContent = errors.form || (Object.keys(errors).length ? 'Please check the highlighted details.' : '');
}

function openSheet() {
  if (offer && !offer.open) return;
  if (offer && !offer.payments_on) return void window.open(wa('Hi Marvice, I want to book a slot in the ₹3,999 Website + SEO offer.'), '_blank', 'noopener');
  sheet.showModal();
  if (offer?.gateways?.includes('razorpay')) loadCheckout().catch(() => {});                       // warm it up while the form is being filled
  track('InitiateCheckout', 'begin_checkout', { value: 999, currency: 'INR' });
}

$$('[data-book]').forEach(b => b.addEventListener('click', openSheet));
$('[data-close]').addEventListener('click', () => sheet.close());
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });   // tap outside the sheet

form.addEventListener('submit', async e => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(form)); body.hide_name = form.elements.hide_name.checked;
  const label = go.textContent; let leaving = false;
  if (form.elements.gateway.closest('fieldset').hidden) delete body.gateway;   // no choice was offered: the server picks
  go.disabled = true; go.textContent = 'Opening secure payment…'; showErrors();
  try {
    const out = await post('/api/bookings', body);
    if (!out.ok) { showErrors(out.errors || { form: 'Something went wrong. Please try again.' }); $('.is-bad input', form)?.focus(); return; }
    if (out.redirect) { leaving = true; go.textContent = 'Taking you to PhonePe…'; return void (location.href = out.redirect); }
    if (!out.order) return;                              // nothing to pay
    sheet.close();                                       // Razorpay draws its own window; a modal sheet would sit on top of it
    const paid = await checkout(out, 'Website + SEO offer: slot booking');
    sheet.showModal();
    if (!paid.paid) return showErrors({ form: 'Payment was not completed. Your details are saved, so you can try again.' });
    if (!paid.ok) return showErrors({ form: paid.errors?.form || UNCONFIRMED });
    $('#doneLine').textContent = `Thank you, ${paid.first_name}. Your slot is booked.`;
    $('#doneDetail').textContent = `You hold slot ${paid.slot_no}, in batch ${paid.batch}. Send us your logo, photos and text on WhatsApp and the 24 hours begin.`;
    $('#doneRef').textContent = paid.ref;
    $('#doneWa').href = wa(`Hi Marvice, I have booked a slot in the Website + SEO offer. My booking reference is ${paid.ref}. Here is my content:`);
    form.hidden = true; done.hidden = false; done.focus();
    track('Purchase', 'purchase', { value: 999, currency: 'INR', transaction_id: paid.ref });
    refresh();
  } catch { showErrors({ form: 'We could not reach the server. Check your connection and try again.' }); if (!sheet.open) sheet.showModal(); }
  finally { if (!leaving) { go.disabled = false; go.textContent = label; } }
});

// The phone booking bar appears once the hero button has scrolled away, and hides again at the last call.
const dock = $('#dock'), seen = new Set();
const io = new IntersectionObserver(entries => {
  for (const en of entries) en.isIntersecting ? seen.add(en.target) : seen.delete(en.target);
  dock.classList.toggle('is-on', seen.size === 0);
});
$$('.hero__cta, .ticket, .last, .foot').forEach(el => io.observe(el));

refresh();
setInterval(tick, 1000);
setInterval(refresh, 30000);
