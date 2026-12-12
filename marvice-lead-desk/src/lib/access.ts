import { createHash, timingSafeEqual } from "node:crypto";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type AccessDecision = "ALLOW" | "NEED_AUTH" | "REFUSE_UNAUTHENTICATED_REMOTE";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Local use needs no login. Anything reached through a non-local host name must have
 * ADMIN_PASSWORD set, and then every request needs HTTP Basic auth (user "admin").
 */
export function checkAccess(host: string | null, authorization: string | null, adminPassword: string | undefined): AccessDecision {
  if (!adminPassword) {
    const hostname = (host ?? "").replace(/:\d+$/, "").toLowerCase();
    return LOCAL_HOSTS.has(hostname) ? "ALLOW" : "REFUSE_UNAUTHENTICATED_REMOTE";
  }
  const expected = "Basic " + Buffer.from(`admin:${adminPassword}`).toString("base64");
  return timingSafeEqual(digest(authorization ?? ""), digest(expected)) ? "ALLOW" : "NEED_AUTH";
}
