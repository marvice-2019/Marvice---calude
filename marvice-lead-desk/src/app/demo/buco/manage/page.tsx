import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { openDb } from "@/lib/db";
import { formatIST } from "@/lib/followups";
import { listItems, listOrders, nextSteps, rupees, shopStats, STATUS_LABEL, type Order } from "@/lib/shop";
import { guests as listGuests, listPreorders, nextPreorderStep, PREORDER_LABEL, reports as buildReports } from "@/lib/shop-modules";
import { Refresh } from "../order/Refresh";
import { advanceAction, bulkMenuAction, clearOrdersAction, itemAction, preorderStepAction, resetDemoAction, roleAction, sampleOrdersAction } from "./actions";
import { OfferComposer } from "./OfferComposer";
import s from "./manage.module.css";

export const metadata: Metadata = { title: "buco. outlet dashboard (concept demo)", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TABS = [["orders", "Orders"], ["kitchen", "Kitchen"], ["preorders", "Preorders"], ["menu", "Menu"], ["qr", "QR menu"], ["guests", "Guests"], ["reports", "Reports"]] as const;
/** What each staff role would see in a live build. Here it only hides tabs; the demo has no logins. */
const ROLES = { owner: ["Owner", TABS.map(([key]) => key)], manager: ["Manager", ["orders", "kitchen", "preorders", "menu", "qr"]], counter: ["Counter", ["orders", "kitchen", "preorders"]] } as const;
type Role = keyof typeof ROLES;
const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
const Bar = ({ part, of }: { part: number; of: number }) => <span className={s.bar} aria-hidden="true"><i style={{ width: `${of ? Math.round((part / of) * 100) : 0}%` }} /></span>;
const BOARD = ["NEW", "PREPARING", "READY"] as const;

function OrderCard({ order }: { order: Order }) {
  return (
    <li className={s.card}>
      <p className={s.cardHead}>
        <strong>{order.customerName}</strong>
        <span>{order.mode === "DINE_IN" ? `Table ${order.tableNo ?? "?"}` : "Pick up"}</span>
      </p>
      <ul>{order.lines.map((l, i) => <li key={i}>{l.qty} × {l.name}{l.modifiers.length > 0 && <em className={s.mod}> {l.modifiers.join(", ")}</em>}</li>)}</ul>
      <p className={s.cardFoot}>
        <span>{rupees(order.totalPaise)} · {order.paymentStatus === "PAID_DEMO" ? "paid (demo)" : order.paymentStatus === "PAY_AT_COUNTER" ? "pay at counter" : "unpaid"}</span>
        <span>{formatIST(order.createdAt)}{order.sample ? " · Sample" : ""}</span>
      </p>
      <form action={advanceAction} className={s.cardActions}>
        <input type="hidden" name="id" value={order.id} />
        {nextSteps(order.status).map((to) => (
          <button key={to} name="to" value={to} className={to === "CANCELLED" ? s.ghost : s.primary}>{to === "CANCELLED" ? "Cancel" : `Mark ${STATUS_LABEL[to].toLowerCase()}`}</button>
        ))}
        <Link className={s.ghost} href={`/demo/buco/manage/ticket/${order.code}`} target="_blank">Ticket</Link>
      </form>
    </li>
  );
}

export default async function ManagePage({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; error?: string; tables?: string }> }) {
  const q = await searchParams;
  const saved = (await cookies()).get("buco_demo_role")?.value;
  const role: Role = saved === "manager" || saved === "counter" ? saved : "owner";
  const allowed: readonly string[] = ROLES[role][1];
  const tab = q.tab && allowed.includes(q.tab) ? q.tab : "orders";
  const db = openDb();
  let orders, items, stats, preorders, guestList, report;
  try {
    orders = listOrders(db, "buco");
    items = listItems(db, "buco", { includeUnavailable: true });
    stats = shopStats(db, "buco");
    preorders = listPreorders(db, "buco");
    guestList = listGuests(db, "buco");
    report = buildReports(db, "buco");
  } finally {
    db.close();
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "127.0.0.1:3000";
  const local = host.startsWith("127.") || host.startsWith("localhost");
  const origin = `${h.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}`;
  const tables = Math.min(40, Math.max(1, Number(q.tables) || 8));
  const targets = [
    { label: "Counter / pick up", url: `${origin}/demo/buco/order` },
    ...Array.from({ length: tables }, (_, i) => ({ label: `Table ${i + 1}`, url: `${origin}/demo/buco/order?table=${i + 1}` })),
  ];
  const codes = tab === "qr"
    ? await Promise.all(targets.map(async (c) => ({ ...c, svg: await QRCode.toString(c.url, { type: "svg", margin: 1, color: { dark: "#26110a", light: "#ffffff" } }) })))
    : [];

  return (
    <div className={s.page}>
      <p className={s.ribbon}>Outlet dashboard demo by Marvice Media. Orders and payments here are simulated.</p>
      <header className={s.top}>
        <div><h1>buco. outlet dashboard</h1><p>What the outlet team would use every day.</p></div>
        <p className={s.open}>
          <strong>Open demo, no login.</strong> You can try everything here freely. In the live build this is the outlet&apos;s private admin area:
          only staff with a login can see orders, change the menu or print QR codes.
        </p>
        <form action={roleAction} className={s.roles}>
          <span>Viewing as (demo of staff roles; a live build uses real logins):</span>
          {(Object.keys(ROLES) as Role[]).map((key) => <button key={key} name="role" value={key} aria-pressed={role === key}>{ROLES[key][0]}</button>)}
        </form>
        <nav>
          {TABS.filter(([key]) => allowed.includes(key)).map(([key, label]) => <Link key={key} href={`/demo/buco/manage?tab=${key}`} aria-current={tab === key ? "page" : undefined}>{label}</Link>)}
          <Link href="/demo/buco/order" target="_blank">Open customer menu ↗</Link>
        </nav>
      </header>

      <main className={s.main}>
        {q.ok && <p className={s.ok} role="status">{q.ok}</p>}
        {q.error && <p className={s.err} role="alert">{q.error}</p>}

        {tab === "orders" && (
          <>
            <Refresh seconds={8} />
            <ul className={s.stats}>
              <li><strong>{stats.orders}</strong><span>orders received</span></li>
              <li><strong>{rupees(stats.revenuePaise)}</strong><span>order value</span></li>
              <li><strong>{rupees(stats.averagePaise)}</strong><span>average order</span></li>
              <li><strong>{stats.open}</strong><span>open right now</span></li>
            </ul>
            {stats.sampleOrders > 0 && <p className={s.muted}>{stats.sampleOrders} of these are sample orders added for the demo, not real customers.</p>}

            <div className={s.board}>
              {BOARD.map((status) => {
                const list = orders.filter((o) => o.status === status);
                return (
                  <section key={status} className={s.column}>
                    <h2>{STATUS_LABEL[status]} <span>{list.length}</span></h2>
                    {list.length ? <ul>{list.map((o) => <OrderCard key={o.id} order={o} />)}</ul> : <p className={s.muted}>Nothing here.</p>}
                  </section>
                );
              })}
            </div>

            <section className={s.panel}>
              <h2>Best sellers</h2>
              {stats.topItems.length
                ? <ol className={s.top5}>{stats.topItems.map((t) => <li key={t.name}><span>{t.name}</span><strong>{t.qty}</strong></li>)}</ol>
                : <p className={s.muted}>No orders yet.</p>}
            </section>

            <section className={s.panel}>
              <h2>Earlier orders</h2>
              <div className={s.scroll}>
                <table>
                  <thead><tr><th>When</th><th>Name</th><th>Order</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
                  <tbody>
                    {orders.filter((o) => !(BOARD as readonly string[]).includes(o.status)).map((o) => (
                      <tr key={o.id}>
                        <td>{formatIST(o.createdAt)}</td><td>{o.customerName}{o.sample ? " (sample)" : ""}</td>
                        <td>{o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</td><td>{rupees(o.totalPaise)}</td>
                        <td>{o.paymentStatus.replace(/_/g, " ").toLowerCase()}</td><td>{STATUS_LABEL[o.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={s.row}>
                <form action={sampleOrdersAction}><button className={s.ghost}>Add 12 sample orders</button></form>
                <form action={clearOrdersAction}><button className={s.ghost}>Clear all orders</button></form>
                <form action={resetDemoAction}><button className={s.ghost}>Reset the whole demo</button></form>
              </div>
            </section>
          </>
        )}

        {tab === "menu" && (
          <>
            <section className={s.panel}>
              <h2>Update the menu in bulk</h2>
              <p>
                Upload one sheet with the columns <code>name</code>, <code>category</code>, <code>price</code> and <code>photo</code>, plus the photo files it names.
                A name that already exists is updated; a new name is added.
              </p>
              <form action={bulkMenuAction} className={s.upload}>
                <label>Menu sheet (.csv or .xlsx)<input type="file" name="sheet" accept=".csv,.xlsx" required /></label>
                <label>Photos (.jpg, .png, .webp, up to 3 MB each)<input type="file" name="photos" accept=".jpg,.jpeg,.png,.webp" multiple /></label>
                <button className={s.primary}>Upload and update menu</button>
              </form>
            </section>

            <section className={s.panel}>
              <h2>Items ({items.length})</h2>
              <div className={s.scroll}>
                <table>
                  <thead><tr><th></th><th>Item</th><th>Section</th><th>Price (₹)</th><th>Price is</th><th>Options and serving hours (samples)</th><th>On the menu</th></tr></thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id} data-off={item.available ? undefined : ""}>
                        <td><span className={s.thumb}>{item.photo && <Image src={item.photo} alt="" fill sizes="48px" />}</span></td>
                        <td>{item.name}</td><td>{item.category}</td>
                        <td>
                          <form action={itemAction} className={s.inline}>
                            <input type="hidden" name="id" value={item.id} />
                            <input name="price" type="number" min={1} max={10000} step="0.5" defaultValue={item.pricePaise / 100} aria-label={`Price of ${item.name}`} />
                            <button className={s.ghost}>Save</button>
                          </form>
                        </td>
                        <td>{item.priceSource === "menu" ? "from BuCo.'s menu" : item.priceSource === "owner" ? "set here" : "sample"}</td>
                        <td>
                          <form action={itemAction} className={s.inline}>
                            <input type="hidden" name="id" value={item.id} />
                            <input name="modifiers" defaultValue={item.modifiers.join(", ")} placeholder="Options, comma separated" aria-label={`Options for ${item.name}`} className={s.wide} />
                            <input name="from" type="time" defaultValue={item.serveFrom ?? ""} aria-label={`${item.name} served from`} />
                            <input name="until" type="time" defaultValue={item.serveUntil ?? ""} aria-label={`${item.name} served until`} />
                            <button className={s.ghost}>Save</button>
                          </form>
                        </td>
                        <td>
                          <form action={itemAction}>
                            <input type="hidden" name="id" value={item.id} />
                            <button name="toggle" value={item.available ? "off" : "on"} className={item.available ? s.on : s.off}>{item.available ? "Available" : "Sold out"}</button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {tab === "kitchen" && (
          <>
            <Refresh seconds={8} />
            <p className={s.muted}>Kitchen display: open this tab on a screen in the kitchen. It refreshes by itself. Ticket opens a printable slip; a live build can send it straight to a kitchen printer.</p>
            <ul className={s.kds}>
              {orders.filter((o) => o.status === "NEW" || o.status === "PREPARING").reverse().map((o) => (
                <li key={o.id} data-status={o.status}>
                  <p className={s.kdsHead}><strong>{o.mode === "DINE_IN" ? `Table ${o.tableNo ?? "?"}` : "Pick up"}</strong><span>{STATUS_LABEL[o.status]} · {minutesSince(o.createdAt)} min</span></p>
                  <ul>{o.lines.map((l, i) => <li key={i}><b>{l.qty}</b> {l.name}{l.modifiers.length > 0 && <em className={s.mod}>{l.modifiers.join(", ")}</em>}</li>)}</ul>
                  <form action={advanceAction} className={s.cardActions}>
                    <input type="hidden" name="id" value={o.id} /><input type="hidden" name="tab" value="kitchen" />
                    <button name="to" value={o.status === "NEW" ? "PREPARING" : "READY"} className={s.primary}>{o.status === "NEW" ? "Start" : "Ready"}</button>
                    <Link className={s.ghost} href={`/demo/buco/manage/ticket/${o.code}`} target="_blank">Ticket</Link>
                  </form>
                </li>
              ))}
            </ul>
            {!orders.some((o) => o.status === "NEW" || o.status === "PREPARING") && <p className={s.muted}>No open orders. Add sample orders from the Orders tab.</p>}
          </>
        )}

        {tab === "preorders" && (
          <section className={s.panel}>
            <h2>Bakehouse preorders</h2>
            <p>Guests book a bake for a later day from the <Link href="/demo/buco/order/preorder" target="_blank">preorder page ↗</Link>. The advance shown is simulated.</p>
            {preorders.length === 0 ? <p className={s.muted}>No preorders yet. Book one from the preorder page to see it here.</p> : (
              <div className={s.scroll}>
                <table>
                  <thead><tr><th>Pickup date</th><th>Name</th><th>Order</th><th>Total</th><th>Advance (simulated)</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {preorders.map((p) => (
                      <tr key={p.id}>
                        <td>{p.pickupDate}</td><td>{p.customerName}</td><td>{p.qty} × {p.itemName}</td><td>{rupees(p.totalPaise)}</td><td>{rupees(p.advancePaise)}</td><td>{PREORDER_LABEL[p.status]}</td>
                        <td>{nextPreorderStep(p.status) && <form action={preorderStepAction}><input type="hidden" name="id" value={p.id} /><button className={s.ghost}>Mark {PREORDER_LABEL[nextPreorderStep(p.status)!].toLowerCase()}</button></form>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "guests" && (
          <>
            <section className={s.panel}>
              <h2>Guests ({guestList.length})</h2>
              <p>Built from the names on orders. In a live build a guest opts in with their phone number at checkout and can opt out at any time; this demo stores no phone numbers.</p>
              <div className={s.scroll}>
                <table>
                  <thead><tr><th>Guest</th><th>Orders</th><th>Spend</th><th>Last order</th></tr></thead>
                  <tbody>{guestList.map((g) => <tr key={g.name}><td>{g.name}{g.sample ? " (sample)" : ""}</td><td>{g.visits}</td><td>{rupees(g.spendPaise)}</td><td>{formatIST(g.lastAt)}</td></tr>)}</tbody>
                </table>
              </div>
            </section>
            <section className={s.panel}>
              <h2>Repeat offer</h2>
              <p>Write an offer for guests who have ordered before and see it as a WhatsApp message. Nothing is sent from this demo.</p>
              <OfferComposer guests={guestList.filter((g) => g.visits > 1).length} />
            </section>
          </>
        )}

        {tab === "reports" && (
          <>
            <ul className={s.stats}>
              <li><strong>{report.pickupSeconds === null ? "n/a" : report.pickupSeconds < 90 ? `${report.pickupSeconds} sec` : `${Math.round(report.pickupSeconds / 60)} min`}</strong><span>average time to start an order</span></li>
              <li><strong>{report.ratings.average ?? "n/a"}</strong><span>average rating ({report.ratings.count} ratings)</span></li>
              <li><strong>{report.ratings.forManager}</strong><span>ratings of 3 or below, sent to the manager</span></li>
              <li><strong>{report.byOutlet.length}</strong><span>outlets in these numbers</span></li>
            </ul>
            {stats.sampleOrders > 0 && <p className={s.muted}>These reports include {stats.sampleOrders} sample orders. The second outlet exists only in sample orders, to show how numbers split by outlet.</p>}
            <div className={s.reportGrid}>
              {([["Orders by hour", "Hour", report.byHour.map((r) => [r.hour, r.orders, r.salesPaise] as const)], ["By outlet", "Outlet", report.byOutlet.map((r) => [r.outlet, r.orders, r.salesPaise] as const)],
                ["By table", "Table", report.byTable.map((r) => [r.table, r.orders, r.salesPaise] as const)], ["Top dishes", "Dish", report.byDish.map((r) => [r.name, r.qty, r.salesPaise] as const)]] as const).map(([title, head, rows]) => {
                const most = Math.max(0, ...rows.map((r) => r[1]));
                return (
                  <section key={title} className={s.panel}>
                    <h2>{title}</h2>
                    {rows.length === 0 ? <p className={s.muted}>No orders yet.</p> : (
                      <table>
                        <thead><tr><th>{head}</th><th>{head === "Dish" ? "Sold" : "Orders"}</th><th></th><th>Sales</th></tr></thead>
                        <tbody>{rows.map(([label, count, sales]) => <tr key={label}><td>{label}</td><td>{count}</td><td><Bar part={count} of={most} /></td><td>{rupees(sales)}</td></tr>)}</tbody>
                      </table>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}

        {tab === "qr" && (
          <section className={s.panel}>
            <h2>QR menu</h2>
            <p>Print these and place one on each table. A guest scans it, the menu opens with the table number filled in, and the order lands on the Orders tab.</p>
            <form className={s.inline} method="get">
              <input type="hidden" name="tab" value="qr" />
              <label>Number of tables <input name="tables" type="number" min={1} max={40} defaultValue={tables} /></label>
              <button className={s.ghost}>Update</button>
            </form>
            <p className={s.muted}>Use the browser&apos;s Print command to print this page; only the codes are printed.</p>
            <ul className={s.qr}>
              {codes.map((c) => (
                <li key={c.label}>
                  <div dangerouslySetInnerHTML={{ __html: c.svg }} />
                  <strong>{c.label}</strong><span>Scan to order at buco.</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
