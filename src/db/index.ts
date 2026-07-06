import { openDB, DBSchema } from 'idb';

// ============================================================
// Record Interfaces
// ============================================================

/** Cache-only record — no favorite/download state or binary blobs */
export interface ImageRecord {
  imageId: number;
  thumbnailImgUrl: string;
  previewImgUrl: string;
  originalImgUrl: string;
  tags: string[];
  dimensions: string;
  source: string;
  rating: string;
  fileSize: string;
  page: number;
  tagsQuery: string;
  cachedAt: number;
}

/** Dedicated favorites store — survives cache eviction */
export interface FavoriteRecord {
  imageId: number;
  thumbnailImgUrl: string;
  previewImgUrl: string;
  originalImgUrl: string;
  tags: string[];
  dimensions: string;
  source: string;
  rating: string;
  fileSize: string;
  addedAt: number;
}

/** Enhanced download store — includes blob and explicit metadata */
export interface DownloadRecord {
  id?: number;
  imageId: number;
  url: string;
  title: string;
  status: 'pending' | 'downloading' | 'completed' | 'failed';
  error?: string;
  timestamp: number;
  /** Binary image data — stored here instead of images store */
  blob?: Blob;
  /** Explicit metadata fields replacing opaque metadataJson */
  thumbnailImgUrl?: string;
  previewImgUrl?: string;
  tags?: string[];
  dimensions?: string;
  source?: string;
  rating?: string;
  fileSize?: string;
}

export interface SettingsRecord {
  key: string;
  value: unknown;
}

// ============================================================
// DB Schema
// ============================================================

interface KonachanDB extends DBSchema {
  images: {
    key: number;
    value: ImageRecord;
    indexes: {
      by_cached_at: number;
      by_tags_page: [string, number];
    };
  };
  favorites: {
    key: number;
    value: FavoriteRecord;
    indexes: {
      by_added_at: number;
    };
  };
  downloads: {
    key: number;
    value: DownloadRecord;
    indexes: {
      by_status: string;
      by_timestamp: number;
      by_image_id: number;
    };
  };
  settings: {
    key: string;
    value: SettingsRecord;
  };
}

const DB_NAME = 'konachan-viewer';
const DB_VERSION = 1;

let dbPromise: ReturnType<typeof openDB<KonachanDB>> | null = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<KonachanDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const imageStore = db.createObjectStore('images', { keyPath: 'imageId' });
        imageStore.createIndex('by_cached_at', 'cachedAt');
        imageStore.createIndex('by_tags_page', ['tagsQuery', 'page']);

        const downloadStore = db.createObjectStore('downloads', { keyPath: 'id', autoIncrement: true });
        downloadStore.createIndex('by_status', 'status');
        downloadStore.createIndex('by_timestamp', 'timestamp');
        downloadStore.createIndex('by_image_id', 'imageId');

        const favStore = db.createObjectStore('favorites', { keyPath: 'imageId' });
        favStore.createIndex('by_added_at', 'addedAt');

        db.createObjectStore('settings', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

// ============================================================
// Store count helpers
// ============================================================

export async function countImages(): Promise<number> {
  const db = await getDB();
  return db.count('images');
}

export async function countFavorites(): Promise<number> {
  const db = await getDB();
  return db.count('favorites');
}

export async function countDownloads(): Promise<number> {
  const db = await getDB();
  return db.count('downloads');
}

// ============================================================
// Store clear helpers
// ============================================================

export async function clearImages(): Promise<void> {
  const db = await getDB();
  await db.clear('images');
}

export async function clearFavorites(): Promise<void> {
  const db = await getDB();
  await db.clear('favorites');
}

export async function clearDownloads(): Promise<void> {
  const db = await getDB();
  await db.clear('downloads');
}

export async function clearAll(): Promise<void> {
  const db = await getDB();
  await db.clear('images');
  await db.clear('favorites');
  await db.clear('downloads');
}

// ============================================================
// Helpers
// ============================================================
