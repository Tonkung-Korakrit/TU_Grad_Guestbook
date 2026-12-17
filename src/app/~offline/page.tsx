"use client";

import Link from "next/link";
import { WifiOff, Camera, RefreshCw } from "lucide-react";

export default function OfflinePage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-[#0f1624] p-6 shadow-2xl space-y-5">
        <div className="flex items-center gap-3 text-amber-400 font-mono text-sm">
          <WifiOff className="w-5 h-5 shrink-0" />
          <span>&gt; status: OFFLINE_MODE</span>
        </div>

        <h1 className="text-xl font-bold text-slate-100">
          สัญญาณอินเทอร์เน็ตขาดหาย
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          ไม่ต้องห่วง! คุณยังสามารถถ่ายรูปและบันทึกลงเครื่อง หรือเพิ่มเข้าคิวอัปโหลดอัตโนมัติเมื่อมีสัญญาณได้
        </p>

        <div className="flex flex-col gap-3 pt-2">
          <Link
            href="/upload"
            className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-3 px-4 transition"
          >
            <Camera className="w-4 h-4" />
            ถ่ายรูป / บันทึกคิวอัปโหลด
          </Link>
          <button
            onClick={() => window.location.reload()}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-200 py-2.5 px-4 text-sm transition"
          >
            <RefreshCw className="w-4 h-4" />
            ลองเชื่อมต่ออีกครั้ง
          </button>
        </div>
      </div>
    </main>
  );
}
