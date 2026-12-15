/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import {
  ArrowLeft,
  Laptop,
  Server,
  KeyRound,
  Printer,
  ShieldCheck,
  Wrench,
  History,
  FileCheck2,
  UserRound,
  CalendarClock,
  Pencil,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/guard";
import { transitionAsset, updateAsset } from "@/app/actions/assets";
import { createHandover } from "@/app/actions/custody";
import { LIFECYCLE_STATES, STATUS_META } from "@/lib/constants";
import { dateShort, dateTime, daysUntil, money, relative } from "@/lib/format";
import { describeAudit } from "@/lib/audit-present";
import { PrintButton } from "@/components/PrintButton";
import {
  Badge,
  ConditionBadge,
  Field,
  Panel,
  SectionTitle,
  StatusBadge,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";

export const dynamic = "force-dynamic";

const ALLOWED: Record<string, string[]> = {
  Ordered: ["In Stock"],
  "In Stock": ["Assigned", "Retired/Disposed"],
  Assigned: ["Under Repair", "Missing/Lost", "In Stock", "Retired/Disposed"],
  "Under Repair": ["Assigned", "In Stock", "Missing/Lost"],
  "Missing/Lost": ["In Stock", "Retired/Disposed"],
  "Retired/Disposed": [],
};

export default async function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;

  const [asset, custodians, sitesForEdit, externalCustodians] = await Promise.all([
    prisma.asset.findUnique({
      where: { id },
      include: {
        category: true,
        site: { include: { country: true, businessUnit: true } },
        country: true,
        businessUnit: true,
        custodian: true,
        externalCustodian: true,
        purchaseOrder: { include: { vendor: true } },
        custody: { include: { toUser: true, fromUser: true, signedBy: true, externalUser: true }, orderBy: { createdAt: "desc" } },
        repairs: { include: { vendor: true, openedBy: true }, orderBy: { createdAt: "desc" } },
        licenseSeats: { include: { user: true }, orderBy: { assignedAt: "desc" } },
        disposalRequests: { orderBy: { createdAt: "desc" } },
        auditLogs: { orderBy: { createdAt: "desc" }, take: 12 },
      },
    }),
    prisma.user.findMany({
      where: { role: { in: ["super_admin", "head_of_it", "manager"] } },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
    prisma.site.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.externalUser.findMany({
      where: { active: true },
      select: { id: true, firstName: true, lastName: true, department: true },
      orderBy: { lastName: "asc" },
    }),
  ]);

  if (!asset) notFound();

  // Row-level scope: site leads only see their site, custodians only what they hold.
  const scopedSelf =
    session.role.scope === "self" &&
    asset.custodianId !== session.user.id &&
    !asset.licenseSeats.some((s) => s.userId === session.user.id && s.status === "ACTIVE");
  const scopedSite =
    session.role.scope === "site" &&
    (!session.user.siteId || asset.siteId !== session.user.siteId);
  if (scopedSelf || scopedSite) notFound();

  const canWrite = session.can("asset:write");
  const canFinance = session.can("finance:view");
  const canCustody = session.can("custody:write");
  const canRepair = session.can("repair:write");
  const custodianDisplay =
    asset.custodian?.name ??
    (asset.externalCustodian
      ? `${asset.externalCustodian.firstName} ${asset.externalCustodian.lastName}`
      : null);

  // Names for the ids that appear in this asset's audit snapshots, so the
  // timeline reads "custodian Corp it" instead of "custodian cmxebeig…".
  const auditLabels: Record<string, string> = {
    [asset.id]: `${asset.tag} (${asset.name})`,
    [asset.category.id]: asset.category.name,
    ...(asset.site ? { [asset.site.id]: asset.site.name } : {}),
    ...(asset.custodian ? { [asset.custodian.id]: asset.custodian.name } : {}),
    ...(asset.externalCustodian
      ? {
          [asset.externalCustodian.id]:
            `${asset.externalCustodian.firstName} ${asset.externalCustodian.lastName}`.trim(),
        }
      : {}),
    ...(asset.purchaseOrder ? { [asset.purchaseOrder.id]: asset.purchaseOrder.poNumber } : {}),
  };
  for (const record of asset.custody) {
    auditLabels[record.id] = asset.tag;
    if (record.toUser) auditLabels[record.toUser.id] = record.toUser.name;
    if (record.fromUser) auditLabels[record.fromUser.id] = record.fromUser.name;
    if (record.signedBy) auditLabels[record.signedBy.id] = record.signedBy.name;
    if (record.externalUser) {
      auditLabels[record.externalUser.id] =
        `${record.externalUser.firstName} ${record.externalUser.lastName}`.trim();
    }
  }
  for (const request of asset.disposalRequests) auditLabels[request.id] = asset.tag;
  for (const repair of asset.repairs) {
    auditLabels[repair.id] = repair.ticketNo;
    if (repair.vendor) auditLabels[repair.vendor.id] = repair.vendor.name;
  }
  for (const seat of asset.licenseSeats) {
    auditLabels[seat.id] = `${seat.user.name} (${asset.tag})`;
    auditLabels[seat.user.id] = seat.user.name;
  }
  if (asset.purchaseOrder) auditLabels[asset.purchaseOrder.vendor.id] = asset.purchaseOrder.vendor.name;

  const qrDataUrl = await QRCode.toDataURL(asset.tag, {
    margin: 1,
    width: 320,
    color: { dark: "#0d0d0d", light: "#ffffff" },
  });

  const appliedDisposal = asset.disposalRequests.find(
    (d) => d.status === "COMPLETED" && (d.signatureData || d.certificateName),
  );
  const allowed = (ALLOWED[asset.status] ?? []).filter(
    (s) => s !== "Retired/Disposed" || Boolean(appliedDisposal),
  );

  const Icon =
    asset.assetType === "SOFTWARE"
      ? KeyRound
      : asset.category.kind === "INFRASTRUCTURE"
        ? Server
        : Laptop;

  const warrantyDays = daysUntil(asset.warrantyExpiry);
  const currentStateIndex = LIFECYCLE_STATES.indexOf(asset.status as (typeof LIFECYCLE_STATES)[number]);

  return (
    <div className="animate-fade-up">
      <Link href="/assets" className="mb-4 inline-flex items-center gap-1.5 text-[11px] text-muted hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to registry
      </Link>

      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-line bg-surface-raised text-accent">
            <Icon className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[24px] font-semibold leading-tight tracking-tight">{asset.name}</h1>
              <StatusBadge status={asset.status} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
              <span className="font-[family-name:var(--font-mono)] text-[12px] text-accent">{asset.tag}</span>
              <span>·</span>
              <span>{asset.category.name}</span>
              <span>·</span>
              <span>{asset.site?.name ?? "Unassigned site"}</span>
              {custodianDisplay && (
                <>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <UserRound className="h-3 w-3" /> {custodianDisplay}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={asset.condition === "Excellent" ? "brand" : asset.condition === "Poor" ? "danger" : "neutral"}>
            Condition: {asset.condition}
          </Badge>
          {warrantyDays !== null && asset.assetType === "HARDWARE" && (
            <Badge tone={warrantyDays < 0 ? "muted" : warrantyDays <= 30 ? "danger" : warrantyDays <= 90 ? "warning" : "neutral"}>
              <CalendarClock className="h-3 w-3" />
              {warrantyDays < 0 ? "Warranty expired" : `Warranty ${warrantyDays}d`}
            </Badge>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          {/* Identity */}
          <Panel>
            <SectionTitle
              title="Identity & assignment"
              hint="Mapped Country → Business Unit → Site → Custodian"
              action={<Badge tone="neutral">{asset.assetType === "SOFTWARE" ? "Digital entitlement" : "Hardware"}</Badge>}
            />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 sm:grid-cols-3">
              {[
                ["Serial number", asset.serial ?? "—"],
                ["Manufacturer", asset.manufacturer ?? "—"],
                ["Model", asset.model ?? "—"],
                ["MAC address", asset.macAddress ?? "—"],
                ["IMEI", asset.imei ?? "—"],
                ["Condition", asset.condition],
                ["Country", asset.country?.name ?? "—"],
                ["Business unit", asset.businessUnit?.name ?? "—"],
                ["Site", asset.site?.name ?? "—"],
                ["Custodian", custodianDisplay ?? "Unassigned"],
                ["Purchase date", asset.purchaseDate ? dateShort(asset.purchaseDate) : "—"],
                ["Warranty expiry", asset.warrantyExpiry ? dateShort(asset.warrantyExpiry) : "—"],
                ["Purchase order", asset.purchaseOrder?.poNumber ?? "—"],
                ["Vendor", asset.purchaseOrder?.vendor.name ?? "—"],
                ["Invoice ref", asset.purchaseOrder?.invoiceRef ?? "—"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[10px] uppercase tracking-wider text-muted-2">{label}</dt>
                  <dd className="mt-0.5 truncate text-[12px] text-foreground">{value}</dd>
                </div>
              ))}
              {canFinance && (
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-muted-2">Acquisition cost</dt>
                  <dd className="mt-0.5 text-[12px] text-foreground">
                    {money(asset.acquisitionCost, asset.currency ?? "NGN")}
                  </dd>
                </div>
              )}
              {asset.assetType === "SOFTWARE" && (
                <>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wider text-muted-2">Seats</dt>
                    <dd className="mt-0.5 text-[12px] text-foreground">
                      {asset.assignedSeats ?? 0} / {asset.seats ?? 0} assigned
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-wider text-muted-2">Renewal date</dt>
                    <dd className="mt-0.5 text-[12px] text-foreground">{dateShort(asset.renewalDate)}</dd>
                  </div>
                </>
              )}
            </dl>
            {asset.notes && (
              <div className="border-t border-line px-4 py-3">
                <p className="text-[10px] uppercase tracking-wider text-muted-2">Notes</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">{asset.notes}</p>
              </div>
            )}
          </Panel>

          {/* Lifecycle */}
          <Panel>
            <SectionTitle title="Lifecycle state machine" hint="Six strict states with guarded transitions" />
            <div className="p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {LIFECYCLE_STATES.map((state, i) => {
                  const active = state === asset.status;
                  const passed = i < currentStateIndex;
                  return (
                    <div key={state} className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "rounded-md border px-2 py-1 text-[10px] font-medium",
                          active
                            ? "border-accent/40 bg-accent/10 text-accent"
                            : passed
                              ? "border-brand/25 bg-brand/10 text-brand"
                              : "border-line bg-surface-raised/50 text-muted-2",
                        )}
                      >
                        {STATUS_META[state]?.label ?? state}
                      </span>
                      {i < LIFECYCLE_STATES.length - 1 && <ArrowRight className="h-3 w-3 text-muted-2" />}
                    </div>
                  );
                })}
              </div>

              {canWrite && allowed.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface-raised/50 p-3">
                  {allowed
                    .filter((target) => !(asset.status === "Ordered" && target === "In Stock"))
                    .map((target) =>
                      target === "Under Repair" && canRepair ? (
                        // Moving to Under Repair goes straight to the ticket
                        // form (asset pre-selected); submitting the ticket is
                        // what flips the status, so cancelling changes nothing.
                        <Link
                          key={target}
                          href={`/repairs?assetId=${asset.id}&new=1`}
                          className={btn.secondary}
                        >
                          Move to {STATUS_META[target]?.label ?? target}
                        </Link>
                      ) : (
                        <form key={target} action={transitionAsset} className="flex items-end gap-2">
                      <input type="hidden" name="assetId" value={asset.id} />
                      <input type="hidden" name="toStatus" value={target} />
                      {target === "Assigned" && !asset.custodianId && (
                        <Field label="Custodian" className="w-[220px]">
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
                                    {u.firstName} {u.lastName} · {u.department}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </Field>
                      )}
                      <button
                        type="submit"
                        className={
                          target === "Retired/Disposed" || target === "Missing/Lost" ? btn.danger : btn.secondary
                        }
                      >
                        Move to {STATUS_META[target]?.label ?? target}
                      </button>
                    </form>
                  ))}
                  {asset.status === "Ordered" && (
                    <p className="w-full text-[10px] text-muted-2">
                      Go to{" "}
                      <Link href="/intake" className="text-accent">
                        Procurement Intake
                      </Link>{" "}
                      to continue.
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-4 text-[11px] text-muted-2">
                  {canWrite
                    ? appliedDisposal
                      ? "This asset is disposed. No further transitions."
                      : "No transitions available from this state."
                    : "You have read-only access to lifecycle records."}
                </p>
              )}

              {!appliedDisposal && canWrite && asset.status !== "Retired/Disposed" && (
                <p className="mt-3 flex items-center gap-1.5 text-[10px] text-muted-2">
                  <AlertTriangle className="h-3 w-3 text-warning" />
                  Disposal requires dual approval and a sanitization certificate before the state can move.
                </p>
              )}
            </div>
          </Panel>

          {/* Custody history */}
          <Panel>
            <SectionTitle
              title="Chain of custody"
              hint="Timestamped handovers, transfers, and returns"
              action={
                canCustody ? (
                  <span className="text-[10px] text-muted-2">Create handover →</span>
                ) : undefined
              }
            />
            <div className="divide-y divide-line">
              {asset.custody.map((c) => (
                <div key={c.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-surface-raised text-muted">
                    <History className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] font-medium text-foreground">
                        {c.type === "HANDOVER" ? "Handover" : c.type === "TRANSFER" ? "Transfer" : "Return"}
                      </span>
                      <Badge tone={c.status === "SIGNED" ? "brand" : "warning"}>{c.status}</Badge>
                      <span className="text-[10px] text-muted-2">{dateTime(c.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {c.fromUser ? `From ${c.fromUser.name}` : "From IT Store"} → {c.toUser?.name ?? c.holderName ?? (c.externalUser ? `${c.externalUser.firstName} ${c.externalUser.lastName}` : "—")}
                      {c.signedBy ? ` · signed by ${c.signedBy.name}` : " · awaiting signature"}
                    </p>
                    {c.notes && <p className="mt-0.5 text-[10px] text-muted-2">{c.notes}</p>}
                  </div>
                </div>
              ))}
              {asset.custody.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-muted-2">No custody records yet.</p>
              )}
            </div>
            {canCustody && (
              <form action={createHandover} className="flex flex-wrap items-end gap-2 border-t border-line bg-surface-raised/50 p-3">
                <input type="hidden" name="assetId" value={asset.id} />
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
                            {u.firstName} {u.lastName} · {u.department}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </Field>
                <Field label="Note" className="min-w-[180px] flex-1">
                  <input name="notes" placeholder="Optional note" className={inputClass} />
                </Field>
                <button type="submit" className={btn.secondary}>
                  Create handover
                </button>
              </form>
            )}
          </Panel>

          {/* Repairs */}
          <Panel>
            <SectionTitle title="Repairs & RMA" hint={`${asset.repairs.length} ticket(s)`} />
            <div className="divide-y divide-line">
              {asset.repairs.map((r) => (
                <div key={r.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-surface-raised text-muted">
                    <Wrench className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-[family-name:var(--font-mono)] text-[11px] text-accent">{r.ticketNo}</span>
                      <Badge tone={r.status === "RESOLVED" ? "brand" : r.status === "IN_REPAIR" ? "warning" : "info"}>
                        {r.status}
                      </Badge>
                      {r.rmaNumber && <span className="text-[10px] text-muted-2">RMA {r.rmaNumber}</span>}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">{r.issue}</p>
                    <p className="mt-0.5 text-[10px] text-muted-2">
                      {r.vendor?.name ?? "No vendor"} · opened {relative(r.createdAt)} by {r.openedBy.name}
                    </p>
                  </div>
                </div>
              ))}
              {asset.repairs.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-muted-2">No repair history.</p>
              )}
            </div>
            {canRepair && (
              <div className="border-t border-line px-4 py-2.5">
                <Link
                  href={`/repairs?assetId=${asset.id}&new=1`}
                  className="text-[11px] text-accent hover:underline"
                >
                  Open a repair ticket →
                </Link>
              </div>
            )}
          </Panel>

          {asset.assetType === "SOFTWARE" && (
            <Panel>
              <SectionTitle
                title="Seat assignments"
                hint={`${asset.licenseSeats.filter((s) => s.status === "ACTIVE").length} active seats`}
              />
              <div className="divide-y divide-line">
                {asset.licenseSeats.slice(0, 8).map((s) => (
                  <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="grid h-7 w-7 place-items-center rounded-full border border-line bg-surface-raised text-[9px] font-semibold text-muted">
                      {s.user.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] text-foreground">{s.user.name}</p>
                      <p className="text-[10px] text-muted-2">
                        Last active {relative(s.lastActiveAt)} · {s.status}
                      </p>
                    </div>
                    <Badge tone={s.status === "ACTIVE" ? "brand" : "muted"}>{s.status}</Badge>
                  </div>
                ))}
                {asset.licenseSeats.length === 0 && (
                  <p className="px-4 py-6 text-center text-xs text-muted-2">No seats assigned.</p>
                )}
              </div>
            </Panel>
          )}

          {/* Asset audit */}
          <Panel>
            <SectionTitle title="Asset audit trail" hint="Append-only field history" />
            <div className="divide-y divide-line">
              {asset.auditLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 px-4 py-2.5">
                  <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] text-foreground">
                      <span className="font-medium">{log.actorName}</span>{" "}
                      <span className="text-muted">{log.action.replaceAll("_", " ").toLowerCase()}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-muted">
                      {describeAudit({ ...log, labels: auditLabels }).sentence}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted-2">{relative(log.createdAt)}</span>
                </div>
              ))}
              {asset.auditLogs.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-muted-2">No asset-level events.</p>
              )}
            </div>
          </Panel>
        </div>

        {/* Right rail */}
        <div className="space-y-4">
          <Panel className="overflow-hidden">
            <SectionTitle title="QR asset label" hint="Scan with the mobile camera" />
            <div className="flex flex-col items-center p-4">
              <div className="rounded-xl border border-line bg-white p-3">
                <img src={qrDataUrl} alt={`QR code for ${asset.tag}`} width={220} height={220} className="h-[220px] w-[220px]" />
              </div>
              <p className="mt-3 font-[family-name:var(--font-mono)] text-[13px] font-semibold text-foreground">{asset.tag}</p>
              <p className="text-[11px] text-muted">{asset.name}</p>
              {session.role.key !== "internal_control" && (
                <PrintButton className={cn(btn.secondary, "no-print mt-3 w-full")}>
                  <Printer /> Print label
                </PrintButton>
              )}
            </div>
          </Panel>

          <Panel>
            <SectionTitle title="Compliance posture" hint="ISO 9001:2015 / 27001-aligned" />
            <div className="space-y-2.5 p-4 text-[11px]">
              {[
                ["Asset registered", true],
                ["Purchase order linked", Boolean(asset.purchaseOrderId)],
                ["Custodian assigned", Boolean(asset.custodianId || asset.externalCustodianId)],
                ["Warranty on file", Boolean(asset.warrantyExpiry)],
                ["Chain of custody", asset.custody.length > 0],
                ["Sanitization certificate", Boolean(appliedDisposal)],
              ].map(([label, ok]) => (
                <div key={String(label)} className="flex items-center justify-between gap-2">
                  <span className="text-muted">{label}</span>
                  <Badge tone={ok ? "brand" : "warning"}>{ok ? "Verified" : "Missing"}</Badge>
                </div>
              ))}
            </div>
          </Panel>

          <Panel>
            <SectionTitle title="Disposal status" hint="Head of IT approval + signature gate" />
            <div className="divide-y divide-line">
              {asset.disposalRequests.map((d) => (
                <div key={d.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      tone={
                        d.status === "COMPLETED"
                          ? "brand"
                          : d.status === "APPROVED"
                            ? "info"
                            : d.status === "PENDING"
                              ? "warning"
                              : "muted"
                      }
                    >
                      {d.status.replaceAll("_", " ")}
                    </Badge>
                    <span className="text-[10px] text-muted-2">{dateShort(d.createdAt)}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted">{d.reason}</p>
                  <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-2">
                    <FileCheck2 className="h-3 w-3" /> {d.certificateName ?? "Certificate pending"}
                  </p>
                </div>
              ))}
              {asset.disposalRequests.length === 0 && (
                <div className="px-4 py-4">
                  <p className="text-[11px] text-muted-2">No disposal request raised.</p>
                  {session.can("disposal:request") && asset.status !== "Retired/Disposed" && (
                    <Link href="/disposal" className="mt-2 inline-block text-[11px] text-accent hover:underline">
                      Raise disposal request →
                    </Link>
                  )}
                </div>
              )}
            </div>
          </Panel>

          {canWrite && (
            <Panel>
              <SectionTitle title="Edit details" hint="Audited field-level change" />
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-[11px] text-muted hover:text-foreground">
                  <Pencil className="h-3.5 w-3.5" /> Open edit form
                </summary>
                <form action={updateAsset} className="space-y-3 border-t border-line p-4">
                  <input type="hidden" name="assetId" value={asset.id} />
                  <Field label="Name">
                    <input name="name" defaultValue={asset.name} className={inputClass} />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Serial">
                      <input name="serial" defaultValue={asset.serial ?? ""} className={inputClass} />
                    </Field>
                    <Field label="Condition">
                      <select name="condition" defaultValue={asset.condition} className={selectClass}>
                        {["Excellent", "Good", "Fair", "Poor"].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <Field label="Site">
                    <select name="siteId" defaultValue={asset.siteId ?? ""} className={selectClass}>
                      {sitesForEdit.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Notes">
                    <textarea name="notes" defaultValue={asset.notes ?? ""} rows={2} className={inputClass} />
                  </Field>
                  <button type="submit" className={btn.primary}>
                    Save changes
                  </button>
                </form>
              </details>
            </Panel>
          )}

          <div className="rounded-xl border border-line bg-surface-raised/50 p-3 text-[10px] leading-relaxed text-muted-2">
            <p className="flex items-center gap-1.5 text-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-brand" /> Data protection
            </p>
            <p className="mt-1">
              Pricing and contract fields are restricted to Finance and IT leadership. Every change is written to the
              append-only audit trail with actor, UTC timestamp, IP, and field diff.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
