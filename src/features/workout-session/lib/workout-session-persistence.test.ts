import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  workoutSession: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
  exercise: {
    findMany: vi.fn(),
  },
}));

vi.mock("@/shared/lib/prisma", () => ({ prisma: prismaMock }));

import {
  SESSION_NOT_FOUND,
  deleteWorkoutSessionForUser,
  getWorkoutSessionsForUser,
  syncWorkoutSessionForUser,
  syncWorkoutSessionSchema,
  type SyncWorkoutSessionInput,
} from "./workout-session-persistence";

const ALICE = "user-alice";
const MALLORY = "user-mallory";

const session = (overrides: Partial<SyncWorkoutSessionInput> = {}): SyncWorkoutSessionInput => ({
  id: "session-1",
  userId: ALICE,
  startedAt: "2026-12-09T10:00:00.000Z",
  exercises: [{ id: "exercise-1", order: 0, sets: [] }],
  status: "completed",
  muscles: [],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  prismaMock.exercise.findMany.mockResolvedValue([{ id: "exercise-1" }]);
  prismaMock.workoutSession.upsert.mockImplementation(async ({ where }) => ({ id: where.id }));
});

describe("syncWorkoutSessionForUser", () => {
  it("creates a new session owned by the authenticated user, whatever userId the body claims", async () => {
    prismaMock.workoutSession.findUnique.mockResolvedValue(null);

    const result = await syncWorkoutSessionForUser(session({ userId: ALICE }), MALLORY);

    expect(result).toEqual({ data: { id: "session-1" } });
    const { create } = prismaMock.workoutSession.upsert.mock.calls[0][0];
    expect(create.userId).toBe(MALLORY);
  });

  it("updates a session the caller already owns", async () => {
    prismaMock.workoutSession.findUnique.mockResolvedValue({ userId: ALICE });

    const result = await syncWorkoutSessionForUser(session(), ALICE);

    expect(result).toEqual({ data: { id: "session-1" } });
    expect(prismaMock.workoutSession.upsert).toHaveBeenCalledOnce();
  });

  it("refuses to rewrite a session that belongs to another user", async () => {
    prismaMock.workoutSession.findUnique.mockResolvedValue({ userId: ALICE });

    const result = await syncWorkoutSessionForUser(session(), MALLORY);

    expect(result).toEqual({ serverError: SESSION_NOT_FOUND });
    expect(prismaMock.workoutSession.upsert).not.toHaveBeenCalled();
  });

  it("rejects unknown exercises before writing", async () => {
    prismaMock.workoutSession.findUnique.mockResolvedValue(null);
    prismaMock.exercise.findMany.mockResolvedValue([]);

    const result = await syncWorkoutSessionForUser(session(), ALICE);

    expect(result).toEqual({ serverError: "Exercises not found: exercise-1" });
    expect(prismaMock.workoutSession.upsert).not.toHaveBeenCalled();
  });

  it("accepts payloads without userId, or with null, from older clients", () => {
    const { userId: _userId, ...withoutUserId } = session();
    expect(syncWorkoutSessionSchema.safeParse({ session: withoutUserId }).success).toBe(true);
    expect(syncWorkoutSessionSchema.safeParse({ session: { ...withoutUserId, userId: null } }).success).toBe(true);
  });
});

describe("syncWorkoutSessionSchema", () => {
  const parseSet = (values: object) => {
    const set = { id: "set-1", setIndex: 0, types: ["REPS", "WEIGHT"], completed: true, ...values };
    const body = JSON.parse(JSON.stringify({ session: session({ exercises: [{ id: "exercise-1", order: 0, sets: [set as never] }] }) }));
    const result = syncWorkoutSessionSchema.safeParse(body);
    return result.success ? result.data.session.exercises[0].sets[0] : null;
  };

  // What the set form builds when only the second column is touched.
  const secondColumnOnly = <T>(value: T) => {
    const values: T[] = [];
    values[1] = value;
    return values;
  };

  it("accepts a set where only the second column has a value", () => {
    expect(parseSet({ valuesInt: secondColumnOnly(60), valuesSec: secondColumnOnly(30) })).toMatchObject({
      valuesInt: [0, 60],
      valuesSec: [0, 30],
    });
  });

  it("keeps pounds in the second column", () => {
    expect(parseSet({ valuesInt: [10, 135], units: secondColumnOnly("lbs") })).toMatchObject({
      valuesInt: [10, 135],
      units: ["kg", "lbs"],
    });
  });

  it("leaves a set without gaps unchanged", () => {
    const values = { valuesInt: [0, 62.5], valuesSec: [], units: ["lbs", "kg"] };
    expect(parseSet(values)).toMatchObject(values);
  });

  it("still rejects values of the wrong type", () => {
    expect(parseSet({ valuesInt: ["10", 60] })).toBeNull();
    expect(parseSet({ units: [null, "stone"] })).toBeNull();
  });
});

describe("deleteWorkoutSessionForUser", () => {
  it("deletes only within the caller's own sessions", async () => {
    prismaMock.workoutSession.deleteMany.mockResolvedValue({ count: 1 });

    const result = await deleteWorkoutSessionForUser("session-1", ALICE);

    expect(result).toEqual({ success: true });
    expect(prismaMock.workoutSession.deleteMany).toHaveBeenCalledWith({ where: { id: "session-1", userId: ALICE } });
  });

  it("answers not found for another user's session, without deleting it", async () => {
    prismaMock.workoutSession.deleteMany.mockResolvedValue({ count: 0 });

    const result = await deleteWorkoutSessionForUser("session-1", MALLORY);

    expect(result).toEqual({ serverError: SESSION_NOT_FOUND });
    expect(prismaMock.workoutSession.deleteMany).toHaveBeenCalledWith({ where: { id: "session-1", userId: MALLORY } });
  });
});

describe("getWorkoutSessionsForUser", () => {
  it("reads only the given owner's sessions", async () => {
    prismaMock.workoutSession.findMany.mockResolvedValue([]);

    await getWorkoutSessionsForUser(ALICE);

    expect(prismaMock.workoutSession.findMany.mock.calls[0][0].where).toEqual({ userId: ALICE });
  });
});
