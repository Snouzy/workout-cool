import { describe, expect, it } from "vitest";

import { createSnowflakes, isWinterSeason } from "./winter-season";

describe("isWinterSeason", () => {
  it.each([
    ["2026-12-01T00:00:00", true],
    ["2026-12-25T12:00:00", true],
    ["2027-01-06T23:59:00", true],
    ["2027-01-07T00:00:00", false],
    ["2026-11-30T23:59:00", false],
    ["2026-07-14T12:00:00", false],
  ])("%s → %s", (iso, expected) => {
    expect(isWinterSeason(new Date(iso))).toBe(expected);
  });
});

describe("createSnowflakes", () => {
  it("is deterministic and stays in bounds", () => {
    const a = createSnowflakes(24);
    expect(a).toEqual(createSnowflakes(24));
    expect(a).toHaveLength(24);
    for (const f of a) {
      expect(f.left).toBeGreaterThanOrEqual(0);
      expect(f.left).toBeLessThan(100);
      expect(f.delay).toBeLessThanOrEqual(0);
      expect(-f.delay).toBeLessThanOrEqual(f.duration);
    }
  });
});
