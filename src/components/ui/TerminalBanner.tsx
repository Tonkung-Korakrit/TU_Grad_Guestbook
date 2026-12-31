"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Terminal,
  Shield,
  QrCode,
  Menu,
  Camera,
  X,
  BarChart3,
} from "lucide-react";
import { QuickQrModal } from "./QuickQrModal";

const PHRASES = [
  'console.log("Thank you all very much.!")',
  'git commit -m "Congrats!"',
  'echo "Hello World, Digital Guestbook 2026"',
];

export function TerminalBanner({ totalCount }: { totalCount?: number }) {
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [displayed, setDisplayed] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const graduateName =
    process.env.NEXT_PUBLIC_GRADUATE_NAME || "CS Graduate";

  useEffect(() => {
    const target = PHRASES[phraseIndex];
    let timeout: ReturnType<typeof setTimeout>;

    if (!isDeleting && displayed.length < target.length) {
      timeout = setTimeout(() => {
        setDisplayed(target.slice(0, displayed.length + 1));
      }, 55);
    } else if (!isDeleting && displayed.length === target.length) {
      timeout = setTimeout(() => setIsDeleting(true), 2400);
    } else if (isDeleting && displayed.length > 0) {
      timeout = setTimeout(() => {
        setDisplayed(target.slice(0, displayed.length - 1));
      }, 28);
    } else {
      timeout = setTimeout(() => {
        setIsDeleting(false);
        setPhraseIndex((prev) => (prev + 1) % PHRASES.length);
      }, 250);
    }

    return () => clearTimeout(timeout);
  }, [displayed, isDeleting, phraseIndex]);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/90 backdrop-blur-md">
        <div className="max-w-lg md:max-w-xl lg:max-w-6xl mx-auto px-4 lg:px-6 py-3 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-emerald-400 font-mono text-[11px] sm:text-xs">
              <Terminal className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {displayed}
                <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-emerald-400 align-middle animate-cursor" />
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5 min-w-0">
              <h1 className="min-w-0 truncate text-sm sm:text-base font-semibold text-slate-100 leading-snug">
                {graduateName}&apos;s Guestbook
              </h1>
              {typeof totalCount === "number" && (
                <span className="font-mono text-[11px] text-slate-400 shrink-0">
                  [{totalCount}]
                </span>
              )}
            </div>
          </div>

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="เปิดเมนู"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 transition"
            >
              {menuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="เมนูหลัก"
                className="absolute right-0 mt-2 w-52 rounded-2xl border border-white/10 bg-[#0d1422]/95 backdrop-blur-md p-1.5 shadow-[0_18px_45px_rgba(0,0,0,0.85)] z-40 space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowQrModal(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-medium text-emerald-300 hover:bg-emerald-500/15 transition"
                >
                  <QrCode className="w-4 h-4 shrink-0" />
                  <span>แสดง QR Code ด่วน</span>
                </button>

                <Link
                  href="/upload"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-200 hover:bg-white/[0.06] transition"
                >
                  <Camera className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>ถ่ายรูป / ส่งคำอวยพร</span>
                </Link>

                <Link
                  href="/recap"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-amber-300 hover:bg-amber-500/10 transition"
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>สรุปความทรงจำ (Recap)</span>
                </Link>

                <div className="my-1 border-t border-white/10" />

                <Link
                  href="/admin"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-300 hover:bg-white/[0.06] transition"
                >
                  <Shield className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>Admin Console</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {showQrModal && <QuickQrModal onClose={() => setShowQrModal(false)} />}
    </>
  );
}
