"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { openDb, type Db } from "@/lib/db";
import { parseSheet } from "@/lib/importer";
import { addSampleOrders, advanceOrder, clearOrders, importMenu, resetShop, setItem, type OrderStatus } from "@/lib/shop";
import { advancePreorder } from "@/lib/shop-modules";
import { clearPhotos, savePhotos } from "@/lib/shop-photos";

const SHOP = "buco";
const BASE = "/demo/buco/manage";

function withDb<T>(run: (db: Db) => T): T {
  const db = openDb();
  try {
    return run(db);
  } finally {
    db.close();
  }
}
const back = (tab: string, message: { ok?: string; error?: string } = {}): never => {
  const q = new URLSearchParams({ tab, ...message });
  redirect(`${BASE}?${q}`);
};

export async function advanceAction(form: FormData) {
  const result = withDb((db) => advanceOrder(db, SHOP, Number(form.get("id")), String(form.get("to")) as OrderStatus));
  back(form.get("tab") === "kitchen" ? "kitchen" : "orders", result.ok ? {} : { error: result.error });
}

/** Demo only: remembers which staff role the reviewer wants to look through. It protects nothing. */
export async function roleAction(form: FormData) {
  const role = String(form.get("role"));
  (await cookies()).set("buco_demo_role", ["owner", "manager", "counter"].includes(role) ? role : "owner", { path: BASE, sameSite: "lax", httpOnly: true });
  back("orders");
}

export async function preorderStepAction(form: FormData) {
  const result = withDb((db) => advancePreorder(db, SHOP, Number(form.get("id"))));
  back("preorders", result.ok ? {} : { error: result.error });
}

export async function sampleOrdersAction() {
  withDb((db) => addSampleOrders(db, SHOP));
  back("orders", { ok: "Added 12 sample orders. They are marked Sample." });
}

export async function clearOrdersAction() {
  withDb((db) => clearOrders(db, SHOP));
  back("orders", { ok: "All orders cleared." });
}

export async function resetDemoAction() {
  withDb((db) => resetShop(db, SHOP));
  await clearPhotos(SHOP);
  back("orders", { ok: "Demo reset: original menu restored, orders and uploaded photos removed." });
}

export async function itemAction(form: FormData) {
  const id = Number(form.get("id"));
  const result = withDb((db) => form.has("toggle")
    ? setItem(db, SHOP, id, { available: form.get("toggle") === "on" })
    : form.has("modifiers")
    ? setItem(db, SHOP, id, { modifiers: String(form.get("modifiers")), serveFrom: String(form.get("from") ?? ""), serveUntil: String(form.get("until") ?? "") })
    : setItem(db, SHOP, id, { pricePaise: Math.round(Number(form.get("price")) * 100) }));
  back("menu", result.ok ? { ok: "Menu updated." } : { error: result.error });
}

export async function bulkMenuAction(form: FormData) {
  const sheet = form.get("sheet");
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!(sheet instanceof File) || sheet.size === 0) return back("menu", { error: "Choose the menu sheet (.csv or .xlsx)." });
  let rows;
  try {
    rows = await parseSheet(Buffer.from(await sheet.arrayBuffer()), sheet.name);
  } catch (e) {
    return back("menu", { error: e instanceof Error ? e.message : "That sheet could not be read." });
  }
  const { saved, skipped } = await savePhotos(SHOP, photos);
  const summary = withDb((db) => importMenu(db, SHOP, rows.map((r) => ({
    name: r.name ?? r.item ?? "", category: r.category ?? r.section ?? "", price: r.price ?? r.mrp ?? "", photo: (r.photo ?? r.image ?? "").toLowerCase(),
  })), saved));
  back("menu", { ok: `${summary.added} added, ${summary.updated} updated, ${summary.rejected} rows rejected, ${saved.size} photos saved${skipped ? `, ${skipped} photos skipped` : ""}.` });
}
