"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Boxes,
  PackagePlus,
  Handshake,
  Wrench,
  ClipboardCheck,
  Trash2,
  ScrollText,
  KeyRound,
  BarChart3,
  UserPlus,
  Settings,
  Search,
  Bell,
  Menu,
  X,
  ChevronsUpDown,
  LogOut,
  Command,
  Lock,
  ShieldCheck,
  Building2,
  BookOpen,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Logo } from "./Logo";
import { ToastProvider } from "./Toast";
import { Avatar, cn } from "./ui";
import { NAV_GROUPS, visibleItems, type NavItem } from "@/lib/nav";

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  assets: Boxes,
  intake: PackagePlus,
  custody: Handshake,
  repairs: Wrench,
  audits: ClipboardCheck,
  disposal: Trash2,
  auditlog: ScrollText,
  licenses: KeyRound,
  reports: BarChart3,
  onboarding: UserPlus,
  settings: Settings,
  guide: BookOpen,
};

const FLAGS: Record<string, string> = { NG: "🇳🇬", GH: "🇬🇭", CI: "🇨🇮" };

export type ShellUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  title: string | null;
  avatarHue: number;
  siteName: string | null;
  countryName: string | null;
  countryCode: string | null;
  businessUnitName: string | null;
};

function NavList({
  items,
  pathname,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex flex-col gap-5">
      {NAV_GROUPS.map((group) => {
        const groupItems = items.filter((i) => i.group === group);
        if (!groupItems.length) return null;
        return (
          <div key={group}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2">
              {group}
            </p>
            <div className="flex flex-col gap-0.5">
              {groupItems.map((item) => {
                const Icon = ICONS[item.icon] ?? Boxes;
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition",
                      active
                        ? "bg-surface-2 font-medium text-foreground"
                        : "text-muted hover:bg-surface-raised hover:text-foreground",
                    )}
                  >
                    {active && (
                      <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-accent" />
                    )}
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        active ? "text-accent" : "text-muted-2 group-hover:text-muted",
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

export function AppShell({
  user,
  roleKey,
  roleShort,
  permissions,
  alertLatestAt = null,
  children,
}: {
  user: ShellUser;
  roleKey: string;
  roleShort: string;
  permissions: string[];
  /** ISO timestamp of the newest audit activity (drives the bell's green dot). */
  alertLatestAt?: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Green-dot "new activity" state for the bell: shown when the newest audit
  // activity is newer than what this user has seen (persisted per user in
  // localStorage). Clicking the bell marks seen; the alerts page also marks
  // seen as it live-polls, so viewing alerts clears the dot here too.
  const seenKey = `itams-alerts-seen:${user.id}`;
  const [seenAt, setSeenAt] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(seenKey);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    function refresh() {
      try {
        setSeenAt(window.localStorage.getItem(seenKey));
      } catch {
        // storage unavailable — dot simply stays as-is
      }
    }
    window.addEventListener("itams-alerts-seen", refresh);
    return () => window.removeEventListener("itams-alerts-seen", refresh);
  }, [seenKey]);
  const showAlertDot = Boolean(alertLatestAt && (!seenAt || alertLatestAt > seenAt));
  function markAlertsSeen() {
    const value = alertLatestAt ?? new Date().toISOString();
    try {
      window.localStorage.setItem(seenKey, value);
    } catch {
      // ignore storage failures
    }
    setSeenAt(value);
  }

  const items = useMemo(() => visibleItems(permissions, roleKey), [permissions, roleKey]);
  const flag = FLAGS[user.countryCode ?? "NG"] ?? "🌍";

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    // Close transient navigation state whenever the route changes.
    setMobileOpen(false);
    setPaletteOpen(false);
  }, [pathname]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.hint?.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q),
    );
  }, [items, query]);

  return (
    <ToastProvider>
    <div className="min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col border-r border-border bg-background lg:flex">
        <div className="px-4 pt-5">
          <Logo />
          <div className="mt-4 rounded-xl border border-border bg-surface p-2.5">
            <button
              type="button"
              className="flex w-full items-center gap-2 text-left"
              onClick={() => setPaletteOpen(true)}
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-brand/40 bg-brand/15 text-accent">
                <Building2 className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-2">
                  Tenant
                </span>
                <span className="block truncate text-[12px] font-medium text-foreground">
                  Alpha Mead Group
                </span>
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 text-muted-2" />
            </button>
            <div className="mt-2 flex items-center gap-1.5 border-t border-line pt-2 text-[10px] text-muted">
              <span>{flag}</span>
              <span className="truncate">{user.countryName ?? "Nigeria"}</span>
              <span className="text-muted-2">·</span>
              <span className="truncate">{user.businessUnitName ?? "Group IT"}</span>
            </div>
          </div>
        </div>

        <div className="mt-5 flex-1 overflow-y-auto px-2 pb-4 scroll-thin">
          <NavList items={items} pathname={pathname} />
        </div>

        <div className="border-t border-line px-3 py-3">
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand" />
            <div className="min-w-0">
              <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-2">
                Certified
              </p>
              <p className="truncate text-[10px] text-muted">ISO 9001:2015 · 27001-aligned</p>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-surface p-2">
            <div className="flex items-center gap-2">
              <Avatar name={user.name} hue={user.avatarHue} size={30} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-medium text-foreground">{user.name}</p>
                <p className="truncate text-[10px] text-muted-2">{roleShort}</p>
              </div>
            </div>
            {roleKey === "internal_control" && (
              <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-snug text-muted-2">
                <Lock className="mt-px h-3 w-3 shrink-0 text-brand" />
                Read-only access — Internal Control accounts can view records but cannot make
                changes.
              </p>
            )}
            <a
              href="/api/auth/logout"
              className="mt-2 flex items-center justify-center gap-2 rounded-lg border border-border px-2 py-1.5 text-[11px] font-medium text-muted transition hover:bg-surface-raised hover:text-foreground"
            >
              <LogOut className="h-3 w-3" /> End session
            </a>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-[#141414]/40 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-[286px] flex-col border-r border-line bg-background">
            <div className="flex items-center justify-between px-4 pt-5">
              <Logo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-lg border border-line text-muted"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex-1 overflow-y-auto px-2">
              <NavList items={items} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
            </div>
            <div className="border-t border-line p-3">
              <div className="mb-2 flex items-center gap-2 rounded-lg bg-surface-raised p-2">
                <Avatar name={user.name} hue={user.avatarHue} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium">{user.name}</p>
                  <p className="truncate text-[10px] text-muted-2">{roleShort}</p>
                </div>
              </div>
              {roleKey === "internal_control" && (
                <p className="mb-2 flex items-start gap-1.5 text-[10px] leading-snug text-muted-2">
                  <Lock className="mt-px h-3 w-3 shrink-0 text-brand" />
                  Read-only access — Internal Control accounts can view records but cannot make
                  changes.
                </p>
              )}
              <div className="grid grid-cols-2 gap-1">
                <a
                  href="/api/auth/logout"
                  className="col-span-2 flex items-center justify-center gap-2 rounded-lg border border-line px-2 py-1.5 text-[11px] text-muted"
                >
                  <LogOut className="h-3 w-3" /> End session
                </a>
              </div>
            </div>
          </aside>
        </div>
      )}

      <div className="lg:pl-[264px]">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-line bg-background/85 backdrop-blur-md">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line text-muted lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="group flex h-9 min-w-0 max-w-md flex-1 items-center gap-2 rounded-lg border border-border bg-[var(--surface)] px-3 text-left text-[12px] text-foreground transition hover:border-accent/60 hover:text-accent"
            >
              <Search className="h-3.5 w-3.5 text-muted-2" />
              <span className="flex-1 truncate">Search assets, people, or jump to a module…</span>
              <span className="hidden items-center gap-0.5 sm:flex">
                <span className="rounded-md border border-border bg-[var(--surface-2)] px-2 py-1 text-[10px] text-muted-2">⌘</span>
                <span className="ml-1 rounded-md border border-border bg-[var(--surface-2)] px-2 py-1 text-[10px] text-muted-2">K</span>
              </span>
            </button>

            <div className="ml-auto flex shrink-0 items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] text-muted md:flex">
                <span>{flag}</span>
                <span className="max-w-[120px] truncate">{user.siteName ?? "Group HQ"}</span>
              </span>
              <Link
                href="/dashboard/alerts"
                onClick={markAlertsSeen}
                className="relative grid h-9 w-9 place-items-center rounded-lg border border-line text-muted transition hover:text-foreground"
                aria-label={showAlertDot ? "Alerts (new activity)" : "Alerts"}
                title={showAlertDot ? "New activity — view alerts" : "Alerts"}
              >
                <Bell className="h-4 w-4" />
                {showAlertDot && (
                  <span className="pulse-dot absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent shadow-[0_0_8px_rgba(21,128,61,0.9)]" />
                )}
              </Link>

              <details className="group relative">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-1 pr-2 transition hover:border-line-strong">
                  <Avatar name={user.name} hue={user.avatarHue} size={26} />
                  <span className="hidden text-[11px] font-medium text-foreground sm:block">
                    {roleShort}
                  </span>
                  <ChevronsUpDown className="h-3 w-3 text-muted-2" />
                </summary>
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-border bg-surface p-1.5 shadow-xl shadow-[#141414]/10">
                  <div className="mb-1 flex items-center gap-2 rounded-lg bg-surface-raised p-2">
                    <Avatar name={user.name} hue={user.avatarHue} size={34} />
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-foreground">{user.name}</p>
                      <p className="truncate text-[10px] text-muted-2">{user.title}</p>
                    </div>
                  </div>
                  <a
                    href="/api/auth/logout"
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-danger transition hover:bg-danger/10"
                  >
                    <LogOut className="h-3 w-3" /> End session
                  </a>
                </div>
              </details>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>

      {/* Command palette */}
      {paletteOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]">
          <div
            className="absolute inset-0 bg-[#111413]/35 backdrop-blur-sm"
            onClick={() => setPaletteOpen(false)}
          />
          <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-white shadow-xl shadow-[#111413]/10">
            <div className="flex items-center gap-2.5 border-b border-border px-4">
              <Command className="h-4 w-4 text-accent" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a module or search…"
                className="h-12 flex-1 bg-white text-[13px] text-[#111413] placeholder:text-muted-2 outline-none"
              />
              <span className="rounded-md border border-border bg-[var(--surface-2)] px-2 py-1 text-[10px] text-muted-2">ESC</span>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-1.5 scroll-thin">
              {searchResults.length === 0 && (
                <p className="px-3 py-6 text-center text-xs text-muted-2">No matches.</p>
              )}
              {searchResults.map((item) => {
                const Icon = ICONS[item.icon] ?? Boxes;
                return (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => {
                      setPaletteOpen(false);
                      setQuery("");
                      router.push(item.href);
                    }}
                    className="group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-brand/5"
                  >
                    <span className="grid h-7 w-7 place-items-center rounded-md border border-border bg-[var(--surface-2)] text-[#4B5563] transition group-hover:border-brand/40 group-hover:text-brand">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-medium text-[#111413]">
                        {item.label}
                      </span>
                      <span className="block truncate text-[10px] text-[#4B5563]">
                        {item.hint}
                      </span>
                    </span>
                    <span className="text-[9px] uppercase tracking-wider text-[#64748B]">
                      {item.group}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border bg-[var(--background)] px-4 py-2 text-[10px] text-[#4B5563]">
              <span>{items.length} modules available to your role</span>
              <span className="flex items-center gap-1">
                <span className="rounded-md border border-border bg-white px-2 py-1 text-[10px] text-muted">↵</span>
                open ·
                <span className="rounded-md border border-border bg-white px-2 py-1 text-[10px] text-muted">esc</span>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
    </ToastProvider>
  );
}
