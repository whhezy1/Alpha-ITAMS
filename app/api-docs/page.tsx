import { redirect } from "next/navigation";
import {
  Activity,
  Database,
  FileJson,
  KeyRound,
  Lock,
  LogOut,
  Server,
  ShieldCheck,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { getBackendStats, type BackendStats } from "@/lib/backend-stats";
import {
  HTTP_ENDPOINTS,
  PRODUCTION_BASE_URL,
  SERVER_ACTIONS,
  TABLES,
} from "@/lib/api-catalogue";
import { ROLES, SIGN_IN_ROLES, type RoleKey } from "@/lib/rbac";
import { fetchAdminAssetsPage } from "@/lib/admin-assets";
import { Logo } from "@/components/Logo";
import { ApiCatalogue } from "@/components/ApiCatalogue";
import nextDynamic from "next/dynamic";
import type { ManagedUser, RoleOption } from "@/components/UserManager";
import type { AssetOption, ManagedAsset } from "@/components/AssetManager";
import type { ExternalRow } from "@/components/ExternalUserManager";
import type { BusinessUnitOption, CountryOption, SiteRow } from "@/components/LocationManager";

// Heavy client panels (dialogs, filters) are code-split out of the initial
// /api-docs bundle; their data still server-renders through props.
const UserManager = nextDynamic(() => import("@/components/UserManager").then((m) => m.UserManager));
const AssetManager = nextDynamic(() => import("@/components/AssetManager").then((m) => m.AssetManager));
const ExternalUserManager = nextDynamic(() =>
  import("@/components/ExternalUserManager").then((m) => m.ExternalUserManager),
);
const LocationManager = nextDynamic(() =>
  import("@/components/LocationManager").then((m) => m.LocationManager),
);
import { CopyText } from "@/components/CopyText";
import { ToastProvider } from "@/components/Toast";
import { Avatar, Badge, Panel, btn, cn } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "API & Backend — AlphaMead ITAMS",
  description:
    "Showcase of the Alpha Mead ITAMS backend: HTTP endpoints, server actions, data model, and access rules.",
};

function StatusTile({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-2">
        <Icon className="h-3.5 w-3.5 text-brand" /> {label}
      </p>
      <p className="mt-1.5 text-[15px] font-semibold text-foreground">{value}</p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{sub}</p>
    </div>
  );
}

export default async function ApiDocsPage() {
  const session = await getSession().catch(() => null);

  // The backend showcase lives behind sign-in: anonymous visitors are sent to
  // the sign-in page first and returned here (/?next=/api-docs) after login.
  if (!session) redirect("/?next=%2Fapi-docs");

  // Safety: IT Managers cannot reach the backend at all. Internal Control
  // accounts may open it read-only (no create/edit actions anywhere below,
  // and the server actions reject them); only Super Admin / Head of IT manage.
  if (session.role.key === "manager") redirect("/access-restricted");
  const canManageBackend = session.role.key === "super_admin" || session.role.key === "head_of_it";

  // Probe, stats, and editing data all fetch in parallel (one batch of
  // round-trips instead of three sequential phases).
  const [databaseOk, statsOrNull, managedResult] = await Promise.all([
    (async () => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return true;
      } catch {
        return false;
      }
    })(),
    getBackendStats().catch(() => null),
    Promise.all([
      prisma.user.findMany({
        select: { id: true, name: true, email: true, role: true, title: true, active: true, avatarHue: true },
        orderBy: { name: "asc" },
      }),
      // First checker page only — the rest loads via GET /api/admin/assets.
      fetchAdminAssetsPage({ page: 1, pageSize: 40 }),
      prisma.assetCategory.findMany({ select: { id: true, name: true, kind: true }, orderBy: { name: "asc" } }),
      prisma.site.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          type: true,
          city: true,
          countryId: true,
          businessUnitId: true,
          country: { select: { name: true, code: true } },
          businessUnit: { select: { name: true } },
          _count: { select: { assets: true, users: true } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.country.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
      prisma.businessUnit.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
      prisma.externalUser.findMany({
        select: {
          id: true, firstName: true, lastName: true, email: true, department: true,
          gender: true, jobTitle: true, phone: true, active: true,
        },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      }),
      prisma.asset.groupBy({
        by: ["externalCustodianId"],
        where: { externalCustodianId: { not: null } },
        _count: { _all: true },
      }),
    ]).catch(() => null),
  ]);
  const stats: BackendStats | null = databaseOk ? statsOrNull : null;

  const countByModel = new Map((stats?.tableCounts ?? []).map((t) => [t.model, t.count]));
  const roleLabel = new Map(ROLES.map((r) => [r.key, r.short]));
  const maxStatusCount = Math.max(1, ...(stats?.assetsByStatus.map((s) => s.count) ?? [1]));

  // --- Backend editing data (users + assets checker) -------------------------
  const roleOptions: RoleOption[] = ROLES.map((role) => ({
    key: role.key,
    label: role.label,
    short: role.short,
    scope: role.scope,
    permissionCount: role.permissions.length,
    canSignIn: SIGN_IN_ROLES.includes(role.key),
  }));

  let managedUsers: ManagedUser[] = [];
  let managedAssets: ManagedAsset[] = [];
  let managedExternals: ExternalRow[] = [];
  let managedSites: SiteRow[] = [];
  let countryOptions: CountryOption[] = [];
  let businessUnitOptions: BusinessUnitOption[] = [];
  let categoryOptions: AssetOption[] = [];
  let siteOptions: AssetOption[] = [];
  let managedAssetsTotal = 0;
  let assetsNeedingAttention = 0;
  if (managedResult) {
    const [users, assetsPage, categoriesRaw, sitesRaw, countriesRaw, businessUnitsRaw, externalsRaw, externalHoldings] =
      managedResult;
    managedUsers = users;
    managedAssets = assetsPage.assets;
    managedAssetsTotal = assetsPage.total;
    assetsNeedingAttention = assetsPage.attentionCount;
    categoryOptions = categoriesRaw.map((c) => ({ id: c.id, label: c.name, kind: c.kind }));
    siteOptions = sitesRaw.map((s) => ({ id: s.id, label: `${s.name} · ${s.country.code}` }));
    const heldByExternal = new Map<string, number>();
    for (const g of externalHoldings) {
      if (g.externalCustodianId) heldByExternal.set(g.externalCustodianId, g._count._all);
    }
    managedExternals = externalsRaw.map((u) => ({
      ...u,
      assetsHeld: heldByExternal.get(u.id) ?? 0,
    }));
    managedSites = sitesRaw.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      type: s.type,
      city: s.city,
      countryId: s.countryId,
      countryName: s.country.name,
      countryCode: s.country.code,
      businessUnitId: s.businessUnitId,
      businessUnitName: s.businessUnit.name,
      assetsHeld: s._count.assets,
      usersCount: s._count.users,
    }));
    countryOptions = countriesRaw;
    businessUnitOptions = businessUnitsRaw;
  }
  const custodianOptions: AssetOption[] = [
    ...managedUsers.map((u) => ({
      id: u.id,
      label: `${u.name} — ${u.email}`,
    })),
    ...managedExternals
      .filter((u) => u.active)
      .map((u) => ({
        id: `ext:${u.id}`,
        label: `${u.firstName} ${u.lastName} — ${u.email} · External (${u.department})`,
      })),
  ];

  return (
    <div className="relative min-h-dvh bg-background">
      <div className="pointer-events-none absolute inset-0 grid-fade" />
      <div className="relative mx-auto max-w-6xl px-5 py-8 lg:px-8 lg:py-10">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Logo plain />
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2.5 sm:flex">
              <Avatar name={session.user.name} hue={session.user.avatarHue} size={30} />
              <div className="min-w-0">
                <p className="truncate text-[12px] font-medium text-foreground">{session.user.name}</p>
                <p className="truncate text-[10px] text-muted-2">{session.role.short}</p>
              </div>
            </div>
            <a
              href="/api/auth/logout"
              className={cn(btn.secondary, "h-8 px-2.5 text-[11px]", "flex items-center gap-1.5")}
            >
              <LogOut className="h-3.5 w-3.5" /> End session
            </a>
          </div>
        </div>

        {!canManageBackend && (
          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <p className="text-[12px] leading-relaxed text-muted">
              <strong className="text-foreground">Read-only access.</strong> Your Internal Control
              account can view users, external users and the asset checker, but cannot create or
              edit assets, users or external users. Changes are made by Super Admin / Head of IT
              accounts.
            </p>
          </div>
        )}

        {/* Hero */}
        <div className="mt-10 max-w-3xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            API &amp; Backend Showcase
          </p>
          <h1 className="mt-2 text-balance text-[32px] font-semibold leading-[1.08] tracking-tight text-foreground sm:text-[42px]">
            The ITAMS backend, in the open.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
            Every HTTP endpoint and server action that powers Alpha Mead&apos;s IT asset system —
            what it does, who may call it, and how to try it. Modelled on Alpha Mead&apos;s CMMS
            API portal, rendered in the ITAMS grey &amp; green theme.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-2.5 py-1.5 font-mono text-[11px] text-foreground">
              <Server className="h-3.5 w-3.5 text-brand" />
              {PRODUCTION_BASE_URL}
            </span>
            <CopyText text={PRODUCTION_BASE_URL} label="Copy base URL" />
            <a
              href="/api/openapi.json"
              target="_blank"
              rel="noreferrer"
              className={cn(btn.secondary, "h-8 px-2.5 text-[11px]")}
            >
              <FileJson /> openapi.json
            </a>
            <a
              href="/api/health"
              target="_blank"
              rel="noreferrer"
              className={cn(btn.secondary, "h-8 px-2.5 text-[11px]")}
            >
              <Activity /> /api/health
            </a>
          </div>
        </div>

        {/* Status strip */}
        <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusTile
            icon={Activity}
            label="API status"
            value={databaseOk ? "Operational" : "Unreachable"}
            sub="Probed live from this page’s server render."
          />
          <StatusTile
            icon={Database}
            label="Database"
            value="Supabase Postgres"
            sub="Postgres via Supavisor pooler + Prisma — 21 tables, schema below."
          />
          <StatusTile
            icon={KeyRound}
            label="Authentication"
            value="Cookie session"
            sub="httpOnly signed itams_session token, 7-day lifetime. Leadership + Internal Control accounts."
          />
          <StatusTile
            icon={ShieldCheck}
            label="Authorization"
            value="19 permissions"
            sub="Enforced server-side on every route handler and server action (requireCan)."
          />
        </div>

        {/* Live data (manager only) */}
        {stats ? (
          <section className="mt-10" aria-label="Live backend data">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
                  Live data · IT Manager session
                </p>
                <h2 className="mt-1 text-lg font-semibold text-foreground">
                  Signed in as {session.user.name} — here&apos;s the backend right now
                </h2>
              </div>
              {stats.latestAuditAt && (
                <p className="text-[11px] text-muted-2">
                  Latest audit event:{" "}
                  {new Date(stats.latestAuditAt).toLocaleString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatusTile
                icon={Server}
                label="Assets"
                value={String(countByModel.get("Asset") ?? 0)}
                sub="Rows in the Asset registry."
              />
              <StatusTile
                icon={KeyRound}
                label="Users"
                value={String(countByModel.get("User") ?? 0)}
                sub="Seeded accounts incl. custodian identities."
              />
              <StatusTile
                icon={FileJson}
                label="Purchase orders"
                value={String(countByModel.get("PurchaseOrder") ?? 0)}
                sub="Procurement Intake records."
              />
              <StatusTile
                icon={Activity}
                label="Audit events · 24h"
                value={String(stats.auditEvents24h)}
                sub="Append-only AuditLog writes in the last day."
              />
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <Panel className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-2">
                  Assets by status
                </p>
                <ul className="mt-3 space-y-2">
                  {stats.assetsByStatus.map((row) => (
                    <li key={row.status}>
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-foreground">{row.status}</span>
                        <span className="font-mono text-muted">{row.count}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.max(3, (row.count / maxStatusCount) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-2">
                  Users by role
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {stats.usersByRole.map((row) => (
                    <Badge key={row.role} tone={row.role === "manager" ? "brand" : "neutral"}>
                      {roleLabel.get(row.role as RoleKey) ?? row.role} · {row.count}
                    </Badge>
                  ))}
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-muted">
                  Super Admin, Head of IT and IT Manager accounts can all sign in — these are the
                  only assignable roles (see matrix below).
                </p>
              </Panel>
            </div>
          </section>
        ) : (
          <Panel className="mt-10 flex flex-wrap items-center gap-3 px-4 py-3.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-surface-raised text-muted">
              <Activity className="h-4 w-4" />
            </span>
            <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-muted">
              <strong className="text-foreground">Live counts are temporarily unavailable</strong>{" "}
              — the database did not respond just now. The catalogue and data model below remain
              accurate; refresh in a moment to see live numbers.
            </p>
          </Panel>
        )}

        {/* Users backend */}
        <section className="mt-14" aria-label="User management" id="users">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Backend · Manage
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            Users, roles &amp; passwords
          </h2>
          <p className="mb-4 mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Create accounts and keep them correct: change a user&apos;s email, title or role, reset a
            forgotten password, or deactivate an account. Every change is written to the Audit Trail.
          </p>
          <details className="mb-4 rounded-xl border border-border bg-surface">
            <summary className="cursor-pointer list-none px-4 py-2.5 text-[12px] font-medium text-muted">
              How to edit users &amp; passwords
            </summary>
            <ol className="list-inside list-decimal space-y-1.5 border-t border-border px-4 py-3 text-[12px] leading-relaxed text-muted">
              <li>Use <strong className="text-foreground">New user</strong> or a row&apos;s <strong className="text-foreground">Edit</strong> button. The <strong className="text-foreground">Role</strong> dropdown offers four roles — <strong className="text-foreground">Super Admin</strong>, <strong className="text-foreground">Head of IT</strong>, <strong className="text-foreground">IT Manager</strong> and <strong className="text-foreground">Internal Control</strong> — and all four can sign in on the main page immediately. Internal Control is read-only oversight: those accounts can view records but cannot create or edit assets, users or external users, and cannot open this backend. Hierarchy applies: only a Super Admin can create or edit Super Admin accounts; a Head of IT can manage Head/IT Manager/Internal Control accounts; an IT Manager can only manage IT Manager and Internal Control accounts.</li>
              <li>Fix the email or title, save — duplicate emails are rejected.</li>
              <li>For passwords, use <strong className="text-foreground">Reset password</strong> on the row: type the new password twice (min. 8 characters). The current password is never displayed.</li>
              <li>To lock an account without losing history, use <strong className="text-foreground">Deactivate</strong> — sign-in stops immediately; <strong className="text-foreground">Reactivate</strong> restores it. You can&apos;t deactivate or demote yourself, or the last active leadership account.</li>
              <li>Verify any change in the <strong className="text-foreground">Audit Trail</strong>.</li>
            </ol>
          </details>
          <ToastProvider>
            <UserManager users={managedUsers} roles={roleOptions} currentUserId={session.user.id} canManage={canManageBackend} />
          </ToastProvider>
        </section>

        {/* External users backend */}
        <section className="mt-14" aria-label="External user management" id="external-users">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Backend · Asset holders
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            External users — people without accounts
          </h2>
          <p className="mb-4 mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Department heads, contractors, and other staff who receive IT equipment but never sign
            in. Create them here once, then assign assets and handovers to them from the main web —
            pickers group them under “External users (no account)”.
          </p>
          <details className="mb-4 rounded-xl border border-border bg-surface">
            <summary className="cursor-pointer list-none px-4 py-2.5 text-[12px] font-medium text-muted">
              How external users work
            </summary>
            <ol className="list-inside list-decimal space-y-1.5 border-t border-border px-4 py-3 text-[12px] leading-relaxed text-muted">
              <li>Create the person here with first name, last name, email, department, and gender (job title and phone optional).</li>
              <li>In the main web, they appear in every custodian picker — Register Asset, asset profile assignment, and Custody handovers — under “External users (no account)”.</li>
              <li>Handovers to them are signed on screen by an IT Manager capturing their signature; the holder&apos;s name is snapshotted onto the custody record.</li>
              <li>Deletion is blocked while they still hold assets or have a pending handover; after returns, delete frees the record while history keeps the name snapshot.</li>
            </ol>
          </details>
          <ToastProvider>
            <ExternalUserManager externals={managedExternals} canManage={canManageBackend} />
          </ToastProvider>
        </section>

        {/* Locations backend */}
        <section className="mt-14" aria-label="Location management" id="locations">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Backend · Organisation
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            Locations — sites &amp; branches
          </h2>
          <p className="mb-4 mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            The branch locations assets, users and cycle counts hang off (Country → Business Unit
            → Site). Create a site here once and it appears immediately in every site picker
            across both webs and in the Settings hierarchy.
          </p>
          <details className="mb-4 rounded-xl border border-border bg-surface">
            <summary className="cursor-pointer list-none px-4 py-2.5 text-[12px] font-medium text-muted">
              How locations work
            </summary>
            <ol className="list-inside list-decimal space-y-1.5 border-t border-border px-4 py-3 text-[12px] leading-relaxed text-muted">
              <li>Create the site with a unique code (e.g. <strong className="text-foreground">HQ-IKO</strong>), name, type and city, then pick its country and business unit.</li>
              <li>It shows up straight away in Register Asset, the asset profile site picker, custody/cycle-count scopes and the Settings organisation hierarchy.</li>
              <li>Codes must be unique — duplicates are rejected naming the existing site. Editing a site updates every picker at once.</li>
              <li>Deletion is blocked while assets, users or cycle counts still reference the site (the message names the counts) — reassign them first, then delete.</li>
              <li>Verify any change in the <strong className="text-foreground">Audit Trail</strong>.</li>
            </ol>
          </details>
          <ToastProvider>
            <LocationManager
              sites={managedSites}
              countries={countryOptions}
              businessUnits={businessUnitOptions}
              canManage={canManageBackend}
            />
          </ToastProvider>
        </section>

        {/* Assets checker backend */}
        <section className="mt-14" aria-label="Asset checker" id="assets">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Backend · Data quality
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            Assets checker — fix typos &amp; bad data
          </h2>
          <p className="mb-4 mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Registration typos shouldn&apos;t live forever. This checker flags likely mistakes —
            duplicate or missing serials, malformed MAC/IMEI, warranty dates before purchase,
            Assigned-without-custodian — and lets you correct the record. Edits write to the same
            Asset rows the main web uses, so fixes appear instantly in the Asset Registry, reports
            and the public tracker, with an audit entry.{" "}
            <strong className="text-foreground">{assetsNeedingAttention} asset{assetsNeedingAttention === 1 ? "" : "s"} currently flagged.</strong>
          </p>
          <details className="mb-4 rounded-xl border border-border bg-surface">
            <summary className="cursor-pointer list-none px-4 py-2.5 text-[12px] font-medium text-muted">
              How to fix a typo in asset information
            </summary>
            <ol className="list-inside list-decimal space-y-1.5 border-t border-border px-4 py-3 text-[12px] leading-relaxed text-muted">
              <li>Search by tag or serial (or switch on <strong className="text-foreground">Needs attention only</strong>) and open <strong className="text-foreground">Edit</strong>.</li>
              <li>Correct the field — name, serial, MAC, IMEI, model, site, custodian, dates, cost… The <strong className="text-foreground">tag is locked</strong> because it&apos;s printed on the QR label; <strong className="text-foreground">status</strong> stays in the main web profile where lifecycle guards live.</li>
              <li>Save. Duplicate serials, malformed MACs and inverted dates are rejected with an explanation naming the conflicting record.</li>
              <li>Confirm the fix in the <strong className="text-foreground">Asset Registry</strong> on the main web.</li>
            </ol>
          </details>
          <ToastProvider>
            <AssetManager
              assets={managedAssets}
              total={managedAssetsTotal}
              attentionCount={assetsNeedingAttention}
              categories={categoryOptions}
              sites={siteOptions}
              custodians={custodianOptions}
              canManage={canManageBackend}
            />
          </ToastProvider>
        </section>

        {/* Catalogue */}
        <section className="mt-12" aria-label="Endpoint catalogue">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Catalogue
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            Endpoints &amp; server actions
          </h2>
          <p className="mb-5 mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            {HTTP_ENDPOINTS.length} HTTP endpoints under <span className="font-mono text-foreground">/api</span>,
            and {SERVER_ACTIONS.length} server actions across 9 modules. Search filters both lists.
          </p>
          <ApiCatalogue endpoints={HTTP_ENDPOINTS} actions={SERVER_ACTIONS} />
        </section>

        {/* Data model */}
        <section className="mt-14" aria-label="Data model">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Data model
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            Database tables
          </h2>
          <p className="mb-5 mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Mirrors <span className="font-mono text-foreground">prisma/schema.prisma</span> (scalar
            fields; relations omitted).
            {stats
              ? " Counts are live from the connected database."
              : " Live counts unavailable right now — refresh in a moment."}
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {TABLES.map((table) => (
              <Panel key={table.model} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-mono text-[13px] font-semibold text-foreground">{table.model}</p>
                  <Badge tone={stats ? "brand" : "muted"}>
                    {stats ? `${countByModel.get(table.model) ?? 0} rows` : "count unavailable"}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">{table.description}</p>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {table.fields.map((field) => {
                    const sensitive = field.endsWith(" !");
                    const label = sensitive ? field.slice(0, -2) : field;
                    return (
                      <span
                        key={field}
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[10px]",
                          sensitive
                            ? "border-danger/30 bg-danger/10 text-danger"
                            : "border-border bg-surface-raised text-muted",
                        )}
                        title={sensitive ? "Sensitive — never exposed by the API" : undefined}
                      >
                        {label}
                      </span>
                    );
                  })}
                </div>
                {table.sensitive && (
                  <p className="mt-2 text-[10px] leading-relaxed text-danger">{table.sensitive}</p>
                )}
              </Panel>
            ))}
          </div>
        </section>

        {/* Access matrix */}
        <section className="mt-14" aria-label="Access matrix">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Authorization
          </p>
          <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-foreground">
            Roles &amp; permissions matrix
          </h2>
          <p className="mb-5 mt-1 max-w-2xl text-sm leading-relaxed text-muted">
            Defined in <span className="font-mono text-foreground">lib/rbac.ts</span> and enforced
            on the server for every request. All four roles can sign in; user administration
            additionally follows the hierarchy Super Admin &gt; Head of IT &gt; IT Manager &gt;
            Internal Control (read-only).
          </p>
          <Panel className="overflow-hidden">
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[760px] text-left text-[12px]">
                <thead>
                  <tr className="border-b border-border bg-surface-raised/70 text-[10px] uppercase tracking-wider text-muted-2">
                    <th className="px-4 py-2.5 font-medium">Role</th>
                    <th className="px-4 py-2.5 font-medium">Scope</th>
                    <th className="px-4 py-2.5 font-medium">Permissions</th>
                    <th className="px-4 py-2.5 font-medium">Can do</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ROLES.map((role) => (
                    <tr key={role.key} className="transition hover:bg-surface-raised/50">
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-foreground">{role.short}</span>
                        <span className="mt-0.5 block font-mono text-[10px] text-muted-2">{role.key}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone="muted">{role.scope}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-muted">{role.permissions.length}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] leading-relaxed text-muted">
                        {role.permissions.join(" · ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-2">
            Pricing (acquisition cost, PO totals, licence costs) additionally requires{" "}
            <span className="font-mono text-foreground">finance:view</span> and is stripped from
            every response and export without it. Every mutation also writes an append-only{" "}
            <span className="font-mono text-foreground">AuditLog</span> entry with actor and IP.
          </p>
        </section>

        {/* Footer */}
        <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 pb-2">
          <p className="text-[11px] text-muted-2">
            Alpha Mead Group · Enterprise IT — ITAMS backend showcase. Source of truth:{" "}
            <span className="font-mono">lib/api-catalogue.ts</span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a href="/api/openapi.json" target="_blank" rel="noreferrer" className={cn(btn.secondary, "h-8 px-2.5 text-[11px]")}>
              <FileJson /> OpenAPI spec
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
