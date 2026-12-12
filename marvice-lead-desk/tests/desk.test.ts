import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../src/lib/db";
import { validateDraftInput } from "../src/lib/draft-input";
import { approveDraft, createDraft, getDraft, updateDraft } from "../src/lib/drafts";
import { addEvidence, draftState, getProspectDetail, listProspects, setProspectStatus } from "../src/lib/prospects";
import { saveDemoResponse } from "../src/lib/responses";
import { importProspects } from "../src/lib/seed";
import { prospectId, testDb } from "./helpers";

const BUCO_FILE = "db/prospects/buco.json";
let db: Db;
let lakeside: number;

beforeEach(() => {
  db = testDb();
  lakeside = prospectId(db, "Demo Lakeside Academy");
});

describe("BuCo prospect record", () => {
  it("imports once, links the demo page, and claims nothing as verified", () => {
    expect(importProspects(db, BUCO_FILE)).toBe(1);
    expect(importProspects(db, BUCO_FILE)).toBe(0);
    const detail = getProspectDetail(db, prospectId(db, "BuCo."))!;
    expect(detail.prospect.demo_path).toBe("/demo/buco");
    expect(detail.contacts).toEqual([]);
    expect(detail.evidence.length).toBeGreaterThan(0);
    expect(detail.evidence.every((e) => e.status === "NOT_VERIFIED" && e.value === null && e.reason)).toBe(true);
  });
});

describe("prospect list and status", () => {
  it("counts verified emails and evidence per prospect", () => {
    const row = listProspects(db).find((p) => p.id === lakeside)!;
    expect(row).toMatchObject({ verified_emails: 1, verified: 1, not_verified: 1, responses: 0 });
  });

  it("changes status only to a known value", () => {
    expect(setProspectStatus(db, lakeside, "HOLD")).toBe(true);
    expect(setProspectStatus(db, lakeside, "WON")).toBe(false);
    expect(getProspectDetail(db, lakeside)!.prospect.status).toBe("HOLD");
  });
});

describe("recording evidence", () => {
  const blank = { field: "google rating", value: "", sourceUrl: "", reason: "" };

  it("stores a value only with its source link", () => {
    expect(addEvidence(db, lakeside, { ...blank, value: "4.6" })).toMatchObject({ ok: false });
    expect(addEvidence(db, lakeside, { ...blank, value: "4.6", sourceUrl: "not a link" })).toMatchObject({ ok: false });
    expect(addEvidence(db, lakeside, { ...blank, value: "4.6", sourceUrl: "https://maps.example/place" })).toEqual({ ok: true });
    const fact = getProspectDetail(db, lakeside)!.evidence.at(-1)!;
    expect(fact).toMatchObject({ field: "google_rating", value: "4.6", status: "VERIFIED", source_url: "https://maps.example/place" });
  });

  it("stores a failed check as Not verified with the reason and no value", () => {
    expect(addEvidence(db, lakeside, blank)).toMatchObject({ ok: false });
    expect(addEvidence(db, lakeside, { ...blank, reason: "Listing did not load." })).toEqual({ ok: true });
    expect(getProspectDetail(db, lakeside)!.evidence.at(-1)).toMatchObject({ status: "NOT_VERIFIED", value: null, reason: "Listing did not load." });
  });
});

describe("draft form input", () => {
  const email = { channel: "email", to: ["admissions@lakeside-academy.example"], cc: "", subject: "Hello", body: "Body" };

  it("accepts a verified recipient and keeps CC blank by default", () => {
    expect(validateDraftInput(db, lakeside, email)).toEqual({
      ok: true,
      value: { channel: "email", to: ["admissions@lakeside-academy.example"], cc: [], subject: "Hello", body: "Body" },
    });
  });

  it("refuses a recipient that is not a verified contact of this prospect", () => {
    expect(validateDraftInput(db, lakeside, { ...email, to: ["principal@lakeside-academy.example"] })).toMatchObject({ ok: false });
    const kaapi = prospectId(db, "Demo Filter Kaapi House");
    expect(validateDraftInput(db, kaapi, email)).toMatchObject({ ok: false });
    expect(validateDraftInput(db, kaapi, { ...email, to: [] })).toMatchObject({ ok: false });
  });

  it("refuses a malformed CC, an empty subject or an empty body", () => {
    expect(validateDraftInput(db, lakeside, { ...email, cc: "team" })).toMatchObject({ ok: false });
    expect(validateDraftInput(db, lakeside, { ...email, subject: " " })).toMatchObject({ ok: false });
    expect(validateDraftInput(db, lakeside, { ...email, body: " " })).toMatchObject({ ok: false });
    expect(validateDraftInput(db, lakeside, { ...email, channel: "whatsapp" })).toMatchObject({ ok: false });
  });

  it("strips recipients from LinkedIn and Instagram drafts", () => {
    expect(validateDraftInput(db, lakeside, { ...email, channel: "linkedin", cc: "x@marvice.in" })).toMatchObject({
      ok: true, value: { channel: "linkedin", to: [], cc: [] },
    });
  });
});

describe("draft state shown on screen", () => {
  it("moves from draft to approved to changed-after-approval", () => {
    const id = createDraft(db, {
      prospectId: lakeside, channel: "email", sender: "yuvarajgs@marvice.in",
      to: ["admissions@lakeside-academy.example"], subject: "Hello", body: "Body",
    });
    expect(draftState(getDraft(db, id)!)).toBe("DRAFT");
    approveDraft(db, id);
    expect(draftState(getDraft(db, id)!)).toBe("APPROVED");
    updateDraft(db, id, { subject: "Hello again" });
    expect(draftState(getDraft(db, id)!)).toBe("CHANGED_AFTER_APPROVAL");
    expect(getProspectDetail(db, lakeside)!.drafts[0]).toMatchObject({ id, state: "CHANGED_AFTER_APPROVAL" });
  });
});

describe("replies from a demo page", () => {
  const reply = { name: "Asha", contact: "+91 98765 43210", message: "Looks good.", website: "" };

  beforeEach(() => {
    importProspects(db, BUCO_FILE);
  });

  it("stores the reply against the prospect linked to that demo", () => {
    expect(saveDemoResponse(db, "/demo/buco", reply)).toEqual({ ok: true });
    const buco = prospectId(db, "BuCo.");
    expect(getProspectDetail(db, buco)!.responses).toMatchObject([{ name: "Asha", contact: "+91 98765 43210", message: "Looks good." }]);
    expect(listProspects(db).find((p) => p.id === buco)!.responses).toBe(1);
  });

  it("refuses a missing name or an unusable contact", () => {
    expect(saveDemoResponse(db, "/demo/buco", { ...reply, name: " " })).toMatchObject({ ok: false });
    expect(saveDemoResponse(db, "/demo/buco", { ...reply, contact: "call me" })).toMatchObject({ ok: false });
    expect(saveDemoResponse(db, "/demo/unknown", reply)).toMatchObject({ ok: false });
  });

  it("drops a submission that fills the hidden field and stores nothing", () => {
    expect(saveDemoResponse(db, "/demo/buco", { ...reply, website: "https://spam.example" })).toEqual({ ok: true });
    expect((db.prepare("SELECT COUNT(*) AS n FROM demo_responses").get() as { n: number }).n).toBe(0);
  });
});
