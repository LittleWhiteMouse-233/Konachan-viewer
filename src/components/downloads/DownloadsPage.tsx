import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppContext } from '../../store/AppContext';
import { getAllDownloads, DownloadRecord } from '../../db/downloads';
import { Modal } from '../ui/Modal';
import { LoadingSpinner } from '../ui/LoadingSpinner';

export function DownloadsPage() {
  const { state, dispatch, showToast } = useAppContext();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorModal, setErrorModal] = useState<string | null>(null);

  const loadDownloads = useCallback(async () => {
    setLoading(true);
    const all = await getAllDownloads();
    setDownloads(all);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDownloads();
  }, [state.downloadsVersion, loadDownloads]);

  // Restore scroll position after data loads
  useEffect(() => {
    const saved = state.scrollStates['/downloads'];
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
          payload: { path: '/downloads', scrollTop: containerRef.current.scrollTop },
        });
      }
    };
  }, [dispatch]);

  const handleClick = (download: DownloadRecord) => {
    if (download.status === 'downloading' || download.status === 'pending') {
      showToast('Download in progress, please wait', 'info');
    } else if (download.status === 'failed') {
      setErrorModal(download.error || 'Unknown error');
    } else if (download.status === 'completed') {
      navigate(`/preview/${download.imageId}?source=local`);
    }
  };

  const statusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'text-green-400';
      case 'downloading':
      case 'pending': return 'text-yellow-400';
      case 'failed': return 'text-red-400';
      default: return 'text-gray-400';
    }
  };

  if (loading) {
    return <LoadingSpinner className="h-full" />;
  }

  return (
    <div ref={containerRef} className="h-full overflow-y-auto">
      {downloads.length === 0 ? (
        <div className="flex items-center justify-center h-64 text-gray-500">
          No downloads yet
        </div>
      ) : (
        <div className="divide-y divide-gray-800">
          {downloads.map(dl => (
            <button
              key={dl.id}
              className="w-full text-left px-4 py-3 hover:bg-gray-900 transition-colors"
              onClick={() => handleClick(dl)}
            >
              <div className="text-sm text-gray-200 truncate">
                {dl.title || dl.url}
              </div>
              <div className={`text-xs mt-0.5 ${statusColor(dl.status)}`}>
                {dl.status === 'pending' && 'Pending...'}
                {dl.status === 'downloading' && 'Downloading...'}
                {dl.status === 'completed' && 'Downloaded'}
                {dl.status === 'failed' && 'Failed'}
              </div>
            </button>
          ))}
        </div>
      )}

      <Modal
        open={!!errorModal}
        onClose={() => setErrorModal(null)}
        title="Download Failed"
      >
        <p>{errorModal}</p>
      </Modal>
    </div>
  );
}
