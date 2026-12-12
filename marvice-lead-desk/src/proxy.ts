import { NextResponse, type NextRequest } from "next/server";
import { checkAccess } from "./lib/access";

export function proxy(request: NextRequest) {
  const decision = checkAccess(request.headers.get("host"), request.headers.get("authorization"), process.env.ADMIN_PASSWORD);
  if (decision === "ALLOW") return NextResponse.next();
  if (decision === "NEED_AUTH") {
    return new NextResponse("Authentication required.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Marvice Lead Desk"' } });
  }
  return new NextResponse("Refused: this CRM is not reachable from a non-local host until ADMIN_PASSWORD is set.", { status: 403 });
}
