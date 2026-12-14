// Shared by the offer page and the balance page: Razorpay checkout, payment confirmation, small helpers.
export const WHATSAPP = '918056291930';
export const wa = text => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
export const inr = paise => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

export async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return res.json();
}

let sdk;
export const loadCheckout = () => (sdk ||= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = 'https://checkout.razorpay.com/v1/checkout.js';
  s.onload = resolve;
  s.onerror = () => { sdk = null; reject(new Error('checkout did not load')); };
  document.head.append(s);
}));

// Money has moved by the time this runs, so try a few times before giving up. The server also hears from Razorpay directly.
async function confirmPayment(response) {
  for (let i = 0; i < 4; i++) {
    try { return await post('/api/payments/verify', response); } catch { /* network blip, try again */ }
    await new Promise(r => setTimeout(r, 1500 * (i + 1)));
  }
  return { ok: false };
}

// Opens Razorpay for an order made by our server. Resolves { paid: false } if the visitor closes it.
export async function checkout({ order, prefill }, description) {
  await loadCheckout();
  return new Promise(resolve => {
    new window.Razorpay({
      key: order.key_id, order_id: order.id, amount: order.amount, currency: order.currency,
      name: 'Marvice', description, image: `${location.origin}/assets/mark.svg`, prefill, theme: { color: '#8f1d1d' },
      handler: async response => resolve({ paid: true, ...(await confirmPayment(response)) }),
      modal: { ondismiss: () => resolve({ paid: false }) },
    }).open();
  });
}

// Shows the gateway choice only when there is one to make, and names the gateways honestly in the page copy.
const NAMES = { razorpay: 'Razorpay', phonepe: 'PhonePe' };
export function showGateways(gateways = []) {
  document.querySelectorAll('[data-gateways]').forEach(f => f.hidden = gateways.length < 2);
  if (gateways.length) document.querySelectorAll('[data-gateway-names]').forEach(e => e.textContent = gateways.map(g => NAMES[g]).join(' or '));
}
export const chosenGateway = () => document.querySelector('[data-gateways]:not([hidden]) input:checked')?.value;

export const UNCONFIRMED = 'Your payment went through, but this page could not confirm it. Your slot is safe. Please message us on WhatsApp with your phone number and we will confirm it.';
