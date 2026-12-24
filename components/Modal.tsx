"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type ModalProps = {
  onClose: () => void;
  eyebrow: string;
  title: string;
  /** "lg" = compact dialog (custody-style). "xl" = wide data-entry dialog. */
  size?: "lg" | "xl";
  children: React.ReactNode;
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
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4 sm:p-8">
      <div
        className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative flex max-h-[85dvh] w-full flex-col rounded-2xl border border-line-strong bg-surface shadow-xl shadow-[#141414]/10 ${
          size === "xl" ? "max-w-2xl" : "max-w-lg"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">{eyebrow}</p>
            <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted transition hover:bg-surface-raised"
            aria-label={`Close ${title}`}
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
