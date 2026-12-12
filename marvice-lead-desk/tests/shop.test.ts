import { describe, expect, it } from "vitest";
import { advanceOrder, completeDemoPayment, createOrder, getOrder, importMenu, listItems, listOrders, resetShop, setItem, shopStats } from "../src/lib/shop";
import { testDb } from "./helpers";

const SHOP = "buco";
const base = { name: "Asha", mode: "DINE_IN" as const, table: 4, method: "UPI" as const };

describe("ordering demo", () => {
  it("prices an order from the menu, never from what the browser sends", () => {
    const db = testDb();
    const [bun, toast] = listItems(db, SHOP);
    const made = createOrder(db, SHOP, { ...base, items: [{ id: bun!.id, qty: 2 }, { id: toast!.id, qty: 1 }] });
    if (!made.ok) throw new Error(made.error);
    const order = getOrder(db, SHOP, made.code)!;
    expect(order.totalPaise).toBe(2 * bun!.pricePaise + toast!.pricePaise);
    expect(order.lines.map((l) => l.qty)).toEqual([2, 1]);
    expect(order.status).toBe("AWAITING_PAYMENT");
  });

  it("refuses an empty basket, an unknown or switched-off item and a silly quantity", () => {
    const db = testDb();
    const [bun] = listItems(db, SHOP);
    expect(createOrder(db, SHOP, { ...base, items: [] }).ok).toBe(false);
    expect(createOrder(db, SHOP, { ...base, items: [{ id: 99999, qty: 1 }] }).ok).toBe(false);
    expect(createOrder(db, SHOP, { ...base, items: [{ id: bun!.id, qty: 500 }] }).ok).toBe(false);
    expect(createOrder(db, SHOP, { ...base, name: " ", items: [{ id: bun!.id, qty: 1 }] }).ok).toBe(false);
    setItem(db, SHOP, bun!.id, { available: false });
    expect(createOrder(db, SHOP, { ...base, items: [{ id: bun!.id, qty: 1 }] }).ok).toBe(false);
    expect(listItems(db, SHOP).some((i) => i.id === bun!.id)).toBe(false);
  });

  it("sends an order to the kitchen only after the demo payment passes, and lets a failed one be retried", () => {
    const db = testDb();
    const [bun] = listItems(db, SHOP);
    const made = createOrder(db, SHOP, { ...base, items: [{ id: bun!.id, qty: 1 }] });
    if (!made.ok) throw new Error(made.error);
    completeDemoPayment(db, SHOP, made.code, false);
    expect(getOrder(db, SHOP, made.code)).toMatchObject({ status: "AWAITING_PAYMENT", paymentStatus: "FAILED" });
    completeDemoPayment(db, SHOP, made.code, true);
    expect(getOrder(db, SHOP, made.code)).toMatchObject({ status: "NEW", paymentStatus: "PAID_DEMO" });
    completeDemoPayment(db, SHOP, made.code, false);
    expect(getOrder(db, SHOP, made.code)).toMatchObject({ paymentStatus: "PAID_DEMO" });
  });

  it("puts a pay-at-counter order straight in the kitchen queue and moves it one step at a time", () => {
    const db = testDb();
    const [bun] = listItems(db, SHOP);
    const made = createOrder(db, SHOP, { ...base, method: "COUNTER", items: [{ id: bun!.id, qty: 1 }] });
    if (!made.ok) throw new Error(made.error);
    const order = getOrder(db, SHOP, made.code)!;
    expect(order).toMatchObject({ status: "NEW", paymentStatus: "PAY_AT_COUNTER" });
    expect(advanceOrder(db, SHOP, order.id, "READY").ok).toBe(false);
    expect(advanceOrder(db, SHOP, order.id, "PREPARING").ok).toBe(true);
    expect(advanceOrder(db, SHOP, order.id, "READY").ok).toBe(true);
    expect(advanceOrder(db, SHOP, order.id, "CANCELLED").ok).toBe(false);
    expect(advanceOrder(db, SHOP, order.id, "COMPLETED").ok).toBe(true);
    expect(shopStats(db, SHOP)).toMatchObject({ orders: 1, revenuePaise: bun!.pricePaise });
  });

  it("bulk-updates the menu: changes prices by name, adds new items, and rejects bad rows", () => {
    const db = testDb();
    const before = listItems(db, SHOP).length;
    const summary = importMenu(db, SHOP, [
      { name: "Toastu", category: "Breakfast", price: "320", photo: "" },
      { name: "Filter Kaapi", category: "Drinks", price: "90.50", photo: "kaapi.jpg" },
      { name: "No Price", category: "Drinks", price: "", photo: "" },
      { name: "", category: "Drinks", price: "100", photo: "" },
    ], new Set(["kaapi.jpg"]));
    expect(summary).toEqual({ added: 1, updated: 1, rejected: 2 });
    const items = listItems(db, SHOP);
    expect(items.length).toBe(before + 1);
    expect(items.find((i) => i.name === "Toastu")).toMatchObject({ pricePaise: 32000, priceSource: "owner" });
    expect(items.find((i) => i.name === "Filter Kaapi")).toMatchObject({ pricePaise: 9050, photo: "/demo/buco/photo/kaapi.jpg" });
  });

  it("resets an open demo to the original menu with no orders", () => {
    const db = testDb();
    const original = listItems(db, SHOP).map((i) => [i.name, i.pricePaise, i.priceSource]);
    importMenu(db, SHOP, [{ name: "Toastu", category: "Breakfast", price: "999", photo: "" }, { name: "Graffiti", category: "X", price: "1", photo: "" }], new Set());
    setItem(db, SHOP, listItems(db, SHOP)[0]!.id, { available: false });
    createOrder(db, SHOP, { ...base, method: "COUNTER", items: [{ id: listItems(db, SHOP)[0]!.id, qty: 1 }] });
    resetShop(db, SHOP);
    expect(listItems(db, SHOP).map((i) => [i.name, i.pricePaise, i.priceSource])).toEqual(original);
    expect(listOrders(db, SHOP)).toEqual([]);
  });

  it("marks only the price read from BuCo.'s menu as real", () => {
    const db = testDb();
    const real = listItems(db, SHOP).filter((i) => i.priceSource === "menu").map((i) => i.name);
    expect(real).toEqual(["buco. Brekkie Bun"]);
  });
});

describe("menu photo uploads", () => {
  it("accepts only plain image file names, so a name cannot point outside the upload folder", async () => {
    const { safePhotoName } = await import("../src/lib/shop-photos");
    expect(safePhotoName("Kaapi-01.JPG")).toEqual({ name: "kaapi-01.jpg", ext: "jpg" });
    for (const bad of ["../other.jpg", "a/b.jpg", "..jpg", "shell.php", "photo.svg", "x.jpg.exe", ""]) expect(safePhotoName(bad)).toBeNull();
  });
});
