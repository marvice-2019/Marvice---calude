import { openDb } from "@/lib/db";
import { getReportFile } from "@/lib/report";

export const dynamic = "force-dynamic";

/** Serves a stored report: inline for preview, or as a download with ?download=1. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const file = getReportFile(openDb(), Number((await params).id));
  if (!file) return new Response("Report not found.", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(file.pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${file.filename}"`, "Cache-Control": "no-store" },
  });
}
