import type { Request } from "express";

// A random tab selector is never sufficient to authenticate. The matching
// HttpOnly cookie holds the actual opaque credential.
export function tab(r: Request) {
  const value = r.headers["x-basqo-tab"];
  return typeof value === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)
    ? value
    : undefined;
}
export function readCookie(r: Request, name: string) {
  return r.headers.cookie
    ?.split(/;\s*/)
    .find((pair) => pair.startsWith(name + "="))
    ?.slice(name.length + 1);
}
export function intentName(r: Request) {
  return "bq_intent_" + tab(r);
}
export function sessionToken(r: Request) {
  const selector = tab(r);
  if (!selector) return;
  const value = readCookie(r, "bq_" + selector);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}
