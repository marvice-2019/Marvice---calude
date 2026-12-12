"use server";

import { redirect } from "next/navigation";
import { loadConfig } from "@/lib/config";
import { openDb, type Db } from "@/lib/db";
import { validateDraftInput } from "@/lib/draft-input";
import { approveDraft, createDraft, getDraft, updateDraft } from "@/lib/drafts";
import { addEvidence, setProspectStatus } from "@/lib/prospects";
import { sendApprovedEmail } from "@/lib/send";
import { getIntegrations } from "@/integrations";

const text = (form: FormData, key: string) => String(form.get(key) ?? "");
const idOf = (form: FormData, key: string) => Number(form.get(key));
const withMessage = (path: string, kind: "ok" | "error", message: string) =>
  `${path}?${kind}=${encodeURIComponent(message)}`;

function withDb<T>(fn: (db: Db) => T): T {
  const db = openDb();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

const draftInput = (form: FormData) => ({
  channel: text(form, "channel"),
  to: form.getAll("to").map(String),
  cc: text(form, "cc"),
  subject: text(form, "subject"),
  body: text(form, "body"),
});

export async function setStatusAction(form: FormData) {
  const prospectId = idOf(form, "prospectId");
  const changed = withDb((db) => setProspectStatus(db, prospectId, text(form, "status")));
  redirect(withMessage(`/prospects/${prospectId}`, changed ? "ok" : "error", changed ? "Status updated." : "Unknown status."));
}

export async function addEvidenceAction(form: FormData) {
  const prospectId = idOf(form, "prospectId");
  const result = withDb((db) =>
    addEvidence(db, prospectId, {
      field: text(form, "field"), value: text(form, "value"), sourceUrl: text(form, "sourceUrl"), reason: text(form, "reason"),
    }),
  );
  redirect(withMessage(`/prospects/${prospectId}`, result.ok ? "ok" : "error", result.ok ? "Evidence recorded." : result.error));
}

export async function createDraftAction(form: FormData) {
  const prospectId = idOf(form, "prospectId");
  const { sender } = loadConfig();
  const target = withDb((db) => {
    const checked = validateDraftInput(db, prospectId, draftInput(form));
    if (!checked.ok) return withMessage(`/prospects/${prospectId}`, "error", checked.error);
    return `/drafts/${createDraft(db, { prospectId, sender, ...checked.value })}`;
  });
  redirect(target);
}

export async function updateDraftAction(form: FormData) {
  const draftId = idOf(form, "draftId");
  const path = `/drafts/${draftId}`;
  const target = withDb((db) => {
    const draft = getDraft(db, draftId);
    if (!draft) return "/";
    if (draft.sentAt) return withMessage(path, "error", "A sent draft cannot be edited.");
    const checked = validateDraftInput(db, draft.prospectId, { ...draftInput(form), channel: draft.channel });
    if (!checked.ok) return withMessage(path, "error", checked.error);
    const { to, cc, subject, body } = checked.value;
    updateDraft(db, draftId, { to, cc, subject, body });
    return withMessage(path, "ok", draft.approvedHash ? "Saved. The earlier approval no longer applies; review and approve again." : "Saved.");
  });
  redirect(target);
}

export async function approveDraftAction(form: FormData) {
  const draftId = idOf(form, "draftId");
  withDb((db) => approveDraft(db, draftId));
  redirect(withMessage(`/drafts/${draftId}`, "ok", "Approved exactly as shown."));
}

export async function sendDraftAction(form: FormData) {
  const draftId = idOf(form, "draftId");
  const config = loadConfig();
  const db = openDb();
  let result;
  try {
    result = await sendApprovedEmail(db, draftId, { config, outlook: getIntegrations(config).outlook });
  } finally {
    db.close();
  }
  redirect(withMessage(`/drafts/${draftId}`, result.ok ? "ok" : "error", result.ok ? "Sent." : `Not sent. ${result.detail}`));
}
