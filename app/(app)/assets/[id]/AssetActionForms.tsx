"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import { transitionAsset, updateAssetDetails } from "@/app/actions/assets";
import { createHandover } from "@/app/actions/custody";
import { openRepair } from "@/app/actions/repairs";
import { assignSeat, reclaimSeat } from "@/app/actions/licenses";
import { useToast } from "@/components/Toast";
import { CURRENCIES } from "@/lib/constants";
import { Field, btn, cn, inputClass, selectClass } from "@/components/ui";

type PersonOption = { id: string; name: string };
type ExternalOption = { id: string; name: string; department: string };

/**
 * Client wrappers for the asset profile's action forms. Each submits its
 * server action, toasts the field-specific error on failure (instead of the
 * whole page erroring), and refreshes on success. All props are plain
 * serializable data prepared by the server page.
 */

export function LifecycleActions({
  assetId,
  targets,
  custodians,
  externalCustodians,
  canRepair,
}: {
  assetId: string;
  targets: { target: string; label: string; needsCustodian: boolean }[];
  custodians: PersonOption[];
  externalCustodians: ExternalOption[];
  canRepair: boolean;
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await transitionAsset(fd);
      if (!result.ok) {
        toast?.toast({ title: "Could not update asset status", detail: result.error, tone: "error" });
        return;
      }
      toast?.toast({ title: "Asset status updated" });
      router.refresh();
    });
  }

  return (
    <>
      {targets.map(({ target, label, needsCustodian }) =>
        target === "Under Repair" && canRepair ? (
          // Straight to the ticket form (asset pre-selected): submitting the
          // ticket is what flips the status, so cancelling changes nothing.
          <Link
            key={target}
            href={`/repairs?assetId=${assetId}&new=1`}
            className={btn.secondary}
          >
            Move to {label}
          </Link>
        ) : (
          <form key={target} onSubmit={handleSubmit} className="flex items-end gap-2">
            <input type="hidden" name="assetId" value={assetId} />
            <input type="hidden" name="toStatus" value={target} />
            {needsCustodian && (
              <Field label="Custodian" className="w-full sm:w-[220px]">
                <select name="custodianId" required className={selectClass}>
                  <option value="">Select custodian…</option>
                  <optgroup label="Account users">
                    {custodians.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </optgroup>
                  {externalCustodians.length > 0 && (
                    <optgroup label="External users (no account)">
                      {externalCustodians.map((u) => (
                        <option key={u.id} value={`ext:${u.id}`}>
                          {u.name} · {u.department}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </Field>
            )}
            <button
              type="submit"
              disabled={pending}
              className={
                target === "Retired/Disposed" || target === "Missing/Lost" ? btn.danger : btn.secondary
              }
            >
              Move to {label}
            </button>
          </form>
        ),
      )}
    </>
  );
}

export function CustodyAssignForm({
  assetId,
  custodians,
  externalCustodians,
}: {
  assetId: string;
  custodians: PersonOption[];
  externalCustodians: ExternalOption[];
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await createHandover(fd);
      if (!result.ok) {
        toast?.toast({ title: "Could not start handover", detail: result.error, tone: "error" });
        return;
      }
      toast?.toast({ title: "Handover created — awaiting signature" });
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-wrap items-end gap-2 border-t border-line bg-surface-raised/50 p-3"
    >
      <input type="hidden" name="assetId" value={assetId} />
      <Field label="Assign / transfer to" className="min-w-[200px] flex-1">
        <select name="toUserId" required className={selectClass}>
          <option value="">Select custodian…</option>
          <optgroup label="Account users">
            {custodians.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </optgroup>
          {externalCustodians.length > 0 && (
            <optgroup label="External users (no account)">
              {externalCustodians.map((u) => (
                <option key={u.id} value={`ext:${u.id}`}>
                  {u.name} · {u.department}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </Field>
      <Field label="Note" className="min-w-[180px] flex-1">
        <input name="notes" placeholder="Optional note" className={inputClass} />
      </Field>
      <button type="submit" disabled={pending} className={btn.secondary}>
        {pending ? "Creating…" : "Create handover"}
      </button>
    </form>
  );
}

export function OpenRepairInlineForm({
  assetId,
  vendors,
  canFinance,
}: {
  assetId: string;
  vendors: { id: string; name: string }[];
  canFinance: boolean;
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await openRepair(fd);
      if (!result.ok) {
        toast?.toast({ title: "Could not open repair ticket", detail: result.error, tone: "error" });
        return;
      }
      toast?.toast({ title: "Repair ticket opened" });
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 border-t border-line p-3">
      <input type="hidden" name="assetId" value={assetId} />
      <Field label="Issue description" required>
        <textarea
          name="issue"
          required
          rows={2}
          placeholder="Describe the fault, symptoms, and field impact…"
          className={cn(inputClass, "h-auto py-2")}
        />
      </Field>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
              <input name="cost" type="number" step="0.01" min="0" placeholder="0" className={inputClass} />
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
      <button type="submit" disabled={pending} className={btn.secondary}>
        {pending ? "Opening…" : "Open repair ticket"}
      </button>
    </form>
  );
}

export function SeatAssignForm({
  assetId,
  users,
}: {
  assetId: string;
  users: PersonOption[];
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await assignSeat(fd);
      if (!result.ok) {
        toast?.toast({ title: "Could not assign seat", detail: result.error, tone: "error" });
        return;
      }
      toast?.toast({ title: "Seat assigned" });
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2 border-t border-line p-3">
      <input type="hidden" name="assetId" value={assetId} />
      <Field label="Assign seat to" className="min-w-[200px] flex-1">
        <select name="userId" required className={selectClass}>
          <option value="">Select person…</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </Field>
      <button type="submit" disabled={pending} className={btn.secondary}>
        {pending ? "Assigning…" : "Assign seat"}
      </button>
    </form>
  );
}

export function SeatReclaimButton({ assignmentId }: { assignmentId: string }) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await reclaimSeat(fd);
          if (!result.ok) {
            toast?.toast({ title: "Could not reclaim seat", detail: result.error, tone: "error" });
            return;
          }
          toast?.toast({ title: "Seat reclaimed" });
          router.refresh();
        });
      }}
    >
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <button type="submit" disabled={pending} className={btn.small}>
        Reclaim
      </button>
    </form>
  );
}

export function EditAssetForm({
  assetId,
  name,
  serial,
  condition,
  siteId,
  sites,
  notes,
}: {
  assetId: string;
  name: string;
  serial: string | null;
  condition: string;
  siteId: string | null;
  sites: { id: string; name: string }[];
  notes: string | null;
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await updateAssetDetails(fd);
      if (!result.ok) {
        toast?.toast({ title: "Could not save changes", detail: result.error, tone: "error" });
        return;
      }
      toast?.toast({ title: "Asset updated" });
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 border-t border-line p-4">
      <input type="hidden" name="assetId" value={assetId} />
      <Field label="Name">
        <input name="name" defaultValue={name} className={inputClass} />
      </Field>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Serial">
          <input name="serial" defaultValue={serial ?? ""} className={inputClass} />
        </Field>
        <Field label="Condition">
          <select name="condition" defaultValue={condition} className={selectClass}>
            {["Excellent", "Good", "Fair", "Poor"].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Site">
        <select name="siteId" defaultValue={siteId ?? ""} className={selectClass}>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Notes">
        <textarea name="notes" defaultValue={notes ?? ""} rows={2} className={inputClass} />
      </Field>
      <button type="submit" disabled={pending} className={btn.primary}>
        {pending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}
