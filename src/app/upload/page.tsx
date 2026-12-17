import Link from "next/link";
import { ArrowLeft, Terminal } from "lucide-react";
import { PhotoUploader } from "@/components/camera/PhotoUploader";
import { NetworkStatusBanner } from "@/components/ui/NetworkStatusBanner";

export default function UploadPage() {
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/90 backdrop-blur-md">
        <div className="max-w-lg mx-auto px-4 py-3 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-300 hover:text-emerald-400 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to grad-guestbook
          </Link>
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <Terminal className="w-3.5 h-3.5" />
            <span>Taking a photo</span>
          </div>
        </div>
      </header>

      <NetworkStatusBanner />

      <main className="flex-1 flex flex-col justify-center">
        <PhotoUploader />
      </main>
    </div>
  );
}
