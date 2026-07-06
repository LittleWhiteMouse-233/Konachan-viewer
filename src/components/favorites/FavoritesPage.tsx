import { useState, useEffect, useRef, useCallback } from 'react';
import { GridLayout } from '../overview/GridLayout';
import { useAppContext } from '../../store/AppContext';
import { getAllFavorites, FavoriteRecord } from '../../db/favorites';

export function FavoritesPage() {
  const { state, dispatch } = useAppContext();
  const containerRef = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<FavoriteRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFavorites = useCallback(async () => {
    setLoading(true);
    const favs = await getAllFavorites();
    setImages(favs);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadFavorites();
  }, [state.favoritesVersion, loadFavorites]);

  // Restore scroll position after data loads
  useEffect(() => {
    const saved = state.scrollStates['/favorites'];
    if (saved !== undefined && !loading && containerRef.current) {
      requestAnimationFrame(() => {
        containerRef.current?.scrollTo(0, saved);
      });
    }
  }, [loading, state.scrollStates]);

  // Save scroll position on unmount
  useEffect(() => {
    return () => {
      if (containerRef.current) {
        dispatch({
          type: 'SAVE_SCROLL_STATE',
          payload: { path: '/favorites', scrollTop: containerRef.current.scrollTop },
        });
      }
    };
  }, [dispatch]);

  const imageItems = images.map(img => ({
    imageId: img.imageId,
    thumbnailImgUrl: img.thumbnailImgUrl || img.previewImgUrl,
    tags: img.tags?.join(' '),
  }));

  return (
    <div ref={containerRef} className="h-full overflow-y-auto">
      <GridLayout
        images={imageItems}
        hasMore={false}
        loading={loading}
        onLoadMore={() => {}}
      />
    </div>
  );
}
