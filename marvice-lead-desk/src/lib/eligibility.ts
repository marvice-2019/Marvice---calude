export type ProspectStatus =
  | "NEW" | "RESEARCHING" | "READY" | "CONTACTED"
  | "HOLD" | "LIVE_PROPOSAL" | "EXISTING_CLIENT" | "CLOSED";

const SKIP_REASONS: Partial<Record<ProspectStatus, string>> = {
  HOLD: "Record is on HOLD.",
  LIVE_PROPOSAL: "A proposal is already live with this prospect.",
  EXISTING_CLIENT: "Already a client.",
};

export interface Eligibility { eligible: boolean; reason?: string }

/**
 * Existing clients, HOLD records and live proposals are skipped
 * unless the owner has explicitly directed otherwise for this prospect.
 */
export function outreachEligibility(status: ProspectStatus, ownerDirected = false): Eligibility {
  const reason = SKIP_REASONS[status];
  if (reason && !ownerDirected) return { eligible: false, reason };
  return { eligible: true };
}
