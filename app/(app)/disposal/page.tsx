import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { assetScope } from "@/lib/scope";
import { DisposalClient } from "./DisposalClient";

export const dynamic = "force-dynamic";

export default async function DisposalPage() {
  const session = await requireSession();
  // Disposal workflow: IT Manager raises, Head of IT approves + signs,
  // Super Admin is read-only.
  const canRequest = session.role.key === "manager";
  const canApprove = session.role.key === "head_of_it";
  if (!canRequest && !canApprove && !session.can("auditlog:read")) {
    redirect("/dashboard");
  }
  const scope = assetScope(session);

  const [requests, assets, retiredAssets] = await Promise.all([
    prisma.disposalRequest.findMany({
      where: { asset: scope },
      include: {
        asset: { include: { category: true, site: true, country: true } },
        requestedBy: true,
        itApprovedBy: true,
        signedBy: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.asset.findMany({
      where: { status: { not: "Retired/Disposed" }, ...scope },
      include: { category: true, site: true },
      orderBy: { name: "asc" },
    }),
    // Retired assets have left the registry; they live here with their
    // disposal evidence (latest completed request per asset).
    prisma.asset.findMany({
      where: { status: "Retired/Disposed", ...scope },
      include: {
        category: true,
        site: true,
        disposalRequests: {
          where: { status: "COMPLETED" },
          orderBy: [{ completedAt: "desc" }, { signedAt: "desc" }],
          take: 1,
          include: { signedBy: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const openByAsset = new Set(
    requests
      .filter((r) => ["PENDING", "APPROVED", "IT_APPROVED", "FINANCE_APPROVED"].includes(r.status))
      .map((r) => r.assetId),
  );

  return (
    <DisposalClient
      requests={requests.map((r) => ({
        id: r.id,
        assetId: r.assetId,
        assetName: r.asset.name,
        tag: r.asset.tag,
        category: r.asset.category.name,
        site: r.asset.site?.name ?? "—",
        country: r.asset.country?.code ?? "NG",
        reason: r.reason,
        status: r.status,
        requestedBy: r.requestedBy.name,
        approvedBy: r.itApprovedBy?.name ?? null,
        signedBy: r.signedBy?.name ?? null,
        signatureData: r.signatureData,
        signedAt: r.signedAt ? r.signedAt.toISOString() : null,
        certificateName: r.certificateName,
        createdAt: r.createdAt.toISOString(),
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        acquisitionCost: r.asset.acquisitionCost,
        currency: r.asset.currency,
      }))}
      assets={assets
        .filter((a) => !openByAsset.has(a.id))
        .map((a) => ({
          id: a.id,
          tag: a.tag,
          name: a.name,
          status: a.status,
          site: a.site?.name ?? "",
          category: a.category.name,
        }))}
      retiredAssets={retiredAssets.map((a) => {
        const req = a.disposalRequests[0];
        return {
          id: a.id,
          tag: a.tag,
          name: a.name,
          category: a.category.name,
          site: a.site?.name ?? "—",
          reason: req?.reason ?? null,
          signedBy: req?.signedBy?.name ?? null,
          signedAt: (req?.completedAt ?? req?.signedAt)?.toISOString() ?? null,
          evidence: req?.signatureData ? "Signature" : req?.certificateName ? "Certificate" : null,
        };
      })}
      canRequest={canRequest}
      canApprove={canApprove}
      canFinance={session.can("finance:view")}
    />
  );
}
