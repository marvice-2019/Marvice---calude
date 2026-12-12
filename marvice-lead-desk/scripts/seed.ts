import { openDb } from "../src/lib/db";
import { migrate } from "../src/lib/migrate";
import { seedDemo } from "../src/lib/seed";

const db = openDb();
migrate(db);
const added = seedDemo(db);
console.log(added ? `Seeded ${added} fictional demo prospects.` : "Database already has prospects; nothing seeded.");
db.close();
