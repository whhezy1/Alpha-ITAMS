import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { CustodyClient } from "./CustodyClient";

export const dynamic = "force-dynamic";

export default async function CustodyPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requireSession();
  const selfId = session.role.scope === "self" ? session.user.id : null;
  const siteId = session.role.scope === "site" ? session.user.siteId : null;

  const pendingWhere = selfId
    ? { status: "PENDING", toUserId: selfId }
    : siteId
      ? { status: "PENDING", asset: { siteId } }
      : { status: "PENDING" };
  const activeWhere = selfId
    ? { status: "Assigned", custodianId: selfId }
    : siteId
      ? { status: "Assigned", siteId }
      : { status: "Assigned" };
  const returnsWhere = selfId
    ? { status: "SIGNED", toUserId: selfId }
    : siteId
      ? { status: "SIGNED", asset: { siteId } }
      : { status: "SIGNED" };

  const availableWhere = selfId
    ? { status: "In Stock", custodianId: selfId }
    : siteId
      ? { status: "In Stock", siteId }
      : { status: "In Stock" };

  const [pending, active, available, returns, people, externalPeople] = await Promise.all([
    prisma.custodyRecord.findMany({
      where: pendingWhere,
      include: {
        asset: { include: { category: true, site: true } },
        fromUser: true,
        toUser: true,
        externalUser: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.asset.findMany({
      where: activeWhere,
      include: { category: true, site: true, country: true, custodian: true, externalCustodian: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.asset.findMany({
      where: availableWhere,
      include: { category: true, site: true },
      orderBy: { tag: "asc" },
    }),
    prisma.custodyRecord.findMany({
      where: returnsWhere,
      include: { asset: true, fromUser: true, toUser: true, signedBy: true, externalUser: true },
      orderBy: { signedAt: "desc" },
      take: 40,
    }),
    prisma.user.findMany({
      where: { role: { in: ["super_admin", "head_of_it", "manager"] } },
      select: { id: true, name: true, title: true, site: { select: { name: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.externalUser.findMany({
      where: { active: true },
      select: { id: true, firstName: true, lastName: true, department: true },
      orderBy: { lastName: "asc" },
    }),
  ]);

  // Deep link from an asset profile ("Assign below or go to Custody &
  // Handover"): /custody?assetId=<id>&new=1 auto-opens the handover modal
  // with that asset pre-selected (from either picker group).
  const params = await searchParams;
  const requestedAssetId = typeof params.assetId === "string" ? params.assetId : null;
  const initialHandoverAssetId =
    params.new === "1" &&
    requestedAssetId &&
    (available.some((a) => a.id === requestedAssetId) || active.some((a) => a.id === requestedAssetId))
      ? requestedAssetId
      : null;

  return (
    <CustodyClient
      initialHandoverAssetId={initialHandoverAssetId}
      pending={pending.map((c) => ({
        id: c.id,
        assetId: c.asset.id,
        tag: c.asset.tag,
        assetName: c.asset.name,
        category: c.asset.category.name,
        site: c.asset.site?.name ?? "—",
        from: c.fromUser?.name ?? "IT Store",
        to:
          c.toUser?.name ??
          c.holderName ??
          (c.externalUser ? `${c.externalUser.firstName} ${c.externalUser.lastName}` : "—"),
        toId: c.toUserId ?? `ext:${c.externalUserId}`,
        type: c.type,
        notes: c.notes,
        createdAt: c.createdAt.toISOString(),
      }))}
      active={active.map((a) => ({
        id: a.id,
        tag: a.tag,
        name: a.name,
        category: a.category.name,
        site: a.site?.name ?? "—",
        country: a.country?.code ?? "NG",
        custodian:
          a.custodian?.name ??
          (a.externalCustodian ? `${a.externalCustodian.firstName} ${a.externalCustodian.lastName}` : "—"),
        custodianId: a.custodianId,
        condition: a.condition,
        updatedAt: a.updatedAt.toISOString(),
      }))}
      available={available.map((a) => ({
        id: a.id,
        tag: a.tag,
        name: a.name,
        site: a.site?.name ?? "—",
      }))}
      returns={returns.map((c) => ({
        id: c.id,
        tag: c.asset.tag,
        assetName: c.asset.name,
        type: c.type,
        from: c.fromUser?.name ?? "—",
        to:
          c.toUser?.name ??
          c.holderName ??
          (c.externalUser ? `${c.externalUser.firstName} ${c.externalUser.lastName}` : "—"),
        signedBy: c.signedBy?.name ?? null,
        notes: c.notes,
        at: (c.signedAt ?? c.createdAt).toISOString(),
      }))}
      people={[
        ...people.map((u) => ({
          id: u.id,
          name: u.name,
          title: u.title ?? "",
          site: u.site?.name ?? "",
        })),
        ...externalPeople.map((u) => ({
          id: `ext:${u.id}`,
          name: `${u.firstName} ${u.lastName}`,
          title: u.department,
          site: "",
        })),
      ]}
      canWrite={session.can("custody:write")}
      canSign={session.can("custody:sign")}
      currentUserId={session.user.id}
    />
  );
}
