import fs from "node:fs";
import { databasePath, openDb } from "../src/lib/db";
import { migrate } from "../src/lib/migrate";
import { seedDemo } from "../src/lib/seed";

// Deletes the local database and rebuilds it from the fixtures. Local data only; nothing external is touched.
for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(databasePath() + suffix, { force: true });
const db = openDb();
migrate(db);
console.log(`Database rebuilt with ${seedDemo(db)} leads.`);
db.close();
