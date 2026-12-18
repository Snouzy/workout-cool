import { beforeEach, describe, expect, it, vi } from "vitest";

const { groupBy } = vi.hoisted(() => ({ groupBy: vi.fn() }));

vi.mock("@/shared/lib/prisma", () => ({ prisma: { workoutSession: { groupBy } } }));

import { getRankedWorkoutCounts } from "./ranked-workout-counts";

describe("getRankedWorkoutCounts", () => {
  beforeEach(() => {
    groupBy.mockReset();
    groupBy.mockResolvedValue([
      { userId: "a", _count: { id: 5 } },
      { userId: "b", _count: { id: 2 } },
    ]);
  });

  it("returns users in the order the database ranked them, with their period count", async () => {
    await expect(getRankedWorkoutCounts("weekly", 20)).resolves.toEqual([
      { userId: "a", totalWorkouts: 5 },
      { userId: "b", totalWorkouts: 2 },
    ]);
  });

  it("ranks and limits on the per-period session count, not the all-time total", async () => {
    await getRankedWorkoutCounts("weekly", 20);

    const args = groupBy.mock.calls[0][0];
    expect(args.by).toEqual(["userId"]);
    expect(args.where.startedAt.gte).toBeInstanceOf(Date);
    expect(args.orderBy).toEqual([{ _count: { id: "desc" } }, { userId: "asc" }]);
    expect(args.take).toBe(20);
  });

  it("does not filter by date for the all-time board", async () => {
    await getRankedWorkoutCounts("all-time");

    expect(groupBy.mock.calls[0][0].where).toBeUndefined();
    expect(groupBy.mock.calls[0][0].take).toBeUndefined();
  });
});
