import { useRef, useEffect, useState, useCallback } from 'react';

/**
 * Tracks the top-most and bottom-most visible pages in the viewport.
 *
 * Observes all `[data-page]` elements via IntersectionObserver (threshold 0).
 * Returns the smallest and largest visible page numbers.
 */
export function usePageVisibility(
  scrollContainerRef: React.RefObject<HTMLElement | null>,
): {
  topVisiblePage: number;
  bottomVisiblePage: number;
} {
  const [topVisiblePage, setTopVisiblePage] = useState(1);
  const [bottomVisiblePage, setBottomVisiblePage] = useState(1);
  const visiblePagesRef = useRef<Set<number>>(new Set());

  const recalc = useCallback(() => {
    const pages = visiblePagesRef.current;
    if (pages.size === 0) return;
    const sorted = Array.from(pages).sort((a, b) => a - b);
    setTopVisiblePage(prev => {
      const next = sorted[0];
      return prev !== next ? next : prev;
    });
    setBottomVisiblePage(prev => {
      const next = sorted[sorted.length - 1];
      return prev !== next ? next : prev;
    });
  }, []);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      entries => {
        let changed = false;
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const pageAttr = el.getAttribute('data-page');
          if (!pageAttr) continue;
          const pageNum = parseInt(pageAttr, 10);
          if (isNaN(pageNum)) continue;

          if (entry.isIntersecting) {
            if (!visiblePagesRef.current.has(pageNum)) {
              visiblePagesRef.current.add(pageNum);
              changed = true;
            }
          } else {
            if (visiblePagesRef.current.has(pageNum)) {
              visiblePagesRef.current.delete(pageNum);
              changed = true;
            }
          }
        }
        if (changed) recalc();
      },
      { root: container, threshold: 0 },
    );

    const observeAll = () => {
      const elements = container.querySelectorAll('[data-page]');
      elements.forEach(el => observer.observe(el));
    };
    observeAll();

    const mutationObserver = new MutationObserver(observeAll);
    mutationObserver.observe(container, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
      visiblePagesRef.current.clear();
    };
  }, [scrollContainerRef, recalc]);

  return { topVisiblePage, bottomVisiblePage };
}
