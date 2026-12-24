import { prisma } from "@/lib/db";
import { money } from "@/lib/format";

/**
 * Amounts are shown with their decimals only when they carry one, so a
 * mismatch message never rounds two different figures into the same string.
 */
function amount(value: number, currency: string): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return money(rounded, currency);
  return `${money(Math.floor(rounded), currency)}.${String(Math.round((rounded % 1) * 100)).padStart(2, "0")}`;
}

export type PoPriceResult = { ok: true } | { ok: false; error: string };

/**
 * Intake price gate.
 *
 * An asset can only be received against a purchase order when the price being
 * capitalised reconciles with that PO:
 *
 *  - the currency must be the PO's currency, and
 *  - for a PO covering a single asset (the usual case) the cost must equal the
 *    PO total exactly, and
 *  - for a PO covering several assets the running total — everything already
 *    linked plus this asset — must never exceed the PO total, and must equal it
 *    once every asset on the PO has been received.
 *
 * The check is shared by `receiveStock()` (the Intake form) and
 * `transitionAsset()` (the asset profile's Ordered → In Stock transition) so the
 * rule cannot be bypassed by changing status from the asset page.
 *
 * Returns `null` when the purchase order does not exist, so callers can report
 * their own "unknown PO" error.
 */
export async function checkPoPrice(
  purchaseOrderId: string,
  assetId: string,
  cost: number | null,
  currency: string,
): Promise<PoPriceResult | null> {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id: purchaseOrderId },
    include: { assets: { select: { id: true, status: true, acquisitionCost: true } } },
  });
  if (!po) return null;

  if (po.currency !== currency) {
    return {
      ok: false,
      error: `Currency mismatch: ${po.poNumber} is denominated in ${po.currency} but this intake is ${currency}. Prices must match the purchase order — set the intake to ${po.currency} (or raise the PO in that currency) before receiving.`,
    };
  }

  if (cost === null || !Number.isFinite(cost)) {
    return {
      ok: false,
      error: `Acquisition cost is required before receiving — ${po.poNumber} totals ${amount(po.totalCost, po.currency)}.`,
    };
  }

  const others = po.assets.filter((a) => a.id !== assetId);
  const othersTotal = others.reduce((sum, a) => sum + (a.acquisitionCost ?? 0), 0);
  const running = othersTotal + cost;
  // Another asset on this PO is still waiting to be received, so the totals do
  // not have to close yet — they just must not overshoot.
  const stillOrdered = others.some((a) => a.status === "Ordered");

  if (stillOrdered) {
    if (running > po.totalCost + 0.01) {
      return {
        ok: false,
        error: `Price mismatch: ${po.poNumber} totals ${amount(po.totalCost, po.currency)} but receiving this asset would take it to ${amount(running, po.currency)} (${amount(othersTotal, po.currency)} already linked). Correct the intake cost or the PO before receiving.`,
      };
    }
    return { ok: true };
  }

  if (Math.abs(running - po.totalCost) > 0.01) {
    return {
      ok: false,
      error: `Price mismatch: ${po.poNumber} totals ${amount(po.totalCost, po.currency)} but this intake is ${amount(cost, currency)}, which brings the PO to ${amount(running, po.currency)}. The prices must match before the asset can be received — correct the intake cost or the PO.`,
    };
  }

  return { ok: true };
}
