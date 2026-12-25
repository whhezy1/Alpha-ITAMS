import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Cpu,
  Hash,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { StatusBadge, btn, cn, inputClass } from "@/components/ui";
import { dateShort } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Track an asset — AlphaMead ITAMS",
  description: "Look up the status of an Alpha Mead IT asset by tag or serial number.",
};

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Hash;
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="flex items-start gap-2.5 border-t border-line px-4 py-3 first:border-t-0">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-2" />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-2">
          {label}
        </p>
        <p className="mt-0.5 truncate text-[13px] text-foreground">{value || "—"}</p>
      </div>
    </div>
  );
}

export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: string }>;
}) {
  const { tag } = await searchParams;
  const clean = (tag ?? "").trim();

  const asset = clean
    ? await prisma.asset.findFirst({
        where: {
          OR: [{ tag: clean.toUpperCase() }, { serial: clean }],
        },
        include: { category: true, site: true, custodian: true },
      })
    : null;

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 grid-fade" />

      <div className="relative mx-auto max-w-2xl px-5 py-8 sm:py-12">
        <div className="flex items-center justify-between gap-3">
          <Logo href="/" />
          <Link href="/" className={btn.ghost}>
            <ArrowLeft className="h-4 w-4" /> Sign in
          </Link>
        </div>

        <div className="mt-8">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            External asset tracking
          </p>
          <h1 className="mt-1.5 text-[26px] font-semibold tracking-tight text-foreground sm:text-[30px]">
            Track an asset
          </h1>
          <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-muted">
            Enter the asset tag printed on the label, or the device serial number. Only
            non-financial details are shown.
          </p>
        </div>

        <form action="/track" method="get" className="mt-5 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-2" />
            <input
              name="tag"
              defaultValue={clean}
              placeholder="AMG-IT-2027-0001 or serial number"
              aria-label="Asset tag or serial number"
              className={cn(inputClass, "h-10 pl-9 font-mono text-[13px]")}
            />
          </div>
          <button type="submit" className={cn(btn.primary, "h-10")}>
            <Search className="h-4 w-4" /> Track
          </button>
        </form>

        {clean && !asset && (
          <div className="mt-5 rounded-2xl border border-warning/25 bg-warning/[0.06] p-4">
            <p className="text-[13px] font-medium text-warning">No asset matched “{clean}”.</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Check the tag on the physical label — it looks like{" "}
              <span className="font-mono text-foreground">AMG-IT-2027-0001</span>{" "}
              (older labels start with <span className="font-mono">AMG-IT-2026-</span>). If the
              problem continues, contact the IT service desk.
            </p>
          </div>
        )}

        {asset && (
          <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-2xl backdrop-blur">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-brand" />
                  {asset.tag}
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
                  {asset.name}
                </h2>
                <p className="mt-0.5 text-[12px] text-muted">
                  {asset.manufacturer ?? "—"}
                  {asset.model ? ` · ${asset.model}` : ""}
                </p>
              </div>
              <StatusBadge status={asset.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2">
              <Row icon={Cpu} label="Category" value={asset.category?.name} />
              <Row icon={Hash} label="Serial number" value={asset.serial} />
              <Row icon={Building2} label="Site" value={asset.site?.name} />
              <Row icon={UserRound} label="Assigned to" value={asset.custodian?.name} />
              <Row icon={CalendarDays} label="Purchased" value={dateShort(asset.purchaseDate)} />
              <Row
                icon={CalendarDays}
                label="Warranty until"
                value={dateShort(asset.warrantyExpiry)}
              />
            </div>

            <div className="border-t border-line bg-surface-raised/50 px-4 py-3">
              <p className="text-[11px] leading-relaxed text-muted-2">
                This public view never shows purchase price, TCO, or licence cost. Sign in
                as the assigned custodian to see custody history and raise a service request.
              </p>
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-[10px] text-muted-2">
          Alpha Mead Group · ITAMS · Public tracking lookup
        </p>
      </div>
    </div>
  );
}
