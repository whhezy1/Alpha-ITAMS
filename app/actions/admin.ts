"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp } from "@/lib/guard";
import { getSession, type Session } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { hashPassword } from "@/lib/password";
import { ASSIGNABLE_ROLES, LEADERSHIP_ROLES, ROLE_MAP, roleRank, type RoleKey } from "@/lib/rbac";

/**
 * Backend user administration, used by the Users section on /api-docs.
 * Every action requires settings:write (IT Manager / Head of IT), returns a
 * result object the client can display, and writes an audit entry. Passwords
 * are only ever written as scrypt hashes and never appear in audit payloads.
 */

export type AdminResult = { ok: true } | { ok: false; error: string };

const MIN_PASSWORD_LENGTH = 8;

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

function validRole(value: string | null): RoleKey | null {
  if (!value) return null;
  return ASSIGNABLE_ROLES.includes(value as RoleKey) ? (value as RoleKey) : null;
}

/**
 * Hierarchy guard: an actor may only manage accounts at or below their own
 * rank, and may only assign roles at or below their rank. Super Admin (3) >
 * Head of IT (2) > IT Manager (1) > Internal Control (0) — so only a Super
 * Admin can create or edit Super Admin accounts, and an IT Manager can only
 * manage IT Manager / Internal Control accounts.
 */
function canManage(
  actorRole: string,
  targetRole: string,
  newRole?: string,
): boolean {
  const actorRank = roleRank(actorRole);
  if (actorRank < roleRank(targetRole)) return false;
  if (newRole && actorRank < roleRank(newRole)) return false;
  return true;
}

function rankError(actorRole: string, targetRole: string, newRole?: string): string {
  const actorLabel = ROLE_MAP.get(actorRole as RoleKey)?.label ?? actorRole;
  const wanted = newRole && roleRank(newRole) > roleRank(targetRole) ? newRole : targetRole;
  const wantedLabel = ROLE_MAP.get(wanted as RoleKey)?.label ?? wanted;
  return `Only a ${wantedLabel} or above can manage ${wantedLabel} accounts (you are ${actorLabel}).`;
}

/**
 * Backend safety gate: user administration (this whole module) is restricted
 * to Super Admin and Head of IT accounts. IT Managers use the main web app
 * but cannot reach the backend user section or its actions.
 */
/**
 * Permission gate as a result instead of a throw: a stale-tab or read-only
 * session gets a readable message in the dialog, not a server error page.
 */
async function backendSession(): Promise<
  { ok: true; session: Session } | { ok: false; error: string }
> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again — your session has expired." };
  const denied = backendAdminError(session.user.role);
  if (denied) return { ok: false, error: denied };
  if (!session.role.permissions.includes("settings:write")) {
    return { ok: false, error: "Not authorized: requires settings:write" };
  }
  return { ok: true, session };
}

function backendAdminError(roleKey: string): string | null {
  return roleKey === "super_admin" || roleKey === "head_of_it"
    ? null
    : "Backend user administration is restricted to Super Admin and Head of IT accounts.";
}

async function leadershipCount(excludeId?: string): Promise<number> {
  return prisma.user.count({
    where: {
      role: { in: LEADERSHIP_ROLES },
      active: true,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });
}

async function setPasswordHash(userId: string, password: string): Promise<void> {
  // Raw SQL keeps this compatible with long-running dev processes whose
  // Prisma Client predates the credential column (same pattern as seed.ts).
  await prisma.$executeRaw`
    UPDATE "User" SET "passwordHash" = ${hashPassword(password)} WHERE "id" = ${userId}
  `;
}

function revalidateAdmin() {
  revalidatePath("/api-docs");
  revalidatePath("/audit-log");
}

export async function createUser(formData: FormData): Promise<AdminResult> {
  const fail = (error: string): AdminResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const name = str(formData, "name");
  const emailRaw = str(formData, "email");
  const role = validRole(str(formData, "role"));
  const title = str(formData, "title");
  const password = formData.get("password");
  const confirm = formData.get("confirm");

  if (!name) return fail("Name is required.");
  if (!emailRaw) return fail("Email is required.");
  const email = emailRaw.toLowerCase();
  if (!role) return fail("Choose a role (Super Admin, Head of IT, IT Manager or Internal Control).");
  if (!canManage(session.user.role, role, role)) return fail(rankError(session.user.role, role, role));
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return fail(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (password !== confirm) return fail("Passwords do not match.");

  const existing = await prisma.user.findFirst({ where: { email } });
  if (existing) return fail(`Email ${email} is already used by ${existing.name}.`);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      role,
      title,
      avatarHue: Math.floor(Math.random() * 360),
      active: true,
    },
  });
  await setPasswordHash(user.id, password);

  await writeAudit({
    entityType: "User",
    entityId: user.id,
    action: "USER_CREATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { name: user.name, email: user.email, role: user.role, title: user.title },
  });

  revalidateAdmin();
  return { ok: true };
}

export async function updateUser(formData: FormData): Promise<AdminResult> {
  const fail = (error: string): AdminResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const userId = str(formData, "userId");
  if (!userId) return fail("Missing user.");
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return fail("User not found.");

  const role = validRole(str(formData, "role")) ?? (user.role as RoleKey);
  if (!canManage(session.user.role, user.role, role)) {
    return fail(rankError(session.user.role, user.role, role));
  }
  const wasLeadership = LEADERSHIP_ROLES.includes(user.role as RoleKey);
  const staysLeadership = LEADERSHIP_ROLES.includes(role);

  if (userId === session.user.id && !staysLeadership) {
    return fail("You cannot remove your own leadership role while signed in.");
  }
  if (wasLeadership && !staysLeadership && (await leadershipCount(userId)) === 0) {
    return fail("At least one active IT Manager / Head of IT account must remain.");
  }

  const email = (str(formData, "email") ?? user.email).toLowerCase();
  const clash = await prisma.user.findFirst({ where: { email, id: { not: userId } } });
  if (clash) return fail(`Email ${email} is already used by ${clash.name}.`);

  const before = { name: user.name, email: user.email, role: user.role, title: user.title };
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      name: str(formData, "name") ?? user.name,
      email,
      role,
      title: str(formData, "title"),
    },
  });

  await writeAudit({
    entityType: "User",
    entityId: userId,
    action: "USER_UPDATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before,
    after: { name: updated.name, email: updated.email, role: updated.role, title: updated.title },
  });

  revalidateAdmin();
  return { ok: true };
}

export async function setUserPassword(formData: FormData): Promise<AdminResult> {
  const fail = (error: string): AdminResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const userId = str(formData, "userId");
  if (!userId) return fail("Missing user.");
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return fail("User not found.");
  if (!canManage(session.user.role, user.role)) return fail(rankError(session.user.role, user.role));

  const password = formData.get("password");
  const confirm = formData.get("confirm");
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return fail(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (password !== confirm) return fail("Passwords do not match.");

  await setPasswordHash(userId, password);

  await writeAudit({
    entityType: "User",
    entityId: userId,
    action: "PASSWORD_RESET",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { userId, email: user.email, note: "Password changed via backend showcase; value not logged." },
  });

  revalidateAdmin();
  return { ok: true };
}

export async function setUserActive(formData: FormData): Promise<AdminResult> {
  const fail = (error: string): AdminResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const userId = str(formData, "userId");
  if (!userId) return fail("Missing user.");
  const active = str(formData, "active") === "true";
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return fail("User not found.");
  if (user.active === active) return { ok: true };
  if (!canManage(session.user.role, user.role)) {
    return fail(rankError(session.user.role, user.role));
  }

  if (!active) {
    if (userId === session.user.id) return fail("You cannot deactivate your own account while signed in.");
    if (LEADERSHIP_ROLES.includes(user.role as RoleKey) && (await leadershipCount(userId)) === 0) {
      return fail("At least one active IT Manager / Head of IT account must remain.");
    }
  }

  await prisma.user.update({ where: { id: userId }, data: { active } });

  await writeAudit({
    entityType: "User",
    entityId: userId,
    action: active ? "USER_ACTIVATED" : "USER_DEACTIVATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { active: user.active },
    after: { active, email: user.email, role: user.role },
  });

  revalidateAdmin();
  return { ok: true };
}
