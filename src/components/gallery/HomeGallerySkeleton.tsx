export function HomeGallerySkeleton() {
  return (
    <div className="w-full max-w-lg md:max-w-xl lg:max-w-6xl mx-auto px-2.5 sm:px-4 lg:px-6 pt-2 sm:pt-3 lg:py-6 pb-24 lg:pb-6 flex-1 flex flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:gap-8 lg:items-start">
      {/* Left Column: Hero Post Card Skeleton */}
      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-8 -inset-y-5 rounded-[44px] bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.14)_0%,rgba(16,185,129,0.1)_38%,transparent_72%)] blur-2xl"
        />

        <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden bg-[#111928] ring-1 ring-white/[0.08] border-t border-white/20 shadow-[0_30px_75px_-10px_rgba(0,0,0,0.95)]">
          {/* IG Header Skeleton */}
          <div className="flex items-center justify-between gap-2.5 px-4 py-2.5 border-b border-white/[0.07] bg-[#0c121e]">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-800 animate-pulse shrink-0" />
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <div className="h-3.5 w-24 rounded-full bg-slate-800 animate-pulse" />
                  <div className="h-3.5 w-14 rounded-full bg-slate-800/80 animate-pulse" />
                </div>
                <div className="h-2.5 w-20 rounded-full bg-slate-800/70 animate-pulse" />
              </div>
            </div>
            <div className="w-8 h-8 rounded-full bg-slate-800/70 animate-pulse shrink-0" />
          </div>

          {/* Main Photo Canvas Skeleton */}
          <div className="relative w-full h-[320px] min-[360px]:h-[380px] sm:h-[430px] lg:h-[460px] bg-[#05070c]">
            <div className="w-full h-full bg-gradient-to-br from-slate-900/70 via-slate-800/40 to-slate-900/70 animate-pulse" />
            <div className="lg:hidden absolute bottom-10 right-3 h-7 w-40 rounded-full bg-slate-800/75 ring-1 ring-white/10 animate-pulse" />
          </div>
        </div>

        {/* Floating Overlapping Circular Action Buttons Skeleton */}
        <div className="relative z-20 -mt-7 min-[360px]:-mt-8 flex items-center justify-center gap-3.5 min-[360px]:gap-5 px-3">
          <div className="w-12 h-12 min-[360px]:w-14 min-[360px]:h-14 sm:w-15 sm:h-15 rounded-full bg-[#111928] border border-white/10 shadow-lg animate-pulse" />
          <div className="w-[60px] h-[60px] min-[360px]:w-[68px] min-[360px]:h-[68px] sm:w-[72px] sm:h-[72px] rounded-full bg-[#111928] border border-white/15 shadow-xl animate-pulse" />
          <div className="w-12 h-12 min-[360px]:w-14 min-[360px]:h-14 sm:w-15 sm:h-15 rounded-full bg-[#111928] border border-white/10 shadow-lg animate-pulse" />
        </div>
      </div>

      {/* Right Column (iPad Landscape / PC): CTA + Message + Mini Grid Skeleton */}
      <aside className="hidden lg:flex flex-col gap-4 rounded-3xl bg-[#0d1422]/90 ring-1 ring-white/[0.08] border-t border-white/15 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
        <div className="h-12 w-full rounded-2xl bg-emerald-500/20 animate-pulse" />

        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-32 rounded-full bg-slate-800 animate-pulse" />
            <div className="h-3 w-10 rounded-full bg-slate-800/70 animate-pulse" />
          </div>
          <div className="space-y-2 pt-1">
            <div className="h-3 w-full rounded-full bg-slate-800/80 animate-pulse" />
            <div className="h-3 w-5/6 rounded-full bg-slate-800/70 animate-pulse" />
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-28 rounded-full bg-slate-800 animate-pulse" />
            <div className="h-6 w-24 rounded-full bg-slate-800/80 animate-pulse" />
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[4/3] rounded-xl bg-slate-800/75 ring-1 ring-white/[0.06] animate-pulse"
              />
            ))}
          </div>
        </div>
      </aside>

      {/* Mobile Collage Strip Skeleton */}
      <div className="lg:hidden mt-3.5 flex gap-3 overflow-hidden px-1 py-2">
        <div className="w-[43vw] max-w-[196px] h-[112px] sm:h-[128px] shrink-0 rounded-2xl bg-[#111928] ring-1 ring-white/10 -rotate-1 animate-pulse" />
        <div className="w-[43vw] max-w-[196px] h-[112px] sm:h-[128px] shrink-0 rounded-2xl bg-[#111928] ring-1 ring-white/10 rotate-1 animate-pulse" />
        <div className="w-[43vw] max-w-[196px] h-[112px] sm:h-[128px] shrink-0 rounded-2xl bg-[#111928] ring-1 ring-white/10 -rotate-1 animate-pulse opacity-60" />
      </div>

      {/* Mobile Bottom Dock Skeleton */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-[#090d16]/88 backdrop-blur-lg pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-lg md:max-w-xl mx-auto px-3 min-[360px]:px-4 h-15 min-[360px]:h-16 flex items-center justify-between gap-2">
          <div className="h-3 w-12 rounded-full bg-slate-800 animate-pulse" />
          <div className="-mt-5 min-[360px]:-mt-6 w-14 h-14 min-[360px]:w-16 min-[360px]:h-16 rounded-full bg-[#111928] ring-4 ring-[#090d16] border border-emerald-500/30 animate-pulse" />
          <div className="h-7 w-16 rounded-full bg-slate-800/80 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
