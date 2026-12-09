"use client";

import { useCallback, useEffect, useState } from "react";

import { favoriteExercisesLocal } from "@/features/workout-builder/model/favorite-exercises.local";
import { createFavoriteExercisesSyncCoordinator, SyncState } from "@/features/workout-builder/model/favorite-exercises-sync";
import { syncFavoriteExercisesAction } from "@/features/workout-builder/actions/sync-favorite-exercises.action";
import { getFavoriteExercises } from "@/features/workout-builder/actions/get-favorite-exercises.action";
import { useSession } from "@/features/auth/lib/auth-client";

const favoriteExercisesSyncCoordinator = createFavoriteExercisesSyncCoordinator({
  getFavorites: () => getFavoriteExercises(),
  syncFavorites: (input) => syncFavoriteExercisesAction(input),
  localStore: favoriteExercisesLocal,
});

export function useSyncFavoriteExercises() {
  const { data: session, isPending: isSessionLoading } = useSession();
  const [syncState, setSyncState] = useState<SyncState>(() => favoriteExercisesSyncCoordinator.getState());

  useEffect(() => {
    setSyncState(favoriteExercisesSyncCoordinator.getState());
    return favoriteExercisesSyncCoordinator.subscribe(setSyncState);
  }, []);

  const syncFavoriteExercises = useCallback(
    (options?: { force?: boolean }) => {
      return favoriteExercisesSyncCoordinator.sync(session?.user?.id, options);
    },
    [session?.user?.id],
  );

  useEffect(() => {
    if (isSessionLoading) return;

    if (session?.user?.id) {
      void syncFavoriteExercises();
    } else {
      void favoriteExercisesSyncCoordinator.sync(undefined);
    }
  }, [session?.user?.id, isSessionLoading, syncFavoriteExercises]);

  return {
    syncState,
    syncFavoriteExercises,
  };
}
