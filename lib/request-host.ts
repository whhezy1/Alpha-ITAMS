/**
 * Hosts that serve the backend surface (the API & Backend Showcase).
 *
 * `api-alphamead-itams.vercel.app` is the permanent backend address (recommended).
 * `api-itams.vercel.app` is kept as a legacy alias during cutover.
 * A small Vercel project rewrites every path to the main deployment. Because
 * that project is a rewrite proxy, Vercel forwards the visitor's host in
 * `x-forwarded-host`, which is how the app knows it is being viewed at the
 * backend address rather than on the main site. See `deploy/api-proxy/`.
 */
export const BACKEND_HOSTS = ["api-alphamead-itams.vercel.app", "api-itams.vercel.app"];

type HostHeaders = { get(name: string): string | null };

/**
 * True when the request was made against a backend host.
 *
 * Checks `x-forwarded-host` first (set by the proxy) and falls back to `host`
 * so the check still works if a proxy ever forwards only the plain Host header.
 * Ports are ignored, and local development always resolves to `false`.
 */
export function isBackendRequest(requestHeaders: HostHeaders): boolean {
  const candidates = [requestHeaders.get("x-forwarded-host"), requestHeaders.get("host")];

  return candidates.some((value) => {
    const host = value?.split(",")[0]?.trim().toLowerCase();
    if (!host) return false;
    const hostname = host.split(":")[0];
    return BACKEND_HOSTS.includes(hostname);
  });
}
