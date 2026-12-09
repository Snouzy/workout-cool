"use client";

import { useEffect, useState } from "react";

import { VerticalAdBanner } from "./VerticalAdBanner";

import { cn } from "@/shared/lib/utils";
import { env } from "@/env";


type RailPosition = "left" | "right";

const isCustomProvider = env.NEXT_PUBLIC_AD_PROVIDER === "custom";

const RAIL_ADS = {
  left: {
    adSlot: env.NEXT_PUBLIC_VERTICAL_LEFT_BANNER_AD_SLOT,
    ezoicPlacementId: env.NEXT_PUBLIC_EZOIC_VERTICAL_LEFT_PLACEMENT_ID,
  },
  right: {
    adSlot: env.NEXT_PUBLIC_VERTICAL_RIGHT_BANNER_AD_SLOT,
    ezoicPlacementId: env.NEXT_PUBLIC_EZOIC_VERTICAL_RIGHT_PLACEMENT_ID,
  },
} as const;

const hasAd = (position: RailPosition) => isCustomProvider || Boolean(RAIL_ADS[position].adSlot || RAIL_ADS[position].ezoicPlacementId);

/** Both rails are reserved as soon as one side has an ad, so the app column always stays centered. */
const RAILS_ENABLED = Boolean(env.NEXT_PUBLIC_SHOW_ADS) && (hasAd("left") || hasAd("right"));

/**
 * Narrowest viewport where the 768px app column and both rails fit side by side (gaps and a
 * scrollbar included). Below it the rails do not exist, so they never squeeze the column.
 * Keep in sync with the `min-[…]` classes below.
 */
const RAIL_MIN_VIEWPORT = isCustomProvider ? 1312 : 1120;

/**
 * Fixed-width slot for a vertical ad next to the app column. The slot is part of the first paint
 * and keeps its width whether the ad has loaded, is blocked, or is hidden for a premium user:
 * the column never moves or resizes because of an ad.
 */
export function VerticalBannerRail({ position }: { position: RailPosition }) {
  const [fits, setFits] = useState(false);

  useEffect(() => {
    if (!RAILS_ENABLED) return;
    const mq = window.matchMedia(`(min-width: ${RAIL_MIN_VIEWPORT}px)`);
    setFits(mq.matches);
    const handler = (e: MediaQueryListEvent) => setFits(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  if (!RAILS_ENABLED) {
    return null;
  }

  return (
    <aside className={cn("hidden shrink-0 self-stretch", isCustomProvider ? "w-[256px] min-[1312px]:block" : "w-[160px] min-[1120px]:block")}>
      {fits && hasAd(position) && (
        <VerticalAdBanner
          adSlot={RAIL_ADS[position].adSlot || ""}
          ezoicPlacementId={RAIL_ADS[position].ezoicPlacementId}
          position={position}
        />
      )}
    </aside>
  );
}
