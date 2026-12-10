import { favoriteExercisesLocal, LocalFavoriteExercise } from "@/features/workout-builder/model/favorite-exercises.local";

export interface SyncState {
  isSyncing: boolean;
  error: Error | null;
}

export interface ServerFavoriteExercise {
  exerciseId: string;
  updatedAt: string;
}

export interface FavoriteExercisesSyncDeps {
  getFavorites: () => Promise<{ data?: { favorites?: ServerFavoriteExercise[] }; serverError?: string } | undefined>;
  syncFavorites: (input: { exerciseIds: string[] }) => Promise<{ data?: { success: boolean }; serverError?: string } | undefined>;
  localStore: Pick<typeof favoriteExercisesLocal, "getAll" | "saveSynced" | "getVersion">;
  now?: () => Date;
}

export interface FavoriteExercisesSyncCoordinator {
  getState: () => SyncState;
  subscribe: (listener: (state: SyncState) => void) => () => void;
  sync: (userId?: string, options?: { force?: boolean }) => Promise<void>;
}

export function createFavoriteExercisesSyncCoordinator(deps: FavoriteExercisesSyncDeps): FavoriteExercisesSyncCoordinator {
  const getNow = deps.now ?? (() => new Date());

  let state: SyncState = { isSyncing: false, error: null };
  let inFlightPromise: Promise<void> | null = null;
  let activeUserId: string | null = null;
  let inFlightUserId: string | null = null;
  let userSessionEpoch = 0;
  let resyncRequested = false;
  const listeners = new Set<(nextState: SyncState) => void>();

  const setState = (nextState: SyncState) => {
    state = nextState;
    for (const listener of listeners) {
      listener(state);
    }
  };

  const executePass = async (runUserId: string, runSessionEpoch: number): Promise<boolean> => {
    const isSessionStale = () => activeUserId !== runUserId || userSessionEpoch !== runSessionEpoch;

    const res = await deps.getFavorites();
    if (res?.serverError) {
      throw new Error(res.serverError);
    }
    if (isSessionStale()) {
      return false;
    }

    const serverFavorites = res?.data?.favorites ?? [];
    const passSnapshotVersion = deps.localStore.getVersion();
    const localFavorites = deps.localStore.getAll();
    const snapshotById = new Map<string, LocalFavoriteExercise>(localFavorites.map((item) => [item.exerciseId, { ...item }]));
    let mergedIds = localFavorites.map((f) => f.exerciseId);
    const honoredDeleteIds = new Set<string>();

    // Honor pending deletes unless the server entry was created strictly after the local delete
    for (const localItem of localFavorites) {
      if (localItem.status !== "deleteOnSync") continue;
      const serverMatch = serverFavorites.find((s) => s.exerciseId === localItem.exerciseId);
      if (!serverMatch || localItem.updatedAt > serverMatch.updatedAt || localItem.forceDelete) {
        mergedIds = mergedIds.filter((id) => id !== localItem.exerciseId);
        honoredDeleteIds.add(localItem.exerciseId);
      }
    }

    // Remove locally synced items that no longer exist on the server
    for (const localItem of localFavorites) {
      if (localItem.status !== "synced") continue;
      const serverMatch = serverFavorites.find((s) => s.exerciseId === localItem.exerciseId);
      if (!serverMatch) {
        mergedIds = mergedIds.filter((id) => id !== localItem.exerciseId);
      }
    }

    // Add server favorites missing locally
    for (const serverItem of serverFavorites) {
      const localMatch = localFavorites.find((l) => l.exerciseId === serverItem.exerciseId);
      if (!localMatch) {
        mergedIds.push(serverItem.exerciseId);
      }
    }

    mergedIds = [...new Set(mergedIds)];

    const serverIdSet = new Set(serverFavorites.map((s) => s.exerciseId));
    const mergedIdSet = new Set(mergedIds);
    const needsServerWrite = serverIdSet.size !== mergedIdSet.size || mergedIds.some((id) => !serverIdSet.has(id));

    if (needsServerWrite) {
      const syncResult = await deps.syncFavorites({ exerciseIds: mergedIds });
      if (syncResult?.serverError) {
        throw new Error(syncResult.serverError);
      }
    }

    if (isSessionStale()) {
      return false;
    }

    // Reconcile against the latest localStorage state after the write completes so concurrent
    // user toggles (e.g. removing a favorite during a slow sync) are preserved for the next pass.
    const latestLocal = deps.localStore.getAll();
    const latestById = new Map<string, LocalFavoriteExercise>(latestLocal.map((item) => [item.exerciseId, item]));
    const syncedAt = getNow().toISOString();
    const nextLocal: LocalFavoriteExercise[] = [];
    let needsFollowUpPass = deps.localStore.getVersion() !== passSnapshotVersion;

    for (const id of mergedIds) {
      const current = latestById.get(id);
      const snap = snapshotById.get(id);
      const deletedMidWrite =
        (current?.status === "deleteOnSync" && (snap?.status !== "deleteOnSync" || current.updatedAt !== snap.updatedAt)) ||
        (!current && snap !== undefined);

      if (deletedMidWrite) {
        nextLocal.push(
          current
            ? {
                ...current,
                forceDelete: true,
              }
            : {
                exerciseId: id,
                status: "deleteOnSync",
                updatedAt: syncedAt,
                forceDelete: true,
              },
        );
        needsFollowUpPass = true;
      } else {
        nextLocal.push({
          exerciseId: id,
          status: "synced",
          updatedAt: current?.status === "synced" ? current.updatedAt : syncedAt,
        });
      }
    }

    for (const current of latestLocal) {
      if (mergedIdSet.has(current.exerciseId)) continue;
      if (current.status === "local") {
        nextLocal.push(current);
        needsFollowUpPass = true;
      } else if (current.status === "deleteOnSync" && !honoredDeleteIds.has(current.exerciseId)) {
        nextLocal.push(current);
        needsFollowUpPass = true;
      }
    }

    deps.localStore.saveSynced(nextLocal);

    return needsFollowUpPass;
  };

  const sync = (userId?: string, options?: { force?: boolean }): Promise<void> => {
    if (!userId) {
      if (activeUserId !== null) {
        activeUserId = null;
        userSessionEpoch += 1;
      }
      return Promise.resolve();
    }

    const userChanged = activeUserId !== userId;
    if (userChanged) {
      activeUserId = userId;
      userSessionEpoch += 1;
    }

    if (inFlightPromise) {
      if (options?.force || userChanged || (inFlightUserId !== null && inFlightUserId !== userId)) {
        resyncRequested = true;
      }
      return inFlightPromise;
    }

    setState({ isSyncing: true, error: null });

    inFlightPromise = (async () => {
      try {
        let shouldContinue = true;
        while (shouldContinue) {
          resyncRequested = false;
          const runUserId = activeUserId;
          const runSessionEpoch = userSessionEpoch;
          if (!runUserId) break;

          inFlightUserId = runUserId;
          try {
            const hasPendingChanges = await executePass(runUserId, runSessionEpoch);
            shouldContinue =
              hasPendingChanges ||
              resyncRequested ||
              (activeUserId !== null && (activeUserId !== runUserId || userSessionEpoch !== runSessionEpoch));
          } catch (passError) {
            if (activeUserId !== null && (activeUserId !== runUserId || userSessionEpoch !== runSessionEpoch)) {
              // Discard failures from a superseded user pass and continue with the latest user
              shouldContinue = true;
            } else if (activeUserId === null) {
              shouldContinue = false;
              break;
            } else {
              throw passError;
            }
          }
        }
        setState({ isSyncing: false, error: null });
      } catch (error) {
        console.error("Failed to sync favorites:", error);
        setState({ isSyncing: false, error: error as Error });
      } finally {
        resyncRequested = false;
        inFlightUserId = null;
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    sync,
  };
}
