import { openDb, type Db } from "../src/lib/db";
import { migrate } from "../src/lib/migrate";
import { seedDemo } from "../src/lib/seed";

export function testDb(): Db {
  const db = openDb(":memory:");
  migrate(db);
  seedDemo(db);
  return db;
}

export const prospectId = (db: Db, name: string): number =>
  (db.prepare("SELECT id FROM prospects WHERE business_name = ?").get(name) as { id: number }).id;
