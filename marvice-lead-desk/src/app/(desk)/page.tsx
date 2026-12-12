import Link from "next/link";
import { openDb } from "@/lib/db";
import { outreachEligibility } from "@/lib/eligibility";
import { listProspects, type ProspectSummary } from "@/lib/prospects";

/** Returns null when the database has not been set up yet (npm run setup). */
function loadProspects(): ProspectSummary[] | null {
  const db = openDb();
  try {
    const ready = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'demo_responses'").get();
    return ready ? listProspects(db) : null;
  } finally {
    db.close();
  }
}

const label = (s: string) => s.replaceAll("_", " ").toLowerCase();

export default function Home() {
  const prospects = loadProspects();

  if (!prospects) {
    return (
      <>
        <h1>Database not set up</h1>
        <p className="sub">Stop the app, run <code>npm run setup</code>, then start it again.</p>
      </>
    );
  }

  const eligible = prospects.filter((p) => outreachEligibility(p.status).eligible).length;
  const sendable = prospects.filter((p) => p.verified_emails > 0).length;
  const replies = prospects.reduce((n, p) => n + p.responses, 0);

  return (
    <>
      <h1>Prospects</h1>
      <p className="sub">One prospect at a time. Open one to see its evidence and work on a draft.</p>

      <div className="stats">
        <div className="stat"><b>{prospects.length}</b><span>Prospects</span></div>
        <div className="stat"><b>{eligible}</b><span>Eligible for outreach</span></div>
        <div className="stat"><b>{sendable}</b><span>With a verified email</span></div>
        <div className="stat"><b>{replies}</b><span>Demo replies</span></div>
      </div>

      {prospects.length === 0 ? (
        <p className="empty">No prospects yet. Run <code>npm run db:seed</code> to load the demo fixtures.</p>
      ) : (
        <ul className="rows">
          {prospects.map((p) => {
            const e = outreachEligibility(p.status);
            return (
              <li key={p.id}>
                <Link href={`/prospects/${p.id}`} className="row">
                  <span>
                    <span className="row-name">{p.business_name}</span>
                    <br />
                    <span className="row-meta">
                      {p.city} · {label(p.sector)} · {p.offering === "conxyou" ? "Conxyou" : "Marvice"}
                    </span>
                  </span>
                  <span className="row-meta">
                    {p.verified} verified, {p.not_verified} not verified
                    <br />
                    {p.verified_emails > 0 ? "Verified email on file" : "No verified email"}
                  </span>
                  <span className="chips">
                    <span className="chip">{label(p.status)}</span>
                    <span className={`chip ${e.eligible ? "chip-ok" : "chip-skip"}`}>{e.eligible ? "Eligible" : "Skip"}</span>
                    {p.demo_path && <span className="chip chip-warn">Demo site</span>}
                    {p.responses > 0 && <span className="chip chip-ok">{p.responses} repl{p.responses === 1 ? "y" : "ies"}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
