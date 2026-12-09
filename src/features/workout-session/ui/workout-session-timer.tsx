"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Play, Pause, RotateCcw } from "lucide-react";
import { useCurrentLocale } from "locales/client";

import { cn } from "@/shared/lib/utils";
import { useWorkoutSession } from "@/features/workout-builder";
import { Timer } from "@/components/ui/timer";
import { Button } from "@/components/ui/button";

export function WorkoutSessionTimer() {
  const { isWorkoutActive, isTimerRunning, toggleTimer, resetTimer } = useWorkoutSession();

  const [resetCount, setResetCount] = useState(0);
  const pathname = usePathname();
  const locale = useCurrentLocale();

  // The rest timer belongs to the session screens (workout builder home, program session).
  // Elsewhere it stays mounted, so a running count survives a detour, but hidden.
  const isOnSessionScreen = pathname === "/" || pathname === `/${locale}` || pathname.includes("/session/");

  const handleReset = () => {
    resetTimer();
    setResetCount((c) => c + 1);
  };

  if (!isWorkoutActive) {
    return null;
  }

  // Docked as a slim bar on top of the bottom navigation (same width as the app column), so it
  // never floats over the sets or the action buttons.
  return (
    <div
      className={cn(
        "fixed bottom-16 left-1/2 z-floating w-full max-w-3xl -translate-x-1/2",
        !isOnSessionScreen && "hidden",
      )}
    >
      <div className="flex h-12 items-center justify-center border-t border-slate-200 bg-white/95 backdrop-blur-xl dark:border-slate-700/50 dark:bg-[#232324]/95">
        <div className="flex items-center gap-4">
          {/* Timer display */}
          <div className="flex items-center gap-3">
            <div className="text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white tracking-wider">
              <Timer initialSeconds={0} isRunning={isTimerRunning} key={resetCount} />
            </div>
          </div>

          {/* Control buttons */}
          <div className="flex items-center gap-2">
            <Button
              className={cn(
                "w-9 h-9 rounded-full p-0 text-white shadow-sm",
                isTimerRunning ? "bg-amber-500 hover:bg-amber-600" : "bg-emerald-500 hover:bg-emerald-600",
              )}
              onClick={toggleTimer}
            >
              {isTimerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>

            <Button
              className="w-9 h-9 rounded-full p-0 border-slate-200 text-slate-400 hover:bg-slate-200 dark:border-slate-600 hover:dark:bg-slate-700 shadow-sm"
              onClick={handleReset}
              variant="outline"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
