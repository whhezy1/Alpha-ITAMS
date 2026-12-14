import { NextResponse } from "next/server";
import { ROLE_COOKIE, USER_COOKIE } from "@/lib/session";
import { publicOrigin } from "@/lib/public-origin";

export async function GET(req: Request) {
  const res = NextResponse.redirect(new URL("/", publicOrigin(req)));
  res.cookies.delete(ROLE_COOKIE);
  res.cookies.delete(USER_COOKIE);
  return res;
}
