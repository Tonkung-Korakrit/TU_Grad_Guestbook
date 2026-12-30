import Link from "next/link";
import { ArrowLeft, Terminal } from "lucide-react";
import { PhotoUploader } from "@/components/camera/PhotoUploader";
import { NetworkStatusBanner } from "@/components/ui/NetworkStatusBanner";

export default function UploadPage() {
  return (
    <div className="min-h-dvh w-full max-w-full flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090d16]/85 backdrop-blur-md">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-300 hover:text-emerald-400 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            กลับแกลเลอรี
          </Link>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
            <Terminal className="w-3 h-3" />
            <span>new_memory.tsx</span>
          </div>
        </div>
      </header>

      <div className="shrink-0">
        <NetworkStatusBanner />
      </div>

      <main className="flex-1 min-h-0 flex flex-col">
        <PhotoUploader />
      </main>
    </div>
  );
}
