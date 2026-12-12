import { openDb } from "@/lib/db";
import { listItems } from "@/lib/shop";
import { Basket } from "./Basket";
import s from "./order.module.css";

export const dynamic = "force-dynamic";

export default async function OrderPage({ searchParams }: { searchParams: Promise<{ table?: string; error?: string }> }) {
  const { table, error } = await searchParams;
  const db = openDb();
  let items;
  try {
    items = listItems(db, "buco");
  } finally {
    db.close();
  }
  const tableNo = Number(table) > 0 && Number(table) <= 200 ? Math.floor(Number(table)) : null;

  return (
    <>
      <div className={s.intro}>
        <p className={s.eyebrow}>{tableNo ? `Table ${tableNo} · scanned from the QR menu` : "Order online"}</p>
        <h1>Order at <em>buco.</em></h1>
        <p className={s.note}>
          Prices marked <strong>sample</strong> are placeholders for this demo. Only the price marked <strong>from BuCo.&apos;s menu</strong> was read from BuCo.&apos;s own menu.
        </p>
        {error && <p className={s.err} role="alert">{error}</p>}
      </div>
      <Basket items={items} table={tableNo} />
    </>
  );
}
