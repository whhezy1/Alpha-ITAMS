import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { TABLES } from "./api-catalogue";

export type BackendStats = {
  tableCounts: Array<{ model: string; count: number }>;
  assetsByStatus: Array<{ status: string; count: number }>;
  usersByRole: Array<{ role: string; count: number }>;
  auditEvents24h: number;
  latestAuditAt: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Live record counts for the backend showcase. Manager-only data — callers must gate this. */
export async function getBackendStats(): Promise<BackendStats> {
  // One UNION ALL round-trip for every table count, instead of 20 parallel
  // COUNT queries queuing on the connection pool (~100ms+ per DB round-trip).
  const countParts = TABLES.map(
    (table) =>
      Prisma.sql`SELECT ${table.model} AS model, COUNT(*)::int AS count FROM ${Prisma.raw(`"${table.model}"`)}`,
  );
  const countQuery = Prisma.sql`SELECT * FROM (${Prisma.join(countParts, " UNION ALL ")}) AS counts`;

  const [countRows, assetsByStatus, usersByRole, auditEvents24h, latest] = await prisma.$transaction([
    prisma.$queryRaw<Array<{ model: string; count: number }>>(countQuery),
    prisma.asset.groupBy({ by: ["status"], _count: { _all: true }, orderBy: { status: "asc" } }),
    prisma.user.groupBy({ by: ["role"], _count: { _all: true }, orderBy: { role: "asc" } }),
    prisma.auditLog.count({ where: { createdAt: { gte: new Date(Date.now() - DAY_MS) } } }),
    prisma.auditLog.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);

  const byModel = new Map(countRows.map((row) => [row.model, Number(row.count)]));
  return {
    tableCounts: TABLES.map((table) => ({ model: table.model, count: byModel.get(table.model) ?? 0 })),
    assetsByStatus: assetsByStatus.map((row) => ({
      status: row.status,
      count: row._count && row._count !== true ? (row._count._all ?? 0) : 0,
    })),
    usersByRole: usersByRole.map((row) => ({
      role: row.role,
      count: row._count && row._count !== true ? (row._count._all ?? 0) : 0,
    })),
    auditEvents24h,
    latestAuditAt: latest?.createdAt.toISOString() ?? null,
  };
}
