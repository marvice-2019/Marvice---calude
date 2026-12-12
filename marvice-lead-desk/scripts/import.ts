import { openDb } from "../src/lib/db";
import { migrate } from "../src/lib/migrate";
import { importProspects } from "../src/lib/seed";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run db:import -- <path to prospects json>");
  process.exit(1);
}
const db = openDb();
migrate(db);
const added = importProspects(db, file);
console.log(added ? `Imported ${added} prospect(s) from ${file}.` : `Nothing imported: every prospect in ${file} already exists.`);
db.close();
