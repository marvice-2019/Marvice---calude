import { openDb } from "@/lib/db";
import { exportWorkbook } from "@/lib/exporter";
import { todayIST } from "@/lib/followups";

export const dynamic = "force-dynamic";

/** Downloads the workbook: Leads, Evidence, Follow-up Queue, Outreach Log. */
export async function GET() {
  const file = await exportWorkbook(openDb());
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="marvice-lead-desk-${todayIST()}.xlsx"`, "Cache-Control": "no-store",
    },
  });
}
