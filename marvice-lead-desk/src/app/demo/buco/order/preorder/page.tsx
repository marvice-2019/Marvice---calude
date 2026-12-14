import Link from "next/link";
import { openDb } from "@/lib/db";
import { listItems, rupees } from "@/lib/shop";
import { getPreorder, indiaDate, PREORDER_CATEGORY, PREORDER_LABEL, PREORDER_MAX_DAYS } from "@/lib/shop-modules";
import { preorderAction } from "../actions";
import s from "../order.module.css";

export const dynamic = "force-dynamic";

export default async function PreorderPage({ searchParams }: { searchParams: Promise<{ code?: string; error?: string }> }) {
  const { code, error } = await searchParams;
  const db = openDb();
  let items, booked;
  try {
    items = listItems(db, "buco").filter((item) => item.category === PREORDER_CATEGORY);
    booked = code ? getPreorder(db, "buco", code) : undefined;
  } finally {
    db.close();
  }
  const now = new Date();

  if (booked) {
    return (
      <div className={s.sheet}>
        <p className={s.eyebrow}>Preorder {booked.code.slice(0, 6).toUpperCase()} · {PREORDER_LABEL[booked.status]}</p>
        <h1>Booked, {booked.customerName}.</h1>
        <ul className={s.lines}>
          <li><span>{booked.qty} × {booked.itemName}</span><span>{rupees(booked.totalPaise)}</span></li>
          <li><span>Pickup date</span><span>{booked.pickupDate}</span></li>
          <li><span>Advance (simulated)</span><span>{rupees(booked.advancePaise)}</span></li>
          <li className={s.total}><span>Balance at pickup</span><span>{rupees(booked.totalPaise - booked.advancePaise)}</span></li>
        </ul>
        <p className={s.small}>This is a demonstration. Nothing was sent to BuCo. and no advance was taken. Prices are samples.</p>
        <p><Link className={s.link} href="/demo/buco/order">Back to the menu</Link></p>
      </div>
    );
  }

  return (
    <div className={s.sheet}>
      <p className={s.eyebrow}>Bakehouse preorder</p>
      <h1>Order ahead from the <em>bakehouse.</em></h1>
      <p className={s.note}>Pick a bake and a pickup day. A live build would take half as an advance; here the advance is only simulated and prices are samples.</p>
      {error && <p className={s.err} role="alert">{error}</p>}
      <form action={preorderAction} className={s.form}>
        <label>Item
          <select name="item" required>{items.map((item) => <option key={item.id} value={item.id}>{item.name} · {rupees(item.pricePaise)} (sample)</option>)}</select>
        </label>
        <label>Quantity<input name="qty" type="number" min={1} max={20} defaultValue={6} required /></label>
        <label>Pickup date<input name="date" type="date" min={indiaDate(now, 1)} max={indiaDate(now, PREORDER_MAX_DAYS)} defaultValue={indiaDate(now, 2)} required /></label>
        <label>Name for the preorder<input name="name" required maxLength={40} placeholder="Any name works in the demo" /></label>
        <button className={s.primary}>Book demo preorder</button>
        <p className={s.small}>No phone number or payment details are asked for in this demo.</p>
      </form>
    </div>
  );
}
