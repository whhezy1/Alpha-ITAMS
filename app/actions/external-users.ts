"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp } from "@/lib/guard";
import { getSession, type Session } from "@/lib/session";
import { writeAudit } from "@/lib/audit";

/**
 * External user (asset holder without a sign-in account) administration,
 * used by the backend page (/api-docs). Restricted to Super Admin and Head
 * of IT — the same gate as the backend page itself. Every change is
 * audit-logged; deletes are blocked while the person still holds assets
 * or has a pending handover (custody history keeps a holderName snapshot).
 */

export type ExternalUserResult = { ok: true } | { ok: false; error: string };

const GENDERS = ["Male", "Female", "Prefer not to say"];

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

/**
 * Permission gate as a result instead of a throw: a stale-tab or read-only
 * session gets a readable message in the dialog, not a server error page.
 */
async function backendSession(): Promise<
  { ok: true; session: Session } | { ok: false; error: string }
> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again — your session has expired." };
  const denied = backendError(session.user.role);
  if (denied) return { ok: false, error: denied };
  if (!session.role.permissions.includes("settings:write")) {
    return { ok: false, error: "Not authorized: requires settings:write" };
  }
  return { ok: true, session };
}

function backendError(role: string): string | null {
  return role === "super_admin" || role === "head_of_it"
    ? null
    : "External user management is restricted to Super Admin and Head of IT accounts.";
}

function fullName(u: { firstName: string; lastName: string }): string {
  return `${u.firstName} ${u.lastName}`.trim();
}

function readFields(fd: FormData) {
  return {
    firstName: str(fd, "firstName"),
    lastName: str(fd, "lastName"),
    email: str(fd, "email")?.toLowerCase() ?? null,
    department: str(fd, "department"),
    gender: str(fd, "gender"),
    jobTitle: str(fd, "jobTitle"),
    phone: str(fd, "phone"),
  };
}

async function validateEmail(
  email: string,
  excludeExternalId?: string,
): Promise<string | null> {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Enter a valid email address.";
  const [asExternal, asAccount] = await Promise.all([
    prisma.externalUser.findFirst({ where: { email } }),
    prisma.user.findFirst({ where: { email } }),
  ]);
  if (asExternal && asExternal.id !== excludeExternalId) {
    return `Email ${email} is already used by external user ${fullName(asExternal)}.`;
  }
  if (asAccount) {
    return `Email ${email} belongs to the sign-in account ${asAccount.name} — assign assets via that account instead.`;
  }
  return null;
}

export async function createExternalUser(formData: FormData): Promise<ExternalUserResult> {
  const fail = (error: string): ExternalUserResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const f = readFields(formData);
  if (!f.firstName || !f.lastName) return fail("First and last name are required.");
  if (!f.email) return fail("Email is required.");
  if (!f.department) return fail("Department is required.");
  if (!f.gender || !GENDERS.includes(f.gender)) return fail("Choose a gender.");
  const emailError = await validateEmail(f.email);
  if (emailError) return fail(emailError);

  const created = await prisma.externalUser.create({
    data: {
      firstName: f.firstName,
      lastName: f.lastName,
      email: f.email,
      department: f.department,
      gender: f.gender,
      jobTitle: f.jobTitle,
      phone: f.phone,
    },
  });

  await writeAudit({
    entityType: "ExternalUser",
    entityId: created.id,
    action: "EXTERNAL_USER_CREATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: {
      name: fullName(created),
      email: created.email,
      department: created.department,
      gender: created.gender,
      jobTitle: created.jobTitle,
    },
  });

  revalidatePath("/api-docs");
  revalidatePath("/audit-log");
  return { ok: true };
}

export async function updateExternalUser(formData: FormData): Promise<ExternalUserResult> {
  const fail = (error: string): ExternalUserResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const id = str(formData, "id");
  if (!id) return fail("Missing external user.");
  const existing = await prisma.externalUser.findUnique({ where: { id } });
  if (!existing) return fail("External user not found.");

  const f = readFields(formData);
  if (!f.firstName || !f.lastName) return fail("First and last name are required.");
  if (!f.email) return fail("Email is required.");
  if (!f.department) return fail("Department is required.");
  if (!f.gender || !GENDERS.includes(f.gender)) return fail("Choose a gender.");
  const emailError = await validateEmail(f.email, id);
  if (emailError) return fail(emailError);

  const updated = await prisma.externalUser.update({
    where: { id },
    data: {
      firstName: f.firstName,
      lastName: f.lastName,
      email: f.email,
      department: f.department,
      gender: f.gender,
      jobTitle: f.jobTitle,
      phone: f.phone,
    },
  });

  await writeAudit({
    entityType: "ExternalUser",
    entityId: id,
    action: "EXTERNAL_USER_UPDATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: {
      name: fullName(existing),
      email: existing.email,
      department: existing.department,
      gender: existing.gender,
      jobTitle: existing.jobTitle,
    },
    after: {
      name: fullName(updated),
      email: updated.email,
      department: updated.department,
      gender: updated.gender,
      jobTitle: updated.jobTitle,
    },
  });

  revalidatePath("/api-docs");
  revalidatePath("/audit-log");
  return { ok: true };
}

export async function setExternalUserActive(formData: FormData): Promise<ExternalUserResult> {
  const fail = (error: string): ExternalUserResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const id = str(formData, "id");
  const active = str(formData, "active") === "true";
  if (!id) return fail("Missing external user.");
  const existing = await prisma.externalUser.findUnique({ where: { id } });
  if (!existing) return fail("External user not found.");
  if (existing.active === active) return { ok: true };

  await prisma.externalUser.update({ where: { id }, data: { active } });
  await writeAudit({
    entityType: "ExternalUser",
    entityId: id,
    action: active ? "EXTERNAL_USER_ACTIVATED" : "EXTERNAL_USER_DEACTIVATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { active: existing.active },
    after: { active, email: existing.email },
  });

  revalidatePath("/api-docs");
  return { ok: true };
}

export async function deleteExternalUser(formData: FormData): Promise<ExternalUserResult> {
  const fail = (error: string): ExternalUserResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const id = str(formData, "id");
  if (!id) return fail("Missing external user.");
  const existing = await prisma.externalUser.findUnique({ where: { id } });
  if (!existing) return fail("External user not found.");

  const [heldAssets, pendingCustody] = await Promise.all([
    prisma.asset.count({ where: { externalCustodianId: id } }),
    prisma.custodyRecord.count({ where: { externalUserId: id, status: "PENDING" } }),
  ]);
  if (heldAssets > 0) {
    return fail(`${fullName(existing)} still holds ${heldAssets} asset${heldAssets === 1 ? "" : "s"} — return or reassign them first.`);
  }
  if (pendingCustody > 0) {
    return fail(`${fullName(existing)} has a handover awaiting signature — complete it first.`);
  }

  await prisma.externalUser.delete({ where: { id } });
  await writeAudit({
    entityType: "ExternalUser",
    entityId: id,
    action: "EXTERNAL_USER_DELETED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: {
      name: fullName(existing),
      email: existing.email,
      department: existing.department,
    },
  });

  revalidatePath("/api-docs");
  revalidatePath("/audit-log");
  return { ok: true };
}
