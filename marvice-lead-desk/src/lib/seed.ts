import fs from "node:fs";
import path from "node:path";
import { CHECKLIST } from "./audit";
import type { Db } from "./db";

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEEDS = [path.join(process.cwd(), "db", "seeds", "demo.json"), path.join(process.cwd(), "db", "prospects", "buco.json")];

/**
 * Adds the leads in a JSON file with their contacts, evidence, audit results and offer.
 * A lead whose business name already exists is skipped. Returns how many were added.
 */
export function importProspects(db: Db, file: string): number {
  const { prospects } = JSON.parse(fs.readFileSync(file, "utf8")) as { prospects: any[] };
  const labels = new Map(Object.entries(CHECKLIST).flatMap(([area, list]) => list.map(([key, label]) => [key, { area, label }] as const)));
  let added = 0;
  db.transaction(() => {
    for (const p of prospects) {
      if (db.prepare("SELECT 1 FROM prospects WHERE business_name = ?").get(p.business_name)) continue;
      const id = db.prepare(
        "INSERT INTO prospects (business_name, domain, website, sector, city, area, offering, stage, relationship, origin, private_notes, demo_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'fixture', ?, ?)",
      ).run(p.business_name, p.domain ?? null, p.website ?? null, p.sector, p.city, p.area ?? null, p.offering ?? "marvice", p.stage ?? "RESEARCHING",
        p.relationship ?? "NONE", p.private_notes ?? null, p.demo_path ?? null).lastInsertRowid;
      for (const c of p.contacts ?? []) {
        db.prepare("INSERT INTO contacts (prospect_id, name, role, email, phone, profile_url, source_url, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .run(id, c.name ?? null, c.role ?? null, c.email ?? null, c.phone ?? null, c.profile_url ?? null, c.source_url ?? null, c.checked_at ?? null);
      }
      const refs = new Map<string, number | bigint>();
      for (const e of p.evidence ?? []) {
        const eid = db.prepare(
          "INSERT INTO evidence (prospect_id, topic, claim, observed, value, status, confidence, publisher, source_url, checked_at, reason, historical) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).run(id, e.topic, e.claim, e.observed ?? null, e.value ?? null, e.status, e.confidence ?? null, e.publisher ?? null, e.source_url ?? null, e.checked_at, e.reason ?? null, e.historical ? 1 : 0).lastInsertRowid;
        if (e.ref) refs.set(e.ref, eid);
      }
      const checkIds = new Map<string, number | bigint>();
      for (const [key, c] of Object.entries<any>(p.audit ?? {})) {
        const meta = labels.get(key);
        if (!meta) throw new Error(`${file}: unknown audit check "${key}".`);
        checkIds.set(key, db.prepare(
          "INSERT INTO audit_checks (prospect_id, area, key, label, status, evidence_id, note, impact, fix, verify, priority) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).run(id, meta.area, key, meta.label, c.status, c.evidence ? refs.get(c.evidence) ?? null : null, c.note ?? null, c.impact ?? null, c.fix ?? null, c.verify ?? null, c.priority ?? 3).lastInsertRowid);
      }
      if (p.offer) {
        const o = p.offer;
        db.prepare("INSERT INTO offers (prospect_id, gap_check_id, scope_title, scope_body, first_step, not_to_do, plan_30, plan_60, plan_90, limitations) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .run(id, o.gap ? checkIds.get(o.gap) ?? null : null, o.scope_title, o.scope_body, o.first_step, o.not_to_do ?? "", o.plan_30 ?? "", o.plan_60 ?? "", o.plan_90 ?? "", o.limitations ?? "");
      }
      added += 1;
    }
  })();
  return added;
}

/** Loads the fictional demo leads and the BuCo. acceptance record. Does nothing if the database already holds leads. */
export function seedDemo(db: Db, files: string[] = SEEDS): number {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM prospects").get() as { n: number };
  return existing.n > 0 ? 0 : files.reduce((n, f) => n + importProspects(db, f), 0);
}
