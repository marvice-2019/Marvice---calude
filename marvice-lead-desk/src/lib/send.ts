import type { AppConfig } from "./config";
import type { Db } from "./db";
import { getDraft, isEmail, validApproval, type Approval } from "./drafts";
import { getProspect } from "./prospects";
import { outreachEligibility } from "./stages";
import { ProviderRejectedError, type MailProvider, type OutgoingEmail, type Reply } from "../integrations/types";

export type SendRefusal =
  | "DRAFT_NOT_FOUND" | "MANUAL_CHANNEL" | "DEMO_MODE" | "SENDER_NOT_VERIFIED" | "SENDER_MISMATCH" | "NO_RECIPIENT" | "NOT_APPROVED"
  | "PROSPECT_NOT_ELIGIBLE" | "ALREADY_SENT" | "SEND_IN_PROGRESS" | "UNCERTAIN_CHECK_SENT_ITEMS" | "PROVIDER_BLOCKER"
  | "PROVIDER_REJECTED" | "OUTCOME_UNCERTAIN";

export type SendResult = { ok: true; messageId: string } | { ok: false; refusal: SendRefusal; detail: string };
const refuse = (refusal: SendRefusal, detail: string): SendResult => ({ ok: false, refusal, detail });

export interface SendRecord { id: number; status: "PENDING" | "SENT" | "FAILED" | "UNCERTAIN"; providerMessageId: string | null; outcome: string | null; attempts: number; startedAt: string; finishedAt: string | null; key: string }
export const sendRecords = (db: Db, draftId: number): SendRecord[] =>
  db.prepare("SELECT id, status, provider_message_id AS providerMessageId, outcome, attempts, started_at AS startedAt, finished_at AS finishedAt, idempotency_key AS key FROM sends WHERE draft_id = ? ORDER BY id DESC").all(draftId) as SendRecord[];

interface Deps { config: AppConfig; mail: MailProvider }
const now = () => new Date().toISOString();
const log = (db: Db, action: string, draftId: number, detail: string) =>
  db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES (?, 'draft', ?, ?)").run(action, draftId, detail);

/** Every rule that must hold before a message may leave. Returns the approval to send, or the refusal. */
function gate(db: Db, draftId: number, { config }: Deps): { approval: Approval; prospectId: number } | SendResult {
  const draft = getDraft(db, draftId);
  if (!draft) return refuse("DRAFT_NOT_FOUND", `Draft ${draftId} does not exist.`);
  if (!isEmail(draft.kind)) return refuse("MANUAL_CHANNEL", "LinkedIn and Instagram messages are copied and sent by hand.");
  if (config.mode !== "LIVE") return refuse("DEMO_MODE", "Not sent. External writes are disabled in DEMO mode.");
  if (!config.senderVerified) return refuse("SENDER_NOT_VERIFIED", `Sender ${config.sender} is not verified. No other sender is used.`);
  if (draft.sender !== config.sender) return refuse("SENDER_MISMATCH", `The draft's sender ${draft.sender} is not the configured sender.`);
  if (draft.to.length === 0) return refuse("NO_RECIPIENT", "The draft has no recipient.");
  const approval = validApproval(db, draft);
  if (!approval) return refuse("NOT_APPROVED", "Not approved, or changed after approval. Review and approve this exact version.");
  const p = getProspect(db, draft.prospectId)!;
  const e = outreachEligibility(p);
  if (!e.eligible) return refuse("PROSPECT_NOT_ELIGIBLE", e.reason!);
  return { approval, prospectId: draft.prospectId };
}

function markSent(db: Db, draftId: number, prospectId: number, key: string, messageId: string, how: string) {
  db.transaction(() => {
    db.prepare("UPDATE sends SET status = 'SENT', provider_message_id = ?, outcome = ?, finished_at = ? WHERE idempotency_key = ?").run(messageId, how, now(), key);
    db.prepare("UPDATE prospects SET stage = 'SENT' WHERE id = ? AND stage IN ('RESEARCHING','QUALIFIED','DRAFTED','APPROVED')").run(prospectId);
    log(db, "sent", draftId, `${messageId} (${how})`);
  })();
}

/**
 * The single path by which an email can leave this app.
 * The idempotency key is the hash of the approved payload, so one approved message can leave once:
 * a second click finds the first attempt and stops. An attempt whose outcome is unknown must be
 * resolved against Sent Items (recoverSend) before any retry.
 */
export async function sendApprovedEmail(db: Db, draftId: number, deps: Deps): Promise<SendResult> {
  const g = gate(db, draftId, deps);
  if ("ok" in g) return g;
  const { approval, prospectId } = g, key = approval.hash, p = approval.payload;

  const attachments: OutgoingEmail["attachments"] = [];
  for (const a of p.attachments) {
    const file = db.prepare("SELECT pdf FROM reports WHERE sha256 = ? AND prospect_id = ?").get(a.sha256, prospectId) as { pdf: Buffer } | undefined;
    if (!file) return refuse("NOT_APPROVED", `The approved attachment ${a.name} is no longer stored. Approve the message again.`);
    attachments.push({ ...a, content: file.pdf });
  }
  if (p.bodyHtml && !deps.mail.capabilities.html) return refuse("PROVIDER_BLOCKER", "The mail provider cannot send the approved formatting. Nothing was sent; the message was not downgraded to plain text.");
  if (attachments.length && !deps.mail.capabilities.attachments) return refuse("PROVIDER_BLOCKER", "The mail provider cannot send the approved attachment. Nothing was sent; the attachment was not dropped.");

  const prior = db.prepare("SELECT status, provider_message_id AS id FROM sends WHERE idempotency_key = ?").get(key) as { status: string; id: string | null } | undefined;
  if (prior?.status === "SENT") return refuse("ALREADY_SENT", `This exact message was already sent (${prior.id}).`);
  if (prior?.status === "PENDING") return refuse("SEND_IN_PROGRESS", "A send of this exact message is already in progress.");
  if (prior?.status === "UNCERTAIN") return refuse("UNCERTAIN_CHECK_SENT_ITEMS", "An earlier attempt has an unknown outcome. Check Sent Items before retrying.");
  try {
    if (prior) db.prepare("UPDATE sends SET status = 'PENDING', attempts = attempts + 1, outcome = NULL, started_at = ?, finished_at = NULL WHERE idempotency_key = ? AND status = 'FAILED'").run(now(), key);
    else db.prepare("INSERT INTO sends (draft_id, idempotency_key, status, started_at) VALUES (?, ?, 'PENDING', ?)").run(draftId, key, now());
  } catch {
    return refuse("SEND_IN_PROGRESS", "A send of this exact message is already in progress.");
  }

  try {
    const { messageId } = await deps.mail.send({ sender: p.sender, to: p.to, cc: p.cc, bcc: p.bcc, subject: p.subject, body: p.body, bodyHtml: p.bodyHtml, attachments }, key);
    markSent(db, draftId, prospectId, key, messageId, "accepted by provider");
    return { ok: true, messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const rejected = err instanceof ProviderRejectedError;
    db.prepare("UPDATE sends SET status = ?, outcome = ?, finished_at = ? WHERE idempotency_key = ?").run(rejected ? "FAILED" : "UNCERTAIN", message, now(), key);
    log(db, rejected ? "send_failed" : "send_uncertain", draftId, message);
    return rejected
      ? refuse("PROVIDER_REJECTED", `The provider refused the message: ${message}. Nothing was sent.`)
      : refuse("OUTCOME_UNCERTAIN", `The send did not confirm (${message}). It may or may not have gone. Check Sent Items before retrying.`);
  }
}

export type RecoverResult = { ok: true; outcome: "FOUND_IN_SENT_ITEMS" | "NOT_SENT_SAFE_TO_RETRY"; messageId?: string } | { ok: false; detail: string };

/** Resolves an attempt with an unknown outcome by looking in Sent Items. It reads only; it never sends. */
export async function recoverSend(db: Db, draftId: number, deps: Deps): Promise<RecoverResult> {
  const row = db.prepare("SELECT idempotency_key AS key FROM sends WHERE draft_id = ? AND status = 'UNCERTAIN' ORDER BY id DESC LIMIT 1").get(draftId) as { key: string } | undefined;
  if (!row) return { ok: false, detail: "No attempt with an unknown outcome on this draft." };
  if (deps.config.mode !== "LIVE") return { ok: false, detail: "Sent Items can only be checked in LIVE mode." };
  let found: { messageId: string } | null;
  try { found = await deps.mail.findSent(row.key); } catch (err) {
    return { ok: false, detail: `Sent Items could not be checked (${err instanceof Error ? err.message : err}). The attempt stays uncertain; do not retry yet.` };
  }
  if (found) {
    const d = getDraft(db, draftId)!;
    markSent(db, draftId, d.prospectId, row.key, found.messageId, "found in Sent Items");
    return { ok: true, outcome: "FOUND_IN_SENT_ITEMS", messageId: found.messageId };
  }
  db.prepare("UPDATE sends SET status = 'FAILED', outcome = 'not in Sent Items; safe to retry', finished_at = ? WHERE idempotency_key = ?").run(now(), row.key);
  log(db, "send_not_in_sent_items", draftId, "safe to retry");
  return { ok: true, outcome: "NOT_SENT_SAFE_TO_RETRY" };
}

/** Read-only look for replies from this lead's saved contacts. Logged; changes nothing in the mailbox. */
export async function checkReplies(db: Db, prospectId: number, deps: Deps): Promise<{ ok: true; replies: Reply[]; note: string } | { ok: false; detail: string }> {
  const from = (db.prepare("SELECT email FROM contacts WHERE prospect_id = ? AND email IS NOT NULL").all(prospectId) as { email: string }[]).map((r) => r.email);
  const first = db.prepare("SELECT MIN(s.started_at) AS at FROM sends s JOIN drafts d ON d.id = s.draft_id WHERE d.prospect_id = ? AND s.status = 'SENT'").get(prospectId) as { at: string | null };
  try {
    const replies = from.length ? await deps.mail.checkReplies(from, first.at ?? new Date(0).toISOString()) : [];
    const note = deps.config.mode === "DEMO" ? "Demo mailbox: no real inbox was read." : from.length ? `${replies.length} repl${replies.length === 1 ? "y" : "ies"} found.` : "No saved email contact to check against.";
    db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('reply_check', 'prospect', ?, ?)").run(prospectId, note);
    return { ok: true, replies, note };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}
