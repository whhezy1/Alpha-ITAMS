import {
  ArrowRight,
  BookOpen,
  Building2,
  ClipboardCheck,
  Globe2,
  Handshake,
  KeyRound,
  Layers,
  ScanLine,
  ShieldCheck,
  UserRound,
  Wrench,
  Zap,
} from "lucide-react";
import { headers } from "next/headers";
import { getSession } from "@/lib/session";
import { safeNextPath } from "@/lib/safe-next";
import { isBackendRequest } from "@/lib/request-host";
import { Logo } from "@/components/Logo";
import { SignInPanel } from "@/components/SignInPanel";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    icon: KeyRound,
    title: "1. Sign in",
    body: "Use your Alpha Mead leadership email and password (Super Admin, Head of IT or IT Manager — accounts are created in the backend).",
  },
  {
    icon: Layers,
    title: "2. Land in the console",
    body: "The Command Center opens with asset totals, assignment rates, renewals, repairs, and a live activity feed.",
  },
  {
    icon: ScanLine,
    title: "3. Register & tag",
    body: "Add assets from procurement intake or import a CSV, print QR labels, and keep every serial, site, and cost in one place.",
  },
  {
    icon: Handshake,
    title: "4. Assign & sign",
    body: "Hand devices over with a digital custody signature, then move, repair, audit, and retire them with a full trail.",
  },
];

const QUICK_STARTS = [
  {
    icon: Building2,
    role: "Set up the estate",
    steps: "Configuration → confirm countries, business units, sites, and asset categories.",
  },
  {
    icon: Wrench,
    role: "Buy new equipment",
    steps: "Procurement Intake → raise a purchase order → receive stock and capture warranty.",
  },
  {
    icon: ClipboardCheck,
    role: "Issue a device",
    steps: "Asset Registry → open the asset → Custody & Handover → capture the signature.",
  },
  {
    icon: UserRound,
    role: "Prove compliance",
    steps: "Cycle Counts → scan the floor → review variance; Audit Trail holds the evidence.",
  },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getSession();
  const { next } = await searchParams;
  const backend = isBackendRequest(await headers());
  // On the backend address, signing in should open the showcase straight away.
  const nextPath = next ? safeNextPath(next, "") : backend ? "/api-docs" : undefined;

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 grid-fade" />

      <div className="relative mx-auto max-w-6xl px-5 py-8 lg:px-8 lg:py-12">
        <div className="grid min-h-[calc(100vh-6rem)] grid-cols-1 gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-16">
          <div className="animate-fade-up">
            <Logo href="/" />
            <div className="mt-12 inline-flex items-center gap-2 rounded-full border border-brand/35 bg-brand/10 px-3 py-1 text-[11px] font-medium text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Alpha Mead Group · Enterprise IT
            </div>
            <h1 className="mt-5 max-w-xl text-balance text-[34px] font-semibold leading-[1.08] tracking-tight text-foreground sm:text-[46px]">
              Every device, licence, and custody chain — under one roof.
            </h1>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted">
              The IT asset management system for a 1,000+ person group operating across 12+
              African markets. Register, assign, audit, and retire assets with ISO-grade
              traceability from Ikoyi to Abidjan.
            </p>

            <div className="mt-8 grid max-w-lg grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { icon: Layers, value: "50k+", label: "Asset capacity" },
                { icon: Globe2, value: "12+", label: "Countries" },
                { icon: Building2, value: "6", label: "Business units" },
                { icon: Zap, value: "≤300ms", label: "Query target" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-border bg-surface px-3 py-2.5 shadow-sm"
                >
                  <item.icon className="mb-2 h-3.5 w-3.5 text-brand" />
                  <p className="text-[15px] font-semibold leading-none text-foreground">{item.value}</p>
                  <p className="mt-1 text-[10px] text-muted-2">{item.label}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted-2">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-brand" /> ISO 9001:2015
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-brand" /> 27001-aligned
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-brand" /> NDPA-ready
              </span>
            </div>
          </div>

          <div className="animate-fade-up">
            <SignInPanel
              signedInName={session?.user.name ?? null}
              nextPath={nextPath || undefined}
              backend={backend}
            />
          </div>
        </div>

        {/* Tutorial / onboarding section */}
        <section id="how-it-works" className="mt-14 scroll-mt-8 border-t border-border pt-10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
                <BookOpen className="h-3.5 w-3.5" />
                Getting started
              </p>
              <h2 className="mt-2 text-[26px] font-semibold tracking-tight text-foreground sm:text-[30px]">
                How to use ITAMS
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Four steps from sign-in to a fully traceable asset. Every action is scoped to your
                role and written to the audit trail.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-[11px] font-medium text-muted">
              Full module guide unlocks after sign-in
              <ArrowRight className="h-3.5 w-3.5 text-brand" />
            </span>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <div
                key={step.title}
                className="rounded-xl border border-border bg-surface p-4 shadow-sm"
              >
                <span className="grid h-8 w-8 place-items-center rounded-lg border border-brand/25 bg-brand/10 text-accent">
                  <step.icon className="h-4 w-4" />
                </span>
                <h3 className="mt-3 text-[13px] font-semibold text-foreground">{step.title}</h3>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">{step.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface-raised/60 p-4 sm:grid-cols-2">
            {QUICK_STARTS.map((item) => (
              <div key={item.role} className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-border bg-surface text-brand">
                  <item.icon className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-[12px] font-semibold text-foreground">{item.role}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.steps}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-2">
            <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-brand" />
            Tip: signed-in users can open <span className="font-medium text-foreground">How to use
            ITAMS</span> in the sidebar for module-by-module tutorials, keyboard shortcuts, and a
            glossary.
          </p>
        </section>
      </div>
    </div>
  );
}
