import "server-only";

export type AppMode = "DEMO" | "LIVE";

/** The only address this app may send from. There is deliberately no fallback. */
export const DEFAULT_SENDER = "yuvarajgs@marvice.in";

export interface AppConfig {
  mode: AppMode;
  sender: string;
  /** True only when the owner has confirmed the mailbox is connected and can send. */
  senderVerified: boolean;
  /** Recorded on every approval. */
  approver: string;
}

type Env = Record<string, string | undefined>;

export function loadConfig(env: Env = process.env): AppConfig {
  const rawMode = (env.APP_MODE ?? "DEMO").trim().toUpperCase();
  if (rawMode !== "DEMO" && rawMode !== "LIVE") {
    throw new Error(`APP_MODE must be DEMO or LIVE, got "${env.APP_MODE}".`);
  }
  return {
    mode: rawMode,
    sender: (env.OUTLOOK_SENDER ?? DEFAULT_SENDER).trim().toLowerCase(),
    senderVerified: env.OUTLOOK_SENDER_VERIFIED === "true",
    approver: (env.APPROVER_NAME ?? "Yuvaraj GS").trim(),
  };
}
