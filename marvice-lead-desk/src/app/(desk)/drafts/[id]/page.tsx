import Link from "next/link";
import { notFound } from "next/navigation";
import { loadConfig } from "@/lib/config";
import { openDb } from "@/lib/db";
import { getDraft } from "@/lib/drafts";
import { draftState, getProspectDetail } from "@/lib/prospects";
import { approveDraftAction, sendDraftAction, updateDraftAction } from "../../actions";

const when = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";

export default async function DraftPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  const config = loadConfig();
  const db = openDb();
  let draft, detail;
  try {
    draft = getDraft(db, Number(id));
    detail = draft && getProspectDetail(db, draft.prospectId);
  } finally {
    db.close();
  }
  if (!draft || !detail) notFound();

  const state = draftState(draft);
  const isEmail = draft.channel === "email";
  const verifiedEmails = detail.contacts.filter((c) => c.email).map((c) => c.email!);

  return (
    <>
      <Link href={`/prospects/${draft.prospectId}`} className="crumb">← {detail.prospect.business_name}</Link>
      <h1>{isEmail ? "Email draft" : `${draft.channel === "linkedin" ? "LinkedIn" : "Instagram"} draft`}</h1>
      <p className="sub">
        {isEmail
          ? "Review every field below. Approval covers exactly what is shown; any later edit cancels it."
          : "This channel is never sent by the app. Copy the text and send it yourself."}
      </p>

      {ok && <p className="note note-ok" role="status">{ok}</p>}
      {error && <p className="note note-error" role="alert">{error}</p>}
      {state === "CHANGED_AFTER_APPROVAL" && (
        <p className="note note-error">This draft was changed after it was approved. It cannot be sent until you approve it again.</p>
      )}
      {state === "SENT" && <p className="note note-ok">Sent {when(draft.sentAt!)}.</p>}

      <div className="grid2">
        <section className="card">
          <h2>Exactly what will go out</h2>
          <dl className="sheet">
            {isEmail && (
              <>
                <dt>Sender</dt><dd>{draft.sender}{draft.sender === config.sender && !config.senderVerified && " (not verified yet)"}</dd>
                <dt>To</dt><dd>{draft.to.join(", ")}</dd>
                <dt>CC</dt><dd>{draft.cc.length ? draft.cc.join(", ") : "None"}</dd>
                <dt>Subject</dt><dd>{draft.subject}</dd>
                <dt>Attachments</dt><dd>{draft.attachments.length ? draft.attachments.join(", ") : "None"}</dd>
              </>
            )}
            <dt>Status</dt>
            <dd>
              {state === "DRAFT" && "Not approved"}
              {state === "APPROVED" && `Approved ${when(draft.approvedAt!)}`}
              {state === "CHANGED_AFTER_APPROVAL" && "Approval cancelled by a later edit"}
              {state === "SENT" && "Sent"}
            </dd>
          </dl>
          <p className="fact-field" style={{ margin: "16px 0 6px" }}>Body</p>
          <pre className="bodytext">{draft.body}</pre>

          {isEmail && state !== "SENT" && (
            <div className="actions" style={{ marginTop: 16 }}>
              <form action={approveDraftAction}>
                <input type="hidden" name="draftId" value={draft.id} />
                <button className="btn btn-go" disabled={state === "APPROVED"}>
                  {state === "APPROVED" ? "Approved" : "Approve exactly as shown"}
                </button>
              </form>
              <form action={sendDraftAction}>
                <input type="hidden" name="draftId" value={draft.id} />
                <button className="btn" disabled={state !== "APPROVED"}>Send this email</button>
              </form>
            </div>
          )}
          {isEmail && config.mode === "DEMO" && state !== "SENT" && (
            <p className="note note-info" style={{ margin: "16px 0 0" }}>DEMO mode: Send is refused by design. Nothing leaves this machine.</p>
          )}
        </section>

        {state !== "SENT" && (
          <section className="card">
            <h2>Edit</h2>
            <form action={updateDraftAction}>
              <input type="hidden" name="draftId" value={draft.id} />
              {isEmail && (
                <>
                  <fieldset className="field" style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
                    <legend style={{ fontSize: 13, fontWeight: 600, marginBottom: 4, padding: 0 }}>To</legend>
                    {verifiedEmails.map((email) => (
                      <label key={email} className="check">
                        <input type="checkbox" name="to" value={email} defaultChecked={draft.to.includes(email)} /> {email}
                      </label>
                    ))}
                  </fieldset>
                  <label className="field"><span>CC <em>blank unless you choose one</em></span><input type="text" name="cc" defaultValue={draft.cc.join(", ")} /></label>
                </>
              )}
              <label className="field"><span>Subject</span><input type="text" name="subject" defaultValue={draft.subject} /></label>
              <label className="field"><span>Body</span><textarea name="body" defaultValue={draft.body} required /></label>
              <button className="btn btn-quiet">Save changes</button>
            </form>
          </section>
        )}
      </div>
    </>
  );
}
