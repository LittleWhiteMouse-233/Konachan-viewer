import { useRef, useState, useEffect, useCallback } from 'react';
import {
  clampWithOverscroll,
  clampToBounds,
  computePanBounds,
  zoomAtCursor,
  screenDeltaToImageDelta,
  clampScale,
  fitContain,
} from './gestureMath';
import { createSpringBack, type SpringBackController } from './springBack';
import { OVERSCROLL_MAX } from '../utils/constants';

interface TransformState {
  tx: number;
  ty: number;
  scale: number;
}

interface UseImageZoomOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  imgRef: React.RefObject<HTMLImageElement | null>;
  imageSize: { width: number; height: number };
  containerSize: { width: number; height: number };
  isAutoRotated: boolean;
  enabled: boolean;
}

interface UseImageZoomReturn {
  transform: TransformState;
  fittedSize: { width: number; height: number };
  isZoomed: boolean;
  isDragging: boolean;
}

export function useImageZoom(options: UseImageZoomOptions): UseImageZoomReturn {
  const { containerRef, imgRef, imageSize, containerSize, isAutoRotated, enabled } = options;

  // ── React state (for render-triggering) ──────────────────────
  const [transform, setTransformState] = useState<TransformState>({ tx: 0, ty: 0, scale: 1 });
  const [isDragging, setIsDragging] = useState(false);

  // ── Refs (live values, no re-render overhead) ────────────────
  const transformRef = useRef<TransformState>({ tx: 0, ty: 0, scale: 1 });
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startTx: number;
    startTy: number;
    startPointerX: number;
    startPointerY: number;
  }>({
    active: false,
    pointerId: null,
    startTx: 0,
    startTy: 0,
    startPointerX: 0,
    startPointerY: 0,
  });
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const springBackRef = useRef<SpringBackController | null>(null);
  const fittedSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  // Keep refs in sync with latest props/state
  const containerSizeRef = useRef(containerSize);
  containerSizeRef.current = containerSize;
  const isAutoRotatedRef = useRef(isAutoRotated);
  isAutoRotatedRef.current = isAutoRotated;

  // ── Fitted size ──────────────────────────────────────────────
  const fittedSize = fitContain(
    imageSize.width,
    imageSize.height,
    containerSize.width,
    containerSize.height,
    isAutoRotated,
  );
  fittedSizeRef.current = fittedSize;

  // ── Image change detection ───────────────────────────────────
  // Reset transform when image dimensions or auto-rotate changes
  const prevImageKey = useRef('');
  const imageKey = `${imageSize.width}x${imageSize.height}r${isAutoRotated ? '1' : '0'}`;

  useEffect(() => {
    const changed = prevImageKey.current !== imageKey && prevImageKey.current !== '';
    prevImageKey.current = imageKey;

    if (changed) {
      // Cancel any in-progress spring-back
      springBackRef.current?.cancel();
      springBackRef.current = null;
      // Reset drag state
      dragStateRef.current.active = false;
      dragStateRef.current.pointerId = null;
      // Reset transform
      const reset: TransformState = { tx: 0, ty: 0, scale: 1 };
      transformRef.current = reset;
      setTransformState(reset);
      setIsDragging(false);
    }
  }, [imageKey]);

  // ── DOM mutation (bypasses React for 60fps) ──────────────────
  const applyToDOM = useCallback(
    (t: TransformState) => {
      const img = imgRef.current;
      if (!img) return;
      img.style.transform = `translate(${t.tx}px, ${t.ty}px) scale(${t.scale})`;
      img.style.transformOrigin = 'center center';
    },
    [imgRef],
  );

  // ── Spring-back helpers ──────────────────────────────────────
  const getCurrentBounds = useCallback(() => {
    return computePanBounds(
      fittedSizeRef.current.width,
      fittedSizeRef.current.height,
      transformRef.current.scale,
      containerSizeRef.current.width,
      containerSizeRef.current.height,
    );
  }, []);

  const ensureSpringBack = useCallback(() => {
    springBackRef.current?.cancel();
    springBackRef.current = null;

    const { tx, ty } = transformRef.current;
    const bounds = getCurrentBounds();

    // Only start if we're actually out of bounds
    const target = clampToBounds(tx, ty, bounds);
    if (Math.abs(tx - target.tx) < 0.5 && Math.abs(ty - target.ty) < 0.5) {
      return;
    }

    const controller = createSpringBack({
      getTransform: () => transformRef.current,
      applyTransform: (t) => {
        transformRef.current = t;
        // Direct DOM mutation
        const img = imgRef.current;
        if (img) {
          img.style.transform = `translate(${t.tx}px, ${t.ty}px) scale(${t.scale})`;
          img.style.transformOrigin = 'center center';
        }
      },
      getFittedSize: () => fittedSizeRef.current,
      getContainerSize: () => containerSizeRef.current,
      onComplete: (final) => {
        transformRef.current = final;
        setTransformState(final);
        springBackRef.current = null;
      },
      stiffness: 0.25,
    });

    springBackRef.current = controller;
    controller.start();
  }, [getCurrentBounds, imgRef]);

  // ── Apply transform to both ref, DOM, and React state ────────
  const applyFullUpdate = useCallback(
    (t: TransformState) => {
      transformRef.current = t;
      applyToDOM(t);
      setTransformState(t);
    },
    [applyToDOM],
  );

  // Double-tap/double-click reset
  const resetTransform = useCallback(() => {
    springBackRef.current?.cancel();
    springBackRef.current = null;
    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = null;
    const t: TransformState = { tx: 0, ty: 0, scale: 1 };
    transformRef.current = t;
    applyToDOM(t);
    setTransformState(t);
    setIsDragging(false);
  }, [applyToDOM]);

  // ── Event handlers ───────────────────────────────────────────

  const onWheel = useCallback(
    (e: WheelEvent) => {
      if (!enabled) return;
      e.preventDefault();

      const { tx, ty, scale: currentScale } = transformRef.current;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      // Determine zoom direction and magnitude
      let scaleDelta: number;
      if (e.ctrlKey) {
        // Pinch-to-zoom on trackpad: deltaY is proportional to pinch amount
        scaleDelta = 1 - e.deltaY * 0.005;
      } else {
        // Mouse wheel or trackpad scroll
        scaleDelta = 1 - e.deltaY * 0.001;
      }

      const desiredScale = currentScale * scaleDelta;
      const clamped = clampScale(desiredScale, tx, ty);
      const newScale = clamped.scale;

      // Cursor position relative to container center
      const cursorX = e.clientX - rect.left - rect.width / 2;
      const cursorY = e.clientY - rect.top - rect.height / 2;

      let newTx: number;
      let newTy: number;

      // Zoom toward cursor: applies even when shrinking below 1.0.
      // Only snap translate to zero when scale reaches exactly 1 (identity).
      if (newScale === 1) {
        newTx = 0;
        newTy = 0;
      } else {
        const result = zoomAtCursor(
          cursorX,
          cursorY,
          clamped.tx,
          clamped.ty,
          currentScale,
          newScale,
          isAutoRotatedRef.current,
        );
        newTx = result.tx;
        newTy = result.ty;
      }

      // Prevent black bars: clamp translate so image edges never pull
      // inside the container. When scale ≤ 1, translate is zero.
      // When scale > 1, edges can at most touch container edges — cursor
      // zoom is overridden where it would create a gap.
      // This is a hard clamp (not rubber-band) because the user didn't
      // intentionally drag — rubber-band only applies during pointer drag.
      const bounds = computePanBounds(
        fittedSizeRef.current.width,
        fittedSizeRef.current.height,
        Math.max(newScale, 1),
        containerSizeRef.current.width,
        containerSizeRef.current.height,
      );
      const clamped2 = clampToBounds(newTx, newTy, bounds);
      newTx = clamped2.tx;
      newTy = clamped2.ty;

      applyFullUpdate({ tx: newTx, ty: newTy, scale: newScale });
    },
    [enabled, containerRef, applyFullUpdate],
  );

  const onPointerDown = useCallback(
    (e: PointerEvent) => {
      if (!enabled) return;

      // Check for double-tap
      const now = Date.now();
      const dist = Math.hypot(
        e.clientX - lastTapRef.current.x,
        e.clientY - lastTapRef.current.y,
      );
      if (now - lastTapRef.current.time < 300 && dist < 30) {
        e.preventDefault();
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        resetTransform();
        return;
      }
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };

      // Cancel any spring-back animation
      springBackRef.current?.cancel();
      springBackRef.current = null;

      // Set pointer capture for reliable tracking
      try {
        containerRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture fails
      }

      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startTx: transformRef.current.tx,
        startTy: transformRef.current.ty,
        startPointerX: e.clientX,
        startPointerY: e.clientY,
      };
      setIsDragging(true);
    },
    [enabled, containerRef, resetTransform],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds.active || ds.pointerId !== e.pointerId) return;

      const dx = e.clientX - ds.startPointerX;
      const dy = e.clientY - ds.startPointerY;

      // Convert screen delta to image-space delta (accounts for auto-rotate)
      const imgDelta = screenDeltaToImageDelta(dx, dy, isAutoRotatedRef.current);

      // Apply drag delta to initial transform (not incremental, avoids drift)
      let newTx = ds.startTx + imgDelta.dx;
      let newTy = ds.startTy + imgDelta.dy;

      // Apply overscroll resistance during drag
      const bounds = getCurrentBounds();
      const clamped = clampWithOverscroll(newTx, newTy, bounds, OVERSCROLL_MAX);

      // Update ref + DOM directly (skip React state during drag for performance)
      const t: TransformState = {
        tx: clamped.tx,
        ty: clamped.ty,
        scale: transformRef.current.scale,
      };
      transformRef.current = t;
      applyToDOM(t);
    },
    [applyToDOM, getCurrentBounds],
  );

  const onPointerUp = useCallback(() => {
    const ds = dragStateRef.current;

    if (ds.active && ds.pointerId !== null) {
      try {
        containerRef.current?.releasePointerCapture(ds.pointerId);
      } catch {
        // Ignore errors if capture was already released
      }
    }

    if (!ds.active) {
      setIsDragging(false);
      return;
    }

    ds.active = false;
    ds.pointerId = null;
    setIsDragging(false);

    // Sync final position to React state
    setTransformState({ ...transformRef.current });

    // Start spring-back if out of bounds
    ensureSpringBack();
  }, [containerRef, ensureSpringBack]);

  const onDblClick = useCallback(
    (e: MouseEvent) => {
      if (!enabled) return;
      e.preventDefault();
      resetTransform();
    },
    [enabled, resetTransform],
  );

  // ── Bind / unbind events ─────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('lostpointercapture', onPointerUp);
    container.addEventListener('dblclick', onDblClick);

    return () => {
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('lostpointercapture', onPointerUp);
      container.removeEventListener('dblclick', onDblClick);
      // Clean up spring-back on unmount
      springBackRef.current?.cancel();
      springBackRef.current = null;
    };
  }, [containerRef, onWheel, onPointerDown, onPointerMove, onPointerUp, onDblClick]);

  // ── Return ───────────────────────────────────────────────────
  const isZoomed = transform.scale > 1.0001;

  return {
    transform,
    fittedSize,
    isZoomed,
    isDragging,
  };
}
