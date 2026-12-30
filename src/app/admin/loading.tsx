import { AdminDashboardSkeleton } from "@/components/admin/AdminSkeletons";

export default function AdminLoading() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090d16]/88 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="h-7 w-28 rounded-full bg-slate-800/80 animate-pulse" />
          <div className="h-6 w-32 rounded-full bg-emerald-500/15 animate-pulse" />
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-5 sm:py-6">
        <AdminDashboardSkeleton />
      </main>
    </div>
  );
}
