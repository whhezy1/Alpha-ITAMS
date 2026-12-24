"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { auditQueryString } from "@/lib/audit-filter";
import { describeAudit } from "@/lib/audit-present";
import {
  ScrollText,
  Search,
  Download,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  Users,
  Database,
  Fingerprint,
  Filter,
  Lock,
  Globe2,
  X,
} from "lucide-react";
import { Avatar, Badge, Field, PageHeader, Panel, btn, cn, inputClass, selectClass } from "@/components/ui";

type LogRow = {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string | null;
  actorName: string;
  ip: string;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: string;
  assetId: string | null;
};

type Tone = "neutral" | "brand" | "info" | "warning" | "danger" | "muted";

function actionTone(action: string): Tone {
  if (/APPROV/.test(action)) return "warning";
  if (/MISSING|VARIANCE|MISPLACED|LOST/.test(action)) return "danger";
  if (/SIGNED|VERIFIED|COMPLETED|CLEARED|RETURNED|RECLAIMED/.test(action)) return "brand";
  if (/CREATED|ASSIGNED|OPENED|STARTED|RECEIVED/.test(action)) return "info";
  return "neutral";
}

function actionLabel(action: string): string {
  return action
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function utcStamp(iso: string): string {
  const d = new Date(iso);
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)} UTC`;
}

function pretty(json: string | null): string | null {
  if (!json) return null;
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}

export function AuditLogClient({
  logs,
  total,
  totalEvents,
  distinctActors,
  page,
  totalPages,
  initialQuery = "",
  initialActor = "all",
  initialEntity = "all",
  initialAction = "all",
  actors,
  entities,
  actions,
  canExport,
  labels,
}: {
  logs: LogRow[];
  total: number;
  totalEvents: number;
  distinctActors: number;
  page: number;
  totalPages: number;
  initialQuery?: string;
  initialActor?: string;
  initialEntity?: string;
  initialAction?: string;
  actors: string[];
  entities: string[];
  actions: string[];
  canExport: boolean;
  /** Human labels for the ids referenced by this page of events. */
  labels: Record<string, string>;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [actor, setActor] = useState(initialActor);
  const [entity, setEntity] = useState(initialEntity);
  const [action, setAction] = useState(initialAction);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Server-side filtering/pagination: controls write URL params and the
  // server returns exactly one page of 40 events.
  function applyFilters(next: {
    q?: string;
    actor?: string;
    entity?: string;
    action?: string;
    page?: number;
  }) {
    const qs = auditQueryString({
      q: next.q ?? query,
      actor: next.actor ?? actor,
      entity: next.entity ?? entity,
      action: next.action ?? action,
      page: next.page ?? 1,
    });
    router.replace(`/audit-log${qs}`, { scroll: false });
  }

  const debounceRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (query === initialQuery) return;
    window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => applyFilters({ q: query, page: 1 }), 350);
    return () => window.clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const visible = logs;
  const filteredCount = total;

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function resetFilters() {
    setQuery("");
    setActor("all");
    setEntity("all");
    setAction("all");
    router.replace("/audit-log", { scroll: false });
  }

  const exportHref = `/api/audit-log/export${auditQueryString({ q: query, actor, entity, action })}`;
  const uniqueActors = distinctActors;
  const filterActive = query || actor !== "all" || entity !== "all" || action !== "all";

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Immutable evidence"
        title="Audit Trail"
        description="Every change is recorded with who made it, when, and — in plain language — what changed. The exact before/after payload stays one click away, and records cannot be edited or deleted."
        actions={
          canExport ? (
            <>
              <a href={exportHref} className={btn.secondary}>
                <Download /> Export filtered
              </a>
              <span className={cn(btn.primary, "cursor-default")}>
                <ShieldCheck /> Append-only
              </span>
            </>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Events retained", value: totalEvents, icon: ScrollText, tone: "text-brand", sub: "Append-only, all history" },
          { label: "Distinct actors", value: uniqueActors, icon: Users, tone: "text-info", sub: "Human + automation" },
          { label: "Entity types", value: entities.length, icon: Database, tone: "text-muted", sub: "Assets, custody, licences…" },
          { label: "Immutability", value: "On", icon: Lock, tone: "text-accent", sub: "No update or delete path" },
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
        <div className="border-b border-line p-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search actor, entity, IP or any recorded value…"
                className={cn(inputClass, "pl-8")}
              />
            </div>
            <Field label="Actor" className="w-full sm:w-[160px]">
              <select
                value={actor}
                onChange={(e) => {
                  setActor(e.target.value);
                  applyFilters({ actor: e.target.value, page: 1 });
                }}
                className={selectClass}
              >
                <option value="all">All actors</option>
                {actors.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Entity" className="w-full sm:w-[150px]">
              <select
                value={entity}
                onChange={(e) => {
                  setEntity(e.target.value);
                  applyFilters({ entity: e.target.value, page: 1 });
                }}
                className={selectClass}
              >
                <option value="all">All entities</option>
                {entities.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Action" className="w-full sm:w-[190px]">
              <select
                value={action}
                onChange={(e) => {
                  setAction(e.target.value);
                  applyFilters({ action: e.target.value, page: 1 });
                }}
                className={selectClass}
              >
                <option value="all">All actions</option>
                {actions.map((a) => (
                  <option key={a} value={a}>
                    {actionLabel(a)}
                  </option>
                ))}
              </select>
            </Field>
            {filterActive && (
              <button type="button" onClick={resetFilters} className={cn(btn.secondary, "h-9")}>
                <X /> Clear
              </button>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-2">
            <span className="flex items-center gap-1">
              <Filter className="h-3 w-3" /> {filteredCount} of {totalEvents} events
            </span>
            <span className="flex items-center gap-1">
              <Fingerprint className="h-3 w-3 text-brand" /> Each event carries a unique immutable ID and source IP.
            </span>
            <span className="ml-auto flex items-center gap-1">
              <Globe2 className="h-3 w-3" /> Times stored and displayed in UTC
            </span>
          </div>
        </div>

        {/* Desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[900px] text-left">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted-2">
                <th className="w-8 px-2 py-2.5" />
                <th className="px-3 py-2.5 font-medium">UTC timestamp</th>
                <th className="px-3 py-2.5 font-medium">Actor</th>
                <th className="px-3 py-2.5 font-medium">Action</th>
                <th className="px-3 py-2.5 font-medium">Entity</th>
                <th className="px-3 py-2.5 font-medium">IP</th>
                <th className="px-3 py-2.5 text-right font-medium">What changed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((log) => {
                const open = expanded.has(log.id);
                const before = pretty(log.beforeJson);
                const after = pretty(log.afterJson);
                const { sentence } = describeAudit({ ...log, labels });
                const entityLabel = labels[log.entityId];
                return (
                  <Fragment key={log.id}>
                    <tr
                      className={cn("cursor-pointer text-[12px] transition hover:bg-surface-raised", open && "bg-surface-raised/50")}
                      onClick={() => toggle(log.id)}
                    >
                      <td className="px-2 py-2.5 text-muted-2">
                        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-[family-name:var(--font-mono)] text-[10px] text-muted">
                        {utcStamp(log.createdAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <Avatar name={log.actorName} hue={(log.actorName.length * 37) % 360} size={22} />
                          <span className="max-w-[140px] truncate text-foreground">{log.actorName}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={actionTone(log.action)}>{actionLabel(log.action)}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="text-muted">{log.entityType}</span>
                        <span
                          className="ml-1 inline-block max-w-[190px] truncate align-bottom text-[11px] text-foreground"
                          title={log.entityId}
                        >
                          {entityLabel ?? log.entityId}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{log.ip}</td>
                      <td className="px-3 py-2.5">
                        <span className="line-clamp-2 text-[11px] leading-snug text-muted">{sentence}</span>
                      </td>
                    </tr>
                    {open && (
                      <tr className="bg-surface-raised">
                        <td colSpan={7} className="px-4 py-3">
                          <div className="rounded-lg border border-line bg-surface-2 px-3 py-2.5">
                            <p className="text-[12px] leading-relaxed text-foreground">{sentence}</p>
                            {(before || after) && (
                              <details className="group mt-2">
                                <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-2 hover:text-foreground [&::-webkit-details-marker]:hidden">
                                  <ChevronRight className="h-3 w-3 transition group-open:rotate-90" />
                                  Raw payload
                                </summary>
                                <div className="mt-2 grid grid-cols-1 gap-3 lg:grid-cols-2">
                                  <div>
                                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-2">Before</p>
                                    <pre className="max-h-52 overflow-auto rounded-lg border border-line bg-surface p-3 font-[family-name:var(--font-mono)] text-[10px] leading-relaxed text-muted scroll-thin">
                                      {before ?? "No snapshot recorded."}
                                    </pre>
                                  </div>
                                  <div>
                                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-2">After</p>
                                    <pre className="max-h-52 overflow-auto rounded-lg border border-line bg-surface p-3 font-[family-name:var(--font-mono)] text-[10px] leading-relaxed text-accent/90 scroll-thin">
                                      {after ?? "No snapshot recorded."}
                                    </pre>
                                  </div>
                                </div>
                              </details>
                            )}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-2">
                            <span className="flex items-center gap-1">
                              <Lock className="h-3 w-3 text-brand" /> Event {log.id}
                            </span>
                            {log.assetId && (
                              <Link href={`/assets/${log.assetId}`} className="text-accent hover:underline">
                                Open linked asset
                              </Link>
                            )}
                            <span className="ml-auto">Source IP {log.ip} · actor {log.actorId ?? "system"}</span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="divide-y divide-line md:hidden">
          {visible.map((log) => {
            const open = expanded.has(log.id);
            const before = pretty(log.beforeJson);
            const after = pretty(log.afterJson);
            const { sentence } = describeAudit({ ...log, labels });
            const entityLabel = labels[log.entityId];
            return (
              <div key={log.id} className="p-3">
                <button type="button" onClick={() => toggle(log.id)} className="flex w-full items-start gap-2 text-left">
                  <Avatar name={log.actorName} hue={(log.actorName.length * 37) % 360} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[12px] font-medium text-foreground">{log.actorName}</span>
                      <Badge tone={actionTone(log.action)}>{actionLabel(log.action)}</Badge>
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted-2">
                      {log.entityType} · {entityLabel ?? log.entityId}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">{sentence}</p>
                    <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[9px] text-muted-2">{utcStamp(log.createdAt)}</p>
                  </div>
                  {open ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-2" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-2" />
                  )}
                </button>
                {open && (
                  <div className="mt-2 space-y-2 pl-9">
                    {(before || after) && (
                      <details className="group">
                        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-2 hover:text-foreground [&::-webkit-details-marker]:hidden">
                          <ChevronRight className="h-3 w-3 transition group-open:rotate-90" />
                          Raw payload
                        </summary>
                        <div className="mt-2 space-y-2">
                          <pre className="max-h-40 overflow-auto rounded-lg border border-line bg-surface-2 p-2 font-[family-name:var(--font-mono)] text-[10px] text-muted">
                            {before ?? "No snapshot recorded."}
                          </pre>
                          <pre className="max-h-40 overflow-auto rounded-lg border border-line bg-surface-2 p-2 font-[family-name:var(--font-mono)] text-[10px] text-accent/90">
                            {after ?? "No snapshot recorded."}
                          </pre>
                        </div>
                      </details>
                    )}
                    <p className="text-[9px] text-muted-2">
                      IP {log.ip} · event {log.id}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {visible.length === 0 && (
          <div className="px-4 py-12 text-center">
            <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-muted-2" />
            <p className="text-sm font-medium text-foreground">No audit events match these filters</p>
            <p className="mt-1 text-xs text-muted-2">Try a different actor, entity, or search term.</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5 text-[11px] text-muted">
          <span>
            Showing {filteredCount === 0 ? 0 : (page - 1) * 40 + 1}–{Math.min(page * 40, filteredCount)} of {filteredCount}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyFilters({ page: Math.max(1, page - 1) })}
              disabled={page === 1}
              className={cn(btn.small, "disabled:opacity-40")}
            >
              Prev
            </button>
            <span className="px-1 tabular">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => applyFilters({ page: Math.min(totalPages, page + 1) })}
              disabled={page === totalPages}
              className={cn(btn.small, "disabled:opacity-40")}
            >
              Next
            </button>
          </div>
        </div>
      </Panel>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-2">
        <span className="flex items-center gap-1">
          <Lock className="h-3 w-3 text-brand" /> Append-only storage: the application has no update or delete path for audit events.
        </span>
        <span className="flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" /> Suitable for ISO 27001 evidence and internal investigations.
        </span>
      </div>
    </div>
  );
}
