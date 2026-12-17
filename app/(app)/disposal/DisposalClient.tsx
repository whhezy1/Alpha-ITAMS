"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Trash2,
  Plus,
  X,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  FileCheck2,
  ArrowRight,
  Search,
  Wrench,
  AlertTriangle,
  PenLine,
  Eye,
} from "lucide-react";
import { approveDisposal, completeDisposal, requestDisposal } from "@/app/actions/disposal";
import { dateShort, money, relative } from "@/lib/format";
import { PrintButton } from "@/components/PrintButton";
import { useToast } from "@/components/Toast";
import {
  Badge,
  Field,
  PageHeader,
  Panel,
  SectionTitle,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";

type Request_ = {
  id: string;
  assetId: string;
  assetName: string;
  tag: string;
  category: string;
  site: string;
  country: string;
  reason: string;
  status: string;
  requestedBy: string;
  approvedBy: string | null;
  signedBy: string | null;
  signatureData: string | null;
  signedAt: string | null;
  certificateName: string | null;
  createdAt: string;
  completedAt: string | null;
  acquisitionCost: number | null;
  currency: string | null;
};

const FLAGS: Record<string, string> = { NG: "🇳🇬", GH: "🇬🇭", CI: "🇨🇮" };

const STATUS_TONE: Record<string, "warning" | "info" | "brand" | "muted" | "danger"> = {
  PENDING: "warning",
  IT_APPROVED: "info",
  FINANCE_APPROVED: "info",
  APPROVED: "info",
  COMPLETED: "brand",
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending Head approval",
  IT_APPROVED: "Approved — awaiting signature",
  FINANCE_APPROVED: "Approved — awaiting signature",
  APPROVED: "Approved — awaiting signature",
  COMPLETED: "Completed",
};

type RetiredAsset = {
  id: string;
  tag: string;
  name: string;
  category: string;
  site: string;
  reason: string | null;
  signedBy: string | null;
  signedAt: string | null;
  evidence: string | null;
};

// Raise-request picker groups, in display order (labels match the
// user-facing status names used across the app).
const ASSET_STATUS_GROUPS: { status: string; label: string }[] = [
  { status: "Assigned", label: "Assigned" },
  { status: "In Stock", label: "Available" },
  { status: "Under Repair", label: "Under Repair" },
  { status: "Ordered", label: "Ordered" },
  { status: "Missing/Lost", label: "Missing/Lost" },
];

function stageOf(r: Request_): "pending" | "approved" | "completed" {
  if (r.status === "COMPLETED") return "completed";
  if (r.status === "PENDING") return "pending";
  return "approved";
}

export function DisposalClient({
  requests,
  assets,
  retiredAssets,
  canRequest,
  canApprove,
  canFinance,
}: {
  requests: Request_[];
  assets: { id: string; tag: string; name: string; status: string; site: string; category: string }[];
  retiredAssets: RetiredAsset[];
  canRequest: boolean;
  canApprove: boolean;
  canFinance: boolean;
}) {
  const toast = useToast();
  const [tab, setTab] = useState<"pipeline" | "completed">("pipeline");
  const [newOpen, setNewOpen] = useState(false);
  const [signFor, setSignFor] = useState<Request_ | null>(null);
  const [viewSigFor, setViewSigFor] = useState<Request_ | null>(null);
  const [query, setQuery] = useState("");

  // Signature pad state (custody-style canvas)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigInputRef = useRef<HTMLInputElement | null>(null);
  const drawingRef = useRef(false);
  const [hasDrawn, setHasDrawn] = useState(false);

  useEffect(() => {
    if (!signFor) return;
    drawingRef.current = false;
    const raf = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#141414";
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [signFor]);

  function openSign(r: Request_) {
    setHasDrawn(false);
    setSignFor(r);
  }

  function padPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }
  function padStart(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const pt = padPoint(e);
    if (!canvas || !ctx || !pt) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
    setHasDrawn(true);
  }
  function padMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    const pt = padPoint(e);
    if (!ctx || !pt) return;
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }
  function padClear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  }

  const pipeline = requests.filter((r) => r.status !== "COMPLETED");
  const completed = requests.filter((r) => r.status === "COMPLETED");
  const list = tab === "pipeline" ? pipeline : completed;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.assetName.toLowerCase().includes(q) ||
        r.tag.toLowerCase().includes(q) ||
        r.site.toLowerCase().includes(q) ||
        r.requestedBy.toLowerCase().includes(q),
    );
  }, [list, query]);

  // Raise-request picker: grouped by status, highest AMG number first
  // within each group (same convention as the handover picker).
  const assetGroups = useMemo(() => {
    const byStatus = new Map<string, typeof assets>();
    for (const a of assets) {
      const arr = byStatus.get(a.status) ?? [];
      arr.push(a);
      byStatus.set(a.status, arr);
    }
    const desc = (x: (typeof assets)[number], y: (typeof assets)[number]) =>
      y.tag.localeCompare(x.tag);
    const groups = ASSET_STATUS_GROUPS.map((g) => ({
      label: g.label,
      items: [...(byStatus.get(g.status) ?? [])].sort(desc),
    })).filter((g) => g.items.length > 0);
    const known = new Set(ASSET_STATUS_GROUPS.map((g) => g.status));
    const other = assets.filter((a) => !known.has(a.status)).sort(desc);
    if (other.length > 0) groups.push({ label: "Other", items: other });
    return groups;
  }, [assets]);

  const awaitingHead = pipeline.filter((r) => stageOf(r) === "pending").length;
  const awaitingSignature = pipeline.filter((r) => stageOf(r) === "approved").length;

  function inspectRequests() {
    setTab("pipeline");
    document.getElementById("disposal-requests")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Secure retirement"
        title="Disposal & Sanitization"
        description="IT Managers raise disposal requests; the Head of IT approves and signs completion. No asset retires without a signed disposal."
        actions={
          canRequest ? (
            <button type="button" onClick={() => setNewOpen(true)} className={btn.primary}>
              <Plus /> Raise disposal request
            </button>
          ) : canApprove ? (
            <button type="button" onClick={inspectRequests} className={btn.primary}>
              <Search /> Inspect disposal requests
            </button>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Awaiting Head approval", value: awaitingHead, icon: ShieldCheck, tone: awaitingHead ? "text-warning" : "text-muted" },
          { label: "Awaiting signature", value: awaitingSignature, icon: PenLine, tone: awaitingSignature ? "text-info" : "text-muted" },
          { label: "Open requests", value: pipeline.length, icon: Trash2, tone: pipeline.length ? "text-warning" : "text-muted" },
          { label: "Completed disposals", value: completed.length, icon: CheckCircle2, tone: "text-accent" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-2">{s.label}</span>
              <s.icon className={cn("h-3.5 w-3.5", s.tone)} />
            </div>
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{s.value}</p>
          </div>
        ))}
      </div>

      <Panel id="disposal-requests" className="scroll-mt-24 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex gap-1">
            {[
              { key: "pipeline" as const, label: "Approval pipeline", count: pipeline.length },
              { key: "completed" as const, label: "Completed", count: completed.length },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] transition",
                  tab === t.key ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-raised",
                )}
              >
                {t.label}
                <span className={cn("rounded px-1.5 py-0.5 text-[10px]", tab === t.key ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted-2")}>
                  {t.count}
                </span>
              </button>
            ))}
          </div>
          <div className="relative ml-auto min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search asset, tag, site…" className={cn(inputClass, "pl-8")} />
          </div>
        </div>

        <div className="divide-y divide-line">
          {filtered.map((r) => {
            const stage = stageOf(r);
            return (
              <div key={r.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                        r.status === "COMPLETED"
                          ? "border-accent/25 bg-accent/10 text-accent"
                          : "border-warning/25 bg-warning/10 text-warning",
                      )}
                    >
                      {r.status === "COMPLETED" ? <CheckCircle2 className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/assets/${r.assetId}`} className="text-[12px] font-medium text-foreground hover:text-accent">
                          {r.assetName}
                        </Link>
                        <Badge tone={STATUS_TONE[r.status] ?? "neutral"}>{STATUS_LABEL[r.status] ?? r.status.replaceAll("_", " ")}</Badge>
                        {r.status === "COMPLETED" && r.signatureData && <Badge tone="brand">Signed</Badge>}
                        {r.status === "COMPLETED" && !r.signatureData && r.certificateName && <Badge tone="brand">Certificate on file</Badge>}
                      </div>
                      <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[10px] text-muted-2">
                        {r.tag} · {r.category} · {FLAGS[r.country]} {r.site}
                      </p>
                      <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted">{r.reason}</p>
                      <p className="mt-1 text-[10px] text-muted-2">
                        Requested by {r.requestedBy} · {relative(r.createdAt)}
                        {canFinance && r.acquisitionCost ? ` · book value ${money(r.acquisitionCost, r.currency ?? "NGN")}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {canApprove && stage === "pending" && (
                      <form
                        action={async (fd) => {
                          try {
                            await approveDisposal(fd);
                            toast?.toast({ title: "Disposal approved successfully", detail: r.tag });
                          } catch (e) {
                            toast?.toast({
                              title: "Could not approve disposal",
                              detail: e instanceof Error ? e.message : undefined,
                              tone: "error",
                            });
                          }
                        }}
                      >
                        <input type="hidden" name="requestId" value={r.id} />
                        <button type="submit" className={btn.small}>
                          <ShieldCheck /> Approve
                        </button>
                      </form>
                    )}
                    {canApprove && stage === "approved" && (
                      <button
                        type="button"
                        onClick={() => openSign(r)}
                        className={cn(btn.small, "border-accent/30 bg-accent/10 text-accent")}
                      >
                        <PenLine /> Sign &amp; complete
                      </button>
                    )}
                    {r.status === "COMPLETED" && r.signatureData && (
                      <button type="button" onClick={() => setViewSigFor(r)} className={btn.small}>
                        <Eye /> View signature
                      </button>
                    )}
                    {r.status === "COMPLETED" && !r.signatureData && r.certificateName && (
                      <PrintButton className={btn.small}>
                        <FileCheck2 /> Certificate
                      </PrintButton>
                    )}
                    <Link href={`/assets/${r.assetId}`} className={btn.small}>
                      Asset
                    </Link>
                  </div>
                </div>

                {/* Approval chain */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface-raised/50 px-2.5 py-1.5 text-[10px]">
                  <span className="flex items-center gap-1 text-muted">
                    <CheckCircle2 className="h-3 w-3 text-brand" /> Requested by {r.requestedBy}
                  </span>
                  <ArrowRight className="h-3 w-3 text-muted-2" />
                  <span className={cn("flex items-center gap-1", r.approvedBy ? "text-accent" : "text-muted-2")}>
                    {r.approvedBy ? <CheckCircle2 className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                    Head of IT {r.approvedBy ? `· ${r.approvedBy}` : "pending"}
                  </span>
                  <ArrowRight className="h-3 w-3 text-muted-2" />
                  <span className={cn("flex items-center gap-1", r.signedBy ? "text-accent" : "text-muted-2")}>
                    {r.signedBy ? <PenLine className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                    {r.signedBy ? `Signed · ${r.signedBy}` : r.certificateName ? `Certificate · ${r.certificateName}` : "Signature pending"}
                  </span>
                  {r.completedAt && <span className="ml-auto text-muted-2">Completed {dateShort(r.completedAt)}</span>}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="px-4 py-12 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-accent" />
              <p className="text-sm font-medium text-foreground">{tab === "pipeline" ? "No open disposal requests" : "No completed disposals"}</p>
              <p className="mt-1 text-xs text-muted-2">
                {tab === "pipeline" ? "All retirement requests have cleared approval." : "Completed (signed) disposals will appear here."}
              </p>
            </div>
          )}
        </div>
      </Panel>

      <Panel className="mt-4">
        <SectionTitle
          title="Deleted assets"
          hint="Retired/Disposed — removed from the Asset Registry"
          action={<Badge tone="neutral">{retiredAssets.length} deleted</Badge>}
        />
        <div className="divide-y divide-line">
          {retiredAssets.map((a) => (
            <div key={a.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
              <div className="min-w-0">
                <Link href={`/assets/${a.id}`} className="text-[12px] font-medium text-foreground hover:text-accent">
                  <span className="font-[family-name:var(--font-mono)] text-[11px]">{a.tag}</span> — {a.name}
                </Link>
                <p className="mt-0.5 text-[10px] text-muted-2">
                  {a.category} · {a.site}
                  {a.reason ? ` · ${a.reason}` : ""}
                </p>
              </div>
              <div className="shrink-0 text-right">
                {a.evidence ? (
                  <Badge tone="brand">{a.evidence} on file</Badge>
                ) : (
                  <Badge tone="muted">No evidence</Badge>
                )}
                <p className="mt-1 text-[10px] text-muted-2">
                  {a.signedBy ? `${a.signedBy}${a.signedAt ? ` · ${dateShort(a.signedAt)}` : ""}` : "—"}
                </p>
              </div>
            </div>
          ))}
          {retiredAssets.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-muted-2">No retired assets yet.</p>
          )}
        </div>
      </Panel>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { icon: ShieldCheck, title: "Two-person control", body: "An IT Manager raises the request; only the Head of IT can approve it. The requester cannot approve their own disposal." },
          { icon: PenLine, title: "Signed completion", body: "The Head of IT signs digitally to complete a disposal — the signature, signer, and timestamp are stored as the evidence." },
          { icon: Wrench, title: "State guard", body: "The lifecycle engine rejects Retired/Disposed without a completed, signed disposal on file." },
        ].map((c) => (
          <div key={c.title} className="rounded-xl border border-line bg-surface-raised/50 p-3">
            <c.icon className="mb-2 h-4 w-4 text-brand" />
            <p className="text-[12px] font-medium text-foreground">{c.title}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">{c.body}</p>
          </div>
        ))}
      </div>

      {newOpen && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setNewOpen(false)} />
          <div className="relative my-auto w-full max-w-md rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Retirement</p>
                <h2 className="text-[15px] font-semibold text-foreground">Raise a disposal request</h2>
              </div>
              <button type="button" onClick={() => setNewOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              action={async (fd) => {
                try {
                  await requestDisposal(fd);
                  toast?.toast({ title: "Disposal request raised successfully" });
                  setNewOpen(false);
                } catch (e) {
                  toast?.toast({
                    title: "Could not raise disposal request",
                    detail: e instanceof Error ? e.message : undefined,
                    tone: "error",
                  });
                }
              }}
              className="space-y-3 p-5"
            >
              <Field label="Asset" required>
                <select name="assetId" required className={selectClass}>
                  <option value="">Select asset…</option>
                  {assetGroups.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.items.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.tag} — {a.name} ({a.site})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
              <Field label="Disposal reason" required>
                <textarea name="reason" required rows={3} placeholder="End of life, beyond economic repair, refresh programme…" className={cn(inputClass, "h-auto py-2")} />
              </Field>
              <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-2">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-warning" />
                This creates an approval record. The asset remains in service until the Head of IT approves and signs the completion.
              </p>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setNewOpen(false)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" className={btn.primary}>
                  Submit request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {signFor && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setSignFor(null)} />
          <div className="relative my-auto w-full max-w-lg rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Sanitization sign-off</p>
                <h2 className="text-[15px] font-semibold text-foreground">Sign &amp; complete disposal</h2>
              </div>
              <button type="button" onClick={() => setSignFor(null)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              action={async (fd) => {
                try {
                  const result = await completeDisposal(fd);
                  if (!result.ok) {
                    toast?.toast({
                      title: "Could not complete disposal",
                      detail: result.error,
                      tone: "error",
                    });
                    return;
                  }
                  toast?.toast({
                    title: "Disposal completed successfully",
                    detail: signFor.tag,
                  });
                  setSignFor(null);
                } catch (e) {
                  toast?.toast({
                    title: "Could not complete disposal",
                    detail: e instanceof Error ? e.message : undefined,
                    tone: "error",
                  });
                }
              }}
              onSubmit={() => {
                if (sigInputRef.current && canvasRef.current) {
                  sigInputRef.current.value = canvasRef.current.toDataURL("image/png");
                }
              }}
              className="space-y-3 p-5"
            >
              <input type="hidden" name="requestId" value={signFor.id} />
              <input type="hidden" name="signatureData" ref={sigInputRef} defaultValue="" />
              <div className="rounded-lg border border-line bg-surface-raised/50 p-3">
                <p className="text-[12px] font-medium text-foreground">{signFor.assetName}</p>
                <p className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{signFor.tag}</p>
                <p className="mt-1 text-[11px] text-muted">
                  Requested by {signFor.requestedBy} · Approved by {signFor.approvedBy ?? "Head of IT"}
                </p>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                    Head of IT signature
                  </span>
                  <button type="button" onClick={padClear} className="text-[10px] text-muted-2 hover:text-foreground">
                    Clear
                  </button>
                </div>
                <div className="rounded-lg border border-line-strong bg-white p-1">
                  <canvas
                    ref={canvasRef}
                    width={640}
                    height={200}
                    className="h-44 w-full cursor-crosshair touch-none"
                    onPointerDown={padStart}
                    onPointerMove={padMove}
                    onPointerUp={() => { drawingRef.current = false; }}
                    onPointerLeave={() => { drawingRef.current = false; }}
                    aria-label="Signature pad"
                  />
                </div>
                {!hasDrawn && (
                  <p className="mt-1 text-[10px] text-muted-2">Draw your signature above to enable completion.</p>
                )}
              </div>
              <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-2">
                <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-brand" />
                Signing completes this disposal and moves the asset to Retired/Disposed. Your signature,
                name, and timestamp are stored as the sanitization evidence.
              </p>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setSignFor(null)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" disabled={!hasDrawn} className={btn.primary}>
                  <PenLine /> Sign &amp; complete disposal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewSigFor && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setViewSigFor(null)} />
          <div className="relative my-auto w-full max-w-lg rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Signed disposal</p>
                <h2 className="text-[15px] font-semibold text-foreground">{viewSigFor.tag}</h2>
              </div>
              <button type="button" onClick={() => setViewSigFor(null)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-5">
              <div className="rounded-lg border border-line bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={viewSigFor.signatureData ?? ""} alt={`Signature by ${viewSigFor.signedBy ?? "Head of IT"}`} className="w-full" />
              </div>
              <p className="text-[11px] text-muted">
                Signed by <span className="font-medium text-foreground">{viewSigFor.signedBy ?? "Head of IT"}</span>
                {viewSigFor.signedAt ? ` · ${dateShort(viewSigFor.signedAt)}` : ""}
              </p>
              <div className="flex justify-end border-t border-line pt-3">
                <button type="button" onClick={() => setViewSigFor(null)} className={btn.secondary}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
