"use server";

import { authenticatedActionClient } from "@/shared/api/safe-actions";
import { getWorkoutSessionsForUser } from "@/features/workout-session/lib/workout-session-persistence";

// Always the caller's own sessions: a user id taken from the input would let anyone read anyone's history.
// Errors propagate to next-safe-action, which returns them as `serverError`.
export const getWorkoutSessionsAction = authenticatedActionClient.action(async ({ ctx }) => {
  try {
    return await getWorkoutSessionsForUser(ctx.user.id);
  } catch (error) {
    console.error("Error fetching workout sessions:", error);
    throw error;
  }
});
