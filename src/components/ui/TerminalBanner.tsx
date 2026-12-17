"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Camera } from "lucide-react";

const PHRASES = [
  'console.log("Thank You!")',
  'git commit -m "Congrats!"',
  'echo "Hello World, Class of 2026"',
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
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/90 backdrop-blur-md">
      <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/logo-192.png"
            alt="Guestbook Logo"
            className="w-10 h-10 rounded-lg object-cover border border-emerald-500/30 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-emerald-400 font-mono text-[11px] sm:text-xs">
              <span className="truncate">
                &gt;_ {displayed}
                <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-emerald-400 align-middle animate-cursor" />
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <h1 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
                {graduateName}&apos;s Guestbook
              </h1>
              {typeof totalCount === "number" && (
                <span className="font-mono text-[11px] text-slate-400">
                  [{totalCount}]
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Single primary camera CTA */}
        <Link
          href="/upload"
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-semibold text-xs sm:text-sm px-3.5 py-2 transition"
        >
          <Camera className="w-4 h-4" />
          <span>ถ่ายรูปอวยพร</span>
        </Link>
      </div>
    </header>
  );
}
