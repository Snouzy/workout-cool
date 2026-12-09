import type { ReactNode } from "react";

import { SeasonalLayer } from "@/features/seasonal";
import { Header } from "@/features/layout/Header";
import { Footer } from "@/features/layout/Footer";
import { BottomNavigation } from "@/features/layout/BottomNavigation";
import { VerticalLeftBanner, VerticalRightBanner } from "@/components/ads";

interface RootLayoutProps {
  params: Promise<{ locale: string }>;
  children: ReactNode;
}

// App shell: one centred column, always the same width (max-w-3xl) whatever the page holds,
// anchored to the top and running down to the viewport bottom, where the BottomNavigation
// (fixed, same width) docks onto it. Ad columns sit on either side and never resize it.
export default async function RootLayout({ children }: RootLayoutProps) {
  return (
    <div className="flex w-full items-start justify-center gap-2 max-sm:gap-0">
      <VerticalLeftBanner />
      <div className="card w-full min-w-0 max-w-3xl min-h-dvh sm:mt-4 sm:min-h-[calc(100dvh-1rem)] flex flex-col bg-white dark:bg-[#232324] shadow-xl border border-base-200 dark:border-slate-700 rounded-none sm:rounded-t-lg sm:rounded-b-none max-sm:border-x-0">
        <Header />
        <div className="flex-1 flex flex-col">{children}</div>
        <Footer />
        {/* Clears the docked BottomNavigation (h-16) so the footer stays reachable above it. */}
        <div aria-hidden className="h-16 shrink-0" />
        <BottomNavigation />
      </div>
      <VerticalRightBanner />
      <SeasonalLayer />
    </div>
  );
}
