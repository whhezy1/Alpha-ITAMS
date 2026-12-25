"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Search,
  ShieldCheck,
} from "lucide-react";
import { btn, cn, inputClass } from "@/components/ui";

export function SignInPanel({
  signedInName,
  nextPath,
  backend,
}: {
  signedInName?: string | null;
  /** Post-login destination (e.g. /api-docs when gated), already validated server-side. */
  nextPath?: string;
  /** True when the page is being served at the backend address (api-itams host). */
  backend?: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const canSubmit = email.trim().length > 3 && password.trim().length > 0 && !pending;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;

    setPending(true);
    setError("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          ...(nextPath ? { next: nextPath } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirect?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error ?? "Unable to sign in. Please try again.");
        setPending(false);
        return;
      }

      router.push(data.redirect ?? nextPath ?? "/dashboard");
    } catch {
      setError("Network error — check your connection and try again.");
      setPending(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">
            Secure access
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
            Sign in to ITAMS{backend ? " backend" : ""}
          </h2>
        </div>
        <span className="rounded-md border border-border bg-surface-raised px-2 py-1 text-[10px] text-muted">
          Leadership access
        </span>
      </div>

      {signedInName && (
        <div className="mb-3 rounded-xl border border-brand/25 bg-brand/10 px-3 py-2 text-[11px] leading-relaxed text-foreground">
          You are already signed in as <span className="font-semibold">{signedInName}</span>.{" "}
          <a href={nextPath ?? "/dashboard"} className="font-semibold text-accent underline-offset-2 hover:underline">
            Continue{nextPath ? " to the backend showcase" : " to the dashboard"}
          </a>{" "}
          or sign in with another account below.
        </div>
      )}

      <p className="rounded-xl border border-border bg-surface-raised px-3 py-2 text-[11px] leading-relaxed text-muted">
        ITAMS is currently limited to IT leadership accounts (Super Admin, Head of IT and IT Manager).
        It&apos;s used by IT leadership to run the
        full asset estate — registry, procurement, custody, audits, and reporting.
      </p>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <label className="block">
          <span className="mb-1.5 flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
            Work email
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="first.last@alphamead.com"
            autoComplete="username"
            className={inputClass}
            required
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
            Password
          </span>
          <span className="relative block">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              className={cn(inputClass, "pr-11")}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              tabIndex={0}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </span>
        </label>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-2.5 py-2 text-[11px] leading-relaxed text-danger"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}

        <button type="submit" disabled={!canSubmit} className={cn(btn.primary, "w-full")}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-[10px] leading-relaxed text-muted-2">
          Accounts are managed by IT leadership in the backend — new users created there can sign in here immediately.
        </p>
        <a
          href="#how-it-works"
          className="shrink-0 text-[10px] font-medium text-accent underline-offset-2 hover:underline"
        >
          How to use ITAMS →
        </a>
      </div>

      <a
        href="/track"
        className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-raised px-3 py-2 text-[10px] font-medium text-muted transition hover:text-foreground"
      >
        <Search className="h-3 w-3" /> Track an asset by tag — no sign-in needed
      </a>

      <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-2">
        <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-brand" />
        Credentials are verified on the server. Role permissions, scoping, and audit logging are
        still enforced on every request.
      </p>
    </div>
  );
}
