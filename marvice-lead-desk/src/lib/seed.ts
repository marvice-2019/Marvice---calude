import fs from "node:fs";
import path from "node:path";
import type { Db } from "./db";

interface SeedContact { name?: string; role?: string; email?: string; source_url?: string; checked_at?: string }
interface SeedEvidence { field: string; value?: string; status: string; reason?: string; source_url?: string; checked_at: string }
interface SeedProspect {
  business_name: string; sector: string; city: string; offering: string;
  website?: string; status: string; notes?: string; demo_path?: string;
  contacts: SeedContact[]; evidence: SeedEvidence[];
}

const DEMO_FILE = path.join(process.cwd(), "db", "seeds", "demo.json");

/** Adds the prospects in a JSON file. A prospect whose business name already exists is skipped. Returns how many were added. */
export function importProspects(db: Db, file: string): number {
  const { prospects } = JSON.parse(fs.readFileSync(file, "utf8")) as { prospects: SeedProspect[] };
  const exists = db.prepare("SELECT 1 FROM prospects WHERE business_name = ?");
  const insertProspect = db.prepare(
    "INSERT INTO prospects (business_name, sector, city, offering, website, status, notes, demo_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const insertContact = db.prepare(
    "INSERT INTO contacts (prospect_id, name, role, email, source_url, checked_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const insertEvidence = db.prepare(
    "INSERT INTO evidence (prospect_id, field, value, status, reason, source_url, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );

  let added = 0;
  db.transaction(() => {
    for (const p of prospects) {
      if (exists.get(p.business_name)) continue;
      const id = insertProspect.run(
        p.business_name, p.sector, p.city, p.offering, p.website ?? null, p.status, p.notes ?? null, p.demo_path ?? null,
      ).lastInsertRowid;
      for (const c of p.contacts) {
        insertContact.run(id, c.name ?? null, c.role ?? null, c.email ?? null, c.source_url ?? null, c.checked_at ?? null);
      }
      for (const e of p.evidence) {
        insertEvidence.run(id, e.field, e.value ?? null, e.status, e.reason ?? null, e.source_url ?? null, e.checked_at);
      }
      added += 1;
    }
  })();
  return added;
}

/** Loads the fictional demo fixtures. Does nothing if the database already holds prospects. */
export function seedDemo(db: Db, file: string = DEMO_FILE): number {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM prospects").get() as { n: number };
  return existing.n > 0 ? 0 : importProspects(db, file);
}
