import type { Db } from "./db";
import { getAudit, gapsByPriority, summariseAudit, type AuditCheck, type AuditSummary } from "./audit";
import { findContradictions, isGrounded, listEvidence, QUALIFICATION_TOPICS, type Contradiction, type Evidence, type Result } from "./evidence";
import { outreachEligibility, STAGES, STAGE_LABEL, type Eligibility, type Relationship, type Stage } from "./stages";

export type { Result };

export interface Prospect {
  id: number; businessName: string; domain: string | null; website: string | null; sector: string; city: string; area: string | null;
  offering: "marvice" | "conxyou"; stage: Stage; relationship: Relationship; overrideReason: string | null; origin: string;
  nextAction: string | null; privateNotes: string | null; demoPath: string | null; updatedAt: string;
}
export interface Contact { id: number; name: string | null; role: string | null; email: string | null; phone: string | null; profileUrl: string | null; sourceUrl: string | null; checkedAt: string | null; origin: string }
export interface Offer {
  gapCheckId: number | null; scopeTitle: string; scopeBody: string; firstStep: string; notToDo: string;
  plan30: string; plan60: string; plan90: string; limitations: string; priceText: string | null; priceApproved: boolean;
}
export interface Competitor { id: number; name: string; locality: string; sourceUrl: string; journeyNotes: string; checkedAt: string }

/* eslint-disable @typescript-eslint/no-explicit-any */
const toProspect = (r: any): Prospect => ({
  id: r.id, businessName: r.business_name, domain: r.domain, website: r.website, sector: r.sector, city: r.city, area: r.area,
  offering: r.offering, stage: r.stage, relationship: r.relationship, overrideReason: r.override_reason, origin: r.origin,
  nextAction: r.next_action, privateNotes: r.private_notes, demoPath: r.demo_path, updatedAt: r.updated_at,
});

export function getProspect(db: Db, id: number): Prospect | undefined {
  const r = db.prepare("SELECT * FROM prospects WHERE id = ?").get(id);
  return r ? toProspect(r) : undefined;
}
export const listContacts = (db: Db, prospectId: number): Contact[] =>
  (db.prepare("SELECT * FROM contacts WHERE prospect_id = ? ORDER BY id").all(prospectId) as any[]).map((r) => ({
    id: r.id, name: r.name, role: r.role, email: r.email, phone: r.phone, profileUrl: r.profile_url, sourceUrl: r.source_url, checkedAt: r.checked_at, origin: r.origin,
  }));
export function getOffer(db: Db, prospectId: number): Offer | undefined {
  const r = db.prepare("SELECT * FROM offers WHERE prospect_id = ?").get(prospectId) as any;
  return r && {
    gapCheckId: r.gap_check_id, scopeTitle: r.scope_title, scopeBody: r.scope_body, firstStep: r.first_step, notToDo: r.not_to_do,
    plan30: r.plan_30, plan60: r.plan_60, plan90: r.plan_90, limitations: r.limitations, priceText: r.price_text, priceApproved: r.price_approved === 1,
  };
}
export const listCompetitors = (db: Db, prospectId: number): Competitor[] =>
  (db.prepare("SELECT * FROM competitors WHERE prospect_id = ? ORDER BY id").all(prospectId) as any[]).map((r) => ({
    id: r.id, name: r.name, locality: r.locality, sourceUrl: r.source_url, journeyNotes: r.journey_notes, checkedAt: r.checked_at,
  }));
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface Qualification {
  /** 0 to 100. A verified problem, a recent trigger, a relevant offer and a credible public contact, in that order of weight. */
  score: number;
  parts: { verifiedProblem: boolean; recentTrigger: boolean; relevantOffer: boolean; credibleContact: boolean };
  strongestSignal: string;
  unresolved: string[];
  nextAction: string;
  caution: string | null;
}

export interface Lead {
  prospect: Prospect; contacts: Contact[]; evidence: Evidence[]; contradictions: Contradiction[]; audit: AuditCheck[]; auditSummary: AuditSummary;
  offer: Offer | undefined; competitors: Competitor[]; eligibility: Eligibility; qualification: Qualification;
  drafts: { id: number; kind: string; version: number }[]; openFollowUp: { dueDate: string; note: string } | undefined; hasReport: boolean;
}

const TRIGGER_WINDOW_DAYS = 120;

function qualify(l: Omit<Lead, "qualification">, state: { approved: boolean; sent: boolean }): Qualification {
  const grounded = l.evidence.filter(isGrounded);
  const gaps = gapsByPriority(l.audit);
  const need = grounded.find((e) => e.topic === "evidence_of_need");
  const trigger = grounded.find((e) => e.topic === "buying_trigger");
  const triggerAgeDays = trigger ? (Date.now() - Date.parse(trigger.checkedAt)) / 86_400_000 : Infinity;
  const parts = {
    verifiedProblem: gaps.length > 0 || !!need,
    recentTrigger: triggerAgeDays <= TRIGGER_WINDOW_DAYS,
    relevantOffer: !!l.offer?.gapCheckId,
    credibleContact: l.contacts.some((c) => c.email || c.phone || c.profileUrl),
  };
  const score = (parts.verifiedProblem ? 40 : 0) + (parts.recentTrigger ? 20 : 0) + (parts.relevantOffer ? 20 : 0) + (parts.credibleContact ? 20 : 0);

  const strongestSignal = gaps[0] ? `Gap: ${gaps[0].label}. ${gaps[0].impact}`
    : need ? need.claim
    : trigger ? `${trigger.claim} (a trigger, not confirmed demand)`
    : "No buying signal verified yet.";

  const unresolved: string[] = [];
  for (const [topic, label] of Object.entries(QUALIFICATION_TOPICS)) {
    if (!l.evidence.some((e) => e.topic === topic && e.status !== "NOT_VERIFIED")) unresolved.push(`${label} not established`);
  }
  if (!l.prospect.city) unresolved.push("City not recorded");
  if (!parts.credibleContact) unresolved.push("No public business contact recorded");
  for (const c of l.contradictions) unresolved.push(`Sources disagree on ${c.topic.replace(/_/g, " ")}: ${c.values.map((v) => v.value).join(" vs ")}`);
  for (const e of l.evidence) if (e.status === "NOT_VERIFIED" && !(e.topic in QUALIFICATION_TOPICS)) unresolved.push(`Not verified: ${e.claim}`);

  const nextAction = l.prospect.nextAction
    ?? (!l.eligibility.eligible ? `Skip. ${l.eligibility.reason}`
      : l.openFollowUp && state.sent ? `Follow up on ${l.openFollowUp.dueDate}: ${l.openFollowUp.note}`
      : state.sent ? "Set a follow-up date and check for a reply."
      : state.approved ? "Send the approved message: email in LIVE mode only, social by hand."
      : l.drafts.length ? "Review the draft and approve the exact message."
      : l.hasReport ? "Draft the cover email with the report attached."
      : l.offer && parts.verifiedProblem ? "Generate the report and preview it."
      : parts.verifiedProblem ? "Choose the one paid scope tied to the biggest gap."
      : l.auditSummary.verified === 0 ? "Run the public audit and save evidence for each check."
      : "Finish the audit: no gap is verified yet.");

  return {
    score, parts, strongestSignal, unresolved, nextAction,
    caution: parts.recentTrigger && !parts.verifiedProblem ? "A launch or hiring announcement alone is not confirmed demand." : null,
  };
}

export function getLead(db: Db, id: number): Lead | undefined {
  const prospect = getProspect(db, id);
  if (!prospect) return undefined;
  const evidence = listEvidence(db, id);
  const audit = getAudit(db, id);
  const drafts = db.prepare("SELECT id, kind, version FROM drafts WHERE prospect_id = ? ORDER BY id DESC").all(id) as Lead["drafts"];
  const fu = db.prepare("SELECT due_date AS dueDate, note FROM follow_ups WHERE prospect_id = ? AND status = 'OPEN' ORDER BY due_date LIMIT 1").get(id) as Lead["openFollowUp"];
  const base = {
    prospect, contacts: listContacts(db, id), evidence, contradictions: findContradictions(evidence), audit, auditSummary: summariseAudit(audit),
    offer: getOffer(db, id), competitors: listCompetitors(db, id), eligibility: outreachEligibility(prospect), drafts, openFollowUp: fu,
    hasReport: !!db.prepare("SELECT 1 FROM reports WHERE prospect_id = ?").get(id),
  };
  const sent = !!db.prepare("SELECT 1 FROM sends s JOIN drafts d ON d.id = s.draft_id WHERE d.prospect_id = ? AND s.status = 'SENT'").get(id);
  const approved = ["APPROVED"].includes(prospect.stage);
  return { ...base, qualification: qualify(base, { approved, sent }) };
}

export interface LeadFilter { q?: string; stage?: string; city?: string; sector?: string; queue?: "eligible" | "blocked" }

/** Every lead, best first: eligible before blocked, then by qualification score. */
export function listLeads(db: Db, filter: LeadFilter = {}): Lead[] {
  const ids = (db.prepare("SELECT id FROM prospects ORDER BY id").all() as { id: number }[]).map((r) => r.id);
  const q = filter.q?.trim().toLowerCase();
  return ids.map((id) => getLead(db, id)!)
    .filter((l) => !q || [l.prospect.businessName, l.prospect.domain, l.prospect.city, l.prospect.area, l.prospect.sector, ...l.contacts.map((c) => c.name)]
      .some((v) => v?.toLowerCase().includes(q)))
    .filter((l) => !filter.stage || l.prospect.stage === filter.stage)
    .filter((l) => !filter.city || l.prospect.city === filter.city)
    .filter((l) => !filter.sector || l.prospect.sector === filter.sector)
    .filter((l) => !filter.queue || (filter.queue === "eligible") === l.eligibility.eligible)
    .sort((a, b) => Number(b.eligibility.eligible) - Number(a.eligibility.eligible) || b.qualification.score - a.qualification.score || a.prospect.id - b.prospect.id);
}

const OPEN_STAGES: Stage[] = ["RESEARCHING", "QUALIFIED", "DRAFTED", "APPROVED"];
/** The one lead to work on now: the best-ranked lead that may be contacted and has not been yet. */
export const nextLead = (leads: Lead[]): Lead | undefined =>
  leads.find((l) => l.eligibility.eligible && (OPEN_STAGES.includes(l.prospect.stage) || l.eligibility.overridden));

const log = (db: Db, action: string, id: number, detail: string) =>
  db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES (?, 'prospect', ?, ?)").run(action, id, detail);
const touch = "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')";

export function setStage(db: Db, id: number, stage: string): Result {
  if (!STAGES.includes(stage as Stage)) return { ok: false, error: "Unknown stage." };
  const before = getProspect(db, id);
  if (!before) return { ok: false, error: "Lead not found." };
  db.prepare(`UPDATE prospects SET stage = ?, ${touch} WHERE id = ?`).run(stage, id);
  log(db, "stage", id, `${STAGE_LABEL[before.stage]} -> ${STAGE_LABEL[stage as Stage]}`);
  return { ok: true };
}

/** The owner's explicit decision to contact a HOLD record, an existing client or a live proposal. Empty text removes it. */
export function setOverride(db: Db, id: number, reason: string): Result {
  const text = reason.trim();
  if (text && text.length < 10) return { ok: false, error: "Write the reason for the override (at least a short sentence)." };
  db.prepare(`UPDATE prospects SET override_reason = ?, override_at = ?, ${touch} WHERE id = ?`).run(text || null, text ? new Date().toISOString() : null, id);
  log(db, text ? "override" : "override_removed", id, text);
  return { ok: true };
}

export function saveNotes(db: Db, id: number, input: { privateNotes: string; nextAction: string }): Result {
  db.prepare(`UPDATE prospects SET private_notes = ?, next_action = ?, ${touch} WHERE id = ?`)
    .run(input.privateNotes.trim() || null, input.nextAction.trim() || null, id);
  return { ok: true };
}

export function saveOffer(db: Db, prospectId: number, o: Omit<Offer, "priceApproved" | "priceText"> & { priceText?: string; priceApproved?: boolean }): Result {
  if (!o.scopeTitle.trim() || !o.scopeBody.trim() || !o.firstStep.trim()) return { ok: false, error: "The offer needs a scope title, what it covers and the first step." };
  if (/free\s+trial|guarantee/i.test(`${o.scopeTitle} ${o.scopeBody} ${o.plan30} ${o.plan60} ${o.plan90}`)) return { ok: false, error: "No free trials or guaranteed results. A free public review is allowed; the scope is paid." };
  if (o.gapCheckId && !db.prepare("SELECT 1 FROM audit_checks WHERE id = ? AND prospect_id = ? AND status = 'GAP'").get(o.gapCheckId, prospectId)) {
    return { ok: false, error: "Tie the scope to a verified gap from this lead's audit." };
  }
  const price = o.priceText?.trim() || null;
  db.prepare(
    `INSERT INTO offers (prospect_id, gap_check_id, scope_title, scope_body, first_step, not_to_do, plan_30, plan_60, plan_90, limitations, price_text, price_approved)
     VALUES (@p, @g, @t, @b, @f, @n, @p30, @p60, @p90, @l, @price, @pa)
     ON CONFLICT(prospect_id) DO UPDATE SET gap_check_id=@g, scope_title=@t, scope_body=@b, first_step=@f, not_to_do=@n, plan_30=@p30, plan_60=@p60, plan_90=@p90, limitations=@l, price_text=@price, price_approved=@pa`,
  ).run({ p: prospectId, g: o.gapCheckId, t: o.scopeTitle.trim(), b: o.scopeBody.trim(), f: o.firstStep.trim(), n: o.notToDo.trim(), p30: o.plan30.trim(), p60: o.plan60.trim(), p90: o.plan90.trim(), l: o.limitations.trim(), price, pa: price && o.priceApproved ? 1 : 0 });
  return { ok: true };
}

export function addCompetitor(db: Db, prospectId: number, c: { name: string; locality: string; sourceUrl: string; journeyNotes: string }): Result {
  if (!c.name.trim() || !c.locality.trim() || !c.journeyNotes.trim() || !/^https?:\/\//.test(c.sourceUrl.trim())) {
    return { ok: false, error: "A competitor needs its name, locality, a source link and what the same customer journey looked like." };
  }
  db.prepare("INSERT INTO competitors (prospect_id, name, locality, source_url, journey_notes, checked_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(prospectId, c.name.trim(), c.locality.trim(), c.sourceUrl.trim(), c.journeyNotes.trim(), new Date().toISOString());
  return { ok: true };
}

export const activityLog = (db: Db, prospectId: number) =>
  db.prepare(
    `SELECT at, action, detail FROM audit_log WHERE (entity = 'prospect' AND entity_id = ?)
       OR (entity = 'draft' AND entity_id IN (SELECT id FROM drafts WHERE prospect_id = ?)) ORDER BY id DESC LIMIT 60`,
  ).all(prospectId, prospectId) as { at: string; action: string; detail: string | null }[];

export const demoResponses = (db: Db, prospectId: number) =>
  db.prepare("SELECT name, contact, message, created_at AS createdAt FROM demo_responses WHERE prospect_id = ? ORDER BY id DESC").all(prospectId) as { name: string; contact: string; message: string | null; createdAt: string }[];
