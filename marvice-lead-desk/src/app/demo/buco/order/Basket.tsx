"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import type { ShopItem } from "@/lib/shop";
import { placeOrderAction } from "./actions";
import s from "./order.module.css";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const MAX_QTY = 20;

export function Basket({ items, table, closed }: { items: ShopItem[]; table: number | null; closed: number[] }) {
  const [qty, setQty] = useState<Record<number, number>>({});
  const [mods, setMods] = useState<Record<number, string[]>>({});
  const toggle = (id: number, modifier: string) => setMods((all) => {
    const now = all[id] ?? [];
    return { ...all, [id]: now.includes(modifier) ? now.filter((m) => m !== modifier) : [...now, modifier] };
  });
  const [mode, setMode] = useState<"DINE_IN" | "PICKUP">(table ? "DINE_IN" : "PICKUP");

  const categories = useMemo(() => [...new Set(items.map((i) => i.category))], [items]);
  const chosen = items.filter((i) => (qty[i.id] ?? 0) > 0);
  const count = chosen.reduce((n, i) => n + qty[i.id]!, 0);
  const total = chosen.reduce((sum, i) => sum + qty[i.id]! * i.pricePaise, 0);
  const change = (id: number, by: number) => setQty((q) => ({ ...q, [id]: Math.min(MAX_QTY, Math.max(0, (q[id] ?? 0) + by)) }));

  return (
    <>
      <nav className={s.cats} aria-label="Menu sections">
        {categories.map((c) => <a key={c} href={`#${c}`}>{c}</a>)}
      </nav>

      {categories.map((category) => (
        <section key={category} id={category} className={s.section}>
          <h2>{category}</h2>
          <ul className={s.grid}>
            {items.filter((i) => i.category === category).map((item) => (
              <li key={item.id} className={s.item}>
                <div className={s.photo}>{item.photo && <Image src={item.photo} alt="" fill sizes="(min-width: 900px) 25vw, 50vw" />}</div>
                <div className={s.itemText}>
                  <h3>{item.name}</h3>
                  <p className={s.price}>
                    {rupees(item.pricePaise)}
                    <span data-source={item.priceSource}>{item.priceSource === "menu" ? "from BuCo.'s menu" : item.priceSource === "owner" ? "set by the outlet" : "sample"}</span>
                  </p>
                  {qty[item.id] && item.modifiers.length > 0 ? (
                    <div className={s.mods} role="group" aria-label={`Options for ${item.name} (sample)`}>
                      {item.modifiers.map((m) => <button key={m} type="button" aria-pressed={mods[item.id]?.includes(m) ?? false} onClick={() => toggle(item.id, m)}>{m}</button>)}
                    </div>
                  ) : null}
                </div>
                {closed.includes(item.id) ? (
                  <p className={s.closed}>Served {item.serveFrom} to {item.serveUntil}</p>
                ) : qty[item.id] ? (
                  <div className={s.stepper}>
                    <button type="button" onClick={() => change(item.id, -1)} aria-label={`Remove one ${item.name}`}>−</button>
                    <span aria-live="polite">{qty[item.id]}</span>
                    <button type="button" onClick={() => change(item.id, 1)} aria-label={`Add one more ${item.name}`}>+</button>
                  </div>
                ) : (
                  <button type="button" className={s.add} onClick={() => change(item.id, 1)} aria-label={`Add ${item.name}`}>Add</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section id="checkout" className={s.checkout}>
        <h2>Your order</h2>
        {count === 0 ? <p className={s.empty}>Your basket is empty. Add something from the menu above.</p> : (
          <form action={placeOrderAction} className={s.form}>
            <ul className={s.lines}>
              {chosen.map((i) => (
                <li key={i.id}><span>{qty[i.id]} × {i.name}{mods[i.id]?.length ? ` (${mods[i.id]!.join(", ")})` : ""}</span><span>{rupees(qty[i.id]! * i.pricePaise)}</span></li>
              ))}
              <li className={s.total}><span>Total</span><span>{rupees(total)}</span></li>
            </ul>
            <input type="hidden" name="items" value={JSON.stringify(chosen.map((i) => ({ id: i.id, qty: qty[i.id], modifiers: mods[i.id] ?? [] })))} />

            <label>Name for the order<input name="name" required maxLength={40} autoComplete="given-name" placeholder="Any name works in the demo" /></label>

            <fieldset>
              <legend>How</legend>
              <label className={s.choice}><input type="radio" name="mode" value="DINE_IN" checked={mode === "DINE_IN"} onChange={() => setMode("DINE_IN")} /> Dine in</label>
              <label className={s.choice}><input type="radio" name="mode" value="PICKUP" checked={mode === "PICKUP"} onChange={() => setMode("PICKUP")} /> Pick up</label>
              {mode === "DINE_IN" && <label>Table number<input name="table" type="number" min={1} max={200} defaultValue={table ?? ""} required /></label>}
            </fieldset>

            <fieldset>
              <legend>Pay with</legend>
              <label className={s.choice}><input type="radio" name="method" value="UPI" defaultChecked /> UPI</label>
              <label className={s.choice}><input type="radio" name="method" value="CARD" /> Card</label>
              <label className={s.choice}><input type="radio" name="method" value="COUNTER" /> Pay at the counter</label>
            </fieldset>

            <button className={s.primary}>Place demo order · {rupees(total)}</button>
            <p className={s.small}>This is a demonstration. Nothing is sent to BuCo. and no payment is taken.</p>
          </form>
        )}
      </section>

      {count > 0 && (
        <a href="#checkout" className={s.bar}><span>{count} {count === 1 ? "item" : "items"} · {rupees(total)}</span><span>Review order →</span></a>
      )}
    </>
  );
}
