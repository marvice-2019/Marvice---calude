import { describe, expect, it } from "vitest";
import { DEFAULT_SENDER, loadConfig } from "../src/lib/config";
import { getIntegrations } from "../src/integrations";

describe("config", () => {
  it("defaults to DEMO with the Marvice sender, unverified", () => {
    expect(loadConfig({})).toEqual({ mode: "DEMO", sender: "yuvarajgs@marvice.in", senderVerified: false });
    expect(DEFAULT_SENDER).toBe("yuvarajgs@marvice.in");
  });

  it("rejects an unknown mode instead of guessing", () => {
    expect(() => loadConfig({ APP_MODE: "PROD" })).toThrow(/DEMO or LIVE/);
  });

  it("only treats the literal string true as a verified sender", () => {
    expect(loadConfig({ OUTLOOK_SENDER_VERIFIED: "yes" }).senderVerified).toBe(false);
    expect(loadConfig({ OUTLOOK_SENDER_VERIFIED: "true" }).senderVerified).toBe(true);
  });
});

describe("integrations", () => {
  it("uses mocks in DEMO", async () => {
    const i = getIntegrations(loadConfig({}));
    expect(i.kind).toBe("mock");
    expect((await i.search.search("cafe"))[0]?.url).toMatch(/\.example\//);
    expect(await i.excel.exportRows("Prospects", [{ a: 1 }])).toEqual({ location: "memory://Prospects", rowCount: 1 });
    expect((await i.sheets.readRows()).length).toBe(1);
  });

  it("fails loudly in LIVE rather than falling back to mocks", async () => {
    const i = getIntegrations(loadConfig({ APP_MODE: "LIVE" }));
    expect(i.kind).toBe("not-connected");
    await expect(i.search.search("cafe")).rejects.toThrow(/not connected/);
    await expect(
      i.outlook.send({ sender: "a", to: [], cc: [], subject: "", body: "", attachments: [] }),
    ).rejects.toThrow(/not connected/);
  });
});
