import { createHash, timingSafeEqual } from "node:crypto";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type AccessDecision = "ALLOW" | "NEED_AUTH" | "SHOW_DEMO" | "REFUSE_UNAUTHENTICATED_REMOTE";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The concept site and the build's static files. Everything else is the lead desk. */
const isPublicPath = (pathname: string) => pathname.startsWith("/demo/") || pathname.startsWith("/_next/");

/**
 * Local use needs no login. Anything reached through a non-local host name must have
 * ADMIN_PASSWORD set. Then the concept site is public and every other request needs
 * HTTP Basic auth (user "admin"). A visitor without the login who opens "/" is shown the concept site.
 */
export function checkAccess(host: string | null, authorization: string | null, adminPassword: string | undefined, pathname = ""): AccessDecision {
  if (!adminPassword) {
    const hostname = (host ?? "").replace(/:\d+$/, "").toLowerCase();
    return LOCAL_HOSTS.has(hostname) ? "ALLOW" : "REFUSE_UNAUTHENTICATED_REMOTE";
  }
  const expected = "Basic " + Buffer.from(`admin:${adminPassword}`).toString("base64");
  if (timingSafeEqual(digest(authorization ?? ""), digest(expected))) return "ALLOW";
  if (isPublicPath(pathname)) return "ALLOW";
  return pathname === "/" ? "SHOW_DEMO" : "NEED_AUTH";
}
