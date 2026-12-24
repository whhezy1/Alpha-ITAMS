"use client";

import { X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

/**
 * SSR-safe "are we on the client yet" — the server snapshot is `false` so the
 * first client render matches the server HTML, then React re-renders with the
 * portal once hydrated. Avoids a `setState`-in-effect lint error while keeping
 * the exact same render sequence.
 */
const subscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

type ModalProps = {
  onClose: () => void;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  /** "md" = narrow confirmation. "lg" = standard dialog. "xl" = wide data-entry. "2xl" = widest forms. */
  size?: "md" | "lg" | "xl" | "2xl";
  children: React.ReactNode;
};

const SIZE_CLASS: Record<"md" | "lg" | "xl" | "2xl", string> = {
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-2xl",
  "2xl": "max-w-3xl",
};

/**
 * Centered modal dialog.
 *
 * Rendered through a portal into `document.body` so `position: fixed` is always
 * relative to the browser viewport. Without the portal a `transform`, `filter`
 * or `backdrop-filter` on any ancestor (e.g. the `.animate-fade-up` page fade)
 * would make that ancestor the containing block for the fixed overlay — the
 * dialog's scrim would stop at the sidebar and the card would pin to the
 * upper-left of the page instead of the centre of the screen.
 *
 * The card is capped at 85dvh so it stays vertically centred with its header
 * visible while the body scrolls inside. On very short windows the overlay
 * itself scrolls and the dialog starts at its top padding rather than being
 * clipped above the scroll origin.
 */
export function Modal({ onClose, eyebrow, title, size = "lg", children }: ModalProps) {
  const mounted = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (!mounted) return null;
  // Titles can carry markup (e.g. a status badge), so only derive an aria
  // label when the title is plain text.
  const label = typeof title === "string" ? title : undefined;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4 sm:p-8">
      <div
        className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`relative flex max-h-[85dvh] w-full flex-col rounded-2xl border border-line-strong bg-surface shadow-xl shadow-[#141414]/10 ${SIZE_CLASS[size]}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0">
            {eyebrow && (
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">{eyebrow}</p>
            )}
            <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-muted transition hover:bg-surface-raised"
            aria-label={label ? `Close ${label}` : "Close dialog"}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
