# offer.marvice.in

Landing page for the Website Development + SEO Christmas and New Year offer (Rs 3,999 + GST). Customers pay Rs 999 + GST online to book a slot and Rs 3,000 + GST after their site is live. Plain HTML/CSS/JS served by a dependency-free Node 22 server with SQLite in `DATA_DIR` and Razorpay Standard Checkout, with PhonePe Standard Checkout as an optional second gateway.

Run locally: `PORT=4175 ADMIN_PASSWORD=dev npm start`, then open http://localhost:4175. Tests: `npm test` (the end-to-end test uses a stand-in for Razorpay, so it needs no keys).

## Pages

- `/` the offer. `/terms` offer terms and refunds. `/pay/<ref>` balance payment for one booking. `/admin` staff page (user `marvice`).
- Slots are sold in batches of 20. When a batch fills, the next opens, and the page always shows the real count.

## Environment

| Variable | Needed | What it does |
|---|---|---|
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | for payments | Razorpay API keys. Without them the page works and the buttons open WhatsApp instead. |
| `RAZORPAY_WEBHOOK_SECRET` | strongly advised | Secret of the Razorpay webhook pointing at `https://offer.marvice.in/api/razorpay/webhook` (events `payment.captured`, `order.paid`). Books the slot even if the customer closes the page after paying. |
| `PHONEPE_CLIENT_ID`, `PHONEPE_CLIENT_SECRET`, `PHONEPE_CLIENT_VERSION` | for PhonePe | From PhonePe Business > Developer Settings > API Keys (version defaults to `1`). With both gateways set, the customer chooses; with one, that one is used. Set `PHONEPE_ENV=sandbox` only for test keys. |
| `PHONEPE_WEBHOOK_USER`, `PHONEPE_WEBHOOK_PASSWORD` | strongly advised | The username and password you type into the PhonePe webhook pointing at `https://offer.marvice.in/api/phonepe/webhook` (event `checkout.order.completed`). Books the slot even if the customer never returns to the site. |
| `PUBLIC_URL` | no | Default `https://offer.marvice.in`. Where PhonePe sends the customer back (`/paid`). |
| `ADMIN_PASSWORD` | yes | Opens `/admin`. `ADMIN_USER` defaults to `marvice`. |
| `DATA_DIR` | yes in Docker | Where `offer.db` lives. `/data` in Docker: mount a persistent volume there. |
| `OFFER_ENDS_AT` | no | Default `2027-01-05T23:59:59+05:30`. Bookings close after this; balance payments still work. |
| `NOTIFY_WEBHOOK_URL` | no | Each paid booking and balance is POSTed here as JSON (for an n8n flow to WhatsApp, email or a sheet). |
| `META_PIXEL_ID`, `GA4_ID`, `GTM_ID` | no | Switch on the Meta Pixel, GA4 and a Google Tag Manager container (`GTM-XXXXXXX`). Do not add the Meta Pixel inside GTM as well, or events count twice. Events: `InitiateCheckout`/`begin_checkout`, `Purchase`/`purchase`. |
| `META_CAPI_TOKEN` | no | Secret. A Conversions API access token for the pixel (Events Manager → Settings → Conversions API → Generate access token). With it and `META_PIXEL_ID` set, each paid booking is also reported to Meta from the server as a `Purchase` (₹999, event ID = booking reference, email and phone hashed). The browser sends the same event ID, so Meta counts one sale. Balance payments are not reported. |
| `META_TEST_EVENT_CODE` | no | Only while testing: the code from Events Manager → Test events, so server events show there. Remove it afterwards, or real sales are treated as tests. |

In the Razorpay dashboard keep payment capture on Automatic.

## Day to day

Open `/admin` to see every booking and what was paid. When a site is delivered press "Mark site delivered", then "WhatsApp the link" to send the customer their balance page. "Ask for Google review" opens a ready WhatsApp message with the review link for the Chennai listing. Refunds are sent from the Razorpay or PhonePe dashboard, then marked here with "Mark refunded".

Back up `offer.db` from the volume. It holds customer names, phones and emails.
