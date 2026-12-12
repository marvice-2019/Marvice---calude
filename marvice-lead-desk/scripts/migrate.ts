import { databasePath, openDb } from "../src/lib/db";
import { migrate } from "../src/lib/migrate";

const db = openDb();
const applied = migrate(db);
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database already up to date.", `(${databasePath()})`);
db.close();
