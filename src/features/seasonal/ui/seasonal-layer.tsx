"use client";

import dynamic from "next/dynamic";

import { useWinterSeason } from "../model/use-winter-season";

// Loaded only in season, after hydration: zero bytes in the initial bundle the rest of the year.
const Snowfall = dynamic(() => import("./snowfall"), { ssr: false });

export function SeasonalLayer() {
  const isWinter = useWinterSeason();
  return isWinter ? <Snowfall /> : null;
}
