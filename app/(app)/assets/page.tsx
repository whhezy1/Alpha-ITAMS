import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { assetScope } from "@/lib/scope";
import { daysUntil } from "@/lib/format";
import AssetsClient, { type AssetRow, type AssetStats, type Option } from "./AssetsClient";

export const dynamic = "force-dynamic";

const PAGE_SIZES = [20, 50, 100];

function param(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return typeof v === "string" ? v : v?.[0] ?? "";
}

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requireSession();
  const params = await searchParams;
  const openNew = params.new === "1";

  // Server-side search/filter/pagination via URL params (?q=&status=&kind=
  // &country=&site=&page=&pageSize=). The browser receives one page of rows
  // (default 20) plus an exact filtered count — never the whole estate — so
  // the registry stays fast at thousands of assets and hundreds of users.
  const q = param(params, "q").trim();
  const statusParam = param(params, "status");
  const kind = param(params, "kind");
  const country = param(params, "country");
  const site = param(params, "site");
  const requestedPage = Math.max(1, Number.parseInt(param(params, "page") || "1", 10) || 1);
  const pageSizeRaw = Number.parseInt(param(params, "pageSize") || "20", 10);
  const pageSize = PAGE_SIZES.includes(pageSizeRaw) ? pageSizeRaw : 20;

  const scope = assetScope(session);
  const where: Prisma.AssetWhereInput = { ...scope };
  if (statusParam && statusParam !== "all") {
    where.status = statusParam === "Available" ? "In Stock" : statusParam;
  } else {
    // Retired/disposed assets leave the registry by default; they live in
    // Disposal & Sanitization's Deleted assets section (explicit status
    // filter above still surfaces them here when deliberately chosen).
    where.status = { not: "Retired/Disposed" };
  }
  if (kind && kind !== "all") where.category = { kind };
  if (country && country !== "all") where.country = { code: country };
  if (site && site !== "all") where.siteId = site;
  if (q) {
    where.OR = [
      { tag: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
      { serial: { contains: q, mode: "insensitive" } },
      { custodian: { name: { contains: q, mode: "insensitive" } } },
      { externalCustodian: { firstName: { contains: q, mode: "insensitive" } } },
      { externalCustodian: { lastName: { contains: q, mode: "insensitive" } } },
      { site: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  const now = new Date().getTime();
  const warranty90End = new Date(now + 90 * 86400000);

  // When no filter is applied the status aggregate below already counts
  // every visible asset (same scope + retired-exclusion where), so the
  // pagination total reuses that sum instead of paying for a second
  // COUNT(*) round trip. Filtered views still get the exact filtered count.
  const hasFilters =
    (statusParam && statusParam !== "all") ||
    (kind && kind !== "all") ||
    (country && country !== "all") ||
    (site && site !== "all") ||
    Boolean(q);

  const [
    countResult,
    assets,
    categories,
    sites,
    custodians,
    externalCustodians,
    statusGroups,
    warrantyCount,
  ] = await Promise.all([
    hasFilters ? prisma.asset.count({ where }) : Promise.resolve(null),
    prisma.asset.findMany({
      where,
      select: {
        id: true,
        tag: true,
        name: true,
        model: true,
        assetType: true,
        status: true,
        condition: true,
        siteId: true,
        custodianId: true,
        serial: true,
        warrantyExpiry: true,
        renewalDate: true,
        acquisitionCost: true,
        currency: true,
        seats: true,
        assignedSeats: true,
        category: { select: { name: true, kind: true } },
        site: { select: { name: true } },
        country: { select: { code: true } },
        businessUnit: { select: { name: true } },
        custodian: { select: { name: true } },
        externalCustodian: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (requestedPage - 1) * pageSize,
      take: pageSize,
    }),
    prisma.assetCategory.findMany({ select: { id: true, name: true, kind: true }, orderBy: { name: "asc" } }),
    prisma.site.findMany({
      select: { id: true, name: true, country: { select: { code: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { role: { in: ["super_admin", "head_of_it", "manager"] } },
      select: { id: true, name: true, site: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.externalUser.findMany({
      where: { active: true },
      select: { id: true, firstName: true, lastName: true, department: true },
      orderBy: { lastName: "asc" },
    }),
    // Header tiles describe the visible registry (scoped, retired excluded
    // to match the default list), computed in the DB.
    prisma.asset.groupBy({
      by: ["status"],
      where: { ...scope, status: { not: "Retired/Disposed" } },
      _count: { _all: true },
    }),
    prisma.asset.count({
      where: {
        ...scope,
        status: { not: "Retired/Disposed" },
        warrantyExpiry: { not: null, gte: new Date(now), lte: warranty90End },
      },
    }),
  ]);

  const total =
    countResult ?? statusGroups.reduce((sum, g) => sum + g._count._all, 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);

  const byStatus = new Map(statusGroups.map((g) => [g.status, g._count._all]));
  const stats: AssetStats = {
    total: statusGroups.reduce((sum, g) => sum + g._count._all, 0),
    assigned: byStatus.get("Assigned") ?? 0,
    inStock: byStatus.get("In Stock") ?? 0,
    repair: byStatus.get("Under Repair") ?? 0,
    warranty: warrantyCount,
    missing: byStatus.get("Missing/Lost") ?? 0,
  };

  const rows: AssetRow[] = assets.map((a) => ({
    id: a.id,
    tag: a.tag,
    name: a.name,
    model: a.model,
    assetType: a.assetType,
    category: a.category.name,
    categoryKind: a.category.kind,
    status: a.status,
    condition: a.condition,
    site: a.site?.name ?? "—",
    siteId: a.siteId,
    country: a.country?.code ?? "NG",
    businessUnit: a.businessUnit?.name ?? "—",
    custodian:
      a.custodian?.name ??
      (a.externalCustodian ? `${a.externalCustodian.firstName} ${a.externalCustodian.lastName}` : null),
    custodianId: a.custodianId,
    serial: a.serial,
    warrantyExpiry: a.warrantyExpiry ? a.warrantyExpiry.toISOString() : null,
    warrantyDays: daysUntil(a.warrantyExpiry),
    renewalDate: a.renewalDate ? a.renewalDate.toISOString() : null,
    acquisitionCost: a.acquisitionCost,
    currency: a.currency,
    seats: a.seats,
    assignedSeats: a.assignedSeats,
  }));

  const categoryOptions: Option[] = categories.map((c) => ({ id: c.id, label: c.name, kind: c.kind }));
  const siteOptions: Option[] = sites.map((s) => ({ id: s.id, label: `${s.name} · ${s.country.code}` }));
  const custodianOptions: Option[] = custodians.map((u) => ({
    id: u.id,
    label: `${u.name}${u.site ? ` · ${u.site.name}` : ""}`,
  }));
  const externalCustodianOptions: Option[] = externalCustodians.map((u) => ({
    id: `ext:${u.id}`,
    label: `${u.firstName} ${u.lastName} · ${u.department}`,
  }));

  return (
    <AssetsClient
      rows={rows}
      total={total}
      stats={stats}
      page={page}
      totalPages={totalPages}
      pageSize={pageSize}
      initialQuery={q}
      initialStatus={statusParam || "all"}
      initialKind={kind || "all"}
      initialCountry={country || "all"}
      initialSite={site || "all"}
      categories={categoryOptions}
      sites={siteOptions}
      custodians={custodianOptions}
      externalCustodians={externalCustodianOptions}
      canWrite={session.can("asset:write")}
      canFinance={session.can("finance:view")}
      openNew={openNew}
    />
  );
}
