"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { receiveStock } from "@/app/actions/intake";
import { useToast } from "@/components/Toast";
import { btn, cn, inputClass, selectClass } from "@/components/ui";
import { money } from "@/lib/format";

type OrderOption = {
  id: string;
  poNumber: string;
  totalCost: number;
  currency: string;
  assets: { id: string; status: string; acquisitionCost: number | null }[];
};

/**
 * Per-asset stock-intake form (Awaiting stock intake panel). Client wrapper
 * so validation failures come back as a toast naming the exact field instead
 * of a thrown server-action error; the inputs also carry native `required`
 * validation so blanks are caught before submit.
 *
 * The selected PO's total is shown next to the cost field and reconciled live
 * with exactly the same rule the server enforces in `receiveStock()`:
 *
 *  - currency must match the PO's currency, and
 *  - a PO covering one asset needs an exact total match, and
 *  - a PO covering several assets checks the running total (everything else
 *    already linked plus this asset) so it can't overshoot, and must close
 *    exactly once the last linked asset is received.
 *
 * The mismatch is visible before submit and the Receive button stays disabled
 * until it reconciles — the server applies the same check authoritatively.
 */
export function ReceiveStockForm({
  assetId,
  purchaseOrderId,
  acquisitionCost,
  currency,
  warrantyExpiry,
  canFinance,
  orders,
}: {
  assetId: string;
  purchaseOrderId: string | null;
  acquisitionCost: number | null;
  currency: string | null;
  warrantyExpiry: string | null;
  canFinance: boolean;
  orders: OrderOption[];
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [poId, setPoId] = useState(purchaseOrderId ?? "");
  const [cost, setCost] = useState(acquisitionCost === null ? "" : String(acquisitionCost));

  const po = useMemo(() => orders.find((o) => o.id === poId) ?? null, [orders, poId]);

  // Non-finance roles never edit the cost — it stays whatever is on the asset.
  const effectiveCost = canFinance ? (cost.trim() === "" ? null : Number(cost)) : acquisitionCost;
  const effectiveCurrency = currency ?? "NGN";

  // Mirror of the server-side check in lib/po-price.ts.
  const currencyMismatch = po !== null && po.currency !== effectiveCurrency;
  let priceMismatch = false;
  let running = 0;
  let othersTotal = 0;
  let lastAsset = false;
  if (po !== null && !currencyMismatch && effectiveCost !== null && Number.isFinite(effectiveCost)) {
    const others = po.assets.filter((a) => a.id !== assetId);
    othersTotal = others.reduce((sum, a) => sum + (a.acquisitionCost ?? 0), 0);
    running = othersTotal + effectiveCost;
    // No other asset on this PO is still waiting, so this intake closes it out.
    lastAsset = !others.some((a) => a.status === "Ordered");
    priceMismatch = lastAsset ? Math.abs(running - po.totalCost) > 0.01 : running > po.totalCost + 0.01;
  }
  const costMissing = effectiveCost === null || !Number.isFinite(effectiveCost);
  const blocked = po === null || costMissing || currencyMismatch || priceMismatch;

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (blocked) return;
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

  let notice: { tone: "warn" | "ok" | "info"; text: string } | null = null;
  if (!poId) {
    notice = { tone: "info", text: "Select the purchase order this asset was bought on." };
  } else if (currencyMismatch && po) {
    notice = {
      tone: "warn",
      text: `Currency mismatch — ${po.poNumber} is ${po.currency} but this asset is ${effectiveCurrency}. Prices must match the purchase order.`,
    };
  } else if (priceMismatch && po) {
    notice = lastAsset
      ? {
          tone: "warn",
          text: `Cost doesn't reconcile with ${po.poNumber} total of ${money(po.totalCost, po.currency)} — this intake brings it to ${money(running, po.currency)}. The receipt will be rejected until they match.`,
        }
      : {
          tone: "warn",
          text: `${po.poNumber} totals ${money(po.totalCost, po.currency)} — this intake would take it to ${money(running, po.currency)} (${money(othersTotal, po.currency)} already linked). The receipt will be rejected until it fits the PO total.`,
        };
  } else if (costMissing && po) {
    notice = { tone: "warn", text: "Acquisition cost is required before this asset can be received." };
  } else if (po) {
    notice = lastAsset
      ? {
          tone: "ok",
          text: `${po.poNumber} total ${money(po.totalCost, po.currency)} · cost matches — ready to receive.`,
        }
      : {
          tone: "ok",
          text: `${po.poNumber} total ${money(po.totalCost, po.currency)} · within budget (${money(running, po.currency)} running) — ready to receive.`,
        };
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface-raised/50 p-2 sm:grid-cols-4"
    >
      <input type="hidden" name="assetId" value={assetId} />
      <select
        name="purchaseOrderId"
        value={poId}
        onChange={(e) => setPoId(e.target.value)}
        required
        aria-label="Purchase order"
        className={cn(selectClass, "h-8 text-[11px]")}
      >
        <option value="">PO…</option>
        {orders.map((o) => (
          <option key={o.id} value={o.id}>
            {o.poNumber}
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
          value={cost}
          onChange={(e) => setCost(e.target.value)}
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
        disabled={pending || blocked}
        className={cn(btn.small, "h-8 justify-center border-accent/30 bg-accent/10 text-accent")}
      >
        {pending ? "Receiving…" : "Receive"}
      </button>
      <p
        className={cn(
          "col-span-full flex items-start gap-1.5 text-[10px] leading-relaxed",
          notice?.tone === "warn" ? "text-warning" : notice?.tone === "ok" ? "text-accent" : "text-muted-2",
        )}
        role={notice?.tone === "warn" ? "alert" : undefined}
      >
        {notice?.tone === "warn" && <AlertTriangle className="mt-px h-3 w-3 shrink-0" />}
        {notice?.tone === "ok" && <CheckCircle2 className="mt-px h-3 w-3 shrink-0" />}
        <span>{notice?.text}</span>
      </p>
    </form>
  );
}
