"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import {
  createExternalUser,
  deleteExternalUser,
  setExternalUserActive,
  updateExternalUser,
} from "@/app/actions/external-users";
import { Avatar, Badge, Field, btn, cn, inputClass, selectClass } from "@/components/ui";
import { useToast } from "@/components/Toast";

export type ExternalRow = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  department: string;
  gender: string;
  jobTitle: string | null;
  phone: string | null;
  active: boolean;
  assetsHeld: number;
};

const DEPARTMENTS = [
  "Finance",
  "Procurement & Supply Chain",
  "Human Resources",
  "Operations",
  "Facilities Management",
  "Real Estate Solutions",
  "Property Technology",
  "Healthcare Services",
  "IT Department",
  "Executive Management",
  "External / Contractor",
];

const GENDERS = ["Male", "Female", "Prefer not to say"];

function hueFrom(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

export function ExternalUserManager({
  externals,
  canManage = true,
}: {
  externals: ExternalRow[];
  /** False for read-only Internal Control accounts: no create/edit actions. */
  canManage?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [editing, setEditing] = useState<ExternalRow | "new" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  const departments = useMemo(
    () => [...new Set(externals.map((e) => e.department))].sort(),
    [externals],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return externals.filter((u) => {
      if (deptFilter !== "all" && u.department !== deptFilter) return false;
      if (!q) return true;
      return [u.firstName, u.lastName, u.email, u.department, u.gender, u.jobTitle]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [externals, query, deptFilter]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const isEdit = editing !== "new" && editing !== null;
    if (isEdit) fd.set("id", editing.id);
    setError("");
    startTransition(async () => {
      const result = isEdit ? await updateExternalUser(fd) : await createExternalUser(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const label = `${String(fd.get("firstName") ?? "")} ${String(fd.get("lastName") ?? "")}`.trim();
      setNotice(isEdit ? "External user updated." : "External user created — they can now be assigned assets.");
      toast?.toast({
        title: isEdit ? "External user updated successfully" : "External user created successfully",
        detail: label || undefined,
      });
      setEditing(null);
      router.refresh();
    });
  }

  function toggleActive(u: ExternalRow) {
    const next = !u.active;
    const fd = new FormData();
    fd.set("id", u.id);
    fd.set("active", String(next));
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await setExternalUserActive(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(next ? `${u.firstName} ${u.lastName} reactivated.` : `${u.firstName} ${u.lastName} deactivated.`);
      toast?.toast({
        title: next ? "External user reactivated" : "External user deactivated",
        detail: u.email,
      });
      router.refresh();
    });
  }

  function remove(u: ExternalRow) {
    if (
      !window.confirm(
        `Delete external user ${u.firstName} ${u.lastName} (${u.email})?\n\nThis is blocked while they still hold assets or have a pending handover. Past custody history keeps their name snapshot.`,
      )
    ) {
      return;
    }
    const fd = new FormData();
    fd.set("id", u.id);
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await deleteExternalUser(fd);
      if (!result.ok) {
        setError(result.error);
        toast?.toast({ title: "Could not delete external user", detail: result.error, tone: "error" });
        return;
      }
      setNotice(`${u.firstName} ${u.lastName} deleted.`);
      toast?.toast({ title: "External user deleted", detail: u.email });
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
            placeholder="Search name, email, department…"
            aria-label="Search external users"
            className={cn(inputClass, "h-9 pl-9")}
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className={cn(selectClass, "h-9 w-auto min-w-[180px]")}
          aria-label="Filter by department"
        >
          <option value="all">All departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        {canManage && (
          <button
            type="button"
            onClick={() => { setError(""); setEditing("new"); }}
            className={cn(btn.primary, "ml-auto")}
          >
            <Plus /> New external user
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[820px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface-raised/70 text-[10px] uppercase tracking-wider text-muted-2">
                <th className="px-4 py-2.5 font-medium">Person</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Department</th>
                <th className="px-4 py-2.5 font-medium">Gender</th>
                <th className="px-4 py-2.5 font-medium">Assets held</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                {canManage && <th className="px-4 py-2.5 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((u) => (
                <tr key={u.id} className={cn("transition hover:bg-surface-raised/50", !u.active && "opacity-60")}>
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-2.5">
                      <Avatar name={`${u.firstName} ${u.lastName}`} hue={hueFrom(u.id)} size={28} />
                      <span>
                        <span className="block font-medium text-foreground">
                          {u.firstName} {u.lastName}
                        </span>
                        {u.jobTitle && <span className="block text-[10px] text-muted-2">{u.jobTitle}</span>}
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted">{u.email}</td>
                  <td className="px-4 py-2.5 text-muted">{u.department}</td>
                  <td className="px-4 py-2.5 text-muted">{u.gender}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={u.assetsHeld > 0 ? "brand" : "muted"}>{u.assetsHeld} held</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    {u.active ? <Badge tone="brand">Active</Badge> : <Badge tone="muted">Deactivated</Badge>}
                  </td>
                  {canManage && (
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" onClick={() => { setError(""); setEditing(u); }} className={btn.small}>
                          <Pencil /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleActive(u)}
                          disabled={pending}
                          className={cn(btn.small, !u.active && "text-accent")}
                        >
                          {u.active ? <UserX /> : <UserCheck />}
                          {u.active ? "Deactivate" : "Reactivate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(u)}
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
                    {canManage
                      ? "No external users yet — create the first one to assign assets to people without accounts."
                      : "No external users yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted-2">
        Showing {visible.length} of {externals.length} external users. External users never sign in — they exist purely as asset holders, and appear in assignment pickers across the web.
      </p>

      {editing && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setEditing(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing === "new" ? "Create external user" : `Edit ${editing.firstName} ${editing.lastName}`}
            className="relative my-auto w-full max-w-lg rounded-2xl border border-border bg-surface shadow-xl shadow-[#141414]/10"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Backend · External users</p>
                <h3 className="text-[15px] font-semibold text-foreground">
                  {editing === "new" ? "New external user" : `Edit ${editing.firstName} ${editing.lastName}`}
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
            <form onSubmit={handleSubmit} className="space-y-3 px-5 py-4">
              {error && (
                <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="First name" required>
                  <input name="firstName" required defaultValue={editing !== "new" ? editing.firstName : ""} placeholder="Funke" className={inputClass} />
                </Field>
                <Field label="Last name" required>
                  <input name="lastName" required defaultValue={editing !== "new" ? editing.lastName : ""} placeholder="Adeyemi" className={inputClass} />
                </Field>
              </div>
              <Field label="Email" required hint="For contact/reference only — external users never sign in with this.">
                <input name="email" type="email" required defaultValue={editing !== "new" ? editing.email : ""} placeholder="name@alphamead.com" className={inputClass} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Department" required>
                  <input name="department" required defaultValue={editing !== "new" ? editing.department : ""} placeholder="Finance" list="ext-departments" className={inputClass} />
                  <datalist id="ext-departments">
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Gender" required>
                  <select name="gender" required defaultValue={editing !== "new" ? editing.gender : ""} className={selectClass}>
                    <option value="">Select…</option>
                    {GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Job title" hint="Optional — e.g. Head of Finance">
                  <input name="jobTitle" defaultValue={editing !== "new" ? (editing.jobTitle ?? "") : ""} className={inputClass} />
                </Field>
                <Field label="Phone" hint="Optional">
                  <input name="phone" type="tel" defaultValue={editing !== "new" ? (editing.phone ?? "") : ""} className={inputClass} />
                </Field>
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <button type="button" onClick={() => setEditing(null)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" disabled={pending} className={btn.primary}>
                  {pending ? "Saving…" : editing === "new" ? "Create external user" : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
