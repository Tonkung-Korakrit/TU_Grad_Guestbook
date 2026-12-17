"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Terminal, Camera, Shield } from "lucide-react";

const PHRASES = [
  'console.log("Thank You!")',
  'git commit -m "Congrats!"',
  'echo "Hello World, Class of 2026!"',
  'npm run celebrate -- --with-friends',
];

export function TerminalBanner({ totalCount }: { totalCount?: number }) {
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [displayed, setDisplayed] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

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
      timeout = setTimeout(() => setIsDeleting(true), 2200);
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
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/90 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs sm:text-sm">
            <Terminal className="w-4 h-4 shrink-0" />
            <span className="truncate">
              &gt; {displayed}
              <span className="inline-block w-2 h-4 ml-0.5 bg-emerald-400 align-middle animate-cursor" />
            </span>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <h1 className="text-base sm:text-lg font-bold text-slate-100 truncate">
              {graduateName}&apos;s Guestbook
            </h1>
            {typeof totalCount === "number" && (
              <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                {totalCount} photos
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/admin"
            title="Admin Moderation"
            className="p-2 rounded-xl border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700 transition"
          >
            <Shield className="w-4 h-4" />
          </Link>
          <Link
            href="/upload"
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-semibold text-xs sm:text-sm px-3.5 py-2 transition shadow-lg shadow-emerald-500/20"
          >
            <Camera className="w-4 h-4" />
            <span>ถ่ายรูปอวยพร</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
