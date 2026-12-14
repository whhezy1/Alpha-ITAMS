import { NextResponse } from "next/server";
import { ROLE_COOKIE, USER_COOKIE } from "@/lib/session";
import { publicOrigin } from "@/lib/public-origin";

/**
 * Role switching has been retired: ITAMS is scoped to IT Manager accounts.
 * Any old bookmarked role-switch link now simply clears the session.
 */
export async function GET(req: Request) {
  const res = NextResponse.redirect(new URL("/", publicOrigin(req)));
  res.cookies.delete(ROLE_COOKIE);
  res.cookies.delete(USER_COOKIE);
  return res;
}
