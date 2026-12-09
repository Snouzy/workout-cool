import { NextRequest, NextResponse } from "next/server";

import { getMobileCompatibleSession } from "@/shared/api/mobile-auth";
import {
  SESSION_NOT_FOUND,
  syncWorkoutSessionForUser,
  syncWorkoutSessionSchema,
} from "@/features/workout-session/lib/workout-session-persistence";

export async function POST(request: NextRequest) {
  try {
    const session = await getMobileCompatibleSession(request);

    if (!session?.user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const parsed = syncWorkoutSessionSchema.safeParse(await request.json());

    if (!parsed.success) {
      return NextResponse.json({ error: "Session data is required", details: parsed.error.format() }, { status: 400 });
    }

    // The owner is the authenticated user, never the userId sent in the body.
    const result = await syncWorkoutSessionForUser(parsed.data.session, session.user.id);

    if ("serverError" in result) {
      const status = result.serverError === SESSION_NOT_FOUND ? 404 : 500;
      return NextResponse.json({ error: result.serverError }, { status });
    }

    return NextResponse.json({
      success: true,
      data: result.data,
    });
  } catch (error) {
    console.error("Error in workout session sync:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
