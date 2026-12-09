import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";

import { WeightProgressionResponse, StatisticsErrorResponse } from "@/shared/types/statistics.types";
import { convertWeight } from "@/shared/lib/weight-conversion";
import { prisma } from "@/shared/lib/prisma";
import { PremiumService } from "@/shared/lib/premium/premium.service";
import { STATISTICS_TIMEFRAMES, DEFAULT_TIMEFRAME, TIMEFRAME_DAYS } from "@/shared/constants/statistics";
import { getMobileCompatibleSession } from "@/shared/api/mobile-auth";

const timeframeSchema = z.enum([
  STATISTICS_TIMEFRAMES.FOUR_WEEKS,
  STATISTICS_TIMEFRAMES.EIGHT_WEEKS,
  STATISTICS_TIMEFRAMES.TWELVE_WEEKS,
  STATISTICS_TIMEFRAMES.ONE_YEAR,
]);

export async function GET(request: NextRequest, { params }: { params: Promise<{ exerciseId: string }> }) {
  try {
    // Get user session
    const session = await getMobileCompatibleSession(request);
    const user = session?.user;

    if (!user) {
      const errorResponse: StatisticsErrorResponse = {
        error: "UNAUTHORIZED",
        message: "Authentication required",
      };
      return NextResponse.json(errorResponse, { status: 401 });
    }

    // Check premium status
    const premiumStatus = await PremiumService.checkUserPremiumStatus(user.id);

    if (!premiumStatus.isPremium) {
      const errorResponse: StatisticsErrorResponse = {
        error: "PREMIUM_REQUIRED",
        message: "Exercise statistics is a premium feature",
        isPremium: false,
      };
      return NextResponse.json(errorResponse, { status: 403 });
    }

    // Parse timeframe
    const { searchParams } = new URL(request.url);
    const timeframeRaw = searchParams.get("timeframe") || DEFAULT_TIMEFRAME;

    const timeframeParsed = timeframeSchema.safeParse(timeframeRaw);
    if (!timeframeParsed.success) {
      const errorResponse: StatisticsErrorResponse = {
        error: "INVALID_PARAMETERS",
        message: "Invalid timeframe parameter",
      };
      return NextResponse.json(errorResponse, { status: 400 });
    }

    const timeframe = timeframeParsed.data;

    // Calculate date range (ensuring we're working with UTC dates to avoid timezone issues)
    const endDate = new Date();
    const startDate = new Date();

    const daysToSubtract = TIMEFRAME_DAYS[timeframe];
    if (timeframe === STATISTICS_TIMEFRAMES.ONE_YEAR) {
      startDate.setFullYear(startDate.getFullYear() - 1);
    } else {
      startDate.setDate(startDate.getDate() - daysToSubtract);
    }

    // Set time to start and end of day in UTC
    startDate.setUTCHours(0, 0, 0, 0);
    endDate.setUTCHours(23, 59, 59, 999);

    const { exerciseId } = await params;

    // Fetch weight progression data
    const workoutSessionExercises = await prisma.workoutSessionExercise.findMany({
      where: {
        exerciseId,
        workoutSession: {
          userId: user.id,
          startedAt: {
            gte: startDate,
            lte: endDate,
          },
        },
      },
      include: {
        workoutSession: {
          select: {
            startedAt: true,
          },
        },
        sets: {
          where: {
            completed: true,
            types: {
              has: "WEIGHT",
            },
          },
          orderBy: {
            setIndex: "asc",
          },
        },
      },
      orderBy: {
        workoutSession: {
          startedAt: "asc",
        },
      },
    });

    // Group by session and find max weight per session
    const sessionMaxWeights = new Map<string, { date: Date; maxWeight: number }>();
    console.log("sessionMaxWeights:", sessionMaxWeights);

    workoutSessionExercises.forEach((sessionExercise) => {
      const sessionDate = sessionExercise.workoutSession.startedAt.toISOString().split("T")[0];
      let maxWeight = 0;

      sessionExercise.sets.forEach((set) => {
        // Find weight value from arrays
        const weightIndex = set.types.indexOf("WEIGHT");
        if (weightIndex !== -1 && set.valuesInt && set.valuesInt[weightIndex]) {
          const rawWeight = set.valuesInt[weightIndex];
          // Normalize lbs -> kg so the trend line is unit-consistent
          // (users can switch units or mix them across sessions).
          const unit = set.units?.[weightIndex] === "lbs" ? "lbs" : "kg";
          const weight = convertWeight(rawWeight, unit, "kg");
          if (weight > maxWeight) {
            maxWeight = weight;
          }
        }
      });

      if (maxWeight > 0) {
        const currentMax = sessionMaxWeights.get(sessionDate);
        if (!currentMax || maxWeight > currentMax.maxWeight) {
          sessionMaxWeights.set(sessionDate, {
            date: sessionExercise.workoutSession.startedAt,
            maxWeight: maxWeight,
          });
        }
      }
    });

    // Convert to array format
    const weightProgression = Array.from(sessionMaxWeights.values())
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map(({ date, maxWeight }) => ({
        date: date.toISOString(),
        weight: Math.round(maxWeight * 10) / 10, // lbs → kg conversion gives values like 45.359237
      }));

    const response: WeightProgressionResponse = {
      exerciseId,
      timeframe,
      data: weightProgression,
      count: weightProgression.length,
    };

    // Add cache headers - 1 hour cache (disabled for debugging)
    const headers = new Headers();
    // Temporarily disable cache for debugging
    headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    headers.set("Pragma", "no-cache");
    headers.set("Expires", "0");
    // Original: headers.set("Cache-Control", "private, max-age=3600, stale-while-revalidate=86400");

    return NextResponse.json(response, { headers });
  } catch (error) {
    console.error("Error fetching weight progression:", error);
    const errorResponse: StatisticsErrorResponse = {
      error: "INTERNAL_SERVER_ERROR",
      message: "Failed to fetch weight progression",
    };
    return NextResponse.json(errorResponse, { status: 500 });
  }
}
