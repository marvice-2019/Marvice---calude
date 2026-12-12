import { createHash } from "node:crypto";
import PDFDocument from "pdfkit";
import { AREAS, CHECK_LABEL, gapsByPriority, type AuditCheck } from "./audit";
import type { Db } from "./db";
import { EVIDENCE_LABEL, type Evidence, type Result } from "./evidence";
import { getLead, type Lead } from "./prospects";

export const BRAND = { navy: "#0e1f3d", gold: "#c9a24b", ink: "#1b2333", muted: "#5b6577", paper: "#f7f4ec", line: "#d9d3c3" };
export const MARVICE = { name: "Marvice Media Private Limited", email: "Yuvarajgs@marvice.in", phone: "+91 78456 67204" };

export interface Finding {
  area: string; label: string; status: string; evidence: string; source: string | null; checked: string | null;
  impact: string | null; fix: string | null; verify: string | null; priority: number;
}
export interface ReportData {
  business: string; place: string; preparedOn: string; evidenceDates: string; historical: boolean;
  score: string; coverage: string;
  gaps: Finding[]; works: Finding[]; notVerified: { label: string; why: string }[]; needsOwner: { label: string; why: string }[];
  quickWins: string[]; doFirst: string; notToDo: string;
  plan: { when: string; what: string }[];
  scope: { title: string; body: string; price: string } | null;
  competitors: { name: string; locality: string; notes: string; url: string }[];
  references: { name: string; summary: string }[];
  sources: { label: string; url: string; checked: string }[];
  limitations: string[];
}

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

function finding(c: AuditCheck, ev: Evidence | undefined): Finding {
  return {
    area: AREAS[c.area], label: c.label, status: CHECK_LABEL[c.status],
    evidence: ev ? `${ev.observed} (${EVIDENCE_LABEL[ev.status]}, ${ev.publisher})` : c.note ?? "",
    source: ev?.sourceUrl ?? null, checked: ev ? day(ev.checkedAt) : null, impact: c.impact, fix: c.fix, verify: c.verify, priority: c.priority,
  };
}

/** Everything the report says, taken only from this lead's saved evidence, audit and offer. Private notes never enter it. */
export function buildReport(db: Db, prospectId: number, now: Date = new Date()): Result<{ data: ReportData }> {
  const lead = getLead(db, prospectId);
  if (!lead) return { ok: false, error: "Lead not found." };
  if (lead.auditSummary.verified === 0) return { ok: false, error: "No audit check is verified yet. A report needs at least one verified finding." };
  return { ok: true, data: reportData(db, lead, now) };
}

function reportData(db: Db, lead: Lead, now: Date): ReportData {
  const { prospect: p, audit, evidence, auditSummary: s, offer } = lead;
  const ev = (c: AuditCheck) => evidence.find((e) => e.id === c.evidenceId);
  const gaps = gapsByPriority(audit).map((c) => finding(c, ev(c)));
  const used = evidence.filter((e) => e.status !== "NOT_VERIFIED");
  const dates = [...new Set(used.map((e) => day(e.checkedAt)))];
  const historical = used.some((e) => e.historical);
  const refs = (db.prepare("SELECT client_name AS name, summary, sectors FROM client_references WHERE approved = 1").all() as { name: string; summary: string; sectors: string }[])
    .filter((r) => r.sectors === "all" || r.sectors.split(",").map((x) => x.trim()).includes(p.sector));

  const limitations = [
    "This is a review of public pages only. No forms were submitted, no orders were placed and nothing was bought.",
    `${s.verified} of ${s.applicable} checks could be verified (${s.coveragePercent}% coverage). Checks that could not be verified are listed as Not verified; they are not counted as problems.`,
    ...(historical ? [`Findings are a record of what was seen on ${dates.join(", ")}. They are not a live reading and may have changed since.`] : []),
    ...(lead.contradictions.map((c) => `Sources disagree on ${c.topic.replace(/_/g, " ")} (${c.values.map((v) => v.value).join(" vs ")}). Neither figure is used.`)),
    ...(lead.competitors.length < 2 ? ["Two local competitors have not been compared on the same journey yet."] : []),
    ...(offer?.limitations ? [offer.limitations] : []),
  ];

  return {
    business: p.businessName, place: [p.area, p.city].filter(Boolean).join(", "), preparedOn: day(now.toISOString()),
    evidenceDates: dates.join(", "), historical,
    score: s.scorePercent === null ? "Not scored" : `${s.works} of ${s.verified} verified checks work (${s.scorePercent}%)`,
    coverage: `${s.verified} of ${s.applicable} checks verified (${s.coveragePercent}%)`,
    gaps, works: audit.filter((c) => c.status === "WORKS").map((c) => finding(c, ev(c))),
    notVerified: audit.filter((c) => c.status === "NOT_VERIFIED").map((c) => ({ label: c.label, why: c.note ?? "" })),
    needsOwner: audit.filter((c) => c.status === "NEEDS_OWNER_ACCESS").map((c) => ({ label: c.label, why: c.note ?? "" })),
    quickWins: gaps.slice(0, 3).map((g) => g.fix!),
    doFirst: offer?.firstStep ?? "", notToDo: offer?.notToDo ?? "",
    plan: offer ? [{ when: "Days 1 to 30", what: offer.plan30 }, { when: "Days 31 to 60", what: offer.plan60 }, { when: "Days 61 to 90", what: offer.plan90 }].filter((x) => x.what) : [],
    scope: offer ? { title: offer.scopeTitle, body: offer.scopeBody, price: offer.priceApproved && offer.priceText ? offer.priceText : "Price shared once the scope is confirmed with you." } : null,
    competitors: lead.competitors.map((c) => ({ name: c.name, locality: c.locality, notes: c.journeyNotes, url: c.sourceUrl })),
    references: refs.map(({ name, summary }) => ({ name, summary })),
    sources: [...new Set(used.filter((e) => e.sourceUrl).map((e) => `${e.sourceUrl}|${e.publisher}`))].map((key) => {
      const rows = used.filter((e) => `${e.sourceUrl}|${e.publisher}` === key);
      return { label: `${rows[0]!.publisher}: ${rows.map((e) => e.claim).join("; ")}`, url: rows[0]!.sourceUrl!, checked: [...new Set(rows.map((e) => day(e.checkedAt)))].join(", ") };
    }),
    limitations,
  };
}

/** Quick wins come only from verified gaps, so there can be fewer than three. */
export const QUICK_WINS_SHORT = (n: number) => `Only ${n} gap${n === 1 ? " is" : "s are"} verified so far, so only ${n} quick win${n === 1 ? " is" : "s are"} listed. More follow once the unverified checks are confirmed.`;

/** The built-in PDF fonts cover Latin-1 only, so typographic characters are written plainly. */
const plain = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/→/g, "->")
  .replace(/…/g, "...").replace(/₹/g, "INR ").replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, "");

export function renderPdf(d: ReportData): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margins: { top: 56, bottom: 56, left: 48, right: 48 }, info: { Title: `Public review: ${plain(d.business)}`, Author: MARVICE.name } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));
  const W = doc.page.width - 96;

  const h2 = (t: string) => {
    if (doc.y > 700) doc.addPage();
    doc.moveDown(1).font("Helvetica-Bold").fontSize(12).fillColor(BRAND.navy).text(plain(t).toUpperCase(), { characterSpacing: 0.8 });
    doc.moveTo(48, doc.y + 3).lineTo(48 + 36, doc.y + 3).lineWidth(2).strokeColor(BRAND.gold).stroke();
    doc.moveDown(0.7);
  };
  const p = (t: string, o: { bold?: boolean; color?: string; size?: number; link?: string } = {}) =>
    doc.font(o.bold ? "Helvetica-Bold" : "Helvetica").fontSize(o.size ?? 10).fillColor(o.color ?? BRAND.ink)
      .text(plain(t), { width: W, lineGap: 2, link: o.link, underline: !!o.link });
  const item = (label: string, text: string) => {
    doc.font("Helvetica-Bold").fontSize(9).fillColor(BRAND.muted).text(plain(label).toUpperCase(), { characterSpacing: 0.5 });
    p(text); doc.moveDown(0.4);
  };

  doc.rect(0, 0, doc.page.width, 150).fill(BRAND.navy);
  doc.rect(0, 150, doc.page.width, 4).fill(BRAND.gold);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(BRAND.gold).text("MARVICE MEDIA  |  PUBLIC REVIEW", 48, 44, { characterSpacing: 1.2 });
  doc.font("Helvetica-Bold").fontSize(24).fillColor("#ffffff").text(plain(d.business), 48, 64, { width: W });
  doc.font("Helvetica").fontSize(10).fillColor("#d8deea").text(plain(`${d.place}   |   Prepared ${d.preparedOn}   |   Evidence checked ${d.evidenceDates}`), 48, doc.y + 6, { width: W });
  doc.y = 176; doc.x = 48;

  p(`Score: ${d.score}. Coverage: ${d.coverage}.`, { bold: true });
  if (d.historical) p("Findings are a dated record of what was seen, not a live reading.", { color: BRAND.muted, size: 9 });

  h2("Findings");
  if (!d.gaps.length) p("No gap is verified.");
  d.gaps.forEach((g, i) => {
    if (doc.y > 640) doc.addPage();
    p(`${i + 1}. ${g.label}`, { bold: true, color: BRAND.navy, size: 11 }); doc.moveDown(0.3);
    item("Evidence", `${g.evidence}${g.checked ? `. Checked ${g.checked}.` : ""}`);
    if (g.source) { p(g.source, { color: BRAND.navy, size: 9, link: g.source }); doc.moveDown(0.4); }
    item("Likely customer impact", g.impact!); item("Recommended fix", g.fix!); item("How to verify it", g.verify!);
    doc.moveDown(0.3);
  });

  h2("What works");
  if (!d.works.length) p("Nothing could be confirmed as working yet.");
  d.works.forEach((w) => p(`- ${w.label}: ${w.evidence}`));

  h2("Three quick wins");
  if (!d.quickWins.length) p("None until a gap is verified.");
  d.quickWins.forEach((q, i) => p(`${i + 1}. ${q}`));
  if (d.quickWins.length > 0 && d.quickWins.length < 3) p(QUICK_WINS_SHORT(d.quickWins.length), { color: BRAND.muted, size: 9 });
  if (d.doFirst) { doc.moveDown(0.5); item("Do first", d.doFirst); }
  if (d.notToDo) item("What not to do", d.notToDo);

  if (d.plan.length) { h2("90-day plan"); d.plan.forEach((x) => item(x.when, x.what)); }
  if (d.scope) { h2("Recommended paid scope"); p(d.scope.title, { bold: true, color: BRAND.navy, size: 11 }); doc.moveDown(0.3); p(d.scope.body); doc.moveDown(0.3); p(d.scope.price, { color: BRAND.muted, size: 9 }); }

  h2("Not verified");
  if (!d.notVerified.length) p("Every applicable check was verified.");
  d.notVerified.forEach((n) => p(`- ${n.label}: ${n.why}`, { size: 9 }));
  if (d.needsOwner.length) { h2("Needs owner access"); d.needsOwner.forEach((n) => p(`- ${n.label}: ${n.why}`, { size: 9 })); }

  h2("Local competitors");
  if (!d.competitors.length) p("Not compared yet.");
  d.competitors.forEach((c) => { p(`${c.name}, ${c.locality}`, { bold: true }); p(c.notes); p(c.url, { color: BRAND.navy, size: 9, link: c.url }); doc.moveDown(0.4); });

  h2("Client references");
  if (!d.references.length) p("No client reference is approved for sharing with this recipient.");
  d.references.forEach((r) => p(`${r.name}: ${r.summary}`));

  h2("Sources");
  d.sources.forEach((s) => { p(`${s.label}. Checked ${s.checked}.`, { size: 9 }); p(s.url, { color: BRAND.navy, size: 9, link: s.url }); doc.moveDown(0.3); });
  if (!d.sources.length) p("No linked source is recorded.", { size: 9 });

  h2("Limitations");
  d.limitations.forEach((l) => p(`- ${l}`, { size: 9 }));

  doc.moveDown(1.5);
  p(`${MARVICE.name}   |   ${MARVICE.email}   |   ${MARVICE.phone}`, { bold: true, color: BRAND.navy, size: 9 });
  p("This review is free. Building and campaigns are paid work, scoped and agreed before anything starts.", { color: BRAND.muted, size: 9 });
  doc.end();
  return done;
}

export interface SavedReport { id: number; filename: string; sha256: string; createdAt: string; size: number }

/** Generates the PDF and stores those exact bytes. An email attaches a stored report, never a fresh render. */
export async function generateReport(db: Db, prospectId: number, now: Date = new Date()): Promise<Result<{ report: SavedReport }>> {
  const built = buildReport(db, prospectId, now);
  if (!built.ok) return built;
  const pdf = await renderPdf(built.data);
  const sha256 = createHash("sha256").update(pdf).digest("hex");
  const slug = built.data.business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const filename = `marvice-public-review-${slug}-${now.toISOString().slice(0, 10)}.pdf`;
  const id = Number(db.prepare("INSERT INTO reports (prospect_id, filename, sha256, pdf) VALUES (?, ?, ?, ?)").run(prospectId, filename, sha256, pdf).lastInsertRowid);
  db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('report', 'prospect', ?, ?)").run(prospectId, `${filename} ${sha256.slice(0, 12)}`);
  return { ok: true, report: { id, filename, sha256, createdAt: now.toISOString(), size: pdf.length } };
}

export const listReports = (db: Db, prospectId: number): SavedReport[] =>
  db.prepare("SELECT id, filename, sha256, created_at AS createdAt, length(pdf) AS size FROM reports WHERE prospect_id = ? ORDER BY id DESC").all(prospectId) as SavedReport[];

export const getReportFile = (db: Db, id: number) =>
  db.prepare("SELECT id, prospect_id AS prospectId, filename, sha256, pdf FROM reports WHERE id = ?").get(id) as { id: number; prospectId: number; filename: string; sha256: string; pdf: Buffer } | undefined;
