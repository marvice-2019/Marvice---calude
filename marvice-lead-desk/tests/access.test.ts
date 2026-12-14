import { describe, expect, it } from "vitest";
import { checkAccess } from "../src/lib/access";

const basic = (value: string) => "Basic " + Buffer.from(`admin:${value}`).toString("base64");

describe("access", () => {
  it("allows local use without an admin login", () => {
    expect(checkAccess("127.0.0.1:3000", null, undefined)).toBe("ALLOW");
    expect(checkAccess("localhost:3000", null, "")).toBe("ALLOW");
  });

  it("refuses any non-local host while no admin login is set", () => {
    expect(checkAccess("leads.marvice.tech", null, undefined)).toBe("REFUSE_UNAUTHENTICATED_REMOTE");
    expect(checkAccess(null, null, undefined)).toBe("REFUSE_UNAUTHENTICATED_REMOTE");
  });

  it("requires the right login once one is set", () => {
    expect(checkAccess("leads.marvice.tech", null, "test-only")).toBe("NEED_AUTH");
    expect(checkAccess("leads.marvice.tech", basic("wrong"), "test-only")).toBe("NEED_AUTH");
    expect(checkAccess("leads.marvice.tech", basic("test-only"), "test-only")).toBe("ALLOW");
  });

  it("opens only the concept site to the public once a login is set, and keeps every desk screen locked", () => {
    for (const path of ["/demo/buco", "/demo/buco/order", "/demo/buco/manage", "/demo/buco/walkthrough", "/demo/buco/modules", "/demo/buco/plate.jpg", "/_next/static/chunks/a.js"]) {
      expect(checkAccess("buco.marvice.tech", null, "test-only", path)).toBe("ALLOW");
    }
    expect(checkAccess("buco.marvice.tech", null, "test-only", "/")).toBe("SHOW_DEMO");
    for (const path of ["/prospects/1", "/drafts/1", "/export", "/import", "/follow-ups", "/reports/1/pdf", "/api/health", "/desk", "/demo", "/demographics"]) {
      expect(checkAccess("buco.marvice.tech", null, "test-only", path)).toBe("NEED_AUTH");
    }
    expect(checkAccess("buco.marvice.tech", basic("test-only"), "test-only", "/")).toBe("ALLOW");
  });

  it("opens nothing on a non-local host while no login is set", () => {
    expect(checkAccess("buco.marvice.tech", null, undefined, "/demo/buco")).toBe("REFUSE_UNAUTHENTICATED_REMOTE");
  });
});
