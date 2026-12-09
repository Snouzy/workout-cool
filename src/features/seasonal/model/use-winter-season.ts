"use client";

import { useEffect, useState } from "react";

import { isWinterSeason } from "../lib/winter-season";

import { env } from "@/env";

// Decided after mount: the visitor's local date, and no server/client markup mismatch.
export function useWinterSeason(): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (env.NEXT_PUBLIC_SEASONAL_THEME === false) return;
    setActive(isWinterSeason(new Date()));
  }, []);

  return active;
}
