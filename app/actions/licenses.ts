"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp, requireCan } from "@/lib/guard";
import { writeAudit } from "@/lib/audit";

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

export type SeatResult = { ok: true } | { ok: false; error: string };

export async function assignSeat(formData: FormData): Promise<SeatResult> {
  const session = await requireCan("license:write");
  const fail = (error: string): SeatResult => ({ ok: false, error });

  const assetId = str(formData, "assetId");
  const userId = str(formData, "userId");
  if (!assetId || !userId) return fail("License and user are required — fill in every marked field.");

  const license = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!license || license.assetType !== "SOFTWARE") return fail("Unknown software licence.");

  const active = await prisma.licenseAssignment.count({ where: { assetId, status: "ACTIVE" } });
  if (license.seats && active >= license.seats) {
    return fail("No seats available on this licence pool — all seats are in use.");
  }

  const existing = await prisma.licenseAssignment.findFirst({
    where: { assetId, userId, status: "ACTIVE" },
  });
  if (existing) return fail("This user already holds a seat on this licence.");

  const seat = await prisma.licenseAssignment.create({
    data: { assetId, userId, status: "ACTIVE", lastActiveAt: new Date() },
  });

  await prisma.asset.update({
    where: { id: assetId },
    data: { assignedSeats: active + 1 },
  });

  await writeAudit({
    entityType: "SoftwareLicense",
    entityId: seat.id,
    action: "SEAT_ASSIGNED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { assetId, userId, assignedSeats: active + 1 },
  });

  revalidatePath("/licenses");
  revalidatePath("/dashboard");
  revalidatePath(`/assets/${assetId}`);
  return { ok: true };
}

export async function reclaimSeat(formData: FormData): Promise<SeatResult> {
  const session = await requireCan("license:write");
  const fail = (error: string): SeatResult => ({ ok: false, error });

  const assignmentId = str(formData, "assignmentId");
  if (!assignmentId) return fail("Missing seat assignment.");

  const seat = await prisma.licenseAssignment.findUnique({ where: { id: assignmentId } });
  if (!seat) return fail("Seat not found.");
  if (seat.status === "RECLAIMED") return { ok: true };

  await prisma.licenseAssignment.update({
    where: { id: assignmentId },
    data: { status: "RECLAIMED" },
  });

  const active = await prisma.licenseAssignment.count({
    where: { assetId: seat.assetId, status: "ACTIVE" },
  });
  await prisma.asset.update({ where: { id: seat.assetId }, data: { assignedSeats: active } });

  await writeAudit({
    entityType: "SoftwareLicense",
    entityId: assignmentId,
    action: "SEAT_RECLAIMED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { status: seat.status },
    after: { status: "RECLAIMED", assignedSeats: active },
  });

  revalidatePath("/licenses");
  revalidatePath("/dashboard");
  revalidatePath(`/assets/${seat.assetId}`);
  return { ok: true };
}
