"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ClipboardCheck,
  Plus,
  X,
  ScanLine,
  Camera,
  CameraOff,
  Play,
  CheckCircle2,
  AlertTriangle,
  Search,
  WifiOff,
  Wifi,
  Radio,
  ArrowRight,
  ClipboardX,
  MapPin,
  CloudUpload,
  History,
} from "lucide-react";
import { completeCycleCount, createCycleCount, recordScan, resolveVariance, startCycleCount } from "@/app/actions/audits";
import { dateShort, dateTime, relative } from "@/lib/format";
import {
  Badge,
  Field,
  PageHeader,
  Panel,
  Progress,
  SectionTitle,
  btn,
  cn,
  inputClass,
  selectClass,
} from "@/components/ui";

type Count = {
  id: string;
  name: string;
  site: string;
  siteId: string;
  status: string;
  auditor: string;
  expected: number;
  scanned: number;
  scans: number;
  varianceCount: number;
  startedAt: string | null;
  completedAt: string | null;
};

type Variance = {
  id: string;
  type: string;
  note: string | null;
  assetId: string;
  assetName: string;
  tag: string;
  site: string;
  countName: string;
  createdAt: string;
};

type ScanRow = {
  id: string;
  tag: string;
  assetName: string;
  result: string;
  offlineSync: boolean;
  scannedBy: string;
  countName: string;
  scannedAt: string;
};

const QUEUE_KEY = "itams_scan_queue";

export function AuditsClient({
  counts,
  variances,
  scans,
  sites,
  canWrite,
}: {
  counts: Count[];
  variances: Variance[];
  scans: ScanRow[];
  sites: { id: string; name: string }[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"counts" | "variances" | "scans">("counts");
  const [newOpen, setNewOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scanCycle, setScanCycle] = useState("");
  const [tag, setTag] = useState("");
  const [offline, setOffline] = useState(false);
  const [queue, setQueue] = useState<string[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);

  const activeCounts = counts.filter((c) => c.status !== "COMPLETED");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      if (raw) setQueue(JSON.parse(raw) as string[]);
    } catch {
      /* ignore */
    }
    setOffline(typeof navigator !== "undefined" && !navigator.onLine);
  }, []);

  useEffect(() => {
    if (!scanCycle && activeCounts.length) setScanCycle(activeCounts[0].id);
  }, [activeCounts, scanCycle]);

  useEffect(() => {
    return () => {
      controlsRef.current?.stop();
    };
  }, []);

  function persistQueue(next: string[]) {
    setQueue(next);
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  const selectedCycle = counts.find((c) => c.id === scanCycle) ?? null;

  const filteredCounts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return counts;
    return counts.filter((c) => c.name.toLowerCase().includes(q) || c.site.toLowerCase().includes(q));
  }, [counts, query]);

  async function submitTag(rawTag: string, forceOffline = offline) {
    if (!scanCycle) {
      setMessage({ ok: false, text: "Choose a cycle count first." });
      return;
    }
    const clean = rawTag.trim();
    if (!clean) return;

    if (forceOffline) {
      persistQueue([...queue, clean]);
      setMessage({ ok: true, text: `${clean.toUpperCase()} queued offline — sync when connected.` });
      setTag("");
      return;
    }

    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("cycleCountId", scanCycle);
      fd.set("tag", clean);
      const res = await recordScan(null, fd);
      if (res) {
        setMessage({ ok: res.ok, text: res.message });
        if (res.ok) setTag("");
      }
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "Scan failed — queued locally instead." });
      persistQueue([...queue, clean]);
    } finally {
      setBusy(false);
    }
  }

  async function syncQueue() {
    if (!queue.length || !scanCycle) return;
    setBusy(true);
    const remaining: string[] = [];
    let ok = 0;
    for (const q of queue) {
      try {
        const fd = new FormData();
        fd.set("cycleCountId", scanCycle);
        fd.set("tag", q);
        fd.set("offlineSync", "true");
        const res = await recordScan(null, fd);
        if (res?.ok) ok += 1;
        else remaining.push(q);
      } catch {
        remaining.push(q);
      }
    }
    persistQueue(remaining);
    setBusy(false);
    setMessage({ ok: remaining.length === 0, text: `${ok} queued scan(s) synced${remaining.length ? `, ${remaining.length} still pending` : ""}.` });
    router.refresh();
  }

  async function toggleCamera() {
    if (cameraOn) {
      controlsRef.current?.stop();
      controlsRef.current = null;
      setCameraOn(false);
      return;
    }
    setCameraError(null);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      if (!videoRef.current) return;
      setCameraOn(true);
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: "environment" } },
        videoRef.current,
        (result) => {
          if (result) {
            const text = result.getText();
            controlsRef.current?.stop();
            controlsRef.current = null;
            setCameraOn(false);
            void submitTag(text, false);
          }
        },
      );
      controlsRef.current = controls;
    } catch {
      setCameraOn(false);
      setCameraError("Camera unavailable. Check browser permissions or enter the tag manually.");
    }
  }

  const totalExpected = counts.reduce((n, c) => n + c.expected, 0);
  const totalScanned = counts.reduce((n, c) => n + c.scanned, 0);
  const scanRate = totalExpected ? Math.round((totalScanned / totalExpected) * 100) : 0;

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Compliance & verification"
        title="QR Cycle Counts"
        description="Run quarterly physical verifications with QR scanning, flag variances, and retain an append-only evidence trail."
        actions={
          canWrite ? (
            <button type="button" onClick={() => setNewOpen(true)} className={btn.primary}>
              <Plus /> New cycle count
            </button>
          ) : undefined
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Active counts", value: counts.filter((c) => c.status === "IN_PROGRESS").length, sub: `${counts.filter((c) => c.status === "PLANNED").length} planned`, icon: ClipboardCheck, tone: "text-info" },
          { label: "Assets in scope", value: totalExpected, sub: `${totalScanned} scanned to date`, icon: ScanLine, tone: "text-foreground" },
          { label: "Verification rate", value: `${scanRate}%`, sub: "Across all counts", icon: CheckCircle2, tone: scanRate > 90 ? "text-accent" : "text-warning" },
          { label: "Open variances", value: variances.length, sub: "Awaiting investigation", icon: AlertTriangle, tone: variances.length ? "text-danger" : "text-accent" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-surface-raised/50 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-muted-2">{s.label}</span>
              <s.icon className={cn("h-3.5 w-3.5", s.tone)} />
            </div>
            <p className="mt-1.5 text-[20px] font-semibold leading-none tabular text-foreground">{s.value}</p>
            <p className="mt-1 text-[10px] text-muted-2">{s.sub}</p>
          </div>
        ))}
      </div>

      <Panel className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex gap-1">
            {[
              { key: "counts" as const, label: "Cycle counts", count: counts.length },
              { key: "variances" as const, label: "Variances", count: variances.length },
              { key: "scans" as const, label: "Recent scans", count: scans.length },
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
          {tab === "counts" && (
            <div className="relative ml-auto min-w-[160px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search count or site…" className={cn(inputClass, "pl-8")} />
            </div>
          )}
        </div>

        {tab === "counts" && (
          <div className="divide-y divide-line">
            {filteredCounts.map((c) => {
              const pct = c.expected ? Math.round((c.scanned / c.expected) * 100) : 0;
              return (
                <div key={c.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={cn(
                          "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                          c.status === "COMPLETED"
                            ? "border-accent/25 bg-accent/10 text-accent"
                            : c.status === "IN_PROGRESS"
                              ? "border-info/25 bg-info/10 text-info"
                              : "border-line bg-surface-raised text-muted",
                        )}
                      >
                        {c.status === "COMPLETED" ? <CheckCircle2 className="h-4 w-4" /> : <ClipboardCheck className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12px] font-medium text-foreground">{c.name}</span>
                          <Badge tone={c.status === "COMPLETED" ? "brand" : c.status === "IN_PROGRESS" ? "info" : "neutral"}>
                            {c.status.replaceAll("_", " ")}
                          </Badge>
                          {c.varianceCount > 0 && <Badge tone="danger">{c.varianceCount} variance</Badge>}
                        </div>
                        <p className="mt-0.5 text-[10px] text-muted-2">
                          <MapPin className="mr-1 inline h-3 w-3" />
                          {c.site} · auditor {c.auditor} · {c.expected} expected
                          {c.completedAt ? ` · completed ${dateShort(c.completedAt)}` : c.startedAt ? ` · started ${relative(c.startedAt)}` : ""}
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <Progress value={Math.min(pct, 100)} tone={pct >= 100 ? "brand" : pct >= 60 ? "info" : "warning"} className="max-w-[260px]" />
                          <span className="text-[10px] tabular text-muted-2">
                            {c.scanned}/{c.expected} · {pct}%
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {canWrite && c.status === "PLANNED" && (
                        <form action={startCycleCount}>
                          <input type="hidden" name="cycleCountId" value={c.id} />
                          <button type="submit" className={btn.small}>
                            <Play /> Start
                          </button>
                        </form>
                      )}
                      {canWrite && c.status !== "COMPLETED" && (
                        <button
                          type="button"
                          onClick={() => {
                            setScanCycle(c.id);
                            setTab("counts");
                            setMessage(null);
                            document.getElementById("scan-console")?.scrollIntoView({ behavior: "smooth", block: "center" });
                          }}
                          className={cn(btn.small, "border-accent/30 bg-accent/10 text-accent")}
                        >
                          <ScanLine /> Scan
                        </button>
                      )}
                      {canWrite && c.status === "IN_PROGRESS" && (
                        <form action={completeCycleCount}>
                          <input type="hidden" name="cycleCountId" value={c.id} />
                          <button type="submit" className={btn.small}>
                            <CheckCircle2 /> Complete
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredCounts.length === 0 && <p className="p-10 text-center text-xs text-muted-2">No cycle counts match.</p>}
          </div>
        )}

        {tab === "variances" && (
          <div className="divide-y divide-line">
            {variances.map((v) => (
              <div key={v.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-danger/25 bg-danger/10 text-danger">
                  <ClipboardX className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/assets/${v.assetId}`} className="text-[12px] font-medium text-foreground hover:text-accent">
                      {v.assetName}
                    </Link>
                    <Badge tone={v.type === "MISSING" ? "danger" : "warning"}>{v.type}</Badge>
                    <span className="font-[family-name:var(--font-mono)] text-[10px] text-muted-2">{v.tag}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted">{v.note}</p>
                  <p className="mt-0.5 text-[10px] text-muted-2">
                    {v.countName} · {v.site} · raised {relative(v.createdAt)}
                  </p>
                </div>
                {canWrite && (
                  <form action={resolveVariance} className="shrink-0">
                    <input type="hidden" name="varianceId" value={v.id} />
                    <button type="submit" className={btn.small}>
                      <CheckCircle2 /> Resolve
                    </button>
                  </form>
                )}
              </div>
            ))}
            {variances.length === 0 && (
              <div className="px-4 py-12 text-center">
                <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-accent" />
                <p className="text-sm font-medium text-foreground">No open variances</p>
                <p className="mt-1 text-xs text-muted-2">All counted assets reconcile to their recorded site and custodian.</p>
              </div>
            )}
          </div>
        )}

        {tab === "scans" && (
          <div className="divide-y divide-line">
            {scans.map((s) => (
              <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", s.result === "PRESENT" ? "bg-accent" : "bg-warning")} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] text-foreground">
                    <span className="font-[family-name:var(--font-mono)] text-accent">{s.tag}</span> · {s.assetName}
                  </p>
                  <p className="text-[10px] text-muted-2">
                    {s.countName} · {s.scannedBy} · {dateTime(s.scannedAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {s.offlineSync && <Badge tone="info">Offline sync</Badge>}
                  <Badge tone={s.result === "PRESENT" ? "brand" : "warning"}>{s.result}</Badge>
                </div>
              </div>
            ))}
            {scans.length === 0 && <p className="p-10 text-center text-xs text-muted-2">No scans recorded yet.</p>}
          </div>
        )}
      </Panel>

      {/* Scan console */}
      {canWrite && (
        <Panel className="mt-4 scroll-mt-24" id="scan-console">
          <SectionTitle
            title="QR scan console"
            hint="Manual entry or live camera · offline queue supported"
            action={
              <button
                type="button"
                onClick={() => setOffline((v) => !v)}
                className={cn(btn.small, offline && "border-warning/30 bg-warning/10 text-warning")}
              >
                {offline ? <WifiOff /> : <Wifi />} {offline ? "Offline mode" : "Online"}
              </button>
            }
          />
          <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-[1fr_260px]">
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.4fr_1fr]">
                <Field label="Cycle count">
                  <select value={scanCycle} onChange={(e) => setScanCycle(e.target.value)} className={selectClass}>
                    <option value="">Select an active count…</option>
                    {activeCounts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.site}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Asset tag">
                  <input
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void submitTag(tag);
                      }
                    }}
                    placeholder="AMG-IT-2026-0001"
                    className={cn(inputClass, "font-[family-name:var(--font-mono)] uppercase")}
                  />
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void submitTag(tag)} disabled={busy || !tag.trim()} className={btn.primary}>
                  <ScanLine /> {offline ? "Queue scan" : "Record scan"}
                </button>
                <button type="button" onClick={() => void toggleCamera()} className={btn.secondary}>
                  {cameraOn ? <CameraOff /> : <Camera />} {cameraOn ? "Stop camera" : "Scan with camera"}
                </button>
                {queue.length > 0 && (
                  <button type="button" onClick={() => void syncQueue()} disabled={busy} className={cn(btn.secondary, "border-warning/30 text-warning")}>
                    <CloudUpload /> Sync {queue.length} queued
                  </button>
                )}
                <span className="ml-auto flex items-center gap-1 text-[10px] text-muted-2">
                  <Radio className="h-3 w-3" /> {selectedCycle ? `${selectedCycle.scanned}/${selectedCycle.expected} scanned` : "No count selected"}
                </span>
              </div>
              {cameraError && <p className="text-[11px] text-danger">{cameraError}</p>}
              {message && (
                <p className={cn("rounded-lg border px-3 py-2 text-[11px]", message.ok ? "border-accent/25 bg-accent/[0.07] text-accent" : "border-danger/25 bg-danger/[0.07] text-danger")}>
                  {message.text}
                </p>
              )}
              {queue.length > 0 && (
                <div className="rounded-lg border border-warning/20 bg-warning/[0.05] px-3 py-2">
                  <p className="text-[10px] font-medium text-warning">Pending offline scans</p>
                  <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[10px] text-muted">{queue.join(" · ")}</p>
                </div>
              )}
            </div>
            <div className="overflow-hidden rounded-xl border border-line bg-surface-raised">
              <div className="relative aspect-[4/3] w-full">
                <video ref={videoRef} className={cn("h-full w-full object-cover", !cameraOn && "opacity-30")} muted playsInline />
                {!cameraOn && (
                  <div className="absolute inset-0 grid place-items-center">
                    <div className="text-center">
                      <Camera className="mx-auto h-6 w-6 text-muted-2" />
                      <p className="mt-1 text-[10px] text-muted-2">Camera preview</p>
                    </div>
                  </div>
                )}
                {cameraOn && <div className="pointer-events-none absolute inset-8 rounded-lg border-2 border-accent/70" />}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-[10px] text-muted-2">
            <span className="flex items-center gap-1"><History className="h-3 w-3" /> Scans are written immediately unless offline mode is on.</span>
            <span className="flex items-center gap-1"><WifiOff className="h-3 w-3" /> The queue survives page reloads in this browser.</span>
          </div>
        </Panel>
      )}

      {newOpen && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
          <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={() => setNewOpen(false)} />
          <div className="relative my-auto w-full max-w-md rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">Compliance</p>
                <h2 className="text-[15px] font-semibold text-foreground">Plan a cycle count</h2>
              </div>
              <button type="button" onClick={() => setNewOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form action={createCycleCount} onSubmit={() => setNewOpen(false)} className="space-y-3 p-5">
              <Field label="Count name" required>
                <input name="name" required placeholder="e.g. Q2 2026 — Ikoyi HQ Count" className={inputClass} />
              </Field>
              <Field label="Site" required>
                <select name="siteId" required className={selectClass}>
                  <option value="">Select site…</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="rounded-lg border border-line bg-surface-raised/50 px-3 py-2 text-[10px] leading-relaxed text-muted-2">
                Expected assets are calculated automatically from the chosen site. Completing the count flags every unscanned asset as a variance.
              </p>
              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" onClick={() => setNewOpen(false)} className={btn.secondary}>
                  Cancel
                </button>
                <button type="submit" className={btn.primary}>
                  <ArrowRight /> Create count
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
