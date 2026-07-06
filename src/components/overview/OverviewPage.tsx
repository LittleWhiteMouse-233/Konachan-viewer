import { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ThumbnailCard } from './GridThumbCard';
import { fetchOverview } from '../../api/client';
import { useAppContext, getOverviewCacheSize } from '../../store/AppContext';
import { DEFAULT_OVERVIEW_CACHE_PAGES } from '../../utils/constants';
import { useRenderWindow } from '../../hooks/useRenderWindow';
import {
  saveOverviewBatch,
  getOverviewPage,
  deleteOverviewPage,
  isOverviewCacheExpired,
  normalizeTagsQuery,
  type ImageRecord,
} from '../../db/images';

interface ImageItem {
  imageId: number;
  thumbnailImgUrl: string;
  tags: string;
}

const inFlightRequests = new Map<string, Promise<{ images: ImageItem[]; hasNext: boolean } | null>>();

export function OverviewPage() {
  // ═══════════════════════════════════════════════════════════════════
  // 1. Router & Context
  const { state, dispatch } = useAppContext();
  const [searchParams] = useSearchParams();
  const urlTagsQuery = searchParams.get('tags') || '';

  // 2. Core Data State — page-based image cache window
  const [pageMap, setPageMap] = useState<Map<number, ImageItem[]>>(new Map());
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // 3. Navigation State — Preview → Overview scroll-to-image restore
  const [pendingScrollToImageId, setPendingScrollToImageId] = useState<number | null>(null);

  // 4. DOM Refs — scroll container
  const containerRef = useRef<HTMLDivElement>(null);

  // 5. Ref Mirrors — snapshot state so async callbacks / effects
  //    always read the latest value without stale closures.
  const pageMapRef = useRef(pageMap);
  pageMapRef.current = pageMap;
  const hasMoreRef = useRef(hasMore);
  hasMoreRef.current = hasMore;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  // 6. Concurrency Guard — prevents overlapping maintain cycles
  const adjustBusyRef = useRef(false);

  // 7. Lifecycle Flags
  const prevTagsRef = useRef(urlTagsQuery);
  const initialLoadDone = useRef(false);
  /** While true, the render-window hook skips reactive signals so that
   *  the pre-scroll "dirty" visibility (scrollTop=0) doesn't trigger
   *  spurious loads during Preview→Overview restoration. */
  const pendingRestoreScrollRef = useRef(false);

  // 8. Cache Window Bounds
  const cacheSizeRef = useRef(DEFAULT_OVERVIEW_CACHE_PAGES);

  // 9. Visibility-diff refs — owned by OverviewPage so init can seed
  //    them for Preview→Overview restore.
  //    useRenderWindow reads and writes these to detect scroll direction.
  const prevTopRef = useRef(0);
  const prevBottomRef = useRef(0);

  // 10. Scroll Compensation — anchor-based position preservation
  //     Set before a pageMap mutation that removes/inserts content
  //     above the viewport; consumed by the useLayoutEffect below.
  const scrollAnchorRef = useRef<{ page: number; top: number } | null>(null);

  // ═══════════════════════════════════════════════════════════════════
  
  useLayoutEffect(() => {
    const a = scrollAnchorRef.current;
    if (!a || !containerRef.current) return;
    scrollAnchorRef.current = null;
    const el = containerRef.current.querySelector(`[data-page="${a.page}"]`);
    if (el) {
      const d = el.getBoundingClientRect().top - a.top;
      if (Math.abs(d) > 0.5) containerRef.current.scrollTop += d;
    }
  });

  // ── Center-scroll to target thumbnail (for Preview→Overview return) ──
  useEffect(() => {
    const targetId = pendingScrollToImageId;
    if (targetId === null || !containerRef.current) return;

    let retries = 0;
    const maxRetries = 20;

    const tryScroll = () => {
      const el = containerRef.current?.querySelector(`[data-image-id="${targetId}"]`);
      const c = containerRef.current;
      if (!el || !c) {
        if (++retries < maxRetries) requestAnimationFrame(tryScroll);
        else { setPendingScrollToImageId(null); pendingRestoreScrollRef.current = false; }
        return;
      }
      const elRect = el.getBoundingClientRect();
      const cRect = c.getBoundingClientRect();
      const target = c.scrollTop + elRect.top - cRect.top - cRect.height / 2 + elRect.height / 2;
      const maxScroll = c.scrollHeight - cRect.height;
      c.scrollTo({ top: Math.max(0, Math.min(target, maxScroll)), behavior: 'instant' });
      setPendingScrollToImageId(null);
      pendingRestoreScrollRef.current = false;
    };

    requestAnimationFrame(tryScroll);
  }, [pendingScrollToImageId]);

  // ── Load cache size on mount ──────────────────────────────────
  useEffect(() => {
    getOverviewCacheSize().then(size => { cacheSizeRef.current = size; });
  }, []);

  // ================================================================
  // Core: load a single page (DB-first with TTL, API-fallback)
  // ================================================================
  const loadPage = useCallback(
    async (
      pageNum: number,
      tagsQuery: string,
    ): Promise<{ images: ImageItem[]; hasNext: boolean } | null> => {
      const normalized = normalizeTagsQuery(tagsQuery);
      const key = `${normalized}|${pageNum}`;
      const existing = inFlightRequests.get(key);
      if (existing) {
        logLoading('dedup', { page: pageNum });
        return existing;
      }

      const promise = (async () => {
        const cached = await getOverviewPage(normalized, pageNum);
        if (cached.length > 0) {
          if (!(await isOverviewCacheExpired(normalized, pageNum))) {
            logLoading('cache', { page: pageNum });
            return {
              images: cached.map(r => ({
                imageId: r.imageId,
                thumbnailImgUrl: r.thumbnailImgUrl,
                tags: r.tags?.join(' ') || '',
              })),
              hasNext: true,
            };
          }
          await deleteOverviewPage(normalized, pageNum);
        }
        setLoading(true);
        try {
          logLoading('api', { page: pageNum });
          const data = await fetchOverview(pageNum, tagsQuery || undefined);
          if (data.images.length > 0) {
            const records: ImageRecord[] = data.images.map(img => ({
              imageId: img.imageId,
              thumbnailImgUrl: img.thumbnailImgUrl,
              previewImgUrl: '',
              originalImgUrl: '',
              tags: img.tags ? img.tags.split(/\s+/) : [],
              dimensions: '',
              source: '',
              rating: '',
              fileSize: '',
              page: pageNum,
              tagsQuery: normalized,
              cachedAt: 0,
            }));
            await saveOverviewBatch(records);
          }
          return { images: data.images, hasNext: data.pagination.hasNext };
        } catch (err) {
          logLoading('error', { page: pageNum, error: String(err) });
          setError('Failed to load images');
          return null;
        } finally {
          setLoading(false);
        }
      })();

      inFlightRequests.set(key, promise);
      promise.finally(() => inFlightRequests.delete(key));
      return promise;
    },
    [],
  );

  // ================================================================
  // Log helpers
  // ================================================================
  const ts = () => {
    const d = new Date();
    const pad = (n: number, len = 2) => String(n).padStart(len, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  };
  const formatRange = (map: Map<number, unknown>) => {
    const s = Array.from(map.keys()).sort((a, b) => a - b);
    return `[${s.join(', ')}]`;
  };
  const logBase = (purpose: string, action: string, kwargs: Record<string, unknown>) => {
    const parts = Object.entries(kwargs).map(([k, v]) => `${k}=${v}`);
    console.log(`[${ts()}] [ov]-[${purpose}] ${action}: ${parts.join(', ')}`);
  };
  const logPrerender = (action: string, kwargs: Record<string, unknown>) => logBase('prerender', action, kwargs);
  const logLoading = (action: string, kwargs: Record<string, unknown>) => logBase('loading', action, kwargs);
  const logLifecycle = (action: string, kwargs: Record<string, unknown>) => logBase('lifecycle', action, kwargs);

  // ================================================================
  // Render-window sensor — observes scroll position and recommends a
  // page range.  OverviewPage is the sole actuator: it evicts pages
  // outside the range and loads any gaps inside it.
  // ================================================================

  // Compute the initial desiredRange at mount time so the hook never
  // holds a stale {1, 1+cacheSize} when OverviewPage is actually
  // restoring to a later page (e.g. page 4–6 after Preview return).
  const initialRange = (() => {
    const savedState = state.overviewState;
    if (savedState?.currentPreviewPage) {
      const cs = DEFAULT_OVERVIEW_CACHE_PAGES;
      const center = savedState.currentPreviewPage;
      return { startPage: Math.max(1, center - cs), endPage: center + cs };
    }
    return undefined;
  })();

  const { desiredRange, topSentinelRef, bottomSentinelRef } = useRenderWindow({
    containerRef,
    pageMapRef,
    hasMoreRef,
    loadingRef,
    adjustBusyRef,
    cacheSizeRef,
    pendingRestoreScrollRef,
    initialLoadDoneRef: initialLoadDone,
    prevTopRef,
    prevBottomRef,
    tagsQuery: urlTagsQuery,
    initialRange,
  });

  // ================================================================
  // Actuator: ensure pageMap matches desiredRange
  // ================================================================
  const desiredRangeRef = useRef(desiredRange);
  desiredRangeRef.current = desiredRange;

  const maintainWindow = useCallback(async () => {
    if (!initialLoadDone.current || adjustBusyRef.current || pendingRestoreScrollRef.current) return;

    const { startPage, endPage } = desiredRangeRef.current;
    if (startPage > endPage) {
      logPrerender('maintain:guard', {
        reason: 'invalid range',
        startPage,
        endPage,
      });
      return;
    }
    const cur = pageMapRef.current;
    const curKeys = new Set(cur.keys());

    // Determine pages to evict (outside the desired range)
    const toEvictAbove = Array.from(curKeys).filter(p => p < startPage);
    const toEvictBelow = Array.from(curKeys).filter(p => p > endPage);

    // Determine pages to load (gaps inside the range)
    const toLoad: number[] = [];
    if (hasMoreRef.current || endPage <= Math.max(...curKeys, 0)) {
      for (let p = startPage; p <= endPage; p++) {
        if (!curKeys.has(p)) toLoad.push(p);
      }
    } else {
      // No more pages available: only load up to what we already have
      const maxKey = Math.max(...curKeys, 0);
      for (let p = startPage; p <= Math.min(endPage, maxKey); p++) {
        if (!curKeys.has(p)) toLoad.push(p);
      }
    }

    if (toEvictAbove.length === 0 && toEvictBelow.length === 0 && toLoad.length === 0) return;

    adjustBusyRef.current = true;
    logPrerender('maintain', {
      desired: `[${startPage}..${endPage}]`,
      evictAbove: toEvictAbove.length > 0 ? `[${toEvictAbove}]` : 'none',
      evictBelow: toEvictBelow.length > 0 ? `[${toEvictBelow}]` : 'none',
      loadAdd: toLoad.length > 0 ? `[${toLoad.join(',')}]` : 'none',
    });

    // --- Capture scroll anchor ---
    // Find the first page >= startPage that EXISTS in the current map —
    // its position will be our anchor against upward mutations.
    const remainingSorted = Array.from(curKeys)
      .filter(p => p >= startPage)
      .sort((a, b) => a - b);
    const anchorPage = toEvictAbove.length > 0 ? (remainingSorted[0] ?? 0) : 0;
    let anchorTop = 0;
    if (anchorPage > 0) {
      const el = containerRef.current?.querySelector(`[data-page="${anchorPage}"]`);
      anchorTop = el ? el.getBoundingClientRect().top : 0;
    }

    // --- Evict ---
    let map = new Map(cur);
    for (const p of toEvictAbove) map.delete(p);
    for (const p of toEvictBelow) map.delete(p);

    // --- Load missing pages (ascending order) ---
    let curHasMore = hasMoreRef.current;
    const sorted = toLoad.sort((a, b) => a - b);
    for (const p of sorted) {
      if (!curHasMore) break;
      const result = await loadPage(p, urlTagsQuery);
      if (!result) break;
      map.set(p, result.images);
      curHasMore = result.hasNext;
    }

    // --- Update state ---
    pageMapRef.current = map;
    hasMoreRef.current = curHasMore;

    if (anchorPage > 0) {
      // Re-capture after async loads (user may have scrolled)
      const el = containerRef.current?.querySelector(`[data-page="${anchorPage}"]`);
      const newTop = el ? el.getBoundingClientRect().top : anchorTop;
      scrollAnchorRef.current = { page: anchorPage, top: newTop };
    }

    logPrerender('maintain:done', {
      range: formatRange(map),
      hasMore: curHasMore,
    });

    setPageMap(map);
    setHasMore(curHasMore);
    adjustBusyRef.current = false;

    // If desiredRange expanded further during our async work, another
    // maintainWindow() will be triggered by the effect below.
    // If it contracted, the next visibility change will correct it.
  }, [urlTagsQuery, loadPage]);

  // Re-run maintainWindow whenever the sensor updates its recommendation.
  // The effect bails out if adjustBusyRef is already set (a previous
  // maintain cycle is still in flight).  The concurrency guard + sentinel
  // / visibility re-fire is sufficient — no post-completion check needed
  // because the sentinel will catch any remaining gap on the next scroll.
  useEffect(() => {
    maintainWindow();
  }, [desiredRange, maintainWindow]);

  // ================================================================
  // Init / tag change / state restore
  // ================================================================
  useEffect(() => {
    const init = async () => {
      const tagsChanged = prevTagsRef.current !== urlTagsQuery;
      prevTagsRef.current = urlTagsQuery;

      if (tagsChanged) {
        // Full reset on tag change
        setPageMap(new Map());
        setHasMore(true);
        setError('');
        initialLoadDone.current = false;
        prevTopRef.current = 0;
        prevBottomRef.current = 0;
        pendingRestoreScrollRef.current = false;

        const cacheSize = cacheSizeRef.current;
        const map = new Map<number, ImageItem[]>();
        let curHasMore = true;
        adjustBusyRef.current = true;
        for (let p = 1; p <= 1 + cacheSize && curHasMore; p++) {
          const result = await loadPage(p, urlTagsQuery);
          if (!result) break;
          map.set(p, result.images);
          curHasMore = result.hasNext;
        }
        // Sync refs BEFORE releasing the lock so that the render-window
        // hook's effects see the correct pageMap, not the stale empty one.
        pageMapRef.current = map;
        hasMoreRef.current = curHasMore;
        adjustBusyRef.current = false;
        setPageMap(map);
        setHasMore(curHasMore);
        containerRef.current?.scrollTo(0, 0);
        initialLoadDone.current = true;
        return;
      }

      if (!initialLoadDone.current) {
        initialLoadDone.current = true;
        const savedState = state.overviewState;
        const cacheSize = cacheSizeRef.current;

        let centerPage: number;
        let scrollTargetId: number | undefined;

        if (savedState?.currentPreviewPage && savedState?.currentPreviewId) {
          centerPage = savedState.currentPreviewPage;
          scrollTargetId = savedState.currentPreviewId;
        } else {
          centerPage = savedState?.currentPage || 1;
          scrollTargetId = undefined;
        }

        const start = Math.max(1, centerPage - cacheSize);
        const end = centerPage + cacheSize;
        logLifecycle('restore', {
          centerPage,
          cacheSize,
          range: `[${start}..${end}]`,
          ...(scrollTargetId !== undefined
            ? { scrollToImageId: scrollTargetId }
            : { fallbackScrollTop: savedState?.scrollTop ?? 0 }),
        });

        const map = new Map<number, ImageItem[]>();
        let curHasMore = true;
        adjustBusyRef.current = true;
        for (let p = start; p <= end && curHasMore; p++) {
          const result = await loadPage(p, urlTagsQuery);
          if (!result) break;
          map.set(p, result.images);
          curHasMore = result.hasNext;
        }
        // Sync refs BEFORE releasing the lock.
        pageMapRef.current = map;
        hasMoreRef.current = curHasMore;
        // Seed prevTop/prevBottom so the first visibility change after
        // restore triggers both forward and backward expansion checks.
        prevTopRef.current = Number.MAX_SAFE_INTEGER;
        prevBottomRef.current = 0;

        adjustBusyRef.current = false;

        setPageMap(map);
        setHasMore(curHasMore);
        if (scrollTargetId !== undefined) {
          pendingRestoreScrollRef.current = true;
          setPendingScrollToImageId(scrollTargetId);
        } else if (savedState?.scrollTop) {
          requestAnimationFrame(() => containerRef.current?.scrollTo(0, savedState.scrollTop));
        }
      }
    };
    init();
  }, [urlTagsQuery, loadPage, state.overviewState]);

  // ── Save overview state on unmount ─────────────────────────────
  useEffect(() => {
    return () => {
      const maxPage = pageMapRef.current.size > 0
        ? Math.max(...pageMapRef.current.keys())
        : 1;
      dispatch({
        type: 'SAVE_OVERVIEW_STATE',
        payload: {
          currentPage: maxPage,
          scrollTop: containerRef.current?.scrollTop ?? window.scrollY,
        },
      });
    };
  }, [urlTagsQuery, dispatch]);

  // ================================================================
  // Render
  // ================================================================
  const sortedPages = useMemo(
    () => Array.from(pageMap.keys()).sort((a, b) => a - b),
    [pageMap],
  );

  if (error && pageMap.size === 0) {
    return <div className="h-full flex items-center justify-center text-gray-400">{error}</div>;
  }

  return (
    <div ref={containerRef} className="h-full overflow-y-auto relative">
      {/* Top sentinel for backward scroll — ref provided by useRenderWindow */}
      <div ref={topSentinelRef} className="h-4" data-sentinel="top" />

      {sortedPages.map(pn => (
        <div key={`page-${pn}`} data-page={pn}>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 p-2">
            {pageMap.get(pn)!.map(img => (
              <ThumbnailCard
                key={img.imageId}
                imageId={img.imageId}
                thumbnailImgUrl={img.thumbnailImgUrl}
                tags={img.tags}
                page={pn}
                tagsQuery={urlTagsQuery}
              />
            ))}
          </div>
        </div>
      ))}

      {pageMap.size === 0 && !loading && (
        <div className="flex items-center justify-center h-64 text-gray-500">
          No images found
        </div>
      )}

      {/* Bottom sentinel — ref provided by useRenderWindow */}
      {hasMore && <div ref={bottomSentinelRef} className="h-4" />}

      {loading && (
        <div className="flex justify-center py-4">
          <div className="w-6 h-6 border-2 border-gray-600 border-t-indigo-400 rounded-full animate-spin" />
        </div>
      )}
      {!hasMore && pageMap.size > 0 && (
        <div className="flex justify-center py-4 text-gray-600 text-sm">
          — End of results —
        </div>
      )}
    </div>
  );
}
