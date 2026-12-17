"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WifiOff, RefreshCw, SignalLow, CheckCircle2 } from "lucide-react";
import { getPendingUploads } from "@/lib/offlineQueue";
import { flushOfflineQueue } from "@/lib/uploadPipeline";

interface NetworkInfo {
  effectiveType?: string;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export function NetworkStatusBanner({
  onSynced,
}: {
  onSynced?: () => void;
}) {
  const [isOnline, setIsOnline] = useState(true);
  const [effectiveType, setEffectiveType] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [justSyncedMsg, setJustSyncedMsg] = useState<string | null>(null);

  const refreshPending = useCallback(async () => {
    const items = await getPendingUploads();
    setPendingCount(items.length);
    return items.length;
  }, []);

  const handleSync = useCallback(async () => {
    if (
      syncingRef.current ||
      (typeof navigator !== "undefined" && !navigator.onLine)
    ) {
      return;
    }
    syncingRef.current = true;
    setSyncing(true);
    try {
      const { synced, remaining } = await flushOfflineQueue();
      setPendingCount(remaining);
      if (synced > 0) {
        setJustSyncedMsg(`อัปโหลดคิวที่ค้างสำเร็จ ${synced} รายการ!`);
        onSynced?.();
        setTimeout(() => setJustSyncedMsg(null), 5000);
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [onSynced]);

  useEffect(() => {
    const conn = (navigator as unknown as { connection?: NetworkInfo })
      .connection;
    const updateConn = () => {
      setEffectiveType(conn?.effectiveType || null);
    };

    const initTimer = setTimeout(async () => {
      setIsOnline(navigator.onLine);
      updateConn();
      const count = await refreshPending();
      if (navigator.onLine && count > 0) {
        void handleSync();
      }
    }, 0);

    const onOnline = () => {
      setIsOnline(true);
      void handleSync();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    conn?.addEventListener?.("change", updateConn);

    const interval = setInterval(() => {
      void refreshPending();
    }, 8000);

    return () => {
      clearTimeout(initTimer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      conn?.removeEventListener?.("change", updateConn);
      clearInterval(interval);
    };
  }, [handleSync, refreshPending]);

  const isSlowNetwork =
    effectiveType === "slow-2g" ||
    effectiveType === "2g" ||
    effectiveType === "3g";

  if (isOnline && !isSlowNetwork && pendingCount === 0 && !justSyncedMsg) {
    return null;
  }

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3 space-y-2">
      {!isOnline && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              <strong>[ออฟไลน์]</strong> ไม่มีสัญญาณ —
              รูปที่ถ่ายจะถูกเก็บในคิวและอัปโหลดให้อัตโนมัติเมื่อมีเน็ต
            </span>
          </div>
        </div>
      )}

      {isOnline && isSlowNetwork && (
        <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-200">
          <SignalLow className="w-4 h-4 shrink-0 text-cyan-400" />
          <span>
            <strong className="font-mono">[{effectiveType?.toUpperCase()}]</strong>{" "}
            สัญญาณช้า — เปิดโหมดประหยัดเน็ต (โหลดภาพย่ออัตโนมัติ)
          </span>
        </div>
      )}

      {pendingCount > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          <span>
            ค้างอัปโหลด {pendingCount} รายการ
          </span>
          {isOnline && (
            <button
              onClick={handleSync}
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold px-2.5 py-1 transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              {syncing ? "กำลังส่ง..." : "ส่งตอนนี้"}
            </button>
          )}
        </div>
      )}

      {justSyncedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{justSyncedMsg}</span>
        </div>
      )}
    </div>
  );
}
