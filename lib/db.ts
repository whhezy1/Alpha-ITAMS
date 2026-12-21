import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * The app runs on Supabase Postgres (see prisma/schema.prisma). DATABASE_URL
 * is the pooled Supavisor connection used at runtime; DATABASE_URL_UNPOOLED
 * is the direct URL Prisma migrations connect through. Both are set in
 * `.env` locally and in the Vercel project environment in production, so
 * data — including backend-created users — persists across deploys and
 * serverless instance recycles.
 *
 * Serverless tuning: pages fan out to many parallel queries (Promise.all),
 * so a per-instance limit of 1 serializes everything behind one connection
 * and times out under concurrency (measured: P2024 pool timeouts). Unless
 * the URL already pins them, runtime connections use connection_limit=10
 * with pool_timeout=30 — modest per instance, multiplexed by the Supavisor
 * pooler across instances. Migrations keep the raw env URLs.
 */
function runtimeDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  if (/[?&]connection_limit=/.test(raw)) return raw;
  const separator = raw.includes("?") ? "&" : "?";
  return `${raw}${separator}connection_limit=10&pool_timeout=30`;
}

const runtimeUrl = runtimeDatabaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    ...(runtimeUrl ? { datasources: { db: { url: runtimeUrl } } } : {}),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
