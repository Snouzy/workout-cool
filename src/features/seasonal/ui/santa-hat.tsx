"use client";

import { useWinterSeason } from "../model/use-winter-season";

// Sits on the header logo in season. Purely decorative.
export function SantaHat() {
  const isWinter = useWinterSeason();
  if (!isWinter) return null;

  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute -left-2 -top-3 h-5 w-6 -rotate-[18deg] drop-shadow-sm"
      viewBox="0 0 26 20"
    >
      <path d="M2 16 C6 6 14 1 22 4 L18 14 Z" fill="#e11d48" />
      <rect fill="#fff" height="6" rx="3" width="22" x="0" y="14" />
      <circle cx="22" cy="4" fill="#fff" r="3.2" />
    </svg>
  );
}
