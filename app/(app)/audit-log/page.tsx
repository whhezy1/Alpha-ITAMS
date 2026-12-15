import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { auditWhere } from "@/lib/audit-filter";
import { resolveAuditLabels } from "@/lib/audit-labels";
import { AuditLogClient } from "./AuditLogClient";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 40;

function param(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return typeof v === "string" ? v : v?.[0] ?? "";
}

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requireSession();
  if (!session.can("auditlog:read")) redirect("/dashboard");

  const params = await searchParams;
  const q = param(params, "q");
  const actor = param(params, "actor") || "all";
  const entity = param(params, "entity") || "all";
  const action = param(params, "action") || "all";
  const requestedPage = Math.max(1, Number.parseInt(param(params, "page") || "1", 10) || 1);

  const where = auditWhere({ q, actor, entity, action });

  // Filters + pagination run in the database (URL params q/actor/entity/
  // action/page); only one page of events crosses the wire. Filter option
  // lists come from grouped distinct values capped at 200 each.
  const [total, logs, actorGroups, entityGroups, actionGroups, totalEvents, distinctActors] =
    await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (requestedPage - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      prisma.auditLog.groupBy({ by: ["actorName"], orderBy: { actorName: "asc" }, take: 200 }),
      prisma.auditLog.groupBy({ by: ["entityType"], orderBy: { entityType: "asc" }, take: 200 }),
      prisma.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" }, take: 200 }),
      prisma.auditLog.count(),
      prisma.auditLog.groupBy({ by: ["actorName"], orderBy: { actorName: "asc" }, take: 1000 }),
    ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);

  // One batched lookup turns raw ids in the payloads (`u_admin`, `v_hp`, …)
  // into names the reader recognises, for just this page of events. A lookup
  // hiccup must never take the evidence offline — fall back to raw ids.
  const labels = await resolveAuditLabels(logs).catch((error) => {
    console.error("Audit label lookup failed", error);
    return {};
  });

  return (
    <AuditLogClient
      logs={logs.map((log) => ({
        id: log.id,
        entityType: log.entityType,
        entityId: log.entityId,
        action: log.action,
        actorId: log.actorId,
        actorName: log.actorName,
        ip: log.ip,
        beforeJson: log.beforeJson,
        afterJson: log.afterJson,
        createdAt: log.createdAt.toISOString(),
        assetId: log.assetId,
      }))}
      total={total}
      totalEvents={totalEvents}
      distinctActors={distinctActors.length}
      page={page}
      totalPages={totalPages}
      labels={labels}
      initialQuery={q}
      initialActor={actor}
      initialEntity={entity}
      initialAction={action}
      actors={actorGroups.map((g) => g.actorName)}
      entities={entityGroups.map((g) => g.entityType)}
      actions={actionGroups.map((g) => g.action)}
      canExport={session.can("auditlog:read") && session.role.key !== "internal_control"}
    />
  );
}
