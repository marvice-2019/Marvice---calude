import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { migrate } from "../src/lib/migrate";
import { seedDemo } from "../src/lib/seed";
import { prospectId, testDb } from "./helpers";

const insertEvidence =
  "INSERT INTO evidence (prospect_id, field, value, status, reason, source_url, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)";

describe("database", () => {
  it("migrates once and seeds once", () => {
    const db = testDb();
    expect(migrate(db)).toEqual([]);
    expect(seedDemo(db)).toBe(0);
    expect((db.prepare("SELECT COUNT(*) AS n FROM prospects").get() as { n: number }).n).toBe(5);
  });

  it("refuses a verified fact without a source", () => {
    const db = testDb();
    const id = prospectId(db, "Demo Filter Kaapi House");
    expect(() =>
      db.prepare(insertEvidence).run(id, "google_rating", "4.6", "VERIFIED", null, null, "2026-12-01T00:00:00Z"),
    ).toThrow(/CHECK/);
  });

  it("refuses a Not verified fact that carries a value or lacks a reason", () => {
    const db = testDb();
    const id = prospectId(db, "Demo Filter Kaapi House");
    const insert = db.prepare(insertEvidence);
    expect(() => insert.run(id, "headcount", "about 20", "NOT_VERIFIED", "guess", null, "2026-12-01T00:00:00Z")).toThrow(/CHECK/);
    expect(() => insert.run(id, "headcount", null, "NOT_VERIFIED", null, null, "2026-12-01T00:00:00Z")).toThrow(/CHECK/);
  });

  it("refuses an email address without its source and check time", () => {
    const db = testDb();
    const id = prospectId(db, "Demo Filter Kaapi House");
    expect(() =>
      db.prepare("INSERT INTO contacts (prospect_id, email) VALUES (?, ?)").run(id, "owner@filter-kaapi-house.example"),
    ).toThrow(/CHECK/);
  });

  it("refuses a duplicate contact address", () => {
    const db = testDb();
    const id = prospectId(db, "Demo Filter Kaapi House");
    expect(() =>
      db
        .prepare("INSERT INTO contacts (prospect_id, email, source_url, checked_at) VALUES (?, ?, ?, ?)")
        .run(id, "admissions@lakeside-academy.example", "https://lakeside-academy.example/contact", "2026-12-01T00:00:00Z"),
    ).toThrow(/UNIQUE/);
  });
});

describe("fixtures and env example", () => {
  it("fixtures use only reserved .example addresses", () => {
    const text = fs.readFileSync("db/seeds/demo.json", "utf8");
    const hosts = [...text.matchAll(/(?:@|https?:\/\/)([a-z0-9.-]+)/gi)].map((m) => m[1]!);
    expect(hosts.length).toBeGreaterThan(0);
    expect(hosts.filter((h) => !h.endsWith(".example"))).toEqual([]);
  });

  it("the env example holds no secret values", () => {
    const lines = fs.readFileSync(".env.example", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l));
    const secretLines = lines.filter((l) => /SECRET|KEY|PASSWORD|TENANT|CLIENT_ID|JSON_PATH|SHEETS_ID/.test(l.split("=")[0]!));
    expect(secretLines.length).toBeGreaterThan(0);
    expect(secretLines.filter((l) => l.split("=")[1] !== "")).toEqual([]);
  });
});
