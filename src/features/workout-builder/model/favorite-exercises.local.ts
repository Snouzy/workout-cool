export type SyncStatus = "local" | "synced" | "deleteOnSync";

export interface LocalFavoriteExercise {
  exerciseId: string;
  status: SyncStatus;
  updatedAt: string; // ISO date string
  forceDelete?: boolean;
}
export const FAVORITE_EXERICSES_STORAGE_KEY = "favoriteExercises";

let mutationVersion = 0;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function getVersion(): number {
  return mutationVersion;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function writeAll(favorites: LocalFavoriteExercise[], bumpMutation: boolean) {
  if (bumpMutation) {
    mutationVersion += 1;
  }

  try {
    localStorage.setItem(FAVORITE_EXERICSES_STORAGE_KEY, JSON.stringify(favorites));
  } catch (error) {
    console.error("Failed to save favorites:", error);
  }

  notifyListeners();
}

function getAll(): LocalFavoriteExercise[] {
  try {
    const stored = localStorage.getItem(FAVORITE_EXERICSES_STORAGE_KEY);
    if (!stored) return [];
    return JSON.parse(stored);
  } catch {
    return [];
  }
}

function saveAll(favorites: LocalFavoriteExercise[]) {
  writeAll(favorites, true);
}

function saveSynced(favorites: LocalFavoriteExercise[]) {
  writeAll(favorites, false);
}

function removeById(exerciseId: string) {
  const favorites = favoriteExercisesLocal.getAll();
  const existing = favorites.find((f) => f.exerciseId === exerciseId);

  if (existing) {
    if (existing.status === "local") {
      // If it was never synced, just remove it completely
      const filtered = favorites.filter((f) => f.exerciseId !== exerciseId);
      writeAll(filtered, true);
    } else if (existing.status !== "deleteOnSync") {
      // If it was synced, mark as deleteOnSync so we can remove from server later
      existing.status = "deleteOnSync";
      existing.updatedAt = new Date().toISOString();
      delete existing.forceDelete;
      writeAll(favorites, true);
    }
  }
}

function add(exerciseId: string) {
  const favorites = getAll();
  const existing = favorites.find((f) => f.exerciseId === exerciseId);
  const now = new Date().toISOString();

  if (!existing) {
    // Add new favorite
    favorites.push({ exerciseId, status: "local", updatedAt: now });
    writeAll(favorites, true);
  } else if (existing.status === "deleteOnSync") {
    // Re-add a previously deleted favorite
    existing.status = "local";
    existing.updatedAt = now;
    delete existing.forceDelete;
    writeAll(favorites, true);
  }
}

export const favoriteExercisesLocal = {
  getAll,
  saveAll,
  saveSynced,
  removeById,
  add,
  getVersion,
  subscribe,
};
