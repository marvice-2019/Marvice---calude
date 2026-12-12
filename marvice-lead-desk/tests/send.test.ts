import { beforeEach, describe, expect, it } from "vitest";
import type { AppConfig } from "../src/lib/config";
import type { Db } from "../src/lib/db";
import { approveDraft, createDraft, getDraft, isApprovalValid, updateDraft, type DraftContent } from "../src/lib/drafts";
import { outreachEligibility } from "../src/lib/eligibility";
import { sendApprovedEmail } from "../src/lib/send";
import { MockOutlook } from "../src/integrations/mocks";
import { prospectId, testDb } from "./helpers";

const SENDER = "yuvarajgs@marvice.in";
const live: AppConfig = { mode: "LIVE", sender: SENDER, senderVerified: true };

let db: Db;
let outlook: MockOutlook;
let draftId: number;

const newDraft = (prospect = "Demo Lakeside Academy", overrides: Partial<Parameters<typeof createDraft>[1]> = {}) =>
  createDraft(db, {
    prospectId: prospectId(db, prospect), channel: "email", sender: SENDER,
    to: ["admissions@lakeside-academy.example"], subject: "A free review of your admissions page", body: "Hello.",
    ...overrides,
  });

beforeEach(() => {
  db = testDb();
  outlook = new MockOutlook();
  draftId = newDraft();
});

describe("draft approval", () => {
  it("leaves CC blank unless explicitly chosen", () => {
    expect(getDraft(db, draftId)?.cc).toEqual([]);
  });

  const changes: [string, Partial<DraftContent>][] = [
    ["sender", { sender: "someone-else@marvice.in" }],
    ["recipients", { to: ["other@lakeside-academy.example"] }],
    ["cc", { cc: ["team@marvice.in"] }],
    ["subject", { subject: "Changed" }],
    ["body", { body: "Hello!" }],
    ["attachments", { attachments: ["review.pdf"] }],
  ];
  it.each(changes)("is invalidated by a change to %s", (_field, change) => {
    approveDraft(db, draftId);
    expect(isApprovalValid(getDraft(db, draftId)!)).toBe(true);
    updateDraft(db, draftId, change);
    expect(isApprovalValid(getDraft(db, draftId)!)).toBe(false);
  });
});

describe("send gate", () => {
  const send = (id = draftId, config: AppConfig = live, ownerDirected = false) =>
    sendApprovedEmail(db, id, { config, outlook, ownerDirected });

  it("sends an approved email from the verified sender in LIVE, once", async () => {
    approveDraft(db, draftId);
    expect(await send()).toEqual({ ok: true, messageId: "mock-1" });
    expect(outlook.outbox[0]).toMatchObject({ sender: SENDER, cc: [] });
    expect(await send()).toMatchObject({ ok: false, refusal: "ALREADY_SENT" });
    expect(outlook.outbox.length).toBe(1);
  });

  it("never sends in DEMO, even when approved", async () => {
    approveDraft(db, draftId);
    expect(await send(draftId, { ...live, mode: "DEMO" })).toMatchObject({ ok: false, refusal: "DEMO_MODE" });
    expect(outlook.outbox).toEqual([]);
  });

  it("refuses an unapproved draft", async () => {
    expect(await send()).toMatchObject({ ok: false, refusal: "NOT_APPROVED" });
    expect(outlook.outbox).toEqual([]);
  });

  it("refuses a draft edited after approval", async () => {
    approveDraft(db, draftId);
    updateDraft(db, draftId, { body: "Edited after approval." });
    expect(await send()).toMatchObject({ ok: false, refusal: "NOT_APPROVED" });
    expect(outlook.outbox).toEqual([]);
  });

  it("refuses when the sender is not verified and uses no fallback", async () => {
    approveDraft(db, draftId);
    expect(await send(draftId, { ...live, senderVerified: false })).toMatchObject({ ok: false, refusal: "SENDER_NOT_VERIFIED" });
    expect(outlook.outbox).toEqual([]);
  });

  it("refuses a draft written from any other sender", async () => {
    const other = newDraft("Demo Lakeside Academy", { sender: "sales@marvice.in" });
    approveDraft(db, other);
    expect(await send(other)).toMatchObject({ ok: false, refusal: "SENDER_MISMATCH" });
    expect(outlook.outbox).toEqual([]);
  });

  it("refuses a draft with no recipient", async () => {
    const empty = newDraft("Demo Filter Kaapi House", { to: [] });
    approveDraft(db, empty);
    expect(await send(empty)).toMatchObject({ ok: false, refusal: "NO_RECIPIENT" });
  });

  it.each(["linkedin", "instagram"] as const)("never sends %s drafts: manual only", async (channel) => {
    const manual = newDraft("Demo Lakeside Academy", { channel });
    approveDraft(db, manual);
    expect(await send(manual)).toMatchObject({ ok: false, refusal: "MANUAL_CHANNEL" });
    expect(outlook.outbox).toEqual([]);
  });

  it.each(["Demo Deccan Dental Clinic", "Demo Orbit Fintech Pvt Ltd", "Demo Coromandel Industrial Supplies"])(
    "skips %s unless the owner directs otherwise",
    async (name) => {
      const id = newDraft(name);
      approveDraft(db, id);
      expect(await send(id)).toMatchObject({ ok: false, refusal: "PROSPECT_NOT_ELIGIBLE" });
      expect(outlook.outbox).toEqual([]);
      expect(await send(id, live, true)).toMatchObject({ ok: true });
    },
  );
});

describe("eligibility", () => {
  it("explains why a record is skipped", () => {
    expect(outreachEligibility("HOLD")).toEqual({ eligible: false, reason: "Record is on HOLD." });
    expect(outreachEligibility("READY")).toEqual({ eligible: true });
  });
});
