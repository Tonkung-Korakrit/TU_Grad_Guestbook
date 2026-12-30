import { HomeGallerySkeleton } from "@/components/gallery/HomeGallerySkeleton";

export default function HomeLoading() {
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/90 backdrop-blur-md">
        <div className="max-w-lg md:max-w-xl lg:max-w-6xl mx-auto px-4 lg:px-6 py-3 flex items-center justify-between gap-2">
          <div className="space-y-1.5 flex-1">
            <div className="h-3 w-48 rounded-full bg-emerald-500/20 animate-pulse" />
            <div className="h-4 w-40 rounded-full bg-slate-800 animate-pulse" />
          </div>
          <div className="w-8 h-8 rounded-lg bg-slate-800/70 animate-pulse shrink-0" />
        </div>
      </header>

      <main className="flex-1 flex flex-col">
        <HomeGallerySkeleton />
      </main>
    </div>
  );
}
