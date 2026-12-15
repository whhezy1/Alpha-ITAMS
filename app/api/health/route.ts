import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { getBackendStats } from "@/lib/backend-stats";

export const dynamic = "force-dynamic";

/**
 * Health probe for the backend showcase (/api-docs).
 * Anonymous callers receive a minimal payload; a Super Admin or Head of IT
 * session also receives live record counts. Sensitive fields (including
 * password hashes) are never part of the payload.
 */
export async function GET() {
  let database: "connected" | "unreachable" = "connected";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = "unreachable";
  }

  const body: Record<string, unknown> = {
    ok: database === "connected",
    service: "alphamead-itams",
    timestamp: new Date().toISOString(),
    database,
  };

  if (database === "connected") {
    const session = await getSession().catch(() => null);
    if (session && (session.role.key === "super_admin" || session.role.key === "head_of_it")) {
      try {
        body.counts = await getBackendStats();
      } catch {
        // Counts are best-effort; the health verdict above already stands.
      }
    }
  }

  return NextResponse.json(body, {
    status: database === "connected" ? 200 : 500,
    headers: { "Cache-Control": "no-store" },
  });
}
