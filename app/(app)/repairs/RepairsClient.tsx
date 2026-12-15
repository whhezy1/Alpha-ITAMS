"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Wrench,
  Plus,
  X,
  Timer,
  CheckCircle2,
  Truck,
  AlertTriangle,
  CalendarClock,
  Search,
  RotateCcw,
  Laptop,
  ClipboardList,
  PackageCheck,
} from "lucide-react";
import { checkoutLoaner, openRepair, resolveRepair, returnLoaner } from "@/app/actions/repairs";
import { useToast } from "@/components/Toast";
import { CURRENCIES } from "@/lib/constants";
import { dateShort, daysUntil, money, relative } from "@/lib/format";
import {
  Badge,
  Field,
  PageHeader,
  Panel,
  SectionTitle,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";

type Ticket = {
  id: string;
  ticketNo: string;
  assetId: string;
  assetName: string;
  tag: string;
  site: string;
  category: string;
  issue: string;
  status: string;
  vendor: string | null;
  rma: string | null;
  openedBy: string;
  cost: number | null;
  currency: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

type Loaner = {
  id: string;
  assetId: string;
  assetName: string;
  tag: string;
  custodian: string;
  site: string;
  dueDate: string;
  returnedAt: string | null;
  status: string;
};

export function RepairsClient({
  tickets,
  loaners,
  vendors,
  people,
  stock,
  assets,
  canWrite,
  canFinance,
  initialTicketAssetId,
}: {
  tickets: Ticket[];
  loaners: Loaner[];
  vendors: { id: string; name: string }[];
  people: { id: string; name: string; site: string }[];
  stock: { id: string; tag: string; name: string; site: string }[];
  assets: { id: string; tag: string; name: string; status: string }[];
  canWrite: boolean;
  canFinance: boolean;
  /** Deep-linked from an asset profile: auto-open the ticket modal for this asset. */
  initialTicketAssetId?: string | null;
}) {
  const toast = useToast();
  const router = useRouter();
  const [tab, setTab] = useState<"tickets" | "loaners">("tickets");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [newTicket, setNewTicket] = useState(Boolean(initialTicketAssetId));
  const [ticketAssetId, setTicketAssetId] = useState(initialTicketAssetId ?? "");

  // Deep link (?new=1&assetId=…): the modal starts open (state above); strip
  // the params once so a refresh or back-navigation doesn't reopen it.
  useEffect(() => {
    if (initialTicketAssetId) {
      router.replace("/repairs", { scroll: false });
    }
  }, [initialTicketAssetId, router]);
  const [newLoaner, setNewLoaner] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (status !== "all" && t.status !== status) return false;
      if (!q) return true;
      return (
        t.ticketNo.toLowerCase().includes(q) ||
        t.assetName.toLowerCase().includes(q) ||
        t.tag.toLowerCase().includes(q) ||
        (t.vendor ?? "").toLowerCase().includes(q)
      );
    });
  }, [tickets, query, status]);

  const open = tickets.filter((t) => t.status !== "RESOLVED").length;
  const inRepair = tickets.filter((t) => t.status === "IN_REPAIR").length;
  const resolved = tickets.filter((t) => t.status === "RESOLVED").length;
  const out = loaners.filter((l) => l.status === "OUT");
  const overdue = out.filter((l) => daysUntil(l.dueDate) !== null && (daysUntil(l.dueDate) ?? 0) < 0);

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Service & continuity"
        title="Repairs, RMA & Loaners"
        description="Track OEM repair tickets, keep field staff productive with loaner devices, and return every unit to the correct lifecycle state."
        actions={
          canWrite ? (
            <>
              <button type="button" onClick={() => setNewLoaner(true)} className={btn.secondary}>
                <PackageCheck /> Check out loaner
              </button>
              <button
                type="button"
                onClick={() => {
                  setTicketAssetId("");
                  setNewTicket(true);
                }}
                className={btn.primary}
              >
                <Plus /> Open repair ticket
              </button>
            </>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Open tickets", value: open, icon: ClipboardList, tone: "text-warning", sub: `${inRepair} at vendor` },
          { label: "Resolved", value: resolved, icon: CheckCircle2, tone: "text-accent", sub: "Returned to service" },
          { label: "Loaners out", value: out.length, icon: Truck, tone: "text-info", sub: `${stock.length} units in pool` },
          { label: "Overdue loaners", value: overdue.length, icon: AlertTriangle, tone: overdue.length ? "text-danger" : "text-muted", sub: "Past agreed return date" },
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

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex gap-1">
            {[
              { key: "tickets" as const, label: "Repair tickets", count: tickets.length },
              { key: "loaners" as const, label: "Loaner pool", count: loaners.length },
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
          {tab === "tickets" && (
            <div className="ml-auto flex flex-1 flex-wrap items-center justify-end gap-2">
              <div className="relative min-w-[160px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ticket, tag, asset…" className={cn(inputClass, "pl-8")} />
              </div>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={cn(selectClass, "w-auto min-w-[120px]")}>
                <option value="all">All statuses</option>
                <option value="OPEN">Open</option>
                <option value="IN_REPAIR">In repair</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            </div>
          )}
        </div>

        {tab === "tickets" && (
          <div className="divide-y divide-line">
            {filtered.map((t) => (
              <div key={t.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                        t.status === "RESOLVED"
                          ? "border-accent/25 bg-accent/10 text-accent"
                          : t.status === "IN_REPAIR"
                            ? "border-warning/25 bg-warning/10 text-warning"
                            : "border-line bg-surface-raised text-muted",
                      )}
                    >
                      {t.status === "RESOLVED" ? <CheckCircle2 className="h-4 w-4" /> : <Wrench className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-[family-name:var(--font-mono)] text-[11px] text-accent">{t.ticketNo}</span>
                        <Badge tone={t.status === "RESOLVED" ? "brand" : t.status === "IN_REPAIR" ? "warning" : "info"}>
                          {t.status.replaceAll("_", " ")}
                        </Badge>

                      </div>
                      <Link href={`/assets/${t.assetId}`} className="mt-1 block truncate text-[13px] font-medium text-foreground hover:text-accent">
                        {t.assetName}
                      </Link>
                      <p className="mt-0.5 max-w-2xl text-[11px] leading-relaxed text-muted">{t.issue}</p>
                      <p className="mt-1 text-[10px] text-muted-2">
                        {t.tag} · {t.site} · {t.vendor ?? "No vendor"} · opened {relative(t.createdAt)} by {t.openedBy}
                        {canFinance && t.cost ? ` · ${money(t.cost, t.currency ?? "NGN")}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {t.status !== "RESOLVED" && canWrite && (
                      <form
                        action={async (fd) => {
                          try {
                            await resolveRepair(fd);
                            toast?.toast({
                              title: "Repair resolved successfully",
                              detail: t.ticketNo,
                            });
                          } catch (e) {
                            toast?.toast({
                              title: "Could not resolve repair",
                              detail: e instanceof Error ? e.message : undefined,
                              tone: "error",
                            });
                          }
                        }}
                      >
                        <input type="hidden" name="ticketId" value={t.id} />
                        <button type="submit" className={cn(btn.small, "border-accent/30 bg-accent/10 text-accent")}>
                          Resolve
                        </button>
                      </form>
                    )}
                    <Link href={`/assets/${t.assetId}`} className={btn.small}>
                      Asset
                    </Link>
                  </div>
                </div>
              </div>
            ))}
            {filtered.length === 0 && <p className="p-10 text-center text-xs text-muted-2">No tickets match these filters.</p>}
          </div>
        )}

        {tab === "loaners" && (
          <div className="divide-y divide-line">
            {loaners.map((l) => {
              const d = daysUntil(l.dueDate);
              const isOverdue = l.status === "OUT" && d !== null && d < 0;
              return (
                <div key={l.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                      isOverdue ? "border-danger/25 bg-danger/10 text-danger" : l.status === "RETURNED" ? "border-accent/25 bg-accent/10 text-accent" : "border-info/25 bg-info/10 text-info",
                    )}
                  >
                    <Laptop className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/assets/${l.assetId}`} className="text-[12px] font-medium text-foreground hover:text-accent">
                        {l.assetName}
                      </Link>
                      <span className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{l.tag}</span>
                      <Badge tone={l.status === "RETURNED" ? "brand" : isOverdue ? "danger" : "info"}>
                        {l.status === "RETURNED" ? "Returned" : isOverdue ? "Overdue" : "On loan"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {l.custodian} · {l.site} · due <span className={isOverdue ? "text-danger" : ""}>{dateShort(l.dueDate)}</span>
                      {isOverdue ? ` (${Math.abs(d ?? 0)}d overdue)` : ""}
                    </p>
                  </div>
                  {l.status === "OUT" && canWrite && (
                    <form
                      action={async (fd) => {
                        try {
                          await returnLoaner(fd);
                          toast?.toast({ title: "Loaner returned successfully" });
                        } catch (e) {
                          toast?.toast({
                            title: "Could not check in loaner",
                            detail: e instanceof Error ? e.message : undefined,
                            tone: "error",
                          });
                        }
                      }}
                      className="shrink-0"
                    >
                      <input type="hidden" name="checkoutId" value={l.id} />
                      <button type="submit" className={btn.small}>
                        <RotateCcw /> Check in
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
            {loaners.length === 0 && <p className="p-10 text-center text-xs text-muted-2">No loaner activity yet.</p>}
          </div>
        )}
      </Panel>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { icon: Timer, title: "Aging SLA", body: "Tickets over 14 days are flagged for the IT Manager's weekly review." },
          { icon: CalendarClock, title: "Loaner due alerts", body: "Overdue units surface on the command center until checked in." },
          { icon: CheckCircle2, title: "State integrity", body: "Opening or resolving a repair moves the asset between Under Repair, Assigned, and Available automatically." },
        ].map((c) => (
          <div key={c.title} className="rounded-xl border border-line bg-surface-raised/50 p-3">
            <c.icon className="mb-2 h-4 w-4 text-brand" />
            <p className="text-[12px] font-medium text-foreground">{c.title}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">{c.body}</p>
          </div>
        ))}
      </div>

      {newTicket && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setNewTicket(false)} />
          <div className="relative my-auto w-full max-w-lg rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Service desk</p>
                <h2 className="text-[15px] font-semibold text-foreground">Open a repair ticket</h2>
              </div>
              <button type="button" onClick={() => setNewTicket(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              action={async (fd) => {
                try {
                  const result = await openRepair(fd);
                  if (!result.ok) {
                    toast?.toast({
                      title: "Could not open repair ticket",
                      detail: result.error,
                      tone: "error",
                    });
                    return;
                  }
                  toast?.toast({ title: "Repair ticket opened successfully" });
                  setTicketAssetId("");
                  setNewTicket(false);
                } catch (e) {
                  toast?.toast({
                    title: "Could not open repair ticket",
                    detail: e instanceof Error ? e.message : undefined,
                    tone: "error",
                  });
                }
              }}
              className="space-y-3 p-5"
            >
              <Field label="Asset" required>
                <select
                  name="assetId"
                  required
                  value={ticketAssetId}
                  onChange={(e) => setTicketAssetId(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Select asset…</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.tag} — {a.name} ({a.status})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Issue description" required>
                <textarea autoFocus name="issue" required rows={3} placeholder="Describe the fault, symptoms, and field impact…" className={cn(inputClass, "h-auto py-2")} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Vendor / OEM">
                  <select name="vendorId" className={selectClass}>
                    <option value="">Unassigned</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </Field>
                {canFinance && (
                  <>
                    <Field label="Estimated cost">
                      <input name="cost" type="number" step="0.01" placeholder="0" className={inputClass} />
                    </Field>
                    <Field label="Currency">
                      <select name="currency" defaultValue="NGN" className={selectClass}>
                        {Object.entries(CURRENCIES).map(([code]) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-line pt-3">
                <p className="text-[10px] font-[family-name:var(--font-mono)] text-muted">
                  RMA number is auto-generated as RMA-XXXX-XXXX
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setNewTicket(false)} className={btn.secondary}>
                    Cancel
                  </button>
                  <button type="submit" className={btn.primary}>
                    Open ticket
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {newLoaner && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setNewLoaner(false)} />
          <div className="relative my-auto w-full max-w-lg rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Continuity</p>
                <h2 className="text-[15px] font-semibold text-foreground">Check out a loaner</h2>
              </div>
              <button type="button" onClick={() => setNewLoaner(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              action={async (fd) => {
                try {
                  await checkoutLoaner(fd);
                  toast?.toast({ title: "Loaner issued successfully" });
                  setNewLoaner(false);
                } catch (e) {
                  toast?.toast({
                    title: "Could not check out loaner",
                    detail: e instanceof Error ? e.message : undefined,
                    tone: "error",
                  });
                }
              }}
              className="space-y-3 p-5"
            >
              <Field label="Loaner device (in stock only)" required>
                <select name="assetId" required className={selectClass}>
                  <option value="">Select a device…</option>
                  {stock.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.tag} — {a.name} ({a.site})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Custodian" required>
                <select name="custodianId" required className={selectClass}>
                  <option value="">Select person…</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.site ? ` — ${p.site}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Due back" required>
                <input name="dueDate" type="date" required className={inputClass} />
              </Field>
              <p className="text-[10px] leading-relaxed text-muted-2">
                Checking out a loaner moves the asset to Assigned and creates a custody trail entry. {stock.length} unit(s) currently available in the pool.
              </p>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setNewLoaner(false)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" className={btn.primary}>
                  Check out
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
