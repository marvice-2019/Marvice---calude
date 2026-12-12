import type { Db } from "./db";
import { isGrounded, type Result } from "./evidence";

export const AREAS = { website: "Website", listings: "Search and listings", social: "Social", competitors: "Local competitors" } as const;
export type Area = keyof typeof AREAS;
export const CHECK_STATUSES = ["NOT_CHECKED", "WORKS", "GAP", "NOT_VERIFIED", "NEEDS_OWNER_ACCESS", "NOT_APPLICABLE"] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];
export const CHECK_LABEL: Record<CheckStatus, string> = {
  NOT_CHECKED: "Not checked", WORKS: "Works", GAP: "Gap", NOT_VERIFIED: "Not verified",
  NEEDS_OWNER_ACCESS: "Needs owner access", NOT_APPLICABLE: "Not applicable",
};

/** The checklist, the same for every sector. "Menu" reads as service list, course list, catalogue and so on. */
export const CHECKLIST: Record<Area, [key: string, label: string][]> = {
  website: [
    ["web_mobile_journey", "Mobile journey from landing to the next action"],
    ["web_location_contact", "Location and contact details are accurate"],
    ["web_service_clarity", "Service or menu is clear"],
    ["web_next_action", "One obvious next action"],
    ["web_form_friction", "Form fields and friction (read only, never submitted)"],
    ["web_https", "HTTPS"],
    ["web_broken_links", "Broken links"],
    ["web_title_description", "Page title and description"],
    ["web_canonical", "Canonical tags"],
    ["web_structured_data", "Structured data"],
    ["web_robots_sitemap", "Robots file and sitemap"],
    ["web_mobile_performance", "Mobile performance, if measurable"],
  ],
  listings: [
    ["list_google_named", "Named Google listing found"],
    ["list_rating_reviews", "Public rating and review count, with check date"],
    ["list_hours", "Opening hours"],
    ["list_phone", "Phone number"],
    ["list_website", "Website link on the listing"],
    ["list_directions", "Directions"],
    ["list_consistency", "Details agree across listings"],
  ],
  social: [
    ["soc_official_profile", "Official profile identified"],
    ["soc_bio_link", "Bio link and where it leads"],
    ["soc_content_dates", "Content dates and format mix, if publicly visible"],
    ["soc_messaging_cta", "Messaging and calls to action"],
    ["soc_comments_replies", "Visible comments and owner replies"],
    ["soc_ads", "Ads, only after the advertiser identity is confirmed"],
    ["soc_ordering_route", "Order, booking or enquiry route for this location"],
  ],
  competitors: [
    ["comp_one", "Local competitor 1 on the same customer journey"],
    ["comp_two", "Local competitor 2 on the same customer journey"],
  ],
};

export interface AuditCheck {
  id: number; prospectId: number; area: Area; key: string; label: string; status: CheckStatus;
  evidenceId: number | null; note: string | null; impact: string | null; fix: string | null; verify: string | null; priority: number;
}
interface Row { id: number; prospect_id: number; area: Area; key: string; label: string; status: CheckStatus; evidence_id: number | null; note: string | null; impact: string | null; fix: string | null; verify: string | null; priority: number }

/** Creates any checklist rows this prospect does not have yet, then returns all of them in checklist order. */
export function getAudit(db: Db, prospectId: number): AuditCheck[] {
  const insert = db.prepare("INSERT OR IGNORE INTO audit_checks (prospect_id, area, key, label) VALUES (?, ?, ?, ?)");
  db.transaction(() => {
    for (const area of Object.keys(CHECKLIST) as Area[]) for (const [key, label] of CHECKLIST[area]) insert.run(prospectId, area, key, label);
  })();
  const order = Object.values(CHECKLIST).flat().map(([key]) => key);
  return (db.prepare("SELECT * FROM audit_checks WHERE prospect_id = ?").all(prospectId) as Row[])
    .map((r) => ({ id: r.id, prospectId: r.prospect_id, area: r.area, key: r.key, label: r.label, status: r.status, evidenceId: r.evidence_id, note: r.note, impact: r.impact, fix: r.fix, verify: r.verify, priority: r.priority }))
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}

export interface CheckInput { status: string; evidenceId?: number | null; note?: string; impact?: string; fix?: string; verify?: string; priority?: number }
const clean = (s?: string) => (s ?? "").trim() || null;

/**
 * Records the result of one check.
 * Works and Gap must point at evidence that was observed or reported: a failed lookup is Not verified, never a Gap.
 * A Gap is written as evidence, likely customer impact, recommended fix, how to verify it.
 */
export function updateCheck(db: Db, prospectId: number, key: string, input: CheckInput): Result {
  const status = input.status as CheckStatus;
  if (!CHECK_STATUSES.includes(status)) return { ok: false, error: "Choose a result for this check." };
  const note = clean(input.note), impact = clean(input.impact), fix = clean(input.fix), verify = clean(input.verify);
  let evidenceId: number | null = input.evidenceId ?? null;
  if (status === "WORKS" || status === "GAP") {
    const ev = evidenceId ? (db.prepare("SELECT status FROM evidence WHERE id = ? AND prospect_id = ?").get(evidenceId, prospectId) as { status: string } | undefined) : undefined;
    if (!ev) return { ok: false, error: "Works and Gap need an evidence row from this lead. Add the evidence first." };
    if (!isGrounded(ev as never)) return { ok: false, error: "That evidence is an inference or not verified. A check it rests on stays Not verified." };
    if (status === "GAP" && !(impact && fix && verify)) return { ok: false, error: "A gap needs the likely customer impact, the recommended fix and how to verify it." };
  } else {
    evidenceId = null;
    if ((status === "NOT_VERIFIED" || status === "NEEDS_OWNER_ACCESS") && !note) return { ok: false, error: "Say what was tried and why it could not be checked." };
  }
  const priority = [1, 2, 3].includes(input.priority ?? 0) ? input.priority! : 3;
  const res = db.prepare(
    "UPDATE audit_checks SET status = ?, evidence_id = ?, note = ?, impact = ?, fix = ?, verify = ?, priority = ? WHERE prospect_id = ? AND key = ?",
  ).run(status, evidenceId, note, status === "GAP" ? impact : null, status === "GAP" ? fix : null, status === "GAP" ? verify : null, priority, prospectId, key);
  return res.changes ? { ok: true } : { ok: false, error: "Unknown check." };
}

export interface AuditSummary {
  total: number; applicable: number; verified: number; works: number; gaps: number; notVerified: number; needsOwner: number; notChecked: number;
  /** Share of verified checks that work. Null until at least one check is verified. */
  scorePercent: number | null;
  /** Share of applicable checks that could be verified at all. */
  coveragePercent: number;
}

/** The score counts verified checks only. Coverage is reported next to it so an unverified check is never a zero. */
export function summariseAudit(checks: AuditCheck[]): AuditSummary {
  const n = (s: CheckStatus) => checks.filter((c) => c.status === s).length;
  const works = n("WORKS"), gaps = n("GAP"), verified = works + gaps, applicable = checks.length - n("NOT_APPLICABLE");
  return {
    total: checks.length, applicable, verified, works, gaps, notVerified: n("NOT_VERIFIED"), needsOwner: n("NEEDS_OWNER_ACCESS"), notChecked: n("NOT_CHECKED"),
    scorePercent: verified ? Math.round((works / verified) * 100) : null,
    coveragePercent: applicable ? Math.round((verified / applicable) * 100) : 0,
  };
}

export const gapsByPriority = (checks: AuditCheck[]) => checks.filter((c) => c.status === "GAP").sort((a, b) => a.priority - b.priority || a.id - b.id);
