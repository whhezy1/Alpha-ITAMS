import Link from "next/link";
import { SearchX } from "lucide-react";
import { Logo } from "@/components/Logo";
import { btn, cn } from "@/components/ui";

export default function NotFoundPage() {
  return (
    <div className="relative min-h-screen bg-background">
      <div className="pointer-events-none absolute inset-0 grid-fade" />
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
        <Logo href="/" />
        <div className="my-auto w-full rounded-2xl border border-border bg-surface p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full border border-warning/30 bg-warning/10 text-warning">
            <SearchX className="h-5 w-5" />
          </span>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Page not found
          </p>
          <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-foreground">
            This page doesn&apos;t exist
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            The link may be old, or the record may have been removed. Head back to sign in and
            navigate from there.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <Link href="/" className={cn(btn.primary, "w-full")}>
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
