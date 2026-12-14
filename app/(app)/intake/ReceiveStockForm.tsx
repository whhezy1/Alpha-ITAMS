"use client";

import { useTransition, type FormEvent } from "react";
import { receiveStock } from "@/app/actions/intake";
import { useToast } from "@/components/Toast";
import { btn, cn, inputClass, selectClass } from "@/components/ui";

/**
 * Per-asset stock-intake form (Awaiting stock intake panel). Client wrapper
 * so validation failures come back as a toast naming the exact field instead
 * of a thrown server-action error; the inputs also carry native `required`
 * validation so blanks are caught before submit.
 */
export function ReceiveStockForm({
  assetId,
  purchaseOrderId,
  acquisitionCost,
  warrantyExpiry,
  canFinance,
  orders,
}: {
  assetId: string;
  purchaseOrderId: string | null;
  acquisitionCost: number | null;
  warrantyExpiry: string | null;
  canFinance: boolean;
  orders: { id: string; poNumber: string }[];
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        const result = await receiveStock(fd);
        if (!result.ok) {
          toast?.toast({ title: "Could not receive into stock", detail: result.error, tone: "error" });
          return;
        }
        toast?.toast({ title: "Asset received into stock" });
      } catch (err) {
        toast?.toast({
          title: "Could not receive into stock",
          detail: err instanceof Error ? err.message : undefined,
          tone: "error",
        });
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface-raised/50 p-2 sm:grid-cols-4"
    >
      <input type="hidden" name="assetId" value={assetId} />
      <select
        name="purchaseOrderId"
        defaultValue={purchaseOrderId ?? ""}
        required
        aria-label="Purchase order"
        className={cn(selectClass, "h-8 text-[11px]")}
      >
        <option value="">PO…</option>
        {orders.map((po) => (
          <option key={po.id} value={po.id}>
            {po.poNumber}
          </option>
        ))}
      </select>
      {canFinance ? (
        <input
          name="acquisitionCost"
          type="number"
          step="0.01"
          min="0.01"
          required
          defaultValue={acquisitionCost ?? ""}
          placeholder="Cost"
          aria-label="Acquisition cost"
          className={cn(inputClass, "h-8 text-[11px]")}
        />
      ) : (
        <span className="flex items-center text-[10px] text-muted-2">
          Cost and currency are set by Finance.
        </span>
      )}
      <input
        name="warrantyExpiry"
        type="date"
        required
        defaultValue={warrantyExpiry ?? ""}
        aria-label="Warranty expiry date"
        className={cn(inputClass, "h-8 text-[11px]")}
      />
      <button
        type="submit"
        disabled={pending}
        className={cn(btn.small, "h-8 justify-center border-accent/30 bg-accent/10 text-accent")}
      >
        {pending ? "Receiving…" : "Receive"}
      </button>
      <p className="col-span-full text-[10px] text-muted-2">
        Purchase order, cost and warranty date must be filled in before this asset can be received
        into stock.
      </p>
    </form>
  );
}
