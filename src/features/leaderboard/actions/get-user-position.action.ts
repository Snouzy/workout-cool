"use server";

import { z } from "zod";

import { actionClient } from "@/shared/api/safe-actions";
import { getRankedWorkoutCounts } from "@/features/leaderboard/lib/ranked-workout-counts";

const inputSchema = z.object({
  userId: z.string(),
  period: z.enum(["all-time", "weekly", "monthly"]).default("all-time"),
});

export const getUserPositionAction = actionClient.schema(inputSchema).action(async ({ parsedInput }) => {
  const { userId, period } = parsedInput;

  try {
    // Same ranking as the top-users list, so a user's position always matches where they appear on the board.
    const ranked = await getRankedWorkoutCounts(period);
    const index = ranked.findIndex((entry) => entry.userId === userId);
    const userWorkoutCount = index === -1 ? 0 : ranked[index].totalWorkouts;
    const totalUsersWithWorkouts = ranked.length;
    const position = index + 1;

    return {
      position: position || totalUsersWithWorkouts + 1,
      totalWorkouts: userWorkoutCount,
      totalUsers: totalUsersWithWorkouts,
    };
  } catch (error) {
    console.error("Error fetching user position:", error);
    throw new Error("Failed to fetch user position");
  }
});
