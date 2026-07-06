import { getDB, type ImageRecord } from './index';
import type { PreviewResponse } from '../api/client';

export type { ImageRecord };

/** Cache TTL: 10 minutes. If ANY image in a tagsQuery+page batch is older,
 *  the entire batch is considered expired. */
export const OVERVIEW_CACHE_TTL = 10 * 60 * 1000;

/**
 * Sentinel value stored in IndexedDB for an empty tags query.
 *
 * Background: `mergeAndPut` uses `||` to decide overwrite vs preserve,
 * so `''` (falsy) is always treated as "no value" and never overwrites
 * an existing DB field. If an image was first cached under `?tags=tt`
 * (tagsQuery='tt') and the user later returns to the no-tags overview,
 * the `''` → `'tt'` deadlock means:
 *   1. `getOverviewPage('', page)` won't find the record (compound index
 *      query uses `['tt', page]`, not `['', page]`).
 *   2. Even if cache expires and is re-fetched, `mergeAndPut` preserves
 *      the old `'tt'` because `'' || 'tt'` → `'tt'`.
 *
 * Using a truthy sentinel (`__EMPTY_TAGS__`) fixes both: the compound
 * index query matches, and the sentinel overwrites the old value on re-fetch.
 */
export const EMPTY_TAGS_SENTINEL = '__EMPTY_TAGS__';

/**
 * Normalize a tags query for storage and lookup.
 *
 * An empty or blank string is converted to `EMPTY_TAGS_SENTINEL`;
 * all other values are returned as-is (trimmed).
 * Call this before any IndexedDB operation involving `tagsQuery`.
 */
export function normalizeTagsQuery(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : EMPTY_TAGS_SENTINEL;
}

// ============================================================
// Internal helpers
// ============================================================

/**
 * Merge an incoming record with the existing DB entry (if any).
 * Non-empty fields in `incoming` overwrite existing values.
 * Empty fields (empty string, empty array, zero) keep the existing value.
 */
async function mergeAndPut(incoming: ImageRecord): Promise<void> {
  const db = await getDB();
  const existing = await db.get('images', incoming.imageId);

  const merged: ImageRecord = existing
    ? {
        imageId: incoming.imageId,
        thumbnailImgUrl: incoming.thumbnailImgUrl || existing.thumbnailImgUrl,
        previewImgUrl: incoming.previewImgUrl || existing.previewImgUrl,
        originalImgUrl: incoming.originalImgUrl || existing.originalImgUrl,
        tags: incoming.tags.length > 0 ? incoming.tags : existing.tags,
        dimensions: incoming.dimensions || existing.dimensions,
        source: incoming.source || existing.source,
        rating: incoming.rating || existing.rating,
        fileSize: incoming.fileSize || existing.fileSize,
        page: incoming.page || existing.page,
        tagsQuery: incoming.tagsQuery || existing.tagsQuery,
        cachedAt: incoming.cachedAt || existing.cachedAt,
      }
    : incoming;

  await db.put('images', merged);
}

// ============================================================
// Single-record operations
// ============================================================

/**
 * Save/update an image cache entry.
 * Performs a read-modify-write merge: non-empty fields overwrite, empty
 * fields preserve existing values. This prevents e.g. PreviewPage from
 * blanking out thumbnailImgUrl cached by the overview.
 */
export async function saveImage(record: ImageRecord): Promise<void> {
  await mergeAndPut(record);
}

/** Get a single cached image by ID */
export async function getImage(imageId: number): Promise<ImageRecord | undefined> {
  const db = await getDB();
  return db.get('images', imageId);
}

/** Get multiple cached images by ID */
export async function getImages(imageIds: number[]): Promise<ImageRecord[]> {
  const db = await getDB();
  const results: ImageRecord[] = [];
  for (const imageId of imageIds) {
    const record = await db.get('images', imageId);
    if (record) results.push(record);
  }
  return results;
}

/** Look up which page an image belongs to from cache */
export async function getImagePage(imgId: number): Promise<number | undefined> {
  const record = await getImage(imgId);
  return record?.page;
}

// ============================================================
// Batch overview cache operations
// ============================================================

/**
 * Save a batch of overview images for a single page.
 * Assigns sequential `cachedAt` timestamps starting from Date.now()
 * to preserve website ordering (sorting by cachedAt = correct order).
 * Each record is merged with any existing DB entry.
 */
export async function saveOverviewBatch(records: ImageRecord[]): Promise<void> {
  const baseTime = Date.now();
  for (let i = 0; i < records.length; i++) {
    await mergeAndPut({
      ...records[i],
      cachedAt: baseTime + i,
    });
  }
}

/**
 * Get all cached images for a specific tagsQuery+page combination.
 * Sorted by cachedAt (ascending) to preserve website ordering.
 */
export async function getOverviewPage(
  tagsQuery: string,
  page: number,
): Promise<ImageRecord[]> {
  const db = await getDB();
  const results = await db.getAllFromIndex(
    'images',
    'by_tags_page',
    IDBKeyRange.only([tagsQuery, page]),
  );
  // Sort by cachedAt for insertion-order guarantee
  results.sort((a, b) => a.cachedAt - b.cachedAt);
  return results;
}

/**
 * Check whether the cached batch for a tagsQuery+page is expired.
 * If ANY record in the batch is older than OVERVIEW_CACHE_TTL,
 * the entire batch is considered stale.
 */
export async function isOverviewCacheExpired(
  tagsQuery: string,
  page: number,
): Promise<boolean> {
  const cached = await getOverviewPage(tagsQuery, page);
  if (cached.length === 0) return true; // no cache = expired
  const cutoff = Date.now() - OVERVIEW_CACHE_TTL;
  return cached.some(r => r.cachedAt < cutoff);
}

/**
 * Delete all cached images for a specific tagsQuery+page combination.
 */
export async function deleteOverviewPage(
  tagsQuery: string,
  page: number,
): Promise<void> {
  const db = await getDB();
  const index = db
    .transaction('images', 'readwrite')
    .store.index('by_tags_page');
  const range = IDBKeyRange.only([tagsQuery, page]);
  const keys = await index.getAllKeys(range);
  for (const key of keys) {
    await db.delete('images', key);
  }
}

// ============================================================
// Sequence queries — ordered image list for preview navigation
// ============================================================

/**
 * Get all cached images for a tagsQuery, sorted by (page, cachedAt).
 * Returns the full ordered sequence — this is the single source of truth
 * for image ordering in preview navigation.
 *
 * Each returned record includes at minimum: imageId, page, cachedAt.
 */
export async function getImageSequence(
  tagsQuery: string,
): Promise<ImageRecord[]> {
  const db = await getDB();
  const results = await db.getAllFromIndex(
    'images',
    'by_tags_page',
    IDBKeyRange.bound(
      [tagsQuery, 1],
      [tagsQuery, Number.MAX_SAFE_INTEGER],
    ),
  );
  // Sort by page ASC, then cachedAt ASC within each page
  results.sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    return a.cachedAt - b.cachedAt;
  });
  return results;
}

/**
 * Get cached images for a tagsQuery within an inclusive page range.
 * Uses the by_tags_page compound index for efficient range-bound queries.
 * Sorted by page ASC, cachedAt ASC within each page.
 *
 * This is the lightweight alternative to getImageSequence — callers that
 * only need a subset of pages (e.g. preview navigation window) should
 * use this instead of pulling all cached records.
 */
export async function getImageSequenceInRange(
  tagsQuery: string,
  startPage: number,
  endPage: number,
): Promise<ImageRecord[]> {
  const db = await getDB();
  const results = await db.getAllFromIndex(
    'images',
    'by_tags_page',
    IDBKeyRange.bound(
      [tagsQuery, startPage],
      [tagsQuery, endPage],
    ),
  );
  // Sort by page ASC, then cachedAt ASC within each page
  results.sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    return a.cachedAt - b.cachedAt;
  });
  return results;
}

/**
 * Get sequence metadata: how many images are cached, and the min/max page
 * numbers. Returns null when no images are cached for this tagsQuery.
 */
export async function getSequenceBounds(
  tagsQuery: string,
): Promise<{ totalCount: number; minPage: number; maxPage: number } | null> {
  const db = await getDB();
  const results = await db.getAllFromIndex(
    'images',
    'by_tags_page',
    IDBKeyRange.bound(
      [tagsQuery, 1],
      [tagsQuery, Number.MAX_SAFE_INTEGER],
    ),
  );
  if (results.length === 0) return null;

  let minPage = Number.MAX_SAFE_INTEGER;
  let maxPage = 0;
  for (const r of results) {
    if (r.page < minPage) minPage = r.page;
    if (r.page > maxPage) maxPage = r.page;
  }
  return { totalCount: results.length, minPage, maxPage };
}

// ============================================================
// ImageRecord ↔ PreviewResponse conversion
// ============================================================

/** Convert an IndexedDB ImageRecord to the PreviewResponse shape used by the UI. */
export function recordToPreviewResponse(r: ImageRecord): PreviewResponse {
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

/**
 * Persist a PreviewResponse to IndexedDB with empty page/tagsQuery.
 * Used as a non-overview fallback — records from this path are not
 * discoverable by overview page queries or sequence navigation.
 */
export function persistPreviewResult(result: PreviewResponse): void {
  saveImage({
    imageId: result.imageId,
    thumbnailImgUrl: '',
    previewImgUrl: result.previewImgUrl,
    originalImgUrl: result.originalImgUrl,
    tags: result.tags,
    dimensions: result.dimensions,
    source: result.source || '',
    rating: result.rating,
    fileSize: result.fileSize,
    page: 0,
    tagsQuery: '',
    cachedAt: 0,
  }).catch(() => {});
}
