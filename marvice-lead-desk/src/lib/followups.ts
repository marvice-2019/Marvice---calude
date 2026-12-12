import type { Db } from "./db";
import type { Result } from "./evidence";

/** Today's calendar date in Asia/Kolkata, YYYY-MM-DD. */
export const todayIST = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const formatIST = (iso: string): string =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) + " IST";

export interface FollowUp { id: number; prospectId: number; businessName: string; dueDate: string; note: string; status: "OPEN" | "DONE"; overdue: boolean }

export function addFollowUp(db: Db, prospectId: number, input: { dueDate: string; note: string }, now?: Date): Result {
  const due = input.dueDate.trim(), note = input.note.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || Number.isNaN(Date.parse(due))) return { ok: false, error: "Choose a follow-up date." };
  if (due < todayIST(now)) return { ok: false, error: "The follow-up date is in the past (Asia/Kolkata)." };
  if (!note) return { ok: false, error: "Say what the follow-up is for." };
  db.prepare("INSERT INTO follow_ups (prospect_id, due_date, note) VALUES (?, ?, ?)").run(prospectId, due, note);
  db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('follow_up_set', 'prospect', ?, ?)").run(prospectId, `${due}: ${note}`);
  return { ok: true };
}

export function completeFollowUp(db: Db, id: number): Result {
  const res = db.prepare("UPDATE follow_ups SET status = 'DONE', done_at = ? WHERE id = ? AND status = 'OPEN'").run(new Date().toISOString(), id);
  return res.changes ? { ok: true } : { ok: false, error: "That reminder is already done." };
}

/** Reminders only. Nothing here sends: a follow-up message is drafted and approved like any other. */
export function followUpQueue(db: Db, opts: { prospectId?: number; includeDone?: boolean } = {}, now?: Date): FollowUp[] {
  const today = todayIST(now);
  const rows = db.prepare(
    `SELECT f.id, f.prospect_id AS prospectId, p.business_name AS businessName, f.due_date AS dueDate, f.note, f.status
     FROM follow_ups f JOIN prospects p ON p.id = f.prospect_id
     WHERE (@pid IS NULL OR f.prospect_id = @pid) AND (@done = 1 OR f.status = 'OPEN') ORDER BY f.status DESC, f.due_date, f.id`,
  ).all({ pid: opts.prospectId ?? null, done: opts.includeDone ? 1 : 0 }) as Omit<FollowUp, "overdue">[];
  return rows.map((r) => ({ ...r, overdue: r.status === "OPEN" && r.dueDate < today }));
}
