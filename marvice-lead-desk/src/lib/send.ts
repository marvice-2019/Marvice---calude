import type { AppConfig } from "./config";
import type { Db } from "./db";
import { getDraft, isApprovalValid } from "./drafts";
import { outreachEligibility, type ProspectStatus } from "./eligibility";
import type { OutlookAdapter } from "../integrations/types";

export type SendRefusal =
  | "DRAFT_NOT_FOUND" | "MANUAL_CHANNEL" | "DEMO_MODE" | "SENDER_NOT_VERIFIED" | "SENDER_MISMATCH"
  | "NO_RECIPIENT" | "NOT_APPROVED" | "ALREADY_SENT" | "PROSPECT_NOT_ELIGIBLE";

export type SendResult = { ok: true; messageId: string } | { ok: false; refusal: SendRefusal; detail: string };

const refuse = (refusal: SendRefusal, detail: string): SendResult => ({ ok: false, refusal, detail });

/**
 * The single path by which an email can leave this app. Every rule is checked here, on every send.
 * LinkedIn and Instagram drafts never pass: they are copy-ready text the owner sends by hand.
 */
export async function sendApprovedEmail(
  db: Db,
  draftId: number,
  deps: { config: AppConfig; outlook: OutlookAdapter; ownerDirected?: boolean },
): Promise<SendResult> {
  const { config, outlook } = deps;
  const draft = getDraft(db, draftId);
  if (!draft) return refuse("DRAFT_NOT_FOUND", `Draft ${draftId} does not exist.`);
  if (draft.channel !== "email") return refuse("MANUAL_CHANNEL", `${draft.channel} drafts are sent manually by the owner.`);
  if (config.mode !== "LIVE") return refuse("DEMO_MODE", "External writes are disabled in DEMO mode.");
  if (!config.senderVerified) return refuse("SENDER_NOT_VERIFIED", `Sender ${config.sender} is not verified. No fallback sender is used.`);
  if (draft.sender !== config.sender) return refuse("SENDER_MISMATCH", `Draft sender ${draft.sender} is not the configured sender.`);
  if (draft.to.length === 0) return refuse("NO_RECIPIENT", "Draft has no recipient.");
  if (draft.sentAt) return refuse("ALREADY_SENT", `Draft was sent at ${draft.sentAt}.`);
  if (!isApprovalValid(draft)) return refuse("NOT_APPROVED", "Draft is not approved, or was changed after approval.");

  const prospect = db.prepare("SELECT status FROM prospects WHERE id = ?").get(draft.prospectId) as { status: ProspectStatus };
  const eligibility = outreachEligibility(prospect.status, deps.ownerDirected);
  if (!eligibility.eligible) return refuse("PROSPECT_NOT_ELIGIBLE", eligibility.reason ?? "Prospect is not eligible.");

  const { messageId } = await outlook.send({
    sender: draft.sender, to: draft.to, cc: draft.cc, subject: draft.subject, body: draft.body, attachments: draft.attachments,
  });
  db.transaction(() => {
    db.prepare("UPDATE drafts SET sent_at = ? WHERE id = ?").run(new Date().toISOString(), draftId);
    db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('send', 'draft', ?, ?)").run(draftId, messageId);
  })();
  return { ok: true, messageId };
}
