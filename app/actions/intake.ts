"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { clientIp, requireCan } from "@/lib/guard";
import { writeAudit } from "@/lib/audit";
import { checkPoPrice } from "@/lib/po-price";
import { generatedIdYear } from "@/lib/id-year";

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

export type VendorResult = { ok: true } | { ok: false; error: string };

function readVendorFields(fd: FormData) {
  return {
    name: str(fd, "name"),
    contact: str(fd, "contact"),
    email: str(fd, "email")?.toLowerCase() ?? null,
    country: str(fd, "country"),
  };
}

async function validateVendorEmail(email: string, excludeVendorId?: string): Promise<string | null> {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Enter a valid vendor email address.";
  const existing = await prisma.vendor.findFirst({ where: { email } });
  if (existing && existing.id !== excludeVendorId) {
    return `Email ${email} is already used by vendor ${existing.name}.`;
  }
  return null;
}

export async function createVendor(formData: FormData): Promise<VendorResult> {
  const session = await requireCan("intake:write");
  const fail = (error: string): VendorResult => ({ ok: false, error });
  const f = readVendorFields(formData);
  if (!f.name) return fail("Vendor name is required.");
  if (f.email) {
    const emailError = await validateVendorEmail(f.email);
    if (emailError) return fail(emailError);
  }

  const existingName = await prisma.vendor.findFirst({
    where: { name: { equals: f.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (existingName) return fail(`A vendor named "${f.name}" already exists.`);

  const created = await prisma.vendor.create({
    data: {
      name: f.name,
      contact: f.contact,
      email: f.email,
      country: f.country,
    },
  });

  await writeAudit({
    entityType: "Vendor",
    entityId: created.id,
    action: "VENDOR_CREATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { name: created.name, email: created.email, contact: created.contact, country: created.country },
  });

  revalidatePath("/intake");
  return { ok: true };
}

export async function updateVendor(formData: FormData): Promise<VendorResult> {
  const session = await requireCan("intake:write");
  const fail = (error: string): VendorResult => ({ ok: false, error });
  const id = str(formData, "id");
  if (!id) return fail("Missing vendor.");
  const existing = await prisma.vendor.findUnique({ where: { id } });
  if (!existing) return fail("Vendor not found.");

  const f = readVendorFields(formData);
  if (!f.name) return fail("Vendor name is required.");
  if (f.email) {
    const emailError = await validateVendorEmail(f.email, id);
    if (emailError) return fail(emailError);
  }

  const duplicateName = await prisma.vendor.findFirst({
    where: { name: { equals: f.name, mode: "insensitive" }, NOT: { id } },
    select: { id: true },
  });
  if (duplicateName) return fail(`A vendor named "${f.name}" already exists.`);

  const updated = await prisma.vendor.update({
    where: { id },
    data: { name: f.name, contact: f.contact, email: f.email, country: f.country },
  });

  await writeAudit({
    entityType: "Vendor",
    entityId: id,
    action: "VENDOR_UPDATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { name: existing.name, email: existing.email, contact: existing.contact, country: existing.country },
    after: { name: updated.name, email: updated.email, contact: updated.contact, country: updated.country },
  });

  revalidatePath("/intake");
  return { ok: true };
}

export async function deleteVendor(formData: FormData): Promise<VendorResult> {
  const session = await requireCan("intake:write");
  const fail = (error: string): VendorResult => ({ ok: false, error });
  const id = str(formData, "id");
  if (!id) return fail("Missing vendor.");
  const existing = await prisma.vendor.findUnique({ where: { id } });
  if (!existing) return fail("Vendor not found.");

  const [poCount, repairCount] = await Promise.all([
    prisma.purchaseOrder.count({ where: { vendorId: id } }),
    prisma.repairTicket.count({ where: { vendorId: id } }),
  ]);
  if (poCount > 0 || repairCount > 0) {
    const parts = [];
    if (poCount > 0) parts.push(`${poCount} purchase order${poCount === 1 ? "" : "s"}`);
    if (repairCount > 0) parts.push(`${repairCount} repair ticket${repairCount === 1 ? "" : "s"}`);
    return fail(`${existing.name} can't be deleted because it is linked to ${parts.join(" and ")}. Remove or reassign those records first.`);
  }

  await prisma.vendor.delete({ where: { id } });
  await writeAudit({
    entityType: "Vendor",
    entityId: id,
    action: "VENDOR_DELETED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { name: existing.name, email: existing.email, contact: existing.contact, country: existing.country },
  });

  revalidatePath("/intake");
  return { ok: true };
}

export async function createPurchaseOrder(formData: FormData): Promise<void> {
  const session = await requireCan("intake:write");
  const vendorId = str(formData, "vendorId");
  if (!vendorId) throw new Error("Vendor is required.");

  const canFinance = session.can("finance:view");
  const year = generatedIdYear();

  // Concurrent PO creation can compute the same next number; retry with a
  // fresh count on unique violation instead of failing the user.
  let po: Awaited<ReturnType<typeof prisma.purchaseOrder.create>> | null = null;
  let poNumber = "";
  for (let attempt = 0; attempt < 5 && !po; attempt++) {
    const count = await prisma.purchaseOrder.count();
    poNumber = `PO-AMG-${year}-${String(count + 1).padStart(4, "0")}`;
    try {
      po = await prisma.purchaseOrder.create({
        data: {
          poNumber,
          vendorId,
          invoiceRef: str(formData, "invoiceRef"),
          currency: canFinance ? (str(formData, "currency") ?? "NGN") : "NGN",
          totalCost: canFinance ? Number(str(formData, "totalCost") ?? "0") : 0,
          purchaseDate: str(formData, "purchaseDate")
            ? new Date(str(formData, "purchaseDate")!)
            : new Date(),
          notes: str(formData, "notes"),
        },
      });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== "P2002" || attempt === 4) throw error;
    }
  }
  if (!po) throw new Error("Could not generate a unique PO number — please try again.");

  await writeAudit({
    entityType: "PurchaseOrder",
    entityId: po.id,
    action: "PO_CREATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { poNumber, vendorId, totalCost: po.totalCost, currency: po.currency },
  });

  revalidatePath("/intake");
  revalidatePath("/dashboard");
}

export type ReceiveStockResult = { ok: true } | { ok: false; error: string };

export async function receiveStock(formData: FormData): Promise<ReceiveStockResult> {
  const session = await requireCan("intake:write");
  const fail = (error: string): ReceiveStockResult => ({ ok: false, error });

  const assetId = str(formData, "assetId");
  if (!assetId) return fail("Missing asset.");

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) return fail("Asset not found.");
  if (asset.status !== "Ordered") return fail("Only ordered assets can be received into stock.");

  const canFinance = session.can("finance:view");
  const purchaseOrderId = str(formData, "purchaseOrderId") ?? asset.purchaseOrderId;
  const costRaw = canFinance ? str(formData, "acquisitionCost") : null;
  const cost = costRaw ? Number(costRaw) : asset.acquisitionCost;

  if (!purchaseOrderId) {
    return fail("Link a purchase order before receiving into stock — select a PO in this form.");
  }
  if (cost === null || !Number.isFinite(cost) || cost <= 0) {
    return fail("Acquisition cost is required — fill in the cost before receiving into stock.");
  }

  const purchaseDate = str(formData, "purchaseDate")
    ? new Date(str(formData, "purchaseDate")!)
    : asset.purchaseDate ?? new Date();
  const warrantyRaw = str(formData, "warrantyExpiry");
  const warrantyExpiry = warrantyRaw ? new Date(warrantyRaw) : asset.warrantyExpiry;
  if (!warrantyExpiry || Number.isNaN(warrantyExpiry.getTime())) {
    return fail("Warranty expiry date is required — fill in the date before receiving into stock.");
  }

  const currency = canFinance ? (str(formData, "currency") ?? asset.currency ?? "NGN") : asset.currency ?? "NGN";

  // Intake price gate: the cost being capitalised must reconcile with the PO.
  const priceCheck = await checkPoPrice(purchaseOrderId, assetId, cost, currency);
  if (!priceCheck) {
    return fail("That purchase order no longer exists — choose a different PO before receiving into stock.");
  }
  if (!priceCheck.ok) return fail(priceCheck.error);

  await prisma.asset.update({
    where: { id: assetId },
    data: {
      status: "In Stock",
      purchaseOrderId,
      acquisitionCost: cost,
      currency,
      purchaseDate,
      warrantyExpiry,
    },
  });

  await writeAudit({
    entityType: "Asset",
    entityId: assetId,
    assetId,
    action: "STOCK_RECEIVED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before: { status: asset.status, acquisitionCost: asset.acquisitionCost },
    after: { status: "In Stock", acquisitionCost: cost, purchaseOrderId },
  });

  revalidatePath("/intake");
  revalidatePath("/assets");
  revalidatePath("/dashboard");
  return { ok: true };
}
