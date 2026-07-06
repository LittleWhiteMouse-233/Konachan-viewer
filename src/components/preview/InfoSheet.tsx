import { useState, useCallback, useEffect } from 'react';
import { useAppContext } from '../../store/AppContext';
import { addFavorite, removeFavorite, isFavorited } from '../../db/favorites';
import { addDownload, isInDownloadQueue } from '../../db/downloads';

interface InfoSheetProps {
  imageId: number;
  previewImgUrl: string;
  originalImgUrl: string;
  tags: string[];
  dimensions: string;
  source?: string;
  rating: string;
  fileSize: string;
  isFavorite: boolean;
}

export function InfoSheet({
  imageId,
  previewImgUrl: previewImgUrl,
  originalImgUrl: originalImgUrl,
  tags,
  dimensions,
  source,
  rating,
  fileSize,
  isFavorite: initialFavorite,
}: InfoSheetProps) {
  const [open, setOpen] = useState(false);
  const [isFav, setIsFav] = useState(initialFavorite);
  const { showToast, dispatch } = useAppContext();

  // Sync local favorite state when the imageId or isFavorite prop changes.
  // This handles navigation between images without remounting the component.
  useEffect(() => {
    setIsFav(initialFavorite);
  }, [imageId, initialFavorite]);

  const handleFavorite = useCallback(async () => {
    if (isFav) {
      await removeFavorite(imageId);
      setIsFav(false);
      dispatch({ type: 'REMOVE_FAVORITE', payload: imageId });
      dispatch({ type: 'BUMP_FAVORITES' });
      showToast('Removed from favorites', 'info');
      return;
    }
    // Add to favorites store with full metadata
    await addFavorite({
      imageId,
      thumbnailImgUrl: '',  // will be filled from cache if available
      previewImgUrl: previewImgUrl,
      originalImgUrl: originalImgUrl,
      tags,
      dimensions,
      source: source || '',
      rating,
      fileSize,
    });
    setIsFav(true);
    dispatch({ type: 'ADD_FAVORITE', payload: imageId });
    dispatch({ type: 'BUMP_FAVORITES' });
    showToast('Added to favorites', 'success');
  }, [imageId, isFav, previewImgUrl, originalImgUrl, tags, dimensions, source, rating, fileSize, showToast, dispatch]);

  const handleDownload = useCallback(async () => {
    if (!originalImgUrl) {
      showToast('No download link available', 'error');
      return;
    }
    const inQueue = await isInDownloadQueue(imageId);
    if (inQueue) {
      showToast('Already in download queue', 'info');
      return;
    }
    await addDownload({
      imageId,
      url: originalImgUrl,
      title: `Image #${imageId}`,
      thumbnailImgUrl: previewImgUrl,
      previewImgUrl: previewImgUrl,
      tags,
      dimensions,
      source: source || '',
      rating,
      fileSize,
    });
    dispatch({ type: 'BUMP_DOWNLOADS' });
    showToast('Added to downloads', 'success');
  }, [imageId, originalImgUrl, previewImgUrl, tags, dimensions, source, rating, fileSize, showToast, dispatch]);

  return (
    <div
      className={`absolute left-0 right-0 bottom-0 z-20 transition-transform duration-300 ${open ? 'translate-y-0' : 'translate-y-[calc(100%-48px)]'}`}
    >
      {/* Toggle button — rides on top of the info panel */}
      <div className="flex justify-center pb-1">
        <button
          className="w-10 h-10 bg-gray-900/80 backdrop-blur rounded-full flex items-center justify-center text-gray-300 hover:text-white hover:bg-gray-800 transition-all shadow-lg border border-gray-700"
          onClick={() => setOpen(!open)}
        >
          <svg
            width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            style={{ transform: open ? 'rotate(0deg)' : 'rotate(180deg)', transition: 'transform 0.2s' }}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>

      {/* Info panel */}
      <div
        className="bg-gray-900/90 backdrop-blur border-t border-gray-700 rounded-t-xl"
        style={{ maxHeight: '50vh' }}
      >
        <div className="p-4 overflow-y-auto" style={{ maxHeight: '50vh' }}>
          {/* Action buttons */}
          <div className="flex gap-3 mb-4">
            <button
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg font-medium text-sm transition-colors ${isFav
                ? 'bg-yellow-700 text-yellow-200'
                : 'bg-yellow-600 hover:bg-yellow-700 text-white'
                }`}
              onClick={handleFavorite}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
              {isFav ? 'Favorited' : 'Favorite'}
            </button>
            <button
              className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm transition-colors"
              onClick={handleDownload}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
              </svg>
              Download
            </button>
          </div>

          {/* Image info */}
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-400">ID</span>
              <span className="text-gray-200">#{imageId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Dimensions</span>
              {dimensions ? (
                <span className="text-gray-200">{dimensions}</span>
              ) : (
                <span className="text-red-500 ml-4">no data</span>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Source</span>
              {source ? (
                <a href={source} target="_blank" rel="noopener noreferrer"
                  className="text-indigo-400 hover:underline truncate ml-4 max-w-[60%]">
                  {source}
                </a>
              ) : (
                <span className="text-red-500 ml-4">no data</span>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Rating</span>
              {rating ? (
                <span className="text-gray-200">{rating}</span>
              ) : (
                <span className="text-red-500 ml-4">no data</span>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">File Size</span>
              {fileSize ? (
                <span className="text-gray-200">{fileSize}</span>
              ) : (
                <span className="text-red-500 ml-4">no data</span>
              )}
            </div>
          </div>

          {/* Tags */}
          <div className="mt-3">
            <h4 className="text-gray-400 text-xs font-medium mb-2">Tags</h4>
            {tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((tag, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 bg-gray-800 text-gray-300 rounded-full text-xs"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-red-500 ml-4">no data</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
