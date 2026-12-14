/**
 * Sample state for /demo/buco/walkthrough.
 * Pure functions only: nothing here reads the database, calls the network or imports server code.
 * The page keeps this state in the reviewer's own browser.
 */

export const TABLE = "07";
export const MAX_QTY = 9;

export type Status = "NEW" | "ACKNOWLEDGED" | "PREPARING" | "READY";
export const STEPS: readonly Status[] = ["NEW", "ACKNOWLEDGED", "PREPARING", "READY"];
export const STATUS_LABEL: Record<Status, string> = { NEW: "New", ACKNOWLEDGED: "Acknowledged", PREPARING: "Preparing", READY: "Ready" };
/** The button a staff member presses to move an order on from each status. */
export const NEXT_ACTION: Record<Status, string | null> = { NEW: "Acknowledge", ACKNOWLEDGED: "Mark preparing", PREPARING: "Mark ready", READY: null };

export type MenuItem = { id: string; name: string; kind: "bun" | "pan" | "toast" | "cup"; modifiers: readonly string[] };

/** Dish names as written on BuCo.'s own posts. The modifiers are samples; no prices are shown. */
export const MENU: readonly MenuItem[] = [
  { id: "brekkie-bun", name: "buco. Brekkie Bun", kind: "bun", modifiers: ["Extra bacon", "No egg"] },
  { id: "omelette-kra-pao", name: "Omelette Kra Pao", kind: "pan", modifiers: ["Less spicy", "Extra spicy"] },
  { id: "cheese-podi-pao", name: "Cheese Podi Pao", kind: "bun", modifiers: ["Extra cheese"] },
  { id: "toastu", name: "Toastu", kind: "toast", modifiers: ["Cut in half"] },
  { id: "filter-kaapi", name: "Filter Kaapi", kind: "cup", modifiers: ["Less sugar", "No sugar"] },
];

export type Line = { itemId: string; name: string; modifiers: string[]; qty: number };
export type Order = { id: string; table: string; lines: Line[]; status: Status; placedAt: number; acknowledgedAt: number | null; example: boolean };
export type DemoState = { version: 1; cart: Line[]; orders: Order[] };

/** The starting point and what "Reset demo" restores: an empty cart and one example order so the staff view is never empty. */
export function sampleState(now: number): DemoState {
  return {
    version: 1,
    cart: [],
    orders: [
      {
        id: "#1041",
        table: "04",
        lines: [
          { itemId: "cheese-podi-pao", name: "Cheese Podi Pao", modifiers: ["Extra cheese"], qty: 2 },
          { itemId: "filter-kaapi", name: "Filter Kaapi", modifiers: [], qty: 2 },
        ],
        status: "NEW",
        placedAt: now - 3 * 60_000,
        acknowledgedAt: null,
        example: true,
      },
    ],
  };
}

const clampQty = (qty: number) => Math.min(MAX_QTY, Math.max(1, Math.floor(qty)));
const sameChoice = (line: Line, itemId: string, modifiers: string[]) =>
  line.itemId === itemId && line.modifiers.length === modifiers.length && line.modifiers.every((m) => modifiers.includes(m));

/** Adds an item to the cart. Only modifiers offered for that item are kept; the same choice twice becomes one line. */
export function addToCart(state: DemoState, itemId: string, modifiers: string[], qty: number): DemoState {
  const item = MENU.find((m) => m.id === itemId);
  if (!item) return state;
  const chosen = item.modifiers.filter((m) => modifiers.includes(m));
  const at = state.cart.findIndex((line) => sameChoice(line, itemId, chosen));
  const cart =
    at === -1
      ? [...state.cart, { itemId, name: item.name, modifiers: chosen, qty: clampQty(qty) }]
      : state.cart.map((line, i) => (i === at ? { ...line, qty: clampQty(line.qty + qty) } : line));
  return { ...state, cart };
}

/** Changes a cart line's quantity; zero or less removes the line. */
export function setLineQty(state: DemoState, index: number, qty: number): DemoState {
  const cart = qty <= 0 ? state.cart.filter((_, i) => i !== index) : state.cart.map((line, i) => (i === index ? { ...line, qty: clampQty(qty) } : line));
  return { ...state, cart };
}

/** Turns the cart into a sample order for Table 07. An empty cart places nothing. */
export function placeOrder(state: DemoState, now: number): DemoState {
  if (state.cart.length === 0) return state;
  const order: Order = { id: `#${1041 + state.orders.length}`, table: TABLE, lines: state.cart, status: "NEW", placedAt: now, acknowledgedAt: null, example: false };
  return { ...state, cart: [], orders: [...state.orders, order] };
}

/** Moves one order to its next status. A ready order stays ready. */
export function advance(state: DemoState, orderId: string, now: number): DemoState {
  return {
    ...state,
    orders: state.orders.map((order) => {
      const next = STEPS[STEPS.indexOf(order.status) + 1];
      if (order.id !== orderId || !next) return order;
      return { ...order, status: next, acknowledgedAt: order.acknowledgedAt ?? now };
    }),
  };
}

/** The reviewer's own most recent order, which the diner view follows. */
export function myOrder(state: DemoState): Order | null {
  return state.orders.findLast((order) => !order.example) ?? null;
}

export function cartCount(state: DemoState): number {
  return state.cart.reduce((sum, line) => sum + line.qty, 0);
}

/** Reads saved state back. Anything that is not this version's shape is ignored and the sample state is used instead. */
export function parseState(raw: string): DemoState | null {
  try {
    const value = JSON.parse(raw) as Partial<DemoState> | null;
    if (!value || value.version !== 1 || !Array.isArray(value.cart) || !Array.isArray(value.orders)) return null;
    const linesOk = (lines: unknown) =>
      Array.isArray(lines) && lines.every((l) => l && typeof l.name === "string" && typeof l.itemId === "string" && Number.isInteger(l.qty) && Array.isArray(l.modifiers) && l.modifiers.every((m: unknown) => typeof m === "string"));
    const ordersOk = value.orders.every((o) => o && typeof o.id === "string" && typeof o.table === "string" && STEPS.includes(o.status) && typeof o.placedAt === "number" && linesOk(o.lines));
    return linesOk(value.cart) && ordersOk ? (value as DemoState) : null;
  } catch {
    return null;
  }
}
