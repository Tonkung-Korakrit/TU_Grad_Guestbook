"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

import { formatRelationTagDisplay, isSpecialPinkTag } from "@/lib/relationHelpers";

interface RelationDropdownProps {
  options: string[];
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
}

export function RelationDropdown({
  options,
  value,
  onChange,
  disabled = false,
}: RelationDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const displayLabel =
    value === "Other"
      ? "Other (ระบุเอง)"
      : value
      ? formatRelationTagDisplay(value)
      : "";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full rounded-xl border bg-[#090d16] px-3.5 py-2.5 text-sm text-white flex items-center justify-between gap-2 transition disabled:opacity-50 ${
          open
            ? "border-emerald-400 ring-2 ring-emerald-500/20"
            : "border-white/10 hover:border-white/25"
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {/* <Tag className="w-4 h-4 text-emerald-400 shrink-0" /> */}
          <span
            className={`font-mono text-xs sm:text-sm truncate ${
              isSpecialPinkTag(value) ? "text-pink-300" : "text-slate-100"
            }`}
          >
            {displayLabel || "เลือกความสัมพันธ์"}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180 text-emerald-400" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-40 rounded-2xl border border-white/15 bg-[#0d1422]/98 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.92)] overflow-hidden animate-slide-up"
        >
          <div className="max-h-56 overflow-y-auto overscroll-contain p-1.5 space-y-0.5">
            {options.map((option) => {
              const selected = option === value;
              const label =
                option === "Other"
                  ? "Other (ระบุเอง)"
                  : formatRelationTagDisplay(option);
              const isPink = isSpecialPinkTag(option);
              return (
                <button
                  key={option}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(option);
                    setOpen(false);
                  }}
                  className={`w-full rounded-xl px-3 py-2 text-left text-xs sm:text-sm font-mono flex items-center justify-between gap-2 transition ${
                    selected
                      ? isPink
                        ? "bg-pink-500/20 text-pink-300 font-semibold"
                        : "bg-emerald-500/15 text-emerald-300 font-semibold"
                      : isPink
                      ? "text-pink-300 hover:bg-pink-500/10"
                      : "text-slate-200 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {selected && (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
