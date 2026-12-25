import { redirect } from "next/navigation";
import {
  Settings,
  Layers,
  Plug,
  ShieldCheck,
  RefreshCw,
  Building2,
  Globe2,
  MapPin,
  Users,
  Lock,
  Check,
  Minus,
  Database,
  BellRing,
  KeyRound,
  Trash2,
  WifiOff,
  CheckCircle2,
  AlertTriangle,
  Server,
  ArrowUpRight,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { toggleConnector, updateCategory } from "@/app/actions/settings";
import { PERMISSION_LABELS, CATEGORY_KIND_LABEL } from "@/lib/constants";
import { ROLES } from "@/lib/rbac";
import { relative } from "@/lib/format";
import {
  Avatar,
  Badge,
  Field,
  PageHeader,
  Panel,
  SectionTitle,
  btn,
  cn,
  inputClass,
} from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireSession();
  const canWrite = session.can("settings:write");
  // Internal Control is read-only oversight (backend pattern): Configuration
  // stays hidden in nav and now also unreachable by direct URL for this role.
  if (session.role.key === "internal_control") redirect("/dashboard");
  if (!canWrite && !session.can("auditlog:read")) redirect("/dashboard");

  const [categories, connectors, countries, businessUnits, sites, userCount, assetCount] =
    await Promise.all([
      prisma.assetCategory.findMany({
        include: { _count: { select: { assets: true } } },
        orderBy: [{ kind: "asc" }, { name: "asc" }],
      }),
      prisma.integrationConnector.findMany({ orderBy: { name: "asc" } }),
      prisma.country.findMany({ orderBy: { name: "asc" } }),
      prisma.businessUnit.findMany({ orderBy: { name: "asc" } }),
      prisma.site.findMany({
        include: { country: true, businessUnit: true },
        orderBy: { name: "asc" },
      }),
      prisma.user.count(),
      prisma.asset.count(),
    ]);

  const connected = connectors.filter((c) => c.status === "CONNECTED").length;
  const permissionKeys = Object.keys(PERMISSION_LABELS);

  // The backend showcase entry point is deliberately hidden here (not in the
  // nav) and only surfaced to the two roles that may open it.
  const canOpenBackend = session.role.key === "super_admin" || session.role.key === "head_of_it";

  const kindGroups = ["END_USER", "INFRASTRUCTURE", "SOFTWARE"] as const;

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Administration"
        title="System Configuration"
        description="Depreciation lives, integration connectors, role permissions, and governance thresholds. Changes are written to the immutable audit trail."
        actions={
          <span className={cn(btn.secondary, "cursor-default")}>
            <ShieldCheck /> {canWrite ? "Administrator" : "Read-only"}
          </span>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Asset categories", value: categories.length, icon: Layers, tone: "text-info", sub: `${assetCount} assets classified` },
          { label: "Connectors live", value: `${connected}/${connectors.length}`, icon: Plug, tone: connected ? "text-accent" : "text-warning", sub: "Entra, Intune, ITSM, ERP, M365" },
          { label: "Countries", value: countries.length, icon: Globe2, tone: "text-brand", sub: `${businessUnits.length} business units` },
          { label: "Registered users", value: userCount, icon: Users, tone: "text-muted", sub: `${sites.length} sites mapped` },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-2">{s.label}</span>
              <s.icon className={cn("h-3.5 w-3.5", s.tone)} />
            </div>
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{s.value}</p>
            <p className="mt-1 text-[10px] text-muted-2">{s.sub}</p>
          </div>
        ))}
      </div>

      {!canWrite && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-info/25 bg-info/[0.06] px-3 py-2.5 text-[11px] text-info">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Configuration is read-only for your role. Switch to the IT Manager to edit depreciation policies or toggle
            connectors.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
        {/* Categories */}
        <Panel className="overflow-hidden">
          <SectionTitle
            title="Asset categories & depreciation"
            hint="Straight-line life in months drives book value and annual charge"
            action={<Badge tone="info">{categories.length} categories</Badge>}
          />
          <div className="divide-y divide-line">
            {kindGroups.map((kind) => {
              const rows = categories.filter((c) => c.kind === kind);
              if (!rows.length) return null;
              return (
                <div key={kind}>
                  <div className="flex items-center gap-2 bg-surface-raised/50 px-4 py-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-2">
                      {CATEGORY_KIND_LABEL[kind] ?? kind}
                    </span>
                    <span className="text-[10px] text-muted-2">· {rows.length}</span>
                  </div>
                  {rows.map((c) => (
                    <form
                      key={c.id}
                      action={updateCategory}
                      className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5 first:border-t-0"
                    >
                      <input type="hidden" name="categoryId" value={c.id} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-foreground">{c.name}</p>
                        <p className="text-[10px] text-muted-2">{c._count.assets} assets · {c.kind.replaceAll("_", " ").toLowerCase()}</p>
                      </div>
                      <Field label="" className="w-[92px]">
                        <div className="relative">
                          <input
                            name="depreciationMonths"
                            type="number"
                            min={0}
                            max={240}
                            defaultValue={c.depreciationMonths}
                            disabled={!canWrite}
                            className={cn(inputClass, "h-8 pr-9 text-right text-[11px]")}
                            aria-label={`Depreciation months for ${c.name}`}
                          />
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-2">
                            mo
                          </span>
                        </div>
                      </Field>
                      <button
                        type="submit"
                        disabled={!canWrite}
                        className={cn(btn.small, "h-8", canWrite && "border-accent/25 bg-accent/10 text-accent")}
                      >
                        {canWrite ? "Save" : <Lock className="h-3 w-3" />}
                      </button>
                    </form>
                  ))}
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Connectors */}
        <Panel className="overflow-hidden">
          <SectionTitle
            title="Integration connectors"
            hint="Mock services emulate production payloads"
            action={<Badge tone={connected ? "brand" : "warning"}>{connected} live</Badge>}
          />
          <div className="divide-y divide-line">
            {connectors.map((c) => (
              <div key={c.id} className="px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                      c.status === "CONNECTED"
                        ? "border-accent/25 bg-accent/10 text-accent"
                        : "border-line bg-surface-raised text-muted",
                    )}
                  >
                    <Plug className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-[12px] font-medium text-foreground">{c.name}</p>
                      <Badge tone={c.status === "CONNECTED" ? "brand" : "neutral"}>
                        {c.status === "CONNECTED" ? "Connected" : "Mock"}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-muted-2">
                      {c.type} · {c.detail ?? "integration"} · sync {c.lastSyncAt ? relative(c.lastSyncAt) : "never"}
                    </p>
                  </div>
                  <form action={toggleConnector}>
                    <input type="hidden" name="connectorId" value={c.id} />
                    <button
                      type="submit"
                      disabled={!canWrite}
                      className={cn(btn.small, "shrink-0", c.status === "CONNECTED" && "text-warning")}
                    >
                      <RefreshCw /> {c.status === "CONNECTED" ? "Pause" : "Connect"}
                    </button>
                  </form>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5 border-t border-line px-4 py-2 text-[10px] text-muted-2">
            <Database className="h-3 w-3" /> Mock connectors never transmit production data.
          </div>
        </Panel>
      </div>

      {/* Permission matrix */}
      <Panel className="mt-4 overflow-hidden">
        <SectionTitle
          title="Role permission matrix"
          hint="Server-side RBAC — every action re-checks its required permission"
          action={<Badge tone="brand">{ROLES.length} roles · {permissionKeys.length} permissions</Badge>}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted-2">
                <th className="sticky left-0 bg-surface-raised px-4 py-2.5 font-medium">Permission</th>
                {ROLES.map((r) => (
                  <th key={r.key} className="px-3 py-2.5 text-center font-medium">
                    <span className={cn("inline-flex flex-col items-center gap-1", r.key === session.role.key && "text-accent")}>
                      <Avatar name={r.seedName} hue={r.key === "super_admin" ? 150 : r.key === "head_of_it" ? 35 : 200} size={24} />
                      <span className="whitespace-nowrap">{r.short}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {permissionKeys.map((permission) => (
                <tr key={permission} className="text-[11px] hover:bg-surface-raised/50">
                  <td className="sticky left-0 bg-surface-raised px-4 py-2 text-muted">
                    <span className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{permission}</span>
                    <span className="ml-2">{PERMISSION_LABELS[permission]}</span>
                  </td>
                  {ROLES.map((r) => {
                    const allowed = r.permissions.includes(permission as never);
                    return (
                      <td key={r.key} className="px-3 py-2 text-center">
                        {allowed ? (
                          <Check className="mx-auto h-3.5 w-3.5 text-accent" />
                        ) : (
                          <Minus className="mx-auto h-3.5 w-3.5 text-muted-2/40" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Governance thresholds */}
        <Panel>
          <SectionTitle title="Governance thresholds" hint="Platform-wide control settings" />
          <div className="divide-y divide-line">
            {[
              { icon: BellRing, label: "Licence renewal alerts", value: "90 / 60 / 30 days", detail: "Escalating dashboard and email alerts before auto-renewal." },
              { icon: KeyRound, label: "Seat true-up trigger", value: "85% utilisation", detail: "Pools above threshold are flagged for procurement review." },
              { icon: ShieldCheck, label: "Disposal controls", value: "Dual approval required", detail: "IT and Finance sign-off plus NIST 800-88 certificate." },
              { icon: WifiOff, label: "Offline scan queue", value: "Browser-persistent", detail: "Queued QR scans survive reloads and sync when reconnected." },
              { icon: Trash2, label: "Audit retention", value: "7 years (append-only)", detail: "No update or delete path; suitable for ISO evidence." },
            ].map((row) => (
              <div key={row.label} className="flex items-start gap-3 px-4 py-2.5">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-surface-raised text-muted">
                  <row.icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-medium text-foreground">{row.label}</p>
                  <p className="text-[10px] text-muted-2">{row.detail}</p>
                </div>
                <span className="shrink-0 text-right text-[11px] font-medium text-accent">{row.value}</span>
              </div>
            ))}
          </div>
        </Panel>

        {/* Org hierarchy */}
        <Panel>
          <SectionTitle title="Organisation hierarchy" hint="Country → business unit → site" action={<Badge tone="neutral">{sites.length} sites</Badge>} />
          <div className="divide-y divide-line">
            {countries.map((country) => {
              const countrySites = sites.filter((s) => s.countryId === country.id);
              return (
                <div key={country.id} className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Globe2 className="h-3.5 w-3.5 text-brand" />
                    <p className="text-[12px] font-medium text-foreground">{country.name}</p>
                    <Badge tone="neutral">{countrySites.length} sites</Badge>
                  </div>
                  <div className="mt-1.5 space-y-1 pl-5">
                    {countrySites.map((site) => (
                      <div key={site.id} className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="flex min-w-0 items-center gap-1 text-muted">
                          <MapPin className="h-2.5 w-2.5 shrink-0 text-muted-2" />
                          <span className="truncate">{site.name}</span>
                        </span>
                        <span className="shrink-0 text-muted-2">{site.businessUnit.name}</span>
                      </div>
                    ))}
                    {countrySites.length === 0 && <p className="text-[10px] text-muted-2">No sites mapped.</p>}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-2 text-[10px] text-muted-2">
            <span className="flex items-center gap-1">
              <Building2 className="h-3 w-3" /> {businessUnits.length} business units
            </span>
            <span className="flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3 text-brand" /> Tenant: Alpha Mead Group
            </span>
          </div>
        </Panel>
      </div>

      {/* Hidden backend entry — Super Admin / Head of IT only */}
      {canOpenBackend && (
        <Panel className="mt-4">
          <SectionTitle
            title="Backend & API showcase"
            hint="Endpoints, server actions, data model, and account administration"
            action={<Badge tone="neutral">Restricted</Badge>}
          />
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-raised text-muted">
              <Server className="h-4 w-4" />
            </span>
            <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted">
              Open the backend showcase to manage user accounts and passwords, run the asset
              checker, and browse every endpoint with live data. Visible to Super Admin and
              Head of IT accounts only — other roles are refused at the page itself.
            </p>
            <a
              href="/api-docs"
              className={cn(btn.secondary, "h-8 shrink-0 px-3 text-[11px]")}
            >
              Open backend <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </Panel>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-2">
        <span className="flex items-center gap-1">
          <AlertTriangle className="h-3 w-3 text-warning" /> Depreciation changes affect reporting immediately and are audited.
        </span>
        <span className="flex items-center gap-1">
          <Settings className="h-3 w-3" /> Pricing fields remain restricted to Finance and IT leadership.
        </span>
      </div>
    </div>
  );
}
