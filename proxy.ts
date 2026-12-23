import { NextResponse, type NextRequest } from "next/server";
import { isBackendRequest } from "@/lib/request-host";

/**
 * The backend addresses (api-alphamead-itams.vercel.app, legacy api-itams.vercel.app) are backend-only.
 *
 * It serves the API & Backend Showcase, its HTTP endpoints, sign-in, the
 * manager access notice, and the public asset tracker — and nothing from the
 * main web console. A request for a main-web page on the backend host is sent
 * to the showcase instead of landing people in the main app by surprise.
 *
 * The comparison is on the public host forwarded by the rewrite proxy, so the
 * main site and every preview deployment are untouched.
 */
const BACKEND_PATHS = [
  /^\/$/, // sign-in
  /^\/api-docs$/,
  /^\/api(\/.*)?$/, // health, OpenAPI, auth, backend data endpoints
  /^\/access-restricted$/,
  /^\/track$/,
];

export function proxy(request: NextRequest) {
  if (!isBackendRequest(request.headers)) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (BACKEND_PATHS.some((allowed) => allowed.test(pathname))) {
    return NextResponse.next();
  }

  // Build the redirect on the public host the proxy forwarded, so the address
  // bar stays on the backend domain instead of the internal deployment host.
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  const origin = host ? `${proto}://${host}` : request.nextUrl.origin;

  return NextResponse.redirect(new URL("/api-docs", origin), 307);
}

export const config = {
  // Skip Next internals and static files; everything else is host-checked.
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
