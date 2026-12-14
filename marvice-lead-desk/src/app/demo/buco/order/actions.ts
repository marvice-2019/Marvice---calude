"use server";

import { redirect } from "next/navigation";
import { openDb } from "@/lib/db";
import { completeDemoPayment, createOrder, type OrderMode, type PaymentMethod } from "@/lib/shop";
import { createPreorder, rateOrder } from "@/lib/shop-modules";

const SHOP = "buco";
const BASE = "/demo/buco/order";

export async function placeOrderAction(form: FormData) {
  const field = (key: string) => String(form.get(key) ?? "");
  let items: { id: number; qty: number; modifiers: string[] }[] = [];
  try {
    const parsed: unknown = JSON.parse(field("items"));
    if (Array.isArray(parsed)) items = parsed.map((x) => ({ id: Number(x?.id), qty: Number(x?.qty), modifiers: Array.isArray(x?.modifiers) ? x.modifiers.map(String) : [] }));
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

export async function rateAction(form: FormData) {
  const code = String(form.get("code") ?? "");
  const db = openDb();
  try {
    rateOrder(db, SHOP, code, Number(form.get("rating")));
  } finally {
    db.close();
  }
  redirect(`${BASE}/${code}`);
}

export async function preorderAction(form: FormData) {
  const db = openDb();
  let result;
  try {
    result = createPreorder(db, SHOP, { name: String(form.get("name") ?? ""), itemId: Number(form.get("item")), qty: Number(form.get("qty")), date: String(form.get("date") ?? "") });
  } finally {
    db.close();
  }
  redirect(result.ok ? `${BASE}/preorder?code=${result.code}` : `${BASE}/preorder?error=${encodeURIComponent(result.error)}`);
}
