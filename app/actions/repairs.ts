"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp, requireCan } from "@/lib/guard";
import { writeAudit } from "@/lib/audit";
import { generatedIdYear } from "@/lib/id-year";

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

function date(fd: FormData, key: string): Date | null {
  const v = str(fd, key);
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type OpenRepairResult = { ok: true } | { ok: false; error: string };

export async function openRepair(formData: FormData): Promise<OpenRepairResult> {
  const session = await requireCan("repair:write");
  const fail = (error: string): OpenRepairResult => ({ ok: false, error });

  const assetId = str(formData, "assetId");
  const issue = str(formData, "issue");
  if (!assetId || !issue) {
    return fail("Asset and issue description are required — fill in every marked field.");
  }

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) return fail("Asset not found.");

  const openTicket = await prisma.repairTicket.findFirst({
    where: { assetId, status: { not: "RESOLVED" } },
    select: { ticketNo: true },
  });
  if (openTicket) {
    return fail(`This asset already has an open repair ticket (${openTicket.ticketNo}).`);
  }

  // Concurrent ticket creation can compute the same next number; retry
  // with a fresh count on unique violation instead of failing the user.
  let ticket: Awaited<ReturnType<typeof prisma.repairTicket.create>> | null = null;
  for (let attempt = 0; attempt < 5 && !ticket; attempt++) {
    const count = await prisma.repairTicket.count();
    const year = generatedIdYear();
    const ticketNo = `RMA-${year}-${String(201 + count)}`;
    const rmaNumber = `RMA-${year}-${String(1000 + count)}`;
    try {
      ticket = await prisma.repairTicket.create({
        data: {
          ticketNo,
          rmaNumber,
          assetId,
          issue,
          status: "OPEN",
          vendorId: str(formData, "vendorId"),
          openedById: session.user.id,
          cost: str(formData, "cost") ? Number(str(formData, "cost")) : null,
          currency: str(formData, "currency") ?? "NGN",
        },
      });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== "P2002" || attempt === 4) throw error;
    }
  }
  if (!ticket) return fail("Could not generate a unique ticket number — please try again.");

  await prisma.asset.update({ where: { id: assetId }, data: { status: "Under Repair" } });

  await writeAudit({
    entityType: "RepairTicket",
    entityId: ticket.id,
    assetId,
    action: "REPAIR_OPENED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { ticketNo: ticket.ticketNo, issue, assetStatus: "Under Repair" },
  });

  revalidatePath("/repairs");
  revalidatePath("/assets");
  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function resolveRepair(formData: FormData): Promise<void> {
  const session = await requireCan("repair:write");
  const ticketId = str(formData, "ticketId");
  if (!ticketId) throw new Error("Missing ticket.");

  const ticket = await prisma.repairTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new Error("Ticket not found.");

  await prisma.repairTicket.update({
    where: { id: ticketId },
    data: { status: "RESOLVED", resolvedAt: new Date() },
  });

  const asset = await prisma.asset.findUnique({ where: { id: ticket.assetId } });
  await prisma.asset.update({
    where: { id: ticket.assetId },
    data: { status: asset?.custodianId ? "Assigned" : "In Stock" },
  });

  await writeAudit({
    entityType: "RepairTicket",
    entityId: ticketId,
    assetId: ticket.assetId,
    action: "REPAIR_RESOLVED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { status: ticket.status },
    after: { status: "RESOLVED", assetStatus: asset?.custodianId ? "Assigned" : "In Stock" },
  });

  revalidatePath("/repairs");
  revalidatePath("/assets");
  revalidatePath(`/assets/${ticket.assetId}`);
}

export async function checkoutLoaner(formData: FormData): Promise<void> {
  const session = await requireCan("repair:write");
  const assetId = str(formData, "assetId");
  const custodianId = str(formData, "custodianId");
  const dueDate = date(formData, "dueDate");
  if (!assetId || !custodianId || !dueDate) {
    throw new Error("Loaner, custodian and due date are required.");
  }

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) throw new Error("Asset not found.");
  if (asset.status !== "In Stock") throw new Error("Only in-stock assets can join the loaner pool.");

  await prisma.loanerCheckout.create({
    data: { assetId, custodianId, dueDate, status: "OUT" },
  });
  await prisma.asset.update({
    where: { id: assetId },
    data: { status: "Assigned", custodianId },
  });

  await writeAudit({
    entityType: "LoanerCheckout",
    entityId: assetId,
    assetId,
    action: "LOANER_CHECKED_OUT",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { custodianId, dueDate: dueDate.toISOString() },
  });

  revalidatePath("/repairs");
  revalidatePath("/assets");
}

export async function returnLoaner(formData: FormData): Promise<void> {
  const session = await requireCan("repair:write");
  const checkoutId = str(formData, "checkoutId");
  if (!checkoutId) throw new Error("Missing checkout.");

  const checkout = await prisma.loanerCheckout.findUnique({ where: { id: checkoutId } });
  if (!checkout) throw new Error("Checkout not found.");

  await prisma.loanerCheckout.update({
    where: { id: checkoutId },
    data: { returnedAt: new Date(), status: "RETURNED" },
  });
  await prisma.asset.update({
    where: { id: checkout.assetId },
    data: { status: "In Stock", custodianId: null },
  });

  await writeAudit({
    entityType: "LoanerCheckout",
    entityId: checkoutId,
    assetId: checkout.assetId,
    action: "LOANER_RETURNED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { status: "RETURNED" },
  });

  revalidatePath("/repairs");
  revalidatePath("/assets");
}
