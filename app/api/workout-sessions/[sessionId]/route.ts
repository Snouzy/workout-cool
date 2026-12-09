import { NextRequest, NextResponse } from "next/server";

import { getMobileCompatibleSession } from "@/shared/api/mobile-auth";
import { deleteWorkoutSessionForUser } from "@/features/workout-session/lib/workout-session-persistence";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ sessionId: string }> }) {
  try {
    const { sessionId } = await params;
    const session = await getMobileCompatibleSession(request);
    if (!session?.user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    // Missing and someone else's session both answer 404, so ids cannot be probed.
    const result = await deleteWorkoutSessionForUser(sessionId, session.user.id);

    if ("serverError" in result) {
      return NextResponse.json({ error: result.serverError }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting workout session:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
