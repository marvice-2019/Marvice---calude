// Drives /demo/buco/walkthrough in a real browser, checks the sample flow, and builds the product pack.
// Usage: node scripts/buco-walkthrough-pack.mjs [base-url]     (the app must already be running locally)
// Output: data/buco-walkthrough-pack/ (screenshots and BuCo-Table-Ordering-product-pack.pdf). Nothing is sent anywhere.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const Database = require("better-sqlite3");

const BASE = process.argv[2] ?? "http://127.0.0.1:3000";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "buco-walkthrough-pack");
const URL_ = `${BASE}/demo/buco/walkthrough`;
mkdirSync(OUT, { recursive: true });

const results = [];
const check = async (name, run) => {
  await run();
  results.push(name);
  console.log(`ok  ${name}`);
};
const liveOrders = () => {
  const db = new Database(path.join(ROOT, "data", "lead-desk.sqlite"), { readonly: true });
  const { n } = db.prepare("SELECT count(*) AS n FROM shop_orders").get();
  db.close();
  return n;
};

const browser = await chromium.launch();
const requests = [];
const open = async (options) => {
  const context = await browser.newContext({ deviceScaleFactor: 2, ...options });
  const page = await context.newPage();
  page.on("request", (request) => requests.push(`${request.method()} ${request.url()}`));
  return page;
};
const shot = (locator, name) => locator.screenshot({ path: path.join(OUT, name) });
const diner = (page) => page.getByRole("region", { name: "Diner view" });
const staff = (page) => page.getByRole("region", { name: "Staff view" });
const ticket = (page, table) => staff(page).locator("li", { hasText: `Table ${table}` }).first();

const ordersBefore = liveOrders();

/* Phone, 390px */
const phone = await open({ viewport: { width: 390, height: 844 } });
await phone.goto(URL_);
await check("390px: landing shows the title, the sample-data badge and both options", async () => {
  await phone.getByRole("heading", { name: "BuCo Table Ordering" }).waitFor();
  await phone.getByText("Concept demo · Sample data only").waitFor();
  await phone.getByRole("button", { name: /See the staff view/ }).waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "page scrolls sideways");
  await phone.screenshot({ path: path.join(OUT, "01-landing-phone.png") });
});
await phone.getByRole("button", { name: /Try as a diner/ }).click();
await check("390px: diner opens on Table 07 with a labelled sample menu", async () => {
  await diner(phone).getByText("Table 07").waitFor();
  await diner(phone).getByText(/Sample menu/).waitFor();
  await shot(diner(phone), "02-diner-menu.png");
});
await check("390px: item with a modifier and quantity goes into the cart", async () => {
  await diner(phone).getByRole("button", { name: /buco\. Brekkie Bun/ }).click();
  await diner(phone).getByRole("button", { name: "Extra bacon" }).click();
  await diner(phone).getByRole("button", { name: "One more" }).click();
  await shot(diner(phone), "03-diner-item.png");
  await diner(phone).getByRole("button", { name: "Add 2 to cart" }).click();
  await diner(phone).getByRole("button", { name: /Filter Kaapi/ }).click();
  await diner(phone).getByRole("button", { name: "Less sugar" }).click();
  await diner(phone).getByRole("button", { name: "Add 1 to cart" }).click();
  await diner(phone).getByRole("button", { name: "Review cart · 3 items" }).click();
});
await check("390px: cart quantity can be raised, lowered and a line removed", async () => {
  const kaapi = diner(phone).getByRole("group", { name: "Quantity of Filter Kaapi" });
  await kaapi.getByRole("button", { name: "One more" }).click();
  assert.equal(await kaapi.locator("output").textContent(), "2");
  await kaapi.getByRole("button", { name: "One fewer" }).click();
  assert.equal(await kaapi.locator("output").textContent(), "1");
  await kaapi.getByRole("button", { name: "One fewer" }).click();
  assert.equal(await diner(phone).getByText("Filter Kaapi").count(), 0);
  await diner(phone).getByRole("button", { name: "Add something else" }).click();
  await diner(phone).getByRole("button", { name: /Filter Kaapi/ }).click();
  await diner(phone).getByRole("button", { name: "Less sugar" }).click();
  await diner(phone).getByRole("button", { name: "Add 1 to cart" }).click();
  await diner(phone).getByRole("button", { name: "Review cart · 3 items" }).click();
  await shot(diner(phone), "04-diner-cart.png");
});
await check("390px: confirmation says it is a demo order", async () => {
  await diner(phone).getByRole("button", { name: "Place sample order" }).click();
  await diner(phone).getByText("Demo order only. Nothing was sent to BuCo.").waitFor();
  await diner(phone).getByText("Sent to the counter").waitFor();
  await shot(diner(phone), "05-diner-confirmation.png");
});
await check("390px: the one sample order arrives in the staff view with table, items, modifiers and time", async () => {
  await phone.getByRole("tab", { name: /Staff view.*2 new/ }).click();
  await ticket(phone, "07").waitFor();
  assert.equal(await staff(phone).locator("li", { hasText: "Table 07" }).count(), 1);
  const text = await ticket(phone, "07").innerText();
  for (const part of ["#1042", "2 ×", "buco. Brekkie Bun", "Extra bacon", "1 ×", "Filter Kaapi", "Less sugar", "NEW"]) assert.ok(text.includes(part), `ticket is missing ${part}: ${text}`);
  assert.match(text, /\d{1,2}:\d{2}\s?(am|pm)/i);
  await phone.waitForTimeout(900);
  await shot(staff(phone), "06-staff-new-order.png");
});
await check("390px: Acknowledge, Preparing, Ready each show in the diner view", async () => {
  for (const [button, note] of [["Acknowledge", "Staff have seen your order."], ["Mark preparing", "The kitchen is preparing it."], ["Mark ready", "Ready. It is on its way to your table."]]) {
    await phone.getByRole("tab", { name: /Staff view/ }).click();
    await ticket(phone, "07").getByRole("button", { name: button }).click();
    if (button === "Acknowledge") await ticket(phone, "07").getByText(/Acknowledged in \d+ sec/).waitFor();
    await phone.getByRole("tab", { name: /Diner/ }).click();
    await diner(phone).getByText(note).waitFor();
  }
  await shot(diner(phone), "07-diner-ready.png");
  await phone.getByRole("tab", { name: /Staff view/ }).click();
  await shot(staff(phone), "08-staff-ready.png");
});
await check("390px: the order survives a reload, then Reset demo restores the sample state", async () => {
  await phone.reload();
  await diner(phone).getByText("Ready. It is on its way to your table.").waitFor();
  await phone.getByRole("tab", { name: /Staff view/ }).click();
  await staff(phone).getByRole("button", { name: "Reset demo" }).click();
  assert.equal(await staff(phone).locator("li", { hasText: "Table 07" }).count(), 0);
  await ticket(phone, "04").getByText(/Example order/).waitFor();
  await phone.getByRole("tab", { name: /Diner/ }).click();
  await diner(phone).getByText("What would you like?").waitFor();
  assert.equal(await diner(phone).getByText("Review cart").count(), 0);
});

/* Staff view opened first */
const first = await open({ viewport: { width: 390, height: 844 } });
await first.goto(`${URL_}?view=staff`);
await check("390px: opening the staff view first shows an example order, not an empty screen", async () => {
  await ticket(first, "04").getByText(/Example order/).waitFor();
  await ticket(first, "04").getByRole("button", { name: "Acknowledge" }).waitFor();
});

/* Desktop */
const desk = await open({ viewport: { width: 1366, height: 900 } });
await desk.goto(URL_);
await check("desktop: both sides are visible together and the order arrives with its transition", async () => {
  await diner(desk).waitFor();
  await staff(desk).waitFor();
  await diner(desk).getByRole("button", { name: /Omelette Kra Pao/ }).click();
  await diner(desk).getByRole("button", { name: "Less spicy" }).click();
  await diner(desk).getByRole("button", { name: "Add 1 to cart" }).click();
  await diner(desk).getByRole("button", { name: /Review cart/ }).click();
  await diner(desk).getByRole("button", { name: "Place sample order" }).click();
  await ticket(desk, "07").getByText("Less spicy").waitFor();
  assert.equal(await ticket(desk, "07").evaluate((el) => getComputedStyle(el).animationName !== "none"), true);
  await ticket(desk, "07").getByRole("button", { name: "Acknowledge" }).click();
  await diner(desk).getByText("Staff have seen your order.").waitFor();
  await desk.waitForTimeout(900);
  await desk.locator("#try").screenshot({ path: path.join(OUT, "09-desktop-both-sides.png") });
  await staff(desk).getByRole("button", { name: "Reset demo" }).click();
  await diner(desk).getByText("What would you like?").waitFor();
});
await desk.goto(URL_);
await desk.screenshot({ path: path.join(OUT, "10-landing-desktop.png") });

const calm = await open({ viewport: { width: 1366, height: 900 }, reducedMotion: "reduce" });
await calm.goto(URL_);
await check("reduced motion: the arrival transition is switched off", async () => {
  await diner(calm).getByRole("button", { name: /Toastu/ }).click();
  await diner(calm).getByRole("button", { name: "Add 1 to cart" }).click();
  await diner(calm).getByRole("button", { name: /Review cart/ }).click();
  await diner(calm).getByRole("button", { name: "Place sample order" }).click();
  assert.equal(await ticket(calm, "07").evaluate((el) => getComputedStyle(el).animationName), "none");
});

await check("nothing left the browser: every request was a GET to the local app, and the live order table is unchanged", async () => {
  const outside = requests.filter((line) => !line.startsWith(`GET ${BASE}/`));
  assert.deepEqual(outside, []);
  assert.equal(liveOrders(), ordersBefore);
});

const old = await open({ viewport: { width: 1366, height: 900 } });
await check("the existing dashboard at /demo/buco/manage?tab=orders still works", async () => {
  const response = await old.goto(`${BASE}/demo/buco/manage?tab=orders`);
  assert.equal(response.status(), 200);
  await old.getByText("Open demo, no login.").waitFor();
  await old.getByRole("button", { name: "Add 12 sample orders" }).waitFor();
});

/* Product pack */
const img = (name) => pathToFileURL(path.join(OUT, name)).href;
const font = (pkg, file) => pathToFileURL(path.join(ROOT, "node_modules", "@fontsource-variable", pkg, "files", file)).href;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Fraunces; src: url("${font("fraunces", "fraunces-latin-opsz-normal.woff2")}"); font-weight: 100 900; }
@font-face { font-family: Hanken; src: url("${font("hanken-grotesk", "hanken-grotesk-latin-wght-normal.woff2")}"); font-weight: 100 900; }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Hanken, sans-serif; color: #2b1a12; font-size: 11.5pt; line-height: 1.5; }
section { width: 210mm; height: 297mm; padding: 20mm 18mm 16mm; background: #f7f1e4; page-break-after: always; position: relative; display: flex; flex-direction: column; }
h1, h2, h3 { font-family: Fraunces, serif; font-weight: 560; letter-spacing: -0.02em; line-height: 1.05; }
h1 { font-size: 54pt; letter-spacing: -0.035em; } h2 { font-size: 28pt; margin-bottom: 5mm; } h3 { font-size: 13.5pt; margin-bottom: 2mm; }
.tag { font-size: 8pt; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: #6a5548; }
.pill { display: inline-block; border: 1px solid rgba(43,26,18,.3); border-radius: 99px; padding: 2mm 4mm; }
.soft { color: #6a5548; }
footer { margin-top: auto; padding-top: 4mm; border-top: 1px solid rgba(43,26,18,.25); display: flex; justify-content: space-between; font-size: 8pt; color: #6a5548; }
.cover { justify-content: center; } .cover p.lede { font-size: 15pt; max-width: 135mm; margin-top: 8mm; color: #6a5548; }
.cover dl { margin-top: 22mm; display: grid; grid-template-columns: 34mm 1fr; row-gap: 2mm; font-size: 10.5pt; } .cover dt { color: #6a5548; }
.shots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7mm; align-items: start; margin-top: 4mm; }
.shots img, .wide img { width: 100%; display: block; border-radius: 4mm; box-shadow: 0 6mm 10mm -8mm rgba(43,26,18,.6); }
.shots b { display: block; font-family: Fraunces, serif; font-size: 13pt; margin-bottom: 1mm; } .shots p { font-size: 9.5pt; color: #6a5548; margin-bottom: 3mm; min-height: 15mm; }
.wide { display: grid; grid-template-columns: 1fr 62mm; gap: 8mm; align-items: start; margin-top: 3mm; }
.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin-top: 6mm; } .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; }
.card { background: #fffbf2; border: 1px solid rgba(43,26,18,.16); border-radius: 3mm; padding: 5mm; } .card li { list-style: none; padding: 1.8mm 0; border-top: 1px solid rgba(43,26,18,.14); font-size: 10.5pt; }
.rule { border-top: 1px solid rgba(43,26,18,.2); padding-top: 3mm; }
.chips { display: flex; flex-wrap: wrap; gap: 2mm; margin-top: 2mm; } .chips span { border: 1px dashed rgba(43,26,18,.35); border-radius: 99px; padding: 1.2mm 3.5mm; font-size: 9.5pt; color: #6a5548; }
ol.flow { display: grid; gap: 3mm; margin-top: 2mm; } ol.flow li { list-style: none; font-size: 10.5pt; } ol.flow b { font-family: Fraunces, serif; }
</style></head><body>
<section class="cover">
  <p class="tag"><span class="pill">Concept demo · Sample data only</span></p>
  <h1 style="margin-top:9mm">BuCo Table<br>Ordering</h1>
  <p class="lede">A product pack: how a guest orders from their table and how the counter handles it, shown on sample data.</p>
  <dl><dt>Prepared for</dt><dd>BuCo.</dd><dt>Prepared by</dt><dd>Marvice Media Private Limited</dd><dt>Date</dt><dd>14 December 2026</dd><dt>Contact</dt><dd>Yuvaraj GS · Yuvarajgs@marvice.in · +91 78456 67204</dd></dl>
  <footer><span>Concept by Marvice Media. Not BuCo.'s official material.</span><span>1 / 4</span></footer>
</section>
<section>
  <p class="tag">The guest's side</p><h2>From the table, in three taps</h2>
  <div class="shots">
    <div><b>1 · Scan</b><p>The table QR opens the menu with Table 07 already filled in. No app, no sign-in.</p><img src="${img("02-diner-menu.png")}"></div>
    <div><b>2 · Choose</b><p>A dish, a modifier and a quantity. The cart can be changed before ordering.</p><img src="${img("03-diner-item.png")}"></div>
    <div><b>3 · Order</b><p>The guest sees the order placed, then each step as staff move it on.</p><img src="${img("05-diner-confirmation.png")}"></div>
  </div>
  <footer><span>Screens from the concept demo. Dish names from BuCo.'s posts; modifiers are samples; no prices are shown.</span><span>2 / 4</span></footer>
</section>
<section>
  <p class="tag">The counter's side</p><h2>The same order, on the staff view</h2>
  <img src="${img("09-desktop-both-sides.png")}" style="width:100%;border-radius:3mm">
  <p class="soft" style="font-size:9.5pt;margin-top:3mm">The guest's phone (left) and the counter screen (right), in the demo's side-by-side view.</p>
  <div class="wide" style="margin-top:9mm">
    <div>
      <h3>What staff see</h3>
      <p>Table number, each item with its modifiers, and the time the order was placed.</p>
      <h3 style="margin-top:7mm">What staff do</h3>
      <ol class="flow"><li><b>Acknowledge</b><br>The guest sees the order was seen. The time taken is recorded.</li><li><b>Preparing</b><br>The guest sees the kitchen has started.</li><li><b>Ready</b><br>The guest sees it is on its way.</li></ol>
    </div>
    <div><p class="tag" style="margin-bottom:2mm">What the guest sees at the end</p><img src="${img("07-diner-ready.png")}"></div>
  </div>
  <footer><span>Sample data only. No order, payment or message leaves the browser in this demo.</span><span>3 / 4</span></footer>
</section>
<section>
  <p class="tag">Next step, if this is useful</p><h2>One-outlet pilot</h2>
  <div class="grid2">
    <div class="rule"><h3>What this pack shows</h3><p class="soft">A concept running on sample data, to show how an order moves. It is free to look at and commits nobody to anything.</p></div>
    <div class="rule"><h3>What a pilot would be</h3><p class="soft">A proposed paid pilot in one outlet, on BuCo.'s real menu and tables. Scope, price and dates are agreed together after a meeting; none are quoted here.</p></div>
  </div>
  <div class="grid3">
    <div class="card"><h3>BuCo. supplies</h3><ul><li>The approved menu</li><li>Modifiers for each dish</li><li>The table list</li><li>One staff lead for the pilot</li></ul></div>
    <div class="card"><h3>Marvice sets up</h3><ul><li>A QR for each table</li><li>The menu, as approved</li><li>The staff view</li><li>A staff walkthrough and handover</li></ul></div>
    <div class="card"><h3>What we test</h3><ul><li>Orders reach the right table</li><li>Modifiers come through as chosen</li><li>How long acknowledgement takes</li></ul></div>
  </div>
  <div style="margin-top:8mm"><h3>Not in this demo. Options to scope later</h3><div class="chips"><span>Online payments</span><span>POS integration</span><span>Kitchen printers</span><span>Delivery</span><span>Cake preorders</span></div></div>
  <div class="rule" style="margin-top:10mm"><h3>To take this further</h3><p>A short meeting to confirm the menu, the tables and who leads on BuCo.'s side. Yuvaraj GS, Founder &amp; Director, Marvice Media Private Limited · Yuvarajgs@marvice.in · +91 78456 67204</p></div>
  <footer><span>Marvice Media Private Limited. BuCo. name and dish names belong to BuCo.</span><span>4 / 4</span></footer>
</section>
</body></html>`;
const pack = await open({});
// Loaded from a file so the page may read the screenshots and fonts beside it.
writeFileSync(path.join(OUT, "pack.html"), html);
await pack.goto(pathToFileURL(path.join(OUT, "pack.html")).href, { waitUntil: "load" });
await pack.evaluate(() => document.fonts.ready);
await pack.pdf({ path: path.join(OUT, "BuCo-Table-Ordering-product-pack.pdf"), format: "A4", printBackground: true });
await browser.close();

console.log(`\n${results.length} browser checks passed. ${requests.length} requests, all GET to ${BASE}. Pack: ${OUT}`);
