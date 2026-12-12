import type { Db } from "./db";
import type { Channel } from "./drafts";

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export interface DraftInput { channel: string; to: string[]; cc: string; subject: string; body: string }
export type DraftInputResult =
  | { ok: true; value: { channel: Channel; to: string[]; cc: string[]; subject: string; body: string } }
  | { ok: false; error: string };

/**
 * Checks what the owner typed into a draft form.
 * Email recipients may only be addresses already verified on this prospect: none can be typed in or guessed.
 * LinkedIn and Instagram drafts carry no recipients; they are copied and sent by hand.
 */
export function validateDraftInput(db: Db, prospectId: number, input: DraftInput): DraftInputResult {
  const { channel } = input;
  if (channel !== "email" && channel !== "linkedin" && channel !== "instagram") {
    return { ok: false, error: "Choose email, LinkedIn or Instagram." };
  }
  const body = input.body.trim();
  if (!body) return { ok: false, error: "The draft needs a body." };
  const subject = input.subject.trim().slice(0, 200);

  if (channel !== "email") return { ok: true, value: { channel, to: [], cc: [], subject, body } };

  const verified = new Set(
    (db.prepare("SELECT email FROM contacts WHERE prospect_id = ? AND email IS NOT NULL").all(prospectId) as { email: string }[])
      .map((r) => r.email),
  );
  const to = [...new Set(input.to.map((a) => a.trim().toLowerCase()).filter(Boolean))];
  if (to.length === 0) return { ok: false, error: "Choose at least one verified recipient. If none is listed, this prospect has no verified email yet." };
  const unknown = to.filter((a) => !verified.has(a));
  if (unknown.length > 0) return { ok: false, error: `Not a verified contact for this prospect: ${unknown.join(", ")}.` };

  const cc = [...new Set(input.cc.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean))];
  const badCc = cc.filter((a) => !EMAIL.test(a));
  if (badCc.length > 0) return { ok: false, error: `CC is not a valid address: ${badCc.join(", ")}.` };
  if (!subject) return { ok: false, error: "An email needs a subject." };

  return { ok: true, value: { channel, to, cc, subject, body } };
}
