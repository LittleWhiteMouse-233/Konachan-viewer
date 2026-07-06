import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ImageViewer } from './ImageViewer';
import { InfoSheet } from './InfoSheet';
import { PreviewNavButtons } from './PreviewNavButtons';
import { fetchPreview, fetchOverview, PreviewResponse } from '../../api/client';
import { getImage, getImagePage, saveOverviewBatch, getImageSequenceInRange, normalizeTagsQuery, recordToPreviewResponse, persistPreviewResult, type ImageRecord } from '../../db/images';
import { getFavorite, favoriteToPreviewResponse } from '../../db/favorites';
import { loadDownloadPreview } from '../../db/downloads';
import { useAppContext, getPreviewCacheSize } from '../../store/AppContext';
import { DEFAULT_PREVIEW_CACHE_COUNT } from '../../utils/constants';
import { fetchAndCacheBlob, evictBlobsExcept, clearAllBlobs } from '../../utils/previewBlobCache';
import { LoadingSpinner } from '../ui/LoadingSpinner';

// Deduplicates in-flight preview requests so React 18 StrictMode double-mount
// shares the same Promise.
const inFlightRequests = new Map<number, Promise<PreviewResponse>>();

function loadPreview(imgId: number): Promise<PreviewResponse> {
  const existing = inFlightRequests.get(imgId);
  if (existing) return existing;

  const p = fetchPreview(imgId).finally(() => {
    inFlightRequests.delete(imgId);
  });
  inFlightRequests.set(imgId, p);
  return p;
}

// Dedup map for page expansion requests (page → promise)
const inFlightPageRequests = new Map<string, Promise<{ imageIds: number[]; hasNext: boolean } | null>>();

export function PreviewPage() {
  const { imageId } = useParams<{ imageId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { state, dispatch } = useAppContext();
  const imgId = Number(imageId);

  const source = searchParams.get('source');           // "overview" | "favorites" | "local" | null
  const tagsQueryParam = searchParams.get('tags');      // only present when source=overview
  const isOverviewNav = source === 'overview' && tagsQueryParam !== null;
  const isFavoritesNav = source === 'favorites';
  const isLocalNav = source === 'local';

  // Snapshot overviewState on mount for use in cleanup
  const overviewStateRef = useRef(state.overviewState);
  overviewStateRef.current = state.overviewState;

  // Track the current imgId for unmount cleanup, so that in-Preview
  // navigation updates the exit point (overview scrolls to the last
  // viewed image, not the one the user entered from).
  const currentImgIdRef = useRef(imgId);
  currentImgIdRef.current = imgId;

  // ============================================================
  // Single-image state (used in both overview and non-overview modes)
  // ============================================================
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // ============================================================
  // Sequence state (only active when source === 'overview')
  // ============================================================
  const [sequence, setSequence] = useState<number[]>([]);
  const [pageStarts, setPageStarts] = useState<Map<number, number>>(new Map());
  const [pageEnds, setPageEnds] = useState<Map<number, number>>(new Map());
  const [idToIndex, setIdToIndex] = useState<Map<number, number>>(new Map());
  const [hasNextPage, setHasNextPage] = useState(true);
  const [minCachedPage, setMinCachedPage] = useState(1);
  const [maxCachedPage, setMaxCachedPage] = useState(1);
  const [previewCache, setPreviewCache] = useState<Map<number, PreviewResponse>>(new Map());
  const [blobCache, setBlobCache] = useState<Map<number, string>>(new Map());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [seqReady, setSeqReady] = useState(false);

  // Ref mirrors
  const sequenceRef = useRef(sequence); sequenceRef.current = sequence;
  const pageStartsRef = useRef(pageStarts); pageStartsRef.current = pageStarts;
  const pageEndsRef = useRef(pageEnds); pageEndsRef.current = pageEnds;
  const idToIndexRef = useRef(idToIndex); idToIndexRef.current = idToIndex;
  const previewCacheRef = useRef(previewCache); previewCacheRef.current = previewCache;
  const blobCacheRef = useRef(blobCache); blobCacheRef.current = blobCache;
  const currentIndexRef = useRef(currentIndex); currentIndexRef.current = currentIndex;
  const hasNextPageRef = useRef(hasNextPage); hasNextPageRef.current = hasNextPage;
  const minCachedPageRef = useRef(minCachedPage); minCachedPageRef.current = minCachedPage;
  const maxCachedPageRef = useRef(maxCachedPage); maxCachedPageRef.current = maxCachedPage;
  const cacheSizeRef = useRef(DEFAULT_PREVIEW_CACHE_COUNT);
  const expandBusyRef = useRef(false);
  const evictBusyRef = useRef(false);
  const initDoneRef = useRef(false);

  // ============================================================
  // Log helpers
  // ============================================================
  const ts = () => {
    const d = new Date();
    const pad = (n: number, len = 2) => String(n).padStart(len, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  };
  const formatPageMap = (starts: Map<number, number>, ends: Map<number, number>) => {
    const s = Array.from(starts.keys()).sort((a, b) => a - b);
    return `{${s.map(p => `p${p}={s:${starts.get(p)},e:${ends.get(p)}}`).join(', ')}}`;

  };
  const logBase = (purpose: string, action: string, kwargs: Record<string, unknown>) => {
    const parts = Object.entries(kwargs).map(([k, v]) => `${k}=${v}`);
    console.log(`[${ts()}] [pv]-[${purpose}] ${action}: ${parts.join(', ')}`);
  };
  const logSequence = (action: string, kwargs: Record<string, unknown>) => logBase('sequence', action, kwargs);
  const logLifecycle = (action: string, kwargs: Record<string, unknown>) => logBase('lifecycle', action, kwargs);
  const logPreload = (action: string, kwargs: Record<string, unknown>) => logBase('preload', action, kwargs);
  const logBlob = (action: string, kwargs: Record<string, unknown>) => logBase('blob', action, kwargs);
  const logExpand = (action: string, kwargs: Record<string, unknown>) => logBase('expand', action, kwargs);

  // ============================================================
  // Shared helpers (reduce duplication)
  // ============================================================

  /** Background blob fetch + state sync. No-op if already cached or no URL. */
  const triggerBlobFetch = useCallback((id: number, url: string | undefined, source: string) => {
    if (!url || blobCacheRef.current.has(id)) return;
    fetchAndCacheBlob(id, url).then(blobUrl => {
      if (blobUrl) {
        logBlob('fetch', { imageId: id, source });
        setBlobCache(prev => {
          const next = new Map(prev);
          next.set(id, blobUrl);
          return next;
        });
      }
    });
  }, []);

  /** Cache a PreviewResponse in the in-memory map. */
  const cacheInMemory = useCallback((id: number, result: PreviewResponse) => {
    setPreviewCache(prev => {
      const next = new Map(prev);
      next.set(id, result);
      return next;
    });
  }, []);

  // ============================================================
  // Build sequence from DB records
  // ============================================================
  const buildSequenceFromRecords = useCallback((records: ImageRecord[]) => {
    const ids: number[] = [];
    const starts = new Map<number, number>();
    const ends = new Map<number, number>();
    const idxMap = new Map<number, number>();

    for (const r of records) {
      const idx = ids.length;
      ids.push(r.imageId);
      idxMap.set(r.imageId, idx);
      if (!starts.has(r.page)) {
        starts.set(r.page, idx);
      }
      ends.set(r.page, idx); // last write wins → last index for this page
    }

    return { ids, starts, ends, idxMap };
  }, []);

  // ============================================================
  // Load preview data for a single image (DB-first, API-fallback)
  // ============================================================
  const loadPreviewData = useCallback(async (id: number): Promise<PreviewResponse | null> => {
    // Check in-memory cache first
    const memCached = previewCacheRef.current.get(id);
    if (memCached) {
      triggerBlobFetch(id, memCached.previewImgUrl, 'memCache');
      return memCached;
    }

    try {
      // Check IndexedDB
      const cached = await getImage(id);
      if (cached?.previewImgUrl) {
        const result = recordToPreviewResponse(cached);
        cacheInMemory(id, result);
        triggerBlobFetch(id, cached.previewImgUrl, 'idb');
        return result;
      }

      // API fallback
      const result = await loadPreview(id);
      persistPreviewResult(result);
      cacheInMemory(id, result);
      triggerBlobFetch(id, result.previewImgUrl, 'api');
      return result;
    } catch {
      return null;
    }
  }, [cacheInMemory, triggerBlobFetch]);

  // ============================================================
  // Expand DB by fetching an overview page
  // ============================================================
  const expandPage = useCallback(async (pageNum: number, tagsQuery: string) => {
    const key = `${tagsQuery}|${pageNum}`;
    const existing = inFlightPageRequests.get(key);
    if (existing) return existing;

    const promise = (async () => {
      try {
        const result = await fetchOverview(pageNum, tagsQuery || undefined);
        if (result.images.length > 0) {
          const normalized = normalizeTagsQuery(tagsQuery);
          const records: ImageRecord[] = result.images.map(img => ({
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
        return { imageIds: result.images.map(i => i.imageId), hasNext: result.pagination.hasNext };
      } catch (err) {
        console.error(`[pv] expend error: page=${pageNum}, errMsg=${String(err)}`)
        return null;
      }
    })();

    inFlightPageRequests.set(key, promise);
    promise.finally(() => inFlightPageRequests.delete(key));
    return promise;
  }, []);

  // ============================================================
  // Rebuild sequence from a page range (replaces full-DB rebuild)
  // ============================================================

  /**
   * Query the DB for a specific page range and rebuild sequence state.
   * The range is determined by the preload window's needs — when the window
   * touches a page boundary and that page isn't yet in the sequence, the
   * caller expands the range and calls this to rebuild.
   *
   * This is the *only* function that mutates sequence/idToIndex/pageStarts/
   * pageEnds/minCachedPage/maxCachedPage, keeping state updates atomic.
   */
  const rebuildSequenceFromRange = useCallback(async (
    startPage: number,
    endPage: number,
    tagsQuery: string,
  ) => {
    const normalized = normalizeTagsQuery(tagsQuery);
    const records = await getImageSequenceInRange(normalized, startPage, endPage);
    if (records.length === 0) return null;

    const built = buildSequenceFromRecords(records);

    const seqMinPage = built.starts.size > 0 ? Math.min(...built.starts.keys()) : startPage;
    const seqMaxPage = built.ends.size > 0 ? Math.max(...built.ends.keys()) : endPage;

    setSequence(built.ids);
    setPageStarts(built.starts);
    setPageEnds(built.ends);
    setIdToIndex(built.idxMap);
    setMinCachedPage(seqMinPage);
    setMaxCachedPage(seqMaxPage);

    logSequence('rebuild', {
      total: built.ids.length,
      pages: `[${seqMinPage}..${seqMaxPage}]`,
      pageMap: formatPageMap(built.starts, built.ends),
    });

    return built;
  }, [buildSequenceFromRecords]);

  // ============================================================
  // Eviction + preload around a center index
  // ============================================================
  const evictAndPreload = useCallback(async (centerIdx: number, N: number, seq: number[]) => {
    if (evictBusyRef.current) return;
    evictBusyRef.current = true;

    const retentionStart = Math.max(0, centerIdx - (N + 1));
    const retentionEnd = Math.min(seq.length - 1, centerIdx + (N + 1));
    const preloadStart = Math.max(0, centerIdx - N);
    const preloadEnd = Math.min(seq.length - 1, centerIdx + N);

    logPreload('window', {
      centerIdx,
      N,
      preload: `[${preloadStart}..${preloadEnd}]`,
      retention: `[${retentionStart}..${retentionEnd}]`,
      seqLen: seq.length,
    });

    // --- Evict blob cache outside retention window ---
    const keepIds = new Set<number>();
    for (let i = retentionStart; i <= retentionEnd; i++) {
      const id = seq[i];
      if (id !== undefined) keepIds.add(id);
    }
    const evictedCount = evictBlobsExcept(keepIds);
    if (evictedCount > 0) {
      // Collect evicted entries for a single summary log outside setState,
      // avoiding React 18 StrictMode double-invocation of the updater function.
      const evicted: { id: number; idx: number | undefined }[] = [];
      for (const [id] of blobCacheRef.current) {
        if (!keepIds.has(id)) {
          evicted.push({ id, idx: idToIndexRef.current.get(id) });
        }
      }
      logBlob('evict', { count: evicted.length, ids: `[${evicted.map(e => `${e.id}(${e.idx})`).join(', ')}]` });

      // Sync state with what evictBlobsExcept already did in the module-level Map
      setBlobCache(prev => {
        const next = new Map(prev);
        for (const [id] of prev) {
          if (!keepIds.has(id)) next.delete(id);
        }
        return next;
      });
    }

    // Evict: remove from metadata cache if outside retention window
    setPreviewCache(prev => {
      const next = new Map(prev);
      for (const [id] of prev) {
        const idx = idToIndexRef.current.get(id);
        if (idx !== undefined && (idx < retentionStart || idx > retentionEnd)) {
          next.delete(id);
        }
      }
      return next;
    });

    // Preload: load images inside preload window not yet cached
    const toLoad: number[] = [];
    for (let i = preloadStart; i <= preloadEnd; i++) {
      const id = seq[i];
      if (id !== undefined && !previewCacheRef.current.has(id)) {
        toLoad.push(id);
      }
    }
    if (toLoad.length > 0) {
      await Promise.allSettled(toLoad.map(id => loadPreviewData(id)));
    }

    // --- Log final cache state after eviction + preload ---
    // previewCacheRef is stale at this point — React state updates from
    // cacheInMemory haven't been committed yet. Report the ref values as-is
    // and separately include toLoad so the reader knows what was just loaded.
    {
      const idxMap = idToIndexRef.current;

      const fmt = (keys: Iterable<number>) => {
        const entries: { id: number; idx: number }[] = [];
        for (const id of keys) {
          const idx = idxMap.get(id) ?? -1;
          entries.push({ id, idx });
        }
        entries.sort((a, b) => a.idx - b.idx);
        return `[${entries.map(e => `${e.id}(${e.idx})`).join(', ')}]`;
      };

      logPreload('window:done', {
        previewCache: fmt(previewCacheRef.current.keys()),
        blobCache: fmt(blobCacheRef.current.keys()),
        toLoad: fmt(toLoad),
      });
    }

    evictBusyRef.current = false;

    // Check if page expansion is needed
    checkPageExpansion(centerIdx, N);
  }, [loadPreviewData]);

  // ============================================================
  // Check if preload window edge touches a page boundary.
  // When the window extends beyond the cached page range, we fetch the
  // missing page(s) from the API and rebuild the sequence from the
  // expanded range — naturally handling multi-page gaps.
  // ============================================================
  const checkPageExpansion = useCallback((centerIdx: number, N: number) => {
    if (expandBusyRef.current) return;

    const seq = sequenceRef.current;
    const starts = pageStartsRef.current;
    const hasNext = hasNextPageRef.current;
    const minPage = minCachedPageRef.current;
    const maxPage = maxCachedPageRef.current;
    const tagsQuery = tagsQueryParam;
    if (!tagsQuery) return;

    const windowLeft = centerIdx - N;
    const windowRight = centerIdx + N;

    let newStartPage = minPage;
    let newEndPage = maxPage;

    // Check backward: preload window left edge touches/exceeds the start
    // of the sequence, and there are earlier pages available.
    if (windowLeft <= 0 && minPage > 1 && !starts.has(minPage - 1)) {
      newStartPage = minPage - 1;
    }

    // Check forward: preload window right edge touches/exceeds the end
    // of the sequence, and there are more pages available.
    if (windowRight >= seq.length - 1 && hasNext && !starts.has(maxPage + 1)) {
      newEndPage = maxPage + 1;
    }

    if (newStartPage === minPage && newEndPage === maxPage) return;

    logExpand('trigger', {
      oldRange: `[${minPage}..${maxPage}]`,
      newRange: `[${newStartPage}..${newEndPage}]`,
      windowLeft,
      windowRight,
      seqLen: seq.length,
      hasNext,
    });

    expandBusyRef.current = true;

    // Fetch missing pages from API, then rebuild sequence from expanded range
    const fetches: Promise<{ imageIds: number[]; hasNext: boolean } | null>[] = [];
    if (newStartPage < minPage) fetches.push(expandPage(newStartPage, tagsQuery));
    if (newEndPage > maxPage) fetches.push(expandPage(newEndPage, tagsQuery));

    Promise.all(fetches).then(async (results) => {
      const built = await rebuildSequenceFromRange(newStartPage, newEndPage, tagsQuery);

      if (built) {
        // Find the current image in the rebuilt sequence (its index may have
        // shifted if pages were prepended).
        const currentId = seq[centerIdx];
        const newIdx = built.idxMap.get(currentId);
        if (newIdx !== undefined) {
          setCurrentIndex(newIdx);
        }
      }

      // Update hasNextPage from forward expansion result
      if (newEndPage > maxPage) {
        const fwdResult = results.find(r => r !== null);
        if (fwdResult) {
          setHasNextPage(fwdResult.hasNext);
          logExpand('done', { newHasNext: fwdResult.hasNext });
        }
      } else {
        logExpand('done', { rebuilt: built?.ids.length ?? 0 });
      }

      expandBusyRef.current = false;
    });
  }, [tagsQueryParam, expandPage, rebuildSequenceFromRange]);

  // ============================================================
  // Navigation handler — only changes URL; the imgId effect below
  // is the single entry point for handling index/cache/preload.
  // ============================================================
  const navigateTo = useCallback((direction: -1 | 1) => {
    const idx = currentIndexRef.current;
    const seq = sequenceRef.current;
    const newIdx = idx + direction;

    if (newIdx < 0 || newIdx >= seq.length) return;

    const newImageId = seq[newIdx];
    navigate(
      `/preview/${newImageId}?source=overview&tags=${encodeURIComponent(tagsQueryParam!)}`,
      { replace: true },
    );
  }, [tagsQueryParam, navigate]);

  // ============================================================
  // Init sequence (overview mode only) — runs once on mount
  // ============================================================
  useEffect(() => {
    if (!isOverviewNav) {
      // Non-overview: skip sequence setup
      setSeqReady(false);
      return;
    }
    if (initDoneRef.current) return;

    const init = async () => {
      initDoneRef.current = true;
      const N = await getPreviewCacheSize();
      cacheSizeRef.current = N;

      const normalized = normalizeTagsQuery(tagsQueryParam!);

      // Determine the entry image's page to scope the initial query.
      // Start with a conservative range around the entry page — the
      // expansion check after init will widen if needed.
      const entryRecord = await getImage(imgId);
      const entryPage = entryRecord?.page || 1;
      const rangeStart = Math.max(1, entryPage - 1);
      const rangeEnd = entryPage + 1;

      const built = await rebuildSequenceFromRange(rangeStart, rangeEnd, normalized);
      if (!built) {
        // No cached images for this tagsQuery — fall back to single-image mode
        setSeqReady(false);
        return;
      }

      setHasNextPage(true);

      // Find current image in sequence
      const idx = built.idxMap.get(imgId);
      if (idx === undefined) {
        // Current image not in DB sequence — fallback
        setSeqReady(false);
        return;
      }
      setCurrentIndex(idx);

      logLifecycle('init', {
        entryImgId: imgId,
        entryPage,
        cacheSize: N,
        idx,
        initRange: `[${rangeStart}..${rangeEnd}]`,
        seqLen: built.ids.length,
      });

      // Preload window
      const preloadStart = Math.max(0, idx - N);
      const preloadEnd = Math.min(built.ids.length - 1, idx + N);
      const tasks: Promise<unknown>[] = [];
      for (let i = preloadStart; i <= preloadEnd; i++) {
        const id = built.ids[i];
        if (id !== undefined) {
          tasks.push(loadPreviewData(id));
        }
      }
      await Promise.allSettled(tasks);

      // Check expansion on init (window edges might already touch boundaries)
      setSeqReady(true);
    };

    init();
  }, [isOverviewNav, tagsQueryParam, imgId, buildSequenceFromRecords, loadPreviewData, rebuildSequenceFromRange]);

  // Run expansion check after seqReady flips and refs have synced
  useEffect(() => {
    if (!seqReady || !isOverviewNav) return;
    const N = cacheSizeRef.current;
    const idx = currentIndexRef.current;
    checkPageExpansion(idx, N);
  }, [seqReady, isOverviewNav, checkPageExpansion]);

  // ============================================================
  // Image load + overview preload window maintenance.
  //
  // State machine:
  //   isOverviewNav=false  → single-image mode: IDB → API
  //   isOverviewNav=true && !seqReady → WAIT (spinner, sync return, no async tail)
  //   isOverviewNav=true && seqReady
  //     ├─ previewCache HIT  → render immediately
  //     └─ previewCache MISS → safety net: IDB → API, result → previewCache
  //
  // The key insight: when seqReady is false, we do NOT fall back to
  // single-image mode. We just wait synchronously. When seqReady flips,
  // the effect re-runs cleanly — no in-flight async work to cancel.
  // ============================================================
  useEffect(() => {
    let cancelled = false;

    // ── Non-overview: single-image mode ──────────────────────
    if (!isOverviewNav) {
      // Determine source store to load from
      const loadSource = isFavoritesNav ? 'favorites' : isLocalNav ? 'local' : 'unknown';
      logLifecycle('effect', { imgId, mode: 'single', source: loadSource });
      setLoading(true);
      setError('');

      const load = async () => {
        try {
          if (isFavoritesNav) {
            // Load from favorites store (authoritative — no fallback)
            const fav = await getFavorite(imgId);
            if (cancelled) return;

            if (!fav) {
              setError('This image record is corrupted or has been removed.');
              return;
            }

            logLifecycle('effect', { imgId, mode: 'single:favorites' });
            setData(favoriteToPreviewResponse(fav));
            setBlobCache(new Map()); // no blob for favorites
          } else if (isLocalNav) {
            // Load from downloads store (authoritative — no fallback)
            const result = await loadDownloadPreview(imgId);
            if (cancelled) return;

            if (!result) {
              setError('This image record is corrupted or has been removed.');
              return;
            }

            logLifecycle('effect', { imgId, mode: 'single:downloads', hasBlob: String(!!result.blobUrl) });
            setData(result.preview);

            // If we have a blob from the download, use it directly (offline viewing!)
            if (result.blobUrl) {
              setBlobCache(new Map([[imgId, result.blobUrl]]));
            }
          } else {
            // Unknown source — treat as error
            logLifecycle('effect', { imgId, mode: 'single:unknownSource' });
            setError('Invalid navigation source.');
          }
        } catch (err) {
          if (!cancelled) {
            console.error('[pv] single load error:', err);
            setError('Failed to load image');
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      };

      load();
      return () => { cancelled = true; };
    }

    // ── Overview: wait for sequence init ─────────────────────
    // No async tail — when seqReady flips to true, this effect
    // cleanly re-runs into the overview branch below.
    if (!seqReady) {
      logLifecycle('effect', { imgId, mode: 'waitSeq' });
      setLoading(true);
      setError('');
      return;
    }

    // ── Overview: sequence ready, use previewCache ───────────
    const idx = idToIndexRef.current.get(imgId);
    logLifecycle('effect', {
      imgId,
      mode: 'overview',
      idx: idx !== undefined ? idx : 'miss',
      seqLen: sequenceRef.current.length,
    });

    if (idx !== undefined) {
      setCurrentIndex(idx);
      const N = cacheSizeRef.current;
      const seq = sequenceRef.current;
      evictAndPreload(idx, N, seq); // fire-and-forget
    } else {
      // Image not in sequence — shouldn't normally happen when
      // seqReady is true, but handle gracefully.
      console.warn(`[pv] seqMiss: imgId=${imgId}, seq=[${sequenceRef.current.join(', ')}]`);
    }

    // Try in-memory preview cache first
    const cached = previewCacheRef.current.get(imgId);
    if (cached) {
      logLifecycle('effect', { imgId, mode: 'cacheHit' });
      setData(cached);
      setLoading(false);
      setError('');
      return;
    }

    // Safety net: previewCache miss. The preload window should
    // have covered this, but if it didn't (race, narrow window),
    // fall back to IDB → API and write the result into
    // previewCache so it's available on revisit.
    logLifecycle('effect', { imgId, mode: 'cacheMiss', previewCacheSize: previewCacheRef.current.size });

    const load = async () => {
      try {
        const cached = await getImage(imgId);
        if (cancelled) return;

        if (cached?.previewImgUrl) {
          const result = recordToPreviewResponse(cached);
          cacheInMemory(imgId, result);
          logLifecycle('effect', { imgId, mode: 'cacheMiss:idbHit' });
          setData(result);
          setLoading(false);
          triggerBlobFetch(imgId, cached.previewImgUrl, 'idb:single');
          return;
        }

        logLifecycle('effect', { imgId, mode: 'cacheMiss:api' });
        const result = await loadPreview(imgId);
        if (cancelled) return;

        cacheInMemory(imgId, result);
        persistPreviewResult(result);
        setData(result);
        setLoading(false);
        triggerBlobFetch(imgId, result.previewImgUrl, 'api:single');
      } catch (err) {
        if (!cancelled) setError('Failed to load image');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [imgId, isOverviewNav, seqReady, evictAndPreload, triggerBlobFetch, cacheInMemory]);

  // ============================================================
  // Save preview state on unmount (for overview return positioning).
  // Records the *exit* imageId (the last image the user viewed before
  // leaving preview), so that OverviewPage scrolls to the correct spot.
  // In-Preview navigation updates currentImgIdRef each render, so the
  // exit point always reflects the user's final position.
  // ============================================================
  useEffect(() => {
    return () => {
      // Only save overview state when we entered from overview navigation.
      // For non-overview sources (favorites, downloads, direct link), the
      // preview images do not belong to the current overview search and
      // saving them would pollute overviewState with stale data, causing
      // incorrect scroll restoration on the next overview visit.
      if (!isOverviewNav) {
        clearAllBlobs();
        return;
      }

      const ov = overviewStateRef.current;
      const exitImgId = currentImgIdRef.current;

      getImagePage(exitImgId).then(sourcePage => {
        logLifecycle('exit', { previewId: exitImgId, previewPage: sourcePage !== undefined ? sourcePage : 'undefined' });
        dispatch({
          type: 'SAVE_OVERVIEW_STATE',
          payload: {
            currentPage: ov?.currentPage || 1,
            scrollTop: ov?.scrollTop ?? 0,
            currentPreviewId: exitImgId,
            currentPreviewPage: sourcePage,
          },
        });
      });

      // Release all blob Object URLs
      clearAllBlobs();
    };
  }, [dispatch, isOverviewNav]);

  // ============================================================
  // Compute hasPrev/hasNext for nav buttons
  // ============================================================
  const hasPrev = isOverviewNav && seqReady && currentIndex > 0;
  const hasNext = isOverviewNav && seqReady && (currentIndex < sequence.length - 1 || hasNextPage);

  // ============================================================
  // Render
  // ============================================================
  if (loading) {
    return <LoadingSpinner className="h-full" />;
  }

  if (error || !data) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-gray-400 gap-3">
        <span>{error || 'Image not found'}</span>
        <button
          className="px-4 py-2 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
          onClick={() => navigate(-1)}
        >
          Go Back
        </button>
      </div>
    );
  }

  const imgSrc = blobCache.get(data.imageId) ?? data.previewImgUrl;

  return (
    <div className="relative h-full">
      <ImageViewer
        src={imgSrc}
      />
      <InfoSheet
        imageId={data.imageId}
        previewImgUrl={data.previewImgUrl}
        originalImgUrl={data.originalImgUrl}
        tags={data.tags}
        dimensions={data.dimensions}
        source={data.source}
        rating={data.rating}
        fileSize={data.fileSize}
        isFavorite={state.favoriteIds.has(data.imageId)}
      />

      {/* Navigation arrows (only from overview) */}
      {isOverviewNav && seqReady && (
        <PreviewNavButtons
          onPrev={() => navigateTo(-1)}
          onNext={() => navigateTo(1)}
          hasPrev={hasPrev}
          hasNext={hasNext}
        />
      )}

      {/* Back button */}
      <button
        className="absolute top-3 left-3 z-30 w-9 h-9 bg-gray-900/80 backdrop-blur rounded-full flex items-center justify-center text-gray-300 hover:text-white hover:bg-gray-800 transition-all shadow-lg border border-gray-700"
        onClick={() => navigate(-1)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
      </button>
    </div>
  );
}
