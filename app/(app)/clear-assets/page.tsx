import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { ClearAssetsClient } from "./ClearAssetsClient";

export const dynamic = "force-dynamic";

export default async function ClearAssetsPage() {
  const session = await getSession();
  if (!session) redirect("/");
  if (session.user.role !== "super_admin") {
    redirect("/dashboard");
  }

  return (
    <div className="animate-fade-up">
      <div className="flex items-center justify-between">
        <h1 className="text-[20px] font-semibold text-foreground">Clear All Assets</h1>
        <a
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-[12px] text-muted hover:text-foreground"
        >
          ← Back to Command Center
        </a>
      </div>

      <p className="mt-2 text-[12px] text-muted">
        Permanently deletes every asset and its dependents (custody records,
        repairs, disposals, licence assignments, loaners, audit scans,
        variances). The bootstrap Super Admin account is preserved so the seed
        does not regenerate assets on the next boot.
      </p>

      <div className="mt-6">
        <ClearAssetsClient />
      </div>
    </div>
  );
}
