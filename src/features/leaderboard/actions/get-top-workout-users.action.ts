"use server";

import { z } from "zod";
import dayjs from "dayjs";

import { prisma } from "@/shared/lib/prisma";
import { actionClient } from "@/shared/api/safe-actions";
import { TopWorkoutUser } from "@/features/leaderboard/models/types";
import { getDateRangeForPeriod } from "@/features/leaderboard/lib/utils";
import { getRankedWorkoutCounts } from "@/features/leaderboard/lib/ranked-workout-counts";

const LIMIT_TOP_USERS = 20;

export type LeaderboardPeriod = "all-time" | "weekly" | "monthly";

const inputSchema = z.object({
  period: z.enum(["all-time", "weekly", "monthly"]).default("all-time"),
});

export const getTopWorkoutUsersAction = actionClient.schema(inputSchema).action(async ({ parsedInput }) => {
  const { period } = parsedInput;

  try {
    const { startDate, endDate } = getDateRangeForPeriod(period);

    // Rank by the count inside the period; ordering users by their all-time session count would pick the wrong top 20.
    const ranked = await getRankedWorkoutCounts(period, LIMIT_TOP_USERS);
    const totals = new Map(ranked.map((entry) => [entry.userId, entry.totalWorkouts]));

    const topUsers = await prisma.user.findMany({
      where: { id: { in: ranked.map((entry) => entry.userId) } },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        createdAt: true,
        WorkoutSession: {
          where: startDate
            ? {
                startedAt: {
                  gte: startDate,
                  lte: endDate,
                },
              }
            : undefined,
          select: {
            endedAt: true,
            startedAt: true,
          },
          orderBy: {
            startedAt: "desc",
          },
          take: 1,
        },
      },
    });

    const users: TopWorkoutUser[] = topUsers
      .map((user) => {
        const totalWorkouts = totals.get(user.id) ?? 0;
        const lastWorkout = user.WorkoutSession[0];
        const lastWorkoutAt = lastWorkout?.endedAt || lastWorkout?.startedAt || null;

        const startDate = user.createdAt;
        const weeksSinceStart = Math.max(1, Math.ceil(dayjs().diff(dayjs(startDate), "week", true)));

        const averageWorkoutsPerWeek = Math.round((totalWorkouts / weeksSinceStart) * 10) / 10;

        return {
          userId: user.id,
          userName: user.name,
          userImage: user.image,
          totalWorkouts,
          lastWorkoutAt: lastWorkoutAt,
          averageWorkoutsPerWeek,
          memberSince: user.createdAt,
        };
      })
      .sort((a, b) => b.totalWorkouts - a.totalWorkouts);

    return users;
  } catch (error) {
    console.error("Error fetching top workout users:", error);
    throw new Error("Failed to fetch top workout users");
  }
});
