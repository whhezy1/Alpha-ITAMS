"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp, requireCan } from "@/lib/guard";
import { writeAudit } from "@/lib/audit";
import { hasInkInPngDataUrl } from "@/lib/signature";

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

export type HandoverResult = { ok: true } | { ok: false; error: string };

export async function createHandover(formData: FormData): Promise<HandoverResult> {
  const session = await requireCan("custody:write");
  const fail = (error: string): HandoverResult => ({ ok: false, error });

  const assetId = str(formData, "assetId");
  const rawTo = str(formData, "toUserId");
  if (!assetId || !rawTo) return fail("Asset and custodian are required — fill in every marked field.");

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) return fail("Asset not found.");
  if (asset.status !== "In Stock" && asset.status !== "Assigned") {
    return fail("Only available or assigned assets can start a handover.");
  }

  const pendingHandover = await prisma.custodyRecord.findFirst({
    where: { assetId, status: "PENDING" },
    select: { id: true },
  });
  if (pendingHandover) {
    return fail("This asset already has a handover awaiting signature.");
  }

  // Recipient may be a sign-in account (plain id) or a backend-created
  // external holder (`ext:<id>`) who has no account.
  let toUserId: string | null = null;
  let externalUserId: string | null = null;
  let holderName: string | null = null;
  if (rawTo.startsWith("ext:")) {
    externalUserId = rawTo.slice(4);
    const ext = await prisma.externalUser.findUnique({ where: { id: externalUserId } });
    if (!ext?.active) return fail("Unknown or inactive external user — choose a custodian from the list.");
    holderName = `${ext.firstName} ${ext.lastName}`.trim();
  } else {
    toUserId = rawTo;
    const recipient = await prisma.user.findUnique({ where: { id: rawTo } });
    if (!recipient) return fail("Unknown custodian — choose a custodian from the list.");
    holderName = recipient.name;
  }

  const record = await prisma.custodyRecord.create({
    data: {
      assetId,
      fromUserId: session.user.id,
      toUserId,
      externalUserId,
      holderName,
      type: asset.custodianId || asset.externalCustodianId ? "TRANSFER" : "HANDOVER",
      status: "PENDING",
      notes: str(formData, "notes") ?? "Handover awaiting digital signature.",
    },
  });

  await writeAudit({
    entityType: "CustodyRecord",
    entityId: record.id,
    assetId,
    action: "HANDOVER_CREATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { assetId, toUserId, externalUserId, holderName, type: record.type, status: "PENDING" },
  });

  revalidatePath("/custody");
  revalidatePath("/assets");
  revalidatePath(`/assets/${assetId}`);
  return { ok: true };
}

export type SignHandoverResult = { ok: true } | { ok: false; error: string };

export async function signHandover(formData: FormData): Promise<SignHandoverResult> {
  const session = await requireCan("custody:sign");
  const fail = (error: string): SignHandoverResult => ({ ok: false, error });

  const custodyId = str(formData, "custodyId");
  const signatureData = str(formData, "signatureData");
  const signedName = str(formData, "signedName");
  if (!custodyId) return fail("Missing handover record.");

  const record = await prisma.custodyRecord.findUnique({ where: { id: custodyId } });
  if (!record) return fail("Handover not found.");
  // Only a live pending handover can be signed — already-signed or cancelled
  // (expired by a return to stock) records are inert.
  if (record.status !== "PENDING") return { ok: true };

  const canOverride =
    session.user.id === record.toUserId || session.role.permissions.includes("custody:write");
  if (!canOverride) return fail("Only the receiving custodian can sign this handover.");

  if (!signedName) {
    return fail("Full name is required — type your full name before signing.");
  }
  if (!hasInkInPngDataUrl(signatureData)) {
    return fail("Signature is required — draw your signature in the box first.");
  }

  await prisma.custodyRecord.update({
    where: { id: custodyId },
    data: {
      status: "SIGNED",
      signedById: session.user.id,
      signatureData,
      signedAt: new Date(),
      notes: signedName ? `${record.notes ?? ""} — signed by ${signedName}`.trim() : record.notes,
    },
  });

  await prisma.asset.update({
    where: { id: record.assetId },
    data: {
      status: "Assigned",
      custodianId: record.toUserId,
      externalCustodianId: record.externalUserId,
    },
  });

  await writeAudit({
    entityType: "CustodyRecord",
    entityId: custodyId,
    assetId: record.assetId,
    action: "CUSTODY_SIGNED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: {
      status: "SIGNED",
      custodianId: record.toUserId,
      externalCustodianId: record.externalUserId,
      assetStatus: "Assigned",
    },
  });

  revalidatePath("/custody");
  revalidatePath("/assets");
  revalidatePath("/dashboard");
  revalidatePath(`/assets/${record.assetId}`);
  return { ok: true };
}

export async function returnAsset(formData: FormData): Promise<void> {
  const session = await requireCan("custody:write");
  const assetId = str(formData, "assetId");
  const condition = str(formData, "condition") ?? "Good";
  if (!assetId) throw new Error("Missing asset.");

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) throw new Error("Asset not found.");

  // Returning to stock supersedes any handover still awaiting signature:
  // expire it so it can't block (or later resurrect) assignment.
  const cancelled = await prisma.custodyRecord.updateMany({
    where: { assetId, status: "PENDING" },
    data: { status: "CANCELLED" },
  });

  await prisma.asset.update({
    where: { id: assetId },
    data: { status: "In Stock", custodianId: null, externalCustodianId: null, condition },
  });

  await prisma.custodyRecord.create({
    data: {
      assetId,
      fromUserId: asset.custodianId,
      toUserId: session.user.id,
      holderName: session.user.name,
      type: "RETURN",
      status: "SIGNED",
      signedById: session.user.id,
      notes: `Returned to IT stock. Condition graded: ${condition}.`,
      signedAt: new Date(),
    },
  });

  await writeAudit({
    entityType: "Asset",
    entityId: assetId,
    assetId,
    action: "RETURNED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { status: asset.status, custodianId: asset.custodianId, externalCustodianId: asset.externalCustodianId },
    after: { status: "In Stock", condition, ...(cancelled.count > 0 ? { cancelledPendingHandovers: cancelled.count } : {}) },
  });

  revalidatePath("/custody");
  revalidatePath("/assets");
  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
}
