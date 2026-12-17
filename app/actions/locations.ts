"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp } from "@/lib/guard";
import { writeAudit } from "@/lib/audit";
import { getSession, type Session } from "@/lib/session";

/**
 * Site (location) administration, used by the Locations section on
 * /api-docs. Restricted to Super Admin and Head of IT — the same gate as
 * the rest of backend editing (Internal Control can view read-only).
 * Deletes are blocked while assets, users or cycle counts still reference
 * the site, so history and assignments are never silently orphaned.
 */

export type LocationResult = { ok: true } | { ok: false; error: string };

const SITE_TYPES = [
  "Headquarters",
  "Regional Office",
  "Healthcare",
  "Real Estate",
  "Training",
  "Office",
  "Warehouse",
];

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
    : "Location management is restricted to Super Admin and Head of IT accounts.";
}

function revalidateLocations() {
  revalidatePath("/api-docs");
  revalidatePath("/settings");
  revalidatePath("/assets");
  revalidatePath("/audit-log");
}

async function validateFields(
  f: { code: string; name: string; type: string; city: string; countryId: string; businessUnitId: string },
  excludeId?: string,
): Promise<string | null> {
  const [codeClash, country, businessUnit] = await Promise.all([
    prisma.site.findFirst({ where: { code: f.code, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { name: true } }),
    prisma.country.findUnique({ where: { id: f.countryId }, select: { id: true } }),
    prisma.businessUnit.findUnique({ where: { id: f.businessUnitId }, select: { id: true } }),
  ]);
  if (codeClash) return `Code ${f.code} is already used by ${codeClash.name}.`;
  if (!country) return "Unknown country — choose one from the list.";
  if (!businessUnit) return "Unknown business unit — choose one from the list.";
  return null;
}

function readFields(fd: FormData) {
  return {
    code: str(fd, "code")?.toUpperCase() ?? "",
    name: str(fd, "name") ?? "",
    type: str(fd, "type") ?? "",
    city: str(fd, "city") ?? "",
    countryId: str(fd, "countryId") ?? "",
    businessUnitId: str(fd, "businessUnitId") ?? "",
  };
}

function validateRequired(f: ReturnType<typeof readFields>): string | null {
  if (!f.code) return "Site code is required (e.g. HQ-IKO).";
  if (!f.name) return "Site name is required.";
  if (!f.type || !SITE_TYPES.includes(f.type)) return "Choose a site type.";
  if (!f.city) return "City is required.";
  if (!f.countryId) return "Choose a country.";
  if (!f.businessUnitId) return "Choose a business unit.";
  return null;
}

export async function createSite(formData: FormData): Promise<LocationResult> {
  const fail = (error: string): LocationResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const f = readFields(formData);
  const requiredError = validateRequired(f);
  if (requiredError) return fail(requiredError);
  const validationError = await validateFields(f);
  if (validationError) return fail(validationError);

  const site = await prisma.site.create({ data: f });

  await writeAudit({
    entityType: "Site",
    entityId: site.id,
    action: "SITE_CREATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { code: site.code, name: site.name, type: site.type, city: site.city, countryId: site.countryId, businessUnitId: site.businessUnitId },
  });

  revalidateLocations();
  return { ok: true };
}

export async function updateSite(formData: FormData): Promise<LocationResult> {
  const fail = (error: string): LocationResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const id = str(formData, "id");
  if (!id) return fail("Missing location.");

  const existing = await prisma.site.findUnique({
    where: { id },
    include: { country: { select: { name: true } }, businessUnit: { select: { name: true } } },
  });
  if (!existing) return fail("Location not found.");

  const f = readFields(formData);
  const requiredError = validateRequired(f);
  if (requiredError) return fail(requiredError);
  const validationError = await validateFields(f, id);
  if (validationError) return fail(validationError);

  const updated = await prisma.site.update({ where: { id }, data: f });

  await writeAudit({
    entityType: "Site",
    entityId: id,
    action: "SITE_UPDATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: {
      code: existing.code,
      name: existing.name,
      type: existing.type,
      city: existing.city,
      countryId: existing.countryId,
      businessUnitId: existing.businessUnitId,
    },
    after: { code: updated.code, name: updated.name, type: updated.type, city: updated.city, countryId: updated.countryId, businessUnitId: updated.businessUnitId },
  });

  revalidateLocations();
  return { ok: true };
}

export async function deleteSite(formData: FormData): Promise<LocationResult> {
  const fail = (error: string): LocationResult => ({ ok: false, error });
  const gate = await backendSession();
  if (!gate.ok) return fail(gate.error);
  const session = gate.session;

  const id = str(formData, "id");
  if (!id) return fail("Missing location.");

  const site = await prisma.site.findUnique({ where: { id } });
  if (!site) return fail("Location not found.");

  const [assets, users, cycleCounts] = await Promise.all([
    prisma.asset.count({ where: { siteId: id } }),
    prisma.user.count({ where: { siteId: id } }),
    prisma.cycleCount.count({ where: { siteId: id } }),
  ]);
  if (assets > 0 || users > 0 || cycleCounts > 0) {
    const parts = [
      assets > 0 ? `${assets} asset${assets === 1 ? "" : "s"}` : null,
      users > 0 ? `${users} user${users === 1 ? "" : "s"}` : null,
      cycleCounts > 0 ? `${cycleCounts} cycle count${cycleCounts === 1 ? "" : "s"}` : null,
    ].filter(Boolean);
    return fail(`${site.name} (${site.code}) still has ${parts.join(", ")} — reassign or remove them first.`);
  }

  await prisma.site.delete({ where: { id } });

  await writeAudit({
    entityType: "Site",
    entityId: id,
    action: "SITE_DELETED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { code: site.code, name: site.name, type: site.type, city: site.city, countryId: site.countryId, businessUnitId: site.businessUnitId },
  });

  revalidateLocations();
  return { ok: true };
}
