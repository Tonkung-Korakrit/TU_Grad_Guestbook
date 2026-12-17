"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { Camera } from "lucide-react";
import { TerminalBanner } from "@/components/ui/TerminalBanner";
import { NetworkStatusBanner } from "@/components/ui/NetworkStatusBanner";
import { PhotoGrid } from "@/components/gallery/PhotoGrid";

export default function HomePage() {
  const [totalCount, setTotalCount] = useState<number | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="min-h-screen flex flex-col">
      <TerminalBanner totalCount={totalCount} />

      <NetworkStatusBanner onSynced={() => setRefreshKey((k) => k + 1)} />

      <main className="flex-1">
        <Suspense
          fallback={
            <div className="max-w-6xl mx-auto px-4 py-8 text-center font-mono text-xs text-slate-400">
              &gt; initializing guestbook...
            </div>
          }
        >
          <PhotoGrid key={refreshKey} onCountChange={setTotalCount} />
        </Suspense>
      </main>

      {/* Floating Camera Action Button for Mobile */}
      <Link
        href="/upload"
        aria-label="ถ่ายรูปอวยพร"
        className="fixed bottom-5 right-5 z-30 flex items-center gap-2 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-bold px-5 py-3.5 shadow-2xl shadow-emerald-500/30 transition sm:hidden"
      >
        <Camera className="w-5 h-5" />
        <span className="text-sm">ถ่ายรูป</span>
      </Link>
    </div>
  );
}
