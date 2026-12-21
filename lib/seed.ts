import { prisma } from "./db";
import { hashPassword } from "./password";
import { SIGN_IN_ROLES } from "./rbac";

let seedPromise: Promise<void> | null = null;

const DAY = 86400000;

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY);
}

function pick<T>(arr: T[], i: number): T {
  return arr[Math.abs(i) % arr.length];
}


type Tpl = {
  name: string;
  categoryId: string;
  manufacturer: string;
  model: string;
  assetType: "HARDWARE" | "SOFTWARE";
  count: number;
  unitCost: number;
  currency: string;
  serialPrefix: string;
};

export async function ensureSeed(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = doSeed()
    .then(() => ensureBootstrapAndCleanup())
    .catch((err) => {
      seedPromise = null;
      throw err;
    });
  return seedPromise;
}

/**
 * Bootstrap Super Admin — the single initial account. Created from env vars
 * (ADMIN_EMAIL / ADMIN_NAME / ADMIN_PASSWORD) so no demo credentials ship in
 * code. Outside production a local fallback password keeps `next dev` usable.
 * Not memoised: the login route calls it directly.
 */
export const BOOTSTRAP_ADMIN_ID = "u_admin";

export function bootstrapAdminEmail(): string {
  return process.env.ADMIN_EMAIL?.trim().toLowerCase() || "admin@alphamead.com";
}

export function bootstrapAdminName(): string {
  return process.env.ADMIN_NAME?.trim() || "Super Admin";
}

function bootstrapAdminPassword(): string {
  const fromEnv = process.env.ADMIN_PASSWORD;
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV !== "production") return "demo1234";
  throw new Error(
    "ADMIN_PASSWORD env var is required to create the bootstrap Super Admin in production.",
  );
}

export async function ensureBootstrapAdmin(): Promise<void> {
  // Fast path (every cold start): when the bootstrap account already exists
  // with a password this is two reads and zero writes — scale-to-zero Supabase
  // instances must not pay a write on every boot.
  const existing = await prisma.user.findUnique({
    where: { id: BOOTSTRAP_ADMIN_ID },
    select: { id: true },
  });
  if (existing) {
    const rows = await prisma.$queryRaw<{ passwordHash: string | null }[]>`
      SELECT "passwordHash" FROM "User" WHERE "id" = ${BOOTSTRAP_ADMIN_ID} LIMIT 1
    `;
    if (rows[0]?.passwordHash) return;
    await prisma.$executeRaw`
      UPDATE "User" SET "passwordHash" = ${hashPassword(bootstrapAdminPassword())} WHERE "id" = ${BOOTSTRAP_ADMIN_ID}
    `;
    return;
  }
  await prisma.user.upsert({
    where: { id: BOOTSTRAP_ADMIN_ID },
    update: {},
    create: {
      id: BOOTSTRAP_ADMIN_ID,
      name: bootstrapAdminName(),
      email: bootstrapAdminEmail(),
      role: "super_admin",
      title: "Super Admin — full console",
      avatarHue: 150,
      siteId: "site_hq",
      countryId: "c_ng",
      businessUnitId: "bu_fm",
    },
  });
  const rows = await prisma.$queryRaw<{ passwordHash: string | null }[]>`
    SELECT "passwordHash" FROM "User" WHERE "id" = ${BOOTSTRAP_ADMIN_ID} LIMIT 1
  `;
  if (!rows[0]?.passwordHash) {
    await prisma.$executeRaw`
      UPDATE "User" SET "passwordHash" = ${hashPassword(bootstrapAdminPassword())} WHERE "id" = ${BOOTSTRAP_ADMIN_ID}
    `;
  }
}

const DEMO_USER_IDS = [
  "u_demo",
  "u_manager",
  "u_engineer",
  "u_sitelead",
  "u_finance",
  "u_custodian",
  "u_auditor",
  "u_external",
  "u_intern",
  "u_gradtrainee",
];

/**
 * One-way cleanup for databases seeded before the admin-only model: removes
 * every seeded demo account (dependency-safe order — custody/repair/audit
 * dependants first, asset custodians nulled, audit actor references scrubbed
 * but history kept) and migrates any remaining legacy role to IT Manager.
 * Backend-created accounts (cuid ids) are never purged. Safe to run on every
 * boot: with no demo users left it is a handful of no-op queries.
 */
async function ensureBootstrapAndCleanup(): Promise<void> {
  await ensureBootstrapAdmin();

  // Sample external holders for pre-existing databases (one-time): created
  // only when missing; a few admin-held assets then move to the Finance head
  // so external assignment is demonstrable without manual data entry.
  const financeHeadBefore = await prisma.externalUser.findUnique({
    where: { id: "ext_finance_head" },
    select: { id: true },
  });
  const procurementBefore = await prisma.externalUser.findUnique({
    where: { id: "ext_procurement" },
    select: { id: true },
  });
  // Read-only fast path after first boot: skip both upserts when present so
  // cold instances perform no writes here.
  if (!financeHeadBefore) {
    await prisma.externalUser.upsert({
      where: { id: "ext_finance_head" },
      update: {},
      create: {
        id: "ext_finance_head",
        firstName: "Funke",
        lastName: "Adeyemi",
        email: "funke.adeyemi@alphamead.com",
        department: "Finance",
        gender: "Female",
        jobTitle: "Head of Finance",
      },
    });
  }
  if (!procurementBefore) {
    await prisma.externalUser.upsert({
      where: { id: "ext_procurement" },
      update: {},
      create: {
        id: "ext_procurement",
        firstName: "Ibrahim",
        lastName: "Musa",
        email: "ibrahim.musa@alphamead.com",
        department: "Procurement & Supply Chain",
        gender: "Male",
        jobTitle: "Procurement Officer",
      },
    });
  }
  if (!financeHeadBefore) {
    const three = await prisma.asset.findMany({
      where: { status: "Assigned", custodianId: BOOTSTRAP_ADMIN_ID, externalCustodianId: null },
      take: 3,
      select: { id: true },
    });
    for (const a of three) {
      await prisma.asset.update({
        where: { id: a.id },
        data: { custodianId: null, externalCustodianId: "ext_finance_head" },
      });
    }
  }

  const found = await prisma.user.findMany({
    where: { OR: [{ id: { in: DEMO_USER_IDS } }, { id: { startsWith: "u_staff_" } }] },
    select: { id: true },
  });
  const purgeIds = found.map((u) => u.id).filter((id) => id !== BOOTSTRAP_ADMIN_ID);

  if (purgeIds.length > 0) {
    await prisma.asset.updateMany({
      where: { custodianId: { in: purgeIds } },
      data: { custodianId: null },
    });
    await prisma.licenseAssignment.deleteMany({ where: { userId: { in: purgeIds } } });
    await prisma.custodyRecord.deleteMany({
      where: {
        OR: [
          { toUserId: { in: purgeIds } },
          { fromUserId: { in: purgeIds } },
          { signedById: { in: purgeIds } },
        ],
      },
    });
    await prisma.loanerCheckout.deleteMany({ where: { custodianId: { in: purgeIds } } });
    await prisma.repairTicket.deleteMany({ where: { openedById: { in: purgeIds } } });
    const purgeCounts = await prisma.cycleCount.findMany({
      where: { auditorId: { in: purgeIds } },
      select: { id: true },
    });
    const purgeCountIds = purgeCounts.map((c) => c.id);
    if (purgeCountIds.length > 0) {
      await prisma.auditScan.deleteMany({ where: { cycleCountId: { in: purgeCountIds } } });
      await prisma.variance.deleteMany({ where: { cycleCountId: { in: purgeCountIds } } });
      await prisma.cycleCount.deleteMany({ where: { id: { in: purgeCountIds } } });
    }
    await prisma.auditScan.deleteMany({ where: { scannedById: { in: purgeIds } } });
    await prisma.disposalRequest.deleteMany({
      where: {
        OR: [
          { requestedById: { in: purgeIds } },
          { itApprovedById: { in: purgeIds } },
          { financeApprovedById: { in: purgeIds } },
        ],
      },
    });
    await prisma.auditLog.updateMany({
      where: { actorId: { in: purgeIds } },
      data: { actorId: null },
    });
    await prisma.user.deleteMany({ where: { id: { in: purgeIds } } });
  }

  // Existence checks first: on current databases these counts are zero and
  // the updateMany writes are skipped entirely (read-only cold starts).
  // Sign-in roles are the current set (leadership + read-only Internal
  // Control). Anything else is a legacy role and migrates to IT Manager —
  // the list must track SIGN_IN_ROLES or Internal Control accounts would be
  // silently promoted to Manager on the next sign-in.
  const legacyRoleCount = await prisma.user.count({
    where: { role: { notIn: [...SIGN_IN_ROLES] } },
  });
  if (legacyRoleCount > 0) {
    await prisma.user.updateMany({
      where: { role: { notIn: [...SIGN_IN_ROLES] } },
      data: { role: "manager" },
    });
  }

  // One-way migration for the Finance-free disposal workflow: legacy
  // dual-approval statuses collapse into APPROVED (awaiting signature).
  const legacyDisposalCount = await prisma.disposalRequest.count({
    where: { status: { in: ["IT_APPROVED", "FINANCE_APPROVED"] } },
  });
  if (legacyDisposalCount > 0) {
    await prisma.disposalRequest.updateMany({
      where: { status: { in: ["IT_APPROVED", "FINANCE_APPROVED"] } },
      data: { status: "APPROVED" },
    });
  }
}

async function doSeed(): Promise<void> {
  const existing = await prisma.user.count();
  if (existing > 0) return;

  // ---- Geography & entities ------------------------------------------------
  const ng = await prisma.country.create({
    data: { id: "c_ng", code: "NG", name: "Nigeria" },
  });
  const gh = await prisma.country.create({
    data: { id: "c_gh", code: "GH", name: "Ghana" },
  });
  const ci = await prisma.country.create({
    data: { id: "c_ci", code: "CI", name: "Côte d'Ivoire" },
  });

  const buFm = await prisma.businessUnit.create({
    data: { id: "bu_fm", code: "FM", name: "Facilities Management" },
  });
  const buRes = await prisma.businessUnit.create({
    data: { id: "bu_res", code: "RES", name: "Real Estate Solutions" },
  });
  await prisma.businessUnit.create({
    data: { id: "bu_tech", code: "PTECH", name: "Property Technology" },
  });
  const buHc = await prisma.businessUnit.create({
    data: { id: "bu_hc", code: "HC", name: "Healthcare Management" },
  });
  const buTrain = await prisma.businessUnit.create({
    data: { id: "bu_train", code: "TRAIN", name: "Accredited FM Training" },
  });
  const buIntl = await prisma.businessUnit.create({
    data: { id: "bu_intl", code: "INTL", name: "International Business" },
  });

  const sites = [
    { id: "site_hq", code: "HQ-IKO", name: "Ikoyi HQ", type: "Headquarters", city: "Lagos", countryId: ng.id, businessUnitId: buFm.id },
    { id: "site_lekki", code: "RES-LEK", name: "Lekki Pearl Estate", type: "Real Estate", city: "Lagos", countryId: ng.id, businessUnitId: buRes.id },
    { id: "site_gbagada", code: "HC-GBG", name: "Gbagada Healthcare Centre", type: "Healthcare", city: "Lagos", countryId: ng.id, businessUnitId: buHc.id },
    { id: "site_alimosho", code: "HC-ALI", name: "Alimosho Healthcare Centre", type: "Healthcare", city: "Lagos", countryId: ng.id, businessUnitId: buHc.id },
    { id: "site_luth", code: "HC-LUT", name: "LUTH Teaching Hospital", type: "Healthcare", city: "Lagos", countryId: ng.id, businessUnitId: buHc.id },
    { id: "site_accra", code: "INT-ACC", name: "Accra Business Office", type: "Regional Office", city: "Accra", countryId: gh.id, businessUnitId: buIntl.id },
    { id: "site_abidjan", code: "INT-ABJ", name: "Abidjan Business Office", type: "Regional Office", city: "Abidjan", countryId: ci.id, businessUnitId: buIntl.id },
    { id: "site_ikeja", code: "TRN-IKJ", name: "Ikeja Training Centre", type: "Training", city: "Lagos", countryId: ng.id, businessUnitId: buTrain.id },
  ];
  for (const s of sites) {
    await prisma.site.create({ data: s });
  }
  const siteIds = sites.map((s) => s.id);
  const hq = "site_hq";

  // ---- Bootstrap Super Admin (single initial account) ----------------------
  const ADMIN_ID = "u_admin";
  await prisma.user.create({
    data: {
      id: ADMIN_ID,
      name: bootstrapAdminName(),
      email: bootstrapAdminEmail(),
      role: "super_admin",
      title: "Super Admin — full console",
      siteId: hq,
      countryId: ng.id,
      businessUnitId: buFm.id,
      avatarHue: 150,
    },
  });

  // ---- Sample external holders (people without sign-in accounts) -------
  await prisma.externalUser.createMany({
    data: [
      {
        id: "ext_finance_head",
        firstName: "Funke",
        lastName: "Adeyemi",
        email: "funke.adeyemi@alphamead.com",
        department: "Finance",
        gender: "Female",
        jobTitle: "Head of Finance",
      },
      {
        id: "ext_procurement",
        firstName: "Ibrahim",
        lastName: "Musa",
        email: "ibrahim.musa@alphamead.com",
        department: "Procurement & Supply Chain",
        gender: "Male",
        jobTitle: "Procurement Officer",
      },
    ],
  });

  // ---- Categories ----------------------------------------------------------
  const cats: Record<string, string> = {};
  const categoryDefs: [string, string, string, number][] = [
    ["cat_laptop", "Laptop", "END_USER", 36],
    ["cat_desktop", "Desktop & Workstation", "END_USER", 48],
    ["cat_monitor", "Monitor", "END_USER", 60],
    ["cat_dock", "Docking Station", "END_USER", 48],
    ["cat_tablet", "Rugged Tablet", "END_USER", 36],
    ["cat_phone", "Rugged Field Phone", "END_USER", 30],
    ["cat_server", "Server", "INFRASTRUCTURE", 60],
    ["cat_firewall", "Firewall", "INFRASTRUCTURE", 60],
    ["cat_switch", "Network Switch", "INFRASTRUCTURE", 60],
    ["cat_ap", "Wi-Fi Access Point", "INFRASTRUCTURE", 48],
    ["cat_cctv", "CCTV / NVR", "INFRASTRUCTURE", 60],
    ["cat_turnstile", "Biometric Turnstile", "INFRASTRUCTURE", 84],
    ["cat_printer", "Printer / MFP", "INFRASTRUCTURE", 60],
    ["cat_ups", "UPS / Inverter", "INFRASTRUCTURE", 60],
    ["cat_probe", "Environmental Probe", "INFRASTRUCTURE", 48],
    ["cat_m365", "Microsoft 365", "SOFTWARE", 0],
    ["cat_edr", "EDR / MDM License", "SOFTWARE", 0],
    ["cat_cloud", "Cloud Subscription", "SOFTWARE", 0],
    ["cat_ssl", "SSL Certificate", "SOFTWARE", 0],
    ["cat_domain", "Domain Registration", "SOFTWARE", 0],
  ];
  for (const [id, name, kind, months] of categoryDefs) {
    await prisma.assetCategory.create({ data: { id, name, kind, depreciationMonths: months } });
    cats[id] = id;
  }

  // ---- Vendors & POs -------------------------------------------------------
  const vendorDefs = [
    ["v_dell", "Dell Technologies Nigeria", "sales@dell.ng", "Nigeria"],
    ["v_hp", "HP West Africa", "enterprise@hp.com", "Nigeria"],
    ["v_cisco", "Cisco Partner — Layer3", "procurement@layer3.ng", "Nigeria"],
    ["v_fortinet", "Fortinet Distribution (Ghana)", "orders@fortinet.gh", "Ghana"],
    ["v_microsoft", "Microsoft Volume Licensing", "licensing@microsoft.com", "Global"],
    ["v_local", "Lagos IT Supplies Ltd", "sales@lagosit.ng", "Nigeria"],
    ["v_abidjan", "Abidjan Tech Distribution", "contact@abjtech.ci", "Côte d'Ivoire"],
  ];
  for (const [id, name, email, country] of vendorDefs) {
    await prisma.vendor.create({ data: { id, name, email, country, contact: name.split(" ")[0] } });
  }

  const poDefs = [
    ["po_1", "PO-AMG-2026-0001", "v_dell", "INV-DELL-88421", "NGN", 42_500_000],
    ["po_2", "PO-AMG-2026-0002", "v_cisco", "INV-L3-55210", "NGN", 28_900_000],
    ["po_3", "PO-AMG-2026-0003", "v_fortinet", "INV-FT-9917", "USD", 18_400],
    ["po_4", "PO-AMG-2026-0004", "v_hp", "INV-HP-33204", "NGN", 16_700_000],
    ["po_5", "PO-AMG-2026-0005", "v_local", "INV-LIT-2098", "NGN", 9_350_000],
    ["po_6", "PO-AMG-2026-0006", "v_abidjan", "INV-ABJ-7712", "XOF", 7_800_000],
    ["po_7", "PO-AMG-2026-0007", "v_microsoft", "INV-MS-2026-Q1", "USD", 96_000],
  ] as const;
  for (const [id, poNumber, vendorId, invoiceRef, currency, totalCost] of poDefs) {
    await prisma.purchaseOrder.create({
      data: {
        id,
        poNumber,
        vendorId,
        invoiceRef,
        currency,
        totalCost,
        purchaseDate: daysFromNow(-90 - Math.random() * 300),
      },
    });
  }

  // ---- Asset generation ----------------------------------------------------
  const templates: Tpl[] = [
    { name: "Dell Latitude 7440 Laptop", categoryId: "cat_laptop", manufacturer: "Dell", model: "Latitude 7440", assetType: "HARDWARE", count: 14, unitCost: 1_250_000, currency: "NGN", serialPrefix: "DLL7440" },
    { name: "HP EliteBook 840 G10", categoryId: "cat_laptop", manufacturer: "HP", model: "EliteBook 840 G10", assetType: "HARDWARE", count: 10, unitCost: 1_150_000, currency: "NGN", serialPrefix: "HPE840" },
    { name: "Apple MacBook Pro 14", categoryId: "cat_laptop", manufacturer: "Apple", model: "MacBook Pro 14 M3", assetType: "HARDWARE", count: 6, unitCost: 2_800_000, currency: "NGN", serialPrefix: "APLMBP" },
    { name: "Dell OptiPlex 7010 Desktop", categoryId: "cat_desktop", manufacturer: "Dell", model: "OptiPlex 7010", assetType: "HARDWARE", count: 8, unitCost: 850_000, currency: "NGN", serialPrefix: "DLOPX" },
    { name: "Dell UltraSharp 27 Monitor", categoryId: "cat_monitor", manufacturer: "Dell", model: "U2723QE", assetType: "HARDWARE", count: 10, unitCost: 380_000, currency: "NGN", serialPrefix: "DLMON" },
    { name: "Dell WD19S Dock", categoryId: "cat_dock", manufacturer: "Dell", model: "WD19S", assetType: "HARDWARE", count: 8, unitCost: 220_000, currency: "NGN", serialPrefix: "DLDCK" },
    { name: "Samsung Galaxy Tab Active5", categoryId: "cat_tablet", manufacturer: "Samsung", model: "SM-X306B", assetType: "HARDWARE", count: 10, unitCost: 780_000, currency: "NGN", serialPrefix: "SMTA5" },
    { name: "Apple iPad 10th Gen", categoryId: "cat_tablet", manufacturer: "Apple", model: "iPad 10", assetType: "HARDWARE", count: 6, unitCost: 650_000, currency: "NGN", serialPrefix: "APLIPD" },
    { name: "Samsung Galaxy XCover6 Pro", categoryId: "cat_phone", manufacturer: "Samsung", model: "SM-G736B", assetType: "HARDWARE", count: 8, unitCost: 620_000, currency: "NGN", serialPrefix: "SMXCV" },
    { name: "Dell PowerEdge R750 Server", categoryId: "cat_server", manufacturer: "Dell", model: "PowerEdge R750", assetType: "HARDWARE", count: 6, unitCost: 9_500_000, currency: "NGN", serialPrefix: "DLR750" },
    { name: "Fortinet FortiGate 100F", categoryId: "cat_firewall", manufacturer: "Fortinet", model: "FG-100F", assetType: "HARDWARE", count: 4, unitCost: 4_200_000, currency: "NGN", serialPrefix: "FTG100" },
    { name: "Cisco Catalyst 9300 Switch", categoryId: "cat_switch", manufacturer: "Cisco", model: "C9300-48P", assetType: "HARDWARE", count: 8, unitCost: 3_400_000, currency: "NGN", serialPrefix: "CSC930" },
    { name: "Ubiquiti UniFi U6 Pro AP", categoryId: "cat_ap", manufacturer: "Ubiquiti", model: "U6-Pro", assetType: "HARDWARE", count: 8, unitCost: 180_000, currency: "NGN", serialPrefix: "UBI6P" },
    { name: "Hikvision 32-Channel NVR", categoryId: "cat_cctv", manufacturer: "Hikvision", model: "DS-7732NI-K4", assetType: "HARDWARE", count: 6, unitCost: 1_100_000, currency: "NGN", serialPrefix: "HKNVR" },
    { name: "Hikvision 4MP Dome Camera", categoryId: "cat_cctv", manufacturer: "Hikvision", model: "DS-2CD2143G2", assetType: "HARDWARE", count: 6, unitCost: 180_000, currency: "NGN", serialPrefix: "HKCAM" },
    { name: "ZKTeco Biometric Turnstile", categoryId: "cat_turnstile", manufacturer: "ZKTeco", model: "FBL-5000", assetType: "HARDWARE", count: 4, unitCost: 2_600_000, currency: "NGN", serialPrefix: "ZKTRN" },
    { name: "HP LaserJet Enterprise MFP", categoryId: "cat_printer", manufacturer: "HP", model: "M480f", assetType: "HARDWARE", count: 6, unitCost: 1_400_000, currency: "NGN", serialPrefix: "HPLJ" },
    { name: "APC Smart-UPS 10kVA", categoryId: "cat_ups", manufacturer: "APC", model: "SURT10000XLI", assetType: "HARDWARE", count: 6, unitCost: 2_300_000, currency: "NGN", serialPrefix: "APCUP" },
    { name: "Sensaphone Environmental Probe", categoryId: "cat_probe", manufacturer: "Sensaphone", model: "IMS-1000", assetType: "HARDWARE", count: 4, unitCost: 450_000, currency: "NGN", serialPrefix: "SNSEN" },
    { name: "Microsoft 365 E3 Seat Pack", categoryId: "cat_m365", manufacturer: "Microsoft", model: "M365 E3", assetType: "SOFTWARE", count: 4, unitCost: 432, currency: "USD", serialPrefix: "MS365" },
    { name: "Microsoft Defender for Endpoint", categoryId: "cat_edr", manufacturer: "Microsoft", model: "MDE P2", assetType: "SOFTWARE", count: 2, unitCost: 66, currency: "USD", serialPrefix: "MSEDR" },
    { name: "Microsoft Intune MDM", categoryId: "cat_edr", manufacturer: "Microsoft", model: "Intune Plan 1", assetType: "SOFTWARE", count: 2, unitCost: 36, currency: "USD", serialPrefix: "MSMDM" },
    { name: "Azure Enterprise Subscription", categoryId: "cat_cloud", manufacturer: "Microsoft", model: "Azure EA", assetType: "SOFTWARE", count: 2, unitCost: 120_000, currency: "USD", serialPrefix: "AZSUB" },
    { name: "AWS Business Subscription", categoryId: "cat_cloud", manufacturer: "Amazon", model: "AWS Business", assetType: "SOFTWARE", count: 2, unitCost: 96_000, currency: "USD", serialPrefix: "AWSSUB" },
    { name: "Wildcard SSL Certificate", categoryId: "cat_ssl", manufacturer: "DigiCert", model: "OV Wildcard", assetType: "SOFTWARE", count: 3, unitCost: 900, currency: "USD", serialPrefix: "SSLW" },
    { name: "Corporate Domain Registration", categoryId: "cat_domain", manufacturer: "GoDaddy", model: ".com / .africa", assetType: "SOFTWARE", count: 2, unitCost: 1_200, currency: "USD", serialPrefix: "DOM" },
  ];

  let seq = 0;
  const assetIds: string[] = [];
  const assetRows: {
    id: string;
    tag: string;
    name: string;
    assetType: string;
    categoryId: string;
    manufacturer: string;
    model: string;
    serial: string;
    macAddress?: string;
    imei?: string;
    status: string;
    condition: string;
    countryId: string;
    businessUnitId: string;
    siteId: string;
    custodianId: string | null;
    externalCustodianId?: string | null;
    purchaseOrderId: string;
    acquisitionCost: number;
    currency: string;
    purchaseDate: Date;
    warrantyExpiry: Date | null;
    seats?: number;
    assignedSeats?: number;
    renewalDate?: Date | null;
    unitCost?: number;
    notes?: string;
  }[] = [];

  const statusFor = (i: number, software: boolean): string => {
    if (software) return i % 3 === 0 ? "In Stock" : "Assigned";
    const r = (i * 37 + 11) % 100;
    if (r < 54) return "Assigned";
    if (r < 71) return "In Stock";
    if (r < 80) return "Under Repair";
    if (r < 86) return "Missing/Lost";
    if (r < 92) return "Retired/Disposed";
    return "Ordered";
  };

  for (let t = 0; t < templates.length; t++) {
    const tpl = templates[t];
    for (let n = 0; n < tpl.count; n++) {
      seq += 1;
      const id = `a_${String(seq).padStart(4, "0")}`;
      assetIds.push(id);
      const software = tpl.assetType === "SOFTWARE";
      const status = statusFor(seq, software);
      const siteIndex = software ? seq % 3 : (seq * 3 + t) % siteIds.length;
      const siteId = software
        ? ["site_hq", "site_lekki", "site_accra"][seq % 3]
        : siteIds[siteIndex];
      const siteMeta = sites.find((s) => s.id.replace(" ", "") === siteId)!;
      const countryId = siteMeta.countryId;
      const businessUnitId = siteMeta.businessUnitId;
      const useExternalHolder =
        (status === "Assigned" || status === "Under Repair") && !software && seq % 9 === 0;
      const custodianId: string | null = useExternalHolder
        ? null
        : status === "Assigned" || status === "Under Repair"
          ? ADMIN_ID
          : null;
      const externalCustodianId: string | null = useExternalHolder ? "ext_finance_head" : null;

      const monthsAgo = (seq * 7 + t * 5) % 34;
      const purchaseDate = new Date(Date.now() - monthsAgo * 30 * DAY);
      const warrantyMonths = software ? 12 : tpl.categoryId === "cat_server" || tpl.categoryId === "cat_firewall" || tpl.categoryId === "cat_switch" ? 48 : 36;
      let warrantyExpiry: Date | null = null;
      if (!software) {
        const nearExpiry = seq % 9 === 0;
        warrantyExpiry = nearExpiry
          ? daysFromNow(10 + (seq % 80))
          : new Date(purchaseDate.getTime() + warrantyMonths * 30 * DAY);
      }
      const renewalDate = software
        ? daysFromNow([18, 44, 72, 120, 210, 320][seq % 6])
        : null;

      const isPoolLicense = tpl.categoryId === "cat_m365" || tpl.categoryId === "cat_edr";
      const seats = software
        ? isPoolLicense
          ? tpl.categoryId === "cat_m365"
            ? 250
            : 400
          : 1
        : undefined;
      const assignedSeats = software
        ? isPoolLicense
          ? Math.round((seats ?? 0) * (0.55 + ((seq * 13) % 40) / 100))
          : 1
        : undefined;

      assetRows.push({
        id,
        tag: `AMG-IT-2026-${String(seq).padStart(4, "0")}`,
        name: software ? `${tpl.name} — ${pick(["Corporate", "Nigeria", "Ghana", "Côte d'Ivoire"], seq)}` : tpl.name,
        assetType: tpl.assetType,
        categoryId: tpl.categoryId,
        manufacturer: tpl.manufacturer,
        model: tpl.model,
        serial: `${tpl.serialPrefix}-${String(100000 + seq * 37).slice(0, 6)}`,
        macAddress: !software && ["cat_laptop", "cat_desktop", "cat_server", "cat_switch", "cat_firewall", "cat_ap"].includes(tpl.categoryId)
          ? `A4:${(seq * 7) % 99}:${(seq * 11) % 99}:${(seq * 13) % 99}:${(seq * 17) % 99}:${(seq * 19) % 99}`.toUpperCase()
          : undefined,
        imei: !software && tpl.categoryId === "cat_phone" ? `35${String(100000000000 + seq * 91).slice(0, 12)}` : undefined,
        status,
        condition: pick(["Excellent", "Good", "Good", "Fair"], seq),
        countryId,
        businessUnitId,
        siteId,
        custodianId,
        externalCustodianId,
        purchaseOrderId: pick(["po_1", "po_2", "po_3", "po_4", "po_5", "po_6", "po_7"], t),
        acquisitionCost: software ? Math.round(tpl.unitCost * (seats ?? 1)) : tpl.unitCost,
        currency: tpl.currency,
        purchaseDate,
        warrantyExpiry,
        seats,
        assignedSeats,
        renewalDate,
        unitCost: tpl.unitCost,
      });
    }
  }

  await prisma.asset.createMany({ data: assetRows });

  // ---- Custody records -----------------------------------------------------
  const assigned = assetRows.filter((a) => a.status === "Assigned" && (a.custodianId || a.externalCustodianId));
  const custodyRows: {
    id: string;
    assetId: string;
    toUserId: string | null;
    externalUserId?: string;
    holderName?: string;
    type: string;
    status: string;
    signedById?: string;
    signatureData?: string;
    notes?: string;
    createdAt: Date;
    signedAt?: Date;
  }[] = [];
  assigned.forEach((a, i) => {
    const signed = i % 7 !== 0;
    custodyRows.push({
      id: `cust_${String(i + 1).padStart(4, "0")}`,
      assetId: a.id,
      toUserId: a.custodianId,
      externalUserId: a.externalCustodianId ?? undefined,
      holderName: a.externalCustodianId ? "Funke Adeyemi" : undefined,
      type: i % 11 === 0 ? "TRANSFER" : "HANDOVER",
      status: signed ? "SIGNED" : "PENDING",
      signedById: signed ? (a.custodianId ?? ADMIN_ID) : undefined,
      signatureData: signed ? "data:image/svg+xml;base64,c2lnbmVk" : undefined,
      notes: signed ? "Digital custody accepted via SSO confirmation." : "Awaiting custodian signature.",
      createdAt: new Date(a.purchaseDate.getTime() + 3 * DAY),
      signedAt: signed ? new Date(a.purchaseDate.getTime() + 4 * DAY) : undefined,
    });
  });
  await prisma.custodyRecord.createMany({ data: custodyRows });

  // ---- Repairs & loaners ---------------------------------------------------
  const repairCandidates = assetRows.filter((a) => a.status === "Under Repair").slice(0, 12);
  const repairRows = repairCandidates.map((a, i) => ({
    id: `rep_${String(i + 1).padStart(3, "0")}`,
    ticketNo: `RMA-2026-${String(101 + i)}`,
    assetId: a.id,
    issue: pick(
      [
        "Battery swelling — device unsafe for field use",
        "Screen flicker and hinge damage after site visit",
        "Device will not power on; suspected board failure",
        "Thermal shutdown under load at healthcare site",
        "LTE modem not detected; SIM slot fault",
      ],
      i,
    ),
    status: i < 7 ? "IN_REPAIR" : "OPEN",
    vendorId: pick(["v_dell", "v_hp", "v_cisco", "v_fortinet"], i),
    rmaNumber: `RMA-${String(88210 + i)}`,
    openedById: "u_admin",
    cost: 45_000 + i * 12_500,
    currency: "NGN",
    createdAt: daysFromNow(-(5 + i * 2)),
    resolvedAt: null,
    loanerAssetId: null,
  }));
  await prisma.repairTicket.createMany({ data: repairRows });

  const inStock = assetRows.filter((a) => a.status === "In Stock" && a.assetType === "HARDWARE");
  const loanerRows = inStock.slice(0, 4).map((a, i) => ({
    id: `loan_${i + 1}`,
    assetId: a.id,
    custodianId: pick(["u_admin", "u_admin", "u_admin"], i),
    dueDate: daysFromNow(i === 0 ? -2 : 12 + i * 4),
    returnedAt: null,
    status: "OUT",
    createdAt: daysFromNow(-(8 + i * 3)),
  }));
  await prisma.loanerCheckout.createMany({ data: loanerRows });

  // ---- License seat assignments -------------------------------------------
  const licenseAssets = assetRows.filter(
    (a) =>
      a.assetType === "SOFTWARE" &&
      (a.categoryId === "cat_m365" || a.categoryId === "cat_edr") &&
      a.seats,
  );
  const seatRows: {
    id: string;
    assetId: string;
    userId: string;
    assignedAt: Date;
    lastActiveAt: Date;
    status: string;
  }[] = [];
  let seatSeq = 0;
  for (const lic of licenseAssets.slice(0, 8)) {
    const n = Math.min(10, lic.seats ?? 0);
    for (let i = 0; i < n; i++) {
      seatSeq += 1;
      const dormant = i % 5 === 0;
      seatRows.push({
        id: `seat_${String(seatSeq).padStart(4, "0")}`,
        assetId: lic.id,
        userId: ADMIN_ID,
        assignedAt: daysFromNow(-(120 + i * 4)),
        lastActiveAt: daysFromNow(dormant ? -(35 + (i % 40)) : -(i % 6)),
        status: "ACTIVE",
      });
    }
  }
  await prisma.licenseAssignment.createMany({ data: seatRows });

  // ---- Cycle counts & scans ------------------------------------------------
  const hqAssets = assetRows.filter((a) => a.siteId === hq).slice(0, 30);
  const lekkiAssets = assetRows.filter((a) => a.siteId === "site_lekki").slice(0, 18);
  const gbAssets = assetRows.filter((a) => a.siteId === "site_gbagada").slice(0, 14);

  await prisma.cycleCount.create({
    data: {
      id: "cc_1",
      name: "Q4 2025 — Ikoyi HQ Physical Count",
      siteId: hq,
      status: "COMPLETED",
      auditorId: "u_admin",
      expected: hqAssets.length,
      scanned: hqAssets.length - 3,
      startedAt: daysFromNow(-24),
      completedAt: daysFromNow(-21),
    },
  });
  await prisma.cycleCount.create({
    data: {
      id: "cc_2",
      name: "Q1 2026 — Lekki Pearl Spot Check",
      siteId: "site_lekki",
      status: "IN_PROGRESS",
      auditorId: "u_admin",
      expected: lekkiAssets.length,
      scanned: 11,
      startedAt: daysFromNow(-2),
    },
  });
  await prisma.cycleCount.create({
    data: {
      id: "cc_3",
      name: "Q1 2026 — Gbagada Healthcare Count",
      siteId: "site_gbagada",
      status: "PLANNED",
      auditorId: "u_admin",
      expected: gbAssets.length,
      scanned: 0,
    },
  });

  const scanRows: {
    id: string;
    cycleCountId: string;
    assetId: string;
    scannedTag: string;
    result: string;
    scannedById: string;
    offlineSync: boolean;
    scannedAt: Date;
  }[] = [];
  hqAssets.slice(0, hqAssets.length - 3).forEach((a, i) => {
    scanRows.push({
      id: `scan_h${i}`,
      cycleCountId: "cc_1",
      assetId: a.id,
      scannedTag: a.tag,
      result: "PRESENT",
      scannedById: "u_admin",
      offlineSync: i % 4 === 0,
      scannedAt: daysFromNow(-22 + i * 0.1),
    });
  });
  lekkiAssets.slice(0, 11).forEach((a, i) => {
    scanRows.push({
      id: `scan_l${i}`,
      cycleCountId: "cc_2",
      assetId: a.id,
      scannedTag: a.tag,
      result: i === 10 ? "MISPLACED" : "PRESENT",
      scannedById: "u_admin",
      offlineSync: i > 7,
      scannedAt: daysFromNow(-1 + i * 0.05),
    });
  });
  await prisma.auditScan.createMany({ data: scanRows });

  const varianceRows = [
    ...hqAssets.slice(-3).map((a, i) => ({
      id: `var_h${i}`,
      cycleCountId: "cc_1",
      assetId: a.id,
      type: "MISSING",
      note: "Not located during physical count; flagged to IT Support.",
      resolved: false,
      createdAt: daysFromNow(-21),
    })),
    {
      id: "var_l1",
      cycleCountId: "cc_2",
      assetId: lekkiAssets[10].id,
      type: "MISPLACED",
      note: "Scanned in Meeting Room 3 instead of recorded custody location.",
      resolved: false,
      createdAt: daysFromNow(-1),
    },
  ];
  await prisma.variance.createMany({ data: varianceRows });

  // update in-progress count scanned tally already set (11)
  // ---- Disposal requests ---------------------------------------------------
  const retired = assetRows.filter((a) => a.status === "Retired/Disposed").slice(0, 6);
  const disposalRows = retired.map((a, i) => {
    const status = i < 2 ? "COMPLETED" : i < 4 ? "APPROVED" : "PENDING";
    return {
      id: `disp_${i + 1}`,
      assetId: a.id,
      reason: pick(
        [
          "End of useful life — beyond 5-year refresh threshold",
          "Unrepairable board failure; OEM declared BER",
          "Damaged beyond economic repair during site incident",
          "Replaced under FY26 refresh programme",
        ],
        i,
      ),
      status,
      requestedById: "u_admin",
      itApprovedById: status !== "PENDING" ? "u_admin" : null,
      signedById: status === "COMPLETED" ? "u_admin" : null,
      signatureData: status === "COMPLETED" ? "data:image/svg+xml;base64,c2lnbmVk" : null,
      signedAt: status === "COMPLETED" ? daysFromNow(-(4 + i)) : null,
      createdAt: daysFromNow(-(10 + i * 4)),
      completedAt: status === "COMPLETED" ? daysFromNow(-(4 + i)) : null,
    };
  });
  await prisma.disposalRequest.createMany({ data: disposalRows });

  // ---- Onboarding & offboarding -------------------------------------------
  const onboardingDefs = [
    ["Daniel Keyamo", "daniel.keyamo@alphamead.com", "Property Manager", "site_lekki", -3],
    ["Esi Appiah", "esi.appiah@alphamead.com", "Facilities Coordinator", "site_accra", 5],
    ["Marc Kouadio", "marc.kouadio@alphamead.com", "Site Engineer", "site_abidjan", 9],
    ["Halima Garba", "halima.garba@alphamead.com", "Clinical Operations Lead", "site_gbagada", 12],
  ] as const;
  for (let i = 0; i < onboardingDefs.length; i++) {
    const [name, email, title, siteId, start] = onboardingDefs[i];
    await prisma.onboardingTask.create({
      data: {
        id: `onb_${i + 1}`,
        employeeName: name,
        employeeEmail: email,
        jobTitle: title,
        siteId,
        startDate: daysFromNow(start),
        status: i === 0 ? "IN_PROGRESS" : "PENDING",
        itemsJson: JSON.stringify([
          { label: "Laptop prepared & imaged", done: i === 0 },
          { label: "Microsoft 365 E3 seat assigned", done: i === 0 },
          { label: "Intune MDM enrolment", done: false },
          { label: "Custody handover signed", done: false },
          { label: "Security awareness briefing", done: false },
        ]),
      },
    });
  }

  const offboardingDefs = [
    ["Bisi Adeleke", "bisi.adeleke@alphamead.com", "Finance Analyst", -7, 3, 1, 2, 1],
    ["Kojo Mensah", "kojo.mensah@alphamead.com", "Property Manager", 14, 2, 0, 1, 0],
    ["Ange Koffi", "ange.koffi@alphamead.com", "Site Supervisor", 21, 2, 2, 1, 1],
  ] as const;
  for (let i = 0; i < offboardingDefs.length; i++) {
    const [name, email, title, lastDay, devicesOutstanding, devicesReturned, licensesToReclaim, licensesReclaimed] = offboardingDefs[i];
    await prisma.offboardingCase.create({
      data: {
        id: `off_${i + 1}`,
        employeeName: name,
        employeeEmail: email,
        jobTitle: title,
        lastDay: daysFromNow(lastDay),
        status: devicesOutstanding === devicesReturned && licensesToReclaim === licensesReclaimed ? "CLEARED" : "OPEN",
        devicesOutstanding,
        devicesReturned,
        licensesToReclaim,
        licensesReclaimed,
        clearedAt: devicesOutstanding === devicesReturned ? daysFromNow(-1) : null,
      },
    });
  }

  // ---- Integration connectors ---------------------------------------------
  const connectors = [
    ["entra", "Microsoft Entra ID", "Identity", "directory & offboarding sync", 4],
    ["intune", "Microsoft Intune", "MDM", "device telemetry & compliance", 1],
    ["itsm", "ITSM (ServiceNow-compatible)", "Ticketing", "repair & incident tickets", 0.5],
    ["erp", "ERP / Procurement", "ERP", "purchase orders & vendor records", 8],
    ["m365", "Microsoft 365 Admin", "Licensing", "seat usage & dormancy", 2],
  ] as const;
  for (const [key, name, type, detail, hours] of connectors) {
    await prisma.integrationConnector.create({
      data: {
        key,
        name,
        type,
        status: "MOCK",
        lastSyncAt: daysFromNow(-hours / 24),
        detail,
      },
    });
  }

  // ---- Audit log -----------------------------------------------------------
  const logDefs: [string, string, string, string, string][] = [
    ["Asset", assetIds[0], "STATUS_CHANGED", "u_admin", "In Stock → Assigned"],
    ["Asset", assetIds[1], "CUSTODY_SIGNED", "u_admin", "Digital handover accepted"],
    ["DisposalRequest", "disp_3", "APPROVAL", "u_admin", "IT approval granted"],
    ["CycleCount", "cc_1", "VARIANCE_FLAGGED", "u_admin", "3 assets not located"],
    ["SoftwareLicense", assetIds[140] ?? assetIds[100], "SEAT_ASSIGNED", "u_admin", "M365 E3 seat allocated"],
    ["Asset", assetIds[2], "REPAIR_OPENED", "u_admin", "RMA ticket created"],
    ["Asset", assetIds[4], "TRANSFERRED", "u_admin", "Site transfer: Ikoyi HQ → Lekki Pearl"],
    ["OffboardingCase", "off_1", "DEVICE_RETURNED", "u_admin", "Laptop returned, condition Good"],
    ["Asset", assetIds[6], "WARRANTY_ALERT", "system", "Warranty expires within 90 days"],
    ["IntegrationConnector", "entra", "SYNC", "system", "Directory sync completed — 0 changes"],
  ];
  const auditRows = logDefs.map(([entityType, entityId, action, actorId, detail], i) => ({
    id: `log_${String(i + 1).padStart(3, "0")}`,
    entityType,
    entityId,
    action,
    actorId: actorId === "system" ? null : actorId,
    actorName: actorId === "system" ? "System Automation" : bootstrapAdminName(),
    ip: `197.210.${20 + i}.${110 + i}`,
    beforeJson: null,
    afterJson: JSON.stringify({ detail }),
    createdAt: daysFromNow(-(0.2 + i * 0.6)),
    assetId: entityType === "Asset" ? entityId : null,
  }));
  await prisma.auditLog.createMany({ data: auditRows });
}
