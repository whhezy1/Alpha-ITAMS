"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  Search,
  Plus,
  Upload,
  ScanLine,
  ChevronRight,
  X,
  Boxes,
  Laptop,
  Server,
  KeyRound,
  AlertTriangle,
  CalendarClock,
  Filter,
  ArrowUpDown,
} from "lucide-react";
import { createAsset } from "@/app/actions/assets";
import { CATEGORY_KIND_LABEL, CURRENCIES, STATUS_META } from "@/lib/constants";
import { dateShort, money } from "@/lib/format";
import { ImportAssetsModal } from "@/components/ImportAssetsModal";
import { useToast, queuePendingToast } from "@/components/Toast";
import {
  Badge,
  Field,
  PageHeader,
  Panel,
  StatusBadge,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";

export type AssetRow = {
  id: string;
  tag: string;
  name: string;
  model: string | null;
  assetType: string;
  category: string;
  categoryKind: string;
  status: string;
  condition: string;
  site: string;
  siteId: string | null;
  country: string;
  businessUnit: string;
  custodian: string | null;
  custodianId: string | null;
  serial: string | null;
  warrantyExpiry: string | null;
  warrantyDays: number | null;
  renewalDate: string | null;
  acquisitionCost: number | null;
  currency: string | null;
  seats: number | null;
  assignedSeats: number | null;
};

export type Option = { id: string; label: string; kind?: string };

export type AssetStats = {
  total: number;
  assigned: number;
  inStock: number;
  repair: number;
  warranty: number;
  missing: number;
};

const FLAGS: Record<string, string> = { NG: "🇳🇬", GH: "🇬🇭", CI: "🇨🇮" };

function SubmitBtn({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={btn.primary} disabled={pending}>
      {pending ? "Saving…" : label}
    </button>
  );
}

export default function AssetsClient({
  rows,
  total,
  stats,
  page: currentPage,
  totalPages,
  pageSize,
  initialQuery = "",
  initialStatus = "all",
  initialKind = "all",
  initialCountry = "all",
  initialSite = "all",
  categories,
  sites,
  custodians,
  externalCustodians = [],
  canWrite,
  canFinance,
  openNew,
}: {
  rows: AssetRow[];
  total: number;
  stats: AssetStats;
  page: number;
  totalPages: number;
  pageSize: number;
  initialQuery?: string;
  initialStatus?: string;
  initialKind?: string;
  initialCountry?: string;
  initialSite?: string;
  categories: Option[];
  sites: Option[];
  custodians: Option[];
  externalCustodians?: Option[];
  canWrite: boolean;
  canFinance: boolean;
  openNew: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(openNew);
  const [importOpen, setImportOpen] = useState(false);
  // Filters live in the URL (server-side pagination); local state mirrors the
  // inputs and pushes changes back through router.replace, debounced for text.
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState(initialStatus);
  const [kind, setKind] = useState(initialKind);
  const [country, setCountry] = useState(initialCountry);
  const [site, setSite] = useState(initialSite);
  const [selectedCategory, setSelectedCategory] = useState(categories[0]?.id ?? "");
  const formRef = useRef<HTMLFormElement>(null);

  const selectedCat = categories.find((c) => c.id === selectedCategory);
  const isSoftware = selectedCat?.kind === "SOFTWARE";

  function applyFilters(next: {
    query?: string;
    status?: string;
    kind?: string;
    country?: string;
    site?: string;
    page?: number;
    pageSize?: number;
  }) {
    const params = new URLSearchParams();
    const q = (next.query ?? query).trim();
    const st = next.status ?? status;
    const kd = next.kind ?? kind;
    const co = next.country ?? country;
    const si = next.site ?? site;
    const pg = next.page ?? 1;
    const ps = next.pageSize ?? pageSize;
    if (q) params.set("q", q);
    if (st && st !== "all") params.set("status", st);
    if (kd && kd !== "all") params.set("kind", kd);
    if (co && co !== "all") params.set("country", co);
    if (si && si !== "all") params.set("site", si);
    if (pg > 1) params.set("page", String(pg));
    if (ps !== 20) params.set("pageSize", String(ps));
    const qs = params.toString();
    router.replace(qs ? `/assets?${qs}` : "/assets", { scroll: false });
  }

  // Debounce free-text search so typing does not hammer the server per key.
  const debounceRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (query === initialQuery) return;
    window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => applyFilters({ query, page: 1 }), 350);
    return () => window.clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const paged = rows;
  const current = currentPage;

  function closeModal() {
    setModalOpen(false);
    if (openNew) applyFilters({ page: currentPage });
  }

  const filtersActive = status !== "all" || kind !== "all" || country !== "all" || site !== "all" || query;

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Central CMDB"
        title="Asset Registry"
        description="Every hardware and digital entitlement, mapped to country, business unit, site, and named custodian."
        actions={
          <>
            {canWrite && (
              <button type="button" onClick={() => setImportOpen(true)} className={btn.secondary}>
                <Upload /> Import CSV
              </button>
            )}
            <Link href="/audits" className={btn.secondary}>
              <ScanLine /> Scan
            </Link>
            {canWrite && (
              <button type="button" onClick={() => setModalOpen(true)} className={btn.primary}>
                <Plus /> Register asset
              </button>
            )}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total", value: stats.total, icon: Boxes, tone: "text-foreground" },
          { label: "Assigned", value: stats.assigned, icon: Laptop, tone: "text-accent" },
          { label: "Available", value: stats.inStock, icon: Server, tone: "text-info" },
          { label: "Under repair", value: stats.repair, icon: Server, tone: "text-warning" },
          { label: "Warranty ≤90d", value: stats.warranty, icon: CalendarClock, tone: "text-warning" },
          { label: "Missing/lost", value: stats.missing, icon: AlertTriangle, tone: "text-danger" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-surface-raised/60 px-3 py-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-2">{s.label}</span>
              <s.icon className={cn("h-3.5 w-3.5", s.tone)} />
            </div>
            <p className={cn("mt-1 text-[18px] font-semibold leading-none tabular", s.tone)}>{s.value}</p>
          </div>
        ))}
      </div>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tag, name, serial, custodian…"
              className={cn(inputClass, "pl-8")}
            />
          </div>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              applyFilters({ status: e.target.value, page: 1 });
            }}
            className={cn(selectClass, "w-auto min-w-[130px]")}
          >
            <option value="all">All statuses</option>
            {["Ordered", "In Stock", "Assigned", "Under Repair", "Missing/Lost", "Retired/Disposed"].map((s) => (
              <option key={s} value={s}>
                {STATUS_META[s]?.label ?? s}
              </option>
            ))}
          </select>
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              applyFilters({ kind: e.target.value, page: 1 });
            }}
            className={cn(selectClass, "w-auto min-w-[150px]")}
          >
            <option value="all">All categories</option>
            {Object.entries(CATEGORY_KIND_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              applyFilters({ country: e.target.value, page: 1 });
            }}
            className={cn(selectClass, "w-auto min-w-[110px]")}
          >
            <option value="all">All countries</option>
            <option value="NG">Nigeria</option>
            <option value="GH">Ghana</option>
            <option value="CI">Côte d&apos;Ivoire</option>
          </select>
          <select
            value={site}
            onChange={(e) => {
              setSite(e.target.value);
              applyFilters({ site: e.target.value, page: 1 });
            }}
            className={cn(selectClass, "w-auto min-w-[150px]")}
          >
            <option value="all">All sites</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          {filtersActive && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setStatus("all");
                setKind("all");
                setCountry("all");
                setSite("all");
                router.replace("/assets", { scroll: false });
              }}
              className={btn.ghost}
            >
              <X /> Reset
            </button>
          )}
          <span className="ml-auto flex items-center gap-1 text-[11px] text-muted-2">
            <Filter className="h-3 w-3" /> {total} results
          </span>
        </div>

        {/* Desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[980px] text-left">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted-2">
                <th className="px-4 py-2.5 font-medium">Asset</th>
                <th className="px-4 py-2.5 font-medium">Category</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Site</th>
                <th className="px-4 py-2.5 font-medium">Custodian</th>
                <th className="px-4 py-2.5 font-medium">Warranty</th>
                {canFinance && <th className="px-4 py-2.5 text-right font-medium">Cost</th>}
                <th className="w-8 px-2 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paged.map((r) => (
                <tr key={r.id} className="group text-[12px] transition hover:bg-surface-raised/60">
                  <td className="px-4 py-2.5">
                    <Link href={`/assets/${r.id}`} className="flex items-center gap-2.5">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-border bg-surface-raised text-muted">
                        {r.categoryKind === "SOFTWARE" ? (
                          <KeyRound className="h-3.5 w-3.5" />
                        ) : r.categoryKind === "INFRASTRUCTURE" ? (
                          <Server className="h-3.5 w-3.5" />
                        ) : (
                          <Laptop className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block max-w-[260px] truncate font-medium text-foreground group-hover:text-accent">
                          {r.name}
                        </span>
                        <span className="block font-[family-name:var(--font-mono)] text-[10px] text-muted-2">
                          {r.tag}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="block text-muted">{r.category}</span>
                    <span className="block text-[10px] text-muted-2">
                      {r.categoryKind === "END_USER"
                        ? "End-user"
                        : r.categoryKind === "INFRASTRUCTURE"
                          ? "Infrastructure"
                          : "Software"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-1.5 text-muted">
                      <span>{FLAGS[r.country]}</span>
                      <span className="max-w-[150px] truncate">{r.site}</span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {r.custodian ? (
                      <span className="block max-w-[150px] truncate text-muted">{r.custodian}</span>
                    ) : (
                      <span className="text-muted-2">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {r.assetType === "SOFTWARE" ? (
                      <span className="text-[11px] text-muted">
                        {r.assignedSeats}/{r.seats} seats · {dateShort(r.renewalDate)}
                      </span>
                    ) : r.warrantyDays === null ? (
                      <span className="text-muted-2">—</span>
                    ) : (
                      <Badge
                        tone={
                          r.warrantyDays < 0 ? "muted" : r.warrantyDays <= 30 ? "danger" : r.warrantyDays <= 90 ? "warning" : "neutral"
                        }
                      >
                        {r.warrantyDays < 0 ? "Expired" : `${r.warrantyDays}d`}
                      </Badge>
                    )}
                  </td>
                  {canFinance && (
                    <td className="px-4 py-2.5 text-right">
                      <span className="tabular text-foreground">
                        {money(r.acquisitionCost, r.currency ?? "NGN")}
                      </span>
                    </td>
                  )}
                  <td className="px-2 py-2.5">
                    <ChevronRight className="h-3.5 w-3.5 text-muted-2 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={canFinance ? 8 : 7} className="px-4 py-12 text-center text-xs text-muted-2">
                    No assets match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="divide-y divide-line md:hidden">
          {paged.map((r) => (
            <Link key={r.id} href={`/assets/${r.id}`} className="block p-3 transition hover:bg-surface-raised/60">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-foreground">{r.name}</p>
                  <p className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{r.tag}</p>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                <span>{FLAGS[r.country]} {r.site}</span>
                <span>{r.category}</span>
                {r.custodian && <span className="truncate">{r.custodian}</span>}
                {canFinance && <span className="ml-auto tabular">{money(r.acquisitionCost, r.currency ?? "NGN")}</span>}
              </div>
            </Link>
          ))}
          {paged.length === 0 && <p className="p-8 text-center text-xs text-muted-2">No assets match these filters.</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2.5 text-[11px] text-muted">
          <span>
            Showing {total === 0 ? 0 : (current - 1) * pageSize + 1}–
            {Math.min(current * pageSize, total)} of {total}
          </span>
          <div className="flex items-center gap-1.5">
            <select
              value={pageSize}
              onChange={(e) => applyFilters({ pageSize: Number(e.target.value), page: 1 })}
              className="h-7 rounded-md border border-border bg-white px-1.5 text-[11px]"
            >
              {[20, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} / page
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => applyFilters({ page: Math.max(1, current - 1) })}
              disabled={current === 1}
              className={cn(btn.small, "disabled:opacity-40")}
            >
              Prev
            </button>
            <span className="px-1 tabular">
              {current} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => applyFilters({ page: Math.min(totalPages, current + 1) })}
              disabled={current === totalPages}
              className={cn(btn.small, "disabled:opacity-40")}
            >
              Next
            </button>
          </div>
        </div>
      </Panel>

      <p className="mt-3 flex items-center gap-1.5 text-[10px] text-muted-2">
        <ArrowUpDown className="h-3 w-3" /> Tip: press <kbd className="rounded border border-line px-1">⌘K</kbd> to jump between modules. Cost fields are visible only to Finance and IT leadership.
      </p>

      {/* New asset modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[70] overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={closeModal} />
          <div
            className="relative mx-auto flex min-h-full w-full max-w-3xl items-center justify-center"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            <div className="w-full rounded-2xl border border-border bg-surface shadow-xl shadow-[#141414]/10">
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">New record</p>
                  <h2 className="text-[15px] font-semibold text-foreground">Register an asset</h2>
                </div>
                <button type="button" onClick={closeModal} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form
                ref={formRef}
                action={async (fd) => {
                  const assetName = String(fd.get("name") ?? "") || undefined;
                  try {
                    const result = await createAsset(fd);
                    if (!result.ok) {
                      toast?.toast({
                        title: "Could not register asset",
                        detail: result.error,
                        tone: "error",
                      });
                      return;
                    }
                    toast?.toast({ title: "Asset created successfully", detail: assetName });
                    closeModal();
                  } catch (e) {
                    // createAsset ends with redirect() to the new asset page —
                    // that NEXT_REDIRECT "error" is success, not failure. Queue
                    // the success toast for the destination page and rethrow
                    // untouched so Next performs the navigation.
                    const digest = (e as { digest?: unknown } | null)?.digest;
                    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) {
                      queuePendingToast({ title: "Asset created successfully", detail: assetName });
                      throw e;
                    }
                    toast?.toast({
                      title: "Could not register asset",
                      detail: e instanceof Error ? e.message : undefined,
                      tone: "error",
                    });
                  }
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    formRef.current?.requestSubmit();
                  }
                }}
                className="space-y-4 p-5"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Asset name" required className="sm:col-span-2">
                    <input name="name" required placeholder="e.g. Dell Latitude 7440 Laptop" className={inputClass} />
                  </Field>
                  <Field label="Category" required>
                    <select
                      name="categoryId"
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      className={selectClass}
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Site / branch" required>
                    <select name="siteId" required className={selectClass}>
                      <option value="">Select site…</option>
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Manufacturer" required>
                    <input name="manufacturer" required placeholder="Dell / HP / Cisco…" className={inputClass} />
                  </Field>
                  <Field label="Model">
                    <input name="model" className={inputClass} />
                  </Field>
                  <Field label="Serial number">
                    <input name="serial" placeholder="Scan or type serial" className={inputClass} />
                  </Field>
                  <Field label="Status">
                    <select name="status" defaultValue="In Stock" className={selectClass}>
                      <option value="Ordered">Ordered</option>
                      <option value="In Stock">Available</option>
                      <option value="Assigned">Assigned</option>
                    </select>
                  </Field>
                  <Field label="MAC address" hint="Hardware only">
                    <input name="macAddress" placeholder="A4:12:34:56:78:9A" className={inputClass} />
                  </Field>
                  <Field label="IMEI" hint="Rugged phones / tablets">
                    <input name="imei" className={inputClass} />
                  </Field>
                  <Field label="Condition">
                    <select name="condition" defaultValue="Excellent" className={selectClass}>
                      {["Excellent", "Good", "Fair", "Poor"].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Custodian" hint="Required if assigning now">
                    <select name="custodianId" className={selectClass}>
                      <option value="">Unassigned</option>
                      <optgroup label="Account users">
                        {custodians.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </optgroup>
                      {externalCustodians.length > 0 && (
                        <optgroup label="External users (no account)">
                          {externalCustodians.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </Field>
                  {canFinance && (
                    <>
                      <Field label="Acquisition cost" required>
                        <input name="acquisitionCost" type="number" step="0.01" min="0.01" required placeholder="0" className={inputClass} />
                      </Field>
                      <Field label="Currency">
                        <select name="currency" defaultValue="NGN" className={selectClass}>
                          {Object.entries(CURRENCIES).map(([code, meta]) => (
                            <option key={code} value={code}>
                              {code} — {meta.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </>
                  )}
                  <Field label="Purchase date" required>
                    <input name="purchaseDate" type="date" required className={inputClass} />
                  </Field>
                  <Field label="Warranty expiry">
                    <input name="warrantyExpiry" type="date" className={inputClass} />
                  </Field>
                  {isSoftware && (
                    <>
                      <Field label="Seats purchased">
                        <input name="seats" type="number" defaultValue={1} min={1} className={inputClass} />
                      </Field>
                      <Field label="Renewal date">
                        <input name="renewalDate" type="date" className={inputClass} />
                      </Field>
                    </>
                  )}
                  <Field label="Notes" className="sm:col-span-2">
                    <textarea
                      name="notes"
                      rows={2}
                      placeholder="Anything the next technician should know…"
                      className="w-full rounded-lg border border-border bg-white px-3 py-2 text-[13px] text-foreground placeholder:text-muted-2 outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/15"
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-muted-2">
                      Asset name, category, site, manufacturer, acquisition cost and purchase date
                      must be filled in before registering.
                    </span>
                    <span className="text-[10px] text-muted-2">
                      Asset ID is auto-generated as <span className="font-[family-name:var(--font-mono)]">AMG-IT-YYYY-XXXX</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={closeModal} className={btn.secondary}>
                      Cancel
                    </button>
                    <SubmitBtn label="Create asset" />
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
      {importOpen && (
        <ImportAssetsModal
          categories={categories}
          sites={sites}
          onClose={() => setImportOpen(false)}
        />
      )}
    </div>
  );
}
