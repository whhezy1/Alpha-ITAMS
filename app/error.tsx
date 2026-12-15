"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Logo } from "@/components/Logo";
import { btn, cn } from "@/components/ui";

/**
 * Branded recovery page for unhandled errors in any route. Keeps failures
 * inside the ITAMS theme instead of Next's default digest page, and offers
 * an in-place retry before falling back to the home page.
 */
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="relative min-h-screen bg-background">
      <div className="pointer-events-none absolute inset-0 grid-fade" />
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
        <Logo href="/" />
        <div className="my-auto w-full rounded-2xl border border-border bg-surface p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full border border-danger/30 bg-danger/10 text-danger">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Something went wrong
          </p>
          <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-foreground">
            This page hit an error
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            The change may not have been saved. Try again — if it keeps happening, note what you
            were doing and ask IT support.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <button type="button" onClick={reset} className={cn(btn.primary, "w-full")}>
              Try again
            </button>
            <Link href="/" className={cn(btn.secondary, "w-full")}>
              Go to sign in
            </Link>
          </div>
        </div>
        <p className="pt-4 text-center text-[10px] text-muted-2">
          Alpha Mead Group · Enterprise IT · ITAMS
        </p>
      </div>
    </div>
  );
}
