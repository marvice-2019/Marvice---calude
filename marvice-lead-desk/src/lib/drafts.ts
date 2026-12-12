import { createHash } from "node:crypto";
import type { Db } from "./db";
import type { Result } from "./evidence";
import { getLead } from "./prospects";
import { BRAND, MARVICE, buildReport, getReportFile } from "./report";

export const KINDS = { cover_email: "Cover email with PDF", audit_email: "Formatted audit email", linkedin: "LinkedIn message (manual)", instagram: "Instagram message (manual)" } as const;
export type Kind = keyof typeof KINDS;
export const isEmail = (k: Kind) => k === "cover_email" || k === "audit_email";

export interface Draft {
  id: number; prospectId: number; kind: Kind; sender: string; to: string[]; cc: string[]; bcc: string[];
  subject: string; body: string; bodyHtml: string | null; reportId: number | null; version: number; updatedAt: string;
}
/** Exactly what would leave: every field the owner reviews, with each attachment's name and content hash. */
export interface Payload {
  sender: string; to: string[]; cc: string[]; bcc: string[]; subject: string; body: string; bodyHtml: string | null;
  attachments: { name: string; sha256: string }[];
}
export interface Approval { id: number; version: number; hash: string; payload: Payload; approvedBy: string; approvedAt: string }

/* eslint-disable @typescript-eslint/no-explicit-any */
export function getDraft(db: Db, id: number): Draft | undefined {
  const r = db.prepare("SELECT * FROM drafts WHERE id = ?").get(id) as any;
  return r && {
    id: r.id, prospectId: r.prospect_id, kind: r.kind, sender: r.sender, to: JSON.parse(r.to_json), cc: JSON.parse(r.cc_json), bcc: JSON.parse(r.bcc_json),
    subject: r.subject, body: r.body, bodyHtml: r.body_html, reportId: r.report_id, version: r.version, updatedAt: r.updated_at,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function payloadOf(db: Db, d: Draft): Payload {
  const file = d.reportId ? getReportFile(db, d.reportId) : undefined;
  return {
    sender: d.sender, to: d.to, cc: d.cc, bcc: d.bcc, subject: d.subject, body: d.body, bodyHtml: d.bodyHtml,
    attachments: file ? [{ name: file.filename, sha256: file.sha256 }] : [],
  };
}
export const payloadHash = (p: Payload): string => createHash("sha256").update(JSON.stringify(p)).digest("hex");

export function latestApproval(db: Db, draftId: number): Approval | undefined {
  const r = db.prepare("SELECT * FROM approvals WHERE draft_id = ? ORDER BY id DESC LIMIT 1").get(draftId) as
    { id: number; version: number; hash: string; payload_json: string; approved_by: string; approved_at: string } | undefined;
  return r && { id: r.id, version: r.version, hash: r.hash, payload: JSON.parse(r.payload_json), approvedBy: r.approved_by, approvedAt: r.approved_at };
}
/** An approval holds only while the message is byte-for-byte what was approved, attachment content included. */
export function validApproval(db: Db, d: Draft): Approval | undefined {
  const a = latestApproval(db, d.id);
  return a && a.hash === payloadHash(payloadOf(db, d)) ? a : undefined;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const SIGN = `Yuvaraj GS\nFounder & Director, ${MARVICE.name}\n${MARVICE.email} | ${MARVICE.phone}`;

/** Starting text for a draft, built from this lead's saved findings. The owner edits it before approving. */
export function composeDraft(db: Db, prospectId: number, kind: Kind): Result<{ subject: string; body: string; bodyHtml: string | null; reportId: number | null }> {
  const lead = getLead(db, prospectId);
  if (!lead) return { ok: false, error: "Lead not found." };
  const name = lead.prospect.businessName;
  const built = buildReport(db, prospectId);
  if (!built.ok) return { ok: false, error: `${built.error} Complete the audit before drafting.` };
  const d = built.data, top = d.gaps[0];

  if (!isEmail(kind)) {
    const body = `Hi, I'm Yuvaraj from Marvice Media in Bengaluru. I put together a short public review of ${name}'s online journey${top ? `, including one thing I noticed about ${top.label.toLowerCase()}` : ""}. Would it be useful if I shared it? Happy to send it wherever suits you.`;
    return { ok: true, subject: "", body, bodyHtml: null, reportId: null };
  }
  const intro = `Hello,\n\nI run Marvice Media in Bengaluru. I reviewed ${name}'s public online journey${d.place ? ` for ${d.place}` : ""} and wrote up what I found, with the source for each point.`;
  const closing = `The review is free. If the recommended scope is useful, that work is paid and scoped with you first.\n\n${SIGN}`;

  if (kind === "cover_email") {
    const report = db.prepare("SELECT id FROM reports WHERE prospect_id = ? ORDER BY id DESC LIMIT 1").get(prospectId) as { id: number } | undefined;
    if (!report) return { ok: false, error: "Generate the report first. The cover email attaches a saved PDF." };
    const body = `${intro}\n\nThe attached PDF has the findings, three quick wins and a 90-day plan.${top ? ` The first thing I would look at: ${top.label.toLowerCase()}.` : ""}${d.doFirst ? `\n\nBefore anything else: ${d.doFirst}` : ""}\n\n${closing}`;
    return { ok: true, subject: `A short public review of ${name}'s online journey`, body, bodyHtml: null, reportId: report.id };
  }

  const text = `${intro}\n\n${d.gaps.map((g, i) => `${i + 1}. ${g.label}\n   Evidence: ${g.evidence}${g.source ? `\n   Source: ${g.source}` : ""}\n   Likely impact: ${g.impact}\n   Fix: ${g.fix}\n   Verify: ${g.verify}`).join("\n\n")}\n\nNot verified, so not counted as problems: ${d.notVerified.length} checks.\n${d.scope ? `\nRecommended paid scope: ${d.scope.title}. ${d.scope.body}\n` : ""}\n${closing}`;
  const cell = `padding:10px 12px;border-bottom:1px solid ${BRAND.line};vertical-align:top;font-size:14px;line-height:1.45`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:${BRAND.ink};max-width:640px">
<div style="background:${BRAND.navy};color:#fff;padding:20px 24px;border-bottom:4px solid ${BRAND.gold}">
<div style="color:${BRAND.gold};font-size:11px;letter-spacing:1.5px;font-weight:bold">MARVICE MEDIA | PUBLIC REVIEW</div>
<div style="font-size:22px;font-weight:bold;margin-top:6px">${esc(name)}</div>
<div style="font-size:12px;color:#d8deea;margin-top:4px">${esc(d.place)} | Evidence checked ${esc(d.evidenceDates)}</div></div>
<p style="font-size:14px;line-height:1.5">${esc(intro).replace(/\n\n/g, "</p><p style=\"font-size:14px;line-height:1.5\">")}</p>
<table style="border-collapse:collapse;width:100%;border-top:2px solid ${BRAND.navy}">
${d.gaps.map((g) => `<tr><td style="${cell};width:34%;font-weight:bold;color:${BRAND.navy}">${esc(g.label)}</td><td style="${cell}"><b>Evidence:</b> ${esc(g.evidence)}${g.source ? ` <a href="${esc(g.source)}" style="color:${BRAND.navy}">source</a>` : ""}<br><b>Likely impact:</b> ${esc(g.impact!)}<br><b>Fix:</b> ${esc(g.fix!)}<br><b>Verify:</b> ${esc(g.verify!)}</td></tr>`).join("\n")}
</table>
<p style="font-size:13px;color:${BRAND.muted}">${d.notVerified.length} checks could not be verified. They are not counted as problems.</p>
${d.scope ? `<p style="font-size:14px;line-height:1.5"><b style="color:${BRAND.navy}">Recommended paid scope: ${esc(d.scope.title)}.</b> ${esc(d.scope.body)}</p>` : ""}
<p style="font-size:14px;line-height:1.5">${esc(closing).replace(/\n/g, "<br>")}</p></div>`;
  return { ok: true, subject: `What I found on ${name}'s public online journey`, body: text, bodyHtml: html, reportId: null };
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const list = (s: string | string[]) => [...new Set((Array.isArray(s) ? s : s.split(/[,;\s]+/)).map((a) => a.trim().toLowerCase()).filter(Boolean))];

export interface DraftFields { to: string[]; cc: string; bcc: string; subject: string; body: string; bodyHtml?: string | null; reportId?: number | null }

/**
 * Checks what was typed into a draft.
 * To: only addresses already saved as public contacts of this lead; none can be typed in or guessed. CC and BCC start blank.
 * First social messages stay short and carry no links or pricing; they are copied and sent by hand.
 */
export function checkDraftFields(db: Db, prospectId: number, kind: Kind, f: DraftFields): Result<{ value: Omit<Draft, "id" | "prospectId" | "kind" | "sender" | "version" | "updatedAt"> }> {
  const body = f.body.trim();
  if (!body) return { ok: false, error: "The draft needs a message." };
  if (/free\s+trial|guarantee/i.test(body)) return { ok: false, error: "No free trials or guaranteed results." };
  if (!isEmail(kind)) {
    if (/https?:\/\/|www\.|\.(com|in|tech|co)\b/i.test(body)) return { ok: false, error: "A first social message carries no links." };
    if (/₹|\brs\.?\s?\d|\binr\b|\bprice|\bpricing|\bper month\b|\bgst\b/i.test(body)) return { ok: false, error: "A first social message carries no pricing." };
    if (body.length > 600) return { ok: false, error: "Keep a first social message under 600 characters." };
    return { ok: true, value: { to: [], cc: [], bcc: [], subject: "", body, bodyHtml: null, reportId: null } };
  }
  const known = new Set((db.prepare("SELECT email FROM contacts WHERE prospect_id = ? AND email IS NOT NULL").all(prospectId) as { email: string }[]).map((r) => r.email));
  const to = list(f.to), cc = list(f.cc), bcc = list(f.bcc);
  const unknown = to.filter((a) => !known.has(a));
  if (unknown.length) return { ok: false, error: `Not a saved public contact of this lead: ${unknown.join(", ")}.` };
  const bad = [...cc, ...bcc].filter((a) => !EMAIL.test(a));
  if (bad.length) return { ok: false, error: `Not an email address: ${bad.join(", ")}.` };
  const subject = f.subject.trim().slice(0, 200);
  if (!subject) return { ok: false, error: "The email needs a subject." };
  if (f.reportId && getReportFile(db, f.reportId)?.prospectId !== prospectId) return { ok: false, error: "That report belongs to another lead." };
  return { ok: true, value: { to, cc, bcc, subject, body, bodyHtml: kind === "audit_email" ? f.bodyHtml ?? null : null, reportId: kind === "cover_email" ? f.reportId ?? null : null } };
}

const log = (db: Db, action: string, id: number, detail: string) =>
  db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES (?, 'draft', ?, ?)").run(action, id, detail);

/** Creates a draft from the lead's findings. CC and BCC are blank. Recipients are chosen on the draft, from saved contacts only. */
export function createDraft(db: Db, prospectId: number, kind: string, sender: string): Result<{ id: number }> {
  if (!(kind in KINDS)) return { ok: false, error: "Choose what to draft." };
  const c = composeDraft(db, prospectId, kind as Kind);
  if (!c.ok) return c;
  const id = Number(db.prepare("INSERT INTO drafts (prospect_id, kind, sender, subject, body, body_html, report_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(prospectId, kind, sender, c.subject, c.body, c.bodyHtml, c.reportId).lastInsertRowid);
  db.prepare("UPDATE prospects SET stage = 'DRAFTED' WHERE id = ? AND stage IN ('RESEARCHING','QUALIFIED')").run(prospectId);
  log(db, "draft_created", id, kind);
  return { ok: true, id };
}

/** Saves an edit as a new version. A sent draft is closed. Any earlier approval stops matching. */
export function updateDraft(db: Db, id: number, f: DraftFields): Result<{ approvalCancelled: boolean }> {
  const d = getDraft(db, id);
  if (!d) return { ok: false, error: "Draft not found." };
  if (db.prepare("SELECT 1 FROM sends WHERE draft_id = ? AND status IN ('SENT','PENDING','UNCERTAIN')").get(id)) return { ok: false, error: "This message has been sent or is being sent. It can no longer be edited." };
  const checked = checkDraftFields(db, d.prospectId, d.kind, { ...f, bodyHtml: f.bodyHtml === undefined ? d.bodyHtml : f.bodyHtml, reportId: f.reportId === undefined ? d.reportId : f.reportId });
  if (!checked.ok) return checked;
  const v = checked.value, hadApproval = !!validApproval(db, d);
  db.prepare("UPDATE drafts SET to_json = ?, cc_json = ?, bcc_json = ?, subject = ?, body = ?, body_html = ?, report_id = ?, version = version + 1, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(v.to), JSON.stringify(v.cc), JSON.stringify(v.bcc), v.subject, v.body, v.bodyHtml, v.reportId, new Date().toISOString(), id);
  const cancelled = hadApproval && !validApproval(db, getDraft(db, id)!);
  if (cancelled) {
    db.prepare("UPDATE prospects SET stage = 'DRAFTED' WHERE id = ? AND stage = 'APPROVED'").run(d.prospectId);
    log(db, "approval_cancelled", id, `edited to version ${d.version + 1}`);
  }
  return { ok: true, approvalCancelled: cancelled };
}

/** Records the owner's approval of this exact version: who, when, and the frozen payload with its hash. */
export function approveDraft(db: Db, id: number, approvedBy: string): Result<{ hash: string }> {
  const d = getDraft(db, id);
  if (!d) return { ok: false, error: "Draft not found." };
  const lead = getLead(db, d.prospectId)!;
  if (!lead.eligibility.eligible) return { ok: false, error: `This lead cannot enter the outreach queue. ${lead.eligibility.reason} Write an override on the lead if you want to proceed.` };
  if (isEmail(d.kind) && d.to.length === 0) return { ok: false, error: "No recipient. This lead has no saved public email contact yet, so the email cannot be approved." };
  if (d.kind === "cover_email" && !d.reportId) return { ok: false, error: "The cover email has no PDF attached." };
  const payload = payloadOf(db, d), hash = payloadHash(payload), at = new Date().toISOString();
  db.transaction(() => {
    db.prepare("INSERT INTO approvals (draft_id, version, hash, payload_json, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, d.version, hash, JSON.stringify(payload), approvedBy, at);
    db.prepare("UPDATE prospects SET stage = 'APPROVED' WHERE id = ? AND stage IN ('RESEARCHING','QUALIFIED','DRAFTED')").run(d.prospectId);
    log(db, "approved", id, `version ${d.version} by ${approvedBy} ${hash.slice(0, 12)}`);
  })();
  return { ok: true, hash };
}
