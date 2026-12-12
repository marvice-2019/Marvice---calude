import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/config";
import { getIntegrations } from "@/integrations";

export const dynamic = "force-dynamic";

/** Status only: mode, sender and integration state. Nothing secret is returned. */
export function GET() {
  const config = loadConfig();
  return NextResponse.json({
    ok: true,
    mode: config.mode,
    externalWritesEnabled: config.mode === "LIVE" && config.senderVerified,
    sender: config.sender,
    senderVerified: config.senderVerified,
    integrations: getIntegrations(config).kind,
  });
}
