import { loadConfig } from "@/lib/config";
import { openDb } from "@/lib/db";
import { outreachEligibility, type ProspectStatus } from "@/lib/eligibility";
import { getIntegrations } from "@/integrations";

export const dynamic = "force-dynamic";

interface ProspectRow {
  id: number; business_name: string; sector: string; city: string; offering: string; status: ProspectStatus;
  verified_emails: number; verified: number; not_verified: number;
}

/** Returns null when the database has not been set up yet (npm run setup). */
function loadProspects(): ProspectRow[] | null {
  const db = openDb();
  try {
    const ready = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'prospects'").get();
    if (!ready) return null;
    return db.prepare(`
      SELECT p.id, p.business_name, p.sector, p.city, p.offering, p.status,
        (SELECT COUNT(*) FROM contacts c WHERE c.prospect_id = p.id AND c.email IS NOT NULL) AS verified_emails,
        (SELECT COUNT(*) FROM evidence e WHERE e.prospect_id = p.id AND e.status = 'VERIFIED') AS verified,
        (SELECT COUNT(*) FROM evidence e WHERE e.prospect_id = p.id AND e.status = 'NOT_VERIFIED') AS not_verified
      FROM prospects p ORDER BY p.id
    `).all() as ProspectRow[];
  } finally {
    db.close();
  }
}

export default function Home() {
  const config = loadConfig();
  const integrations = getIntegrations(config);
  const prospects = loadProspects();

  return (
    <main>
      <h1>Marvice Lead Desk</h1>
      <p className="sub">Marvice Media Private Limited. One prospect at a time, evidence first.</p>

      <div className="banner">
        <dl>
          <dt>Mode</dt>
          <dd>
            <strong>{config.mode}</strong>{" "}
            {config.mode === "DEMO"
              ? "- fixtures only, every external write is disabled."
              : "- read-only by default, each send needs your approval."}
          </dd>
          <dt>Sender</dt>
          <dd>{config.sender} ({config.senderVerified ? "verified" : "not verified, cannot send"})</dd>
          <dt>CC</dt>
          <dd>Blank unless chosen for a specific email</dd>
          <dt>Integrations</dt>
          <dd>{integrations.kind === "mock" ? "Mocked (search, Outlook, Excel, Sheets)" : "Not connected yet"}</dd>
        </dl>
      </div>

      <h2>Prospects ({prospects?.length ?? 0})</h2>
      {!prospects || prospects.length === 0 ? (
        <p>No prospects yet. Run <code>npm run setup</code> to create the database and load the demo fixtures.</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Business</th><th>City</th><th>Sector</th><th>Division</th><th>Status</th>
                <th>Verified email</th><th>Evidence</th><th>Outreach</th>
              </tr>
            </thead>
            <tbody>
              {prospects.map((p) => {
                const e = outreachEligibility(p.status);
                return (
                  <tr key={p.id}>
                    <td>{p.business_name}</td>
                    <td>{p.city}</td>
                    <td>{p.sector.replace("_", " ")}</td>
                    <td>{p.offering === "conxyou" ? "Conxyou" : "Marvice"}</td>
                    <td>{p.status.replace("_", " ")}</td>
                    <td>{p.verified_emails > 0 ? "Yes" : "Not verified"}</td>
                    <td>{p.verified} verified, {p.not_verified} not verified</td>
                    <td className={e.eligible ? "go" : "skip"}>{e.eligible ? "Eligible" : `Skip: ${e.reason}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
