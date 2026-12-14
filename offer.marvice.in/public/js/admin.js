// Staff page: every booking, what has been paid, and the next step for each.
import { inr } from './pay.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const when = iso => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
let data = { bookings: [], offer: null };

const paidTotal = b => b.payments.reduce((sum, p) => sum + p.amount_paise, 0);
const payLink = b => `${location.origin}/pay/${b.ref}`;
const REVIEW_LINK = 'https://search.google.com/local/writereview?placeid=ChIJIfiRY61nUjoRjVnMMNe802A';   // Chennai Google listing
const reviewMsg = b => `Hi ${b.name.split(' ')[0]}, hope the new website is working well for ${b.business}. Could you spare one minute to leave us a short Google review about it? Even one line on how it turned out and how fast we delivered helps a lot: ${REVIEW_LINK} Thank you! Team Marvice`;
const balanceMsg = b => `Hi ${b.name.split(' ')[0]}, your website is live. You can pay the balance of ₹3,000 + GST here: ${payLink(b)}`;

async function setStatus(b, status, ask) {
  if (!confirm(ask)) return;
  const res = await fetch(`/api/admin/bookings/${b.id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
  $('note').textContent = res.ok ? '' : 'That change did not save. Reload and try again.';
  load();
}

function actions(b) {
  const box = el('div', { className: 'acts' });
  const btn = (text, fn) => box.append(el('button', { type: 'button', textContent: text, onclick: fn }));
  if (b.status === 'booked') btn('Mark site delivered', () => setStatus(b, 'delivered', `Mark ${b.business} as delivered?`));
  if (b.status === 'booked' || b.status === 'delivered') {
    btn('Copy balance link', async e => { await navigator.clipboard.writeText(payLink(b)); e.target.textContent = 'Copied'; });
    box.append(el('a', { href: `https://wa.me/91${b.phone}?text=${encodeURIComponent(balanceMsg(b))}`, target: '_blank', rel: 'noopener', textContent: 'WhatsApp the link' }));
    btn('Balance paid offline', () => setStatus(b, 'completed', `Mark ${b.business} as paid in full? Use this only for money received outside this page.`));
  }
  if (b.status === 'delivered' || b.status === 'completed')        // only once they have a live site to review
    box.append(el('a', { href: `https://wa.me/91${b.phone}?text=${encodeURIComponent(reviewMsg(b))}`, target: '_blank', rel: 'noopener', textContent: 'Ask for Google review' }));
  if (b.status !== 'pending' && b.status !== 'refunded') btn('Mark refunded', () => setStatus(b, 'refunded', `Mark ${b.business} as refunded? This frees the slot count. Send the refund itself from the Razorpay or PhonePe dashboard.`));
  return box;
}

function render() {
  const all = data.bookings, held = all.filter(b => ['booked', 'delivered', 'completed'].includes(b.status));
  const list = $('showPending').checked ? all : all.filter(b => b.status !== 'pending');
  $('sBooked').textContent = data.offer.booked;
  $('sBatch').textContent = `${data.offer.batch.number} (${data.offer.batch.filled}/${data.offer.batch.size})`;
  $('sIn').textContent = inr(all.reduce((sum, b) => sum + paidTotal(b), 0));
  $('sDue').textContent = inr(held.filter(b => b.status !== 'completed').length * data.offer.price.balance.total);
  $('rows').replaceChildren(...list.map(b => el('tr', {},
    el('td', {}, el('b', { textContent: b.slot_no ?? '' }), el('div', { className: 'muted', textContent: b.ref })),
    el('td', { textContent: when(b.booked_at || b.created_at) }),
    el('td', {}, el('b', { textContent: b.business }), el('div', { textContent: b.name }), el('div', { className: 'muted', textContent: [b.city, b.category, b.has_domain && `domain: ${b.has_domain}`, b.hide_name ? 'name hidden' : ''].filter(Boolean).join(' · ') }),
      el('div', { className: 'muted', textContent: [b.link, b.notes].filter(Boolean).join(' · ') })),
    el('td', {}, el('a', { href: `https://wa.me/91${b.phone}`, target: '_blank', rel: 'noopener', textContent: b.phone }), el('div', { className: 'muted', textContent: b.email })),
    el('td', { textContent: b.gstin }),
    el('td', {}, el('span', { className: `pill ${b.status}`, textContent: b.status })),
    el('td', {}, ...b.payments.map(p => el('div', { textContent: `${p.kind}: ${inr(p.amount_paise)}`, title: `${p.payment_id} · ${when(p.paid_at)}` }))),
    el('td', {}, actions(b)),
  )));
}

async function load() {
  const res = await fetch('/api/admin/bookings', { cache: 'no-store' });
  if (!res.ok) return void ($('note').textContent = 'Could not load bookings. Reload the page.');
  data = await res.json(); render();
}

$('showPending').addEventListener('change', render);
$('csv').addEventListener('click', () => {
  const cols = ['slot_no', 'ref', 'status', 'booked_at', 'name', 'business', 'phone', 'email', 'city', 'gstin', 'category', 'has_domain', 'link', 'notes'];
  const cell = v => `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;   // quote, and stop spreadsheet formulas
  const lines = [[...cols, 'paid_incl_gst', 'payment_ids'].join(','), ...data.bookings.filter(b => b.status !== 'pending')
    .map(b => [...cols.map(c => cell(b[c])), cell(paidTotal(b) / 100), cell(b.payments.map(p => p.payment_id).join(' '))].join(','))];
  const a = el('a', { href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })), download: 'marvice-offer-bookings.csv' });
  a.click(); URL.revokeObjectURL(a.href);
});

load();
