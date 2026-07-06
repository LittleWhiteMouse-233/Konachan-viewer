import { MIN_ZOOM, MAX_ZOOM, OVERSCROLL_MAX } from '../utils/constants';

/**
 * Compute CSS dimensions that fit an image inside a container while preserving
 * aspect ratio. Same math as `object-fit: contain`.
 *
 * When `isAutoRotated` is true, the natural dimensions are swapped before
 * computing the fit. This produces a CSS box that, after the wrapper's
 * `rotate(90deg)`, fills the container correctly.
 */
export function fitContain(
  imgW: number,
  imgH: number,
  containerW: number,
  containerH: number,
  isAutoRotated: boolean,
): { width: number; height: number } {
  if (!imgW || !imgH || !containerW || !containerH) {
    return { width: containerW || 100, height: containerH || 100 };
  }

  // Swap dimensions when auto-rotated: the image's "width" becomes visual height
  const nw = isAutoRotated ? imgH : imgW;
  const nh = isAutoRotated ? imgW : imgH;

  const ratio = nw / nh;
  const containerRatio = containerW / containerH;

  if (ratio > containerRatio) {
    // Image is wider than container — constrained by width
    return { width: containerW, height: containerW / ratio };
  }
  // Image is taller than or equal to container — constrained by height
  return { width: containerH * ratio, height: containerH };
}

/**
 * Compute the allowed pan bounds for a zoomed image.
 * When scale > 1, the image can be panned; the bounds define how far translate
 * can go before the image edge passes the container edge.
 *
 * Returns zero bounds when scale ≤ 1 (centered, no panning allowed).
 */
export function computePanBounds(
  fittedW: number,
  fittedH: number,
  scale: number,
  containerW: number,
  containerH: number,
): { minX: number; maxX: number; minY: number; maxY: number } {
  if (scale <= 1) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  }

  const displayW = fittedW * scale;
  const displayH = fittedH * scale;

  // Image can only pan in a direction when it exceeds the container in that
  // direction. Otherwise the pan range is zero (image stays centered).
  const maxX = Math.max(0, (displayW - containerW) / 2);
  const maxY = Math.max(0, (displayH - containerH) / 2);

  return {
    minX: -maxX,
    maxX,
    minY: -maxY,
    maxY,
  };
}

/**
 * Hard-clamp translate to the valid pan bounds.
 */
export function clampToBounds(
  tx: number,
  ty: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
): { tx: number; ty: number } {
  return {
    tx: clamp(tx, bounds.minX, bounds.maxX),
    ty: clamp(ty, bounds.minY, bounds.maxY),
  };
}

/**
 * Apply rubber-band resistance when translate exceeds bounds during drag.
 *
 * Within `overscrollMax` beyond bounds: pass through linearly (user feels some
 * resistance). Beyond that: apply logarithmic damping so the image can't be
 * pulled infinitely far from the viewport.
 */
export function clampWithOverscroll(
  tx: number,
  ty: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  overscrollMax: number = OVERSCROLL_MAX,
): { tx: number; ty: number } {
  return {
    tx: rubberBandAxis(tx, bounds.minX, bounds.maxX, overscrollMax),
    ty: rubberBandAxis(ty, bounds.minY, bounds.maxY, overscrollMax),
  };
}

/**
 * Apply rubber-band resistance on a single axis.
 */
function rubberBandAxis(
  value: number,
  min: number,
  max: number,
  overscrollMax: number,
): number {
  if (value < min) {
    const overshoot = min - value;
    if (overshoot <= overscrollMax) return value;
    // Beyond overscrollMax: logarithmic damping
    const extra = overshoot - overscrollMax;
    return min - overscrollMax - overscrollMax * Math.log(1 + extra / overscrollMax);
  }
  if (value > max) {
    const overshoot = value - max;
    if (overshoot <= overscrollMax) return value;
    const extra = overshoot - overscrollMax;
    return max + overscrollMax + overscrollMax * Math.log(1 + extra / overscrollMax);
  }
  return value;
}

/**
 * Convert screen-space cursor coordinates to image-local space.
 * Both are relative to their respective centers.
 *
 * When auto-rotated by 90° CW on the parent wrapper, the image's local
 * coordinate system is rotated relative to the screen.
 *
 * Derivation:
 *   Without rotation: screen (x,y) maps to image (x,y) — identity.
 *   With 90° CW rotation of parent: a screen point (x,y) corresponds to
 *   an image-local point (y, -x) because rotate(-90°) brings screen coords
 *   back to image coords: (x,y) * rot(-90°) = (y, -x).
 */
export function screenToImageCoords(
  screenX: number,
  screenY: number,
  isAutoRotated: boolean,
): { ix: number; iy: number } {
  if (!isAutoRotated) return { ix: screenX, iy: screenY };
  // Rotate -90° (270° CW) to un-rotate the parent's 90° CW rotation
  return { ix: screenY, iy: -screenX };
}

/**
 * Convert screen-space drag delta to image-space delta.
 * When auto-rotated by 90° CW: screen +dx,+dy → image +dy,-dx
 */
export function screenDeltaToImageDelta(
  dx: number,
  dy: number,
  isAutoRotated: boolean,
): { dx: number; dy: number } {
  if (!isAutoRotated) return { dx, dy };
  return { dx: dy, dy: -dx };
}

/**
 * Zoom toward a cursor/finger position.
 *
 * `cursorX` and `cursorY` are in SCREEN space, relative to the container center.
 * The function first converts them to image-local space, then adjusts translate
 * so the point under the cursor stays fixed during the scale change.
 *
 * Math (for the non-rotated case):
 *   Let C = (cx, cy) be cursor relative to container center.
 *   Image center on screen = (tx, ty).
 *   Point under cursor in image-local space (relative to image center):
 *     P = (C - (tx, ty)) / fromScale
 *   After zooming to toScale, we want same P under cursor:
 *     C = (newTx, newTy) + P * toScale
 *     newTx = Cx - Px * toScale
 *           = Cx - (Cx - tx) * (toScale / fromScale)
 *           = Cx * (1 - toScale/fromScale) + tx * (toScale/fromScale)
 *
 * For the auto-rotated case, C is first converted to image-space coordinates.
 */
export function zoomAtCursor(
  cursorScreenX: number,
  cursorScreenY: number,
  tx: number,
  ty: number,
  fromScale: number,
  toScale: number,
  isAutoRotated: boolean,
): { tx: number; ty: number } {
  // Convert cursor from screen space to image-local space
  const { ix, iy } = screenToImageCoords(cursorScreenX, cursorScreenY, isAutoRotated);

  const ratio = toScale / fromScale;

  return {
    tx: ix * (1 - ratio) + tx * ratio,
    ty: iy * (1 - ratio) + ty * ratio,
  };
}

/**
 * Clamp scale to the valid range [MIN_ZOOM, MAX_ZOOM].
 * If the clamped scale is ≤ 1 (with small epsilon), snap to 1.0 exactly
 * and return identity translate.
 */
export function clampScale(
  desiredScale: number,
  currentTx: number,
  currentTy: number,
): { scale: number; tx: number; ty: number } {
  const scale = clamp(desiredScale, MIN_ZOOM, MAX_ZOOM);

  // Snap to 1.0 only when very close (avoids floating-point jitter near identity)
  if (Math.abs(scale - 1) < 0.001) {
    return { scale: 1, tx: 0, ty: 0 };
  }

  return { scale, tx: currentTx, ty: currentTy };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
