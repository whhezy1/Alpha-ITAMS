/**
 * Resolves the ids inside audit snapshots to names people recognise.
 *
 * Audit payloads store foreign keys (`custodianId: "u_admin"`,
 * `vendorId: "v_hp"`, `siteId: "site_hq"`). A manager cannot read those, so the
 * audit page and the CSV export look the ids up once for the rows on screen and
 * hand `describeAudit` a flat `id → label` map.
 *
 * Lookups are batched per table, run in parallel, and chunked so a 10,000-row
 * CSV export never builds a single oversized query.
 */
import { prisma } from "./db";
import { parseSnapshot } from "./audit-present";

type AuditRow = {
  entityType: string;
  entityId: string;
  beforeJson: string | null;
  afterJson: string | null;
};

const CHUNK_SIZE = 400;

function collectIds(rows: AuditRow[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.entityId) ids.add(row.entityId);
    for (const json of [row.beforeJson, row.afterJson]) {
      const snapshot = parseSnapshot(json);
      if (!snapshot) continue;
      for (const [key, value] of Object.entries(snapshot)) {
        if (typeof value === "string" && (key.endsWith("Id") || key === "id") && value) {
          ids.add(value);
        }
      }
    }
  }
  return [...ids];
}

async function queryIds<T>(ids: string[], run: (slice: string[]) => Promise<T[]>): Promise<T[]> {
  if (ids.length === 0) return [];
  const out: T[] = [];
  for (let index = 0; index < ids.length; index += CHUNK_SIZE) {
    out.push(...(await run(ids.slice(index, index + CHUNK_SIZE))));
  }
  return out;
}

/**
 * Returns one flat map of id → human label for everything referenced by the
 * given audit rows. Empty lists are skipped, so a page of asset-only events
 * never queries the licence or connector tables.
 */
export async function resolveAuditLabels(rows: AuditRow[]): Promise<Record<string, string>> {
  const ids = collectIds(rows);
  if (ids.length === 0) return {};

  const [
    users,
    externalUsers,
    assets,
    vendors,
    sites,
    categories,
    purchaseOrders,
    custodyRecords,
    disposalRequests,
    licenseAssignments,
    cycleCounts,
    connectors,
    onboardingTasks,
    offboardingCases,
    repairTickets,
    countries,
    businessUnits,
  ] = await Promise.all([
    queryIds(ids, (slice) =>
      prisma.user.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.externalUser.findMany({
        where: { id: { in: slice } },
        select: { id: true, firstName: true, lastName: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.asset.findMany({
        where: { id: { in: slice } },
        select: { id: true, tag: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.vendor.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.site.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.assetCategory.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.purchaseOrder.findMany({
        where: { id: { in: slice } },
        select: { id: true, poNumber: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.custodyRecord.findMany({
        where: { id: { in: slice } },
        select: { id: true, asset: { select: { tag: true } } },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.disposalRequest.findMany({
        where: { id: { in: slice } },
        select: { id: true, asset: { select: { tag: true } } },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.licenseAssignment.findMany({
        where: { id: { in: slice } },
        select: { id: true, user: { select: { name: true } }, asset: { select: { tag: true } } },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.cycleCount.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.integrationConnector.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.onboardingTask.findMany({
        where: { id: { in: slice } },
        select: { id: true, employeeName: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.offboardingCase.findMany({
        where: { id: { in: slice } },
        select: { id: true, employeeName: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.repairTicket.findMany({
        where: { id: { in: slice } },
        select: { id: true, ticketNo: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.country.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
    queryIds(ids, (slice) =>
      prisma.businessUnit.findMany({
        where: { id: { in: slice } },
        select: { id: true, name: true },
      }),
    ),
  ]);

  const labels: Record<string, string> = {};

  for (const user of users) labels[user.id] = user.name;
  for (const user of externalUsers) labels[user.id] = `${user.firstName} ${user.lastName}`.trim();
  for (const asset of assets) labels[asset.id] = `${asset.tag} (${asset.name})`;
  for (const vendor of vendors) labels[vendor.id] = vendor.name;
  for (const site of sites) labels[site.id] = site.name;
  for (const category of categories) labels[category.id] = category.name;
  for (const order of purchaseOrders) labels[order.id] = order.poNumber;
  for (const record of custodyRecords) labels[record.id] = record.asset.tag;
  for (const request of disposalRequests) labels[request.id] = request.asset.tag;
  for (const seat of licenseAssignments) labels[seat.id] = `${seat.user.name} (${seat.asset.tag})`;
  for (const count of cycleCounts) labels[count.id] = count.name;
  for (const connector of connectors) labels[connector.id] = connector.name;
  for (const task of onboardingTasks) labels[task.id] = task.employeeName;
  for (const offboarding of offboardingCases) labels[offboarding.id] = offboarding.employeeName;
  for (const ticket of repairTickets) labels[ticket.id] = ticket.ticketNo;
  for (const country of countries) labels[country.id] = country.name;
  for (const unit of businessUnits) labels[unit.id] = unit.name;

  return labels;
}
