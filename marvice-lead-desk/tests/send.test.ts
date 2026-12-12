import { describe, expect, it } from "vitest";
import type { AppConfig } from "../src/lib/config";
import type { Db } from "../src/lib/db";
import { approveDraft, createDraft, getDraft, latestApproval, updateDraft, validApproval } from "../src/lib/drafts";
import { getLead, setOverride, setStage } from "../src/lib/prospects";
import { generateReport } from "../src/lib/report";
import { checkReplies, recoverSend, sendApprovedEmail, sendRecords } from "../src/lib/send";
import { ProviderRejectedError, type MailProvider, type OutgoingEmail } from "../src/integrations/types";
import { prospectId, testDb } from "./helpers";

const SENDER = "yuvarajgs@marvice.in";
const LIVE: AppConfig = { mode: "LIVE", sender: SENDER, senderVerified: true, approver: "Yuvaraj GS" };
const DEMO: AppConfig = { ...LIVE, mode: "DEMO" };
const TO = "admissions@lakeside-academy.example";

/** A stand-in mailbox. `behaviour` decides what each send() call does; nothing leaves this process. */
function fakeMail(behaviour: ("ok" | "reject" | "timeout" | "timeout-but-delivered")[] = [], caps = { html: true, attachments: true }) {
  const sent: { email: OutgoingEmail; key: string }[] = [], delivered = new Map<string, string>();
  let calls = 0;
  const mail: MailProvider = {
    capabilities: caps,
    async send(email, key) {
      const mode = behaviour[calls++] ?? "ok";
      await new Promise((r) => setTimeout(r, 5));
      if (mode === "reject") throw new ProviderRejectedError("mailbox full");
      if (mode === "timeout") throw new Error("network timeout");
      sent.push({ email, key });
      delivered.set(key, `msg-${delivered.size + 1}`);
      if (mode === "timeout-but-delivered") throw new Error("network timeout");
      return { messageId: delivered.get(key)! };
    },
    async findSent(key) { return delivered.has(key) ? { messageId: delivered.get(key)! } : null; },
    async checkReplies() { return []; },
  };
  return { mail, sent, calls: () => calls };
}

/** Lakeside: a fictional lead with a saved public email. Report generated, cover email drafted, addressed and approved. */
async function approvedCoverEmail(db: Db) {
  const pid = prospectId(db, "Demo Lakeside Academy");
  const report = await generateReport(db, pid);
  if (!report.ok) throw new Error(report.error);
  const created = createDraft(db, pid, "cover_email", SENDER);
  if (!created.ok) throw new Error(created.error);
  const d = getDraft(db, created.id)!;
  const saved = updateDraft(db, d.id, { to: [TO], cc: "", bcc: "", subject: d.subject, body: d.body });
  if (!saved.ok) throw new Error(saved.error);
  const approved = approveDraft(db, d.id, "Yuvaraj GS");
  if (!approved.ok) throw new Error(approved.error);
  return { pid, draftId: d.id, hash: approved.hash, reportId: report.report.id };
}
const edit = (db: Db, id: number, change: Partial<{ to: string[]; cc: string; bcc: string; subject: string; body: string; reportId: number }>) => {
  const d = getDraft(db, id)!;
  return updateDraft(db, id, { to: d.to, cc: d.cc.join(","), bcc: d.bcc.join(","), subject: d.subject, body: d.body, ...change });
};

describe("approval", () => {
  it("records who approved which exact version, with the attachment's content hash", async () => {
    const db = testDb(), { draftId, hash } = await approvedCoverEmail(db);
    const a = latestApproval(db, draftId)!;
    expect(a).toMatchObject({ approvedBy: "Yuvaraj GS", version: 2, hash });
    expect(a.payload).toMatchObject({ sender: SENDER, to: [TO], cc: [], bcc: [] });
    expect(a.payload.attachments[0]!.name).toMatch(/^marvice-public-review-demo-lakeside-academy-.*\.pdf$/);
    expect(a.payload.attachments[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(Date.parse(a.approvedAt)).toBeGreaterThan(0);
    expect(getLead(db, getDraft(db, draftId)!.prospectId)!.prospect.stage).toBe("APPROVED");
  });

  it.each([
    ["body", { body: "Changed after approval." }],
    ["subject", { subject: "Changed" }],
    ["CC", { cc: "someone@lakeside-academy.example" }],
    ["BCC", { bcc: "someone@lakeside-academy.example" }],
  ])("is cancelled by a changed %s", async (_what, change) => {
    const db = testDb(), { draftId, pid } = await approvedCoverEmail(db);
    expect(edit(db, draftId, change)).toEqual({ ok: true, approvalCancelled: true });
    expect(validApproval(db, getDraft(db, draftId)!)).toBeUndefined();
    expect(getLead(db, pid)!.prospect.stage).toBe("DRAFTED");
    const res = await sendApprovedEmail(db, draftId, { config: LIVE, mail: fakeMail().mail });
    expect(res).toMatchObject({ ok: false, refusal: "NOT_APPROVED" });
  });

  it("is cancelled by a changed attachment", async () => {
    const db = testDb(), { draftId, pid } = await approvedCoverEmail(db);
    const again = await generateReport(db, pid, new Date("2027-01-05T06:00:00Z"));
    if (!again.ok) throw new Error(again.error);
    expect(edit(db, draftId, { reportId: again.report.id })).toEqual({ ok: true, approvalCancelled: true });
    const f = fakeMail();
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ ok: false, refusal: "NOT_APPROVED" });
    expect(f.calls()).toBe(0);
  });

  it("refuses a recipient that is not a saved contact of the lead", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db);
    expect(edit(db, draftId, { to: ["guess@lakeside-academy.example"] })).toMatchObject({ ok: false });
    expect(getDraft(db, draftId)!.to).toEqual([TO]);
  });

  it("refuses a HOLD lead until the owner writes an override", async () => {
    const db = testDb(), { draftId, pid } = await approvedCoverEmail(db);
    setStage(db, pid, "HOLD");
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: fakeMail().mail })).toMatchObject({ ok: false, refusal: "PROSPECT_NOT_ELIGIBLE" });
    expect(approveDraft(db, draftId, "Yuvaraj GS")).toMatchObject({ ok: false });
    setOverride(db, pid, "Yuvaraj confirmed they asked for the review.");
    expect(approveDraft(db, draftId, "Yuvaraj GS")).toMatchObject({ ok: true });
  });
});

describe("the send gate", () => {
  it("refuses every send in DEMO", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db), f = fakeMail();
    expect(await sendApprovedEmail(db, draftId, { config: DEMO, mail: f.mail })).toMatchObject({ ok: false, refusal: "DEMO_MODE" });
    expect(f.calls()).toBe(0);
    expect(sendRecords(db, draftId)).toEqual([]);
  });

  it("refuses an unverified or different sender in LIVE", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db), f = fakeMail();
    expect(await sendApprovedEmail(db, draftId, { config: { ...LIVE, senderVerified: false }, mail: f.mail })).toMatchObject({ refusal: "SENDER_NOT_VERIFIED" });
    expect(await sendApprovedEmail(db, draftId, { config: { ...LIVE, sender: "other@marvice.in" }, mail: f.mail })).toMatchObject({ refusal: "SENDER_MISMATCH" });
    expect(f.calls()).toBe(0);
  });

  it("sends the approved payload once, with the PDF, and logs the provider message ID", async () => {
    const db = testDb(), { draftId, hash, pid } = await approvedCoverEmail(db), f = fakeMail();
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toEqual({ ok: true, messageId: "msg-1" });
    expect(f.sent[0]!.key).toBe(hash);
    expect(f.sent[0]!.email).toMatchObject({ sender: SENDER, to: [TO], cc: [], bcc: [], bodyHtml: null });
    expect(f.sent[0]!.email.attachments[0]!.content.subarray(0, 5).toString()).toBe("%PDF-");
    expect(sendRecords(db, draftId)[0]).toMatchObject({ status: "SENT", providerMessageId: "msg-1", outcome: "accepted by provider", key: hash });
    expect(getLead(db, pid)!.prospect.stage).toBe("SENT");
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ ok: false, refusal: "ALREADY_SENT" });
    expect(f.calls()).toBe(1);
    expect(edit(db, draftId, { body: "x" })).toMatchObject({ ok: false });
  });

  it("sends once when the button is double-clicked", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db), f = fakeMail();
    const results = await Promise.all([1, 2, 3].map(() => sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })));
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(results.filter((r) => !r.ok && r.refusal === "SEND_IN_PROGRESS").length).toBe(2);
    expect(f.calls()).toBe(1);
    expect(sendRecords(db, draftId).length).toBe(1);
  });

  it("records a definite rejection and allows a retry", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db), f = fakeMail(["reject", "ok"]);
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ ok: false, refusal: "PROVIDER_REJECTED" });
    expect(sendRecords(db, draftId)[0]).toMatchObject({ status: "FAILED", outcome: "mailbox full" });
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ ok: true });
    expect(sendRecords(db, draftId)[0]).toMatchObject({ status: "SENT", attempts: 2 });
  });

  it("holds an uncertain send until Sent Items is checked: found there, it is not sent again", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db), f = fakeMail(["timeout-but-delivered"]);
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ ok: false, refusal: "OUTCOME_UNCERTAIN" });
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ ok: false, refusal: "UNCERTAIN_CHECK_SENT_ITEMS" });
    expect(await recoverSend(db, draftId, { config: LIVE, mail: f.mail })).toEqual({ ok: true, outcome: "FOUND_IN_SENT_ITEMS", messageId: "msg-1" });
    expect(sendRecords(db, draftId)[0]).toMatchObject({ status: "SENT", providerMessageId: "msg-1", outcome: "found in Sent Items" });
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ refusal: "ALREADY_SENT" });
    expect(f.calls()).toBe(1);
  });

  it("allows a retry only after Sent Items shows the message did not go", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db), f = fakeMail(["timeout", "ok"]);
    await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail });
    expect(await recoverSend(db, draftId, { config: LIVE, mail: f.mail })).toEqual({ ok: true, outcome: "NOT_SENT_SAFE_TO_RETRY" });
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail })).toMatchObject({ ok: true });
    expect(f.sent.length).toBe(1);
  });

  it("keeps an attempt uncertain when Sent Items cannot be read", async () => {
    const db = testDb(), { draftId } = await approvedCoverEmail(db), f = fakeMail(["timeout"]);
    await sendApprovedEmail(db, draftId, { config: LIVE, mail: f.mail });
    const broken: MailProvider = { ...f.mail, findSent: async () => { throw new Error("mailbox offline"); } };
    expect(await recoverSend(db, draftId, { config: LIVE, mail: broken })).toMatchObject({ ok: false });
    expect(sendRecords(db, draftId)[0]?.status).toBe("UNCERTAIN");
  });

  it("stops when the provider cannot send the attachment or the formatting, and never downgrades", async () => {
    const db = testDb(), { draftId, pid } = await approvedCoverEmail(db);
    const noFiles = fakeMail([], { html: true, attachments: false });
    expect(await sendApprovedEmail(db, draftId, { config: LIVE, mail: noFiles.mail })).toMatchObject({ ok: false, refusal: "PROVIDER_BLOCKER" });
    expect(noFiles.calls()).toBe(0);

    const audit = createDraft(db, pid, "audit_email", SENDER);
    if (!audit.ok) throw new Error(audit.error);
    expect(getDraft(db, audit.id)!.bodyHtml).toContain("<table");
    edit(db, audit.id, { to: [TO] });
    approveDraft(db, audit.id, "Yuvaraj GS");
    const noHtml = fakeMail([], { html: false, attachments: true });
    expect(await sendApprovedEmail(db, audit.id, { config: LIVE, mail: noHtml.mail })).toMatchObject({ ok: false, refusal: "PROVIDER_BLOCKER" });
    expect(noHtml.calls()).toBe(0);
    expect(sendRecords(db, audit.id)).toEqual([]);
  });
});

describe("BuCo. and manual channels", () => {
  it("drafts a cover email with the PDF but cannot approve it without a saved public email", async () => {
    const db = testDb(), pid = prospectId(db, "BuCo.");
    expect(createDraft(db, pid, "cover_email", SENDER)).toMatchObject({ ok: false });
    await generateReport(db, pid);
    const created = createDraft(db, pid, "cover_email", SENDER);
    if (!created.ok) throw new Error(created.error);
    const d = getDraft(db, created.id)!;
    expect(d).toMatchObject({ to: [], cc: [], bcc: [], sender: SENDER });
    expect(d.reportId).not.toBeNull();
    expect(d.body).toMatch(/Confirm the existing ordering process/);
    expect(d.body).not.toMatch(/guarantee|free trial/i);
    expect(approveDraft(db, d.id, "Yuvaraj GS")).toMatchObject({ ok: false, error: expect.stringMatching(/No recipient/) });
    expect(updateDraft(db, d.id, { to: ["hello@buco.example"], cc: "", bcc: "", subject: d.subject, body: d.body })).toMatchObject({ ok: false });
    expect(getLead(db, pid)!.prospect.stage).toBe("DRAFTED");
  });

  it("keeps first social messages short, without links or pricing, and never sends them", async () => {
    const db = testDb(), pid = prospectId(db, "BuCo.");
    const created = createDraft(db, pid, "instagram", SENDER);
    if (!created.ok) throw new Error(created.error);
    const d = getDraft(db, created.id)!;
    expect(d.body.length).toBeLessThan(400);
    expect(d.body).not.toMatch(/https?:|www\./);
    const base = { to: [], cc: "", bcc: "", subject: "" };
    expect(updateDraft(db, d.id, { ...base, body: "See marvice.in for more" })).toMatchObject({ ok: false });
    expect(updateDraft(db, d.id, { ...base, body: "Our pricing starts low" })).toMatchObject({ ok: false });
    expect(await sendApprovedEmail(db, d.id, { config: LIVE, mail: fakeMail().mail })).toMatchObject({ ok: false, refusal: "MANUAL_CHANNEL" });
  });

  it("checks for replies read-only and says when no real inbox was read", async () => {
    const db = testDb(), pid = prospectId(db, "Demo Lakeside Academy");
    expect(await checkReplies(db, pid, { config: DEMO, mail: fakeMail().mail })).toEqual({ ok: true, replies: [], note: "Demo mailbox: no real inbox was read." });
  });
});
