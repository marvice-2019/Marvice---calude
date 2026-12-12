import { NextResponse, type NextRequest } from "next/server";
import { checkAccess } from "./lib/access";

const DEMO_PATH = "/demo/buco";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const decision = checkAccess(request.headers.get("host"), request.headers.get("authorization"), process.env.ADMIN_PASSWORD, pathname);
  if (decision === "ALLOW") {
    // "/desk" is the sign-in address: it asks for the login, then opens the queue.
    return pathname === "/desk" ? NextResponse.redirect(new URL("/", request.url), 303) : NextResponse.next();
  }
  if (decision === "SHOW_DEMO") return NextResponse.redirect(new URL(DEMO_PATH, request.url), 307);
  if (decision === "NEED_AUTH") {
    return new NextResponse("Authentication required.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Marvice Lead Desk"' } });
  }
  return new NextResponse("Refused: this CRM is not reachable from a non-local host until ADMIN_PASSWORD is set.", { status: 403 });
}
