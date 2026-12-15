import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  Handshake,
  KeyRound,
  PackagePlus,
  PenLine,
  Plus,
  RefreshCw,
  ScanLine,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { assetScope } from "@/lib/scope";
import { buildActivityFeed, buildAlerts, type ActivityItem } from "@/lib/alerts";
import { normalizeMacAddress } from "@/lib/asset-quality";
import { AlertsCenter } from "@/components/AlertsCenter";
import { LiveActivityPoller } from "@/components/LiveActivityPoller";
import type { RoleKey } from "@/lib/rbac";
import { relative } from "@/lib/format";
import { Badge, PageHeader, Panel, SectionTitle, btn, cn } from "@/components/ui";

export const dynamic = "force-dynamic";

const FEED_ICONS: Record<string, LucideIcon> = {
  calendar: CalendarClock,
  key: KeyRound,
  handshake: Handshake,
  trash: Trash2,
  wrench: Wrench,
  clipboard: ClipboardCheck,
  alert: AlertTriangle,
  package: PackagePlus,
  database: Database,
  shield: ShieldCheck,
  plus: Plus,
  pencil: PenLine,
  refresh: RefreshCw,
  check: CheckCircle2,
  upload: Upload,
  settings: Settings,
  activity: Activity,
};

const FEED_TONE: Record<ActivityItem["tone"], string> = {
  brand: "border-accent/25 bg-accent/10 text-accent",
  warning: "border-warning/25 bg-warning/10 text-warning",
  neutral: "border-border bg-surface-raised text-muted",
  danger: "border-danger/25 bg-danger/10 text-danger",
};

export default async function DashboardPage() {
  const session = await requireSession();
  const scope = assetScope(session);
  const nowMs = new Date().getTime();
  const weekAgo = new Date(nowMs - 7 * 86400000);
  const horizon20 = new Date(nowMs + 20 * 86400000);
  const intakeCutoff = new Date(nowMs - 14 * 86400000);

  // Database-side candidate selection: alerts only ever concern assets inside
  // the 20-day warranty/renewal horizon, seat-pressured software, Missing/Lost
  // stock, stale Ordered intake, or rows with a data-quality issue. Fetching
  // the whole estate (with joins) on every alerts load does not scale — so
  // resolve candidate IDs with indexed `where` filters plus one lean
  // DQ scan (small scalar columns, no joins), then load full rows only for
  // the union. Counts inside buildAlerts stay exact because every asset that
  // can produce an alert is in the candidate set.
  const [warrantyIds, renewalIds, softwareIds, missingIds, intakeIds, dqScan] =
    await Promise.all([
      prisma.asset.findMany({
        where: { ...scope, assetType: "HARDWARE", warrantyExpiry: { not: null, lte: horizon20 } },
        select: { id: true },
      }),
      prisma.asset.findMany({
        where: { ...scope, assetType: "SOFTWARE", renewalDate: { not: null, lte: horizon20 } },
        select: { id: true },
      }),
      prisma.asset.findMany({
        where: { ...scope, assetType: "SOFTWARE", seats: { not: null } },
        select: { id: true },
      }),
      prisma.asset.findMany({
        where: { ...scope, status: "Missing/Lost" },
        select: { id: true },
      }),
      prisma.asset.findMany({
        where: { ...scope, status: "Ordered", purchaseDate: { not: null, lt: intakeCutoff } },
        select: { id: true },
      }),
      prisma.asset.findMany({
        where: scope,
        select: {
          id: true,
          serial: true,
          macAddress: true,
          imei: true,
          purchaseDate: true,
          warrantyExpiry: true,
          assetType: true,
          status: true,
          custodianId: true,
          externalCustodianId: true,
          seats: true,
          renewalDate: true,
        },
      }),
    ]);

  const serialGroups = new Map<string, string[]>();
  for (const a of dqScan) {
    const key = a.serial?.trim().toLowerCase() ?? "";
    if (!key) continue;
    const list = serialGroups.get(key) ?? [];
    list.push(a.id);
    serialGroups.set(key, list);
  }
  const dupSerialIds = [...serialGroups.values()].filter((l) => l.length > 1).flat();
  const futureLimit = nowMs + 86400000;
  const dqIds = dqScan
    .filter((a) => {
      if (!a.serial?.trim() && a.assetType === "HARDWARE") return true;
      if (a.macAddress?.trim() && !normalizeMacAddress(a.macAddress)) return true;
      if (a.imei?.trim() && !/^\d{15}$/.test(a.imei.replace(/\s/g, ""))) return true;
      if (a.purchaseDate && a.warrantyExpiry && a.warrantyExpiry < a.purchaseDate) return true;
      if (a.purchaseDate && a.purchaseDate.getTime() > futureLimit) return true;
      if (a.status === "Assigned" && !a.custodianId && !a.externalCustodianId) return true;
      if (
        (a.status === "In Stock" || a.status === "Ordered") &&
        (a.custodianId || a.externalCustodianId)
      )
        return true;
      if (a.assetType === "SOFTWARE" && (!a.seats || !a.renewalDate)) return true;
      return false;
    })
    .map((a) => a.id);

  const candidateIds = [
    ...new Set([
      ...warrantyIds.map((a) => a.id),
      ...renewalIds.map((a) => a.id),
      ...softwareIds.map((a) => a.id),
      ...missingIds.map((a) => a.id),
      ...intakeIds.map((a) => a.id),
      ...dupSerialIds,
      ...dqIds,
    ]),
  ];

  const [
    assets,
    logs,
    pendingDisposalsList,
    pendingCustodyList,
    overdueLoanersList,
    openRepairsList,
    openVariancesList,
    connectorsList,
  ] = await Promise.all([
    candidateIds.length
      ? prisma.asset.findMany({
          where: { id: { in: candidateIds } },
          select: {
            id: true,
            tag: true,
            name: true,
            assetType: true,
            status: true,
            condition: true,
            serial: true,
            macAddress: true,
            imei: true,
            custodianId: true,
            externalCustodianId: true,
            purchaseDate: true,
            warrantyExpiry: true,
            seats: true,
            assignedSeats: true,
            updatedAt: true,
            renewalDate: true,
            category: { select: { kind: true } },
            site: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 60 }),
    prisma.disposalRequest.findMany({
      where: { status: { in: ["PENDING", "APPROVED"] } },
      include: { asset: { select: { tag: true, name: true } } },
      orderBy: { createdAt: "asc" },
      take: 20,
    }),
    prisma.custodyRecord.findMany({
      where: { status: "PENDING" },
      include: {
        asset: { select: { tag: true, name: true } },
        toUser: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 20,
    }),
    prisma.loanerCheckout.findMany({
      where: { returnedAt: null, dueDate: { lt: new Date() } },
      include: {
        asset: { select: { tag: true, name: true } },
        custodian: { select: { name: true } },
      },
      orderBy: { dueDate: "asc" },
      take: 20,
    }),
    prisma.repairTicket.findMany({
      where: { resolvedAt: null },
      include: { asset: { select: { tag: true, name: true } } },
      orderBy: { createdAt: "asc" },
      take: 30,
    }),
    prisma.variance.findMany({
      where: { resolved: false },
      include: { asset: { select: { tag: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.integrationConnector.findMany({
      select: { key: true, name: true, status: true, lastSyncAt: true },
    }),
  ]);

  const viewer = { role: session.role.key as RoleKey, userId: session.user.id };
  const alerts = buildAlerts(
    {
      assets: assets.map((a) => ({
        ...a,
        categoryKind: a.category.kind,
        siteName: a.site?.name ?? null,
      })),
      logs: logs.filter((l) => l.createdAt.getTime() >= weekAgo.getTime()),
      pendingDisposals: pendingDisposalsList,
      pendingCustody: pendingCustodyList,
      overdueLoaners: overdueLoanersList,
      openRepairs: openRepairsList,
      openVariances: openVariancesList,
      connectors: connectorsList,
    },
    viewer,
  );
  const feed = buildActivityFeed(logs, viewer, 30);

  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="animate-fade-up">
      <LiveActivityPoller
        userId={session.user.id}
        initialLatest={logs[0]?.createdAt.toISOString() ?? null}
      />
      <PageHeader
        eyebrow={`${today} · ${session.role.short}`}
        title="Alerts"
        description="Warranty and renewal horizons, approvals queue, live web activity, and security events — tailored to your role."
        actions={
          <>
            {session.can("asset:write") && (
              <Link href="/assets?new=1" className={btn.primary}>
                <Plus /> Register asset
              </Link>
            )}
            {session.can("audit:write") && (
              <Link href="/audits" className={btn.secondary}>
                <ScanLine /> Scan
              </Link>
            )}
            {session.role.key !== "internal_control" && (
              <Link href="/reports" className={btn.secondary}>
                <Download /> Export
              </Link>
            )}
          </>
        }
      />

      {/* Alerts Center */}
      <section id="alerts" className="scroll-mt-24" aria-label="Alerts">
        <Panel>
          <SectionTitle
            title="Alerts center"
            hint="Warranty & renewal horizons, approvals queue, live activity, and data-quality flags — tailored to your role"
            action={
              <Badge tone={alerts.some((a) => a.severity === "critical") ? "danger" : alerts.length ? "warning" : "brand"}>
                {alerts.length} active
              </Badge>
            }
          />
          <AlertsCenter alerts={alerts} currentRole={session.role.key} userId={session.user.id} />
        </Panel>
      </section>

      {/* Recent web activity */}
      <Panel className="mt-4">
        <SectionTitle
          title="Recent web activity"
          hint="Successful actions across ITAMS, newest first"
          action={
            <Link href="/audit-log" className={btn.ghost}>
              Full audit trail <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        {feed.length === 0 ? (
          <p className="px-4 py-8 text-center text-[12px] text-muted-2">
            No recent activity yet — actions across the web will appear here as they happen.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {feed.map((item) => {
              const Icon = FEED_ICONS[item.icon] ?? Activity;
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex items-start gap-3 px-4 py-2.5 transition hover:bg-surface-raised/70"
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                        FEED_TONE[item.tone],
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-foreground">
                        {item.title}
                      </span>
                      <span className="block truncate text-[11px] text-muted">{item.detail}</span>
                    </span>
                    <span className="shrink-0 pt-0.5 text-[11px] text-muted-2">
                      {relative(item.timestamp)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
