import ExcelJS from "exceljs";
import type { Db } from "./db";
import { STAGES, STAGE_LABEL, type Relationship, type Stage } from "./stages";

export type SheetRow = Record<string, string>;

/** Reads the first sheet of an .xlsx file, or a CSV file such as a Google Sheets export. The first row is the header. */
export async function parseSheet(file: Buffer, fileName: string): Promise<SheetRow[]> {
  let table: string[][];
  if (/\.xlsx$/i.test(fileName)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    table = [];
    ws?.eachRow((row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => { cells[col - 1] = cell.text ?? ""; });
      table.push(cells);
    });
  } else if (/\.csv$/i.test(fileName)) {
    table = parseCsv(file.toString("utf8").replace(/^﻿/, ""));
  } else {
    throw new Error("Upload an .xlsx file or a .csv export.");
  }
  const [header, ...rows] = table;
  if (!header) return [];
  const keys = header.map((h) => (h ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""));
  return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const pick = (r: SheetRow, ...names: string[]) => names.map((n) => r[n]).find((v) => v) ?? "";
const FREE_MAIL = new Set(["gmail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "outlook.com", "hotmail.com", "rediffmail.com", "icloud.com", "live.com"]);

export function domainOf(website: string, email = ""): string | null {
  const raw = website.trim().toLowerCase();
  if (raw) {
    try { return new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, "") || null; } catch { /* fall through to the email */ }
  }
  const host = email.split("@")[1]?.toLowerCase();
  return host && !FREE_MAIL.has(host) ? host : null;
}

function stageOf(text: string): { stage: Stage; relationship: Relationship } {
  const t = text.trim().toLowerCase();
  const known = STAGES.find((s) => STAGE_LABEL[s].toLowerCase() === t || s.toLowerCase() === t.replace(/\s+/g, "_"));
  if (known) return { stage: known, relationship: "NONE" };
  if (/client|customer/.test(t)) return { stage: "RESEARCHING", relationship: "EXISTING_CLIENT" };
  if (/proposal/.test(t)) return { stage: "RESEARCHING", relationship: "LIVE_PROPOSAL" };
  if (/hold/.test(t)) return { stage: "HOLD", relationship: "NONE" };
  return { stage: "RESEARCHING", relationship: "NONE" };
}

export interface ImportSummary { newCompanies: number; newContacts: number; duplicates: number; invalid: number }

/**
 * Adds the rows of a contact sheet. One row is one contact at one company.
 * A company is matched by its domain (by exact name when it has none); a contact by email or profile link.
 * Existing records are never changed, and nothing is filled in that the sheet does not say.
 * Every row's outcome is written to import_rows, duplicates included.
 */
export function importRows(db: Db, rows: SheetRow[], fileName: string): ImportSummary {
  const at = new Date().toISOString(), source = `import:${fileName}`;
  const summary: ImportSummary = { newCompanies: 0, newContacts: 0, duplicates: 0, invalid: 0 };
  const record = db.prepare("INSERT INTO import_rows (at, file_name, row_number, company, outcome, detail, prospect_id) VALUES (?, ?, ?, ?, ?, ?, ?)");
  db.transaction(() => {
    rows.forEach((r, i) => {
      const n = i + 2;
      const company = pick(r, "company", "companyname", "business", "businessname", "organisation", "organization", "account");
      const website = pick(r, "website", "companywebsite", "url", "domain");
      const email = pick(r, "email", "emailaddress", "workemail").toLowerCase();
      const profile = pick(r, "linkedin", "linkedinurl", "personlinkedinurl", "profile", "profileurl", "instagram").toLowerCase();
      const name = pick(r, "name", "contactname", "fullname", "contact", "person") || [r.firstname, r.lastname].filter(Boolean).join(" ");
      const domain = domainOf(website, email);
      if (!company && !domain) { summary.invalid++; record.run(at, fileName, n, null, "INVALID", "No company name or website.", null); return; }

      const contactExists = (email && db.prepare("SELECT prospect_id AS id FROM contacts WHERE email = ?").get(email))
        || (profile && db.prepare("SELECT prospect_id AS id FROM contacts WHERE profile_url = ?").get(profile));
      if (contactExists) {
        summary.duplicates++;
        record.run(at, fileName, n, company || domain, "DUPLICATE", `Contact already on file (${email || profile}). Nothing changed.`, (contactExists as { id: number }).id);
        return;
      }
      const existing = (domain
        ? db.prepare("SELECT id FROM prospects WHERE domain = ?").get(domain)
        : db.prepare("SELECT id FROM prospects WHERE domain IS NULL AND lower(business_name) = lower(?)").get(company)) as { id: number } | undefined;
      const hasContact = !!(email || profile || pick(r, "phone", "mobile", "phonenumber") || name);
      if (existing && !hasContact) {
        summary.duplicates++;
        record.run(at, fileName, n, company || domain, "DUPLICATE", `Company already on file (${domain ?? company}). Nothing changed.`, existing.id);
        return;
      }
      let prospectId = existing?.id;
      if (!prospectId) {
        const { stage, relationship } = stageOf(pick(r, "stage", "status"));
        const client = /^(y|yes|true|1)$/i.test(pick(r, "existingclient", "client"));
        prospectId = Number(db.prepare(
          "INSERT INTO prospects (business_name, domain, website, sector, city, stage, relationship, origin, private_notes) VALUES (?, ?, ?, ?, ?, ?, ?, 'import', ?)",
        ).run(company || domain, domain, website || null, (pick(r, "sector", "industry") || "other").toLowerCase(), pick(r, "city", "location"),
          stage, client ? "EXISTING_CLIENT" : relationship, pick(r, "notes", "remarks", "note") || null).lastInsertRowid);
        summary.newCompanies++;
      }
      if (hasContact) {
        const reachable = email || profile || pick(r, "phone", "mobile", "phonenumber");
        db.prepare("INSERT INTO contacts (prospect_id, name, role, email, phone, profile_url, source_url, checked_at, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'imported')")
          .run(prospectId, name || null, pick(r, "role", "title", "designation", "jobtitle") || null, email || null,
            pick(r, "phone", "mobile", "phonenumber") || null, profile || null, reachable ? source : null, reachable ? at : null);
        if (existing) summary.newContacts++;
      }
      record.run(at, fileName, n, company || domain, existing ? "NEW_CONTACT" : "NEW_COMPANY",
        existing ? "Contact added to a company already on file. The company record was not changed." : "Imported as written in the sheet.", prospectId);
    });
    db.prepare("INSERT INTO audit_log (action, entity, entity_id, detail) VALUES ('import', 'file', NULL, ?)").run(`${fileName}: ${JSON.stringify(summary)}`);
  })();
  return summary;
}

export const lastImport = (db: Db) =>
  db.prepare("SELECT row_number AS rowNumber, company, outcome, detail, file_name AS fileName, at, prospect_id AS prospectId FROM import_rows WHERE at = (SELECT MAX(at) FROM import_rows) ORDER BY row_number")
    .all() as { rowNumber: number; company: string | null; outcome: string; detail: string; fileName: string; at: string; prospectId: number | null }[];
