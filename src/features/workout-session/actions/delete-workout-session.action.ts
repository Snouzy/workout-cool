"use server";

import { z } from "zod";

import { authenticatedActionClient } from "@/shared/api/safe-actions";
import { deleteWorkoutSessionForUser } from "@/features/workout-session/lib/workout-session-persistence";

const deleteWorkoutSessionSchema = z.object({
  id: z.string(),
});

export const deleteWorkoutSessionAction = authenticatedActionClient
  .schema(deleteWorkoutSessionSchema)
  .action(async ({ parsedInput, ctx }) => {
    try {
      return await deleteWorkoutSessionForUser(parsedInput.id, ctx.user.id);
    } catch (error) {
      console.error("❌ Error deleting workout session:", error);
      return { serverError: "Failed to delete workout session" };
    }
  });
