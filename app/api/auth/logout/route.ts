import { NextResponse } from "next/server";
import { ROLE_COOKIE, SESSION_COOKIE, USER_COOKIE } from "@/lib/session";

/**
 * Sign out and return to the sign-in page.
 *
 * The `Location` header is deliberately relative. These routes are also reached
 * through the api-alphamead-itams.vercel.app (or legacy api-itams.vercel.app) rewrite proxy, where an absolute redirect
 * built from the internal request URL would send the browser to the main
 * deployment. A relative target resolves against whatever host the browser
 * typed, so the address bar stays on the backend domain.
 */
export async function GET() {
  const res = new NextResponse(null, {
    status: 307,
    headers: { Location: "/" },
  });
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.delete(ROLE_COOKIE);
  res.cookies.delete(USER_COOKIE);
  return res;
}
