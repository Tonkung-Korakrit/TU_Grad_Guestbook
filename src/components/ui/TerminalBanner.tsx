"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Terminal, Shield } from "lucide-react";

const PHRASES = [
  'console.log("Thank you all very much.!")',
  'git commit -m "Congrats!"',
  'echo "Hello World, Digital Guestbook 2026"',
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

        <Link
          href="/admin"
          title="Admin Console"
          aria-label="Admin Console"
          className="shrink-0 p-2 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-slate-800/60 transition"
        >
          <Shield className="w-4 h-4" />
        </Link>
      </div>
    </header>
  );
}
