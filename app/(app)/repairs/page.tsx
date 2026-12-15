import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { assetScope } from "@/lib/scope";
import { RepairsClient } from "./RepairsClient";

export const dynamic = "force-dynamic";

export default async function RepairsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requireSession();
  const scope = assetScope(session);
  const selfId = session.role.scope === "self" ? session.user.id : null;
  const siteId = session.role.scope === "site" ? session.user.siteId : null;

  const [tickets, loaners, vendors, people, stock, assets] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { asset: scope },
      include: { asset: { include: { site: true, category: true } }, vendor: true, openedBy: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.loanerCheckout.findMany({
      where: selfId ? { custodianId: selfId } : siteId ? { asset: { siteId } } : {},
      include: { asset: true, custodian: { include: { site: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.vendor.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({
      where: { role: { in: ["super_admin", "head_of_it", "manager"] } },
      include: { site: true },
      orderBy: { name: "asc" },
    }),
    prisma.asset.findMany({
      where: { status: "In Stock", assetType: "HARDWARE", ...scope },
      include: { site: true, category: true },
      orderBy: { name: "asc" },
      take: 60,
    }),
    prisma.asset.findMany({
      where: { status: { not: "Retired/Disposed" }, ...scope },
      orderBy: { name: "asc" },
      select: { id: true, tag: true, name: true, status: true },
    }),
  ]);

  // Deep link from an asset profile's "Move to Under Repair" / "Open a
  // repair ticket": /repairs?assetId=<id>&new=1 auto-opens the ticket modal
  // with that asset pre-selected (only when the asset is in the pick-list).
  const params = await searchParams;
  const requestedAssetId = typeof params.assetId === "string" ? params.assetId : null;
  const initialTicketAssetId =
    params.new === "1" && requestedAssetId && assets.some((a) => a.id === requestedAssetId)
      ? requestedAssetId
      : null;

  return (
    <RepairsClient
      initialTicketAssetId={initialTicketAssetId}
      tickets={tickets.map((t) => ({
        id: t.id,
        ticketNo: t.ticketNo,
        assetId: t.assetId,
        assetName: t.asset.name,
        tag: t.asset.tag,
        site: t.asset.site?.name ?? "—",
        category: t.asset.category.name,
        issue: t.issue,
        status: t.status,
        vendor: t.vendor?.name ?? null,
        rma: t.rmaNumber,
        openedBy: t.openedBy.name,
        cost: t.cost,
        currency: t.currency,
        createdAt: t.createdAt.toISOString(),
        resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
      }))}
      loaners={loaners.map((l) => ({
        id: l.id,
        assetId: l.assetId,
        assetName: l.asset.name,
        tag: l.asset.tag,
        custodian: l.custodian.name,
        site: l.custodian.site?.name ?? "—",
        dueDate: l.dueDate.toISOString(),
        returnedAt: l.returnedAt ? l.returnedAt.toISOString() : null,
        status: l.status,
      }))}
      vendors={vendors.map((v) => ({ id: v.id, name: v.name }))}
      people={people.map((u) => ({ id: u.id, name: u.name, site: u.site?.name ?? "" }))}
      stock={stock.map((a) => ({ id: a.id, tag: a.tag, name: a.name, site: a.site?.name ?? "" }))}
      assets={assets}
      canWrite={session.can("repair:write")}
      canFinance={session.can("finance:view")}
    />
  );
}
