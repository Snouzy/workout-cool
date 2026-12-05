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
  let resyncRequested = false;
  let forcedDeleteIds = new Set<string>();
  const listeners = new Set<(nextState: SyncState) => void>();

  const setState = (nextState: SyncState) => {
    state = nextState;
    for (const listener of listeners) {
      listener(state);
    }
  };

  const executePass = async (runUserId: string): Promise<boolean> => {
    const res = await deps.getFavorites();
    if (res?.serverError) {
      throw new Error(res.serverError);
    }
    if (activeUserId !== runUserId) {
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
      if (!serverMatch || localItem.updatedAt > serverMatch.updatedAt || forcedDeleteIds.has(localItem.exerciseId)) {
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

    if (activeUserId !== runUserId) {
      return false;
    }

    // Reconcile against the latest localStorage state after the write completes so concurrent
    // user toggles (e.g. removing a favorite during a slow sync) are preserved for the next pass.
    const latestLocal = deps.localStore.getAll();
    const latestById = new Map<string, LocalFavoriteExercise>(latestLocal.map((item) => [item.exerciseId, item]));
    const syncedAt = getNow().toISOString();
    const nextLocal: LocalFavoriteExercise[] = [];
    let needsFollowUpPass = deps.localStore.getVersion() !== passSnapshotVersion;
    const nextForcedDeletes = new Set<string>();

    for (const id of mergedIds) {
      const current = latestById.get(id);
      const snap = snapshotById.get(id);
      const deletedMidWrite =
        (current?.status === "deleteOnSync" && (snap?.status !== "deleteOnSync" || current.updatedAt !== snap.updatedAt)) ||
        (!current && snap !== undefined);

      if (deletedMidWrite) {
        nextLocal.push(
          current ?? {
            exerciseId: id,
            status: "deleteOnSync",
            updatedAt: syncedAt,
          },
        );
        nextForcedDeletes.add(id);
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
        if (forcedDeleteIds.has(current.exerciseId)) {
          nextForcedDeletes.add(current.exerciseId);
        }
        needsFollowUpPass = true;
      }
    }

    forcedDeleteIds = nextForcedDeletes;
    deps.localStore.saveSynced(nextLocal);

    return needsFollowUpPass;
  };

  const sync = (userId?: string, options?: { force?: boolean }): Promise<void> => {
    if (!userId) {
      return Promise.resolve();
    }

    activeUserId = userId;

    if (inFlightPromise) {
      if (options?.force) {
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
          if (!runUserId) break;
          const hasPendingChanges = await executePass(runUserId);
          shouldContinue = hasPendingChanges || resyncRequested;
        }
        setState({ isSyncing: false, error: null });
      } catch (error) {
        console.error("Failed to sync favorites:", error);
        setState({ isSyncing: false, error: error as Error });
      } finally {
        resyncRequested = false;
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
