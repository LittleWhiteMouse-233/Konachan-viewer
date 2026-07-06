/**
 * In-memory Blob URL cache for preview images.
 *
 * Caches fetched image Blobs as `blob:` Object URLs so that navigating
 * between preview images shows them instantly with zero network delay.
 *
 * All Object URLs are revoked on eviction or `clearAllBlobs()` —
 * they must NOT persist beyond the PreviewPage session.
 */

import { fetchImageBlob } from '../api/client';

const blobCache = new Map<number, string>();

/** Dedup in-flight blob fetches so concurrent preloads share the same Promise */
const inFlightBlobs = new Map<number, Promise<string | null>>();

/**
 * Returns a cached blob URL for this image, or undefined if not cached.
 */
export function getBlobUrl(imageId: number): string | undefined {
  return blobCache.get(imageId);
}

/**
 * Fetch the preview image blob and cache its Object URL.
 *
 * If the blob is already cached, returns the existing URL immediately.
 * In-flight requests are deduplicated — concurrent callers share one Promise.
 *
 * Returns the blob URL on success, or null if the fetch failed.
 */
export async function fetchAndCacheBlob(
  imageId: number,
  previewImgUrl: string,
): Promise<string | null> {
  // Already cached
  const existing = blobCache.get(imageId);
  if (existing) return existing;

  // Dedup in-flight requests
  const inFlight = inFlightBlobs.get(imageId);
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      const blob = await fetchImageBlob(previewImgUrl);
      const url = URL.createObjectURL(blob);
      blobCache.set(imageId, url);
      return url;
    } catch (err) {
      console.warn(`[blobCache] Failed to fetch blob for image ${imageId}:`, err);
      return null;
    } finally {
      inFlightBlobs.delete(imageId);
    }
  })();

  inFlightBlobs.set(imageId, promise);
  return promise;
}

/**
 * Evict a single image's blob from cache, revoking its Object URL.
 */
export function evictBlob(imageId: number): void {
  const url = blobCache.get(imageId);
  if (url) {
    URL.revokeObjectURL(url);
    blobCache.delete(imageId);
  }
}

/**
 * Evict all blobs EXCEPT those in the keepIds set.
 * Use this to trim the cache window after navigation.
 *
 * Returns the number of evicted entries.
 */
export function evictBlobsExcept(keepIds: Set<number>): number {
  let evicted = 0;
  for (const [id, url] of blobCache) {
    if (!keepIds.has(id)) {
      URL.revokeObjectURL(url);
      blobCache.delete(id);
      evicted++;
    }
  }
  return evicted;
}

/**
 * Revoke all Object URLs and clear the cache.
 * Call on PreviewPage unmount.
 */
export function clearAllBlobs(): void {
  for (const url of blobCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobCache.clear();
  inFlightBlobs.clear();
}
