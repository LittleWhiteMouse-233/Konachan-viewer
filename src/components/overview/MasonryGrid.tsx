import { useRef, useEffect, useCallback } from 'react';
import { ThumbnailCard } from './MasonryThumbCard';

interface ImageItem {
  imageId: number;
  thumbnailImgUrl: string;
  tags?: string;
}

interface MasonryGridProps {
  images: ImageItem[];
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
}

export function MasonryGrid({ images, hasMore, loading, onLoadMore }: MasonryGridProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);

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

  if (images.length === 0 && !loading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        No images found
      </div>
    );
  }

  return (
    <div className="p-2">
      <div className="columns-2 md:columns-3 lg:columns-4 gap-3">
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
