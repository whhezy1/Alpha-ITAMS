"use server";

import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { clientIp } from "@/lib/guard";
import { revalidatePath } from "next/cache";

/**
 * Clears every asset and all of its dependents from the database, in
 * foreign-key dependency order. The bootstrap Super Admin account (`u_admin`)
 * is deliberately preserved: `ensureSeed()` skips asset generation when any
 * user exists, so keeping it stops the seed from regenerating assets on the
 * next boot. Only a Super Admin session may run this.
 */
export async function clearAllAssets(): Promise<{
  ok: boolean;
  deletedAssets: number;
  deletedDependents: number;
  error?: string;
}> {
  const session = await getSession();
  if (!session) {
    return { ok: false, deletedAssets: 0, deletedDependents: 0, error: "Please sign in again." };
  }
  if (session.user.role !== "super_admin") {
    return {
      ok: false,
      deletedAssets: 0,
      deletedDependents: 0,
      error: "Not authorized: only Super Admin can clear all assets.",
    };
  }

  let deletedDependents = 0;

  // 1. Dependent rows that reference Asset — delete first (FK order).
  const auditScans = await prisma.auditScan.deleteMany({});
  deletedDependents += auditScans.count;

  const variances = await prisma.variance.deleteMany({});
  deletedDependents += variances.count;

  const custodyRecords = await prisma.custodyRecord.deleteMany({});
  deletedDependents += custodyRecords.count;

  const repairTickets = await prisma.repairTicket.deleteMany({});
  deletedDependents += repairTickets.count;

  const loanerCheckouts = await prisma.loanerCheckout.deleteMany({});
  deletedDependents += loanerCheckouts.count;

  const licenseAssignments = await prisma.licenseAssignment.deleteMany({});
  deletedDependents += licenseAssignments.count;

  const disposalRequests = await prisma.disposalRequest.deleteMany({});
  deletedDependents += disposalRequests.count;

  // 2. AuditLog rows that point at a now-deleted asset: null the optional FK
  //    so history is preserved but the asset reference is cleared.
  await prisma.auditLog.updateMany({
    where: { assetId: { not: null } },
    data: { assetId: null },
  });

  // 3. Finally delete all assets.
  const assets = await prisma.asset.deleteMany({});

  // 4. Audit the bulk clear itself.
  await writeAudit({
    entityType: "Asset",
    entityId: "all",
    action: "ASSETS_CLEARED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: {
      deletedAssets: assets.count,
      deletedDependents,
      clearedAt: new Date().toISOString(),
    },
  });

  revalidatePath("/assets");
  revalidatePath("/dashboard");
  revalidatePath("/custody");
  revalidatePath("/repairs");
  revalidatePath("/disposal");
  revalidatePath("/licenses");
  revalidatePath("/audits");
  revalidatePath("/audit-log");
  revalidatePath("/intake");

  return {
    ok: true,
    deletedAssets: assets.count,
    deletedDependents,
  };
}
