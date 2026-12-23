import { NextResponse } from "next/server";
import { buildOpenApiSpec, PRODUCTION_BASE_URL } from "@/lib/api-catalogue";

export const dynamic = "force-dynamic";

/**
 * Machine-readable OpenAPI 3.1 spec, generated from lib/api-catalogue.ts.
 *
 * The server list always names the canonical backend address in production.
 * Deriving it from the request URL would leak the internal deployment host when
 * the spec is fetched through the api-alphamead-itams.vercel.app (or legacy api-itams.vercel.app) rewrite proxy.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const base = process.env.NODE_ENV === "production" ? PRODUCTION_BASE_URL : url.origin;
  return NextResponse.json(buildOpenApiSpec(base), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
