"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Pencil,
  Plus,
  Search,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { createUser, setUserActive, setUserPassword, updateUser } from "@/app/actions/admin";
import { Avatar, Badge, Field, btn, cn, inputClass, selectClass } from "@/components/ui";
import { useToast } from "@/components/Toast";

export type RoleOption = {
  key: string;
  label: string;
  short: string;
  scope: string;
  permissionCount: number;
  canSignIn: boolean;
};

export type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  title: string | null;
  active: boolean;
  avatarHue: number;
};

const ROLE_GROUPS: Array<{ label: string; keys: string[] }> = [
  { label: "Leadership — all roles can sign in", keys: ["super_admin", "head_of_it", "manager"] },
  { label: "Read-only oversight — can sign in, cannot edit anything", keys: ["internal_control"] },
];

type Dialog =
  | { type: "create" }
  | { type: "edit"; user: ManagedUser }
  | { type: "password"; user: ManagedUser };

function Overlay({
  title,
  eyebrow,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  eyebrow: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
      <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative my-auto w-full rounded-2xl border border-border bg-surface shadow-xl shadow-[#141414]/10",
          wide ? "max-w-2xl" : "max-w-lg",
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">{eyebrow}</p>
            <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-raised"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function UserManager({
  users,
  roles,
  currentUserId,
  canManage = true,
}: {
  users: ManagedUser[];
  roles: RoleOption[];
  currentUserId: string;
  /** False for read-only Internal Control accounts: no create/edit actions. */
  canManage?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();
  const [selectedRoleKey, setSelectedRoleKey] = useState("");

  const roleMeta = new Map(roles.map((r) => [r.key, r]));
  // Defensive: any legacy stored role maps to IT Manager instead of silently
  // selecting the first option (legacy roles are migrated at seed time).
  const effectiveRoleKey = (key: string) => (roleMeta.has(key) ? key : "manager");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((user) => {
      if (roleFilter !== "all" && user.role !== roleFilter) return false;
      if (!q) return true;
      return [user.name, user.email, user.title, roleMeta.get(user.role)?.label]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, query, roleFilter]);

  function openEdit(user: ManagedUser) {
    setError("");
    setSelectedRoleKey(effectiveRoleKey(user.role));
    setDialog({ type: "edit", user });
  }
  function openCreate() {
    setError("");
    setSelectedRoleKey("manager");
    setDialog({ type: "create" });
  }
  function openPassword(user: ManagedUser) {
    setError("");
    setDialog({ type: "password", user });
  }

  function handleUserSubmit(e: FormEvent<HTMLFormElement>, userId?: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (userId) fd.set("userId", userId);
    setError("");
    startTransition(async () => {
      const result = userId ? await updateUser(fd) : await createUser(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(userId ? "User updated." : "User created — they can sign in with the password you set.");
      toast?.toast({
        title: userId ? "User updated successfully" : "User created successfully",
        detail: String(fd.get("email") ?? "") || undefined,
      });
      setDialog(null);
      router.refresh();
    });
  }

  function handlePasswordSubmit(e: FormEvent<HTMLFormElement>, userId: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("userId", userId);
    setError("");
    startTransition(async () => {
      const result = await setUserPassword(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice("Password updated.");
      toast?.toast({ title: "Password updated successfully" });
      setDialog(null);
      router.refresh();
    });
  }

  function toggleActive(user: ManagedUser) {
    const next = !user.active;
    const verb = next ? "Reactivate" : "Deactivate";
    if (
      !window.confirm(
        `${verb} ${user.name} (${user.email})?${next ? "" : "\n\nThey will immediately be unable to sign in. Their custody and audit history is preserved."}`,
      )
    ) {
      return;
    }
    setError("");
    setNotice("");
    const fd = new FormData();
    fd.set("userId", user.id);
    fd.set("active", String(next));
    startTransition(async () => {
      const result = await setUserActive(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(next ? `${user.name} reactivated.` : `${user.name} deactivated.`);
      toast?.toast({
        title: next ? "User reactivated successfully" : "User deactivated",
        detail: user.email,
      });
      router.refresh();
    });
  }

  const watchedRole = roleMeta.get(selectedRoleKey);

  function roleSelect(name: string, defaultKey: string) {
    return (
      <div>
        <select
          name={name}
          required
          defaultValue={defaultKey}
          onChange={(e) => setSelectedRoleKey(e.target.value)}
          className={selectClass}
          aria-label="Role"
        >
          {ROLE_GROUPS.map((group) => {
            const options = group.keys
              .map((key) => roleMeta.get(key))
              .filter((r): r is RoleOption => Boolean(r));
            if (!options.length) return null;
            return (
              <optgroup key={group.label} label={group.label}>
                {options.map((role) => (
                  <option key={role.key} value={role.key}>
                    {role.label}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        {watchedRole && (
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-2">
            <span>
              Scope: {watchedRole.scope} · {watchedRole.permissionCount} permissions
            </span>
            {watchedRole.canSignIn ? (
              <Badge tone="brand">Can sign in</Badge>
            ) : (
              <Badge tone="warning">Cannot sign in — identity only</Badge>
            )}
          </p>
        )}
      </div>
    );
  }

  return (
    <div>
      {notice && (
        <p className="mb-3 flex items-start gap-1.5 rounded-lg border border-brand/25 bg-brand/10 px-3 py-2 text-[12px] text-foreground">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> {notice}
        </p>
      )}
      {error && !dialog && (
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
            placeholder="Search name, email, title…"
            aria-label="Search users"
            className={cn(inputClass, "h-9 pl-9")}
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className={cn(selectClass, "h-9 w-auto min-w-[180px]")}
          aria-label="Filter by role"
        >
          <option value="all">All roles</option>
          {roles.map((role) => (
            <option key={role.key} value={role.key}>
              {role.label}
            </option>
          ))}
        </select>
        {canManage && (
          <button type="button" onClick={openCreate} className={cn(btn.primary, "ml-auto")}>
            <Plus /> New user
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[720px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-border bg-surface-raised/70 text-[10px] uppercase tracking-wider text-muted-2">
                <th className="px-4 py-2.5 font-medium">User</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                {canManage && <th className="px-4 py-2.5 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((user) => {
                const meta = roleMeta.get(user.role);
                const isSelf = user.id === currentUserId;
                return (
                  <tr key={user.id} className={cn("transition hover:bg-surface-raised/50", !user.active && "opacity-60")}>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={user.name} hue={user.avatarHue} size={28} />
                        <span>
                          <span className="block font-medium text-foreground">
                            {user.name}
                            {isSelf && <span className="ml-1.5 text-[10px] font-normal text-muted-2">(you)</span>}
                          </span>
                          {user.title && <span className="block text-[10px] text-muted-2">{user.title}</span>}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-muted">{user.email}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={meta?.canSignIn ? "brand" : "neutral"}>{meta?.short ?? user.role}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      {user.active ? <Badge tone="brand">Active</Badge> : <Badge tone="muted">Deactivated</Badge>}
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button type="button" onClick={() => openEdit(user)} className={btn.small}>
                            <Pencil /> Edit
                          </button>
                          <button type="button" onClick={() => openPassword(user)} className={btn.small}>
                            <KeyRound /> Password
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleActive(user)}
                            disabled={pending || (isSelf && user.active)}
                            title={isSelf && user.active ? "You cannot deactivate your own account" : undefined}
                            className={cn(btn.small, !user.active && "text-accent")}
                          >
                            {user.active ? <UserX /> : <UserCheck />}
                            {user.active ? "Deactivate" : "Reactivate"}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="px-4 py-8 text-center text-muted">
                    No users match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted-2">
        Showing {visible.length} of {users.length} users. Deactivation is used instead of deletion so custody and audit history stays intact.
      </p>

      {dialog?.type === "edit" && (
        <Overlay title={`Edit ${dialog.user.name}`} eyebrow="Backend · Users" onClose={() => setDialog(null)}>
          <form onSubmit={(e) => handleUserSubmit(e, dialog.user.id)} className="space-y-3 px-5 py-4">
            {error && (
              <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name" required>
                <input name="name" required defaultValue={dialog.user.name} className={inputClass} />
              </Field>
              <Field label="Email" required hint="Used to sign in (leadership roles). Must be unique.">
                <input name="email" type="email" required defaultValue={dialog.user.email} className={inputClass} />
              </Field>
            </div>
            <Field label="Title" hint="Job title shown across ITAMS (optional).">
              <input name="title" defaultValue={dialog.user.title ?? ""} placeholder="e.g. IT Intern" className={inputClass} />
            </Field>
            <Field label="Role" required>
              {roleSelect("role", effectiveRoleKey(dialog.user.role))}
            </Field>
            {watchedRole && !watchedRole.canSignIn && (
              <p className="rounded-lg border border-warning/25 bg-warning/[0.07] px-3 py-2 text-[11px] leading-relaxed text-foreground">
                <strong>{watchedRole.label}</strong> accounts cannot sign in under the current
                leadership-only policy — this user will be an assignable identity (e.g. asset custodian) only.
              </p>
            )}
            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              <button type="button" onClick={() => setDialog(null)} className={btn.secondary}>Cancel</button>
              <button type="submit" disabled={pending} className={btn.primary}>
                {pending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        </Overlay>
      )}

      {dialog?.type === "create" && (
        <Overlay title="Create user account" eyebrow="Backend · Users" onClose={() => setDialog(null)}>
          <form onSubmit={(e) => handleUserSubmit(e)} className="space-y-3 px-5 py-4">
            {error && (
              <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name" required>
                <input name="name" required placeholder="First Last" className={inputClass} />
              </Field>
              <Field label="Email" required>
                <input name="email" type="email" required placeholder="first.last@alphamead.com" className={inputClass} />
              </Field>
            </div>
            <Field label="Title">
              <input name="title" placeholder="e.g. Graduate Trainee — IT" className={inputClass} />
            </Field>
            <Field label="Role" required>
              {roleSelect("role", "manager")}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Password" required hint="Minimum 8 characters.">
                <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
              </Field>
              <Field label="Confirm password" required>
                <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
              </Field>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              <button type="button" onClick={() => setDialog(null)} className={btn.secondary}>Cancel</button>
              <button type="submit" disabled={pending} className={btn.primary}>
                {pending ? "Creating…" : "Create user"}
              </button>
            </div>
          </form>
        </Overlay>
      )}

      {dialog?.type === "password" && (
        <Overlay title={`Reset password — ${dialog.user.name}`} eyebrow="Backend · Users" onClose={() => setDialog(null)}>
          <form onSubmit={(e) => handlePasswordSubmit(e, dialog.user.id)} className="space-y-3 px-5 py-4">
            {error && (
              <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </p>
            )}
            <p className="text-[12px] leading-relaxed text-muted">
              Set a new password for <span className="font-mono text-foreground">{dialog.user.email}</span>.
              The current password is never displayed — it exists only as a server-side hash. The reset is
              written to the Audit Trail without the password value.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="New password" required hint="Minimum 8 characters.">
                <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
              </Field>
              <Field label="Confirm new password" required>
                <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
              </Field>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
              <button type="button" onClick={() => setDialog(null)} className={btn.secondary}>Cancel</button>
              <button type="submit" disabled={pending} className={btn.primary}>
                {pending ? "Saving…" : "Set new password"}
              </button>
            </div>
          </form>
        </Overlay>
      )}
    </div>
  );
}
