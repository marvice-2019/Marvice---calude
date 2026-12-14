import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Db } from "./db";
import type { Result } from "./evidence";

/**
 * Ordering demo for a concept site. No real money moves anywhere in this file:
 * "payment" is a simulated step, and PAID_DEMO only means that step was passed.
 */

export type PriceSource = "menu" | "sample" | "owner";
export interface ShopItem { id: number; name: string; category: string; pricePaise: number; priceSource: PriceSource; photo: string | null; available: boolean; modifiers: string[]; serveFrom: string | null; serveUntil: string | null }
export type OrderStatus = "AWAITING_PAYMENT" | "NEW" | "PREPARING" | "READY" | "COMPLETED" | "CANCELLED";
export type PaymentStatus = "PENDING" | "PAID_DEMO" | "FAILED" | "PAY_AT_COUNTER";
export type PaymentMethod = "UPI" | "CARD" | "COUNTER";
export type OrderMode = "DINE_IN" | "PICKUP";
export interface OrderLine { name: string; qty: number; pricePaise: number; modifiers: string[] }
export interface Order {
  id: number; code: string; customerName: string; mode: OrderMode; tableNo: number | null; totalPaise: number;
  paymentMethod: PaymentMethod; paymentStatus: PaymentStatus; status: OrderStatus; sample: boolean; createdAt: string; preparingAt: string | null; outlet: string; rating: number | null; lines: OrderLine[];
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  AWAITING_PAYMENT: "Awaiting payment", NEW: "New", PREPARING: "Preparing", READY: "Ready", COMPLETED: "Completed", CANCELLED: "Cancelled",
};
/** The steps a customer sees on the tracking page, in order. */
export const KITCHEN_STEPS: OrderStatus[] = ["NEW", "PREPARING", "READY", "COMPLETED"];
const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  NEW: ["PREPARING", "CANCELLED"], PREPARING: ["READY", "CANCELLED"], READY: ["COMPLETED"],
};

export const rupees = (paise: number): string => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const MAX_LINES = 30;
const MAX_QTY = 20;
const MAX_ORDERS_PER_HOUR = 60;
const KEEP_DAYS = 7;

const split = (joined: string): string[] => (joined ? joined.split("|") : []);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The clock in India, as HH:MM. Serving hours are compared against it. */
export const indiaTime = (now: Date = new Date()): string => now.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
/** True when the item has no serving hours, or the time falls inside them. */
export const servedAt = (item: Pick<ShopItem, "serveFrom" | "serveUntil">, time: string): boolean =>
  !item.serveFrom || !item.serveUntil || (time >= item.serveFrom && time < item.serveUntil);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toItem = (r: any): ShopItem => ({ id: r.id, name: r.name, category: r.category, pricePaise: r.price_paise, priceSource: r.price_source, photo: r.photo, available: !!r.available,
  modifiers: split(r.modifiers), serveFrom: r.serve_from, serveUntil: r.serve_until });

export function listItems(db: Db, shop: string, opts: { includeUnavailable?: boolean } = {}): ShopItem[] {
  return db.prepare(`SELECT * FROM shop_items WHERE shop = ? ${opts.includeUnavailable ? "" : "AND available = 1"} ORDER BY sort, id`).all(shop).map(toItem);
}

export function setItem(db: Db, shop: string, id: number, change: { available?: boolean; pricePaise?: number; modifiers?: string; serveFrom?: string; serveUntil?: string }): Result {
  if (change.pricePaise !== undefined) {
    if (!Number.isInteger(change.pricePaise) || change.pricePaise <= 0 || change.pricePaise > 10_000_00) return { ok: false, error: "Enter a price between ₹1 and ₹10,000." };
    db.prepare("UPDATE shop_items SET price_paise = ?, price_source = 'owner' WHERE id = ? AND shop = ?").run(change.pricePaise, id, shop);
  }
  if (change.available !== undefined) db.prepare("UPDATE shop_items SET available = ? WHERE id = ? AND shop = ?").run(change.available ? 1 : 0, id, shop);
  if (change.modifiers !== undefined) {
    const list = [...new Set(change.modifiers.split(/[,|]/).map((m) => m.trim().slice(0, 30)).filter(Boolean))].slice(0, 6);
    db.prepare("UPDATE shop_items SET modifiers = ? WHERE id = ? AND shop = ?").run(list.join("|"), id, shop);
  }
  if (change.serveFrom !== undefined || change.serveUntil !== undefined) {
    const from = change.serveFrom ?? "", until = change.serveUntil ?? "";
    if (!from && !until) db.prepare("UPDATE shop_items SET serve_from = NULL, serve_until = NULL WHERE id = ? AND shop = ?").run(id, shop);
    else if (!HHMM.test(from) || !HHMM.test(until) || from >= until) return { ok: false, error: "Give both serving times, with the start before the end, or leave both empty." };
    else db.prepare("UPDATE shop_items SET serve_from = ?, serve_until = ? WHERE id = ? AND shop = ?").run(from, until, id, shop);
  }
  return { ok: true };
}

export interface OrderInput { name: string; mode: OrderMode; table: number | null; method: PaymentMethod; items: { id: number; qty: number; modifiers?: string[] }[] }

/** Creates an order. Prices and names come from the menu table; the browser only says which items and how many. */
export function createOrder(db: Db, shop: string, input: OrderInput, now: Date = new Date()): Result<{ code: string }> {
  const name = input.name.trim().slice(0, 40);
  if (!name) return { ok: false, error: "Please add a name for the order." };
  if (!["DINE_IN", "PICKUP"].includes(input.mode)) return { ok: false, error: "Choose dine-in or pickup." };
  if (!["UPI", "CARD", "COUNTER"].includes(input.method)) return { ok: false, error: "Choose how to pay." };
  const table = input.mode === "DINE_IN" && input.table && Number.isInteger(input.table) && input.table > 0 && input.table <= 200 ? input.table : null;
  if (!input.items.length) return { ok: false, error: "Your basket is empty." };
  if (input.items.length > MAX_LINES) return { ok: false, error: "That basket is too large for one order." };

  const menu = new Map(listItems(db, shop).map((i) => [i.id, i]));
  const lines: (OrderLine & { itemId: number })[] = [];
  const time = indiaTime(now);
  for (const { id, qty, modifiers } of input.items) {
    const item = menu.get(id);
    if (!item) return { ok: false, error: "An item in your basket is no longer available. Please review it." };
    if (!servedAt(item, time)) return { ok: false, error: `${item.name} is served from ${item.serveFrom} to ${item.serveUntil}. Please remove it.` };
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { ok: false, error: `Order between 1 and ${MAX_QTY} of each item.` };
    lines.push({ itemId: item.id, name: item.name, qty, pricePaise: item.pricePaise, modifiers: item.modifiers.filter((m) => modifiers?.includes(m)) });
  }
  const total = lines.reduce((sum, l) => sum + l.qty * l.pricePaise, 0);

  // This page is public. Keep the table small and stop a script from filling it.
  db.prepare(`DELETE FROM shop_orders WHERE shop = ? AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-${KEEP_DAYS} days')`).run(shop);
  const recent = db.prepare("SELECT count(*) AS n FROM shop_orders WHERE shop = ? AND sample = 0 AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").get(shop) as { n: number };
  if (recent.n >= MAX_ORDERS_PER_HOUR) return { ok: false, error: "The demo is busy right now. Please try again in a little while." };

  const code = randomBytes(5).toString("hex");
  const counter = input.method === "COUNTER";
  db.transaction(() => {
    const id = db.prepare(
      "INSERT INTO shop_orders (shop, code, customer_name, mode, table_no, total_paise, payment_method, payment_status, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(shop, code, name, input.mode, table, total, input.method, counter ? "PAY_AT_COUNTER" : "PENDING", counter ? "NEW" : "AWAITING_PAYMENT").lastInsertRowid;
    const add = db.prepare("INSERT INTO shop_order_lines (order_id, item_id, name, qty, price_paise, modifiers) VALUES (?, ?, ?, ?, ?, ?)");
    for (const l of lines) add.run(id, l.itemId, l.name, l.qty, l.pricePaise, l.modifiers.join("|"));
  })();
  return { ok: true, code };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toOrder = (db: Db, r: any): Order => ({
  id: r.id, code: r.code, customerName: r.customer_name, mode: r.mode, tableNo: r.table_no, totalPaise: r.total_paise,
  paymentMethod: r.payment_method, paymentStatus: r.payment_status, status: r.status, sample: !!r.sample, createdAt: r.created_at,
  preparingAt: r.preparing_at, outlet: r.outlet, rating: r.rating,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lines: db.prepare("SELECT name, qty, price_paise AS pricePaise, modifiers FROM shop_order_lines WHERE order_id = ? ORDER BY id").all(r.id).map((l: any) => ({ ...l, modifiers: split(l.modifiers) })),
});

export function getOrder(db: Db, shop: string, code: string): Order | undefined {
  const row = db.prepare("SELECT * FROM shop_orders WHERE shop = ? AND code = ?").get(shop, code);
  return row ? toOrder(db, row) : undefined;
}

export function listOrders(db: Db, shop: string): Order[] {
  return db.prepare("SELECT * FROM shop_orders WHERE shop = ? ORDER BY created_at DESC, id DESC LIMIT 200").all(shop).map((r) => toOrder(db, r));
}

/** The simulated payment step. A pass sends the order to the kitchen; a fail leaves it open to retry. */
export function completeDemoPayment(db: Db, shop: string, code: string, passed: boolean): Result {
  const done = db.prepare(
    `UPDATE shop_orders SET payment_status = ?, status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE shop = ? AND code = ? AND status = 'AWAITING_PAYMENT'`,
  ).run(passed ? "PAID_DEMO" : "FAILED", passed ? "NEW" : "AWAITING_PAYMENT", shop, code);
  return done.changes ? { ok: true } : { ok: false, error: "This order is not waiting for payment." };
}

export function advanceOrder(db: Db, shop: string, id: number, to: OrderStatus): Result {
  const row = db.prepare("SELECT status FROM shop_orders WHERE id = ? AND shop = ?").get(id, shop) as { status: OrderStatus } | undefined;
  if (!row) return { ok: false, error: "Order not found." };
  if (!NEXT[row.status]?.includes(to)) return { ok: false, error: `An order that is ${STATUS_LABEL[row.status].toLowerCase()} cannot move to ${STATUS_LABEL[to].toLowerCase()}.` };
  db.prepare(
    `UPDATE shop_orders SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
       preparing_at = CASE WHEN ? = 'PREPARING' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE preparing_at END WHERE id = ?`,
  ).run(to, to, id);
  return { ok: true };
}

export const nextSteps = (status: OrderStatus): OrderStatus[] => NEXT[status] ?? [];

export interface ShopStats { orders: number; revenuePaise: number; averagePaise: number; open: number; topItems: { name: string; qty: number }[]; sampleOrders: number }

/** Counts orders that reached the kitchen. Cancelled and unpaid orders are left out. */
export function shopStats(db: Db, shop: string): ShopStats {
  const counted = "shop = ? AND status IN ('NEW','PREPARING','READY','COMPLETED')";
  const t = db.prepare(`SELECT count(*) AS orders, coalesce(sum(total_paise), 0) AS revenue, coalesce(sum(sample), 0) AS sample FROM shop_orders WHERE ${counted}`)
    .get(shop) as { orders: number; revenue: number; sample: number };
  const open = db.prepare("SELECT count(*) AS n FROM shop_orders WHERE shop = ? AND status IN ('NEW','PREPARING','READY')").get(shop) as { n: number };
  const topItems = db.prepare(
    `SELECT l.name, sum(l.qty) AS qty FROM shop_order_lines l JOIN shop_orders o ON o.id = l.order_id
     WHERE o.${counted} GROUP BY l.name ORDER BY qty DESC, l.name LIMIT 5`,
  ).all(shop) as { name: string; qty: number }[];
  return { orders: t.orders, revenuePaise: t.revenue, averagePaise: t.orders ? Math.round(t.revenue / t.orders / 100) * 100 : 0, open: open.n, topItems, sampleOrders: t.sample };
}

export interface MenuRow { name: string; category: string; price: string; photo: string }
export interface MenuImportSummary { added: number; updated: number; rejected: number }

/**
 * Bulk menu update from a sheet. A row matches an existing item by name; otherwise it is added.
 * `photos` holds the file names uploaded with the sheet; a row may name one of them.
 */
export function importMenu(db: Db, shop: string, rows: MenuRow[], photos: Set<string>): MenuImportSummary {
  const summary: MenuImportSummary = { added: 0, updated: 0, rejected: 0 };
  const find = db.prepare("SELECT id FROM shop_items WHERE shop = ? AND lower(name) = lower(?)");
  const nextSort = db.prepare("SELECT coalesce(max(sort), 0) + 1 AS n FROM shop_items WHERE shop = ?");
  db.transaction(() => {
    for (const row of rows) {
      const name = row.name.trim().slice(0, 80);
      const pricePaise = Math.round(Number(row.price.replace(/[₹,\s]/g, "")) * 100);
      if (!name || !Number.isFinite(pricePaise) || pricePaise <= 0 || pricePaise > 10_000_00) { summary.rejected++; continue; }
      const category = row.category.trim().slice(0, 40) || "Menu";
      const photo = row.photo.trim() && photos.has(row.photo.trim()) ? `/demo/${shop}/photo/${row.photo.trim()}` : null;
      const existing = find.get(shop, name) as { id: number } | undefined;
      if (existing) {
        db.prepare("UPDATE shop_items SET category = ?, price_paise = ?, price_source = 'owner', photo = coalesce(?, photo), available = 1 WHERE id = ?")
          .run(category, pricePaise, photo, existing.id);
        summary.updated++;
      } else {
        db.prepare("INSERT INTO shop_items (shop, name, category, price_paise, price_source, photo, sort) VALUES (?, ?, ?, ?, 'owner', ?, ?)")
          .run(shop, name, category, pricePaise, photo, (nextSort.get(shop) as { n: number }).n);
        summary.added++;
      }
    }
  })();
  return summary;
}

/** A second outlet exists only in sample orders, to show how reports split by outlet. */
export const SAMPLE_OUTLET = "Outlet 2 (sample)";

/** Fills the dashboard with clearly marked sample orders so the brand can see it in use. */
export function addSampleOrders(db: Db, shop: string, count = 12): void {
  const items = listItems(db, shop);
  if (!items.length) return;
  const names = ["Guest A", "Guest B", "Guest C", "Guest D", "Guest E", "Guest F"];
  const statuses: OrderStatus[] = ["COMPLETED", "COMPLETED", "COMPLETED", "READY", "PREPARING", "NEW"];
  db.transaction(() => {
    for (let n = 0; n < count; n++) {
      const first = (n * 3) % items.length;
      const second = (n * 5 + 1) % items.length;
      const picks = [items[first]!, items[second === first ? (second + 1) % items.length : second]!];
      const lines = picks.map((item, i) => ({ item, qty: 1 + ((n + i) % 2) }));
      const total = lines.reduce((sum, l) => sum + l.qty * l.item.pricePaise, 0);
      const counter = n % 4 === 3;
      const status = statuses[n % statuses.length]!;
      // Finished orders are spread over the last two hours; open ones are recent, as they would be on a working day.
      const agoSeconds = status === "COMPLETED" ? n * 9 * 60 + 600 : 120 + (n % 6) * 100;
      const id = db.prepare(
        `INSERT INTO shop_orders (shop, code, customer_name, mode, table_no, total_paise, payment_method, payment_status, status, sample, created_at, outlet, preparing_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now', ?), ?, CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ','now', ?) END)`,
      ).run(shop, randomBytes(5).toString("hex"), names[n % names.length], n % 3 === 0 ? "PICKUP" : "DINE_IN", n % 3 === 0 ? null : 1 + (n % 8), total,
        counter ? "COUNTER" : n % 2 ? "CARD" : "UPI", counter ? "PAY_AT_COUNTER" : "PAID_DEMO", status, `-${agoSeconds} seconds`,
        n % 3 === 2 ? SAMPLE_OUTLET : "Bengaluru", status === "NEW" ? 0 : 1, `-${agoSeconds - 45 - (n % 4) * 20} seconds`).lastInsertRowid;
      const add = db.prepare("INSERT INTO shop_order_lines (order_id, item_id, name, qty, price_paise, modifiers) VALUES (?, ?, ?, ?, ?, ?)");
      for (const l of lines) add.run(id, l.item.id, l.item.name, l.qty, l.item.pricePaise, n % 2 ? (l.item.modifiers[0] ?? "") : "");
    }
  })();
}

export function clearOrders(db: Db, shop: string): void {
  db.prepare("DELETE FROM shop_orders WHERE shop = ?").run(shop);
}

/** Puts a public demo back as it started: the original menu, no orders or preorders. The menu rows come from migrations 004 and 005. */
export function resetShop(db: Db, shop: string): void {
  const read = (name: string, from: string) => {
    const sql = readFileSync(path.join(process.cwd(), "db", "migrations", name), "utf8");
    return sql.slice(sql.indexOf(from));
  };
  const seed = read("004_shop.sql", "INSERT INTO shop_items") + read("005_shop_modules.sql", "UPDATE shop_items");
  db.transaction(() => {
    db.prepare("DELETE FROM shop_orders WHERE shop = ?").run(shop);
    db.prepare("DELETE FROM shop_preorders WHERE shop = ?").run(shop);
    db.prepare("DELETE FROM shop_items WHERE shop = ?").run(shop);
    db.exec(seed);
  })();
}
