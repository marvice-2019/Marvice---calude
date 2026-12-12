import Link from "next/link";
import { notFound } from "next/navigation";
import { getIntegrations } from "@/integrations";
import { loadConfig } from "@/lib/config";
import { openDb } from "@/lib/db";
import { KINDS, getDraft, isEmail, latestApproval, payloadHash, payloadOf, validApproval } from "@/lib/drafts";
import { formatIST } from "@/lib/followups";
import { getLead } from "@/lib/prospects";
import { listReports } from "@/lib/report";
import { sendRecords } from "@/lib/send";
import { approveDraftAction, recoverSendAction, sendDraftAction, updateDraftAction } from "../../actions";
import { Flash } from "../../ui";

export default async function DraftPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const db = openDb(), draft = getDraft(db, Number(id));
  if (!draft) notFound();
  const config = loadConfig(), lead = getLead(db, draft.prospectId)!, email = isEmail(draft.kind);
  const payload = payloadOf(db, draft), approval = validApproval(db, draft), last = latestApproval(db, draft.id);
  const sends = sendRecords(db, draft.id), latest = sends[0], reports = listReports(db, draft.prospectId);
  const emails = lead.contacts.filter((c) => c.email);
  const locked = !!latest && latest.status !== "FAILED";
  const liveReady = config.mode === "LIVE" && config.senderVerified && getIntegrations(config).kind !== "not-connected";

  return (
    <>
      <p className="crumb"><Link href="/">Queue</Link> / <Link href={`/prospects/${draft.prospectId}?tab=draft`}>{lead.prospect.businessName}</Link> / {KINDS[draft.kind]}</p>
      <Flash ok={sp.ok} error={sp.error} />

      <section className="panel approval">
        <p className="eyebrow">Exactly what would be sent · version {draft.version}</p>
        <h1>{KINDS[draft.kind]}</h1>
        <dl className="envelope">
          <div><dt>From</dt><dd>{payload.sender}</dd></div>
          {email && <div><dt>To</dt><dd>{payload.to.join(", ") || <span className="warn">No recipient. This lead has no saved public email.</span>}</dd></div>}
          {email && <div><dt>CC</dt><dd>{payload.cc.join(", ") || "Blank"}</dd></div>}
          {email && <div><dt>BCC</dt><dd>{payload.bcc.join(", ") || "Blank"}</dd></div>}
          {email && <div><dt>Subject</dt><dd>{payload.subject}</dd></div>}
          {email && <div><dt>Attachments</dt><dd>{payload.attachments.length ? payload.attachments.map((a) => <span key={a.sha256}>{a.name} <span className="muted">(sha256 {a.sha256.slice(0, 12)}…)</span></span>) : "None"}</dd></div>}
          <div><dt>Payload hash</dt><dd className="mono">{payloadHash(payload).slice(0, 24)}…</dd></div>
        </dl>
        <h2>Message</h2>
        <pre className="message">{payload.body}</pre>
        {payload.bodyHtml && <><h2>Formatted version</h2><iframe className="html-preview" title="Formatted email preview" sandbox="" srcDoc={payload.bodyHtml} /></>}
        {payload.attachments.length > 0 && draft.reportId && <p><a className="btn btn-ghost" href={`/reports/${draft.reportId}/pdf`} target="_blank" rel="noreferrer">Open the attached PDF</a></p>}
        {!email && <p className="flash flash-ok">Manual channel. Copy this text and send it yourself from {draft.kind === "linkedin" ? "LinkedIn" : "Instagram"}. This app never logs in to or sends from social accounts.</p>}

        <div className="approval-state">
          {approval
            ? <p className="flash flash-ok">Approved by {approval.approvedBy} on {formatIST(approval.approvedAt)}, version {approval.version}. Any change cancels this approval.</p>
            : last ? <p className="flash flash-err">Changed since it was approved on {formatIST(last.approvedAt)}. That approval no longer applies.</p>
            : <p className="flash flash-err">Not approved.</p>}
          <div className="actions">
            {!approval && !locked && <form action={approveDraftAction}><input type="hidden" name="draftId" value={draft.id} /><button className="btn btn-gold">Approve exactly as shown</button></form>}
            {email && approval && latest?.status !== "SENT" && latest?.status !== "UNCERTAIN" && (
              <form action={sendDraftAction}><input type="hidden" name="draftId" value={draft.id} /><button className="btn btn-gold">Send this approved email</button></form>
            )}
            {latest?.status === "UNCERTAIN" && <form action={recoverSendAction}><input type="hidden" name="draftId" value={draft.id} /><button className="btn btn-gold">Check Sent Items before retrying</button></form>}
          </div>
          {email && <p className="muted">{config.mode === "DEMO" ? "DEMO mode: Send is refused and nothing leaves this machine." : liveReady ? "LIVE: this send goes out once, from the sender above." : "LIVE, but the mailbox is not connected or the sender is not verified. Send will stop and say why."}</p>}
        </div>

        {sends.length > 0 && (
          <><h2>Send log</h2>
            <ul className="log">{sends.map((s) => <li key={s.id}><time>{formatIST(s.startedAt)}</time><strong>{s.status}</strong><span>{s.providerMessageId ? `Provider message ID ${s.providerMessageId}. ` : ""}{s.outcome ?? ""} Attempts: {s.attempts}. Key {s.key.slice(0, 12)}…</span></li>)}</ul></>
        )}
      </section>

      {!locked && (
        <section className="panel">
          <h2>Edit</h2>
          <p className="muted">Saving creates a new version and cancels any approval.</p>
          <form action={updateDraftAction} className="grid">
            <input type="hidden" name="draftId" value={draft.id} />
            {email && (
              <fieldset className="wide"><legend>To (saved public contacts of this lead only)</legend>
                {emails.length ? emails.map((c) => <label key={c.id} className="check-inline"><input type="checkbox" name="to" value={c.email!} defaultChecked={draft.to.includes(c.email!)} /> {c.name ?? "Unnamed"} &lt;{c.email}&gt;{c.origin === "imported" ? " (imported)" : ""}</label>)
                  : <p className="warn">No public email is saved for this lead, so this email cannot be approved or sent. Find one on a public source and save it with its link first.</p>}
              </fieldset>
            )}
            {email && <label>CC (blank unless you choose)<input name="cc" defaultValue={draft.cc.join(", ")} /></label>}
            {email && <label>BCC (blank unless you choose)<input name="bcc" defaultValue={draft.bcc.join(", ")} /></label>}
            {email && <label className="wide">Subject<input name="subject" defaultValue={draft.subject} required /></label>}
            {draft.kind === "cover_email" && (
              <label className="wide">Attached PDF<select name="reportId" defaultValue={draft.reportId ?? ""}>{reports.map((r) => <option key={r.id} value={r.id}>{r.filename} · {formatIST(r.createdAt)}</option>)}</select></label>
            )}
            {draft.kind === "audit_email"
              ? <><input type="hidden" name="body" value={draft.body} /><p className="wide muted">The message and its formatted version are built from this lead&apos;s findings so they always match. To change the wording, change the finding on the Audit tab and create a new audit email.</p></>
              : <label className="wide">Message<textarea name="body" rows={email ? 14 : 6} defaultValue={draft.body} required /></label>}
            <button className="btn">Save as new version</button>
          </form>
        </section>
      )}
    </>
  );
}
