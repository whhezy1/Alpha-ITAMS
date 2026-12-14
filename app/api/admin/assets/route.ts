import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { fetchAdminAssetsPage } from "@/lib/admin-assets";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/assets?q=&status=&attention=1&page=1&pageSize=40
 * Paginated backend asset-checker data. Same gate as /api-docs: IT Managers
 * are blocked entirely; Super Admin / Head of IT manage, and Internal
 * Control may list read-only (saving an edit still requires asset:write,
 * which Internal Control accounts do not hold).
 */
export async function GET(req: Request) {
  const session = await getSession().catch(() => null);
  if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (session.role.key === "manager") {
    return NextResponse.json({ error: "Backend access restricted" }, { status: 403 });
  }

  const url = new URL(req.url);
  const result = await fetchAdminAssetsPage({
    q: url.searchParams.get("q"),
    status: url.searchParams.get("status"),
    attention: url.searchParams.get("attention") === "1",
    page: Number.parseInt(url.searchParams.get("page") || "1", 10) || 1,
    pageSize: Number.parseInt(url.searchParams.get("pageSize") || "40", 10) || 40,
  });

  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
