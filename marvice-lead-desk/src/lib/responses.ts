import type { Db } from "./db";
import type { Result } from "./prospects";

export interface DemoResponseInput { name: string; contact: string; message: string; website: string }

/**
 * Stores what a prospect writes back from their concept demo page, against that prospect.
 * The text is untrusted: it is stored and shown, never acted on.
 * `website` is a hidden field real visitors leave empty; a filled one is silently dropped.
 */
export function saveDemoResponse(db: Db, demoPath: string, input: DemoResponseInput): Result {
  if (input.website.trim()) return { ok: true };
  const name = input.name.trim().slice(0, 120);
  const contact = input.contact.trim().slice(0, 160);
  const message = input.message.trim().slice(0, 2000);
  if (!name) return { ok: false, error: "Please add your name." };
  if (!/^\+?[\d\s-]{8,16}$/.test(contact) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
    return { ok: false, error: "Please add a phone number or an email address." };
  }
  const prospect = db.prepare("SELECT id FROM prospects WHERE demo_path = ?").get(demoPath) as { id: number } | undefined;
  if (!prospect) return { ok: false, error: "This demo is not linked to a prospect yet." };

  db.transaction(() => {
    const id = db.prepare("INSERT INTO demo_responses (prospect_id, name, contact, message) VALUES (?, ?, ?, ?)")
      .run(prospect.id, name, contact, message || null).lastInsertRowid;
    db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('demo_response', 'prospect', ?, ?)")
      .run(prospect.id, `response ${id} from ${demoPath}`);
  })();
  return { ok: true };
}
