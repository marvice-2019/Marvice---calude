import type { Db } from "./db";

export const EVIDENCE_STATUSES = ["VERIFIED_OBSERVATION", "REPORTED_BY_SOURCE", "INFERENCE", "NOT_VERIFIED"] as const;
export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];
export const EVIDENCE_LABEL: Record<EvidenceStatus, string> = {
  VERIFIED_OBSERVATION: "Verified observation", REPORTED_BY_SOURCE: "Reported by source", INFERENCE: "Inference", NOT_VERIFIED: "Not verified",
};

/** The questions every lead is checked against. City and public contact are read from the record itself. */
export const QUALIFICATION_TOPICS = {
  decision_maker: "Decision-maker",
  prior_outreach: "Prior outreach",
  buying_trigger: "Buying trigger",
  evidence_of_need: "Evidence of need",
} as const;

export interface Evidence {
  id: number; prospectId: number; topic: string; claim: string; observed: string | null; value: string | null;
  status: EvidenceStatus; confidence: "high" | "medium" | "low" | null; publisher: string | null;
  sourceUrl: string | null; checkedAt: string; reason: string | null; historical: boolean;
}
export type Result<T = unknown> = ({ ok: true } & T) | { ok: false; error: string };

interface Row {
  id: number; prospect_id: number; topic: string; claim: string; observed: string | null; value: string | null;
  status: EvidenceStatus; confidence: Evidence["confidence"]; publisher: string | null; source_url: string | null;
  checked_at: string; reason: string | null; historical: number;
}

export function listEvidence(db: Db, prospectId: number): Evidence[] {
  return (db.prepare("SELECT * FROM evidence WHERE prospect_id = ? ORDER BY topic, id").all(prospectId) as Row[]).map((r) => ({
    id: r.id, prospectId: r.prospect_id, topic: r.topic, claim: r.claim, observed: r.observed, value: r.value, status: r.status,
    confidence: r.confidence, publisher: r.publisher, sourceUrl: r.source_url, checkedAt: r.checked_at, reason: r.reason,
    historical: r.historical === 1,
  }));
}

export interface EvidenceInput {
  topic: string; claim: string; observed?: string; value?: string; status: string; confidence?: string;
  publisher?: string; sourceUrl?: string; checkedAt?: string; reason?: string; historical?: boolean;
}

const clean = (s?: string) => (s ?? "").trim() || null;
const isHttpUrl = (s: string) => { try { return ["http:", "https:"].includes(new URL(s).protocol); } catch { return false; } };

/** Saves one claim. The rules are per status and are also enforced by the table itself. */
export function addEvidence(db: Db, prospectId: number, input: EvidenceInput): Result<{ id: number }> {
  const status = input.status as EvidenceStatus;
  if (!EVIDENCE_STATUSES.includes(status)) return { ok: false, error: "Choose a status for this claim." };
  const topic = (input.topic ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const claim = clean(input.claim);
  if (!topic || !claim) return { ok: false, error: "A claim needs a topic and the claim itself." };
  const observed = clean(input.observed), value = clean(input.value), publisher = clean(input.publisher);
  const sourceUrl = clean(input.sourceUrl), reason = clean(input.reason);
  const confidence = clean(input.confidence);
  if (confidence && !["high", "medium", "low"].includes(confidence)) return { ok: false, error: "Confidence is high, medium or low." };
  if (sourceUrl && !isHttpUrl(sourceUrl)) return { ok: false, error: "The source must be a full http(s) link." };

  if (status === "NOT_VERIFIED") {
    if (!reason) return { ok: false, error: "Say why this could not be verified." };
    if (observed || value) return { ok: false, error: "A Not verified claim carries no observation or figure. Record only why the check failed." };
  } else {
    if (!observed) return { ok: false, error: "Write what was directly observed." };
    if (status === "VERIFIED_OBSERVATION" && (!sourceUrl || !publisher)) return { ok: false, error: "A verified observation needs its link and publisher." };
    if (status === "REPORTED_BY_SOURCE" && !publisher) return { ok: false, error: "Name the source that reported this." };
    if (status === "INFERENCE" && !reason) return { ok: false, error: "Say what the inference rests on." };
  }
  const id = db.prepare(
    `INSERT INTO evidence (prospect_id, topic, claim, observed, value, status, confidence, publisher, source_url, checked_at, reason, historical)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(prospectId, topic, claim, observed, value, status, confidence, publisher, sourceUrl,
    clean(input.checkedAt) ?? new Date().toISOString(), reason, input.historical ? 1 : 0).lastInsertRowid;
  return { ok: true, id: Number(id) };
}

export interface Contradiction { topic: string; values: { value: string; evidenceId: number; publisher: string | null; checkedAt: string }[] }

/** Two sources giving different figures or dates for the same topic. Both are kept; neither is chosen. */
export function findContradictions(rows: Evidence[]): Contradiction[] {
  const byTopic = new Map<string, Evidence[]>();
  for (const e of rows) if (e.value && e.status !== "NOT_VERIFIED") byTopic.set(e.topic, [...(byTopic.get(e.topic) ?? []), e]);
  const norm = (v: string) => v.toLowerCase().replace(/[\s,]+/g, "");
  return [...byTopic.entries()]
    .filter(([, list]) => new Set(list.map((e) => norm(e.value!))).size > 1)
    .map(([topic, list]) => ({ topic, values: list.map((e) => ({ value: e.value!, evidenceId: e.id, publisher: e.publisher, checkedAt: e.checkedAt })) }));
}

/** Evidence a scored audit check or a "verified problem" may rest on. */
export const isGrounded = (e: Pick<Evidence, "status">) => e.status === "VERIFIED_OBSERVATION" || e.status === "REPORTED_BY_SOURCE";
