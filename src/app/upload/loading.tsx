export default function UploadLoading() {
  return (
    <div className="min-h-dvh w-full max-w-full flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090d16]/85 backdrop-blur-md">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center justify-between">
          <div className="h-5 w-24 rounded-full bg-slate-800 animate-pulse" />
          <div className="h-6 w-28 rounded-full bg-emerald-500/15 border border-emerald-500/20 animate-pulse" />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-md rounded-3xl ring-1 ring-white/10 border-t border-white/15 bg-[#0d1422]/95 p-6 sm:p-8 space-y-6 shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
          <div className="mx-auto w-24 h-24 rounded-full bg-emerald-500/20 animate-pulse" />
          <div className="space-y-2.5 flex flex-col items-center">
            <div className="h-5 w-40 rounded-full bg-emerald-500/15 animate-pulse" />
            <div className="h-6 w-56 rounded-full bg-slate-800 animate-pulse" />
            <div className="h-3.5 w-64 rounded-full bg-slate-800/70 animate-pulse" />
          </div>
          <div className="space-y-2.5 pt-1">
            <div className="h-14 w-full rounded-2xl bg-emerald-500/20 animate-pulse" />
            <div className="h-12 w-full rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse" />
          </div>
        </div>
      </main>
    </div>
  );
}
