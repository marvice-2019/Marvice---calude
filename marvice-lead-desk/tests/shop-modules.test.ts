import { describe, expect, it } from "vitest";
import { addSampleOrders, advanceOrder, completeDemoPayment, createOrder, getOrder, listItems, resetShop, SAMPLE_OUTLET, servedAt, setItem } from "../src/lib/shop";
import { advancePreorder, createPreorder, getPreorder, guests, indiaDate, listPreorders, orderMessage, rateOrder, ratingRoute, reports } from "../src/lib/shop-modules";
import { testDb } from "./helpers";

const SHOP = "buco";
const base = { name: "Asha", mode: "DINE_IN" as const, table: 4, method: "COUNTER" as const };
const NOON = new Date("2026-12-14T06:30:00Z"); // 12:00 in India

describe("ordering demo modules", () => {
  it("keeps only the options offered for an item, and the kitchen sees them", () => {
    const db = testDb();
    const bun = listItems(db, SHOP).find((i) => i.name === "buco. Brekkie Bun")!;
    expect(bun.modifiers).toEqual(["Extra bacon", "No egg"]);
    const made = createOrder(db, SHOP, { ...base, items: [{ id: bun.id, qty: 1, modifiers: ["Extra bacon", "Free dessert"] }] });
    if (!made.ok) throw new Error(made.error);
    expect(getOrder(db, SHOP, made.code)!.lines[0]!.modifiers).toEqual(["Extra bacon"]);
    setItem(db, SHOP, bun.id, { modifiers: " Toasted, Toasted , , No butter " });
    expect(listItems(db, SHOP).find((i) => i.id === bun.id)!.modifiers).toEqual(["Toasted", "No butter"]);
  });

  it("refuses an item outside its serving hours and accepts it inside them", () => {
    const db = testDb();
    const [item] = listItems(db, SHOP);
    expect(setItem(db, SHOP, item!.id, { serveFrom: "12:00", serveUntil: "08:00" }).ok).toBe(false);
    expect(setItem(db, SHOP, item!.id, { serveFrom: "08:00", serveUntil: "11:30" }).ok).toBe(true);
    const timed = listItems(db, SHOP)[0]!;
    expect([servedAt(timed, "07:59"), servedAt(timed, "08:00"), servedAt(timed, "11:30")]).toEqual([false, true, false]);
    expect(createOrder(db, SHOP, { ...base, items: [{ id: timed.id, qty: 1 }] }, NOON).ok).toBe(false);
    expect(createOrder(db, SHOP, { ...base, items: [{ id: timed.id, qty: 1 }] }, new Date("2026-12-14T03:30:00Z")).ok).toBe(true);
    setItem(db, SHOP, item!.id, { serveFrom: "", serveUntil: "" });
    expect(createOrder(db, SHOP, { ...base, items: [{ id: timed.id, qty: 1 }] }, NOON).ok).toBe(true);
  });

  it("books a bakehouse preorder with a half advance and walks it to collected", () => {
    const db = testDb();
    const items = listItems(db, SHOP);
    const bake = items.find((i) => i.category === "Bakehouse")!;
    const breakfast = items.find((i) => i.category === "Breakfast")!;
    const ask = { name: "Ravi", itemId: bake.id, qty: 6, date: indiaDate(NOON, 2) };
    expect(createPreorder(db, SHOP, { ...ask, itemId: breakfast.id }, NOON).ok).toBe(false);
    expect(createPreorder(db, SHOP, { ...ask, date: indiaDate(NOON, 0) }, NOON).ok).toBe(false);
    expect(createPreorder(db, SHOP, { ...ask, date: indiaDate(NOON, 45) }, NOON).ok).toBe(false);
    expect(createPreorder(db, SHOP, { ...ask, qty: 0 }, NOON).ok).toBe(false);
    const made = createPreorder(db, SHOP, ask, NOON);
    if (!made.ok) throw new Error(made.error);
    const booked = getPreorder(db, SHOP, made.code)!;
    expect(booked).toMatchObject({ itemName: bake.name, qty: 6, totalPaise: 6 * bake.pricePaise, advancePaise: 3 * bake.pricePaise, status: "BOOKED" });
    advancePreorder(db, SHOP, booked.id);
    advancePreorder(db, SHOP, booked.id);
    expect(listPreorders(db, SHOP)[0]!.status).toBe("COLLECTED");
    expect(advancePreorder(db, SHOP, booked.id).ok).toBe(false);
  });

  it("takes one rating, only after the order is ready, and routes low ratings to the manager", () => {
    const db = testDb();
    const [item] = listItems(db, SHOP);
    const made = createOrder(db, SHOP, { ...base, method: "UPI", items: [{ id: item!.id, qty: 1 }] });
    if (!made.ok) throw new Error(made.error);
    completeDemoPayment(db, SHOP, made.code, true);
    expect(rateOrder(db, SHOP, made.code, 5).ok).toBe(false);
    const id = getOrder(db, SHOP, made.code)!.id;
    advanceOrder(db, SHOP, id, "PREPARING");
    expect(getOrder(db, SHOP, made.code)!.preparingAt).not.toBeNull();
    advanceOrder(db, SHOP, id, "READY");
    expect(rateOrder(db, SHOP, made.code, 9).ok).toBe(false);
    expect(rateOrder(db, SHOP, made.code, 2).ok).toBe(true);
    expect(rateOrder(db, SHOP, made.code, 5).ok).toBe(false);
    expect([ratingRoute(2), ratingRoute(3), ratingRoute(4)]).toEqual(["MANAGER", "MANAGER", "PUBLIC_REVIEW"]);
    expect(reports(db, SHOP).ratings).toEqual({ count: 1, average: 2, forManager: 1 });
  });

  it("reports sample orders by hour, dish, table and outlet, and groups guests by name", () => {
    const db = testDb();
    addSampleOrders(db, SHOP);
    const r = reports(db, SHOP);
    const total = (rows: { orders: number }[]) => rows.reduce((n, row) => n + row.orders, 0);
    expect(total(r.byHour)).toBe(12);
    expect(total(r.byOutlet)).toBe(12);
    expect(r.byOutlet.map((o) => o.outlet)).toEqual(["Bengaluru", SAMPLE_OUTLET]);
    expect(r.byDish.length).toBeGreaterThan(0);
    expect(r.pickupSeconds).toBeGreaterThan(0);
    const list = guests(db, SHOP);
    expect(list).toHaveLength(6);
    expect(list.every((g) => g.visits === 2 && g.sample)).toBe(true);
  });

  it("writes the guest update for each step and nothing for an unpaid order", () => {
    const order = { customerName: "Asha", code: "abc123ffff", mode: "DINE_IN" as const, tableNo: 4 };
    expect(orderMessage(order, "READY")).toBe("Order ABC123 is ready and on its way to table 4.");
    expect(orderMessage({ ...order, mode: "PICKUP", tableNo: null }, "READY")).toBe("Order ABC123 is ready at the pickup counter.");
    expect(orderMessage(order, "AWAITING_PAYMENT")).toBeNull();
  });

  it("reset restores the sample options and removes preorders", () => {
    const db = testDb();
    const bake = listItems(db, SHOP).find((i) => i.category === "Bakehouse")!;
    createPreorder(db, SHOP, { name: "Ravi", itemId: bake.id, qty: 1, date: indiaDate(NOON, 2) }, NOON);
    resetShop(db, SHOP);
    expect(listPreorders(db, SHOP)).toEqual([]);
    expect(listItems(db, SHOP).find((i) => i.name === "Toastu")!.modifiers).toEqual(["Cut in half"]);
  });
});
