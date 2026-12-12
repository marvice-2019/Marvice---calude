import { createHash } from "node:crypto";
import type { Db } from "./db";

export type Channel = "email" | "linkedin" | "instagram";

/** The fields the owner reviews. Any change to any of them invalidates approval. */
export interface DraftContent {
  sender: string;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  attachments: string[];
}

export interface Draft extends DraftContent {
  id: number;
  prospectId: number;
  channel: Channel;
  approvedHash: string | null;
  approvedAt: string | null;
  sentAt: string | null;
}

export function contentHash(c: DraftContent): string {
  const canonical = JSON.stringify([c.sender, c.to, c.cc, c.subject, c.body, c.attachments]);
  return createHash("sha256").update(canonical).digest("hex");
}

interface DraftRow {
  id: number; prospect_id: number; channel: Channel; sender: string;
  to_json: string; cc_json: string; subject: string; body: string; attachments_json: string;
  approved_hash: string | null; approved_at: string | null; sent_at: string | null;
}

export function getDraft(db: Db, id: number): Draft | undefined {
  const r = db.prepare("SELECT * FROM drafts WHERE id = ?").get(id) as DraftRow | undefined;
  if (!r) return undefined;
  return {
    id: r.id, prospectId: r.prospect_id, channel: r.channel, sender: r.sender,
    to: JSON.parse(r.to_json), cc: JSON.parse(r.cc_json), subject: r.subject, body: r.body,
    attachments: JSON.parse(r.attachments_json),
    approvedHash: r.approved_hash, approvedAt: r.approved_at, sentAt: r.sent_at,
  };
}

/** CC is blank unless explicitly passed for this one draft. */
export function createDraft(
  db: Db,
  input: { prospectId: number; channel: Channel } & Omit<DraftContent, "cc" | "attachments"> & Partial<Pick<DraftContent, "cc" | "attachments">>,
): number {
  const res = db.prepare(
    "INSERT INTO drafts (prospect_id, channel, sender, to_json, cc_json, subject, body, attachments_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    input.prospectId, input.channel, input.sender, JSON.stringify(input.to), JSON.stringify(input.cc ?? []),
    input.subject, input.body, JSON.stringify(input.attachments ?? []),
  );
  return Number(res.lastInsertRowid);
}

/** Edits content. Approval is not cleared here; it simply stops matching (see isApprovalValid). */
export function updateDraft(db: Db, id: number, changes: Partial<DraftContent>): void {
  const current = getDraft(db, id);
  if (!current) throw new Error(`Draft ${id} not found.`);
  const next = { ...current, ...changes };
  db.prepare(
    "UPDATE drafts SET sender = ?, to_json = ?, cc_json = ?, subject = ?, body = ?, attachments_json = ? WHERE id = ?",
  ).run(next.sender, JSON.stringify(next.to), JSON.stringify(next.cc), next.subject, next.body, JSON.stringify(next.attachments), id);
}

/** Records the owner's approval of the draft exactly as it stands now. */
export function approveDraft(db: Db, id: number): string {
  const draft = getDraft(db, id);
  if (!draft) throw new Error(`Draft ${id} not found.`);
  const hash = contentHash(draft);
  db.transaction(() => {
    db.prepare("UPDATE drafts SET approved_hash = ?, approved_at = ? WHERE id = ?").run(hash, new Date().toISOString(), id);
    db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('approve', 'draft', ?, ?)").run(id, hash);
  })();
  return hash;
}

export function isApprovalValid(draft: Draft): boolean {
  return draft.approvedHash !== null && draft.approvedHash === contentHash(draft);
}
