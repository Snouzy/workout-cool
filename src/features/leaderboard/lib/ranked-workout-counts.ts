import { getDateRangeForPeriod, type LeaderboardPeriod } from "./utils";

import { prisma } from "@/shared/lib/prisma";

export interface RankedWorkoutCount {
  userId: string;
  totalWorkouts: number;
}

/**
 * Users ranked by their number of workout sessions *within the period*, highest first (ties broken by user id so the
 * order is stable). Ordering has to happen on the per-period count: Prisma can only order a relation count over the
 * whole relation, which would rank weekly/monthly boards by all-time totals.
 */
export async function getRankedWorkoutCounts(period: LeaderboardPeriod, take?: number): Promise<RankedWorkoutCount[]> {
  const { startDate, endDate } = getDateRangeForPeriod(period);

  const grouped = await prisma.workoutSession.groupBy({
    by: ["userId"],
    where: startDate ? { startedAt: { gte: startDate, lte: endDate } } : undefined,
    _count: { id: true },
    orderBy: [{ _count: { id: "desc" } }, { userId: "asc" }],
    take,
  });

  return grouped.map((row) => ({ userId: row.userId, totalWorkouts: row._count.id }));
}
