"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { createVendor, deleteVendor, updateVendor } from "@/app/actions/intake";
import { Badge, Field, btn, cn, inputClass } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";

export type VendorRow = {
  id: string;
  name: string;
  contact: string | null;
  email: string | null;
  country: string | null;
  poCount: number;
  repairCount: number;
};

const COUNTRIES = ["Nigeria", "Ghana", "Côte d'Ivoire", "Kenya", "South Africa", "United Kingdom", "United States", "Other"];

export function VendorManager({ vendors }: { vendors: VendorRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<VendorRow | "new" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter((v) =>
      [v.name, v.contact, v.email, v.country].filter(Boolean).some((value) => value!.toLowerCase().includes(q)),
    );
  }, [vendors, query]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const isEdit = editing !== "new" && editing !== null;
    if (isEdit) fd.set("id", editing.id);
    setError("");
    startTransition(async () => {
      const result = isEdit ? await updateVendor(fd) : await createVendor(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const name = String(fd.get("name") ?? "").trim();
      setNotice(isEdit ? "Vendor updated." : "Vendor created — you can now use it in purchase orders.");
      toast?.toast({
        title: isEdit ? "Vendor updated successfully" : "Vendor created successfully",
        detail: name || undefined,
      });
      setEditing(null);
      router.refresh();
    });
  }

  function remove(v: VendorRow) {
    if (
      !window.confirm(
        `Delete vendor ${v.name}?\n\nThis is blocked if the vendor is linked to purchase orders or repair tickets.`,
      )
    ) {
      return;
    }
    const fd = new FormData();
    fd.set("id", v.id);
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await deleteVendor(fd);
      if (!result.ok) {
        setError(result.error);
        toast?.toast({ title: "Could not delete vendor", detail: result.error, tone: "error" });
        return;
      }
      setNotice(`${v.name} deleted.`);
      toast?.toast({ title: "Vendor deleted", detail: v.name });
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
            placeholder="Search vendor name, email, country…"
            aria-label="Search vendors"
            className={cn(inputClass, "h-9 pl-9")}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setError("");
            setEditing("new");
          }}
          className={cn(btn.primary, "ml-auto")}
        >
          <Plus /> New vendor
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[760px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface-raised/70 text-[10px] uppercase tracking-wider text-muted-2">
                <th className="px-4 py-2.5 font-medium">Vendor</th>
                <th className="px-4 py-2.5 font-medium">Contact</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Country</th>
                <th className="px-4 py-2.5 font-medium">Linked records</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((v) => (
                <tr key={v.id} className="transition hover:bg-surface-raised/50">
                  <td className="px-4 py-2.5">
                    <span className="block font-medium text-foreground">{v.name}</span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{v.contact || "—"}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted">{v.email || "—"}</td>
                  <td className="px-4 py-2.5 text-muted">{v.country || "—"}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={v.poCount > 0 ? "brand" : "muted"}>{v.poCount} PO{v.poCount === 1 ? "" : "s"}</Badge>
                      <Badge tone={v.repairCount > 0 ? "warning" : "muted"}>{v.repairCount} repair{v.repairCount === 1 ? "" : "s"}</Badge>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" onClick={() => { setError(""); setEditing(v); }} className={btn.small}>
                        <Pencil /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(v)}
                        disabled={pending}
                        className={cn(btn.small, "text-danger hover:bg-danger/10")}
                      >
                        <Trash2 /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No vendors found. Create a vendor to use it in purchase orders.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted-2">
        Showing {visible.length} of {vendors.length} vendors. Vendors linked to purchase orders or repair tickets can&apos;t be deleted until those records are removed or reassigned.
      </p>

      {editing && (
        <Modal
          onClose={() => setEditing(null)}
          eyebrow="Procurement · Vendors"
          title={editing === "new" ? "New vendor" : `Edit ${editing.name}`}
        >
            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {error && (
                <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </p>
              )}
              <Field label="Vendor name" required>
                <input name="name" required defaultValue={editing !== "new" ? editing.name : ""} placeholder="e.g. Dell Technologies" className={inputClass} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Contact person" hint="Optional">
                  <input name="contact" defaultValue={editing !== "new" ? (editing.contact ?? "") : ""} placeholder="Full name" className={inputClass} />
                </Field>
                <Field label="Email" hint="Optional">
                  <input name="email" type="email" defaultValue={editing !== "new" ? (editing.email ?? "") : ""} placeholder="vendor@example.com" className={inputClass} />
                </Field>
              </div>
              <Field label="Country" hint="Optional">
                <input name="country" defaultValue={editing !== "new" ? (editing.country ?? "") : ""} placeholder="Nigeria" list="vendor-countries" className={inputClass} />
                <datalist id="vendor-countries">
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3">
                <button type="button" onClick={() => setEditing(null)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" disabled={pending} className={btn.primary}>
                  {pending ? "Saving…" : editing === "new" ? "Create vendor" : "Save changes"}
                </button>
              </div>
            </form>
        </Modal>
      )}
    </div>
  );
}
