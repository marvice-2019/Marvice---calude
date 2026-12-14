import { notFound } from "next/navigation";
import { openDb } from "@/lib/db";
import { formatIST } from "@/lib/followups";
import { getOrder } from "@/lib/shop";
import s from "../../manage.module.css";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

/** A kitchen slip for one order, sized for a narrow receipt printer. */
export default async function TicketPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const db = openDb();
  let order;
  try {
    order = getOrder(db, "buco", code);
  } finally {
    db.close();
  }
  if (!order) notFound();
  return (
    <div className={s.ticket}>
      <h1>{order.mode === "DINE_IN" ? `TABLE ${order.tableNo ?? "?"}` : "PICK UP"}</h1>
      <p>{order.code.slice(0, 6).toUpperCase()} · {formatIST(order.createdAt)} · {order.customerName}</p>
      <ul>{order.lines.map((l, i) => <li key={i}><b>{l.qty} ×</b> {l.name}{l.modifiers.length > 0 && <em>{l.modifiers.join(", ")}</em>}</li>)}</ul>
      <p>Demo ticket{order.sample ? " · sample order" : ""}</p>
      <PrintButton />
    </div>
  );
}
