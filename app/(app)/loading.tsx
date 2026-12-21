/**
 * Route-transition skeleton for the signed-in app. Shown instantly on
 * navigation while the server component streams in, so page changes feel
 * responsive even when database round-trips take a few hundred milliseconds.
 */
export default function AppLoading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading">
      <div className="mb-2 h-3 w-40 rounded bg-surface-2" />
      <div className="mb-2 h-8 w-64 rounded bg-surface-2" />
      <div className="mb-5 h-4 w-full max-w-xl rounded bg-surface-2" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-2xl border border-border bg-surface p-4">
            <div className="h-3 w-20 rounded bg-surface-2" />
            <div className="mt-3 h-6 w-14 rounded bg-surface-2" />
            <div className="mt-2 h-3 w-28 rounded bg-surface-2" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="mb-3 h-5 w-48 rounded bg-surface-2" />
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 border-t border-border py-3 first:border-t-0">
            <div className="h-8 w-8 rounded-lg bg-surface-2" />
            <div className="flex-1">
              <div className="h-3.5 w-2/5 rounded bg-surface-2" />
              <div className="mt-1.5 h-3 w-3/5 rounded bg-surface-2" />
            </div>
            <div className="h-5 w-16 rounded bg-surface-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
