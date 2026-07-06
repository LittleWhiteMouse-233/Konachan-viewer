import { useRef, useEffect } from 'react';
import { ThumbnailCard } from './GridThumbCard';

interface ImageItem {
  imageId: number;
  thumbnailImgUrl: string;
  tags?: string;
}

interface GridLayoutProps {
  images: ImageItem[];
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
  /** When provided, a top sentinel is rendered. Fires when scrolled near top. */
  onLoadPrevious?: () => void;
  /** When true, top sentinel is active. False when at page 1. */
  hasPrevious?: boolean;
}

export function GridLayout({
  images,
  hasMore,
  loading,
  onLoadMore,
  onLoadPrevious,
  hasPrevious = false,
}: GridLayoutProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const topSentinelRef = useRef<HTMLDivElement>(null);

  // --- Bottom sentinel (forward infinite scroll) ---
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasMore && !loading) {
          onLoadMore();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, onLoadMore]);

  // --- Top sentinel (backward infinite scroll) ---
  useEffect(() => {
    const sentinel = topSentinelRef.current;
    if (!sentinel || !onLoadPrevious) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasPrevious && !loading) {
          onLoadPrevious();
        }
      },
      { rootMargin: '200px 0px 0px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasPrevious, loading, onLoadPrevious]);

  if (images.length === 0 && !loading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No images found
      </div>
    );
  }

  return (
    <div className="p-2">
      {/* Top sentinel for backward scroll */}
      {onLoadPrevious && (
        <div ref={topSentinelRef} className="h-4" />
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {images.map(img => (
          <ThumbnailCard
            key={img.imageId}
            imageId={img.imageId}
            thumbnailImgUrl={img.thumbnailImgUrl}
            tags={img.tags}
          />
        ))}
      </div>
      <div ref={sentinelRef} className="h-4" />
      {loading && (
        <div className="flex justify-center py-4">
          <div className="w-6 h-6 border-2 border-gray-600 border-t-indigo-400 rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
}
