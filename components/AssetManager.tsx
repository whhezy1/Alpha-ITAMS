"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { updateAssetDetails } from "@/app/actions/assets";
import { LIFECYCLE_STATES, STATUS_META } from "@/lib/constants";
import { Badge, Field, StatusBadge, btn, cn, inputClass, selectClass } from "@/components/ui";
import { useToast } from "@/components/Toast";

export type ManagedAsset = {
  id: string;
  tag: string;
  name: string;
  assetType: string;
  status: string;
  condition: string;
  categoryId: string;
  categoryName: string;
  siteId: string | null;
  siteLabel: string;
  serial: string | null;
  macAddress: string | null;
  imei: string | null;
  manufacturer: string | null;
  model: string | null;
  custodianId: string | null;
  externalCustodianId: string | null;
  custodianName: string | null;
  purchaseDate: string | null;
  warrantyExpiry: string | null;
  acquisitionCost: number | null;
  currency: string | null;
  seats: number | null;
  renewalDate: string | null;
  notes: string | null;
  issues: string[];
};

export type AssetOption = { id: string; label: string; kind?: string };

type FormState = Record<string, string>;

const CONDITIONS = ["Excellent", "Good", "Fair", "Poor"];

function toFormState(asset: ManagedAsset): FormState {
  return {
    name: asset.name,
    categoryId: asset.categoryId,
    siteId: asset.siteId ?? "",
    manufacturer: asset.manufacturer ?? "",
    model: asset.model ?? "",
    serial: asset.serial ?? "",
    macAddress: asset.macAddress ?? "",
    imei: asset.imei ?? "",
    condition: asset.condition,
    custodianId: asset.externalCustodianId
      ? `ext:${asset.externalCustodianId}`
      : asset.custodianId ?? "none",
    purchaseDate: asset.purchaseDate?.slice(0, 10) ?? "",
    warrantyExpiry: asset.warrantyExpiry?.slice(0, 10) ?? "",
    acquisitionCost: asset.acquisitionCost !== null ? String(asset.acquisitionCost) : "",
    currency: asset.currency ?? "NGN",
    seats: asset.seats !== null ? String(asset.seats) : "",
    renewalDate: asset.renewalDate?.slice(0, 10) ?? "",
    notes: asset.notes ?? "",
  };
}

export function AssetManager({
  assets: initialAssets,
  total: initialTotal,
  attentionCount: initialAttention,
  categories,
  sites,
  custodians,
  canManage = true,
}: {
  assets: ManagedAsset[];
  total: number;
  attentionCount: number;
  categories: AssetOption[];
  sites: AssetOption[];
  custodians: AssetOption[];
  /** False for read-only Internal Control accounts: no Edit actions. */
  canManage?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [assets, setAssets] = useState<ManagedAsset[]>(initialAssets);
  const [total, setTotal] = useState(initialTotal);
  const [attentionCount, setAttentionCount] = useState(initialAttention);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 40;
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<ManagedAsset | null>(null);
  const [form, setForm] = useState<FormState>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  const statuses = useMemo(
    () => [...LIFECYCLE_STATES],
    [],
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Server-paginated fetch (debounced) — only one page of assets at a time.
  const fetchRef = useRef(0);
  async function fetchPage(nextPage = page) {
    const ticket = ++fetchRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (attentionOnly) params.set("attention", "1");
      params.set("page", String(nextPage));
      params.set("pageSize", String(pageSize));
      const res = await fetch(`/api/admin/assets?${params.toString()}`, {
        headers: { "Cache-Control": "no-store" },
      });
      if (!res.ok || ticket !== fetchRef.current) return;
      const data = (await res.json()) as {
        assets: ManagedAsset[];
        total: number;
        attentionCount: number;
        page: number;
      };
      setAssets(data.assets);
      setTotal(data.total);
      setAttentionCount(data.attentionCount);
      setPage(data.page);
    } catch {
      // transient — next filter/page change retries
    } finally {
      if (ticket === fetchRef.current) setLoading(false);
    }
  }

  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setPage(1);
    const timer = window.setTimeout(() => void fetchPage(1), 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, statusFilter, attentionOnly]);

  const visible = assets;

  const selectedCategory = categories.find((c) => c.id === form.categoryId);
  const isSoftware = selectedCategory?.kind === "SOFTWARE" || editing?.assetType === "SOFTWARE";

  function openEdit(asset: ManagedAsset) {
    setEditing(asset);
    setForm(toFormState(asset));
    setError("");
  }

  function setField(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const fd = new FormData();
    fd.set("assetId", editing.id);
    for (const [key, value] of Object.entries(form)) fd.set(key, value);
    setError("");
    startTransition(async () => {
      const result = await updateAssetDetails(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(`Asset ${editing.tag} updated — the change is now reflected in the main Asset Registry.`);
      toast?.toast({ title: "Asset updated successfully", detail: editing.tag });
      setEditing(null);
      await fetchPage(page);
      router.refresh();
    });
  }

  return (
    <div>
      {notice && (
        <p className="mb-3 flex items-start gap-1.5 rounded-lg border border-brand/25 bg-brand/10 px-3 py-2 text-[12px] text-foreground">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> {notice}
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tag, serial, name…"
            aria-label="Search assets"
            className={cn(inputClass, "h-9 pl-9")}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={cn(selectClass, "h-9 w-auto min-w-[170px]")}
          aria-label="Filter by status"
        >
          <option value="all">All statuses</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {STATUS_META[status]?.label ?? status}
            </option>
          ))}
        </select>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-white px-2.5 py-2 text-[12px] font-medium text-muted transition hover:bg-surface-raised has-[:checked]:border-warning/40 has-[:checked]:bg-warning/[0.07] has-[:checked]:text-foreground">
          <input
            type="checkbox"
            checked={attentionOnly}
            onChange={(e) => setAttentionOnly(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#B7791F]"
          />
          <AlertTriangle className="h-3.5 w-3.5 text-warning" />
          Needs attention only ({attentionCount})
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[820px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface-raised/70 text-[10px] uppercase tracking-wider text-muted-2">
                <th className="px-4 py-2.5 font-medium">Tag</th>
                <th className="px-4 py-2.5 font-medium">Asset</th>
                <th className="px-4 py-2.5 font-medium">Serial</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Checks</th>
                {canManage && <th className="px-4 py-2.5 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((asset) => (
                <tr key={asset.id} className="transition hover:bg-surface-raised/50">
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-foreground">
                      {asset.tag}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="block font-medium text-foreground">{asset.name}</span>
                    <span className="block text-[10px] text-muted-2">
                      {asset.categoryName} · {asset.siteLabel}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted">
                    {asset.serial || <span className="text-warning">— missing —</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={asset.status} />
                  </td>
                  <td className="px-4 py-2.5">
                    {asset.issues.length === 0 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-accent" /> Clean
                      </span>
                    ) : (
                      <span className="flex flex-wrap gap-1" title={asset.issues.join("\n")}>
                        {asset.issues.slice(0, 2).map((issue) => (
                          <Badge key={issue} tone="warning">
                            {issue.length > 34 ? `${issue.slice(0, 34)}…` : issue}
                          </Badge>
                        ))}
                        {asset.issues.length > 2 && <Badge tone="warning">+{asset.issues.length - 2} more</Badge>}
                      </span>
                    )}
                  </td>
                  {canManage && (
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end">
                        <button type="button" onClick={() => openEdit(asset)} className={btn.small}>
                          <Pencil /> Edit
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-8 text-center text-muted">
                    No assets match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-2">
          Showing {visible.length === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} assets · {attentionCount} flagged for attention{loading ? " · loading…" : ""}.{" "}
          {canManage
            ? "Edits here write to the same Asset records used by the main web — the Registry, profiles, dashboard, reports and public tracker update immediately, and every change is audit-logged."
            : "Read-only view — asset corrections are made by Super Admin / Head of IT accounts."}
        </p>
        <div className="flex items-center gap-1.5 text-[11px] text-muted">
          <button
            type="button"
            onClick={() => void fetchPage(Math.max(1, page - 1))}
            disabled={page === 1 || loading}
            className={cn(btn.small, "disabled:opacity-40")}
          >
            Prev
          </button>
          <span className="px-1 tabular">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => void fetchPage(Math.min(totalPages, page + 1))}
            disabled={page === totalPages || loading}
            className={cn(btn.small, "disabled:opacity-40")}
          >
            Next
          </button>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setEditing(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Edit asset ${editing.tag}`}
            className="relative my-auto w-full max-w-3xl rounded-2xl border border-border bg-surface shadow-xl shadow-[#141414]/10"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">
                  Backend · Assets checker
                </p>
                <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-foreground">
                  Edit {editing.tag}
                  <StatusBadge status={editing.status} />
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="grid h-8 w-8 place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-raised"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="max-h-[78vh] overflow-y-auto px-5 py-4 scroll-thin">
              {error && (
                <p role="alert" className="mb-3 flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </p>
              )}
              {editing.issues.length > 0 && (
                <div className="mb-3 rounded-lg border border-warning/25 bg-warning/[0.07] px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                    <AlertTriangle className="h-3.5 w-3.5 text-warning" /> Flagged checks
                  </p>
                  <ul className="mt-1 list-inside list-disc text-[11px] text-muted">
                    {editing.issues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Asset tag" hint="Locked — printed on the QR label and used by the public tracker. Status is changed from the asset profile in the main web.">
                  <input value={editing.tag} disabled className={cn(inputClass, "font-mono opacity-70")} />
                </Field>
                <Field label="Asset name" required>
                  <input required value={form.name ?? ""} onChange={(e) => setField("name", e.target.value)} className={inputClass} />
                </Field>
                <Field label="Category" required>
                  <select required value={form.categoryId ?? ""} onChange={(e) => setField("categoryId", e.target.value)} className={selectClass}>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.kind === "SOFTWARE" ? "Software" : "Hardware"})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Site / branch" required>
                  <select required value={form.siteId ?? ""} onChange={(e) => setField("siteId", e.target.value)} className={selectClass}>
                    <option value="">Select site…</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Manufacturer">
                  <input value={form.manufacturer ?? ""} onChange={(e) => setField("manufacturer", e.target.value)} placeholder="Dell / HP / Microsoft…" className={inputClass} />
                </Field>
                <Field label="Model">
                  <input value={form.model ?? ""} onChange={(e) => setField("model", e.target.value)} className={inputClass} />
                </Field>
                <Field label="Serial number" hint="Must be unique — duplicates are blocked on save.">
                  <input value={form.serial ?? ""} onChange={(e) => setField("serial", e.target.value)} className={cn(inputClass, "font-mono")} />
                </Field>
                <Field label="Condition">
                  <select value={form.condition ?? "Excellent"} onChange={(e) => setField("condition", e.target.value)} className={selectClass}>
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="MAC address" hint="Format AA:BB:CC:DD:EE:FF">
                  <input value={form.macAddress ?? ""} onChange={(e) => setField("macAddress", e.target.value)} placeholder="A4:12:34:56:78:9A" className={cn(inputClass, "font-mono")} />
                </Field>
                <Field label="IMEI" hint="Rugged phones / tablets — 15 digits">
                  <input value={form.imei ?? ""} onChange={(e) => setField("imei", e.target.value)} className={cn(inputClass, "font-mono")} />
                </Field>
                <Field label="Custodian">
                  <select value={form.custodianId ?? "none"} onChange={(e) => setField("custodianId", e.target.value)} className={selectClass}>
                    <option value="none">Unassigned</option>
                    {custodians.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Purchase date">
                  <input type="date" value={form.purchaseDate ?? ""} onChange={(e) => setField("purchaseDate", e.target.value)} className={inputClass} />
                </Field>
                <Field label="Warranty expiry">
                  <input type="date" value={form.warrantyExpiry ?? ""} onChange={(e) => setField("warrantyExpiry", e.target.value)} className={inputClass} />
                </Field>
                <Field label="Acquisition cost">
                  <input type="number" min="0" step="any" value={form.acquisitionCost ?? ""} onChange={(e) => setField("acquisitionCost", e.target.value)} className={inputClass} />
                </Field>
                <Field label="Currency">
                  <input value={form.currency ?? ""} onChange={(e) => setField("currency", e.target.value)} className={cn(inputClass, "uppercase")} />
                </Field>
                <Field label="Licence seats" hint={isSoftware ? undefined : "Software assets only"}>
                  <input type="number" min="0" step="1" disabled={!isSoftware} value={form.seats ?? ""} onChange={(e) => setField("seats", e.target.value)} className={inputClass} />
                </Field>
                <Field label="Renewal date" hint={isSoftware ? undefined : "Software assets only"}>
                  <input type="date" disabled={!isSoftware} value={form.renewalDate ?? ""} onChange={(e) => setField("renewalDate", e.target.value)} className={inputClass} />
                </Field>
                <Field label="Notes" className="sm:col-span-2">
                  <textarea
                    rows={3}
                    value={form.notes ?? ""}
                    onChange={(e) => setField("notes", e.target.value)}
                    className={cn(inputClass, "h-auto py-2")}
                  />
                </Field>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setEditing(null)} className={btn.secondary}>Cancel</button>
                  <button type="submit" disabled={pending} className={btn.primary}>
                    {pending ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
