import { getAllDownloads, updateDownloadStatus, completeDownload } from '../db/downloads';
import { fetchImageBlob } from '../api/client';

let running = false;

export async function processDownloadQueue(): Promise<void> {
  if (running) return;
  running = true;

  try {
    const downloads = await getAllDownloads();

    // Recover downloads stuck in 'downloading' state (e.g. crash recovery)
    for (const d of downloads) {
      if (d.status === 'downloading' && d.id != null) {
        await updateDownloadStatus(d.id, 'pending');
      }
    }

    const pending = downloads.find(d => d.status === 'pending');

    if (!pending || !pending.id) {
      running = false;
      return;
    }

    await updateDownloadStatus(pending.id, 'downloading');

    try {
      const blob = await fetchImageBlob(pending.url);

      // Store the blob in the downloads store (not images store)
      await completeDownload(pending.id, blob);
    } catch (err) {
      await updateDownloadStatus(
        pending.id!,
        'failed',
        err instanceof Error ? err.message : String(err)
      );
    }
  } finally {
    running = false;
  }
}

// Start processing loop
let intervalId: ReturnType<typeof setInterval> | null = null;

export function startDownloadWorker(): void {
  if (intervalId) return;
  // Check for pending downloads every 2 seconds
  intervalId = setInterval(processDownloadQueue, 2000);
  processDownloadQueue(); // Immediate first check
}

export function stopDownloadWorker(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
