"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";

import { useWinterSeason } from "../model/use-winter-season";

// Loaded only in season, after hydration: zero bytes in the initial bundle the rest of the year.
const Snowfall = dynamic(() => import("./snowfall"), { ssr: false });

const CHRISTMAS_FAVICON_32 = "/images/seasonal/favicon-christmas-32x32.png";
const CHRISTMAS_FAVICON_16 = "/images/seasonal/favicon-christmas-16x16.png";

// Pages can be statically rendered, so the favicon is swapped in the browser (visitor's date),
// and restored when the layer unmounts.
function useChristmasFavicon(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const links = Array.from(document.querySelectorAll<HTMLLinkElement>("link[rel=\"icon\"], link[rel=\"shortcut icon\"]"));
    const previous = links.map((link) => link.href);
    links.forEach((link) => {
      link.href = link.sizes?.value === "16x16" ? CHRISTMAS_FAVICON_16 : CHRISTMAS_FAVICON_32;
    });
    return () => links.forEach((link, index) => (link.href = previous[index]));
  }, [active]);
}

export function SeasonalLayer() {
  const isWinter = useWinterSeason();
  useChristmasFavicon(isWinter);
  return isWinter ? <Snowfall /> : null;
}
