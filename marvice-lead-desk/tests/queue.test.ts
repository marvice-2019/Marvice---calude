import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { getAudit, summariseAudit, updateCheck } from "../src/lib/audit";
import { addEvidence, findContradictions, listEvidence } from "../src/lib/evidence";
import { exportWorkbook } from "../src/lib/exporter";
import { addFollowUp, followUpQueue, todayIST } from "../src/lib/followups";
import { importRows, lastImport, parseSheet } from "../src/lib/importer";
import { getLead, listLeads, nextLead, saveOffer, setOverride, setStage } from "../src/lib/prospects";
import { buildReport, generateReport } from "../src/lib/report";
import { prospectId, testDb } from "./helpers";

describe("BuCo. acceptance record", () => {
  it("shows the signal, the open questions and one next action", () => {
    const db = testDb(), lead = getLead(db, prospectId(db, "BuCo."))!;
    expect(lead.prospect.area).toBe("Kodihalli");
    expect(lead.eligibility.eligible).toBe(true);
    expect(lead.qualification.strongestSignal).toMatch(/Order, booking or enquiry route/);
    expect(lead.qualification.unresolved).toContain("Decision-maker not established");
    expect(lead.qualification.nextAction).toBe("Generate the report and preview it.");
    expect(lead.evidence.filter((e) => e.sourceUrl).length).toBeGreaterThan(3);
  });

  it("keeps failed checks as Not verified and out of the score", () => {
    const db = testDb(), lead = getLead(db, prospectId(db, "BuCo."))!;
    const s = lead.auditSummary;
    expect(s.gaps).toBe(1);
    expect(s.works).toBe(3);
    expect(s.notVerified).toBe(6);
    expect(s.scorePercent).toBe(75);
    expect(s.coveragePercent).toBe(Math.round((4 / s.applicable) * 100));
    const ads = lead.audit.find((c) => c.key === "soc_ads")!;
    expect(ads.status).toBe("NOT_VERIFIED");
    expect(ads.note).toMatch(/another advertiser/);
  });

  it("does not attribute the Ad Library hit or a missing preorder route to BuCo.", () => {
    const db = testDb(), built = buildReport(db, prospectId(db, "BuCo."));
    if (!built.ok) throw new Error(built.error);
    expect(built.data.gaps.map((g) => g.label)).toEqual(["Order, booking or enquiry route for this location"]);
    expect(built.data.notVerified.some((n) => /another advertiser/.test(n.why))).toBe(true);
    expect(built.data.doFirst).toMatch(/Confirm the existing ordering process/);
    expect(built.data.scope?.title).toBe("Kodihalli page: Menu, Directions and Cake Preorder Request");
    expect(built.data.scope?.price).toMatch(/once the scope is confirmed/);
    expect(built.data.references).toEqual([]);
    expect(built.data.limitations.join(" ")).toMatch(/not a live reading/);
    expect(JSON.stringify(built.data)).not.toMatch(/private pitch/);
  });

  it("generates a PDF and stores the exact bytes", async () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    const res = await generateReport(db, id);
    if (!res.ok) throw new Error(res.error);
    const row = db.prepare("SELECT pdf, sha256 FROM reports WHERE id = ?").get(res.report.id) as { pdf: Buffer; sha256: string };
    expect(row.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(row.pdf.length).toBeGreaterThan(3000);
    expect(row.sha256).toBe(res.report.sha256);
  });
});

describe("evidence and audit rules", () => {
  it("refuses a gap that rests on a failed check or an inference", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    getAudit(db, id);
    const failed = addEvidence(db, id, { topic: "rating", claim: "Google rating", status: "NOT_VERIFIED", reason: "Listing would not load." });
    if (!failed.ok) throw new Error(failed.error);
    const res = updateCheck(db, id, "list_phone", { status: "GAP", evidenceId: failed.id, impact: "i", fix: "f", verify: "v" });
    expect(res).toMatchObject({ ok: false });
    expect(updateCheck(db, id, "list_phone", { status: "NOT_VERIFIED" })).toMatchObject({ ok: false });
    expect(updateCheck(db, id, "list_phone", { status: "NOT_VERIFIED", note: "Listing would not load." })).toEqual({ ok: true });
    expect(summariseAudit(getAudit(db, id)).gaps).toBe(1);
  });

  it("refuses an observation on a Not verified claim and a verified claim without a link", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    expect(addEvidence(db, id, { topic: "t", claim: "c", status: "NOT_VERIFIED", reason: "r", value: "4.6" })).toMatchObject({ ok: false });
    expect(addEvidence(db, id, { topic: "t", claim: "c", status: "VERIFIED_OBSERVATION", observed: "o", publisher: "p" })).toMatchObject({ ok: false });
    expect(addEvidence(db, id, { topic: "t", claim: "c", status: "VERIFIED_OBSERVATION", observed: "o", publisher: "p", sourceUrl: "javascript:alert(1)" })).toMatchObject({ ok: false });
  });

  it("flags two sources that disagree instead of choosing one", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    addEvidence(db, id, { topic: "opening date", claim: "Opened in October", observed: "Article says October 2026", value: "October 2026", status: "REPORTED_BY_SOURCE", publisher: "Source A" });
    addEvidence(db, id, { topic: "opening date", claim: "Opened in November", observed: "Post says November 2026", value: "November 2026", status: "REPORTED_BY_SOURCE", publisher: "Source B" });
    const found = findContradictions(listEvidence(db, id));
    expect(found.map((c) => c.topic)).toEqual(["opening_date"]);
    expect(getLead(db, id)!.qualification.unresolved.some((u) => /Sources disagree on opening date/.test(u))).toBe(true);
  });

  it("does not count a trigger alone as demand", () => {
    const db = testDb(), id = prospectId(db, "Demo Filter Kaapi House");
    addEvidence(db, id, { topic: "buying_trigger", claim: "Hiring a manager", observed: "Job post seen", status: "REPORTED_BY_SOURCE", publisher: "Demo job board" });
    const q = getLead(db, id)!.qualification;
    expect(q.parts).toMatchObject({ verifiedProblem: false, recentTrigger: true });
    expect(q.caution).toMatch(/not confirmed demand/);
    expect(q.score).toBe(20);
  });

  it("ties an offer only to a verified gap and allows no free trial", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    const works = getAudit(db, id).find((c) => c.status === "WORKS")!;
    const base = { scopeTitle: "t", scopeBody: "b", firstStep: "f", notToDo: "", plan30: "", plan60: "", plan90: "", limitations: "" };
    expect(saveOffer(db, id, { ...base, gapCheckId: works.id })).toMatchObject({ ok: false });
    expect(saveOffer(db, id, { ...base, gapCheckId: null, scopeBody: "Includes a free trial month" })).toMatchObject({ ok: false });
  });
});

describe("outreach queue", () => {
  it("ranks leads with a verified problem, trigger, offer and contact first, and keeps blocked leads out", () => {
    const db = testDb(), leads = listLeads(db);
    const eligible = leads.filter((l) => l.eligibility.eligible).map((l) => l.prospect.businessName);
    expect(eligible).toEqual(["Demo Lakeside Academy", "BuCo.", "Demo Filter Kaapi House"]);
    expect(nextLead(leads)!.prospect.businessName).toBe("Demo Lakeside Academy");
    const blocked = Object.fromEntries(leads.filter((l) => !l.eligibility.eligible).map((l) => [l.prospect.businessName, l.eligibility.reason]));
    expect(blocked).toEqual({
      "Demo Deccan Dental Clinic": "Record is on HOLD.",
      "Demo Orbit Fintech Pvt Ltd": "Already a client.",
      "Demo Coromandel Industrial Supplies": "A proposal is already live with this prospect.",
    });
  });

  it("lets a blocked lead in only with a written override", () => {
    const db = testDb(), id = prospectId(db, "Demo Orbit Fintech Pvt Ltd");
    expect(setOverride(db, id, "ok")).toMatchObject({ ok: false });
    expect(setOverride(db, id, "Yuvaraj asked for a gifting renewal note.")).toEqual({ ok: true });
    expect(getLead(db, id)!.eligibility).toEqual({ eligible: true, overridden: true });
    setOverride(db, id, "");
    expect(getLead(db, id)!.eligibility.eligible).toBe(false);
    setStage(db, id, "NOT_A_FIT");
    setOverride(db, id, "Yuvaraj asked for a gifting renewal note.");
    expect(getLead(db, id)!.eligibility.eligible).toBe(false);
  });

  it("filters by search text, stage and city", () => {
    const db = testDb();
    expect(listLeads(db, { q: "kodihalli" }).map((l) => l.prospect.businessName)).toEqual(["BuCo."]);
    expect(listLeads(db, { stage: "HOLD" }).length).toBe(1);
    expect(listLeads(db, { city: "Chennai" }).length).toBe(2);
  });
});

describe("import", () => {
  const csv = [
    "Company,Website,Contact Name,Title,Email,LinkedIn URL,City,Industry,Status,Notes",
    'Demo Nilgiri Bakes,https://www.nilgiri-bakes.example,Asha Demo,Owner,asha@nilgiri-bakes.example,,Bengaluru,Food,,"Met at a demo event, wants a call"',
    "Demo Nilgiri Bakes,nilgiri-bakes.example,Ravi Demo,Manager,ravi@nilgiri-bakes.example,,Bengaluru,Food,,",
    "Nilgiri Bakes Pvt,NILGIRI-BAKES.example,Asha Demo,Owner,ASHA@nilgiri-bakes.example,,Chennai,Food,,",
    "Demo Lakeside Academy,https://lakeside-academy.example,,,,,Mysuru,Education,Won,overwrite attempt",
    "Demo Hold Co,hold-co.example,Hema Demo,,,https://linkedin.example/in/hema,Hyderabad,B2B,On hold,",
    "Demo Client Co,client-co.example,Chitra Demo,,chitra@client-co.example,,Chennai,Clinic,Existing client,",
    ",,Nobody,,,,,,,",
  ].join("\r\n");

  it("imports a CSV export without inventing, overwriting or duplicating", async () => {
    const db = testDb();
    const rows = await parseSheet(Buffer.from(csv), "contacts.csv");
    const summary = importRows(db, rows, "contacts.csv");
    expect(summary).toEqual({ newCompanies: 3, newContacts: 1, duplicates: 2, invalid: 1 });
    expect(lastImport(db).map((r) => r.outcome)).toEqual(["NEW_COMPANY", "NEW_CONTACT", "DUPLICATE", "DUPLICATE", "NEW_COMPANY", "NEW_COMPANY", "INVALID"]);

    const bakes = getLead(db, prospectId(db, "Demo Nilgiri Bakes"))!;
    expect(bakes.prospect).toMatchObject({ domain: "nilgiri-bakes.example", city: "Bengaluru", sector: "food", stage: "RESEARCHING", privateNotes: "Met at a demo event, wants a call" });
    expect(bakes.contacts.map((c) => c.email)).toEqual(["asha@nilgiri-bakes.example", "ravi@nilgiri-bakes.example"]);
    expect(bakes.evidence).toEqual([]);

    const lakeside = getLead(db, prospectId(db, "Demo Lakeside Academy"))!;
    expect(lakeside.prospect).toMatchObject({ city: "Bengaluru", stage: "QUALIFIED", privateNotes: null });

    const queue = listLeads(db, { queue: "eligible" }).map((l) => l.prospect.businessName);
    expect(queue).toContain("Demo Nilgiri Bakes");
    expect(queue).not.toContain("Demo Hold Co");
    expect(queue).not.toContain("Demo Client Co");
    expect((db.prepare("SELECT COUNT(*) AS n FROM prospects WHERE business_name LIKE 'Nilgiri Bakes Pvt%'").get() as { n: number }).n).toBe(0);

    expect(importRows(db, rows, "contacts.csv")).toEqual({ newCompanies: 0, newContacts: 0, duplicates: 6, invalid: 1 });
  });

  it("reads an .xlsx file the same way", async () => {
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Contacts");
    ws.addRow(["Company Name", "Website", "Email"]);
    ws.addRow(["Demo Sheet Co", "sheet-co.example", "hello@sheet-co.example"]);
    const rows = await parseSheet(Buffer.from(await wb.xlsx.writeBuffer()), "contacts.xlsx");
    expect(rows).toEqual([{ companyname: "Demo Sheet Co", website: "sheet-co.example", email: "hello@sheet-co.example" }]);
    await expect(parseSheet(Buffer.from("x"), "contacts.pdf")).rejects.toThrow();
  });
});

describe("follow-ups and export", () => {
  it("uses the Asia/Kolkata calendar date", () => {
    expect(todayIST(new Date("2026-12-12T19:00:00Z"))).toBe("2026-12-13");
    expect(todayIST(new Date("2026-12-12T18:00:00Z"))).toBe("2026-12-12");
  });

  it("queues reminders, refuses past dates and marks overdue ones", () => {
    const db = testDb(), id = prospectId(db, "BuCo."), now = new Date("2026-12-12T06:00:00Z");
    expect(addFollowUp(db, id, { dueDate: "2026-12-11", note: "Check" }, now)).toMatchObject({ ok: false });
    expect(addFollowUp(db, id, { dueDate: "2026-12-15", note: "Confirm ordering process with Yuvaraj" }, now)).toEqual({ ok: true });
    expect(followUpQueue(db, {}, now)[0]).toMatchObject({ businessName: "BuCo.", dueDate: "2026-12-15", overdue: false });
    expect(followUpQueue(db, {}, new Date("2026-12-16T06:00:00Z"))[0]?.overdue).toBe(true);
  });

  it("exports four sheets and leaves private notes out", async () => {
    const db = testDb();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await exportWorkbook(db)) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Leads", "Evidence", "Follow-up Queue", "Outreach Log"]);
    let text = "";
    wb.eachSheet((ws) => ws.eachRow((row) => { text += JSON.stringify(row.values); }));
    expect(text).toMatch(/BuCo\./);
    expect(text).not.toMatch(/private pitch|next quarter/);
  });
});
