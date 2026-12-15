"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp, requireCan } from "@/lib/guard";
import { writeAudit } from "@/lib/audit";
import { hasInkInPngDataUrl } from "@/lib/signature";

/**
 * Disposal workflow (Finance-free by design):
 *   IT Manager raises (PENDING) → Head of IT approves (APPROVED) →
 *   Head of IT signs to complete (COMPLETED, asset Retired/Disposed).
 * Super Admin is deliberately excluded from raising/approving/signing.
 */

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

export async function requestDisposal(formData: FormData): Promise<void> {
  const session = await requireCan("disposal:request");
  if (session.user.role !== "manager") {
    throw new Error("Only IT Managers can raise disposal requests.");
  }
  const assetId = str(formData, "assetId");
  const reason = str(formData, "reason");
  if (!assetId || !reason) throw new Error("Asset and reason are required.");

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) throw new Error("Asset not found.");
  if (asset.status === "Retired/Disposed") throw new Error("Asset is already disposed.");

  const existing = await prisma.disposalRequest.findFirst({
    where: { assetId, status: { in: ["PENDING", "APPROVED", "IT_APPROVED", "FINANCE_APPROVED"] } },
  });
  if (existing) throw new Error("An open disposal request already exists for this asset.");

  const request = await prisma.disposalRequest.create({
    data: { assetId, reason, requestedById: session.user.id, status: "PENDING" },
  });

  await writeAudit({
    entityType: "DisposalRequest",
    entityId: request.id,
    assetId,
    action: "DISPOSAL_REQUESTED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { assetId, reason, status: "PENDING" },
  });

  revalidatePath("/disposal");
  revalidatePath("/dashboard/alerts");
}

export async function approveDisposal(formData: FormData): Promise<void> {
  const session = await requireCan("disposal:approve:it");
  if (session.user.role !== "head_of_it") {
    throw new Error("Only the Head of IT can approve disposal requests.");
  }
  const requestId = str(formData, "requestId");
  if (!requestId) throw new Error("Missing disposal request.");

  const request = await prisma.disposalRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Disposal request not found.");
  if (request.status !== "PENDING" && request.status !== "IT_APPROVED") {
    throw new Error(`Disposal request is ${request.status} — only Pending requests can be approved.`);
  }

  const next = await prisma.disposalRequest.update({
    where: { id: requestId },
    data: {
      itApprovedById: session.user.id,
      status: "APPROVED",
    },
  });

  await writeAudit({
    entityType: "DisposalRequest",
    entityId: requestId,
    assetId: request.assetId,
    action: "DISPOSAL_APPROVED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { status: request.status },
    after: { status: next.status },
  });

  revalidatePath("/disposal");
  revalidatePath("/dashboard/alerts");
}

/**
 * Head of IT signs the disposal complete (digital signature replaces the
 * old certificate upload). The asset moves to Retired/Disposed.
 */
export type CompleteDisposalResult = { ok: true } | { ok: false; error: string };

export async function completeDisposal(formData: FormData): Promise<CompleteDisposalResult> {
  const session = await requireCan("disposal:approve:it");
  const fail = (error: string): CompleteDisposalResult => ({ ok: false, error });

  if (session.user.role !== "head_of_it") {
    return fail("Only the Head of IT can sign and complete disposals.");
  }
  const requestId = str(formData, "requestId");
  const signatureData = str(formData, "signatureData");
  if (!requestId) return fail("Missing disposal request.");
  if (!hasInkInPngDataUrl(signatureData)) {
    return fail("A signature is required to complete this disposal — draw your signature in the box first.");
  }

  const request = await prisma.disposalRequest.findUnique({ where: { id: requestId } });
  if (!request) return fail("Disposal request not found.");
  if (!["APPROVED", "IT_APPROVED", "FINANCE_APPROVED"].includes(request.status)) {
    return fail("This disposal request has not been approved yet.");
  }

  const signedAt = new Date();
  await prisma.disposalRequest.update({
    where: { id: requestId },
    data: {
      status: "COMPLETED",
      signatureData,
      signedById: session.user.id,
      signedAt,
      completedAt: signedAt,
    },
  });

  await prisma.asset.update({
    where: { id: request.assetId },
    data: { status: "Retired/Disposed" },
  });

  await writeAudit({
    entityType: "DisposalRequest",
    entityId: requestId,
    assetId: request.assetId,
    action: "DISPOSAL_COMPLETED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { status: request.status },
    after: {
      status: "COMPLETED",
      signedBy: session.user.name,
      signedAt: signedAt.toISOString(),
      assetStatus: "Retired/Disposed",
    },
  });

  revalidatePath("/disposal");
  revalidatePath("/assets");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/alerts");
  return { ok: true };
}
