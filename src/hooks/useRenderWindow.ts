import { useState, useEffect, useRef } from 'react';
import type React from 'react';
import { usePageVisibility } from './usePageVisibility';

// ── Types ───────────────────────────────────────────────────────────

export interface UseRenderWindowInput {
  /** The scroll container element ref — root for IntersectionObservers */
  containerRef: React.RefObject<HTMLDivElement | null>;

  /** Current page cache (Map<pageNum, images>) — read only to detect ranges.
   *  The hook only reads keys and size, never individual image data. */
  pageMapRef: React.MutableRefObject<Map<number, unknown>>;

  /** Whether more pages are available from the API */
  hasMoreRef: React.MutableRefObject<boolean>;

  /** Whether a load is in flight */
  loadingRef: React.MutableRefObject<boolean>;

  /** Concurrency guard — skip all expansion signals when true */
  adjustBusyRef: React.MutableRefObject<boolean>;

  /** Number of buffer pages on each side of the viewport */
  cacheSizeRef: React.MutableRefObject<number>;

  /** Gate: while true, skip all reactive expansion/eviction signals.
   *  Set by OverviewPage during init / scroll-to-center restore. */
  pendingRestoreScrollRef: React.MutableRefObject<boolean>;

  /** Previous render's topVisiblePage.  OverviewPage owns this so it can
   *  seed it to Number.MAX_SAFE_INTEGER on Preview→Overview restore. */
  prevTopRef: React.MutableRefObject<number>;

  /** Previous render's bottomVisiblePage.  OverviewPage owns this so it can
   *  seed it to 0 on Preview→Overview restore. */
  prevBottomRef: React.MutableRefObject<number>;

  /** Current tag query string. When this changes, desiredRange is reset
   *  to start from page 1 (matching OverviewPage's tag-change init). */
  tagsQuery: string;

  /** Gate: OverviewPage sets this true after initial load / restore
   *  completes.  Until then the hook skips sentinel + visibility
   *  signals to avoid driving spurious maintainWindow() calls
   *  with a default desiredRange that doesn't match reality. */
  initialLoadDoneRef: React.MutableRefObject<boolean>;

  /**
   * Optional override for the initial desiredRange.
   * When OverviewPage is restoring from a saved state (e.g. returning from
   * PreviewPage), it knows the center page and cache size ahead of time.
   * Passing them here avoids a one-frame gap where desiredRange={1,1+cs}
   * while the real content starts at page 4, which would cause a spurious
   * eviction cascade.
   */
  initialRange?: { startPage: number; endPage: number };
}

export interface UseRenderWindowOutput {
  /**
   * The recommended page window that should be loaded.
   * OverviewPage's maintainWindow effect ensures pages in [startPage, endPage]
   * are present in pageMap, and evicts pages outside.
   */
  desiredRange: { startPage: number; endPage: number };

  /** Attach to a div placed at the top of the scroll container */
  topSentinelRef: React.RefObject<HTMLDivElement>;

  /** Attach to a div placed at the bottom of the scroll container */
  bottomSentinelRef: React.RefObject<HTMLDivElement>;
}

// ── Log helper ────────────────────────────────────────────────────────

let _logCount = 0;
const logRW = (action: string, extra: Record<string, unknown>) => {
  const d = new Date();
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const ts = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  const parts = Object.entries(extra)
    .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`)
    .join(' ');
  console.log(`[${ts}] [RW#${++_logCount}] ${action} ${parts}`);
};

// ── Hook ────────────────────────────────────────────────────────────

export function useRenderWindow(input: UseRenderWindowInput): UseRenderWindowOutput {
  const {
    containerRef,
    pageMapRef,
    hasMoreRef,
    loadingRef,
    adjustBusyRef,
    cacheSizeRef,
    pendingRestoreScrollRef,
    initialLoadDoneRef,
    prevTopRef,
    prevBottomRef,
    tagsQuery,
    initialRange,
  } = input;

  // ── Recommended render window ───────────────────────────────────
  const initialCacheSize = cacheSizeRef.current;
  const [desiredRange, setDesiredRange] = useState<{ startPage: number; endPage: number }>(
    initialRange ?? { startPage: 1, endPage: 1 + initialCacheSize },
  );

  logRW('state:init', {
    initialRange: initialRange ?? null,
    cs: initialCacheSize,
    desiredRange: JSON.stringify(desiredRange),
  });

  // ── Reset desiredRange on tag change ────────────────────────────
  //     Mirrors OverviewPage's tag-change init which flushes pageMap
  //     and starts fresh from page 1.  Skip the first render so that
  //     initialRange (if provided) isn't immediately overwritten.
  const prevTagsRef = useRef(tagsQuery);
  useEffect(() => {
    if (prevTagsRef.current === tagsQuery) return; // skip mount
    const old = prevTagsRef.current;
    prevTagsRef.current = tagsQuery;
    const next = { startPage: 1, endPage: 1 + cacheSizeRef.current };
    logRW('state:tag-reset', { from: old, to: tagsQuery, next: JSON.stringify(next) });
    setDesiredRange(next);
  }, [tagsQuery]);

  // ── Sentinel refs (OverviewPage attaches these to sentinel divs) ─
  const topSentinelRef = useRef<HTMLDivElement>(null!);
  const bottomSentinelRef = useRef<HTMLDivElement>(null!);

  // ── Visibility tracking ─────────────────────────────────────────
  const { topVisiblePage, bottomVisiblePage } = usePageVisibility(containerRef);

  // ── Helper: active? ─────────────────────────────────────────────
  //     All three gates must pass for the hook to emit signals.
  const isActiveRef = useRef(false);
  isActiveRef.current =
    initialLoadDoneRef.current && !pendingRestoreScrollRef.current;

  // ── Bottom sentinel → expand forward ────────────────────────────
  useEffect(() => {
    const s = bottomSentinelRef.current;
    const obs = new IntersectionObserver(
      entries => {
        if (!isActiveRef.current) return;
        if (
          entries[0].isIntersecting &&
          !loadingRef.current &&
          !adjustBusyRef.current &&
          hasMoreRef.current
        ) {
          setDesiredRange(prev => {
            const next = {
              startPage: prev.startPage,
              endPage: prev.endPage + cacheSizeRef.current,
            };
            logRW('sentinel:bottom', {
              prev: JSON.stringify(prev),
              next: JSON.stringify(next),
              cs: cacheSizeRef.current,
            });
            return next;
          });
        }
      },
      { rootMargin: '800px' },
    );
    obs.observe(s);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Top sentinel → expand backward ──────────────────────────────
  useEffect(() => {
    const s = topSentinelRef.current;
    const obs = new IntersectionObserver(
      entries => {
        if (!isActiveRef.current) return;
        const minPage = pageMapRef.current.size > 0
          ? Math.min(...pageMapRef.current.keys())
          : 1;
        if (
          entries[0].isIntersecting &&
          !loadingRef.current &&
          !adjustBusyRef.current &&
          minPage > 1
        ) {
          setDesiredRange(prev => {
            const next = {
              startPage: Math.max(1, prev.startPage - cacheSizeRef.current),
              endPage: prev.endPage,
            };
            logRW('sentinel:top', {
              prev: JSON.stringify(prev),
              next: JSON.stringify(next),
              cs: cacheSizeRef.current,
              minPage,
            });
            return next;
          });
        }
      },
      { rootMargin: '800px 0px 0px 0px' },
    );
    obs.observe(s);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Visibility-change → contract + expand desiredRange ──────────
  //     DOWNWARD (topVisiblePage ↑):  shrink startPage upward
  //     UPWARD   (bottomVisiblePage ↓): shrink endPage downward
  //     Also reactive expansion: when new pages scroll into view,
  //     expand the range ahead of the user.
  useEffect(() => {
    logRW('vis-eff:enter', {
      active: isActiveRef.current,
      mapSize: pageMapRef.current.size,
      newTop: topVisiblePage,
      newBottom: bottomVisiblePage,
      oldTop: prevTopRef.current,
      oldBottom: prevBottomRef.current,
      desiredRange: JSON.stringify(desiredRange),
    });

    if (!isActiveRef.current) {
      logRW('vis-eff:bail', { reason: 'not-active' });
      return;
    }
    if (pageMapRef.current.size === 0) {
      logRW('vis-eff:bail', { reason: 'empty-map' });
      return;
    }

    const newTop = topVisiblePage;
    const newBottom = bottomVisiblePage;
    const oldTop = prevTopRef.current;
    const oldBottom = prevBottomRef.current;

    if (newTop === oldTop && newBottom === oldBottom) {
      logRW('vis-eff:bail', { reason: 'unchanged' });
      return;
    }

    // --- CONTRACT (eviction signals) ---
    // Downward: pages left the viewport from the top
    if (newTop > oldTop) {
      setDesiredRange(prev => {
        const next = {
          startPage: Math.max(1, oldTop - cacheSizeRef.current),
          endPage: prev.endPage,
        };
        logRW('vis:contract:downward', {
          oldTop,
          newTop,
          cs: cacheSizeRef.current,
          prev: JSON.stringify(prev),
          next: JSON.stringify(next),
        });
        return next;
      });
    }
    // Upward: pages left the viewport from the bottom
    if (newBottom < oldBottom) {
      setDesiredRange(prev => {
        const next = {
          startPage: prev.startPage,
          endPage: oldBottom + cacheSizeRef.current,
        };
        logRW('vis:contract:upward', {
          oldBottom,
          newBottom,
          cs: cacheSizeRef.current,
          prev: JSON.stringify(prev),
          next: JSON.stringify(next),
        });
        return next;
      });
    }

    // --- REACTIVE EXPANSION (skip if adjustBusy in-flight) ---
    if (!adjustBusyRef.current) {
      // Downward: new page entered from below → preload forward
      if (newBottom > oldBottom) {
        const target = newBottom + cacheSizeRef.current;
        const maxLoaded = pageMapRef.current.size > 0
          ? Math.max(...pageMapRef.current.keys())
          : 0;
        if (maxLoaded < target && hasMoreRef.current) {
          setDesiredRange(prev => {
            const next = { startPage: prev.startPage, endPage: target };
            logRW('vis:expand:downward', {
              newBottom,
              oldBottom,
              target,
              maxLoaded,
              prev: JSON.stringify(prev),
              next: JSON.stringify(next),
            });
            return next;
          });
        }
      }
      // Upward: new page entered from above → preload backward
      if (newTop < oldTop) {
        const target = Math.max(1, newTop - cacheSizeRef.current);
        const minLoaded = pageMapRef.current.size > 0
          ? Math.min(...pageMapRef.current.keys())
          : 1;
        if (minLoaded > target) {
          setDesiredRange(prev => {
            const next = { startPage: target, endPage: prev.endPage };
            logRW('vis:expand:upward', {
              newTop,
              oldTop,
              target,
              minLoaded,
              prev: JSON.stringify(prev),
              next: JSON.stringify(next),
            });
            return next;
          });
        }
      }
    } else {
      logRW('vis:skip-expansion', { reason: 'adjustBusy' });
    }

    prevTopRef.current = newTop;
    prevBottomRef.current = newBottom;

    logRW('vis-eff:exit', {
      wroteTop: newTop,
      wroteBottom: newBottom,
    });
  }, [topVisiblePage, bottomVisiblePage]);

  return { desiredRange, topSentinelRef, bottomSentinelRef };
}
