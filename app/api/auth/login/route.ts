import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ensureBootstrapAdmin, ensureSeed } from "@/lib/seed";
import { writeAudit } from "@/lib/audit";
import { verifyPassword } from "@/lib/password";
import { ROLE_COOKIE, USER_COOKIE } from "@/lib/session";
import { safeNextPath } from "@/lib/safe-next";
import { isBackendRequest } from "@/lib/request-host";
import { SIGN_IN_ROLES, type RoleKey } from "@/lib/rbac";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
};

export async function POST(req: Request) {
  // The backend address (api-itams.vercel.app) is backend-only: a successful
  // sign-in there lands in the API & Backend Showcase, never the main console.
  const landing = isBackendRequest(req.headers) ? "/api-docs" : "/dashboard";
  let email = "";
  let password = "";
  let next = landing;

  try {
    const body = (await req.json()) as { email?: unknown; password?: unknown; next?: unknown };
    email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    password = typeof body.password === "string" ? body.password : "";
    next = safeNextPath(body.next, landing);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid sign-in request." }, { status: 400 });
  }

  if (!email || !password) {
    return NextResponse.json(
      { ok: false, error: "Enter your email and password to continue." },
      { status: 400 },
    );
  }

  try {
    await ensureSeed();
    await ensureBootstrapAdmin();

    const user = await prisma.user.findFirst({ where: { email } });
    // Failed attempts against real accounts are audit-logged so they surface
    // in the dashboard Alerts Center (Security & system). Unknown emails are
    // not logged, to avoid noise and account-enumeration signals.
    const logLoginFailure = async (
      target: { id: string; name: string; email: string },
      action: string,
    ) => {
      try {
        await writeAudit({
          entityType: "User",
          entityId: target.id,
          action,
          actorId: target.id,
          actorName: target.name,
          after: { email: target.email },
        });
      } catch {
        // Auditing must never break sign-in.
      }
    };

    if (!user || !user.active) {
      if (user) await logLoginFailure(user, "LOGIN_FAILED");
      return NextResponse.json(
        { ok: false, error: "That email or password is not correct. Check your details and try again." },
        { status: 401 },
      );
    }

    // Read the hash with raw SQL so this endpoint also works while a dev server
    // is still holding a Prisma Client generated before the column existed.
    const rows = await prisma.$queryRaw<{ passwordHash: string | null }[]>`
      SELECT "passwordHash" FROM "User" WHERE "id" = ${user.id} LIMIT 1
    `;
    if (!verifyPassword(password, rows[0]?.passwordHash ?? null)) {
      await logLoginFailure(user, "LOGIN_FAILED");
      return NextResponse.json(
        { ok: false, error: "That email or password is not correct. Check your details and try again." },
        { status: 401 },
      );
    }

    // This deployment is scoped to IT leadership plus read-only Internal
    // Control. Other seeded identities remain in the database as asset
    // custodians but cannot sign in.
    if (!SIGN_IN_ROLES.includes(user.role as RoleKey)) {
      await logLoginFailure(user, "LOGIN_BLOCKED_ROLE");
      return NextResponse.json(
        {
          ok: false,
          error:
            "ITAMS is limited to Super Admin, Head of IT, IT Manager and Internal Control accounts. Sign in with an account created in the backend.",
        },
        { status: 403 },
      );
    }

    const res = NextResponse.json({ ok: true, redirect: next, role: user.role });
    res.cookies.set(ROLE_COOKIE, user.role, COOKIE_OPTIONS);
    res.cookies.set(USER_COOKIE, user.id, COOKIE_OPTIONS);
    return res;
  } catch (err) {
    console.error("Sign-in failed", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          process.env.NODE_ENV !== "production" && err instanceof Error
            ? err.message
            : "Sign-in is temporarily unavailable. Please try again.",
      },
      { status: 500 },
    );
  }
}
