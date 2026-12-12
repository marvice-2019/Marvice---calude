import ExcelJS from "exceljs";
import type { Db } from "./db";
import { EVIDENCE_LABEL } from "./evidence";
import { followUpQueue } from "./followups";
import { listLeads } from "./prospects";
import { STAGE_LABEL } from "./stages";

/** One workbook: Leads, Evidence, Follow-up Queue, Outreach Log. Private notes are left out. */
export async function exportWorkbook(db: Db): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Marvice Lead Desk";
  const sheet = (name: string, columns: string[], rows: (string | number | null)[][]) => {
    const ws = wb.addWorksheet(name);
    ws.addRow(columns).font = { bold: true };
    rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((c) => { c.width = 24; });
  };
  const leads = listLeads(db);
  sheet("Leads", ["Company", "Domain", "City", "Area", "Sector", "Stage", "In outreach queue", "Blocked because", "Score", "Strongest buying signal", "Unresolved questions", "Next action", "Public contacts"],
    leads.map((l) => [l.prospect.businessName, l.prospect.domain, l.prospect.city, l.prospect.area, l.prospect.sector, STAGE_LABEL[l.prospect.stage],
      l.eligibility.eligible ? "Yes" : "No", l.eligibility.reason ?? "", l.qualification.score, l.qualification.strongestSignal, l.qualification.unresolved.join("; "),
      l.qualification.nextAction, l.contacts.map((c) => [c.name, c.role, c.email ?? c.profileUrl ?? c.phone].filter(Boolean).join(", ")).join(" | ")]));
  sheet("Evidence", ["Company", "Topic", "Claim", "Status", "Directly observed", "Figure", "Confidence", "Publisher", "URL", "Date checked", "Why not verified / basis", "Historical"],
    leads.flatMap((l) => l.evidence.map((e) => [l.prospect.businessName, e.topic, e.claim, EVIDENCE_LABEL[e.status], e.observed, e.value, e.confidence, e.publisher, e.sourceUrl, e.checkedAt, e.reason, e.historical ? "Yes" : "No"])));
  sheet("Follow-up Queue", ["Company", "Due (Asia/Kolkata)", "Note", "Status", "Overdue"],
    followUpQueue(db, { includeDone: true }).map((f) => [f.businessName, f.dueDate, f.note, f.status, f.overdue ? "Yes" : "No"]));
  const log = db.prepare(
    `SELECT p.business_name AS company, d.kind, d.subject, d.to_json AS recipients, a.approved_by AS approvedBy, a.approved_at AS approvedAt,
            s.status, s.provider_message_id AS messageId, s.outcome, s.started_at AS startedAt
     FROM drafts d JOIN prospects p ON p.id = d.prospect_id
     LEFT JOIN approvals a ON a.id = (SELECT MAX(id) FROM approvals WHERE draft_id = d.id)
     LEFT JOIN sends s ON s.draft_id = d.id ORDER BY d.id`,
  ).all() as Record<string, string | null>[];
  sheet("Outreach Log", ["Company", "Message", "Subject", "To", "Approved by", "Approved at", "Send status", "Provider message ID", "Outcome", "Attempted at"],
    log.map((r) => [r.company, r.kind, r.subject, JSON.parse(r.recipients ?? "[]").join(", "), r.approvedBy, r.approvedAt, r.status ?? "Not sent", r.messageId, r.outcome, r.startedAt]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
