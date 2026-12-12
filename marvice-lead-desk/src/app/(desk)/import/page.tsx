import Link from "next/link";
import { openDb } from "@/lib/db";
import { formatIST } from "@/lib/followups";
import { lastImport } from "@/lib/importer";
import { importAction } from "../actions";
import { Flash } from "../ui";

const LABEL: Record<string, string> = { NEW_COMPANY: "New company", NEW_CONTACT: "New contact", DUPLICATE: "Duplicate, skipped", INVALID: "Unreadable" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const rows = lastImport(openDb());
  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <section className="panel">
        <p className="eyebrow">Import</p>
        <h1>Import existing contacts</h1>
        <p>Upload an <strong>.xlsx</strong> file or a <strong>.csv</strong> export from Google Sheets. The first row is the header. One row is one contact at one company.</p>
        <ul className="notes">
          <li>Recognised columns: Company, Website, Contact name, Title, Email, Phone, LinkedIn URL, City, Industry, Status, Notes, Existing client.</li>
          <li>A company is matched by its website domain; a contact by email or profile link. Duplicates are skipped and listed below.</li>
          <li>Records already here are never changed. Nothing is filled in that the sheet does not say. Notes go to private notes.</li>
          <li>A Status of HOLD, client or proposal keeps that lead out of the outreach queue.</li>
        </ul>
        <form action={importAction} className="stack">
          <label>File<input type="file" name="file" accept=".xlsx,.csv" required /></label>
          <button className="btn btn-gold">Import</button>
        </form>
      </section>
      {rows[0] && (
        <section className="panel">
          <h2>Last import: {rows[0].fileName}, {formatIST(rows[0].at)}</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Row</th><th>Company</th><th>Result</th><th>Detail</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td>{r.rowNumber}</td>
                    <td>{r.prospectId ? <Link href={`/prospects/${r.prospectId}`}>{r.company}</Link> : r.company ?? ""}</td>
                    <td><span className={`badge ${r.outcome === "DUPLICATE" || r.outcome === "INVALID" ? "badge-warn" : "badge-ok"}`}>{LABEL[r.outcome]}</span></td>
                    <td>{r.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
