import { getDB, DownloadRecord } from './index';

export type { DownloadRecord };

/** Add a download to the queue. Accepts metadata fields for offline viewing. */
export async function addDownload(download: {
  imageId: number;
  url: string;
  title: string;
  thumbnailImgUrl?: string;
  previewImgUrl?: string;
  tags?: string[];
  dimensions?: string;
  source?: string;
  rating?: string;
  fileSize?: string;
}): Promise<number> {
  const db = await getDB();
  const id = await db.add('downloads', {
    ...download,
    status: 'pending',
    timestamp: Date.now(),
  });
  return id as number;
}

/** Mark a download as completed and store the binary blob */
export async function completeDownload(id: number, blob: Blob): Promise<void> {
  const db = await getDB();
  const record = await db.get('downloads', id);
  if (record) {
    record.status = 'completed';
    record.blob = blob;
    record.error = undefined;
    await db.put('downloads', record);
  }
}

/** Update download status (for pending/failed transitions) */
export async function updateDownloadStatus(
  id: number,
  status: DownloadRecord['status'],
  error?: string
): Promise<void> {
  const db = await getDB();
  const record = await db.get('downloads', id);
  if (record) {
    record.status = status;
    if (error !== undefined) record.error = error;
    await db.put('downloads', record);
  }
}

/** Get all downloads ordered by timestamp (newest first), WITHOUT blobs */
export async function getAllDownloads(): Promise<DownloadRecord[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex('downloads', 'by_timestamp');
  // Strip blobs from list view to avoid memory bloat
  return all.reverse().map(r => {
    const { blob: _blob, ...rest } = r;
    return rest as DownloadRecord;
  });
}

/** Get a single download including blob (for viewing) */
export async function getDownload(id: number): Promise<DownloadRecord | undefined> {
  const db = await getDB();
  return db.get('downloads', id);
}

/** Check if an image has been downloaded (has a completed download) */
export async function isDownloaded(imageId: number): Promise<boolean> {
  const db = await getDB();
  const all = await db.getAllFromIndex('downloads', 'by_image_id', imageId);
  return all.some(d => d.status === 'completed');
}

/** Get a completed download record by imageId (for offline preview) */
export async function getCompletedDownloadByImageId(imageId: number): Promise<DownloadRecord | undefined> {
  const db = await getDB();
  const all = await db.getAllFromIndex('downloads', 'by_image_id', imageId);
  return all.reverse().find(d => d.status === 'completed');
}

/** Check if image is already in the download queue (any non-failed status) */
export async function isInDownloadQueue(imageId: number): Promise<boolean> {
  const db = await getDB();
  const all = await db.getAllFromIndex('downloads', 'by_image_id', imageId);
  return all.some(d => d.status !== 'failed');
}

/** Remove a download from the queue */
export async function removeDownload(id: number): Promise<void> {
  const db = await getDB();
  await db.delete('downloads', id);
}

/**
 * Convert a DownloadRecord to the PreviewResponse shape expected by PreviewPage UI.
 * If the download has a stored blob, creates an Object URL for offline viewing.
 * Returns null if the download record is missing — caller should treat this as
 * a data anomaly and show an error to the user.
 */
export async function loadDownloadPreview(imageId: number): Promise<{
  preview: {
    imageId: number;
    previewImgUrl: string;
    originalImgUrl: string;
    tags: string[];
    dimensions: string;
    source: string;
    rating: string;
    fileSize: string;
  };
  blobUrl: string | null;
} | null> {
  const db = await getDB();
  const all = await db.getAllFromIndex('downloads', 'by_image_id', imageId);
  const record = all.reverse().find(d => d.status === 'completed');

  if (!record) return null;

  let blobUrl: string | null = null;
  if (record.blob) {
    blobUrl = URL.createObjectURL(record.blob);
  }

  return {
    preview: {
      imageId: record.imageId,
      previewImgUrl: record.previewImgUrl || record.url,
      originalImgUrl: record.url,
      tags: record.tags || [],
      dimensions: record.dimensions || '',
      source: record.source || '',
      rating: record.rating || '',
      fileSize: record.fileSize || '',
    },
    blobUrl,
  };
}
