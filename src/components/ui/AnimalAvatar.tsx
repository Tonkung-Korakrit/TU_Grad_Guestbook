"use client";

import React from "react";

interface AnimalAvatarProps {
  seed: string;
  alt?: string;
  className?: string;
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

type AnimalRenderer = () => React.ReactNode;

const ANIMALS: { name: string; bg: string; render: AnimalRenderer }[] = [
  {
    name: "Cat",
    bg: "#fde68a",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#fde68a" />
        {/* Ears */}
        <polygon points="12,30 16,10 30,22" fill="#f97316" />
        <polygon points="52,30 48,10 34,22" fill="#f97316" />
        <polygon points="16,26 18,14 27,22" fill="#fda4af" />
        <polygon points="48,26 46,14 37,22" fill="#fda4af" />
        {/* Head */}
        <ellipse cx="32" cy="38" rx="22" ry="19" fill="#fb923c" />
        {/* Forehead stripes */}
        <path d="M32 20v6M27 21l1 5M37 21l-1 5" stroke="#c2410c" strokeWidth="2.2" strokeLinecap="round" />
        {/* Cheeks */}
        <circle cx="19" cy="41" r="4" fill="#fda4af" opacity="0.7" />
        <circle cx="45" cy="41" r="4" fill="#fda4af" opacity="0.7" />
        {/* Eyes */}
        <circle cx="23" cy="36" r="3" fill="#1e293b" />
        <circle cx="41" cy="36" r="3" fill="#1e293b" />
        <circle cx="24" cy="35" r="1" fill="#ffffff" />
        <circle cx="42" cy="35" r="1" fill="#ffffff" />
        {/* Nose & Mouth */}
        <polygon points="32,42 29.5,39.5 34.5,39.5" fill="#fb7185" />
        <path d="M27.5 44q2.2 2.5 4.5 0q2.3 2.5 4.5 0" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
        {/* Whiskers */}
        <path d="M10 38h7M10 43h7M47 38h7M47 43h7" stroke="#9a3412" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Shiba",
    bg: "#bae6fd",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#bae6fd" />
        <polygon points="12,28 16,10 29,21" fill="#d97706" />
        <polygon points="52,28 48,10 35,21" fill="#d97706" />
        <polygon points="16,25 18,14 26,21" fill="#fde68a" />
        <polygon points="48,25 46,14 38,21" fill="#fde68a" />
        <ellipse cx="32" cy="38" rx="22" ry="19" fill="#f59e0b" />
        {/* Cream face mask */}
        <path d="M12 40c0 10 9 17 20 17s20-7 20-17c0-4-4-6-9-4c-4 2-7 1-11 1s-7 1-11-1c-5-2-9 0-9 4z" fill="#fef3c7" />
        {/* Eyebrows */}
        <ellipse cx="23" cy="30" rx="2.6" ry="1.5" fill="#fef3c7" />
        <ellipse cx="41" cy="30" rx="2.6" ry="1.5" fill="#fef3c7" />
        {/* Eyes */}
        <circle cx="23" cy="35" r="2.8" fill="#1e293b" />
        <circle cx="41" cy="35" r="2.8" fill="#1e293b" />
        <circle cx="24" cy="34" r="1" fill="#ffffff" />
        <circle cx="42" cy="34" r="1" fill="#ffffff" />
        {/* Cheeks */}
        <circle cx="17" cy="42" r="3.6" fill="#fda4af" opacity="0.75" />
        <circle cx="47" cy="42" r="3.6" fill="#fda4af" opacity="0.75" />
        {/* Nose & Smile */}
        <ellipse cx="32" cy="41" rx="3" ry="2.2" fill="#1e293b" />
        <path d="M28 45q4 3 8 0" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Bunny",
    bg: "#fbcfe8",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#fbcfe8" />
        {/* Long ears */}
        <ellipse cx="23" cy="18" rx="6" ry="15" transform="rotate(-8 23 18)" fill="#ffffff" />
        <ellipse cx="41" cy="18" rx="6" ry="15" transform="rotate(8 41 18)" fill="#ffffff" />
        <ellipse cx="23" cy="18" rx="3" ry="10" transform="rotate(-8 23 18)" fill="#f9a8d4" />
        <ellipse cx="41" cy="18" rx="3" ry="10" transform="rotate(8 41 18)" fill="#f9a8d4" />
        {/* Head */}
        <ellipse cx="32" cy="42" rx="20" ry="17" fill="#ffffff" />
        {/* Cheeks */}
        <circle cx="18" cy="44" r="4" fill="#f9a8d4" opacity="0.7" />
        <circle cx="46" cy="44" r="4" fill="#f9a8d4" opacity="0.7" />
        {/* Eyes */}
        <circle cx="24" cy="40" r="2.8" fill="#1e293b" />
        <circle cx="40" cy="40" r="2.8" fill="#1e293b" />
        <circle cx="25" cy="39" r="1" fill="#ffffff" />
        <circle cx="41" cy="39" r="1" fill="#ffffff" />
        {/* Nose & Mouth */}
        <ellipse cx="32" cy="44.5" rx="2.4" ry="1.8" fill="#f43f5e" />
        <path d="M29 48q1.5 2 3 0q1.5 2 3 0" fill="none" stroke="#334155" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Panda",
    bg: "#a7f3d0",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#a7f3d0" />
        <circle cx="16" cy="20" r="8" fill="#1e293b" />
        <circle cx="48" cy="20" r="8" fill="#1e293b" />
        <ellipse cx="32" cy="38" rx="22" ry="19" fill="#ffffff" />
        {/* Eye patches */}
        <ellipse cx="22" cy="36" rx="6.5" ry="7.5" transform="rotate(-18 22 36)" fill="#1e293b" />
        <ellipse cx="42" cy="36" rx="6.5" ry="7.5" transform="rotate(18 42 36)" fill="#1e293b" />
        {/* Eyes */}
        <circle cx="23" cy="35" r="2.5" fill="#ffffff" />
        <circle cx="41" cy="35" r="2.5" fill="#ffffff" />
        <circle cx="23.5" cy="34.5" r="1.1" fill="#1e293b" />
        <circle cx="40.5" cy="34.5" r="1.1" fill="#1e293b" />
        {/* Cheeks */}
        <circle cx="16" cy="44" r="3.6" fill="#fda4af" opacity="0.8" />
        <circle cx="48" cy="44" r="3.6" fill="#fda4af" opacity="0.8" />
        {/* Nose & Mouth */}
        <ellipse cx="32" cy="42" rx="3.2" ry="2.2" fill="#1e293b" />
        <path d="M28 46q2 2.5 4 0q2 2.5 4 0" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Fox",
    bg: "#c7d2fe",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#c7d2fe" />
        <polygon points="11,30 14,9 30,22" fill="#ea580c" />
        <polygon points="53,30 50,9 34,22" fill="#ea580c" />
        <polygon points="15,26 17,13 26,22" fill="#1e293b" />
        <polygon points="49,26 47,13 38,22" fill="#1e293b" />
        <ellipse cx="32" cy="39" rx="22" ry="18" fill="#f97316" />
        {/* White cheek fur */}
        <path d="M10 39c2 10 11 18 22 18c-3-6-5-11-11-14c-4-2-8-3-11-4z" fill="#fff7ed" />
        <path d="M54 39c-2 10-11 18-22 18c3-6 5-11 11-14c4-2 8-3 11-4z" fill="#fff7ed" />
        <ellipse cx="32" cy="48" rx="12" ry="8" fill="#fff7ed" />
        {/* Eyes */}
        <circle cx="23" cy="36" r="2.8" fill="#1e293b" />
        <circle cx="41" cy="36" r="2.8" fill="#1e293b" />
        <circle cx="24" cy="35" r="1" fill="#ffffff" />
        <circle cx="42" cy="35" r="1" fill="#ffffff" />
        {/* Nose & Smile */}
        <circle cx="32" cy="44" r="3" fill="#1e293b" />
        <path d="M28.5 48.5q3.5 2.5 7 0" fill="none" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Bear",
    bg: "#fed7aa",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#fed7aa" />
        <circle cx="16" cy="21" r="8" fill="#92400e" />
        <circle cx="48" cy="21" r="8" fill="#92400e" />
        <circle cx="16" cy="21" r="4.5" fill="#d97706" />
        <circle cx="48" cy="21" r="4.5" fill="#d97706" />
        <ellipse cx="32" cy="38" rx="22" ry="19" fill="#b45309" />
        <ellipse cx="32" cy="43" rx="10" ry="8" fill="#fde68a" />
        {/* Eyes */}
        <circle cx="23" cy="34" r="2.8" fill="#1e293b" />
        <circle cx="41" cy="34" r="2.8" fill="#1e293b" />
        <circle cx="24" cy="33" r="1" fill="#ffffff" />
        <circle cx="42" cy="33" r="1" fill="#ffffff" />
        {/* Cheeks */}
        <circle cx="17" cy="40" r="3.5" fill="#fda4af" opacity="0.65" />
        <circle cx="47" cy="40" r="3.5" fill="#fda4af" opacity="0.65" />
        {/* Nose & Smile */}
        <ellipse cx="32" cy="40.5" rx="3.2" ry="2.2" fill="#451a03" />
        <path d="M28 45q4 3 8 0" fill="none" stroke="#451a03" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Frog",
    bg: "#bfdbfe",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#bfdbfe" />
        {/* Eye bumps */}
        <circle cx="20" cy="23" r="9" fill="#22c55e" />
        <circle cx="44" cy="23" r="9" fill="#22c55e" />
        {/* Head */}
        <ellipse cx="32" cy="40" rx="22" ry="17" fill="#22c55e" />
        <ellipse cx="32" cy="45" rx="17" ry="10" fill="#bbf7d0" />
        {/* Eyes */}
        <circle cx="20" cy="23" r="5.5" fill="#ffffff" />
        <circle cx="44" cy="23" r="5.5" fill="#ffffff" />
        <circle cx="20" cy="23" r="3" fill="#1e293b" />
        <circle cx="44" cy="23" r="3" fill="#1e293b" />
        <circle cx="21" cy="22" r="1" fill="#ffffff" />
        <circle cx="45" cy="22" r="1" fill="#ffffff" />
        {/* Cheeks */}
        <circle cx="17" cy="39" r="3.8" fill="#fda4af" opacity="0.85" />
        <circle cx="47" cy="39" r="3.8" fill="#fda4af" opacity="0.85" />
        {/* Smile */}
        <path d="M23 39q9 7 18 0" fill="none" stroke="#14532d" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Koala",
    bg: "#fecdd3",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#fecdd3" />
        <circle cx="14" cy="28" r="10" fill="#94a3b8" />
        <circle cx="50" cy="28" r="10" fill="#94a3b8" />
        <circle cx="14" cy="28" r="5.5" fill="#f1f5f9" />
        <circle cx="50" cy="28" r="5.5" fill="#f1f5f9" />
        <ellipse cx="32" cy="39" rx="20" ry="18" fill="#94a3b8" />
        {/* Eyes */}
        <circle cx="22" cy="36" r="2.7" fill="#1e293b" />
        <circle cx="42" cy="36" r="2.7" fill="#1e293b" />
        <circle cx="23" cy="35" r="1" fill="#ffffff" />
        <circle cx="43" cy="35" r="1" fill="#ffffff" />
        {/* Cheeks */}
        <circle cx="18" cy="43" r="3.5" fill="#fda4af" opacity="0.75" />
        <circle cx="46" cy="43" r="3.5" fill="#fda4af" opacity="0.75" />
        {/* Big oval nose */}
        <ellipse cx="32" cy="40" rx="4.2" ry="6" fill="#334155" />
        <path d="M28 49q4 2.5 8 0" fill="none" stroke="#334155" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Penguin",
    bg: "#99f6e4",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#99f6e4" />
        <ellipse cx="32" cy="38" rx="22" ry="20" fill="#1e293b" />
        {/* White face heart */}
        <path d="M15 38c0-9 6-14 11-14c3 0 5 2 6 4c1-2 3-4 6-4c5 0 11 5 11 14c0 10-8 17-17 17s-17-7-17-17z" fill="#ffffff" />
        {/* Eyes */}
        <circle cx="23" cy="35" r="2.8" fill="#1e293b" />
        <circle cx="41" cy="35" r="2.8" fill="#1e293b" />
        <circle cx="24" cy="34" r="1" fill="#ffffff" />
        <circle cx="42" cy="34" r="1" fill="#ffffff" />
        {/* Cheeks */}
        <circle cx="18" cy="41" r="3.5" fill="#fda4af" opacity="0.8" />
        <circle cx="46" cy="41" r="3.5" fill="#fda4af" opacity="0.8" />
        {/* Beak */}
        <polygon points="32,45 27,39 37,39" fill="#f59e0b" />
      </svg>
    ),
  },
  {
    name: "Hamster",
    bg: "#ddd6fe",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#ddd6fe" />
        <circle cx="18" cy="21" r="6.5" fill="#d97706" />
        <circle cx="46" cy="21" r="6.5" fill="#d97706" />
        <circle cx="18" cy="21" r="3.5" fill="#fda4af" />
        <circle cx="46" cy="21" r="3.5" fill="#fda4af" />
        <ellipse cx="32" cy="39" rx="22" ry="18" fill="#f59e0b" />
        <path d="M12 41c0 9 9 16 20 16s20-7 20-16c-5-2-9 0-12 2c-3 2-5 2-8 2s-5 0-8-2c-3-2-7-4-12-2z" fill="#fef3c7" />
        {/* Eyes */}
        <circle cx="23" cy="35" r="3" fill="#1e293b" />
        <circle cx="41" cy="35" r="3" fill="#1e293b" />
        <circle cx="24" cy="34" r="1" fill="#ffffff" />
        <circle cx="42" cy="34" r="1" fill="#ffffff" />
        {/* Chubby cheeks */}
        <circle cx="17" cy="42" r="4.5" fill="#fda4af" opacity="0.8" />
        <circle cx="47" cy="42" r="4.5" fill="#fda4af" opacity="0.8" />
        {/* Nose & Mouth */}
        <circle cx="32" cy="40" r="2" fill="#fb7185" />
        <path d="M29 43.5q1.5 2 3 0q1.5 2 3 0" fill="none" stroke="#451a03" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Tiger",
    bg: "#a5f3fc",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#a5f3fc" />
        <circle cx="16" cy="21" r="7.5" fill="#ea580c" />
        <circle cx="48" cy="21" r="7.5" fill="#ea580c" />
        <circle cx="16" cy="21" r="4" fill="#fed7aa" />
        <circle cx="48" cy="21" r="4" fill="#fed7aa" />
        <ellipse cx="32" cy="38" rx="22" ry="19" fill="#f97316" />
        {/* Stripes */}
        <path d="M27 21h10M29 26h6" stroke="#1e293b" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M12 36h6M13 41h5M46 36h6M46 41h5" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
        <ellipse cx="32" cy="44" rx="10" ry="7.5" fill="#fff7ed" />
        {/* Eyes */}
        <circle cx="23" cy="35" r="2.8" fill="#1e293b" />
        <circle cx="41" cy="35" r="2.8" fill="#1e293b" />
        <circle cx="24" cy="34" r="1" fill="#ffffff" />
        <circle cx="42" cy="34" r="1" fill="#ffffff" />
        {/* Nose & Mouth */}
        <polygon points="32,42 29,39 35,39" fill="#fb7185" />
        <path d="M28 45q2 2.2 4 0q2 2.2 4 0" fill="none" stroke="#1e293b" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Chick",
    bg: "#c4b5fd",
    render: () => (
      <svg viewBox="0 0 64 64" className="w-full h-full" aria-hidden="true">
        <rect width="64" height="64" fill="#c4b5fd" />
        {/* Top feather tuft */}
        <path d="M32 18c-3-6 0-10 3-9c2 1 0 5-1 8c3-4 7-5 7-2c0 2-4 4-9 3z" fill="#facc15" />
        <ellipse cx="32" cy="39" rx="21" ry="18" fill="#fde047" />
        {/* Eyes */}
        <circle cx="23" cy="36" r="2.9" fill="#1e293b" />
        <circle cx="41" cy="36" r="2.9" fill="#1e293b" />
        <circle cx="24" cy="35" r="1" fill="#ffffff" />
        <circle cx="42" cy="35" r="1" fill="#ffffff" />
        {/* Cheeks */}
        <circle cx="17" cy="41" r="3.8" fill="#fb7185" opacity="0.55" />
        <circle cx="47" cy="41" r="3.8" fill="#fb7185" opacity="0.55" />
        {/* Beak */}
        <ellipse cx="32" cy="41.5" rx="4.5" ry="2.8" fill="#f97316" />
        <path d="M28.5 41.5h7" stroke="#c2410c" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    ),
  },
];

export function AnimalAvatar({
  seed,
  alt = "Guest avatar",
  className = "w-9 h-9",
}: AnimalAvatarProps) {
  const index = hashSeed(seed || "guest") % ANIMALS.length;
  const animal = ANIMALS[index];

  return (
    <div
      role="img"
      aria-label={`${alt} (${animal.name})`}
      style={{ backgroundColor: animal.bg }}
      className={`rounded-full overflow-hidden ring-1 ring-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_8px_rgba(0,0,0,0.4)] shrink-0 ${className}`}
    >
      {animal.render()}
    </div>
  );
}
