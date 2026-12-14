import { cache } from "react";
import { cookies } from "next/headers";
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

export const getSession = cache(async (): Promise<Session | null> => {
  await ensureSeed();
  const jar = await cookies();
  const roleKey = jar.get(ROLE_COOKIE)?.value;
  const userId = jar.get(USER_COOKIE)?.value;
  if (!roleKey && !userId) return null;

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
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select })
    : await prisma.user.findFirst({ where: { role: roleKey as string }, select });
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
