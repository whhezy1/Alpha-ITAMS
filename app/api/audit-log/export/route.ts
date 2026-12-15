import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { auditWhere } from "@/lib/audit-filter";
import { describeAudit } from "@/lib/audit-present";
import { resolveAuditLabels } from "@/lib/audit-labels";
import { csvEscape } from "@/lib/format";

export const dynamic = "force-dynamic";

const EXPORT_CAP = 10000;

/**
 * GET /api/audit-log/export?q=&actor=&entity=&action=
 * Streams the filtered audit trail as CSV (capped at 10,000 newest rows).
 * Gated by the same `auditlog:read` permission as the page.
 */
export async function GET(req: Request) {
  const session = await getSession().catch(() => null);
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!session.can("auditlog:read")) {
    return NextResponse.json({ error: "Not authorized" }, { status: 403 });
  }
  // Read-only Internal Control accounts view the trail on screen but do not
  // export it — mirrors the backend's no-action pattern for this role.
  if (session.role.key === "internal_control") {
    return NextResponse.json({ error: "Audit export is not available for Internal Control accounts" }, { status: 403 });
  }

  const url = new URL(req.url);
  const where = auditWhere({
    q: url.searchParams.get("q"),
    actor: url.searchParams.get("actor"),
    entity: url.searchParams.get("entity"),
    action: url.searchParams.get("action"),
  });

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: EXPORT_CAP,
  });

  const header = ["Event ID", "UTC timestamp", "Actor", "Action", "What changed", "Entity type", "Entity ID", "IP", "Before", "After"];
  // Name resolution is a convenience: if it fails the export still goes out
  // with raw ids rather than not at all.
  const labels = await resolveAuditLabels(logs).catch((error) => {
    console.error("Audit label lookup failed for export", error);
    return {};
  });
  const lines = logs.map((log) => {
    const iso = log.createdAt.toISOString();
    const { sentence } = describeAudit({
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      beforeJson: log.beforeJson,
      afterJson: log.afterJson,
      labels,
    });
    return [
      log.id,
      `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`,
      log.actorName,
      log.action,
      sentence,
      log.entityType,
      log.entityId,
      log.ip,
      log.beforeJson ?? "",
      log.afterJson ?? "",
    ]
      .map(csvEscape)
      .join(",");
  });
  const body = [header.map(csvEscape).join(","), ...lines].join("\r\n");

  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv;charset=utf-8;",
      "Content-Disposition": 'attachment; filename="alphamead-audit-trail.csv"',
      "Cache-Control": "no-store",
    },
  });
}
