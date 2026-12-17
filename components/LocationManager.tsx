"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { createSite, deleteSite, updateSite } from "@/app/actions/locations";
import { Badge, Field, btn, cn, inputClass, selectClass } from "@/components/ui";
import { useToast } from "@/components/Toast";

export type SiteRow = {
  id: string;
  code: string;
  name: string;
  type: string;
  city: string;
  countryId: string;
  countryName: string;
  countryCode: string;
  businessUnitId: string;
  businessUnitName: string;
  assetsHeld: number;
  usersCount: number;
};

export type CountryOption = { id: string; name: string; code: string };
export type BusinessUnitOption = { id: string; name: string; code: string };

const SITE_TYPES = [
  "Headquarters",
  "Regional Office",
  "Healthcare",
  "Real Estate",
  "Training",
  "Office",
  "Warehouse",
];

export function LocationManager({
  sites,
  countries,
  businessUnits,
  canManage = true,
}: {
  sites: SiteRow[];
  countries: CountryOption[];
  businessUnits: BusinessUnitOption[];
  /** False for read-only Internal Control accounts: no create/edit actions. */
  canManage?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("all");
  const [editing, setEditing] = useState<SiteRow | "new" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sites.filter((s) => {
      if (countryFilter !== "all" && s.countryId !== countryFilter) return false;
      if (!q) return true;
      return [s.name, s.code, s.type, s.city, s.countryName, s.businessUnitName]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [sites, query, countryFilter]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const isEdit = editing !== "new" && editing !== null;
    if (isEdit) fd.set("id", editing.id);
    setError("");
    startTransition(async () => {
      let result;
      try {
        result = isEdit ? await updateSite(fd) : await createSite(fd);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save location.");
        return;
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(isEdit ? "Location updated." : "Location created — it now appears in every site picker.");
      toast?.toast({
        title: isEdit ? "Location updated successfully" : "Location created successfully",
        detail: String(fd.get("name") ?? "") || undefined,
      });
      setEditing(null);
      router.refresh();
    });
  }

  function remove(s: SiteRow) {
    if (
      !window.confirm(
        `Delete location ${s.name} (${s.code})?\n\nThis is blocked while assets, users or cycle counts are still assigned to it.`,
      )
    ) {
      return;
    }
    const fd = new FormData();
    fd.set("id", s.id);
    setError("");
    setNotice("");
    startTransition(async () => {
      let result;
      try {
        result = await deleteSite(fd);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not delete location.";
        setError(message);
        toast?.toast({ title: "Could not delete location", detail: message, tone: "error" });
        return;
      }
      if (!result.ok) {
        setError(result.error);
        toast?.toast({ title: "Could not delete location", detail: result.error, tone: "error" });
        return;
      }
      setNotice(`${s.name} deleted.`);
      toast?.toast({ title: "Location deleted", detail: s.code });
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
      {error && !editing && (
        <p role="alert" className="mb-3 flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search site, code, city…"
            aria-label="Search locations"
            className={cn(inputClass, "h-9 pl-9")}
          />
        </div>
        <select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className={cn(selectClass, "h-9 w-auto min-w-[180px]")}
          aria-label="Filter by country"
        >
          <option value="all">All countries</option>
          {countries.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {canManage && (
          <button
            type="button"
            onClick={() => { setError(""); setEditing("new"); }}
            className={cn(btn.primary, "ml-auto")}
          >
            <Plus /> New location
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[860px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface-raised/70 text-[10px] uppercase tracking-wider text-muted-2">
                <th className="px-4 py-2.5 font-medium">Site</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">City</th>
                <th className="px-4 py-2.5 font-medium">Country</th>
                <th className="px-4 py-2.5 font-medium">Business unit</th>
                <th className="px-4 py-2.5 font-medium">Assets</th>
                {canManage && <th className="px-4 py-2.5 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((s) => (
                <tr key={s.id} className="transition hover:bg-surface-raised/50">
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-2.5">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-border bg-surface-raised text-muted">
                        <MapPin className="h-3.5 w-3.5" />
                      </span>
                      <span>
                        <span className="block font-medium text-foreground">{s.name}</span>
                        <span className="block font-mono text-[10px] text-muted-2">{s.code}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{s.type}</td>
                  <td className="px-4 py-2.5 text-muted">{s.city}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone="neutral">
                      {s.countryName} · {s.countryCode}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{s.businessUnitName}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={s.assetsHeld > 0 ? "brand" : "muted"}>{s.assetsHeld} assets</Badge>
                  </td>
                  {canManage && (
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" onClick={() => { setError(""); setEditing(s); }} className={btn.small}>
                          <Pencil /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(s)}
                          disabled={pending}
                          className={cn(btn.small, "text-danger hover:bg-danger/10")}
                        >
                          <Trash2 /> Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="px-4 py-8 text-center text-muted">
                    {canManage ? "No locations yet — create the first site to assign assets to a branch." : "No locations yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted-2">
        Showing {visible.length} of {sites.length} locations. New sites appear immediately in the
        asset, user and cycle-count pickers across both webs; deletion is blocked while assets,
        users or cycle counts still reference the site.
      </p>

      {editing && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setEditing(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing === "new" ? "Create location" : `Edit ${editing.name}`}
            className="relative my-auto w-full max-w-lg rounded-2xl border border-border bg-surface shadow-xl shadow-[#141414]/10"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Backend · Locations</p>
                <h3 className="text-[15px] font-semibold text-foreground">
                  {editing === "new" ? "New location" : `Edit ${editing.name}`}
                </h3>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="grid h-8 w-8 place-items-center rounded-lg border border-border text-muted" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 p-5">
              {error && (
                <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Field label="Site code" required hint="e.g. HQ-IKO">
                  <input name="code" required defaultValue={editing !== "new" ? editing.code : ""} placeholder="HQ-IKO" className={inputClass} />
                </Field>
                <Field label="Site name" required>
                  <input name="name" required defaultValue={editing !== "new" ? editing.name : ""} placeholder="e.g. Victoria Island Office" className={inputClass} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Type" required>
                  <select name="type" required defaultValue={editing !== "new" ? editing.type : ""} className={selectClass}>
                    <option value="">Select type…</option>
                    {SITE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="City" required>
                  <input name="city" required defaultValue={editing !== "new" ? editing.city : ""} placeholder="e.g. Lagos" className={inputClass} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Country" required>
                  <select name="countryId" required defaultValue={editing !== "new" ? editing.countryId : ""} className={selectClass}>
                    <option value="">Select country…</option>
                    {countries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Business unit" required>
                  <select name="businessUnitId" required defaultValue={editing !== "new" ? editing.businessUnitId : ""} className={selectClass}>
                    <option value="">Select unit…</option>
                    {businessUnits.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setEditing(null)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" disabled={pending} className={btn.primary}>
                  {editing === "new" ? "Create location" : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
