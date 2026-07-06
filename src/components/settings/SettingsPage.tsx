import { useState, useEffect } from 'react';
import { getSetting, setSetting } from '../../db/settings';
import {
  DEFAULT_OVERVIEW_CACHE_PAGES,
  DEFAULT_PREVIEW_CACHE_COUNT,
} from '../../utils/constants';
import { syncProxyToServer } from '../../api/client';
import {
  countImages,
  countFavorites,
  countDownloads,
  clearImages,
  clearFavorites,
  clearDownloads,
  clearAll,
} from '../../db';

export function SettingsPage() {
  const [autoRotate, setAutoRotate] = useState(false);
  const [overviewCache, setOverviewCache] = useState(DEFAULT_OVERVIEW_CACHE_PAGES);
  const [previewCache, setPreviewCache] = useState(DEFAULT_PREVIEW_CACHE_COUNT);
  const [proxyEnabled, setProxyEnabled] = useState(false);
  const [proxyUrl, setProxyUrl] = useState('http://127.0.0.1:7890');
  const [loaded, setLoaded] = useState(false);
  const [imageCount, setImageCount] = useState(0);
  const [favoriteCount, setFavoriteCount] = useState(0);
  const [downloadCount, setDownloadCount] = useState(0);
  const [clearingAll, setClearingAll] = useState(false);

  useEffect(() => {
    Promise.all([
      getSetting('autoRotate', false),
      getSetting('overviewCacheSize', DEFAULT_OVERVIEW_CACHE_PAGES),
      getSetting('previewCacheSize', DEFAULT_PREVIEW_CACHE_COUNT),
      getSetting('proxyEnabled', false),
      getSetting('proxyUrl', 'http://127.0.0.1:7890'),
      countImages(),
      countFavorites(),
      countDownloads(),
    ]).then(([ar, oc, pc, pe, pu, ic, fc, dc]) => {
      setAutoRotate(ar);
      setOverviewCache(oc);
      setPreviewCache(pc);
      setProxyEnabled(pe);
      setProxyUrl(pu);
      setImageCount(ic);
      setFavoriteCount(fc);
      setDownloadCount(dc);
      setLoaded(true);
      // Sync stored settings to the server on load
      syncProxyToServer(pe, pu);
    });
  }, []);

  const handleAutoRotate = (val: boolean) => {
    setAutoRotate(val);
    setSetting('autoRotate', val);
  };

  const handleOverviewCache = (val: number) => {
    setOverviewCache(val);
    setSetting('overviewCacheSize', val);
  };

  const handlePreviewCache = (val: number) => {
    setPreviewCache(val);
    setSetting('previewCacheSize', val);
  };

  const handleProxyEnabled = (val: boolean) => {
    setProxyEnabled(val);
    setSetting('proxyEnabled', val);
    syncProxyToServer(val, proxyUrl);
  };

  const handleProxyUrl = (val: string) => {
    setProxyUrl(val);
    setSetting('proxyUrl', val);
    // Only sync when enabled — avoids pushing invalid URLs to server unnecessarily
    if (proxyEnabled) {
      syncProxyToServer(true, val);
    }
  };

  const refreshCounts = () => {
    Promise.all([countImages(), countFavorites(), countDownloads()]).then(
      ([ic, fc, dc]) => {
        setImageCount(ic);
        setFavoriteCount(fc);
        setDownloadCount(dc);
      },
    );
  };

  const handleClearImages = async () => {
    await clearImages();
    await refreshCounts();
  };

  const handleClearFavorites = async () => {
    await clearFavorites();
    await refreshCounts();
  };

  const handleClearDownloads = async () => {
    await clearDownloads();
    await refreshCounts();
  };

  const handleClearAll = async () => {
    setClearingAll(true);
    await clearAll();
    await refreshCounts();
    setClearingAll(false);
  };

  if (!loaded) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-gray-600 border-t-indigo-400 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="divide-y divide-gray-800">
        {/* Auto-rotate */}
        <div className="flex items-center justify-between px-4 py-4">
          <div>
            <div className="text-sm text-gray-200">Auto Rotate</div>
            <div className="text-xs text-gray-500 mt-0.5">
              Rotate images to match screen orientation
            </div>
          </div>
          <button
            className={`relative w-11 h-6 rounded-full transition-colors ${
              autoRotate ? 'bg-indigo-600' : 'bg-gray-700'
            }`}
            onClick={() => handleAutoRotate(!autoRotate)}
          >
            <div
              className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                autoRotate ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
              style={{ transform: autoRotate ? 'translateX(22px)' : 'translateX(2px)' }}
            />
          </button>
        </div>

        {/* Overview cache size */}
        <div className="flex items-center justify-between px-4 py-4">
          <div>
            <div className="text-sm text-gray-200">Overview Cache Pages</div>
            <div className="text-xs text-gray-500 mt-0.5">
              Pages kept before/after current (1-5)
            </div>
          </div>
          <select
            className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-gray-200"
            value={overviewCache}
            onChange={e => handleOverviewCache(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5].map(n => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>

        {/* Preview cache size */}
        <div className="flex items-center justify-between px-4 py-4">
          <div>
            <div className="text-sm text-gray-200">Preview Cache Count</div>
            <div className="text-xs text-gray-500 mt-0.5">
              Images kept before/after current (1-10)
            </div>
          </div>
          <select
            className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-gray-200"
            value={previewCache}
            onChange={e => handlePreviewCache(Number(e.target.value))}
          >
            {[1, 2, 3, 5, 8, 10].map(n => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>

        {/* Outbound proxy */}
        <div className="px-4 py-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-gray-200">Outbound Proxy</div>
              <div className="text-xs text-gray-500 mt-0.5">
                Route server-side requests through a proxy
              </div>
            </div>
            <button
              className={`relative w-11 h-6 rounded-full transition-colors ${
                proxyEnabled ? 'bg-indigo-600' : 'bg-gray-700'
              }`}
              onClick={() => handleProxyEnabled(!proxyEnabled)}
            >
              <div
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform`}
                style={{ transform: proxyEnabled ? 'translateX(22px)' : 'translateX(2px)' }}
              />
            </button>
          </div>
          {proxyEnabled && (
            <div>
              <input
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-gray-200 font-mono placeholder-gray-600 focus:outline-none focus:border-indigo-500 transition-colors"
                value={proxyUrl}
                onChange={e => handleProxyUrl(e.target.value)}
                placeholder="http://127.0.0.1:7890"
              />
              <div className="text-xs text-gray-500 mt-1">
                e.g. http://127.0.0.1:7890 for Clash / V2Ray / mitmproxy
              </div>
            </div>
          )}
        </div>

        {/* Database Management */}
        <div className="px-4 py-4 space-y-3">
          <div className="text-sm text-gray-200">Database</div>

          {/* Image cache */}
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">Image Cache</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">{imageCount} entries</span>
              <button
                className="px-2 py-1 text-xs text-red-400 bg-red-400/10 rounded hover:bg-red-400/20 transition-colors disabled:opacity-30"
                disabled={imageCount === 0}
                onClick={handleClearImages}
              >
                Clear
              </button>
            </div>
          </div>

          {/* Favorites */}
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">Favorites</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">{favoriteCount} entries</span>
              <button
                className="px-2 py-1 text-xs text-red-400 bg-red-400/10 rounded hover:bg-red-400/20 transition-colors disabled:opacity-30"
                disabled={favoriteCount === 0}
                onClick={handleClearFavorites}
              >
                Clear
              </button>
            </div>
          </div>

          {/* Downloads */}
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">Downloads</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">{downloadCount} entries</span>
              <button
                className="px-2 py-1 text-xs text-red-400 bg-red-400/10 rounded hover:bg-red-400/20 transition-colors disabled:opacity-30"
                disabled={downloadCount === 0}
                onClick={handleClearDownloads}
              >
                Clear
              </button>
            </div>
          </div>

          {/* Clear all */}
          <button
            className="w-full py-2 text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg hover:bg-red-400/20 transition-colors disabled:opacity-30"
            disabled={imageCount === 0 && favoriteCount === 0 && downloadCount === 0 || clearingAll}
            onClick={handleClearAll}
          >
            {clearingAll ? 'Clearing...' : 'Clear All Data'}
          </button>
        </div>

        {/* Version */}
        <div className="flex items-center justify-between px-4 py-4">
          <div className="text-sm text-gray-200">Version</div>
          <div className="text-sm text-gray-500">1.0.0</div>
        </div>
      </div>
    </div>
  );
}
