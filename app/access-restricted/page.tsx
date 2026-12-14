import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, LogOut, ShieldAlert } from "lucide-react";
import { getSession } from "@/lib/session";
import { Logo } from "@/components/Logo";
import { btn, cn } from "@/components/ui";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Backend access restricted — AlphaMead ITAMS",
  description: "The ITAMS backend is limited to Super Admin and Head of IT accounts.",
};

/**
 * Shown when an IT Manager or Internal Control account (who can use the
 * main web app but not the backend) lands on /api-docs. Friendly denial
 * instead of a silent bounce to the dashboard: explains the restriction
 * and offers clear next steps.
 */
export default async function AccessRestrictedPage() {
  const session = await getSession().catch(() => null);

  // Super Admin / Head of IT belong in the backend itself.
  if (session && (session.role.key === "super_admin" || session.role.key === "head_of_it")) {
    redirect("/api-docs");
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 grid-fade" />
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 py-8">
        <Logo href="/" />

        <div className="my-auto w-full rounded-2xl border border-border bg-surface p-6 text-center shadow-sm sm:p-8">
          <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full border border-warning/30 bg-warning/10 text-warning">
            <ShieldAlert className="h-6 w-6" />
          </span>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Backend access restricted
          </p>
          <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-foreground">
            Your account can&apos;t access the backend
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            For safety, the backend — user administration, passwords, and the asset checker — is
            limited to <strong className="text-foreground">Super Admin</strong> and{" "}
            <strong className="text-foreground">Head of IT</strong> accounts. Your account works
            normally in the main ITAMS web app.
          </p>

          <div className="mt-6 flex flex-col gap-2">
            {session ? (
              <a href="/api/auth/logout" className={cn(btn.primary, "w-full")}>
                <LogOut className="h-4 w-4" /> Sign in with a different account
              </a>
            ) : (
              <Link href="/" className={cn(btn.primary, "w-full")}>
                Go to sign in <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>

          <p className="mt-4 text-[10px] leading-relaxed text-muted-2">
            If you need backend access, ask a Super Admin or the Head of IT to create or adjust
            your account in the backend Users section.
          </p>
        </div>

        <p className="pt-4 text-center text-[10px] text-muted-2">
          Alpha Mead Group · Enterprise IT · ITAMS access control
        </p>
      </div>
    </div>
  );
}
