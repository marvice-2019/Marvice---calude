// Offer page: live slot count and bookings list, countdown, booking form and payment.
import { wa, post, checkout, loadCheckout, showGateways, UNCONFIRMED } from './pay.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sheet = $('#book'), form = $('#bookForm'), done = $('#bookDone'), msg = $('#bookMsg'), go = $('#bookGo');
const steps = $$('[data-step]', form);
let offer = null;

function step(n, focus = true) {
  steps.forEach(s => s.hidden = +s.dataset.step !== n);
  $('#stepNo').textContent = `Step ${n} of 2`; $('#stepName').textContent = n === 1 ? 'Your details' : 'Your website';
  $('#stepBar').style.width = n === 1 ? '50%' : '100%';
  sheet.scrollTop = 0;
  if (focus) $('input:not([tabindex="-1"]), select', steps[n - 1])?.focus();
}

// The server checks everything again. This only saves a round trip before the second step.
function firstStepErrors() {
  const v = n => form.elements[n].value.trim(), e = {};
  if (v('name').length < 2) e.name = 'Please enter your name.';
  if (!/^[6-9]\d{9}$/.test(v('phone').replace(/[\s\-().]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, ''))) e.phone = 'Enter a 10-digit Indian mobile number.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email'))) e.email = 'Enter a valid email address.';
  if (v('business').length < 2) e.business = 'Please enter your business name.';
  return e;
}
function next() {
  const e = firstStepErrors();
  showErrors(e);
  if (Object.keys(e).length) return void $('.is-bad input', form)?.focus();
  step(2);
}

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
  const early = booked < 5;                             // a tiny count reads as "nobody wants this", so lead with open slots until there is a real number worth showing
  $$('[data-booked]').forEach(e => e.textContent = early ? batch.left : booked);
  $('#wall-h').textContent = early ? `slots open in Batch ${batch.number}` : 'businesses have booked so far';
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
$('#bookNext').addEventListener('click', next);
$('#bookBack').addEventListener('click', () => step(1));
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });   // tap outside the sheet

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (!steps[0].hidden) return next();                  // Enter on the first step moves on, it does not pay
  const body = Object.fromEntries(new FormData(form)); body.hide_name = form.elements.hide_name.checked;
  const label = go.textContent; let leaving = false;
  if (form.elements.gateway.closest('fieldset').hidden) delete body.gateway;   // no choice was offered: the server picks
  go.disabled = true; go.textContent = 'Opening secure payment…'; showErrors();
  try {
    const out = await post('/api/bookings', body);
    if (!out.ok) {
      const errs = out.errors || { form: 'Something went wrong. Please try again.' };
      if (['name', 'phone', 'email', 'business'].some(k => errs[k])) step(1, false);
      showErrors(errs); $('.is-bad input', form)?.focus(); return;
    }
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
    window.fbq?.('track', 'Purchase', { value: 999, currency: 'INR' }, { eventID: paid.ref });   // same ID as the server's report, so Meta counts one sale
    window.gtag?.('event', 'purchase', { value: 999, currency: 'INR', transaction_id: paid.ref });
    refresh();
  } catch { showErrors({ form: 'We could not reach the server. Check your connection and try again.' }); if (!sheet.open) sheet.showModal(); }
  finally { if (!leaving) { go.disabled = false; go.textContent = label; } }
});

// The phone tab bar lights up the tab for the part of the page in view.
const tabOf = [['.hero, .wall, .why, .steps, .get', 'main'], ['.work, .reviews, .trust', 'work'], ['.faq, .last', 'faq']];
const io = new IntersectionObserver(entries => {
  const en = entries.find(e => e.isIntersecting); if (!en) return;
  const tab = tabOf.find(([sel]) => en.target.matches(sel))[1];
  $$('#tabs [data-tab]').forEach(a => a.classList.toggle('is-on', a.dataset.tab === tab));
}, { rootMargin: '-45% 0px -45% 0px' });
$$(tabOf.map(t => t[0]).join(', ')).forEach(el => io.observe(el));

refresh();
setInterval(tick, 1000);
setInterval(refresh, 30000);
