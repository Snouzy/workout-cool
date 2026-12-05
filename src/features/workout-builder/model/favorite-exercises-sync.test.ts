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
});
