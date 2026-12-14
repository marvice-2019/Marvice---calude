"use client";

import { useState, useSyncExternalStore } from "react";
import {
  addToCart, advance, cartCount, MAX_QTY, MENU, myOrder, NEXT_ACTION, parseState, placeOrder, sampleState, setLineQty, STATUS_LABEL, STEPS, TABLE,
  type DemoState, type Line, type MenuItem, type Order,
} from "@/lib/walkthrough";
import s from "./walkthrough.module.css";

/* The whole demo lives in this browser: one localStorage entry, kept in memory if storage is blocked. */
const KEY = "buco-walkthrough-v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; state: DemoState } | null = null;

function stored(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return cache?.raw ?? null;
  }
}
function snapshot(): DemoState {
  const raw = stored();
  if (!cache || cache.raw !== raw) cache = { raw, state: (raw && parseState(raw)) || sampleState(Date.now()) };
  return cache.state;
}
function save(state: DemoState) {
  const raw = JSON.stringify(state);
  cache = { raw, state };
  try {
    window.localStorage.setItem(KEY, raw);
  } catch {
    // Storage is blocked: the demo carries on in memory for this visit.
  }
  listeners.forEach((notify) => notify());
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}
const beforeLoad = () => null;

const clock = (at: number) => new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const took = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} sec` : `${Math.round(ms / 60_000)} min`);
const DINER_NOTE: Record<Order["status"], string> = {
  NEW: "Sent to the counter. Waiting for staff to acknowledge.",
  ACKNOWLEDGED: "Staff have seen your order.",
  PREPARING: "The kitchen is preparing it.",
  READY: "Ready. It is on its way to your table.",
};

function Glyph({ kind }: { kind: MenuItem["kind"] }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={s.glyph}>
      {kind === "bun" && <><path d="M9 25c0-8 6.5-13 15-13s15 5 15 13z" /><path d="M9 29h30M11 33h26a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3z" /></>}
      {kind === "pan" && <><circle cx="21" cy="25" r="12" /><circle cx="21" cy="25" r="5" /><path d="M32 19l10-6" /></>}
      {kind === "toast" && <path d="M12 21c-4-6 2-10 12-10s16 4 12 10v15a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2z" />}
      {kind === "cup" && <><path d="M16 12h16l-2 17H18z" /><path d="M10 31h28l-3 6H13z" /></>}
    </svg>
  );
}

function Lines({ lines }: { lines: Line[] }) {
  return (
    <ul className={s.lines}>
      {lines.map((line, i) => (
        <li key={i}>
          <b>{line.qty} ×</b>
          <span>{line.name}{line.modifiers.length > 0 && <small>{line.modifiers.join(", ")}</small>}</span>
        </li>
      ))}
    </ul>
  );
}

function Stepper({ qty, onChange, label }: { qty: number; onChange: (qty: number) => void; label: string }) {
  return (
    <div className={s.stepper} role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(qty - 1)} aria-label="One fewer">−</button>
      <output>{qty}</output>
      <button type="button" onClick={() => onChange(qty + 1)} disabled={qty >= MAX_QTY} aria-label="One more">+</button>
    </div>
  );
}

function Diner({ state }: { state: DemoState }) {
  const order = myOrder(state);
  const [screen, setScreen] = useState<"menu" | "cart" | "status">(order ? "status" : "menu");
  const [picking, setPicking] = useState<{ item: MenuItem; modifiers: string[]; qty: number } | null>(null);
  const count = cartCount(state);
  const showing = screen === "status" && !order ? "menu" : screen === "cart" && count === 0 ? "menu" : screen;

  return (
    <section className={s.phone} aria-label="Diner view">
      <p className={s.qr}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM18 14h3M14 18v3" /></svg>
        Table QR link opened · <b>Table {TABLE}</b>
      </p>

      {showing === "menu" && !picking && (
        <>
          <h3>What would you like?</h3>
          <p className={s.hint}>Sample menu · dish names from BuCo.&rsquo;s posts · no prices in this demo</p>
          <ul className={s.menu}>
            {MENU.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => setPicking({ item, modifiers: [], qty: 1 })}>
                  <Glyph kind={item.kind} />
                  <span>{item.name}<small>Tap to choose</small></span>
                  <i aria-hidden="true">+</i>
                </button>
              </li>
            ))}
          </ul>
          {count > 0 && <button type="button" className={s.primary} onClick={() => setScreen("cart")}>Review cart · {count} {count === 1 ? "item" : "items"}</button>}
          {order && <button type="button" className={s.quiet} onClick={() => setScreen("status")}>Back to my order</button>}
        </>
      )}

      {showing === "menu" && picking && (
        <div className={s.sheet}>
          <Glyph kind={picking.item.kind} />
          <h3>{picking.item.name}</h3>
          <p className={s.hint}>Sample modifiers</p>
          <div className={s.chips}>
            {picking.item.modifiers.map((modifier) => {
              const on = picking.modifiers.includes(modifier);
              return (
                <button key={modifier} type="button" aria-pressed={on} onClick={() => setPicking({ ...picking, modifiers: on ? picking.modifiers.filter((m) => m !== modifier) : [...picking.modifiers, modifier] })}>
                  {modifier}
                </button>
              );
            })}
          </div>
          <div className={s.qtyRow}><span>Quantity</span><Stepper qty={picking.qty} label="Quantity" onChange={(qty) => setPicking({ ...picking, qty: Math.max(1, qty) })} /></div>
          <button type="button" className={s.primary} onClick={() => { save(addToCart(state, picking.item.id, picking.modifiers, picking.qty)); setPicking(null); setScreen("menu"); }}>
            Add {picking.qty} to cart
          </button>
          <button type="button" className={s.quiet} onClick={() => setPicking(null)}>Back to menu</button>
        </div>
      )}

      {showing === "cart" && (
        <>
          <h3>Your cart</h3>
          <p className={s.hint}>Table {TABLE} · sample order</p>
          <ul className={s.cart}>
            {state.cart.map((line, i) => (
              <li key={i}>
                <span>{line.name}{line.modifiers.length > 0 && <small>{line.modifiers.join(", ")}</small>}</span>
                <Stepper qty={line.qty} label={`Quantity of ${line.name}`} onChange={(qty) => save(setLineQty(state, i, qty))} />
              </li>
            ))}
          </ul>
          <button type="button" className={s.primary} onClick={() => { save(placeOrder(state, Date.now())); setScreen("status"); }}>Place sample order</button>
          <button type="button" className={s.quiet} onClick={() => setScreen("menu")}>Add something else</button>
        </>
      )}

      {showing === "status" && order && (
        <div className={s.confirm}>
          <p className={s.demoNote}>Demo order only. Nothing was sent to BuCo.</p>
          <h3>Order {order.id} placed</h3>
          <p className={s.hint}>Table {order.table} · {clock(order.placedAt)}</p>
          <Lines lines={order.lines} />
          <ol className={s.track} aria-label="Order status">
            {STEPS.map((step, i) => (
              <li key={step} data-done={i <= STEPS.indexOf(order.status) || undefined} aria-current={step === order.status ? "step" : undefined}>{step === "NEW" ? "Sent" : STATUS_LABEL[step]}</li>
            ))}
          </ol>
          <p className={s.live} role="status">{DINER_NOTE[order.status]}</p>
          {order.status !== "READY" && <p className={s.hint}>Open the staff view and move the order on. This screen follows it.</p>}
          <button type="button" className={s.quiet} onClick={() => setScreen("menu")}>Order something else</button>
        </div>
      )}
    </section>
  );
}

function Staff({ state }: { state: DemoState }) {
  const newest = [...state.orders].reverse();
  return (
    <section className={s.board} aria-label="Staff view">
      <header>
        <h3>Orders</h3>
        <button type="button" className={s.reset} onClick={() => save(sampleState(Date.now()))}>Reset demo</button>
      </header>
      <ul>
        {newest.map((order) => {
          const action = NEXT_ACTION[order.status];
          return (
            <li key={order.id} className={s.ticket} data-status={order.status} data-arrived={(!order.example && order.status === "NEW") || undefined}>
              <div className={s.ticketHead}>
                <strong>Table {order.table}</strong>
                <span>{order.id} · {clock(order.placedAt)}</span>
                <em>{STATUS_LABEL[order.status]}</em>
              </div>
              <Lines lines={order.lines} />
              <div className={s.ticketFoot}>
                <small>
                  {order.example ? "Example order, so this screen is not empty. " : "Placed from the diner view. "}
                  {order.acknowledgedAt && `Acknowledged in ${took(order.acknowledgedAt - order.placedAt)}.`}
                </small>
                {action && <button type="button" className={s.primary} onClick={() => save(advance(state, order.id, Date.now()))}>{action}</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Walkthrough({ initialView }: { initialView: "diner" | "staff" }) {
  const state = useSyncExternalStore<DemoState | null>(subscribe, snapshot, beforeLoad);
  const [view, setView] = useState(initialView);
  const waiting = state ? state.orders.filter((order) => order.status === "NEW").length : 0;
  const open = (next: "diner" | "staff") => {
    setView(next);
    document.getElementById("try")?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <div className={s.choices}>
        <button type="button" className={s.choice} onClick={() => open("diner")}>
          <b>Try as a diner</b>
          <span>Open the Table {TABLE} QR link, choose a dish and place a sample order.</span>
        </button>
        <button type="button" className={s.choice} onClick={() => open("staff")}>
          <b>See the staff view</b>
          <span>Watch the order arrive, then acknowledge it and mark it ready.</span>
        </button>
      </div>

      <div id="try" className={s.stage} data-view={view}>
        <div className={s.tabs} role="tablist" aria-label="Which side of the order">
          <button type="button" role="tab" aria-selected={view === "diner"} onClick={() => setView("diner")}>Diner · Table {TABLE}</button>
          <button type="button" role="tab" aria-selected={view === "staff"} onClick={() => setView("staff")}>Staff view{waiting > 0 && <i>{waiting} new</i>}</button>
        </div>
        {state ? (
          <div className={s.panels}>
            <div className={s.dinerSide}><p className={s.sideLabel}>1 · The diner&rsquo;s phone</p><Diner state={state} /></div>
            <div className={s.staffSide}><p className={s.sideLabel}>2 · The counter screen</p><Staff state={state} /></div>
          </div>
        ) : (
          <p className={s.hint}>Loading the sample order…</p>
        )}
      </div>
    </>
  );
}
