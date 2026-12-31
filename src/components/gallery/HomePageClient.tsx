"use client";

import { Suspense, useState } from "react";
import { TerminalBanner } from "@/components/ui/TerminalBanner";
import { NetworkStatusBanner } from "@/components/ui/NetworkStatusBanner";
import { PhotoGrid } from "@/components/gallery/PhotoGrid";
import { HomeGallerySkeleton } from "@/components/gallery/HomeGallerySkeleton";
import { PinnedAnnouncementCard } from "@/components/gallery/PinnedAnnouncementCard";
import type { EventAnnouncement, GuestbookEntry } from "@/types/database";

interface HomePageClientProps {
  initialEntries?: GuestbookEntry[] | null;
  initialCount?: number;
  initialRelationTags?: string[];
  initialSharedEntry?: GuestbookEntry | null;
  initialAnnouncement?: EventAnnouncement | null;
}

export function HomePageClient({
  initialEntries = null,
  initialCount,
  initialRelationTags,
  initialSharedEntry = null,
  initialAnnouncement = null,
}: HomePageClientProps) {
  const [totalCount, setTotalCount] = useState<number | undefined>(initialCount);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="min-h-dvh flex flex-col">
      <TerminalBanner totalCount={totalCount} />

      <NetworkStatusBanner onSynced={() => setRefreshKey((k) => k + 1)} />

      <PinnedAnnouncementCard announcement={initialAnnouncement} />

      <main className="flex-1 flex flex-col">
        <Suspense fallback={<HomeGallerySkeleton />}>
          <PhotoGrid
            initialEntries={initialEntries}
            initialCount={initialCount}
            initialFilterTags={initialRelationTags}
            initialSharedEntry={initialSharedEntry}
            refreshSignal={refreshKey}
            onCountChange={setTotalCount}
          />
        </Suspense>
      </main>
    </div>
  );
}
