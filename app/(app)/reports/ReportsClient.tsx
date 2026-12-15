"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  Printer,
  Building2,
  Globe2,
  Layers,
  ShieldCheck,
  TrendingDown,
  Wallet,
  Boxes,
  ClipboardCheck,
  AlertTriangle,
  CheckCircle2,
  Server,
  KeyRound,
  RefreshCw,
  Lock,
  ArrowUpRight,
  CalendarClock,
} from "lucide-react";
import { csvEscape, dateShort, relative } from "@/lib/format";
import {
  Badge,
  PageHeader,
  Panel,
  Progress,
  SectionTitle,
  btn,
  cn,
} from "@/components/ui";

type Row = {
  key: string;
  label: string;
  sub: string;
  count: number;
  tco: number;
  book: number;
  annual: number;
};

type CategoryRow = Row & { months: number };

function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function ReportsClient({
  canFinance,
  canExport = true,
  totals,
  byCategory,
  bySite,
  byBu,
  byCountry,
  aging,
  compliance,
  connectors,
}: {
  canFinance: boolean;
  /** False for read-only Internal Control accounts: no export/print actions. */
  canExport?: boolean;
  totals: {
    assets: number;
    hardware: number;
    software: number;
    tco: number;
    book: number;
    annual: number;
    tcoLabel: string;
    bookLabel: string;
    annualLabel: string;
    depreciationPct: number;
  };
  byCategory: CategoryRow[];
  bySite: Row[];
  byBu: Row[];
  byCountry: Row[];
  aging: { label: string; count: number; cost: number }[];
  compliance: {
    score: number;
    custodyRate: number;
    custodySigned: number;
    custodyTotal: number;
    countRate: number;
    countsCompleted: number;
    countsTotal: number;
    missingAssets: number;
    varianceCount: number;
    completedDisposals: number;
    disposalTotal: number;
    assignedRate: number;
    warrantyLive: number;
    warrantyExpiring: number;
    warrantyTotal: number;
    renewalCount: number;
    renewalExposure: string;
  };
  connectors: {
    total: number;
    connected: number;
    list: { name: string; type: string; status: string; lastSyncAt: string | null }[];
  };
}) {
  const [tab, setTab] = useState<"tco" | "depreciation" | "compliance">("tco");

  const tabs = [
    { key: "tco" as const, label: "TCO portfolio", icon: Wallet },
    { key: "depreciation" as const, label: "Depreciation & aging", icon: TrendingDown },
    { key: "compliance" as const, label: "Compliance", icon: ShieldCheck },
  ];

  const exportCurrent = () => {
    if (tab === "tco") {
      downloadCsv("alphamead-tco-portfolio.csv", [
        ["Scope", "Group", "Assets", "TCO (NGN)"],
        ["Category", "—", "—", "—"],
        ...byCategory.map((r) => ["Category", r.label, r.count, Math.round(r.tco)]),
        ["Site", "—", "—", "—"],
        ...bySite.map((r) => ["Site", r.label, r.count, Math.round(r.tco)]),
        ["Business unit", "—", "—", "—"],
        ...byBu.map((r) => ["Business unit", r.label, r.count, Math.round(r.tco)]),
        ["Country", "—", "—", "—"],
        ...byCountry.map((r) => ["Country", r.label, r.count, Math.round(r.tco)]),
      ]);
    } else if (tab === "depreciation") {
      downloadCsv("alphamead-depreciation.csv", [
        ["Category", "Kind", "Assets", "Life (months)", "TCO (NGN)", "Book value (NGN)", "Annual depreciation (NGN)"],
        ...byCategory.map((r) => [
          r.label,
          r.sub,
          r.count,
          r.months,
          Math.round(r.tco),
          Math.round(r.book),
          Math.round(r.annual),
        ]),
        [],
        ["Aging bucket", "Assets", "Acquisition cost (NGN)"],
        ...aging.map((a) => [a.label, a.count, Math.round(a.cost)]),
      ]);
    } else {
      downloadCsv("alphamead-compliance.csv", [
        ["Control", "Value", "Detail"],
        ["Composite compliance score", `${compliance.score}%`, "Weighted control indicator"],
        ["Custody signature rate", `${compliance.custodyRate}%`, `${compliance.custodySigned}/${compliance.custodyTotal} signed`],
        ["Cycle counts completed", `${compliance.countRate}%`, `${compliance.countsCompleted}/${compliance.countsTotal}`],
        ["Open variances", compliance.varianceCount, "Unresolved physical count exceptions"],
        ["Missing / lost assets", compliance.missingAssets, "Lifecycle state Missing/Lost"],
        ["Disposals completed", `${compliance.completedDisposals}/${compliance.disposalTotal}`, "Dual-approved with certificate"],
        ["Warranty coverage", `${compliance.warrantyLive}/${compliance.warrantyTotal}`, `${compliance.warrantyExpiring} expiring ≤ 90 days`],
        ["Licence renewals ≤ 90 days", compliance.renewalCount, compliance.renewalExposure],
        [],
        ["Connector", "Type", "Status", "Last sync"],
        ...connectors.list.map((c) => [c.name, c.type, c.status, c.lastSyncAt ?? "—"]),
      ]);
    }
  };

  const share = useMemo(() => {
    const max = Math.max(1, ...byCategory.map((r) => r.tco));
    return (value: number) => (value / max) * 100;
  }, [byCategory]);

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Commercial intelligence"
        title="TCO, Depreciation & Compliance"
        description="Board-ready cost of ownership, straight-line book value by asset class, and ISO evidence packs in one export.
        Financial figures are restricted to IT leadership and Finance."
        actions={
          canExport ? (
            <div className="no-print flex items-center gap-2">
              <button type="button" onClick={exportCurrent} className={btn.secondary}>
                <Download /> Export CSV
              </button>
              <button type="button" onClick={() => window.print()} className={btn.primary}>
                <Printer /> Print report
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-muted-2">Acquisition TCO</span>
            <Wallet className="h-3.5 w-3.5 text-brand" />
          </div>
          {canFinance ? (
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{totals.tcoLabel}</p>
          ) : (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-muted-2">
              <Lock className="h-3.5 w-3.5" /> Finance restricted
            </p>
          )}
          <p className="mt-1 text-[10px] text-muted-2">{totals.assets} assets across 3 countries</p>
        </div>
        <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-muted-2">Current book value</span>
            <TrendingDown className="h-3.5 w-3.5 text-info" />
          </div>
          {canFinance ? (
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{totals.bookLabel}</p>
          ) : (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-muted-2">
              <Lock className="h-3.5 w-3.5" /> Finance restricted
            </p>
          )}
          <p className="mt-1 text-[10px] text-muted-2">{totals.depreciationPct}% written down</p>
        </div>
        <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-muted-2">Annual depreciation</span>
            <CalendarClock className="h-3.5 w-3.5 text-warning" />
          </div>
          {canFinance ? (
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{totals.annualLabel}</p>
          ) : (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-muted-2">
              <Lock className="h-3.5 w-3.5" /> Finance restricted
            </p>
          )}
          <p className="mt-1 text-[10px] text-muted-2">Straight-line by category life</p>
        </div>
        <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-muted-2">Compliance score</span>
            <ShieldCheck className="h-3.5 w-3.5 text-accent" />
          </div>
          <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{compliance.score}%</p>
          <Progress
            value={compliance.score}
            tone={compliance.score >= 90 ? "brand" : compliance.score >= 75 ? "warning" : "danger"}
            className="mt-2"
          />
        </div>
      </div>

      <div className="no-print mb-4 flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-raised/50 p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12px] transition sm:flex-none",
              tab === t.key
                ? "bg-surface-2 font-medium text-foreground"
                : "text-muted hover:bg-surface-raised hover:text-foreground",
            )}
          >
            <t.icon className={cn("h-3.5 w-3.5", tab === t.key ? "text-accent" : "text-muted-2")} />
            {t.label}
          </button>
        ))}
        <span className="ml-auto hidden items-center gap-1 px-2 text-[10px] text-muted-2 sm:flex">
          <Lock className="h-3 w-3" /> RBAC scoped to {canFinance ? "Finance + IT leadership" : "non-financial fields"}
        </span>
      </div>

      {tab === "tco" && (
        <div className="space-y-4">
          <Panel className="overflow-hidden">
            <SectionTitle
              title="Total cost of ownership by category"
              hint={canFinance ? "Indicative NGN roll-up using current FX" : "Financial values hidden for your role"}
              action={<Badge tone="brand">{byCategory.length} categories</Badge>}
            />
            {canFinance ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left">
                  <thead>
                    <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted-2">
                      <th className="px-4 py-2.5 font-medium">Category</th>
                      <th className="px-4 py-2.5 font-medium">Kind</th>
                      <th className="px-4 py-2.5 text-right font-medium">Assets</th>
                      <th className="px-4 py-2.5 text-right font-medium">TCO (NGN)</th>
                      <th className="px-4 py-2.5 font-medium">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {byCategory.map((r) => (
                      <tr key={r.key} className="text-[12px] hover:bg-surface-raised/50">
                        <td className="px-4 py-2.5 font-medium text-foreground">{r.label}</td>
                        <td className="px-4 py-2.5 text-muted">{r.sub}</td>
                        <td className="px-4 py-2.5 text-right tabular text-muted">{r.count}</td>
                        <td className="px-4 py-2.5 text-right tabular font-semibold text-foreground">
                          {Math.round(r.tco).toLocaleString("en-NG")}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <Progress value={share(r.tco)} tone="brand" className="max-w-[120px]" />
                            <span className="w-9 text-right text-[10px] tabular text-muted-2">
                              {pct(r.tco, totals.tco)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center">
                <Lock className="mx-auto mb-2 h-5 w-5 text-muted-2" />
                <p className="text-sm font-medium text-foreground">Financial fields are restricted</p>
                <p className="mt-1 text-xs text-muted-2">
                  Switch to the IT Manager, Procurement / Finance, or Compliance Auditor role to review costs.
                </p>
              </div>
            )}
          </Panel>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel>
              <SectionTitle title="By site" hint="Physical estate footprint" />
              <div className="divide-y divide-line">
                {bySite.map((r) => (
                  <div key={r.key} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-surface-raised text-muted">
                      <Building2 className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] text-foreground">{r.label}</p>
                      <p className="text-[10px] text-muted-2">
                        {r.sub} · {r.count} assets
                      </p>
                    </div>
                    {canFinance ? (
                      <span className="text-[11px] tabular text-muted">{Math.round(r.tco).toLocaleString("en-NG")}</span>
                    ) : (
                      <Lock className="h-3 w-3 text-muted-2" />
                    )}
                  </div>
                ))}
              </div>
            </Panel>

            <Panel>
              <SectionTitle title="By business unit" hint="Group segmentation" />
              <div className="divide-y divide-line">
                {byBu.map((r) => (
                  <div key={r.key} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-surface-raised text-muted">
                      <Layers className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] text-foreground">{r.label}</p>
                      <p className="text-[10px] text-muted-2">{r.count} assets</p>
                    </div>
                    {canFinance ? (
                      <span className="text-[11px] tabular text-muted">{Math.round(r.tco).toLocaleString("en-NG")}</span>
                    ) : (
                      <Lock className="h-3 w-3 text-muted-2" />
                    )}
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {byCountry.map((c) => (
              <div key={c.key} className="rounded-xl border border-line bg-surface-raised/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] text-muted">
                    <Globe2 className="h-3.5 w-3.5 text-brand" /> {c.label}
                  </span>
                  <Badge tone="neutral">{c.count}</Badge>
                </div>
                {canFinance && (
                  <p className="mt-2 text-[15px] font-semibold tabular text-foreground">
                    {Math.round(c.tco).toLocaleString("en-NG")}
                    <span className="ml-1 text-[10px] font-normal text-muted-2">NGN</span>
                  </p>
                )}
                <p className="mt-1 text-[10px] text-muted-2">Country-level cost roll-up</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "depreciation" && (
        <div className="space-y-4">
          <Panel className="overflow-hidden">
            <SectionTitle
              title="Straight-line depreciation"
              hint={canFinance ? "Book value derived from category life and purchase date" : "Financial values hidden for your role"}
              action={<Badge tone="info">{totals.hardware} hardware · {totals.software} software</Badge>}
            />
            {canFinance ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left">
                  <thead>
                    <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted-2">
                      <th className="px-4 py-2.5 font-medium">Category</th>
                      <th className="px-4 py-2.5 text-right font-medium">Life</th>
                      <th className="px-4 py-2.5 text-right font-medium">TCO (NGN)</th>
                      <th className="px-4 py-2.5 text-right font-medium">Book value</th>
                      <th className="px-4 py-2.5 text-right font-medium">Annual charge</th>
                      <th className="px-4 py-2.5 font-medium">Written down</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {byCategory.map((r) => (
                      <tr key={r.key} className="text-[12px] hover:bg-surface-raised/50">
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-foreground">{r.label}</p>
                          <p className="text-[10px] text-muted-2">{r.sub}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular text-muted">
                          {r.months ? `${r.months} mo` : "No life"}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular text-muted">
                          {Math.round(r.tco).toLocaleString("en-NG")}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular font-semibold text-foreground">
                          {Math.round(r.book).toLocaleString("en-NG")}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular text-muted">
                          {Math.round(r.annual).toLocaleString("en-NG")}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <Progress
                              value={100 - pct(r.book, r.tco)}
                              tone={100 - pct(r.book, r.tco) > 75 ? "warning" : "brand"}
                              className="max-w-[100px]"
                            />
                            <span className="w-9 text-right text-[10px] tabular text-muted-2">
                              {100 - pct(r.book, r.tco)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center">
                <Lock className="mx-auto mb-2 h-5 w-5 text-muted-2" />
                <p className="text-sm font-medium text-foreground">Depreciation schedule is finance-restricted</p>
                <p className="mt-1 text-xs text-muted-2">Cost and book values are only exposed to Finance and IT leadership.</p>
              </div>
            )}
          </Panel>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel>
              <SectionTitle title="Hardware age profile" hint="Refresh planning by acquisition age" />
              <div className="space-y-3 p-4">
                {aging.map((a) => {
                  const max = Math.max(1, ...aging.map((x) => x.count));
                  return (
                    <div key={a.label}>
                      <div className="mb-1.5 flex items-center justify-between text-[11px]">
                        <span className="text-muted">{a.label}</span>
                        <span className="flex items-center gap-2">
                          <span className="tabular text-foreground">{a.count}</span>
                          {canFinance && <span className="text-[10px] text-muted-2">· {Math.round(a.cost).toLocaleString("en-NG")} NGN</span>}
                        </span>
                      </div>
                      <Progress value={(a.count / max) * 100} tone={a.label === "3+ years" ? "warning" : "brand"} />
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel>
              <SectionTitle title="Refresh & renewal exposure" hint="Next 90 days" />
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                <div className="rounded-lg border border-line bg-surface-raised/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-muted-2">Warranties expiring</span>
                    <AlertTriangle className="h-3.5 w-3.5 text-warning" />
                  </div>
                  <p className="mt-1.5 text-[20px] font-semibold tabular text-foreground">{compliance.warrantyExpiring}</p>
                  <p className="text-[10px] text-muted-2">of {compliance.warrantyTotal} hardware units</p>
                </div>
                <div className="rounded-lg border border-line bg-surface-raised/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-muted-2">Licence renewals</span>
                    <KeyRound className="h-3.5 w-3.5 text-info" />
                  </div>
                  <p className="mt-1.5 text-[20px] font-semibold tabular text-foreground">{compliance.renewalCount}</p>
                  <p className="text-[10px] text-muted-2">
                    {canFinance ? `${compliance.renewalExposure} exposure` : "within 90 days"}
                  </p>
                </div>
                <div className="rounded-lg border border-line bg-surface-raised/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-muted-2">Depreciated share</span>
                    <TrendingDown className="h-3.5 w-3.5 text-brand" />
                  </div>
                  <p className="mt-1.5 text-[20px] font-semibold tabular text-foreground">{totals.depreciationPct}%</p>
                  <p className="text-[10px] text-muted-2">of original acquisition cost</p>
                </div>
                <div className="rounded-lg border border-line bg-surface-raised/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-muted-2">Export formats</span>
                    <Download className="h-3.5 w-3.5 text-muted-2" />
                  </div>
                  <p className="mt-1.5 text-[13px] font-medium text-foreground">CSV · Print</p>
                  <p className="text-[10px] text-muted-2">ISO evidence pack ready</p>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === "compliance" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
            <Panel className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-2">
                  Composite score
                </span>
                <ShieldCheck className="h-4 w-4 text-accent" />
              </div>
              <div className="mt-4 flex items-center gap-4">
                <div className="relative grid h-24 w-24 place-items-center">
                  <svg viewBox="0 0 100 100" className="h-24 w-24 -rotate-90">
                    <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(20,20,20,0.08)" strokeWidth="9" />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#15803D"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={`${(compliance.score / 100) * 264} 264`}
                    />
                  </svg>
                  <span className="absolute text-[22px] font-semibold tabular text-foreground">{compliance.score}%</span>
                </div>
                <div className="space-y-1.5 text-[11px]">
                  <p className="flex items-center gap-1.5 text-muted">
                    <CheckCircle2 className="h-3 w-3 text-accent" /> Custody {compliance.custodyRate}%
                  </p>
                  <p className="flex items-center gap-1.5 text-muted">
                    <ClipboardCheck className="h-3 w-3 text-info" /> Counts {compliance.countRate}%
                  </p>
                  <p className="flex items-center gap-1.5 text-muted">
                    <Server className="h-3 w-3 text-brand" /> Disposals {compliance.completedDisposals}/{compliance.disposalTotal}
                  </p>
                  <p className="flex items-center gap-1.5 text-muted">
                    <Boxes className="h-3 w-3 text-muted" /> Assigned {compliance.assignedRate}%
                  </p>
                </div>
              </div>
              <p className="mt-4 border-t border-line pt-3 text-[10px] leading-relaxed text-muted-2">
                Weighted across signature completeness, physical verification, disposal controls, warranty coverage, and
                variance clearance. Target for ISO 9001:2015 evidence is ≥ 90%.
              </p>
            </Panel>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                {
                  label: "Custody signatures",
                  value: `${compliance.custodyRate}%`,
                  sub: `${compliance.custodySigned}/${compliance.custodyTotal} signed`,
                  tone: compliance.custodyRate >= 90 ? "text-accent" : "text-warning",
                  icon: CheckCircle2,
                },
                {
                  label: "Counts completed",
                  value: `${compliance.countRate}%`,
                  sub: `${compliance.countsCompleted}/${compliance.countsTotal} cycles`,
                  tone: compliance.countRate >= 80 ? "text-accent" : "text-warning",
                  icon: ClipboardCheck,
                },
                {
                  label: "Open variances",
                  value: compliance.varianceCount,
                  sub: `${compliance.missingAssets} missing / lost`,
                  tone: compliance.varianceCount ? "text-danger" : "text-accent",
                  icon: AlertTriangle,
                },
                {
                  label: "Dual-approved disposals",
                  value: `${compliance.completedDisposals}/${compliance.disposalTotal}`,
                  sub: "Certificate on file",
                  tone: "text-info",
                  icon: Server,
                },
                {
                  label: "Warranty coverage",
                  value: `${compliance.warrantyLive}/${compliance.warrantyTotal}`,
                  sub: `${compliance.warrantyExpiring} expiring ≤ 90d`,
                  tone: "text-warning",
                  icon: CalendarClock,
                },
                {
                  label: "Assignment rate",
                  value: `${compliance.assignedRate}%`,
                  sub: "Hardware with a custodian",
                  tone: "text-brand",
                  icon: Boxes,
                },
              ].map((m) => (
                <div key={m.label} className="rounded-xl border border-line bg-surface-raised/50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-muted-2">{m.label}</span>
                    <m.icon className={cn("h-3.5 w-3.5", m.tone)} />
                  </div>
                  <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{m.value}</p>
                  <p className="mt-1 text-[10px] text-muted-2">{m.sub}</p>
                </div>
              ))}
            </div>
          </div>

          <Panel>
            <SectionTitle
              title="Integration readiness"
              hint="Mock connectors available for Entra, Intune, ITSM and ERP"
              action={<Badge tone={connectors.connected ? "brand" : "warning"}>{connectors.connected}/{connectors.total} live</Badge>}
            />
            <div className="divide-y divide-line">
              {connectors.list.map((c) => (
                <div key={c.name} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                      c.status === "CONNECTED"
                        ? "border-accent/25 bg-accent/10 text-accent"
                        : "border-line bg-surface-raised text-muted",
                    )}
                  >
                    <RefreshCw className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-foreground">{c.name}</p>
                    <p className="text-[10px] text-muted-2">
                      {c.type} · last sync {c.lastSyncAt ? relative(c.lastSyncAt) : "never"}
                    </p>
                  </div>
                  <Badge tone={c.status === "CONNECTED" ? "brand" : "neutral"}>
                    {c.status === "CONNECTED" ? "Connected" : "Mock"}
                  </Badge>
                </div>
              ))}
            </div>
          </Panel>

          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-2">
            <span className="flex items-center gap-1">
              <BarChart3 className="h-3 w-3" /> Report snapshot generated for {dateShort(new Date())}.
            </span>
            <span className="flex items-center gap-1">
              <ShieldCheck className="h-3 w-3 text-brand" /> All figures trace to the append-only audit trail.
            </span>
            <span className="flex items-center gap-1">
              <ArrowUpRight className="h-3 w-3" /> Verify FX assumptions with Finance before statutory filing.
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
