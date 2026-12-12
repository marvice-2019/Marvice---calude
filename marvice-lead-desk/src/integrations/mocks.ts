import type { Integrations } from "./types";

/** DEMO stand-ins. They touch nothing outside this process and return clearly marked demo values. */
export function mockIntegrations(): Integrations {
  const now = () => new Date().toISOString();
  return {
    kind: "mock",
    search: {
      search: async (query) => [{ title: `Demo result for "${query}"`, url: "https://demo-result.example/", snippet: "Demo data. Not a real search result.", retrievedAt: now() }],
      fetchPage: async (url) => ({ url, httpStatus: 200, text: "Demo page text. Not retrieved from the network.", retrievedAt: now() }),
    },
    mail: {
      capabilities: { html: true, attachments: true },
      // sendApprovedEmail refuses in DEMO before reaching here; this exists so the type is complete.
      send: async (_email, key) => ({ messageId: `demo-${key.slice(0, 12)}` }),
      findSent: async () => null,
      checkReplies: async () => [],
    },
  };
}
