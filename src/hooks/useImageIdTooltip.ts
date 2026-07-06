import { useState, useCallback, useRef } from 'react';

export interface TooltipData {
  x: number;
  y: number;
  imageId: number;
  page?: number;
}

export function useImageIdTooltip() {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPress = useRef(false);

  const showAt = useCallback((imageId: number, x: number, y: number, page?: number) => {
    setTooltip({ x: x + 12, y: y + 12, imageId, page });
  }, []);

  const hide = useCallback(() => {
    setTooltip(null);
  }, []);

  // --- Pointer (desktop) ---
  const onPointerEnter = useCallback((e: React.PointerEvent<HTMLDivElement>, imageId: number, page?: number) => {
    if (e.pointerType !== 'mouse') return;
    showAt(imageId, e.clientX, e.clientY, page);
  }, [showAt]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>, imageId: number, page?: number) => {
    if (e.pointerType !== 'mouse') return;
    showAt(imageId, e.clientX, e.clientY, page);
  }, [showAt]);

  const onPointerLeave = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    hide();
  }, [hide]);

  // --- Touch (mobile) long-press ---
  const onTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>, imageId: number, page?: number) => {
    isLongPress.current = false;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      isLongPress.current = true;
      const touch = e.targetTouches[0];
      if (touch) {
        showAt(imageId, touch.clientX, touch.clientY, page);
      }
    }, 500);
  }, [showAt]);

  const onTouchMove = useCallback((e: React.TouchEvent<HTMLDivElement>, imageId: number, page?: number) => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    // If tooltip is already showing, keep tracking the finger
    if (isLongPress.current) {
      const touch = e.targetTouches[0];
      if (touch) {
        showAt(imageId, touch.clientX, touch.clientY, page);
      }
    }
  }, [showAt]);

  const onTouchEnd = useCallback(() => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    hide();
  }, [hide]);

  return {
    tooltip,
    bindings: {
      onPointerEnter,
      onPointerMove,
      onPointerLeave,
      onTouchStart,
      onTouchMove,
      onTouchEnd,
    },
  };
}
