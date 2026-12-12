import Link from "next/link";
import { notFound } from "next/navigation";
import { openDb } from "@/lib/db";
import { outreachEligibility } from "@/lib/eligibility";
import { getProspectDetail, STATUSES, type DraftState } from "@/lib/prospects";
import { addEvidenceAction, createDraftAction, setStatusAction } from "../../actions";

const label = (s: string) => s.replaceAll("_", " ").toLowerCase();
const when = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";

const DRAFT_CHIP: Record<DraftState, [string, string]> = {
  DRAFT: ["Not approved", "chip"],
  APPROVED: ["Approved", "chip chip-ok"],
  CHANGED_AFTER_APPROVAL: ["Changed after approval", "chip chip-skip"],
  SENT: ["Sent", "chip chip-ok"],
};

export default async function ProspectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  const db = openDb();
  let detail;
  try {
    detail = getProspectDetail(db, Number(id));
  } finally {
    db.close();
  }
  if (!detail) notFound();

  const { prospect, contacts, evidence, drafts, responses } = detail;
  const eligibility = outreachEligibility(prospect.status);
  const emails = contacts.filter((c) => c.email);

  return (
    <>
      <Link href="/" className="crumb">← All prospects</Link>
      <h1>{prospect.business_name}</h1>
      <p className="sub">
        {prospect.city} · {label(prospect.sector)} · {prospect.offering === "conxyou" ? "Conxyou" : "Marvice"}
        {prospect.website && <> · {prospect.website}</>}
      </p>

      {ok && <p className="note note-ok" role="status">{ok}</p>}
      {error && <p className="note note-error" role="alert">{error}</p>}
      {!eligibility.eligible && (
        <p className="note note-error">Skip for outreach: {eligibility.reason} Sending stays blocked unless you direct otherwise.</p>
      )}

      <div className="grid2">
        <div>
          <section className="card">
            <h2>Status</h2>
            <form action={setStatusAction} className="inline">
              <input type="hidden" name="prospectId" value={prospect.id} />
              <select name="status" defaultValue={prospect.status} aria-label="Status">
                {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
              </select>
              <button className="btn btn-quiet">Update</button>
            </form>
            {prospect.notes && <p style={{ marginBottom: 0 }}>{prospect.notes}</p>}
          </section>

          <section className="card">
            <h2>Evidence</h2>
            {evidence.length === 0 ? (
              <p className="empty">Nothing recorded yet.</p>
            ) : (
              <ul className="facts">
                {evidence.map((e) => (
                  <li key={e.id} className={e.status === "VERIFIED" ? "fact" : "fact fact-no"}>
                    <span className="fact-field">{label(e.field)}</span>
                    <p>{e.status === "VERIFIED" ? e.value : <><strong>Not verified.</strong> {e.reason}</>}</p>
                    <small>
                      Checked {when(e.checked_at)}
                      {e.source_url && <> · <a href={e.source_url} target="_blank" rel="noreferrer noopener">{e.source_url}</a></>}
                    </small>
                  </li>
                ))}
              </ul>
            )}
            <details>
              <summary>Record a fact</summary>
              <form action={addEvidenceAction}>
                <input type="hidden" name="prospectId" value={prospect.id} />
                <label className="field"><span>Fact <em>e.g. google rating</em></span><input type="text" name="field" required /></label>
                <label className="field"><span>Value <em>only with a source link</em></span><input type="text" name="value" /></label>
                <label className="field"><span>Source link</span><input type="url" name="sourceUrl" placeholder="https://" /></label>
                <label className="field"><span>If not verified, why</span><input type="text" name="reason" /></label>
                <button className="btn btn-quiet">Record</button>
              </form>
            </details>
          </section>

          <section className="card">
            <h2>Contacts</h2>
            {contacts.length === 0 ? (
              <p className="empty">No contact recorded. No address has been guessed.</p>
            ) : (
              <ul className="facts">
                {contacts.map((c) => (
                  <li key={c.id} className={c.email ? "fact" : "fact fact-no"}>
                    <span className="fact-field">{c.role ?? "Contact"}</span>
                    <p>{c.name ?? "Name not known"} · {c.email ?? <strong>Email not verified</strong>}</p>
                    {c.source_url && c.checked_at && (
                      <small>Checked {when(c.checked_at)} · <a href={c.source_url} target="_blank" rel="noreferrer noopener">{c.source_url}</a></small>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div>
          {prospect.demo_path && (
            <section className="card">
              <h2>Concept demo site</h2>
              <p style={{ marginTop: 0 }}>A demo page built for this prospect. Replies left on it appear below.</p>
              <a className="btn" href={prospect.demo_path} target="_blank" rel="noreferrer noopener">Open {prospect.demo_path}</a>
              <h2 style={{ marginTop: 20 }}>Replies from the demo ({responses.length})</h2>
              {responses.length === 0 ? (
                <p className="empty">None yet.</p>
              ) : (
                <ul className="facts">
                  {responses.map((r) => (
                    <li key={r.id} className="fact">
                      <span className="fact-field">{when(r.created_at)}</span>
                      <p>{r.name} · {r.contact}</p>
                      {r.message && <small>{r.message}</small>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="card">
            <h2>Drafts</h2>
            {drafts.length === 0 ? (
              <p className="empty">No drafts yet.</p>
            ) : (
              <ul className="rows" style={{ marginBottom: 16 }}>
                {drafts.map((d) => (
                  <li key={d.id}>
                    <Link href={`/drafts/${d.id}`} className="row" style={{ gridTemplateColumns: "1fr auto" }}>
                      <span><span className="row-meta">{d.channel}</span><br />{d.subject || "No subject"}</span>
                      <span className={DRAFT_CHIP[d.state][1]}>{DRAFT_CHIP[d.state][0]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <details open={drafts.length === 0}>
              <summary>New draft</summary>
              <form action={createDraftAction}>
                <input type="hidden" name="prospectId" value={prospect.id} />
                <label className="field">
                  <span>Channel</span>
                  <select name="channel" defaultValue="email">
                    <option value="email">Email (sent only after your approval)</option>
                    <option value="linkedin">LinkedIn (you copy and send by hand)</option>
                    <option value="instagram">Instagram (you copy and send by hand)</option>
                  </select>
                </label>
                <fieldset className="field" style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
                  <legend style={{ fontSize: 13, fontWeight: 600, marginBottom: 4, padding: 0 }}>To <em style={{ fontStyle: "normal", fontWeight: 400, color: "var(--muted)" }}>email only, verified contacts only</em></legend>
                  {emails.length === 0 ? (
                    <p className="empty">No verified email on this prospect, so an email draft cannot be created.</p>
                  ) : (
                    emails.map((c) => (
                      <label key={c.id} className="check"><input type="checkbox" name="to" value={c.email!} /> {c.email}</label>
                    ))
                  )}
                </fieldset>
                <label className="field"><span>CC <em>blank unless you choose one for this email</em></span><input type="text" name="cc" /></label>
                <label className="field"><span>Subject</span><input type="text" name="subject" /></label>
                <label className="field"><span>Body</span><textarea name="body" required /></label>
                <button className="btn">Create draft</button>
              </form>
            </details>
          </section>
        </div>
      </div>
    </>
  );
}
