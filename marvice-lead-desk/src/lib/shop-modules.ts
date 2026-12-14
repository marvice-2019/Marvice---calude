import { randomBytes } from "node:crypto";
import type { Db } from "./db";
import type { Result } from "./evidence";
import { listItems, type Order, type OrderStatus } from "./shop";

/**
 * Further modules of the ordering demo: preorders, feedback, reports, the guest list and message previews.
 * Still a demo: no money moves, no message is sent, and no phone number is stored.
 */

export type PreorderStatus = "BOOKED" | "READY" | "COLLECTED";
export interface Preorder { id: number; code: string; customerName: string; itemName: string; qty: number; pickupDate: string; totalPaise: number; advancePaise: number; status: PreorderStatus; createdAt: string }
export const PREORDER_LABEL: Record<PreorderStatus, string> = { BOOKED: "Booked", READY: "Ready to collect", COLLECTED: "Collected" };
const PREORDER_NEXT: Partial<Record<PreorderStatus, PreorderStatus>> = { BOOKED: "READY", READY: "COLLECTED" };
export const nextPreorderStep = (status: PreorderStatus): PreorderStatus | undefined => PREORDER_NEXT[status];
export const PREORDER_CATEGORY = "Bakehouse";
export const PREORDER_MAX_DAYS = 30;
const MAX_PREORDERS_PER_HOUR = 30;

/** Today's date in India as YYYY-MM-DD, moved by a number of days. */
export const indiaDate = (now: Date, addDays = 0): string =>
  new Date(now.getTime() + addDays * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toPreorder = (r: any): Preorder => ({
  id: r.id, code: r.code, customerName: r.customer_name, itemName: r.item_name, qty: r.qty, pickupDate: r.pickup_date,
  totalPaise: r.total_paise, advancePaise: r.advance_paise, status: r.status, createdAt: r.created_at,
});

/** Books a bakehouse item for a later day. The price comes from the menu; the advance is half, and is only simulated. */
export function createPreorder(db: Db, shop: string, input: { name: string; itemId: number; qty: number; date: string }, now: Date = new Date()): Result<{ code: string }> {
  const name = input.name.trim().slice(0, 40);
  if (!name) return { ok: false, error: "Please add a name for the preorder." };
  const item = listItems(db, shop).find((i) => i.id === input.itemId && i.category === PREORDER_CATEGORY);
  if (!item) return { ok: false, error: "Choose an item from the bakehouse list." };
  if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > 20) return { ok: false, error: "Order between 1 and 20." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < indiaDate(now, 1) || input.date > indiaDate(now, PREORDER_MAX_DAYS)) {
    return { ok: false, error: `Choose a pickup date from tomorrow up to ${PREORDER_MAX_DAYS} days ahead.` };
  }
  db.prepare("DELETE FROM shop_preorders WHERE shop = ? AND pickup_date < ?").run(shop, indiaDate(now, -7));
  const recent = db.prepare("SELECT count(*) AS n FROM shop_preorders WHERE shop = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").get(shop) as { n: number };
  if (recent.n >= MAX_PREORDERS_PER_HOUR) return { ok: false, error: "The demo is busy right now. Please try again in a little while." };
  const total = item.pricePaise * input.qty;
  const code = randomBytes(5).toString("hex");
  db.prepare("INSERT INTO shop_preorders (shop, code, customer_name, item_name, qty, pickup_date, total_paise, advance_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(shop, code, name, item.name, input.qty, input.date, total, Math.round(total / 2));
  return { ok: true, code };
}

export function getPreorder(db: Db, shop: string, code: string): Preorder | undefined {
  const row = db.prepare("SELECT * FROM shop_preorders WHERE shop = ? AND code = ?").get(shop, code);
  return row ? toPreorder(row) : undefined;
}
export function listPreorders(db: Db, shop: string): Preorder[] {
  return db.prepare("SELECT * FROM shop_preorders WHERE shop = ? ORDER BY pickup_date, id LIMIT 200").all(shop).map(toPreorder);
}
export function advancePreorder(db: Db, shop: string, id: number): Result {
  const row = db.prepare("SELECT status FROM shop_preorders WHERE id = ? AND shop = ?").get(id, shop) as { status: PreorderStatus } | undefined;
  const next = row && PREORDER_NEXT[row.status];
  if (!next) return { ok: false, error: "This preorder cannot move further." };
  db.prepare("UPDATE shop_preorders SET status = ? WHERE id = ?").run(next, id);
  return { ok: true };
}

/** One rating per order, and only once the order is ready or completed. */
export function rateOrder(db: Db, shop: string, code: string, rating: number): Result {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: "Choose 1 to 5." };
  const done = db.prepare("UPDATE shop_orders SET rating = ? WHERE shop = ? AND code = ? AND rating IS NULL AND status IN ('READY', 'COMPLETED')").run(rating, shop, code);
  return done.changes ? { ok: true } : { ok: false, error: "This order cannot be rated now." };
}
/** Where a rating would go in a live build: happy guests to the public review page, the rest to the manager. */
export const ratingRoute = (rating: number): "PUBLIC_REVIEW" | "MANAGER" => (rating >= 4 ? "PUBLIC_REVIEW" : "MANAGER");

export interface Reports {
  byHour: { hour: string; orders: number; salesPaise: number }[];
  byDish: { name: string; qty: number; salesPaise: number }[];
  byTable: { table: string; orders: number; salesPaise: number }[];
  byOutlet: { outlet: string; orders: number; salesPaise: number }[];
  pickupSeconds: number | null;
  ratings: { count: number; average: number | null; forManager: number };
}

/** Counts orders that reached the kitchen. Hours are India time. */
export function reports(db: Db, shop: string): Reports {
  const counted = "o.shop = ? AND o.status IN ('NEW','PREPARING','READY','COMPLETED')";
  const all = <T>(sql: string) => db.prepare(sql).all(shop) as T[];
  const group = (expr: string, as: string, order: string) =>
    `SELECT ${expr} AS ${as}, count(*) AS orders, sum(o.total_paise) AS salesPaise FROM shop_orders o WHERE ${counted} GROUP BY 1 ORDER BY ${order}`;
  const pickup = db.prepare(`SELECT avg((julianday(o.preparing_at) - julianday(o.created_at)) * 86400) AS s FROM shop_orders o WHERE ${counted} AND o.preparing_at IS NOT NULL`).get(shop) as { s: number | null };
  const ratings = db.prepare("SELECT count(rating) AS count, avg(rating) AS average, coalesce(sum(rating <= 3), 0) AS forManager FROM shop_orders o WHERE o.shop = ?").get(shop) as Reports["ratings"];
  return {
    byHour: all(group("strftime('%H:00', o.created_at, '+330 minutes')", "hour", "1")),
    byDish: all(`SELECT l.name, sum(l.qty) AS qty, sum(l.qty * l.price_paise) AS salesPaise FROM shop_order_lines l JOIN shop_orders o ON o.id = l.order_id WHERE ${counted} GROUP BY l.name ORDER BY qty DESC, l.name LIMIT 8`),
    byTable: all(group("CASE WHEN o.table_no IS NULL THEN 'Pick up' ELSE 'Table ' || o.table_no END", "\"table\"", "orders DESC, 1 LIMIT 10")),
    byOutlet: all(group("o.outlet", "outlet", "1")),
    pickupSeconds: pickup.s === null ? null : Math.round(pickup.s),
    ratings: { count: ratings.count, average: ratings.average === null ? null : Math.round(ratings.average * 10) / 10, forManager: ratings.forManager },
  };
}

export interface Guest { name: string; visits: number; spendPaise: number; lastAt: string; sample: boolean }
/** Guests are grouped by the name on the order. A live build would key them by an opted-in phone number; the demo stores none. */
export function guests(db: Db, shop: string): Guest[] {
  return db.prepare(
    `SELECT customer_name AS name, count(*) AS visits, sum(total_paise) AS spendPaise, max(created_at) AS lastAt, min(sample) AS sample
     FROM shop_orders WHERE shop = ? AND status IN ('NEW','PREPARING','READY','COMPLETED') GROUP BY lower(customer_name) ORDER BY visits DESC, spendPaise DESC LIMIT 100`,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ).all(shop).map((r: any) => ({ ...r, sample: !!r.sample }));
}

/** The WhatsApp update a guest would get at each step in a live build. The demo only shows it. */
export function orderMessage(order: Pick<Order, "customerName" | "code" | "mode" | "tableNo">, status: OrderStatus): string | null {
  const ref = order.code.slice(0, 6).toUpperCase();
  const where = order.mode === "DINE_IN" ? `table ${order.tableNo ?? ""}`.trim() : "the pickup counter";
  switch (status) {
    case "NEW": return `Hi ${order.customerName}, buco. has your order ${ref}. We'll message you when it's ready.`;
    case "PREPARING": return `Order ${ref} is being prepared now.`;
    case "READY": return order.mode === "DINE_IN" ? `Order ${ref} is ready and on its way to ${where}.` : `Order ${ref} is ready at ${where}.`;
    case "COMPLETED": return `Thanks for visiting buco., ${order.customerName}. How was it? Reply with a rating from 1 to 5.`;
    default: return null;
  }
}
