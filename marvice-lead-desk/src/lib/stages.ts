export const STAGES = [
  "RESEARCHING", "NOT_A_FIT", "HOLD", "QUALIFIED", "DRAFTED", "APPROVED", "SENT", "REPLIED", "CALL_BOOKED", "WON", "CLOSED",
] as const;
export type Stage = (typeof STAGES)[number];
export type Relationship = "NONE" | "EXISTING_CLIENT" | "LIVE_PROPOSAL";

export const STAGE_LABEL: Record<Stage, string> = {
  RESEARCHING: "Researching", NOT_A_FIT: "Not a fit", HOLD: "HOLD", QUALIFIED: "Qualified", DRAFTED: "Drafted",
  APPROVED: "Approved", SENT: "Sent", REPLIED: "Replied", CALL_BOOKED: "Call booked", WON: "Won", CLOSED: "Closed",
};

export interface Eligibility { eligible: boolean; reason?: string; overridden?: boolean }

/**
 * Who may enter the outreach queue.
 * HOLD records, existing clients and live proposals are skipped unless the owner has written an override
 * for that one record. Not a fit, Won and Closed are finished: change the stage instead of overriding.
 */
export function outreachEligibility(p: { stage: Stage; relationship: Relationship; overrideReason: string | null }): Eligibility {
  if (p.stage === "NOT_A_FIT") return { eligible: false, reason: "Marked Not a fit." };
  if (p.stage === "WON" || p.stage === "CLOSED") return { eligible: false, reason: `Stage is ${STAGE_LABEL[p.stage]}.` };
  const reason =
    p.relationship === "EXISTING_CLIENT" ? "Already a client."
    : p.relationship === "LIVE_PROPOSAL" ? "A proposal is already live with this prospect."
    : p.stage === "HOLD" ? "Record is on HOLD."
    : undefined;
  if (!reason) return { eligible: true };
  if (p.overrideReason) return { eligible: true, overridden: true };
  return { eligible: false, reason };
}
