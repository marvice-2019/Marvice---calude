import type { Db } from "./db";
import { getDraft, isApprovalValid, type Channel, type Draft } from "./drafts";
import type { ProspectStatus } from "./eligibility";

export const STATUSES: ProspectStatus[] = [
  "NEW", "RESEARCHING", "READY", "CONTACTED", "HOLD", "LIVE_PROPOSAL", "EXISTING_CLIENT", "CLOSED",
];

export interface ProspectSummary {
  id: number; business_name: string; sector: string; city: string; offering: string; status: ProspectStatus;
  demo_path: string | null; verified_emails: number; verified: number; not_verified: number; responses: number;
}

export interface Prospect {
  id: number; business_name: string; sector: string; city: string; offering: string; website: string | null;
  status: ProspectStatus; notes: string | null; demo_path: string | null;
}
export interface Contact { id: number; name: string | null; role: string | null; email: string | null; source_url: string | null; checked_at: string | null }
export interface Evidence {
  id: number; field: string; value: string | null; status: "VERIFIED" | "NOT_VERIFIED";
  reason: string | null; source_url: string | null; checked_at: string;
}
export interface DemoResponse { id: number; name: string; contact: string; message: string | null; created_at: string }

export type DraftState = "DRAFT" | "APPROVED" | "CHANGED_AFTER_APPROVAL" | "SENT";
export interface DraftSummary { id: number; channel: Channel; subject: string; state: DraftState }

export interface ProspectDetail {
  prospect: Prospect; contacts: Contact[]; evidence: Evidence[]; drafts: DraftSummary[]; responses: DemoResponse[];
}

export function draftState(draft: Draft): DraftState {
  if (draft.sentAt) return "SENT";
  if (draft.approvedHash === null) return "DRAFT";
  return isApprovalValid(draft) ? "APPROVED" : "CHANGED_AFTER_APPROVAL";
}

export function listProspects(db: Db): ProspectSummary[] {
  return db.prepare(`
    SELECT p.id, p.business_name, p.sector, p.city, p.offering, p.status, p.demo_path,
      (SELECT COUNT(*) FROM contacts c WHERE c.prospect_id = p.id AND c.email IS NOT NULL) AS verified_emails,
      (SELECT COUNT(*) FROM evidence e WHERE e.prospect_id = p.id AND e.status = 'VERIFIED') AS verified,
      (SELECT COUNT(*) FROM evidence e WHERE e.prospect_id = p.id AND e.status = 'NOT_VERIFIED') AS not_verified,
      (SELECT COUNT(*) FROM demo_responses r WHERE r.prospect_id = p.id) AS responses
    FROM prospects p ORDER BY p.id
  `).all() as ProspectSummary[];
}

export function getProspectDetail(db: Db, id: number): ProspectDetail | undefined {
  const prospect = db.prepare(
    "SELECT id, business_name, sector, city, offering, website, status, notes, demo_path FROM prospects WHERE id = ?",
  ).get(id) as Prospect | undefined;
  if (!prospect) return undefined;
  const draftIds = db.prepare("SELECT id FROM drafts WHERE prospect_id = ? ORDER BY id DESC").all(id) as { id: number }[];
  return {
    prospect,
    contacts: db.prepare("SELECT id, name, role, email, source_url, checked_at FROM contacts WHERE prospect_id = ? ORDER BY id").all(id) as Contact[],
    evidence: db.prepare("SELECT id, field, value, status, reason, source_url, checked_at FROM evidence WHERE prospect_id = ? ORDER BY id").all(id) as Evidence[],
    drafts: draftIds.map(({ id: draftId }) => {
      const d = getDraft(db, draftId)!;
      return { id: d.id, channel: d.channel, subject: d.subject, state: draftState(d) };
    }),
    responses: db.prepare("SELECT id, name, contact, message, created_at FROM demo_responses WHERE prospect_id = ? ORDER BY id DESC").all(id) as DemoResponse[],
  };
}

export function setProspectStatus(db: Db, id: number, status: string): boolean {
  if (!STATUSES.includes(status as ProspectStatus)) return false;
  db.transaction(() => {
    db.prepare("UPDATE prospects SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(status, id);
    db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('status', 'prospect', ?, ?)").run(id, status);
  })();
  return true;
}

export type Result = { ok: true } | { ok: false; error: string };

const isHttpUrl = (s: string) => /^https?:\/\/\S+\.\S+/i.test(s);

/**
 * Records one researched fact. A value is accepted only with the link it was read from;
 * anything else is stored as Not verified, with the reason and no value.
 */
export function addEvidence(
  db: Db,
  prospectId: number,
  input: { field: string; value: string; sourceUrl: string; reason: string },
): Result {
  const field = input.field.trim().toLowerCase().replace(/\s+/g, "_").slice(0, 80);
  const value = input.value.trim().slice(0, 500);
  const sourceUrl = input.sourceUrl.trim().slice(0, 500);
  const reason = input.reason.trim().slice(0, 500);
  if (!field) return { ok: false, error: "Name the fact, for example google_rating." };
  if (sourceUrl && !isHttpUrl(sourceUrl)) return { ok: false, error: "The source must be a full http or https link." };
  if (value && !sourceUrl) {
    return { ok: false, error: "A value needs its source link. Without one, leave the value empty and give the reason it is Not verified." };
  }
  if (!value && !reason) return { ok: false, error: "Give a value with its source link, or the reason it could not be verified." };

  const now = new Date().toISOString();
  if (value) {
    db.prepare("INSERT INTO evidence (prospect_id, field, value, status, source_url, checked_at) VALUES (?, ?, ?, 'VERIFIED', ?, ?)")
      .run(prospectId, field, value, sourceUrl, now);
  } else {
    db.prepare("INSERT INTO evidence (prospect_id, field, status, reason, source_url, checked_at) VALUES (?, ?, 'NOT_VERIFIED', ?, ?, ?)")
      .run(prospectId, field, reason, sourceUrl || null, now);
  }
  return { ok: true };
}
