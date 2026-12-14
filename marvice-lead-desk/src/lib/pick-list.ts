// The BuCo. "choose your modules" pick-list. Pure data and helpers, safe in the browser.
// No prices, hours or dates: those are agreed after a meeting, never quoted on a demo page.

export type Module = { id: string; name: string; what: string; needs: string; demo?: string };
export type Group = { id: string; title: string; note: string; modules: Module[] };

export const GROUPS: Group[] = [
  {
    id: "core",
    title: "Already in the demo",
    note: "Working screens you can open today, on sample data.",
    modules: [
      { id: "site", name: "Website with online ordering", what: "Guests order pickup from BuCo.'s own site and track the order.", needs: "Approved menu and prices", demo: "/demo/buco/order" },
      { id: "table-qr", name: "Table QR ordering", what: "Guests scan the table QR and order from their seat.", needs: "Table list", demo: "/demo/buco/walkthrough" },
      { id: "kitchen", name: "Kitchen display and tickets", what: "Orders queue on a kitchen screen with dish options and a printable ticket.", needs: "A screen or tablet at the pass", demo: "/demo/buco/manage?tab=kitchen" },
      { id: "preorders", name: "Bakehouse preorders", what: "Guests book bakes for a later date; the team sees the queue by day.", needs: "Which items can be preordered", demo: "/demo/buco/order/preorder" },
      { id: "reports", name: "Reports and guest list", what: "Orders by hour, dish, table and outlet, with ratings and returning guests.", needs: "Nothing extra", demo: "/demo/buco/manage?tab=reports" },
    ],
  },
  {
    id: "channels",
    title: "One dashboard for every channel",
    note: "Proposed. Depends on Swiggy and Zomato partner access or BuCo.'s current billing system, confirmed at scoping.",
    modules: [
      { id: "aggregator-orders", name: "Swiggy and Zomato orders on the same board", what: "Aggregator orders appear beside dine-in and pickup, in one kitchen queue.", needs: "Aggregator or billing-system access" },
      { id: "channel-sales", name: "Sales by channel", what: "Sales, commission, discounts and net payout for each platform, by day.", needs: "Aggregator access, or payout reports uploaded weekly" },
      { id: "stock-sync", name: "Menu and stock sync", what: "Mark a dish sold out once and it comes off every platform.", needs: "Aggregator or billing-system access" },
      { id: "review-inbox", name: "Review inbox", what: "Google, Zomato and Swiggy reviews in one list, with reply drafts for the team to approve.", needs: "Access to each listing" },
    ],
  },
  {
    id: "direct",
    title: "Grow direct orders",
    note: "Proposed. Each one runs on BuCo.'s own accounts.",
    modules: [
      { id: "payments", name: "UPI and card payment", what: "Paid orders, refunds and a daily settlement view.", needs: "BuCo.'s payment gateway account" },
      { id: "whatsapp", name: "WhatsApp order updates", what: "Guests who opt in get \"order received\" and \"order ready\" messages.", needs: "BuCo.'s WhatsApp Business account and approved templates" },
      { id: "loyalty", name: "Loyalty and repeat offers", what: "Points or a free item after a set number of visits, and a come-back offer.", needs: "WhatsApp updates and guest opt-in" },
      { id: "bag-insert", name: "Delivery-bag QR", what: "A card in each delivery bag that points the next order to BuCo.'s own site.", needs: "Printing" },
    ],
  },
  {
    id: "advanced",
    title: "Advanced",
    note: "Proposed. These need a few weeks of real orders before they are useful.",
    modules: [
      { id: "forecast", name: "Demand forecast", what: "Expected orders per dish for tomorrow, to plan prep and bakehouse batches.", needs: "Order history from the live system" },
      { id: "prep-times", name: "Smart prep times", what: "The time promised to a guest adjusts to how busy the kitchen is.", needs: "Kitchen display in daily use" },
      { id: "daily-brief", name: "Owner's daily brief", what: "A closing summary: sales, top dishes, low ratings and what to look at.", needs: "Sales by channel" },
      { id: "ask-data", name: "Ask your numbers", what: "Type a question about sales or dishes and get the answer from BuCo.'s own data.", needs: "Sales by channel" },
      { id: "menu-engineering", name: "Menu engineering", what: "Each dish placed by how often it sells and what it earns.", needs: "Food cost per dish from BuCo." },
      { id: "chat-ordering", name: "WhatsApp ordering assistant", what: "Guests order by chat; anything unclear is handed to staff.", needs: "Payments and WhatsApp updates" },
      { id: "multi-outlet", name: "Multi-outlet control", what: "Menus, prices and staff access per outlet, with one combined report.", needs: "A second outlet" },
    ],
  },
];

const ALL = GROUPS.flatMap((group) => group.modules);

/** Keeps only ids that exist, in list order, so stored or tampered values cannot add anything. */
export function cleanPicks(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return ALL.filter((module) => ids.includes(module.id)).map((module) => module.id);
}

export function togglePick(picks: string[], id: string): string[] {
  return cleanPicks(picks.includes(id) ? picks.filter((pick) => pick !== id) : [...picks, id]);
}

/** Plain text the reviewer can paste into their own reply. Nothing is sent by the page. */
export function picksText(picks: string[]): string {
  const chosen = cleanPicks(picks);
  if (chosen.length === 0) return "";
  const lines = GROUPS.flatMap((group) => {
    const names = group.modules.filter((module) => chosen.includes(module.id)).map((module) => `- ${module.name}`);
    return names.length ? [`${group.title}:`, ...names, ""] : [];
  });
  return ["BuCo. modules we would like to discuss:", "", ...lines].join("\n").trimEnd();
}
