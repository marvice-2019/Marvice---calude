import Link from "next/link";
import { notFound } from "next/navigation";
import { openDb } from "@/lib/db";
import { formatIST } from "@/lib/followups";
import { getProspect } from "@/lib/prospects";
import { MARVICE, QUICK_WINS_SHORT, buildReport, listReports } from "@/lib/report";
import { generateReportAction } from "../../../actions";
import { Flash, SourceLink } from "../../../ui";

export default async function ReportPreview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const db = openDb(), pid = Number(id), prospect = getProspect(db, pid);
  if (!prospect) notFound();
  const built = buildReport(db, pid), saved = listReports(db, pid)[0];

  return (
    <>
      <p className="crumb"><Link href="/">Queue</Link> / <Link href={`/prospects/${pid}?tab=offer`}>{prospect.businessName}</Link> / Report</p>
      <Flash ok={sp.ok} error={sp.error ?? (built.ok ? undefined : built.error)} />
      <section className="panel report-bar">
        <div>
          <h1>Report preview</h1>
          <p className="muted">{saved ? `Saved PDF: ${saved.filename}, ${formatIST(saved.createdAt)}.` : "No PDF saved yet. Check the preview, then generate it."}</p>
        </div>
        <div className="actions">
          <form action={generateReportAction}><input type="hidden" name="prospectId" value={pid} /><button className="btn btn-gold">{saved ? "Generate a new PDF" : "Generate PDF"}</button></form>
          {saved && <a className="btn btn-ghost" href={`/reports/${saved.id}/pdf`} target="_blank" rel="noreferrer">Open saved PDF</a>}
          {saved && <a className="btn btn-ghost" href={`/reports/${saved.id}/pdf?download=1`}>Download PDF</a>}
          {saved && <Link className="btn" href={`/prospects/${pid}?tab=draft`}>Draft the email</Link>}
        </div>
      </section>

      {built.ok && (() => {
        const d = built.data;
        return (
          <article className="report">
            <header>
              <p className="report-brand">Marvice Media | Public review</p>
              <h1>{d.business}</h1>
              <p>{d.place} · Prepared {d.preparedOn} · Evidence checked {d.evidenceDates}</p>
            </header>
            <div className="report-body">
              <p className="report-score"><strong>Score:</strong> {d.score}. <strong>Coverage:</strong> {d.coverage}.</p>
              {d.historical && <p className="muted">Findings are a dated record of what was seen, not a live reading.</p>}

              <h2>Findings</h2>
              {d.gaps.length === 0 && <p>No gap is verified.</p>}
              <div className="table-wrap">
                <table className="findings">
                  <thead><tr><th>Finding</th><th>Evidence</th><th>Likely customer impact</th><th>Recommended fix</th><th>How to verify it</th></tr></thead>
                  <tbody>{d.gaps.map((g) => (
                    <tr key={g.label}>
                      <td data-label="Finding"><strong>{g.label}</strong><br /><span className="muted">{g.area}</span></td>
                      <td data-label="Evidence">{g.evidence}{g.checked && `. Checked ${g.checked}.`} {g.source ? <SourceLink url={g.source}>source</SourceLink> : <span className="muted">No link recorded.</span>}</td>
                      <td data-label="Likely customer impact">{g.impact}</td><td data-label="Recommended fix">{g.fix}</td><td data-label="How to verify it">{g.verify}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>

              <h2>What works</h2>
              {d.works.length ? <ul>{d.works.map((w) => <li key={w.label}><strong>{w.label}:</strong> {w.evidence}</li>)}</ul> : <p>Nothing could be confirmed as working yet.</p>}

              <h2>Three quick wins</h2>
              {d.quickWins.length ? <ol>{d.quickWins.map((q) => <li key={q}>{q}</li>)}</ol> : <p>None until a gap is verified.</p>}
              {d.quickWins.length > 0 && d.quickWins.length < 3 && <p className="muted">{QUICK_WINS_SHORT(d.quickWins.length)}</p>}
              {d.doFirst && <p><strong>Do first:</strong> {d.doFirst}</p>}
              {d.notToDo && <p><strong>What not to do:</strong> {d.notToDo}</p>}

              {d.plan.length > 0 && <><h2>90-day plan</h2><dl className="plan">{d.plan.map((x) => <div key={x.when}><dt>{x.when}</dt><dd>{x.what}</dd></div>)}</dl></>}
              {d.scope && <><h2>Recommended paid scope</h2><p><strong>{d.scope.title}</strong></p><p>{d.scope.body}</p><p className="muted">{d.scope.price}</p></>}

              <h2>Not verified</h2>
              {d.notVerified.length ? <ul>{d.notVerified.map((n) => <li key={n.label}><strong>{n.label}:</strong> {n.why}</li>)}</ul> : <p>Every applicable check was verified.</p>}
              {d.needsOwner.length > 0 && <><h2>Needs owner access</h2><ul>{d.needsOwner.map((n) => <li key={n.label}><strong>{n.label}:</strong> {n.why}</li>)}</ul></>}

              <h2>Local competitors</h2>
              {d.competitors.length ? <ul>{d.competitors.map((c) => <li key={c.name}><strong>{c.name}, {c.locality}:</strong> {c.notes} <SourceLink url={c.url}>source</SourceLink></li>)}</ul> : <p>Not compared yet.</p>}

              <h2>Client references</h2>
              {d.references.length ? <ul>{d.references.map((r) => <li key={r.name}><strong>{r.name}:</strong> {r.summary}</li>)}</ul> : <p>No client reference is approved for sharing with this recipient.</p>}

              <h2>Sources</h2>
              {d.sources.length ? <ul>{d.sources.map((s, i) => <li key={i}>{s.label}. Checked {s.checked}. <SourceLink url={s.url} /></li>)}</ul> : <p>No linked source is recorded.</p>}

              <h2>Limitations</h2>
              <ul>{d.limitations.map((l) => <li key={l}>{l}</li>)}</ul>

              <footer><strong>{MARVICE.name}</strong> · {MARVICE.email} · {MARVICE.phone}<br />This review is free. Building and campaigns are paid work, scoped and agreed before anything starts.</footer>
            </div>
          </article>
        );
      })()}
    </>
  );
}
