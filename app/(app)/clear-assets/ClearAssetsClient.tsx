"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { clearAllAssets } from "@/app/actions/clear-assets";
import { btn } from "@/components/ui";

export function ClearAssetsClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    deletedAssets: number;
    deletedDependents: number;
    error?: string;
  } | null>(null);

  async function handleClear() {
    setLoading(true);
    try {
      const res = await clearAllAssets();
      setResult(res);
      if (res.ok) {
        router.refresh();
      }
    } catch {
      setResult({
        ok: false,
        deletedAssets: 0,
        deletedDependents: 0,
        error: "An unexpected error occurred.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted">This action cannot be undone.</span>
          {result && (
            <span
              className={`font-semibold ${result.ok ? "text-accent" : "text-danger"}`}
            >
              {result.ok
                ? `Cleared: ${result.deletedAssets} assets, ${result.deletedDependents} dependents removed`
                : `Failed: ${result.error}`}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={handleClear}
          disabled={loading}
          className={btn.danger}
        >
          {loading ? "Clearing…" : "Clear All Assets"}
        </button>
        <p className="text-[11px] text-muted-2">
          Super Admin only. Sign in again after clearing to start with a blank
          estate.
        </p>
      </div>
    </div>
  );
}
