import "server-only";
import type { AppConfig } from "../lib/config";
import { mockIntegrations } from "./mocks";
import type { Integrations } from "./types";

export class IntegrationNotConnectedError extends Error {
  constructor(name: string) {
    super(`${name} is not connected yet. See README.md, "Connecting integrations".`);
    this.name = "IntegrationNotConnectedError";
  }
}

const notConnected = (name: string) => async (): Promise<never> => {
  throw new IntegrationNotConnectedError(name);
};

/**
 * DEMO: mocks only. LIVE: real adapters, once they are built and connected.
 * No live adapter exists yet, so LIVE fails loudly instead of quietly falling back to mocks.
 */
export function getIntegrations(config: AppConfig): Integrations {
  if (config.mode === "DEMO") return mockIntegrations();
  return {
    kind: "not-connected",
    search: { search: notConnected("Public search"), fetchPage: notConnected("Page retrieval") },
    mail: {
      capabilities: { html: true, attachments: true },
      send: notConnected("Microsoft Outlook"), findSent: notConnected("Microsoft Outlook"), checkReplies: notConnected("Microsoft Outlook"),
    },
  };
}
