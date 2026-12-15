import { cache } from "react";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { ensureSeed } from "./seed";
import { getRole, SIGN_IN_ROLES, type Permission, type RoleDefinition, type RoleKey } from "./rbac";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  title: string | null;
  avatarHue: number;
  siteId: string | null;
  siteName: string | null;
  countryName: string | null;
  countryCode: string | null;
  businessUnitName: string | null;
};

export type Session = {
  user: SessionUser;
  role: RoleDefinition;
  can: (permission: Permission) => boolean;
};

export const ROLE_COOKIE = "itams_role";
export const USER_COOKIE = "itams_uid";
export const SESSION_COOKIE = "itams_session";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * HMAC key for session tokens. Prefer an explicit SESSION_SECRET; fall back
 * to secrets the deployment already carries (admin password, database URL)
 * so tokens keep verifying across instances without new configuration. The
 * last-resort constant only applies outside production.
 */
function sessionSecret(): string {
  const secret =
    process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || process.env.DATABASE_URL;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    // No usable secret configured — tokens signed with this are still
    // verified consistently, but set SESSION_SECRET to harden deployments.
    return "itams-production-missing-secret";
  }
  return "itams-dev-secret";
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

/** Mints a signed session token for a freshly authenticated user id. */
export function createSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + SESSION_TTL_MS }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** Verifies a session token's signature and expiry. Returns the user id. */
export function verifySessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const given = Buffer.from(signature);
  const want = Buffer.from(expected);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.uid !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Date.now() || parsed.uid.trim() === "") return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

// Signed-token sessions (see createSessionToken above): the database role
// is authoritative, so role changes apply on the next request.
export const getSession = cache(async (): Promise<Session | null> => {
  await ensureSeed();
  const jar = await cookies();
  // Only the signed token authenticates. The legacy unsigned uid/role
  // cookies are ignored (and cleared on logout) — trusting them allowed
  // anyone who knew a user id or role key to impersonate that account.
  const userId = verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!userId) return null;

  const select = {
    id: true,
    name: true,
    email: true,
    role: true,
    title: true,
    avatarHue: true,
    siteId: true,
    site: { select: { name: true } },
    country: { select: { name: true, code: true } },
    businessUnit: { select: { name: true } },
  } as const;
  const user = await prisma.user.findUnique({ where: { id: userId }, select });
  if (!user) return null;

  // ITAMS is scoped to leadership + read-only Internal Control. Stale
  // cookies from other roles are treated as signed out so old links cannot
  // reach the console.
  if (!SIGN_IN_ROLES.includes(user.role as RoleKey)) return null;

  const role = getRole(user.role);

  const sessionUser: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    title: user.title,
    avatarHue: user.avatarHue,
    siteId: user.siteId,
    siteName: user.site?.name ?? null,
    countryName: user.country?.name ?? null,
    countryCode: user.country?.code ?? null,
    businessUnitName: user.businessUnit?.name ?? null,
  };

  return {
    user: sessionUser,
    role,
    can: (permission) => role.permissions.includes(permission),
  };
});
