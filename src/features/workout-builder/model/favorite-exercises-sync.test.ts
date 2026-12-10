import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FAVORITE_EXERICSES_STORAGE_KEY, favoriteExercisesLocal } from "./favorite-exercises.local";
import { createFavoriteExercisesSyncCoordinator, ServerFavoriteExercise } from "./favorite-exercises-sync";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("favoriteExercisesSyncCoordinator", () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalLocalStorage) {
      Object.defineProperty(globalThis, "localStorage", {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });

  it("coalesces concurrent mount sync calls into a single server read", async () => {
    const serverState: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T09:00:00.000Z" }];
    favoriteExercisesLocal.saveAll([{ exerciseId: "ex-1", status: "synced", updatedAt: "2026-12-05T09:00:00.000Z" }]);

    const deferredRead = createDeferred<{ data: { favorites: ServerFavoriteExercise[] } }>();
    const getFavorites = vi.fn(() => deferredRead.promise);
    const syncFavorites = vi.fn(async () => ({ data: { success: true } }));

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    const p1 = coordinator.sync("user-1");
    const p2 = coordinator.sync("user-1");
    const p3 = coordinator.sync("user-1");
    const p4 = coordinator.sync("user-1");

    expect(coordinator.getState().isSyncing).toBe(true);
    expect(getFavorites).toHaveBeenCalledTimes(1);

    deferredRead.resolve({ data: { favorites: serverState } });
    await Promise.all([p1, p2, p3, p4]);

    expect(getFavorites).toHaveBeenCalledTimes(1);
    expect(syncFavorites).not.toHaveBeenCalled();
    expect(coordinator.getState()).toEqual({ isSyncing: false, error: null });
  });

  it("keeps favorite removed when user toggles during overlapping slow mount syncs (#260)", async () => {
    let serverRows: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T09:00:00.000Z" }];
    favoriteExercisesLocal.saveAll([{ exerciseId: "ex-1", status: "synced", updatedAt: "2026-12-05T09:00:00.000Z" }]);

    const firstRead = createDeferred<{ data: { favorites: ServerFavoriteExercise[] } }>();
    let readCount = 0;

    const getFavorites = vi.fn(async () => {
      readCount += 1;
      if (readCount === 1) {
        return firstRead.promise;
      }
      return { data: { favorites: serverRows } };
    });

    const writeHistory: string[][] = [];
    const syncFavorites = vi.fn(async ({ exerciseIds }: { exerciseIds: string[] }) => {
      writeHistory.push([...exerciseIds]);
      const nowIso = new Date().toISOString();
      const existingById = new Map(serverRows.map((row) => [row.exerciseId, row]));
      serverRows = exerciseIds.map((id) => existingById.get(id) ?? { exerciseId: id, updatedAt: nowIso });
      return { data: { success: true } };
    });

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    // Four components trigger mount sync concurrently on slow connection
    const mountSyncs = Promise.all([
      coordinator.sync("user-1"),
      coordinator.sync("user-1"),
      coordinator.sync("user-1"),
      coordinator.sync("user-1"),
    ]);

    // User taps "Remove from favorites" 700ms after mount while read is still in flight
    vi.advanceTimersByTime(700);
    favoriteExercisesLocal.removeById("ex-1");
    const clickSync = coordinator.sync("user-1", { force: true });

    // Slow network resolves the initial server read
    vi.advanceTimersByTime(500);
    firstRead.resolve({ data: { favorites: [{ exerciseId: "ex-1", updatedAt: "2026-12-05T09:00:00.000Z" }] } });
    await Promise.all([mountSyncs, clickSync]);

    // Simulate navigating away and back / remounting
    await coordinator.sync("user-1");

    expect(serverRows).toEqual([]);
    expect(favoriteExercisesLocal.getAll()).toEqual([]);
    expect(writeHistory).toEqual([[]]);
  });

  it("removes favorite even when deleted mid-upload before server write completes", async () => {
    let serverRows: ServerFavoriteExercise[] = [];
    favoriteExercisesLocal.add("ex-1");

    const firstWrite = createDeferred<{ data: { success: boolean } }>();
    let writeCount = 0;

    const getFavorites = vi.fn(async () => ({ data: { favorites: serverRows } }));
    const syncFavorites = vi.fn(async ({ exerciseIds }: { exerciseIds: string[] }) => {
      writeCount += 1;
      const nowIso = new Date().toISOString();
      serverRows = exerciseIds.map((id) => ({ exerciseId: id, updatedAt: nowIso }));
      if (writeCount === 1) {
        return firstWrite.promise;
      }
      return { data: { success: true } };
    });

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    const initialSync = coordinator.sync("user-1");
    // Wait until getFavorites resolves and first write is in flight
    await vi.waitFor(() => expect(syncFavorites).toHaveBeenCalledTimes(1));

    // User removes ex-1 while the upload containing ex-1 is still in flight
    vi.advanceTimersByTime(100);
    favoriteExercisesLocal.removeById("ex-1");
    const clickSync = coordinator.sync("user-1", { force: true });

    // Server clock assigns a newer updatedAt when first write completes
    vi.advanceTimersByTime(400);
    serverRows = [{ exerciseId: "ex-1", updatedAt: new Date().toISOString() }];
    firstWrite.resolve({ data: { success: true } });

    await Promise.all([initialSync, clickSync]);

    expect(syncFavorites).toHaveBeenCalledTimes(2);
    expect(serverRows).toEqual([]);
    expect(favoriteExercisesLocal.getAll()).toEqual([]);
  });

  it("preserves re-added favorite when added while a deletion write is in flight", async () => {
    let serverRows: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T09:00:00.000Z" }];
    favoriteExercisesLocal.saveAll([{ exerciseId: "ex-1", status: "deleteOnSync", updatedAt: "2026-12-05T09:30:00.000Z" }]);

    const firstWrite = createDeferred<{ data: { success: boolean } }>();
    let writeCount = 0;

    const getFavorites = vi.fn(async () => ({ data: { favorites: serverRows } }));
    const syncFavorites = vi.fn(async ({ exerciseIds }: { exerciseIds: string[] }) => {
      writeCount += 1;
      serverRows = exerciseIds.map((id) => ({ exerciseId: id, updatedAt: new Date().toISOString() }));
      if (writeCount === 1) {
        return firstWrite.promise;
      }
      return { data: { success: true } };
    });

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    const syncPromise = coordinator.sync("user-1");
    await vi.waitFor(() => expect(syncFavorites).toHaveBeenCalledTimes(1));

    vi.advanceTimersByTime(100);
    favoriteExercisesLocal.add("ex-1");
    const addSync = coordinator.sync("user-1", { force: true });

    vi.advanceTimersByTime(200);
    firstWrite.resolve({ data: { success: true } });
    await Promise.all([syncPromise, addSync]);

    expect(syncFavorites).toHaveBeenCalledTimes(2);
    expect(serverRows.map((r) => r.exerciseId)).toEqual(["ex-1"]);
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-1", status: "synced" }),
    ]);
  });

  it("keeps deleteOnSync tombstone when server write fails and completes delete on retry", async () => {
    let serverRows: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T09:00:00.000Z" }];
    favoriteExercisesLocal.saveAll([{ exerciseId: "ex-1", status: "deleteOnSync", updatedAt: "2026-12-05T09:30:00.000Z" }]);

    let shouldFail = true;
    const getFavorites = vi.fn(async () => ({ data: { favorites: serverRows } }));
    const syncFavorites = vi.fn(async ({ exerciseIds }: { exerciseIds: string[] }) => {
      if (shouldFail) {
        return { serverError: "Database timeout" };
      }
      serverRows = exerciseIds.map((id) => ({ exerciseId: id, updatedAt: new Date().toISOString() }));
      return { data: { success: true } };
    });

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    await coordinator.sync("user-1");

    expect(coordinator.getState().isSyncing).toBe(false);
    expect(coordinator.getState().error?.message).toBe("Database timeout");
    expect(JSON.parse(globalThis.localStorage.getItem(FAVORITE_EXERICSES_STORAGE_KEY) ?? "[]")).toEqual([
      expect.objectContaining({ exerciseId: "ex-1", status: "deleteOnSync" }),
    ]);

    shouldFail = false;
    await coordinator.sync("user-1");

    expect(coordinator.getState()).toEqual({ isSyncing: false, error: null });
    expect(serverRows).toEqual([]);
    expect(favoriteExercisesLocal.getAll()).toEqual([]);
  });

  it("keeps newer remote favorite over an older offline deleteOnSync", async () => {
    const serverRows: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T10:05:00.000Z" }];
    favoriteExercisesLocal.saveAll([{ exerciseId: "ex-1", status: "deleteOnSync", updatedAt: "2026-12-05T09:30:00.000Z" }]);

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites: vi.fn(async () => ({ data: { favorites: serverRows } })),
      syncFavorites: vi.fn(async () => ({ data: { success: true } })),
      localStore: favoriteExercisesLocal,
    });

    await coordinator.sync("user-1");

    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-1", status: "synced" }),
    ]);
  });

  it("resynchronizes for the new user when account switches during an active sync", async () => {
    let currentSessionUser = "user-a";
    const firstRead = createDeferred<{ data: { favorites: ServerFavoriteExercise[] } }>();

    const getFavorites = vi.fn(async () => {
      if (currentSessionUser === "user-a") {
        return firstRead.promise;
      }
      return { data: { favorites: [{ exerciseId: "ex-b", updatedAt: "2026-12-05T10:00:00.000Z" }] } };
    });
    const syncFavorites = vi.fn(async () => ({ data: { success: true } }));

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    const userASync = coordinator.sync("user-a");
    expect(getFavorites).toHaveBeenCalledTimes(1);

    // Switch account while User A sync is still in flight (without force)
    currentSessionUser = "user-b";
    const userBSync = coordinator.sync("user-b");
    expect(getFavorites).toHaveBeenCalledTimes(1);

    firstRead.resolve({ data: { favorites: [{ exerciseId: "ex-a", updatedAt: "2026-12-05T09:00:00.000Z" }] } });
    await Promise.all([userASync, userBSync]);

    expect(getFavorites).toHaveBeenCalledTimes(2);
    expect(syncFavorites).not.toHaveBeenCalled();
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-b", status: "synced" }),
    ]);
    expect(coordinator.getState()).toEqual({ isSyncing: false, error: null });
  });

  it("isolates stale account data and ignores stale errors after switching accounts", async () => {
    let currentSessionUser = "user-a";
    const firstRead = createDeferred<{ data: { favorites: ServerFavoriteExercise[] } }>();

    const userBFavorites: ServerFavoriteExercise[] = [{ exerciseId: "ex-b", updatedAt: "2026-12-05T10:00:00.000Z" }];
    const getFavorites = vi.fn(
      async (): Promise<{ data?: { favorites?: ServerFavoriteExercise[] }; serverError?: string }> => {
        if (getFavorites.mock.calls.length === 1) {
          return firstRead.promise;
        }
        return { data: { favorites: userBFavorites } };
      },
    );
    const syncFavorites = vi.fn(async () => ({ data: { success: true } }));

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    const userASync = coordinator.sync("user-a");

    // Simulate logout -> login as User B with User B's local favorite already saved
    currentSessionUser = "user-b";
    favoriteExercisesLocal.saveAll([{ exerciseId: "ex-b", status: "synced", updatedAt: "2026-12-05T10:00:00.000Z" }]);
    const userBSync = coordinator.sync(currentSessionUser);

    // Resolve stale User A response; must not overwrite User B's local state
    firstRead.resolve({ data: { favorites: [{ exerciseId: "ex-a-stale", updatedAt: "2026-12-05T09:00:00.000Z" }] } });
    await Promise.all([userASync, userBSync]);

    expect(syncFavorites).not.toHaveBeenCalled();
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-b", status: "synced" }),
    ]);

    // Also verify stale error from previous user after account switch does not block new user's sync
    const failingRead = createDeferred<{ data?: { favorites: ServerFavoriteExercise[] }; serverError?: string }>();
    getFavorites.mockImplementationOnce(() => failingRead.promise);
    const secondASync = coordinator.sync("user-a");
    const secondBSync = coordinator.sync("user-b");
    failingRead.resolve({ serverError: "Session expired for user-a" });
    await Promise.all([secondASync, secondBSync]);

    expect(coordinator.getState()).toEqual({ isSyncing: false, error: null });
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-b", status: "synced" }),
    ]);
  });

  it("handles logout and multiple rapid account changes during sync without parallel passes", async () => {
    const firstRead = createDeferred<{ data: { favorites: ServerFavoriteExercise[] } }>();
    let requestedCount = 0;

    const getFavorites = vi.fn(async () => {
      requestedCount += 1;
      if (requestedCount === 1) {
        return firstRead.promise;
      }
      return { data: { favorites: [{ exerciseId: "ex-c", updatedAt: "2026-12-05T10:00:00.000Z" }] } };
    });
    const syncFavorites = vi.fn(async () => ({ data: { success: true } }));

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    const pA = coordinator.sync("user-a");
    const pLogout = coordinator.sync(undefined);
    const pB = coordinator.sync("user-b");
    const pC = coordinator.sync("user-c");

    expect(getFavorites).toHaveBeenCalledTimes(1);

    firstRead.resolve({ data: { favorites: [{ exerciseId: "ex-a", updatedAt: "2026-12-05T09:00:00.000Z" }] } });
    await Promise.all([pA, pLogout, pB, pC]);

    // Runs follow-up once for user-c only, skipping superseded user-b
    expect(getFavorites).toHaveBeenCalledTimes(2);
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-c", status: "synced" }),
    ]);
  });

  it("persists forced deletion intent across failed follow-up and page reload even when server timestamp is newer", async () => {
    let serverRows: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T09:00:00.000Z" }];
    favoriteExercisesLocal.saveAll([
      { exerciseId: "ex-1", status: "synced", updatedAt: "2026-12-05T09:00:00.000Z" },
      { exerciseId: "ex-2", status: "local", updatedAt: "2026-12-05T09:59:00.000Z" },
    ]);

    const firstWrite = createDeferred<{ data: { success: boolean } }>();
    let writeCount = 0;

    const getFavorites = vi.fn(async () => ({ data: { favorites: serverRows } }));
    const syncFavorites = vi.fn(async ({ exerciseIds }: { exerciseIds: string[] }) => {
      writeCount += 1;
      if (writeCount === 1) {
        return firstWrite.promise;
      }
      if (writeCount === 2) {
        // Follow-up sync fails after user already clicked remove during write #1
        return { serverError: "Temporary network failure" };
      }
      serverRows = exerciseIds.map((id) => ({ exerciseId: id, updatedAt: new Date().toISOString() }));
      return { data: { success: true } };
    });

    const coordinatorBeforeReload = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    const initialSync = coordinatorBeforeReload.sync("user-1");
    await vi.waitFor(() => expect(syncFavorites).toHaveBeenCalledTimes(1));

    // User removes ex-1 at 10:00:00.100Z while Pass 1 write is still in flight
    vi.advanceTimersByTime(100);
    favoriteExercisesLocal.removeById("ex-1");
    const deleteSync = coordinatorBeforeReload.sync("user-1", { force: true });

    // Server finishes Pass 1 write later at 10:00:01.000Z (strictly newer updatedAt than user click)
    vi.advanceTimersByTime(900);
    const serverWrittenAt = new Date().toISOString();
    serverRows = [
      { exerciseId: "ex-1", updatedAt: serverWrittenAt },
      { exerciseId: "ex-2", updatedAt: serverWrittenAt },
    ];
    firstWrite.resolve({ data: { success: true } });

    await Promise.all([initialSync, deleteSync]);

    // Follow-up Pass 2 failed: forced deletion intent must be persisted in localStorage
    expect(writeCount).toBe(2);
    expect(coordinatorBeforeReload.getState().error?.message).toBe("Temporary network failure");
    const persistedJson = globalThis.localStorage.getItem(FAVORITE_EXERICSES_STORAGE_KEY);
    expect(persistedJson).not.toBeNull();
    expect(JSON.parse(persistedJson ?? "[]")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          exerciseId: "ex-1",
          status: "deleteOnSync",
          forceDelete: true,
        }),
      ]),
    );

    // Simulate page reload: fresh storage snapshot + fresh coordinator instance (no shared in-memory state)
    const reloadedStorage = createMemoryStorage();
    reloadedStorage.setItem(FAVORITE_EXERICSES_STORAGE_KEY, persistedJson ?? "[]");
    Object.defineProperty(globalThis, "localStorage", {
      value: reloadedStorage,
      configurable: true,
      writable: true,
    });

    const coordinatorAfterReload = createFavoriteExercisesSyncCoordinator({
      getFavorites,
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    await coordinatorAfterReload.sync("user-1");

    expect(writeCount).toBe(3);
    expect(coordinatorAfterReload.getState()).toEqual({ isSyncing: false, error: null });
    expect(serverRows.map((r) => r.exerciseId)).toEqual(["ex-2"]);
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-2", status: "synced" }),
    ]);
  });

  it("clears persisted forceDelete marker only after retry confirms server deletion", async () => {
    let serverRows: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T10:05:00.000Z" }];
    favoriteExercisesLocal.saveAll([
      {
        exerciseId: "ex-1",
        status: "deleteOnSync",
        updatedAt: "2026-12-05T09:30:00.000Z",
        forceDelete: true,
      },
    ]);

    let shouldFail = true;
    const syncFavorites = vi.fn(async ({ exerciseIds }: { exerciseIds: string[] }) => {
      if (shouldFail) {
        return { serverError: "Database unavailable" };
      }
      serverRows = exerciseIds.map((id) => ({ exerciseId: id, updatedAt: new Date().toISOString() }));
      return { data: { success: true } };
    });

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites: vi.fn(async () => ({ data: { favorites: serverRows } })),
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    await coordinator.sync("user-1");

    expect(coordinator.getState().error?.message).toBe("Database unavailable");
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-1", status: "deleteOnSync", forceDelete: true }),
    ]);

    shouldFail = false;
    await coordinator.sync("user-1");

    expect(coordinator.getState()).toEqual({ isSyncing: false, error: null });
    expect(serverRows).toEqual([]);
    expect(favoriteExercisesLocal.getAll()).toEqual([]);
  });

  it("clears forceDelete when a previously deleted favorite is re-added locally", async () => {
    let serverRows: ServerFavoriteExercise[] = [{ exerciseId: "ex-1", updatedAt: "2026-12-05T10:05:00.000Z" }];
    favoriteExercisesLocal.saveAll([
      {
        exerciseId: "ex-1",
        status: "deleteOnSync",
        updatedAt: "2026-12-05T09:30:00.000Z",
        forceDelete: true,
      },
    ]);

    favoriteExercisesLocal.add("ex-1");
    expect(favoriteExercisesLocal.getAll()).toEqual([
      { exerciseId: "ex-1", status: "local", updatedAt: "2026-12-05T10:00:00.000Z" },
    ]);

    const syncFavorites = vi.fn(async ({ exerciseIds }: { exerciseIds: string[] }) => {
      serverRows = exerciseIds.map((id) => ({ exerciseId: id, updatedAt: new Date().toISOString() }));
      return { data: { success: true } };
    });

    const coordinator = createFavoriteExercisesSyncCoordinator({
      getFavorites: vi.fn(async () => ({ data: { favorites: serverRows } })),
      syncFavorites,
      localStore: favoriteExercisesLocal,
    });

    await coordinator.sync("user-1");

    expect(serverRows.map((r) => r.exerciseId)).toEqual(["ex-1"]);
    expect(favoriteExercisesLocal.getAll()).toEqual([
      expect.objectContaining({ exerciseId: "ex-1", status: "synced" }),
    ]);
  });
});
