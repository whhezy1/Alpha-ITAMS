/**
 * Resolve the browser-facing origin for a request.
 *
 * When a request arrives through a proxy or a Vercel rewrite, `req.url` holds
 * the internal destination host. The proxy sets `x-forwarded-host` /
 * `x-forwarded-proto`, which is what the browser is actually showing, so
 * redirects built from those headers stay on the address the user typed.
 */
export function publicOrigin(req: Request): string {
  const url = new URL(req.url);
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (!forwardedHost) return url.origin;
  const forwardedProto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    url.protocol.replace(":", "");
  return `${forwardedProto}://${forwardedHost}`;
}
