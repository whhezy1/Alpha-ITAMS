import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Truck,
  Wallet,
  Boxes,
  BadgeCheck,
  FileText,
  ClipboardList,
  ChevronDown,
  Plus,
  AlertTriangle,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { createPurchaseOrder } from "@/app/actions/intake";
import { ReceiveStockForm } from "./ReceiveStockForm";
import { CURRENCIES } from "@/lib/constants";
import { dateShort, money } from "@/lib/format";
import { toNgn, ngn } from "@/lib/currency";
import {
  Badge,
  Field,
  PageHeader,
  Panel,
  SectionTitle,
  StatCard,
  StatusBadge,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";
import { VendorManager, type VendorRow } from "@/components/VendorManager";

export const dynamic = "force-dynamic";

export default async function IntakePage() {
  const session = await requireSession();
  const canWrite = session.can("intake:write");
  const canFinance = session.can("finance:view");
  if (!canWrite && !canFinance) redirect("/dashboard");

  const [orders, ordered, vendors, inStockCount] = await Promise.all([
    prisma.purchaseOrder.findMany({
      include: { vendor: true, assets: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.asset.findMany({
      where: { status: "Ordered" },
      include: { category: true, site: true, purchaseOrder: { include: { vendor: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.vendor.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { purchaseOrders: true, repairs: true } } },
    }),
    prisma.asset.count({ where: { status: "In Stock" } }),
  ]);

  const vendorRows: VendorRow[] = vendors.map((v) => ({
    id: v.id,
    name: v.name,
    contact: v.contact,
    email: v.email,
    country: v.country,
    poCount: v._count.purchaseOrders,
    repairCount: v._count.repairs,
  }));

  /*
   * Purchase-order state is derived from the assets linked to it — there is no
   * stored status column. A PO is "Received" once it has at least one linked
   * asset and none of them are still `Ordered`; POs with no assets linked yet
   * stay open so they can still be chosen when receiving stock. Assets never
   * return to `Ordered`, so this state is stable without a migration.
   */
  const isReceived = (po: (typeof orders)[number]) =>
    po.assets.length > 0 && !po.assets.some((a) => a.status === "Ordered");
  const openOrders = orders.filter((po) => !isReceived(po));
  const receivedOrders = orders.filter((po) => isReceived(po));

  const committed = openOrders.reduce((sum, po) => sum + toNgn(po.totalCost, po.currency), 0);
  const awaitingValue = ordered.reduce((sum, a) => sum + toNgn(a.acquisitionCost, a.currency), 0);

  const poRow = (po: (typeof orders)[number], received: boolean) => (
    <div key={po.id} className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-surface-raised text-muted">
            <FileText className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p className="font-[family-name:var(--font-mono)] text-[11px] text-accent">{po.poNumber}</p>
            <p className="truncate text-[10px] text-muted-2">{po.vendor.name}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[12px] font-semibold tabular text-foreground">
            {canFinance ? money(po.totalCost, po.currency) : "Cost restricted"}
          </p>
          <p className="text-[10px] text-muted-2">{po.assets.length} assets linked</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-2">
        <span>Invoice {po.invoiceRef ?? "—"}</span>
        <span>·</span>
        <span>PO date {dateShort(po.purchaseDate)}</span>
        <span>·</span>
        <span>{po.vendor.country ?? "—"}</span>
        {received && <Badge tone="brand">Received</Badge>}
        {canFinance && (
          <Badge tone="neutral" className="ml-auto">
            {ngn(toNgn(po.totalCost, po.currency))}
          </Badge>
        )}
      </div>
    </div>
  );

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Procurement-to-stock"
        title="Intake & Purchase Orders"
        description="Link every asset to a PO, vendor, invoice, multi-currency cost, and warranty before it leaves the Ordered state."
        actions={
          canWrite ? (
            <a href="#new-po" className={btn.primary}>
              <Plus /> New purchase order
            </a>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Open purchase orders"
          value={openOrders.length}
          sub={`${receivedOrders.length} received · ${vendors.length} vendors on file`}
          icon={<ClipboardList />}
          tone="info"
        />
        <StatCard
          label="Committed PO value"
          value={canFinance ? ngn(committed) : "Restricted"}
          sub={canFinance ? "Open POs · indicative NGN roll-up" : "Finance and IT leadership only"}
          icon={<Wallet />}
          tone="brand"
        />
        <StatCard
          label="Awaiting stock intake"
          value={ordered.length}
          sub={canFinance ? `${ngn(awaitingValue)} pending capitalisation` : "Pending receipt and capitalisation"}
          icon={<Truck />}
          tone="warning"
        />
        <StatCard label="In stock & available" value={inStockCount} sub="Ready to assign" icon={<Boxes />} tone="brand" />
      </div>

      {canWrite && (
        <Panel className="mt-4" >
          <SectionTitle title="Raise a purchase order" hint="Creates the financial header for incoming assets" />
          <form action={createPurchaseOrder} id="new-po" className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Vendor" required>
              <select name="vendorId" required className={selectClass}>
                <option value="">Select vendor…</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Invoice reference">
              <input name="invoiceRef" placeholder="INV-…" className={inputClass} />
            </Field>
            {canFinance && (
              <>
                <Field label="Total cost">
                  <input name="totalCost" type="number" step="0.01" placeholder="0" className={inputClass} />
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
            <Field label="Purchase date">
              <input name="purchaseDate" type="date" className={inputClass} />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <input name="notes" placeholder="Contract terms, delivery window…" className={inputClass} />
            </Field>
            <div className="flex items-end">
              <button type="submit" className={cn(btn.primary, "w-full")}>
                <Plus /> Create PO
              </button>
            </div>
          </form>
        </Panel>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel>
          <SectionTitle
            title="Purchase orders"
            hint={`${openOrders.length} open · ${receivedOrders.length} received · multi-currency`}
          />
          <div className="divide-y divide-line">
            {openOrders.map((po) => poRow(po, false))}
            {openOrders.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-muted-2">
                {orders.length === 0
                  ? "No purchase orders yet."
                  : "Every purchase order has been received."}
              </p>
            )}
          </div>
          {receivedOrders.length > 0 && (
            <details className="border-t border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-[12px] font-medium text-muted transition hover:text-foreground [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2">
                  <Badge tone="brand">Received</Badge>
                  {receivedOrders.length} fully received — hidden from the open list
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-2" />
              </summary>
              <div className="divide-y divide-line">
                {receivedOrders.map((po) => poRow(po, true))}
              </div>
            </details>
          )}
        </Panel>

        <Panel>
          <SectionTitle
            title="Awaiting stock intake"
            hint="Ordered assets must have a PO and cost before moving to Available"
            action={<Badge tone="warning">{ordered.length} pending</Badge>}
          />
          <p
            className="flex items-start gap-2 border-b border-line bg-warning/[0.07] px-4 py-3 text-[11px] leading-relaxed text-foreground"
            role="note"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <span>
              <strong className="font-semibold">Price match required.</strong> The acquisition cost
              entered at intake must exactly match the linked purchase order&apos;s total, in the
              same currency. If the prices don&apos;t match, the system will
              <strong className="font-semibold"> not accept</strong> the receipt — correct the PO or
              the intake cost first. A PO covering several assets also can&apos;t be received for
              more than its total.
            </span>
          </p>
          <div className="divide-y divide-line">
            {ordered.map((asset) => (
              <div key={asset.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/assets/${asset.id}`} className="text-[12px] font-medium text-foreground hover:text-accent">
                      {asset.name}
                    </Link>
                    <p className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">
                      {asset.tag} · {asset.site?.name}
                    </p>
                  </div>
                  <StatusBadge status={asset.status} />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 text-[10px] text-muted-2">
                  <span>{asset.category.name}</span>
                  <span>{asset.purchaseOrder?.poNumber ?? "No PO linked"}</span>
                  <span>
                    {canFinance
                      ? asset.acquisitionCost
                        ? money(asset.acquisitionCost, asset.currency ?? "NGN")
                        : "No cost"
                      : "Cost restricted"}
                  </span>
                </div>
                {canWrite && (
                  <ReceiveStockForm
                    assetId={asset.id}
                    purchaseOrderId={asset.purchaseOrderId}
                    acquisitionCost={asset.acquisitionCost}
                    currency={asset.currency}
                    warrantyExpiry={asset.warrantyExpiry ? asset.warrantyExpiry.toISOString().slice(0, 10) : null}
                    canFinance={canFinance}
                    orders={openOrders}
                  />
                )}
              </div>
            ))}
            {ordered.length === 0 && (
              <p className="px-4 py-8 text-center text-xs text-muted-2">Nothing awaiting intake.</p>
            )}
          </div>
        </Panel>
      </div>

      {canWrite && (
        <Panel className="mt-4">
          <SectionTitle
            title="Vendors"
            hint="Create, edit, and remove vendors used on purchase orders and repairs"
            action={<Badge tone="neutral">{vendorRows.length} on file</Badge>}
          />
          <div className="p-4">
            <VendorManager vendors={vendorRows} />
          </div>
        </Panel>
      )}

      <Panel className="mt-4">
        <SectionTitle title="Intake controls" hint="Why the gate exists" />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
          {[
            { icon: BadgeCheck, title: "PO-linked before capitalisation", body: "No asset leaves Ordered without vendor, invoice, and cost on file — and the cost must match the PO total exactly, or receipt is rejected." },
            { icon: Wallet, title: "Multi-currency aware", body: "NGN, USD, GHS, and XOF costs roll up through indicative FX for TCO." },
            { icon: Truck, title: "Warranty captured at intake", body: "Warranty expiry drives the 90/60/30-day refresh planning alerts." },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-line bg-surface-raised/50 p-3">
              <item.icon className="mb-2 h-4 w-4 text-brand" />
              <p className="text-[12px] font-medium text-foreground">{item.title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
