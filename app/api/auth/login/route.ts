import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ensureBootstrapAdmin, ensureSeed } from "@/lib/seed";
import { writeAudit } from "@/lib/audit";
import { verifyPassword } from "@/lib/password";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { safeNextPath } from "@/lib/safe-next";
import { isBackendRequest } from "@/lib/request-host";
import { SIGN_IN_ROLES, type RoleKey } from "@/lib/rbac";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
  secure: process.env.NODE_ENV === "production",
};

// Basic in-memory throttle: max 10 failed attempts per email+IP per
// 15 minutes. Serverless instances are ephemeral so this is a stopgap
// against naive brute force — the durable record is the LOGIN_FAILED
// audit trail. Resets on successful sign-in.
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; resetAt: number }>();

function throttleKey(email: string, req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || req.headers.get("x-real-ip") || "unknown";
  return `${email}|${ip}`;
}

function isThrottled(key: string): boolean {
  const entry = failures.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

function recordFailure(key: string): void {
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || now > entry.resetAt) {
    failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export async function POST(req: Request) {
  // The backend address (api-alphamead-itams.vercel.app (or legacy api-itams.vercel.app)) is backend-only: a successful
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

  const attemptKey = throttleKey(email, req);
  if (isThrottled(attemptKey)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many sign-in attempts. Wait a few minutes and try again, or ask IT to reset your password.",
      },
      { status: 429 },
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
      recordFailure(attemptKey);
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
      recordFailure(attemptKey);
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
      recordFailure(attemptKey);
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

    failures.delete(attemptKey);
    const res = NextResponse.json({ ok: true, redirect: next, role: user.role });
    res.cookies.set(SESSION_COOKIE, createSessionToken(user.id), COOKIE_OPTIONS);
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
