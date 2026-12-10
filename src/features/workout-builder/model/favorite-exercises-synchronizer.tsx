"use client";

import { useSyncFavoriteExercises } from "../hooks/use-sync-favorite-exercises";

export function FavoriteExercisesSynchronizer() {
  useSyncFavoriteExercises();

  return null;
}
