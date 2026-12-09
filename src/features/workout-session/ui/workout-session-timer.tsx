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

  return (
    <div className={cn("fixed bottom-20 left-1/2 -translate-x-1/2 z-floating", !isOnSessionScreen && "hidden")}>
      <div className="bg-white dark:bg-slate-900 rounded-full py-1.5 pl-5 pr-1.5 border border-slate-200 dark:border-slate-700 shadow-lg">
        <div className="flex items-center justify-between gap-3">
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
                "w-10 h-10 rounded-full p-0 text-white shadow-md",
                isTimerRunning ? "bg-amber-500 hover:bg-amber-600" : "bg-emerald-500 hover:bg-emerald-600",
              )}
              onClick={toggleTimer}
            >
              {isTimerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>

            <Button
              className="w-10 h-10 rounded-full p-0 border-slate-200 text-slate-400 hover:bg-slate-200 dark:border-slate-600 hover:dark:bg-slate-700 shadow-md"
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
