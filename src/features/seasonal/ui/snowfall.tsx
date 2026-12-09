"use client";

import { createSnowflakes } from "../lib/winter-season";

import { useWorkoutSessionStore } from "@/features/workout-session/model/workout-session.store";

// 24 flakes, every other one hidden on phones. Pure CSS (transform + opacity only): no JS loop,
// no layout work, nothing in front of clicks. Browsers already throttle CSS animations in hidden tabs.
const FLAKES = createSnowflakes(24);

export default function Snowfall() {
  const isWorkoutActive = useWorkoutSessionStore((state) => state.isWorkoutActive);

  // Keep the screen calm while someone is logging sets.
  if (isWorkoutActive) return null;

  return (
    <div aria-hidden className="wc-snow pointer-events-none fixed inset-0 z-floating overflow-hidden">
      {FLAKES.map((flake, index) => (
        <span
          className={index % 2 ? "wc-flake max-sm:hidden" : "wc-flake"}
          key={index}
          style={
            {
              left: `${flake.left}%`,
              fontSize: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: `${flake.duration}s`,
              animationDelay: `${flake.delay}s`,
              "--wc-drift": `${flake.drift}px`,
            } as React.CSSProperties
          }
        >
          ❄
        </span>
      ))}
    </div>
  );
}
