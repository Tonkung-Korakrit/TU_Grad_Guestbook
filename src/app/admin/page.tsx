"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  Trash2,
  Loader2,
  Shield,
} from "lucide-react";
import type { GuestbookEntry } from "@/types/database";

export default function AdminPage() {
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchEntries = async (pwd: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/moderate", {
        headers: { "x-admin-password": pwd },
      });
      if (res.status === 401) {
        setErrorMsg("รหัสผ่านไม่ถูกต้อง");
        setAuthenticated(false);
        return;
      }
      if (!res.ok) throw new Error("Failed to load entries");
      const data = await res.json();
      setEntries(data.entries || []);
      setAuthenticated(true);
    } catch {
      setErrorMsg("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchEntries(password);
  };

  const handleToggleVisibility = async (entry: GuestbookEntry) => {
    setBusyId(entry.id);
    try {
      const res = await fetch("/api/admin/moderate", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({ id: entry.id, is_visible: !entry.is_visible }),
      });
      if (res.ok) {
        const { entry: updated } = await res.json();
        setEntries((prev) =>
          prev.map((e) => (e.id === updated.id ? updated : e))
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("ต้องการลบรูปนี้และไฟล์บน Cloud ถาวรหรือไม่?")) return;
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/moderate", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-admin-password": password,
        },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setEntries((prev) => prev.filter((e) => e.id !== id));
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-800 bg-[#090d16]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-300 hover:text-emerald-400 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            กลับหน้าหลัก
          </Link>
          <div className="flex items-center gap-1.5 font-mono text-xs text-emerald-400">
            <Shield className="w-4 h-4" />
            <span>/admin</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        {!authenticated ? (
          <form
            onSubmit={handleLogin}
            className="max-w-sm mx-auto rounded-2xl border border-slate-800 bg-[#0f1624] p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs">
              <Lock className="w-4 h-4" />
              <span>&gt; sudo auth --admin</span>
            </div>
            <h1 className="text-lg font-bold text-slate-100">
              Admin Moderation
            </h1>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="กรอก ADMIN_PASSWORD"
              className="w-full rounded-xl border border-slate-700 bg-[#090d16] px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2.5 text-sm transition flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              เข้าสู่ระบบ
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold text-slate-100">
                จัดการรูปทั้งหมด ({entries.length})
              </h1>
              <button
                onClick={() => void fetchEntries(password)}
                className="text-xs font-mono text-emerald-400 hover:underline"
              >
                refresh()
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-2xl border p-3 space-y-3 bg-[#0f1624] ${
                    entry.is_visible
                      ? "border-slate-800"
                      : "border-amber-500/40 opacity-65"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={entry.thumb_image_url}
                    alt={entry.guest_name}
                    className="w-full aspect-[4/3] object-cover rounded-xl bg-black"
                  />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-slate-100 truncate">
                        {entry.guest_name}
                      </p>
                      <span className="font-mono text-[10px] text-slate-400">
                        {entry.is_visible ? "VISIBLE" : "HIDDEN"}
                      </span>
                    </div>
                    {entry.message && (
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                        {entry.message}
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      disabled={busyId === entry.id}
                      onClick={() => void handleToggleVisibility(entry)}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 hover:border-slate-500 py-2 text-xs text-slate-200 transition"
                    >
                      {entry.is_visible ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                          ซ่อน
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 text-emerald-400" />
                          แสดง
                        </>
                      )}
                    </button>
                    <button
                      disabled={busyId === entry.id}
                      onClick={() => void handleDelete(entry.id)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-2 text-xs text-rose-300 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
