export function LibraryLoadingState({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-[1480px] space-y-8" aria-busy="true" aria-live="polite">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-3">
          <div className="h-10 w-64 max-w-[70vw] animate-pulse rounded bg-slate-200" />
          <div className="h-5 w-96 max-w-[82vw] animate-pulse rounded bg-slate-200" />
        </div>
        <div className="hidden h-12 w-40 animate-pulse rounded-lg bg-primary-100 sm:block" />
      </div>
      <div className="h-14 w-full animate-pulse rounded-lg border border-border bg-white" />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="h-56 animate-pulse rounded-lg border border-border bg-white p-5">
            <div className="h-32 rounded bg-slate-100" />
            <div className="mt-4 h-5 w-2/3 rounded bg-slate-200" />
            <div className="mt-3 h-4 w-1/2 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <p className="text-center text-sm font-semibold text-slate-600">{label}</p>
    </div>
  );
}
