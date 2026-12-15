"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Handshake,
  PenLine,
  ArrowRightLeft,
  Undo2,
  Search,
  X,
  CheckCircle2,
  Clock,
  UserRound,
  MapPin,
  ShieldCheck,
  Eraser,
  Plus,
  Filter,
} from "lucide-react";
import { createHandover, returnAsset, signHandover } from "@/app/actions/custody";
import { useToast } from "@/components/Toast";
import { dateTime, relative } from "@/lib/format";
import {
  Avatar,
  Badge,
  Field,
  PageHeader,
  Panel,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";

type PendingRow = {
  id: string;
  assetId: string;
  tag: string;
  assetName: string;
  category: string;
  site: string;
  from: string;
  to: string;
  toId: string;
  type: string;
  notes: string | null;
  createdAt: string;
};

type ActiveRow = {
  id: string;
  tag: string;
  name: string;
  category: string;
  site: string;
  country: string;
  custodian: string;
  custodianId: string | null;
  condition: string;
  updatedAt: string;
};

type AvailableRow = {
  id: string;
  tag: string;
  name: string;
  site: string;
};

type ReturnRow = {
  id: string;
  tag: string;
  assetName: string;
  type: string;
  from: string;
  to: string;
  signedBy: string | null;
  notes: string | null;
  at: string;
};

type Person = { id: string; name: string; title: string; site: string };

const FLAGS: Record<string, string> = { NG: "🇳🇬", GH: "🇬🇭", CI: "🇨🇮" };

export function CustodyClient({
  pending,
  active,
  available,
  returns,
  people,
  canWrite,
  canSign,
  currentUserId,
  initialHandoverAssetId,
}: {
  pending: PendingRow[];
  active: ActiveRow[];
  available: AvailableRow[];
  returns: ReturnRow[];
  people: Person[];
  canWrite: boolean;
  canSign: boolean;
  currentUserId: string;
  /** Deep-linked from an asset profile: auto-open the handover modal for this asset. */
  initialHandoverAssetId?: string | null;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<"pending" | "active" | "history">("pending");
  const [query, setQuery] = useState("");
  const router = useRouter();
  const [newOpen, setNewOpen] = useState(() => canWrite && Boolean(initialHandoverAssetId));
  const [handoverAssetId, setHandoverAssetId] = useState(initialHandoverAssetId ?? "");

  // Deep link (?new=1&assetId=…): modal starts open (state above); strip the
  // params once so a refresh or back-navigation doesn't reopen it.
  useEffect(() => {
    if (initialHandoverAssetId) {
      router.replace("/custody", { scroll: false });
    }
  }, [initialHandoverAssetId, router]);
  const [signing, setSigning] = useState<PendingRow | null>(null);
  const [signedName, setSignedName] = useState("");
  const [hasInk, setHasInk] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const signatureRef = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);

  // Handover picker order: highest asset number first in both groups.
  const availableForSelect = useMemo(
    () => [...available].sort((a, b) => b.tag.localeCompare(a.tag)),
    [available],
  );
  const activeForSelect = useMemo(
    () => [...active].sort((a, b) => b.tag.localeCompare(a.tag)),
    [active],
  );

  const filteredActive = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return active;
    return active.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.tag.toLowerCase().includes(q) ||
        a.custodian.toLowerCase().includes(q) ||
        a.site.toLowerCase().includes(q),
    );
  }, [active, query]);

  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawing.current = true;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#0d0d0d";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height);
  }

  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineTo(((e.clientX - rect.left) / rect.width) * canvas.width, ((e.clientY - rect.top) / rect.height) * canvas.height);
    ctx.stroke();
    if (!hasInk) setHasInk(true);
  }

  function endDraw() {
    drawing.current = false;
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    if (signatureRef.current) signatureRef.current.value = "";
    setHasInk(false);
  }

  function captureSignature(): string {
    const canvas = canvasRef.current;
    if (!canvas) return "";
    return canvas.toDataURL("image/png");
  }

  function openSigning(row: PendingRow) {
    setSigning(row);
    setSignedName(row.to);
    requestAnimationFrame(() => clearSignature());
  }

  const myPending = pending.filter((p) => p.toId === currentUserId);
  const tabs = [
    { key: "pending" as const, label: "Pending signature", count: pending.length },
    { key: "active" as const, label: "Active custody", count: active.length },
    { key: "history" as const, label: "Handover history", count: returns.length },
  ];

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Chain of custody"
        title="Custody & Digital Handover"
        description="Every transfer carries a digital signature, is timestamped in UTC, and is written to the audit trail."
        actions={
          <>
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setHandoverAssetId("");
                  setNewOpen(true);
                }}
                className={btn.primary}
              >
                <Plus /> New handover
              </button>
            )}
            <Link href="/audit-log" className={btn.secondary}>
              <ShieldCheck /> Audit trail
            </Link>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Pending signatures", value: pending.length, tone: "warning" as const, icon: Clock },
          { label: "Active custody", value: active.length, tone: "brand" as const, icon: UserRound },
          ...(canSign
            ? [
                {
                  label: "Awaiting my signature",
                  value: myPending.length,
                  tone: myPending.length ? ("danger" as const) : ("neutral" as const),
                  icon: PenLine,
                },
              ]
            : []),
          { label: "Signed records", value: returns.length, tone: "info" as const, icon: CheckCircle2 },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-2">{s.label}</span>
              <s.icon className="h-3.5 w-3.5 text-muted-2" />
            </div>
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{s.value}</p>
          </div>
        ))}
      </div>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex flex-wrap gap-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] transition",
                  tab === t.key
                    ? "bg-surface-2 font-medium text-foreground"
                    : "text-muted hover:bg-surface-raised hover:text-foreground",
                )}
              >
                {t.label}
                <span className={cn("rounded px-1.5 py-0.5 text-[10px] tabular", tab === t.key ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted-2")}>
                  {t.count}
                </span>
              </button>
            ))}
          </div>
          {tab === "active" && (
            <div className="relative ml-auto min-w-[180px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search custodian, tag, site…"
                className={cn(inputClass, "pl-8")}
              />
            </div>
          )}
        </div>

        {tab === "pending" && (
          <>
            {!canSign && pending.length > 0 && (
              <p className="border-b border-line bg-surface-raised/50 px-4 py-2 text-[11px] text-muted">
                Signing is completed by the Head of IT or Super Admin. You can still raise new handovers.
              </p>
            )}
          <div className="divide-y divide-line">
            {pending.map((row) => {
              const mine = row.toId === currentUserId;
              return (
                <div key={row.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-warning/25 bg-warning/10 text-warning">
                    <Handshake className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/assets/${row.assetId}`} className="text-[12px] font-medium text-foreground hover:text-accent">
                        {row.assetName}
                      </Link>
                      <Badge tone={row.type === "TRANSFER" ? "info" : "warning"}>{row.type}</Badge>
                      {mine && <Badge tone="brand">Awaiting you</Badge>}
                    </div>
                    <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[10px] text-muted-2">
                      {row.tag} · {row.category} · {row.site}
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {row.from} <ArrowRightLeft className="mx-1 inline h-3 w-3" /> <span className="text-foreground">{row.to}</span>
                      <span className="text-muted-2"> · raised {relative(row.createdAt)}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link href={`/assets/${row.assetId}`} className={btn.small}>
                      View asset
                    </Link>
                    {(canSign && (mine || canWrite)) && (
                      <button type="button" onClick={() => openSigning(row)} className={btn.primary}>
                        <PenLine /> Sign handover
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {pending.length === 0 && (
              <div className="px-4 py-12 text-center">
                <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-accent" />
                <p className="text-sm font-medium text-foreground">No handovers awaiting signature</p>
                <p className="mt-1 text-xs text-muted-2">Everything issued has been acknowledged by its custodian.</p>
              </div>
            )}
          </div>
          </>
        )}

        {tab === "active" && (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted-2">
                    <th className="px-4 py-2.5 font-medium">Asset</th>
                    <th className="px-4 py-2.5 font-medium">Custodian</th>
                    <th className="px-4 py-2.5 font-medium">Location</th>
                    <th className="px-4 py-2.5 font-medium">Condition</th>
                    <th className="px-4 py-2.5 font-medium">Since</th>
                    {canWrite && <th className="px-4 py-2.5 text-right font-medium">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredActive.map((row) => (
                    <tr key={row.id} className="text-[12px] hover:bg-surface-raised/50">
                      <td className="px-4 py-2.5">
                        <Link href={`/assets/${row.id}`} className="font-medium text-foreground hover:text-accent">
                          {row.name}
                        </Link>
                        <p className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{row.tag}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <Avatar name={row.custodian} hue={(row.custodian.length * 37) % 360} size={22} />
                          <span className="text-muted">{row.custodian}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-muted">
                        <span className="mr-1">{FLAGS[row.country]}</span>
                        {row.site}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={row.condition === "Excellent" ? "brand" : row.condition === "Poor" ? "danger" : "neutral"}>
                          {row.condition}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-muted-2">{relative(row.updatedAt)}</td>
                      {canWrite && (
                        <td className="px-4 py-2.5 text-right">
                          <details className="relative inline-block text-left">
                            <summary className={cn(btn.small, "cursor-pointer list-none")}>
                              <Undo2 /> Return
                            </summary>
                            <form
                              action={async (fd) => {
                                try {
                                  await returnAsset(fd);
                                  toast?.toast({ title: "Asset returned successfully" });
                                } catch (e) {
                                  toast?.toast({
                                    title: "Could not return asset",
                                    detail: e instanceof Error ? e.message : undefined,
                                    tone: "error",
                                  });
                                }
                              }}
                              className="absolute right-0 z-20 mt-1 w-56 space-y-2 rounded-xl border border-line-strong bg-surface p-3 text-left shadow-2xl"
                            >
                              <input type="hidden" name="assetId" value={row.id} />
                              <Field label="Condition on return">
                                <select name="condition" defaultValue="Good" className={cn(selectClass, "h-8 text-[11px]")}>
                                  {["Excellent", "Good", "Fair", "Poor"].map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </Field>
                              <button type="submit" className={cn(btn.primary, "w-full")}>
                                Confirm return to stock
                              </button>
                            </form>
                          </details>
                        </td>
                      )}
                    </tr>
                  ))}
                  {filteredActive.length === 0 && (
                    <tr>
                      <td colSpan={canWrite ? 6 : 5} className="px-4 py-10 text-center text-xs text-muted-2">
                        No assets in custody match this search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-line md:hidden">
              {filteredActive.map((row) => (
                <div key={row.id} className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/assets/${row.id}`} className="block truncate text-[13px] font-medium text-foreground">
                        {row.name}
                      </Link>
                      <p className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{row.tag}</p>
                    </div>
                    <Badge tone={row.condition === "Excellent" ? "brand" : row.condition === "Poor" ? "danger" : "neutral"}>
                      {row.condition}
                    </Badge>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-muted">
                    <span className="flex items-center gap-1">
                      <UserRound className="h-3 w-3" /> {row.custodian}
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {row.site}
                    </span>
                  </div>
                </div>
              ))}
              {filteredActive.length === 0 && <p className="p-8 text-center text-xs text-muted-2">No matches.</p>}
            </div>
          </>
        )}

        {tab === "history" && (
          <div className="divide-y divide-line">
            {returns.map((row) => (
              <div key={row.id} className="flex items-start gap-3 px-4 py-3">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-raised text-brand">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium text-foreground">{row.assetName}</span>
                    <Badge tone={row.type === "RETURN" ? "info" : "brand"}>{row.type}</Badge>
                    <span className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{row.tag}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {row.from} → {row.to}
                    {row.signedBy ? ` · signed by ${row.signedBy}` : ""}
                  </p>
                  <p className="mt-0.5 text-[10px] text-muted-2">{dateTime(row.at)}</p>
                </div>
              </div>
            ))}
            {returns.length === 0 && <p className="p-10 text-center text-xs text-muted-2">No signed records yet.</p>}
          </div>
        )}
      </Panel>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-2">
        <span className="flex items-center gap-1">
          <Filter className="h-3 w-3" /> Custody is append-only: records are never edited or deleted.
        </span>
        <span className="flex items-center gap-1">
          <ShieldCheck className="h-3 w-3 text-brand" /> Signature captures the receiving custodian identity and UTC time.
        </span>
      </div>

      {/* New handover modal */}
      {newOpen && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setNewOpen(false)} />
          <div className="relative my-auto w-full max-w-lg rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Custody</p>
                <h2 className="text-[15px] font-semibold text-foreground">Create a handover</h2>
              </div>
              <button type="button" onClick={() => setNewOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              action={async (fd) => {
                try {
                  const result = await createHandover(fd);
                  if (!result.ok) {
                    toast?.toast({
                      title: "Could not start handover",
                      detail: result.error,
                      tone: "error",
                    });
                    return;
                  }
                  toast?.toast({ title: "Handover started successfully" });
                  setHandoverAssetId("");
                  setNewOpen(false);
                } catch (e) {
                  toast?.toast({
                    title: "Could not start handover",
                    detail: e instanceof Error ? e.message : undefined,
                    tone: "error",
                  });
                }
              }}
              className="space-y-3 p-5"
            >
              <Field label="Asset" required>
                <select
                  name="assetId"
                  required
                  value={handoverAssetId}
                  onChange={(e) => setHandoverAssetId(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Select asset…</option>
                  {availableForSelect.length > 0 && (
                    <optgroup label="Available (new handover)">
                      {availableForSelect.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.tag} — {a.name} (Available · {a.site})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {activeForSelect.length > 0 && (
                    <optgroup label="Currently assigned (transfer)">
                      {activeForSelect.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.tag} — {a.name} ({a.custodian})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </Field>
              <Field label="New custodian" required>
                <select name="toUserId" required className={selectClass}>
                  <option value="">Select person…</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.site ? ` — ${p.site}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Note">
                <textarea name="notes" rows={2} placeholder="Reason for transfer, accessories included…" className={cn(inputClass, "h-auto py-2")} />
              </Field>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setNewOpen(false)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" className={btn.primary}>
                  Create handover
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Signature modal */}
      {signing && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setSigning(null)} />
          <div className="relative my-auto w-full max-w-lg rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Digital signature</p>
                <h2 className="text-[15px] font-semibold text-foreground">Acknowledge custody</h2>
              </div>
              <button type="button" onClick={() => setSigning(null)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              action={async (fd) => {
                try {
                  const result = await signHandover(fd);
                  if (!result.ok) {
                    toast?.toast({
                      title: "Could not sign custody",
                      detail: result.error,
                      tone: "error",
                    });
                    return;
                  }
                  toast?.toast({
                    title: "Custody signed successfully",
                    detail: signing.tag,
                  });
                  setSigning(null);
                } catch (e) {
                  toast?.toast({
                    title: "Could not sign custody",
                    detail: e instanceof Error ? e.message : undefined,
                    tone: "error",
                  });
                }
              }}
              className="space-y-3 p-5"
            >
              <input type="hidden" name="custodyId" value={signing.id} />
              <input type="hidden" name="signatureData" ref={signatureRef} defaultValue="" />
              <input type="hidden" name="signedName" value={signedName} />
              <div className="rounded-lg border border-line bg-surface-raised/50 p-3">
                <p className="text-[12px] font-medium text-foreground">{signing.assetName}</p>
                <p className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{signing.tag}</p>
                <p className="mt-1 text-[11px] text-muted">
                  Receiving as <span className="text-foreground">{signing.to}</span> · {dateTime(signing.createdAt)}
                </p>
              </div>
              <Field label="Full name" required>
                <input
                  name="signedName"
                  required
                  value={signedName}
                  onChange={(e) => setSignedName(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Signature</span>
                  <button type="button" onClick={clearSignature} className="flex items-center gap-1 text-[10px] text-muted-2 hover:text-foreground">
                    <Eraser className="h-3 w-3" /> Clear
                  </button>
                </div>
                <div className="rounded-lg border border-line-strong bg-white p-1">
                  <canvas
                    ref={canvasRef}
                    width={520}
                    height={160}
                    className="h-[140px] w-full touch-none rounded"
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerLeave={endDraw}
                  />
                </div>
                <p className="mt-1 text-[10px] text-muted-2">
                  {hasInk
                    ? "Signature captured — you can sign now."
                    : "Draw your signature above to enable signing. On mobile, use your finger."}
                </p>
              </div>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setSigning(null)} className={btn.secondary}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!hasInk}
                  onClick={() => {
                    if (signatureRef.current) signatureRef.current.value = captureSignature();
                  }}
                  className={btn.primary}
                >
                  <PenLine /> Sign & accept
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
