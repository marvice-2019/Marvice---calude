import Link from "next/link";
import { openDb } from "@/lib/db";
import { followUpQueue, todayIST } from "@/lib/followups";
import { listLeads, nextLead, type Lead } from "@/lib/prospects";
import { STAGES, STAGE_LABEL } from "@/lib/stages";
import { Empty, Flash, StageBadge } from "./ui";

type Search = { q?: string; stage?: string; city?: string; sector?: string; queue?: string; ok?: string; error?: string };

function LeadRow({ lead }: { lead: Lead }) {
  const { prospect: p, qualification: q, eligibility: e } = lead;
  return (
    <li className={`lead ${e.eligible ? "" : "lead-blocked"}`}>
      <div className="lead-head">
        <Link href={`/prospects/${p.id}`} className="lead-name">{p.businessName}</Link>
        <StageBadge lead={lead} />
        {!e.eligible && <span className="badge badge-blocked">Not in queue</span>}
        {e.overridden && <span className="badge badge-warn">Override</span>}
        <span className="score" title="Verified problem 40, recent trigger 20, relevant offer 20, public contact 20">{q.score}</span>
      </div>
      <p className="lead-meta">{[p.area, p.city, p.sector, p.origin === "import" ? "imported" : null].filter(Boolean).join(" · ")}</p>
      <dl className="lead-facts">
        <div><dt>Strongest signal</dt><dd>{q.strongestSignal}</dd></div>
        <div><dt>Unresolved</dt><dd>{q.unresolved.length ? `${q.unresolved.length}: ${q.unresolved.slice(0, 2).join("; ")}${q.unresolved.length > 2 ? "…" : ""}` : "Nothing open"}</dd></div>
        <div><dt>Next action</dt><dd>{e.eligible ? q.nextAction : `Skip. ${e.reason}`}</dd></div>
      </dl>
    </li>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = openDb();
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'audit_checks'").get()) {
    return <section className="panel"><h1>Database not set up</h1><p>Run <code>npm run setup</code> in this folder, then reload.</p></section>;
  }
  const all = listLeads(db);
  const shown = listLeads(db, { q: sp.q, stage: sp.stage, city: sp.city, sector: sp.sector, queue: sp.queue === "eligible" || sp.queue === "blocked" ? sp.queue : undefined });
  const next = nextLead(all);
  const cities = [...new Set(all.map((l) => l.prospect.city).filter(Boolean))].sort();
  const sectors = [...new Set(all.map((l) => l.prospect.sector))].sort();
  const due = followUpQueue(db).filter((f) => f.overdue || f.dueDate <= todayIST()).length;

  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <section className="next" aria-labelledby="next-h">
        <p className="eyebrow" id="next-h">Next lead</p>
        {next ? (
          <>
            <h1><Link href={`/prospects/${next.prospect.id}`}>{next.prospect.businessName}</Link></h1>
            <p className="next-meta">{[next.prospect.area, next.prospect.city, next.prospect.sector].filter(Boolean).join(" · ")} · score {next.qualification.score}</p>
            <dl className="next-facts">
              <div><dt>Strongest buying signal</dt><dd>{next.qualification.strongestSignal}</dd></div>
              <div><dt>Unresolved questions</dt><dd>{next.qualification.unresolved.length ? next.qualification.unresolved.slice(0, 3).join("; ") : "None"}</dd></div>
              <div><dt>One next action</dt><dd><strong>{next.qualification.nextAction}</strong></dd></div>
            </dl>
            <Link href={`/prospects/${next.prospect.id}`} className="btn btn-gold">Open {next.prospect.businessName}</Link>
          </>
        ) : <p>No lead is ready. Import contacts or finish an audit.</p>}
      </section>

      <ul className="stats" aria-label="Queue summary">
        <li><strong>{all.filter((l) => l.eligibility.eligible).length}</strong> in outreach queue</li>
        <li><strong>{all.filter((l) => !l.eligibility.eligible).length}</strong> held back</li>
        <li><strong>{all.length}</strong> leads in total</li>
        <li><Link href="/follow-ups"><strong>{due}</strong> follow-ups due</Link></li>
      </ul>

      <form className="filters" method="get" role="search">
        <label>Search<input type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Company, area, contact" /></label>
        <label>Stage<select name="stage" defaultValue={sp.stage ?? ""}><option value="">All stages</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select></label>
        <label>City<select name="city" defaultValue={sp.city ?? ""}><option value="">All cities</option>{cities.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Sector<select name="sector" defaultValue={sp.sector ?? ""}><option value="">All sectors</option>{sectors.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Queue<select name="queue" defaultValue={sp.queue ?? ""}><option value="">Everyone</option><option value="eligible">In outreach queue</option><option value="blocked">Held back</option></select></label>
        <button className="btn">Filter</button>
        <Link href="/" className="btn btn-ghost">Clear</Link>
      </form>

      <section aria-labelledby="list-h">
        <h2 id="list-h">{shown.length} of {all.length} leads, best first</h2>
        {shown.length ? <ul className="leads">{shown.map((l) => <LeadRow key={l.prospect.id} lead={l} />)}</ul> : <Empty>No lead matches these filters.</Empty>}
      </section>
    </>
  );
}
