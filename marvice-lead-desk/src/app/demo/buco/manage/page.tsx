import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { openDb } from "@/lib/db";
import { formatIST } from "@/lib/followups";
import { listItems, listOrders, nextSteps, rupees, shopStats, STATUS_LABEL, type Order } from "@/lib/shop";
import { Refresh } from "../order/Refresh";
import { advanceAction, bulkMenuAction, clearOrdersAction, itemAction, resetDemoAction, sampleOrdersAction } from "./actions";
import s from "./manage.module.css";

export const metadata: Metadata = { title: "buco. outlet dashboard (concept demo)", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TABS = [["orders", "Orders"], ["menu", "Menu"], ["qr", "QR menu"]] as const;
const BOARD = ["NEW", "PREPARING", "READY"] as const;

function OrderCard({ order }: { order: Order }) {
  return (
    <li className={s.card}>
      <p className={s.cardHead}>
        <strong>{order.customerName}</strong>
        <span>{order.mode === "DINE_IN" ? `Table ${order.tableNo ?? "?"}` : "Pick up"}</span>
      </p>
      <ul>{order.lines.map((l, i) => <li key={i}>{l.qty} × {l.name}</li>)}</ul>
      <p className={s.cardFoot}>
        <span>{rupees(order.totalPaise)} · {order.paymentStatus === "PAID_DEMO" ? "paid (demo)" : order.paymentStatus === "PAY_AT_COUNTER" ? "pay at counter" : "unpaid"}</span>
        <span>{formatIST(order.createdAt)}{order.sample ? " · Sample" : ""}</span>
      </p>
      <form action={advanceAction} className={s.cardActions}>
        <input type="hidden" name="id" value={order.id} />
        {nextSteps(order.status).map((to) => (
          <button key={to} name="to" value={to} className={to === "CANCELLED" ? s.ghost : s.primary}>{to === "CANCELLED" ? "Cancel" : `Mark ${STATUS_LABEL[to].toLowerCase()}`}</button>
        ))}
      </form>
    </li>
  );
}

export default async function ManagePage({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; error?: string; tables?: string }> }) {
  const q = await searchParams;
  const tab = TABS.some(([key]) => key === q.tab) ? q.tab! : "orders";
  const db = openDb();
  let orders, items, stats;
  try {
    orders = listOrders(db, "buco");
    items = listItems(db, "buco", { includeUnavailable: true });
    stats = shopStats(db, "buco");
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
        <nav>
          {TABS.map(([key, label]) => <Link key={key} href={`/demo/buco/manage?tab=${key}`} aria-current={tab === key ? "page" : undefined}>{label}</Link>)}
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
                  <thead><tr><th></th><th>Item</th><th>Section</th><th>Price (₹)</th><th>Price is</th><th>On the menu</th></tr></thead>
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
