import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { prospectId, testDb } from "./helpers";

describe("schema rules", () => {
  it("applies every migration and seeds the fixtures", () => {
    const db = testDb();
    const names = db.prepare("SELECT name FROM schema_migrations ORDER BY name").all().map((r) => (r as { name: string }).name);
    expect(names).toEqual(["001_init.sql", "002_demo_sites.sql", "003_lead_desk_v2.sql", "004_shop.sql", "005_shop_modules.sql"]);
    expect((db.prepare("SELECT COUNT(*) AS n FROM prospects").get() as { n: number }).n).toBe(6);
  });

  it("refuses a Not verified claim that carries an observation or a figure", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    const insert = db.prepare("INSERT INTO evidence (prospect_id, topic, claim, observed, value, status, reason, checked_at) VALUES (?, 'x', 'x', ?, ?, 'NOT_VERIFIED', 'failed', '2026-12-12T00:00:00Z')");
    expect(() => insert.run(id, "seen", null)).toThrow();
    expect(() => insert.run(id, null, "4.5")).toThrow();
    expect(() => insert.run(id, null, null)).not.toThrow();
  });

  it("refuses a verified observation without its link and publisher", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    expect(() => db.prepare("INSERT INTO evidence (prospect_id, topic, claim, observed, status, checked_at) VALUES (?, 'x', 'x', 'seen', 'VERIFIED_OBSERVATION', '2026-12-12T00:00:00Z')").run(id)).toThrow();
  });

  it("refuses a contact address without where it came from, and a second record of the same address", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    expect(() => db.prepare("INSERT INTO contacts (prospect_id, email) VALUES (?, 'a@b.example')").run(id)).toThrow();
    expect(() => db.prepare("INSERT INTO contacts (prospect_id, email, source_url, checked_at) VALUES (?, 'admissions@lakeside-academy.example', 'https://x.example', '2026-12-12')").run(id)).toThrow();
  });

  it("refuses a gap or a pass that rests on no evidence", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    const insert = db.prepare("INSERT INTO audit_checks (prospect_id, area, key, label, status, impact, fix, verify) VALUES (?, 'website', ?, 'x', ?, 'i', 'f', 'v')");
    expect(() => insert.run(id, "k1", "GAP")).toThrow();
    expect(() => insert.run(id, "k2", "WORKS")).toThrow();
  });

  it("allows only the eleven stages", () => {
    const db = testDb();
    expect(() => db.prepare("UPDATE prospects SET stage = 'CONTACTED'").run()).toThrow();
  });
});

describe("fixtures and secrets", () => {
  const root = path.join(__dirname, "..");

  it("keeps demo fixtures fictional", () => {
    const text = fs.readFileSync(path.join(root, "db", "seeds", "demo.json"), "utf8");
    const hosts = [...text.matchAll(/https?:\/\/([^/"\s]+)/g)].map((m) => m[1]);
    const emails = [...text.matchAll(/[\w.+-]+@([\w.-]+)/g)].map((m) => m[1]);
    for (const host of [...hosts, ...emails]) expect(host?.endsWith(".example")).toBe(true);
  });

  it("stores no email or phone for BuCo. and marks the audit as historical", () => {
    const db = testDb(), id = prospectId(db, "BuCo.");
    const contacts = db.prepare("SELECT email, phone FROM contacts WHERE prospect_id = ?").all(id) as { email: string | null; phone: string | null }[];
    expect(contacts.every((c) => c.email === null && c.phone === null)).toBe(true);
    const live = db.prepare("SELECT COUNT(*) AS n FROM evidence WHERE prospect_id = ? AND status IN ('VERIFIED_OBSERVATION','REPORTED_BY_SOURCE') AND historical = 0").get(id) as { n: number };
    expect(live.n).toBe(0);
  });

  it("ships an env example with no values for secrets", () => {
    const lines = fs.readFileSync(path.join(root, ".env.example"), "utf8").split("\n");
    for (const key of ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "SEARCH_API_KEY", "ADMIN_PASSWORD"]) {
      expect(lines).toContain(`${key}=`);
    }
  });
});
