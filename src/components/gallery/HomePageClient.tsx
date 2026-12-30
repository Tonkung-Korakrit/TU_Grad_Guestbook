"use client";

import { Suspense, useState } from "react";
import { TerminalBanner } from "@/components/ui/TerminalBanner";
import { NetworkStatusBanner } from "@/components/ui/NetworkStatusBanner";
import { PhotoGrid } from "@/components/gallery/PhotoGrid";
import { HomeGallerySkeleton } from "@/components/gallery/HomeGallerySkeleton";

export function HomePageClient() {
  const [totalCount, setTotalCount] = useState<number | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="min-h-dvh flex flex-col">
      <TerminalBanner totalCount={totalCount} />

      <NetworkStatusBanner onSynced={() => setRefreshKey((k) => k + 1)} />

      <main className="flex-1 flex flex-col">
        <Suspense fallback={<HomeGallerySkeleton />}>
          <PhotoGrid
            refreshSignal={refreshKey}
            onCountChange={setTotalCount}
          />
        </Suspense>
      </main>
    </div>
  );
}
