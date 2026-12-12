"use server";

import { redirect } from "next/navigation";
import { getIntegrations } from "@/integrations";
import { updateCheck } from "@/lib/audit";
import { loadConfig } from "@/lib/config";
import { openDb } from "@/lib/db";
import { approveDraft, createDraft, updateDraft } from "@/lib/drafts";
import { addEvidence } from "@/lib/evidence";
import { addFollowUp, completeFollowUp } from "@/lib/followups";
import { importRows, parseSheet } from "@/lib/importer";
import { addCompetitor, saveNotes, saveOffer, setOverride, setStage } from "@/lib/prospects";
import { generateReport } from "@/lib/report";
import { checkReplies, recoverSend, sendApprovedEmail } from "@/lib/send";

// Each action reads the form, calls the tested library function and redirects with the outcome.
const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const num = (f: FormData, k: string) => Number(f.get(k)) || 0;
const back = (path: string, r: { ok: boolean; error?: string }, okText: string): never =>
  redirect(`${path}${path.includes("?") ? "&" : "?"}${r.ok ? `ok=${encodeURIComponent(okText)}` : `error=${encodeURIComponent(r.error ?? "Something went wrong.")}`}`);
const lead = (f: FormData, tab: string) => `/prospects/${num(f, "prospectId")}?tab=${tab}`;

export async function setStageAction(f: FormData) { back(lead(f, text(f, "tab") || "evidence"), setStage(openDb(), num(f, "prospectId"), text(f, "stage")), "Stage updated."); }
export async function overrideAction(f: FormData) { back(lead(f, "evidence"), setOverride(openDb(), num(f, "prospectId"), text(f, "reason")), text(f, "reason").trim() ? "Override recorded." : "Override removed."); }
export async function notesAction(f: FormData) { back(lead(f, "followup"), saveNotes(openDb(), num(f, "prospectId"), { privateNotes: text(f, "privateNotes"), nextAction: text(f, "nextAction") }), "Notes saved."); }

export async function addEvidenceAction(f: FormData) {
  const r = addEvidence(openDb(), num(f, "prospectId"), {
    topic: text(f, "topic"), claim: text(f, "claim"), observed: text(f, "observed"), value: text(f, "value"), status: text(f, "status"),
    confidence: text(f, "confidence"), publisher: text(f, "publisher"), sourceUrl: text(f, "sourceUrl"), reason: text(f, "reason"),
  });
  back(lead(f, "evidence"), r, "Evidence saved.");
}

export async function updateCheckAction(f: FormData) {
  const r = updateCheck(openDb(), num(f, "prospectId"), text(f, "key"), {
    status: text(f, "status"), evidenceId: num(f, "evidenceId") || null, note: text(f, "note"), impact: text(f, "impact"), fix: text(f, "fix"),
    verify: text(f, "verify"), priority: num(f, "priority"),
  });
  back(`${lead(f, "audit")}#${text(f, "key")}`.replace(/#(.*)$/, "&open=$1"), r, "Check saved.");
}

export async function addCompetitorAction(f: FormData) {
  back(lead(f, "audit"), addCompetitor(openDb(), num(f, "prospectId"), { name: text(f, "name"), locality: text(f, "locality"), sourceUrl: text(f, "sourceUrl"), journeyNotes: text(f, "journeyNotes") }), "Competitor saved.");
}

export async function saveOfferAction(f: FormData) {
  const r = saveOffer(openDb(), num(f, "prospectId"), {
    gapCheckId: num(f, "gapCheckId") || null, scopeTitle: text(f, "scopeTitle"), scopeBody: text(f, "scopeBody"), firstStep: text(f, "firstStep"),
    notToDo: text(f, "notToDo"), plan30: text(f, "plan30"), plan60: text(f, "plan60"), plan90: text(f, "plan90"), limitations: text(f, "limitations"),
    priceText: text(f, "priceText"), priceApproved: f.get("priceApproved") === "on",
  });
  back(lead(f, "offer"), r, "Offer saved.");
}

export async function generateReportAction(f: FormData) {
  const r = await generateReport(openDb(), num(f, "prospectId"));
  if (r.ok) redirect(`/prospects/${num(f, "prospectId")}/report?ok=${encodeURIComponent(`Report saved as ${r.report.filename}.`)}`);
  back(lead(f, "offer"), r, "");
}

export async function createDraftAction(f: FormData) {
  const r = createDraft(openDb(), num(f, "prospectId"), text(f, "kind"), loadConfig().sender);
  if (r.ok) redirect(`/drafts/${r.id}?ok=${encodeURIComponent("Draft created. Review every field before approving.")}`);
  back(lead(f, "draft"), r, "");
}

export async function updateDraftAction(f: FormData) {
  const id = num(f, "draftId");
  const r = updateDraft(openDb(), id, {
    to: f.getAll("to").map(String), cc: text(f, "cc"), bcc: text(f, "bcc"), subject: text(f, "subject"), body: text(f, "body"),
    reportId: f.has("reportId") ? num(f, "reportId") || null : undefined,
  });
  back(`/drafts/${id}`, r, r.ok && r.approvalCancelled ? "Saved. The earlier approval no longer applies: approve this version." : "Saved as a new version.");
}

export async function approveDraftAction(f: FormData) {
  const id = num(f, "draftId");
  back(`/drafts/${id}`, approveDraft(openDb(), id, loadConfig().approver), "Approved exactly as shown.");
}

export async function sendDraftAction(f: FormData) {
  const id = num(f, "draftId"), config = loadConfig();
  const r = await sendApprovedEmail(openDb(), id, { config, mail: getIntegrations(config).mail }).catch((e: Error) => ({ ok: false as const, detail: e.message }));
  back(`/drafts/${id}`, r.ok ? { ok: true } : { ok: false, error: r.detail }, r.ok ? `Sent. Provider message ID ${r.messageId}.` : "");
}

export async function recoverSendAction(f: FormData) {
  const id = num(f, "draftId"), config = loadConfig();
  const r = await recoverSend(openDb(), id, { config, mail: getIntegrations(config).mail });
  back(`/drafts/${id}`, r.ok ? { ok: true } : { ok: false, error: r.detail },
    r.ok && r.outcome === "FOUND_IN_SENT_ITEMS" ? `Found in Sent Items (${r.messageId}). It was sent; do not send again.` : "Not in Sent Items. It did not go; you can send again.");
}

export async function addFollowUpAction(f: FormData) { back(lead(f, "followup"), addFollowUp(openDb(), num(f, "prospectId"), { dueDate: text(f, "dueDate"), note: text(f, "note") }), "Reminder set."); }
export async function completeFollowUpAction(f: FormData) { back(text(f, "returnTo") || "/follow-ups", completeFollowUp(openDb(), num(f, "id")), "Marked done."); }

export async function checkRepliesAction(f: FormData) {
  const config = loadConfig();
  const r = await checkReplies(openDb(), num(f, "prospectId"), { config, mail: getIntegrations(config).mail });
  back(lead(f, "followup"), r.ok ? { ok: true } : { ok: false, error: r.detail }, r.ok ? `Reply check: ${r.note}` : "");
}

export async function importAction(f: FormData) {
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) back("/import", { ok: false, error: "Choose an .xlsx or .csv file." }, "");
  const upload = file as File;
  let summary;
  try {
    summary = importRows(openDb(), await parseSheet(Buffer.from(await upload.arrayBuffer()), upload.name), upload.name);
  } catch (e) {
    back("/import", { ok: false, error: e instanceof Error ? e.message : "The file could not be read." }, "");
  }
  back("/import", { ok: true }, `${summary!.newCompanies} new companies, ${summary!.newContacts} new contacts, ${summary!.duplicates} duplicates skipped, ${summary!.invalid} rows unreadable.`);
}
