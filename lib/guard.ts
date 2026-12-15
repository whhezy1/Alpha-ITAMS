import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, type Session } from "./session";
import type { Permission } from "./rbac";

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/");
  return session;
}

export async function requireCan(permission: Permission): Promise<Session> {
  const session = await requireSession();
  if (!session.role.permissions.includes(permission)) {
    throw new Error(`Not authorized: requires ${permission}`);
  }
  return session;
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "unknown";
}
