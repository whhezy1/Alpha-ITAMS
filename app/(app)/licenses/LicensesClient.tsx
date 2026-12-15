"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  KeyRound,
  Plus,
  X,
  Search,
  CalendarClock,
  AlertTriangle,
  Users,
  TrendingUp,
  Wallet,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  CircleSlash,
  ArrowUpRight,
} from "lucide-react";
import { assignSeat, reclaimSeat } from "@/app/actions/licenses";
import { useToast } from "@/components/Toast";
import { dateShort, daysUntil, money, relative } from "@/lib/format";
import {
  Badge,
  Field,
  PageHeader,
  Panel,
  Progress,
  SectionTitle,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";

type License = {
  id: string;
  tag: string;
  name: string;
  category: string;
  vendor: string;
  seats: number;
  assignedSeats: number;
  renewalDate: string | null;
  unitCost: number | null;
  acquisitionCost: number | null;
  currency: string;
  site: string;
  country: string;
};

type Assignment = {
  id: string;
  assetId: string;
  licenseName: string;
  licenseTag: string;
  userId: string;
  userName: string;
  site: string;
  assignedAt: string;
  lastActiveAt: string | null;
  status: string;
};

const FLAGS: Record<string, string> = { NG: "🇳🇬", GH: "🇬🇭", CI: "🇨🇮" };

function renewalTone(days: number | null) {
  if (days === null) return { tone: "muted" as const, label: "No renewal" };
  if (days < 0) return { tone: "danger" as const, label: "Overdue" };
  if (days <= 30) return { tone: "danger" as const, label: `${days}d` };
  if (days <= 60) return { tone: "warning" as const, label: `${days}d` };
  if (days <= 90) return { tone: "info" as const, label: `${days}d` };
  return { tone: "neutral" as const, label: `${days}d` };
}

export function LicensesClient({
  licenses,
  assignments,
  users,
  canWrite,
  canFinance,
}: {
  licenses: License[];
  assignments: Assignment[];
  users: { id: string; name: string; site: string }[];
  canWrite: boolean;
  canFinance: boolean;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<"pools" | "seats" | "renewals">("pools");
  const [query, setQuery] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);
  const [onlyActive, setOnlyActive] = useState(true);

  const activeAssignments = assignments.filter((a) => a.status === "ACTIVE");
  const totalSeats = licenses.reduce((n, l) => n + l.seats, 0);
  const usedSeats = licenses.reduce((n, l) => n + l.assignedSeats, 0);
  const utilisation = totalSeats ? Math.round((usedSeats / totalSeats) * 100) : 0;
  const dormant = activeAssignments.filter((a) => (daysUntil(a.lastActiveAt) ?? 0) < -30);
  const recurring = licenses.reduce((n, l) => n + (l.acquisitionCost ?? 0), 0);

  const filteredLicenses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return licenses;
    return licenses.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.vendor.toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q),
    );
  }, [licenses, query]);

  const filteredAssignments = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = onlyActive ? activeAssignments : assignments;
    if (q) {
      list = list.filter(
        (a) =>
          a.userName.toLowerCase().includes(q) ||
          a.licenseName.toLowerCase().includes(q) ||
          a.licenseTag.toLowerCase().includes(q) ||
          a.site.toLowerCase().includes(q),
      );
    }
    return list;
  }, [assignments, activeAssignments, onlyActive, query]);

  const renewals = licenses
    .map((l) => ({ ...l, days: daysUntil(l.renewalDate) }))
    .filter((l) => l.days !== null)
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0));

  const buckets = [
    { label: "≤ 30 days", count: renewals.filter((r) => (r.days ?? 999) <= 30).length, tone: "danger" as const },
    { label: "31 – 60 days", count: renewals.filter((r) => (r.days ?? 999) > 30 && (r.days ?? 999) <= 60).length, tone: "warning" as const },
    { label: "61 – 90 days", count: renewals.filter((r) => (r.days ?? 999) > 60 && (r.days ?? 999) <= 90).length, tone: "info" as const },
  ];

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Software asset management"
        title="Licences, Seats & Renewals"
        description="True-up seat usage above 85%, reclaim dormant seats, and act on 90 / 60 / 30-day renewal alerts before auto-renewal."
        actions={
          canWrite ? (
            <button type="button" onClick={() => setAssignOpen(true)} className={btn.primary}>
              <Plus /> Assign seat
            </button>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-muted-2">Seat utilisation</span>
            <TrendingUp className="h-3.5 w-3.5 text-brand" />
          </div>
          <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{utilisation}%</p>
          <Progress value={utilisation} tone={utilisation > 90 ? "danger" : utilisation > 80 ? "warning" : "brand"} className="mt-2" />
        </div>
        <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-muted-2">Seats in use</span>
            <Users className="h-3.5 w-3.5 text-muted-2" />
          </div>
          <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">
            {usedSeats}
            <span className="text-[12px] font-normal text-muted-2"> / {totalSeats}</span>
          </p>
          <p className="mt-1 text-[10px] text-muted-2">{totalSeats - usedSeats} unassigned</p>
        </div>
        <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-muted-2">Dormant &gt; 30d</span>
            <CircleSlash className="h-3.5 w-3.5 text-warning" />
          </div>
          <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{dormant.length}</p>
          <p className="mt-1 text-[10px] text-muted-2">Reclaim candidates</p>
        </div>
        {canFinance ? (
          <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-2">Annual contract value</span>
              <Wallet className="h-3.5 w-3.5 text-brand" />
            </div>
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{money(recurring, "USD")}</p>
            <p className="mt-1 text-[10px] text-muted-2">Mixed-currency · indicative</p>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-2">Renewals ≤ 90d</span>
              <CalendarClock className="h-3.5 w-3.5 text-warning" />
            </div>
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">
              {renewals.filter((r) => (r.days ?? 999) <= 90).length}
            </p>
            <p className="mt-1 text-[10px] text-muted-2">Across {licenses.length} entitlements</p>
          </div>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {buckets.map((b) => (
          <button
            key={b.label}
            type="button"
            onClick={() => setTab("renewals")}
            className={cn(
              "flex flex-1 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left",
              b.count
                ? b.tone === "danger"
                  ? "border-danger/25 bg-danger/[0.07]"
                  : b.tone === "warning"
                    ? "border-warning/25 bg-warning/[0.07]"
                    : "border-info/25 bg-info/[0.07]"
                : "border-line bg-surface-raised/50",
            )}
          >
            <span className="text-[11px] text-muted">
              Renewal alert <span className="font-medium text-foreground">{b.label}</span>
            </span>
            <Badge tone={b.count ? b.tone : "muted"}>{b.count}</Badge>
          </button>
        ))}
      </div>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex gap-1">
            {[
              { key: "pools" as const, label: "Licence pools", count: licenses.length },
              { key: "seats" as const, label: "Seat assignments", count: activeAssignments.length },
              { key: "renewals" as const, label: "Renewal calendar", count: renewals.length },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] transition",
                  tab === t.key ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-raised",
                )}
              >
                {t.label}
                <span className={cn("rounded px-1.5 py-0.5 text-[10px]", tab === t.key ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted-2")}>
                  {t.count}
                </span>
              </button>
            ))}
          </div>
          {tab !== "renewals" && (
            <div className="relative ml-auto min-w-[180px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search licence, person, tag…" className={cn(inputClass, "pl-8")} />
            </div>
          )}
          {tab === "seats" && (
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted">
              <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} className="accent-[#15803D]" />
              Active only
            </label>
          )}
        </div>

        {tab === "pools" && (
          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredLicenses.map((l) => {
              const pct = l.seats ? Math.round((l.assignedSeats / l.seats) * 100) : 0;
              const r = renewalTone(daysUntil(l.renewalDate));
              const over = pct > 100;
              return (
                <div key={l.id} className="rounded-xl border border-line bg-surface-raised/50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-raised text-brand">
                        <KeyRound className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-foreground">{l.name}</p>
                        <p className="truncate text-[10px] text-muted-2">
                          {l.vendor} · {l.category}
                        </p>
                      </div>
                    </div>
                    <Badge tone={r.tone}>{r.label}</Badge>
                  </div>
                  <div className="mt-3 flex items-end justify-between text-[11px]">
                    <span className="text-muted">
                      <span className={cn("text-[16px] font-semibold tabular", over ? "text-danger" : "text-foreground")}>{l.assignedSeats}</span>
                      <span className="text-muted-2"> / {l.seats} seats</span>
                    </span>
                    <span className={cn("tabular text-[11px]", pct > 90 ? "text-danger" : pct > 80 ? "text-warning" : "text-accent")}>{pct}%</span>
                  </div>
                  <Progress value={Math.min(pct, 100)} tone={over || pct > 90 ? "danger" : pct > 80 ? "warning" : "brand"} className="mt-1.5" />
                  <div className="mt-2.5 flex items-center justify-between text-[10px] text-muted-2">
                    <span className="flex items-center gap-1">
                      {FLAGS[l.country]} {l.site}
                    </span>
                    <span>{l.renewalDate ? dateShort(l.renewalDate) : "No renewal"}</span>
                  </div>
                  {canFinance && (
                    <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[10px]">
                      <span className="text-muted-2">{l.unitCost ? `${money(l.unitCost, l.currency)} / seat` : "Unit cost missing"}</span>
                      <span className="font-medium tabular text-foreground">{money(l.acquisitionCost, l.currency)}</span>
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-1.5">
                    <button type="button" onClick={() => setAssignOpen(true)} className={cn(btn.small, "flex-1 justify-center")}>
                      <Plus /> Seat
                    </button>
                    <Link href={`/assets/${l.id}`} className={cn(btn.small, "flex-1 justify-center")}>
                      Details
                    </Link>
                  </div>
                </div>
              );
            })}
            {filteredLicenses.length === 0 && <p className="col-span-full p-8 text-center text-xs text-muted-2">No licences match.</p>}
          </div>
        )}

        {tab === "seats" && (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] text-left">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted-2">
                    <th className="px-4 py-2.5 font-medium">User</th>
                    <th className="px-4 py-2.5 font-medium">Licence</th>
                    <th className="px-4 py-2.5 font-medium">Site</th>
                    <th className="px-4 py-2.5 font-medium">Assigned</th>
                    <th className="px-4 py-2.5 font-medium">Last active</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    {canWrite && <th className="px-4 py-2.5 text-right font-medium">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredAssignments.map((a) => {
                    const dormantRow = a.status === "ACTIVE" && (daysUntil(a.lastActiveAt) ?? 0) < -30;
                    return (
                      <tr key={a.id} className="text-[12px] hover:bg-surface-raised/50">
                        <td className="px-4 py-2.5 text-foreground">{a.userName}</td>
                        <td className="px-4 py-2.5">
                          <span className="block max-w-[240px] truncate text-muted">{a.licenseName}</span>
                          <span className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{a.licenseTag}</span>
                        </td>
                        <td className="px-4 py-2.5 text-muted">{a.site}</td>
                        <td className="px-4 py-2.5 text-[11px] text-muted-2">{dateShort(a.assignedAt)}</td>
                        <td className="px-4 py-2.5">
                          <span className={cn("text-[11px]", dormantRow ? "text-warning" : "text-muted")}>{relative(a.lastActiveAt)}</span>
                          {dormantRow && <p className="text-[9px] text-warning">Dormant — reclaim</p>}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge tone={a.status === "ACTIVE" ? (dormantRow ? "warning" : "brand") : "muted"}>{a.status}</Badge>
                        </td>
                        {canWrite && (
                          <td className="px-4 py-2.5 text-right">
                            {a.status === "ACTIVE" && (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const r = await reclaimSeat(new FormData(e.currentTarget));
                                  if (!r.ok) {
                                    toast?.toast({ title: "Could not reclaim seat", detail: r.error, tone: "error" });
                                  } else {
                                    toast?.toast({ title: "Seat reclaimed successfully" });
                                  }
                                }}
                              >
                                <input type="hidden" name="assignmentId" value={a.id} />
                                <button type="submit" className={btn.small}>
                                  <RotateCcw /> Reclaim
                                </button>
                              </form>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {filteredAssignments.length === 0 && (
                    <tr>
                      <td colSpan={canWrite ? 7 : 6} className="px-4 py-10 text-center text-xs text-muted-2">
                        No seat assignments match.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-line md:hidden">
              {filteredAssignments.slice(0, 60).map((a) => (
                <div key={a.id} className="flex items-center gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-foreground">{a.userName}</p>
                    <p className="truncate text-[10px] text-muted-2">
                      {a.licenseName} · {a.site}
                    </p>
                    <p className="text-[10px] text-muted-2">
                      Last active {relative(a.lastActiveAt)} · {a.status}
                    </p>
                  </div>
                  {canWrite && a.status === "ACTIVE" && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const r = await reclaimSeat(new FormData(e.currentTarget));
                        if (!r.ok) {
                          toast?.toast({ title: "Could not reclaim seat", detail: r.error, tone: "error" });
                        } else {
                          toast?.toast({ title: "Seat reclaimed successfully" });
                        }
                      }}
                    >
                      <input type="hidden" name="assignmentId" value={a.id} />
                      <button type="submit" className={btn.small}>
                        Reclaim
                      </button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "renewals" && (
          <div className="divide-y divide-line">
            {renewals.map((l) => {
              const r = renewalTone(l.days);
              return (
                <div key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                      (l.days ?? 0) <= 30
                        ? "border-danger/25 bg-danger/10 text-danger"
                        : (l.days ?? 0) <= 60
                          ? "border-warning/25 bg-warning/10 text-warning"
                          : "border-info/25 bg-info/10 text-info",
                    )}
                  >
                    <CalendarClock className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium text-foreground">{l.name}</p>
                    <p className="text-[10px] text-muted-2">
                      {l.seats} seats · {l.assignedSeats} assigned · renews {dateShort(l.renewalDate)}
                    </p>
                  </div>
                  <Badge tone={r.tone}>
                    {(l.days ?? 0) < 0 ? "Overdue" : `${l.days} days`}
                  </Badge>
                  {canFinance && <span className="text-[11px] tabular text-muted">{money(l.acquisitionCost, l.currency)}</span>}
                  <Link href={`/assets/${l.id}`} className={btn.small}>
                    Review <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              );
            })}
            {renewals.length === 0 && <p className="p-10 text-center text-xs text-muted-2">No renewal dates on file.</p>}
          </div>
        )}
      </Panel>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-2">
        <span className="flex items-center gap-1">
          <ShieldCheck className="h-3 w-3 text-brand" /> Seat changes write to the audit trail with actor and UTC timestamp.
        </span>
        <span className="flex items-center gap-1">
          <AlertTriangle className="h-3 w-3 text-warning" /> Auto-renewal should be disabled on pools below 70% utilisation.
        </span>
      </div>

      {assignOpen && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setAssignOpen(false)} />
          <div className="relative my-auto w-full max-w-md rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Software</p>
                <h2 className="text-[15px] font-semibold text-foreground">Assign a licence seat</h2>
              </div>
              <button type="button" onClick={() => setAssignOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await assignSeat(new FormData(e.currentTarget));
                if (!r.ok) {
                  toast?.toast({ title: "Could not assign seat", detail: r.error, tone: "error" });
                  return;
                }
                toast?.toast({ title: "Seat assigned successfully" });
                setAssignOpen(false);
              }}
              className="space-y-3 p-5"
            >
              <Field label="Licence pool" required>
                <select name="assetId" required className={selectClass}>
                  <option value="">Select licence…</option>
                  {licenses.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} — {l.assignedSeats}/{l.seats} used
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Assign to" required>
                <select name="userId" required className={selectClass}>
                  <option value="">Select person…</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                      {u.site ? ` — ${u.site}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-2">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-brand" />
                Assignment is blocked when the pool is at capacity or the user already holds an active seat.
              </p>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setAssignOpen(false)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" className={btn.primary}>
                  Assign seat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
