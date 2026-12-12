import Link from "next/link";
import { notFound } from "next/navigation";
import { AREAS, CHECK_LABEL, CHECK_STATUSES, gapsByPriority, type Area } from "@/lib/audit";
import { openDb } from "@/lib/db";
import { KINDS, latestApproval, getDraft, validApproval } from "@/lib/drafts";
import { EVIDENCE_LABEL, EVIDENCE_STATUSES, QUALIFICATION_TOPICS } from "@/lib/evidence";
import { followUpQueue, formatIST, todayIST } from "@/lib/followups";
import { activityLog, demoResponses, getLead, type Lead } from "@/lib/prospects";
import { listReports } from "@/lib/report";
import { sendRecords } from "@/lib/send";
import { STAGES, STAGE_LABEL } from "@/lib/stages";
import {
  addCompetitorAction, addEvidenceAction, addFollowUpAction, checkRepliesAction, completeFollowUpAction, createDraftAction,
  generateReportAction, notesAction, overrideAction, saveOfferAction, setStageAction, updateCheckAction,
} from "../../actions";
import { Empty, Flash, SourceLink, StageBadge } from "../../ui";

const TABS = { evidence: "Evidence", audit: "Audit", offer: "Offer", draft: "Draft", followup: "Follow-up" } as const;
type Tab = keyof typeof TABS;
type Db = ReturnType<typeof openDb>;
const Hidden = ({ id }: { id: number }) => <input type="hidden" name="prospectId" value={id} />;

function EvidenceTab({ lead }: { lead: Lead }) {
  const id = lead.prospect.id;
  return (
    <>
      {lead.contradictions.map((c) => (
        <p key={c.topic} className="flash flash-err">Sources disagree on {c.topic.replace(/_/g, " ")}: {c.values.map((v) => `${v.value} (${v.publisher ?? "unknown"})`).join(" vs ")}. Both are kept; neither is used until resolved.</p>
      ))}
      <section className="panel">
        <h2>Qualification</h2>
        <ul className="checks">
          {Object.entries(QUALIFICATION_TOPICS).map(([topic, label]) => {
            const e = lead.evidence.find((x) => x.topic === topic);
            return <li key={topic}><span className={`badge ev-${(e?.status ?? "NOT_VERIFIED").toLowerCase()}`}>{e ? EVIDENCE_LABEL[e.status] : "Not checked"}</span><strong>{label}</strong><span>{e ? e.observed ?? e.reason : "No evidence row yet."}</span></li>;
          })}
          <li><span className={`badge ${lead.prospect.city ? "badge-ok" : "badge-warn"}`}>{lead.prospect.city ? "Recorded" : "Missing"}</span><strong>City</strong><span>{[lead.prospect.area, lead.prospect.city].filter(Boolean).join(", ") || "Not recorded."}</span></li>
          <li><span className={`badge ${lead.qualification.parts.credibleContact ? "badge-ok" : "badge-warn"}`}>{lead.qualification.parts.credibleContact ? "Recorded" : "Missing"}</span><strong>Public business contact</strong><span>{lead.contacts.length ? `${lead.contacts.length} on file (see above).` : "None on file. Never guessed."}</span></li>
        </ul>
        {lead.qualification.caution && <p className="muted">{lead.qualification.caution}</p>}
      </section>

      <section className="panel">
        <h2>Evidence ({lead.evidence.length})</h2>
        {lead.evidence.length === 0 && <Empty>No evidence yet. Add one row per claim, with where it was seen.</Empty>}
        <ul className="evidence">
          {lead.evidence.map((e) => (
            <li key={e.id}>
              <div className="ev-head">
                <span className={`badge ev-${e.status.toLowerCase()}`}>{EVIDENCE_LABEL[e.status]}</span>
                {e.historical && <span className="badge badge-muted">Historical record</span>}
                {e.confidence && <span className="badge badge-muted">Confidence: {e.confidence}</span>}
                <span className="muted">#{e.id} · {e.topic.replace(/_/g, " ")}</span>
              </div>
              <p className="claim">{e.claim}</p>
              {e.observed && <p><strong>Observed:</strong> {e.observed}{e.value ? ` (figure: ${e.value})` : ""}</p>}
              {e.reason && <p><strong>{e.status === "NOT_VERIFIED" ? "Why not verified" : "Rests on"}:</strong> {e.reason}</p>}
              <p className="ev-src">{e.publisher ?? "No publisher"} · checked {formatIST(e.checkedAt)} · <SourceLink url={e.sourceUrl} /></p>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Add evidence</h2>
        <form action={addEvidenceAction} className="grid">
          <Hidden id={id} />
          <label>Topic<input name="topic" required placeholder="buying_trigger, google_rating, opening_hours" list="topics" /></label>
          <datalist id="topics">{Object.keys(QUALIFICATION_TOPICS).map((t) => <option key={t} value={t} />)}</datalist>
          <label>Status<select name="status" required defaultValue="">{[<option key="" value="" disabled>Choose</option>, ...EVIDENCE_STATUSES.map((s) => <option key={s} value={s}>{EVIDENCE_LABEL[s]}</option>)]}</select></label>
          <label className="wide">Claim<input name="claim" required /></label>
          <label className="wide">What was directly observed<textarea name="observed" rows={2} placeholder="Leave empty for Not verified" /></label>
          <label>Figure or date, if any<input name="value" /></label>
          <label>Confidence<select name="confidence" defaultValue=""><option value="">Not set</option><option>high</option><option>medium</option><option>low</option></select></label>
          <label>Publisher<input name="publisher" placeholder="Company website, official account, listing" /></label>
          <label>URL<input name="sourceUrl" type="url" placeholder="https://" /></label>
          <label className="wide">Why not verified, or what an inference rests on<textarea name="reason" rows={2} /></label>
          <button className="btn">Save evidence</button>
        </form>
      </section>
    </>
  );
}

function AuditTab({ lead, open }: { lead: Lead; open?: string }) {
  const id = lead.prospect.id, s = lead.auditSummary;
  const usable = lead.evidence.filter((e) => e.status === "VERIFIED_OBSERVATION" || e.status === "REPORTED_BY_SOURCE");
  return (
    <>
      <section className="panel">
        <h2>Public audit</h2>
        <ul className="stats">
          <li><strong>{s.scorePercent === null ? "Not scored" : `${s.scorePercent}%`}</strong> score: {s.works} of {s.verified} verified checks work</li>
          <li><strong>{s.coveragePercent}%</strong> coverage: {s.verified} of {s.applicable} checks verified</li>
          <li><strong>{s.notVerified}</strong> not verified</li>
          <li><strong>{s.notChecked}</strong> not checked yet</li>
        </ul>
        <p className="muted">Only verified checks are scored. A check that could not be verified is shown as Not verified and is never counted as a problem. Do not submit real forms or buy anything while auditing.</p>
      </section>
      {(Object.keys(AREAS) as Area[]).map((area) => (
        <section className="panel" key={area}>
          <h2>{AREAS[area]}</h2>
          {lead.audit.filter((c) => c.area === area).map((c) => {
            const ev = lead.evidence.find((e) => e.id === c.evidenceId);
            return (
              <details key={c.key} className="check" open={open === c.key}>
                <summary><span className={`badge ck-${c.status.toLowerCase()}`}>{CHECK_LABEL[c.status]}</span><span>{c.label}</span></summary>
                {ev && <p><strong>Evidence #{ev.id}:</strong> {ev.observed} ({EVIDENCE_LABEL[ev.status]}, {ev.publisher}) <SourceLink url={ev.sourceUrl}>source</SourceLink></p>}
                {c.note && <p><strong>Note:</strong> {c.note}</p>}
                {c.status === "GAP" && <dl className="gap"><dt>Likely customer impact</dt><dd>{c.impact}</dd><dt>Recommended fix</dt><dd>{c.fix}</dd><dt>How to verify it</dt><dd>{c.verify}</dd></dl>}
                <form action={updateCheckAction} className="grid">
                  <Hidden id={id} /><input type="hidden" name="key" value={c.key} />
                  <label>Result<select name="status" defaultValue={c.status}>{CHECK_STATUSES.map((x) => <option key={x} value={x}>{CHECK_LABEL[x]}</option>)}</select></label>
                  <label>Evidence it rests on<select name="evidenceId" defaultValue={c.evidenceId ?? ""}><option value="">None</option>{usable.map((e) => <option key={e.id} value={e.id}>#{e.id} {e.claim.slice(0, 60)}</option>)}</select></label>
                  <label className="wide">Note (what was tried, or why it could not be checked)<textarea name="note" rows={2} defaultValue={c.note ?? ""} /></label>
                  <label className="wide">Likely customer impact (gaps only)<textarea name="impact" rows={2} defaultValue={c.impact ?? ""} /></label>
                  <label className="wide">Recommended fix<textarea name="fix" rows={2} defaultValue={c.fix ?? ""} /></label>
                  <label className="wide">How to verify it<textarea name="verify" rows={2} defaultValue={c.verify ?? ""} /></label>
                  <label>Priority<select name="priority" defaultValue={c.priority}><option value={1}>1 Do first</option><option value={2}>2</option><option value={3}>3</option></select></label>
                  <button className="btn">Save check</button>
                </form>
              </details>
            );
          })}
          {area === "competitors" && (
            <>
              {lead.competitors.map((c) => <p key={c.id}><strong>{c.name}, {c.locality}:</strong> {c.journeyNotes} <SourceLink url={c.sourceUrl}>source</SourceLink></p>)}
              <form action={addCompetitorAction} className="grid">
                <Hidden id={id} />
                <label>Competitor name<input name="name" required /></label>
                <label>Locality<input name="locality" required /></label>
                <label className="wide">Source link<input name="sourceUrl" type="url" required placeholder="https://" /></label>
                <label className="wide">Same customer journey, what was seen<textarea name="journeyNotes" rows={2} required /></label>
                <button className="btn">Add competitor</button>
              </form>
            </>
          )}
        </section>
      ))}
    </>
  );
}

function OfferTab({ lead, db }: { lead: Lead; db: Db }) {
  const id = lead.prospect.id, o = lead.offer, gaps = gapsByPriority(lead.audit), reports = listReports(db, id);
  return (
    <>
      <section className="panel">
        <h2>One paid scope</h2>
        <p className="muted">Tie the scope to the lead&apos;s biggest verified gap. A free public review is allowed; the scope is paid. No free trial, no promised outcome, and no price in the report until you approve it here.</p>
        <form action={saveOfferAction} className="grid">
          <Hidden id={id} />
          <label className="wide">Biggest gap<select name="gapCheckId" defaultValue={o?.gapCheckId ?? gaps[0]?.id ?? ""}><option value="">No verified gap yet</option>{gaps.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></label>
          <label className="wide">Scope title<input name="scopeTitle" required defaultValue={o?.scopeTitle ?? ""} /></label>
          <label className="wide">What it covers<textarea name="scopeBody" rows={3} required defaultValue={o?.scopeBody ?? ""} /></label>
          <label className="wide">Do first<textarea name="firstStep" rows={2} required defaultValue={o?.firstStep ?? ""} /></label>
          <label className="wide">What not to do<textarea name="notToDo" rows={2} defaultValue={o?.notToDo ?? ""} /></label>
          <label className="wide">Days 1 to 30<textarea name="plan30" rows={2} defaultValue={o?.plan30 ?? ""} /></label>
          <label className="wide">Days 31 to 60<textarea name="plan60" rows={2} defaultValue={o?.plan60 ?? ""} /></label>
          <label className="wide">Days 61 to 90<textarea name="plan90" rows={2} defaultValue={o?.plan90 ?? ""} /></label>
          <label className="wide">Limitations to state<textarea name="limitations" rows={2} defaultValue={o?.limitations ?? ""} /></label>
          <label>Price (with GST shown separately)<input name="priceText" defaultValue={o?.priceText ?? ""} placeholder="Left out until approved" /></label>
          <label className="check-inline"><input type="checkbox" name="priceApproved" defaultChecked={o?.priceApproved} /> I approve showing this price</label>
          <button className="btn">Save offer</button>
        </form>
      </section>
      <section className="panel">
        <h2>Report</h2>
        <p>Preview the report, then save a PDF. A cover email attaches a saved PDF, byte for byte.</p>
        <div className="actions">
          <Link href={`/prospects/${id}/report`} className="btn btn-ghost">Preview report</Link>
          <form action={generateReportAction}><Hidden id={id} /><button className="btn btn-gold">Generate PDF</button></form>
        </div>
        {reports.length ? (
          <ul className="rows">{reports.map((r) => (
            <li key={r.id}><div><strong>{r.filename}</strong><p className="muted">{formatIST(r.createdAt)} · {Math.round(r.size / 1024)} KB · sha256 {r.sha256.slice(0, 12)}…</p></div>
              <div className="actions"><a className="btn btn-ghost" href={`/reports/${r.id}/pdf`} target="_blank" rel="noreferrer">Preview</a><a className="btn btn-ghost" href={`/reports/${r.id}/pdf?download=1`}>Download</a></div></li>
          ))}</ul>
        ) : <Empty>No PDF saved yet.</Empty>}
      </section>
    </>
  );
}

function DraftTab({ lead, db }: { lead: Lead; db: Db }) {
  const id = lead.prospect.id;
  return (
    <>
      <section className="panel">
        <h2>Create a draft</h2>
        {!lead.eligibility.eligible && <p className="flash flash-err">This lead is not in the outreach queue. {lead.eligibility.reason} A draft can be written but not approved without an override.</p>}
        <p className="muted">Drafts start from this lead&apos;s saved findings. Email recipients can only be chosen from saved public contacts. LinkedIn and Instagram messages are copied and sent by hand; the first one is short, with no links or pricing.</p>
        <div className="actions">
          {Object.entries(KINDS).map(([kind, label]) => (
            <form action={createDraftAction} key={kind}><Hidden id={id} /><input type="hidden" name="kind" value={kind} /><button className="btn">{label}</button></form>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>Drafts ({lead.drafts.length})</h2>
        {lead.drafts.length === 0 && <Empty>No draft yet.</Empty>}
        <ul className="rows">
          {lead.drafts.map((d) => {
            const full = getDraft(db, d.id)!, approved = validApproval(db, full), last = latestApproval(db, d.id), send = sendRecords(db, d.id)[0];
            const state = send?.status === "SENT" ? "Sent" : send?.status === "UNCERTAIN" ? "Outcome uncertain" : approved ? "Approved" : last ? "Changed since approval" : "Not approved";
            return (
              <li key={d.id}>
                <div><strong>{KINDS[d.kind as keyof typeof KINDS]}</strong> <span className={`badge ${state === "Sent" || state === "Approved" ? "badge-ok" : "badge-warn"}`}>{state}</span>
                  <p className="muted">Version {d.version} · {full.subject || full.body.slice(0, 80)}</p></div>
                <Link href={`/drafts/${d.id}`} className="btn btn-ghost">Review</Link>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function FollowUpTab({ lead, db }: { lead: Lead; db: Db }) {
  const id = lead.prospect.id, p = lead.prospect;
  const reminders = followUpQueue(db, { prospectId: id, includeDone: true }), log = activityLog(db, id), replies = demoResponses(db, id);
  return (
    <>
      <section className="panel">
        <h2>Follow-up reminder</h2>
        <p className="muted">Dates are in Asia/Kolkata. Today is {todayIST()}. A reminder sends nothing.</p>
        <form action={addFollowUpAction} className="grid">
          <Hidden id={id} />
          <label>Follow up on<input type="date" name="dueDate" required min={todayIST()} /></label>
          <label className="wide">What for<input name="note" required /></label>
          <button className="btn">Set reminder</button>
        </form>
        <ul className="rows">
          {reminders.map((f) => (
            <li key={f.id}><div><span className={`badge ${f.status === "DONE" ? "badge-muted" : f.overdue ? "badge-blocked" : "badge-warn"}`}>{f.status === "DONE" ? "Done" : f.overdue ? "Overdue" : "Open"} {f.dueDate}</span><p>{f.note}</p></div>
              {f.status === "OPEN" && <form action={completeFollowUpAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="returnTo" value={`/prospects/${id}?tab=followup`} /><button className="btn btn-ghost">Mark done</button></form>}</li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2>Replies</h2>
        <p className="muted">Looks for replies from this lead&apos;s saved email contacts. Read-only: it marks nothing as read and sends nothing.</p>
        <form action={checkRepliesAction}><Hidden id={id} /><button className="btn">Check for replies</button></form>
        {replies.length > 0 && <><h3>From the concept page</h3><ul className="evidence">{replies.map((r, i) => <li key={i}><p><strong>{r.name}</strong>, {r.contact} · {formatIST(r.createdAt)}</p><p>{r.message ?? "No message."}</p><p className="muted">Typed by a visitor. Treat as unverified text.</p></li>)}</ul></>}
      </section>
      <section className="panel">
        <h2>Private notes</h2>
        <p className="muted">For your eyes only. Never included in a report, an email or the Excel export.</p>
        <form action={notesAction} className="grid">
          <Hidden id={id} />
          <label className="wide">Notes<textarea name="privateNotes" rows={4} defaultValue={p.privateNotes ?? ""} /></label>
          <label className="wide">Next action (leave empty to use the suggested one)<input name="nextAction" defaultValue={p.nextAction ?? ""} /></label>
          <button className="btn">Save notes</button>
        </form>
      </section>
      <section className="panel">
        <h2>Activity log</h2>
        {log.length ? <ul className="log">{log.map((l, i) => <li key={i}><time>{formatIST(l.at)}</time><strong>{l.action.replace(/_/g, " ")}</strong><span>{l.detail}</span></li>)}</ul> : <Empty>Nothing logged yet.</Empty>}
      </section>
    </>
  );
}

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; ok?: string; error?: string; open?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const db = openDb(), lead = getLead(db, Number(id));
  if (!lead) notFound();
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "evidence";
  const { prospect: p, qualification: q, eligibility: e } = lead;

  return (
    <>
      <p className="crumb"><Link href="/">Queue</Link> / {p.businessName}</p>
      <Flash ok={sp.ok} error={sp.error} />
      <section className="panel lead-top">
        <div className="lead-head">
          <h1>{p.businessName}</h1><StageBadge lead={lead} />
          <span className="score" title="Verified problem 40, recent trigger 20, relevant offer 20, public contact 20">{q.score}</span>
        </div>
        <p className="lead-meta">{[p.area, p.city, p.sector, p.domain, p.origin === "import" ? "imported" : p.origin].filter(Boolean).join(" · ")}
          {p.demoPath && <> · <Link href={p.demoPath}>concept page</Link></>}</p>
        <dl className="next-facts">
          <div><dt>Strongest buying signal</dt><dd>{q.strongestSignal}</dd></div>
          <div><dt>Unresolved questions ({q.unresolved.length})</dt><dd>{q.unresolved.length ? <ul>{q.unresolved.map((u) => <li key={u}>{u}</li>)}</ul> : "None"}</dd></div>
          <div><dt>One next action</dt><dd><strong>{e.eligible ? q.nextAction : `Skip. ${e.reason}`}</strong></dd></div>
        </dl>
        {!e.eligible && <p className="flash flash-err">Not in the outreach queue. {e.reason}</p>}
        {e.overridden && <p className="flash flash-ok">In the queue by your override: {p.overrideReason}</p>}
        <div className="lead-forms">
          <form action={setStageAction} className="inline">
            <Hidden id={p.id} /><input type="hidden" name="tab" value={tab} />
            <label>Stage<select name="stage" defaultValue={p.stage}>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select></label>
            <button className="btn btn-ghost">Set stage</button>
          </form>
          {(p.stage === "HOLD" || p.relationship !== "NONE") && (
            <form action={overrideAction} className="inline">
              <Hidden id={p.id} />
              <label>Override reason (empty removes it)<input name="reason" defaultValue={p.overrideReason ?? ""} placeholder="Why this one lead may be contacted" /></label>
              <button className="btn btn-ghost">Save override</button>
            </form>
          )}
        </div>
        <h2>Public business contacts</h2>
        {lead.contacts.length ? (
          <ul className="contacts">{lead.contacts.map((c) => (
            <li key={c.id}><span><strong>{c.name ?? "Unnamed"}</strong>{c.role ? `, ${c.role}` : ""}</span>
              <span>{[c.email, c.phone].filter(Boolean).join(" · ")} {c.profileUrl && <SourceLink url={c.profileUrl}>profile</SourceLink>}</span>
              <span className="muted">{c.origin === "imported" ? "From your imported sheet, not re-checked" : c.sourceUrl ? <>Seen at <SourceLink url={c.sourceUrl}>source</SourceLink>, {c.checkedAt ? formatIST(c.checkedAt) : ""}</> : "No way to reach them recorded"}</span></li>
          ))}</ul>
        ) : <Empty>No public contact on file. None is ever guessed.</Empty>}
      </section>

      <nav className="tabs" aria-label="Lead sections">
        {(Object.keys(TABS) as Tab[]).map((t) => <Link key={t} href={`/prospects/${p.id}?tab=${t}`} aria-current={t === tab ? "page" : undefined}>{TABS[t]}</Link>)}
      </nav>
      {tab === "evidence" && <EvidenceTab lead={lead} />}
      {tab === "audit" && <AuditTab lead={lead} open={sp.open} />}
      {tab === "offer" && <OfferTab lead={lead} db={db} />}
      {tab === "draft" && <DraftTab lead={lead} db={db} />}
      {tab === "followup" && <FollowUpTab lead={lead} db={db} />}
    </>
  );
}
