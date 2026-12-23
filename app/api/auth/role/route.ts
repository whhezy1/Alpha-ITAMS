import { NextResponse } from "next/server";
import { ROLE_COOKIE, SESSION_COOKIE, USER_COOKIE } from "@/lib/session";

/**
 * Role switching has been retired: ITAMS is scoped to IT leadership accounts.
 * Any old bookmarked role-switch link now simply clears the session.
 *
 * The `Location` header is relative so the redirect stays on whichever host the
 * browser used, including the api-alphamead-itams.vercel.app (or legacy api-itams.vercel.app) backend address.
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
