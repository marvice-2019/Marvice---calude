import { notFound, redirect } from "next/navigation";
import { openDb } from "@/lib/db";
import { getOrder, rupees } from "@/lib/shop";
import { demoPaymentAction } from "../../actions";
import s from "../../order.module.css";

export const dynamic = "force-dynamic";

export default async function PayPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ failed?: string }> }) {
  const { code } = await params;
  const { failed } = await searchParams;
  const db = openDb();
  let order;
  try {
    order = getOrder(db, "buco", code);
  } finally {
    db.close();
  }
  if (!order) notFound();
  if (order.status !== "AWAITING_PAYMENT") redirect(`/demo/buco/order/${code}`);

  return (
    <div className={s.sheet}>
      <p className={s.eyebrow}>Simulated payment step</p>
      <h1>{rupees(order.totalPaise)}</h1>
      <p>Paying by <strong>{order.paymentMethod === "UPI" ? "UPI" : "card"}</strong> for the order in the name of {order.customerName}.</p>
      {failed && <p className={s.err} role="alert">The simulated payment failed. The order is still open; try again.</p>}
      <div className={s.gateway}>
        <p>
          In the live build this screen is the payment gateway&apos;s own secure checkout
          {order.paymentMethod === "UPI" ? ", which opens the customer's UPI app or shows a QR to scan." : ", where the customer types their card details. Card details never touch this website."}
        </p>
        <p>The gateway then tells this site whether the payment went through, and only a paid order reaches the kitchen.</p>
      </div>
      <form action={demoPaymentAction} className={s.payButtons}>
        <input type="hidden" name="code" value={code} />
        <button name="outcome" value="pass" className={s.primary}>Simulate a successful payment</button>
        <button name="outcome" value="fail" className={s.ghost}>Simulate a failed payment</button>
      </form>
      <p className={s.small}>No money moves. Do not enter real card or UPI details anywhere in this demo.</p>
    </div>
  );
}
