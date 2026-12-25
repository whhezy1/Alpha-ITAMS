"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireCan, clientIp } from "@/lib/guard";
import { getSession } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { normalizeMacAddress } from "@/lib/asset-quality";
import { checkPoPrice } from "@/lib/po-price";
import { generatedIdYear } from "@/lib/id-year";

function str(fd: FormData, key: string): string | null {
  const v = fd.get(key);
  if (typeof v !== "string" || v.trim() === "") return null;
  return v.trim();
}

function num(fd: FormData, key: string): number | null {
  const v = str(fd, key);
  if (v === null) return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function date(fd: FormData, key: string): Date | null {
  const v = str(fd, key);
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Assignment pickers submit one `custodianId` field whose value is either an
 * account user's id or `ext:<externalUserId>` for a backend-created external
 * holder. Parse into the mutually-exclusive pair stored on the asset.
 */
function parseHolder(value: string | null): {
  custodianId: string | null;
  externalCustodianId: string | null;
} {
  if (!value || value === "none") return { custodianId: null, externalCustodianId: null };
  if (value.startsWith("ext:")) {
    return { custodianId: null, externalCustodianId: value.slice(4) || null };
  }
  return { custodianId: value, externalCustodianId: null };
}

const ALLOWED: Record<string, string[]> = {
  Ordered: ["In Stock"],
  // No direct lifecycle assignment from stock: custodians are assigned only
  // through a signed handover (createHandover + signHandover).
  "In Stock": ["Retired/Disposed"],
  Assigned: ["Under Repair", "Missing/Lost", "In Stock", "Retired/Disposed"],
  "Under Repair": ["Assigned", "In Stock", "Missing/Lost"],
  "Missing/Lost": ["In Stock", "Retired/Disposed"],
  "Retired/Disposed": [],
};

async function nextTag(): Promise<string> {
  const year = generatedIdYear();
  const prefix = `AMG-IT-${year}-`;
  const last = await prisma.asset.findFirst({
    where: { tag: { startsWith: prefix } },
    orderBy: { tag: "desc" },
    select: { tag: true },
  });
  const n = last ? Number(last.tag.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, "0")}`;
}

export type CreateAssetResult = { ok: true } | { ok: false; error: string };

/**
 * Registers an asset. Validation failures return `{ ok: false, error }` so
 * the dialog can toast the exact field (thrown messages are redacted in
 * production). Success still ends in redirect() to the new asset page —
 * the NEXT_REDIRECT "error" the client treats as success.
 */
export async function createAsset(formData: FormData): Promise<CreateAssetResult> {
  const fail = (error: string): CreateAssetResult => ({ ok: false, error });
  const session = await getSession();
  if (!session) return fail("Please sign in again — your session has expired.");
  if (!session.role.permissions.includes("asset:write")) {
    return fail("Not authorized: requires asset:write — your role cannot register assets.");
  }

  const name = str(formData, "name");
  const categoryId = str(formData, "categoryId");
  const siteId = str(formData, "siteId");
  if (!name || !categoryId || !siteId) {
    return fail("Name, category and site are required — fill in every marked field before registering.");
  }

  const site = await prisma.site.findUnique({ where: { id: siteId } });
  if (!site) return fail("Unknown site — choose a site from the list.");

  const category = await prisma.assetCategory.findUnique({ where: { id: categoryId } });
  if (!category) return fail("Unknown category — choose a category from the list.");

  const software = category.kind === "SOFTWARE";
  const holder = parseHolder(str(formData, "custodianId"));
  if (holder.externalCustodianId) {
    const ext = await prisma.externalUser.findUnique({ where: { id: holder.externalCustodianId } });
    if (!ext?.active) return fail("Unknown or inactive external user — choose a custodian from the list.");
  } else if (holder.custodianId) {
    const holderUser = await prisma.user.findUnique({ where: { id: holder.custodianId } });
    if (!holderUser) return fail("Unknown custodian — choose a custodian from the list.");
  }
  const canFinance = session.can("finance:view");
  const cost = canFinance ? num(formData, "acquisitionCost") : null;
  const seats = num(formData, "seats");

  // Must-fill registration details (mirrored by `required` in the form and
  // the footer info line). Cost only applies to finance-permitted creators —
  // other roles never see the field and cost stays null for them.
  const manufacturer = str(formData, "manufacturer");
  if (!manufacturer) {
    return fail("Manufacturer is required — fill in the manufacturer before registering.");
  }
  if (canFinance && (cost === null || cost <= 0)) {
    return fail("Acquisition cost is required — fill in the cost before registering.");
  }
  const purchaseDate = date(formData, "purchaseDate");
  if (!purchaseDate) {
    return fail("Purchase date is required — fill in the date before registering.");
  }

  const serial = str(formData, "serial");
  if (serial) {
    const clash = await prisma.asset.findFirst({ where: { serial }, select: { tag: true } });
    if (clash) return fail(`Serial “${serial}” already belongs to ${clash.tag}.`);
  }

  // Concurrent registrations can compute the same next tag; retry with a
  // freshly computed tag on unique violation instead of failing the user.
  let asset: Awaited<ReturnType<typeof prisma.asset.create>> | null = null;
  for (let attempt = 0; attempt < 5 && !asset; attempt++) {
    try {
      asset = await prisma.asset.create({
        data: {
          tag: await nextTag(),
          name,
          assetType: software ? "SOFTWARE" : "HARDWARE",
          categoryId,
          manufacturer,
          model: str(formData, "model"),
          serial,
      macAddress: str(formData, "macAddress"),
      imei: str(formData, "imei"),
      status: str(formData, "status") ?? (software ? "In Stock" : "In Stock"),
      condition: str(formData, "condition") ?? "Excellent",
      countryId: site.countryId,
      businessUnitId: site.businessUnitId,
      siteId,
      custodianId: holder.custodianId,
      externalCustodianId: holder.externalCustodianId,
      acquisitionCost: cost,
      currency: canFinance ? (str(formData, "currency") ?? "NGN") : "NGN",
      purchaseDate,
      warrantyExpiry: date(formData, "warrantyExpiry"),
      seats: software ? (seats ?? 1) : null,
      assignedSeats: software ? 0 : null,
      renewalDate: software ? date(formData, "renewalDate") : null,
      unitCost: software ? cost : null,
      notes: str(formData, "notes"),
        },
      });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== "P2002" || attempt === 4) throw error;
    }
  }
  if (!asset) return fail("Could not generate a unique asset tag — please try again.");

  await writeAudit({
    entityType: "Asset",
    entityId: asset.id,
    assetId: asset.id,
    action: "CREATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    after: { tag: asset.tag, name: asset.name, status: asset.status },
  });

  revalidatePath("/assets");
  revalidatePath("/dashboard");
  redirect(`/assets/${asset.id}`);
}

export type TransitionResult = { ok: true } | { ok: false; error: string };

export async function transitionAsset(formData: FormData): Promise<TransitionResult> {
  const fail = (error: string): TransitionResult => ({ ok: false, error });
  const session = await getSession();
  if (!session) return fail("Please sign in again — your session has expired.");
  if (!session.role.permissions.includes("asset:write")) {
    return fail("Not authorized: requires asset:write — your role cannot change asset status.");
  }

  const assetId = str(formData, "assetId");
  const toStatus = str(formData, "toStatus");
  if (!assetId || !toStatus) return fail("Missing asset or target state.");

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) return fail("Asset not found.");

  const allowed = ALLOWED[asset.status] ?? [];
  if (!allowed.includes(toStatus)) {
    return fail(`Illegal transition ${asset.status} → ${toStatus}.`);
  }

  if (toStatus === "Assigned" && !str(formData, "custodianId") && !asset.custodianId && !asset.externalCustodianId) {
    return fail("A named custodian is required before assignment — choose a custodian first.");
  }

  if (toStatus === "Assigned") {
    const pendingHandover = await prisma.custodyRecord.findFirst({
      where: { assetId, status: "PENDING" },
      select: { id: true },
    });
    if (pendingHandover) {
      return fail("This asset already has a handover awaiting signature — sign it from Custody & Handover instead of assigning here.");
    }
  }

  if (toStatus === "In Stock" && asset.status === "Ordered") {
    if (!asset.acquisitionCost || !asset.purchaseOrderId) {
      return fail("Ordered assets need a purchase order and acquisition cost before stock intake — complete it in Procurement Intake.");
    }
    // Same price gate as the Intake form, so the asset profile can't be used to
    // receive an asset whose cost doesn't match the linked purchase order.
    const priceCheck = await checkPoPrice(asset.purchaseOrderId, asset.id, asset.acquisitionCost, asset.currency ?? "NGN");
    if (priceCheck && !priceCheck.ok) return fail(priceCheck.error);
  }

  if (toStatus === "Retired/Disposed") {
    const disposal = await prisma.disposalRequest.findFirst({
      where: {
        assetId,
        status: "COMPLETED",
        OR: [{ signatureData: { not: null } }, { certificateName: { not: null } }],
      },
    });
    if (!disposal) {
      return fail("Head of IT approval and a signed disposal completion are required before retirement.");
    }
  }

  const before = { status: asset.status, custodianId: asset.custodianId, externalCustodianId: asset.externalCustodianId };
  const holderRaw = str(formData, "custodianId");
  const parsedHolder = parseHolder(holderRaw);
  const custodianId =
    toStatus === "Assigned" ? (holderRaw ? parsedHolder.custodianId : asset.custodianId) : asset.custodianId;
  const externalCustodianId =
    toStatus === "Assigned"
      ? holderRaw
        ? parsedHolder.externalCustodianId
        : asset.externalCustodianId
      : asset.externalCustodianId;
  let holderName: string | null = null;
  if (toStatus === "Assigned" && holderRaw) {
    if (parsedHolder.externalCustodianId) {
      const ext = await prisma.externalUser.findUnique({
        where: { id: parsedHolder.externalCustodianId },
      });
      if (!ext?.active) return fail("Unknown or inactive external user — choose a custodian from the list.");
      holderName = `${ext.firstName} ${ext.lastName}`.trim();
    } else if (parsedHolder.custodianId) {
      const holderUser = await prisma.user.findUnique({ where: { id: parsedHolder.custodianId } });
      if (!holderUser) return fail("Unknown custodian — choose a custodian from the list.");
      holderName = holderUser.name;
    }
  }

  const condition = str(formData, "condition") ?? asset.condition;

  // Returning to stock supersedes any handover still awaiting signature:
  // expire it so it can't block (or later resurrect) assignment.
  const cancelled =
    toStatus === "In Stock"
      ? await prisma.custodyRecord.updateMany({
          where: { assetId, status: "PENDING" },
          data: { status: "CANCELLED" },
        })
      : { count: 0 };

  const updated = await prisma.asset.update({
    where: { id: assetId },
    data: {
      status: toStatus,
      custodianId: toStatus === "In Stock" ? null : custodianId,
      externalCustodianId: toStatus === "In Stock" ? null : externalCustodianId,
      condition,
    },
  });

  if (toStatus === "In Stock" && asset.status === "Assigned") {
    // Mirror the custody-page return so lifecycle returns leave the same
    // signed RETURN record in the chain of custody.
    await prisma.custodyRecord.create({
      data: {
        assetId,
        fromUserId: asset.custodianId,
        toUserId: session.user.id,
        holderName: session.user.name,
        type: "RETURN",
        status: "SIGNED",
        signedById: session.user.id,
        notes: `Returned to IT stock via lifecycle move. Condition graded: ${condition}.`,
        signedAt: new Date(),
      },
    });
  }

  if (toStatus === "Assigned" && (custodianId || externalCustodianId)) {
    await prisma.custodyRecord.create({
      data: {
        assetId,
        fromUserId: session.user.id,
        toUserId: custodianId,
        externalUserId: externalCustodianId,
        holderName,
        type: asset.custodianId || asset.externalCustodianId ? "TRANSFER" : "HANDOVER",
        status: "PENDING",
        notes: str(formData, "note") ?? "Handover created from lifecycle action.",
      },
    });
  }

  await writeAudit({
    entityType: "Asset",
    entityId: assetId,
    assetId,
    action: "STATUS_CHANGED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before,
    after: {
      status: updated.status,
      custodianId: updated.custodianId,
      externalCustodianId: updated.externalCustodianId,
      ...(cancelled.count > 0 ? { cancelledPendingHandovers: cancelled.count } : {}),
    },
  });

  revalidatePath("/assets");
  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
  revalidatePath("/custody");
  return { ok: true };
}

export type AssetUpdateResult = { ok: true } | { ok: false; error: string };

/**
 * Shared asset-detail editor behind both the main web asset profile
 * (updateAsset, void/throwing) and the backend Assets checker on /api-docs
 * (returns a result object the client can display). Fields absent from the
 * FormData keep their current values, so the existing profile form keeps
 * working unchanged. Status is deliberately not editable here — lifecycle
 * moves go through transitionAsset with its guards. Writes in one place:
 * the Asset row, an ASSET_UPDATED audit entry, and revalidation of every
 * surface that shows the asset (registry, profile, dashboard, backend page).
 */
export async function updateAssetDetails(formData: FormData): Promise<AssetUpdateResult> {
  const fail = (error: string): AssetUpdateResult => ({ ok: false, error });
  const session = await getSession();
  if (!session) return fail("Please sign in again — your session has expired.");
  if (!session.role.permissions.includes("asset:write")) {
    return fail("Not authorized: requires asset:write — your role cannot edit assets.");
  }

  const assetId = str(formData, "assetId");
  if (!assetId) return fail("Missing asset.");
  const present = (key: string) => formData.get(key) !== null;

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    include: { category: true },
  });
  if (!asset) return fail("Asset not found.");

  const name = present("name") ? str(formData, "name") ?? asset.name : asset.name;

  let categoryId = asset.categoryId;
  let categoryKind = asset.category.kind;
  if (present("categoryId")) {
    const requested = str(formData, "categoryId");
    if (requested) {
      const category = await prisma.assetCategory.findUnique({ where: { id: requested } });
      if (!category) return fail("Unknown category.");
      categoryId = category.id;
      categoryKind = category.kind;
    }
  }
  const software = categoryKind === "SOFTWARE";

  let siteId = asset.siteId;
  let countryId = asset.countryId;
  let businessUnitId = asset.businessUnitId;
  if (present("siteId")) {
    const requested = str(formData, "siteId");
    if (requested) {
      const site = await prisma.site.findUnique({ where: { id: requested } });
      if (!site) return fail("Unknown site.");
      siteId = site.id;
      countryId = site.countryId;
      businessUnitId = site.businessUnitId;
    }
  }

  let custodianId: string | null = asset.custodianId;
  let externalCustodianId: string | null = asset.externalCustodianId;
  if (present("custodianId")) {
    const parsed = parseHolder(str(formData, "custodianId"));
    custodianId = parsed.custodianId;
    externalCustodianId = parsed.externalCustodianId;
    if (parsed.externalCustodianId) {
      const ext = await prisma.externalUser.findUnique({
        where: { id: parsed.externalCustodianId },
      });
      if (!ext?.active) return fail("Unknown or inactive external user.");
    } else if (parsed.custodianId) {
      const user = await prisma.user.findUnique({ where: { id: parsed.custodianId } });
      if (!user) return fail("Unknown custodian.");
    }
  }

  const serial = present("serial") ? str(formData, "serial") : asset.serial;
  if (serial) {
    const clash = await prisma.asset.findFirst({
      where: { serial, id: { not: assetId } },
      select: { tag: true },
    });
    if (clash) return fail(`Serial “${serial}” already belongs to ${clash.tag}.`);
  }

  let macAddress: string | null = present("macAddress") ? str(formData, "macAddress") : asset.macAddress;
  if (macAddress) {
    const normalized = normalizeMacAddress(macAddress);
    if (!normalized) {
      return fail("MAC address must look like AA:BB:CC:DD:EE:FF.");
    }
    macAddress = normalized;
  }

  const imei = present("imei") ? str(formData, "imei") : asset.imei;
  if (imei && !/^\d{15}$/.test(imei.replace(/\s/g, ""))) {
    return fail("IMEI must be exactly 15 digits.");
  }

  let condition = asset.condition;
  if (present("condition")) {
    const requested = str(formData, "condition");
    if (requested) {
      if (!CONDITION_VALUES.includes(requested)) return fail("Unknown condition.");
      condition = requested;
    }
  }

  const purchaseDate = present("purchaseDate") ? date(formData, "purchaseDate") : asset.purchaseDate;
  const warrantyExpiry = present("warrantyExpiry")
    ? date(formData, "warrantyExpiry")
    : asset.warrantyExpiry;
  if (purchaseDate && warrantyExpiry && warrantyExpiry < purchaseDate) {
    return fail("Warranty expiry is before the purchase date.");
  }

  let acquisitionCost: number | null = asset.acquisitionCost;
  if (present("acquisitionCost")) {
    const raw = str(formData, "acquisitionCost");
    if (!raw) {
      acquisitionCost = null;
    } else {
      const parsed = num(formData, "acquisitionCost");
      if (parsed === null || parsed < 0) return fail("Acquisition cost must be a number (0 or more).");
      acquisitionCost = parsed;
    }
  }
  const currency = present("currency")
    ? (str(formData, "currency") ?? asset.currency)?.toUpperCase() ?? asset.currency
    : asset.currency;

  const seats = software
    ? present("seats")
      ? (() => {
          const parsed = num(formData, "seats");
          return parsed === null ? asset.seats : Math.trunc(parsed);
        })()
      : asset.seats
    : null;
  const renewalDate = software
    ? present("renewalDate")
      ? date(formData, "renewalDate")
      : asset.renewalDate
    : null;

  const before = {
    name: asset.name,
    categoryId: asset.categoryId,
    manufacturer: asset.manufacturer,
    model: asset.model,
    serial: asset.serial,
    macAddress: asset.macAddress,
    imei: asset.imei,
    condition: asset.condition,
    siteId: asset.siteId,
    custodianId: asset.custodianId,
    externalCustodianId: asset.externalCustodianId,
    purchaseDate: asset.purchaseDate?.toISOString() ?? null,
    warrantyExpiry: asset.warrantyExpiry?.toISOString() ?? null,
    acquisitionCost: asset.acquisitionCost,
    currency: asset.currency,
    seats: asset.seats,
    renewalDate: asset.renewalDate?.toISOString() ?? null,
    notes: asset.notes,
  };

  const updated = await prisma.asset.update({
    where: { id: assetId },
    data: {
      name,
      assetType: software ? "SOFTWARE" : "HARDWARE",
      categoryId,
      manufacturer: present("manufacturer") ? str(formData, "manufacturer") : asset.manufacturer,
      model: present("model") ? str(formData, "model") : asset.model,
      serial,
      macAddress,
      imei,
      condition,
      siteId,
      countryId,
      businessUnitId,
      custodianId,
      externalCustodianId,
      purchaseDate,
      warrantyExpiry,
      acquisitionCost,
      currency,
      seats,
      assignedSeats: software ? (asset.assignedSeats ?? 0) : null,
      renewalDate,
      unitCost: software ? acquisitionCost : null,
      notes: present("notes") ? str(formData, "notes") : asset.notes,
    },
  });

  await writeAudit({
    entityType: "Asset",
    entityId: assetId,
    assetId,
    action: "ASSET_UPDATED",
    actorId: session.user.id,
    actorName: session.user.name,
    ip: await clientIp(),
    before,
    after: {
      name: updated.name,
      categoryId: updated.categoryId,
      manufacturer: updated.manufacturer,
      model: updated.model,
      serial: updated.serial,
      macAddress: updated.macAddress,
      imei: updated.imei,
      condition: updated.condition,
      siteId: updated.siteId,
      custodianId: updated.custodianId,
      externalCustodianId: updated.externalCustodianId,
      purchaseDate: updated.purchaseDate?.toISOString() ?? null,
      warrantyExpiry: updated.warrantyExpiry?.toISOString() ?? null,
      acquisitionCost: updated.acquisitionCost,
      currency: updated.currency,
      seats: updated.seats,
      renewalDate: updated.renewalDate?.toISOString() ?? null,
      notes: updated.notes,
      tag: updated.tag,
      source: "/api-docs backend checker",
    },
  });

  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/assets");
  revalidatePath("/dashboard");
  revalidatePath("/api-docs");
  return { ok: true };
}

export async function updateAsset(formData: FormData): Promise<void> {
  const result = await updateAssetDetails(formData);
  if (!result.ok) throw new Error(result.error);
}

export type ImportRow = {
  name: string;
  category: string;
  site: string;
  manufacturer?: string;
  model?: string;
  serial?: string;
  macAddress?: string;
  imei?: string;
  status?: string;
  condition?: string;
  custodian?: string;
  purchaseDate?: string;
  warrantyExpiry?: string;
  cost?: string;
  currency?: string;
  seats?: string;
  renewalDate?: string;
  notes?: string;
};

export type ImportResult = {
  ok: boolean;
  imported: number;
  skipped: number;
  errors: string[];
};

const STATUS_VALUES = [
  "Ordered",
  "In Stock",
  "Assigned",
  "Under Repair",
  "Missing/Lost",
  "Retired/Disposed",
];

const CONDITION_VALUES = ["Excellent", "Good", "Fair", "Poor"];

function pick(value: string | undefined, allowed: string[], fallback: string): string {
  if (!value) return fallback;
  const match = allowed.find((candidate) => candidate.toLowerCase() === value.trim().toLowerCase());
  return match ?? fallback;
}

function parseDateValue(value: string | undefined): Date | null {
  if (!value) return null;
  const cleaned = value.trim();
  if (!cleaned) return null;
  const parsed = new Date(cleaned);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseNumberValue(value: string | undefined): number | null {
  if (!value) return null;
  const cleaned = value.replace(/[^0-9.-]/g, "");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Bulk-create assets from a parsed CSV. Every row is validated against the
 * seeded categories, sites and custodians, so bad rows are reported instead of
 * silently creating orphan records.
 */
export async function importAssets(rows: ImportRow[]): Promise<ImportResult> {
  const session = await requireCan("asset:write");
  const errors: string[] = [];

  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, imported: 0, skipped: 0, errors: ["No rows to import."] };
  }
  if (rows.length > 2000) {
    return {
      ok: false,
      imported: 0,
      skipped: rows.length,
      errors: ["Import at most 2,000 rows at a time."],
    };
  }

  const [categories, sites, users, externalUsers] = await Promise.all([
    prisma.assetCategory.findMany(),
    prisma.site.findMany({ include: { country: true } }),
    prisma.user.findMany({ select: { id: true, name: true, email: true } }),
    prisma.externalUser.findMany({
      where: { active: true },
      select: { id: true, firstName: true, lastName: true, email: true },
    }),
  ]);

  const categoryByName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]));
  const siteByName = new Map<string, (typeof sites)[number]>();
  sites.forEach((site) => {
    siteByName.set(site.name.trim().toLowerCase(), site);
    siteByName.set(`${site.name.trim().toLowerCase()} · ${site.country.code.toLowerCase()}`, site);
  });
  const userByKey = new Map<string, (typeof users)[number]>();
  users.forEach((user) => {
    userByKey.set(user.email.trim().toLowerCase(), user);
    userByKey.set(user.name.trim().toLowerCase(), user);
  });
  const externalByKey = new Map<string, (typeof externalUsers)[number]>();
  externalUsers.forEach((ext) => {
    externalByKey.set(ext.email.trim().toLowerCase(), ext);
    externalByKey.set(`${ext.firstName} ${ext.lastName}`.trim().toLowerCase(), ext);
  });

  const year = generatedIdYear();
  const prefix = `AMG-IT-${year}-`;
  const last = await prisma.asset.findFirst({
    where: { tag: { startsWith: prefix } },
    orderBy: { tag: "desc" },
    select: { tag: true },
  });
  let counter = last ? Number(last.tag.slice(prefix.length)) + 1 : 1;
  if (!Number.isFinite(counter) || counter < 1) counter = 1;

  const canFinance = session.can("finance:view");
  let imported = 0;

  // Serial clashes (against the database and within the file itself) are
  // reported per-row instead of silently creating duplicate assets.
  const existingSerials = await prisma.asset.findMany({
    where: { serial: { not: null } },
    select: { serial: true, tag: true },
  });
  const serialOwner = new Map<string, string>();
  for (const s of existingSerials) if (s.serial) serialOwner.set(s.serial, s.tag);

  for (const [index, row] of rows.entries()) {
    const line = index + 2; // header is row 1 in the file
    try {
      const name = (row.name ?? "").trim();
      const categoryName = (row.category ?? "").trim();
      const siteName = (row.site ?? "").trim();

      if (!name) throw new Error("Name is required.");
      const category = categoryByName.get(categoryName.toLowerCase());
      if (!category) throw new Error(`Unknown category “${categoryName}”.`);
      const site = siteByName.get(siteName.toLowerCase());
      if (!site) throw new Error(`Unknown site “${siteName}”.`);

      let custodianId: string | null = null;
      let externalCustodianId: string | null = null;
      const custodianKey = (row.custodian ?? "").trim().toLowerCase();
      if (custodianKey) {
        const user = userByKey.get(custodianKey);
        const ext = user ? null : externalByKey.get(custodianKey);
        if (!user && !ext) throw new Error(`Unknown custodian “${row.custodian}”.`);
        if (user) custodianId = user.id;
        if (ext) externalCustodianId = ext.id;
      }

      const software = category.kind === "SOFTWARE";
      const statusInput =
        row.status?.trim().toLowerCase() === "available" ? "In Stock" : row.status;
      const status = pick(statusInput, STATUS_VALUES, "In Stock");
      if (status === "Assigned" && !custodianId && !externalCustodianId) {
        throw new Error("Custodian email is required when Status is Assigned.");
      }
      const condition = pick(row.condition, CONDITION_VALUES, "Excellent");
      const cost = canFinance ? parseNumberValue(row.cost) : null;
      const seats = parseNumberValue(row.seats);
      const rowSerial = row.serial?.trim() || null;
      if (rowSerial) {
        const owner = serialOwner.get(rowSerial);
        if (owner) throw new Error(`Serial “${rowSerial}” already belongs to ${owner}.`);
      }
      const tag = `${prefix}${String(counter).padStart(4, "0")}`;
      counter += 1;

      const asset = await prisma.asset.create({
        data: {
          tag,
          name,
          assetType: software ? "SOFTWARE" : "HARDWARE",
          categoryId: category.id,
          manufacturer: row.manufacturer?.trim() || null,
          model: row.model?.trim() || null,
          serial: row.serial?.trim() || null,
          macAddress: row.macAddress?.trim() || null,
          imei: row.imei?.trim() || null,
          status,
          condition,
          countryId: site.countryId,
          businessUnitId: site.businessUnitId,
          siteId: site.id,
          custodianId: status === "Assigned" ? custodianId : null,
          externalCustodianId: status === "Assigned" ? externalCustodianId : null,
          acquisitionCost: cost,
          currency: canFinance
            ? row.currency?.trim().toUpperCase() || "NGN"
            : "NGN",
          purchaseDate: parseDateValue(row.purchaseDate) ?? new Date(),
          warrantyExpiry: parseDateValue(row.warrantyExpiry),
          seats: software ? Math.trunc(seats ?? 1) : null,
          assignedSeats: software ? 0 : null,
          renewalDate: software ? parseDateValue(row.renewalDate) : null,
          unitCost: software ? cost : null,
          notes: row.notes?.trim() || null,
        },
      });

      await writeAudit({
        entityType: "Asset",
        entityId: asset.id,
        assetId: asset.id,
        action: "IMPORTED",
        actorId: session.user.id,
        actorName: session.user.name,
        ip: await clientIp(),
        after: { tag: asset.tag, name: asset.name, status: asset.status, source: "CSV import" },
      });

      if (rowSerial) serialOwner.set(rowSerial, asset.tag);
      imported += 1;
    } catch (error) {
      errors.push(`Row ${line}: ${error instanceof Error ? error.message : "could not import."}`);
    }
  }

  revalidatePath("/assets");
  revalidatePath("/dashboard");
  revalidatePath("/intake");

  return {
    ok: imported > 0,
    imported,
    skipped: errors.length,
    errors,
  };
}
