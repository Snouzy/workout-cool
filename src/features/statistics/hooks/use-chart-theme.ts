import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";

const subscribe = () => () => {};

export function useChartTheme() {
  const { resolvedTheme } = useTheme();
  // The server cannot know the theme, so the first client render must match its light output;
  // React then re-renders with the real theme. Reading the theme straight away made the dark
  // charts hydrate with light inline colors that were never patched up.
  const isHydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const isDark = isHydrated && resolvedTheme === "dark";

  return {
    isDark,
    colors: {
      background: isDark ? "#1f2937" : "#ffffff",
      cardBackground: isDark ? "#374151" : "#ffffff",
      text: isDark ? "#f9fafb" : "#374151",
      textSecondary: isDark ? "#d1d5db" : "#6b7280",
      textMuted: isDark ? "#9ca3af" : "#6b7280",
      border: isDark ? "#4b5563" : "#e5e7eb",
      grid: isDark ? "#4b5563" : "#e5e7eb",
      tooltipBackground: isDark ? "#374151" : "#ffffff",
      tooltipBorder: isDark ? "#4b5563" : "#e5e7eb",
    },
  };
}
