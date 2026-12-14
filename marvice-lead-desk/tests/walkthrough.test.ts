import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addToCart, advance, cartCount, myOrder, parseState, placeOrder, sampleState, setLineQty, TABLE } from "@/lib/walkthrough";

const NOW = 1_800_000_000_000;

describe("BuCo. walkthrough sample state", () => {
  it("starts with an empty cart and one example order for the staff view", () => {
    const state = sampleState(NOW);
    expect(state.cart).toEqual([]);
    expect(state.orders).toHaveLength(1);
    expect(state.orders[0]).toMatchObject({ example: true, status: "NEW" });
    expect(myOrder(state)).toBeNull();
  });

  it("keeps only modifiers offered for the item and merges the same choice", () => {
    let state = addToCart(sampleState(NOW), "brekkie-bun", ["Extra bacon", "Gold leaf"], 1);
    state = addToCart(state, "brekkie-bun", ["Extra bacon"], 2);
    state = addToCart(state, "brekkie-bun", [], 1);
    state = addToCart(state, "not-on-the-menu", [], 1);
    expect(state.cart).toEqual([
      { itemId: "brekkie-bun", name: "buco. Brekkie Bun", modifiers: ["Extra bacon"], qty: 3 },
      { itemId: "brekkie-bun", name: "buco. Brekkie Bun", modifiers: [], qty: 1 },
    ]);
    expect(cartCount(state)).toBe(4);
  });

  it("changes and removes cart lines, within 1 to 9", () => {
    let state = addToCart(sampleState(NOW), "toastu", [], 50);
    expect(state.cart[0]?.qty).toBe(9);
    state = setLineQty(state, 0, 2);
    expect(state.cart[0]?.qty).toBe(2);
    expect(setLineQty(state, 0, 0).cart).toEqual([]);
  });

  it("places one order for Table 07 with its modifiers and empties the cart", () => {
    const empty = sampleState(NOW);
    expect(placeOrder(empty, NOW)).toBe(empty);
    const state = placeOrder(addToCart(empty, "filter-kaapi", ["Less sugar"], 2), NOW);
    expect(state.cart).toEqual([]);
    expect(state.orders).toHaveLength(2);
    expect(myOrder(state)).toMatchObject({ table: TABLE, status: "NEW", placedAt: NOW, lines: [{ name: "Filter Kaapi", modifiers: ["Less sugar"], qty: 2 }] });
  });

  it("moves an order Acknowledged, Preparing, Ready and records the first acknowledgement", () => {
    let state = placeOrder(addToCart(sampleState(NOW), "toastu", [], 1), NOW);
    const id = myOrder(state)!.id;
    state = advance(state, id, NOW + 40_000);
    expect(myOrder(state)).toMatchObject({ status: "ACKNOWLEDGED", acknowledgedAt: NOW + 40_000 });
    state = advance(state, id, NOW + 90_000);
    state = advance(state, id, NOW + 200_000);
    state = advance(state, id, NOW + 300_000);
    expect(myOrder(state)).toMatchObject({ status: "READY", acknowledgedAt: NOW + 40_000 });
    expect(state.orders[0]?.status).toBe("NEW");
  });

  it("reads saved state back and ignores anything else", () => {
    const state = placeOrder(addToCart(sampleState(NOW), "toastu", ["Cut in half"], 1), NOW);
    expect(parseState(JSON.stringify(state))).toEqual(state);
    for (const bad of ["", "not json", "null", '{"version":2,"cart":[],"orders":[]}', '{"version":1,"cart":[{"name":1}],"orders":[]}', '{"version":1,"cart":[],"orders":[{"id":"#1","status":"PAID"}]}']) {
      expect(parseState(bad)).toBeNull();
    }
  });

  it("has no route to the database, the server or the network", () => {
    for (const file of ["src/lib/walkthrough.ts", "src/app/demo/buco/walkthrough/Walkthrough.tsx", "src/app/demo/buco/walkthrough/page.tsx"]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|"use server"|server-only|@\/lib\/(shop|db|send)|\.\/actions|<form/);
    }
  });
});
