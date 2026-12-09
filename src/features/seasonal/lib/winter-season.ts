// Christmas decorations run from December 1st to January 6th (Epiphany), in the visitor's local time.
export function isWinterSeason(date: Date): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 6);
}

export interface Snowflake {
  left: number; // % of viewport width
  size: number; // px
  duration: number; // s
  delay: number; // s (negative: already mid-fall on first paint)
  drift: number; // px of horizontal drift over a fall
  opacity: number;
}

// Small deterministic PRNG so the layout is stable across renders without Math.random in render.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSnowflakes(count: number, seed = 2512): Snowflake[] {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const duration = 9 + rand() * 9;
    return {
      left: rand() * 100,
      size: 8 + rand() * 10,
      duration,
      delay: -rand() * duration,
      drift: rand() * 80 - 20,
      opacity: 0.5 + rand() * 0.4,
    };
  });
}
