"use server";

import { redirect } from "next/navigation";
import { openDb } from "@/lib/db";
import { saveDemoResponse } from "@/lib/responses";

const DEMO_PATH = "/demo/buco";

export async function replyAction(form: FormData) {
  const field = (key: string) => String(form.get(key) ?? "");
  const db = openDb();
  let result;
  try {
    result = saveDemoResponse(db, DEMO_PATH, {
      name: field("name"), contact: field("contact"), message: field("message"), website: field("website"),
    });
  } finally {
    db.close();
  }
  redirect(result.ok ? `${DEMO_PATH}?sent=1#reply` : `${DEMO_PATH}?error=${encodeURIComponent(result.error)}#reply`);
}
