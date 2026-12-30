export function AdminSessionSkeleton() {
  return (
    <div className="relative max-w-sm mx-auto mt-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-3xl bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.12)_0%,transparent_72%)] blur-2xl"
      />
      <div className="relative rounded-3xl ring-1 ring-white/10 border-t border-white/15 bg-[#0d1422]/95 p-6 sm:p-7 space-y-4 shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
        <div className="h-6 w-40 rounded-full bg-emerald-500/15 animate-pulse" />
        <div className="h-6 w-44 rounded-full bg-slate-800 animate-pulse" />
        <div className="h-11 w-full rounded-xl bg-[#090d16] border border-white/10 animate-pulse" />
        <div className="h-11 w-full rounded-2xl bg-emerald-500/20 animate-pulse" />
      </div>
    </div>
  );
}

export function AdminDashboardSkeleton() {
  return (
    <div className="space-y-5">
      {/* Control Bar Skeleton */}
      <div className="rounded-2xl sm:rounded-3xl ring-1 ring-white/[0.08] border-t border-white/15 bg-[#0d1422]/90 p-4 sm:p-5 shadow-[0_14px_38px_rgba(0,0,0,0.75)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-5 w-36 rounded-full bg-slate-800 animate-pulse" />
            <div className="flex gap-1.5">
              <div className="h-5 w-16 rounded-full bg-slate-800/80 animate-pulse" />
              <div className="h-5 w-16 rounded-full bg-emerald-500/15 animate-pulse" />
              <div className="h-5 w-16 rounded-full bg-amber-500/15 animate-pulse" />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="h-8 w-28 rounded-full bg-slate-800/80 animate-pulse" />
            <div className="h-8 w-24 rounded-full bg-slate-800/80 animate-pulse" />
            <div className="h-8 w-20 rounded-full bg-slate-800/80 animate-pulse" />
            <div className="h-8 w-24 rounded-full bg-emerald-500/20 animate-pulse" />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1 border-t border-white/[0.06]">
          <div className="h-9 flex-1 rounded-xl bg-[#090d16] border border-white/10 animate-pulse" />
          <div className="flex gap-1.5">
            <div className="h-9 w-16 rounded-full bg-emerald-500/15 animate-pulse" />
            <div className="h-9 w-16 rounded-full bg-slate-800/70 animate-pulse" />
            <div className="h-9 w-16 rounded-full bg-slate-800/70 animate-pulse" />
          </div>
        </div>
      </div>

      {/* 3-Column Admin Card Skeletons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl overflow-hidden bg-[#111928] ring-1 ring-white/[0.08] border-t border-white/15 shadow-[0_16px_38px_rgba(0,0,0,0.8)]"
          >
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#0c121e] border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5 flex-1">
                <div className="w-8 h-8 rounded-full bg-slate-800 animate-pulse shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3 w-24 rounded-full bg-slate-800 animate-pulse" />
                  <div className="h-2.5 w-16 rounded-full bg-slate-800/70 animate-pulse" />
                </div>
              </div>
              <div className="h-4 w-10 rounded-full bg-emerald-500/15 animate-pulse" />
            </div>

            <div className="aspect-[4/3] bg-slate-900/70 animate-pulse" />

            <div className="p-3.5 space-y-3 bg-[#0d1422]">
              <div className="space-y-1.5">
                <div className="h-3 w-full rounded-full bg-slate-800/80 animate-pulse" />
                <div className="h-3 w-2/3 rounded-full bg-slate-800/60 animate-pulse" />
              </div>
              <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/[0.06]">
                <div className="h-8 rounded-xl bg-[#090d16] animate-pulse" />
                <div className="h-8 rounded-xl bg-[#090d16] animate-pulse" />
                <div className="h-8 rounded-xl bg-rose-500/10 animate-pulse" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
