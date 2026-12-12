import Link from "next/link";
import { openDb } from "@/lib/db";
import { followUpQueue, todayIST } from "@/lib/followups";
import { completeFollowUpAction } from "../actions";
import { Empty, Flash } from "../ui";

export default async function FollowUps({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const queue = followUpQueue(openDb());
  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <section className="panel">
        <p className="eyebrow">Reminder queue</p>
        <h1>Follow-ups</h1>
        <p className="muted">Today is {todayIST()} in Asia/Kolkata. These are reminders only. A follow-up message is drafted and approved like any other; nothing is sent automatically.</p>
        {queue.length ? (
          <ul className="rows">
            {queue.map((f) => (
              <li key={f.id} className={f.overdue ? "row-overdue" : ""}>
                <div>
                  <strong><Link href={`/prospects/${f.prospectId}?tab=followup`}>{f.businessName}</Link></strong>
                  <span className={`badge ${f.overdue ? "badge-blocked" : "badge-warn"}`}>{f.overdue ? "Overdue" : "Due"} {f.dueDate}</span>
                  <p>{f.note}</p>
                </div>
                <form action={completeFollowUpAction}><input type="hidden" name="id" value={f.id} /><button className="btn btn-ghost">Mark done</button></form>
              </li>
            ))}
          </ul>
        ) : <Empty>No reminder is open. Set one from a lead&apos;s Follow-up tab.</Empty>}
      </section>
    </>
  );
}
