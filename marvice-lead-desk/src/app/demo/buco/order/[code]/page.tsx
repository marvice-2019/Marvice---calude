import Link from "next/link";
import { notFound } from "next/navigation";
import { openDb } from "@/lib/db";
import { getOrder, KITCHEN_STEPS, rupees, STATUS_LABEL } from "@/lib/shop";
import { orderMessage, ratingRoute } from "@/lib/shop-modules";
import { rateAction } from "../actions";
import { Refresh } from "../Refresh";
import s from "../order.module.css";

export const dynamic = "force-dynamic";

const STEP_NOTE: Record<string, string> = {
  NEW: "The outlet has your order.", PREPARING: "The kitchen is making it.", READY: "Ready to serve or collect.", COMPLETED: "Enjoy.",
};

export default async function TrackPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const db = openDb();
  let order;
  try {
    order = getOrder(db, "buco", code);
  } finally {
    db.close();
  }
  if (!order) notFound();
  const at = KITCHEN_STEPS.indexOf(order.status);
  const live = order.status !== "COMPLETED" && order.status !== "CANCELLED";

  return (
    <div className={s.sheet}>
      {live && <Refresh seconds={5} />}
      <p className={s.eyebrow}>Order {order.code.slice(0, 6).toUpperCase()} · {order.mode === "DINE_IN" ? `Table ${order.tableNo ?? "not given"}` : "Pick up"}</p>
      <h1>{order.status === "CANCELLED" ? "Order cancelled" : order.status === "AWAITING_PAYMENT" ? "Waiting for payment" : `Thanks, ${order.customerName}.`}</h1>

      {order.status === "AWAITING_PAYMENT" && <p><Link className={s.link} href={`/demo/buco/order/pay/${order.code}`}>Go to the payment step</Link></p>}
      {order.status === "CANCELLED" && <p>The outlet cancelled this order.</p>}

      {at >= 0 && (
        <ol className={s.steps}>
          {KITCHEN_STEPS.map((step, i) => (
            <li key={step} data-state={i < at ? "done" : i === at ? "now" : "next"}>
              <strong>{STATUS_LABEL[step]}</strong><span>{STEP_NOTE[step]}</span>
            </li>
          ))}
        </ol>
      )}
      {live && at >= 0 && <p className={s.small}>This page updates by itself as the outlet moves the order along.</p>}

      {orderMessage(order, order.status) && (
        <div className={s.wa}>
          <p className={s.small}>WhatsApp update, preview only. In a live build the guest receives this; the demo sends nothing.</p>
          <p className={s.bubble}>{orderMessage(order, order.status)}</p>
        </div>
      )}

      {(order.status === "READY" || order.status === "COMPLETED") && (
        order.rating === null ? (
          <form action={rateAction} className={s.rate}>
            <input type="hidden" name="code" value={order.code} />
            <p>How was it?</p>
            <div>{[1, 2, 3, 4, 5].map((n) => <button key={n} name="rating" value={n} aria-label={`${n} out of 5`}>{n}</button>)}</div>
          </form>
        ) : (
          <p className={s.rate}>
            You rated this {order.rating} out of 5.{" "}
            {ratingRoute(order.rating) === "PUBLIC_REVIEW"
              ? "In a live build you would now be invited to post it on BuCo.'s Google listing."
              : "In a live build this goes privately to the outlet manager, not to a public page."}
          </p>
        )
      )}

      <ul className={s.lines}>
        {order.lines.map((l, i) => <li key={i}><span>{l.qty} × {l.name}{l.modifiers.length > 0 && <small> · {l.modifiers.join(", ")}</small>}</span><span>{rupees(l.qty * l.pricePaise)}</span></li>)}
        <li className={s.total}><span>Total</span><span>{rupees(order.totalPaise)}</span></li>
      </ul>
      <p className={s.small}>
        {order.paymentStatus === "PAID_DEMO" ? "Paid in the simulated payment step. No money was taken."
          : order.paymentStatus === "PAY_AT_COUNTER" ? "To be paid at the counter." : "Not paid."}
        {" "}This is a demonstration; nothing was sent to BuCo.
      </p>
      <p><Link className={s.link} href="/demo/buco/order">Back to the menu</Link></p>
    </div>
  );
}
