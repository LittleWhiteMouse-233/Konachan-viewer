import { getDB, FavoriteRecord } from './index';

export type { FavoriteRecord };

/** Add an image to favorites with full metadata */
export async function addFavorite(data: Omit<FavoriteRecord, 'addedAt'>): Promise<void> {
  const db = await getDB();
  await db.put('favorites', {
    ...data,
    addedAt: Date.now(),
  });
}

/** Remove an image from favorites */
export async function removeFavorite(imageId: number): Promise<void> {
  const db = await getDB();
  await db.delete('favorites', imageId);
}

/** Lightweight check — does not load full record */
export async function isFavorited(imageId: number): Promise<boolean> {
  const db = await getDB();
  const record = await db.get('favorites', imageId);
  return record !== undefined;
}

/** Get a single favorite by imageId */
export async function getFavorite(imageId: number): Promise<FavoriteRecord | undefined> {
  const db = await getDB();
  return db.get('favorites', imageId);
}

/** Get all favorited image IDs (lightweight, for AppContext state) */
export async function getAllFavoriteIds(): Promise<number[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('favorites', 'by_added_at');
  return all.map(r => r.imageId);
}

/** Get all favorites with full metadata (for FavoritesPage display) */
export async function getAllFavorites(): Promise<FavoriteRecord[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('favorites', 'by_added_at');
  return all.reverse(); // newest first
}

/**
 * Convert a FavoriteRecord to the PreviewResponse shape expected by PreviewPage UI.
 * This is the single source of truth — no fallback to images store or API.
 */
export function favoriteToPreviewResponse(r: FavoriteRecord) {
  return {
    imageId: r.imageId,
    previewImgUrl: r.previewImgUrl,
    originalImgUrl: r.originalImgUrl,
    tags: r.tags,
    dimensions: r.dimensions,
    source: r.source || '',
    rating: r.rating,
    fileSize: r.fileSize,
  };
}
