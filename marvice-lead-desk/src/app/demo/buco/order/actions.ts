"use server";

import { redirect } from "next/navigation";
import { openDb } from "@/lib/db";
import { completeDemoPayment, createOrder, type OrderMode, type PaymentMethod } from "@/lib/shop";

const SHOP = "buco";
const BASE = "/demo/buco/order";

export async function placeOrderAction(form: FormData) {
  const field = (key: string) => String(form.get(key) ?? "");
  let items: { id: number; qty: number }[] = [];
  try {
    const parsed: unknown = JSON.parse(field("items"));
    if (Array.isArray(parsed)) items = parsed.map((x) => ({ id: Number(x?.id), qty: Number(x?.qty) }));
  } catch { /* an unreadable basket is treated as empty */ }
  const method = field("method") as PaymentMethod;
  const db = openDb();
  let result;
  try {
    result = createOrder(db, SHOP, { name: field("name"), mode: field("mode") as OrderMode, table: Number(field("table")) || null, method, items });
  } finally {
    db.close();
  }
  if (!result.ok) redirect(`${BASE}?error=${encodeURIComponent(result.error)}`);
  redirect(method === "COUNTER" ? `${BASE}/${result.code}` : `${BASE}/pay/${result.code}`);
}

export async function demoPaymentAction(form: FormData) {
  const code = String(form.get("code") ?? "");
  const passed = form.get("outcome") === "pass";
  const db = openDb();
  try {
    completeDemoPayment(db, SHOP, code, passed);
  } finally {
    db.close();
  }
  redirect(passed ? `${BASE}/${code}` : `${BASE}/pay/${code}?failed=1`);
}
