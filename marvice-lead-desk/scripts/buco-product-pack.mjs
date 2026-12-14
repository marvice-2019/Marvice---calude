// Builds the full BuCo. product pack PDF from the local app: website, online ordering, table QR ordering, outlet dashboard.
// Usage: node scripts/buco-product-pack.mjs      (run the app locally first, and scripts/buco-walkthrough-pack.mjs for the table screens)
// It places one demo order in the LOCAL database to photograph the payment and tracking screens. Nothing is sent anywhere.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = "http://127.0.0.1:3000";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "buco-walkthrough-pack");
mkdirSync(OUT, { recursive: true });
for (const needed of ["02-diner-menu.png", "03-diner-item.png", "05-diner-confirmation.png", "09-desktop-both-sides.png"]) {
  if (!existsSync(path.join(OUT, needed))) throw new Error(`Missing ${needed}: run scripts/buco-walkthrough-pack.mjs first.`);
}
const file = (name) => path.join(OUT, name);

const browser = await chromium.launch();
const phone = await (await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 })).newPage();
const desk = await (await browser.newContext({ viewport: { width: 1366, height: 960 }, deviceScaleFactor: 2 })).newPage();

/* Website and online ordering, on a phone */
await phone.goto(`${BASE}/demo/buco`);
await phone.waitForTimeout(2500);
await phone.screenshot({ path: file("20-site-home.png") });

await phone.goto(`${BASE}/demo/buco/order?table=7`);
await phone.getByRole("button", { name: "Add buco. Brekkie Bun" }).click();
await phone.getByRole("button", { name: "Add Toastu" }).click();
await phone.getByRole("heading", { name: "Breakfast" }).scrollIntoViewIfNeeded();
await phone.evaluate(() => document.getElementById("Breakfast").scrollIntoView());
await phone.waitForTimeout(600);
await phone.screenshot({ path: file("21-order-menu.png") });
await phone.getByLabel("Name for the order").fill("Sample guest");
await phone.evaluate(() => document.getElementById("checkout").scrollIntoView());
await phone.waitForTimeout(300);
await phone.screenshot({ path: file("22-order-checkout.png") });
await phone.getByRole("button", { name: /Place demo order/ }).click();
await phone.getByRole("button", { name: "Simulate a successful payment" }).waitFor();
await phone.screenshot({ path: file("23-order-payment.png") });
await phone.getByRole("button", { name: "Simulate a successful payment" }).click();
await phone.getByRole("heading", { name: "Thanks, Sample guest." }).waitFor();
await phone.screenshot({ path: file("24-order-tracking.png") });

/* Outlet dashboard, on a desktop */
await desk.goto(`${BASE}/demo/buco/manage?tab=orders`);
if ((await desk.getByText("Sample", { exact: true }).count()) < 6) {
  await desk.getByRole("button", { name: "Add 12 sample orders" }).click();
  await desk.waitForURL(/ok=/);
}
await desk.goto(`${BASE}/demo/buco/manage?tab=orders`);
await desk.screenshot({ path: file("25-dashboard-orders.png") });
await desk.goto(`${BASE}/demo/buco/manage?tab=menu`);
await desk.screenshot({ path: file("26-dashboard-menu.png") });
// Read from the live site so the printed codes point at the real address, not at this machine.
await desk.goto("https://buco.marvice.tech/demo/buco/manage?tab=qr");
await desk.screenshot({ path: file("27-dashboard-qr.png") });

/* The pack */
const img = (name) => pathToFileURL(file(name)).href;
const font = (pkg, name) => pathToFileURL(path.join(ROOT, "node_modules", "@fontsource-variable", pkg, "files", name)).href;
const PAGES = 9;
let n = 0;
const page = (tag, title, body, note, cls = "") =>
  `<section class="${cls}">${tag ? `<p class="tag">${tag}</p>` : ""}${title ? `<h2>${title}</h2>` : ""}${body}<footer><span>${note}</span><span>${++n} / ${PAGES}</span></footer></section>`;
const list = (title, points) => `<div class="card"><h3>${title}</h3><ul>${points.map((p) => `<li>${p}</li>`).join("")}</ul></div>`;
const shot = (name, title, text) => `<div><b>${title}</b><p>${text}</p><img src="${img(name)}"></div>`;

const { GROUPS } = await import(pathToFileURL(path.join(ROOT, "src/lib/pick-list.ts")).href);
const picks = GROUPS.map((g) => `<div class="picks"><h3>${g.title}</h3><p class="soft small">${g.note}</p><ul>${g.modules.map((m) => `<li><i></i><span><b>${m.name}</b> ${m.what}</span></li>`).join("")}</ul></div>`).join("");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Fraunces; src: url("${font("fraunces", "fraunces-latin-opsz-normal.woff2")}"); font-weight: 100 900; }
@font-face { font-family: Hanken; src: url("${font("hanken-grotesk", "hanken-grotesk-latin-wght-normal.woff2")}"); font-weight: 100 900; }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Hanken, sans-serif; color: #2b1a12; font-size: 11pt; line-height: 1.5; }
section { width: 210mm; height: 297mm; padding: 18mm 17mm 14mm; background: #f7f1e4; page-break-after: always; display: flex; flex-direction: column; }
h1, h2, h3, .shots b { font-family: Fraunces, serif; font-weight: 560; letter-spacing: -0.02em; line-height: 1.05; }
h1 { font-size: 52pt; letter-spacing: -0.035em; } h2 { font-size: 27pt; margin-bottom: 5mm; } h3 { font-size: 13pt; margin-bottom: 2mm; }
.tag { font-size: 8pt; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: #6a5548; margin-bottom: 1mm; }
.pill { display: inline-block; border: 1px solid rgba(43,26,18,.3); border-radius: 99px; padding: 2mm 4mm; }
.soft { color: #6a5548; } .lede { font-size: 12.5pt; color: #6a5548; max-width: 150mm; margin-bottom: 6mm; }
footer { margin-top: auto; padding-top: 4mm; border-top: 1px solid rgba(43,26,18,.25); display: flex; justify-content: space-between; gap: 8mm; font-size: 8pt; color: #6a5548; }
.cover { justify-content: center; } .cover .lede { font-size: 15pt; margin-top: 8mm; max-width: 140mm; }
.cover dl { margin-top: 16mm; display: grid; grid-template-columns: 34mm 1fr; row-gap: 2mm; font-size: 10.5pt; } .cover dt { color: #6a5548; }
.shots { display: grid; gap: 6mm; align-items: start; } .shots.c4 { grid-template-columns: repeat(4, 1fr); } .shots.c3 { grid-template-columns: repeat(3, 1fr); padding: 0 8mm; }
.shots img, img.wide { width: 100%; display: block; border-radius: 3mm; border: 1px solid rgba(43,26,18,.16); box-shadow: 0 6mm 10mm -8mm rgba(43,26,18,.6); }
.shots b { display: block; font-size: 12.5pt; margin-bottom: 1mm; } .shots p { font-size: 9pt; color: #6a5548; margin-bottom: 3mm; min-height: 19mm; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; } .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; } .grid4 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 5mm; }
.card { background: #fffbf2; border: 1px solid rgba(43,26,18,.16); border-radius: 3mm; padding: 5mm; } .card li { list-style: none; padding: 1.6mm 0; border-top: 1px solid rgba(43,26,18,.14); font-size: 10pt; }
.rule { border-top: 1px solid rgba(43,26,18,.2); padding-top: 3mm; }
.chips { display: flex; flex-wrap: wrap; gap: 2mm; margin-top: 2mm; } .chips span { border: 1px dashed rgba(43,26,18,.35); border-radius: 99px; padding: 1.2mm 3.5mm; font-size: 9.5pt; color: #6a5548; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; } th, td { text-align: left; vertical-align: top; padding: 2.4mm 3mm 2.4mm 0; border-top: 1px solid rgba(43,26,18,.16); } th { font-size: 8pt; letter-spacing: .12em; text-transform: uppercase; color: #6a5548; border-top: 0; } td:first-child { font-weight: 600; width: 40mm; }
.mt { margin-top: 7mm; }
.picks { margin-bottom: 4mm; } .picks h3 { margin-bottom: 0; } .small { font-size: 8.5pt; } .picks ul { margin-top: 1.5mm; columns: 2; column-gap: 7mm; } .picks li { list-style: none; display: flex; gap: 2.5mm; font-size: 8.8pt; line-height: 1.35; padding: 1.2mm 0; break-inside: avoid; } .picks li b { display: block; font-size: 9.5pt; } .picks i { flex: none; width: 3.6mm; height: 3.6mm; border: 1px solid #2b1a12; border-radius: 0.8mm; margin-top: 0.6mm; }
</style></head><body>
${page("", "", `
  <p class="tag"><span class="pill">Product pack · Concept demo · Sample data only</span></p>
  <h1 style="margin-top:9mm">BuCo. direct<br>ordering</h1>
  <p class="lede">One system for BuCo.'s own orders: a website guests order from, QR ordering at the table, and one dashboard for the outlet team.</p>
  <dl><dt>Prepared for</dt><dd>The BuCo. team</dd><dt>Prepared by</dt><dd>Marvice Media Private Limited</dd><dt>Date</dt><dd>14 December 2026</dd><dt>Contact</dt><dd>Yuvaraj GS · Yuvarajgs@marvice.in · +91 78456 67204</dd><dt>Live demo</dt><dd>buco.marvice.tech</dd></dl>`,
  "Concept by Marvice Media. Not BuCo.'s official material.", "cover")}
${page("Overview", "Four parts, one system", `
  <p class="lede">Everything below already runs in the demo you opened. Each part can go live on its own or together.</p>
  <div class="grid4">
    ${list("1 · The BuCo. website", ["A brand site in BuCo.'s own colours and film", "Menu, weekends, the space, opening hours", "An Order online button on every screen"])}
    ${list("2 · Online ordering", ["Menu with photos, by section", "Basket, dine in or pick up", "UPI, card or pay at the counter", "Order tracking for the guest"])}
    ${list("3 · Table QR ordering", ["A QR on each table opens the menu for that table", "Dish, modifiers and quantity from the seat", "The guest sees Acknowledged, Preparing, Ready"])}
    ${list("4 · Outlet dashboard", ["Live order board for the counter and kitchen", "Sales, order count and best sellers", "Menu and prices, edited one by one or in bulk with photos", "Printable QR codes for the counter and each table"])}
  </div>
  <div class="rule mt"><h3>Why direct</h3><p class="soft">Orders placed here are BuCo.'s own: the guest, the order history and the menu stay with BuCo., alongside whatever BuCo. already does on other platforms. We make no claim about sales; the pilot on page 9 is how we would measure it together.</p></div>`,
  "Screens in this pack are from the demo at buco.marvice.tech, on sample data.")}
${page("Parts 1 and 2 · The guest, online", "From the website to a tracked order", `
  <div class="shots c4">
    ${shot("20-site-home.png", "Website", "BuCo.'s own look, built from the public reels. Order online is always one tap away.")}
    ${shot("21-order-menu.png", "Menu", "Dishes with photos and prices. Add and change quantities in place.")}
    ${shot("23-order-payment.png", "Payment", "UPI, card or pay at the counter. In the demo the payment is simulated.")}
    ${shot("24-order-tracking.png", "Tracking", "The guest follows the order from New to Ready on their own phone.")}
  </div>`,
  "Only the Brekkie Bun price is from BuCo.'s menu. Every other price in the demo is a placeholder marked sample.")}
${page("Part 3 · The guest, at the table", "Table QR ordering", `
  <div class="shots c3">
    ${shot("02-diner-menu.png", "1 · Scan", "The table QR opens the menu with the table number already filled in. No app, no sign-in.")}
    ${shot("03-diner-item.png", "2 · Choose", "A dish, a modifier and a quantity. The cart can be changed before ordering.")}
    ${shot("05-diner-confirmation.png", "3 · Order", "The guest sees the order placed, then each step as staff move it on.")}
  </div>
  <p class="soft mt" style="font-size:9.5pt">Try this flow yourself, as a guest and as counter staff: buco.marvice.tech/demo/buco/walkthrough</p>`,
  "Dish names from BuCo.'s posts; modifiers are samples; the table walkthrough shows no prices.")}
${page("Part 3 · The counter", "The same table order, on the staff view", `
  <img class="wide" src="${img("09-desktop-both-sides.png")}">
  <p class="soft" style="font-size:9.5pt;margin-top:3mm">The guest's phone (left) and the counter screen (right), side by side in the demo.</p>
  <div class="grid3 mt">
    <div class="rule"><h3>Acknowledge</h3><p class="soft">The guest sees the order was seen. The time taken is recorded.</p></div>
    <div class="rule"><h3>Preparing</h3><p class="soft">The guest sees the kitchen has started.</p></div>
    <div class="rule"><h3>Ready</h3><p class="soft">The guest sees it is on its way to the table.</p></div>
  </div>`,
  "Sample data only. In the walkthrough no order, payment or message leaves the browser.")}
${page("Part 4 · The outlet team", "One dashboard for the day", `
  <img class="wide" src="${img("25-dashboard-orders.png")}">
  <div class="grid3 mt">
    <div class="rule"><h3>Order board</h3><p class="soft">New, Preparing and Ready columns. One tap moves an order on or cancels it.</p></div>
    <div class="rule"><h3>The day in numbers</h3><p class="soft">Orders, sales and average order value, plus best sellers.</p></div>
    <div class="rule"><h3>Staff only</h3><p class="soft">Open in the demo so you can try it. In a live build it sits behind staff logins.</p></div>
  </div>`,
  "Orders shown are generated samples, marked Sample in the dashboard.")}
${page("Part 4 · Menu and QR codes", "Change the menu without calling us", `
  <div class="grid2">
    <div><img class="wide" src="${img("26-dashboard-menu.png")}"><h3 class="mt">Menu and prices</h3><p class="soft">Change a price or mark a dish unavailable in one place; the website and the table menus follow. Upload a sheet and a set of photos to add or update many dishes at once.</p></div>
    <div><img class="wide" src="${img("27-dashboard-qr.png")}"><h3 class="mt">QR menu</h3><p class="soft">A code for the counter and one for each table, ready to print. A scan opens the menu with that table already chosen.</p></div>
  </div>`,
  "Screens from the demo dashboard at buco.marvice.tech/demo/buco/manage.")}
${page("Pick-list", "Choose your modules", `
  <p class="lede" style="margin-bottom:4mm">Tick what matters to BuCo. and send this page back, or use the live list at buco.marvice.tech/demo/buco/modules. No prices or dates are quoted: both are agreed after a meeting.</p>
  ${picks}`,
  "Proposed modules depend on access to BuCo.'s own accounts and platforms, confirmed at scoping.")}
${page("Next step, if this is useful", "From demo to a one-outlet pilot", `
  <table>
    <tr><th>Area</th><th>In the demo today</th><th>In a live pilot</th></tr>
    <tr><td>Menu</td><td>Dish names from BuCo.'s posts, sample prices and modifiers</td><td>BuCo.'s approved menu, prices and modifiers</td></tr>
    <tr><td>Payments</td><td>Simulated; no money moves</td><td>BuCo.'s own payment gateway account, scoped with you</td></tr>
    <tr><td>Dashboard</td><td>Open to anyone with the link</td><td>Staff logins only</td></tr>
    <tr><td>Orders</td><td>Sample orders</td><td>Real orders from one outlet's tables and website</td></tr>
  </table>
  <div class="grid3 mt">
    ${list("BuCo. supplies", ["The approved menu and prices", "Modifiers for each dish", "The table list", "One staff lead for the pilot"])}
    ${list("Marvice sets up", ["The website and ordering", "A QR for each table", "The dashboard and staff logins", "A staff walkthrough and handover"])}
    ${list("What we test", ["Orders reach the right table", "Modifiers come through as chosen", "How long acknowledgement takes"])}
  </div>
  <div class="mt"><h3>Options to scope with you</h3><div class="chips"><span>Payment gateway</span><span>POS integration</span><span>Kitchen printers</span><span>Delivery</span><span>Cake preorders</span><span>More outlets</span></div></div>
  <div class="rule mt"><h3>Commercials and next step</h3><p>The demo is free to explore. A pilot is paid work; scope, price and dates are agreed after a short meeting to confirm the menu, the tables and who leads on BuCo.'s side. None are quoted in this pack.</p><p style="margin-top:2mm">Yuvaraj GS, Founder &amp; Director, Marvice Media Private Limited · Yuvarajgs@marvice.in · +91 78456 67204</p></div>`,
  "Marvice Media Private Limited. BuCo. name, dish names and footage belong to BuCo.")}
</body></html>`;

const pack = await (await browser.newContext()).newPage();
writeFileSync(file("pack.html"), html);
await pack.goto(pathToFileURL(file("pack.html")).href, { waitUntil: "load" });
await pack.evaluate(() => document.fonts.ready);
await pack.pdf({ path: file("BuCo-direct-ordering-product-pack.pdf"), format: "A4", printBackground: true });
rmSync(file("pack.html"));
await browser.close();
console.log(`Pack written: ${file("BuCo-direct-ordering-product-pack.pdf")}`);
